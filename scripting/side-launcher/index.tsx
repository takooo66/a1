// アプリの中や URL（scripting://run_single/SideLauncher）から実行されたときの入口

import * as S from "scripting"
import { showLauncher } from "./launcher"

async function run() {
  await showLauncher((S as any).Script.queryParameters?.group)
  ;(S as any).Script.exit()
}

run()
