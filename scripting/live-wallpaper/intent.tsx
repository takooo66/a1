// ショートカットから実行されたときの入口
// ランダムな模様の Live Photos を作って写真に保存する。
// ショートカット側で「写真を検索」（Live Photos・新しい順・1 枚）→「壁紙の写真を設定」とつなぐ

import * as S from "scripting"
import { makeAndSave } from "./live"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  let message: string
  try {
    const r = await makeAndSave()
    message = `OK ${r.seed}`
  } catch (e: any) {
    message = `エラー: ${e?.message ?? e}`
  }
  Script.exit(Intent?.text ? Intent.text(message) : message)
}

run()
