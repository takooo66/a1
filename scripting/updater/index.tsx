// 更新用スクリプト
// GitHub（takooo66/a1）から、スクリプトのファイルをまとめてダウンロードして上書きする。
// 1 ファイルずつコピーして貼り付ける手間をなくすためのもの
//
// 上書き先は、Scripting のスクリプトのフォルダの中の、TARGETS に書いた名前のスクリプト

import * as S from "scripting"

const { List, Navigation, NavigationStack, Section, Text, Button } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

const REPO = "takooo66/a1"
const BRANCH = "claude/scriptable-scripting-comparison-tchiip"

// Scripting でのスクリプト名 → リポジトリのフォルダ
const TARGETS: { name: string; folder: string }[] = [
  { name: "LiveWallpaper", folder: "scripting/live-wallpaper" },
  { name: "GoldWidget", folder: "scripting/gold-widget" },
]

// ダウンロードしないファイル
const SKIP = new Set(["README.md", "FEATURES.md", "movmeta.ts"])

type Log = string[]

async function writeText(path: string, text: string) {
  try {
    await G.FileManager.writeAsString(path, text)
  } catch {
    await G.FileManager.writeAsBytes(path, new TextEncoder().encode(text))
  }
}

async function listDir(dir: string): Promise<string[]> {
  try {
    return await G.FileManager.readDirectory(dir)
  } catch {
    return await G.FileManager.contentsOfDirectory(dir)
  }
}

// スクリプトが置かれているフォルダを探す
async function scriptsRoot(log: Log): Promise<string | null> {
  const candidates: string[] = []
  const add = (label: string, v: any) => {
    if (typeof v === "string" && v) {
      log.push(`候補 ${label}: ${v}`)
      candidates.push(v)
    }
  }
  try { add("FileManager.scriptsDirectory", G.FileManager.scriptsDirectory) } catch {}
  // このスクリプト自身の場所の 1 つ上
  for (const k of ["directory", "path", "dir", "scriptDirectory"]) {
    try {
      const v = Script?.[k]
      if (typeof v === "string") add(`Script.${k} の親`, v.replace(/\/+$/, "").replace(/\/[^/]*$/, ""))
    } catch {}
  }
  try {
    const docs = String(G.FileManager.documentsDirectory).replace(/\/+$/, "")
    add("Documents/scripts", `${docs}/scripts`)
    add("Documents", docs)
  } catch {}
  for (const dir of candidates) {
    try {
      const names: string[] = await listDir(dir)
      if (TARGETS.some((t) => names.includes(t.name))) return dir
      log.push(`  ${dir} の中: ${names.slice(0, 20).join(", ")}`)
    } catch (e: any) {
      log.push(`  ${dir} を読めない: ${e?.message ?? e}`)
    }
  }
  return null
}

async function update(): Promise<Log> {
  const log: Log = []
  const root = await scriptsRoot(log)
  if (!root) {
    log.push("スクリプトのフォルダが見つかりませんでした。この画面の内容を送ってください")
    return log
  }
  log.push(`スクリプトのフォルダ: ${root}`)
  // ブランチ名の URL は数分キャッシュされて古いファイルが来ることがあるので、最新のコミットを指定して取る
  const cr = await fetch(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(BRANCH)}`)
  const sha: string = cr.ok ? (await cr.json()).sha : BRANCH
  log.push(`取得するコミット: ${String(sha).slice(0, 7)}`)
  for (const t of TARGETS) {
    const dest = `${root}/${t.name}`
    if (!(await G.FileManager.exists(dest))) {
      log.push(`${t.name}: スクリプトがありません（先に Scripting で同じ名前のスクリプトを作ってください）`)
      continue
    }
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${t.folder}?ref=${encodeURIComponent(sha)}`)
    if (!res.ok) {
      log.push(`${t.name}: 一覧を取れません（${res.status}）`)
      continue
    }
    const list: any[] = await res.json()
    for (const f of list) {
      if (f.type !== "file" || SKIP.has(f.name) || !/\.(tsx?|json)$/.test(f.name)) continue
      try {
        const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${t.folder}/${f.name}`)
        if (!r.ok) throw new Error(String(r.status))
        const text = await r.text()
        await writeText(`${dest}/${f.name}`, text)
        log.push(`${t.name}/${f.name}: 更新（${text.length} 文字）`)
      } catch (e: any) {
        log.push(`${t.name}/${f.name}: 失敗 ${e?.message ?? e}`)
      }
    }
  }
  log.push("完了しました")
  return log
}

function ResultView({ log }: { log: Log }) {
  return (
    <NavigationStack>
      <List navigationTitle="更新">
        <Section footer={<Text>この内容はクリップボードにコピー済みです</Text>}>
          {log.map((l) => (
            <Text font="footnote">{l}</Text>
          ))}
        </Section>
        <Section>
          <Button title="閉じる" action={() => Navigation.dismiss()} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  let log: Log
  try {
    log = await update()
  } catch (e: any) {
    log = [`エラー: ${e?.message ?? e}`]
  }
  try { await G.Pasteboard.setString(log.join("\n")) } catch {}
  await Navigation.present({ element: <ResultView log={log} /> })
  Script.exit()
}

run()
