// 金 × チャコールの幾何学グリッド — Scripting (iOS) 用
// 描画は page.ts の HTML（Canvas）。ここでは Web ビューに読み込んで表示するだけ
//
// 操作: タップ → 全体を組み直す

import { Script } from "scripting"
import { HTML } from "./page"

async function run() {
  const controller = new WebViewController()
  try {
    await controller.loadHTML(HTML)
    // 下にスワイプすると閉じる
    await controller.present({ navigationTitle: "Geometric" })
  } finally {
    controller.dispose()
    Script.exit()
  }
}

run()
