// 使った跡の図形。よく開くアプリほど、外側の斜めの板が増えて伸びる（座標の計算だけ。描くのは launcher.tsx）

import type { Art, Cmd } from "./art"

export const TRAIL = 130 // 1 つ分の図形の大きさ
export const TRAIL_MID = 50 // 根元から、図形の中心まで
export const TRAIL_AT = 252 // ホイールの中心から根元まで
export const LEAN = 50 // 外向きから、どれだけ傾けるか（度）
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
  solid: Cmd[] // 根元の板と太い線
  main: Cmd[]; soft: Cmd[]; rim: Cmd[] // 太い板、薄い板、その縁
  fine: Art // 横切る線、点の並び、破線
}

const rad = (a: number) => (a * Math.PI) / 180
const SKEW = 0.9 // 板の端の切り口の傾き
type P = [u: number, t: number] // u = 根元から先へ（長さに対する割合）、t = 横へのずれ

// 右向きに組み立てる。way = -1 なら上下を逆にして、右から出したときに左右の鏡になるようにする
function build(step: number, way: number): Trail {
  const v = step / STEPS
  const long = 45 + v * 43, wide = 0.7 + v * 0.27
  const n = v < 0.15 ? 1 : v < 0.3 ? 2 : v < 0.5 ? 3 : v < 0.8 ? 4 : 5
  const at = ([u, t]: P) => ({ x: TRAIL / 2 - TRAIL_MID + u * long + SKEW * t * wide, y: TRAIL / 2 - way * t * wide })
  const line = (...p: P[]): Cmd[] => p.map((q, i): Cmd => ({ t: i ? "L" : "M", ...at(q) }))
  const slab = (u0: number, u1: number, t0: number, t1: number): Cmd[] =>
    [...line([u0, t0], [u1, t0], [u1, t1], [u0, t1]), { t: "Z" }]
  const solid: Cmd[] = [], main: Cmd[] = [], soft: Cmd[] = [], rim: Cmd[] = []
  const fine: Art = { size: TRAIL, line: [], dot: [] }
  const dot = (u: number, t: number, r: number) => {
    const p = at([u, t])
    fine.dot.push({ t: "C", cx: p.x, cy: p.y, r })
  }
  const pale = (u0: number, u1: number, t0: number, t1: number) => {
    soft.push(...slab(u0, u1, t0, t1))
    rim.push(...slab(u0, u1, t0, t1))
  }

  // 1: 根元の板と線
  solid.push(...slab(0, 0.24, -1.8, 1.8), ...(n > 2 ? slab(0.24, 0.74, -0.4, 1.6) : slab(0.24, 1, -0.1, 1.3)))
  // 2: 小さいかけら
  if (n > 1) solid.push(...slab(0.2, 0.31, 4.6, 6))
  // 3: 太い板と薄い板
  if (n > 2) {
    main.push(...slab(0.4, 0.9, -9.5, -4))
    rim.push(...slab(0.4, 0.9, -9.5, -4))
    solid.push(...slab(0.24, 0.4, -6.8, -5.2))
    fine.line.push(...line([0.9, -5.4], [1.04, -5.4]))
    pale(0.22, 0.52, -12.6, -9.5)
  }
  // 4: 横切る線と点の並び
  if (n > 3) {
    solid.push(...slab(0.34, 0.46, 3.9, 6.6), ...slab(0.94, 1.02, 3.9, 7))
    fine.line.push(...line([0.46, 5], [0.94, 5]), ...line([0.86, 1.5], [0.86, 15]))
    ;[0.5, 0.56, 0.62, 0.68].slice(0, n - 1).forEach((u, k) => {
      fine.line.push(...line([u, -2.5], [u, 12]))
      for (let j = 0; j <= k; j++) dot(u, 15.5 + j * 3.8, 0.95)
    })
  }
  // 5: 点の入った大きい板、破線、斜線の入った小さい板
  if (n > 4) {
    pale(0.46, 0.8, -25, -14.5)
    pale(0.84, 0.98, -15.5, -12.6)
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) dot(0.5 + i * 0.05, -23 + j * 2.5, 0.5)
    for (const u of [0.76, 0.93]) for (const t of [-3, -0.4, 2.2]) fine.line.push(...line([u, t], [u, t + 1.4]))
    fine.line.push(...slab(0.78, 0.85, 18.5, 27), ...line([0.78, 29.5], [0.84, 29.5]), ...line([0.79, 32], [0.82, 32]))
    for (const t of [20.2, 21.9, 23.6, 25.3]) fine.line.push(...line([0.78, t], [0.85, t]))
  }
  return { solid, main, soft, rim, fine }
}

// 同じ段階の図形は 1 回だけ作る
const made = new Map<string, Trail>()
export function trailArt(step: number, way: number): Trail {
  const key = `${step}/${way}`
  if (!made.has(key)) made.set(key, build(step, way))
  return made.get(key)!
}

// 根元をつなぐ点線の帯の、アプリ 1 つ分。seat = アプリの間隔（度）
export const BAND_AT = 242
export function bandArt(size: number, seat: number): Cmd[] {
  const cell = seat / 13
  const at = (a: number, r: number) => ({ x: size / 2 - BAND_AT + r * Math.cos(rad(a)), y: size / 2 + r * Math.sin(rad(a)) })
  // 1 こまは小さいので、弧ではなくまっすぐな線でつなぐ
  return Array.from({ length: 13 }, (_, i) => (i - 6.5) * cell).flatMap((a): Cmd[] => {
    const b = a + cell - 0.28
    a += 0.28
    return [{ t: "M", ...at(a, 239) }, { t: "L", ...at(a, 246) }, { t: "L", ...at(b, 246) }, { t: "L", ...at(b, 239) }, { t: "Z" }]
  })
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
