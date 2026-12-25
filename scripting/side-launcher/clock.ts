// 天文時計。計算（日の出・日の入り、月の満ち欠け）と図形だけで、描くのは launcher.tsx
// 角度は、画面の内側（今）が 0 度、上（過去）がマイナス、下（未来）がプラス。1 時間 = 15 度

import type { Cmd } from "./art"

const G: any = globalThis
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const rad = (deg: number) => (deg * Math.PI) / 180
const sin = (deg: number) => Math.sin(rad(deg))
const cos = (deg: number) => Math.cos(rad(deg))
const turn = (deg: number) => ((deg % 360) + 360) % 360

// ---- 設定と場所 ----

const ON_KEY = "side_launcher_clock"
export const loadClock = (): boolean => G.Storage.get(ON_KEY) !== false
export const saveClock = (on: boolean) => G.Storage.set(ON_KEY, on)

export type Place = { lat: number; lon: number }
const PLACE_KEY = "side_launcher_place"

// 天気で読んだ場所を、日の出の計算用に残す。約 10km までに丸めて、この iPhone の中だけに置く
export function savePlace(here: any) {
  const lat = Number(here?.latitude), lon = Number(here?.longitude)
  if (!isFinite(lat) || !isFinite(lon)) return
  G.Storage.set(PLACE_KEY, { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 })
}
export function loadPlace(): Place | null {
  const p = G.Storage.get(PLACE_KEY)
  return typeof p?.lat === "number" && typeof p?.lon === "number" ? p : null
}

// ---- 太陽と月 ----

const J2000 = Date.UTC(2000, 0, 1, 12)

export type SunEvent = { at: number; rise: boolean }

// now の前後 1 日の日の出と日の入り（誤差は 1、2 分）。白夜や極夜の日は入らない
export function sunEvents(now: number, place: Place): SunEvent[] {
  const out: SunEvent[] = []
  const day = Math.round((now - J2000) / DAY + place.lon / 360)
  for (let n = day - 1; n <= day + 1; n++) {
    const noon = n - place.lon / 360
    const M = turn(357.5291 + 0.98560028 * noon)
    const L = turn(M + 1.9148 * sin(M) + 0.02 * sin(2 * M) + 0.0003 * sin(3 * M) + 282.9372)
    const transit = noon + 0.0053 * sin(M) - 0.0069 * sin(2 * L)
    const sd = sin(L) * sin(23.4397)
    const cd = Math.sqrt(1 - sd * sd)
    const w = (sin(-0.833) - sin(place.lat) * sd) / (cos(place.lat) * cd)
    if (Math.abs(w) > 1) continue
    const half = Math.acos(w) / (2 * Math.PI)
    out.push({ at: J2000 + (transit - half) * DAY, rise: true }, { at: J2000 + (transit + half) * DAY, rise: false })
  }
  return out.sort((a, b) => a.at - b.at)
}

// 月が太陽からどれだけ離れているか（度）。0 = 新月、90 = 上弦、180 = 満月、270 = 下弦
export function moonPhase(now: number): number {
  const d = (now - J2000) / DAY
  const D = 297.8502 + 12.19074912 * d
  const M = 357.5291 + 0.98560028 * d
  const m = 134.9634 + 13.06499295 * d
  return turn(D + 6.289 * sin(m) - 2.1 * sin(M) + 1.274 * sin(2 * D - m) + 0.658 * sin(2 * D) + 0.214 * sin(2 * m) + 0.11 * sin(D))
}

// 電池の残り（0〜1）。読めなければ null
export function battery(Device: any): number | null {
  const v = Device?.batteryLevel
  return typeof v === "number" && v >= 0 && v <= 1 ? v : null
}

// ---- 図形 ----

export const CLOCK = 672 // 時計を描く正方形の大きさ
export const REACH = 322 // 中心から「今」の出っ張りの端まで
export const COMET = 254 // 秒の光が回る半径
const c = CLOCK / 2
const LIMIT = 112 // 描く範囲（度）。この先は画面の外

// 段のついた輪郭。[ここから, ここまで, 半径]
type Step = [number, number, number]
const OUTER: Step[] = [
  [-118, -84, 294], [-81, -54, 323], [-51, -40, 302], [-38, -26, 310], [-24, -9, 298],
  [-6, 6, REACH], [9, 26, 298], [28, 38, 306], [41, 65, 321], [68, 118, 296],
]
const INNER: Step[] = [[-118, -62, 262], [-60, -42, 270], [-40, 18, 262], [20, 40, 270], [42, 118, 262]]
const innerAt = (a: number) => INNER.find(([from, to]) => a >= from - 1 && a <= to + 1)?.[2] ?? 262

// side = 1 は右へ、-1 は左へ開く。左右を入れ替えても、上が過去で下が未来
function pen(side: number) {
  const at = (a: number, r: number) => ({ x: c + side * r * cos(a), y: c + r * sin(a) })
  const arc = (a: number, b: number, r: number): Cmd =>
    ({ t: "A", cx: c, cy: c, r, a0: rad(side > 0 ? a : 180 - a), da: rad(side * (b - a)) })
  const line = (a: number, r0: number, r1: number, a1 = a): Cmd[] => [{ t: "M", ...at(a, r0) }, { t: "L", ...at(a1, r1) }]
  const curve = (a: number, b: number, r: number): Cmd[] => [{ t: "M", ...at(a, r) }, arc(a, b, r)]
  const block = (a: number, b: number, r0: number, r1: number): Cmd[] =>
    [{ t: "M", ...at(a, r0) }, arc(a, b, r0), { t: "L", ...at(b, r1) }, arc(b, a, r1), { t: "Z" }]
  const walk = (steps: Step[], back = false): Cmd[] =>
    (back ? [...steps].reverse() : steps).flatMap(([from, to, r]) => {
      const [a, b] = back ? [to, from] : [from, to]
      return [{ t: "L", ...at(a, r) } as Cmd, arc(a, b, r)]
    })
  return { at, line, curve, block, walk }
}
const open = (cmds: Cmd[]): Cmd[] => [{ ...cmds[0], t: "M" } as Cmd, ...cmds.slice(1)]

const MOON_AT = -61.5
const MOON_R = 12
const CELLS = 20 // 電池の目盛りの数

export type Body = {
  shape: Cmd[]; outer: Cmd[]; inner: Cmd[]
  fine: Cmd[]; dim: Cmd[]; lit: Cmd[]; needle: Cmd[]; track: Cmd[]
}

// 止まっている部分
export function clockBody(side: number): Body {
  const { at, line, curve, block, walk } = pen(side)
  const outer = open(walk(OUTER)), inner = open(walk(INNER, true))
  const fine = [...curve(-79, -68, 304), ...curve(46, 63.5, 317), ...curve(-50, -29, 329), ...curve(31, 38, 329)]
  for (let i = 0; i < 9; i++) fine.push(...line(-78.5 + i * 1.25, 296, 300))
  for (let i = 0; i < 8; i++) fine.push(...line(-22.5 + i * 1.5, 289, 294, -21.7 + i * 1.5))
  const lit = [
    ...block(-47, -43.5, 326.5, 331.5), ...block(-41.5, -40.5, 326.5, 331.5), ...block(33, 35, 326.5, 331.5),
    ...block(-45.4, -44.6, 290, 297), ...block(-41.4, -40.8, 290, 297),
    ...block(29.5, 30.3, 298, 302), ...block(31.1, 31.9, 298, 302), ...block(32.7, 33.5, 298, 302),
  ]
  const dim = [
    ...block(-46.5, -45.9, 290, 297), ...block(-44.3, -43, 290, 297), ...block(-42.4, -41.9, 290, 297),
    ...block(34.3, 35.1, 298, 302), ...block(35.9, 36.7, 298, 302),
  ]
  const tip = (x: number, y: number) => ({ x: c + side * x, y: c + y })
  return {
    shape: [...outer, ...walk(INNER, true), { t: "Z" }],
    outer, inner, fine, lit, dim,
    needle: [{ t: "M", ...tip(264, 0) }, { t: "L", ...tip(285, -4) }, { t: "L", ...tip(318, 0) }, { t: "L", ...tip(285, 4) }, { t: "Z" }],
    track: curve(-104, 104, COMET),
  }
}

export type Label = { text: string; x: number; y: number; turn: number; small?: boolean }
export type Face = {
  hours: Cmd[]; quarters: Cmd[]; night: Cmd[]
  rim: Cmd[]; half: Cmd[] // 日の出・日の入りの印
  moon: { x: number; y: number; r: number; lit: Cmd[]; seas: Cmd[] }
  age: { track: Cmd[]; on: Cmd[] }
  cells: { on: Cmd[]; off: Cmd[] }
  labels: Label[]
  gauge: Label | null // 電池の数字
  next: { name: string; time: string } | null // 次の日の出か日の入り
  week: string; day: string; month: string
}

const WEEK = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]

// 時刻で変わる部分。1 分ごとに作り直す
export function clockFace(side: number, now: number, place: Place | null, level: number | null): Face {
  const { at, line, block } = pen(side)
  const angle = (t: number) => ((t - now) / HOUR) * 15
  const put = (text: string, a: number, r: number, spin = 0): Label => {
    const p = at(a, r)
    return { text, x: p.x - c, y: p.y - c, turn: side * a + spin }
  }
  const labels: Label[] = []

  const hours: Cmd[] = [], quarters: Cmd[] = []
  const d = new Date(now)
  const start = new Date(now).setMinutes(Math.floor(d.getMinutes() / 15) * 15, 0, 0)
  const numbers: number[] = []
  for (let q = -31; q <= 31; q++) {
    const t = start + (q * HOUR) / 4
    const a = angle(t)
    if (Math.abs(a) > LIMIT) continue
    const base = innerAt(a)
    const on = new Date(t)
    if (on.getMinutes()) {
      quarters.push(...line(a, base + 2, base + 6))
      continue
    }
    hours.push(...line(a, base + 2, base + 11))
    if (on.getHours() % 3 === 0 && Math.abs(a) > 8) {
      labels.push(put(String(on.getHours()), a, base + 18.5))
      numbers.push(a)
    }
  }

  // 太陽
  const events = place ? sunEvents(now, place) : []
  const night: Cmd[] = [], rim: Cmd[] = [], half: Cmd[] = []
  if (events.length) {
    for (let a = -LIMIT; a <= LIMIT; a += 1.35) {
      const t = now + (a / 15) * HOUR
      const last = events.filter((e) => e.at <= t).pop()
      const dark = last ? !last.rise : events[0].rise
      const near = numbers.some((n) => Math.abs(n - a) < 4) || Math.abs(a) < 7
      if (dark && !near) night.push(...line(a, innerAt(a) + 14, innerAt(a) + 22, a + 1.4))
    }
    for (const e of events) {
      const a = angle(e.at)
      if (Math.abs(a) > LIMIT) continue
      const p = at(a, 279)
      rim.push({ t: "C", cx: p.x, cy: p.y, r: 5.5 })
      // 昼の側を明るくする
      const from = side > 0 ? a : 180 - a
      const way = (e.rise ? 1 : -1) * side
      half.push(
        { t: "M", x: p.x - 5.5 * cos(from), y: p.y - 5.5 * sin(from) },
        { t: "A", cx: p.x, cy: p.y, r: 5.5, a0: rad(from + 180), da: rad(-180 * way) }, { t: "Z" },
      )
    }
  }
  const coming = events.find((e) => e.at > now)
  const clock = (t: number) => {
    const x = new Date(Math.round(t / 60000) * 60000)
    return `${x.getHours()}:${String(x.getMinutes()).padStart(2, "0")}`
  }

  // 月。明るい側の縁の半円と、欠け際のだ円の半分をつなぐ
  const phase = moonPhase(now)
  const m = at(MOON_AT, 305)
  const r = MOON_R - 0.5
  const flip = (phase < 180 ? 1 : -1) * (place && place.lat < 0 ? -1 : 1) // 南半球では左右が逆に見える
  const lit: Cmd[] = []
  for (let i = 0; i <= 24; i++) {
    const a = -90 + i * 7.5
    lit.push({ t: i ? "L" : "M", x: m.x + flip * r * cos(a), y: m.y + r * sin(a) })
  }
  for (let i = 1; i <= 24; i++) {
    const a = 90 - i * 7.5
    lit.push({ t: "L", x: m.x + flip * r * cos(a) * cos(phase), y: m.y + r * sin(a) })
  }
  lit.push({ t: "Z" })
  const shade = Math.min(phase, 360 - phase) // 満月に近いときだけ、海の模様を重ねる
  const seas: Cmd[] = shade > 100
    ? [[-3.5, -3, 3], [3, 1.5, 3.6], [-2, 5.5, 2], [4.5, -5.5, 1.6]]
      .filter(([x]) => shade > 150 || x * flip > 0)
      .map(([x, y, q]) => ({ t: "C", cx: m.x + x, cy: m.y + y, r: q }))
    : []

  // 電池。上から減っていく
  let gauge: Label | null = null
  const on: Cmd[] = [], off: Cmd[] = []
  if (level !== null) {
    const full = Math.max(1, Math.round(level * CELLS))
    for (let i = 0; i < CELLS; i++) (i < full ? on : off).push(...block(62.4 - i * 0.88, 63 - i * 0.88, 302, 313))
    gauge = { ...put(String(Math.round(level * 100)), 43.4, 307.5, -90 * side), small: true }
  }

  return {
    hours, quarters, night, rim, half, labels, gauge,
    moon: { x: m.x, y: m.y, r: MOON_R, lit, seas },
    age: { track: block(-79, -68, 311, 315), on: block(-79, -79 + Math.max(0.3, (11 * phase) / 360), 311, 315) },
    cells: { on, off },
    next: coming ? { name: coming.rise ? "SUNRISE" : "SUNSET", time: clock(coming.at) } : null,
    week: WEEK[d.getDay()], day: String(d.getDate()), month: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
  }
}

// 秒の光。先頭が 0 度で、尾が後ろに伸びる。明るい方から順に
export const TAIL: Cmd[][] = Array.from({ length: 6 }, (_, i) => {
  const from = -(i + 1) * 6
  return [{ t: "M", x: c + COMET * cos(from), y: c + COMET * sin(from) }, { t: "A", cx: c, cy: c, r: COMET, a0: rad(from), da: rad(6) }] as Cmd[]
})
export const HEAD: Cmd[] = [{ t: "C", cx: c + COMET, cy: c, r: 2.4 }]
export const HALO: Cmd[] = [{ t: "C", cx: c + COMET, cy: c, r: 5.5 }]

// ---- 日付の札 ----

export const TAG = { width: 94, height: 51, x: 269, y: -171.5 } // 大きさと、時計の中心から札の中心まで
export type TagArt = { card: Cmd[]; strip: Cmd[]; bars: Cmd[]; lead: Cmd[]; knot: Cmd[] }

// lead は時計の座標、ほかは札の左上を (0, 0) とした座標。side = -1 のときは形だけ左右を逆にする
export function tagArt(side: number): TagArt {
  const W = TAG.width
  const X = (x: number) => (side > 0 ? x : W - x)
  const poly = (pts: number[][]): Cmd[] => [...pts.map(([x, y], i) => ({ t: i ? "L" : "M", x: X(x), y }) as Cmd), { t: "Z" }]
  const bars: Cmd[] = []
  for (let i = 0; i < 13; i++) {
    const x = 8 + i * 2.7, w = [1.6, 0.6, 1][i % 3]
    bars.push({ t: "M", x, y: 5 }, { t: "L", x: x + w, y: 5 }, { t: "L", x: x + w, y: 9 }, { t: "L", x, y: 9 }, { t: "Z" })
  }
  const p = pen(side).at(-36, 262)
  const edge = c + side * (TAG.x - W / 2), mid = c + TAG.y - TAG.height / 2 + 22
  return {
    card: poly([[0, 0], [W - 8, 0], [W, 8], [W, 36], [0, 36]]),
    strip: poly([[8, 39], [W, 39], [W, 51], [14, 51]]),
    bars,
    lead: [{ t: "M", ...p }, { t: "L", x: edge - side * 8, y: mid }, { t: "L", x: edge, y: mid }],
    knot: [{ t: "C", cx: p.x, cy: p.y, r: 2.2 }],
  }
}
