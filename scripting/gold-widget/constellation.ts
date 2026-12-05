// 星座のスタイル：点と細い線だけの、静かな画面。小さな白抜きの玉が、点から点へ線をたどって進む
// 幾何学模様（pattern.ts）と同じ Drawing を作るので、表示は view.tsx がそのまま行う
//
// 動きはどれも回転だけで作る（軽く、なめらか）：
//   - 道の線：点と点を結ぶ、ゆるい弧（だ円の半分）。玉は点の近くでゆっくり、まん中で速く進み、点で次の線へ向きを変える
//     どの線も同じ周期で、となりの線と半周ずれて動くので、玉は 1 本おきに並んで、そろって「ぽん、ぽん」と進む
//   - 往復：まっすぐな線の上を、玉が両端の点のあいだで行き来する（両端でゆっくり）
//   - てこ：白抜きの点を軸に、細い線がゆっくり回る
//   - 枝：道の点から、止まった線で小さな点へつながる（星座の枝）
// 点の並びは毎回ランダム（参考の絵をなぞらない）

import { Cmd, Drawing, Star, Theme, themeFor } from "./pattern"

// mode: "pattern"（幾何学模様だけ）/ "constellation"（星座だけ）/ "alternate"（1 時間ごとに交代。奇数の時は星座）
// ウィジェットのパラメータに「星座」「constellation」「模様」「pattern」と入れると、そちらが優先される
export const STYLE: { mode: "pattern" | "constellation" | "alternate" } = { mode: "alternate" }

// period: 玉が 2 本の線を進む秒数（1 本は半分）/ segs: 道の線の本数（偶数にそろえる）/ ball: 玉の半径
// gap: 線と点のあいだのすき間 / bend: 弧のふくらみ（線の長さの半分に対する割合）/ minBend: ふくらみの最小（pt）
//   玉は、行きは弧の上を、帰りは見えない反対側を通る。ふくらみが小さすぎると、点の近くで帰りの玉が見えてしまうので、最小を決めてある/ pingpong・levers・spurs: 往復・てこ・枝の数
export const CONSTELLATION = {
  period: 5,
  segs: [6, 9] as [number, number],
  ball: 2.6,
  gap: 4.5,
  bend: [0.12, 0.22] as [number, number],
  minBend: 6.5,
  pingpong: [1, 2] as [number, number],
  levers: [1, 1] as [number, number],
  spurs: [1, 3] as [number, number],
  dust: 10,
  lineWidth: 0.8,
}

export function chooseStyle(param: string, hour: number): "pattern" | "constellation" {
  const p = param.trim().toLowerCase()
  if (p === "星座" || p === "constellation") return "constellation"
  if (p === "模様" || p === "pattern") return "pattern"
  if (STYLE.mode === "alternate") return hour % 2 === 1 ? "constellation" : "pattern"
  return STYLE.mode
}

function rng(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type P = [number, number]
const PI = Math.PI
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])

// 線分どうしが交わるか（端を共有するときは交わらないとする）
function crosses(a: P, b: P, c: P, d: P): boolean {
  const o = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  if (dist(a, c) < 0.01 || dist(a, d) < 0.01 || dist(b, c) < 0.01 || dist(b, d) < 0.01) return false
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}
function polyCross(p: P[], q: P[]): boolean {
  for (let i = 0; i + 1 < p.length; i++) for (let j = 0; j + 1 < q.length; j++) if (crosses(p[i], p[i + 1], q[j], q[j + 1])) return true
  return false
}
// 点から折れ線までの距離
function distToPoly(pt: P, poly: P[]): number {
  let best = Infinity
  for (let i = 0; i + 1 < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[i + 1]
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1
    const t = Math.max(0, Math.min(1, ((pt[0] - ax) * ex + (pt[1] - ay) * ey) / l2))
    best = Math.min(best, Math.hypot(pt[0] - ax - t * ex, pt[1] - ay - t * ey))
  }
  return best
}

// だ円の弧 p(ψ) = M + U·cosψ + V·sinψ を、2 本の腕の回転にする（pattern.ts の玉と同じ形）
function ellipseShuttle(M: P, U: P, V: P, phi0: number, period: number, ballR: number, hollow: boolean) {
  const c1x = (U[0] + V[1]) / 2, c1y = (U[1] - V[0]) / 2
  const c2x = (U[0] - V[1]) / 2, c2y = (U[1] + V[0]) / 2
  return {
    ax: M[0], ay: M[1],
    h1: Math.hypot(c1x, c1y), a1: Math.atan2(c1y, c1x) - phi0,
    h2: Math.hypot(c2x, c2y), a2: Math.atan2(c2y, c2x) + phi0,
    period, ballR, hollow,
  }
}

// 折れ線のまわりの細い帯（玉が見える範囲）
function band(pts: P[], pad: number): P[] {
  const nrm = (i: number): P => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1
    return [-ty / l, tx / l]
  }
  const left = pts.map((p, i) => [p[0] + nrm(i)[0] * pad, p[1] + nrm(i)[1] * pad] as P)
  const right = pts.map((p, i) => [p[0] - nrm(i)[0] * pad, p[1] - nrm(i)[1] * pad] as P).reverse()
  return [...left, ...right]
}

// 帯で切った、玉の部品
function ballStar(poly: P[], shuttle: ReturnType<typeof ellipseShuttle>, lw: number): Star {
  const x0 = Math.min(...poly.map((p) => p[0])), x1 = Math.max(...poly.map((p) => p[0]))
  const y0 = Math.min(...poly.map((p) => p[1])), y1 = Math.max(...poly.map((p) => p[1]))
  const w = x1 - x0, h = y1 - y0
  const clipPath: Cmd[] = poly.map((p, i) => ({ t: i === 0 ? "M" : "L", x: p[0] - x0, y: p[1] - y0 }) as Cmd)
  clipPath.push({ t: "Z" })
  return {
    x: x0 + w / 2, y: y0 + h / 2, size: Math.max(w, h), w, h, fill: [], stroke: [], strokeWidth: lw, color: "ink", spin: 1, period: 0, clip: false, chrome: false, still: true,
    clipPath,
    shuttle: { ...shuttle, ax: shuttle.ax - x0, ay: shuttle.ay - y0 },
  }
}

type NodeKind = "dot" | "big" | "ring" | "target"

export function makeConstellation(seed: number, hour: number, width: number, height: number): Drawing {
  const rnd = rng(seed ^ 0x2c1b3c6d)
  const C = CONSTELLATION
  const th: Theme = themeFor(hour)
  const W = width, H = height
  const lw = C.lineWidth
  const between = (r: [number, number]) => r[0] + rnd() * (r[1] - r[0])
  const intIn = (r: [number, number]) => r[0] + Math.floor(rnd() * (r[1] - r[0] + 1))
  const d: Drawing = {
    theme: th, width: W, height: H,
    panel: [{ t: "M", x: -3, y: -3 }, { t: "L", x: W + 3, y: -3 }, { t: "L", x: W + 3, y: H + 3 }, { t: "L", x: -3, y: H + 3 }, { t: "Z" }],
    fills: [], strokes: [], bgStrokes: [], grid: [], stars: [], orbits: [],
    lineWidth: lw, stardust: 0, comets: 0, catches: 0, windLean: 0, moon: 0,
    origin: { x: W / 2, y: H / 2, far: Math.hypot(W, H) / 2 },
  }

  // ---- 点の候補（ゆがんだ格子）----
  const mx = 24, my = 20
  const COLS = 7, ROWS = 3
  const cw = (W - 2 * mx) / COLS, ch = (H - 2 * my) / ROWS
  const grid: P[][] = []
  for (let r = 0; r < ROWS; r++) {
    grid.push([])
    for (let c = 0; c < COLS; c++) grid[r].push([mx + cw * (c + 0.5 + (rnd() - 0.5) * 0.6), my + ch * (r + 0.5 + (rnd() - 0.5) * 0.6)])
  }

  // ---- 道（点をたどる、交わらない折れ線）----
  let want = intIn(C.segs)
  if (want % 2) want++
  let best: [number, number][] = []
  let budget = 4000
  const walk = (path: [number, number][], seen: Set<string>) => {
    if (budget-- <= 0) return
    if (path.length > best.length) best = path.slice()
    if (best.length >= want + 1) return
    const [r, c] = path[path.length - 1]
    const nb: [number, number][] = []
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      const nr = r + dr, nc = c + dc
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || seen.has(nr + "," + nc)) continue
      nb.push([nr, nc])
    }
    // 横へ進むのを少し好む（横長の画面を広く使う）
    nb.sort(() => rnd() - 0.5)
    nb.sort((a, b) => Math.abs(b[1] - c) - Math.abs(a[1] - c) + (rnd() - 0.5) * 1.5)
    for (const n of nb) {
      const a = grid[r][c], b = grid[n[0]][n[1]]
      let bad = false
      for (let i = 0; i + 2 < path.length; i++) if (crosses(grid[path[i][0]][path[i][1]], grid[path[i + 1][0]][path[i + 1][1]], a, b)) bad = true
      if (bad) continue
      seen.add(n[0] + "," + n[1])
      path.push(n)
      walk(path, seen)
      if (best.length >= want + 1) return
      path.pop()
      seen.delete(n[0] + "," + n[1])
    }
  }
  const start: [number, number] = [Math.floor(rnd() * ROWS), rnd() < 0.5 ? 0 : COLS - 1]
  walk([start], new Set([start[0] + "," + start[1]]))
  if ((best.length - 1) % 2) best.pop() // 線の本数を偶数にする
  const nodes = best.map(([r, c]) => grid[r][c])

  // ---- 道の線（ゆるい弧）と玉 ----
  const g = C.gap
  const pad = C.ball + 1.2
  const arcs: P[][] = []
  for (let i = 0; i + 1 < nodes.length; i++) {
    const A = nodes[i], B = nodes[i + 1]
    const M: P = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
    const U: P = [A[0] - M[0], A[1] - M[1]]
    const a = Math.hypot(U[0], U[1])
    // ふくらむ向き：横に近い線は下へたわむ（玉の重みで垂れる糸のように）。縦に近い線はどちらか
    const n0: P = [-U[1] / a, U[0] / a]
    const sides = Math.abs(n0[1]) > 0.35 ? [n0[1] > 0 ? 1 : -1, n0[1] > 0 ? -1 : 1] : rnd() < 0.5 ? [1, -1] : [-1, 1]
    let chosen: { pts: P[]; V: P } | null = null
    for (const sd of sides) {
      const b = Math.max(C.minBend, a * between(C.bend))
      const V: P = [n0[0] * b * sd, n0[1] * b * sd]
      const pts: P[] = []
      for (let k = 0; k <= 32; k++) {
        const s = (PI * k) / 32
        pts.push([M[0] + U[0] * Math.cos(s) + V[0] * Math.sin(s), M[1] + U[1] * Math.cos(s) + V[1] * Math.sin(s)])
      }
      if (pts.some((p) => p[0] < 6 || p[0] > W - 6 || p[1] < 6 || p[1] > H - 6)) continue
      if (arcs.some((q) => polyCross(q, pts))) continue
      if (nodes.some((p, j) => j !== i && j !== i + 1 && distToPoly(p, pts) < 6)) continue
      chosen = { pts, V }
      break
    }
    if (!chosen) {
      // ふくらませると交わるときは、ほとんどまっすぐにする（玉は通さず、線だけ）
      const pts: P[] = [A, B]
      arcs.push(pts)
      d.strokes.push(...gapLine(A, B, g))
      continue
    }
    arcs.push(chosen.pts)
    // 帰りの玉（反対側）が、行きの帯から十分はなれるところまでは見せない（点のそばでは玉は点に入っているように見える）
    const b = Math.hypot(chosen.V[0], chosen.V[1])
    const ps = Math.asin(Math.min(1, (2 * pad + 0.6) / (2 * b)))
    const hide = Math.max(C.ball * 0.6, a * (1 - Math.cos(ps)))
    // 線：点から g だけあけて描く
    const vis = trimEnds(chosen.pts, g)
    vis.forEach((p, k) => d.strokes.push({ t: k === 0 ? "M" : "L", x: p[0], y: p[1] }))
    // 玉：この線は i 番目なので、時刻 i·π に A を出る
    const sh = ellipseShuttle(M, U, chosen.V, i * PI, C.period, C.ball, true)
    d.stars.push(ballStar(band(trimEnds(chosen.pts, hide), pad), sh, lw))
  }

  // ---- 点 ----
  const kinds: NodeKind[] = nodes.map((_, i) => (i === 0 || i === nodes.length - 1 ? "target" : pickKind(rnd)))
  nodes.forEach((p, i) => addNode(d, p, kinds[i]))
  const taken: P[] = nodes.slice()

  // 空いている格子の点（往復・てこ・枝に使う）
  const freeSpots = (): P[] => {
    const out: P[] = []
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const p = grid[r][c]
        if (taken.some((q) => dist(p, q) < cw * 0.6)) continue
        if (arcs.some((q) => distToPoly(p, q) < 10)) continue
        out.push(p)
      }
    return out
  }
  const others: P[][] = [] // 往復・枝の線（交わり判定用）
  const clearLine = (a: P, b: P) => !arcs.some((q) => polyCross(q, [a, b])) && !others.some((q) => polyCross(q, [a, b])) && ![...arcs, ...others].some((q) => q.length > 2 && distToPoly(a, q) < 8)

  // ---- 往復（まっすぐな線の上を行き来する玉）----
  for (let n = intIn(C.pingpong); n > 0; n--) {
    const sp = freeSpots()
    let done = false
    for (let tries = 0; tries < 30 && !done && sp.length >= 1; tries++) {
      const a = sp[Math.floor(rnd() * sp.length)]
      const pool = [...sp, ...nodes].filter((q) => q !== a && dist(a, q) > 34 && dist(a, q) < 90)
      if (!pool.length) continue
      const b = pool[Math.floor(rnd() * pool.length)]
      if (!clearLine(a, b)) continue
      const M: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const V: P = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2]
      d.strokes.push(...gapLine(a, b, g))
      const sh = ellipseShuttle(M, [0, 0], V, rnd() * 2 * PI, C.period * 1.4, C.ball * 0.8, false)
      d.stars.push(ballStar(band(trimEnds([a, b], C.ball * 0.5), pad), sh, lw))
      if (!nodes.includes(a)) addNode(d, a, rnd() < 0.5 ? "dot" : "big")
      if (!nodes.includes(b)) addNode(d, b, rnd() < 0.5 ? "dot" : "ring")
      taken.push(a, b)
      others.push([a, b])
      done = true
    }
  }

  // ---- てこ（白抜きの点を軸に、線がゆっくり回る）----
  for (let n = intIn(C.levers); n > 0; n--) {
    const sp = freeSpots().filter((p) => p[0] > 30 && p[0] < W - 30 && p[1] > 26 && p[1] < H - 26)
    if (!sp.length) break
    const p = sp[Math.floor(rnd() * sp.length)]
    const L = 16 + rnd() * 8
    // 回る範囲（半径 L）がほかの線にかからないこと
    if ([...arcs, ...others].some((q) => distToPoly(p, q) < L + 4)) {
      taken.push(p)
      continue
    }
    addNode(d, p, "ring")
    const size = 2 * L + 8, c = size / 2
    const ang = rnd() * 2 * PI
    const ex = Math.cos(ang), ey = Math.sin(ang)
    const s0 = 3.4 + 2.5
    d.stars.push({
      x: p[0], y: p[1], size, fill: [{ t: "C", cx: c + ex * (L + 2.5), cy: c + ey * (L + 2.5), r: 1.3 }],
      stroke: [{ t: "M", x: c + ex * s0, y: c + ey * s0 }, { t: "L", x: c + ex * L, y: c + ey * L }],
      strokeWidth: lw, color: "ink", spin: rnd() < 0.5 ? 1 : -1, period: C.period * (3 + Math.floor(rnd() * 3)), clip: false, chrome: false,
    })
    taken.push(p)
  }

  // ---- 枝（道の点から、止まった線で小さな点へ）----
  for (let n = intIn(C.spurs); n > 0; n--) {
    const sp = freeSpots()
    for (let tries = 0; tries < 20; tries++) {
      if (!sp.length) break
      const b = sp[Math.floor(rnd() * sp.length)]
      const from = [...nodes, ...taken].filter((q) => dist(q, b) > 26 && dist(q, b) < 70)
      if (!from.length) continue
      const a = from[Math.floor(rnd() * from.length)]
      if (!clearLine(a, b)) continue
      d.strokes.push(...gapLine(a, b, g))
      addNode(d, b, rnd() < 0.7 ? "dot" : "big")
      taken.push(b)
      others.push([a, b])
      break
    }
  }

  // ---- 星くず（ごく小さな点）----
  for (let i = 0; i < C.dust; i++) {
    const p: P = [10 + rnd() * (W - 20), 10 + rnd() * (H - 20)]
    if (taken.some((q) => dist(p, q) < 10)) continue
    if ([...arcs, ...others].some((q) => distToPoly(p, q) < 6)) continue
    d.fills.push({ t: "C", cx: p[0], cy: p[1], r: 0.55 })
    d.stardust++
  }
  return d
}

function pickKind(rnd: () => number): NodeKind {
  const x = rnd()
  return x < 0.6 ? "dot" : x < 0.78 ? "big" : x < 0.92 ? "ring" : "target"
}

function addNode(d: Drawing, p: P, k: NodeKind) {
  const [x, y] = p
  if (k === "dot") d.fills.push({ t: "C", cx: x, cy: y, r: 1.5 })
  if (k === "big") d.fills.push({ t: "C", cx: x, cy: y, r: 3 })
  if (k === "ring") d.strokes.push({ t: "C", cx: x, cy: y, r: 3.2 })
  if (k === "target") {
    d.strokes.push({ t: "C", cx: x, cy: y, r: 3.6 })
    d.fills.push({ t: "C", cx: x, cy: y, r: 1.4 })
  }
}

// 両端を g だけあけた直線
function gapLine(a: P, b: P, g: number): Cmd[] {
  const l = dist(a, b), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l
  return [{ t: "M", x: a[0] + ux * g, y: a[1] + uy * g }, { t: "L", x: b[0] - ux * g, y: b[1] - uy * g }]
}

// 折れ線の両端から、長さ g ぶんを取りのぞく
function trimEnds(pts: P[], g: number): P[] {
  const cut = (ps: P[]): P[] => {
    let left = g
    for (let i = 0; i + 1 < ps.length; i++) {
      const l = dist(ps[i], ps[i + 1])
      if (l >= left) {
        const t = left / l
        return [[ps[i][0] + (ps[i + 1][0] - ps[i][0]) * t, ps[i][1] + (ps[i + 1][1] - ps[i][1]) * t], ...ps.slice(i + 1)]
      }
      left -= l
    }
    return ps.slice(-1)
  }
  return cut(cut(pts).reverse()).reverse()
}
