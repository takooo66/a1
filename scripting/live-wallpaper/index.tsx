// アプリ内で実行したときの画面
// 最初の 1 回は、ひな形（ロック画面で動く Live Photos）を選んでもらう。
// そのあと、ランダムな模様の Live Photos を 1 枚作って写真に保存する

import * as S from "scripting"
import { hasTemplate, makeAndSave, pickTemplate } from "./live"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

function ResultView({ lines }: { lines: string[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 壁紙">
        <Section>
          {lines.map((l) => (
            <Text>{l}</Text>
          ))}
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  const lines: string[] = []
  try {
    if (!(await hasTemplate())) {
      await G.Dialog?.alert?.({
        title: "ひな形を選んでください",
        message: "ロック画面の Live 壁紙で動く Live Photos（intoLive で作ったものなど）を 1 枚選んでください。最初の 1 回だけです",
      })
      if (!(await pickTemplate())) throw new Error("写真が選ばれませんでした")
      lines.push("ひな形を保存しました")
    }
    const t0 = Date.now()
    const r = await makeAndSave()
    lines.push(`写真に保存しました（${((Date.now() - t0) / 1000).toFixed(1)}秒）`)
    lines.push(`模様の番号: ${r.seed}`)
    lines.push(`静止画の位置: ${r.stillTime} 秒（0.9 秒くらいなら完成した模様）`)
    lines.push("写真アプリの一番新しい写真を、ロック画面の Live 壁紙にできます")
  } catch (e: any) {
    lines.push(`エラー: ${e?.message ?? e}`)
  }
  await Navigation.present({ element: <ResultView lines={lines} /> })
  Script.exit()
}

run()
