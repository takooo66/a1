// アプリを開いた時刻と場所の記録。便利な機能を考える手がかりにする。
// 記録に残すのは登録した場所の名前だけで、座標は残さない。iPhone の中だけに置き、バックアップにも入れない

const G: any = globalThis
const LOG_KEY = "side_launcher_journal"
const PLACE_KEY = "side_launcher_places"
const ON_KEY = "side_launcher_journal_on"
const MAX = 5000 // これより古いものから消す
const NEAR = 300 // 登録した場所から、この距離（m）までを同じ場所とみなす
const FRESH = 10 * 60 * 1000
const OTHER = "その他"

type Entry = [at: number, app: string, place: string] // place が空 = 場所が分からなかった
type Place = { name: string; lat: number; lon: number }

export const loadJournalOn = (): boolean => G.Storage.get(ON_KEY) !== false
export const saveJournalOn = (on: boolean) => G.Storage.set(ON_KEY, on)

const entries = (): Entry[] => {
  const v = G.Storage.get(LOG_KEY)
  return Array.isArray(v) ? v : []
}
const places = (): Place[] => {
  const v = G.Storage.get(PLACE_KEY)
  return Array.isArray(v) ? v : []
}
export const journalSize = () => entries().length
export const placeNames = () => places().map((p) => p.name)
// 登録した場所の位置。「家」があれば先頭
const isHome = (p: Place) => /^(家|自宅|おうち)$/.test(p.name.trim())
export const knownSpots = (): { name: string; lat: number; lon: number; home: boolean }[] =>
  places().map((p) => ({ ...p, home: isHome(p) })).sort((a, b) => Number(b.home) - Number(a.home))
export const clearJournal = () => G.Storage.set(LOG_KEY, [])

// ---- 場所 ----

let spot = { at: 0, name: "" }
const LAST_KEY = "side_launcher_last_place" // 出してすぐ、まだ場所を読めていないときに使う
function setSpot(name: string) {
  spot = { at: Date.now(), name }
  if (G.Storage.get(LAST_KEY) !== name) G.Storage.set(LAST_KEY, name)
}

// 家の外にいるか。「家」を登録していないときや、場所が分からないときは false
export function awayFromHome(): boolean {
  const home = places().find(isHome)
  const here = placeNow() || G.Storage.get(LAST_KEY)
  return loadJournalOn() && !!home && !!here && here !== home.name
}

const valid = (l: any) => !!l && isFinite(l.latitude) && isFinite(l.longitude)

// 時刻の形が分からないときは 0（古いもの）として扱う
function takenAt(l: any): number {
  const t = l?.timestamp instanceof Date ? l.timestamp.getTime() : Number(l?.timestamp)
  if (!isFinite(t)) return 0
  return t < 1e11 ? t * 1000 : t // 秒ならミリ秒にする
}

function meters(p: Place, l: any): number {
  const rad = Math.PI / 180
  const x = (l.longitude - p.lon) * Math.cos(p.lat * rad)
  return Math.hypot(x, l.latitude - p.lat) * 111320
}

function nameAt(l: any): string {
  const [near] = places().map((p) => ({ name: p.name, d: meters(p, l) })).sort((a, b) => a.d - b.d)
  return near && near.d <= NEAR ? near.name : OTHER
}

// 今いる位置。駅の近くかを見るためだけに使い、どこにも残さない
const MOVING = 90 * 1000 // 移動していることがあるので、これより古い位置は使わない
let position = { at: 0, l: null as any }
function setPosition(l: any, at: number) {
  position = { at, l: { latitude: l.latitude, longitude: l.longitude } }
}
export const hereNow = (): { to: (lat: number, lon: number) => number } | null =>
  loadJournalOn() && position.l && Date.now() - position.at < MOVING ? { to: (lat, lon) => meters({ name: "", lat, lon }, position.l) } : null

// ランチャーが出たときに、裏で今の場所を調べておく。場所を 1 つも登録していなければ、位置情報は使わない。found = 位置が分かるたびに呼ぶ
export async function lookAround(found: () => void = () => {}) {
  if (!loadJournalOn() || !places().length) return
  try {
    const quick = await G.Location.requestCurrent()
    if (valid(quick) && Date.now() - takenAt(quick) < FRESH) {
      setSpot(nameAt(quick))
      setPosition(quick, takenAt(quick))
      found()
    }
    const exact = await G.Location.requestCurrent({ forceRequest: true })
    if (valid(exact)) {
      setSpot(nameAt(exact))
      setPosition(exact, Date.now())
      found()
    }
  } catch {} // 分からなければ、時刻だけを残す
}

// 今いる場所に名前を付ける。同じ名前なら場所を置き換える
export async function addPlace(name: string) {
  const l = await Promise.race([
    G.Location.requestCurrent({ forceRequest: true }),
    new Promise((_, no) => setTimeout(() => no(new Error("現在地を読めませんでした")), 30000)),
  ])
  if (!valid(l)) throw new Error("現在地を読めませんでした。位置情報の許可を確かめてください")
  const short = (n: number) => Math.round(n * 1000) / 1000 // 100 m くらいの粗さにする
  G.Storage.set(PLACE_KEY, [...places().filter((p) => p.name !== name), { name, lat: short(l.latitude), lon: short(l.longitude) }])
  setSpot(name)
}

export function removePlace(name: string) {
  G.Storage.set(PLACE_KEY, places().filter((p) => p.name !== name))
  spot = { at: 0, name: "" }
  G.Storage.set(LAST_KEY, "")
}

// ---- 記録 ----

export function record(app: string) {
  if (!loadJournalOn()) return
  G.Storage.set(LOG_KEY, [...entries(), [Date.now(), app, placeNow()]].slice(-MAX))
}

// 今いる場所の名前。分からないときは空
const placeNow = () => (Date.now() - spot.at < FRESH ? spot.name : "")

// アプリの名前ごとの、最近よく開いた度合い。新しいほど重く数え、3 日で半分の重さにする。
// 今いる場所で開いた分は、さらに重く数える。場所が分からないときは、どこで開いた分も同じ重さ
const HERE = 4
const HALF = 3 * 24 * 60 * 60 * 1000
export function recentUse(): Record<string, number> {
  const now = Date.now(), here = placeNow(), out: Record<string, number> = {}
  for (const [at, app, place] of entries()) {
    out[app] = (out[app] ?? 0) + 0.5 ** (Math.max(0, now - at) / HALF) * (here && place === here ? HERE : 1)
  }
  return out
}

const two = (n: number) => String(n).padStart(2, "0")
const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function journalText(): string {
  const lines = entries().map(([at, app, place]) => {
    const d = new Date(at)
    return [
      `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
      "日月火水木金土"[d.getDay()],
      `${two(d.getHours())}:${two(d.getMinutes())}`,
      cell(place || "不明"),
      cell(app),
    ].join(",")
  })
  return ["日付,曜日,時刻,場所,アプリ", ...lines].join("\n")
}
