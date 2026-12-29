// lil guy の目（widget.tsx・index.tsx から使う）
// 形・動きは、ホーム画面用に手で作った「Lilguy」スクリプト（lilguy-widget.js を Scripting に移したもの）と同じ
// - 目は、上下のまぶたの間の見えている部分だけを多角形で切り出して描く（まぶたは描かないので、外は透ける）
// - 8 秒で 32 コマのコマ送り（AnimatedFrames）：まばたき → 左を見る → 右を見る
// - ふわふわ上下に揺れる（swingAnimation）
// それに加えて、天気と気温で表情を変える（lilguy の index.html の applyWeatherMod と同じ数字）
// ロック画面は iOS が白一色にするので、壁紙から浮かないよう白目を少し暗く・光を弱くしている

import * as S from "scripting"

const { ZStack, VStack, PathShape, AnimatedFrames } = S as any
const Path2D: any = (S as any).Path2D ?? (globalThis as any).Path2D

export type Sky = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm"
export type Mood = { label: string; upH: number; loH: number; pupRy: number; fill: string; glow: boolean }

// 時間帯。upH・loH：上下のまぶたの高さ（目の高さ 74 のうち）
export const STATES: (Mood & { r: [number, number] })[] = [
  { r: [0, 4], label: "still up", upH: 18, loH: 8, pupRy: 26, fill: "#bccabc", glow: true },
  { r: [4, 12], label: "zzz", upH: 70, loH: 0, pupRy: 7, fill: "#181c18", glow: false },
  { r: [12, 16], label: "meh", upH: 46, loH: 18, pupRy: 16, fill: "#58625a", glow: false },
  { r: [16, 21], label: "warming", upH: 24, loH: 10, pupRy: 22, fill: "#899590", glow: false },
  { r: [21, 24], label: "peak", upH: 14, loH: 6, pupRy: 28, fill: "#c8d4ca", glow: true },
]

const SKY_MOD: Record<Sky, { upH: number; pupRy: number; label: string }> = {
  clear: { upH: 0, pupRy: 0, label: "" },
  cloudy: { upH: 3, pupRy: 0, label: "くもり" },
  fog: { upH: 6, pupRy: 2, label: "きり" },
  rain: { upH: 9, pupRy: 1, label: "雨" },
  snow: { upH: -5, pupRy: 3, label: "雪" },
  storm: { upH: -6, pupRy: 5, label: "雷" },
}

// 設定
export const LIL = {
  lockBright: 1.0, // ロック画面の白目の明るさの倍率（0.8 だとロック画面でほとんど見えなくなった）
  inward: true, // 片目のとき内側に寄せる（false で真ん中）
  lockGlow: 0, // ロック画面の、目のまわりの光の濃さ（ホーム画面は 0.12）。0 で光を描かない（ウィジェットのメモリを減らすため。前は 0.09）
  lockLight: false, // true でロック画面のコマ数を半分（16 コマ）にして軽くする。16 コマだとまばたきに見えなかったので、光なし・32 コマに戻した
  // ふわふわ：周期のちがう 2 つの上下の揺れを重ねる（lil guy のページと同じ 2.8 秒・1.7 秒）
  // 揺れ幅は目の横幅に対する割合（ページは横 320 に対して 10・4）
  float: [
    { duration: 2.8, ratio: 10 / 320 },
    { duration: 1.7, ratio: 4 / 320 },
  ],
}

// 起きているときの、まぶたの間のいちばん狭いすき間（目の高さ 74 のうち）
const MIN_OPEN = 5

export function moodFor(hour: number, sky?: Sky, temp?: number, isDay = hour >= 6 && hour < 18): Mood {
  const base = STATES.find((s) => hour >= s.r[0] && hour < s.r[1]) ?? STATES[0]
  let upH = 0, pupRy = 0, label = ""
  if (sky) {
    const m = SKY_MOD[sky]
    upH = m.upH; pupRy = m.pupRy; label = m.label
    if (sky === "clear" && isDay) { upH = -3; pupRy = -1; label = "晴れ" }
  }
  if (temp !== undefined) {
    if (temp >= 33) upH += 8
    else if (temp <= 3) { upH -= 4; pupRy -= 1 }
  }
  // 起きている時間帯は、暑いくもりの昼などでも目が消えないように、すき間を少し残す
  const open = base.label === "zzz" ? 0 : MIN_OPEN
  return {
    ...base,
    label: label ? `${base.label}・${label}` : base.label,
    upH: Math.max(0, Math.min(open ? 74 - base.loH - open : 74, base.upH + upH)),
    pupRy: Math.max(5, base.pupRy + pupRy),
  }
}

function brighten(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, "0")
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

// ---- 形（Lilguy スクリプトと同じ。SVG の 320×140 の座標） ----

const EYE_TOP = 28, EYE_BOT = 102, EYE_CY = 70
const EYES = [{ x0: 20, x1: 130, cx: 75, rot: 2 }, { x0: 190, x1: 300, cx: 245, rot: -2 }]
const IRIS_RX = 24, IRIS_RY = 21, PUP_RX = 5
const VIEW_X = 10, VIEW_W = 300, VIEW_H = 140

// 描く範囲（SVG の座標）と、描く目
type View = { x: number; y: number; w: number; h: number; eyes: Eye[] }
const BOTH: View = { x: VIEW_X, y: 0, w: VIEW_W, h: VIEW_H, eyes: EYES }
// 片目だけ（ロック画面に横長を 2 つ並べて、左右 1 つずつにする用）。光と揺れのぶん、まわりを少し空ける
// aspect（枠の横÷縦）をわたすと、描く範囲を枠いっぱいの横長に広げて、目を内側の端に寄せる
// （左の目は右端、右の目は左端。2 つ並べたとき顔らしい間隔になる）
// 置き方（position や Spacer）で寄せるとロック画面でウィジェットが出なかったので、描く範囲の数字だけで寄せている
function oneEye(side: "left" | "right", aspect?: number): View {
  const e = EYES[side === "left" ? 0 : 1]
  const pad = 14
  const h = EYE_BOT - EYE_TOP + pad * 2
  const eyeW = e.x1 - e.x0 + pad * 2
  const w = aspect ? Math.max(eyeW, h * aspect) : eyeW
  const x = side === "left" ? e.x1 + pad - w : e.x0 - pad
  return { x, y: EYE_TOP - pad, w, h, eyes: [e] }
}
export type Side = "both" | "left" | "right"

type Pt = [number, number]
type Eye = (typeof EYES)[number]

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  return [
    u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0],
    u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1],
  ]
}

// Almond: M x0 70 C x0+15 28, x1-15 28, x1 70 C x1-15 102, x0+15 102, x0 70 Z
function almondPoly(e: Eye, n = 32): Pt[] {
  const a: Pt = [e.x0, EYE_CY], b: Pt = [e.x1, EYE_CY]
  const pts: Pt[] = []
  for (let i = 0; i < n; i++) pts.push(bezier(a, [e.x0 + 15, EYE_TOP], [e.x1 - 15, EYE_TOP], b, i / n))
  for (let i = 0; i < n; i++) pts.push(bezier(b, [e.x1 - 15, EYE_BOT], [e.x0 + 15, EYE_BOT], a, i / n))
  return pts
}

function ellipsePoly(cx: number, cy: number, rx: number, ry: number, n = 48): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)])
  }
  return pts
}

// keep the part of poly on the side where f(p) >= 0 (f linear along the edge)
function clipHalf(poly: Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length]
    const fp = f(p), fq = f(q)
    if (fp >= 0) out.push(p)
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq)
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  }
  return out
}

// Sutherland–Hodgman: clip poly by a convex polygon (either winding)
function clipConvex(poly: Pt[], clip: Pt[]): Pt[] {
  let area = 0
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length]
    area += a[0] * b[1] - b[0] * a[1]
  }
  const sign = area >= 0 ? 1 : -1
  let out = poly
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length]
    out = clipHalf(out, p => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])))
  }
  return out
}

function scalePoly(poly: Pt[], cx: number, cy: number, sx: number, sy: number): Pt[] {
  return poly.map(p => [cx + (p[0] - cx) * sx, cy + (p[1] - cy) * sy] as Pt)
}

function rotatePoly(poly: Pt[], deg: number, cx: number, cy: number): Pt[] {
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a)
  return poly.map(([x, y]) => {
    const dx = x - cx, dy = y - cy
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos] as Pt
  })
}

type EyeLayers = { glow: Pt[][], sclera: Pt[], iris: Pt[], pupil: Pt[] }

// One animation frame: blink 0 = state's lids, 1 = upper lid meets lower lid;
// gaze = iris/pupil x offset in SVG units (negative = looking left)
type Pose = { blink: number, gaze: number }
const REST: Pose = { blink: 0, gaze: 0 }

function eyeLayers(e: Eye, state: Mood, pose: Pose = REST): EyeLayers | null {
  const loH = Math.min(state.loH, 74)
  const baseUpH = Math.min(state.upH, 74 - loH)
  const upH = baseUpH + (74 - baseUpH - loH) * pose.blink
  const lidTop = EYE_TOP + upH, lidBot = EYE_BOT - loH

  // visible part of the eye = almond between the lids
  let open = almondPoly(e)
  open = clipHalf(open, p => p[1] - lidTop)
  open = clipHalf(open, p => lidBot - p[1])
  if (open.length < 3 || lidBot - lidTop < 0.5) return null

  const ocx = (e.x0 + e.x1) / 2, ocy = (lidTop + lidBot) / 2
  const w = e.x1 - e.x0, h = lidBot - lidTop
  const R = (poly: Pt[]) => rotatePoly(poly, e.rot, e.cx, EYE_CY)

  // glow: soft green halo behind the open part (largest first)
  const glow: Pt[][] = []
  if (state.glow) {
    for (let i = 3; i >= 1; i--) {
      const g = i * 3
      glow.push(R(scalePoly(open, ocx, ocy, (w + g * 2) / w, (h + g * 2) / h)))
    }
  }

  // sclera, iris, pupil (clipped to the open part)
  return {
    glow,
    sclera: R(open),
    iris: R(clipConvex(ellipsePoly(e.cx + pose.gaze, EYE_CY, IRIS_RX, IRIS_RY), open)),
    pupil: R(clipConvex(ellipsePoly(e.cx + pose.gaze, EYE_CY, PUP_RX, state.pupRy), open)),
  }
}

// SVG units → widget points (k = points per SVG unit); polys < 3 points are skipped
function toPath(polys: Pt[][], k: number, v: View = BOTH): any {
  const path = new Path2D()
  for (const poly of polys) {
    if (poly.length < 3) continue
    path.addLines(poly.map(([x, y]) => ({ x: (x - v.x) * k, y: (y - v.y) * k })))
    path.closeSubpath()
  }
  return path
}

function Eyes({ state, width, pose = REST, lock = false, view = BOTH }: { state: Mood, width: number, pose?: Pose, lock?: boolean, view?: View }) {
  const k = width / view.w
  const frame = { width, height: view.h * k }
  const eyes = view.eyes.map(e => eyeLayers(e, state, pose)).filter((l): l is EyeLayers => l !== null)
  const layer = (pick: (l: EyeLayers) => Pt[]) => toPath(eyes.map(pick), k, view)
  const sclera = layer(l => l.sclera)
  return (
    <ZStack frame={frame}>
      {[0, 1, 2].map(i => (!lock || LIL.lockGlow > 0) && eyes.some(l => l.glow[i])
        ? <PathShape path={layer(l => l.glow[i] || [])} fill={`rgba(88,141,92,${lock ? LIL.lockGlow : 0.12})`} frame={frame} />
        : null)}
      <PathShape path={sclera} fill={lock ? brighten(state.fill, LIL.lockBright) : state.fill} frame={frame} />
      <PathShape path={layer(l => l.iris)} fill="#588d5c" frame={frame} />
      <PathShape path={layer(l => l.pupil)} fill="#000000" frame={frame} />
      {/* dark rim around the open part (HTML: 3.5 black stroke, inner half visible) */}
      <PathShape path={sclera} stroke={{ shapeStyle: '#000000', strokeStyle: { lineWidth: 1.75 * k } }} frame={frame} />
    </ZStack>
  )
}

// Loop of 32 frames over 8s (0.25s each): look around, blink, look left,
// look right. [blink, gaze direction]; gaze is scaled per state below.
const LOOP_SECONDS = 8
const LOOP: [number, number][] = [
  [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0],
  [0.6, 0], [1, 0], [0.6, 0],                          // blink
  [0, 0], [0, 0],
  [0, -0.5], [0, -1], [0, -1], [0, -1], [0, -1], [0, -0.5],  // look left
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0.5], [0, 1], [0, 1], [0, 1], [0, 0.5],          // look right
  [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0],
]

// ロック画面用の軽いループ：16 コマを 8 秒（0.5 秒ずつ）。まばたき・左を見る・右を見るは同じ
const LOOP_LIGHT: [number, number][] = [
  [0, 0], [0, 0], [0, 0],
  [1, 0],                     // blink
  [0, 0],
  [0, -1], [0, -1], [0, -1],  // look left
  [0, 0], [0, 0],
  [0, 1], [0, 1], [0, 1],     // look right
  [0, 0], [0, 0], [0, 0],
]


// 枠（width×height）に合わせて、ふわふわ揺れながらコマ送りする目を置く
// side：両目（both）か、片目だけ（left / right）
export function FitEyes({ m, width, height, lock = false, margin = 0.04, side = "both" }: { m: Mood; width: number; height: number; lock?: boolean; margin?: number; side?: Side }) {
  const view = side === "both" ? BOTH : oneEye(side, LIL.inward ? width / height : undefined)
  const w = Math.min(width, (height * view.w) / view.h) * (1 - margin)
  const k = w / view.w // 1 単位あたりの pt
  // 目がさめている時間帯ほど、視線を大きく動かす（Lilguy と同じ）
  const gazeRange = m.glow ? 9 : 5
  const asleep = view.eyes.every((e) => eyeLayers(e, m) === null)
  // 揺れ幅は、両目のときの横幅（300 単位）に対する割合で決める（片目にしても同じ動きの大きさに見える）
  const amp = (i: number) => k * VIEW_W * LIL.float[i].ratio
  return (
    <ZStack frame={{ width, height }}>
      {asleep ? (
        <Eyes state={m} width={w} lock={lock} view={view} />
      ) : (
        <VStack swingAnimation={{ y: { duration: LIL.float[0].duration, distance: amp(0) } }}>
          <VStack swingAnimation={{ y: { duration: LIL.float[1].duration, distance: amp(1) } }}>
            <AnimatedFrames duration={LOOP_SECONDS}>
              {(lock && LIL.lockLight ? LOOP_LIGHT : LOOP).map(([blink, dir]) => (
                <Eyes state={m} width={w} pose={{ blink, gaze: dir * gazeRange }} lock={lock} view={view} />
              ))}
            </AnimatedFrames>
          </VStack>
        </VStack>
      )}
    </ZStack>
  )
}
