// 金の幾何学模様のウィジェット（中サイズ向け。小・大でも表示はできる）
// 模様は 1 時間ごとに新しくなり、色は時間帯で変わる（壁紙と同じテーマ）

import * as S from "scripting"
import { PatternView, drawingNow } from "./view"

const { Widget } = S as any

function run() {
  const size = Widget.displaySize ?? { width: 338, height: 158 }
  const now = new Date()
  const d = drawingNow(size.width, size.height, now)
  // 次の「ちょうど○時」に新しい模様にする
  const next = new Date(now)
  next.setMinutes(0, 0, 0)
  next.setHours(next.getHours() + 1)
  Widget.present(<PatternView d={d} />, { policy: "after", date: next })
}

run()
