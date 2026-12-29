// 銀・金の線の図形（座標の計算だけ。描くのは launcher.tsx）
// どの関数も (0,0)〜(size,size) の中に描き、中心は size / 2

export type Cmd =
  | { t: "M"; x: number; y: number }
  | { t: "L"; x: number; y: number }
  | { t: "A"; cx: number; cy: number; r: number; a0: number; da: number } // 弧（ラジアン）
  | { t: "Z" }
  | { t: "C"; cx: number; cy: number; r: number } // 円

export type Art = { size: number; line: Cmd[]; dot: Cmd[] } // 線と、塗りつぶしの点

const rad = (deg: number) => (deg * Math.PI) / 180

function pen(size: number) {
  const c = size / 2
  const art: Art = { size, line: [], dot: [] }
  const at = (deg: number, r: number) => ({ x: c + r * Math.cos(rad(deg)), y: c + r * Math.sin(rad(deg)) })
  const p = {
    art,
    at,
    // 中心を (0,0) とした折れ線
    poly(pts: number[][], close = false, fill = false) {
      const to = fill ? art.dot : art.line
      pts.forEach(([x, y], i) => to.push({ t: i ? "L" : "M", x: c + x, y: c + y }))
      if (close) to.push({ t: "Z" })
    },
    circle(x: number, y: number, r: number, fill = false) {
      ;(fill ? art.dot : art.line).push({ t: "C", cx: c + x, cy: c + y, r })
    },
    arc(r: number, from: number, to: number, x = 0, y = 0) {
      const a0 = rad(from)
      art.line.push({ t: "M", x: c + x + r * Math.cos(a0), y: c + y + r * Math.sin(a0) })
      art.line.push({ t: "A", cx: c + x, cy: c + y, r, a0, da: rad(to - from) })
    },
    // 角の丸い四角
    round(x: number, y: number, w: number, h: number, r: number) {
      const L = c + x, T = c + y, R = L + w, B = T + h, q = Math.PI / 2
      art.line.push(
        { t: "M", x: L + r, y: T }, { t: "L", x: R - r, y: T },
        { t: "A", cx: R - r, cy: T + r, r, a0: -q, da: q }, { t: "L", x: R, y: B - r },
        { t: "A", cx: R - r, cy: B - r, r, a0: 0, da: q }, { t: "L", x: L + r, y: B },
        { t: "A", cx: L + r, cy: B - r, r, a0: q, da: q }, { t: "L", x: L, y: T + r },
        { t: "A", cx: L + r, cy: T + r, r, a0: 2 * q, da: q }, { t: "Z" },
      )
    },
    // 中心から放射状の目盛り
    ticks(r0: number, r1: number, from: number, to: number, step: number) {
      for (let a = from; a <= to + 0.01; a += step) {
        art.line.push({ t: "M", ...at(a, r0) }, { t: "L", ...at(a, r1) })
      }
    },
    dots(r: number, from: number, to: number, step: number, size: number) {
      for (let a = from; a <= to + 0.01; a += step) {
        const q = at(a, r)
        art.dot.push({ t: "C", cx: q.x, cy: q.y, r: size })
      }
    },
    node(deg: number, r: number, size: number, fill = false) {
      const q = at(deg, r)
      p.circle(q.x - c, q.y - c, size, fill)
    },
    diamond(x: number, y: number, r: number, fill = false) {
      p.poly([[x, y - r], [x + r, y], [x, y + r], [x - r, y]], true, fill)
    },
    diamondAt(deg: number, r: number, size: number, fill = false) {
      const q = at(deg, r)
      p.diamond(q.x - c, q.y - c, size, fill)
    },
  }
  return p
}

// ---- ホイールの輪 ----

// いちばん外の輪。計器のような細かい目盛りと小さな丸
export function outerRing(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 1
  for (let k = 0; k < 4; k++) {
    const a = k * 90
    p.arc(R, a + 3, a + 87)
    p.node(a, R - 1, 2.6)
    p.ticks(R - 9, R - 3, a + 6, a + 52, 2)
    p.dots(R - 6, a + 58, a + 74, 4, 0.9)
    p.diamondAt(a + 82, R - 6, 2.6, k % 2 === 0)
  }
  p.arc(R - 12, 0, 359.9)
  return p.art
}

// 太い弧。線を太くして重ねる
export function boldArcs(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 17
  for (const [a, b] of [[10, 44], [50, 56], [128, 150], [196, 238], [244, 248], [300, 322]]) p.arc(R, a, b)
  return p.art
}

// 銀のときに足す、十字に尖った星の飾り
export function thorns(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 6
  for (let k = 0; k < 6; k++) {
    const q = p.at(k * 60 + 30, R)
    const x = q.x - size / 2, y = q.y - size / 2
    const long = k % 2 ? 9 : 13, w = 1.3
    // 外向きに長い十字の星
    const t = rad(k * 60 + 30)
    const star = [[long, 0], [w, w], [0, 6], [-w, w], [-long, 0], [-w, -w], [0, -6], [w, -w]]
    p.poly(star.map(([a, b]) => [x + a * Math.cos(t) - b * Math.sin(t), y + a * Math.sin(t) + b * Math.cos(t)]), true, true)
  }
  return p.art
}

// 分類の記号が乗る輪。step ごとの間に飾りが入る
export function iconRing(size: number, r: number, slots: number, gap: number): Art {
  const p = pen(size)
  const step = 360 / slots
  for (let k = 0; k < slots; k++) {
    const mid = (k + 0.5) * step
    p.arc(r, k * step + gap, (k + 1) * step - gap)
    if (k % 2) p.node(mid, r, 1.6, true)
    else p.diamondAt(mid, r, 2.6, true)
  }
  return p.art
}

// 記号の下に薄く重なる、大きな三角とずれた円
export function geometry(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 12
  for (const turn of [0, 60]) {
    const pts = [0, 120, 240].map((a) => p.at(a + turn - 90, R)).map((q) => [q.x - size / 2, q.y - size / 2])
    p.poly(pts, true)
  }
  p.circle(R * 0.3, -R * 0.22, R * 0.62)
  p.circle(-R * 0.34, R * 0.26, R * 0.5)
  return p.art
}

// 中央の丸のまわり
export function hubRing(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 1
  p.arc(R - 8, 0, 359.9)
  p.arc(R, 20, 160)
  p.arc(R, 200, 340)
  p.ticks(R - 6, R - 2, 30, 150, 6)
  p.dots(R - 4, 212, 328, 8, 0.8)
  for (const a of [0, 180]) p.diamondAt(a, R - 3, 3.6)
  return p.art
}

// 中央の紋章（動かない）
export function emblem(size: number): Art {
  const p = pen(size)
  const s = size / 100
  p.poly([[0, -38 * s], [38 * s, 0], [0, 38 * s], [-38 * s, 0]], true)
  p.circle(0, 0, 27 * s)
  p.poly([[0, -46 * s], [0, -27 * s]])
  p.poly([[0, 27 * s], [0, 46 * s]])
  p.circle(0, -30 * s, 2.4 * s, true)
  p.circle(-38 * s, 0, 2 * s, true)
  p.circle(38 * s, 0, 2 * s, true)
  return p.art
}

// 選んだ分類を囲む輪
export function pickRing(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 5
  p.arc(R, 0, 359.9)
  for (let k = 0; k < 4; k++) {
    p.diamondAt(k * 90 + 45, R, 2.8, true)
    p.arc(R + 4, k * 90 + 58, k * 90 + 122)
  }
  return p.art
}

// 画面いっぱいに広がる、うしろの軌道
export function orbits(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 6
  p.arc(R, 0, 359.9)
  p.arc(R * 0.86, 20, 330)
  p.dots(R * 0.8, 0, 357, 3, 0.9)
  for (const a of [25, 100, 155, 205, 290]) p.node(a, R, 3.4)
  for (const a of [130, 180, 236, 320]) p.node(a, R * 0.86, 1.8, true)
  p.ticks(R * 0.86, R * 0.86 + 6, 186, 214, 2)
  p.ticks(R * 0.86, R * 0.86 + 6, 340, 364, 2)
  return p.art
}

// アプリの丸を囲む輪
export function appRing(size: number): Art {
  const p = pen(size)
  const R = size / 2 - 3
  p.arc(R - 2.5, 0, 359.9)
  p.arc(R, 195, 255)
  p.arc(R, 15, 75)
  p.node(135, R - 2.5, 1.7, true)
  p.node(315, R - 2.5, 1.7, true)
  return p.art
}

// ---- アプリを開くときの演出 ----

// 広がる輪
export function waveRing(size: number): Art {
  const p = pen(size)
  p.arc(size / 2 - 1, 0, 359.9)
  return p.art
}

export const AIM = 42 // 照準の、中心から角まで
// 四隅のかぎ括弧と、上下左右の短い線
export function aimMarks(size: number): Art {
  const p = pen(size)
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    p.poly([[x * (AIM - 11), y * AIM], [x * AIM, y * AIM], [x * AIM, y * (AIM - 11)]])
  }
  for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.poly([[x * (AIM + 3), y * (AIM + 3)], [x * (AIM + 8), y * (AIM + 8)]])
  return p.art
}

// ホイールの縁の弧。way = 1 は時計回り、-1 は反対へ、0 度から伸びる
export function rimArcs(size: number, way: number): Art {
  const p = pen(size)
  for (const r of [134, 150]) p.arc(r, 0, way * 20)
  return p.art
}

// 右向きに並ぶ小さなブロック。中心から r0〜r1
export function signal(size: number, r0: number, r1: number, count: number): Art[] {
  return Array.from({ length: count }, (_, i) => {
    const p = pen(size)
    const x = r0 + ((i + 0.5) / count) * (r1 - r0)
    const [w, h] = i % 4 ? [2, 1.3] : [3.5, 2.2]
    p.poly([[x - w, -h], [x + w, -h], [x + w, h], [x - w, h]], true, true)
    return p.art
  })
}

// 斜線の並び
export function hatch(size: number): Art {
  const p = pen(size)
  for (let i = 0; i < 6; i++) {
    const x = i * 7 - 22
    p.poly([[x, 4], [x + 5, -4], [x + 8.4, -4], [x + 3.4, 4]], true, true)
  }
  return p.art
}

// 散らばる細かいブロック。3 枚を順に出して、ちらつかせる
export function debris(size: number): Art[] {
  let seed = 7
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: 3 }, () => {
    const p = pen(size)
    for (let i = 0; i < 10; i++) {
      const a = next() * 2 * Math.PI, r = 50 + next() * 52
      const x = r * Math.cos(a) * 1.2, y = r * Math.sin(a) * 0.8
      const w = [1.5, 2.5, 4.5, 8, 13][Math.floor(next() * 5)], h = [0.6, 1, 2][Math.floor(next() * 3)]
      p.poly([[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], true, true)
    }
    return p.art
  })
}

// ホイールからアプリへ伸びる線。右向きに、中心から r0〜r1
export function spoke(size: number, r0: number, r1: number): Art {
  const p = pen(size)
  p.poly([[r0 + 3, 0], [r1, 0]])
  p.circle(r0, 0, 2.6)
  p.diamond((r0 + r1) / 2 + 2, 0, 2.2, true)
  return p.art
}

// ---- 分類の記号（40×40） ----

const GLYPH = 40

function glyph(draw: (p: ReturnType<typeof pen>) => void): Art {
  const p = pen(GLYPH)
  draw(p)
  return p.art
}

// apps.ts の symbol → 線画。ここにない symbol は SF Symbols で表示する
export const GLYPHS: Record<string, Art> = {
  // SNS: 重なる 2 つの円と、つながる点
  "bubble.left.and.bubble.right.fill": glyph((p) => {
    p.circle(-5, -2, 9.5)
    p.circle(5, -2, 9.5)
    p.diamond(0, -2, 3.2, true)
    p.poly([[-10, 13], [10, 13]])
    p.circle(-12, 13, 1.8)
    p.circle(12, 13, 1.8)
    p.poly([[0, 7], [0, 13]])
  }),
  // 見る: 円の中の三角
  "play.fill": glyph((p) => {
    p.arc(15, -50, 230)
    p.poly([[-6, -10], [11, 0], [-6, 10]], true)
    p.poly([[-2.5, -3.8], [4, 0], [-2.5, 3.8]], true, true)
    p.node(-90, 15, 1.8, true)
    p.poly([[-11, -12], [-11, 12]])
  }),
  // 作業: コンパス
  "wrench.and.screwdriver.fill": glyph((p) => {
    p.circle(0, -13, 2.8)
    p.poly([[-1.2, -10.4], [-9, 14]])
    p.poly([[1.2, -10.4], [9, 14]])
    p.arc(16, 40, 140, 0, -10)
    p.poly([[-5, 1.5], [5, 1.5]])
    p.diamond(0, 1.5, 2.6, true)
    p.poly([[0, -19], [0, -15.8]])
  }),
  // 連絡: 封筒と、のぼる点
  "envelope.fill": glyph((p) => {
    p.poly([[-14, -6], [14, -6], [14, 12], [-14, 12]], true)
    p.poly([[-14, -6], [0, 5], [14, -6]])
    p.poly([[-14, 12], [-4.5, 1.6]])
    p.poly([[14, 12], [4.5, 1.6]])
    p.diamond(0, -13, 3, true)
    p.circle(-7, -11, 0.9, true)
    p.circle(7, -11, 0.9, true)
  }),
  // 調べる: レンズの中のひし形
  magnifyingglass: glyph((p) => {
    p.circle(-3, -3, 11)
    p.diamond(-3, -3, 5.6)
    p.circle(-3, -3, 1.6, true)
    p.poly([[4.8, 4.8], [12.4, 12.4]])
    p.circle(13.8, 13.8, 2)
    p.arc(14, 190, 260, -3, -3)
  }),
  // その他: 八方の星
  "star.fill": glyph((p) => {
    for (let k = 0; k < 4; k++) {
      const a = p.at(k * 90, 16), b = p.at(k * 90 + 45, 5), c = p.at(k * 90 - 45, 5)
      p.poly([[c.x - 20, c.y - 20], [a.x - 20, a.y - 20], [b.x - 20, b.y - 20]])
      p.node(k * 90 + 45, 12, 1.2, true)
    }
    p.circle(0, 0, 2, true)
  }),
  // AI: 尖った星と、まわる軌道
  sparkles: glyph((p) => {
    const star = (x: number, y: number, r: number, fill: boolean) => {
      const k = r * 0.24
      p.poly([[x, y - r], [x + k, y - k], [x + r, y], [x + k, y + k], [x, y + r], [x - k, y + k], [x - r, y], [x - k, y - k]], true, fill)
    }
    star(-2, 2, 12, false)
    star(-2, 2, 4.5, true)
    star(11, -11, 5, true)
    p.circle(10, 11, 1.6)
  }),
  // ゲーム
  "gamecontroller.fill": glyph((p) => {
    p.round(-15, -8, 30, 17, 8)
    p.poly([[-10.5, 0.5], [-4.5, 0.5]])
    p.poly([[-7.5, -2.5], [-7.5, 3.5]])
    p.circle(6, 2.5, 1.6, true)
    p.circle(9.5, -1.5, 1.6, true)
    p.poly([[0, -8], [0, -13]])
    p.diamond(0, -14.5, 2)
  }),
  // 本
  "book.fill": glyph((p) => {
    p.poly([[0, -8], [-14, -11], [-14, 9], [0, 12], [14, 9], [14, -11], [0, -8], [0, 12]])
    p.poly([[-10, -5], [-4, -3.7]])
    p.poly([[-10, 0], [-4, 1.3]])
    p.diamond(7, 0, 3, true)
  }),
  // 勉強
  "graduationcap.fill": glyph((p) => {
    p.poly([[0, -11], [16, -4], [0, 3], [-16, -4]], true)
    p.poly([[-9, -0.5], [-9, 8], [0, 12], [9, 8], [9, -0.5]])
    p.poly([[14, -3], [14, 8]])
    p.circle(14, 10, 1.7, true)
  }),
  // 音楽
  "music.note": glyph((p) => {
    p.circle(-7, 9, 4)
    p.circle(8, 6, 4)
    p.poly([[-3, 9], [-3, -9], [12, -12], [12, 6]])
    p.poly([[-3, -4], [12, -7]])
    p.diamond(-10, -9, 2.2, true)
  }),
  // 写真
  "camera.fill": glyph((p) => {
    p.round(-15, -8, 30, 20, 4)
    p.poly([[-6, -8], [-3.5, -13], [3.5, -13], [6, -8]])
    p.circle(0, 2, 6.5)
    p.diamond(0, 2, 3, true)
    p.circle(11, -4, 1, true)
  }),
  // 健康
  "heart.fill": glyph((p) => {
    p.arc(7, 150, 334, -6.6, -4.5)
    p.arc(7, 206, 390, 6.6, -4.5)
    p.poly([[-12.6, -1], [0, 14], [12.6, -1]])
    p.poly([[-8, 1], [-3, 1], [-1, -4], [2, 6], [4, 1], [8, 1]])
  }),
  // 買い物
  "cart.fill": glyph((p) => {
    p.poly([[-11, -5], [11, -5], [13, 13], [-13, 13]], true)
    p.arc(5.5, 180, 360, 0, -5)
    p.diamond(0, 4, 3.6)
    p.circle(0, 4, 1, true)
  }),
  // お金
  "yensign.circle.fill": glyph((p) => {
    p.circle(0, 0, 14)
    p.poly([[-6, -8], [0, 0], [6, -8]])
    p.poly([[0, 0], [0, 9]])
    p.poly([[-5, 1], [5, 1]])
    p.poly([[-5, 5], [5, 5]])
  }),
  // 移動
  airplane: glyph((p) => {
    p.circle(0, 0, 14)
    p.poly([[0, -11], [4, 0], [0, 11], [-4, 0]], true)
    p.poly([[0, -11], [4, 0], [-4, 0]], true, true)
    for (const a of [0, 90, 180, 270]) p.node(a, 14, 1.6, true)
  }),
  // 行く（出発点から曲がって進む矢印）
  "signpost.right.fill": glyph((p) => {
    p.circle(-9, 11, 3)
    p.circle(-9, 11, 1, true)
    p.poly([[-9, 8], [-9, -1], [6, -1], [6, -5]])
    p.poly([[0.5, -6], [6, -14], [11.5, -6]], true)
    p.poly([[-2, 11], [11, 11]])
    p.diamond(6, 5, 2, true)
  }),
  // 家
  "house.fill": glyph((p) => {
    p.poly([[-15, 0], [0, -13], [15, 0]])
    p.poly([[-10.5, -3.5], [-10.5, 12], [10.5, 12], [10.5, -3.5]])
    p.poly([[-3.5, 12], [-3.5, 3], [3.5, 3], [3.5, 12]])
    p.diamond(0, -4.5, 2, true)
  }),
  // 夜
  "moon.stars.fill": glyph((p) => {
    p.arc(13, 50, 270, 0, 1)
    p.arc(11.5, 73, 247, 5.2, -1)
    p.diamond(9, -5, 3.4, true)
    p.circle(12, 4, 1.2, true)
    p.circle(4, 1, 0.9, true)
  }),
  // 植物
  "leaf.fill": glyph((p) => {
    p.arc(16, 118, 242, 7.5, 0)
    p.arc(16, -62, 62, -7.5, 0)
    p.poly([[0, -9], [0, 17]])
    p.poly([[-5, -3], [0, 2], [5, -3]])
    p.poly([[-5.5, 3], [0, 8], [5.5, 3]])
  }),
  // サイト: 地球儀
  globe: glyph((p) => {
    const R = 13.5
    p.circle(0, 0, R)
    p.poly([[0, -R], [0, R]])
    p.poly([[-R, 0], [R, 0]])
    // 経線: 上下の端を通る弧
    const c = 8, big = (R * R + c * c) / (2 * c), t = (Math.asin(R / big) * 180) / Math.PI
    p.arc(big, -t, t, c - big, 0)
    p.arc(big, 180 - t, 180 + t, big - c, 0)
    for (const y of [-7, 7]) {
      const x = Math.sqrt(R * R - y * y)
      p.poly([[-x, y], [x, y]])
    }
  }),
  // ショートカット: 重なる板
  "square.stack.3d.up.fill": glyph((p) => {
    p.poly([[0, -13], [13, -5.5], [0, 2], [-13, -5.5]], true)
    p.poly([[-13, 0], [0, 7.5], [13, 0]])
    p.poly([[-13, 5.5], [0, 13], [13, 5.5]])
    p.poly([[0, -8], [2.6, -5.5], [0, -3], [-2.6, -5.5]], true, true)
  }),
  // カード
  "creditcard.fill": glyph((p) => {
    p.round(-14, -9, 28, 18, 3)
    p.poly([[-14, -3], [14, -3]])
    p.poly([[-9, 4], [-3, 4]])
  }),
  // 銀行
  "building.columns.fill": glyph((p) => {
    p.poly([[-13, -5], [0, -13], [13, -5]], true)
    for (const x of [-8, 0, 8]) p.poly([[x, -1], [x, 8]])
    p.poly([[-13, 12], [13, 12]])
  }),
  // 株
  "chart.line.uptrend.xyaxis": glyph((p) => {
    p.poly([[-12, -13], [-12, 12], [13, 12]])
    p.poly([[-7, 6], [-1, -1], [3, 3], [11, -8]])
    p.poly([[5.5, -8], [11, -8], [11, -2.5]])
  }),
  // 鍵
  "key.fill": glyph((p) => {
    p.circle(-6, 0, 6)
    p.poly([[0, 0], [14, 0], [14, 5]])
    p.poly([[9, 0], [9, 4]])
  }),
  // 暦
  calendar: glyph((p) => {
    p.poly([[-12, -9], [12, -9], [12, 11], [-12, 11]], true)
    p.poly([[-12, -3], [12, -3]])
    p.poly([[-6, -12.5], [-6, -6.5]])
    p.poly([[6, -12.5], [6, -6.5]])
    p.poly([[0, 0.2], [3.6, 4], [0, 7.8], [-3.6, 4]], true)
  }),
  // 天気: 雲からのぞく太陽
  "cloud.sun.fill": glyph((p) => {
    p.arc(5, 165, 330, 4, -5)
    for (const a of [-160, -115, -70, -25]) {
      const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180)
      p.poly([[4 + 7.5 * c, -5 + 7.5 * s], [4 + 10.5 * c, -5 + 10.5 * s]])
    }
    p.arc(4.5, 90, 250, -7, 6)
    p.arc(6, 200, 335, -2, 2.5)
    p.arc(4.5, -80, 90, 6, 6)
    p.poly([[-7, 10.5], [6, 10.5]])
  }),
}

// ---- アプリの記号（40×40） ----

// 開く URL → 線画。ここにないアプリは、SF Symbols か本物のアイコンで表示する
export const APP_GLYPHS: Record<string, Art> = {
  "line://": glyph((p) => {
    p.round(-13, -12, 26, 20, 8)
    p.poly([[-4, 8], [-1, 14], [6, 8]])
    for (const x of [-6, 0, 6]) p.circle(x, -2, 1.5, true)
  }),
  "youtube://": glyph((p) => {
    p.round(-14, -10, 28, 20, 5.5)
    p.poly([[-3.5, -5], [5.5, 0], [-3.5, 5]], true, true)
  }),
  "twitter://": glyph((p) => {
    p.poly([[-11, -11], [-5.5, -11], [11, 11], [5.5, 11]], true)
    p.poly([[10, -11], [1.6, -1.8]])
    p.poly([[-1.6, 1.8], [-10, 11]])
  }),
  "instagram://": glyph((p) => {
    p.round(-12, -12, 24, 24, 7)
    p.circle(0, 0, 5.8)
    p.circle(6.8, -6.8, 1.5, true)
  }),
  "notion://": glyph((p) => {
    p.round(-11.5, -11.5, 23, 23, 3)
    p.poly([[-5, 6.5], [-5, -6.5], [5, 6.5], [5, -6.5]])
    p.poly([[-7, -6.5], [-4, -6.5]])
    p.poly([[3, -6.5], [7, -6.5]])
    p.poly([[-7, 6.5], [-3, 6.5]])
  }),
  "claude://": glyph((p) => {
    p.ticks(2.5, 13, 0, 330, 30)
    p.circle(0, 0, 2.6, true)
  }),
  "github://": glyph((p) => {
    p.poly([[-9.6, -4.5], [-9.6, -12.5], [-4.2, -9.4], [4.2, -9.4], [9.6, -12.5], [9.6, -4.5]])
    p.arc(10.7, -26, 206, 0, 0.2)
    p.circle(-4, 0.5, 1.6, true)
    p.circle(4, 0.5, 1.6, true)
    p.poly([[-1.6, 5], [0, 6.2], [1.6, 5]])
  }),
  "chatgpt://": glyph((p) => {
    // 6 枚の輪を編んだ花
    for (let k = 0; k < 6; k++) {
      const a = p.at(k * 60, 7.2)
      p.arc(6.6, k * 60 - 118, k * 60 + 76, a.x - 20, a.y - 20)
      const from = p.at(k * 60 + 30, 4.8), to = p.at(k * 60 + 76, 9.2)
      p.poly([[from.x - 20, from.y - 20], [to.x - 20, to.y - 20]])
    }
  }),
  "googlegemini://": glyph((p) => {
    // 内側にへこんだ弧 4 本の星
    const r = 14.5
    p.arc(r, 180, 90, r, -r)
    p.arc(r, 270, 180, r, r)
    p.arc(r, 0, -90, -r, r)
    p.arc(r, 90, 0, -r, -r)
  }),
  "ms-copilot://": glyph((p) => {
    // 組み合わさった 2 本の帯
    p.poly([[-7, -11], [3, -11], [6, -8], [1, 7], [-2, 10], [-10, 10], [-13, 7], [-10, -8]], true)
    p.poly([[7, 11], [-3, 11], [-6, 8], [-1, -7], [2, -10], [10, -10], [13, -7], [10, 8]], true)
  }),
  "slack://": glyph((p) => {
    p.round(-6.2, -13.5, 5, 13, 2.5)
    p.round(0.5, -6.2, 13, 5, 2.5)
    p.round(1.2, 0.5, 5, 13, 2.5)
    p.round(-13.5, 1.2, 13, 5, 2.5)
    p.circle(-10.8, -3.7, 2, true)
    p.circle(3.7, -10.8, 2, true)
    p.circle(10.8, 3.7, 2, true)
    p.circle(-3.7, 10.8, 2, true)
  }),
  "msteams://": glyph((p) => {
    p.round(-14, -6, 15, 15, 2.5)
    p.poly([[-10.5, -2.2], [-2.5, -2.2]])
    p.poly([[-6.5, -2.2], [-6.5, 5.4]])
    p.circle(3, -10, 3.6)
    p.circle(11.5, -7.5, 2.5)
    p.poly([[1, -3.5], [8, -3.5], [8, 6]])
    p.arc(6.5, 0, 118, 1.5, 6)
    p.poly([[8, -2], [14, -2], [14, 5]])
    p.arc(4.5, 0, 95, 9.5, 5)
  }),
  "nflx://": glyph((p) => {
    p.poly([[-8.5, 13], [-8.5, -13], [-3, -13], [8.5, 13], [3, 13]], true)
    p.poly([[-3, -13], [-3, -0.5]])
    p.poly([[-8.5, 13], [-3, 13], [-3, 0.5]])
    p.poly([[3, 0.2], [3, -13], [8.5, -13], [8.5, 13]])
  }),
  "bereal://": glyph((p) => {
    // B と点
    p.poly([[-8, 0], [-8, -11], [0, -11]])
    p.arc(5.5, -90, 90, 0, -5.5)
    p.poly([[0, 0], [-8, 0], [-8, 12], [1, 12]])
    p.arc(6, 90, -90, 1, 6)
    p.poly([[1, 0], [0, 0]])
    p.circle(12, 11, 1.8, true)
  }),
  "https://setlog.kr/invite": glyph((p) => {
    // フィルムの 1 コマと、笑った顔
    p.round(-13, -11, 26, 22, 4)
    for (const x of [-7, 0, 7]) {
      p.poly([[x - 1.5, -8], [x + 1.5, -8]])
      p.poly([[x - 1.5, 8], [x + 1.5, 8]])
    }
    p.circle(-3.6, -2, 1.2, true)
    p.circle(3.6, -2, 1.2, true)
    p.arc(5, 25, 155, 0, -0.5)
  }),
  // TikTok
  "snssdk1233://": glyph((p) => {
    p.poly([[2, -14], [2, 6]])
    p.arc(6, 0, 290, -4, 6)
    p.arc(9, 180, 90, 11, -14)
  }),
  // Threads
  "barcelona://": glyph((p) => {
    p.circle(0, 0, 5)
    p.poly([[5, -5], [5, 3]])
    p.arc(4, 180, 0, 9, 3)
    p.arc(13.3, 13, -300, 0, 0)
  }),
  // Facebook
  "fb://": glyph((p) => {
    p.circle(0, 0, 13)
    p.poly([[6, -7], [3, -7]])
    p.arc(3, 270, 180, 3, -4)
    p.poly([[0, -4], [0, 13]])
    p.poly([[-4, 1], [5, 1]])
  }),
  // Discord
  "discord://": glyph((p) => {
    p.round(-13, -9, 26, 18, 7)
    p.circle(-5, 0, 2, true)
    p.circle(5, 0, 2, true)
    p.poly([[-7, 9], [-9, 12]])
    p.poly([[7, 9], [9, 12]])
  }),
  // Pinterest
  "pinterest://": glyph((p) => {
    p.circle(0, 0, 13)
    p.poly([[-2.5, 12], [1, -3]])
    p.arc(5.5, 150, 440, 1, -3)
  }),
  // Prime Video
  "aiv://": glyph((p) => {
    p.poly([[-5, -13], [8, -5.5], [-5, 2]], true)
    p.arc(15, 48, 132, 0, -3)
    p.poly([[5, 7.5], [10, 8.1], [9.6, 13]])
  }),
  // TVer
  "tver://": glyph((p) => {
    p.round(-13, -8, 26, 19, 3)
    p.poly([[-3, -3], [5, 1.5], [-3, 6]], true, true)
    p.poly([[-6, -13], [0, -8], [6, -13]])
  }),
  // ABEMA
  "abematv://": glyph((p) => {
    p.circle(0, 0, 13)
    p.poly([[-5.5, 6], [0, -7], [5.5, 6]])
    p.poly([[-3.6, 2], [3.6, 2]])
  }),
  // Disney+
  "disneyplus://": glyph((p) => {
    p.arc(13.5, 195, 345, 0, 3)
    p.poly([[0, -2], [0, 10]])
    p.poly([[-6, 4], [6, 4]])
    p.circle(13, 3, 1.4, true)
  }),
  // Twitch
  "twitch://": glyph((p) => {
    p.poly([[-11, -12], [12, -12], [12, 3], [6, 9], [0, 9], [-4, 13], [-4, 9], [-11, 9]], true)
    p.poly([[0, -6], [0, 1]])
    p.poly([[6, -6], [6, 1]])
  }),
  // ニコニコ動画
  "nicovideo://": glyph((p) => {
    p.round(-13, -8, 26, 18, 3)
    p.poly([[-7, -13.5], [0, -8], [7, -13.5]])
    p.circle(-5, -1, 1.5, true)
    p.circle(5, -1, 1.5, true)
    p.poly([[-3, 5], [3, 5]])
    p.poly([[-7, 10], [-8.5, 13]])
    p.poly([[7, 10], [8.5, 13]])
  }),
  // YouTube Music
  "youtubemusic://": glyph((p) => {
    p.circle(0, 0, 13)
    p.circle(0, 0, 8)
    p.poly([[-2.4, -4], [4, 0], [-2.4, 4]], true, true)
  }),
  // PayPay
  "paypay://": glyph((p) => {
    p.round(-13, -13, 26, 26, 6)
    p.poly([[-4, 8], [-4, -7.5], [1, -7.5]])
    p.arc(4.75, -90, 90, 1, -2.75)
    p.poly([[1, 2], [-4, 2]])
  }),
  // Amazon
  "com.amazon.mobile.shopping://": glyph((p) => {
    p.round(-9, -13, 18, 15, 2)
    p.poly([[-3, -13], [-3, -7], [3, -7], [3, -13]])
    p.arc(15, 48, 132, 0, -3)
    p.poly([[5, 7.5], [10, 8.1], [9.6, 13]])
  }),
  // メルカリ
  "mercari://": glyph((p) => {
    p.poly([[0, -14], [12, -7], [12, 7], [0, 14], [-12, 7], [-12, -7]], true)
    p.poly([[-5.5, 5], [-5.5, -5], [0, 1], [5.5, -5], [5.5, 5]])
  }),
  // 楽天市場
  "rakutenichiba://": glyph((p) => {
    p.poly([[-6, 7], [-6, -12], [0, -12]])
    p.arc(5, -90, 90, 0, -7)
    p.poly([[0, -2], [-6, -2]])
    p.poly([[0, -2], [6, 7]])
    p.poly([[-11, 12], [11, 12]])
  }),
  // Uber Eats
  "ubereats://": glyph((p) => {
    p.poly([[-6, -6], [-6, 13]])
    p.poly([[-10, -13], [-10, -6], [-2, -6], [-2, -13]])
    p.poly([[-6, -13], [-6, -6]])
    p.poly([[5, 13], [5, -13], [10, -8], [10, 2], [5, 2]])
  }),
  // Yahoo!乗換案内
  "yjtransit://": glyph((p) => {
    p.round(-9, -13, 18, 20, 4)
    p.poly([[-9, -2], [9, -2]])
    p.circle(-4.5, 2.6, 1.3, true)
    p.circle(4.5, 2.6, 1.3, true)
    p.poly([[-5, 7], [-9, 13]])
    p.poly([[5, 7], [9, 13]])
    p.poly([[-7, 10], [7, 10]])
  }),
  // Zoom
  "zoomus://": glyph((p) => {
    p.round(-14, -8, 18, 16, 4)
    p.poly([[7, -2.5], [14, -7], [14, 7], [7, 2.5]], true)
  }),
  // Duolingo
  "duolingo://": glyph((p) => {
    p.circle(-5.5, -3, 5)
    p.circle(5.5, -3, 5)
    p.circle(-5, -3, 1.8, true)
    p.circle(5, -3, 1.8, true)
    p.poly([[-2.5, 3], [2.5, 3], [0, 7]], true, true)
    p.poly([[-12, -12], [-6.5, -8]])
    p.poly([[12, -12], [6.5, -8]])
    p.arc(12, 5, 175, 0, 1)
  }),
  // pixiv
  "pixiv://": glyph((p) => {
    p.circle(1.5, -3, 8.5)
    p.poly([[-7, -11.5], [-7, 13]])
    p.poly([[-10.5, 13], [-3.5, 13]])
  }),
  // Kindle
  "kindle://": glyph((p) => {
    p.round(-10, -13, 20, 26, 3)
    p.poly([[-5, -6], [5, -6]])
    p.poly([[-5, -1], [5, -1]])
    p.poly([[-5, 4], [1, 4]])
  }),
  // Google
  "googleapp://": glyph((p) => {
    p.arc(12, -45, -360, 0, 0)
    p.poly([[12, 0], [1, 0]])
  }),
  // TimeTree
  "timetree://": glyph((p) => {
    p.poly([[0, 13], [0, -2]])
    p.poly([[0, -2], [-5, -8], [0, -14], [5, -8]], true)
    p.poly([[0, 3], [-6, 3], [-11, -4], [-4, -4]], true)
    p.poly([[0, 3], [6, 3], [11, -4], [4, -4]], true)
  }),
  // SmartNews
  "smartnews://": glyph((p) => {
    p.round(-13, -13, 26, 26, 5)
    p.poly([[-13, -7], [13, -7]])
    p.poly([[-8, -1], [-1, -1]])
    p.poly([[-8, 3], [-1, 3]])
    p.round(3, -2, 6, 6, 1)
    p.poly([[-8, 8], [9, 8]])
  }),
  // TikTok Lite
  "https://apps.apple.com/jp/app/id6447160980": glyph((p) => {
    p.poly([[2, -14], [2, 6]])
    p.arc(6, 0, 290, -4, 6)
    p.arc(9, 180, 90, 11, -14)
    p.poly([[-6, -14], [-10, -8], [-6, -8], [-10, -2]])
  }),
  // Lichess
  "org.lichess.mobile://": glyph((p) => {
    p.poly([[-8, 13], [9, 13]])
    p.poly([[-6, 13], [-2, 4], [-3, 0], [-9, 3], [-12, -1], [-5, -9], [-3, -14], [1, -10], [6, -7], [9, 0], [7, 13]])
    p.circle(-3, -5, 1, true)
  }),
  // Chess.com
  "fb2427617054://": glyph((p) => {
    p.circle(0, -8, 5)
    p.poly([[-5, -2], [5, -2]])
    p.poly([[-3, -2], [-6, 9]])
    p.poly([[3, -2], [6, 9]])
    p.poly([[-9, 13], [-9, 9], [9, 9], [9, 13]], true)
  }),
  // マクドナルド
  "mcdonaldsjp://": glyph((p) => {
    p.poly([[-13, 12], [-10, -4], [-7, -11], [-4, -11], [-1, -3], [0, 9], [1, -3], [4, -11], [7, -11], [10, -4], [13, 12]])
  }),
  // KFC
  "https://apps.apple.com/jp/app/id519131315": glyph((p) => {
    p.poly([[-11, -8], [11, -8], [7, 13], [-7, 13]], true)
    p.arc(4, 180, 360, -5, -8)
    p.arc(4, 180, 360, 5, -8)
    p.poly([[-3, -8], [-2, 13]])
    p.poly([[3, -8], [2, 13]])
  }),
  // ホットペッパービューティー
  "hotpepperbeauty://": glyph((p) => {
    p.circle(-6, 9, 4)
    p.circle(6, 9, 4)
    p.poly([[-3.8, 5.6], [7, -13]])
    p.poly([[3.8, 5.6], [-7, -13]])
  }),
  // Expedia
  "expda://": glyph((p) => {
    p.poly([[-11, 11], [10, -10]])
    p.poly([[-5, -11], [11, -11], [11, 5]])
  }),
  // PASMO
  "com.pasmo.app://": glyph((p) => {
    p.round(-14, -9, 28, 18, 3)
    p.poly([[-14, -3], [14, -3]])
    p.arc(3, -50, 50, 3, 3.5)
    p.arc(6.5, -50, 50, 3, 3.5)
  }),
  // moviLink
  "https://apps.apple.com/jp/app/id1544411161": glyph((p) => {
    p.circle(0, 0, 13)
    p.poly([[0, -8], [6, 7], [0, 3.5], [-6, 7]], true)
  }),
  // Simeji
  "simeji://": glyph((p) => {
    p.round(-14, -9, 28, 18, 3)
    for (const x of [-8, 0, 8]) p.circle(x, -3, 1.3, true)
    p.poly([[-5, 4.5], [5, 4.5]])
  }),
  // 雀魂
  "https://apps.apple.com/jp/app/id1469186379": glyph((p) => {
    p.round(-9, -13, 18, 26, 3)
    p.circle(0, -6, 3)
    p.circle(0, 5, 3)
  }),
  // Among Us
  "https://apps.apple.com/jp/app/id1351168404": glyph((p) => {
    p.poly([[-7, 13], [-7, -4]])
    p.arc(8, 180, 360, 1, -4)
    p.poly([[9, -4], [9, 13], [4, 13], [4, 8], [-2, 8], [-2, 13], [-7, 13]])
    p.round(1, -7, 11, 6, 3)
    p.poly([[-7, -2], [-12, -2], [-12, 7], [-7, 7]])
  }),
  // リバーシZERO
  "https://apps.apple.com/jp/app/id1126032958": glyph((p) => {
    p.round(-13, -13, 26, 26, 3)
    p.poly([[0, -13], [0, 13]])
    p.poly([[-13, 0], [13, 0]])
    p.circle(-6.5, -6.5, 3.6)
    p.circle(6.5, -6.5, 3.6, true)
    p.circle(-6.5, 6.5, 3.6, true)
    p.circle(6.5, 6.5, 3.6)
  }),
  // StageCameraHD
  "stagecamerahd://": glyph((p) => {
    p.round(-14, -8, 28, 19, 3)
    p.poly([[-6, -8], [-4, -12], [4, -12], [6, -8]])
    p.circle(0, 1.5, 5.5)
    p.circle(0, 1.5, 1.8, true)
  }),
  // Muse
  "https://apps.apple.com/jp/app/id6760173601": glyph((p) => {
    p.poly([[-13, 9], [-8, -8], [-5, -8], [-5, 8], [2, -8], [5, -8], [4, 7], [7, 9], [13, 3]])
  }),
  // Claude Duet
  "https://apps.apple.com/jp/app/id6803276000": glyph((p) => {
    p.circle(0, 0, 13)
    p.circle(-3.4, 0, 3.4)
    p.circle(3.4, 0, 3.4)
    p.poly([[-10, 3.4], [10, 3.4]])
  }),
  "spotify://": glyph((p) => {
    p.circle(0, 0, 13)
    p.arc(15, 238, 302, 0, 10)
    p.arc(12, 238, 302, 0, 11.4)
    p.arc(9, 238, 302, 0, 13)
  }),
  "comgooglemaps://": glyph((p) => {
    p.arc(9, 150, 390, 0, -4)
    p.poly([[-7.8, 0.5], [0, 14], [7.8, 0.5]])
    p.circle(0, -4, 3.4)
  }),
  "googledrive://": glyph((p) => {
    // 3 本の帯を組んだ三角
    p.poly([[-4.5, -12], [4.5, -12], [14.5, 5], [10, 12.5], [-10, 12.5], [-14.5, 5]], true)
    p.poly([[4.5, -12], [-5.5, 5], [-10, 12.5]])
    p.poly([[-4.5, -12], [0, -4.4]])
    p.poly([[-5.5, 5], [14.5, 5]])
    p.poly([[0, -4.4], [5.5, 5]])
  }),
  "googlecalendar://": glyph((p) => {
    // 31 と書いた暦
    p.round(-12.5, -11, 25, 24, 4)
    p.poly([[-12.5, -4.5], [12.5, -4.5]])
    p.poly([[-6, -14], [-6, -8.5]])
    p.poly([[6, -14], [6, -8.5]])
    p.poly([[-6.5, -0.5], [-1, -0.5], [-4, 3.4]])
    p.arc(2.9, -90, 140, -4, 6.3)
    p.poly([[2.6, 1.4], [5.2, -0.5], [5.2, 9.2]])
  }),
  "googlegmail://": glyph((p) => {
    p.poly([[-13, 10], [-13, -9], [0, 2], [13, -9], [13, 10]])
    p.poly([[-7, 10], [-7, -3.6]])
    p.poly([[7, 10], [7, -3.6]])
    p.poly([[-13, 10], [-7, 10]])
    p.poly([[7, 10], [13, 10]])
  }),
  // Safari（方位磁針）
  "x-safari-https://www.google.com/": glyph((p) => {
    p.circle(0, 0, 13)
    p.poly([[7, -7], [2.4, 2.4], [-7, 7], [-2.4, -2.4]], true)
    p.poly([[2.4, 2.4], [-7, 7], [-2.4, -2.4]], true, true)
    for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) p.poly([[x * 10.6, y * 10.6], [x * 13, y * 13]])
  }),
  "googlechrome://": glyph((p) => {
    p.circle(0, 0, 13)
    p.circle(0, 0, 5)
    p.poly([[0, -5], [12, -5]])
    p.poly([[-4.3, 2.5], [-10.3, -7.9]])
    p.poly([[4.3, 2.5], [-1.7, 12.9]])
  }),
}

// ---- 背景 ----

// 計器の画面のような「＋」の印
export function crosses(w: number, h: number, gap: number): Cmd[] {
  const out: Cmd[] = []
  for (let y = gap / 2; y < h; y += gap) {
    for (let x = (w % gap) / 2; x <= w; x += gap) {
      out.push({ t: "M", x: x - 2.5, y }, { t: "L", x: x + 2.5, y }, { t: "M", x, y: y - 2.5 }, { t: "L", x, y: y + 2.5 })
    }
  }
  return out
}

// ---- またたく星 ----

// 四方に尖った星を並べる（w×h の中の決まった位置）
export function sparkles(w: number, h: number, seed: number, count: number): Cmd[] {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const out: Cmd[] = []
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h
    const r = i % 5 === 0 ? 4 + rnd() * 2.5 : 1.4 + rnd() * 1.4
    const k = r * 0.16
    const pts = [[0, -r], [k, -k], [r, 0], [k, k], [0, r], [-k, k], [-r, 0], [-k, -k]]
    pts.forEach(([dx, dy], j) => out.push({ t: j ? "L" : "M", x: x + dx, y: y + dy }))
    out.push({ t: "Z" })
  }
  return out
}
