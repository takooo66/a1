// 真ん中を長押しして、奥へ引き、ダイヤルの輪に沿って上か下へ曲げるか、そのまま奥へ突き抜けるか、真ん中へ戻すコマンド。点の場所と、順番の判定（計算だけ）

import type { Art, Cmd } from "./art"

export type Spot = { x: number; y: number }
export type NodeName = "hub" | "bend" | "top" | "bottom" | "far"
export type Command = { id: "plan" | "weather" | "pay" | "usual"; name: string; path: NodeName[] }

export const TRACK = 145 // 指でなぞる輪の半径。ダイヤルの外の輪と同じ
export const UP = -56 // 輪の上での、行き先の角度（奥が 0 度）
export const DOWN = 60
export const HOLD = 380 // 長押しとみなすまで（ミリ秒）
export const CHARGE = 110 // 長押しの途中の印を出し始めるまで
export const LINGER = 4000 // 長押しだけで指を離したとき、なぞるのを待つ時間
const HIT = 40 // 指がここまで近づいたら、点を通ったとみなす
const FAR = 262 // 突き抜ける先の点。曲げるときに勢いで行き過ぎても、届かない遠さにする
const FAR_HIT = 52
export const THROUGH = FAR - FAR_HIT // 奥へここまで引いたら、突き抜けたとみなす

// 角度 a・半径 r の場所。way = 画面の内側の向き（左から出しているとき 1、右のとき -1。左右が逆になる）
export function spot(a: number, r: number, way: number): Spot {
  const t = (a * Math.PI) / 180
  return { x: r * Math.cos(t) * way, y: r * Math.sin(t) }
}

const ANGLES: Record<NodeName, number> = { hub: 0, bend: 0, top: UP, bottom: DOWN, far: 0 }
export const nodeAt = (name: NodeName, way: number): Spot => spot(ANGLES[name], name === "hub" ? 0 : name === "far" ? FAR : TRACK, way)

export const COMMANDS: Command[] = [
  { id: "plan", name: "予定", path: ["hub", "bend", "top"] },
  { id: "weather", name: "天気", path: ["hub", "bend", "bottom"] },
  { id: "pay", name: "PayPay", path: ["hub", "bend", "far"] },
  { id: "usual", name: "Daily", path: ["hub", "bend", "hub"] },
]

// 曲げずに、奥へ突き抜けようとしているか
export const isStraight = (p: Spot, way: number): boolean => {
  const x = p.x * way, y = Math.abs(p.y)
  return x > TRACK + 10 && (y < x * 0.17 || (x > 195 && y < FAR_HIT))
}

// 奥まで引いたあと、曲げずに真ん中へ戻しているか
export const isBack = (p: Spot, way: number): boolean => p.x * way < TRACK - 30 && Math.abs(p.y) < HIT

// 点 p から線分 ab までの距離。速くなぞって、間の位置が飛んでも見落とさない
function distance(p: Spot, a: Spot, b: Spot): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const long = dx * dx + dy * dy
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y)
}

// 指が from から to へ動いたあとの、通った点。どのコマンドにもない順番の点は、通っても数えない
export function trace(list: Command[], hits: NodeName[], from: Spot, to: Spot, way: number): NodeName[] {
  let now = hits
  for (let again = true; again;) {
    again = false
    const next = list
      .filter((c) => now.every((h, i) => c.path[i] === h) && c.path.length > now.length)
      .map((c) => c.path[now.length])
      // 真ん中へ戻るのは、指が今そこにあるときだけ。速く引き始めたときの、出発点を数えないように
      .find((name) => distance(nodeAt(name, way), name === "hub" ? to : from, to) < (name === "far" ? FAR_HIT : HIT))
    if (next) {
      now = [...now, next]
      again = true
    }
  }
  return now
}

export const finished = (list: Command[], hits: NodeName[]) =>
  list.find((c) => c.path.length === hits.length && c.path.every((name, i) => name === hits[i]))

// ---- 図形 ----
// どれも左から出しているときの向きで組み立て、右のときは mirror で裏返す

const rad = (a: number) => (a * Math.PI) / 180
const on = (c: number, a: number, r: number): Spot => ({ x: c + r * Math.cos(rad(a)), y: c + r * Math.sin(rad(a)) })
const seg = (a: Spot, b: Spot): Cmd[] => [{ t: "M", ...a }, { t: "L", ...b }]
const ring = (c: Spot, r: number): Cmd => ({ t: "C", cx: c.x, cy: c.y, r })
const curve = (c: number, r: number, a: number, b: number): Cmd[] => [
  { t: "M", ...on(c, a, r) }, { t: "A", cx: c, cy: c, r, a0: rad(a), da: rad(b - a) },
]
// 輪の一部の、太さのある板
const plate = (c: number, r0: number, r1: number, a: number, b: number): Cmd[] => [
  { t: "M", ...on(c, a, r0) }, { t: "L", ...on(c, a, r1) }, { t: "A", cx: c, cy: c, r: r1, a0: rad(a), da: rad(b - a) },
  { t: "L", ...on(c, b, r0) }, { t: "A", cx: c, cy: c, r: r0, a0: rad(b), da: rad(a - b) }, { t: "Z" },
]
const gem = (p: Spot, r: number): Cmd[] => [
  { t: "M", x: p.x, y: p.y - r }, { t: "L", x: p.x + r, y: p.y }, { t: "L", x: p.x, y: p.y + r }, { t: "L", x: p.x - r, y: p.y }, { t: "Z" },
]
const star = (c: number, r: number, k: number): Cmd[] => [
  ...Array.from({ length: 8 }, (_, i): Cmd => ({ t: i ? "L" : "M", ...on(c, -90 + i * 45, i % 2 ? r * k : r) })), { t: "Z" },
]
function dashes(a: Spot, b: Spot, on: number, off: number): Cmd[] {
  const long = Math.hypot(b.x - a.x, b.y - a.y), out: Cmd[] = []
  const at = (d: number) => ({ x: a.x + ((b.x - a.x) * d) / long, y: a.y + ((b.y - a.y) * d) / long })
  for (let d = 0; d < long; d += on + off) out.push(...seg(at(d), at(Math.min(long, d + on))))
  return out
}

const flip = (cmds: Cmd[], size: number): Cmd[] => cmds.map((c): Cmd =>
  c.t === "M" || c.t === "L" ? { ...c, x: size - c.x }
    : c.t === "C" ? { ...c, cx: size - c.cx }
      : c.t === "A" ? { ...c, cx: size - c.cx, a0: Math.PI - c.a0, da: -c.da } : c)
export const mirror = (art: Art, way: number): Art =>
  way > 0 ? art : { size: art.size, line: flip(art.line, art.size), dot: flip(art.dot, art.size) }

// 関節。plates = 銀の板、fine = 細い線と点、back = 後ろを隠す丸の大きさ
export type Joint = { size: number; back: number; plates: Cmd[]; fine: Art }
function joint(way: number, size: number, back: number, plates: Cmd[], line: Cmd[], dot: Cmd[]): Joint {
  return { size, back, plates: way > 0 ? plates : flip(plates, size), fine: mirror({ size, line, dot }, way) }
}
const QUARTERS = [0, 90, 180, 270]

export function joints(way: number): { hub: Joint; bend: Joint; plan: Joint; weather: Joint; cell: Joint } {
  const h = 45, b = 24, p = 36, w = 26, s = 36
  const four = (c: number, r0: number, r1: number, from: number, long: number) =>
    QUARTERS.flatMap((a) => plate(c, r0, r1, a + from, a + from + long))
  return {
    hub: joint(way, h * 2, 66,
      [...plate(h, 25, 30, -58, -12), ...plate(h, 25, 30, 12, 58), ...plate(h, 25, 30, 122, 168), ...plate(h, 25, 30, 192, 238)],
      [ring({ x: h, y: h }, 21), ring({ x: h, y: h }, 34), ...[70, 80, 90, 100, 110, 250, 260, 270, 280, 290].flatMap((a) => seg(on(h, a, 25), on(h, a, 30)))],
      QUARTERS.flatMap((a) => gem(on(h, a, 34), 2.4))),
    bend: joint(way, b * 2, 40, four(b, 12, 15.5, 22, 46), [ring({ x: b, y: b }, 18)],
      [...star(b, 11, 0.13), ...QUARTERS.flatMap((a) => gem(on(b, a, 18), 1.9))]),
    plan: joint(way, p * 2, 66, [...four(p, 22, 25.5, 10, 70)], [ring({ x: p, y: p }, 30)],
      QUARTERS.flatMap((a) => gem(on(p, a, 30), 2.2))),
    weather: joint(way, w * 2, 46, [...plate(w, 16, 18.5, -60, 60), ...plate(w, 16, 18.5, 120, 240)], [ring({ x: w, y: w }, 21)],
      QUARTERS.flatMap((a) => gem(on(w, a, 21), 1.9))),
    // 電池。輪の板の長さは残りに合わせて別に描く
    cell: joint(way, s * 2, 42, plate(s, 27, 30, -78, -28),
      [ring({ x: s, y: s }, 19), ring({ x: s, y: s }, 14.2), ...[-72, -61, -50, -39].flatMap((a) => seg(on(s, a, 19), on(s, a, 27)))],
      [...star(s, 6.5, 0.2), ...gem(on(s, -142, 19), 3)]),
  }
}
export const CELL_AT: Spot = { x: 270, y: -143 } // 電池の関節の場所
export function cellPlate(level: number, way: number): Art {
  const size = 40, plates = plate(size / 2, 12.5, 16, -90, -90 + Math.max(0.02, Math.min(0.999, level)) * 360)
  return mirror({ size, line: [], dot: plates }, way)
}

// つまみ。輪と四つ星
export function knobArt(): Art {
  const size = 44, c = size / 2
  return { size, line: [ring({ x: c, y: c }, 12)], dot: star(c, 9, 0.3) }
}

// 後ろに重ねる図形。far = ごく薄い大きな形、mid = 細い線、near = 目立たせる点と線
export const GATE = 720
const O = GATE / 2
const at = (x: number, y: number): Spot => ({ x: O + x, y: O + y })
// 扇は、奥へ引いた分だけ 3 段で外へ広がる。OPENS = 段が開く所（引いた距離）
export const OPENS = [40, 80, 120]
const levelAt = (r: number) => (r < 226 ? 1 : r < 260 ? 2 : 3)

// 輪と中心が同じ、扇の下地。1 段ずつ分けておく。heavy = 塗りつぶした板、soft = 薄い板、line = 弧と細かい目盛り
type Slab = [a: number, b: number, r0: number, r1: number]
const HEAVY: Slab[] = [
  // 輪のすぐ外の帯
  [-34, -27, 187, 198], [-20, -14, 187, 198], [13, 21, 187, 200], [23, 25, 187, 200], [35, 45, 187, 200],
  // 中ほどの帯
  [-18, -14.5, 226, 240], [14, 16, 236, 252], [18, 27, 236, 252], [36, 45, 236, 252],
  // 外へ突き出す細長い板
  [-7.4, -6.2, 284, 320], [-36.6, -35.6, 326, 372], [11, 12.4, 262, 322], [20.6, 21.6, 266, 338], [30.4, 31.8, 262, 340], [48.2, 50.4, 262, 334],
]
const SOFT: Slab[] = [
  [-26, -21, 187, 198], [26, 34, 187, 200], [14, 45, 204, 208], [-24, -19, 226, 240], [28, 35, 236, 252],
  [40, 41, 262, 344], [14.2, 14.9, 262, 334], [-44, -41, 268, 282],
]
export function sceneArt(way: number): { line: Art; heavy: Art[]; soft: Art[] }[] {
  const arcs = [[213, -47, -13], [212, 13, 45], [292, -48, -35], [292, -17, -8], [292, 8, 52], [330, -40, -33], [330, 30, 44]]
  const combs = [[212, 218, 13, 45, 1.5], [216, 222, -44, -32, 1.5], [296, 304, 23, 39, 1.1], [296, 304, -47, -38, 1.1]]
  // [予定の側, 天気の側]
  const slabs = (list: Slab[], i: number): Art[] => [-1, 1].map((m) => mirror({ size: GATE, line: [], dot: list.filter((p) => levelAt(p[2]) === i + 1 && p[0] * m > 0).flatMap(([a, b, r0, r1]) => plate(O, r0, r1, a, b)) }, way))
  return OPENS.map((_, i) => {
    const line: Art = { size: GATE, line: [], dot: [] }
    for (const [r, a, b] of arcs) if (levelAt(r) === i + 1) line.line.push(...curve(O, r, a, b))
    for (const [r0, r1, a, b, step] of combs) if (levelAt(r0) === i + 1) {
      let k = 0
      for (let t = a; t <= b; t += step) line.line.push(...seg(on(O, t, r0), on(O, t, k++ % 5 ? r1 : r1 + 5)))
    }
    if (i === 1) for (let a = -47; a <= 52; a += 3) if (Math.abs(a) > 11) line.dot.push(ring(on(O, a, 252), 0.8))
    return { line: mirror(line, way), heavy: slabs(HEAVY, i), soft: slabs(SOFT, i) }
  })
}
// 奥へ引く間に、輪の側から順に光る弧。at = そこまで引いたら光る
export function waves(way: number): { at: number; half: number; art: Art }[] {
  // 上の外側の弧は、電池の関節と数字の所を空ける
  const arcs: [number, number, [number, number][]][] = [
    [0, -1, [[192, -45], [192, -13]]], [0, 1, [[192, 13], [192, 45]]],
    [1, -1, [[213, -40], [213, -13]]], [1, 1, [[213, 13], [213, 40]]],
    [2, -1, [[292, -48], [292, -35], [292, -17], [292, -8]]], [2, 1, [[292, 8], [292, 48]]],
  ]
  return arcs.map(([level, half, ends]) => {
    const line: Cmd[] = []
    for (let k = 0; k < ends.length; k += 2) line.push(...curve(O, ends[k][0], ends[k][1], ends[k + 1][1]))
    return { at: OPENS[level], half, art: mirror({ size: GATE, line, dot: [] }, way) }
  })
}
// 扇の内側に沿う目盛り。上が次の予定までの近さ、下が一日。part（0〜1）まで明るい
export function arcGauge(m: number, part: number, way: number): { lit: Art; rest: Art } {
  const n = 18, on = Math.round(Math.max(0, Math.min(1, part)) * n)
  const cells = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i).flatMap((i) => plate(O, 176, 182, m * (13 + i * 1.8), m * (14.1 + i * 1.8)))
  return { lit: mirror({ size: GATE, line: [], dot: cells(0, on) }, way), rest: mirror({ size: GATE, line: [], dot: cells(on, n) }, way) }
}

// 奥へ突き抜ける槍。先へ行くほど細い板が並び、引いた分だけはまる（at = 0〜1）
export const LANCE = 288 // 先の関節の場所
export function lanceArt(way: number): { line: Art; pieces: Piece[] } {
  const size = 40, c = size / 2
  const pieces = [[182, 9, 4.6], [204, 9, 3.8], [226, 9, 3], [247, 8, 2.2]].map(([x, w, h], i): Piece => {
    const next = h - 0.8
    const dot: Cmd[] = [
      { t: "M", x: c - w, y: c - h }, { t: "L", x: c + w - 2, y: c - next }, { t: "L", x: c + w + 1, y: c },
      { t: "L", x: c + w - 2, y: c + next }, { t: "L", x: c - w, y: c + h }, { t: "L", x: c - w + 3, y: c }, { t: "Z" },
    ]
    return { x: x * way, y: 0, at: 0.08 + i * 0.25, art: mirror({ size, line: [], dot }, way) }
  })
  return { line: mirror({ size: GATE, line: seg(at(TRACK + 20, 0), at(LANCE - 24, 0)), dot: [] }, way), pieces }
}

// 真ん中から奥へ伸びる腕。骨組みと、なぞると白くなる部品（at = そこまで引いたら白くなる場所）
export const ARM = { from: 48, to: 124 }
export type Piece = { x: number; y: number; at: number; art: Art }
export function armArt(way: number): { frame: Art; pieces: Piece[] } {
  const size = 60, c = size / 2, h = 4.5
  const tag = (x0: number): Cmd[] => [
    { t: "M", x: x0, y: c - h }, { t: "L", x: x0 + 35, y: c - h }, { t: "L", x: x0 + 37, y: c - h + 2 }, { t: "L", x: x0 + 37, y: c + h - 2 },
    { t: "L", x: x0 + 35, y: c + h }, { t: "L", x: x0, y: c + h }, { t: "Z" },
  ]
  const rib = (x0: number): Cmd[] => [{ t: "M", x: x0, y: c - h }, { t: "L", x: x0 + 2, y: c }, { t: "L", x: x0, y: c + h }]
  const tail = (x0: number): Cmd[] => [
    { t: "M", x: x0, y: c - h }, { t: "L", x: x0 + 20, y: c - h }, { t: "L", x: x0 + 20, y: c + h }, { t: "L", x: x0, y: c + h }, { t: "L", x: x0 + 3, y: c }, { t: "Z" },
  ]
  const make = (mid: number, art: Art): Piece => ({ x: mid * way, y: 0, at: mid, art: mirror(art, way) })
  const start = ARM.from
  const pieces = [
    make(start + 18.5, { size, line: [], dot: tag(c - 18.5) }),
    ...[0, 1, 2, 3].map((k) => make(start + 42 + k * 3.6, { size, line: rib(c - 1), dot: [] })),
    make(start + 66, { size, line: [], dot: tail(c - 10) }),
  ]
  const shift = (cmds: Cmd[], dx: number): Cmd[] => cmds.map((q): Cmd => (q.t === "M" || q.t === "L" ? { ...q, x: q.x + dx } : q))
  const wide = 200, k = wide / 2 - (start + ARM.to) / 2
  const frame: Cmd[] = [tag(0), rib(41), rib(44.6), rib(48.2), rib(51.8), tail(56)].flatMap((q) => shift(q, start + k))
    .map((q): Cmd => (q.t === "M" || q.t === "L" ? { ...q, y: q.y - c + wide / 2 } : q))
  return { frame: mirror({ size: wide, line: frame, dot: [] }, way), pieces }
}

// 輪に沿った板。m = -1 は上（予定）、1 は下（天気）。at = そこまで曲げたら白くなる角度
export function trackArt(m: number, way: number): Piece[] {
  const from = 10, to = m < 0 ? 37 : 46, n = 5, step = (to - from) / n, size = 40
  return Array.from({ length: n }, (_, i) => {
    const a = from + step * i, b = a + step * 0.84, mid = (a + b) / 2
    const p = spot(mid * m, TRACK, 1)
    const shape = plate(0, TRACK - 3.4, TRACK + 3.4, a * m, b * m).map((q): Cmd =>
      q.t === "M" || q.t === "L" ? { ...q, x: q.x - p.x + size / 2, y: q.y - p.y + size / 2 }
        : q.t === "A" ? { ...q, cx: q.cx - p.x + size / 2, cy: q.cy - p.y + size / 2 } : q)
    return { x: p.x * way, y: p.y, at: mid, art: mirror({ size, line: [], dot: shape }, way) }
  })
}

// ---- 枝 ----
// 真ん中から幹が伸び、枝分かれしながら広がる。
// 線はまっすぐな区間に分け、区間ごとに根元を箱の真ん中に置く。拡大するだけで、根元から先へ伸びて見える

export type Branch = {
  x: number; y: number; art: Art
  delay: number; long: number // 伸び始めるまでと、伸びきるまで（秒）
  width: number; alpha: number // alpha 1 = いちばん明るい線
  half: number // 予定の側 -1、天気の側 1
  level: number // 0 = 長押しで出る、1〜3 = 奥へ引いた分だけ順に出る
  grows: boolean // false = 伸びずに、その場でともる（輪に沿った線と、先端の飾り）
}

const SLOW = 1.9 // 広がる速さ。大きいほどゆっくり

// 図形の座標（真ん中が O）で描いたものを、root が真ん中に来る箱に入れる
function part(way: number, root: Spot, line: Cmd[], dot: Cmd[], rest: Pick<Branch, "delay" | "long" | "width" | "alpha" | "grows" | "half" | "level">): Branch {
  let reach = 0
  const see = (x: number, y: number, r = 0) => { reach = Math.max(reach, Math.abs(x - root.x) + r, Math.abs(y - root.y) + r) }
  for (const c of [...line, ...dot]) {
    if (c.t === "M" || c.t === "L") see(c.x, c.y)
    else if (c.t === "C") see(c.cx, c.cy, c.r)
    else if (c.t === "A") for (const k of [0, 0.5, 1]) see(c.cx + c.r * Math.cos(c.a0 + c.da * k), c.cy + c.r * Math.sin(c.a0 + c.da * k))
  }
  const size = Math.ceil(reach + 6) * 2
  const dx = size / 2 - root.x, dy = size / 2 - root.y
  const move = (cmds: Cmd[]) => cmds.map((c): Cmd =>
    c.t === "M" || c.t === "L" ? { ...c, x: c.x + dx, y: c.y + dy }
      : c.t === "C" || c.t === "A" ? { ...c, cx: c.cx + dx, cy: c.cy + dy } : c)
  return {
    ...rest, x: (root.x - O) * way, y: root.y - O, art: mirror({ size, line: move(line), dot: move(dot) }, way),
    delay: rest.delay * SLOW, long: rest.long * SLOW,
  }
}

// 折れ線を、根元の区間から順に伸ばす。end = 伸びきったときにともる飾り。dashed = 何番目の区間から破線にするか
function sprout(way: number, points: Spot[], delay: number, long: number, width: number, alpha: number, end: Cmd[] = [], dashed = 99): Branch[] {
  const lens = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
  const all = lens.reduce((a, b) => a + b, 0)
  let run = 0
  const list = lens.map((len, i) => {
    const line = i >= dashed ? dashes(points[i], points[i + 1], 7, 5) : seg(points[i], points[i + 1])
    const b = part(way, points[i], line, [], { delay: delay + (long * run) / all, long: Math.max(0.04, (long * len) / all), width, alpha, half: 0, level: 0, grows: true })
    run += len
    return b
  })
  if (end.length) list.push(part(way, points[points.length - 1], [], end, { delay: delay + long * 0.9, long: 0.08, width, alpha, half: 0, level: 0, grows: false }))
  return list
}

// 輪に沿った線。短く分けて、根元から順にともす
function creep(way: number, from: number, to: number, delay: number, long: number, width: number, alpha: number): Branch[] {
  const n = 6, step = (to - from) / n
  return Array.from({ length: n }, (_, i) => {
    const a = from + step * i
    return part(way, on(O, a + step / 2, TRACK), curve(O, TRACK, a, a + step), [], { delay: delay + (long * i) / n, long: long / n + 0.02, width, alpha, half: 0, level: 0, grows: false })
  })
}

// 輪の外へ向いた針。角度 a の線から横へ side ずらし、r0 で始まり、太い所を通って r1 へ細くなる
const beside = (a: number, r: number, side: number): [number, number] => {
  const p = on(0, a, r)
  return [p.x - Math.sin(rad(a)) * side, p.y + Math.cos(rad(a)) * side]
}
const needle = (a: number, side: number, r0: number, r1: number, w: number): Cmd[] => {
  const fat = r0 + (r1 - r0) * 0.24
  const shape = (...p: [number, number][]): Cmd[] => [...p.map(([x, y], i): Cmd => ({ t: i ? "L" : "M", ...at(x, y) })), { t: "Z" }]
  return shape(beside(a, r0, side), beside(a, fat - 3, side - w), beside(a, fat + 3, side - w), beside(a, r1, side), beside(a, fat + 3, side + w), beside(a, fat - 3, side + w))
}

// 幹。長押しの間に、真ん中から輪まで伸びる
export const trunkArt = (way: number): Branch => sprout(way, [at(46, 0), at(TRACK, 0)], 0, 0.3 / SLOW, 2.2, 1)[0]

// 輪から外へ広がる扇。どの線も、角度と半径で置く。まっすぐ外へ伸び、途中で隣の角度へ折れる。
// 明るいのは両端の針だけで、間の線は控えめにする
type Turn = [angle: number, r: number]
// なぞったときに光る線。at = 指がこの角度（向きは half）を過ぎたら光る
export type Ray = { at: number; half: number; width: number; art: Art }
export function treeArt(way: number, plan: boolean): { list: Branch[]; rays: Ray[]; needles: Ray[] } {
  const list: Branch[] = [], rays: Ray[] = [], needles: Ray[] = []
  const p = ([a, r]: Turn) => on(O, a, r)
  const ray = (points: Turn[], width: number, alpha: number, end: Cmd[] = [], dashed = 99) => {
    const a = points[0][0]
    if (!plan && a < 0) return
    const line = points.slice(1).flatMap((q, i) => (dashed < 99 ? dashes(p(points[i]), p(q), 7, 5) : seg(p(points[i]), p(q))))
    const side = a === UP || a === DOWN ? needles : rays
    side.push({ at: Math.abs(a), half: Math.sign(a), width: Math.max(1.5, width), art: mirror({ size: GATE, line, dot: end }, way) })
    const grown = sprout(way, points.map(p), 0.02 + (Math.abs(a) / 60) * (side === needles ? 0.2 : 0.06), 0.26, width, alpha, end, dashed)
    if (side === needles) return void list.push(...grown.map((b) => ({ ...b, half: Math.sign(a) })))
    // 段ごとに、開いた時点から数え直す
    const levels = grown.map((b) => levelAt(Math.hypot(b.x, b.y)))
    grown.forEach((b, i) => {
      const first = grown[levels.indexOf(levels[i])]
      list.push({ ...b, half: Math.sign(a), level: levels[i], delay: b.delay - first.delay + grown[0].delay })
    })
  }
  const dot = (a: number, r: number, k: number) => ring(p([a, r]), k)
  // 二重丸
  const eye = (a: number, r: number, k: number): Cmd[] => [dot(a, r, k), ...Array.from({ length: 4 }, (_, i) => i * 90).flatMap((t) => {
    const c = p([a, r])
    return plate(0, k + 3, k + 4, t, t + 90).map((m): Cmd => m.t === "M" || m.t === "L" ? { ...m, x: m.x + c.x, y: m.y + c.y } : m.t === "A" ? { ...m, cx: m.cx + c.x, cy: m.cy + c.y } : m)
  })]
  const cube = (a: number, r: number, k = 2.4): Cmd[] => [[-45, 1], [45, 1], [135, 1], [225, 1]].map(([t], i): Cmd => {
    const c = p([a, r]), v = on(0, a + t, k * 1.41)
    return { t: i ? "L" : "M", x: c.x + v.x, y: c.y + v.y }
  }).concat([{ t: "Z" }])
  const THICK = 2.6
  if (plan) list.push(...creep(way, 0, UP, 0, 0.16, 1.4, 0.9).map((b) => ({ ...b, half: -1 })))
  list.push(...creep(way, 0, DOWN, 0, 0.16, 1.4, 0.9).map((b) => ({ ...b, half: 1 })))
  // 電池の関節へ。予定の関節からまっすぐ、曲がる所から破線で
  const link = (points: Spot[], delay: number, dashed = 99) =>
    list.push(...sprout(way, points, delay, 0.24, 1.2, 1, [], dashed).map((b) => ({ ...b, half: -1 })))
  if (plan) link([at(on(0, UP, TRACK).x, on(0, UP, TRACK).y), at(CELL_AT.x - 21, CELL_AT.y + 2.5)], 0.12)
  link([at(TRACK, 0), at(166, -37), at(196, -63), at(CELL_AT.x - 19, CELL_AT.y + 23)], 0.06, 1)
  // 両端の針
  ray([[UP, 184], [UP, 408]], 1.4, 1, needle(UP, 0, 296, 384, 5))
  ray([[DOWN, 178], [DOWN, 322]], 1.4, 1, [...needle(DOWN, 0, 184, 206, 3), ...needle(DOWN, 0, 236, 306, 5)])
  // 上半分
  ray([[-44.5, 294], [-44.5, 330], [-47, 344], [-47, 378]], 0.9, 0.5, [dot(-47, 383, 2)])
  ray([[-41, 218], [-41, 268], [-44, 282], [-44, 312]], 0.8, 0.35)
  ray([[-38, 222], [-38, 292], [-41, 306], [-41, 350]], 1, 0.6, [dot(-41, 355, 2), dot(-41, 361, 1.4)])
  ray([[-34, 188], [-34, 226]], THICK, 0.6)
  ray([[-27.5, 188], [-27.5, 280]], 1.1, 0.75)
  ray([[-31, 330], [-31, 352]], 0.9, 0.5, cube(-31, 356))
  ray([[-23, 196], [-23, 236]], 0.8, 0.35, [dot(-23, 241, 1.6)])
  ray([[-13.5, 190], [-13.5, 244], [-11.5, 258], [-11.5, 304]], 1, 0.6, eye(-11.5, 312, 3.4))
  // 下半分
  ray([[14, 206], [14, 238], [17, 262], [17, 310]], 1, 0.6, cube(17, 314))
  ray([[23.5, 262], [23.5, 330]], 0.8, 0.35, [dot(23.5, 335, 1.6)], 0)
  ray([[28.5, 214], [28.5, 262], [26, 284], [26, 330]], 1.1, 0.75, [dot(26, 336, 2), dot(26, 342, 1.4)])
  ray([[34, 204], [34, 300]], 0.8, 0.4, [dot(34, 305, 1.6)])
  ray([[39, 204], [39, 246], [35.5, 262], [35.5, 318]], 1, 0.6, eye(35.5, 326, 3))
  ray([[46, 282], [46, 322], [43, 336], [43, 350]], 0.9, 0.5, cube(43, 354, 2))
  return { list, rays, needles }
}
