// 金の幾何学模様（壁紙と同じ作り方）を、ウィジェット用の「描く命令のリスト」にする
// ここでは Scripting の部品を使わない（widget.tsx で Path2D に、確認用には SVG にする）

export type Theme = {
  name: string; from: number; to: number; outer: string; panel: string; ink: string; stars: number; fills: number; empty: number
  chrome?: string[] // 回る図形をクロームのようなグラデーションにする（上から下への色）
}

// 色の決め方
//   "silverTime"（標準）: 銀のまま、時間帯で色味だけ少し変わる（深夜は青み、明け方は真珠色、昼は真っさら、夕方はシャンパン、夜は鋼。紫っぽくならないように、赤みより緑みを少し多くしている）
//   "silver": いつも同じ銀
//   "time": 壁紙と同じ金系のテーマ
export const COLOR_MODE: "silverTime" | "silver" | "time" = "silverTime"

const SILVER_WEIGHTS = { stars: 1.4, fills: 0.9, empty: 1.1 } // 元の模様のように、塗りの面をしっかり入れる
// 夜は星を多めに：星の図形（8 本星・6 本星・きらめき・星いりの輪）の出やすさにかける倍率（1 でほかの時間帯と同じ）
export const NIGHT_STARS = { night: 1.8, midnight: 1.5 }

// 銀（黒に近い紺の地に、銀の線。回る星はクロームのように光る）
export const SILVER: Theme = {
  name: "silver", from: 0, to: 24, outer: "#000000", panel: "#0a0b10", ink: "#aab0bc", ...SILVER_WEIGHTS,
  chrome: ["#f5f6f8", "#9097a3", "#e4e7ec", "#5f646e", "#c9cdd4"],
}

// 時間帯ごとの銀（地はどれも暗いまま。線と星の色味だけ変える）
export const SILVER_THEMES: Theme[] = [
  { name: "midnight", from: 0, to: 5, outer: "#000000", panel: "#080a0e", ink: "#98a3b0", ...SILVER_WEIGHTS, stars: SILVER_WEIGHTS.stars * NIGHT_STARS.midnight,
    chrome: ["#eef2f6", "#8a96a3", "#dde4ea", "#56606b", "#c2cad3"] },
  { name: "dawn", from: 5, to: 10, outer: "#000000", panel: "#0b0b0c", ink: "#b5b3ae", ...SILVER_WEIGHTS,
    chrome: ["#f6f5f2", "#9a9893", "#e8e6e1", "#62605b", "#cfccc6"] },
  { name: "day", from: 10, to: 16, outer: "#000000", panel: "#0b0b0d", ink: "#b8bbc2", ...SILVER_WEIGHTS,
    chrome: ["#ffffff", "#979ba3", "#ebedf0", "#60646b", "#d0d3d8"] },
  { name: "dusk", from: 16, to: 19, outer: "#000000", panel: "#0d0b0b", ink: "#bdb3a8", ...SILVER_WEIGHTS,
    chrome: ["#faf5ef", "#a0968b", "#ece4da", "#675f57", "#d4cbc0"] },
  { name: "night", from: 19, to: 24, outer: "#000000", panel: "#08090b", ink: "#8c949e", ...SILVER_WEIGHTS, stars: SILVER_WEIGHTS.stars * NIGHT_STARS.night,
    chrome: ["#e2e6ea", "#7b838d", "#ccd2d8", "#4c535b", "#b0b8c0"] },
]

// 時間帯ごとのテーマ（scripting/wallpaper/render.ts と同じ）
export const THEMES: Theme[] = [
  { name: "midnight", from: 0, to: 5, outer: "#000000", panel: "#0d0f14", ink: "#9aa3b5", stars: 2.2, fills: 0.35, empty: 1.5 },
  { name: "dawn", from: 5, to: 10, outer: "#e6ddcd", panel: "#f2ebdf", ink: "#b08a57", stars: 0.8, fills: 0.9, empty: 1.1 },
  { name: "day", from: 10, to: 16, outer: "#050505", panel: "#1c1c1c", ink: "#bf9f74", stars: 1.0, fills: 1.0, empty: 1.0 },
  { name: "dusk", from: 16, to: 19, outer: "#0a0812", panel: "#1d1a2b", ink: "#d08c5a", stars: 1.0, fills: 1.2, empty: 0.9 },
  { name: "night", from: 19, to: 24, outer: "#000000", panel: "#121212", ink: "#d4b98c", stars: 2.5, fills: 0.6, empty: 1.2 },
]

export function themeFor(hour: number): Theme {
  if (COLOR_MODE === "silver") return SILVER
  if (COLOR_MODE === "silverTime") return SILVER_THEMES.find((t) => hour >= t.from && hour < t.to) ?? SILVER
  return THEMES.find((t) => hour >= t.from && hour < t.to) ?? THEMES[2]
}

// 描く命令。A は円弧（中心・半径・始まりの角度・回す角度。プラスで時計回り）
// A は、前の点があればそこから円弧の始まりまで線を引く（SwiftUI の Path と同じ）
export type Cmd =
  | { t: "M"; x: number; y: number }
  | { t: "L"; x: number; y: number }
  | { t: "Q"; x: number; y: number; cx: number; cy: number }
  | { t: "A"; cx: number; cy: number; r: number; a0: number; da: number }
  | { t: "Z" }
  | { t: "C"; cx: number; cy: number; r: number } // 円（独立した図形）
  | { t: "R"; x: number; y: number; w: number; h: number } // 長方形（独立した図形）

// 動く図形 1 つ（星・ふたつの輪・小さな丸・輪の上の点・線）。cmds は (0,0)〜(w,h) の中で描く
// w・h がなければ size×size
export type Star = {
  x: number // 中心
  y: number
  size: number
  w?: number
  h?: number
  swing?: { axis: "x" | "y"; distance: number; duration: number } // 回らずに、行き来する
  frames?: Cmd[][] // コマ送り（AnimatedFrames）で動かす。各コマの塗る形。回転はしない
  frameDuration?: number // コマ送り 1 周の秒数
  frameOpacity?: number[] // コマごとの濃さ（またたく星くず）
  frameStrokes?: Cmd[][] // コマごとの線（吊り飾り）
  frameBox?: { x: number; y: number; w: number; h: number } // コマ送りを描く範囲（箱の中の細い帯）。コマの命令はこの範囲の左上を (0,0) にして書く。
  // ウィジェットはコマ送りの全部のコマを重ねて持つので、動く物のまわりだけの小さな範囲にしてメモリを節約する
  frameLayers?: { cmds: Cmd[]; opacity: number }[][] // コマごとに、濃さ別にまとめた塗り（時間差の波。ひし形をひとつずつ部品にすると重すぎて表示されないため）
  epicycle?: { cx: number; cy: number; rho: number; period: number; dotR: number } // 衛星を小さな回転の上に乗せる（速さに緩急が出る）
  fill: Cmd[] // 塗る形
  stroke: Cmd[] // 線（star6 の外形）
  strokeWidth: number
  dash?: number[] // 点線にする（線の長さ, すきま）
  color: "ink" | "bg"
  spin: 1 | -1 // 回る向き
  period: number // 1 周する秒数
  clip: boolean // マスの外にはみ出す分を切る
  chrome: boolean // クロームのグラデーションにする（テーマにあれば）
  still?: boolean // 回さずに止めておく（月）
  clipPath?: Cmd[] // この形で切る（箱の中の座標）
  // 2 本の腕を逆向きに回して重ねた先を動く玉（まっすぐの往復や、だ円の放物線のような弧になる）。
  // 回転の角度 φ のとき、位置は (ax,ay) + h1·e^{i(a1+φ)} + h2·e^{i(a2−φ)}（画面の角度：右が 0、時計回りがプラス）
  shuttle?: { ax: number; ay: number; h1: number; a1: number; h2: number; a2: number; period: number; ballR: number; hollow?: boolean; ghost?: number } // hollow: 白抜きの玉 / ghost: 尾の玉（この濃さで、ふちをぬかずに描く）
  // 腕をつないだ玉：位置 = (ax, ay) + Σ h·e^{i(a + rate·p)}（p = 2π·時刻/period。画面の座標で、角度は x 軸から時計回り）
  // upright: 最後に向きを打ち消す回転を足して、content（先の点を原点にした形）を傾けずに平行に動かす
  epi?: { ax: number; ay: number; period: number; arms: { h: number; a: number; rate: number }[]; ballR: number; fill: boolean; upright?: boolean; content?: Cmd[] }
  rider?: { cx: number; cy: number; r: number; a0: number; ccw: boolean; period: number; balls: { da: number; r: number; fill: boolean }[] } // レールの玉：(cx,cy) を軸に回る腕の先の玉（a0 は上から時計回りの角度）
}

// ---- 外の様子（天気・月） ----
// wind: 風の強さ（秒速メートル）。わからなければ undefined（いつもの揺れ）
// windFrom: 風が吹いてくる向き（度。北 0・東 90）。吊り飾りが風下へ少し傾く
// moon: 月齢（0 = 新月、0.5 = 満月、1 の手前で次の新月）。makeDrawing が now から計算する
export type Env = { wind?: number; windFrom?: number; now?: Date; sky?: Sky }

// ---- 今日のテーマ（日付で決まる「今日の形」を、その日の模様に多めに出す） ----
// on: false で使わない / boost: 出やすさの倍率 / cap: 夜・天気・テーマを重ねたときの上限（ふだんの何倍まで）
// kinds: テーマにする形（いつもよく出る形は入れない。10 日で一巡し、となりの日は必ずちがう形になる）
export const TODAY = {
  on: true,
  boost: 2.5,
  cap: 4,
  kinds: [["triangle"], ["twoRings", "twoRingsV"], ["star6"], ["pill", "pillFill"], ["ring"], ["sparkle"], ["discInv"], ["quarterFill"], ["star8", "star8inv"], ["dot"]] as string[][],
}
export function todayTheme(now: Date): string[] {
  if (!TODAY.on) return []
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) // その土地の日付で数える
  return TODAY.kinds[(day * 3) % TODAY.kinds.length] // 3 は 10 と共通の約数がないので、全部の形を順にめぐる
}

// ---- 天気（WeatherKit の今の天気を 5 つに分ける） ----
export type Sky = "clear" | "cloudy" | "rain" | "snow" | "storm"
// WeatherKit の condition（"heavyRain" など）や symbolName（"cloud.rain" など）から分ける。わからないときは undefined（天気を使わない）
export function skyOf(condition?: string, symbol?: string): Sky | undefined {
  const t = `${condition ?? ""} ${symbol ?? ""}`.toLowerCase()
  if (!t.trim()) return undefined
  if (/thunder|storm|hurricane|hail|tropical|bolt/.test(t)) return "storm"
  if (/snow|flurr|blizzard|sleet|wintry/.test(t)) return "snow"
  if (/rain|drizzle|shower/.test(t)) return "rain"
  if (/partly/.test(t)) return "clear"
  if (/cloud|fog|haze|smok|dust/.test(t)) return "cloudy"
  return "clear"
}
// ウィジェットのパラメータで天気を決める（ためす用。「晴れ」「くもり」「雨」「雪」「雷」）
export function skyFromParam(param: string): Sky | undefined {
  if (/雷|嵐|storm/i.test(param)) return "storm"
  if (/雪|snow/i.test(param)) return "snow"
  if (/雨|rain/i.test(param)) return "rain"
  if (/曇|くもり|cloud/i.test(param)) return "cloudy"
  if (/晴|clear|sun/i.test(param)) return "clear"
  return undefined
}
// 天気ごとの変え方（1 でそのまま）
// stars: 星の図形の出やすさ / fills: 塗りの面 / boost: 図形ごとの倍率 / dust: 星くずの数
// hop・toss・bounce: 落ちてはずむ投げ方・キャッチボール・線の往復の出やすさ / zig: ジグザグの坂（雨どいを流れる水のように、雨で増やす）/
// slope: 曲がった床（そりで滑るように、雪で増やす）/ tempo: 1 周の秒数にかける（大きいとゆっくり）
// moon: false で月の光っている部分を出さない（くもって輪郭だけ見える）
// starCap: 夜の倍率と重なったときの、星の出やすさの上限（ふだんの何倍まで）
export const WEATHER = {
  on: true,
  starCap: 2.2,
  clear: { stars: 1.4, fills: 1, boost: {} as Record<string, number>, dust: 1.5, hop: 1, toss: 1, bounce: 1, tempo: 1, moon: true, zig: 1, slope: 1 },
  cloudy: { stars: 0.5, fills: 1.4, boost: { pill: 1.8, pillFill: 1.8 } as Record<string, number>, dust: 0.4, hop: 1, toss: 1, bounce: 1, tempo: 1, moon: false, zig: 1, slope: 1 },
  rain: { stars: 0.6, fills: 1, boost: {} as Record<string, number>, dust: 0.5, hop: 4, toss: 1.8, bounce: 1, tempo: 1, moon: false, zig: 2.5, slope: 1 },
  snow: { stars: 1, fills: 0.8, boost: { star6: 3 } as Record<string, number>, dust: 1.4, hop: 1, toss: 1, bounce: 1, tempo: 1.3, moon: true, zig: 1, slope: 6 },
  storm: { stars: 0.5, fills: 1.2, boost: {} as Record<string, number>, dust: 0.3, hop: 1, toss: 1, bounce: 3, tempo: 0.75, moon: false, zig: 1, slope: 1 },
}
type SkyMod = (typeof WEATHER)["clear"]
const SKY_NONE: SkyMod = { stars: 1, fills: 1, boost: {}, dust: 1, hop: 1, toss: 1, bounce: 1, tempo: 1, moon: true, zig: 1, slope: 1 }
let skyNow: SkyMod = SKY_NONE // makeDrawing の間だけ使う（星くず・月・玉の流れから見る）

// 風の強さで吊り飾りの揺れを決める（WIND_CALM 以下でほぼ止まり、WIND_STRONG 以上でいちばん大きく速く揺れる）
export const WIND_CALM = 0.5, WIND_STRONG = 10
export const WIND_SWAY = { calm: { degrees: [0.6, 1.0], seconds: [9, 11] }, strong: { degrees: [8, 10], seconds: [2.2, 2.8] }, lean: 4 }

// 0〜1 の風の強さ（undefined はいつもの揺れ）
export function windLevel(ms?: number): number | undefined {
  if (ms === undefined || !isFinite(ms)) return undefined
  return Math.max(0, Math.min(1, (ms - WIND_CALM) / (WIND_STRONG - WIND_CALM)))
}

// 月齢（0〜1）。2000-01-06 18:14 UTC の新月から、平均の朔望月で数える（数時間ほどずれることがある）
export const SYNODIC = 29.530588853
export function moonPhase(now: Date): number {
  const days = (now.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000
  const p = (days / SYNODIC) % 1
  return p < 0 ? p + 1 : p
}

// 月の光っている部分の形（中心 (cx, cy)・半径 r）。日本から見た向き（満ちていくときは右側が光る）
export function moonLit(cx: number, cy: number, r: number, phase: number, n = 28): Cmd[] {
  const waxing = phase < 0.5
  const k = Math.cos(2 * PI * phase) // 明るいところと暗いところの境目のふくらみ
  if (Math.abs(phase - 0) < 0.012 || Math.abs(phase - 1) < 0.012) return [] // 新月は光らない
  const out: Cmd[] = []
  // 外側のふち（上から下へ）
  for (let i = 0; i <= n; i++) {
    const a = (PI * i) / n
    const y = -Math.cos(a) * r, half = Math.sin(a) * r
    out.push({ t: i === 0 ? "M" : "L", x: cx + (waxing ? half : -half), y: cy + y })
  }
  // 境目（下から上へ）
  for (let i = n - 1; i >= 1; i--) {
    const a = (PI * i) / n
    const y = -Math.cos(a) * r, half = Math.sin(a) * r
    out.push({ t: "L", x: cx + (waxing ? k * half : -k * half), y: cy + y })
  }
  out.push({ t: "Z" })
  return out
}

// 1 周する秒数。星は種類ごとに少しずらす（軽い形は速く、重い形はゆっくり）
// 大きな輪の惑星が 1 周する秒数（外の大きな惑星・点線の輪の中くらいの惑星・内の小さな惑星）
export const PLANETS = [48, 26, 13]
// 黄金比。大きさを順に小さくするときの比にする（大きな輪の惑星・はずむ山の高さ・投げた玉の尾）
export const PHI = (1 + Math.sqrt(5)) / 2
// 隠れ時計：大きな輪の惑星を、時針（点線の輪の大きな惑星）・分針（外の輪）・秒針（小さな輪）にする
// on: false で前の惑星（ふわふわ揺れながら回る）にもどす / ticks: 文字盤の 12 個の点 / seconds: 秒針の惑星
// offsetHours: 針がずれていたときの直し（時間で。例：9 時間進んでいたら -9）
export const CLOCK = { on: true, ticks: true, seconds: true, offsetHours: 0 }
export const PERIOD = { sparkle: 12, star8: 15, star6: 20, twoRings: 24, dot: 36, satellite: 30 }
// チクタク回転（4 本の星）：止まって待つ → ゆっくり回って、ほんの少し行きすぎて戻る、を 1 コマずつの角度で表す（90 度 = 1）
// 36 コマを TICK 秒で 1 周（となりどうしで少しずらす）。止まっている 16 コマ + 動く 20 コマ
// 主張しすぎないように、動きはなめらか・行きすぎは 4% だけ
export const TICK = [5, 6]
const TICK_HOLD = 16, TICK_MOVE = 20, TICK_OVER = 0.04
export function tickAngles(): number[] {
  const out: number[] = []
  for (let i = 0; i < TICK_HOLD; i++) out.push(0)
  for (let i = 1; i <= TICK_MOVE; i++) {
    const u = i / TICK_MOVE
    if (u <= 0.8) {
      const a = 0.5 - 0.5 * Math.cos(Math.PI * (u / 0.8)) // ゆっくり出て、ゆっくり着く
      out.push(a * (1 + TICK_OVER))
    } else {
      const k = (u - 0.8) / 0.2
      out.push(1 + TICK_OVER * (1 - k * k * (3 - 2 * k))) // 行きすぎた分を戻す
    }
  }
  return out
}

// 線が行き来する 1 往復の秒数（となりどうしで少しずらす）
export const SWING = [7, 9]

export type Drawing = {
  theme: Theme
  width: number
  height: number
  panel: Cmd[] // 額縁（角が内側にへこんだ形）
  fills: Cmd[] // 金で塗る
  strokes: Cmd[] // 金の線
  bgStrokes: Cmd[] // 背景色の線（塗りの上に抜きの線を引く）
  grid: Cmd[] // マスの枠
  stars: Star[]
  orbits: Orbit[] // 点が回る円（模様の輪・半円・四分円など）。あとで点の位置をそろえる
  lineWidth: number
  stardust: number // 入れた星くずの数
  comets: number // 入れた流れ星の数
  catches: number // 入れたキャッチボールの数
  wind?: number // 風の強さ（0〜1。わからなければなし）
  windLean: number // 吊り飾りが風下へ傾く角度（ラジアン。右がプラス）
  moon: number // 月齢（0〜1）
  origin: { x: number; y: number; far: number } // 時間差の波が広がり始める点（大きな輪のまん中、なければ枠のまん中）と、いちばん遠い角までの距離
}

const STAR: Record<string, number> = { star8: 1, star8inv: 1, star8ring: 1, star6: 1, sparkle: 1 }
const FILL: Record<string, number> = { fill: 1, disc: 1, quarterFill: 1, pillFill: 1, discInv: 1, triangle: 1 }

type W = [string, number][]
const BASE_1: W = [
  ["empty", 16], ["ring", 5], ["disc", 1.5], ["quarter", 4], ["quarterFill", 1.2],
  ["half", 3], ["dot", 2], ["split", 4], ["fill", 1.2], ["triangle", 1],
  ["star8", 1.2], ["star8inv", 0.8], ["star8ring", 0.8], ["star6", 1.2], ["sparkle", 1.2],
  ["twoRings", 1.5], ["discInv", 0.8], ["pendant", 3],
  ["halve", 3], ["quad", 2],
]
const BASE_2H: W = [["pill", 3], ["pillFill", 1.5], ["fill", 1], ["split", 2], ["empty", 3], ["comet", 8], ["catch", 8]]
const BASE_2V: W = [["fill", 1.5], ["twoRingsV", 2], ["empty", 3], ["pendant", 2.5]]
// 4 マス分の大きな図形（ほとんどは大きな輪。衛星の点も回る）
// bigRing: 大きな輪の中に、点線の輪・小さな輪・まん中の星が入れ子になって、それぞれの速さで回る
const BASE_BIG: W = [["bigRing", 5], ["star8ring", 1], ["twoRings", 0.6]]
const BIG_CHANCE = 0.85

// ---- 余白 ----
// emptyBoost: 何も置かないマスの出やすさ（1 で今まで通り。大きいほど空きマスが増える）
// rows: 縦に並ぶマスの数のめやす
// stardust: 空きマスに入れる星くず（またたく十字）の数の上限
// maxEmpty: 何も置かないマスの数の上限（これを超えると、空きマス以外から選び直す。空きすぎて寂しくならないように）
// dustAlways: true なら、空きマスには星くずを必ず入れる（stardust の上限まで）
// inset: 0 なら今まで通り（枠のところでマスが切れる）。プラスなら、切れるマスを作らず、枠との間にこの幅（pt）の余白をあける
// ---- 線のマス ----
// tee: 縦線に横の枝が付く T 字をどうするか。"tee" = T 字のまま / "none" = 枝なし（まっすぐな線だけ）/ "diamond" = 枝の代わりに線のまん中に小さなひし形
// weight: 線のマスの出やすさ（1 で今まで通り）
// motion: ひし形だけの動き。"none" = 線といっしょに動くだけ / "slide" = 線の上を端から端へ行き来
export const LINES: { tee: "tee" | "none" | "diamond"; weight: number; motion: "none" | "slide" } = { tee: "diamond", weight: 1, motion: "slide" }
// ひし形が線の上を行き来する動き（コマ数と 1 往復の秒数。秒数はとなりどうしで少しずらす）
export const DIAMOND_MOTION = { slide: { frames: 48, seconds: [11, 13] } }

// ---- 情報量をおさえる ----
// overflow: コマ数の上限を超えたマスを何にするか。"any" = コマ送りでない図形なら何でも（回る星や輪が増えやすい）/ "quiet" = 動かない静かな図形か、何もないマス
// spinMax: 回る図形（星・輪・ふたつの輪・小さな丸）のマスの数の上限。超えたら静かな図形にする
export const CALM: { overflow: "any" | "quiet"; spinMax: number } = { overflow: "quiet", spinMax: 6 }
// 回る図形と、動かない静かな図形（blank は星くずも入れない、ほんとうに何もないマス）
const SPIN: Record<string, number> = { ring: 1, dot: 1, twoRings: 1, star8: 1, star8inv: 1, star8ring: 1, star6: 1, sparkle: 1 }
const QUIET: Record<string, number> = { halve: 1, quad: 1, blank: 1, fill: 1, disc: 1, discInv: 1, quarter: 1, quarterFill: 1, half: 1, triangle: 1, twoRingsV: 1, pill: 1, pillFill: 1 }

// 端のマス：calm が true なら、枠で切れるマスには動くものを置かない（false で前の出方）
export const EDGE = { calm: true }
const MOVING: Record<string, number> = { ...SPIN, pendant: 1, comet: 1, split: 1, catch: 1 }

// 込みぐあいをならす：まわりのマスの重さ（空き 0・線 1・塗りや星 2）の平均が crowded 以上なら calm の倍率、sparse 以下なら lively の倍率で選びやすさを変える
// heavy: 塗りや星の選びやすさ / empty: 空きマスの選びやすさ
export const BALANCE = { on: true, crowded: 1.15, sparse: 0.6, calm: { heavy: 0.3, empty: 2.5 }, lively: { heavy: 1.6, empty: 0.45 } }
export const SPACE = { emptyBoost: 1, rows: 3.6, stardust: 9, inset: 0, maxEmpty: 7, dustAlways: true }

// ---- 時間差の波（マス目の交点の小さなひし形が、大きな輪から外へ順番に光る） ----
// on: false で止める / frames: 1 周のコマ数 / seconds: 1 周の秒数（波が 1 回通る間隔）
// spread: 波が端まで届くのにかかる時間（1 周のうちの割合）/ rest: 光っていないときの濃さ（0 で見えない）/ r: ひし形の大きさ
export const WAVE = { on: false, frames: 36, seconds: 12, spread: 0.4, rest: 0.18, r: 2.1 }
const WAVE_PULSE = [0.5, 1, 0.7, 0.4] // 波が通るときの明るさ（rest との間を補う）


function weighted(list: W, th: Theme): W {
  return list.map(([k, w]) => {
    if (STAR[k]) w *= th.stars
    if (FILL[k]) w *= th.fills
    if (k === "empty") w *= th.empty * SPACE.emptyBoost
    if (k === "split") w *= LINES.weight
    if (k in EXTRAS && !EXTRAS[k]) w = 0
    return [k, w] as [string, number]
  }).filter((e) => e[1] > 0)
}

// ---- 後から足した飾り ----
// 元の幾何学模様の雰囲気に戻すため、模様の外から持ち込んだ飾りは止めてある。true にすると、また出るようになる（吊り飾りと流れ星は、下の DECOR で出す割合を決めている）
// pendant: 吊り飾り / comet: 流れ星 / catch: キャッチボール / split: 両端に玉のある、行き来する線
export const EXTRAS: Record<string, boolean> = { pendant: false, comet: false, catch: false, split: false }
// 吊り飾りと流れ星が 1 枚に出る割合（0〜1）。1 にするといつも出る、0 で出ない
// （吊り飾りは 1〜2 マス、流れ星は 1 つ。枠で切れないマスに置く）
export const DECOR = { pendant: 0.5, comet: 0.4 }

function mulberry32(a: number) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PI = Math.PI

// ---- 星の形（(cx,cy) 中心、半径 R、角度 ang） ----
function star8(cx: number, cy: number, R: number, ang: number): Cmd[] {
  const out: Cmd[] = []
  for (let i = 0; i < 16; i++) {
    const a = ang + (i * PI) / 8 - PI / 2
    const len = i % 2 === 1 ? R * 0.2 : i % 4 === 0 ? R : R * 0.55
    out.push({ t: i === 0 ? "M" : "L", x: cx + Math.cos(a) * len, y: cy + Math.sin(a) * len })
  }
  out.push({ t: "Z" })
  return out
}

function sparkle(cx: number, cy: number, R: number, ang: number): Cmd[] {
  const out: Cmd[] = []
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * PI) / 2 - PI / 2, b = a + PI / 2
    if (i === 0) out.push({ t: "M", x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R })
    out.push({
      t: "Q",
      x: cx + Math.cos(b) * R,
      y: cy + Math.sin(b) * R,
      cx: cx + Math.cos(a + PI / 4) * R * 0.12,
      cy: cy + Math.sin(a + PI / 4) * R * 0.12,
    })
  }
  out.push({ t: "Z" })
  return out
}

function star6(cx: number, cy: number, R: number, ang: number): { fill: Cmd[]; stroke: Cmd[] } {
  const pts: [number, number][] = []
  for (let i = 0; i < 12; i++) {
    const a = ang + (i * PI) / 6 - PI / 2
    const len = i % 2 === 0 ? R : R * 0.5
    pts.push([cx + Math.cos(a) * len, cy + Math.sin(a) * len])
  }
  const fill: Cmd[] = []
  for (let i = 0; i < 12; i += 2) {
    const tip = pts[i], side = pts[(i + 1) % 12]
    fill.push({ t: "M", x: cx, y: cy }, { t: "L", x: tip[0], y: tip[1] }, { t: "L", x: side[0], y: side[1] }, { t: "Z" })
  }
  const stroke: Cmd[] = pts.map((p, i) => ({ t: i === 0 ? "M" : "L", x: p[0], y: p[1] }) as Cmd)
  stroke.push({ t: "Z" })
  return { fill, stroke }
}

// 角が内側にへこんだ額縁
function panelPath(x: number, y: number, w: number, h: number, n: number): Cmd[] {
  return [
    { t: "M", x: x + n, y },
    { t: "L", x: x + w - n, y },
    { t: "A", cx: x + w, cy: y, r: n, a0: PI, da: -PI / 2 },
    { t: "L", x: x + w, y: y + h - n },
    { t: "A", cx: x + w, cy: y + h, r: n, a0: -PI / 2, da: -PI / 2 },
    { t: "L", x: x + n, y: y + h },
    { t: "A", cx: x, cy: y + h, r: n, a0: 0, da: -PI / 2 },
    { t: "L", x, y: y + n },
    { t: "A", cx: x, cy: y, r: n, a0: PI / 2, da: -PI / 2 },
    { t: "Z" },
  ]
}

// 命令の点を (dx, dy) だけずらす
function moveCmds(cmds: Cmd[], dx: number, dy: number): Cmd[] {
  return cmds.map((c) => {
    if (c.t === "M" || c.t === "L") return { ...c, x: c.x + dx, y: c.y + dy }
    if (c.t === "Q") return { ...c, x: c.x + dx, y: c.y + dy, cx: c.cx + dx, cy: c.cy + dy }
    if (c.t === "A" || c.t === "C") return { ...c, cx: c.cx + dx, cy: c.cy + dy }
    if (c.t === "R") return { ...c, x: c.x + dx, y: c.y + dy }
    return c
  }) as Cmd[]
}

// 円弧だけを描く（前の図形とつながらないように、始まりの点に移ってから）
function arc(cx: number, cy: number, r: number, a0: number, da: number): Cmd[] {
  return [{ t: "M", x: cx + Math.cos(a0) * r, y: cy + Math.sin(a0) * r }, { t: "A", cx, cy, r, a0, da }]
}

// rows: 縦に並ぶマスの数のめやす
export function makeDrawing(seed: number, hour: number, width: number, height: number, rows = SPACE.rows, env: Env = {}): Drawing {
  const th0 = themeFor(hour)
  skyNow = WEATHER.on && env.sky ? WEATHER[env.sky] : SKY_NONE
  // 天気で星と塗りの出やすさを変える（星は夜の倍率と重なりすぎないように上限をつける）
  const th: Theme = { ...th0, stars: Math.min(th0.stars * skyNow.stars, SILVER_WEIGHTS.stars * WEATHER.starCap), fills: th0.fills * skyNow.fills }
  const rnd = mulberry32(seed)
  const pick = (list: W): string => {
    let total = 0
    for (const e of list) total += e[1]
    let x = rnd() * total
    for (const e of list) {
      x -= e[1]
      if (x <= 0) return e[0]
    }
    return list[0][0]
  }
  // 天気の図形ごとの倍率と、今日のテーマの倍率をかける。夜・天気・テーマが重なっても、ふだんの TODAY.cap 倍までにする
  const today = todayTheme(env.now ?? new Date())
  const sb = (list: W): W =>
    list.map(([k, w]) => {
      const base = STAR[k] ? th.stars / SILVER_WEIGHTS.stars : FILL[k] ? th.fills / SILVER_WEIGHTS.fills : 1
      const extra = (skyNow.boost[k] ?? 1) * (today.includes(k) ? TODAY.boost : 1)
      const total = base * extra
      return [k, total > TODAY.cap ? (w * extra * TODAY.cap) / total : w * extra] as [string, number]
    })
  const S1 = sb(weighted(BASE_1, th)), S2H = sb(weighted(BASE_2H, th)), S2V = sb(weighted(BASE_2V, th))
  // 玉の流れが内側のマスを使うので、残りのマスでは回る図形（星・輪など）を出やすくして、前と同じくらい出るようにする
  const S1F: W = S1.map(([k, w]) => [k, SPIN[k] ? w * FLOW.spinBoost : w] as [string, number])
  let flowed = false

  const m = 6
  const P = { x: m, y: m, w: width - 2 * m, h: height - 2 * m, n: 10 }
  let S = P.h / rows
  let COLS = Math.ceil(P.w / S) + 1, ROWS = Math.ceil(P.h / S) + 1
  // 余白をあけるときは、枠の内側に収まるマスだけを並べる（端で切れるマスを作らない）
  const inset = SPACE.inset > 0
  if (inset) {
    ROWS = Math.max(2, Math.floor(rows))
    S = (P.h - 2 * SPACE.inset) / ROWS
    COLS = Math.max(2, Math.floor((P.w - 2 * SPACE.inset) / S))
  }
  const OX = P.x + (P.w - COLS * S) / 2, OY = P.y + (P.h - ROWS * S) / 2

  const d: Drawing = {
    theme: th, width, height,
    panel: panelPath(P.x, P.y, P.w, P.h, P.n),
    fills: [], strokes: [], bgStrokes: [], grid: [], stars: [], stardust: 0, comets: 0, catches: 0, orbits: [],
    lineWidth: 1,
    wind: windLevel(env.wind),
    windLean: 0,
    moon: moonPhase(env.now ?? new Date()),
    origin: { x: P.x + P.w / 2, y: P.y + P.h / 2, far: 1 },
  }
  // 風が東から西へ吹くと、吊り飾りは左（西）へ傾く。南北の風は画面では向きがないので、東西の分だけ使う
  if (d.wind !== undefined && env.windFrom !== undefined) {
    const toEast = -Math.sin((env.windFrom * PI) / 180) // 風下が東ならプラス
    d.windLean = (toEast * d.wind * WIND_SWAY.lean * PI) / 180
  }
  let empties = 0 // 何も置かなかったマスの数
  let pendants = 0 // 吊り飾りのマスの数
  let frameUsed = 0 // コマ送りのコマ数（おおよそ）
  let spins = 0 // 回る図形のマスの数
  // 静かな図形の候補（そのマスの形で選べるもの＋何もないマス）
  const quietOf = (list: W): W => [...list.filter((e) => QUIET[e[0]]), ["blank", 6]]
  const used: boolean[][] = []
  for (let r = 0; r < ROWS; r++) used.push(new Array(COLS).fill(false))

  // 4 マス分（2×2）の大きな図形をひとつ、ちゃんと見える場所に置く（たまに置かない）
  // 連鎖するからくり（上下の段もつかって、マスをたどる）。入ったときは、レールは入れない
  let chained = false
  if (CHAIN.on && rnd() < CHAIN.chance) {
    const ok = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS && !used[r][c] && insidePanel(d, OX + c * S, OY + r * S, S, S)
    const outside = (r: number, c: number) => r < 0 || r >= ROWS || c < 0 || c >= COLS || !insidePanel(d, OX + c * S, OY + r * S, S, S)
    const plan = findChain(ROWS, COLS, ok, outside, rnd)
    if (plan) {
      addChain(d, plan, OX, OY, S, rnd)
      for (const b of plan) {
        used[b.row][b.c0] = used[b.row][b.c0 + 1] = true
        d.grid.push({ t: "R", x: OX + b.c0 * S, y: OY + b.row * S, w: 2 * S, h: S })
      }
      frameUsed = FRAME_BUDGET // コマ送りはからくりだけにする（ほかのコマ送りの飾りは、静かな図形にする）
      chained = true
    }
  }
  let big: { r: number; c: number } | null = null
  // からくりがあるときは、空いている 2×2 の場所があれば、そこに大きな図形を置く
  const bigSpots: { r: number; c: number }[] = []
  if (chained)
    for (let r = 1; r <= ROWS - 3; r++)
      for (let c = 1; c <= COLS - 3; c++) if (!used[r][c] && !used[r + 1][c] && !used[r][c + 1] && !used[r + 1][c + 1]) bigSpots.push({ r, c })
  if (chained ? bigSpots.length > 0 && rnd() < BIG_CHANCE : inset ? rnd() < BIG_CHANCE : ROWS >= 4 && COLS >= 4 && rnd() < BIG_CHANCE) {
    big = chained
      ? bigSpots[Math.floor(rnd() * bigSpots.length)]
      : inset
        ? { r: Math.floor(rnd() * (ROWS - 1)), c: Math.floor(rnd() * (COLS - 1)) }
        : { r: 1 + Math.floor(rnd() * (ROWS - 3)), c: 1 + Math.floor(rnd() * (COLS - 3)) }
    for (let dr = 0; dr < 2; dr++) for (let dc = 0; dc < 2; dc++) used[big.r + dr][big.c + dc] = true
    d.origin.x = OX + (big.c + 1) * S
    d.origin.y = OY + (big.r + 1) * S
  }
  {
    const o = d.origin
    o.far = Math.max(...[[P.x, P.y], [P.x + P.w, P.y], [P.x, P.y + P.h], [P.x + P.w, P.y + P.h]].map(([px, py]) => Math.hypot(px - o.x, py - o.y)))
  }
  // 玉が流れるレール（マスをまたいで曲がりくねる）。通るマスは used にして、ほかの図形を置かない
  // 2 本目は 1 本目と同じマスを通ってもよい（そのマスの反対の角を回る弧にして、すれ違う）
  // 輪をつないだ流れ（模様の輪をマスからマスへつなぎ、玉が受け渡されていく）
  if (!chained && FLOW.on) {
    const ok = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS && !used[r][c] && insidePanel(d, OX + c * S, OY + r * S, S, S)
    const outside = (r: number, c: number) => r < 0 || r >= ROWS || c < 0 || c >= COLS || !insidePanel(d, OX + c * S, OY + r * S, S, S)
    const path = findFlow(ROWS, COLS, ok, outside, rnd)
    if (path) {
      const tempo0 = TEMPO[th.name] ?? { streams: 1, period: FLOW.period }
      const tempo = { ...tempo0, period: tempo0.period * skyNow.tempo }
      const first = d.stars.length
      const fl = addFlow(d, path, OX, OY, S, rnd, ok, tempo.period)
      // 時間帯で玉の数を変える：同じ道に、半周（2 つなら）ずらした玉の流れをもう 1 本重ねる
      const flowStars = d.stars.slice(first)
      for (let k = 1; k < tempo.streams; k++) {
        const dl = (2 * PI * k) / tempo.streams
        for (const st of flowStars) {
          if (st.rider) st.rider.balls.push(...st.rider.balls.filter((b) => b.da === 0).map((b) => ({ ...b, da: -dl })))
          if (st.epi) d.stars.push({ ...st, epi: { ...st.epi, arms: st.epi.arms.map((am) => ({ ...am, a: am.a - am.rate * dl })) } })
          if (st.shuttle) { const ds = (dl * tempo.period) / st.shuttle.period; d.stars.push({ ...st, shuttle: { ...st.shuttle, a1: st.shuttle.a1 - ds, a2: st.shuttle.a2 + ds } }) }
        }
      }
      // はじく振り子のマス：ほかの図形を置かない
      if (fl.cat) {
        const [cr, cc] = fl.cat
        used[cr][cc] = true
        d.grid.push({ t: "R", x: OX + cc * S, y: OY + cr * S, w: S, h: S })
      }
      const freed = new Set(fl.freed)
      for (const p of path) {
        if (freed.has(p)) continue // 玉が上を飛んでいくマスは、ふつうの模様にする
        used[p.r][p.c] = true
        d.grid.push({ t: "R", x: OX + p.c * S, y: OY + p.r * S, w: S, h: S })
      }
      // はずむ玉が着く星を置いたマスは、ほかの図形を置かない
      for (const [r, c] of fl.reserved) {
        if (used[r][c]) continue
        used[r][c] = true
        d.grid.push({ t: "R", x: OX + c * S, y: OY + r * S, w: S, h: S })
      }
      chained = true
      flowed = true
    }
  }
  if (!chained && TRACK.on && rnd() < TRACK.chance) {
    const onTrack = new Map<string, string>() // レールが通ったマス → その弧の中心の角（"TL" など）
    const periods = TRACK.periods.slice()
    for (let t = 0; t < 2; t++) {
      if (t === 1 && rnd() >= TRACK.second) break
      const key = (r: number, c: number) => r + "," + c
      const outside = (r: number, c: number) => r < 0 || r >= ROWS || c < 0 || c >= COLS || !insidePanel(d, OX + c * S, OY + r * S, S, S)
      const isBig = (r: number, c: number) => !!big && r >= big.r && r < big.r + 2 && c >= big.c && c < big.c + 2
      // 玉の出入り口：左右の枠の下と、大きな輪（どの向きからでも。玉が輪から出てきたり、輪に吸い込まれたりする）
      const edge = (r: number, c: number, side: Side) => isBig(r, c) || ((side === "L" || side === "R") && outside(r, c))
      const free = (r: number, c: number) => !outside(r, c) && !isBig(r, c) && (!used[r][c] || onTrack.has(key(r, c)))
      const allow = (r: number, c: number, enter: Side, exit: Side) => {
        const k = onTrack.get(key(r, c))
        return k === undefined || (k !== "x" && k === oppositeCorner(cornerOf(enter, exit)))
      }
      const [lo, hi] = t === 0 ? TRACK.len : TRACK.len2
      const fresh = (r: number, c: number) => !onTrack.has(key(r, c))
      const path = findTrack(ROWS, COLS, free, fresh, edge, allow, lo, hi, rnd) ?? findTrack(ROWS, COLS, free, fresh, edge, allow, 4, lo - 1, rnd)
      if (!path) continue
      const period = periods.splice(Math.floor(rnd() * periods.length), 1)[0]
      addTrack(d, path, OX, OY, S, period, pick(TRACK.balls).split(","))
      for (const p of path)
        for (const q of p.cells) {
          // 2 本が通ったマスと、大きな弧のマスには、もう別のレールを通さない
          onTrack.set(key(q.r, q.c), onTrack.has(key(q.r, q.c)) || p.R > 1 ? "x" : cornerOf(p.enter, p.exit))
          used[q.r][q.c] = true
        }
    }
  }

  // 吊り飾りと流れ星は、DECOR の割合で 1 枚ごとに出すかを決めて、置くマスも先に決めておく
  // （模様の並びが変わらないように、別の乱数で決める）
  const rnd2 = mulberry32(seed ^ 0x5bd1e995)
  const forced = new Map<string, string>()
  const spotsFor = (w: number) => {
    const out: [number, number][] = []
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c + w <= COLS; c++) {
        if (used[r][c] || (w === 2 && used[r][c + 1]) || (big && r >= big.r && r <= big.r + 1 && c + w - 1 >= big.c && c <= big.c + 1)) continue
        if (!insidePanel(d, OX + c * S, OY + r * S, w * S, S)) continue
        out.push([r, c])
      }
    return out
  }
  if (rnd2() < DECOR.comet) {
    const sp = spotsFor(2)
    if (sp.length) {
      const [r, c] = sp[Math.floor(rnd2() * sp.length)]
      forced.set(r + "," + c, "comet")
      used[r][c + 1] = true
    }
  }
  if (rnd2() < DECOR.pendant) {
    const sp = spotsFor(1).filter(([r, c]) => !forced.has(r + "," + c))
    const n = Math.min(sp.length, rnd2() < 0.5 ? 1 : PENDANT_MAX)
    for (let i = 0; i < n; i++) {
      const [r, c] = sp.splice(Math.floor(rnd2() * sp.length), 1)[0]
      forced.set(r + "," + c, "pendant")
    }
  }

  // 込みぐあい：マスごとの重さ（空き 0・線 1・塗りや星 2）。まわりが込んでいれば軽いものを、さびしければ重いものを選びやすくする
  const weight: (number | undefined)[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(undefined))
  const markW = (r: number, c: number, w: number, h: number, v: number) => {
    for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) if (r + dr < ROWS && c + dc < COLS) weight[r + dr][c + dc] = v
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (used[r][c]) weight[r][c] = 1 // 玉の道など
  if (big) markW(big.r, big.c, 2, 2, 2)
  const kindWeight = (k: string) => (k === "empty" || k === "blank" ? 0 : FILL[k] || STAR[k] || SPIN[k] ? 2 : 1)
  const balanced = (list: W, r: number, c: number): W => {
    if (!BALANCE.on) return list
    let t = 0, n = 0
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      const v = weight[r + dr]?.[c + dc]
      if (v !== undefined) { t += v; n++ }
    }
    if (n < 2) return list
    const avg = t / n
    const f = avg >= BALANCE.crowded ? BALANCE.calm : avg <= BALANCE.sparse ? BALANCE.lively : null
    if (!f) return list
    return list.map(([k, w]) => [k, w * (kindWeight(k) === 2 ? f.heavy : kindWeight(k) === 0 ? f.empty : 1)] as [string, number])
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const fk = forced.get(r + "," + c)
      if (fk) {
        const w = fk === "comet" ? 2 : 1
        const x = OX + c * S, y = OY + r * S
        used[r][c] = true
        addShape(d, fk, 0, rnd2() * (PI / 4), x, y, w * S, S, (r + c) % 2 === 0 ? 1 : -1, rnd2)
        d.grid.push({ t: "R", x, y, w: w * S, h: S })
        frameUsed += FRAME_COST[fk] ?? 0
        if (fk === "pendant") pendants++
        markW(r, c, w, 1, 1)
        continue
      }
      if (big && r === big.r && c === big.c) {
        const x = OX + c * S, y = OY + r * S
        addShape(d, pick(BASE_BIG), Math.floor(rnd() * 4), rnd() * (PI / 4), x, y, 2 * S, 2 * S, (r + c) % 2 === 0 ? 1 : -1, rnd)
        d.grid.push({ t: "R", x, y, w: 2 * S, h: 2 * S })
        continue
      }
      if (used[r][c]) continue
      let w = 1, h = 1
      const xr = rnd()
      if (xr < 0.09 && c + 1 < COLS && !used[r][c + 1]) w = 2
      else if (xr < 0.16 && r + 1 < ROWS && !used[r + 1][c]) h = 2
      for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) used[r + dr][c + dc] = true
      const list = balanced(w === 2 ? S2H : h === 2 ? S2V : flowed ? S1F : S1, r, c)
      const x = OX + c * S, y = OY + r * S
      let kind = pick(list)
      // 枠で切れる端のマスには、動くもの（回る図形・吊り飾り・流れ星・行き来する線）を置かない（ほとんど見えないので）
      const edge = EDGE.calm && !insidePanel(d, x, y, w * S, h * S)
      if (kind === "empty") {
        if (empties >= SPACE.maxEmpty) {
          const rest = list.filter((e) => e[0] !== "empty")
          if (rest.length) kind = pick(rest)
        }
        if (kind === "empty") empties++
      }
      // コマ数の上限を超えそうなら、コマ送りを使わない図形から選び直す
      const cost = FRAME_COST[kind] ?? 0
      if (cost > 0 && frameUsed + cost > FRAME_BUDGET) {
        const rest = CALM.overflow === "quiet" ? quietOf(list) : list.filter((e) => !FRAME_COST[e[0]])
        if (rest.length) kind = pick(rest)
      }
      if (edge && MOVING[kind]) kind = pick(quietOf(list))
      // 回る図形が多すぎるときは、静かな図形にする
      if (SPIN[kind] && !(ORBIT.on && ORBITAL[kind])) {
        if (spins >= CALM.spinMax) kind = pick(quietOf(list))
        else spins++
      }
      frameUsed += FRAME_COST[kind] ?? 0
      // 吊り飾りの上限は、空きマスの選び直しのあとで見る（選び直しで吊り飾りが出ることもあるので）
      if (kind === "pendant") {
        if (pendants >= PENDANT_MAX) {
          const rest = list.filter((e) => e[0] !== "pendant" && e[0] !== "empty")
          if (rest.length) kind = pick(rest)
          if (SPIN[kind] && spins >= CALM.spinMax) kind = pick(quietOf(list))
        } else pendants++
      }
      const rot = Math.floor(rnd() * 4)
      const ang = rnd() * (PI / 4)
      addShape(d, kind, rot, ang, x, y, w * S, h * S, (r + c) % 2 === 0 ? 1 : -1, rnd)
      d.grid.push({ t: "R", x, y, w: w * S, h: h * S })
      markW(r, c, w, h, kindWeight(kind))
    }
  }
  if (ORBIT.on) linkOrbits(d, P, rnd)
  if (WAVE.on) addWave(d, OX, OY, S, COLS, ROWS, P, big)
  return d
}

function addShape(d: Drawing, k: string, rot: number, ang: number, x: number, y: number, w: number, h: number, spin: 1 | -1, rnd: () => number = Math.random) {
  const cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h), R = s / 2
  const F = d.fills, St = d.strokes
  switch (k) {
    case "empty":
      addStardust(d, x, y, w, h, rot, ang)
      return
    case "blank":
      return
    case "halve": {
      // マスを線で半分に割る。ときどき片方を塗る
      const u = ang / (PI / 4)
      if (rot % 2 === 0) {
        St.push({ t: "M", x, y: cy }, { t: "L", x: x + w, y: cy })
        if (u < 0.45) F.push({ t: "R", x, y: rot === 0 ? y : cy, w, h: h / 2 })
      } else {
        St.push({ t: "M", x: cx, y }, { t: "L", x: cx, y: y + h })
        if (u < 0.45) F.push({ t: "R", x: rot === 1 ? x : cx, y, w: w / 2, h })
      }
      return
    }
    case "quad": {
      // マスを 4 つの小さなマスに割る。ひとつに塗りか小さな丸を入れる
      St.push({ t: "M", x: cx, y }, { t: "L", x: cx, y: y + h }, { t: "M", x, y: cy }, { t: "L", x: x + w, y: cy })
      const u = ang / (PI / 4)
      const qx = rot % 2 === 0 ? x : cx, qy = rot < 2 ? y : cy
      if (u < 0.4) F.push({ t: "R", x: qx, y: qy, w: w / 2, h: h / 2 })
      else if (u < 0.8) {
        St.push({ t: "M", x: qx + w / 2, y: qy + h / 4 }, { t: "C", cx: qx + w / 4, cy: qy + h / 4, r: Math.min(w, h) / 4 })
        if (ORBIT.on) d.orbits.push({ cx: qx + w / 4, cy: qy + h / 4, r: Math.min(w, h) / 4 })
      }
      return
    }
    case "pendant":
      addPendants(d, x, y, w, h, rnd)
      return
    case "fill":
      F.push({ t: "R", x, y, w, h })
      return
    case "ring": {
      St.push({ t: "C", cx, cy, r: R })
      if (ORBIT.on) {
        d.orbits.push({ cx, cy, r: R })
        return
      }
      // 輪の上を、小さな点が衛星のように回る
      const c0 = s / 2
      d.stars.push({
        x: cx, y: cy, size: s, fill: [{ t: "C", cx: c0, cy: c0 - R, r: Math.max(2, s * 0.06) }], stroke: [], strokeWidth: 0,
        color: "ink", spin, period: PERIOD.satellite, clip: false, chrome: false,
      })
      return
    }
    case "disc":
      F.push({ t: "C", cx, cy, r: R })
      return
    case "discInv":
      F.push({ t: "R", x, y, w, h })
      d.bgStrokes.push({ t: "C", cx, cy, r: R })
      return
    case "dot": {
      // マスの中を、中心のまわりをゆっくり回る
      const qx = rot % 2 === 0 ? w * 0.5 : 0, qy = rot < 2 ? 0 : h * 0.5
      const c: Cmd = { t: "C", cx: qx + w * 0.25, cy: qy + h * 0.25, r: s * 0.24 }
      d.stars.push({
        x: cx, y: cy, size: s, fill: rot === 3 ? [c] : [], stroke: rot === 3 ? [] : [c], strokeWidth: d.lineWidth,
        color: "ink", spin, period: PERIOD.dot, clip: true, chrome: false,
      })
      return
    }
    case "quarter":
    case "quarterFill": {
      const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], p = corners[rot]
      const a0 = [0, 0.5, 1, 1.5][rot] * PI
      if (k === "quarterFill") F.push({ t: "M", x: p[0], y: p[1] }, { t: "A", cx: p[0], cy: p[1], r: s, a0, da: PI / 2 }, { t: "Z" })
      else {
        St.push(...arc(p[0], p[1], s, a0, PI / 2))
        if (ORBIT.on) d.orbits.push({ cx: p[0], cy: p[1], r: s, clip: { x, y, w, h } })
      }
      return
    }
    case "half": {
      const mids = [[cx, y], [x + w, cy], [cx, y + h], [x, cy]], mm = mids[rot], b0 = [0, 0.5, 1, 1.5][rot] * PI
      St.push(...arc(mm[0], mm[1], R, b0, PI))
      if (ORBIT.on) d.orbits.push({ cx: mm[0], cy: mm[1], r: R, clip: { x, y, w, h } })
      return
    }
    case "split": {
      // 線がマスの中をゆっくり行き来する（横線は上下、縦線は左右）。マスの外は切る
      // 線の両端は枠から少し離して、小さな玉で終わらせる
      const lines: Cmd[] = [], beads: Cmd[] = []
      const e = BEAD.inset, br = BEAD.r
      const seg = (x1: number, y1: number, x2: number, y2: number, bead1: boolean, bead2: boolean) => {
        lines.push({ t: "M", x: x1, y: y1 }, { t: "L", x: x2, y: y2 })
        if (bead1) beads.push({ t: "C", cx: x1, cy: y1, r: br })
        if (bead2) beads.push({ t: "C", cx: x2, cy: y2, r: br })
      }
      const horizontal = w > h || rot % 2 === 0
      if (horizontal) seg(e, h / 2, w - e, h / 2, true, true)
      if (w <= h && rot % 2 === 1) seg(w / 2, e, w / 2, h - e, true, true)
      if (rot === 3 && w === h && LINES.tee === "tee") seg(e, h / 2, w / 2, h / 2, true, false) // 縦線につながる側には玉を付けない
      // 線のまん中に小さなひし形（線の向きに長い）を重ねる。LINES.motion で、ひし形だけの動きをコマ送りで足す
      let frames: Cmd[][] | undefined, frameDuration: number | undefined, frameBox: Star["frameBox"]
      if (LINES.tee === "diamond" && (rot === 3 || rot === 0)) {
        const dw = Math.max(2.2, s * 0.05), dh = dw * 1.9
        const len = horizontal ? w : h
        const diamond = (u: number): Cmd[] => {
          // u: 線の始まりからの位置（0〜len）
          const a = dh, b = dw
          const px = horizontal ? u : w / 2, py = horizontal ? h / 2 : u
          return horizontal
            ? [{ t: "M", x: px - a, y: py }, { t: "L", x: px, y: py - b }, { t: "L", x: px + a, y: py }, { t: "L", x: px, y: py + b }, { t: "Z" }]
            : [{ t: "M", x: px, y: py - a }, { t: "L", x: px + b, y: py }, { t: "L", x: px, y: py + a }, { t: "L", x: px - b, y: py }, { t: "Z" }]
        }
        const M = DIAMOND_MOTION
        if (LINES.motion === "slide") {
          // 線の上を端から端へ、ゆっくり行き来する（端の玉の手前で折り返す）
          const reach = len / 2 - e - br - dh - 2
          // コマは線のまわりの細い帯だけに描く（マス全体だと重すぎる）
          frameBox = horizontal ? { x: 0, y: h / 2 - dw - 1, w, h: 2 * dw + 2 } : { x: w / 2 - dw - 1, y: 0, w: 2 * dw + 2, h }
          const fb = frameBox
          frames = Array.from({ length: M.slide.frames }, (_, k) => moveCmds(diamond(len / 2 + reach * Math.sin((2 * PI * k) / M.slide.frames)), -fb.x, -fb.y))
          frameDuration = M.slide.seconds[spin > 0 ? 0 : 1]
        } else {
          beads.push(...diamond(len / 2))
        }
      }
      d.stars.push({
        x: cx, y: cy, size: s, w, h, fill: beads, stroke: lines, strokeWidth: d.lineWidth, color: "ink", spin, period: 0, clip: true, chrome: false,
        swing: { axis: horizontal ? "y" : "x", distance: (horizontal ? h : w) * 0.3, duration: SWING[spin > 0 ? 0 : 1] },
        frames, frameDuration, frameBox,
      })
      return
    }
    case "triangle":
      if (rot % 2 === 0) {
        F.push({ t: "M", x, y }, { t: "L", x: x + w, y: y + h }, { t: "L", x: x + w, y }, { t: "Z" })
        d.bgStrokes.push({ t: "M", x, y }, { t: "L", x: x + w, y: y + h })
      } else {
        F.push({ t: "M", x, y: y + h }, { t: "L", x: x + w, y }, { t: "L", x: x + w, y: y + h }, { t: "Z" })
        d.bgStrokes.push({ t: "M", x, y: y + h }, { t: "L", x: x + w, y })
      }
      return
    case "twoRings": {
      // ふたつの輪が、マスの中心のまわりを回る
      const rr = s / 4, c0 = s / 2
      if (ORBIT.on) {
        // 輪は止めて、それぞれの輪の上を点が回る
        const cs = rot % 2 === 0 ? [[cx, y + rr], [cx, y + s - rr]] : [[x + rr, cy], [x + s - rr, cy]]
        for (const [qx, qy] of cs) {
          St.push({ t: "C", cx: qx, cy: qy, r: rr })
          d.orbits.push({ cx: qx, cy: qy, r: rr })
        }
        return
      }
      const rings: Cmd[] =
        rot % 2 === 0
          ? [{ t: "C", cx: c0, cy: rr, r: rr }, { t: "C", cx: c0, cy: s - rr, r: rr }]
          : [{ t: "C", cx: rr, cy: c0, r: rr }, { t: "C", cx: s - rr, cy: c0, r: rr }]
      d.stars.push({ x: cx, y: cy, size: s, fill: [], stroke: rings, strokeWidth: d.lineWidth, color: "ink", spin, period: PERIOD.twoRings, clip: false, chrome: false })
      return
    }
    case "twoRingsV":
      St.push({ t: "C", cx, cy: y + h / 4, r: w / 2 }, { t: "C", cx, cy: y + (3 * h) / 4, r: w / 2 })
      if (ORBIT.on) d.orbits.push({ cx, cy: y + h / 4, r: w / 2 }, { cx, cy: y + (3 * h) / 4, r: w / 2 })
      return
    case "comet":
      // 流れ星は 1 枚に 1 つまで。枠からはみ出すマスと 2 つ目からは、ふつうの線にする
      if (d.comets >= COMET_MAX || !insidePanel(d, x, y, w, h)) return addShape(d, "split", 0, ang, x, y, w, h, spin, rnd)
      addComet(d, x, y, w, h, rnd)
      return
    case "catch":
      // キャッチボールは 1 枚に CATCH_MAX まで。枠からはみ出すマスと、それより多いぶんは、ふつうの角丸にする
      if (d.catches >= CATCH_MAX || !insidePanel(d, x, y, w, h)) return addShape(d, "pill", rot, ang, x, y, w, h, spin, rnd)
      addCatch(d, x, y, w, h, rnd)
      return
    case "pill":
    case "pillFill": {
      const rad = h / 2
      const path: Cmd[] =
        rot % 2 === 0
          ? [{ t: "M", x: x + w, y }, { t: "L", x: x + rad, y }, { t: "A", cx: x + rad, cy, r: rad, a0: -PI / 2, da: -PI }, { t: "L", x: x + w, y: y + h }]
          : [{ t: "M", x, y }, { t: "L", x: x + w - rad, y }, { t: "A", cx: x + w - rad, cy, r: rad, a0: -PI / 2, da: PI }, { t: "L", x, y: y + h }]
      if (k === "pillFill") F.push(...path, { t: "Z" })
      else {
        St.push(...path)
        // 角丸の丸い端の上も点が通る（丸い端の半分だけ見える）
        if (ORBIT.on) d.orbits.push(rot % 2 === 0 ? { cx: x + rad, cy, r: rad, clip: { x, y, w: rad, h } } : { cx: x + w - rad, cy, r: rad, clip: { x: x + w - rad, y, w: rad, h } })
      }
      return
    }
  }
  if (k === "bigRing") {
    addBigRing(d, cx, cy, s, ang, spin)
    return
  }
  // 星（回るので別に持つ。形はマスの中心を (size/2, size/2) にして作る）
  if (STAR[k]) {
    const size = s, c0 = size / 2
    const star: Star = { x: cx, y: cy, size, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin, period: k === "sparkle" ? PERIOD.sparkle : k === "star6" ? PERIOD.star6 : PERIOD.star8, clip: false, chrome: true }
    if (k === "star8") star.fill = star8(c0, c0, R * 0.95, ang)
    if (k === "star8inv") {
      F.push({ t: "R", x, y, w, h })
      star.fill = star8(c0, c0, R * 0.95, ang)
      star.color = "bg"
    }
    if (k === "star8ring") {
      St.push({ t: "C", cx, cy, r: R })
      star.fill = star8(c0, c0, R * 0.92, ang)
    }
    if (k === "sparkle") {
      // チクタク回転。形は同じでも、角度を変えたコマを並べる（グラデーションは回らないので、1 周しても継ぎ目が出ない）
      star.frames = tickAngles().map((a) => sparkle(c0, c0, R * 0.95, ang + (a * PI) / 2))
      star.frameDuration = TICK[spin > 0 ? 0 : 1]
    }
    if (k === "star6") {
      const s6 = star6(c0, c0, R * 0.8, ang)
      star.fill = s6.fill
      star.stroke = s6.stroke
      star.strokeWidth = d.lineWidth * 1.6
    }
    d.stars.push(star)
  }
}

// 大きな輪（天体の模型のように、輪が入れ子になって回る）
//   外の輪（止まっている）とその上の衛星 → 点線の輪（逆回り）→ 小さな輪とその上の衛星（逆回り）→ まん中のクロームの星
function addBigRing(d: Drawing, cx: number, cy: number, s: number, ang: number, spin: 1 | -1) {
  const R = s / 2, c0 = s / 2, lw = d.lineWidth
  const rev = (spin * -1) as 1 | -1
  const dot = (r: number, size: number): Cmd => ({ t: "C", cx: c0, cy: c0 - r, r: size })
  const mover = (fill: Cmd[], stroke: Cmd[], period: number, sp: 1 | -1, extra: Partial<Star> = {}): Star => ({
    x: cx, y: cy, size: s, fill, stroke, strokeWidth: lw, color: "ink", spin: sp, period, clip: false, chrome: false, ...extra,
  })
  const r1 = R * 0.74, r2 = R * 0.44
  // 輪：外の輪（止まっている）・点線の輪（ゆっくり逆回り）・小さな輪（止まっている）
  d.strokes.push({ t: "C", cx, cy, r: R })
  d.stars.push(mover([], [{ t: "C", cx: c0, cy: c0, r: r1 }], 60, rev, { dash: [2, 6], strokeWidth: lw * 1.3 }))
  d.strokes.push({ t: "C", cx, cy, r: r2 })
  // 惑星：大きいほどゆっくり、小さいほど速い。それぞれ別の輪にのせ、始まりの位置もずらす
  // どれも小さな回転（周転円）に乗せてあり、ふわふわ揺れながら速くなったり遅くなったりして進む
  const th0 = ang * 8
  const planet = (r: number, theta: number, dotR: number, period: number, sp: 1 | -1, rho: number, wobble: number) =>
    mover([], [], period, sp, {
      epicycle: { cx: c0 + Math.sin(theta) * r, cy: c0 - Math.cos(theta) * r, rho, period: wobble, dotR },
    })
  if (CLOCK.on) {
    // 隠れ時計：惑星を本物の時計の針と同じ周期で回す（12 時の位置に置いて、時計の針と同じように回る）
    //   外の輪 = 分針（1 時間で 1 周）、まん中の点線の輪 = 時針（12 時間で 1 周。いちばん大きい惑星）、小さな輪 = 秒針（1 分で 1 周）
    const off = (CLOCK.offsetHours * 2 * PI) / 12 // ずれていたときの直し（時針の角度）
    const hand = (r: number, size: number, period: number, a: number) => mover([{ t: "C", cx: c0 + Math.sin(a) * r, cy: c0 - Math.cos(a) * r, r: size }], [], period, 1)
    // 文字盤のしるし：外の輪と点線の輪のあいだに 12 個の小さな点（12・3・6・9 時は少し大きく）
    if (CLOCK.ticks) {
      const rt = (R + r1) / 2
      for (let i = 0; i < 12; i++) {
        const a = (i * PI) / 6
        d.fills.push({ t: "C", cx: cx + Math.sin(a) * rt, cy: cy - Math.cos(a) * rt, r: i % 3 === 0 ? Math.max(1.1, s * 0.014) : Math.max(0.6, s * 0.007) })
      }
    }
    // 惑星の大きさは、時針 → 分針 → 秒針の順に黄金比（1.618 倍）ずつ小さくする
    d.stars.push(hand(r1, Math.max(3.2, s * 0.05), 12 * 3600, off))
    d.stars.push(hand(R, Math.max(3.2 / PHI, (s * 0.05) / PHI), 3600, (CLOCK.offsetHours % 1) * 2 * PI))
    if (CLOCK.seconds) d.stars.push(hand(r2, Math.max(3.2 / PHI / PHI, (s * 0.05) / PHI / PHI), 60, 0))
  } else {
    d.stars.push(planet(R, th0, Math.max(3.2, s * 0.05), PLANETS[0], spin, Math.max(2.6, s * 0.035), 4.5))
    d.stars.push(planet(r1, th0 + 2.1, Math.max(3.2 / PHI, (s * 0.05) / PHI), PLANETS[1], rev, Math.max(2.2, s * 0.03), 3.5))
    d.stars.push(planet(r2, th0 + 4.2, Math.max(3.2 / PHI / PHI, (s * 0.05) / PHI / PHI), PLANETS[2], spin, Math.max(1.8, s * 0.025), 2.5))
  }
  // まん中は今夜の月（止まっていて、線と同じ銀一色。暗い側もうっすら輪郭だけ見える）
  const R3 = r2 * 0.62
  if (d.moon !== undefined) {
    const rm = R3 * 0.78
    d.strokes.push({ t: "C", cx, cy, r: rm }) // 月の輪郭（新月でも形がわかる）
    // 左右反転すると満ち欠けの向きが逆になるので、向きは 1 にする
    if (skyNow.moon) d.stars.push(mover(moonLit(c0, c0, rm, d.moon), [], 0, 1, { chrome: false, still: true })) // くもり・雨・雷のときは輪郭だけ
    return
  }
  const pickStar = Math.floor((ang / (PI / 4)) * 3) % 3
  const star = mover([], [], PERIOD.star8, spin, { chrome: true })
  if (pickStar === 0) {
    star.fill = sparkle(c0, c0, R3, 0)
    star.period = PERIOD.sparkle
  } else if (pickStar === 1) {
    star.fill = star8(c0, c0, R3, 0)
  } else {
    const s6 = star6(c0, c0, R3 * 0.9, 0)
    star.fill = s6.fill
    star.stroke = s6.stroke
    star.strokeWidth = lw * 1.4
    star.period = PERIOD.star6
  }
  d.stars.push(star)
}

// ---- 極細の十字のきらめき（縦長。腕は髪の毛くらいの細さ） ----
export function hairCross(cx: number, cy: number, L: number, w = 0.32): Cmd[] {
  const Lh = L * 0.72
  return [
    { t: "M", x: cx, y: cy - L },
    { t: "L", x: cx + w, y: cy - w },
    { t: "L", x: cx + Lh, y: cy },
    { t: "L", x: cx + w, y: cy + w },
    { t: "L", x: cx, y: cy + L },
    { t: "L", x: cx - w, y: cy + w },
    { t: "L", x: cx - Lh, y: cy },
    { t: "L", x: cx - w, y: cy - w },
    { t: "Z" },
  ]
}

// ---- 吊り飾りの線（マスの上の枠から細い線が垂れ下がり、先に点・小さな輪・十字のきらめきが付く） ----
// 上の端を支点に、振り子のようにゆっくり揺れる。角度を変えた絵をコマ送りで並べる（AnimatedFrames）
// 吊り飾りのマスは 1 枚に PENDANT_MAX マスまで（部品が多くて表示が重くなるので。2026-12-05、5 マス入ると 7 秒ほどかかった）
export const PENDANT_MAX = 2
// コマ送りの飾りのコマ数の合計の上限（1 枚あたり）。ウィジェットはコマを全部重ねて描くので、多いと表示に時間がかかり、止まることもある
// （2026-12-05 実機：400 コマで 7 秒、もっと多いと開かない）。超えそうなマスは、コマ送りを使わない図形（なめらかに回る星や輪など）にする
// 動きそのもの（コマ数・速さ）は変えない
export const FRAME_BUDGET = 300
// 種類ごとのおおよそのコマ数（線は吊り飾りの線と塗りで 2 倍に数える）
const FRAME_COST: Record<string, number> = { sparkle: 36, empty: 24, split: 48, comet: 96, pendant: 64, catch: 64 } // catch は CATCH_FRAMES と同じ
export const PENDANT_SWAY = { degrees: [2.5, 4.5], seconds: [5, 8], frames: 16 }

// (px, py) を中心に、命令の点を角度 a だけ回す
function rotateCmds(cmds: Cmd[], px: number, py: number, a: number): Cmd[] {
  const cos = Math.cos(a), sin = Math.sin(a)
  const rx = (x: number, y: number) => px + (x - px) * cos - (y - py) * sin
  const ry = (x: number, y: number) => py + (x - px) * sin + (y - py) * cos
  return cmds.map((c) => {
    if (c.t === "M" || c.t === "L") return { t: c.t, x: rx(c.x, c.y), y: ry(c.x, c.y) }
    if (c.t === "Q") return { t: "Q", x: rx(c.x, c.y), y: ry(c.x, c.y), cx: rx(c.cx, c.cy), cy: ry(c.cx, c.cy) }
    if (c.t === "A") return { t: "A", cx: rx(c.cx, c.cy), cy: ry(c.cx, c.cy), r: c.r, a0: c.a0 + a, da: c.da }
    if (c.t === "C") return { t: "C", cx: rx(c.cx, c.cy), cy: ry(c.cx, c.cy), r: c.r }
    return c
  }) as Cmd[]
}

function addPendants(d: Drawing, x: number, y: number, w: number, h: number, rnd: () => number) {
  const n = 1 + Math.floor(rnd() * 3)
  const lw = d.lineWidth * 0.8
  // 風がわかるときは、風の強さで振れ幅と速さを決める（弱い風ほど小さくゆっくり）
  const wl = d.wind
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const sw =
    wl === undefined
      ? PENDANT_SWAY
      : {
          degrees: [lerp(WIND_SWAY.calm.degrees[0], WIND_SWAY.strong.degrees[0], wl), lerp(WIND_SWAY.calm.degrees[1], WIND_SWAY.strong.degrees[1], wl)],
          seconds: [lerp(WIND_SWAY.calm.seconds[0], WIND_SWAY.strong.seconds[0], wl), lerp(WIND_SWAY.calm.seconds[1], WIND_SWAY.strong.seconds[1], wl)],
          frames: PENDANT_SWAY.frames,
        }
  // 同じマスの吊り飾りは、そろって揺れる（振れ幅・速さ・位相を共通にする。マスごとには変える）
  const amp = ((sw.degrees[0] + rnd() * (sw.degrees[1] - sw.degrees[0])) * PI) / 180
  const phase = rnd() * 2 * PI
  // 角度はプラスで時計回り（下の端が左へ動く）なので、右へ傾けるときはマイナスにする
  const angles = Array.from({ length: sw.frames }, (_, k) => -d.windLean + amp * Math.sin(phase + (2 * PI * k) / sw.frames))
  const duration = sw.seconds[0] + rnd() * (sw.seconds[1] - sw.seconds[0])
  for (let i = 0; i < n; i++) {
    const px = x + (w * (i + 1)) / (n + 1) + (rnd() - 0.5) * (w / (n + 1)) * 0.5
    const L = h * (0.3 + rnd() * 0.45)
    // 揺れても切れないよう、幅に余裕をもたせた箱に描く（風が強いときは広げる）
    const bw = Math.max(26, Math.ceil(2 * ((L + 12) * Math.sin(amp + Math.abs(d.windLean)) + 6))), c = bw / 2
    const stroke: Cmd[] = []
    const fill: Cmd[] = []
    const kind = Math.floor(rnd() * 3)
    if (kind === 0) {
      // 点
      stroke.push({ t: "M", x: c, y: 0 }, { t: "L", x: c, y: L })
      fill.push({ t: "C", cx: c, cy: L + 1.2, r: 1.7 })
    } else if (kind === 1) {
      // 小さな輪
      const rr = 2.3
      stroke.push({ t: "M", x: c, y: 0 }, { t: "L", x: c, y: L }, { t: "C", cx: c, cy: L + rr, r: rr })
    } else {
      // 十字のきらめき（線から少し離して吊る）
      stroke.push({ t: "M", x: c, y: 0 }, { t: "L", x: c, y: L })
      fill.push(...hairCross(c, L + 6, 4.5))
    }
    // ときどき、線の途中に小さな玉
    if (rnd() < 0.4) fill.push({ t: "C", cx: c, cy: L * (0.35 + rnd() * 0.25), r: 1.1 })
    const bh = L + 12
    d.stars.push({
      x: px, y: y + bh / 2, size: bw, w: bw, h: bh, fill: [], stroke: [], strokeWidth: lw, color: "ink", spin: 1, period: 0, clip: false, chrome: false,
      frames: angles.map((a) => rotateCmds(fill, c, 0, a)),
      frameStrokes: angles.map((a) => rotateCmds(stroke, c, 0, a)),
      frameDuration: duration,
    })
  }
}

// ---- 流れ星（尾の長い 4 本の星を横に寝かせ、反対側に小さな星を 2 つ。小さな星だけまたたく） ----
export const COMET_MAX = 1
// 動きのコマ数（飛んでくる・止まって光る・消えていく・見えない間）と、1 周の秒数
export const COMET_MOTION = { fly: 7, stay: 26, fade: 6, gap: 9, seconds: [8, 11] }

// ふちが内側にくぼんだ 4 本の星
function star4(cx: number, cy: number, r: number, k: number): Cmd[] {
  return [
    { t: "M", x: cx, y: cy - r },
    { t: "Q", cx: cx + k, cy: cy - k, x: cx + r, y: cy },
    { t: "Q", cx: cx + k, cy: cy + k, x: cx, y: cy + r },
    { t: "Q", cx: cx - k, cy: cy + k, x: cx - r, y: cy },
    { t: "Q", cx: cx - k, cy: cy - k, x: cx, y: cy - r },
    { t: "Z" },
  ]
}

// マスがまるごと枠の内側に入っているか（はみ出すマスだと流れ星が欠けて見えない）
function insidePanel(d: Drawing, x: number, y: number, w: number, h: number): boolean {
  const m = 6 // makeDrawing の枠の余白と同じ
  return x >= m - 0.5 && y >= m - 0.5 && x + w <= d.width - m + 0.5 && y + h <= d.height - m + 0.5
}

function addComet(d: Drawing, x: number, y: number, w: number, h: number, rnd: () => number) {
  d.comets++
  const dir = rnd() < 0.5 ? 1 : -1 // 1: 星が左で尾が右へ、-1: その逆
  const X = (u: number) => (dir === 1 ? x + u : x + w - u) // 左端からの距離 u を、向きに合わせた x にする
  const cy = y + h / 2
  const r = h * 0.136, sx = h * 0.32 // 大きな星の半径と、止まる位置
  const far = w - h * 0.2 // 尾の先（飛んでくる側の端）
  // 大きな星と尾は、コマ送りで動かす：反対の端から飛んできて止まり、しばらく光ってから消える。少し間をおいてくり返す
  const lx = (u: number) => (dir === 1 ? u : w - u) // マスの箱の中での x
  const ly = h / 2
  const shape = (head: number, tail: number): Cmd[] => [
    { t: "M", x: lx(head + r * 0.6), y: ly - 1 }, { t: "L", x: lx(Math.max(tail, head + r * 0.6)), y: ly }, { t: "L", x: lx(head + r * 0.6), y: ly + 1 }, { t: "Z" },
    ...star4(lx(head), ly, r, r * 0.16),
  ]
  const frames: Cmd[][] = [], opacity: number[] = []
  const C = COMET_MOTION
  const rest = shape(sx, far)
  for (let k = 0; k < C.fly; k++) {
    const t = (k + 1) / C.fly
    const e = 1 - (1 - t) * (1 - t) * (1 - t) // 速く飛んできて、ゆっくり止まる
    const head = far - (far - sx) * e
    frames.push(shape(head, Math.min(far, head + (far - sx) * Math.min(1, t * 1.6))))
    opacity.push(0.35 + 0.65 * t)
  }
  for (let k = 0; k < C.stay; k++) { frames.push(rest); opacity.push(1) }
  for (let k = 0; k < C.fade; k++) { frames.push(rest); opacity.push(1 - (k + 1) / (C.fade + 1)) }
  for (let k = 0; k < C.gap; k++) { frames.push(rest); opacity.push(0) } // 見えない間（形は置いて、濃さだけ 0）
  // 実機（iPhone の Scripting）では、AnimatedFrames のコマが後ろから順に再生されていた（2026-12-05 の画面録画で確認）。
  // 思った向きに動くよう、並びを逆にして渡す
  frames.reverse()
  opacity.reverse()
  // コマは星と尾のまわりの細い帯だけに描く（マス全体だと重すぎる）
  const cb = { x: 0, y: h / 2 - r - 1, w, h: 2 * r + 2 }
  for (let i = 0; i < frames.length; i++) frames[i] = moveCmds(frames[i], -cb.x, -cb.y)
  d.stars.push({
    x: x + w / 2, y: cy, size: w, w, h, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: true, chrome: false,
    frames, frameOpacity: opacity, frameBox: cb, frameDuration: C.seconds[0] + rnd() * (C.seconds[1] - C.seconds[0]),
  })
  // 小さな星 2 つ（尾の先の上と下）。ずっと見えるように、暗いときも半分の濃さは残す
  const small = [
    { u: w - h * 0.35, v: -h * 0.22, r: h * 0.06 },
    { u: w - h * 0.2, v: h * 0.2, r: h * 0.042 },
  ]
  for (const s of small) {
    const box = 10
    const shift = Math.floor(rnd() * TWINKLE.length)
    const shape = star4(box / 2, box / 2, s.r, s.r * 0.17)
    d.stars.push({
      x: X(s.u), y: cy + s.v, size: box, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: false, chrome: false,
      frames: TWINKLE.map(() => shape),
      frameOpacity: TWINKLE.map((_, k) => 0.5 + 0.5 * TWINKLE[(k + shift) % TWINKLE.length]),
      frameDuration: TWINKLE_SECONDS[0] + rnd() * (TWINKLE_SECONDS[1] - TWINKLE_SECONDS[0]),
    })
  }
}

// ---- 線の先の玉 ----
export const BEAD = { inset: 3, r: 1.3 }

// ---- 輪をつないだ流れ（模様そのものが機構になって、全体が 1 つにつながる） ----
// 左右どちらかの枠から反対の枠（か同じ側の枠）まで、となりあうマスに輪（マスいっぱいの円）を並べた道をつくる。
// となりの輪とは辺のまん中で接しているので、玉はそこで次の輪へ歯車のように受け渡される（となりの輪は逆回り）。
// 1 つの輪の中では、入ったところから出るところまで（1/4・半分・3/4 周）だけ玉が見えるように、扇の形で切る
// 玉はどの輪でも同じ周期で回すので、時計に合わせてそろって進む。1 周の秒数ごとに次の玉が入ってくる
// on: false で止める / period: 1 周の秒数 / len: 道のマスの数 / dot: 玉の半径
// carriers: 玉をのせる形の出やすさ（arc: 玉が通る弧だけ / ring: マスいっぱいの輪 / disc: 塗りの丸。玉は背景色になる）
// hop: キャッチボールで、手前の床に落ちて何回かはずんでから輪に入る投げ方の選ばれやすさ（0 で出ない）
// oval: 次の輪へ進むかわりに、だ円のレーン（線で描いた、円とちがう曲がり方の道）で 2〜3 つ先の輪へ進む割合
// hub: 道の輪の中に、玉と同じ速さで回る星を入れる割合（星の先がいつも玉を指して、玉が星を回しているように見える）
// spinBoost: 流れがあるとき、残りのマスで回る図形（星・輪など）を出やすくする倍率（流れが内側のマスを使うぶん、少なくならないように）
// dip: まっすぐぬけるマスが 2 つ続くとき、谷にして転がす割合（底で速くなる）
// toss: 道の先の輪へ玉を投げる割合（キャッチボール）/ reach: いくつ先の輪まで投げるか（2〜reach）/ lob: 使っていない（前の投げ方の高さ）
// ease: レーン・キャッチボールで、途中の緩急（いちばん速いとき÷いちばん遅いとき）が大きい形を選びやすくする強さ（0 で気にしない。2 なら比が 2 倍の形は 4 倍選ばれやすい）
// match: レーン・キャッチボールの両はしで、玉の速さが輪の速さからどれだけちがってよいか（0.15 で ±15%。大きくすると継ぎ目で玉が欠けて見える）
// bounce: 次の輪へうつる前に、マスの線を角まで往復する割合（角で止まって戻る、緩急のある動き）
// 輪の上の緩急（ためし中）：chance の割合の輪で、玉の速さを途中で変える。4 分の 1 周の角では途中でゆっくり（slow 倍まで）、
// 半周・4 分の 3 周では途中で速く（fast 倍まで）。入口と出口は輪と同じ速さなので、つなぎ目では切れない。
// 腕を 3 本つないだ回転で、円にそわせる（円からのずれが maxErr を超えるときは、ふつうの輪にもどす）
export const RING_EASE = { on: true, chance: 0.6, slow: 0.5, fast: 1.5, maxErr: 0.35 }

// 輪の上を、速さを変えながら回る玉を、回る腕の組み合わせで作る。うまくいかないときは null
// 戻り値：c0 = 輪の中心からのずれ（回らない腕）/ arms = 回る腕 / L = 輪の上にいる時間（回転の角度で）
function easeRing(R: number, aIn: number, sgn: number, span: number, phi: number, sector: Cmd[], margin: number): { c0: [number, number]; arms: { h: number; a: number; rate: number }[]; L: number } | null {
  const slowFirst = span < 0.75 * PI
  const profiles: { sg: number; eps: number }[] = []
  const epsS = 1 - RING_EASE.slow, epsF = RING_EASE.fast - 1
  for (const k of [1, 0.8, 0.6]) {
    if (slowFirst) profiles.push({ sg: -1, eps: epsS * k })
    else profiles.push({ sg: 1, eps: epsF * k })
  }
  const sets = [[1, 2, -1], [1, 2, 3]]
  const poly = sector.filter((c) => c.t === "L" || c.t === "M").map((c: any) => [c.x - R, c.y - R] as [number, number])
  const inPoly = (px: number, py: number) => {
    let c = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j]
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  const segD = (px: number, py: number) => {
    let m = Infinity
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j], [bx, by] = poly[i]
      const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2))
      m = Math.min(m, Math.hypot(px - ax - t * vx, py - ay - t * vy))
    }
    return m
  }
  for (const { sg, eps } of profiles) {
    // 速さ 1 + sg·eps·sin(πs/L)（s: 輪に入ってからの時間）。角度の進みが span になる L
    const L = span / (1 + (sg * eps * 2) / PI)
    if (L > 2 * PI - 0.3) continue
    const ang = (s: number) => aIn + sgn * (s + sg * eps * (L / PI) * (1 - Math.cos((PI * s) / L))) - PI / 2
    for (const set of sets) {
      const K = [0, ...set.map((r) => r * sgn)]
      const n = 2 * K.length
      const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0)
      const N = 60
      for (let j = 0; j <= N; j++) {
        const sv = (L * j) / N, u = phi + sv, al = ang(sv), w = j === 0 || j === N ? 30 : 1
        const rx: number[] = [], ry: number[] = []
        for (const k of K) { const c = Math.cos(k * u), si = Math.sin(k * u); rx.push(c, -si); ry.push(si, c) }
        for (const [row, y] of [[rx, R * Math.cos(al)], [ry, R * Math.sin(al)]] as [number[], number][])
          for (let a = 0; a < n; a++) { b[a] += row[a] * y * w * w; for (let c = 0; c < n; c++) A[a][c] += row[a] * row[c] * w * w }
      }
      // ガウスの消去法
      for (let i = 0; i < n; i++) {
        let pv = i
        for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[pv][i])) pv = j
        ;[A[i], A[pv]] = [A[pv], A[i]]
        ;[b[i], b[pv]] = [b[pv], b[i]]
        for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i] }
      }
      const xs = new Array(n)
      for (let i = n - 1; i >= 0; i--) { let sum = b[i]; for (let k = i + 1; k < n; k++) sum -= A[i][k] * xs[k]; xs[i] = sum / A[i][i] }
      const pos = (u: number): [number, number] => {
        let px = 0, py = 0
        K.forEach((k, i) => { const pp = xs[2 * i], q = xs[2 * i + 1]; px += pp * Math.cos(k * u) - q * Math.sin(k * u); py += pp * Math.sin(k * u) + q * Math.cos(k * u) })
        return [px, py]
      }
      // 輪にそっているか（ずれ）と、入口・出口の速さ
      let err = 0
      for (let j = 0; j <= 200; j++) { const sv = (L * j) / 200, al = ang(sv), [px, py] = pos(phi + sv); err = Math.max(err, Math.hypot(px - R * Math.cos(al), py - R * Math.sin(al))) }
      if (err > RING_EASE.maxErr) continue
      const sp = (u: number) => { const h = 1e-4, a1 = pos(u - h), a2 = pos(u + h); return Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) / (2 * h) / R }
      if (Math.abs(sp(phi) - 1) > 0.05 || Math.abs(sp(phi + L) - 1) > 0.05) continue
      // 輪の上にいないあいだに、扇の中（切りぬく形）へもどってこないか
      let ghost = false
      for (let j = 1; j < 300 && !ghost; j++) {
        const sv = L + ((2 * PI - L) * j) / 300, [px, py] = pos(phi + sv)
        if (inPoly(px, py) || segD(px, py) < margin) {
          // 出口・入口のすぐそば（まだ扇のふちにいる）はよい
          const near = Math.min(sv - L, 2 * PI - sv)
          if (near > 0.25) ghost = true
        }
      }
      if (ghost) continue
      const arms = K.slice(1).map((k, i) => ({ h: Math.hypot(xs[2 * i + 2], xs[2 * i + 3]), a: Math.atan2(xs[2 * i + 3], xs[2 * i + 2]), rate: k }))
      return { c0: [xs[0], xs[1]], arms, L }
    }
  }
  return null
}

// 引き寄せる棒（ためし中）：道の先の輪のふちにある軸から、細い棒がシュッとのびて、先の爪（クレーンゲームのような）で玉をつかみ、縮みながら軸まで引き寄せる。
// 玉は軸の中に入り、その輪から出てきて、また道を流れる。向きは縦・横・斜め、どれでもよい。棒がのびるあいだ、玉は爪の付け根（四角い頭）の下にかくれている。
// chance: 輪ごとに選ぶ割合（1 枚に 1 本まで）/ window: 棒が見えている時間の半分（輪の回転の角度で。小さいほど速い）/ lead: 引き寄せるとき、玉が爪の付け根より前に出る量 /
// reach: 軸までの距離（マスの中心どうしで、マスいくつ分）/ hub: 軸の丸の大きさ（玉に対して）
export const GRAB = { on: true, chance: 0.03, window: 0.9, lead: 3.5, reach: [2, 4.5] as [number, number], hub: 1.35, open: 2, air: 0.4 }

type Grab = { to: number; aDep: number; span: number; sgn: number; land: number; rk: number; ck: number; rj: number; cj: number }

// 引き寄せる棒の行き先を探す。道の 2〜7 つ先の輪で、まっすぐ届くもの（棒が、あいだの道のマスと、道からはずれたマスだけを通る）
function planGrab(path: FlowCell[], k: number, sgn: number, aIn: number, rnd: () => number, clear: (g: Grab) => boolean): Grab | null {
  const SIDE_ANG: Record<Side, number> = { T: 0, R: PI / 2, B: PI, L: (3 * PI) / 2 }
  const p = path[k]
  const idx = new Map(path.map((q, i) => [q.r + "," + q.c, i]))
  const spanOf = (s: number, a: number, b: number) => {
    let sp = s * (b - a)
    while (sp <= 1e-9) sp += 2 * PI
    while (sp > 2 * PI) sp -= 2 * PI
    return sp
  }
  const cands: Grab[] = []
  for (let j = k + 2; j <= Math.min(k + 7, path.length - 1); j++) {
    const q = path[j]
    const dr = q.r - p.r, dc = q.c - p.c, dist = Math.hypot(dr, dc)
    if (dist < GRAB.reach[0] || dist > GRAB.reach[1]) continue
    // 棒が通るマス
    let ok = true
    for (let t = 0.02; t < 1 && ok; t += 0.02) {
      const key = Math.floor(p.r + 0.5 + t * dr) + "," + Math.floor(p.c + 0.5 + t * dc)
      const i = idx.get(key)
      if (i !== undefined && !(i >= k && i <= j)) ok = false
    }
    if (!ok) continue
    // 輪 k を離れる角度（輪 j の向き）と、輪 j に入る角度（輪 k の向き）。角度は上から時計回り
    const aDep = Math.atan2(dc, -dr), aLand = Math.atan2(-dc, dr)
    const sp = spanOf(sgn, aIn, aDep)
    if (sp < 0.4) continue
    const aOutJ = SIDE_ANG[q.exit]
    const sgns = [1, -1].filter((sj) => { const v = spanOf(sj, aLand, aOutJ); return v > 0.5 && v < 2 * PI - 0.5 })
    if (!sgns.length) continue
    const sj = sgns[Math.floor(rnd() * sgns.length)]
    const g: Grab = { to: j, aDep, span: 0, sgn: sj, land: aLand, rk: p.r, ck: p.c, rj: q.r, cj: q.c }
    if (clear(g)) cands.push(g)
  }
  if (!cands.length) return null
  return cands[Math.floor(rnd() * cands.length)]
}

// 引き寄せる棒を描く。G: 玉をつかむ点、B: 軸。uG: 玉をつかむ時刻（回転の角度で）。玉が軸に入るまでの時間（つかんでから）を返す
function addGrab(d: Drawing, Gx: number, Gy: number, Bx: number, By: number, uG: number, T: number, late: Star[]): number {
  const L = Math.hypot(Gx - Bx, Gy - By)
  const vx = (Gx - Bx) / L, vy = (Gy - By) / L // 軸 → 玉の向き
  const D = GRAB.window
  const A = L / (1 - Math.cos(D)), c = L - A // 爪の付け根の位置 s = c + A·cos(u − uG)（軸からの距離）
  const e = GRAB.lead
  // 玉が軸に入る時刻（s_b = c + A·cos ψ + e·sin ψ = 0 になる ψ）
  let lo = 0, hi = PI
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (c + A * Math.cos(m) + e * Math.sin(m) > 0) lo = m; else hi = m }
  const psiB = lo
  const br = FLOW.dot, hubR = br * GRAB.hub
  const beta = Math.atan2(vy, vx)
  const half = L + 2 * A + 20, box = 2 * half
  // 線にそった座標（s: 軸からの距離、o: 横へのずれ）→ 箱の中の座標
  const P = (s: number, o: number, ox = half, oy = half): [number, number] => [ox + vx * s - vy * o, oy + vy * s + vx * o]
  const poly = (pts: [number, number][]): Cmd[] => [...pts.map(([px, py], i) => ({ t: i === 0 ? "M" : "L", x: px, y: py }) as Cmd), { t: "Z" }]
  const band = (s0: number, s1: number, wd: number): Cmd[] => poly([P(s0, -wd), P(s1, -wd), P(s1, wd), P(s0, wd)])
  // 玉：棒と同じ線の上を、s_b = c + A·cos ψ + e·sin ψ で動く（のびるときは爪の頭の下、引き寄せるときは刃のあいだ）
  {
    const U = [A * vx, A * vy], V = [e * vx, e * vy]
    const c1x = (U[0] + V[1]) / 2, c1y = (U[1] - V[0]) / 2, c2x = (U[0] - V[1]) / 2, c2y = (U[1] + V[0]) / 2
    d.stars.push({
      x: Bx, y: By, size: box, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
      clipPath: band(0, L + br + 4, br + 2),
      shuttle: { ax: half + vx * c, ay: half + vy * c, h1: Math.hypot(c1x, c1y), a1: Math.atan2(c1y, c1x) - uG, h2: Math.hypot(c2x, c2y), a2: Math.atan2(c2y, c2x) + uG, period: T, ballR: br, ghost: 1 },
    })
  }
  // 棒と爪：爪の付け根（原点）から軸の向きへ細い棒、付け根にとがった頭、前に 2 枚のとがった刃（先が内側に寄る）
  // 形は玉の大きさ（2.3）を基準にした数字。塗りは重なると打ち消すので、1 つの形の中では重ならない多角形にする
  const kk = br / 2.3
  const rw = Math.max(0.7, d.lineWidth * 0.75) // 棒の太さの半分
  const O = (s: number, o: number): [number, number] => P(s * kk, o * kk, 0, 0)
  const Lbar = (L + hubR + 4) / kk
  const pl = 9.8 * kk, hw = (5.4 + GRAB.open) * kk
  const clipPath = band(0, L + pl + 4, hw + 3)
  // 爪の付け根の動き：腕 2 本を逆向きに回す（rate ±1）。横へのずれ（刃の開き）も同じ 2 本にまとめる
  const arm = (lat: number, phase: number): { h: number; a: number; rate: number }[] => {
    // 線の向きの成分：A/2·e^{i(β − uG + p)} + A/2·e^{i(β + uG − p)}
    // 横（+o）の成分：lat·cos(p − uG + phase) = lat/2·e^{i(θn + phase − uG + p)} + lat/2·e^{i(θn − phase + uG − p)}
    const thn = Math.atan2(vx, -vy)
    const z1 = [A / 2 * Math.cos(beta - uG) + lat / 2 * Math.cos(thn + phase - uG), A / 2 * Math.sin(beta - uG) + lat / 2 * Math.sin(thn + phase - uG)]
    const z2 = [A / 2 * Math.cos(beta + uG) + lat / 2 * Math.cos(thn - phase + uG), A / 2 * Math.sin(beta + uG) + lat / 2 * Math.sin(thn - phase + uG)]
    return [{ h: Math.hypot(z1[0], z1[1]), a: Math.atan2(z1[1], z1[0]), rate: 1 }, { h: Math.hypot(z2[0], z2[1]), a: Math.atan2(z2[1], z2[0]), rate: -1 }]
  }
  const part = (content: Cmd[], lat: number, phase: number) => d.stars.push({
    x: Bx, y: By, size: box, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
    clipPath,
    epi: { ax: half + vx * c, ay: half + vy * c, period: T, ballR: 0, fill: true, upright: true, content, arms: arm(lat, phase) },
  })
  // 刃の開き：w(ψ) = a·cos(ψ + ph)。のびるあいだは開いていて、つかむ瞬間（ψ = 0）に閉じ、引き寄せるあいだは閉じたまま
  const ph = PI - D / 2
  const a0 = (GRAB.open * kk) / (Math.cos(ph - D) - Math.cos(ph))
  const shift = a0 // いちばん閉じたとき（ψ = window/2）に、刃が設計どおりの位置に来るように（それより内側には入らない）
  // 刃（片方）。うしろの出っぱりは頭の下にかくれて、開いても頭からはなれて見えない
  // 内側は、引き寄せるあいだに玉が前へ動くはば（lead·sin）より長く、玉より少し広くあけて、玉が刃に当たって見えないようにする
  const blade = (m: number): Cmd[] => poly([O(-2.6, 2.0 * m), O(-2.6, 3.1 * m), O(2.6, 5.4 * m), O(9.8, 1.7 * m), O(6.8, 2.9 * m), O(0.3, 2.9 * m), O(0.3, 2.0 * m)])
  const moved = (cmds: Cmd[], m: number): Cmd[] => cmds.map((q) => (q.t === "M" || q.t === "L" ? { ...q, x: q.x - vy * shift * m, y: q.y + vx * shift * m } : q) as Cmd)
  part(moved(blade(1), 1), a0, ph)
  part(moved(blade(-1), -1), -a0, ph)
  part([
    ...poly([O(-8, -rw / kk), O(-Lbar, -rw / kk), O(-Lbar, rw / kk), O(-8, rw / kk)]), // 棒
    ...poly([O(-6.6, -1.0), O(-8, -1.0), O(-8, 1.0), O(-6.6, 1.0)]), // 首
    // 頭：のびるあいだの玉（爪の付け根から最大 lead·sin(window) うしろ）と、刃のうしろの出っぱりをかくす
    ...poly([O(0.3, 2.7), O(-4.4, 3.4), O(-6.6, 1.2), O(-6.6, -1.2), O(-4.4, -3.4), O(0.3, -2.7)]),
  ], 0, 0)
  // 軸：輪 j の上の台（玉が入って、また出てくるところ）。輪 j の玉より上に描くので、最後に足す
  // 形は爪の頭に合わせた、棒の向きにとがった六角形（内側に半径 hubR の丸が入る大きさ）
  const hb = 2 * 1.3 * hubR + 4, hh = hb / 2
  const H = (sx: number, o: number): [number, number] => P(sx * hubR, o * hubR, hh, hh)
  late.push({ x: Bx, y: By, size: hb, fill: poly([H(1.3, 0), H(0.6, 1), H(-0.6, 1), H(-1.3, 0), H(-0.6, -1), H(0.6, -1)]), stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true })
  return psiB
}

// はじく振り子（ためし中）：キャッチボールで玉が輪を離れる瞬間に、となりのマスで回る腕の先の小さな星が、うしろから追いついて玉をはじき出す。
// 腕は輪と同じ長さで、輪と同じ速さでずっと回っている（歯車のように、ふれる点で玉と同じ向き・同じ速さになる）。chance: 置ける場所があるときに置く割合（1 枚に 1 つまで）
// 曲がった床（スロープ、ためし中）：キャッチボールで、着く輪に横から入り、そこで玉が上へ進むとき、手前のマスにお椀の形の床を置く。
// 玉は床に少し角度をつけて着いて、滑り下り、曲がった壁を上って輪に入る。weight: 選ばれやすさ（ふつうの弧に対して）/ travel: 床の上を進む角度（π/2 で床の底から）/
// hit: 床にぶつかる角度（床にそった向きから、床の中へ）
export const SLOPE = { on: true, weight: 1, travel: [PI / 2 + 0.7, PI / 2 + 0.45, PI / 2 + 0.2], hit: [0.35, 0.6] }

// ジグザグの坂（ためし中）：道がまっすぐ下へ続くところで、あいだの 1 マスに折れた坂を置き、玉が左右に向きを変えながら転がり下りる。
// chance: 置ける輪で選ぶ割合 / legs: 坂の本数 / width: 坂の横のはば（輪の半径に対して、まん中から）/ start: 1 本の坂の転がり始めの角度（小さいほど、上でゆっくり）/
// bow: 坂のふくらみ（もどりの動きを坂の下側へ逃がす量。小さいものから試す） / peg: 角の留め具の半径（玉の半径より、これだけ大きく）
export const ZIGZAG = { on: true, chance: 0.6, legs: [3, 4], width: 0.7, start: 0.55, bow: [3, 4, 5, 6, 8], peg: 1.2 }

export const STRIKER = { on: true, chance: 1, tip: 0.11, hub: 0.07 }

// はじく振り子を置く。置けたらそのマス（行・列）を返す
function addStriker(
  d: Drawing, path: FlowCell[], k: number, to: number, reserved: [number, number][], OX: number, OY: number, S: number,
  x: number, y: number, R: number, sgn: number, aDep: number, uDep: number, T: number, offPath: (r: number, c: number) => boolean,
): [number, number] | null {
  const tipR = S * STRIKER.tip, gap = FLOW.dot + tipR * 0.6 + 0.8
  // 玉が離れる点 D と、そのときの向き t（輪の上で）、輪の外向き m
  const Dx = x + R + R * Math.sin(aDep), Dy = y + R - R * Math.cos(aDep)
  const tx = sgn * Math.cos(aDep), ty = sgn * Math.sin(aDep)
  const mx = Math.sin(aDep), my = -Math.cos(aDep)
  // 星の先：玉のすぐうしろ。軸 P は、そこから輪の外向きに R
  const cx0 = Dx - tx * gap, cy0 = Dy - ty * gap
  const Px = cx0 + R * mx, Py = cy0 + R * my
  const c = Math.floor((Px - OX) / S), r = Math.floor((Py - OY) / S)
  // 置くマスは、玉が上を飛びこえるマスか、道からはずれた空きマスで、はずむ星のマスでないこと。軸がマスのまん中近くにあること
  let skipped = false
  for (let i = k + 1; i < to; i++) if (path[i].r === r && path[i].c === c) skipped = true
  if (!(skipped || offPath(r, c)) || reserved.some(([rr, cc]) => rr === r && cc === c)) return null
  if (Math.hypot(Px - (OX + c * S + S / 2), Py - (OY + r * S + S / 2)) > S * 0.2) return null
  // ふれる瞬間の腕の角度 thc。そこで玉と同じ向きに動くように、回る向き s を決める
  const thc = Math.atan2(-my, -mx)
  const s = -Math.sin(thc) * tx + Math.cos(thc) * ty > 0 ? 1 : -1 // 1 で時計回り
  const th0 = thc - s * uDep // 時刻 0 での腕の角度
  const half = R + tipR + 2, box = 2 * half
  const loc = s > 0 ? th0 : PI - th0 // 左右反転した中では、角度も反転して描く
  const ex = Math.cos(loc), ey = Math.sin(loc)
  const hubR = S * STRIKER.hub
  const tipX = half + ex * (R - tipR * 0.2), tipY = half + ey * (R - tipR * 0.2)
  // 腕（細い線）と、先の小さな 4 本の星（腕の向きにそろえる）
  const arm: Cmd[] = [{ t: "M", x: half + ex * hubR, y: half + ey * hubR }, { t: "L", x: tipX - ex * tipR * 0.6, y: tipY - ey * tipR * 0.6 }]
  // マスで切る。輪のある側だけ、はじく星が見えるように少し広げる
  const e = tipR * 1.3 + gap + 2
  const cl = OX + c * S - (-mx < -0.3 ? e : 0), cr = OX + c * S + S + (-mx > 0.3 ? e : 0)
  const ct = OY + r * S - (-my < -0.3 ? e : 0), cb = OY + r * S + S + (-my > 0.3 ? e : 0)
  const bx0 = Px - half, by0 = Py - half
  const clipPath: Cmd[] = [
    { t: "M", x: cl - bx0, y: ct - by0 }, { t: "L", x: cr - bx0, y: ct - by0 }, { t: "L", x: cr - bx0, y: cb - by0 }, { t: "L", x: cl - bx0, y: cb - by0 }, { t: "Z" },
  ]
  d.stars.push({
    x: Px, y: Py, size: box, fill: sparkle(tipX, tipY, tipR * 1.3, loc + PI / 2), stroke: arm, strokeWidth: d.lineWidth, color: "ink",
    spin: s as 1 | -1, period: T, clip: false, chrome: true, clipPath,
  })
  // 軸：小さな輪（止まっている）
  d.strokes.push({ t: "C", cx: Px, cy: Py, r: hubR })
  return [r, c]
}

// 投げた玉の尾（ためし中）：玉のうしろに、lag 秒ずつ遅れる小さな玉を並べる。size: 本体の玉に対する大きさ / opacity: 濃さ（尾の先ほど小さく・うすく）
// 速いところでは尾がのびて、遅いところでは縮む。コマは使わない（玉と同じ回転の組み合わせ）
export const TRAIL = { on: true, lag: 0.35, size: [1 / Math.sqrt(PHI), 1 / PHI, 1 / PHI / Math.sqrt(PHI)], opacity: [0.55, 0.55 / PHI, 0.55 / PHI / PHI] }
export const FLOW = { on: true, period: 10, len: [8, 14] as [number, number], dot: 2.3, bounce: 0.3, toss: 0.3, lob: 0.85, dip: 0.5, spinBoost: 4, hub: 0.3, reach: 5, oval: 0.3, hop: 3, match: 0.15, ease: 2, carriers: [["arc", 6], ["ring", 2], ["disc", 1.5]] as W }

// 時間帯ごとの玉の流れ：streams は同じ道に流れる玉の列の数（2 なら倍の玉が、半周ずつ間をあけて流れる）/ period は輪を 1 周する秒数（大きいほどゆっくり）
// 深夜はひとつだけゆっくり、昼と夕方はにぎやかに
export const TEMPO: Record<string, { streams: number; period: number }> = {
  midnight: { streams: 1, period: 14 },
  dawn: { streams: 1, period: 11 },
  day: { streams: 1, period: 9 },
  dusk: { streams: 1, period: 10 },
  night: { streams: 1, period: 12 },
}

type FlowCell = { r: number; c: number; enter: Side; exit: Side }

function findFlow(
  ROWS: number, COLS: number,
  ok: (r: number, c: number) => boolean, outside: (r: number, c: number) => boolean, rnd: () => number,
): FlowCell[] | null {
  const shuffle = <T,>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const [lo, hi] = FLOW.len
  const want = lo + Math.floor(rnd() * (hi - lo + 1))
  const seen = new Set<string>()
  const path: FlowCell[] = []
  let best: FlowCell[] | null = null
  let budget = 4000
  const go = (r: number, c: number, enter: Side): boolean => {
    if (--budget < 0) return true
    seen.add(r + "," + c)
    for (const exit of shuffle((["L", "R", "T", "B"] as Side[]).filter((x) => x !== enter))) {
      const [dr, dc] = SIDE_STEP[exit]
      const nr = r + dr, nc = c + dc
      path.push({ r, c, enter, exit })
      if ((exit === "L" || exit === "R") && outside(nr, nc)) {
        if (path.length >= lo && (!best || Math.abs(path.length - want) < Math.abs(best.length - want))) best = path.slice()
        if (best && best.length === want) return true
      } else if (ok(nr, nc) && !seen.has(nr + "," + nc) && path.length < hi) {
        if (go(nr, nc, OPPOSITE[exit])) return true
      }
      path.pop()
    }
    seen.delete(r + "," + c)
    return false
  }
  const starts: { r: number; c: number; enter: Side }[] = []
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!ok(r, c)) continue
      if (outside(r, c - 1)) starts.push({ r, c, enter: "L" })
      if (outside(r, c + 1)) starts.push({ r, c, enter: "R" })
    }
  for (const st of shuffle(starts)) {
    if (go(st.r, st.c, st.enter)) break
    if (budget < 0) break
  }
  return best
}

// 道からはずれたマス（キャッチボールで玉が飛びこえるマス）を返す。そこには、ふつうの模様を置く
// isFree: 道の外で、まだ何も置いていないマス
// T: 玉が輪を 1 周する秒数（時間帯で変える）
function addFlow(d: Drawing, path: FlowCell[], OX: number, OY: number, S: number, rnd: () => number, isFree: (r: number, c: number) => boolean = () => false, T = FLOW.period): { freed: FlowCell[]; reserved: [number, number][]; cat: [number, number] | null } {
  let cat: [number, number] | null = null
  let grabbed = false
  const late: Star[] = [] // 道の星をぜんぶ描いたあとに足す星（引き寄せる棒の軸）
  // 投げる弧・レーンと、引き寄せる棒が重ならないように、決めたものを覚えておく
  const arcs: [number, number][][] = [] // 投げる弧・レーンの玉の通り道
  const rods: [number, number, number, number][] = [] // 棒（軸 → 爪の先）
  const ROD_CLEAR = FLOW.dot + 8 // 玉の通り道と棒の線のあいだに空ける距離（開いた刃のはば + 玉）
  const segD = (px: number, py: number, [x0, y0, x1, y1]: [number, number, number, number]) => {
    const ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey || 1
    const t = Math.max(0, Math.min(1, ((px - x0) * ex + (py - y0) * ey) / l2))
    return Math.hypot(px - x0 - t * ex, py - y0 - t * ey)
  }
  // 軸 B から玉をつかむ点 G へのびる棒（爪の先まで）が、これまでの弧から離れているか
  const rodSeg = (Bx: number, By: number, Gx: number, Gy: number): [number, number, number, number] => {
    const l = Math.hypot(Gx - Bx, Gy - By) || 1
    return [Bx, By, Gx + ((Gx - Bx) / l) * 10, Gy + ((Gy - By) / l) * 10]
  }
  const rodClear = (r: [number, number, number, number]) => !arcs.some((a) => a.some(([px, py]) => segD(px, py, r) < ROD_CLEAR))
  const ringRod = (g: Grab): [number, number, number, number] => {
    const Ckx = OX + g.ck * S + R, Cky = OY + g.rk * S + R, Cjx = OX + g.cj * S + R, Cjy = OY + g.rj * S + R
    const dl = Math.hypot(Cjx - Ckx, Cjy - Cky), ux = (Cjx - Ckx) / dl, uy = (Cjy - Cky) / dl
    return rodSeg(Cjx - R * ux, Cjy - R * uy, Ckx + R * ux, Cky + R * uy)
  }
  const R = S / 2
  const pick = (list: W): string => {
    let total = 0
    for (const e of list) total += e[1]
    let x = rnd() * total
    for (const e of list) if ((x -= e[1]) <= 0) return e[0]
    return list[0][0]
  }
  // 辺のまん中の、輪の中心から見た角度（上から時計回り）
  const SIDE_ANG: Record<Side, number> = { T: 0, R: PI / 2, B: PI, L: (3 * PI) / 2 }
  let sgn = rnd() < 0.5 ? 1 : -1 // 1 で時計回り
  let phi = 0 // この輪に玉が入る時刻（回転の角度で）
  // a から beta の向きへ len まで行って戻る（a で速く、端でゆっくり）。時刻 phi0 に a を出る
  const line = (ax: number, ay: number, beta: number, len: number, phi0: number) =>
    ({ ax, ay, h1: len / 2, a1: beta - PI / 2 - phi0, h2: len / 2, a2: beta + PI / 2 + phi0, period: T, ballR: FLOW.dot })
  // 中心 m の、横 2·half（beta の向き）・高さ hgt（n の向き。s=1 で beta から時計回りに 90°）の半だ円。時刻 phi0 に m − half·e を出て、m + half·e に着く
  const lob = (mx: number, my: number, beta: number, half: number, hgt: number, s: number, phi0: number) => {
    const c1 = (s * hgt - half) / 2, c2 = (-half - s * hgt) / 2
    return {
      ax: mx, ay: my,
      h1: Math.abs(c1), a1: beta - phi0 + (c1 < 0 ? PI : 0),
      h2: Math.abs(c2), a2: beta + phi0 + (c2 < 0 ? PI : 0),
      period: T, ballR: FLOW.dot,
    }
  }
  // だ円の弧 p(ψ) = M + U·cosψ + V·sinψ（ψ = φ − phi0）を、2 本の腕の回転にする
  // m: 輪の m 倍の周期で回す（玉は 1/m の速さになる。道の上には、1 周期ずつずらした玉を m 個置く）
  const ellipse = (M: [number, number], U: [number, number], V: [number, number], phi0: number, m = 1) => {
    // c1 = (U − iV)/2、c2 = (U + iV)/2（複素数。画面の座標で）
    const c1x = (U[0] + V[1]) / 2, c1y = (U[1] - V[0]) / 2
    const c2x = (U[0] - V[1]) / 2, c2y = (U[1] + V[0]) / 2
    return {
      ax: M[0], ay: M[1],
      h1: Math.hypot(c1x, c1y), a1: Math.atan2(c1y, c1x) - phi0 / m,
      h2: Math.hypot(c2x, c2y), a2: Math.atan2(c2y, c2x) + phi0 / m,
      period: T * m, ballR: FLOW.dot,
    }
  }
  const freed: FlowCell[] = []
  const reserved: [number, number][] = []
  // ジグザグの坂：道がまっすぐ下へ続くとき（輪 k の下 → 1 マス → 輪 k+2 の上）、あいだのマスに折れた坂を置く。
  // 玉は左右に向きを変えながら坂を転がり下りる。1 本の坂は、上でゆっくり、下で速い（だ円の 4 分の 1 くらい。腕 2 本の回転で動かす）。
  // まっすぐ行き来させると、もどりの動きが同じ線の上に見えてしまうので、坂を少しふくらませて（bow）、もどりは坂の下側を通して切る
  type ZigLeg = { M: [number, number]; U: [number, number]; V: [number, number]; band: [number, number][]; ramp: [number, number][]; pts: [number, number][] }
  const planZig = (k: number) => {
    const p = path[k], q1 = path[k + 1], q2 = path[k + 2]
    if (!q1 || !q2 || p.exit !== "B" || q1.enter !== "T" || q1.exit !== "B" || q2.enter !== "T") return null
    const cx = OX + q1.c * S + R, y0 = OY + q1.r * S
    const n = ZIGZAG.legs[Math.floor(rnd() * ZIGZAG.legs.length)]
    const h0 = -sgn // 輪 k の底で、玉が進む横の向き
    const mx = R * ZIGZAG.width
    const P: [number, number][] = []
    for (let i = 0; i <= n; i++) P.push([i === 0 || i === n ? cx : cx + h0 * mx * (i % 2 === 1 ? 1 : -1), y0 + (S * i) / n])
    const pa = ZIGZAG.start, pad = FLOW.dot + 1.2, br = FLOW.dot
    // もどりの動き（楕円の見えない部分）が、帯の中や帯の近くを通るか
    // （坂の両はしのすぐ外は、玉が坂に入る前・出たあとの続きなので見ない）
    const ghostHit = (M: [number, number], U: [number, number], V: [number, number], band: [number, number][]) => {
      for (let j = 4; j <= 56; j++) {
        const ps = PI / 2 + ((2 * PI - (PI / 2 - pa)) * j) / 60
        const o: [number, number] = [M[0] + U[0] * Math.cos(ps) + V[0] * Math.sin(ps), M[1] + U[1] * Math.cos(ps) + V[1] * Math.sin(ps)]
        let inside = false
        for (let a = 0, c = band.length - 1; a < band.length; c = a++) {
          const [xi, yi] = band[a], [xj, yj] = band[c]
          const ex = xj - xi, ey = yj - yi, l2 = ex * ex + ey * ey || 1
          const t = Math.max(0, Math.min(1, ((o[0] - xi) * ex + (o[1] - yi) * ey) / l2))
          if (Math.hypot(o[0] - xi - t * ex, o[1] - yi - t * ey) < br) return true
          if (yi > o[1] !== yj > o[1] && o[0] < ((xj - xi) * (o[1] - yi)) / (yj - yi) + xi) inside = !inside
        }
        if (inside) return true
      }
      return false
    }
    const unit = (a: [number, number], b: [number, number]): [number, number] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
    const capDir = (t1: [number, number], t2: [number, number]): [number, number] => { const ax = t1[0] + t2[0], ay = t1[1] + t2[1], l = Math.hypot(ax, ay) || 1; return [-ay / l, ax / l] }
    // 線 (o + τ·t) と、点 c を通る向き m の線の交わり
    const meet = (o: [number, number], t: [number, number], c: [number, number], m: [number, number]): [number, number] => {
      const den = t[0] * m[1] - t[1] * m[0]
      if (Math.abs(den) < 1e-6) return o
      const tau = ((c[0] - o[0]) * m[1] - (c[1] - o[1]) * m[0]) / den
      return Math.abs(tau) > pad * 4 ? o : [o[0] + t[0] * tau, o[1] + t[1] * tau]
    }
    const legs: ZigLeg[] = []
    for (let i = 0; i < n; i++) {
      const Sx = P[i][0], Sy = P[i][1], Ex = P[i + 1][0], Ey = P[i + 1][1]
      const l = Math.hypot(Ex - Sx, Ey - Sy), ux = (Ex - Sx) / l, uy = (Ey - Sy) / l
      // 坂の上側（玉がのる側）の向き：線に直角で、上を向くほう
      let upx = -uy, upy = ux
      if (upy > 0) { upx = -upx; upy = -upy }
      let leg: ZigLeg | null = null
      for (const b of ZIGZAG.bow) {
        for (const sg of [1, -1]) {
          const V: [number, number] = [upx * b * sg, upy * b * sg]
          const M: [number, number] = [Ex - V[0], Ey - V[1]]
          const U: [number, number] = [(Sx - Ex + V[0] * (1 - Math.sin(pa))) / Math.cos(pa), (Sy - Ey + V[1] * (1 - Math.sin(pa))) / Math.cos(pa)]
          const at = (ps: number): [number, number] => [M[0] + U[0] * Math.cos(ps) + V[0] * Math.sin(ps), M[1] + U[1] * Math.cos(ps) + V[1] * Math.sin(ps)]
          // 見える部分が、坂の上側へふくらむこと
          const mid = at((pa + PI / 2) / 2)
          if ((mid[0] - (Sx + Ex) / 2) * upx + (mid[1] - (Sy + Ey) / 2) * upy <= 0) continue
          const pts: [number, number][] = []
          for (let j = 0; j <= 16; j++) pts.push(at(pa + ((PI / 2 - pa) * j) / 16))
          // 玉が見える帯
          const nrm = (j: number): [number, number] => {
            const a = pts[Math.max(0, j - 1)], c = pts[Math.min(pts.length - 1, j + 1)]
            const tx = c[0] - a[0], ty = c[1] - a[1], ll = Math.hypot(tx, ty) || 1
            return [-ty / ll, tx / ll]
          }
          const band = [...pts.map((pp, j) => [pp[0] + nrm(j)[0] * pad, pp[1] + nrm(j)[1] * pad] as [number, number]), ...pts.map((pp, j) => [pp[0] - nrm(j)[0] * pad, pp[1] - nrm(j)[1] * pad] as [number, number]).reverse()]
          // もどりの動き（見えない部分）が、帯の中や帯の近くを通らないこと
          if (ghostHit(M, U, V, band)) continue
          // 坂の線：玉の通り道から、玉の半径ぶん下（坂の下側）にずらす
          const ramp0 = pts.map((pp) => [pp[0] - upx * (br + 0.7), pp[1] - upy * (br + 0.7)] as [number, number])
          // マスの上下の線からはみ出す分は切る（坂の線は玉の通り道より下にずらすので、いちばん下の坂の終わりがマスの外に出る）
          const yLo = y0, yHi = y0 + S, ramp: [number, number][] = []
          ramp0.forEach((pp, j) => {
            const inside = pp[1] >= yLo && pp[1] <= yHi
            if (j > 0) {
              const a = ramp0[j - 1], aIn = a[1] >= yLo && a[1] <= yHi
              if (aIn !== inside) {
                const yc = (a[1] < yLo) !== (pp[1] < yLo) ? yLo : yHi, t = (yc - a[1]) / (pp[1] - a[1])
                ramp.push([a[0] + (pp[0] - a[0]) * t, yc])
              }
            }
            if (inside) ramp.push(pp)
          })
          leg = { M, U, V, band, ramp, pts }
          break
        }
        if (leg) break
      }
      if (!leg) return null
      legs.push(leg)
    }
    const dx = P[n][0] - P[n - 1][0]
    const sj = dx > 0 ? 1 : -1 // 輪 k+2 の上で、玉が進む横の向き（右なら時計回り）
    const tStart = legs.map((lg) => unit(lg.pts[0], lg.pts[1])), tEnd = legs.map((lg) => unit(lg.pts[lg.pts.length - 2], lg.pts[lg.pts.length - 1]))
    // 帯の切り口：輪とのつなぎ目は、輪の半径の線＝たての線。坂と坂の角は、角の留め具の輪にそって丸く切りぬく。
    // そうすると、受けわたしで玉が切られるところは、どれも留め具の輪の中（玉より上に描いて、かくしてある）に入る
    const pegR = FLOW.dot + ZIGZAG.peg, cutR = pegR - 0.5
    const capBand = (i: number) => {
      const lg = legs[i], N = 80
      const at = (ps: number): [number, number] => [lg.M[0] + lg.U[0] * Math.cos(ps) + lg.V[0] * Math.sin(ps), lg.M[1] + lg.U[1] * Math.cos(ps) + lg.V[1] * Math.sin(ps)]
      const q: [number, number][] = []
      for (let j = 0; j <= N; j++) q.push(at(pa + ((PI / 2 - pa) * j) / N))
      const nrm = (j: number): [number, number] => { const a = q[Math.max(0, j - 1)], c = q[Math.min(N, j + 1)], tx = c[0] - a[0], ty = c[1] - a[1], ll = Math.hypot(tx, ty) || 1; return [-ty / ll, tx / ll] }
      let left = q.map((pp, j) => [pp[0] + nrm(j)[0] * pad, pp[1] + nrm(j)[1] * pad] as [number, number])
      let right = q.map((pp, j) => [pp[0] - nrm(j)[0] * pad, pp[1] - nrm(j)[1] * pad] as [number, number])
      const C0 = q[0], C1 = q[N]
      // 輪とのつなぎ目：たての線で切る
      const vcut = (o: [number, number], t: [number, number], c: [number, number]) => meet(o, t, c, [0, 1])
      if (i === 0) {
        const t = unit(q[0], q[1]), nn: [number, number] = [-t[1], t[0]]
        left[0] = vcut([C0[0] + nn[0] * pad, C0[1] + nn[1] * pad], t, C0)
        right[0] = vcut([C0[0] - nn[0] * pad, C0[1] - nn[1] * pad], t, C0)
      }
      if (i === n - 1) {
        const t = unit(q[N - 1], q[N]), nn: [number, number] = [-t[1], t[0]]
        left[N] = vcut([C1[0] + nn[0] * pad, C1[1] + nn[1] * pad], t, C1)
        right[N] = vcut([C1[0] - nn[0] * pad, C1[1] - nn[1] * pad], t, C1)
      }
      // 角のまわり：留め具の輪の中の点を落として、輪にそった弧でつなぐ
      const far = (pp: [number, number]) => (i === 0 || Math.hypot(pp[0] - C0[0], pp[1] - C0[1]) > cutR) && (i === n - 1 || Math.hypot(pp[0] - C1[0], pp[1] - C1[1]) > cutR)
      left = left.filter(far)
      right = right.filter(far)
      if (left.length < 2 || right.length < 2) return null
      // a から b へ、中心 c のまわりを、向き dir（c から坂のほう）の側を通って回る弧
      const arc = (c: [number, number], a: [number, number], b: [number, number], dir: [number, number]) => {
        const aa = Math.atan2(a[1] - c[1], a[0] - c[0])
        let da = Math.atan2(b[1] - c[1], b[0] - c[0]) - aa
        while (da <= -PI) da += 2 * PI
        while (da > PI) da -= 2 * PI
        const mid = aa + da / 2
        if (Math.cos(mid) * dir[0] + Math.sin(mid) * dir[1] < 0) da += da > 0 ? -2 * PI : 2 * PI
        const out: [number, number][] = []
        for (let j = 0; j <= 12; j++) out.push([c[0] + cutR * Math.cos(aa + (da * j) / 12), c[1] + cutR * Math.sin(aa + (da * j) / 12)])
        return out
      }
      const startArc = i === 0 ? [] : arc(C0, right[0], left[0], unit(C0, q[N]))
      const endArc = i === n - 1 ? [] : arc(C1, left[left.length - 1], right[right.length - 1], unit(C1, q[0]))
      return [...startArc, ...left, ...endArc, ...right.reverse()]
    }
    const bands = legs.map((_, i) => capBand(i))
    if (bands.some((b) => !b)) return null
    legs.forEach((lg, i) => { lg.band = bands[i] as [number, number][] })
    // 両はしを切りなおした帯で、もう一度たしかめる
    if (legs.some((lg) => ghostHit(lg.M, lg.U, lg.V, lg.band))) return null
    return { to: k + 2, aDep: PI, span: n * (PI / 2 - pa), sgn: sj, land: null as number | null, legs }
  }
  const onPath = new Set(path.map((q) => q.r + "," + q.c))
  // 輪 k の出口 (aOut) から、道の先の輪 j の入口へ投げる弧を探す
  // lane: false で投げる（あいだのマスの上を飛んでいく）、true でだ円のレーン（あいだの道のマスの中だけを通る、描いた線の上を転がる）
  // 輪から離れる点・着く点は、辺のまん中から輪の上で少し前後にずらしてよい（両はしで玉の速さを輪とそろえるため）
  const spanOf = (s: number, a: number, b: number) => {
    let sp = s * (b - a)
    while (sp <= 1e-9) sp += 2 * PI
    while (sp > 2 * PI + 1e-9) sp -= 2 * PI
    return sp
  }
  // hops: 落ちたあと、床（着く輪の中心の高さ）ではずむ山（左右の端と高さ）
  type Hop = { xa: number; xb: number; y: number; h: number; cells: [number, number][] }
  type Bowl = { cx: number; cy: number; aL: number; sb: number; travel: number; cell: [number, number] }
  const SHIFTS = [0, PI / 8, -PI / 8, PI / 4, -PI / 4, (3 * PI) / 8]
  const planToss = (k: number, x: number, y: number, aIn: number, aOut0: number, lane = false, wantAir = false) => {
    const cands: { w: number; to: number; sgn: number; M: [number, number]; U: [number, number]; V: [number, number]; span: number; pts: [number, number][]; hops: Hop[]; ease: number; gear: number; aDep: number; ring: number; land: number | null; bowl: Bowl | null }[] = []
    const cross = (a: number[], b: number[]) => a[0] * b[1] - a[1] * b[0]
    const m = 9, pad = FLOW.dot + 1.2
    // 弧にそった細い帯（玉が弧の上にいるときだけ見えるように、これで切る）
    const bandOf = (pts: [number, number][]): [number, number][] => {
      const nrm = (i: number): [number, number] => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
        const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1
        return [-ty / l, tx / l]
      }
      const left = pts.map((pp, i) => [pp[0] + nrm(i)[0] * pad, pp[1] + nrm(i)[1] * pad] as [number, number])
      const right = pts.map((pp, i) => [pp[0] - nrm(i)[0] * pad, pp[1] - nrm(i)[1] * pad] as [number, number]).reverse()
      return [...left, ...right]
    }
    // 点が帯の中か、帯から r 以内か
    const inside = (poly: [number, number][], px: number, py: number, r: number) => {
      let c = false
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j]
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c
        const ex = xj - xi, ey = yj - yi, l2 = ex * ex + ey * ey || 1
        const t = Math.max(0, Math.min(1, ((px - xi) * ex + (py - yi) * ey) / l2))
        if (Math.hypot(px - xi - t * ex, py - yi - t * ey) < r) return true
      }
      return c
    }
    // レーンが通ってよいマス（あいだの道のマス）。少しはみ出す（線の上）のは許す
    const near = (px: number, py: number, cells: FlowCell[]) =>
      cells.some((q) => {
        const qx = OX + q.c * S, qy = OY + q.r * S
        return px >= qx - 1 && px <= qx + S + 1 && py >= qy - 1 && py <= qy + S + 1
      })
    for (const eA of SHIFTS) {
    const aOut = aOut0 + sgn * eA // 輪から離れる角度（eA > 0 で辺のまん中より先まで回ってから）
    const ringSpan = spanOf(sgn, aIn, aOut)
    if (ringSpan < 0.3 || ringSpan > 2 * PI - 0.3) continue
    const A: [number, number] = [x + R + R * Math.sin(aOut), y + R - R * Math.cos(aOut)]
    const vA: [number, number] = [sgn * Math.cos(aOut), sgn * Math.sin(aOut)] // 投げる向き
    const jmax = lane ? Math.min(k + 4, path.length - 1) : Math.min(k + FLOW.reach, path.length - 1)
    for (let j = k + 2; j <= jmax; j++) {
      const between = path.slice(k + 1, j)
      const q = path[j]
      const aIn = SIDE_ANG[q.enter]
      const qx = OX + q.c * S + R, qy = OY + q.r * S + R
      const B0: [number, number] = [qx + R * Math.sin(aIn), qy - R * Math.cos(aIn)]
      for (const sj of [1, -1]) {
        const vB0 = [sj * Math.cos(aIn), sj * Math.sin(aIn)] // 着く輪の上で玉が進む向き
        const targets: { B: [number, number]; vB: number[]; hops: Hop[]; land: number | null; bowl?: Bowl }[] = []
        // 着く点も、辺のまん中から輪の上でずらしてよい（着いたあと、その輪の出口まで回れること）
        for (const eB of SHIFTS) {
          const aL = aIn + sj * eB
          const rest = spanOf(sj, aL, SIDE_ANG[q.exit])
          if (rest < 0.3 || rest > 2 * PI - 0.3) continue
          targets.push({ B: [qx + R * Math.sin(aL), qy - R * Math.cos(aL)], vB: [sj * Math.cos(aL), sj * Math.sin(aL)], hops: [], land: aL })
        }
        // 曲がった床（スロープ）：着く輪に横から入り、そこで玉が上へ進むときは、手前のマスにお椀の形の床を置く。
        // 玉は床に着いて、床を滑り下り、曲がった壁を上って、そのまま輪のふちに入る（床の円と輪は、入る点でふれ合う）
        if (!lane && SLOPE.on && Math.abs(Math.sin(aIn)) > 0.99 && vB0[1] < -0.5) {
          const cx = qx + 2 * R * Math.sin(aIn), cy = qy - 2 * R * Math.cos(aIn) // 手前のマスの中心（お椀の円の中心）
          const aE = aIn + PI // お椀の上で、輪に入る点の角度
          const sb = -sj // ふれ合う円の上では、回る向きが逆
          // 落ちてくる弧（下へ曲がる）は、上へ曲がる床に接するように着くと、着く直前に床の下を通ってしまう。
          // なので、床に少し角度をつけてぶつかるように着き（SLOPE.hit）、そこから床にそって滑る
          for (const travel of SLOPE.travel)
            for (const hit of SLOPE.hit) {
              const aL = aE - sb * travel
              const tx = sb * Math.cos(aL), ty = sb * Math.sin(aL), nx = Math.sin(aL), ny = -Math.cos(aL) // 床にそった向きと、床の外向き
              targets.push({ B: [cx + R * nx, cy + R * ny], vB: [tx * Math.cos(hit) + nx * Math.sin(hit), ty * Math.cos(hit) + ny * Math.sin(hit)], hops: [], land: aIn,
                bowl: { cx, cy, aL, sb, travel, cell: [Math.round((cy - R - OY) / S), Math.round((cx - R - OX) / S)] } })
            }
        }
        // 落ちてはずむ：着く輪に横から入り、そこで玉が下へ進むときは、手前の床に落ちて、小さくなりながら何回かはずんでから輪に入る
        if (!lane && FLOW.hop * skyNow.hop > 0 && Math.abs(Math.sin(aIn)) > 0.99 && vB0[1] > 0.5) {
          const dir = -Math.sin(aIn) // 輪へ向かって進む向き（左から入るなら +1）
          for (const nb of [1, 2, 3]) {
            for (const w1 of [0.9 * S, 1.2 * S]) {
              const ws = Array.from({ length: nb }, (_, i) => w1 * Math.pow(0.6, i))
              const total = ws.reduce((a, b) => a + b, 0)
              let xa = B0[0] - dir * total
              const hops: Hop[] = []
              const betweenSet = new Set(path.slice(k + 1, j).map((q) => q.r + "," + q.c))
              let okMarks = true
              for (const w of ws) {
                // 着く点の下に星を置く。星がかかるマスは、飛びこえる道のマスか、まだ何もないマスであること
                const mr = Math.floor((B0[1] - OY) / S)
                const cells: [number, number][] = []
                for (const ex of [-0.2 * S, 0.2 * S]) {
                  const mc = Math.floor((xa + ex - OX) / S)
                  if (cells.some(([a, b]) => a === mr && b === mc)) continue
                  const key = mr + "," + mc
                  if (!betweenSet.has(key) && (onPath.has(key) || !isFree(mr, mc))) okMarks = false
                  cells.push([mr, mc])
                }
                hops.push({ xa, xb: xa + dir * w, y: B0[1], h: R * Math.pow(PHI, nb - 1 - hops.length), cells }) // 山は黄金比（1.618 倍）ずつ低くなり、最後は輪の速さで輪に入る高さ（R）
                xa += dir * w
              }
              if (!okMarks) continue
              if (Math.min(B0[0] - dir * total, B0[0]) < m || Math.max(B0[0] - dir * total, B0[0]) > d.width - m) continue
              if (B0[1] - hops[0].h < m) continue
              targets.push({ B: [B0[0] - dir * total, B0[1]], vB: [0, 1], hops, land: null })
            }
          }
        }
        for (const T of targets) {
        const B = T.B, vB = T.vB
        const D = [B[0] - A[0], B[1] - A[1]]
        if (Math.hypot(D[0], D[1]) < S * 0.9) continue
        const tries: { span: number; lam: number }[] = []
        if (Math.abs(cross(vA, vB)) < 1e-6) {
          // 向きが平行：半だ円だけ（逆向きのときだけ）
          if (vA[0] * vB[0] + vA[1] * vB[1] < 0) for (const f of [0.7, 1, 1.4, 1.8]) tries.push({ span: PI, lam: f * R * Math.max(1, Math.hypot(D[0], D[1]) / S) })
        } else {
          for (let i = 5; i <= 27; i++) {
            const span = (i * PI) / 16
            const sn = Math.sin(span), cs = Math.cos(span)
            tries.push({ span, lam: (sn * cross(D, vB)) / ((1 - cs) * cross(vA, vB)) })
          }
        }
        for (const { span, lam } of tries) {
          if (!(lam > 0)) continue
          const sn = Math.sin(span), cs = Math.cos(span)
          const V: [number, number] = [lam * vA[0], lam * vA[1]]
          const U: [number, number] = Math.abs(cs - 1) < 1e-9 ? [0, 0] : [(D[0] - V[0] * sn) / (cs - 1), (D[1] - V[1] * sn) / (cs - 1)]
          const M: [number, number] = [A[0] - U[0], A[1] - U[1]]
          const P = (ps: number): [number, number] => [M[0] + U[0] * Math.cos(ps) + V[0] * Math.sin(ps), M[1] + U[1] * Math.cos(ps) + V[1] * Math.sin(ps)]
          const W = [-U[0] * sn + V[0] * cs, -U[1] * sn + V[1] * cs] // 着くときの速さ
          if (W[0] * vB[0] + W[1] * vB[1] <= 0) continue
          if (Math.hypot(P(span)[0] - B[0], P(span)[1] - B[1]) > 0.5) continue
          // つぶれた（ほとんどまっすぐな）だ円にしない
          if (Math.abs(cross(U, V)) < 0.25 * R * R) continue
          // 輪とのつなぎ目で、玉の速さが輪と同じくらいであること（ちがうと、受けわたしのときに玉が欠けて見える）。途中の緩急はそのまま
          // （床ではずむときの着く速さは、はね返るので、合わせなくてよい）
          const vW = Math.hypot(W[0], W[1])
          // 大きく速い形でも、輪の 2〜3 倍の周期でゆっくり回せば、両はしの速さを輪とそろえられる
          let gear = 0
          for (const g of [1, 2, 3]) {
            if (Math.abs(lam / (g * R) - 1) > FLOW.match) continue
            if (T.hops.length || T.bowl ? vW / g < 0.5 * R || vW / g > 3.2 * R : Math.abs(vW / (g * R) - 1) > FLOW.match) continue
            gear = g
            break
          }
          if (!gear) continue
          const n = 40
          const pts: [number, number][] = []
          for (let i = 0; i <= n; i++) pts.push(P((span * i) / n))
          if (pts.some(([px, py]) => px < m || px > d.width - m || py < m || py > d.height - m)) continue
          if (lane && pts.some(([px, py]) => !near(px, py, [...between, path[k], q]))) continue
          // これまでに置いた引き寄せる棒の近くを通らないこと
          if (rods.some((rr) => pts.some(([px, py]) => segD(px, py, rr) < ROD_CLEAR))) continue
          // 投げた弧・レーンが、出る輪・着く輪の円の内側に入りこまないこと
          if (pts.some(([px, py]) => Math.hypot(px - (x + R), py - (y + R)) < R - 0.6 || Math.hypot(px - qx, py - qy) < R - 0.6)) continue
          // スロープ：お椀の下半分では、弧が床より下を通らないこと
          if (T.bowl) { const bw = T.bowl; if (pts.some(([px, py]) => py > bw.cy && Math.abs(px - bw.cx) < R && Math.hypot(px - bw.cx, py - bw.cy) > R + 0.6)) continue }
          // だ円の見えない側が、弧の帯の中を通らないこと（通ると、そこで玉がちらっと見える）
          const bandPts = bandOf(pts)
          let ghost = false
          for (let i = 2; i < 78 && !ghost; i++) {
            const o = P(span + ((2 * PI - span) * i) / 80)
            if (inside(bandPts, o[0], o[1], FLOW.dot)) ghost = true
          }
          if (ghost) continue
          // 投げるときは、山なり（弦より上にふくらむ）ものを選びやすく。
          // レーンのときは、円に近いものより、つぶれた・かたむいただ円を選びやすく（円ばかりにならないように）
          const top = Math.min(...pts.map((pp) => pp[1]))
          const ecc = Math.abs(Math.hypot(U[0], U[1]) - Math.hypot(V[0], V[1])) / Math.max(Math.hypot(U[0], U[1]), Math.hypot(V[0], V[1]))
          const w = lane ? (ecc > 0.25 ? 3 : 0.5) : top < Math.min(A[1], B[1]) - S * 0.3 ? 3 : 1
          // 緩急：途中でいちばん速いときと遅いときの比（両はしは輪と同じ速さ）。大きいものほど選ばれやすく
          let vmax = 0, vmin = Infinity, tight = false
          for (let i = 0; i <= 24; i++) {
            const ps = (span * i) / 24
            const dx = -U[0] * Math.sin(ps) + V[0] * Math.cos(ps), dy = -U[1] * Math.sin(ps) + V[1] * Math.cos(ps)
            const sp = Math.hypot(dx, dy)
            vmax = Math.max(vmax, sp)
            vmin = Math.min(vmin, sp)
            // 曲がりがきつすぎると、玉を見せる帯が内側で折れ返って、玉が消えるところができる
            if ((sp * sp * sp) / Math.abs(cross(U, V)) < pad + 1.5) tight = true
          }
          if (tight) continue
          const easeW = Math.pow(vmax / vmin, FLOW.ease)
          cands.push({ w: ((T.hops.length ? w * FLOW.hop * skyNow.hop : T.bowl ? w * SLOPE.weight * skyNow.slope : w) * easeW) / gear, ease: vmax / vmin, gear, to: j, sgn: sj, M, U, V, span, pts, hops: T.hops, aDep: aOut, ring: ringSpan, land: T.land, bowl: T.bowl ?? null })
        }
        }
      }
    }
    }
    if (!cands.length) return null
    let tot = 0
    for (const c of cands) tot += c.w
    let r = rnd() * tot
    const c = cands.find((cc) => (r -= cc.w) <= 0) ?? cands[0]
    // 空中でつかむ棒：着く輪のふちから棒がのびて、飛んでいる玉を途中でつかむ。
    // 玉が棒の刃のあいだへまっすぐ飛びこむ点（玉の進む向きが、軸のほうを向いている点）を選ぶ。つかんだあとの弧は切る
    type Air = { Gx: number; Gy: number; Bx: number; By: number; psc: number; land: number; sgn: number }
    let air = null as Air | null
    if (wantAir && !c.hops.length && !c.bowl) {
      const q = path[c.to]
      const qx = OX + q.c * S + R, qy = OY + q.r * S + R
      const idx = new Map(path.map((qq, i) => [qq.r + "," + qq.c, i]))
      const P = (ps: number): [number, number] => [c.M[0] + c.U[0] * Math.cos(ps) + c.V[0] * Math.sin(ps), c.M[1] + c.U[1] * Math.cos(ps) + c.V[1] * Math.sin(ps)]
      const opts: Air[] = []
      for (let f = 0.35; f <= 0.8; f += 0.05) {
        const psc = c.span * f
        const [Gx, Gy] = P(psc)
        const tx = -c.U[0] * Math.sin(psc) + c.V[0] * Math.cos(psc), ty = -c.U[1] * Math.sin(psc) + c.V[1] * Math.cos(psc)
        const gq = Math.hypot(Gx - qx, Gy - qy)
        if (gq < R + S * 0.8) continue
        const Bx = qx + (R * (Gx - qx)) / gq, By = qy + (R * (Gy - qy)) / gq
        const L = gq - R
        if (L > GRAB.reach[1] * S) continue
        // 玉の進む向きと、つかむ点 → 軸の向きのずれが小さいこと（刃のあいだへ飛びこみ、つかんだあとの玉は頭の下にかくれる）
        const cosA = (tx * (Bx - Gx) + ty * (By - Gy)) / (Math.hypot(tx, ty) * L)
        if (cosA < Math.cos(0.45)) continue
        // 棒が通るマス：あいだの道のマスか、着く輪のマスか、道からはずれたマスだけ
        let ok = true
        for (let t = 0; t <= 1 && ok; t += 0.02) {
          const px = Bx + (Gx - Bx) * t, py = By + (Gy - By) * t
          const i = idx.get(Math.floor((py - OY) / S) + "," + Math.floor((px - OX) / S))
          if (i !== undefined && !(i > k && i <= c.to)) ok = false
        }
        if (!ok) continue
        if (!rodClear(rodSeg(Bx, By, Gx, Gy))) continue
        const land = Math.atan2(Bx - qx, -(By - qy))
        const sgns = [c.sgn, -c.sgn].filter((sj) => { const v = spanOf(sj, land, SIDE_ANG[q.exit]); return v > 0.5 && v < 2 * PI - 0.5 })
        if (!sgns.length) continue
        opts.push({ Gx, Gy, Bx, By, psc, land, sgn: sgns[0] })
      }
      if (opts.length) air = opts[Math.floor(rnd() * opts.length)]
    }
    if (air) {
      // 弧は、つかむ点の少し先までで切る（先は棒の頭の下にかくれる）
      const n = 40, end = air.psc + 1.5 / Math.max(1e-6, Math.hypot(-c.U[0] * Math.sin(air.psc) + c.V[0] * Math.cos(air.psc), -c.U[1] * Math.sin(air.psc) + c.V[1] * Math.cos(air.psc)))
      c.pts = Array.from({ length: n + 1 }, (_, i) => {
        const ps = (end * i) / n
        return [c.M[0] + c.U[0] * Math.cos(ps) + c.V[0] * Math.sin(ps), c.M[1] + c.U[1] * Math.cos(ps) + c.V[1] * Math.sin(ps)] as [number, number]
      })
    }
    const band = bandOf(c.pts)
    const x0 = Math.min(...band.map((b) => b[0])), x1 = Math.max(...band.map((b) => b[0]))
    const y0 = Math.min(...band.map((b) => b[1])), y1 = Math.max(...band.map((b) => b[1]))
    const bw = x1 - x0, bh = y1 - y0
    const clipPath: Cmd[] = band.map((b, i) => ({ t: i === 0 ? "M" : "L", x: b[0] - x0, y: b[1] - y0 }) as Cmd)
    clipPath.push({ t: "Z" })
    const star: Star = {
      x: x0 + bw / 2, y: y0 + bh / 2, size: Math.max(bw, bh), w: bw, h: bh, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
      clipPath,
      shuttle: ellipse([c.M[0] - x0, c.M[1] - y0], c.U, c.V, phi + c.ring, c.gear),
    }
    const sh = star.shuttle!
    // 床ではずむ山（それぞれ縦長の半だ円。床で速く、てっぺんでゆっくり）
    const stars: Star[] = [star]
    // ゆっくり回すときは、1 周期（輪の 1 周）ずつずらした玉を足す
    for (let g = 1; g < c.gear; g++) {
      const dl = (2 * PI * g) / c.gear
      stars.push({ ...star, shuttle: { ...sh, a1: sh.a1 - dl, a2: sh.a2 + dl } })
    }
    const ph0 = phi + c.ring
    let ph = ph0 + c.span * c.gear
    if (c.bowl) {
      // スロープ：お椀の床（着く点の少し手前から、輪に入る点まで）を線で描き、玉は輪と同じ速さで床の上を回る
      const bw = c.bowl, pre = 0.35
      d.strokes.push(...arc(bw.cx, bw.cy, R, bw.aL - bw.sb * pre - PI / 2, bw.sb * (bw.travel + pre)))
      reserved.push(bw.cell)
      const sector: Cmd[] = [{ t: "M", x: R, y: R }]
      const RR = R + FLOW.dot + 3, steps = Math.max(4, Math.ceil(bw.travel / (PI / 12)))
      for (let i = 0; i <= steps; i++) {
        const a = bw.aL + bw.sb * bw.travel * (i / steps)
        sector.push({ t: "L", x: R + RR * Math.sin(a), y: R - RR * Math.cos(a) })
      }
      sector.push({ t: "Z" })
      const A0 = bw.aL - bw.sb * ph // 時刻 0 での玉の角度
      stars.push({
        x: bw.cx, y: bw.cy, size: S, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
        clipPath: sector,
        rider: { cx: R, cy: R, r: R, a0: bw.sb > 0 ? A0 : -A0, ccw: bw.sb < 0, period: T, balls: [{ da: 0, r: FLOW.dot, fill: true }] },
      })
      ph += bw.travel
    }
    for (const [hi, hp] of c.hops.entries()) {
      // 着く点に、先を上に向けた小さな星（玉はその先ではずむ）
      const sr = S * (hi === 0 ? 0.17 : 0.13)
      const sc = sr * 2 + 4
      d.stars.push({ x: hp.xa, y: hp.y + FLOW.dot + sr, size: sc, fill: sparkle(sc / 2, sc / 2, sr, 0), stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: false, chrome: true, still: true })
      for (const cc of hp.cells) reserved.push(cc)
      const beta = hp.xb > hp.xa ? 0 : PI
      const s = Math.abs(Math.cos(beta + PI / 2) - 0) < 0.01 && Math.abs(Math.sin(beta + PI / 2) - -1) < 0.01 ? 1 : -1 // 上へふくらむ
      const hx0 = Math.min(hp.xa, hp.xb) - pad, hx1 = Math.max(hp.xa, hp.xb) + pad
      const hy0 = hp.y - hp.h - pad, hy1 = hp.y // 床より下は切る（だ円の下半分が床の下に見えないように）
      const bw2 = hx1 - hx0, bh2 = hy1 - hy0
      stars.push({
        x: hx0 + bw2 / 2, y: hy0 + bh2 / 2, size: Math.max(bw2, bh2), w: bw2, h: bh2, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: true, chrome: false, still: true,
        shuttle: lob((hp.xa + hp.xb) / 2 - hx0, hp.y - hy0, beta, Math.abs(hp.xb - hp.xa) / 2, hp.h, s, ph),
      })
      ph += PI
    }
    // 投げた玉の尾：同じ弧の上を、少しずつ遅れて走る小さくうすい玉（先に描いて、本体の玉の下にする）
    if (!lane && !air && TRAIL.on) { // 空中でつかむときは尾をつけない（つかんだあとに尾だけ残るので）
      const tails: Star[] = []
      for (const st of stars.filter((st) => st.shuttle)) // スロープの床の玉（rider）には尾をつけない
        TRAIL.size.forEach((k, i) => {
          const sh2 = st.shuttle!, dl = (2 * PI * TRAIL.lag * (i + 1)) / sh2.period
          tails.push({ ...st, shuttle: { ...sh2, a1: sh2.a1 - dl, a2: sh2.a2 + dl, ballR: sh2.ballR * k, ghost: TRAIL.opacity[i] } })
        })
      stars.unshift(...tails.reverse())
    }
    return { star, stars, span: ph - ph0, sgn: c.sgn, to: c.to, pts: c.pts, aDep: c.aDep, land: c.land, gear: c.gear, air }
  }
  let bounced = false
  const skip = new Set<number>()
  const landAt = new Map<number, number>() // 投げた玉・レーンが着く輪の、着く角度（辺のまん中からずれているとき）
  path.forEach((p, k) => {
    if (skip.has(k)) return // 投げた玉が上を飛びこえるマス
    if (k > 0 && !bounced) sgn = -sgn // となりの輪は逆回り（歯車のように）。マスの線を往復したり、投げたりしたあとは、同じ向きのまま
    bounced = false
    const x = OX + p.c * S, y = OY + p.r * S
    const aIn = landAt.get(k) ?? SIDE_ANG[p.enter]
    let aOut = SIDE_ANG[p.exit]
    // 玉をのせる形：玉が通る弧だけ（arc）/ マスいっぱいの輪（ring）/ 塗りの丸（disc。玉は背景色になる）
    const carrier0 = pick(FLOW.carriers)
    // この輪から先の進み方を先に決める（レーン・キャッチボールは、輪の上で離れる点がずれることがあるので）
    // だ円のレーン：道の 2〜3 つ先の輪まで、あいだの道のマスの中を通るだ円の弧を線で描いて、その上を転がす。
    // 円とちがう曲がり方（平たいアーチ・かたむいた S・大きな回りこみ）になり、曲がりのきついところでゆっくり、ゆるいところで速くなる
    // 引き寄せる棒：道の先の、同じ行か列にある輪（2〜4 マス先）の軸から棒がのびて、玉を捕まえて引き寄せる
    const grab = GRAB.on && !grabbed && k < path.length - 2 && rnd() < GRAB.chance ? planGrab(path, k, sgn, aIn, rnd, (g) => rodClear(ringRod(g))) : null
    const carrier = grab && carrier0 === "disc" ? "arc" : carrier0 // 棒が取りに来る輪は、塗りの丸にしない（玉の色が変わらないように）
    // ジグザグの坂（道がまっすぐ下へ続くところ）
    const zig = ZIGZAG.on && !grab && k < path.length - 2 && rnd() < Math.min(0.95, ZIGZAG.chance * skyNow.zig) ? planZig(k) : null
    let lane = !grab && !zig && k < path.length - 2 && rnd() < FLOW.oval ? planToss(k, x, y, aIn, aOut, true) : null
    // 谷：まっすぐぬけるマスが 2 つ続くとき、2 マスにまたがる浅い谷（横長のだ円の半分）を転がす。
    // 入るときは輪と同じ速さで、谷の底で 2 倍の速さになり、上ってまた輪の速さにもどる（坂を転がるような緩急）
    // 底が上を向く（山になる）ときは、てっぺんで速くなって不自然なので作らない
    const q1 = path[k + 1], q2 = path[k + 2]
    const sinOut = Math.sin(aOut)
    const dip = !grab && !zig && !lane && k < path.length - 3 && q1.exit === OPPOSITE[q1.enter] && q2.exit === OPPOSITE[q2.enter] && q2.exit === q1.exit && sgn * sinOut > -0.5 && rnd() < FLOW.dip
    // キャッチボール：道の先の輪（2〜5 つ先）へ玉を投げる。あいだのマスは道からはずれて、ふつうの模様になる（玉はその上を飛んでいく）。
    // 弧はだ円の一部で、投げる点では今の輪の向きのまま、着く点では着く輪にそった向きで入る（向きはなめらかにつながる）。
    // 遠くへ投げるほど時間がかかり、山なりのときは、てっぺんでゆっくりになる
    const toss = !grab && !zig && !lane && !dip && k < path.length - 2 && rnd() < Math.min(0.9, FLOW.toss * skyNow.toss) ? planToss(k, x, y, aIn, aOut, false, GRAB.on && !grabbed && rnd() < GRAB.air) : null
    const leave = lane ?? toss ?? grab ?? zig
    if (leave) aOut = leave.aDep
    const span = spanOf(sgn, aIn, aOut)
    if (carrier === "ring") d.strokes.push({ t: "C", cx: x + R, cy: y + R, r: R })
    else if (carrier === "disc") d.fills.push({ t: "C", cx: x + R, cy: y + R, r: R })
    else d.strokes.push(...arc(x + R, y + R, R, aIn - PI / 2, sgn * span))
    const A = aIn - sgn * phi // 時刻 0 での玉の角度
    // 通る弧だけが見えるように、扇の形で切る（マスの中の座標）
    const sector: Cmd[] = [{ t: "M", x: R, y: R }]
    const steps = Math.max(4, Math.ceil(span / (PI / 12)))
    const RR = R + FLOW.dot + 3
    for (let i = 0; i <= steps; i++) {
      const a = aIn + sgn * span * (i / steps)
      sector.push({ t: "L", x: R + RR * Math.sin(a), y: R - RR * Math.cos(a) })
    }
    sector.push({ t: "Z" })
    // 輪の上の緩急：腕を 3 本つないで、ほぼ円のまま速さを変える（入口と出口は輪と同じ速さ）。
    // レーン・キャッチボールへ出ていく輪は、出る時刻を先に決めているので、ふつうの輪のまま
    const eased = RING_EASE.on && !leave && rnd() < RING_EASE.chance ? easeRing(R, aIn, sgn, span, phi, sector, FLOW.dot + 1.1) : null
    d.stars.push({
      x: x + R, y: y + R, size: S, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
      clipPath: sector,
      ...(eased
        ? { epi: { ax: R + eased.c0[0], ay: R + eased.c0[1], period: T, arms: eased.arms, ballR: FLOW.dot, fill: carrier !== "disc" } }
        : { rider: { cx: R, cy: R, r: R, a0: sgn > 0 ? A : -A, ccw: sgn < 0, period: T, balls: [{ da: 0, r: FLOW.dot, fill: carrier !== "disc" }] } }),
    })
    // 輪の中に、玉と同じ速さで回る星を置く。星の先がいつも玉を指すので、玉が星を回しているように見える（緩急のある輪には置かない）
    if (!eased && carrier !== "disc" && rnd() < FLOW.hub) {
      const a0 = sgn > 0 ? A : -A // 玉の角度（左右反転する前の向き。星も同じように反転して回す）
      const star: Star = { x: x + R, y: y + R, size: S, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin: sgn > 0 ? 1 : -1, period: T, clip: false, chrome: true }
      if (rnd() < 0.65) star.fill = star8(R, R, R * 0.62, a0)
      else {
        const s6 = star6(R, R, R * 0.55, a0)
        star.fill = s6.fill
        star.stroke = s6.stroke
        star.strokeWidth = d.lineWidth * 1.4
      }
      d.stars.push(star)
    }
    phi += eased ? eased.L : span
    if (lane) {
      arcs.push(lane.pts)
      lane.pts.forEach((pp, i) => d.strokes.push({ t: i === 0 ? "M" : "L", x: pp[0], y: pp[1] }))
      d.stars.push(...lane.stars)
    }
    if (zig) {
      // 坂を 1 本ずつ：線を描き、玉は輪を離れた時刻から、坂ごとに順に転がる
      const dur = PI / 2 - ZIGZAG.start
      zig.legs.forEach((lg, i) => {
        lg.ramp.forEach((pp, j) => d.strokes.push({ t: j === 0 ? "M" : "L", x: pp[0], y: pp[1] }))
        const x0 = Math.min(...lg.band.map((b) => b[0])), x1 = Math.max(...lg.band.map((b) => b[0]))
        const y0 = Math.min(...lg.band.map((b) => b[1])), y1 = Math.max(...lg.band.map((b) => b[1]))
        const bw = x1 - x0, bh = y1 - y0
        const clipPath: Cmd[] = lg.band.map((b, j) => ({ t: j === 0 ? "M" : "L", x: b[0] - x0, y: b[1] - y0 }) as Cmd)
        clipPath.push({ t: "Z" })
        d.stars.push({
          x: x0 + bw / 2, y: y0 + bh / 2, size: Math.max(bw, bh), w: bw, h: bh, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
          clipPath,
          shuttle: ellipse([lg.M[0] - x0, lg.M[1] - y0], lg.U, lg.V, phi + i * dur - ZIGZAG.start),
        })
      })
      // 角の留め具：坂から坂へ玉を受けわたすところ（玉が欠けて見えるところ）を、玉より上に描いた小さな輪でかくす
      const pegR = FLOW.dot + ZIGZAG.peg, pb = 2 * pegR + 2 // 帯の切りぬき (planZig) と同じ大きさ
      zig.legs.slice(1).forEach((lg) => {
        const fill: Cmd[] = []
        for (let j = 0; j < 16; j++) fill.push({ t: j === 0 ? "M" : "L", x: pb / 2 + pegR * Math.cos((2 * PI * j) / 16), y: pb / 2 + pegR * Math.sin((2 * PI * j) / 16) })
        fill.push({ t: "Z" })
        // 背景の色でぬった丸（玉をかくす）に、坂と同じ細い線のふちをつける（ぬりつぶすと、ごつく見える）
        d.stars.push({ x: lg.pts[0][0], y: lg.pts[0][1], size: pb, fill, stroke: [], strokeWidth: 0, color: "bg", spin: 1, period: 0, clip: false, chrome: false, still: true })
        d.stars.push({ x: lg.pts[0][0], y: lg.pts[0][1], size: pb, fill: [], stroke: fill, strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true })
      })
    }
    if (grab) {
      grabbed = true
      {
        const Ckx = OX + grab.ck * S + R, Cky = OY + grab.rk * S + R, Cjx = OX + grab.cj * S + R, Cjy = OY + grab.rj * S + R
        const dl = Math.hypot(Cjx - Ckx, Cjy - Cky), ux = (Cjx - Ckx) / dl, uy = (Cjy - Cky) / dl
        grab.span = addGrab(d, Ckx + R * ux, Cky + R * uy, Cjx - R * ux, Cjy - R * uy, phi, T, late)
        rods.push(ringRod(grab))
      }
      for (let i = k + 1; i < grab.to; i++) if (!reserved.some(([r, c]) => r === path[i].r && c === path[i].c)) freed.push(path[i])
    }
    if (toss?.air) {
      // 空中でつかむ：玉をつかむ時刻は、輪を離れてから弧を psc 進んだとき（ゆっくり回す弧は gear 倍の時間）
      grabbed = true
      d.stars.push(...toss.stars) // 飛んでいる玉は棒の下に描く（つかんだあとの玉と、玉のまわりの背景色の縁を、爪の頭でかくす）
      const tc = toss.air.psc * toss.gear
      toss.span = tc + addGrab(d, toss.air.Gx, toss.air.Gy, toss.air.Bx, toss.air.By, phi + tc, T, late)
      toss.land = toss.air.land
      rods.push(rodSeg(toss.air.Bx, toss.air.By, toss.air.Gx, toss.air.Gy))
      toss.sgn = toss.air.sgn
    }
    if (toss) {
      arcs.push(toss.pts)
      if (STRIKER.on && !toss.air && !cat && rnd() < STRIKER.chance) cat = addStriker(d, path, k, toss.to, reserved, OX, OY, S, x, y, R, sgn, aOut, phi, T, (r, c) => isFree(r, c) && !onPath.has(r + "," + c))
      if (!toss.air) d.stars.push(...toss.stars)
      // 星を置いたマスは、模様にもどさず空けておく
      for (let i = k + 1; i < toss.to; i++) if (!reserved.some(([r, c]) => r === path[i].r && c === path[i].c)) freed.push(path[i])
    }
    if (leave) {
      phi += leave.span
      sgn = leave.sgn
      bounced = true
      for (let i = k + 1; i < leave.to; i++) skip.add(i)
      if (leave.land !== null) landAt.set(leave.to, leave.land)
      return
    }
    if (dip) {
      const ax = x + R + R * Math.sin(aOut), ay = y + R - R * Math.cos(aOut) // 入口（辺のまん中）
      const ex = Math.sin(aOut), ey = -Math.cos(aOut) // 谷が続く向き
      const nx = sgn * Math.cos(aOut), ny = sgn * Math.sin(aOut) // 玉が出ていく向き（谷の底の側）
      const mx = ax + ex * S, my = ay + ey * S // 2 マスの境目（谷のまん中）
      const beta = Math.atan2(ey, ex)
      const s = Math.abs(Math.cos(beta + PI / 2) - nx) < 0.01 && Math.abs(Math.sin(beta + PI / 2) - ny) < 0.01 ? 1 : -1
      const depth = R
      // 谷の線
      const n = 32
      for (let i = 0; i <= n; i++) {
        const t = (PI * i) / n
        d.strokes.push({ t: i === 0 ? "M" : "L", x: mx - S * Math.cos(t) * ex + depth * Math.sin(t) * nx, y: my - S * Math.cos(t) * ey + depth * Math.sin(t) * ny })
      }
      const pad = FLOW.dot + 1.2
      const xs = [ax - ex * pad, ax + ex * (2 * S + pad), mx + nx * (depth + pad)], ys = [ay - ey * pad, ay + ey * (2 * S + pad), my + ny * (depth + pad)]
      const x0 = Math.min(...xs, mx), x1 = Math.max(...xs, mx), y0 = Math.min(...ys, my), y1 = Math.max(...ys, my)
      const bw = x1 - x0, bh = y1 - y0
      d.stars.push({
        x: x0 + bw / 2, y: y0 + bh / 2, size: Math.max(bw, bh), w: bw, h: bh, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: true, chrome: false, still: true,
        shuttle: lob(mx - x0, my - y0, beta, S, depth, s, phi),
      })
      phi += PI
      bounced = true
      skip.add(k + 1)
      skip.add(k + 2)
      return
    }
    // ときどき、次の輪へうつる前に、マスの線（四角の辺）を角まで上って、止まって、戻ってくる（坂を上って戻るような緩急）
    if (k < path.length - 1 && rnd() < Math.min(0.9, FLOW.bounce * skyNow.bounce)) {
      const ax = x + R + R * Math.sin(aOut), ay = y + R - R * Math.cos(aOut) // 接点（辺のまん中）
      const ux = sgn * Math.cos(aOut), uy = sgn * Math.sin(aOut) // 玉が進んでいる向き（辺にそって角へ）
      const pad = FLOW.dot + 1.2
      // 接点から角までの細い帯（角のほうは玉の半径ぶん広げる）
      const x0 = Math.min(ax, ax + ux * (R + pad)) - (Math.abs(ux) < 0.5 ? pad : 0), x1 = Math.max(ax, ax + ux * (R + pad)) + (Math.abs(ux) < 0.5 ? pad : 0)
      const y0 = Math.min(ay, ay + uy * (R + pad)) - (Math.abs(uy) < 0.5 ? pad : 0), y1 = Math.max(ay, ay + uy * (R + pad)) + (Math.abs(uy) < 0.5 ? pad : 0)
      const bw = x1 - x0, bh = y1 - y0
      d.stars.push({
        x: x0 + bw / 2, y: y0 + bh / 2, size: Math.max(bw, bh), w: bw, h: bh, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: true, chrome: false, still: true,
        shuttle: line(ax - x0, ay - y0, Math.atan2(uy, ux), R, phi),
      })
      phi += PI
      bounced = true
    }
  })
  d.stars.push(...late)
  return { freed, reserved, cat }
}

// ---- 円の上の点の連動（模様そのものが機構になる） ----
// 模様の輪・ふたつの輪・半円・四分円・角丸の端の上を、小さな点が回る。どれも同じ周期で回すので、時計に合わせてそろって回る。
// となりあう円が接したり交わったりする点で、両方の点がぴったり出会うように、点の位置をそろえる（接しているところは歯車のように逆回り）。
// 弧（半円・四分円・角丸の端）の点は、そのマスの中だけ見える（弧の上を通って、つながる円へ受け渡されるように見える）
// on: false で前の出方（輪の上の点が、ばらばらに回る）/ period: 1 周の秒数 / dot: 点の半径（マスの大きさに対する割合）
export const ORBIT = { on: false, period: 24, dot: 0.058 } // 輪をつないだ流れ（FLOW）にしたので止めてある
// 点が回る円になる図形（回る図形の数の上限には数えない）
const ORBITAL: Record<string, number> = { ring: 1, twoRings: 1 }
export type Orbit = { cx: number; cy: number; r: number; clip?: { x: number; y: number; w: number; h: number } }

function linkOrbits(d: Drawing, P: { x: number; y: number; w: number; h: number }, rnd: () => number) {
  const os = d.orbits
  const n = os.length
  if (!n) return
  const eps = 0.6
  // その点が、円の見えている部分（弧ならマスの中、どれも枠の内側）にあるか
  const shows = (o: Orbit, q: { x: number; y: number }) =>
    q.x > P.x - eps && q.x < P.x + P.w + eps && q.y > P.y - eps && q.y < P.y + P.h + eps &&
    (!o.clip || (q.x > o.clip.x - eps && q.x < o.clip.x + o.clip.w + eps && q.y > o.clip.y - eps && q.y < o.clip.y + o.clip.h + eps))
  // 2 つの円の共通点（接点か交点）
  const meet = (a: Orbit, b: Orbit): { x: number; y: number; tangent: "out" | "in" | "" }[] => {
    const dx = b.cx - a.cx, dy = b.cy - a.cy, dd = Math.hypot(dx, dy)
    if (dd < eps) return []
    if (dd > a.r + b.r + eps || dd < Math.abs(a.r - b.r) - eps) return []
    const ux = dx / dd, uy = dy / dd
    if (Math.abs(dd - (a.r + b.r)) <= eps) return [{ x: a.cx + ux * a.r, y: a.cy + uy * a.r, tangent: "out" }]
    if (Math.abs(dd - Math.abs(a.r - b.r)) <= eps) {
      const sgn = a.r >= b.r ? 1 : -1
      return [{ x: a.cx + ux * a.r * sgn, y: a.cy + uy * a.r * sgn, tangent: "in" }]
    }
    const l = (a.r * a.r - b.r * b.r + dd * dd) / (2 * dd), hh = Math.sqrt(Math.max(0, a.r * a.r - l * l))
    const mx = a.cx + ux * l, my = a.cy + uy * l
    return [{ x: mx - uy * hh, y: my + ux * hh, tangent: "" }, { x: mx + uy * hh, y: my - ux * hh, tangent: "" }]
  }
  const adj: { j: number; p: { x: number; y: number }; tangent: string }[][] = os.map(() => [])
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (const q of meet(os[i], os[j]))
        if (shows(os[i], q) && shows(os[j], q)) {
          adj[i].push({ j, p: q, tangent: q.tangent })
          adj[j].push({ j: i, p: q, tangent: q.tangent })
          break
        }
  // 角度は「上から時計回り」。A: 時刻 0 での点の角度 / sgn: 1 で時計回り
  const ang = (o: Orbit, q: { x: number; y: number }) => Math.atan2(q.x - o.cx, -(q.y - o.cy))
  const A: number[] = new Array(n).fill(NaN), sgn: number[] = new Array(n).fill(0)
  for (let r0 = 0; r0 < n; r0++) {
    if (sgn[r0]) continue
    sgn[r0] = rnd() < 0.5 ? 1 : -1
    A[r0] = rnd() * 2 * PI
    const queue = [r0]
    while (queue.length) {
      const i = queue.shift() as number
      for (const e of adj[i]) {
        if (sgn[e.j]) continue
        // 接しているところは、歯車のように：外どうしで接するなら逆回り、内側で接するなら同じ向き
        sgn[e.j] = e.tangent === "out" ? -sgn[i] : e.tangent === "in" ? sgn[i] : rnd() < 0.5 ? 1 : -1
        const phi = sgn[i] * (ang(os[i], e.p) - A[i]) // 2 つの点が出会う時刻（回転の角度で）
        A[e.j] = ang(os[e.j], e.p) - sgn[e.j] * phi
        queue.push(e.j)
      }
    }
  }
  const S0 = Math.max(...os.map((o) => o.r)) // 点の大きさのめやす
  const dotR = Math.max(1.8, Math.min(2.6, S0 * ORBIT.dot * 2))
  os.forEach((o, i) => {
    const box = o.clip ?? { x: o.cx - o.r, y: o.cy - o.r, w: 2 * o.r, h: 2 * o.r }
    d.stars.push({
      x: box.x + box.w / 2, y: box.y + box.h / 2, size: Math.max(box.w, box.h), w: box.w, h: box.h, fill: [], stroke: [], strokeWidth: d.lineWidth,
      color: "ink", spin: 1, period: 0, clip: !!o.clip, chrome: false, still: true,
      rider: { cx: o.cx - box.x, cy: o.cy - box.y, r: o.r, a0: sgn[i] > 0 ? A[i] : -A[i], ccw: sgn[i] < 0, period: ORBIT.period, balls: [{ da: 0, r: dotR, fill: true }] },
    })
  })
}

// ---- 玉が流れるレール ----
// 四分円の弧（半径はマスの半分）をマスからマスへつないだレールの上を、小さな玉が流れていく。
// 弧はかならずマスの辺のまん中で次のマスへつながるので、レールは途切れずなめらか。
// 玉は、弧の中心（マスの角）を軸に回る腕の先に乗せて clockHandRotationEffect で回し、マスの形で切る。
// 同じ周期の回転は時計に合わせてそろって回るので、となりのマスへ玉が受け渡されて見える（4 マスごとに 1 つの玉が流れる）
// on: false で止める / chance: レールを入れる割合 / period: 腕が 1 周する秒数（玉は 1 マスを period/4 秒で通る）
// minLen・maxLen: レールが通るマスの数 / ball: 玉（輪）の半径
// second: 2 本目のレールを入れる割合 / periods: 腕が 1 周する秒数の候補（レールごとにちがう値を選ぶ。玉は 1 マスを 1/4 の秒数で通る）
// len・len2: 1 本目・2 本目のレールが通るマスの数 / balls: 腕 1 本に乗せる玉の並び（数が多いほど間隔がつまる。重さで選ぶ）
export const TRACK = {
  on: false, chance: 0.35, second: 0, // 円の上の点の連動（ORBIT）にしたので止めてある。 // 元の模様の雰囲気を残すため、ときどき短いレールを 1 本だけ（前は chance: 1, second: 0.8, len: [8, 14]）
  big: 0.4, // 2×2 マスにまたがる大きな弧を先に試す割合（大きな弧では玉が 3 倍速く走る）
  periods: [6, 8, 10, 12],
  len: [5, 9] as [number, number], len2: [6, 12] as [number, number],
  balls: [["ring", 2], ["ring,dot", 3], ["big,dot,dot", 2], ["pearl", 1], ["ring,ring,dot", 1.5], ["big", 1], ["pearl,ring", 1.5]] as W,
}
// 玉の見た目（r: 半径 / fill: true なら塗った点、false なら背景色で塗った輪）
export const BALL: Record<string, { r: number; fill: boolean }> = {
  ring: { r: 2.6, fill: false }, dot: { r: 1.6, fill: true }, big: { r: 3.4, fill: false }, pearl: { r: 2.2, fill: true },
}

function cornerOf(a: Side, b: Side): string {
  const v = a === "T" || a === "B" ? a : b
  const h = a === "L" || a === "R" ? a : b
  return v + h
}
function oppositeCorner(k: string): string {
  return OPPOSITE[k[0] as Side] + OPPOSITE[k[1] as Side]
}

type Side = "L" | "R" | "T" | "B"
type Pt = { x: number; y: number }
// レールのひと区切り（弧 1 本）。座標はマスの大きさを 1 にしたマス目の単位
// 小さな弧：1 マスの中で、半径 1/2。大きな弧：2×2 マスにまたがる半径 3/2（3 マスを通る。同じ時間で通るので、玉は 3 倍速い）
type Piece = { cells: { r: number; c: number }[]; C: Pt; R: number; a0: number; da: number; enter: Side; exit: Side; next: { r: number; c: number } }
const DIR: Record<Side, Pt> = { L: { x: -1, y: 0 }, R: { x: 1, y: 0 }, T: { x: 0, y: -1 }, B: { x: 0, y: 1 } }
const SIDE_STEP: Record<Side, [number, number]> = { L: [0, -1], R: [0, 1], T: [-1, 0], B: [1, 0] }
const OPPOSITE: Record<Side, Side> = { L: "R", R: "L", T: "B", B: "T" }

function makePiece(r: number, c: number, enter: Side, exit: Side, big: boolean): Piece {
  const M = { x: c + 0.5 + 0.5 * DIR[enter].x, y: r + 0.5 + 0.5 * DIR[enter].y } // 入口（辺のまん中）
  const R = big ? 1.5 : 0.5
  const C = { x: M.x + R * DIR[exit].x, y: M.y + R * DIR[exit].y } // 弧の中心
  const B = { x: C.x - R * DIR[enter].x, y: C.y - R * DIR[enter].y } // 出口
  const a0 = Math.atan2(M.y - C.y, M.x - C.x)
  let da = Math.atan2(B.y - C.y, B.x - C.x) - a0
  while (da > PI) da -= 2 * PI
  while (da <= -PI) da += 2 * PI
  // 弧が通るマス（弧の上の点をたどって集める）
  const cells: { r: number; c: number }[] = []
  for (let i = 1; i < 24; i++) {
    const a = a0 + (da * i) / 24
    const cc = Math.floor(C.x + R * Math.cos(a)), rr = Math.floor(C.y + R * Math.sin(a))
    if (!cells.some((q) => q.r === rr && q.c === cc)) cells.push({ r: rr, c: cc })
  }
  const last = cells[cells.length - 1]
  const [dr, dc] = SIDE_STEP[exit]
  return { cells, C, R, a0, da, enter, exit, next: { r: last.r + dr, c: last.c + dc } }
}

// 玉の出入り口から入って、出入り口へ抜ける道を探す。弧しか使わないので、どの区切りでも 90 度曲がる（横から入ったら上か下へ出る）
function findTrack(
  ROWS: number, COLS: number,
  inside: (r: number, c: number) => boolean, // レールを通せるマス
  fresh: (r: number, c: number) => boolean, // まだレールが通っていないマス（大きな弧はここだけ）
  edge: (r: number, c: number, side: Side) => boolean, // 玉の出入り口（side の向きへ抜けてそのマスに入ると、玉が消える）
  allow: (r: number, c: number, enter: Side, exit: Side) => boolean, // そのマスでその曲がり方をしてよいか（小さな弧）
  minLen: number, maxLen: number, rnd: () => number,
): Piece[] | null {
  const shuffle = <T,>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const starts: { r: number; c: number; enter: Side }[] = []
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!inside(r, c)) continue
      for (const sd of ["L", "R", "T", "B"] as Side[]) {
        const [dr, dc] = SIDE_STEP[sd]
        if (edge(r + dr, c + dc, sd)) starts.push({ r, c, enter: sd })
      }
    }
  const want = minLen + Math.floor(rnd() * (maxLen - minLen + 1))
  const size = (p: Piece[]) => p.reduce((n, q) => n + q.cells.length, 0)
  let best: Piece[] | null = null
  let budget = 4000
  const seen = new Set<string>()
  const path: Piece[] = []
  const go = (r: number, c: number, enter: Side): boolean => {
    if (--budget < 0) return true
    const sides: Side[] = enter === "L" || enter === "R" ? ["T", "B"] : ["L", "R"]
    // 大きな弧を先に試すこともある（TRACK.big の割合で）
    const smalls = shuffle(sides.map((x) => ({ exit: x, big: false })))
    const bigs = shuffle(sides.map((x) => ({ exit: x, big: true })))
    const opts = rnd() < TRACK.big ? bigs.concat(smalls) : smalls.concat(bigs)
    for (const o of opts) {
      const p = makePiece(r, c, enter, o.exit, o.big)
      const ok = o.big
        ? p.cells.every((q) => inside(q.r, q.c) && fresh(q.r, q.c) && !seen.has(q.r + "," + q.c)) && size(path) + p.cells.length <= maxLen
        : allow(r, c, enter, o.exit)
      if (!ok) continue
      for (const q of p.cells) seen.add(q.r + "," + q.c)
      path.push(p)
      const { r: nr, c: nc } = p.next
      const n = size(path)
      if (edge(nr, nc, o.exit)) {
        // 出入り口へ抜ける
        if (n >= minLen && (!best || Math.abs(n - want) < Math.abs(size(best) - want))) best = path.slice()
        if (best && size(best) === want) return true
      } else if (inside(nr, nc) && !seen.has(nr + "," + nc) && n < maxLen) {
        if (go(nr, nc, OPPOSITE[o.exit])) return true
      }
      path.pop()
      for (const q of p.cells) seen.delete(q.r + "," + q.c)
    }
    return false
  }
  for (const st of shuffle(starts)) {
    if (go(st.r, st.c, st.enter)) break
    if (budget < 0) break
  }
  return best
}

function addTrack(d: Drawing, path: Piece[], OX: number, OY: number, S: number, period: number, balls: string[]) {
  // 腕 1 本に玉を等しい間隔で並べる（玉 i は腕の角度 i/n 周ぶん後ろ）。どのマスでも同じ並びなので、同じ玉が次のマスへ渡っていく
  const ride = balls.map((b, i) => ({ da: (-2 * PI * i) / balls.length, r: BALL[b].r, fill: BALL[b].fill }))
  path.forEach((p, k) => {
    const C = { x: OX + p.C.x * S, y: OY + p.C.y * S }, R = p.R * S
    d.strokes.push(...arc(C.x, C.y, R, p.a0, p.da))
    // 玉：腕の角度は「上から時計回り」。k 番目の区切りは、1 周の k/4 のところで玉が入ってくるようにずらす
    const cw = p.da > 0
    const up = p.a0 + PI / 2
    const a0 = (cw ? up : -up) - (k * PI) / 2
    for (const q of p.cells) {
      const x = OX + q.c * S, y = OY + q.r * S
      d.grid.push({ t: "R", x, y, w: S, h: S })
      d.stars.push({
        x: x + S / 2, y: y + S / 2, size: S, fill: [], stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: true, chrome: false, still: true,
        rider: { cx: C.x - x, cy: C.y - y, r: R, a0, ccw: !cw, period, balls: ride },
      })
    }
  })
}

// ---- 連鎖するからくり（ピタゴラ装置のように、1 つの玉が仕掛けを順にたどる） ----
// 横 2 マスずつの仕掛けを 3〜5 つ、上下の段もつかってつなぐ。どの仕掛けも、入口側のマスは玉が転がる道、奥のマスに仕掛け（止まっているときは模様のタイルに見える）
//   loop: 輪の中をぐるっと回る / spinner: 星の先に玉が当たって、星が回る / jump: 四分円の坂を上って飛び、となりの仕掛けへ着地する
//   hill: 床の上の半円の山を越える / seesaw: 三角の支点にのった板を上り、板が反対へ傾いて転がり下りる
//   dominoes（いつも最後）: 玉が縦の板に当たって止まり、板が順に倒れて、最後の板が別の玉を枠の外へはじき出す
// 段のうつり方：side（となりへ転がる）/ drop（床の穴から下の段へ落ちる）/ spring（バネで上の段へ跳ね上がる）。上下にうつるときは、向きがそのままのことも、折り返すこともある
// 全部コマ送り（AnimatedFrames）。どの仕掛けも同じコマ数・同じ秒数なので、そろって進む
// on: false で止める / chance: 入れる割合 / frames: 1 周のコマ数（仕掛けが 4 つまでのとき、5 つのとき）/ speed: 転がる速さ（pt/秒）の範囲
// reset: 倒れた板が起き上がる秒数 / ball: 玉の半径 / blocks: 仕掛けの数 / vertical: 上下の段へうつるのを先に試す割合
// 円の上の点の連動（ORBIT）にしたので、からくりは止めてある
export const CHAIN = { on: false, chance: 1, frames: [80, 64], speed: [45, 62], reset: 1.4, ball: 2.5, blocks: [3, 5], vertical: 0.65 }

type ChainPt = { x: number; y: number }
type Trans = "side" | "drop" | "spring" | "end"
// row: 段 / c0: 左のマスの列 / dir: 玉が進む向き（1 は右へ）/ next: 次の仕掛けへのうつり方
type ChainBlock = { row: number; c0: number; dir: 1 | -1; kind: string; next: Trans }

// 仕掛けを置く道すじを探す。左右どちらかの枠から入り、最後は枠へ抜ける（最後の仕掛けの奥が枠）
function findChain(
  ROWS: number, COLS: number,
  ok: (r: number, c: number) => boolean, // 仕掛けを置けるマス
  outside: (r: number, c: number) => boolean, // 枠の外
  rnd: () => number,
): ChainBlock[] | null {
  const shuffle = <T,>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const [lo, hi] = CHAIN.blocks
  const want = lo + Math.floor(rnd() * (hi - lo + 1))
  type B = { row: number; F: number; dir: 1 | -1; next: Trans }
  const seen = new Set<string>()
  const path: B[] = []
  let budget = 3000
  let best: B[] | null = null
  const cellsOf = (b: { row: number; F: number; dir: number }) => [b.row + "," + b.F, b.row + "," + (b.F + b.dir)]
  const free = (row: number, F: number, dir: number) => ok(row, F) && ok(row, F + dir) && !seen.has(row + "," + F) && !seen.has(row + "," + (F + dir))
  const go = (row: number, F: number, dir: 1 | -1): boolean => {
    if (--budget < 0) return true
    const cur: B = { row, F, dir, next: "end" }
    for (const k of cellsOf(cur)) seen.add(k)
    path.push(cur)
    const L = F + dir
    const n = path.length
    const canEnd = outside(row, L + dir) && n >= lo
    if (canEnd && (!best || Math.abs(n - want) < Math.abs(best.length - want))) best = path.map((p) => ({ ...p }))
    if (best && best.length === want) return true
    if (n < hi) {
      const vert: { row: number; F: number; dir: 1 | -1; t: Trans }[] = shuffle([
        { row: row + 1, F: L, dir, t: "drop" as Trans },
        { row: row + 1, F: L, dir: -dir as 1 | -1, t: "drop" as Trans },
        { row: row - 1, F: L, dir, t: "spring" as Trans },
        { row: row - 1, F: L, dir: -dir as 1 | -1, t: "spring" as Trans },
      ])
      const side = [{ row, F: L + dir, dir, t: "side" as Trans }]
      const opts = rnd() < CHAIN.vertical ? vert.concat(side) : side.concat(vert)
      for (const o of opts) {
        if (!free(o.row, o.F, o.dir)) continue
        cur.next = o.t
        if (go(o.row, o.F, o.dir)) return true
      }
      cur.next = "end"
    }
    path.pop()
    for (const k of cellsOf(cur)) seen.delete(k)
    return false
  }
  const starts: { row: number; F: number; dir: 1 | -1 }[] = []
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (outside(r, c - 1) && ok(r, c) && ok(r, c + 1)) starts.push({ row: r, F: c, dir: 1 })
      if (outside(r, c + 1) && ok(r, c) && ok(r, c - 1)) starts.push({ row: r, F: c, dir: -1 })
    }
  for (const st of shuffle(starts)) {
    if (go(st.row, st.F, st.dir)) break
    if (budget < 0) break
  }
  if (!best) return null
  // 仕掛けを決める（最後はドミノ。坂は、となりへ転がるときだけ）
  const pool = shuffle(["loop", "spinner", "jump", "hill", "seesaw"])
  let pi = 0
  return (best as B[]).map((b, i, all) => {
    let kind = "dominoes"
    if (i < all.length - 1) {
      for (let tries = 0; tries < pool.length; tries++) {
        const k = pool[(pi + tries) % pool.length]
        if (k === "jump" && b.next !== "side") continue
        kind = k
        pi = (pi + tries + 1) % pool.length
        break
      }
    }
    return { row: b.row, c0: Math.min(b.F, b.F + b.dir), dir: b.dir, kind, next: i === all.length - 1 ? "end" : b.next }
  })
}

function addChain(d: Drawing, plan: ChainBlock[], OX: number, OY: number, S: number, rnd: () => number) {
  const w = 2 * S, h = S, br = CHAIN.ball
  const v = CHAIN.speed[0] + rnd() * (CHAIN.speed[1] - CHAIN.speed[0]) // 転がる速さも毎回すこし変える
  const g = 420 // 落ちるときの重さ（pt/秒²）
  const holeU = w - 0.3 * S // 穴・バネの位置（入口からの距離）
  const fyL = h - br - 0.6 // 床を転がる玉の中心の高さ（仕掛けの中で）
  // 仕掛けの中の座標（u: 入口からの距離、y: 上から）と、ウィジェットの座標の変換
  const geo = plan.map((b) => {
    const left = OX + b.c0 * S, top = OY + b.row * S
    return { left, top, X: (u: number) => (b.dir === 1 ? left + u : left + w - u), U: (x: number) => (b.dir === 1 ? x - left : left + w - x) }
  })
  type Seg = { t0: number; t1: number; at: (t: number) => ChainPt }
  const segs: Seg[] = []
  let t = 0
  const draws: ((u: number) => Cmd[])[] = []
  const stills: { fill: Cmd[]; stroke: Cmd[] }[] = []
  const resetRef = { t: Infinity } // 仕掛けが元に戻り始める時刻（あとで決まる）
  let parkedA: ChainPt | null = null, stopA = 0, endT = 0
  let dom: { k: number; xs: number[]; Hd: number; dw: number; t: number[]; fall: number; max: number[]; ballB: ChainPt; tB: number } | null = null
  let u0 = -3 * br // 玉が入ってくる位置（最初は枠の外から）
  plan.forEach((b, k) => {
    const G = geo[k]
    const A = (u: number, y: number): ChainPt => ({ x: G.X(u), y: G.top + y })
    let cu = u0 // 玉のいまの位置（床の上）
    const rollTo = (u: number) => {
      const a = cu, t0 = t, t1 = t + Math.abs(u - a) / v
      if (t1 > t0) segs.push({ t0, t1, at: (q) => A(a + (u - a) * ((q - t0) / (t1 - t0)), fyL) })
      t = t1
      cu = u
    }
    const still: { fill: Cmd[]; stroke: Cmd[] } = { fill: [], stroke: [] }
    let draw: (q: number) => Cmd[] = () => []
    const exitU = b.next === "side" ? w : b.next === "end" ? w + 3 * br : holeU
    const gx = b.next === "side" || b.next === "end" ? 0.75 * w : 0.58 * w // 仕掛けのまん中（穴の手前に収める）
    let jumped = false
    if (b.kind === "loop") {
      const cx = gx, cy = h / 2, R = h / 2, rin = R - br - 0.6
      still.stroke.push({ t: "C", cx, cy, r: R })
      rollTo(cx)
      const laps = rnd() < 0.35 ? 2 : 1 // ときどき 2 周
      const t0 = t, dur = ((2 * PI * rin) / v) * 1.15 * laps
      segs.push({
        t0, t1: t0 + dur, at: (q) => {
          const p = ((q - t0) / dur) * laps
          const sp = p + (0.35 * Math.sin(2 * PI * p)) / (2 * PI) // てっぺんでゆっくり
          const a = PI / 2 - 2 * PI * sp
          return A(cx + rin * Math.cos(a), cy + rin * Math.sin(a))
        },
      })
      t = t0 + dur
    } else if (b.kind === "spinner") {
      const cx = gx, cy = h * 0.46, R = h * 0.44
      rollTo(cx - br * 0.6)
      const shape = rnd() < 0.5 ? star8 : sparkle
      const turns = rnd() < 0.6 ? 1 : 2
      const hit = t, spin = 1.1 + 0.5 * turns
      // 玉が下の先を進む向きへ押すので、星は玉の進む向きと逆に回る（右へ進むなら左回り）。1/4 回転ごとに、もとの形に重なる
      draw = (q) => {
        const p = q < hit ? 0 : Math.min(1, (q - hit) / spin)
        return shape(cx, cy, R, -(PI / 2) * turns * (1 - Math.pow(1 - p, 3)))
      }
    } else if (b.kind === "jump") {
      const Rr = h * 0.9, th = ((42 + rnd() * 22) * PI) / 180
      const xa = w - Rr * Math.sin(th) - 2 // 坂の下（床に接するところ）
      const C = { x: xa, y: h - Rr }
      still.stroke.push({ t: "M", x: xa, y: h }, { t: "A", cx: C.x, cy: C.y, r: Rr, a0: PI / 2, da: -th })
      rollTo(xa)
      const rin = Rr - br - 0.6, t0 = t, dur = (rin * th) / v
      segs.push({ t0, t1: t0 + dur, at: (q) => { const a = PI / 2 - th * ((q - t0) / dur); return A(C.x + rin * Math.cos(a), C.y + rin * Math.sin(a)) } })
      t = t0 + dur
      const p0 = { x: C.x + rin * Math.cos(PI / 2 - th), y: C.y + rin * Math.sin(PI / 2 - th) }
      // となりの仕掛けの入口のマスに着地するように、重さを決める（となりは同じ段・同じ向きなので、u をそのままのばせる）
      const landU = w + w * (0.1 + rnd() * 0.12)
      const vx = v * Math.cos(th), vy = -v * Math.sin(th)
      const T = (landU - p0.x) / vx
      const gg = (2 * (fyL - p0.y - vy * T)) / (T * T)
      const f0 = t
      segs.push({ t0: f0, t1: f0 + T, at: (q) => { const s = q - f0; return A(p0.x + vx * s, p0.y + vy * s + 0.5 * gg * s * s) } })
      t = f0 + T
      u0 = landU - w
      jumped = true
    } else if (b.kind === "hill") {
      const R = h * (b.next === "side" || b.next === "end" ? 0.32 + rnd() * 0.16 : 0.3 + rnd() * 0.08), cx = gx
      still.fill.push({ t: "M", x: cx - R, y: h }, { t: "A", cx, cy: h, r: R, a0: PI, da: PI }, { t: "Z" })
      const rr = R + br + 0.6, dy = h - fyL
      const a0 = PI + Math.asin(dy / rr), a1 = 2 * PI - Math.asin(dy / rr)
      rollTo(Math.max(cu, cx + rr * Math.cos(a0)))
      const t0 = t, dur = ((rr * (a1 - a0)) / v) * 1.3
      segs.push({
        t0, t1: t0 + dur, at: (q) => {
          const p = (q - t0) / dur
          const a = a0 + (a1 - a0) * (p - (0.3 * Math.sin(2 * PI * p)) / (2 * PI)) // 上りでゆっくり、下りで速く
          return A(cx + rr * Math.cos(a), h + rr * Math.sin(a))
        },
      })
      t = t0 + dur
      cu = cx + rr * Math.cos(a1)
    } else if (b.kind === "seesaw") {
      const cx = gx, ht = h * 0.28, half = w * 0.23
      const tilt = Math.asin(Math.min(0.9, ht / half)) // 板の端が床に着く角度
      const pv = { x: cx, y: h - ht }
      still.fill.push({ t: "M", x: cx - ht * 0.7, y: h }, { t: "L", x: cx, y: h - ht }, { t: "L", x: cx + ht * 0.7, y: h }, { t: "Z" })
      // 板の角度 a：支点から sd 離れた板の点は pv + sd·(cos a, sin a)。a < 0 で入口側が下がる
      const tw = 1.6
      const nrm = (a: number) => ({ x: Math.sin(a), y: -Math.cos(a) })
      const P = (a: number, sd: number) => {
        const n = nrm(a), lift = tw + br + 0.3
        return A(pv.x + sd * Math.cos(a) + lift * n.x, pv.y + sd * Math.sin(a) + lift * n.y)
      }
      const plankAt = (a: number): Cmd[] => {
        const n = nrm(a)
        const p = (sd: number, o: number) => ({ x: pv.x + sd * Math.cos(a) + o * n.x, y: pv.y + sd * Math.sin(a) + o * n.y })
        const q = [p(-half, 0), p(half, 0), p(half, tw), p(-half, tw)]
        return [{ t: "M", ...q[0] }, { t: "L", ...q[1] }, { t: "L", ...q[2] }, { t: "L", ...q[3] }, { t: "Z" }]
      }
      const sA = -tilt, eA = tilt
      rollTo(Math.max(cu, pv.x - half * Math.cos(tilt)))
      const up0 = t, upDur = (half / v) * 1.5
      segs.push({ t0: up0, t1: up0 + upDur, at: (q) => { const p = (q - up0) / upDur; return P(sA, -half + half * (1 - (1 - p) * (1 - p))) } })
      t = up0 + upDur
      const tip0 = t, tipDur = 0.45
      segs.push({ t0: tip0, t1: tip0 + tipDur, at: (q) => { const p = (q - tip0) / tipDur; return P(sA + (eA - sA) * p * p, 0) } })
      t = tip0 + tipDur
      const dn0 = t, dnDur = (half / v) * 1.1
      segs.push({ t0: dn0, t1: dn0 + dnDur, at: (q) => { const p = (q - dn0) / dnDur; return P(eA, half * p * p) } })
      t = dn0 + dnDur
      cu = pv.x + half * Math.cos(tilt)
      draw = (q) => {
        let a = sA
        if (q >= tip0) a = sA + (eA - sA) * Math.min(1, ((q - tip0) / tipDur) ** 2)
        if (q >= resetRef.t) a = eA + (sA - eA) * Math.min(1, (1 - Math.cos(PI * Math.min(1, (q - resetRef.t) / CHAIN.reset))) / 2)
        return plankAt(a)
      }
    } else {
      // ドミノ（最後）。入口から少しあけて、板を 3〜5 枚（奥の玉が仕掛けの中に収まる枚数まで）
      const Hd = h * 0.55, dw = 2, gap = w * 0.09
      const first = Math.max(w * 0.3, cu + br + 0.35 * S)
      let n = 3 + Math.floor(rnd() * 3)
      const tipOf = (m: number) => first + (m - 1) * gap + dw + Hd * Math.sin((75 * PI) / 180)
      while (n > 2 && tipOf(n) + 2 * br + 1 > w) n--
      const xs = Array.from({ length: n }, (_, i) => first + i * gap)
      const max = xs.map((x, i) => (i < n - 1 ? Math.asin(Math.min(0.95, (xs[i + 1] - x - dw) / Hd)) : (75 * PI) / 180))
      rollTo(xs[0] - br - 0.8)
      parkedA = A(cu, fyL)
      stopA = t
      const fall = 0.45, ts = xs.map((_, i) => t + i * fall * 0.75)
      const lastTip = xs[n - 1] + dw + Hd * Math.sin(max[n - 1])
      const bu = lastTip + br + 0.4
      const tB = ts[n - 1] + fall
      const ballB = A(bu, fyL)
      dom = { k, xs, Hd, dw, t: ts, fall, max, ballB, tB }
      const t1 = tB + (exitU - bu) / v
      segs.push({ t0: tB, t1, at: (q) => A(bu + v * (q - tB), fyL) })
      endT = t1
      t = t1
      cu = exitU
    }
    // 次の仕掛けへ
    if (!jumped && b.kind !== "dominoes") {
      if (b.next === "side") {
        rollTo(w)
        u0 = 0
      } else {
        rollTo(holeU)
        const nb = geo[k + 1]
        const x = G.X(holeU)
        const yA = G.top + fyL
        const yB = nb.top + fyL
        u0 = nb.U(x)
        if (b.next === "drop") {
          // 床の穴から、まっすぐ下の段へ落ちる。穴の両わきに小さな点
          still.fill.push({ t: "C", cx: holeU - br - 1.8, cy: h - 1.3, r: 0.9 }, { t: "C", cx: holeU + br + 1.8, cy: h - 1.3, r: 0.9 })
          const T = Math.sqrt((2 * (yB - yA)) / g), f0 = t
          segs.push({ t0: f0, t1: f0 + T, at: (q) => ({ x, y: yA + 0.5 * g * (q - f0) ** 2 }) })
          t = f0 + T
        } else {
          // バネ：玉が乗ると少し沈み、ぐっと伸びて上の段へ跳ね上げる
          const sink = 0.25, f0 = t + sink
          const apex = yB - 0.45 * S
          const tu = Math.sqrt((2 * (yA - apex)) / g), td = Math.sqrt((2 * (yB - apex)) / g)
          const vy0 = g * tu
          segs.push({ t0: t, t1: f0, at: () => ({ x, y: yA + 1.2 }) })
          segs.push({ t0: f0, t1: f0 + tu + td, at: (q) => { const s = q - f0; return { x, y: yA - vy0 * s + 0.5 * g * s * s } } })
          t = f0 + tu + td
          const springAt = (q: number): Cmd[] => {
            // 3 枚の薄い板が重なったバネ。ふだんは床にぴったり、跳ねるときに上へ広がる
            let ext = 0
            if (q >= f0 - sink && q < f0) ext = -0.4
            else if (q >= f0) { const s = q - f0; ext = s < 0.12 ? s / 0.12 : Math.max(0, 1 - (s - 0.12) / 0.5) }
            const gapY = 1.3 + 3.2 * Math.max(0, ext)
            const out: Cmd[] = []
            for (let i = 0; i < 3; i++) out.push({ t: "R", x: holeU - 4, y: h - 1 - i * gapY - (ext < 0 ? 0 : 0), w: 8, h: 0.9 })
            return out
          }
          const prev = draw
          draw = (q) => prev(q).concat(springAt(q))
        }
      }
    }
    stills.push(still)
    draws.push(draw)
  })
  const resetT0 = endT + 0.1
  resetRef.t = resetT0
  const D = endT + CHAIN.reset + 0.6 // 1 周の秒数（最後に板が起き上がって、少し間をおく）
  const ballsAt = (q: number): ChainPt[] => {
    const out: ChainPt[] = []
    for (const sg of segs) if (q >= sg.t0 && q < sg.t1) out.push(sg.at(q))
    if (parkedA && q >= stopA && q < resetT0) out.push(parkedA) // 板に当たって止まった玉（板が起き上がるまで）
    if (dom && (q < dom.tB || q >= resetT0 + CHAIN.reset)) out.push(dom.ballB) // 奥に止めてある玉
    return out
  }
  const dominoAt = (q: number): Cmd[] => {
    if (!dom) return []
    const { xs, Hd, dw, t: ts, fall, max } = dom
    const back = q >= resetT0 ? Math.min(1, (q - resetT0) / CHAIN.reset) : 0
    const out: Cmd[] = []
    xs.forEach((x, i) => {
      let a = 0
      if (q >= ts[i]) { const p = Math.min(1, (q - ts[i]) / fall); a = max[i] * p * p } // だんだん速く倒れる
      if (back > 0) a = max[i] * (1 - (1 - Math.cos(PI * back)) / 2)
      const px = x + dw, py = h // 奥の下の角を軸に倒す
      const pts = [{ x, y: h }, { x: x + dw, y: h }, { x: x + dw, y: h - Hd }, { x, y: h - Hd }].map((p) => {
        const dx = p.x - px, dy = p.y - py
        return { x: px + dx * Math.cos(a) - dy * Math.sin(a), y: py + dx * Math.sin(a) + dy * Math.cos(a) }
      })
      out.push({ t: "M", ...pts[0] }, { t: "L", ...pts[1] }, { t: "L", ...pts[2] }, { t: "L", ...pts[3] }, { t: "Z" })
    })
    return out
  }
  // 仕掛けの中の座標（入口から u）を、箱の中の座標にする（左へ進む仕掛けは左右反転）
  const mirror = (cmds: Cmd[], dir: number): Cmd[] =>
    dir === 1 ? cmds : cmds.map((c) => {
      const X = (x: number) => w - x
      if (c.t === "M" || c.t === "L") return { ...c, x: X(c.x) }
      if (c.t === "C") return { ...c, cx: X(c.cx) }
      if (c.t === "A") return { ...c, cx: X(c.cx), a0: PI - c.a0, da: -c.da }
      if (c.t === "Q") return { ...c, x: X(c.x), cx: X(c.cx) }
      if (c.t === "R") return { ...c, x: w - c.x - c.w }
      return c
    })
  const N = plan.length <= 4 ? CHAIN.frames[0] : CHAIN.frames[1]
  plan.forEach((b, k) => {
    const G = geo[k]
    const frames: Cmd[][] = []
    for (let i = 0; i < N; i++) {
      const q = (i / N) * D
      const f = mirror(draws[k](q).concat(dom && dom.k === k ? dominoAt(q) : []), b.dir)
      for (const p of ballsAt(q)) {
        const x = p.x - G.left, y = p.y - G.top
        if (x > -br && x < w + br && y > -br && y < h + br) f.push({ t: "C", cx: x, cy: y, r: br })
      }
      frames.push(f)
    }
    // 実機では AnimatedFrames のコマが後ろから順に再生される。思った向きに動くよう、並びを逆にして渡す
    frames.reverse()
    d.stars.push({
      x: G.left + w / 2, y: G.top + h / 2, size: w, w, h, fill: mirror(stills[k].fill, b.dir), stroke: mirror(stills[k].stroke, b.dir), strokeWidth: d.lineWidth,
      color: "ink", spin: 1, period: 0, clip: true, chrome: false, frames, frameDuration: D,
    })
  })
}

// ---- キャッチボール（からくり） ----
// 横 2 マスの中で、小さな玉（輪）が行ったり来たりする。片側は両端に玉のある弦（トランポリン）、もう片側は支点のある腕（シーソー）
// 弦に落ちた玉は、弦をたわませて跳ね返る。腕は玉を受けて少し沈み、ひと呼吸おいてから、はじいて投げ返す
export const CATCH_MAX = 1
export const CATCH_FRAMES = 64
// 1 往復の秒数（この範囲でばらす）
export const CATCH_SECONDS = [5.5, 7]

function addCatch(d: Drawing, x: number, y: number, w: number, h: number, rnd: () => number) {
  d.catches++
  const dir = rnd() < 0.5 ? 1 : -1 // 1: 弦が左・腕が右、-1: その逆
  const lx = (u: number) => (dir === 1 ? u : w - u) // 左端からの距離 u を、向きに合わせたマスの中の x にする
  const br = Math.max(2.1, h * 0.055) // 玉（輪）の半径
  const bead = BEAD.r
  // 弦
  const a0 = w * 0.07, a1 = w * 0.37, sy = h * 0.8, sc = (a0 + a1) / 2
  const sag = h * 0.16
  // 腕（支点と長さ、ふだんの角度は左上へ少し上向き）
  const px = w * 0.9, py = h * 0.76, La = w * 0.27
  const th0 = (8 * PI) / 180
  const tip = (th: number, f = 0.86) => ({ u: px - La * f * Math.cos(th), v: py - La * f * Math.sin(th) })
  const onArm = (th: number) => {
    const t = tip(th)
    // 腕の上に乗せる（腕に垂直な向きに玉の半径だけ持ち上げる）
    return { u: t.u - (br + 0.6) * Math.sin(th), v: t.v - (br + 0.6) * Math.cos(th) }
  }
  const onString = (s: number) => ({ u: sc, v: sy + s - br - 0.6 })
  const top = br + 2 // 玉が届くいちばん上
  // 1 コマの形
  const frame = (ball: { u: number; v: number }, s: number, th: number) => {
    const end = { u: px - La * Math.cos(th), v: py - La * Math.sin(th) }
    const strokes: Cmd[] = [
      { t: "M", x: lx(a0), y: sy }, { t: "Q", cx: lx(sc), cy: sy + 2 * s, x: lx(a1), y: sy },
      { t: "M", x: lx(px), y: py }, { t: "L", x: lx(end.u), y: end.v },
      { t: "C", cx: lx(ball.u), cy: ball.v, r: br },
    ]
    return strokes
  }
  const flight = (A: { u: number; v: number }, B: { u: number; v: number }, t: number) => {
    const H = Math.min(A.v, B.v) - top
    return { u: A.u + (B.u - A.u) * t, v: A.v + (B.v - A.v) * t - 4 * H * t * (1 - t) }
  }
  const N = CATCH_FRAMES
  const fly1 = 17, dip = 8, hold = 10, flick = 4, fly2 = 15
  const land = N - fly1 - dip - hold - flick - fly2 // 弦に落ちてたわみ、跳ね返すまで
  const out: Cmd[][] = []
  const deg = (a: number) => (a * PI) / 180
  // 弦は跳ね返したあとも少しふるえる
  const ring = (k: number) => sag * 0.35 * Math.cos(k * 1.6) * Math.exp(-k * 0.45) * -1
  // 1. 弦から腕へ
  for (let k = 0; k < fly1; k++) out.push(frame(flight(onString(0), onArm(th0), (k + 1) / fly1), k < 8 ? ring(k) : 0, th0))
  // 2. 腕で受けて沈み、戻る
  for (let k = 0; k < dip; k++) {
    const th = th0 - deg(14) * Math.sin((PI * (k + 1)) / (dip + 1)) * Math.exp(-k * 0.12)
    out.push(frame(onArm(th), 0, th))
  }
  // 3. ひと呼吸
  for (let k = 0; k < hold; k++) out.push(frame(onArm(th0), 0, th0))
  // 4. はじく（すばやく上へ）
  const thF = th0 + deg(30)
  for (let k = 0; k < flick; k++) {
    const t = (k + 1) / flick
    const th = th0 + (thF - th0) * (1 - (1 - t) * (1 - t))
    out.push(frame(onArm(th), 0, th))
  }
  // 5. 腕から弦へ（腕は行きすぎて戻り、少し揺れて止まる）
  const from = onArm(thF)
  for (let k = 0; k < fly2; k++) {
    const th = th0 + (thF - th0) * Math.cos(k * 0.9) * Math.exp(-k * 0.55)
    out.push(frame(flight(from, onString(0), (k + 1) / fly2), 0, th))
  }
  // 6. 弦がたわんで、跳ね返す
  for (let k = 0; k < land; k++) {
    const s = sag * Math.sin((PI * (k + 1)) / (land + 1))
    out.push(frame(onString(s), s, th0))
  }
  // 実機では AnimatedFrames のコマが後ろから順に再生される（流れ星と同じ）。思った向きに動くよう、並びを逆にして渡す
  out.reverse()
  // 弦の両端の玉と、腕の支点は動かないので、ふつうの形として描く
  const still: Cmd[] = [
    { t: "C", cx: lx(a0), cy: sy, r: bead }, { t: "C", cx: lx(a1), cy: sy, r: bead },
    { t: "C", cx: lx(px), cy: py, r: bead * 1.5 },
  ]
  d.stars.push({
    x: x + w / 2, y: y + h / 2, size: w, w, h, fill: still, stroke: [], strokeWidth: d.lineWidth, color: "ink", spin: 1, period: 0, clip: true, chrome: false,
    frames: out.map(() => []), frameStrokes: out, frameDuration: CATCH_SECONDS[0] + rnd() * (CATCH_SECONDS[1] - CATCH_SECONDS[0]),
  })
}

// ---- またたく星くず（空いているマスに、十字のきらめきがふわっと明るくなったり消えたりする） ----
// 1 周のコマごとの濃さ。半分はじっと暗いまま、残りでゆっくり明るくなって消える
const TWINKLE = [
  0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22,
  0.26, 0.36, 0.5, 0.68, 0.86, 1, 0.86, 0.68, 0.5, 0.36, 0.26, 0.22,
]
// 1 周の秒数（星くずごとに、この範囲でばらす）
export const TWINKLE_SECONDS = [9, 15]
// 星くずの大きさ（十字の腕の長さの範囲）と、腕の太さ
export const DUST = { size: [3.4, 5.6], width: 0.42 }

function addStardust(d: Drawing, x: number, y: number, w: number, h: number, rot: number, ang: number) {
  // rot と ang（このマスの乱数）から、入れるかどうか・場所・速さを決める
  const u = ang / (PI / 4) // 0〜1
  const cap = Math.round(SPACE.stardust * skyNow.dust)
  if (d.stardust >= cap || (u > 0.45 && !SPACE.dustAlways)) return
  // 天気で星くずを減らすときは、空きマスのうち一部だけに入れる。増やすときは、1 マスに 2 つ入れる
  if (skyNow.dust < 1 && ((u * 13.7 + rot * 0.29) % 1) > skyNow.dust) return
  const n = (rot === 0 && !SPACE.dustAlways) || skyNow.dust >= 1.3 ? 2 : 1 // どの空きマスにも入れるときは 1 つずつ（上限で足りなくならないように）
  for (let i = 0; i < n && d.stardust < cap; i++) {
    const fx = (u * 7.3 + i * 0.37 + rot * 0.21) % 1, fy = (u * 3.1 + i * 0.61 + rot * 0.13) % 1
    // 枠の内側に見えている部分（端のマスは枠で切れる）の中に置く。見える部分が狭すぎたら入れない
    const m = 6 + 5
    const vx0 = Math.max(x, m), vx1 = Math.min(x + w, d.width - m)
    const vy0 = Math.max(y, m), vy1 = Math.min(y + h, d.height - m)
    if (vx1 - vx0 < 14 || vy1 - vy0 < 14) return
    const vw = vx1 - vx0, vh = vy1 - vy0
    const px = vx0 + vw * (0.18 + 0.64 * fx), py = vy0 + vh * (0.18 + 0.64 * fy)
    const size = DUST.size[0] + ((u * 13 + i) % 1) * (DUST.size[1] - DUST.size[0])
    const box = 16
    const shift = Math.floor(((u * 29 + i * 5 + rot) % 1) * TWINKLE.length)
    const frameOpacity = TWINKLE.map((_, k) => TWINKLE[(k + shift) % TWINKLE.length])
    const dot: Cmd[] = hairCross(box / 2, box / 2, size, DUST.width)
    d.stars.push({
      x: px, y: py, size: box, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: false, chrome: false,
      frames: TWINKLE.map(() => dot), frameOpacity, frameDuration: TWINKLE_SECONDS[0] + ((u * 17 + i * 3) % 1) * (TWINKLE_SECONDS[1] - TWINKLE_SECONDS[0]),
    })
    d.stardust++
  }
}

// ---- 時間差の波 ----
// 大きな輪（なければ枠のまん中）からの距離で、光り始めるコマをずらす（近いほど早く光る）
function waveDelay(d: Drawing, px: number, py: number, spread: number, n: number): number {
  const o = d.origin
  return Math.round((Math.hypot(px - o.x, py - o.y) / o.far) * spread * n)
}

// 思った順に並べたコマを、実機の再生の向き（後ろから）に合わせて逆にする（流れ星と同じ）
function forDevice<T>(list: T[]): T[] {
  return list.slice().reverse()
}

function addWave(
  d: Drawing, OX: number, OY: number, S: number, COLS: number, ROWS: number,
  P: { x: number; y: number; w: number; h: number; n: number }, big: { r: number; c: number } | null,
) {
  // ひし形をひとつずつ AnimatedFrames にすると部品が 1000 を超えてウィジェットが表示されなくなる（2026-12-05 実機）。
  // そこで、全部のひし形をひとつのコマ送りにまとめ、コマごとに同じ濃さのひし形を 1 つの形にまとめて描く
  const n = WAVE.frames, r = WAVE.r
  const diamond = (cx: number, cy: number, k: number): Cmd[] => [
    { t: "M", x: cx, y: cy - r * 1.5 * k }, { t: "L", x: cx + r * k, y: cy }, { t: "L", x: cx, y: cy + r * 1.5 * k }, { t: "L", x: cx - r * k, y: cy }, { t: "Z" },
  ]
  const edge = P.n + 2 // 枠の角のへこみや、枠の線の上には置かない
  const points: { x: number; y: number; delay: number }[] = []
  for (let rr = 0; rr <= ROWS; rr++) {
    for (let cc = 0; cc <= COLS; cc++) {
      if (big && rr === big.r + 1 && cc === big.c + 1) continue // 大きな輪のまん中（月）には置かない
      const px = OX + cc * S, py = OY + rr * S
      if (px < P.x + 3 || px > P.x + P.w - 3 || py < P.y + 3 || py > P.y + P.h - 3) continue
      const nearCorner = (px < P.x + edge || px > P.x + P.w - edge) && (py < P.y + edge || py > P.y + P.h - edge)
      if (nearCorner) continue
      points.push({ x: px, y: py, delay: waveDelay(d, px, py, WAVE.spread, n) })
    }
  }
  if (!points.length) return
  const layers: { cmds: Cmd[]; opacity: number }[][] = []
  for (let k = 0; k < n; k++) {
    const byLevel = new Map<number, Cmd[]>()
    for (const p of points) {
      const i = (k - p.delay + n) % n
      const v = i < WAVE_PULSE.length ? Math.max(WAVE.rest, WAVE_PULSE[i]) : WAVE.rest
      if (!byLevel.has(v)) byLevel.set(v, [])
      byLevel.get(v)!.push(...diamond(p.x, p.y, 0.8 + 0.35 * v))
    }
    layers.push([...byLevel.entries()].map(([opacity, cmds]) => ({ cmds, opacity })))
  }
  // 箱はウィジェット全体（左上が 0,0 なので、座標はそのまま使える）
  d.stars.push({
    x: d.width / 2, y: d.height / 2, size: d.width, w: d.width, h: d.height, fill: [], stroke: [], strokeWidth: 0, color: "ink", spin: 1, period: 0, clip: false, chrome: false,
    frames: layers.map(() => []), frameLayers: forDevice(layers), frameDuration: WAVE.seconds,
  })
}
