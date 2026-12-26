// 真ん中を長押しして、溝に沿って奥へ引き、上か下へ曲げるコマンド。点の場所と、順番の判定（計算だけ）

import type { Art, Cmd } from "./art"

export type Spot = { x: number; y: number }
export type NodeName = "hub" | "bend" | "top" | "bottom"
export type Command = { id: "plan" | "weather"; name: string; path: NodeName[] }

export const BEND = 166 // 真ん中から、曲がる所まで
export const REACH = 180 // 曲がる所から、行き先まで
export const HOLD = 380 // 長押しとみなすまで（ミリ秒）
export const CHARGE = 110 // 長押しの途中の印を出し始めるまで
export const LINGER = 4000 // 長押しだけで指を離したとき、なぞるのを待つ時間
const HIT = 40 // 指がここまで近づいたら、点を通ったとみなす

// ホイールの中心から見た位置（左から出しているとき。右のときは左右が逆）
const NODES: Record<NodeName, Spot> = {
  hub: { x: 0, y: 0 },
  bend: { x: BEND, y: 0 },
  top: { x: BEND, y: -REACH },
  bottom: { x: BEND, y: REACH },
}
export const NODE_NAMES = Object.keys(NODES) as NodeName[]
export const nodeAt = (name: NodeName, way: number): Spot => ({ x: NODES[name].x * way, y: NODES[name].y })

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

// ---- 図形（ホイールの中心が真ん中。way = 画面の内側の向き。左から出しているとき 1、右のとき -1） ----

export const GATE = 720 // 図形を描く範囲
const O = GATE / 2
const seg = (x1: number, y1: number, x2: number, y2: number): Cmd[] => [{ t: "M", x: x1, y: y1 }, { t: "L", x: x2, y: y2 }]
const box = (x: number, y: number, w: number, h: number): Cmd[] => [
  { t: "M", x, y }, { t: "L", x: x + w, y }, { t: "L", x: x + w, y: y + h }, { t: "L", x, y: y + h }, { t: "Z" },
]

// 溝の目盛り。faint = 薄い線、strong = 5 つごとの長い線
export function tickArt(way: number): { faint: Art; strong: Art } {
  const faint: Art = { size: GATE, line: [], dot: [] }, strong: Art = { size: GATE, line: [], dot: [] }
  const x = O + BEND * way
  for (let k = -15; k <= 15; k++) {
    if (!k) continue
    const y = O + (k * REACH) / 15
    ;(k % 5 ? faint : strong).line.push(...seg(x + 4 * way, y, x + (k % 5 ? 11 : 17) * way, y))
  }
  for (let k = 2; k < 13; k++) faint.line.push(...seg(O + ((BEND * k) / 14) * way, O + 4, O + ((BEND * k) / 14) * way, O + 8))
  // 曲がる所を示す、かどの印
  for (const m of [-1, 1]) {
    const cx = O + (BEND - 58) * way, cy = O + m * 124
    faint.line.push(...seg(cx + 16 * way, cy, cx, cy), ...seg(cx, cy, cx, cy - m * 16))
  }
  return { faint, strong }
}

// 散らばった点と、欠けた四角
export function dustArt(way: number): { near: Art; far: Art } {
  const near: Art = { size: GATE, line: [], dot: [] }, far: Art = { size: GATE, line: [], dot: [] }
  const put = (art: Art, x: number, y: number, r: number) => art.dot.push({ t: "C", cx: O + x * way, cy: O + y, r })
  for (const [x, y, r] of [[76, -71, 1.8], [222, -51, 1.8], [30, 92, 1.3]]) put(near, x, y, r)
  for (const [x, y, r] of [[120, -31, 1], [46, -35, 1], [240, -71, 1], [84, 63, 1], [204, 76, 1.1], [58, -140, 1]]) put(far, x, y, r)
  for (const [x, y, k] of [[104, -50, 1.2], [56, 50, 0.7]]) {
    const at = (a: number, b: number, w: number, h: number) =>
      near.dot.push(...box(O + x * way + (way < 0 ? -(a + w) : a) * k, O + y + b * k, w * k, h * k))
    at(0, 0, 9, 3)
    at(3, 3, 2, 3)
    at(7, 3, 2, 3)
    at(0, 6, 9, 3)
  }
  return { near, far }
}

// 行き先の名前へ伸びる線。点のそばから斜めに出て、横に折れる
export const LEAD = 40
export function leadArt(name: "top" | "bottom", way: number): Art {
  const m = name === "top" ? -1 : 1, d = name === "top" ? way : -way
  const x = O + BEND * way, y = O + REACH * m
  return {
    size: GATE, dot: [],
    line: [
      { t: "M", x: x + 9 * d, y: y + 9 * m }, { t: "L", x: x + LEAD * d, y: y + LEAD * m }, { t: "L", x: x + (LEAD + 78) * d, y: y + LEAD * m },
    ],
  }
}

// つまみ。溝に沿って動く
export function knobArt(): Art {
  const size = 60, c = size / 2, r = 9, h = 10
  const shape: Cmd[] = [
    { t: "M", x: c - r, y: c - h }, { t: "A", cx: c, cy: c - h, r, a0: Math.PI, da: Math.PI },
    { t: "L", x: c + r, y: c + h }, { t: "A", cx: c, cy: c + h, r, a0: 0, da: Math.PI }, { t: "Z" },
  ]
  return { size, line: shape, dot: shape }
}

// 四隅のかぎ。長押しの間と、行き先に届いたときに、外から寄ってくる
export function cornerArt(half: number, arm: number): Art {
  const size = half * 2 + 20, c = size / 2
  const art: Art = { size, line: [], dot: [] }
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    art.line.push(...seg(c + x * (half - arm), c + y * half, c + x * half, c + y * half), ...seg(c + x * half, c + y * half, c + x * half, c + y * (half - arm)))
  }
  return art
}

// 電池の目盛り。長さは 200
export const CELL = 200
export function cellArt(way: number): Art {
  const size = CELL + 20, c = size / 2, top = c - CELL / 2
  const art: Art = { size, line: seg(c, top, c, top + CELL), dot: [] }
  for (const k of [0, 0.25, 0.5, 0.75, 1]) art.line.push(...seg(c, top + CELL * k, c - 6 * way, top + CELL * k))
  return art
}
