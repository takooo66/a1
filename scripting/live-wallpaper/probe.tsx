// 調査用スクリプト（第14弾）
// ロック画面の Live は、動画の still-image-time（ひな形では 0.5 秒）から最後までしか再生しないらしい
// （画面収録で、組み上がりの最後の少しだけが動いていた）。still-image-time とアニメーションの始まりを変えて 3 枚作る
//   J: still-image-time 0.1 秒、アニメーションは 0.1 秒から
//   K: still-image-time 0.25 秒、アニメーションは 0.25 秒から
//   L: still-image-time 0.5 秒（ひな形のまま）、アニメーションは 0.5 秒から
// どれも静止画は 0.95 秒（完成した模様）

import * as S from "scripting"
import { makeAndSave } from "./live"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

async function run() {
  const lines: string[] = []
  const cases: [string, any][] = [
    ["J", { trackStill: 0.1, start: 0.1 }],
    ["K", { trackStill: 0.25, start: 0.25 }],
    ["L", { trackStill: null, start: 0.5 }],
  ]
  for (const [name, opts] of cases) {
    try {
      const r = await makeAndSave({ imageStill: 0.95, ...opts })
      lines.push(`${name}: 保存しました（静止画 ${r.stillTime} 秒）`)
    } catch (e: any) {
      lines.push(`${name}: エラー ${e?.message ?? e}`)
    }
  }
  lines.push("写真アプリの新しい順に L → K → J です")
  try { await G.Pasteboard.setString(lines.join("\n")) } catch {}
  await Navigation.present({
    element: (
      <NavigationStack>
        <List navigationTitle="Live 調査 14">
          <Section>{lines.map((l) => <Text>{l}</Text>)}</Section>
        </List>
      </NavigationStack>
    ),
  })
  Script.exit()
}

run()
