// 設定のバックアップ。分類・アプリ・見た目・背景の画像を 1 つのファイルにまとめ、「ファイル」アプリに保存する

import {
  Group, HubFont, MAX_GROUPS, loadFont, loadGroups, loadHaptic, loadHomeMode, loadSide, loadTheme,
  saveFont, saveGroups, saveHaptic, saveHomeMode, saveSide, saveTheme,
} from "./apps"
import { homeImageBase64, loadBackdrop, restoreHomeImage, saveBackdrop } from "./backdrop"

const G: any = globalThis
const KIND = "SideLauncher"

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
  if (b?.kind !== KIND || !Array.isArray(b.groups) || !b.groups.length || !b.groups.every(isGroup)) {
    throw new Error("SideLauncher のバックアップではないようです")
  }
  return b
}

export async function applyBackup(b: Backup) {
  // 失敗するかもしれない画像を先に戻し、だめなら設定も変えない
  if (isText(b.image)) await restoreHomeImage(b.image as string)
  saveGroups(b.groups.slice(0, MAX_GROUPS))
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
