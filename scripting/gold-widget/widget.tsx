// 金の幾何学模様のウィジェット（中サイズ向け。小・大でも表示はできる）
// 模様は 1 時間ごとに新しくなり、色は時間帯で変わる（壁紙と同じテーマ）
// 吊り飾りは今の風の強さで揺れ方が変わり、大きな輪のまん中には今夜の月が入る
//
// どこかで止まったりエラーになったりしても、読み込み中のままにしない：
// - 風の取得は全体で ENV_LIMIT_MS までしか待たない（間に合わなければいつもの揺れ）
// - 模様づくりでエラーが出たら、その内容をウィジェットに文字で出す（原因を見つけるため）

import * as S from "scripting"
import { PatternView, drawingNow } from "./view"
import { fetchEnv } from "./weather"
import { Env } from "./pattern"

const { Widget, Text, VStack } = S as any

const ENV_LIMIT_MS = 3000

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
  try {
    const size = Widget.displaySize ?? { width: 338, height: 158 }
    step = "weather"
    const env = await envWithin(ENV_LIMIT_MS)
    step = "pattern"
    const d = drawingNow(size.width, size.height, now, env)
    step = "present"
    // 次の「ちょうど○時」に新しい模様にする（風もそのとき読み直す）
    Widget.present(<PatternView d={d} />, { policy: "after", date: nextHour(now) })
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
