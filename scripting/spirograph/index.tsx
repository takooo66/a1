// モノクロのスピログラフ — Scripting (iOS) 用
// 描画は page.ts の HTML（Canvas）。ここでは Web ビューに読み込んで表示するだけ
//
// 操作: タップ → 次の模様 / 長押し → 歯車を表示

import { Script } from "scripting"
import { HTML } from "./page"

async function run() {
  const controller = new WebViewController()
  try {
    await controller.loadHTML(HTML)
    // 下にスワイプすると閉じる
    await controller.present({ navigationTitle: "Spirograph" })
  } finally {
    controller.dispose()
    Script.exit()
  }
}

run()
