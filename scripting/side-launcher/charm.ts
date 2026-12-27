// 余白の飾り。真ん中から放射状に伸びる軸に、月や太陽・星・刃を、開くたびに違う組み合わせで付ける
// （座標の計算だけ。描くのは launcher.tsx）

import type { Art, Cmd } from "./art"

export const CHARM_AT = 48.75 // 上下の角度。「使った跡」の針と針の間に入る（アプリが 6 個のときは、針の先につながる）

export type Charm = {
  size: number
  at: number // ホイールの中心から、図形の中心まで
  head: Art // 根元
  stem: Art // 軸と、そばの線・刃
  body: Art; pale: Cmd[] // 主役の形と、薄く塗る面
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
  // 縦に長い、鋭い星。画面に対してまっすぐ立てる
  const star = (x: number, y: number, r: number, tilt: number): Cmd[] =>
    shape(...Array.from({ length: 24 }, (_, i): [number, number] => {
      const q = [1, 0.46, 0.2, 0.12, 0.2, 0.46][i % 6] * r * (i % 12 < 3 || i % 12 > 9 ? 1.3 : 0.62), a = rad(i * 15 + tilt)
      return [x + q * Math.cos(a), y + q * Math.sin(a)]
    }))
  // 両端の尖った細い刃
  const blade = (x: number, from: number, end: number, half: number) =>
    shape([x, from], [x + half, from + (end - from) * 0.3], [x, end], [x - half, from + (end - from) * 0.3])
  const tip = (end: number, long: number, half: number) =>
    shape([0, end - long], [half, end - long * 0.72], [0, end], [-half, end - long * 0.72])
  const beads = (end: number, long: number) => [dot(0, end - long - 7, 0.8), dot(0, end - long - 3.5, 1.1)]

  // 主役の形。gap = 軸の線を抜く所（月の身の中）
  function main(kind: Kind, r: number, side: number): { line: Cmd[]; fill: Cmd[]; pale: Cmd[]; gap: [number, number][] } {
    const gap: [number, number][] = []
    if (kind === "moon") {
      const x = side * -r * 0.13, d = r * 0.24, q = r * 0.89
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
      // 外の弧から内の弧へ一筆でつないで、角を尖らせる
      const back = arc(ix, iy, q, turn + 360 - b, turn + b).slice(1)
      const line: Cmd[] = [...arc(x, at, r, turn + a, turn + 360 - a), ...back, { t: "Z" }]
      return { line, fill: [], pale: line, gap }
    }
    if (kind === "sun") {
      const rays: Cmd[] = []
      for (let i = 0; i < 16; i++) {
        const a = i * 22.5, c = Math.cos(rad(a)), long = r * (i % 2 ? 1.16 : 1.5)
        if (Math.abs(r * c) < 2) continue // 軸と重なる所は抜く
        const p = (q: number, turn: number): [number, number] => [q * Math.cos(rad(a + turn)), at + q * Math.sin(rad(a + turn))]
        rays.push(...shape(p(r * 0.98, -3.4), p(long, 0), p(r * 0.98, 3.4)))
      }
      return { line: [dot(0, at, r * 0.86)], fill: rays, pale: [], gap }
    }
    // 縦に長い刃。片側だけ塗って、面が折れて見えるようにする
    const wide = r * (kind === "delta" ? 0.62 : 0.46), low = at - r * 1.3, mid = kind === "delta" ? at - r * 0.85 : at - r * 0.1, high = at + r * 1.3
    const root = kind === "delta" ? at - r * 0.5 : low
    return {
      line: shape([0, root], [wide, mid], [0, high], [-wide, mid]), fill: [],
      pale: shape([0, root], [side * wide, mid], [0, high]), gap,
    }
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
  return { rnd, int, pick, to, line, dot, arc, cross, star, blade, tip, beads, main, axis, art }
}

// 上の大きい方。画面の角へ向かう
export function bigCharm(way: number, seed: number): Charm {
  const size = 390, at = 394, end = 484
  const { rnd, int, pick, line, dot, arc, cross, star, blade, tip, beads, main, axis, art } = maker(size, at, way, seed)
  const w = pick([-1, 1]), kind = pick<Kind>(["moon", "moon", "moon", "moon", "sun", "delta", "rhomb"])
  const r = kind === "moon" ? int(24, 27) : int(20, 22)
  const { line: body, fill, pale, gap } = main(kind, r, w)
  const head = art([
    ...line([-w * 6, 268], [-w * 6, 298], [0, 306]), ...line([w * 5.5, 290], [w * 5.5, 318]), ...line([0, 272], [0, 338]),
  ], [0, 5, 10].map((d) => dot(w * 5.5, 274 + d, 1)))
  const out = at + r * 1.3 // 主役のすぐ外
  const stem = art([
    ...axis(338, end - 34, gap), ...cross(347, 15), ...(rnd() < 0.7 ? cross(351, 7) : []), ...cross(out + 14, int(10, 14)),
    ...line([w * 5.5, out + 2], [w * 5.5, out + 34]),
  ], [
    ...blade(0, 329, 345, 2.2), ...beads(end, 34), ...blade(-w * 7.5, out - 8, out + 30, 1.5),
    ...(rnd() < 0.8 ? star(w * 17, out + 5, 4.6, CHARM_AT) : []), ...star(-w * 15, out + 26, 3.8, CHARM_AT),
  ])
  // 軌道。主役の所は切っておく
  const cut = ((r * 1.5) / at) * (180 / Math.PI), orbit = art([], [])
  for (const [a, b] of [[90 - cut, 90 - int(24, 30)], [90 + cut, 90 + int(20, 27)]]) {
    orbit.line.push(...arc(0, 0, at, a, b))
    orbit.dot.push(dot(at * Math.cos(rad(b)), at * Math.sin(rad(b)), 1.4))
    for (const d of [0, 1.1, 2.2]) {
      const m = rad(a + (b - a) * 0.5 + d)
      orbit.dot.push(dot((at + 6) * Math.cos(m), (at + 6) * Math.sin(m), 0.9))
    }
  }
  const s = rad(90 - w * (cut + 3.2))
  return {
    size, at, head, stem, body: art(body, fill), pale, orbit,
    star: star(at * Math.cos(s), at * Math.sin(s), 10, CHARM_AT), tip: tip(end, 34, 2.7),
  }
}

// 下の小さい方。主役が外側の輪の上に乗る
export function smallCharm(way: number, seed: number): Charm {
  const size = 130, at = 338, end = 384
  const { int, pick, line, dot, cross, star, blade, tip, beads, main, axis, art } = maker(size, at, way, seed)
  const w = pick([-1, 1]), kind = pick<Kind>(["moon", "moon", "moon", "moon", "sun", "rhomb"]), r = kind === "moon" ? int(13, 14) : int(10, 12)
  const { line: body, fill, pale, gap } = main(kind, r, w)
  const s = rad(90 - w * 5.2)
  return {
    size, at,
    head: art([...line([-w * 5, 280], [-w * 5, 301]), ...cross(308, 9), ...cross(311.5, 4.5), ...line([0, 284], [0, 322])], [0, 4.5, 9].map((d) => dot(w * 5, 285 + d, 0.9))),
    stem: art([...axis(322, end - 19, gap), ...line([w * 5, at + r + 4], [w * 5, at + r + 22])], [...beads(end, 19), ...blade(-w * 5.5, at + r, at + r + 19, 1.2)]),
    body: art(body, fill), pale, orbit: art([], []),
    star: star(at * Math.cos(s), at * Math.sin(s), 7, -CHARM_AT), tip: tip(end, 19, 2),
  }
}
