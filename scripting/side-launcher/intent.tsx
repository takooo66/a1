// ショートカットの「インテントスクリプト実行」で間違って実行されたときの案内。
// この実行方法では画面を出せないので、正しい呼び出し方を返す

import * as S from "scripting"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

const message = "この方法ではランチャーを出せません。「URL を開く」で scripting://run_single/SideLauncher を開いてください"
Script.exit(Intent?.text ? Intent.text(message) : message)
