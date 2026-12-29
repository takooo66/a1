// ランチャーに出すアプリの一覧と、アイコンの取得・保存

import * as S from "scripting"

const G: any = globalThis

export type App = {
  name: string
  url: string // 開くときの URL スキーム
  alt?: string[] // url で開けないときに順に試す URL
  storeId?: number // App Store の ID（アイコンの取得に使う）
  icon?: string // アイコン画像の URL（取得したら保存される）
  symbol?: string // アイコン画像がないときの SF Symbols
  color?: string // 同じく背景の色
  relay?: boolean // 待っているショートカットに、開くのを頼む（signal.ts の askOpen）
  glyph?: string // 線画の記号（art.ts の GLYPHS の名前）。ショートカットやサイトで使う
}

// ホイールの 1 区画。選ぶと、中のアプリが外側に扇形に広がる
export type Group = {
  name: string
  symbol: string // SF Symbols
  apps: App[]
  kind?: "weather" // 「今日」。アプリの代わりに予定と天気を出す
  route?: any // 経路のページ（Go）。アプリの代わりに出す
  money?: "first" | "last" // 家計簿も出す。アプリのページより前か後か
}

export type Side = "right" | "left"

const APPS_KEY = "side_launcher_apps"
const GROUPS_KEY = "side_launcher_groups"
const SIDE_KEY = "side_launcher_side"
const FONT_KEY = "side_launcher_font"
const THEME_KEY = "side_launcher_theme"
const SHOW_KEY = "side_launcher_show"
// アプリを開くときの演出
export const loadShow = (): boolean => G.Storage.get(SHOW_KEY) !== false
export const saveShow = (on: boolean) => G.Storage.set(SHOW_KEY, on)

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
  { name: "ChatGPT", url: "chatgpt://", alt: ["https://chatgpt.com/"], storeId: 6448311069 },
  { name: "Gemini", url: "googlegemini://", alt: ["https://gemini.google.com/app"], storeId: 6477489729 },
  { name: "Copilot", url: "ms-copilot://", alt: ["https://copilot.microsoft.com/"], storeId: 541164041 },
  { name: "Slack", url: "slack://", storeId: 618783545 },
  { name: "Teams", url: "msteams://", storeId: 1113153706 },
  { name: "Netflix", url: "nflx://", alt: ["https://www.netflix.com/browse"], storeId: 363590051 },
  { name: "BeReal", url: "bereal://", alt: ["https://bere.al/"], storeId: 1459645446 },
  // setlog.kr がこのリンクをアプリで開くように登録している（招待コードは付けない）
  { name: "Setlog", url: "https://setlog.kr/invite", storeId: 6587576438 },
  { name: "写真", url: "photos-redirect://", symbol: "photo.on.rectangle.angled", color: "#F2A33A" },
  { name: "Spotify", url: "spotify://", storeId: 324684580 },
  { name: "Google マップ", url: "comgooglemaps://", storeId: 585027354 },
  { name: "Google ドライブ", url: "googledrive://", storeId: 507874739 },
  { name: "Google カレンダー", url: "googlecalendar://", storeId: 909319292 },
  { name: "Gmail", url: "googlegmail://", storeId: 422689480 },
  // Safari だけを前に出す URL はないので、Google のページを Safari で開く
  { name: "Safari", url: "x-safari-https://www.google.com/", alt: ["https://www.google.com/"] },
  { name: "Chrome", url: "googlechrome://", storeId: 535886823 },
  { name: "マップ", url: "maps://", symbol: "map.fill", color: "#3FA65A" },
  { name: "ミュージック", url: "music://", symbol: "music.note", color: "#E8405A" },
  { name: "カレンダー", url: "calshow://", symbol: "calendar", color: "#D9453C" },
  { name: "メール", url: "message://", symbol: "envelope.fill", color: "#2F80ED" },
  { name: "メッセージ", url: "sms://", symbol: "message.fill", color: "#34B759" },
  { name: "メモ", url: "mobilenotes://", symbol: "note.text", color: "#D9A514" },
  { name: "ショートカット", url: "shortcuts://", symbol: "square.stack.3d.up.fill", color: "#5B5BD6" },
  // ここから storeId のある行は、URL が外れても App Store のページ（「開く」ボタンがある）にたどり着く
  { name: "TikTok", url: "snssdk1233://", alt: ["snssdk1180://", "tiktok://"], storeId: 1235601864 },
  { name: "Threads", url: "barcelona://", storeId: 6446901002 },
  { name: "Facebook", url: "fb://", storeId: 284882215 },
  { name: "Discord", url: "discord://", storeId: 985746746 },
  { name: "Pinterest", url: "pinterest://", storeId: 429047995 },
  { name: "Prime Video", url: "aiv://", storeId: 545519333 },
  { name: "TVer", url: "tver://", alt: ["tvercorp://"], storeId: 830340223 },
  { name: "ABEMA", url: "abematv://", alt: ["abema://"], storeId: 1074866833 },
  { name: "Disney+", url: "disneyplus://", storeId: 1446075923 },
  { name: "Twitch", url: "twitch://", storeId: 460177396 },
  { name: "ニコニコ動画", url: "nicovideo://", alt: ["niconico://"], storeId: 307764057 },
  { name: "YouTube Music", url: "youtubemusic://", storeId: 1017492454 },
  { name: "PayPay", url: "paypay://", storeId: 1435783608 },
  { name: "Amazon", url: "com.amazon.mobile.shopping://", alt: ["amznjp://", "amazonjp://"], storeId: 374254473 },
  { name: "メルカリ", url: "mercari://", storeId: 667861049 },
  { name: "楽天市場", url: "rakutenichiba://", storeId: 419267350 },
  { name: "Uber Eats", url: "ubereats://", storeId: 1058959277 },
  { name: "Yahoo!乗換案内", url: "yjtransit://", storeId: 291676451 },
  { name: "Zoom", url: "zoomus://", storeId: 546505307 },
  { name: "Duolingo", url: "duolingo://", storeId: 570060128 },
  { name: "pixiv", url: "pixiv://", storeId: 337248563 },
  { name: "Kindle", url: "kindle://", storeId: 302584613 },
  { name: "設定", url: "App-prefs://", symbol: "gearshape.fill", color: "#7A7F87" },
  { name: "カメラ", url: "camera://", symbol: "camera.fill", color: "#4B5058" },
  { name: "時計", url: "clock-alarm://", symbol: "alarm.fill", color: "#2B2E35" },
  { name: "リマインダー", url: "x-apple-reminderkit://", symbol: "checklist", color: "#E08A2E" },
  { name: "ファイル", url: "shareddocuments://", symbol: "folder.fill", color: "#3E8EE0" },
  { name: "ウォレット", url: "shoebox://", symbol: "wallet.pass.fill", color: "#3A3D44" },
  { name: "ヘルスケア", url: "x-apple-health://", symbol: "heart.fill", color: "#E8506A" },
  { name: "天気", url: "weather://", symbol: "cloud.sun.fill", color: "#3D8FD6" },
  { name: "App Store", url: "itms-apps://", symbol: "bag.fill", color: "#2F80ED" },
  // URL が分からないものは、App Store のページから開く
  { name: "Google", url: "googleapp://", alt: ["google://"], storeId: 284815942 },
  { name: "TimeTree", url: "timetree://", storeId: 952578473 },
  { name: "SmartNews", url: "smartnews://", storeId: 579581125 },
  { name: "TikTok Lite", url: "https://apps.apple.com/jp/app/id6447160980", storeId: 6447160980 },
  { name: "Lichess", url: "org.lichess.mobile://", storeId: 1662361230 },
  { name: "Chess.com", url: "fb2427617054://", storeId: 329218549 },
  { name: "マクドナルド", url: "mcdonaldsjp://", storeId: 413618155 },
  { name: "KFC", url: "https://apps.apple.com/jp/app/id519131315", storeId: 519131315 },
  { name: "ホットペッパービューティー", url: "hotpepperbeauty://", storeId: 385724144 },
  { name: "Expedia", url: "expda://", storeId: 427916203 },
  { name: "PASMO", url: "com.pasmo.app://", storeId: 1489151487 },
  { name: "moviLink", url: "https://apps.apple.com/jp/app/id1544411161", storeId: 1544411161 },
  { name: "Simeji", url: "simeji://", storeId: 899997582 },
  { name: "雀魂", url: "https://apps.apple.com/jp/app/id1469186379", storeId: 1469186379 },
  { name: "Among Us", url: "https://apps.apple.com/jp/app/id1351168404", storeId: 1351168404 },
  { name: "リバーシZERO", url: "https://apps.apple.com/jp/app/id1126032958", storeId: 1126032958 },
  { name: "StageCameraHD", url: "stagecamerahd://", storeId: 912177018 },
  { name: "Muse", url: "https://apps.apple.com/jp/app/id6760173601", storeId: 6760173601 },
  { name: "Claude Duet", url: "https://apps.apple.com/jp/app/id6803276000", storeId: 6803276000 },
  { name: "計算機", url: "calc://", symbol: "plus.forwardslash.minus", color: "#F09A37" },
  { name: "拡大鏡", url: "magnifier://", symbol: "plus.magnifyingglass", color: "#4B5058" },
  { name: "Scripting", url: "scripting://", symbol: "chevron.left.forwardslash.chevron.right", color: "#3A3D44" },
]
// 1 列だった版で最初に入っていたアプリ
const OLD_DEFAULTS = ["LINE", "YouTube", "X", "Instagram", "Notion", "Claude", "GitHub", "写真"]

const DEFAULT_GROUPS: { name: string; symbol: string; apps: string[] }[] = [
  { name: "SNS", symbol: "bubble.left.and.bubble.right.fill", apps: ["LINE", "X", "Instagram"] },
  { name: "見る", symbol: "play.fill", apps: ["YouTube", "写真", "Spotify", "ミュージック"] },
  { name: "作業", symbol: "wrench.and.screwdriver.fill", apps: ["Notion", "Claude", "GitHub", "メモ", "ショートカット"] },
  { name: "連絡", symbol: "envelope.fill", apps: ["メッセージ", "メール", "Gmail", "カレンダー"] },
  { name: "調べる", symbol: "magnifyingglass", apps: ["Chrome", "Google マップ", "マップ"] },
]

// 一覧に 1 回だけ足すアプリ。あとで外したものは戻さない
const ADD_KEY = "side_launcher_added_1"
const ADD: { group: string; symbol?: string; apps: string[] }[] = [
  { group: "AI", symbol: "sparkles", apps: ["Claude", "ChatGPT", "Gemini", "Copilot"] },
  { group: "作業", apps: ["Slack", "Teams"] },
  { group: "見る", apps: ["Netflix"] },
  { group: "SNS", apps: ["BeReal"] },
]
export const MAX_GROUPS = 10 // アプリの分類の数。これより多いと、輪の上で記号どうしが重なる（天気だけは 11 個目に置ける）

const WEATHER_KEY = "side_launcher_weather_added"
const TODAY_KEY = "side_launcher_today_named"
export const WEATHER_GROUP: Group = { name: "今日", symbol: "calendar", apps: [], kind: "weather" }
export const appGroups = (groups: Group[]) => groups.filter((g) => !g.kind)

// 天気だけだったころの「天気」を、1 回だけ「今日」にする。自分で変えた名前や記号はそのまま
function nameToday(groups: Group[]): Group[] {
  if (G.Storage.get(TODAY_KEY)) return groups
  G.Storage.set(TODAY_KEY, true)
  const old = (g: Group) => g.kind === "weather" && g.name === "天気" && g.symbol === "cloud.sun.fill"
  if (!groups.some(old) || groups.some((g) => g.name === WEATHER_GROUP.name)) return groups
  const next = groups.map((g) => (old(g) ? { ...g, name: WEATHER_GROUP.name, symbol: WEATHER_GROUP.symbol } : g))
  saveGroups(next)
  return next
}

// 「お金」の分類に、家計簿を 1 回だけ付ける。設定で消したら戻さない
const MONEY_KEY = "side_launcher_money_added"
function addMoney(groups: Group[]): Group[] {
  if (G.Storage.get(MONEY_KEY)) return groups
  G.Storage.set(MONEY_KEY, true)
  const apps = appGroups(groups)
  const to = apps.find((g) => g.name === "お金") ?? apps.find((g) => g.symbol === "yensign.circle.fill")
  if (!to || groups.some((g) => g.money)) return groups
  const next = groups.map((g): Group => (g === to ? { ...g, money: "first" } : g))
  saveGroups(next)
  return next
}

// 天気の分類は 1 回だけ足す。消したら戻さない
export function loadGroups(): Group[] {
  const groups = addMoney(nameToday(loadAppGroups()))
  if (G.Storage.get(WEATHER_KEY)) return groups
  G.Storage.set(WEATHER_KEY, true)
  if (groups.some((g) => g.kind === "weather")) return groups
  const next = [...groups, WEATHER_GROUP]
  saveGroups(next)
  return next
}

// App Store のページで登録したあとに URL が分かったものは、直接開くようにする
function useFoundURL(app: App): App {
  const url = isStorePage(app) ? presetURL(app) : ""
  return url && url !== app.url ? { ...app, url } : app
}

function loadAppGroups(): Group[] {
  let groups = readGroups().map((g) => ({ ...g, apps: g.apps.map(useFoundURL) }))
  if (G.Storage.get(ADD_KEY)) return groups
  for (const { group, symbol, apps } of ADD) {
    if (symbol && groups.length < MAX_GROUPS && !groups.some((g) => g.name === group)) {
      groups = [...groups, { name: group, symbol, apps: [] }]
    }
    // 名前を変えたなどで分類がないときは足さない（設定の「すぐ追加できるアプリ」から入れられる）
    groups = groups.map((g) => {
      if (g.name !== group) return g
      const more = PRESETS.filter((p) => apps.includes(p.name) && !g.apps.some((a) => a.name === p.name))
      return { ...g, apps: [...g.apps, ...more] }
    })
  }
  saveGroups(groups)
  G.Storage.set(ADD_KEY, true)
  return groups
}

function readGroups(): Group[] {
  const saved = G.Storage.get(GROUPS_KEY)
  if (Array.isArray(saved) && saved.length) return saved
  // 1 列だった版で外したアプリは入れず、自分で足したアプリは「その他」に入れる
  const old: App[] | null = G.Storage.get(APPS_KEY)
  const had = Array.isArray(old) ? old : null
  const removed = (p: App) =>
    !!had && OLD_DEFAULTS.includes(p.name) && !had.some((a) => a.name === p.name)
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

// 中央の分類名のフォント。英数字だけの名前には latin、日本語が入る名前には ja を使う（空なら標準の細い文字）
export type HubFont = { label: string; latin: string; ja: string }

export const FONTS: HubFont[] = [
  { label: "明朝", latin: "Didot", ja: "HiraMinProN-W3" },
  { label: "太い明朝", latin: "BodoniSvtyTwoITCTT-Bold", ja: "HiraMinProN-W6" },
  { label: "碑文", latin: "Copperplate", ja: "HiraMinProN-W6" },
  { label: "筆記体", latin: "SnellRoundhand", ja: "HiraMinProN-W3" },
  { label: "古い羊皮紙", latin: "Papyrus", ja: "HiraMinProN-W3" },
  { label: "タイプライター", latin: "AmericanTypewriter-Light", ja: "HiraKakuProN-W3" },
  { label: "幾何学", latin: "Futura-Medium", ja: "HiraKakuProN-W3" },
  { label: "丸文字", latin: "HiraMaruProN-W4", ja: "HiraMaruProN-W4" },
  { label: "標準（細い）", latin: "", ja: "" },
]

export function loadFont(): HubFont {
  return G.Storage.get(FONT_KEY) ?? FONTS[0]
}

export function saveFont(font: HubFont) {
  G.Storage.set(FONT_KEY, font)
}

// 分類が切り替わるときの振動。命令名は Scripting の版で違うかもしれないので、実際にあるものだけを使う
const HAPTIC_KEY = "side_launcher_haptic"
export const HAPTICS: { name: string; label: string }[] = [
  { name: "mediumImpact", label: "ふつう" },
  { name: "lightImpact", label: "軽い" },
  { name: "heavyImpact", label: "強い" },
  { name: "rigidImpact", label: "かたい" },
  { name: "softImpact", label: "やわらかい" },
  { name: "selection", label: "かすか" },
  { name: "vibrate", label: "ブルッと長め" },
]

const hapticApi = (): any => G.HapticFeedback ?? (S as any).HapticFeedback

export function availableHaptics() {
  return HAPTICS.filter((h) => {
    try { return typeof hapticApi()?.[h.name] === "function" } catch { return false }
  })
}

// "" は振動なし
export function loadHaptic(): string {
  return G.Storage.get(HAPTIC_KEY) ?? availableHaptics()[0]?.name ?? ""
}

export function saveHaptic(name: string) {
  G.Storage.set(HAPTIC_KEY, name)
}

// 失敗したら、その理由を返す
export function playHaptic(name: string): string | null {
  if (!name) return null
  try {
    hapticApi()[name]()
    return null
  } catch (e: any) {
    return String(e?.message ?? e)
  }
}

export type ThemeName = "silver" | "gold"

export function loadTheme(): ThemeName {
  return G.Storage.get(THEME_KEY) === "gold" ? "gold" : "silver"
}

export function saveTheme(name: ThemeName) {
  G.Storage.set(THEME_KEY, name)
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

// ある分類を正面にしてランチャーを開く URL。ショートカットやオートメーションで使う
// stay = 裏で待っているランチャーを使う（stay.ts）。run_single は、待っているものを終わらせて作り直す
export function groupURL(name: string, stay = false): string {
  return `scripting://${stay ? "run" : "run_single"}/SideLauncher?group=${encodeURIComponent(name)}`
}

// URL で指定された分類の位置。指定がない・見つからないときは最初の分類
export function groupIndex(groups: Group[], wanted: unknown): number {
  if (typeof wanted !== "string") return 0
  const names = [wanted]
  try { names.push(decodeURIComponent(wanted)) } catch {} // 変換されないまま届いたとき
  const at = groups.findIndex((g) => names.some((n) => n.trim() === g.name.trim()))
  // 前にコピーした「天気」の URL でも、名前が変わった「今日」を出す
  if (at < 0 && names.includes("天気")) return Math.max(0, groups.findIndex((g) => g.kind === "weather"))
  return Math.max(0, at)
}

// ショートカットを実行する URL
const RUN = "shortcuts://run-shortcut?name="

export function shortcutItem(name: string): App {
  const mark = "square.stack.3d.up.fill"
  return { name, url: RUN + encodeURIComponent(name), symbol: mark, glyph: mark, color: "#5B5BD6" }
}

// ショートカットを実行する項目なら、その名前
export function shortcutName(app: App): string | null {
  if (!app.url.startsWith(RUN)) return null
  try { return decodeURIComponent(app.url.slice(RUN.length)) } catch { return app.url.slice(RUN.length) }
}

// 直接開く URL が分からず、App Store のページを開いている項目か
export const isStorePage = (app: App) => !!app.storeId && (!app.url || app.url === storePage(app.storeId))

// 同じアプリが「すぐ追加できるアプリ」にあれば、その URL（URL を変えたあとも同じ記号を出すため）
export const presetURL = (app: App): string => (app.storeId && PRESETS.find((p) => p.storeId === app.storeId)?.url) || ""

// 入力された文字を開ける URL にする。できなければ null
export function toURL(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text)) return null
  if (/^https?:/i.test(text)) return /^https?:\/\/[^/?#]+/i.test(text) ? text : null
  if (/^([a-z][a-z0-9+.-]*:\/\/|(tel|mailto|sms):)/i.test(text)) return text // アプリの中の画面を開く URL
  return /^[^/?#:]+\.[^/?#:.]+(:\d+)?([/?#]|$)/.test(text) ? `https://${text}` : null
}

export function siteItem(url: string, name: string): App {
  return { name, url, symbol: "globe", glyph: "globe", color: "#3B6EA8" }
}

export function siteName(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:(\/\/)?/i, "").replace(/^www\./i, "").split(/[/?#:]/)[0] || "サイト"
}

// App Store のページ。アプリが入っていれば「開く」ボタンが出る
export function storePage(id: number): string {
  return `https://apps.apple.com/jp/app/id${id}`
}

// 開くときに順に試す URL
export function urlsOf(app: App): string[] {
  const urls = [app.url, ...(app.alt ?? []), ...(app.storeId ? [storePage(app.storeId)] : [])]
  return urls.filter((u, k) => u && urls.indexOf(u) === k)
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
