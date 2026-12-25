// 天気のパネルの図形（座標の計算だけ）。扇形のパネル・三角形の模様・横長の数字・天気の記号

import type { Art, Cmd } from "./art"
import type { Kind, SkyName } from "./weather"

const rad = (deg: number) => (deg * Math.PI) / 180

export const DOME_IN = 177 // ホイールの中心からパネルの内側まで
export const DOME_OUT = 320 // 外側まで
export const DOME_STEP = 24 // パネルの間隔（度）
const HALF = 11.35 // パネル 1 枚の半分の角度
export const DOME_MID = (DOME_OUT + DOME_IN * Math.cos(rad(HALF))) / 2 // パネルの真ん中までの距離
const BOX = 152 // パネル 1 枚を描く正方形の大きさ

type Point = [number, number]

// パネルの中の位置。side = 1 は右へ、-1 は左へ開く
const place = (side: number, angle: number, r: number): Point => [
  BOX / 2 + side * (r * Math.cos(rad(angle)) - DOME_MID),
  BOX / 2 + r * Math.sin(rad(angle)),
]
const line = (a: Point, b: Point): Cmd[] => [{ t: "M", x: a[0], y: a[1] }, { t: "L", x: b[0], y: b[1] }]

export type PanelArt = { size: number; shape: Cmd[]; mesh: Cmd[]; rain: Cmd[]; dust: Cmd[] }

export function panelArt(side: number): PanelArt {
  const at = (a: number, r: number) => place(side, a, r)
  const c = { cx: BOX / 2 - side * DOME_MID, cy: BOX / 2 }
  const [a, b, d] = [at(-HALF, DOME_IN), at(-HALF, DOME_OUT), at(HALF, DOME_IN)]
  const start = side > 0 ? -HALF : 180 + HALF
  const sweep = side * 2 * HALF
  const shape: Cmd[] = [
    { t: "M", x: a[0], y: a[1] }, { t: "L", x: b[0], y: b[1] },
    { t: "A", ...c, r: DOME_OUT, a0: rad(start), da: rad(sweep) }, { t: "L", x: d[0], y: d[1] },
    { t: "A", ...c, r: DOME_IN, a0: rad(start + sweep), da: rad(-sweep) }, { t: "Z" },
  ]

  const inside = (x: number, y: number) => {
    const dx = side * (x - c.cx), dy = y - c.cy
    const r = Math.hypot(dx, dy)
    return r > DOME_IN + 0.5 && r < DOME_OUT - 0.5 && Math.abs(Math.atan2(dy, dx)) < rad(HALF - 0.1)
  }
  // 三角形の模様。3 つの向きの平行線を、パネルの中だけ引く
  const mesh: Cmd[] = []
  for (const deg of [0, 60, 120]) {
    const u = [Math.cos(rad(deg)), Math.sin(rad(deg))], v = [-u[1], u[0]]
    for (let k = -8; k <= 8; k++) {
      const p = (t: number): Point => [BOX / 2 + u[0] * t + v[0] * k * 13.86, BOX / 2 + u[1] * t + v[1] * k * 13.86]
      let from: number | null = null
      for (let t = -BOX; t <= BOX; t += 1) {
        const on = inside(...p(t))
        if (on && from === null) from = t
        if (!on && from !== null) {
          if (t - from > 2) mesh.push(...line(p(from), p(t - 1)))
          from = null
        }
      }
    }
  }
  const rain: Cmd[] = []
  const dust: Cmd[] = []
  for (let i = 0; i < 40; i++) {
    const [x, y] = at(-HALF + 1 + ((i * 37) % 97) / 97 * (2 * HALF - 2), DOME_IN + 7 + ((i * 53) % 129))
    if (inside(x, y) && inside(x - 3, y + 8)) rain.push(...line([x, y], [x - 3, y + 7 + (i % 2)]))
    if (i < 32) dust.push({ t: "C", cx: x, cy: y, r: 0.6 + (i % 3) * 0.45 })
  }
  return { size: BOX, shape, mesh, rain, dust }
}

// ---- 動く雨・雪・星 ----

// 流す模様 1 枚。同じものを進む向きと逆（dx, dy 分ずつ）につなぐと、切れ目なく流れる
export type Strip = { size: number; cmds: Cmd[]; dx: number; dy: number }
const SPARE = 60 // 斜めに流れても端が空かないよう、左右に余分に描く幅

function strip(count: number, dx: number, mark: (x: number, y: number, i: number) => Cmd[]): Strip {
  const cmds: Cmd[] = []
  for (let i = 0; i < count; i++) {
    // かたよらずに散らばる並べ方
    const x = ((i * 0.618034) % 1) * (BOX + SPARE * 2) - SPARE
    cmds.push(...mark(x, ((i + 0.5) / count) * BOX, i))
  }
  return { size: BOX, cmds, dx, dy: BOX }
}
export const RAIN_STRIP = strip(64, -57, (x, y, i) => line([x, y], [x - 3, y + 7 + (i % 2)]))
export const SNOW_STRIP = strip(58, -24, (x, y, i) => [{ t: "C", cx: x, cy: y, r: 0.7 + (i % 3) * 0.5 }])

// ---- 数字 ----

const DIGITS: Record<string, Point[][]> = {
  "0": [[[0, 0], [10, 0], [10, 12], [0, 12], [0, 0]]],
  "1": [[[0, 0], [3, 0], [3, 12]]],
  "2": [[[0, 0], [10, 0], [10, 6], [0, 6], [0, 12], [10, 12]]],
  "3": [[[0, 0], [10, 0], [10, 12], [0, 12]], [[2, 6], [10, 6]]],
  "4": [[[0, 0], [0, 7], [10, 7]], [[8, 0], [8, 12]]],
  "5": [[[10, 0], [0, 0], [0, 6], [10, 6], [10, 12], [0, 12]]],
  "6": [[[10, 0], [0, 0], [0, 12], [10, 12], [10, 6], [0, 6]]],
  "7": [[[0, 0], [10, 0], [10, 3], [4, 12]]],
  "8": [[[0, 0], [10, 0], [10, 12], [0, 12], [0, 0]], [[0, 6], [10, 6]]],
  "9": [[[10, 6], [0, 6], [0, 0], [10, 0], [10, 12], [0, 12]]],
  "-": [[[0, 6], [7, 6]]],
}
const wide = (c: string) => (c === "1" ? 3 : c === "-" ? 7 : 10)

// 角を丸めた折れ線
function smooth(pts: Point[], cut: number): Cmd[] {
  const closed = pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]
  const q = closed ? pts.slice(0, -1) : pts
  const out: Cmd[] = []
  const go = (x: number, y: number) => out.push({ t: out.length ? "L" : "M", x, y })
  q.forEach((p, i) => {
    if (!closed && (i === 0 || i === q.length - 1)) return go(...p)
    const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length]
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const ua = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], ub = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb]
    const half = Math.acos(ua[0] * ub[0] + ua[1] * ub[1]) / 2
    const d = Math.min(cut, la / 2, lb / 2)
    const r = d * Math.tan(half)
    const m = Math.hypot(ua[0] + ub[0], ua[1] + ub[1])
    const cx = p[0] + ((ua[0] + ub[0]) / m) * (d / Math.cos(half)), cy = p[1] + ((ua[1] + ub[1]) / m) * (d / Math.cos(half))
    const sx = p[0] + ua[0] * d, sy = p[1] + ua[1] * d
    const a0 = Math.atan2(sy - cy, sx - cx)
    let da = Math.atan2(p[1] + ub[1] * d - cy, p[0] + ub[0] * d - cx) - a0
    if (da > Math.PI) da -= 2 * Math.PI
    if (da < -Math.PI) da += 2 * Math.PI
    go(sx, sy)
    out.push({ t: "A", cx, cy, r, a0, da })
  })
  if (closed) out.push({ t: "Z" })
  return out
}

const numbers = new Map<string, Art>()
// 気温。横長の数字と、丸い「度」。正方形の真ん中に描く
export function numberArt(text: string): Art {
  const old = numbers.get(text)
  if (old) return old
  const size = 90, k = 25 / 12, gap = 3.6
  const chars = [...text].filter((c) => DIGITS[c])
  const total = chars.reduce((w, c) => w + wide(c) + gap, 2)
  let x = size / 2 - (total * k) / 2
  const art: Art = { size, line: [], dot: [] }
  for (const c of chars) {
    for (const pts of DIGITS[c]) {
      art.line.push(...smooth(pts.map(([px, py]): Point => [x + px * k, size / 2 + (py - 6) * k]), 5.2))
    }
    x += (wide(c) + gap) * k
  }
  if (chars.length) art.line.push({ t: "C", cx: x, cy: size / 2 - 10.5, r: 2.6 })
  numbers.set(text, art)
  return art
}

// ---- 天気の記号 ----

function draw(f: (p: { seg: (...pts: Point[]) => void; arc: (r: number, a: number, b: number, x?: number, y?: number) => void; circle: (r: number) => void }) => void): Art {
  const size = 40, c = size / 2, art: Art = { size, line: [], dot: [] }
  f({
    seg: (...pts) => pts.forEach(([x, y], i) => art.line.push({ t: i ? "L" : "M", x: c + x, y: c + y })),
    arc: (r, a, b, x = 0, y = 0) => art.line.push(
      { t: "M", x: c + x + r * Math.cos(rad(a)), y: c + y + r * Math.sin(rad(a)) },
      { t: "A", cx: c + x, cy: c + y, r, a0: rad(a), da: rad(b - a) },
    ),
    circle: (r) => art.line.push({ t: "C", cx: c, cy: c, r }),
  })
  return art
}
type Pen = Parameters<Parameters<typeof draw>[0]>[0]
const cloud = (p: Pen, x: number, y: number, k = 1) => {
  p.arc(5 * k, 90, 262, x - 7 * k, y + 2 * k)
  p.arc(7 * k, 205, 344, x - 1.2 * k, y - 2 * k)
  p.arc(5 * k, -96, 90, x + 6.5 * k, y + 2 * k)
  p.seg([x - 7 * k, y + 7 * k], [x + 6.5 * k, y + 7 * k])
}
const rays = (p: Pen, from: number, to: number, step: number, r0: number, r1: number, x = 0, y = 0) => {
  for (let a = from; a <= to; a += step) {
    const c = Math.cos(rad(a)), s = Math.sin(rad(a))
    p.seg([x + r0 * c, y + r0 * s], [x + r1 * c, y + r1 * s])
  }
}

// 三日月。2 つの円の交点をつなぐ
function crescent(): Art {
  const size = 40, c = size / 2, R = 11, r = 9, ox = 5, oy = -4.5
  const d = Math.hypot(ox, oy), way = Math.atan2(oy, ox)
  const A = Math.acos((d * d + R * R - r * r) / (2 * d * R)), B = Math.acos((d * d + r * r - R * R) / (2 * d * r))
  return {
    size,
    dot: [],
    line: [
      { t: "M", x: c + R * Math.cos(way + A), y: c + R * Math.sin(way + A) },
      { t: "A", cx: c, cy: c, r: R, a0: way + A, da: 2 * (Math.PI - A) },
      { t: "A", cx: c + ox, cy: c + oy, r, a0: way + Math.PI + B, da: -2 * B },
      { t: "Z" },
    ],
  }
}

export const ICONS: Record<Kind | "moon", Art> = {
  sun: draw((p) => {
    p.circle(7)
    rays(p, 0, 315, 45, 10.5, 14.5)
  }),
  part: draw((p) => {
    p.arc(5, 168, 372, 6, -6)
    rays(p, -160, -20, 35, 8, 11.5, 6, -6)
    cloud(p, -2, 4, 0.95)
  }),
  cloud: draw((p) => cloud(p, 0, 0, 1.15)),
  rain: draw((p) => {
    cloud(p, 0, -4)
    for (const x of [-6, 0, 6]) p.seg([x, 7], [x - 2.5, 13])
  }),
  storm: draw((p) => {
    cloud(p, 0, -4)
    p.seg([2, 5], [-2, 10], [2, 10], [-2, 15])
  }),
  snow: draw((p) => {
    for (let a = 0; a < 360; a += 60) {
      const at = (x: number, y: number): Point => [x * Math.cos(rad(a)) - y * Math.sin(rad(a)), x * Math.sin(rad(a)) + y * Math.cos(rad(a))]
      p.seg(at(0, 0), at(0, -13))
      p.seg(at(-3, -11), at(0, -8), at(3, -11))
    }
  }),
  moon: crescent(),
}
// ---- 内側の輪 ----

export function domeRing(): Art {
  const size = 350, c = size / 2, art: Art = { size, line: [], dot: [] }
  for (let a = 0; a < 360; a += 2.4) {
    art.line.push(
      { t: "M", x: c + 171.5 * Math.cos(rad(a)), y: c + 171.5 * Math.sin(rad(a)) },
      { t: "A", cx: c, cy: c, r: 171.5, a0: rad(a), da: rad(1.35) },
    )
  }
  return art
}

// ---- 空の色 ----

export const SKIES: Record<SkyName, string[]> = {
  sun: ["#2E6FB8", "#7FB4E0", "#F6D9A0"],
  dawn: ["#5B6FA8", "#D9A7A0", "#F7D3A0"],
  dusk: ["#3C4C8C", "#B987B0", "#F4A56B"],
  part: ["#48679A", "#9FB3D0", "#EBCFA8"],
  cloud: ["#4B566B", "#7E8AA0", "#A9B3C4"],
  rain: ["#22344F", "#46617F", "#7391A8"],
  storm: ["#1D2238", "#4A4C74", "#8C86A8"],
  moon: ["#0B1030", "#26306A", "#5A5AA0"],
  snow: ["#5E7A9C", "#A8BFD6", "#DCE7F2"],
  none: ["#1A2030", "#1A2030", "#1A2030"],
}
