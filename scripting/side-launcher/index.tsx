// アプリの中や URL（scripting://run_single/SideLauncher）から実行されたときの入口

import * as S from "scripting"
import { showLauncher } from "./launcher"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  const answer = await showLauncher()
  Script.exit(Intent?.text ? Intent.text(answer) : answer)
}

run()
