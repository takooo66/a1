// アプリ内で実行したときの画面：ウィジェットのプレビューを出す

import * as S from "scripting"
import { fetchNow } from "./weather"

const { Navigation, NavigationStack, List, Section, Button, Text, Widget } = S as any
const Script: any = (S as any).Script

function Main() {
  return (
    <NavigationStack>
      <List navigationTitle="lil guy">
        <Section footer={<Text>パラメータに「22時」「雨」などと入れると、その時刻・天気でためせます</Text>}>
          <Button title="ロック画面（横長）のプレビュー" systemImage="lock.rectangle" action={() => Widget.preview({ family: "accessoryRectangular" })} />
          <Button title="ロック画面（丸）のプレビュー" systemImage="circle" action={() => Widget.preview({ family: "accessoryCircular" })} />
          <Button title="ホーム画面（小）のプレビュー" systemImage="square" action={() => Widget.preview({ family: "systemSmall" })} />
          <Button title="ホーム画面（中）のプレビュー" systemImage="rectangle" action={() => Widget.preview({ family: "systemMedium" })} />
        </Section>
        <Section>
          <Button title="閉じる" action={() => Navigation.dismiss()} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  // ロック画面の目をタップして開いたとき（scripting://run/LilGuyLock?wake=1）は、描き直すだけで閉じる
  const q: any = (Script as any).queryParameters ?? {}
  if (q.wake) {
    try { await fetchNow() } catch {}
    try { await Widget.reloadUserWidgets() } catch {}
    Script.exit()
    return
  }
  // 天気を取りに行って保存する（ロック画面のウィジェットは取りに行かず、保存した天気を使うため）
  try { await fetchNow() } catch {}
  // 置いてあるウィジェットを描き直させる（更新したあと、すぐ新しい表示にするため）
  try { await Widget.reloadUserWidgets() } catch {}
  await Navigation.present({ element: <Main /> })
  Script.exit()
}

run()
