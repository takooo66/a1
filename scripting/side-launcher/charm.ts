// 余白の飾り。真ん中から放射状に伸びる軸に、月や太陽・星・点・棒を、開くたびに違う組み合わせで付ける
// （座標の計算だけ。描くのは launcher.tsx）

import type { Art, Cmd } from "./art"

export const CHARM_AT = 48.75 // 上下の角度。「使った跡」の針と針の間に入る（アプリが 6 個のときは、針の先につながる）

export type Charm = {
  size: number
  at: number // ホイールの中心から、図形の中心まで
  head: Art // 根元
  stem: Art; bar: Cmd[] // 軸と、そばの線・太い棒
  body: Art; soft: Cmd[] // 主役の形と、その内側の薄い線
  orbit: Art // 主役を通る軌道
  star: Cmd[]; tip: Cmd[] // 光る星と、矢じり
}

type Kind = "moon" | "sun" | "delta" | "rhomb"
const rad = (a: number) => (a * Math.PI) / 180

// 組み立てる向き: 原点 = ホイールの中心、+y = 外側、x = 横。最後に、右向き（0 度）の図形に直す
function maker(size: number, at: number, way: number, seed: number) {
  let s = Math.floor(seed * 4294967296) | 0
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  const pick = <T,>(list: T[]): T => list[int(0, list.length - 1)]
  const to = (x: number, y: number) => ({ x: size / 2 + y - at, y: size / 2 - way * x })
  const line = (...p: [number, number][]): Cmd[] => p.map(([x, y], i): Cmd => ({ t: i ? "L" : "M", ...to(x, y) }))
  const shape = (...p: [number, number][]): Cmd[] => [...line(...p), { t: "Z" }]
  const dot = (x: number, y: number, r: number): Cmd => {
    const p = to(x, y)
    return { t: "C", cx: p.x, cy: p.y, r }
  }
  const arc = (x: number, y: number, r: number, a: number, b: number): Cmd[] => {
    const p = to(x, y)
    return [...line([x + r * Math.cos(rad(a)), y + r * Math.sin(rad(a))]), { t: "A", cx: p.x, cy: p.y, r, a0: rad(way * (a - 90)), da: rad(way * (b - a)) }]
  }
  // 軸を横切る線。ダイヤルと中心が同じ弧にする
  const cross = (r: number, half: number) => {
    const d = (half / r) * (180 / Math.PI)
    return arc(0, 0, r, 90 - d, 90 + d)
  }
  // 四つ角の星。画面に対してまっすぐ立てる
  const star = (x: number, y: number, r: number, tilt: number): Cmd[] =>
    shape(...Array.from({ length: 24 }, (_, i): [number, number] => {
      const q = [1, 0.62, 0.36, 0.24, 0.36, 0.62][i % 6] * r, a = rad(i * 15 + tilt)
      return [x + q * Math.cos(a), y + q * Math.sin(a)]
    }))
  const aster = (x: number, y: number, r: number): Cmd[] => [
    ...line([x, y - r * 1.4], [x, y + r * 1.4]), ...line([x - r, y], [x + r, y]),
    ...line([x - r * 0.6, y - r * 0.6], [x + r * 0.6, y + r * 0.6]), ...line([x - r * 0.6, y + r * 0.6], [x + r * 0.6, y - r * 0.6]),
  ]
  const tip = (end: number, long: number, half: number) =>
    shape([0, end - long + 1], [half, end - long * 0.6], [0, end], [-half, end - long * 0.6])
  const beads = (end: number, long: number) => [dot(0, end - long - 9, 0.9), dot(0, end - long - 5, 1.1), dot(0, end - long, 1.8)]

  // 主役の形。gap = 軸の線を抜く所（月の身の中）
  function main(kind: Kind, r: number, side: number): { line: Cmd[]; soft: Cmd[]; gap: [number, number][] } {
    const gap: [number, number][] = []
    if (kind === "moon") {
      const x = side * -r * 0.13, d = r * 0.3, q = r * 0.82
      const turn = pick(side > 0 ? [-35, 35, 60, -60] : [215, 145, 120, 240])
      const c = (d * d + r * r - q * q) / (2 * d), h = Math.sqrt(r * r - c * c)
      const a = Math.atan2(h, c) * (180 / Math.PI), b = Math.atan2(h, c - d) * (180 / Math.PI)
      const ix = x + d * Math.cos(rad(turn)), iy = at + d * Math.sin(rad(turn))
      let from: number | null = null
      for (let y = at - r - 1; y <= at + r + 1; y += 0.5) {
        const inside = Math.hypot(x, y - at) < r && Math.hypot(ix, y - iy) > q
        if (inside && from === null) from = y
        if (!inside && from !== null) { gap.push([from, y]); from = null }
      }
      return { line: [...arc(x, at, r, turn + a, turn + 360 - a), ...arc(ix, iy, q, turn + b, turn + 360 - b)], soft: [], gap }
    }
    if (kind === "sun") {
      const rays: Cmd[] = []
      for (let i = 0; i < 16; i++) {
        const c = Math.cos(rad(i * 22.5)), v = Math.sin(rad(i * 22.5)), q = i % 2 ? 1.2 : 1.34
        if (Math.abs(r * c) > 2) rays.push(...line([r * 1.1 * c, at + r * 1.1 * v], [r * q * c, at + r * q * v])) // 軸と重なる所は抜く
      }
      return { line: [dot(0, at, r), ...rays], soft: [dot(0, at, r * 0.78)], gap }
    }
    const frame = (q: number) => kind === "delta"
      ? shape(...[90, 210, 330].map((a): [number, number] => [r * 1.2 * q * Math.cos(rad(a)), at + r * 1.2 * q * Math.sin(rad(a))]))
      : shape(...[[0, -1], [0.62, 0], [0, 1], [-0.62, 0]].map(([x, y]): [number, number] => [x * r * 1.25 * q, at + y * r * 1.25 * q]))
    return { line: frame(1), soft: frame(0.56), gap }
  }
  const axis = (from: number, end: number, gap: [number, number][]) => {
    const out: Cmd[] = []
    let y = from
    for (const [a, b] of gap) {
      if (a > y) out.push(...line([0, y], [0, a]))
      y = Math.max(y, b)
    }
    return [...out, ...line([0, y], [0, end])]
  }
  const art = (l: Cmd[], d: Cmd[]): Art => ({ size, line: l, dot: d })
  return { rnd, int, pick, to, line, dot, arc, cross, star, aster, tip, beads, main, axis, art }
}

// 上の大きい方。画面の角へ向かう
export function bigCharm(way: number, seed: number): Charm {
  const size = 380, at = 394, end = 476
  const { rnd, int, pick, line, dot, arc, cross, star, aster, tip, beads, main, axis, art } = maker(size, at, way, seed)
  const w = pick([-1, 1]), kind = pick<Kind>(["moon", "moon", "moon", "moon", "sun", "delta", "rhomb"])
  const r = kind === "delta" || kind === "rhomb" ? int(20, 23) : int(23, 26)
  const { line: body, soft, gap } = main(kind, r, w)
  const head = art([
    ...line([-w * 7, 268], [-w * 7, 294], [0, 301]), ...line([w * 6.5, 289], [w * 6.5, 308]),
    ...arc(0, 322, 5, -225, 45), ...line([0, 272], [0, 338]),
  ], [0, 6, 12].map((d) => dot(w * 6.5, 272 + d, 1.2)))
  const out = at + r + 5 // 主役のすぐ外
  const stem = art([
    ...axis(338, end - 18, gap), ...cross(347, 13), ...(rnd() < 0.7 ? cross(352, 7) : []),
    ...cross(out + 18, int(13, 17)), ...cross(out + 22, 9), ...line([w * 7, out + 4], [w * 7, out + 36]),
    ...(rnd() < 0.8 ? aster(w * 20, out + 7, 4) : []), ...aster(-w * 14, out + 36, 3.6),
  ], [dot(0, 338, 2.4), ...beads(end, 18)])
  if (kind !== "delta") {
    const a = int(-20, 20)
    stem.line.push(...arc(0, out, r * 0.66, 20 + a, 150 + a), ...arc(0, out, r * 0.66, 190 + a, 340 + a))
  }
  // 軌道。主役の所は切っておく
  const cut = ((r * 1.5) / at) * (180 / Math.PI), orbit = art([], [])
  for (const [a, b] of [[90 - cut, 90 - int(24, 30)], [90 + cut, 90 + int(20, 27)]]) {
    orbit.line.push(...arc(0, 0, at, a, b))
    orbit.dot.push(dot(at * Math.cos(rad(b)), at * Math.sin(rad(b)), 1.6))
    for (const d of [0, 1.1, 2.2]) {
      const m = rad(a + (b - a) * 0.5 + d)
      orbit.dot.push(dot((at + 6) * Math.cos(m), (at + 6) * Math.sin(m), 1))
    }
  }
  const s = rad(90 - w * (cut + 3.2))
  return {
    size, at, head, stem, bar: line([-w * 8.5, out - 2], [-w * 8.5, out + 25]), body: art(body, []), soft, orbit,
    star: star(at * Math.cos(s), at * Math.sin(s), 8, CHARM_AT), tip: tip(end, 18, 3.2),
  }
}

// 下の小さい方。主役が外側の輪の上に乗る
export function smallCharm(way: number, seed: number): Charm {
  const size = 130, at = 338, end = 382
  const { int, pick, line, dot, cross, star, tip, beads, main, axis, art } = maker(size, at, way, seed)
  const w = pick([-1, 1]), kind = pick<Kind>(["moon", "moon", "moon", "moon", "sun", "rhomb"]), r = int(12, 14)
  const { line: body, soft, gap } = main(kind, r, w)
  const s = rad(90 - w * 5.2)
  return {
    size, at,
    head: art([...line([-w * 6, 282], [-w * 6, 300]), ...cross(308, 8), ...cross(312, 4.5), ...line([0, 284], [0, 322])], [0, 5, 10].map((d) => dot(w * 6, 284 + d, 1))),
    stem: art([...axis(322, end - 12, gap), ...line([w * 6, at + r + 5], [w * 6, at + r + 22])], beads(end, 12)),
    bar: line([-w * 6.5, at + r + 3], [-w * 6.5, at + r + 15]), body: art(body, []), soft, orbit: art([], []),
    star: star(at * Math.cos(s), at * Math.sin(s), 5.4, -CHARM_AT), tip: tip(end, 12, 2.3),
  }
}
