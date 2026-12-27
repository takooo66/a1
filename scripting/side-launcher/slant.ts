// 斜めの板と線の飾り。「今日」と家計簿の、見出しの線に使う（座標の計算だけ。描くのは launcher.tsx）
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

// 見出しの線。wide = 線の長さ。左へ 38 はみ出す。flat = 上の文字が線いっぱいに広がるので、線より上に積む板を省く
export function ruleArt(wide: number, way: number, flat = false): Slant {
  const size = wide + 90, y = size / 2
  const right = size - 45, x0 = 45 + 24 // 線の右端と、板を並べ始める所
  const slab = (a: number, b: number, t0: number, t1: number): Cmd[] => {
    const at = (x: number, t: number): P => [x - t * 0.95, y + t]
    return shape(at(a, t0), at(b, t0), at(b, t1), at(a, t1))
  }
  const main = slab(x0 - 6, x0 + 52, -6.5, -1.8), soft = flat ? [] : slab(x0 - 30, x0 + 4, -9.6, -6.5)
  const fine: Art = { size, line: [], dot: [] }
  for (let i = 0; i < 4; i++) {
    fine.line.push(...line([x0 - 21 - i * 7, y - 3], [x0 - 34 - i * 7, y + 11]))
    for (let j = 0; j < 4 - i; j++) fine.dot.push(dot(x0 - 37 - i * 7 - j * 3.2, y + 14.5 + j * 3.4, 0.9))
  }
  if (!flat) for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const t = -17.4 + r * 2.6
    fine.dot.push(dot(x0 - 31.5 + c * 3.8 - t * 0.95, y + t, 0.5))
  }
  return turned({
    size, main, soft,
    rim: [...main, ...soft, ...(flat ? [] : slab(x0 - 34, x0 - 10, -19, -10.8))],
    solid: [...slab(x0 - 62, x0 - 30, -1.8, 1.8), ...slab(right - 22, right, -1.8, 1.8), ...slab(x0 - 46, x0 - 34, 4.6, 6.4)],
    bar: line([x0 - 32, y], [right - 20, y]),
    fine,
  }, way)
}
