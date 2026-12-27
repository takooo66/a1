// 斜めの板と線の飾り。「今日」の数字の後ろと、家計簿の見出しの線に使う（座標の計算だけ。描くのは launcher.tsx）
// 左から出しているときの向きで組み立て、右のときは裏返す

import type { Art, Cmd } from "./art"
import { mirror } from "./command"

export type Slant = {
  size: number
  main: Cmd[]; soft: Cmd[]; rim: Cmd[] // 太い板、薄い板、縁の線
  solid: Cmd[]; bar: Cmd[] // 光る板と、太い線
  fine: Art // 細い線と点
}

type P = [x: number, y: number]
const line = (...p: P[]): Cmd[] => p.map(([x, y], i): Cmd => ({ t: i ? "L" : "M", x, y }))
const shape = (...p: P[]): Cmd[] => [...line(...p), { t: "Z" }]
const dot = (x: number, y: number, r: number): Cmd => ({ t: "C", cx: x, cy: y, r })

function turned(s: Slant, way: number): Slant {
  if (way > 0) return s
  const flip = (line: Cmd[]) => mirror({ size: s.size, line, dot: [] }, way).line
  return { size: s.size, main: flip(s.main), soft: flip(s.soft), rim: flip(s.rim), solid: flip(s.solid), bar: flip(s.bar), fine: mirror(s.fine, way) }
}

// 右上へ走る大きい形。1080 四方の下書きを縮めて使う
export const SLASH = 200
export function slashArt(way: number): Slant {
  const k = SLASH / 1080
  const q = (p: P[]): P[] => p.map(([x, y]) => [x * k, y * k])
  const plate = (...p: P[]) => shape(...q(p)), stick = (...p: P[]) => line(...q(p))
  const main = plate([750, 217], [799, 217], [487, 552], [450, 552], [323, 687], [305, 687], [434, 552])
  const soft = [
    ...plate([632, 298], [694, 230], [719, 230], [655, 298]),
    ...plate([330, 638], [497, 460], [522, 460], [352, 638]),
  ]
  const rim = [
    ...main, ...soft,
    ...plate([342, 508], [547, 298], [630, 298], [427, 508]),
    ...plate([719, 447], [750, 413], [812, 411], [783, 446]),
  ]
  const solid = [
    ...plate([151, 957], [278, 823], [307, 823], [183, 957]),
    ...plate([460, 664], [537, 581], [552, 581], [476, 664]),
    ...plate([823, 298], [856, 264], [872, 264], [840, 298]),
  ]
  const fine: Art = { size: SLASH, line: [], dot: [] }
  const add = (...p: P[]) => fine.line.push(...stick(...p))
  add([787, 216], [818, 184])
  add([799, 217], [851, 164])
  add([480, 655], [850, 275])
  add([314, 843], [351, 802])
  add([655, 386], [825, 383])
  add([794, 313], [852, 310])
  add([782, 326], [824, 323])
  add([809, 446], [836, 412])
  add([847, 430], [861, 411])
  for (const i of [1, 2, 3]) add([719 + i * 16, 446], [750 + i * 15.5, 412])
  // 板の影の破線
  for (const x of [768, 788]) add([x, 251], [x + 12, 251])
  for (const i of [0, 1, 2, 3]) add([808 - i * 19, 256 + i * 20.5], [798 - i * 19, 267 + i * 20.5])
  for (const i of [0, 1, 2, 3]) add([470 - i * 19, 558 + i * 20], [460 - i * 19, 569 + i * 20])
  // 横切る線と、その先の点
  ;([[587, 484, 698, 4], [564, 508, 676, 3], [541, 532, 654, 2], [517, 554, 634, 1]]).forEach(([a, y, b, n]) => {
    add([a, y], [b, y])
    for (let i = 0; i < n; i++) fine.dot.push(dot((b + 21 + i * 26) * k, y * k, 0.9))
  })
  // 板の中の点の並び
  for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) fine.dot.push(dot((543 + c * 20 - r * 27.6) * k, (318 + r * 28.8) * k, 0.5))
  return turned({ size: SLASH, main, soft, rim, solid, bar: stick([290, 820], [716, 372]), fine }, way)
}

// 見出しの線。wide = 線の長さ。左へ 38 はみ出す
export function ruleArt(wide: number, way: number): Slant {
  const size = wide + 90, y = size / 2
  const right = size - 45, x0 = 45 + 24 // 線の右端と、板を並べ始める所
  const slab = (a: number, b: number, t0: number, t1: number): Cmd[] => {
    const at = (x: number, t: number): P => [x - t * 0.95, y + t]
    return shape(at(a, t0), at(b, t0), at(b, t1), at(a, t1))
  }
  const main = slab(x0 - 6, x0 + 52, -6.5, -1.8), soft = slab(x0 - 30, x0 + 4, -9.6, -6.5)
  const fine: Art = { size, line: [], dot: [] }
  for (let i = 0; i < 4; i++) {
    fine.line.push(...line([x0 - 21 - i * 7, y - 3], [x0 - 34 - i * 7, y + 11]))
    for (let j = 0; j < 4 - i; j++) fine.dot.push(dot(x0 - 37 - i * 7 - j * 3.2, y + 14.5 + j * 3.4, 0.9))
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const t = -17.4 + r * 2.6
    fine.dot.push(dot(x0 - 31.5 + c * 3.8 - t * 0.95, y + t, 0.5))
  }
  return turned({
    size, main, soft,
    rim: [...main, ...soft, ...slab(x0 - 34, x0 - 10, -19, -10.8)],
    solid: [...slab(x0 - 62, x0 - 30, -1.8, 1.8), ...slab(right - 22, right, -1.8, 1.8), ...slab(x0 - 46, x0 - 34, 4.6, 6.4)],
    bar: line([x0 - 32, y], [right - 20, y]),
    fine,
  }, way)
}
