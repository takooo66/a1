// 使った跡の図形。よく開くアプリほど、外側の板が増えて、針と折れ線が伸びる（座標の計算だけ。描くのは launcher.tsx）
// コマンドの画面と同じ部品（点線の帯・半透明の板・針・先が丸や角の折れ線）でそろえている

import type { Art, Cmd } from "./art"

export const TRAIL = 104 // 1 つ分の図形の大きさ
export const TRAIL_AT = 281 // ホイールの中心から、図形の中心まで
const STEPS = 12 // 使った量の段階。図形を使い回せるように、細かくしすぎない
const FULL = 8 // いちばん使うアプリでも、この回数までは伸びきらない
const BRIGHT = 3 // この回数から、いちばん使うアプリを光らせる

export type Mark = { step: number; top: boolean } // step 0 = まだ使っていない
export const NO_MARK: Mark = { step: 0, top: false }

// 同じページのアプリの中で比べる
export function marksOf(uses: number[]): Mark[] {
  const most = Math.max(0, ...uses)
  const top = most >= BRIGHT ? uses.indexOf(most) : -1
  return uses.map((n, i) => ({
    step: n > 0 ? Math.max(1, Math.round(STEPS * Math.pow(n / Math.max(most, FULL), 0.8))) : 0,
    top: i === top,
  }))
}

export type Trail = {
  strong: Cmd[]; weak: Cmd[]; edge: Cmd[] // 根元の帯と板、細い弧と目盛り
  slabs: Cmd[] // 外へ伸びる板
  needle: Art // 針と折れ線
}

const rad = (a: number) => (a * Math.PI) / 180

// 右向き（0 度）に組み立てる。way = -1 なら上下を逆にして、右から出したときに左右の鏡になるようにする
function build(step: number, way: number, seat: number): Trail {
  const v = step / STEPS
  const at = (a: number, r: number) => ({ x: TRAIL / 2 + r * Math.cos(rad(a)) - TRAIL_AT, y: TRAIL / 2 + way * r * Math.sin(rad(a)) })
  const O = { cx: TRAIL / 2 - TRAIL_AT, cy: TRAIL / 2 }
  const line = (...p: [number, number][]): Cmd[] => p.map(([a, r], i): Cmd => ({ t: i ? "L" : "M", ...at(a, r) }))
  const shape = (...p: [number, number][]): Cmd[] => [...line(...p), { t: "Z" }]
  const arc = (r: number, a: number, b: number): Cmd => ({ t: "A", ...O, r, a0: rad(a * way), da: rad((b - a) * way) })
  const plate = (r0: number, r1: number, a: number, b: number): Cmd[] =>
    [...line([a, r0], [a, r1]), arc(r1, a, b), { t: "L", ...at(b, r0) }, arc(r0, b, a), { t: "Z" }]
  const dot = (a: number, r: number, k: number): Cmd => {
    const p = at(a, r)
    return { t: "C", cx: p.x, cy: p.y, r: k }
  }
  const strong: Cmd[] = [], weak: Cmd[] = [], edge: Cmd[] = [], slabs: Cmd[] = []
  const needle: Art = { size: TRAIL, line: [], dot: [] }

  // 点線の帯。となりのアプリの帯とつながる
  const cell = seat / 13
  for (let i = 0; i < 13; i++) {
    const a = (i - 6.5) * cell
    const lit = step > 0 && Math.abs(a + cell / 2) < 1.4 + v * 7.6
    ;(lit ? strong : weak).push(...plate(239, 246, a + 0.28, a + cell - 0.28))
  }
  if (!step) return { strong, weak, edge, slabs, needle }

  const w = 2 + v * 6.6 // 広がり（片側の角度）
  const n = v < 0.12 ? 1 : v < 0.27 ? 2 : v < 0.5 ? 3 : v < 0.8 ? 4 : 5
  strong.push(...plate(249, 257, -w, -w * 0.12), ...plate(249, 257, w * 0.62, w))
  weak.push(...plate(249, 257, w * 0.04, w * 0.5))
  edge.push(...line([-w - 0.8, 260]), arc(260, -w - 0.8, w + 0.8))
  for (let d = -w; d <= w; d += 1.1) if (Math.abs(d) > 1) edge.push(...line([d, 261.5], [d, 265]))

  const all = [[-0.72, 2.1, 1], [0.74, 1.7, 0.8], [-0.36, 1.1, 0.62], [0.4, 0.9, 0.9]]
  if (n > 1) all.slice(0, n - 1).forEach(([d, wide, long], k) => {
    const from = 268 + (k % 2) * 5
    slabs.push(...plate(from, Math.min(320, from + (8 + v * 44) * long), d * w - wide / 2, d * w + wide / 2))
  })

  const bend = (a: number, turn: number, r1: number, r2: number) =>
    needle.line.push(...line([a, 260], [a, r1], [a + turn, r1 + 6], [a + turn, r2]))
  if (n > 2) {
    bend(w * 0.2, 1.5, 266, 274 + v * 22)
    needle.dot.push(dot(w * 0.2 + 1.5, 275.5 + v * 22, 1.8))
  }
  if (n > 3) {
    const a = -w * 0.15 - 1.7, r = 285.5 + v * 20
    bend(-w * 0.15, -1.7, 270, r - 1.5)
    needle.dot.push(...shape([a - 0.45, r - 1.9], [a + 0.45, r - 1.9], [a + 0.45, r + 1.9], [a - 0.45, r + 1.9]))
  }
  if (n > 4) {
    const a = w * 0.62 + 2.1
    bend(w * 0.62, 2.1, 272, 298)
    needle.line.push(dot(a, 302, 4))
    needle.dot.push(dot(a, 302, 2))
  }
  if (n === 1) needle.dot.push(dot(0, 266, 1.3))
  else {
    const tip = [280, 292, 304, 322][n - 2], wide = tip - (9 + v * 24), half = 0.28 + v * 0.34
    needle.line.push(...line([0, 260], [0, tip]))
    needle.dot.push(...shape([0, wide - 7 - v * 5], [-half, wide], [0, tip], [half, wide]))
  }
  return { strong, weak, edge, slabs, needle }
}

// 同じ段階の図形は 1 回だけ作る。seat = アプリの間隔（度）
const made = new Map<string, Trail>()
export function trailArt(step: number, way: number, seat: number): Trail {
  const key = `${step}/${way}/${seat}`
  if (!made.has(key)) made.set(key, build(step, way, seat))
  return made.get(key)!
}

// いちばん使うアプリを囲む輪。コマンドの画面の「予定」と同じ形
export function crownArt(size: number): { plates: Cmd[]; ring: Art } {
  const c = size / 2, R = c - 4
  const on = (a: number, r: number) => ({ x: c + r * Math.cos(rad(a)), y: c + r * Math.sin(rad(a)) })
  const plates = [45, 135, 225, 315].flatMap((m): Cmd[] => [
    { t: "M", ...on(m - 30, R - 6.3) }, { t: "L", ...on(m - 30, R - 2.9) },
    { t: "A", cx: c, cy: c, r: R - 2.9, a0: rad(m - 30), da: rad(60) }, { t: "L", ...on(m + 30, R - 6.3) },
    { t: "A", cx: c, cy: c, r: R - 6.3, a0: rad(m + 30), da: rad(-60) }, { t: "Z" },
  ])
  const gems = [0, 90, 180, 270].flatMap((a): Cmd[] => {
    const p = on(a, R)
    return [{ t: "M", x: p.x, y: p.y - 3 }, { t: "L", x: p.x + 3, y: p.y }, { t: "L", x: p.x, y: p.y + 3 }, { t: "L", x: p.x - 3, y: p.y }, { t: "Z" }]
  })
  return { plates, ring: { size, line: [{ t: "C", cx: c, cy: c, r: R }], dot: gems } }
}
