// GitHub contribution ウィジェット — Scripting (iOS) 用
// ロック画面: 長方形（グラフ） / 円形（連続日数） / 1行（テキスト）
// ホーム画面: 小・中（緑のグラフ）

import { HStack, RoundedRectangle, Spacer, Text, VStack, Widget } from "scripting"

import { Contributions, Day, LEVEL_COLORS, fetchContributions, lastWeeks, summarize } from "./github"

const DEFAULT_LOGIN = "takooo66"
const LOGIN_KEY = "github_viewer_login" // index.tsx の設定画面と共通
const TOKEN_KEY = "github_viewer_token"
const CACHE_KEY = "github_viewer_widget_cache"

// ロック画面は単色で描かれるので、濃さは不透明度で表す
const LEVEL_OPACITY = [0.18, 0.4, 0.6, 0.8, 1]

type Cache = { login: string; data: Contributions; fetchedAt: string }

async function loadData(login: string): Promise<{ data: Contributions; stale: boolean }> {
  try {
    const data = await fetchContributions(login, Keychain.get(TOKEN_KEY) || undefined)
    Storage.set(CACHE_KEY, JSON.stringify({ login, data, fetchedAt: new Date().toISOString() }))
    return { data, stale: false }
  } catch (e) {
    // 通信できないときは前回のデータを出す
    const raw = Storage.get<string>(CACHE_KEY)
    if (raw) {
      const cache = JSON.parse(raw) as Cache
      if (cache.login === login) return { data: cache.data, stale: true }
    }
    throw e
  }
}

// ---- グラフ ----

function Grid({
  weeks,
  cell,
  gap,
  colored,
}: {
  weeks: Day[][]
  cell: number
  gap: number
  colored: boolean
}) {
  return (
    <HStack spacing={gap} alignment="top">
      {weeks.map((week) => (
        <VStack spacing={gap}>
          {week.map((day) =>
            colored ? (
              <RoundedRectangle
                cornerRadius={cell / 4}
                fill={LEVEL_COLORS[day.level] ?? LEVEL_COLORS[0]}
                frame={{ width: cell, height: cell }}
              />
            ) : (
              <RoundedRectangle
                cornerRadius={cell / 4}
                fill="white"
                opacity={LEVEL_OPACITY[day.level] ?? LEVEL_OPACITY[0]}
                frame={{ width: cell, height: cell }}
              />
            ),
          )}
        </VStack>
      ))}
    </HStack>
  )
}

// 幅に入る週数を計算する
function weeksThatFit(width: number, cell: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (cell + gap)))
}

function todayLabel(day: Day | null): string {
  if (!day) return "今日 -"
  if (day.count != null) return `今日 ${day.count}`
  return day.level > 0 ? "今日 ✓" : "今日 0"
}

// ---- 各サイズ ----

function Rectangular({ data, stale }: { data: Contributions; stale: boolean }) {
  const { today, streak } = summarize(data)
  const size = Widget.displaySize ?? { width: 160, height: 72 }
  const cell = 6
  const gap = 2
  const weeks = lastWeeks(data, weeksThatFit(size.width, cell, gap))
  return (
    <VStack alignment="leading" spacing={3}>
      <HStack spacing={6}>
        <Text font="caption2" fontWeight="semibold">
          {todayLabel(today)}
        </Text>
        <Text font="caption2">🔥{streak}日</Text>
        <Spacer />
        {stale ? <Text font="caption2">⚠︎</Text> : null}
      </HStack>
      <Grid weeks={weeks} cell={cell} gap={gap} colored={false} />
    </VStack>
  )
}

function Circular({ data }: { data: Contributions }) {
  const { streak } = summarize(data)
  return (
    <VStack spacing={0}>
      <Text font="title3" fontWeight="bold">
        {String(streak)}
      </Text>
      <Text font="caption2">連続</Text>
    </VStack>
  )
}

function Inline({ data }: { data: Contributions }) {
  const { today, streak } = summarize(data)
  return <Text>{`${todayLabel(today)} ・ 🔥${streak}日連続`}</Text>
}

function Home({ data, login, stale }: { data: Contributions; login: string; stale: boolean }) {
  const { today, streak } = summarize(data)
  const size = Widget.displaySize ?? { width: 155, height: 155 }
  const gap = 3
  // 縦 7 マスが高さに収まるサイズ（上の文字ぶんを引く）
  const cell = Math.min(14, Math.floor((size.height - 32 - 6 * gap - 28) / 7))
  const weeks = lastWeeks(data, weeksThatFit(size.width - 32, cell, gap))
  return (
    <VStack alignment="leading" spacing={8} padding>
      <HStack>
        <Text font="caption" fontWeight="semibold">
          @{login}
        </Text>
        <Spacer />
        <Text font="caption" foregroundStyle="secondaryLabel">
          {stale ? "⚠︎ " : ""}
          {todayLabel(today)} ・ 🔥{streak}
        </Text>
      </HStack>
      <Grid weeks={weeks} cell={cell} gap={gap} colored />
    </VStack>
  )
}

function Message({ text }: { text: string }) {
  return <Text font="caption2">{text}</Text>
}

// ---- 起動 ----

async function run() {
  const login = Storage.get<string>(LOGIN_KEY) || DEFAULT_LOGIN
  const family = Widget.family
  // 1 時間後に更新を頼む（実際の更新タイミングは iOS が決める）
  const reload = { policy: "after" as const, date: new Date(Date.now() + 60 * 60 * 1000) }

  let view
  try {
    const { data, stale } = await loadData(login)
    if (family === "accessoryRectangular") view = <Rectangular data={data} stale={stale} />
    else if (family === "accessoryCircular") view = <Circular data={data} />
    else if (family === "accessoryInline") view = <Inline data={data} />
    else view = <Home data={data} login={login} stale={stale} />
  } catch (e: any) {
    view = <Message text={`取得できませんでした: ${String(e?.message ?? e)}`} />
  }

  Widget.present(view, reload)
}

run()
