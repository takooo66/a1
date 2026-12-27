// 設定のバックアップ。分類・アプリ・見た目・背景の画像を 1 つのファイルにまとめ、「ファイル」アプリに保存する

import {
  App, Group, HubFont, MAX_GROUPS, PRESETS, appGroups, loadFont, loadGroups, loadHaptic, loadHomeMode, loadSide, loadTheme,
  saveFont, saveGroups, saveHaptic, saveHomeMode, saveSide, saveTheme,
} from "./apps"
import { homeImageBase64, loadBackdrop, restoreHomeImage, saveBackdrop } from "./backdrop"

const G: any = globalThis
const KIND = "SideLauncher"
const SORT_KIND = "SideLauncherSort" // 並べ方だけのファイル。見た目や背景は変えない

const isText = (x: any) => typeof x === "string"
const isGroup = (g: any): g is Group =>
  !!g && isText(g.name) && isText(g.symbol) && Array.isArray(g.apps) && g.apps.every((a: any) => a && isText(a.name) && isText(a.url))
const isFont = (f: any): f is HubFont => !!f && isText(f.label) && isText(f.latin) && isText(f.ja)

export type Backup = { kind: string; version: number; savedAt: string; image: string | null; [key: string]: any }

const two = (n: number) => String(n).padStart(2, "0")
const day = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`

// 閉じただけのときはエラーにしない
const cancelled = (e: any) => /cancel/i.test(String(e?.message ?? e))

// 保存先を選んで書き出す。やめたら false
export async function exportBackup(): Promise<boolean> {
  const backup: Backup = {
    kind: KIND,
    version: 1,
    savedAt: day(new Date()),
    groups: loadGroups(),
    side: loadSide(),
    theme: loadTheme(),
    font: loadFont(),
    haptic: loadHaptic(),
    home: loadHomeMode(),
    backdrop: loadBackdrop(),
    image: await homeImageBase64(),
  }
  const text = JSON.stringify(backup)
  const data = G.Data.fromRawString?.(text) ?? G.Data.fromString?.(text)
  if (!data) throw new Error("ファイルを作れませんでした")
  try {
    const paths = await G.DocumentPicker.exportFiles({ files: [{ data, name: `SideLauncher-${backup.savedAt}.json` }] })
    return Array.isArray(paths) ? paths.length > 0 : !!paths
  } catch (e) {
    if (cancelled(e)) return false
    throw e
  }
}

// ファイルを選んで中身を確かめる。まだ何も書き換えない。やめたら null
export async function readBackup(): Promise<Backup | null> {
  let paths: string[] | null
  try {
    paths = await G.DocumentPicker.pickFiles({ types: ["public.json"] })
  } catch (e) {
    if (cancelled(e)) return null
    throw e
  }
  if (!paths?.length) return null
  let b: any
  try {
    b = JSON.parse(await G.FileManager.readAsString(paths[0]))
  } catch {
    throw new Error("ファイルを読み込めませんでした")
  } finally {
    try { G.DocumentPicker.stopAcessingSecurityScopedResources?.() } catch {}
  }
  if (b?.kind === SORT_KIND && isPlan(b.groups)) return b
  if (b?.kind !== KIND || !Array.isArray(b.groups) || !b.groups.length || !b.groups.every(isGroup)) {
    throw new Error("SideLauncher のバックアップではないようです")
  }
  return b
}

// 並べ方のファイル。項目は「すぐ追加できるアプリ」の名前か、URL まで書いたアプリ。
// optional のものは、もう入っているときだけ動かす
type PlanItem = { name: string; optional?: boolean } & Partial<App>
type Plan = { name: string; symbol: string; apps: PlanItem[] }[]

const isPlan = (p: any): p is Plan =>
  Array.isArray(p) && p.length > 0 && p.length <= MAX_GROUPS &&
  p.every((g: any) => g && isText(g.name) && isText(g.symbol) && Array.isArray(g.apps) && g.apps.every((a: any) => a && isText(a.name)))

export const isSort = (b: Backup) => b.kind === SORT_KIND

const same = (a: Partial<App>, b: Partial<App>) =>
  a.name === b.name || (!!a.storeId && a.storeId === b.storeId) || (!!a.url && a.url === b.url)

// 今のアプリを 1 つも消さずに、並べ方のとおりに分け直す
export function sortGroups(all: Group[], plan: Plan): Group[] {
  const now = appGroups(all)
  const used = new Set<App>()
  const next: Group[] = plan.map((g) => ({
    name: g.name,
    symbol: now.find((n) => n.name === g.name)?.symbol ?? g.symbol,
    money: now.find((n) => n.name === g.name)?.money,
    apps: g.apps.flatMap(({ optional, ...item }) => {
      const app = { ...PRESETS.find((p) => p.name === item.name), ...item }
      const had = now.flatMap((n) => n.apps).filter((a) => !used.has(a) && same(a, app))
      const pick = had.find((a) => a.url === app.url) ?? had.find((a) => !!a.storeId && a.storeId === app.storeId) ?? had[0]
      // まとめるのは URL も同じものだけ。名前が同じだけのものは、元の分類に残す
      had.filter((a) => a.url === pick?.url).forEach((a) => used.add(a))
      if (pick) return [pick] // 自分で直した URL や記号を残す
      return !optional && app.url ? [app as App] : []
    }),
  }))
  // 並べ方に書かれていないアプリは、元の分類に残す
  for (const g of now) {
    const rest = g.apps.filter((a) => !used.has(a))
    const to = next.find((n) => n.name === g.name)
    if (to) to.apps.push(...rest)
    else if ((rest.length || g.money) && next.length < MAX_GROUPS) next.push({ ...g, apps: rest })
    else {
      const end = next[next.length - 1]
      end.apps.push(...rest)
      end.money ??= g.money
    }
  }
  return [...next.filter((g) => g.apps.length || g.money), ...all.filter((g) => g.kind)]
}

export async function applyBackup(b: Backup) {
  if (isSort(b)) return saveGroups(sortGroups(loadGroups(), b.groups))
  // 失敗するかもしれない画像を先に戻し、だめなら設定も変えない
  if (isText(b.image)) await restoreHomeImage(b.image as string)
  saveGroups(b.groups.slice(0, MAX_GROUPS + 1)) // 1 は「今日」の分
  saveSide(b.side === "left" ? "left" : "right")
  saveTheme(b.theme === "gold" ? "gold" : "silver")
  if (isFont(b.font)) saveFont(b.font)
  if (isText(b.haptic)) saveHaptic(b.haptic)
  if (["result", "url", "none"].includes(b.home)) saveHomeMode(b.home)
  const d = b.backdrop
  if (d && typeof d.dim === "number" && typeof d.blur === "number") {
    saveBackdrop({ mode: d.mode === "home" ? "home" : "sky", dim: d.dim, blur: d.blur, shade: d.shade !== false })
  }
}
