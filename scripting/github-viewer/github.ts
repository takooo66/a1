// GitHub API とデータ加工（UI に依存しない部分）
// Scripting の UI 部品は import しないので、Node でもテストできる

export type User = {
  login: string
  name: string | null
  avatar_url: string
  bio: string | null
  public_repos: number
  followers: number
  following: number
  html_url: string
}

export type Repo = {
  name: string
  full_name: string
  description: string | null
  html_url: string
  stargazers_count: number
  forks_count: number
  open_issues_count: number
  language: string | null
  pushed_at: string
  default_branch: string
  fork: boolean
  private: boolean
}

export type Commit = {
  sha: string
  html_url: string
  commit: { message: string; author: { name: string; date: string } }
}

export type Issue = {
  number: number
  title: string
  html_url: string
  created_at: string
  user: { login: string }
  pull_request?: unknown
}

export type Day = { date: string; level: number; count: number | null }

export type Contributions = {
  total: number | null
  weeks: Day[][] // 各週は日曜はじまりの 7 日（先頭の週は途中から始まることがある）
}

const API = "https://api.github.com"

function headers(token?: string): Record<string, string> {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  }
  if (token) h.Authorization = `Bearer ${token}`
  return h
}

async function getJSON<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: headers(token) })
  if (!res.ok) {
    let detail = ""
    try {
      detail = (await res.json()).message ?? ""
    } catch {}
    if (res.status === 403 && /rate limit/i.test(detail)) {
      throw new Error("API の利用回数の上限に達しました。設定でトークンを登録すると上限が増えます。")
    }
    if (res.status === 404) throw new Error("見つかりませんでした（ユーザー名を確認してください）")
    if (res.status === 401) throw new Error("トークンが無効です。設定を確認してください。")
    throw new Error(`GitHub API エラー ${res.status} ${detail}`)
  }
  return (await res.json()) as T
}

export function fetchUser(login: string, token?: string) {
  return getJSON<User>(`/users/${encodeURIComponent(login)}`, token)
}

export function fetchRepos(login: string, token?: string) {
  return getJSON<Repo[]>(
    `/users/${encodeURIComponent(login)}/repos?sort=pushed&per_page=100`,
    token,
  )
}

export function fetchCommits(fullName: string, token?: string) {
  return getJSON<Commit[]>(`/repos/${fullName}/commits?per_page=20`, token)
}

export async function fetchOpenIssues(fullName: string, token?: string) {
  // Issues API は PR も含むので、両方まとめて返す（pull_request の有無で区別できる）
  return getJSON<Issue[]>(`/repos/${fullName}/issues?state=open&per_page=20`, token)
}

// ---- contribution グラフ ----

// トークンがあれば GraphQL（正確な件数つき）、なければ公開ページの HTML から取得
export async function fetchContributions(login: string, token?: string): Promise<Contributions> {
  if (token) {
    try {
      return await fetchContributionsGraphQL(login, token)
    } catch {
      // トークンの権限が足りない場合なども HTML にフォールバック
    }
  }
  const res = await fetch(`https://github.com/users/${encodeURIComponent(login)}/contributions`)
  if (!res.ok) throw new Error(`contribution の取得に失敗しました (${res.status})`)
  return parseContributionsHTML(await res.text())
}

async function fetchContributionsGraphQL(login: string, token: string): Promise<Contributions> {
  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`
  const res = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login } }),
  })
  if (!res.ok) throw new Error(`GraphQL ${res.status}`)
  const json = await res.json()
  const cal = json?.data?.user?.contributionsCollection?.contributionCalendar
  if (!cal) throw new Error("GraphQL の応答に contribution がありません")
  return parseContributionsGraphQL(cal)
}

const LEVELS: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
}

export function parseContributionsGraphQL(cal: {
  totalContributions: number
  weeks: { contributionDays: { date: string; contributionCount: number; contributionLevel: string }[] }[]
}): Contributions {
  return {
    total: cal.totalContributions,
    weeks: cal.weeks.map((w) =>
      w.contributionDays.map((d) => ({
        date: d.date,
        count: d.contributionCount,
        level: LEVELS[d.contributionLevel] ?? 0,
      })),
    ),
  }
}

// github.com/users/<login>/contributions の HTML から日付と濃さ（0〜4）を読む。
// 属性の並び順に依存しないよう、<td> タグごとに属性を個別に探す。
export function parseContributionsHTML(html: string): Contributions {
  // 件数はツールチップに入っている: <tool-tip for="contribution-day-component-0-0">3 contributions on ...</tool-tip>
  const counts = new Map<string, number>()
  const tipRe = /<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/g
  let t: RegExpExecArray | null
  while ((t = tipRe.exec(html))) {
    const text = t[2].trim()
    if (/^No contributions/i.test(text)) counts.set(t[1], 0)
    else {
      const n = /^([\d,]+)\s+contributions?/i.exec(text)?.[1]
      if (n) counts.set(t[1], Number(n.replace(/,/g, "")))
    }
  }

  const days: Day[] = []
  const tdRe = /<td\b[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = tdRe.exec(html))) {
    const tag = m[0]
    const date = /data-date="(\d{4}-\d{2}-\d{2})"/.exec(tag)?.[1]
    const level = /data-level="(\d)"/.exec(tag)?.[1]
    const id = /\bid="([^"]+)"/.exec(tag)?.[1]
    if (date && level != null) {
      days.push({ date, level: Number(level), count: id && counts.has(id) ? counts.get(id)! : null })
    }
  }
  if (days.length === 0) throw new Error("contribution のデータが見つかりませんでした")

  // 合計件数（例: "123 contributions in the last year"）
  const totalMatch = /([\d,]+)\s+contributions?\s+in the last year/i.exec(html)
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, "")) : null

  days.sort((a, b) => a.date.localeCompare(b.date))
  return { total, weeks: groupIntoWeeks(days) }
}

// 日付順の配列を日曜はじまりの週に分ける
export function groupIntoWeeks(days: Day[]): Day[][] {
  const weeks: Day[][] = []
  let current: Day[] = []
  for (const d of days) {
    const dow = new Date(`${d.date}T00:00:00Z`).getUTCDay()
    if (dow === 0 && current.length > 0) {
      weeks.push(current)
      current = []
    }
    current.push(d)
  }
  if (current.length > 0) weeks.push(current)
  return weeks
}

// ---- ウィジェット用の集計 ----

function localDateString(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function hasContribution(d: Day): boolean {
  return d.count != null ? d.count > 0 : d.level > 0
}

export type Summary = {
  today: Day | null // 今日のデータ（まだ GitHub 側に今日がなければ null）
  streak: number // 連続で contribution した日数（今日がまだ 0 なら昨日までで数える）
}

export function summarize(data: Contributions, now: Date = new Date()): Summary {
  const todayStr = localDateString(now)
  // 未来の日付（タイムゾーンのずれで入ることがある）は除く
  const days = data.weeks.flat().filter((d) => d.date <= todayStr)
  const last = days[days.length - 1]
  const today = last && last.date === todayStr ? last : null

  let i = days.length - 1
  if (today && !hasContribution(today)) i-- // 今日はまだこれから
  let streak = 0
  for (; i >= 0 && hasContribution(days[i]); i--) streak++
  return { today, streak }
}

// 直近 n 週だけ取り出す
export function lastWeeks(data: Contributions, n: number): Day[][] {
  return data.weeks.slice(-n)
}

// ---- 表示用ヘルパー ----

export function relativeTime(iso: string, now: Date = new Date()): string {
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime())
  const min = Math.floor(diff / 60000)
  if (min < 1) return "たった今"
  if (min < 60) return `${min}分前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h}時間前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}日前`
  const mo = Math.floor(d / 30)
  if (mo < 12) return `${mo}か月前`
  return `${Math.floor(d / 365)}年前`
}

export function firstLine(message: string): string {
  return message.split("\n")[0]
}

// GitHub の contribution の色（ライト / ダーク共通で見やすい緑）
export const LEVEL_COLORS = ["#2d333b", "#0e4429", "#006d32", "#26a641", "#39d353"]

// 言語ごとの色（よく使うものだけ。ないものはグレー）
const LANG_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Swift: "#F05138",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Go: "#00ADD8",
  Rust: "#dea584",
  Java: "#b07219",
  Kotlin: "#A97BFF",
  Ruby: "#701516",
  Shell: "#89e051",
  "C++": "#f34b7d",
  C: "#555555",
  Dart: "#00B4AB",
  "Jupyter Notebook": "#DA5B0B",
}

export function languageColor(lang: string | null): string {
  return (lang && LANG_COLORS[lang]) || "#8b949e"
}
