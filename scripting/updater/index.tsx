// 更新用スクリプト（アプリ内で実行したときの画面）
// GitHub（takooo66/a1）から、変わったスクリプトをまとめて更新して、結果を表示する。
// 自動で更新するときは、ショートカットから intent.tsx が実行される

import * as S from "scripting"
import { update } from "./update"

const { List, Navigation, NavigationStack, Section, Text, Button, useEffect, useState } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

function Main() {
  const [log, setLog] = useState([] as string[])
  const [busy, setBusy] = useState(true)

  const go = async (force: boolean) => {
    setBusy(true)
    setLog(["確認しています…"])
    let lines: string[]
    try {
      lines = (await update(force)).log
    } catch (e: any) {
      lines = [`エラー: ${e?.message ?? e}`]
    }
    setLog(lines)
    setBusy(false)
  }

  useEffect(() => { go(false) }, [])

  return (
    <NavigationStack>
      <List navigationTitle="更新">
        <Section>
          {log.map((l: string, i: number) => (
            <Text key={`l-${i}`} font="footnote">{l}</Text>
          ))}
        </Section>
        <Section>
          <Button title="全部入れ直す" action={() => { if (!busy) go(true) }} />
          <Button title="結果をコピー" action={() => G.Pasteboard.setString(log.join("\n"))} />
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
