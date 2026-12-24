// ショートカット（オートメーション）から実行されたときの入口。
// 画面を出さずに、変わったスクリプトだけを更新して、結果の文をショートカットに返す

import * as S from "scripting"
import { update } from "./update"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  let message: string
  try {
    const r = await update()
    const parts: string[] = []
    if (r.updated.length) parts.push(`更新しました: ${r.updated.join("、")}`)
    if (r.failed.length) parts.push(`失敗しました: ${r.failed.join("、")}`)
    message = parts.join("\n") || "すべて最新です"
  } catch (e: any) {
    message = `エラー: ${e?.message ?? e}`
  }
  Script.exit(Intent?.text ? Intent.text(message) : message)
}

run()
