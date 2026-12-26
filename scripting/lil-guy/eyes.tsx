// lil guy の目（widget.tsx・index.tsx から使う）
// 形と数字は lilguy リポジトリの index.html・lilguy-widget.js と同じ（SVG の 320×140 の座標で描いて、枠に合わせて縮める）
//
// 動き（ウィジェットで動かせるものだけ）
// - きょろきょろ：瞳を、逆回りの腕 2 本の先に乗せて、横長の楕円の上をゆっくり動かす（clockHandRotationEffect）
//   腕の向きを打ち消すので、縦長の瞳は傾かない
// - まばたき：まぶたをコマ送り（AnimatedFrames）で、ときどき閉じる
//
// ロック画面は iOS が白一色にするので、黒は透けて、明るいところほど白く見える

import * as S from "scripting"

const { ZStack, PathShape, AnimatedFrames } = S as any
const Path2D: any = (S as any).Path2D ?? (globalThis as any).Path2D

export type Sky = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm"
export type Mood = { label: string; upH: number; loH: number; pupRy: number; fill: string; glow: boolean }

// 時間帯（lilguy-widget.js の STATES と同じ）。upH・loH：上下のまぶたの高さ（目の高さ 74 のうち）
export const STATES: (Mood & { r: [number, number] })[] = [
  { r: [0, 4], label: "still up", upH: 18, loH: 8, pupRy: 26, fill: "#bccabc", glow: true },
  { r: [4, 12], label: "zzz", upH: 70, loH: 0, pupRy: 7, fill: "#181c18", glow: false },
  { r: [12, 16], label: "meh", upH: 46, loH: 18, pupRy: 16, fill: "#58625a", glow: false },
  { r: [16, 21], label: "warming", upH: 24, loH: 10, pupRy: 22, fill: "#899590", glow: false },
  { r: [21, 24], label: "peak", upH: 14, loH: 6, pupRy: 28, fill: "#c8d4ca", glow: true },
]

// 天気でまぶた・瞳を変える（index.html の applyWeatherMod と同じ数字）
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
  lookPeriod: 30, // きょろきょろ 1 周の秒数
  lookX: 7, // 瞳が横に動く幅（SVG の単位）
  lookY: 3, // 縦に動く幅
  blinkEvery: 5, // まばたきの間隔（秒）
  blinkFrames: 50, // 1 周のコマ数（1 コマ = blinkEvery / blinkFrames 秒）
  lockBright: 1.25, // ロック画面で白目を明るくする倍率（白一色で暗くなりすぎないように）
}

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
  return {
    ...base,
    label: label ? `${base.label}・${label}` : base.label,
    upH: Math.max(0, Math.min(72, base.upH + upH)),
    pupRy: Math.max(5, base.pupRy + pupRy),
  }
}

// ---- 形 ----

const EYE_TOP = 28, EYE_BOT = 102, EYE_CY = 70
const EYES = [{ x0: 20, x1: 130, cx: 75, rot: 2 }, { x0: 190, x1: 300, cx: 245, rot: -2 }]
const IRIS_RX = 24, IRIS_RY = 21, PUP_RX = 5
export const VIEW = { w: 320, h: 140 }

type Pt = { x: number; y: number }
type E = (typeof EYES)[number]

// 目の中心のまわりに ±2° 傾ける（SVG の rotate(±2 cx 70) と同じ）
function tilt(e: E) {
  const a = (e.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  return (x: number, y: number): Pt => {
    const dx = x - e.cx, dy = y - EYE_CY
    return { x: e.cx + dx * c - dy * s, y: EYE_CY + dx * s + dy * c }
  }
}

function almond(e: E, grow = 0, p = new Path2D(), reverse = false): any {
  const T = tilt(e)
  const x0 = e.x0 - grow, x1 = e.x1 + grow, top = EYE_TOP - grow, bot = EYE_BOT + grow
  const [a, b] = reverse ? [bot, top] : [top, bot]
  p.move(T(x0, EYE_CY))
  p.addCurve(T(x1, EYE_CY), T(x0 + 15, a), T(x1 - 15, a))
  p.addCurve(T(x0, EYE_CY), T(x1 - 15, b), T(x0 + 15, b))
  p.closeSubpath()
  return p
}

// 傾けた長方形（まぶた）
function rect(e: E, x: number, y: number, w: number, h: number, p = new Path2D()): any {
  const T = tilt(e)
  p.move(T(x, y)); p.addLine(T(x + w, y)); p.addLine(T(x + w, y + h)); p.addLine(T(x, y + h))
  p.closeSubpath()
  return p
}

function lids(e: E, upH: number, loH: number): any {
  const p = new Path2D()
  if (upH > 0) rect(e, e.x0 - 4, EYE_TOP - 4, e.x1 - e.x0 + 8, upH + 4, p)
  if (loH > 0) rect(e, e.x0 - 4, EYE_BOT - loH, e.x1 - e.x0 + 8, loH + 4, p)
  return p
}

function brighten(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, "0")
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

// ---- 部品 ----

// 瞳（虹彩＋縦長の瞳孔）。box の真ん中に描く
function Pupil({ m, box }: { m: Mood; box: number }) {
  const c = box / 2
  const iris = new Path2D()
  iris.addEllipse({ x: c - IRIS_RX, y: c - IRIS_RY, width: IRIS_RX * 2, height: IRIS_RY * 2 })
  const pup = new Path2D()
  pup.addEllipse({ x: c - PUP_RX, y: c - m.pupRy, width: PUP_RX * 2, height: m.pupRy * 2 })
  return (
    <ZStack frame={{ width: box, height: box }}>
      <PathShape path={iris} fill="#588d5c" frame={{ width: box, height: box }} />
      <PathShape path={pup} fill="#000000" frame={{ width: box, height: box }} />
    </ZStack>
  )
}

// 逆回りに回す（左右反転 → 回す → 左右反転）
function reverseSpin(box: number, period: number, child: any) {
  const f = { width: box, height: box }
  return (
    <ZStack frame={f} scaleEffect={{ x: -1, y: 1 }}>
      <ZStack frame={f} clockHandRotationEffect={period}>
        <ZStack frame={f} scaleEffect={{ x: -1, y: 1 }}>
          {child}
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// きょろきょろ：腕 1（長さ a、正回り）の先に腕 2（長さ b、逆回り）をつなぐと、先は横 a+b・縦 a-b の楕円を描く
// 腕 2 の箱は腕 1 に対して 2 倍の速さで逆回り、瞳の箱は腕 2 に対して正回りにして、瞳の向きを元に戻す
function Looking({ m, e }: { m: Mood; e: E }) {
  const P = LIL.lookPeriod
  const a = (LIL.lookX + LIL.lookY) / 2, b = (LIL.lookX - LIL.lookY) / 2
  const box = 64 // 瞳が入る大きさ（虹彩 48×42）
  const f = { width: box, height: box }
  const pupilUpright = (
    <ZStack frame={f} clockHandRotationEffect={P}>
      <Pupil m={m} box={box} />
    </ZStack>
  )
  const arm2 = (
    <ZStack frame={f} position={{ x: box / 2 + b, y: box / 2 }}>
      {pupilUpright}
    </ZStack>
  )
  const arm2Spin = reverseSpin(box, P / 2, <ZStack frame={f}>{arm2}</ZStack>)
  return (
    <ZStack frame={f} position={{ x: e.cx, y: EYE_CY }}>
      <ZStack frame={f} clockHandRotationEffect={P}>
        <ZStack frame={f} position={{ x: box / 2 + a, y: box / 2 }}>
          {arm2Spin}
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// まばたき：ほとんどのコマは開いたまま、最後の 3 コマで 半分 → 閉じる → 半分
function Blinking({ m, e }: { m: Mood; e: E }) {
  const N = LIL.blinkFrames
  const full = 74 - m.loH
  const half = m.upH + (full - m.upH) * 0.55
  const steps = Array.from({ length: N }, (_, i) => (i === N - 3 || i === N - 1 ? half : i === N - 2 ? full : m.upH))
  const fv = { width: VIEW.w, height: VIEW.h }
  return (
    <AnimatedFrames duration={LIL.blinkEvery}>
      {steps.map((up) => (
        <PathShape path={lids(e, up, m.loH)} fill="#000000" frame={fv} />
      ))}
    </AnimatedFrames>
  )
}

export function EyesView({ m, lock = false }: { m: Mood; lock?: boolean }) {
  const fv = { width: VIEW.w, height: VIEW.h }
  const fill = lock ? brighten(m.fill, LIL.lockBright) : m.fill
  return (
    <ZStack frame={fv}>
      {EYES.map((e) => {
        const shape = almond(e)
        let glow: any = null
        if (m.glow) {
          // 目のまわりの光：アーモンドの外側の輪を 3 重に
          const rings = [1, 2, 3].map((i) => almond(e, 1.75, almond(e, 1.75 + i * 3), true))
          glow = rings.map((r) => <PathShape path={r} fill="#588d5c" opacity={lock ? 0.22 : 0.12} frame={fv} />)
        }
        return (
          <ZStack frame={fv}>
            {glow}
            <ZStack frame={fv} clipShape={shape}>
              <PathShape path={shape} fill={fill} frame={fv} />
              <Looking m={m} e={e} />
              {m.upH >= 70 ? <PathShape path={lids(e, m.upH, m.loH)} fill="#000000" frame={fv} /> : <Blinking m={m} e={e} />}
            </ZStack>
            <PathShape path={shape} stroke={{ shapeStyle: "#000000", strokeStyle: { lineWidth: 3.5 } }} frame={fv} />
          </ZStack>
        )
      })}
    </ZStack>
  )
}

// 枠（width×height）に合わせて縮める
export function FitEyes({ m, width, height, lock = false, margin = 0.04 }: { m: Mood; width: number; height: number; lock?: boolean; margin?: number }) {
  const k = Math.min(width / VIEW.w, height / VIEW.h) * (1 - margin)
  return (
    <ZStack frame={{ width, height }}>
      <ZStack frame={{ width: VIEW.w, height: VIEW.h }} scaleEffect={k}>
        <EyesView m={m} lock={lock} />
      </ZStack>
    </ZStack>
  )
}
