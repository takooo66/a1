// アプリ内で実行したときの画面
//   「1 枚作る」: ランダムな模様の Live Photos を 1 枚作って写真に保存する
//   「調査」: probe.ts の調査を実行する（ファイルを入れ替えなくてよいように、ここから呼ぶ）
// 最初の 1 回は、ひな形（ロック画面で動く Live Photos）を選んでもらう

import * as S from "scripting"
import { hasTemplate, makeAndSave, pickTemplate } from "./live"
import { runProbe } from "./probe"

const { Button, List, Navigation, NavigationStack, Section, Text, useState } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

async function ensureTemplate(lines: string[]) {
  if (await hasTemplate()) return
  await G.Dialog?.alert?.({
    title: "ひな形を選んでください",
    message: "ロック画面の Live 壁紙で動く Live Photos（intoLive で作ったものなど）を 1 枚選んでください。最初の 1 回だけです",
  })
  if (!(await pickTemplate())) throw new Error("写真が選ばれませんでした")
  lines.push("ひな形を保存しました")
}

async function makeOne(): Promise<string[]> {
  const lines: string[] = []
  await ensureTemplate(lines)
  const t0 = Date.now()
  const r = await makeAndSave()
  lines.push(`写真に保存しました（${((Date.now() - t0) / 1000).toFixed(1)}秒）`)
  lines.push(`模様の番号: ${r.seed}`)
  lines.push("写真アプリの一番新しい写真を、ロック画面の Live 壁紙にできます")
  return lines
}

// 時間帯ごとのテーマで 1 枚ずつ（深夜・明け方・昼・夕方・夜）。
// ショートカットの「壁紙の写真を設定」では Live にならないので、これを手で Live 壁紙に登録しておき、
// オートメーションの「壁紙を切り替え」で時刻ごとに切り替える
const THEMES = [
  { hour: 2, label: "深夜" },
  { hour: 7, label: "明け方" },
  { hour: 12, label: "昼" },
  { hour: 17, label: "夕方" },
  { hour: 21, label: "夜" },
]

async function makeFive(): Promise<string[]> {
  const lines: string[] = []
  await ensureTemplate(lines)
  const t0 = Date.now()
  for (const t of THEMES) {
    const r = await makeAndSave({ hour: t.hour })
    lines.push(`${t.label}: 保存しました（模様の番号 ${r.seed}）`)
  }
  lines.push(`5 枚できました（${((Date.now() - t0) / 1000).toFixed(1)}秒）`)
  lines.push("写真アプリの新しい 5 枚が、古い順に 深夜・明け方・昼・夕方・夜 です")
  return lines
}

function Main() {
  const [lines, setLines] = useState([] as string[])
  const [busy, setBusy] = useState(false)
  const go = async (fn: () => Promise<string[]>) => {
    if (busy) return
    setBusy(true)
    setLines(["作っています…"])
    let out: string[]
    try {
      out = await fn()
    } catch (e: any) {
      out = [`エラー: ${e?.message ?? e}`]
    }
    try { await G.Pasteboard.setString(out.join("\n")) } catch {}
    setLines(out)
    setBusy(false)
  }
  return (
    <NavigationStack>
      <List navigationTitle="Live 壁紙">
        <Section>
          <Button title="1 枚作る" systemImage="sparkles" action={() => go(makeOne)} />
          <Button title="時間帯ごとに 5 枚作る" systemImage="clock" action={() => go(makeFive)} />
          <Button
            title="調査（今回のテスト）"
            systemImage="testtube.2"
            action={() => go(async () => { const l: string[] = []; await ensureTemplate(l); return [...l, ...(await runProbe())] })}
          />
        </Section>
        {lines.length ? (
          <Section footer={<Text>この内容はクリップボードにコピー済みです</Text>}>
            {lines.map((l: string) => (
              <Text>{l}</Text>
            ))}
          </Section>
        ) : null}
        <Section>
          <Button title="閉じる" action={() => Navigation.dismiss()} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present({ element: <Main /> })
  Script.exit()
}

run()
