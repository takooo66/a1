// 真ん中を長押しして、4 つの点を順になぞるコマンド。点の場所と、順番の判定（計算だけ）

import type { Art, Cmd } from "./art"

export type Spot = { x: number; y: number }
export type NodeName = "hub" | "top" | "far" | "bottom"
export type Command = { id: "plan" | "weather"; name: string; path: NodeName[] }

export const CIRCLE = 120 // 4 つの点が乗る円の半径。円はホイールの中心を通る
export const HOLD = 380 // 長押しとみなすまで（ミリ秒）
export const CHARGE = 110 // 長押しの途中の輪を出し始めるまで
export const LINGER = 4000 // 長押しだけで指を離したとき、なぞるのを待つ時間
const HIT = 38 // 指がここまで近づいたら、点を通ったとみなす

// ホイールの中心から見た位置（左から出しているとき。右のときは左右が逆）
const NODES: Record<NodeName, Spot> = {
  hub: { x: 0, y: 0 },
  top: { x: CIRCLE, y: -CIRCLE },
  far: { x: CIRCLE * 2, y: 0 },
  bottom: { x: CIRCLE, y: CIRCLE },
}
export const NODE_NAMES = Object.keys(NODES) as NodeName[]
export const nodeAt = (name: NodeName, way: number): Spot => ({ x: NODES[name].x * way, y: NODES[name].y })

export const COMMANDS: Command[] = [
  { id: "plan", name: "予定", path: ["hub", "top", "far", "bottom"] },
  { id: "weather", name: "天気", path: ["hub", "bottom", "far", "top"] },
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

// ---- 図形（円の中心が真ん中） ----

const SIZE = 320
const C = SIZE / 2
const on = (deg: number, r: number) => ({ x: C + r * Math.cos((deg * Math.PI) / 180), y: C + r * Math.sin((deg * Math.PI) / 180) })
const seg = (a: Spot, b: Spot): Cmd[] => [{ t: "M", ...a }, { t: "L", ...b }]

// 魔法陣。回りながら出てくる外側と、止まっている内側
export function circleArt(): { outer: Art; inner: Art } {
  const outer: Art = { size: SIZE, line: [], dot: [] }
  outer.line.push({ t: "C", cx: C, cy: C, r: CIRCLE + 20 })
  for (let a = 0; a < 360; a += 5) outer.line.push(...seg(on(a, CIRCLE + 24), on(a, CIRCLE + (a % 45 ? 27 : 33))))
  for (let a = 22.5; a < 360; a += 45) outer.dot.push({ t: "C", cx: on(a, CIRCLE + 12).x, cy: on(a, CIRCLE + 12).y, r: 1.3 })
  const inner: Art = { size: SIZE, line: [], dot: [] }
  inner.line.push({ t: "C", cx: C, cy: C, r: CIRCLE }, { t: "C", cx: C, cy: C, r: 46 }, { t: "C", cx: C, cy: C, r: 42 })
  for (let a = 0; a < 360; a += 90) {
    // 点と点を結ぶ案内の点線
    const p = on(a, CIRCLE), q = on(a + 90, CIRCLE)
    for (let k = 3; k < 21; k++) {
      const t = k / 24, u = (k + 0.45) / 24
      inner.line.push(...seg({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }, { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }))
    }
    inner.line.push(...seg(on(a, 46), on(a, CIRCLE - 16)))
  }
  return { outer, inner }
}

// 完成したときに光る形（四角と十字の星）
export function sealArt(): Art {
  const seal: Art = { size: SIZE, line: [], dot: [] }
  for (let a = 0; a < 360; a += 90) {
    seal.line.push(...seg(on(a, CIRCLE), on(a + 90, CIRCLE)))
    seal.line.push(...seg(on(a, CIRCLE), on(a + 45, 30)), ...seg(on(a + 45, 30), on(a + 90, CIRCLE)))
  }
  return seal
}

// 点の印。輪とひし形
export function nodeArt(): Art {
  const s = 44, c = s / 2
  const mark: Art = { size: s, line: [{ t: "C", cx: c, cy: c, r: 13 }], dot: [] }
  mark.dot.push({ t: "M", x: c, y: c - 5 }, { t: "L", x: c + 5, y: c }, { t: "L", x: c, y: c + 5 }, { t: "L", x: c - 5, y: c }, { t: "Z" })
  for (const a of [45, 135, 225, 315]) {
    const k = Math.SQRT1_2 * (a === 45 || a === 315 ? 1 : -1), m = Math.SQRT1_2 * (a < 180 ? 1 : -1)
    mark.line.push(...seg({ x: c + 16 * k, y: c + 16 * m }, { x: c + 20 * k, y: c + 20 * m }))
  }
  return mark
}
