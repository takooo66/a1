// GitHub（takooo66/a1）から、スクリプトのファイルをまとめて更新する処理。
// 何を更新するかは、リポジトリの scripting/updater/targets.json で決まる
// （name = Scripting でのスクリプト名、folder = リポジトリのフォルダ、branch = 省略すると main）

import * as S from "scripting"

const Script: any = (S as any).Script
const Widget: any = (S as any).Widget
const G: any = globalThis

const REPO = "takooo66/a1"
const MAIN = "main"
// targets.json を探すブランチ。作業中のブランチが消えたら main を見る
const LIST_BRANCHES = ["claude/trusting-keller-d91kvx", MAIN]
const LIST_PATH = "scripting/updater/targets.json"
const DONE_KEY = "updater_done"

// ダウンロードしないファイル（script.json は iPhone 側の名前やアイコンの設定なので触らない）
const SKIP = new Set(["movmeta.ts", "targets.json", "script.json"])

type Target = { name: string; folder: string; branch?: string }
type Tree = { sha: string; files: { path: string; sha: string }[] }
export type Result = { log: string[]; updated: string[]; failed: string[] }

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
async function scriptsRoot(targets: Target[], log: string[]): Promise<string | null> {
  const candidates: string[] = []
  const add = (v: any) => {
    if (typeof v === "string" && v) candidates.push(v)
  }
  try { add(G.FileManager.scriptsDirectory) } catch {}
  // このスクリプト自身の場所の 1 つ上
  for (const k of ["directory", "path", "dir", "scriptDirectory"]) {
    try {
      const v = Script?.[k]
      if (typeof v === "string") add(v.replace(/\/+$/, "").replace(/\/[^/]*$/, ""))
    } catch {}
  }
  try {
    const docs = String(G.FileManager.documentsDirectory).replace(/\/+$/, "")
    add(`${docs}/scripts`)
    add(docs)
  } catch {}
  for (const dir of candidates) {
    try {
      const names = await listDir(dir)
      if (targets.some((t) => names.includes(t.name))) return dir
      log.push(`${dir} の中: ${names.slice(0, 20).join(", ")}`)
    } catch (e: any) {
      log.push(`${dir} を読めない: ${e?.message ?? e}`)
    }
  }
  return null
}

// ブランチの最新のコミットと、その中のファイルの一覧。ブランチがなければ null
async function getTree(branch: string): Promise<Tree | null> {
  // ブランチ名の URL は数分古いことがあるので、コミットを決めてから取る
  const c = await fetch(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(branch)}`)
  if (c.status === 404 || c.status === 422) return null
  if (!c.ok) throw new Error(`GitHub に接続できません（${c.status}）`)
  const sha: string = (await c.json()).sha
  const t = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`)
  if (!t.ok) throw new Error(`ファイルの一覧を取れません（${t.status}）`)
  const files = (await t.json()).tree.filter((f: any) => f.type === "blob")
  return { sha, files }
}

// ブランチのコミットが、すべて main に入っているか（調べられなければ false）
async function inMain(branch: string): Promise<boolean> {
  const r = await fetch(`https://api.github.com/repos/${REPO}/compare/${MAIN}...${encodeURIComponent(branch)}?per_page=1`)
  return r.ok && (await r.json()).ahead_by === 0
}

async function getText(sha: string, path: string): Promise<string> {
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${path}`)
  if (!r.ok) throw new Error(`${path} を取れません（${r.status}）`)
  return await r.text()
}

// force = true なら、変わっていなくても全部入れ直す
export async function update(force = false): Promise<Result> {
  const log: string[] = []
  const updated: string[] = []
  const failed: string[] = []

  const trees = new Map<string, Tree | null>()
  const tree = async (branch: string): Promise<Tree | null> => {
    if (!trees.has(branch)) {
      // 作業中のブランチの中身がすべて main に入っていたら、main の方が新しいので main から取る
      const from = branch !== MAIN && (await inMain(branch)) ? MAIN : branch
      trees.set(branch, from === branch ? await getTree(branch) : await tree(MAIN))
    }
    return trees.get(branch) ?? null
  }

  let targets: Target[] | null = null
  for (const b of LIST_BRANCHES) {
    const t = await tree(b)
    if (!t || !t.files.some((f) => f.path === LIST_PATH)) continue
    targets = JSON.parse(await getText(t.sha, LIST_PATH)).targets
    break
  }
  if (!targets) throw new Error("更新する対象の一覧（targets.json）がありません")

  const root = await scriptsRoot(targets, log)
  if (!root) throw new Error(["スクリプトのフォルダが見つかりません", ...log].join("\n"))

  const done: Record<string, string> = { ...(G.Storage.get(DONE_KEY) ?? {}) }
  for (const { name, folder, branch } of targets) {
    try {
      const dest = `${root}/${name}`
      if (!(await G.FileManager.exists(dest))) {
        log.push(`${name}: Scripting にないので飛ばしました`)
        continue
      }
      const inFolder = (t: Tree | null) =>
        (t?.files ?? []).filter((f) => {
          const file = f.path.slice(folder.length + 1)
          return f.path.startsWith(`${folder}/`) && !file.includes("/") && /\.(tsx?|json)$/.test(file) && !SKIP.has(file)
        })
      // 作業中のブランチが消えていたら main から取る
      let src = await tree(branch ?? MAIN)
      if (!inFolder(src).length) src = await tree(MAIN)
      const files = inFolder(src)
      if (!src || !files.length) throw new Error("リポジトリにファイルがありません")

      const mark = files.map((f) => `${f.path}:${f.sha}`).join("|")
      const pathOf = (f: { path: string }) => `${dest}/${f.path.slice(folder.length + 1)}`
      // 作り直したスクリプトは中身が空なので、印が同じでもファイルがそろっているか見る
      const there = await Promise.all(files.map((f) => G.FileManager.exists(pathOf(f))))
      if (!force && done[name] === mark && there.every(Boolean)) {
        log.push(`${name}: 最新です`)
        continue
      }
      // 途中で通信が切れて新旧が混ざらないように、全部そろってから書き込む
      const sha = src.sha
      const texts = await Promise.all(files.map((f) => getText(sha, f.path)))
      // 書き込みの途中で失敗したら次に必ず入れ直すように、先に印を消しておく
      delete done[name]
      G.Storage.set(DONE_KEY, done)
      for (let i = 0; i < files.length; i++) await writeText(pathOf(files[i]), texts[i])
      done[name] = mark
      G.Storage.set(DONE_KEY, done)
      updated.push(name)
      log.push(`${name}: 更新しました（${files.length} ファイル・${sha.slice(0, 7)}）`)
    } catch (e: any) {
      failed.push(name)
      log.push(`${name}: 失敗 ${e?.message ?? e}`)
    }
  }
  if (updated.length) {
    try { await Widget?.reloadUserWidgets?.() } catch {}
  }
  return { log, updated, failed }
}
