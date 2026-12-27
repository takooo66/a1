// 使った跡の図形。よく開くアプリほど部品が増えて、余白の飾りと同じ形に育つ（座標の計算だけ。描くのは launcher.tsx）

import type { Art, Cmd } from "./art"
import { Kind, maker } from "./charm"

export const TRAIL = 104 // 1 つ分の図形の大きさ
export const TRAIL_AT = 281 // ホイールの中心から、図形の中心まで。主役の形がここに来る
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

// アプリごとの印。いつも同じ形になるように、開く先から決める。となりと同じ形になるときだけ、次の形にずらす
export type Emblem = { kind: Kind; side: number }
const KINDS: Kind[] = ["moon", "rhomb", "sun", "delta"]
export function emblemsOf(urls: string[]): Emblem[] {
  let last = -1
  return urls.map((url) => {
    let n = 7
    for (const c of url) n = (n * 31 + c.charCodeAt(0)) >>> 0
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0
    let k = (n >>> 8) % KINDS.length
    if (k === last) k = (k + 1) % KINDS.length
    last = k
    return { kind: KINDS[k], side: (n >>> 16) % 2 ? 1 : -1 }
  })
}

export type Trail = {
  base: Cmd[] // となりのアプリとつながる、細い目盛り
  stem: Art // 軸と、そばの線・刃
  body: Art; pale: Cmd[] // 主役の形と、薄く塗る面
  tip: Cmd[] // 矢じり
}

const rad = (a: number) => (a * Math.PI) / 180

// 使うほど、余白の飾り（charm.ts）と同じ形に近づく。way = -1 なら、右から出したときに左右の鏡になる
function build(step: number, way: number, seat: number, { kind, side: w }: Emblem): Trail {
  const v = step / STEPS
  const { line, dot, arc, cross, blade, tip, main, axis, art } = maker(TRAIL, TRAIL_AT, way, 0)
  const base = arc(0, 0, 241, 90 - seat / 2, 90 + seat / 2)
  for (let i = 0; i < 9; i++) {
    const a = rad(90 + ((i - 4) * seat) / 9), far = i === 4 ? 246 : 243.5
    base.push(...line([241 * Math.cos(a), 241 * Math.sin(a)], [far * Math.cos(a), far * Math.sin(a)]))
  }
  if (!step) return { base, stem: art([], []), body: art([], []), pale: [], tip: [] }

  const stem = art([...cross(262, 5 + v * 7)], [])
  if (v > 0.12) stem.line.push(...line([-w * 4.5, 244], [-w * 4.5, 253], [0, 257.5]))
  if (v > 0.2) stem.dot.push(...[0, 4, 8].map((d) => dot(w * 4.2, 246 + d, 0.9)))
  if (v > 0.45) stem.line.push(...cross(265, 3 + v * 3))
  if (v < 0.3) {
    const long = 9 + v * 18, end = 268 + v * 24 + long
    stem.line.push(...axis(241, end - long, []))
    return { base, stem, body: art([], []), pale: [], tip: tip(end, long, 1.2 + v) }
  }
  const r = 7.5 + v * 5.5
  const out = TRAIL_AT + r * (kind === "moon" ? 1 : kind === "sun" ? 0.86 : 1.3)
  const long = 11 + v * 13, end = out + 2 + long
  const { line: shape, fill, pale, gap } = main(kind, r, w, w > 0 ? 50 : 130)
  stem.line.push(...axis(241, end - long, gap))
  if (v > 0.5) {
    stem.dot.push(...blade(-w * (3.5 + v * 2), out - 2, out + 8 + v * 13, 0.8 + v * 0.4))
    stem.line.push(...line([w * (3 + v * 1.5), out + 3], [w * (3 + v * 1.5), out + 8 + v * 8]))
  }
  return { base, stem, body: art(shape, fill), pale, tip: tip(end, long, 1.2 + v) }
}

// 同じ形は 1 回だけ作る。seat = アプリの間隔（度）
const made = new Map<string, Trail>()
export function trailArt(step: number, way: number, seat: number, emblem: Emblem): Trail {
  const key = `${step}/${way}/${seat}/${emblem.kind}/${emblem.side}`
  if (!made.has(key)) made.set(key, build(step, way, seat, emblem))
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
