// GitHub ビューア — Scripting (iOS) 用
// プロフィール / contribution グラフ / リポジトリ一覧 → 詳細（コミット・Issue・PR）

import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationLink,
  NavigationStack,
  ProgressView,
  RoundedRectangle,
  Script,
  ScrollView,
  Section,
  SecureField,
  Spacer,
  Text,
  TextField,
  VStack,
  useEffect,
  useState,
} from "scripting"

import {
  Commit,
  Contributions,
  Issue,
  LEVEL_COLORS,
  Repo,
  User,
  fetchCommits,
  fetchContributions,
  fetchOpenIssues,
  fetchRepos,
  fetchUser,
  firstLine,
  languageColor,
  relativeTime,
} from "./github"

// ---- 設定（ユーザー名は Storage、トークンは Keychain に保存） ----

const DEFAULT_LOGIN = "takooo66"
const LOGIN_KEY = "github_viewer_login"
const TOKEN_KEY = "github_viewer_token"

function loadLogin(): string {
  return Storage.get<string>(LOGIN_KEY) || DEFAULT_LOGIN
}

function loadToken(): string | undefined {
  return Keychain.get(TOKEN_KEY) || undefined
}

function openURL(url: string) {
  Safari.openURL(url)
}

// ---- 共通の小さな部品 ----

function Loading() {
  return (
    <HStack>
      <Spacer />
      <ProgressView />
      <Spacer />
    </HStack>
  )
}

function ErrorText({ message }: { message: string }) {
  return (
    <Text foregroundStyle="red" font="footnote">
      {message}
    </Text>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <VStack spacing={2}>
      <Text font="headline">{String(value)}</Text>
      <Text font="caption" foregroundStyle="secondaryLabel">
        {label}
      </Text>
    </VStack>
  )
}

// ---- contribution グラフ ----

function ContributionGrid({ data }: { data: Contributions }) {
  const size = 11
  return (
    <ScrollView axes="horizontal">
      <HStack spacing={3} alignment="top">
        {data.weeks.map((week) => (
          <VStack spacing={3}>
            {week.map((day) => (
              <RoundedRectangle
                cornerRadius={2}
                fill={LEVEL_COLORS[day.level] ?? LEVEL_COLORS[0]}
                frame={{ width: size, height: size }}
              />
            ))}
          </VStack>
        ))}
      </HStack>
    </ScrollView>
  )
}

// ---- ホーム画面 ----

function HomeView() {
  const [login, setLogin] = useState(loadLogin())
  const [user, setUser] = useState<User | null>(null)
  const [repos, setRepos] = useState<Repo[] | null>(null)
  const [contrib, setContrib] = useState<Contributions | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [contribError, setContribError] = useState<string | null>(null)
  const [showForks, setShowForks] = useState(false)

  async function load(name: string = login) {
    const token = loadToken()
    setError(null)
    setContribError(null)
    try {
      const [u, r] = await Promise.all([fetchUser(name, token), fetchRepos(name, token)])
      setUser(u)
      setRepos(r)
    } catch (e: any) {
      setError(String(e?.message ?? e))
    }
    // グラフは失敗しても他の表示は残す
    try {
      setContrib(await fetchContributions(name, token))
    } catch (e: any) {
      setContribError(String(e?.message ?? e))
    }
  }

  useEffect(() => {
    load()
  }, [])

  const visibleRepos = (repos ?? []).filter((r) => showForks || !r.fork)

  return (
    <NavigationStack>
      <List
        navigationTitle={login}
        refreshable={() => load()}
        toolbar={{
          topBarTrailing: (
            <NavigationLink
              destination={
                <SettingsView
                  onSaved={(name) => {
                    setLogin(name)
                    setUser(null)
                    setRepos(null)
                    setContrib(null)
                    load(name)
                  }}
                />
              }
            >
              <Image systemName="gearshape" />
            </NavigationLink>
          ),
          topBarLeading: <Button title="閉じる" action={() => Navigation.dismiss()} />,
        }}
      >
        {error ? (
          <Section>
            <ErrorText message={error} />
            <Button title="再読み込み" action={() => load()} />
          </Section>
        ) : null}

        <Section>
          {user ? (
            <VStack alignment="leading" spacing={10}>
              <HStack spacing={12}>
                <Image
                  imageUrl={user.avatar_url}
                  resizable
                  frame={{ width: 64, height: 64 }}
                  clipShape="circle"
                />
                <VStack alignment="leading" spacing={2}>
                  <Text font="title2" fontWeight="bold">
                    {user.name ?? user.login}
                  </Text>
                  <Text font="subheadline" foregroundStyle="secondaryLabel">
                    @{user.login}
                  </Text>
                </VStack>
              </HStack>
              {user.bio ? <Text font="callout">{user.bio}</Text> : null}
              <HStack spacing={24}>
                <Stat value={user.public_repos} label="リポジトリ" />
                <Stat value={user.followers} label="フォロワー" />
                <Stat value={user.following} label="フォロー中" />
              </HStack>
            </VStack>
          ) : error ? null : (
            <Loading />
          )}
        </Section>

        <Section
          header={<Text>Contributions</Text>}
          footer={
            contrib?.total != null ? <Text>過去1年で {contrib.total} 件</Text> : undefined
          }
        >
          {contrib ? (
            <ContributionGrid data={contrib} />
          ) : contribError ? (
            <ErrorText message={contribError} />
          ) : (
            <Loading />
          )}
        </Section>

        <Section header={<Text>リポジトリ（最近 push した順）</Text>}>
          {repos ? (
            <>
              {(repos.some((r) => r.fork)) ? (
                <Button
                  title={showForks ? "フォークを隠す" : "フォークも表示"}
                  action={() => setShowForks(!showForks)}
                />
              ) : null}
              {visibleRepos.length === 0 ? (
                <Text foregroundStyle="secondaryLabel">公開リポジトリはありません</Text>
              ) : (
                visibleRepos.map((repo) => (
                  <NavigationLink destination={<RepoView repo={repo} />}>
                    <RepoRow repo={repo} />
                  </NavigationLink>
                ))
              )}
            </>
          ) : error ? null : (
            <Loading />
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}

function RepoRow({ repo }: { repo: Repo }) {
  return (
    <VStack alignment="leading" spacing={4}>
      <HStack spacing={6}>
        <Text font="headline">{repo.name}</Text>
        {repo.private ? <Image systemName="lock.fill" font="caption" /> : null}
        {repo.fork ? <Image systemName="tuningfork" font="caption" /> : null}
      </HStack>
      {repo.description ? (
        <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={2}>
          {repo.description}
        </Text>
      ) : null}
      <HStack spacing={12}>
        {repo.language ? (
          <HStack spacing={4}>
            <RoundedRectangle
              cornerRadius={4}
              fill={languageColor(repo.language)}
              frame={{ width: 8, height: 8 }}
            />
            <Text font="caption">{repo.language}</Text>
          </HStack>
        ) : null}
        <Text font="caption">★ {repo.stargazers_count}</Text>
        <Text font="caption" foregroundStyle="secondaryLabel">
          {relativeTime(repo.pushed_at)}
        </Text>
      </HStack>
    </VStack>
  )
}

// ---- リポジトリ詳細 ----

function RepoView({ repo }: { repo: Repo }) {
  const [commits, setCommits] = useState<Commit[] | null>(null)
  const [issues, setIssues] = useState<Issue[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const token = loadToken()
    setError(null)
    try {
      const [c, i] = await Promise.all([
        fetchCommits(repo.full_name, token),
        fetchOpenIssues(repo.full_name, token),
      ])
      setCommits(c)
      setIssues(i)
    } catch (e: any) {
      setError(String(e?.message ?? e))
    }
  }

  useEffect(() => {
    load()
  }, [])

  const pulls = (issues ?? []).filter((i) => i.pull_request)
  const onlyIssues = (issues ?? []).filter((i) => !i.pull_request)

  return (
    <List navigationTitle={repo.name} refreshable={() => load()}>
      <Section>
        {repo.description ? <Text>{repo.description}</Text> : null}
        <HStack spacing={16}>
          <Text font="subheadline">★ {repo.stargazers_count}</Text>
          <Text font="subheadline">フォーク {repo.forks_count}</Text>
          {repo.language ? <Text font="subheadline">{repo.language}</Text> : null}
        </HStack>
        <Text font="footnote" foregroundStyle="secondaryLabel">
          ブランチ: {repo.default_branch} ・ 最終 push: {relativeTime(repo.pushed_at)}
        </Text>
        <Button title="GitHub で開く" systemImage="safari" action={() => openURL(repo.html_url)} />
      </Section>

      {error ? (
        <Section>
          <ErrorText message={error} />
        </Section>
      ) : null}

      <Section header={<Text>最近のコミット</Text>}>
        {commits ? (
          commits.length === 0 ? (
            <Text foregroundStyle="secondaryLabel">コミットはありません</Text>
          ) : (
            commits.map((c) => (
              <Button action={() => openURL(c.html_url)}>
                <VStack alignment="leading" spacing={2}>
                  <Text lineLimit={2} foregroundStyle="label">
                    {firstLine(c.commit.message)}
                  </Text>
                  <Text font="caption" foregroundStyle="secondaryLabel">
                    {c.sha.slice(0, 7)} ・ {c.commit.author.name} ・ {relativeTime(c.commit.author.date)}
                  </Text>
                </VStack>
              </Button>
            ))
          )
        ) : error ? null : (
          <Loading />
        )}
      </Section>

      <Section header={<Text>オープンな PR（{pulls.length}）</Text>}>
        {issues ? (
          pulls.length === 0 ? (
            <Text foregroundStyle="secondaryLabel">なし</Text>
          ) : (
            pulls.map((p) => <IssueRow item={p} icon="arrow.triangle.pull" />)
          )
        ) : error ? null : (
          <Loading />
        )}
      </Section>

      <Section header={<Text>オープンな Issue（{onlyIssues.length}）</Text>}>
        {issues ? (
          onlyIssues.length === 0 ? (
            <Text foregroundStyle="secondaryLabel">なし</Text>
          ) : (
            onlyIssues.map((i) => <IssueRow item={i} icon="smallcircle.filled.circle" />)
          )
        ) : error ? null : (
          <Loading />
        )}
      </Section>
    </List>
  )
}

function IssueRow({ item, icon }: { item: Issue; icon: string }) {
  return (
    <Button action={() => openURL(item.html_url)}>
      <HStack spacing={10}>
        <Image systemName={icon} foregroundStyle="green" />
        <VStack alignment="leading" spacing={2}>
          <Text lineLimit={2} foregroundStyle="label">
            {item.title}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel">
            #{item.number} ・ {item.user.login} ・ {relativeTime(item.created_at)}
          </Text>
        </VStack>
      </HStack>
    </Button>
  )
}

// ---- 設定画面 ----

function SettingsView({ onSaved }: { onSaved: (login: string) => void }) {
  const [login, setLogin] = useState(loadLogin())
  const [token, setToken] = useState(loadToken() ?? "")

  async function save() {
    const name = login.trim() || DEFAULT_LOGIN
    Storage.set(LOGIN_KEY, name)
    if (token.trim()) {
      Keychain.set(TOKEN_KEY, token.trim())
    } else {
      Keychain.remove(TOKEN_KEY)
    }
    onSaved(name)
    await Dialog.alert({ title: "保存しました", message: `${name} を表示します` })
  }

  return (
    <List navigationTitle="設定">
      <Section
        header={<Text>ユーザー名</Text>}
        footer={<Text>表示する GitHub ユーザー（既定: {DEFAULT_LOGIN}）</Text>}
      >
        <TextField title="ユーザー名" value={login} onChanged={setLogin} />
      </Section>
      <Section
        header={<Text>アクセストークン（任意）</Text>}
        footer={
          <Text>
            なくても動きます。登録すると API の上限が 1 時間 60 回 → 5000 回に増え、contribution
            の件数も正確になります。Keychain に保存されます。
          </Text>
        }
      >
        <SecureField title="ghp_... / github_pat_..." value={token} onChanged={setToken} />
      </Section>
      <Section>
        <Button title="保存" action={save} />
      </Section>
    </List>
  )
}

// ---- 起動 ----

async function run() {
  await Navigation.present({ element: <HomeView /> })
  Script.exit()
}

run()
