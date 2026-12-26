// 金の幾何学模様のウィジェット（中サイズ向け。小・大でも表示はできる。ロック画面の横長にも対応）
// 模様は 1 時間ごとに新しくなり、色は時間帯で変わる（壁紙と同じテーマ）
// 吊り飾りは今の風の強さで揺れ方が変わり、大きな輪のまん中には今夜の月が入る
//
// どこかで止まったりエラーになったりしても、読み込み中のままにしない：
// - 風の取得は全体で ENV_LIMIT_MS までしか待たない（間に合わなければいつもの揺れ）
// - 模様づくりでエラーが出たら、その内容をウィジェットに文字で出す（原因を見つけるため）

import * as S from "scripting"
import { PatternView, LockView, LOCK, drawingNow, lockTheme } from "./view"
import { fetchEnv } from "./weather"
import { Env, FLOW } from "./pattern"

const { Widget, Text, VStack } = S as any

const ENV_LIMIT_MS = 3000
const T0 = Date.now() // スクリプトが動き始めた時刻（かかった時間を測るため）

async function envWithin(ms: number): Promise<Env> {
  try {
    const timer = new Promise<Env>((r) => setTimeout(() => r({}), ms))
    return await Promise.race([fetchEnv().catch(() => ({}) as Env), timer])
  } catch {
    return {}
  }
}

function nextHour(now: Date): Date {
  const next = new Date(now)
  next.setMinutes(0, 0, 0)
  next.setHours(next.getHours() + 1)
  return next
}

async function run() {
  const now = new Date()
  let step = "start"
  const times: string[] = []
  let t = Date.now()
  const lap = (name: string) => {
    const n = Date.now()
    times.push(`${name} ${n - t}ms`)
    t = n
  }
  try {
    // 測定用：パラメータに「empty」と入れると、模様を描かずに文字だけ出す（アプリ側の最低限の待ち時間を見るため）
    if (String(Widget.parameter ?? "").trim() === "empty") {
      Widget.present(<Text>empty {Date.now() - T0}ms</Text>)
      return
    }
    const family = String(Widget.family ?? "")
    // ロック画面の丸・1 行は小さすぎるので、横長を選んでもらう
    if (family === "accessoryCircular" || family === "accessoryInline") {
      Widget.present(<Text font="caption2">横長を選んでね</Text>)
      return
    }
    const lock = family === "accessoryRectangular"
    const size = Widget.displaySize ?? (lock ? { width: 160, height: 72 } : { width: 338, height: 158 })
    step = "weather"
    const env = await envWithin(ENV_LIMIT_MS)
    lap("風")
    step = "pattern"
    let d
    if (lock) {
      // ひとまわり大きく描いて縮める。玉は小さくなりすぎないよう少し大きく
      FLOW.dot = LOCK.dot
      FLOW.len = LOCK.len
      d = lockTheme(drawingNow(size.width * LOCK.draw, size.height * LOCK.draw, now, env, String(Widget.parameter ?? ""), LOCK.rows))
    } else {
      d = drawingNow(size.width, size.height, now, env, String(Widget.parameter ?? ""))
    }
    lap("模様")
    step = "view"
    const view = lock ? LockView({ d, width: size.width, height: size.height }) : PatternView({ d })
    lap("部品づくり")
    step = "present"
    // 次の「ちょうど○時」に新しい模様にする（風もそのとき読み直す）
    // 表示の命令のあとはスクリプトが止められることがあるので、先にかかった時間を出しておく
    const frames = d.stars.reduce((a, st) => a + (st.frames?.length ?? 0), 0)
    console.log(`GoldWidget 時間: ${times.join(" / ")} / ここまで ${Date.now() - T0}ms（動く部品 ${d.stars.length}・コマ ${frames}）`)
    Widget.present(view, { policy: "after", date: nextHour(now) })
  } catch (e: any) {
    console.error(`GoldWidget (${step}):`, e)
    Widget.present(
      <VStack>
        <Text font="caption">GoldWidget エラー（{step}）</Text>
        <Text font="caption2">{String(e?.message ?? e).slice(0, 200)}</Text>
      </VStack>,
      { policy: "after", date: new Date(now.getTime() + 15 * 60 * 1000) },
    )
  }
}

run()
