// 調査用スクリプト（第13弾）
// 静止画の位置を 0.95 秒にしたら、ロック画面で動かなくなった。どこが原因かを 3 枚で確かめる
//   G: 静止画もトラックも 0.5 秒（第12弾と同じ位置）。組み上がりは新しい速さ
//   H: 静止画は 0.95 秒（完成した模様）、トラックはひな形のまま 0.5 秒
//   I: 静止画もトラックも 0.75 秒

import * as S from "scripting"
import { makeAndSave } from "./live"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

async function run() {
  const lines: string[] = []
  const cases: [string, any][] = [
    ["G", { imageStill: 0.5, trackStill: null }],
    ["H", { imageStill: 0.95, trackStill: null }],
    ["I", { imageStill: 0.75, trackStill: 0.75 }],
  ]
  for (const [name, opts] of cases) {
    try {
      const r = await makeAndSave(opts)
      lines.push(`${name}: 保存しました（静止画 ${r.stillTime} 秒）`)
    } catch (e: any) {
      lines.push(`${name}: エラー ${e?.message ?? e}`)
    }
  }
  lines.push("写真アプリの新しい順に I → H → G です")
  try { await G.Pasteboard.setString(lines.join("\n")) } catch {}
  await Navigation.present({
    element: (
      <NavigationStack>
        <List navigationTitle="Live 調査 13">
          <Section>{lines.map((l) => <Text>{l}</Text>)}</Section>
        </List>
      </NavigationStack>
    ),
  })
  Script.exit()
}

run()
