// ショートカットの「インテントスクリプト実行」から実行されたときの入口。
// 画面は出さず、先に開いたランチャーが終わるのを待って、終わり方を返す。
// "home" = ホームに戻す / "app" = アプリを開いた / "close" = 閉じただけ / アプリの名前 = そのアプリを開いてほしい / "timeout" = 待ちきれなかった

import * as S from "scripting"
import { waitEnding } from "./signal"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  const ending = await waitEnding(24000)
  Script.exit(Intent?.text ? Intent.text(ending) : ending)
}

run()
