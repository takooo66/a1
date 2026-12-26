// 真ん中を長押しして、奥へ引き、ダイヤルの輪に沿って上か下へ曲げるコマンド。点の場所と、順番の判定（計算だけ）

import type { Art, Cmd } from "./art"

export type Spot = { x: number; y: number }
export type NodeName = "hub" | "bend" | "top" | "bottom"
export type Command = { id: "plan" | "weather"; name: string; path: NodeName[] }

export const TRACK = 145 // 指でなぞる輪の半径。ダイヤルの外の輪と同じ
export const UP = -56 // 輪の上での、行き先の角度（奥が 0 度）
export const DOWN = 60
export const HOLD = 380 // 長押しとみなすまで（ミリ秒）
export const CHARGE = 110 // 長押しの途中の印を出し始めるまで
export const LINGER = 4000 // 長押しだけで指を離したとき、なぞるのを待つ時間
const HIT = 40 // 指がここまで近づいたら、点を通ったとみなす

// 角度 a・半径 r の場所。way = 画面の内側の向き（左から出しているとき 1、右のとき -1。左右が逆になる）
export function spot(a: number, r: number, way: number): Spot {
  const t = (a * Math.PI) / 180
  return { x: r * Math.cos(t) * way, y: r * Math.sin(t) }
}

const ANGLES: Record<NodeName, number> = { hub: 0, bend: 0, top: UP, bottom: DOWN }
export const nodeAt = (name: NodeName, way: number): Spot => spot(ANGLES[name], name === "hub" ? 0 : TRACK, way)

export const COMMANDS: Command[] = [
  { id: "plan", name: "予定", path: ["hub", "bend", "top"] },
  { id: "weather", name: "天気", path: ["hub", "bend", "bottom"] },
]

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
      .find((name) => distance(nodeAt(name, way), from, to) < HIT)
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
const box = (x: number, y: number, w: number, h: number): Cmd[] => [
  { t: "M", x, y }, { t: "L", x: x + w, y }, { t: "L", x: x + w, y: y + h }, { t: "L", x, y: y + h }, { t: "Z" },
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
const mirror = (art: Art, way: number): Art =>
  way > 0 ? art : { size: art.size, line: flip(art.line, art.size), dot: flip(art.dot, art.size) }

// 関節。plates = 銀の板、fine = 細い線と点、back = 後ろを隠す丸の大きさ
export type Joint = { size: number; back: number; plates: Cmd[]; fine: Art }
function joint(way: number, size: number, back: number, plates: Cmd[], line: Cmd[], dot: Cmd[]): Joint {
  return { size, back, plates: way > 0 ? plates : flip(plates, size), fine: mirror({ size, line, dot }, way) }
}
const QUARTERS = [0, 90, 180, 270]

export function joints(way: number): { hub: Joint; bend: Joint; plan: Joint; weather: Joint; cell: Joint } {
  const h = 45, b = 24, p = 50, w = 26, s = 36
  const four = (c: number, r0: number, r1: number, from: number, long: number) =>
    QUARTERS.flatMap((a) => plate(c, r0, r1, a + from, a + from + long))
  return {
    hub: joint(way, h * 2, 66,
      [...plate(h, 25, 30, -58, -12), ...plate(h, 25, 30, 12, 58), ...plate(h, 25, 30, 122, 168), ...plate(h, 25, 30, 192, 238)],
      [ring({ x: h, y: h }, 21), ring({ x: h, y: h }, 34), ...[70, 80, 90, 100, 110, 250, 260, 270, 280, 290].flatMap((a) => seg(on(h, a, 25), on(h, a, 30)))],
      QUARTERS.flatMap((a) => gem(on(h, a, 34), 2.4))),
    bend: joint(way, b * 2, 40, four(b, 12, 15.5, 22, 46), [ring({ x: b, y: b }, 18)],
      [...star(b, 11, 0.13), ...QUARTERS.flatMap((a) => gem(on(b, a, 18), 1.9))]),
    plan: joint(way, p * 2, 70, [...four(p, 22, 26, 10, 70), ...plate(p, 39, 44, 182, 266)],
      [...[188, 196, 204].flatMap((a) => seg(on(p, a, 35), on(p, a, 39))),
        ...Array.from({ length: 36 }, (_, i) => i * 10).filter((a) => a < 180 || a > 268).flatMap((a) => curve(p, 41.5, a, a + 3))], []),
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
export function sceneArt(way: number, plan: boolean): { far: Art; mid: Art; near: Art } {
  const top = on(O, UP, TRACK), cell = at(CELL_AT.x, CELL_AT.y)
  const far: Art = { size: GATE, dot: [], line: [
    ...(plan ? [ring(top, 88)] : []), ring(at(220, 125), 118), ring(at(-22, 157), 82), ring(cell, 62),
    ...seg(at(52, -267), at(256, -267)), ...seg(at(256, -267), at(154, -91)), ...seg(at(154, -91), at(52, -267)),
  ] }
  const mid: Art = { size: GATE, line: [], dot: [] }, near: Art = { size: GATE, line: [], dot: [] }
  mid.line.push(ring(at(-38, -135), 10))
  mid.line.push(...seg(at(184, -221), at(180, -238)), ...seg(at(184, -221), at(193, -236)), ...seg(at(184, -221), at(201, -225)))
  // 小さな球の印
  for (const [x, y] of [[198, -113], [-36, 85]]) for (const m of [-4, 4]) {
    const c = at(x + 4, y + m)
    mid.line.push(ring(c, 5), ...seg({ x: c.x - 5, y: c.y }, { x: c.x + 5, y: c.y }), ...seg({ x: c.x, y: c.y - 5 }, { x: c.x, y: c.y + 5 }))
    if (m > 0) near.line.push(...box(c.x - 18, c.y - 14, 5, 20))
  }
  for (const [x, y] of [[-6, -173], [18, -195], [44, -209], [-26, -155]]) mid.dot.push(ring(at(x, y), 1.3))
  near.line.push(ring(at(166, -37), 3), ring(at(-36, 155), 2.6))
  near.dot.push(...gem(at(-38, -135), 5), ...gem(at(26, 187), 4))
  for (const [x, y, k] of [[-40, -113, 2], [-44, -99, 2], [-46, -85, 2], [40, -66, 1.9], [-14, 96, 1.9]]) near.dot.push(ring(at(x, y), k))
  for (const [x, y, k] of [[96, -40, 1.1], [-34, 30, 0.7]]) {
    const c = at(x - 5 * k, y - 5 * k)
    near.dot.push(...box(c.x + 5 * k, c.y, 5 * k, 5 * k), ...box(c.x, c.y + 5 * k, 10 * k, 5 * k), ...box(c.x + 1.2 * k, c.y + 1.2 * k, 1.6 * k, 1.6 * k), ...box(c.x + 3 * k, c.y + 3 * k, 1.5 * k, 1.5 * k))
    near.line.push(...seg(c, { x: c.x + 5 * k, y: c.y }), ...seg(c, { x: c.x, y: c.y + 5 * k }))
  }
  return { far: mirror(far, way), mid: mirror(mid, way), near: mirror(near, way) }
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
  grows: boolean // false = 伸びずに、その場でともる（輪に沿った線と、先端の飾り）
}

const SLOW = 1.9 // 広がる速さ。大きいほどゆっくり

// 図形の座標（真ん中が O）で描いたものを、root が真ん中に来る箱に入れる
function part(way: number, root: Spot, line: Cmd[], dot: Cmd[], rest: Pick<Branch, "delay" | "long" | "width" | "alpha" | "grows">): Branch {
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
    const b = part(way, points[i], line, [], { delay: delay + (long * run) / all, long: Math.max(0.04, (long * len) / all), width, alpha, grows: true })
    run += len
    return b
  })
  if (end.length) list.push(part(way, points[points.length - 1], [], end, { delay: delay + long * 0.9, long: 0.08, width, alpha, grows: false }))
  return list
}

// 輪に沿った線。短く分けて、根元から順にともす
function creep(way: number, from: number, to: number, delay: number, long: number, width: number, alpha: number): Branch[] {
  const n = 6, step = (to - from) / n
  return Array.from({ length: n }, (_, i) => {
    const a = from + step * i
    return part(way, on(O, a + step / 2, TRACK), curve(O, TRACK, a, a + step), [], { delay: delay + (long * i) / n, long: long / n + 0.02, width, alpha, grows: false })
  })
}

// 枝の先に付ける飾り（真ん中を 0 とした場所で書く）
const poly = (...p: [number, number][]): Cmd[] => [...p.map(([x, y], i): Cmd => ({ t: i ? "L" : "M", ...at(x, y) })), { t: "Z" }]
const cube = (x: number, y: number, r = 2.6): Cmd[] => poly([x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r])
const drop = (x: number, y: number, m: number): Cmd[] => poly([x, y], [x + 2.4, y + 7 * m], [x, y + 10 * m], [x - 2.4, y + 7 * m])
const beads = (x: number, y: number, dx: number, dy: number, count: number, r = 1.5): Cmd[] =>
  Array.from({ length: count }, (_, i) => ring(at(x + dx * i, y + dy * i), r))
// 輪の外へ向いた針。角度 a の線から横へ side ずらし、r0 で始まり、太い所を通って r1 へ細くなる
const beside = (a: number, r: number, side: number): [number, number] => {
  const p = on(0, a, r)
  return [p.x - Math.sin(rad(a)) * side, p.y + Math.cos(rad(a)) * side]
}
const needle = (a: number, side: number, r0: number, r1: number, w: number): Cmd[] => {
  const fat = r0 + (r1 - r0) * 0.24
  return poly(beside(a, r0, side), beside(a, fat - 3, side - w), beside(a, fat + 3, side - w), beside(a, r1, side), beside(a, fat + 3, side + w), beside(a, fat - 3, side + w))
}

// 幹。長押しの間に、真ん中から輪まで伸びる
export const trunkArt = (way: number): Branch => sprout(way, [at(46, 0), at(TRACK, 0)], 0, 0.3 / SLOW, 2.2, 1)[0]

// marks = 縦の文字の上の三角（左右を裏返す前の位置）
export function treeArt(way: number, plan: boolean, marks: { main: Spot; dim: Spot }): Branch[] {
  const top = on(0, UP, TRACK)
  const list: Branch[] = []
  // 回路のように、45 度で折れながら伸びる枝
  const wire = (points: [number, number][], delay: number, long: number, width: number, alpha: number, end: Cmd[] = [], dashed = 99) =>
    list.push(...sprout(way, points.map(([x, y]) => at(x, y)), delay, long, width, alpha, end, dashed))
  const THICK = 2.4

  // 輪に沿って、上下に分かれる
  if (plan) list.push(...creep(way, 0, UP, 0, 0.16, 1.4, 0.9))
  list.push(...creep(way, 0, DOWN, 0, 0.16, 1.4, 0.9))
  list.push(...creep(way, DOWN, 104, 0.16, 0.14, 1.2, 0.7))

  // 曲がる所から: 電池へ、三角へ
  wire([[TRACK, 0], [166, -37], [196, -63], [CELL_AT.x - 19, CELL_AT.y + 23]], 0.08, 0.24, 1.1, 1, [], 1)
  const mx = marks.main.x, dx = marks.dim.x, dy = marks.dim.y - 12
  wire([[TRACK, 0], [167, 22], [167, 40], [mx, 40 + mx - 167], [mx, marks.main.y - 14]], 0.08, 0.2, 1, 0.75)
  wire([[167, 22], [dx - (dy - 22), 22], [dx, dy]], 0.14, 0.16, 0.8, 0.5)
  wire([[177, 28], [dx - 26, 28]], 0.2, 0.12, THICK, 0.9, beads(dx - 18, 28, 5, 0, 2, 1.3))
  wire([[dx - 8, 14], [300, 14], [312, 2], [312, -34]], 0.24, 0.18, 0.9, 0.6, cube(312, -38))
  wire([[148, -52], [172, -76], [198, -76]], 0.12, 0.14, 1, 0.7, [ring(at(202, -76), 2.2)])

  // 予定の関節から: 上へ伸びる、いちばん大きな木
  if (plan) {
    wire([[top.x, top.y], [CELL_AT.x, CELL_AT.y]], 0.18, 0.18, 1.1, 1)
    wire([[top.x, top.y], [-38, -135]], 0.18, 0.18, 0.8, 0.5)
    wire([[78, -168], [78, -196], [58, -216], [58, -354]], 0.2, 0.3, 1.5, 1, cube(58, -359))
    wire([[70, -168], [70, -192], [50, -212], [50, -304]], 0.22, 0.24, 0.8, 0.75, poly([50, -308], [50, -338], [41, -308]))
    wire([[66, -224], [66, -286]], 0.3, 0.14, THICK, 1, beads(66, -294, 0, -6, 2))
    wire([[50, -232], [28, -254], [28, -284], [14, -298], [14, -320]], 0.3, 0.2, 1.1, 0.8, beads(14, -326, 0, -6, 2, 2))
    wire([[42, -232], [20, -254], [20, -278]], 0.32, 0.16, 0.7, 0.5, beads(20, -284, 0, -5, 3, 1.1))
    wire([[58, -268], [80, -290], [80, -318], [96, -334], [96, -346]], 0.34, 0.18, 1.1, 0.8, beads(96, -353, 0, -7, 2, 2.2))
    wire([[88, -288], [88, -312], [110, -334]], 0.38, 0.14, 0.7, 0.55, drop(110, -334, -1))
    wire([[74, -232], [74, -262]], 0.36, 0.1, 0.7, 0.4, [0, 1, 2, 3, 4].flatMap((i) => cube(79, -234 - i * 6, 1.3)))
    // 左の小さな木
    wire([[-38, -146], [-38, -188], [-22, -204], [-22, -244]], 0.32, 0.2, 1.1, 0.8, cube(-22, -249, 2.2))
    wire([[-45, -152], [-45, -184], [-57, -196], [-57, -220]], 0.34, 0.16, 0.7, 0.5, beads(-57, -226, 0, -5, 3, 1.1))
    wire([[-30, -164], [-30, -182], [-8, -204]], 0.36, 0.12, THICK, 0.9, beads(-3, -209, 4, -4, 2, 1.3))
    // 名前の線を太い針にし、並んでもう 1 本
    wire([beside(UP, 200, -22), beside(UP, 392, -22)], 0.24, 0.26, 1, 0.85, [...needle(UP, 0, 194, 246, 4), ...needle(UP, -22, 286, 356, 3.4)])
  }

  // 天気の関節から: 下の根
  wire([[72, 126], [26, 172], [-19, 172], [-36, 155]], 0.18, 0.22, 1, 0.75)
  wire([[26, 172], [26, 187]], 0.3, 0.06, 0.9, 0.75)
  wire([[46, 166], [36, 176], [36, 196]], 0.3, 0.12, THICK, 0.9, drop(36, 199, 1))
  wire([[16, 179], [-24, 179], [-42, 197]], 0.34, 0.16, 0.7, 0.5, beads(-46, 201, -4, 4, 2, 1.2))
  wire([beside(DOWN, 178, -23), beside(DOWN, 270, -23)], 0.24, 0.2, THICK, 0.9, [...needle(DOWN, 0, 173, 187, 2.6), ...needle(DOWN, 0, 187, 217, 3.6), ...cube(...beside(DOWN, 280, -23), 1.6)])

  // 電池の関節から: 右の木
  wire([[274, -182], [274, -212], [288, -226], [288, -322]], 0.34, 0.24, 1.3, 1, cube(288, -327))
  wire([[266, -182], [266, -208], [250, -224], [250, -256]], 0.36, 0.18, 0.9, 0.7, [ring(at(250, -261), 2.4)])
  wire([[280, -232], [280, -288]], 0.42, 0.14, THICK, 1, poly([280, -293], [280, -314], [273, -293]))
  wire([[288, -248], [304, -264], [304, -298]], 0.42, 0.14, 0.9, 0.7, beads(304, -304, 0, -6, 3, 1.4))
  wire([[293, -132], [308, -117], [308, -78], [296, -66]], 0.38, 0.16, 0.9, 0.6, [ring(at(293, -63), 2), ...[0, 1, 2, 3].flatMap((i) => cube(314, -110 + i * 6, 1.3))])
  return list
}

// 縦の文字の上に置く三角
export function markArt(r: number): Art {
  const size = 56, c = size / 2
  return { size, dot: [], line: [
    { t: "M", x: c - r, y: c - r * 0.58 }, { t: "L", x: c + r, y: c - r * 0.58 }, { t: "L", x: c, y: c + r * 1.15 }, { t: "Z" },
  ] }
}

// 目盛り。長さは 200
export const CELL = 200
export function gaugeLine(way: number): Art {
  const size = CELL + 20, c = size / 2, top = c - CELL / 2
  const art: Art = { size, line: seg({ x: c, y: top }, { x: c, y: top + CELL }), dot: [ring({ x: c - 6, y: top + 4 }, 1.8)] }
  for (const k of [0, 0.17, 0.4, 0.66, 0.86, 1]) art.line.push(...seg({ x: c, y: top + CELL * k }, { x: c - 6, y: top + CELL * k }))
  return mirror(art, way)
}
