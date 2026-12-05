// 金の幾何学模様のウィジェット（中サイズ向け。小・大でも表示はできる）
// 模様は 1 時間ごとに新しくなり、色は時間帯で変わる（壁紙と同じテーマ）
// 吊り飾りは今の風の強さで揺れ方が変わり、大きな輪のまん中には今夜の月が入る

import * as S from "scripting"
import { PatternView, drawingNow } from "./view"
import { fetchEnv } from "./weather"

const { Widget } = S as any

async function run() {
  const size = Widget.displaySize ?? { width: 338, height: 158 }
  const now = new Date()
  const env = await fetchEnv()
  const d = drawingNow(size.width, size.height, now, env)
  // 次の「ちょうど○時」に新しい模様にする（風もそのとき読み直す）
  const next = new Date(now)
  next.setMinutes(0, 0, 0)
  next.setHours(next.getHours() + 1)
  Widget.present(<PatternView d={d} />, { policy: "after", date: next })
}

run()
