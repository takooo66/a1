// ショートカットのアクションから実行されたときの入口。
// 「スクリプトをアプリで実行」ならランチャーを出して、結果（ホームに戻すときは "home"）を返す

import * as S from "scripting"
import { showLauncher } from "./launcher"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  let answer: string
  try {
    answer = await showLauncher()
  } catch (e: any) {
    // 画面を出せない実行方法だったとき
    answer = `ランチャーを出せませんでした。「スクリプトをアプリで実行」を使ってください（${e?.message ?? e}）`
  }
  Script.exit(Intent?.text ? Intent.text(answer) : answer)
}

run()
