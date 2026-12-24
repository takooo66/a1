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

// ホイールの 1 区画。選ぶと、中のアプリが外側に扇形に広がる
export type Group = {
  name: string
  symbol: string // SF Symbols
  apps: App[]
}

export type Side = "right" | "left"

const APPS_KEY = "side_launcher_apps"
const GROUPS_KEY = "side_launcher_groups"
const SIDE_KEY = "side_launcher_side"
const HOME_KEY = "side_launcher_home"

// 選べるアプリ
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
  { name: "Google ドライブ", url: "googledrive://", storeId: 507874739 },
  { name: "Google カレンダー", url: "googlecalendar://", storeId: 909319292 },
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
const OLD_DEFAULT_COUNT = 8 // 1 列だった版で最初に入っていた数

const DEFAULT_GROUPS: { name: string; symbol: string; apps: string[] }[] = [
  { name: "SNS", symbol: "bubble.left.and.bubble.right.fill", apps: ["LINE", "X", "Instagram"] },
  { name: "見る", symbol: "play.fill", apps: ["YouTube", "写真", "Spotify", "ミュージック"] },
  { name: "作業", symbol: "wrench.and.screwdriver.fill", apps: ["Notion", "Claude", "GitHub", "メモ", "ショートカット"] },
  { name: "連絡", symbol: "envelope.fill", apps: ["メッセージ", "メール", "Gmail", "カレンダー"] },
  { name: "調べる", symbol: "magnifyingglass", apps: ["Chrome", "Google マップ", "マップ"] },
]

export function loadGroups(): Group[] {
  const saved = G.Storage.get(GROUPS_KEY)
  if (Array.isArray(saved) && saved.length) return saved
  // 1 列だった版で外したアプリは入れず、自分で足したアプリは「その他」に入れる
  const old: App[] | null = G.Storage.get(APPS_KEY)
  const had = Array.isArray(old) ? old : null
  const removed = (p: App) =>
    !!had && PRESETS.indexOf(p) < OLD_DEFAULT_COUNT && !had.some((a) => a.name === p.name)
  const groups: Group[] = DEFAULT_GROUPS.map((g) => ({
    ...g,
    apps: PRESETS.filter((p) => g.apps.includes(p.name) && !removed(p)).map(
      (p) => had?.find((a) => a.name === p.name) ?? p,
    ),
  }))
  const own = (had ?? []).filter((a) => !PRESETS.some((p) => p.name === a.name))
  if (own.length) groups.push({ name: "その他", symbol: "star.fill", apps: own })
  return groups
}

export function saveGroups(groups: Group[]) {
  G.Storage.set(GROUPS_KEY, groups)
}

export function loadSide(): Side {
  return G.Storage.get(SIDE_KEY) === "left" ? "left" : "right"
}

export function saveSide(side: Side) {
  G.Storage.set(SIDE_KEY, side)
}

// 何もない所をタップしたときの動き
//   result: 裏で待っているショートカットに伝えて閉じる。ショートカットがホーム画面に戻す
//   url: GoHome というショートカットを開いて戻る（ショートカットの画面が一瞬見える）
//   none: 閉じるだけ
export type HomeMode = "result" | "url" | "none"

export function loadHomeMode(): HomeMode {
  const v = G.Storage.get(HOME_KEY)
  if (v === false) return "none" // 前の版の「閉じるだけ」
  return v === "url" || v === "none" ? v : "result"
}

export function saveHomeMode(mode: HomeMode) {
  G.Storage.set(HOME_KEY, mode)
}

// まだアイコンの URL がないアプリの分を、App Store からまとめて取る。
// 変化がなければ null を返す
export async function fetchIcons(groups: Group[]): Promise<Group[] | null> {
  const ids = groups.flatMap((g) => g.apps).filter((a) => a.storeId && !a.icon).map((a) => a.storeId)
  if (!ids.length) return null
  const res = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(",")}&country=jp`)
  if (!res.ok) return null
  const results: any[] = (await res.json()).results ?? []
  let changed = false
  const fill = (a: App): App => {
    const hit = a.icon ? null : results.find((r) => r.trackId === a.storeId)
    const icon = hit?.artworkUrl512 ?? hit?.artworkUrl100
    if (!icon) return a
    changed = true
    return { ...a, icon }
  }
  const next = groups.map((g) => ({ ...g, apps: g.apps.map(fill) }))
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
