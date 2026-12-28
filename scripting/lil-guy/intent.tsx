// ショートカット（オートメーション）から実行されたときの入口
// 画面を出さずに、置いてあるウィジェットを全部描き直させる（表情が切りかわる時刻に、閉じた目のまま残らないように）

import * as S from "scripting"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script
const Widget: any = (S as any).Widget

async function run() {
  let message: string
  try {
    await Widget.reloadUserWidgets()
    message = "lil guy のウィジェットを描き直しました"
  } catch (e: any) {
    message = `エラー: ${e?.message ?? e}`
  }
  Script.exit(Intent?.text ? Intent.text(message) : message)
}

run()
