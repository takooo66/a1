// ランチャーに出すアプリの一覧と、アイコンの取得・保存

const G: any = globalThis

export type App = {
  name: string
  url: string // 開くときの URL スキーム
  storeId?: number // App Store の ID（アイコンの取得に使う）
  icon?: string // アイコン画像の URL（取得したら保存される）
  symbol?: string // アイコン画像がないときの SF Symbols
  color?: string // 同じく背景の色
}

export type Side = "right" | "left"

const APPS_KEY = "side_launcher_apps"
const SIDE_KEY = "side_launcher_side"

// 選べるアプリ。最初は先頭の DEFAULT_COUNT 個が入る
export const PRESETS: App[] = [
  { name: "LINE", url: "line://", storeId: 443904275 },
  { name: "YouTube", url: "youtube://", storeId: 544007664 },
  { name: "X", url: "twitter://", storeId: 333903271 },
  { name: "Instagram", url: "instagram://", storeId: 389801252 },
  { name: "Notion", url: "notion://", storeId: 1232780281 },
  { name: "Claude", url: "claude://", storeId: 6473753684 },
  { name: "GitHub", url: "github://", storeId: 1477376905 },
  { name: "写真", url: "photos-redirect://", symbol: "photo.on.rectangle.angled", color: "#F2A33A" },
  { name: "Spotify", url: "spotify://", storeId: 324684580 },
  { name: "Google マップ", url: "comgooglemaps://", storeId: 585027354 },
  { name: "Gmail", url: "googlegmail://", storeId: 422689480 },
  { name: "Chrome", url: "googlechrome://", storeId: 535886823 },
  { name: "マップ", url: "maps://", symbol: "map.fill", color: "#3FA65A" },
  { name: "ミュージック", url: "music://", symbol: "music.note", color: "#E8405A" },
  { name: "カレンダー", url: "calshow://", symbol: "calendar", color: "#D9453C" },
  { name: "メール", url: "message://", symbol: "envelope.fill", color: "#2F80ED" },
  { name: "メッセージ", url: "sms://", symbol: "message.fill", color: "#34B759" },
  { name: "メモ", url: "mobilenotes://", symbol: "note.text", color: "#D9A514" },
  { name: "ショートカット", url: "shortcuts://", symbol: "square.stack.3d.up.fill", color: "#5B5BD6" },
]
const DEFAULT_COUNT = 8

export function loadApps(): App[] {
  const saved = G.Storage.get(APPS_KEY)
  return Array.isArray(saved) ? saved : PRESETS.slice(0, DEFAULT_COUNT)
}

export function saveApps(apps: App[]) {
  G.Storage.set(APPS_KEY, apps)
}

export function loadSide(): Side {
  return G.Storage.get(SIDE_KEY) === "left" ? "left" : "right"
}

export function saveSide(side: Side) {
  G.Storage.set(SIDE_KEY, side)
}

// まだアイコンの URL がないアプリの分を、App Store からまとめて取る。
// 変化がなければ null を返す
export async function fetchIcons(apps: App[]): Promise<App[] | null> {
  const ids = apps.filter((a) => a.storeId && !a.icon).map((a) => a.storeId)
  if (!ids.length) return null
  const res = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(",")}&country=jp`)
  if (!res.ok) return null
  const results: any[] = (await res.json()).results ?? []
  let changed = false
  const next = apps.map((a) => {
    const hit = a.icon ? null : results.find((r) => r.trackId === a.storeId)
    if (!hit?.artworkUrl512 && !hit?.artworkUrl100) return a
    changed = true
    return { ...a, icon: hit.artworkUrl512 ?? hit.artworkUrl100 }
  })
  return changed ? next : null
}

// App Store をアプリ名で検索する（URL スキームは App Store からは分からない）
export async function searchStore(term: string): Promise<App[]> {
  const q = encodeURIComponent(term)
  const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=software&country=jp&limit=8`)
  if (!res.ok) throw new Error(`検索できませんでした（${res.status}）`)
  const results: any[] = (await res.json()).results ?? []
  return results.map((r) => ({
    name: String(r.trackName).split(/\s*[-–—:：|｜]\s*/)[0],
    url: PRESETS.find((p) => p.storeId === r.trackId)?.url ?? "",
    storeId: r.trackId,
    icon: r.artworkUrl512 ?? r.artworkUrl100,
  }))
}
