// アプリ内で実行したときは、中サイズのプレビューを出す
// （ホーム画面に置くには、Scripting のウィジェットを置いて、スクリプトに GoldWidget を選ぶ）

import * as S from "scripting"

const { Widget } = S as any
const Script: any = (S as any).Script

async function run() {
  await Widget.preview({ family: "systemMedium" })
  Script.exit()
}

run()
