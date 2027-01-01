// ウィジェットのボタンから実行される動き（AppIntent）
// ロック画面の目をタップすると、置いてあるウィジェットを描き直させる（時間帯の顔に追いつかせる）

import * as S from "scripting"

const { AppIntentManager, AppIntentProtocol } = S as any
const Widget: any = (S as any).Widget

export const WakeIntent = AppIntentManager.register({
  name: "LilGuyWake",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try { await Widget.reloadUserWidgets() } catch {
      try { Widget.reloadAll() } catch {}
    }
  },
})
