// 「お金」の家計簿。PayPay の取引履歴（CSV）の読み込みと、分類・集計・図形。記録は iPhone の中だけに置く

import type { Cmd } from "./art"
import { SCALE, wedge } from "./plan"

const G: any = globalThis

// ---- 記録 ----

export const CATS = ["食費", "買い物", "遊び", "交通", "その他"]
export const SKIP = "数えない" // 人への送金や立て替えなど
const OTHER = "その他"

// yen がマイナスのものは返金
export type Pay = { id: string; at: number; yen: number; shop: string }
type Book = { pays: Pay[]; rules: Record<string, string>; readAt: number }

const BUDGET_KEY = "side_launcher_budget"
export const FIRST_BUDGET = 60000 // 決めるまでの仮の額
export const loadBudget = (): number => {
  const v = G.Storage.get(BUDGET_KEY)
  return typeof v === "number" && v > 0 ? v : FIRST_BUDGET
}
export const saveBudget = (yen: number) => G.Storage.set(BUDGET_KEY, yen)

const file = () => `${String(G.FileManager.documentsDirectory).replace(/\/+$/, "")}/side_launcher_money.json`
const READ_KEY = "side_launcher_money_saved" // 一度でも保存したか。読めないのと、まだ無いのを分ける
let book: Book | null = null

export async function loadBook(): Promise<Book> {
  if (book) return book
  if (G.Storage.get(READ_KEY) !== true) return (book = { pays: [], rules: {}, readAt: 0 })
  let b: any
  try {
    b = JSON.parse(await G.FileManager.readAsString(file()))
  } catch {
    throw new Error("記録のファイルを読めませんでした") // 空とみなすと、次の保存で消してしまう
  }
  return (book = { pays: Array.isArray(b?.pays) ? b.pays : [], rules: b?.rules ?? {}, readAt: Number(b?.readAt) || 0 })
}

async function save(next: Book) {
  await G.FileManager.writeAsString(file(), JSON.stringify(next))
  G.Storage.set(READ_KEY, true)
  book = next
}

// 「セブン-イレブン - 〇〇店」のような名前から、支店の部分を外す
export const chainOf = (shop: string): string => shop.split(/\s+[-－–—]/)[0].trim() || shop

// 分類は支店ごとではなく、チェーンごとに覚える
export async function setRule(shop: string, cat: string) {
  const b = await loadBook()
  const chain = chainOf(shop)
  const rest = Object.entries(b.rules).filter(([name]) => chainOf(name) !== chain) // 支店ごとに覚えていた分は置き換える
  await save({ ...b, rules: { ...Object.fromEntries(rest), [chain]: cat } })
}

export const clearBook = () => save({ pays: [], rules: {}, readAt: 0 })

// ---- CSV ----

// "" で囲まれた中のコンマや改行はそのまま残す
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = "", quoted = false
  const s = text.replace(/^\uFEFF/, "")
  const endRow = () => {
    row.push(cell)
    if (row.some((c) => c.trim())) rows.push(row)
    row = []
    cell = ""
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ",") { row.push(cell); cell = "" }
    else if (c === "\n") endRow()
    else if (c !== "\r") cell += c
  }
  endRow()
  return rows
}

const amount = (s = ""): number => {
  const v = Number(s.normalize("NFKC").replace(/[^0-9.]/g, "")) // 無いところは「-」
  return isFinite(v) ? v : 0
}

function dateOf(s = ""): number {
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)).getTime() : NaN
}

// 使ったことにならない取引。チャージや運用、ポイントの受け取りなど
const MOVING = /チャージ|入金|出金|引き出|運用|投資|証券|銀行|給与|受け取|獲得|交換/

export function readPays(text: string): Pay[] {
  const rows = parseCSV(text)
  const top = rows.findIndex((r) => r.some((c) => c.trim().startsWith("取引日")) && r.some((c) => c.trim().startsWith("出金金額")))
  if (top < 0) throw new Error("PayPay の取引履歴ではないようです（「取引日」と「出金金額」の列が見つかりません）")
  const col = (name: string) => rows[top].findIndex((c) => c.trim().startsWith(name))
  const at = col("取引日"), out = col("出金金額"), back = col("入金金額"), what = col("取引内容"), who = col("取引先"), how = col("取引方法"), no = col("取引番号")
  const pays: Pay[] = []
  for (const r of rows.slice(top + 1)) {
    const time = dateOf(r[at]), kind = (r[what] ?? "").trim()
    const paid = amount(r[out]), returned = /返金/.test(kind) ? amount(r[back]) : 0
    if (!isFinite(time) || !(paid || returned) || (paid && MOVING.test(kind))) continue
    const yen = paid || -returned
    const shop = (r[who] ?? "").trim().replace(/^-$/, "") || kind || "（名前なし）"
    // 1 つの番号が、ポイントと残高などの行に分かれていても、両方残す
    pays.push({ id: [(r[no] ?? "").trim() || `${time}${shop}`, kind, (r[how] ?? "").trim(), yen].join("|"), at: time, yen, shop })
  }
  return pays
}

const cancelled = (e: any) => /cancel/i.test(String(e?.message ?? e))

// ファイルを選んで足す。同じ取引は 1 つにする。やめたら null
export async function importPays(): Promise<{ added: number; same: number } | null> {
  const b = await loadBook()
  let paths: string[] | null
  try {
    paths = await G.DocumentPicker.pickFiles({ types: ["public.comma-separated-values-text", "public.plain-text", "public.text"] })
  } catch (e) {
    if (cancelled(e)) return null
    throw e
  }
  if (!paths?.length) return null
  let text: string
  try {
    text = await G.FileManager.readAsString(paths[0])
  } catch {
    throw new Error("ファイルを読み込めませんでした")
  } finally {
    try { G.DocumentPicker.stopAcessingSecurityScopedResources?.() } catch {}
  }
  const read = readPays(text)
  if (!read.length) throw new Error("支払いが 1 件も入っていませんでした。期間を確かめてください")
  const ids = new Set(b.pays.map((p) => p.id))
  const more = read.filter((p) => !ids.has(p.id) && !!ids.add(p.id))
  await save({ ...b, pays: [...b.pays, ...more].sort((x, y) => y.at - x.at), readAt: Date.now() })
  return { added: more.length, same: read.length - more.length }
}

// ---- 分類 ----

// 上から順に調べる
const WORDS: [string, RegExp][] = [
  ["食費", /コンビニ|セブン.?イレブン|ローソン|ファミリーマート|ファミマ|ミニストップ|デイリーヤマザキ|セイコーマート|マクドナルド|モスバーガー|ケンタッキー|すき家|松屋|吉野家|なか卯|丸亀|はなまる|サイゼリヤ|ガスト|ジョナサン|バーミヤン|デニーズ|ココス|スターバックス|ドトール|タリーズ|コメダ|スシロー|くら寿司|はま寿司|餃子|ラーメン|らーめん|うどん|そば|寿司|焼肉|居酒屋|食堂|レストラン|カフェ|珈琲|コーヒー|ベーカリー|弁当|ほっともっと|UBER ?EATS|出前館|WOLT|スーパー|イオン|西友|マルエツ|ライフ|サミット|業務スーパー|オーケー|まいばすけっと|ヨーカドー|自販機|自動販売機|COKE ON|NEWDAYS|KIOSK|キヨスク|KFC|バーガー|ピザ|オリーブの丘|大戸屋|やよい軒|日高屋|王将|リンガーハット|天丼|てんや|鳥貴族|磯丸|牛角|牛たん|牛タン|焼き鳥|焼鳥|とんかつ|かつや|カレー|COCO壱|ココイチ|ミスタードーナツ|サーティワン|成城石井|肉のハナマサ|ロピア|ヤオコー|ベルク|酒場|ダイニング|キッチン/],
  ["交通", /鉄道|電鉄|地下鉄|メトロ|\bJR|バス|タクシー|UBER|駐車|パーキング|タイムズ|SUICA|PASMO|ICOCA|モバイルチャージ|ENEOS|出光|コスモ石油|ガソリン|LUUP|HELLO CYCLING|サイクリング|シェアサイクル|駐輪|高速/],
  ["遊び", /カラオケ|温泉|の湯|銭湯|サウナ|スパ銭|まねきねこ|ビッグエコー|映画|シネマ|TOHO|ラウンドワン|ゲーム|ボウリング|STEAM|NINTENDO|任天堂|PLAYSTATION|GOOGLE PLAY|APPLE|アニメイト|水族館|動物園|美術館|遊園地|チケット|NETFLIX|SPOTIFY/],
  ["買い物", /AMAZON|ヤフー|YAHOO|楽天|ZOZO|メルカリ|ユニクロ|UNIQLO|ジーユー|しまむら|無印|ダイソー|セリア|キャンドゥ|ニトリ|IKEA|ロフト|ハンズ|ドン.?キホーテ|ヨドバシ|ビックカメラ|ヤマダ|ケーズ|エディオン|ノジマ|ドラッグ|薬局|マツモトキヨシ|ウエルシア|スギ薬局|ツルハ|サンドラッグ|ココカラ|書店|ブック|TSUTAYA|百貨店|ホームセンター/],
]
const guesses = new Map<string, string>()
// 分からなければ ""
function guess(shop: string): string {
  let cat = guesses.get(shop)
  if (cat === undefined) {
    const name = chainOf(shop).normalize("NFKC").toUpperCase() // 支店名の「イオンモール店」などで決めない
    cat = WORDS.find(([, words]) => words.test(name))?.[0] ?? ""
    guesses.set(shop, cat)
  }
  return cat
}
const ruleOf = (b: Book, shop: string): string | undefined => b.rules[shop] ?? b.rules[chainOf(shop)]
// 人への送金（取引内容が「送った金額」など。id の 2 つ目に入っている）
const isSent = (p: Pay): boolean => /送/.test(p.id.split("|")[1] ?? "")
export const catOf = (b: Book, p: Pay): string => ruleOf(b, p.shop) ?? (isSent(p) ? SKIP : guess(p.shop) || OTHER)
export const isUnknown = (b: Book, p: Pay): boolean => !ruleOf(b, p.shop) && !isSent(p) && !guess(p.shop)

// ---- 集計 ----

export type Month = {
  start: number; days: number; today: number // today は 1 から
  pays: Pay[]; sums: number[]; spent: number; budget: number; left: number
  perDay: number; last: Pay | null; readAt: number
}

export function monthOf(b: Book, now: number, budget: number, back = 0): Month {
  const d = new Date(now)
  const start = new Date(d.getFullYear(), d.getMonth() - back, 1), end = new Date(d.getFullYear(), d.getMonth() - back + 1, 1)
  const days = new Date(end.getTime() - 1).getDate()
  const pays = b.pays.filter((p) => p.at >= +start && p.at < +end)
  const sums = CATS.map((c) => pays.reduce((sum, p) => sum + (catOf(b, p) === c ? p.yen : 0), 0)) // 返金の方が多ければマイナス
  const spent = sums.reduce((x, y) => x + y, 0), left = budget - spent
  const today = back ? days : d.getDate()
  return {
    start: +start, days, today, pays, sums, spent, budget, left, readAt: b.readAt,
    perDay: Math.max(0, Math.floor(left / (days - today + 1))),
    last: b.pays.find((p) => p.yen > 0) ?? null,
  }
}

export const yen = (n: number) => `${n < 0 ? "-" : ""}¥${String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, ",")}`

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0)
export function dayText(at: number, now: number): string {
  const ago = Math.round((midnight(now) - midnight(at)) / 86400000)
  const d = new Date(at)
  return ago === 0 ? "今日" : ago === 1 ? "昨日" : `${d.getMonth() + 1}/${d.getDate()}`
}

// 右上に出す文字
export function moneyHead(m: Month, now: number) {
  const ago = m.readAt ? Math.round((midnight(now) - midnight(m.readAt)) / 86400000) : 0
  const rest = `${new Date(m.start).getMonth() + 1}月・あと${m.days - m.today + 1}日`
  return {
    label: m.left < 0 ? "OVER" : "LEFT",
    title: m.left < 0 ? `予算 ${yen(m.budget)} を超えました` : `1日 ${yen(m.perDay)} まで`,
    note: ago > 1 ? `${rest}・${ago}日前に読込` : rest, // 古い記録のまま、残りを信じてしまわないように
  }
}

// ---- 図形 ----

export const M_END = 58 // 目盛りの端の角度（正面が 0、上がマイナス）
export const M_CELLS = 50
const R0 = 192
const LIMS = [334, 322, 320, 322, 340] // 板の外側の端。上は右上の文字に、真ん中は画面の端に当たらない長さ
const LEAST = 54 // 少ない額でも文字が入る長さ
const rad = (deg: number) => (deg * Math.PI) / 180
type Turn = (a: number) => number
const whole = { size: SCALE, mx: 0, my: 0 }
const spot = (box: { size: number; mx: number; my: number }, a: number, r: number) => ({
  x: box.size / 2 + r * Math.cos(rad(a)) - box.mx, y: box.size / 2 + r * Math.sin(rad(a)) - box.my,
})
const curve = (box: { size: number; mx: number; my: number }, r: number, a: number, b: number): Cmd[] => [
  { t: "M", ...spot(box, a, r) },
  { t: "A", cx: box.size / 2 - box.mx, cy: box.size / 2 - box.my, r, a0: rad(a), da: rad(b - a) },
]

export type MoneyArt = { size: number; x: number; y: number; mid: number; frame: Cmd[]; lines: Cmd[]; edge: Cmd[]; fill: { size: number; x: number; y: number; shape: Cmd[] } | null }

// 分類の板。内側の辺の真ん中を箱の中心にして、そこから伸びるように大きくする
export function moneyBlock(i: number, part: number, turn: Turn): MoneyArt {
  const wide = (2 * M_END - 4) / CATS.length
  const a = -M_END + 2 + wide * i, b = a + wide - 3.4, mid = (a + b) / 2, lim = LIMS[i]
  const mx = R0 * Math.cos(rad(turn(mid))), my = R0 * Math.sin(rad(turn(mid)))
  const far = [a, mid, b].flatMap((t) => [Math.abs(lim * Math.cos(rad(turn(t))) - mx), Math.abs(lim * Math.sin(rad(turn(t))) - my)])
  const box = { size: Math.ceil(Math.max(...far)) * 2 + 6, mx, my }
  const r1 = R0 + LEAST + (lim - R0 - LEAST) * part
  // 塗りの濃淡が板の端から端までになるように、塗りだけは板にぴったりの箱にする
  const c = (R0 + r1) / 2, tx = c * Math.cos(rad(turn(mid))), ty = c * Math.sin(rad(turn(mid)))
  const reachOf = [R0, r1].flatMap((q) => [a, mid, b].flatMap((t) => [Math.abs(q * Math.cos(rad(turn(t))) - tx), Math.abs(q * Math.sin(rad(turn(t))) - ty)]))
  const tight = { size: Math.ceil(Math.max(...reachOf)) * 2 + 4, mx: tx, my: ty }
  const lines: Cmd[] = []
  for (let r = R0 + 20; r < lim - 4; r += 20) lines.push(...curve(box, r, turn(a), turn(b)))
  return {
    size: box.size, x: mx, y: my, mid, lines,
    frame: wedge(box, turn(a), turn(b), R0, lim),
    fill: part > 0 ? { size: tight.size, x: tight.mx - mx, y: tight.my - my, shape: wedge(tight, turn(a), turn(b), R0, r1) } : null,
    edge: part > 0 ? curve(box, r1, turn(a), turn(b)) : [],
  }
}

export const dayAngle = (day: number, days: number) => -M_END + (2 * M_END * day) / days

// 予算の輪と、1 日ごとの目盛り
const cell = (i: number, turn: Turn, h: number) => {
  const w = (2 * M_END) / M_CELLS, a = -M_END + w * i
  return wedge(whole, turn(a + 0.35), turn(a + w - 0.35), 162 - h, 162 + h)
}
export function moneyScale(used: number, days: number, turn: Turn) {
  const cut = Math.min(M_CELLS, Math.max(0, used > 0 ? Math.max(1, Math.round(used * M_CELLS)) : 0))
  const cells = Array.from({ length: M_CELLS }, (_, i) => i)
  const strong: Cmd[] = [], faint: Cmd[] = [], dots: Cmd[] = []
  for (let d = 0; d <= days; d++) {
    const a = turn(dayAngle(d, days))
    ;(d % 5 ? faint : strong).push({ t: "M", ...spot(whole, a, 175) }, { t: "L", ...spot(whole, a, d % 5 ? 179 : 183) })
  }
  for (let a = -M_END - 2; a < M_END + 1; a += 2.4) dots.push(...curve(whole, 171, turn(a), turn(a + 1.35)))
  // 消えていくところは 2 つずつまとめて動かす
  const gone: { at: number; art: Cmd[] }[] = []
  for (let i = 0; i < cut; i += 2) gone.push({ at: (i + 1) / Math.max(1, cut), art: [i, i + 1].filter((k) => k < cut).flatMap((k) => cell(k, turn, 4)) })
  return {
    cut, strong, faint, dots, gone,
    empty: cells.flatMap((i) => cell(i, turn, 2)),
    full: cells.slice(cut).flatMap((i) => cell(i, turn, 4)),
  }
}

// 弾まないバネが seconds 秒の設定で進むとき、part（0〜1）まで来る時刻。針が通るのに合わせて目盛りを消す
export function reach(part: number, seconds: number): number {
  const w = (2 * Math.PI) / seconds
  let lo = 0, hi = seconds * 1.2
  for (let k = 0; k < 16; k++) {
    const t = (lo + hi) / 2
    if (1 - (1 + w * t) * Math.exp(-w * t) < part) lo = t
    else hi = t
  }
  return lo
}
