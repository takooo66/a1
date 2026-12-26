// ウィジェットの見た目（widget.tsx から使う）
// 星・ふたつの輪・小さな丸・輪の上の点は clockHandRotationEffect でずっと回り続ける（となりどうしで逆回り）
// 線は swingAnimation でマスの中を行き来する
// 4 本の星は AnimatedFrames のコマ送りでチクタク回り、星くずはまたたき、吊り飾りは振り子のように揺れる
// 大きな輪の惑星は回転を 2 重にして、ふわふわ揺れながら速さに緩急を出す
// 大きな輪のまん中の月（今夜の満ち欠け）は止めておく

import * as S from "scripting"
import { Cmd, Drawing, Env, makeDrawing, skyFromParam } from "./pattern"
import { chooseStyle, makeConstellation } from "./constellation"

const { ZStack, PathShape, AnimatedFrames } = S as any
const Path2D: any = (S as any).Path2D ?? (globalThis as any).Path2D

// クロームのようなグラデーション（左上から右下へ）
function chromeStyle(colors: string[]): any {
  return {
    gradient: colors.map((color, i) => ({ color, location: i / (colors.length - 1) })),
    startPoint: { x: 0.15, y: 0 },
    endPoint: { x: 0.85, y: 1 },
  }
}

function toPath(cmds: Cmd[]): any {
  const p = new Path2D()
  for (const c of cmds) {
    if (c.t === "M") p.move({ x: c.x, y: c.y })
    else if (c.t === "L") p.addLine({ x: c.x, y: c.y })
    else if (c.t === "Q") p.addQuadCurve({ x: c.x, y: c.y }, { x: c.cx, y: c.cy })
    else if (c.t === "A") p.addRelativeArc({ center: { x: c.cx, y: c.cy }, radius: c.r, startAngle: c.a0, delta: c.da })
    else if (c.t === "Z") p.closeSubpath()
    else if (c.t === "C") p.addEllipse({ x: c.cx - c.r, y: c.cy - c.r, width: c.r * 2, height: c.r * 2 })
    else if (c.t === "R") p.addRect({ x: c.x, y: c.y, width: c.w, height: c.h })
  }
  return p
}

// 線の太さの倍率（ロック画面では縮めて表示するので、そのぶん太くする）
let LK = 1

function line(color: any, width: number, dash?: number[]) {
  const strokeStyle: any = { lineWidth: width * LK, lineCap: "butt", lineJoin: "miter" }
  if (dash) strokeStyle.dash = dash
  return { shapeStyle: color, strokeStyle }
}

// frameBox があるときだけ、その帯の位置に置く（ないときは今までどおり箱いっぱい）
function wrapFrames(fb: any, fbox: any, fpos: any, el: any) {
  return fb ? (
    <ZStack frame={fbox} position={fpos}>
      {el}
    </ZStack>
  ) : (
    el
  )
}

// レールの玉：マスの角を軸に回る腕の先に、背景色で塗った小さな輪を乗せる（マスの形で切るので、レールの弧の上だけに見える）
function riderView(rd: NonNullable<Drawing["stars"][number]["rider"]>, color: any, bg: any, width: number) {
  const maxR = Math.max(...rd.balls.map((b) => b.r))
  const n = 2 * (rd.r + maxR + HALO) + 2
  const rb = { width: n, height: n }
  const at = (b: { da: number; r: number }, grow = 0): Cmd[] => {
    const a = rd.a0 + b.da
    return [{ t: "C", cx: n / 2 + rd.r * Math.sin(a), cy: n / 2 - rd.r * Math.cos(a), r: b.r + grow }]
  }
  const rings = rd.balls.filter((b) => !b.fill).flatMap((b) => at(b))
  const dots = rd.balls.filter((b) => b.fill).flatMap((b) => at(b))
  const halos = rd.balls.filter((b) => b.fill).flatMap((b) => at(b, HALO))
  return (
    <ZStack frame={rb} position={{ x: rd.cx, y: rd.cy }}>
      <ZStack frame={rb} scaleEffect={rd.ccw ? { x: -1, y: 1 } : 1}>
        <ZStack frame={rb} clockHandRotationEffect={rd.period}>
          {rings.length ? <PathShape path={toPath(rings)} fill={bg} frame={rb} /> : null}
          {rings.length ? <PathShape path={toPath(rings)} stroke={line(color, width)} frame={rb} /> : null}
          {halos.length ? <PathShape path={toPath(halos)} fill={bg} frame={rb} /> : null}
          {dots.length ? <PathShape path={toPath(dots)} fill={color} frame={rb} /> : null}
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// 2 本の腕を逆向きに回して重ねた先の玉：時計回りに回る腕（h1）の先に、絶対で逆回りになる腕（h2）をつなぐ。
// 位置 = a + h1·e^{i(a1+φ)} + h2·e^{i(a2−φ)}（同じ長さならまっすぐ往復、ちがう長さならだ円）
function shuttleView(sh: NonNullable<Drawing["stars"][number]["shuttle"]>, color: any, bg: any) {
  const n1 = 2 * (sh.h1 + sh.h2 + sh.ballR) + 4 // 1 本目の回転の箱
  const n2 = 2 * (sh.h2 + sh.ballR) + 4 // 2 本目の回転の箱
  // 2 本目の腕は左右反転した中で 2 倍の速さで回すので、点も反転して置く
  const dot: Cmd[] = [{ t: "C", cx: n2 / 2 - sh.h2 * Math.cos(sh.a2), cy: n2 / 2 + sh.h2 * Math.sin(sh.a2), r: sh.ballR }]
  const halo: Cmd[] = [{ t: "C", cx: n2 / 2 - sh.h2 * Math.cos(sh.a2), cy: n2 / 2 + sh.h2 * Math.sin(sh.a2), r: sh.ballR + HALO }]
  return (
    <ZStack frame={{ width: n1, height: n1 }} position={{ x: sh.ax, y: sh.ay }}>
      <ZStack frame={{ width: n1, height: n1 }} clockHandRotationEffect={sh.period}>
        <ZStack frame={{ width: n2, height: n2 }} position={{ x: n1 / 2 + sh.h1 * Math.cos(sh.a1), y: n1 / 2 + sh.h1 * Math.sin(sh.a1) }}>
          <ZStack frame={{ width: n2, height: n2 }} scaleEffect={{ x: -1, y: 1 }}>
            <ZStack frame={{ width: n2, height: n2 }} clockHandRotationEffect={sh.period / 2}>
              {sh.ghost === undefined ? <PathShape path={toPath(halo)} fill={bg} frame={{ width: n2, height: n2 }} /> : null}
              {sh.ghost !== undefined ? (
                <PathShape path={toPath(dot)} fill={color} opacity={sh.ghost} frame={{ width: n2, height: n2 }} />
              ) : sh.hollow ? (
                <PathShape path={toPath(dot)} stroke={line(color, 1)} frame={{ width: n2, height: n2 }} />
              ) : (
                <PathShape path={toPath(dot)} fill={color} frame={{ width: n2, height: n2 }} />
              )}
            </ZStack>
          </ZStack>
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// 腕をつないだ玉（緩急のある輪）：腕を 1 本ずつ入れ子にして、それぞれの速さで回す。
// 腕 i は、ひとつ外の腕から見て (rate_i − rate_{i−1}) の速さで回る。逆回りが要るときは、左右反転した中で回す（反転の中では、置く位置も左右反転）
function epiView(e: NonNullable<Drawing["stars"][number]["epi"]>, color: any, bg: any, width: number) {
  const arms = [...e.arms].sort((a, b) => a.rate - b.rate)
  // upright：最後に、それまでの回転を打ち消す段（長さ 0）を足す。先の形は傾かずに平行に動く
  if (e.upright) arms.push({ h: 0, a: 0, rate: 0 })
  const cmax = e.content ? Math.max(0, ...e.content.flatMap((c: any) => [Math.abs(c.x ?? 0), Math.abs(c.y ?? 0), Math.abs(c.cx ?? 0) + (c.r ?? 0), Math.abs(c.cy ?? 0) + (c.r ?? 0)])) : 0
  const pad = Math.max(e.ballR + HALO, cmax) + 2
  const build = (i: number, flipped: boolean, prevRate: number): any => {
    const rest = arms.slice(i).reduce((s, a) => s + a.h, 0)
    const n = 2 * (rest + pad)
    const box = { width: n, height: n }
    const am = arms[i]
    let local = flipped ? -(am.rate - prevRate) : am.rate - prevRate
    const flip = local < 0
    if (flip) local = -local
    const inner = flip ? !flipped : flipped
    const vx = am.h * Math.cos(am.a), vy = am.h * Math.sin(am.a)
    const px = n / 2 + (inner ? -vx : vx), py = n / 2 + vy
    let tip: any
    if (i === arms.length - 1 && e.content) {
      // 先の形：反転の中では左右反転して置く
      const m = (c: any): Cmd => {
        const fx = (v: number) => px + (inner ? -v : v), fy = (v: number) => py + v
        if (c.t === "C") return { ...c, cx: fx(c.cx), cy: fy(c.cy) }
        if (c.t === "Z") return c
        if (c.t === "Q") return { ...c, x: fx(c.x), y: fy(c.y), cx: fx(c.cx), cy: fy(c.cy) }
        return { ...c, x: fx(c.x), y: fy(c.y) }
      }
      tip = <PathShape path={toPath(e.content.map(m))} fill={color} frame={box} />
    } else if (i === arms.length - 1) {
      const dot: Cmd[] = [{ t: "C", cx: px, cy: py, r: e.ballR }]
      const halo: Cmd[] = [{ t: "C", cx: px, cy: py, r: e.ballR + HALO }]
      tip = e.fill ? (
        <ZStack frame={box}>
          <PathShape path={toPath(halo)} fill={bg} frame={box} />
          <PathShape path={toPath(dot)} fill={color} frame={box} />
        </ZStack>
      ) : (
        <ZStack frame={box}>
          <PathShape path={toPath(dot)} fill={bg} frame={box} />
          <PathShape path={toPath(dot)} stroke={line(color, width)} frame={box} />
        </ZStack>
      )
    } else {
      const next = 2 * (arms.slice(i + 1).reduce((s, a) => s + a.h, 0) + pad)
      tip = (
        <ZStack frame={{ width: next, height: next }} position={{ x: px, y: py }}>
          {build(i + 1, inner, am.rate)}
        </ZStack>
      )
    }
    const spun = local === 0 ? (
      <ZStack frame={box}>{tip}</ZStack>
    ) : (
      <ZStack frame={box} clockHandRotationEffect={e.period / local}>
        {tip}
      </ZStack>
    )
    return flip ? (
      <ZStack frame={box} scaleEffect={{ x: -1, y: 1 }}>
        {spun}
      </ZStack>
    ) : (
      spun
    )
  }
  const n0 = 2 * (arms.reduce((s, a) => s + a.h, 0) + pad)
  return (
    <ZStack frame={{ width: n0, height: n0 }} position={{ x: e.ax, y: e.ay }}>
      {build(0, false, 0)}
    </ZStack>
  )
}

const PI = Math.PI
// 玉のまわりの背景色のふち（塗りの丸の上を通るときも、玉が見えるように）
const HALO = 1.1

export function PatternView({ d, lineScale = 1 }: { d: Drawing; lineScale?: number }) {
  LK = lineScale
  const th = d.theme
  const W = d.width, H = d.height
  const size = { width: W, height: H }
  const panel = toPath(d.panel)
  return (
    <ZStack frame={size} widgetBackground={th.outer}>
      <PathShape path={panel} fill={th.panel} frame={size} />
      <ZStack frame={size} clipShape={panel}>
        {d.fills.length ? <PathShape path={toPath(d.fills)} fill={th.ink} frame={size} /> : null}
        {d.bgStrokes.length ? <PathShape path={toPath(d.bgStrokes)} stroke={line(th.panel, d.lineWidth)} frame={size} /> : null}
        {d.strokes.length ? <PathShape path={toPath(d.strokes)} stroke={line(th.ink, d.lineWidth)} frame={size} /> : null}
        <PathShape path={toPath(d.grid)} stroke={line(th.ink, d.lineWidth)} frame={size} />
        {d.stars.map((st) => {
          const color: any = st.color === "bg" ? th.panel : st.chrome && th.chrome ? chromeStyle(th.chrome) : th.ink
          const box = { width: st.w ?? st.size, height: st.h ?? st.size }
          // 回る（clockHandRotationEffect）か、行き来する（swingAnimation）か、コマ送り（回転なし）
          // 線のひし形は、行き来（swing）しながら中のコマ送りも動かす
          const motion: any = st.still
            ? {}
            : st.swing
              ? { swingAnimation: { [st.swing.axis]: { duration: st.swing.duration, distance: st.swing.distance } } }
              : st.frames
                ? {}
                : { clockHandRotationEffect: st.period }
          const fb = st.frameBox
          const fbox = fb ? { width: fb.w, height: fb.h } : box
          const fpos = fb ? { x: fb.x + fb.w / 2, y: fb.y + fb.h / 2 } : { x: box.width / 2, y: box.height / 2 }
          const ep = st.epicycle
          const epBox = ep ? { width: ep.rho * 2 + ep.dotR * 2 + 2, height: ep.rho * 2 + ep.dotR * 2 + 2 } : null
          return (
            // 置く → マスで切る → 左右反転（逆回りにする）→ 回す、の順に入れ子にする
            <ZStack frame={box} position={{ x: st.x, y: st.y }}>
              <ZStack frame={box} clipped={st.clip} {...(st.clipPath ? { clipShape: toPath(st.clipPath) } : {})}>
                <ZStack frame={box} scaleEffect={st.spin < 0 ? { x: -1, y: 1 } : 1}>
                  <ZStack frame={box} {...motion}>
                    {st.frames ? (
                      // コマ送りは、frameBox があればその細い帯の中だけに描く（全部のコマを重ねて持つので、小さいほど軽い）
                      wrapFrames(fb, fbox, fpos,
                        <AnimatedFrames duration={st.frameDuration}>
                        {st.frames.map((f, i) =>
                          st.frameLayers ? (
                            <ZStack frame={fbox}>
                              {st.frameLayers[i].map((l) => (
                                <PathShape path={toPath(l.cmds)} fill={color} frame={fbox} opacity={l.opacity} />
                              ))}
                            </ZStack>
                          ) : st.frameStrokes ? (
                            <ZStack frame={fbox}>
                              <PathShape path={toPath(st.frameStrokes[i])} stroke={line(color, st.strokeWidth)} frame={fbox} />
                              {f.length ? <PathShape path={toPath(f)} fill={color} frame={fbox} /> : null}
                            </ZStack>
                          ) : (
                            <PathShape path={toPath(f)} fill={color} frame={fbox} opacity={st.frameOpacity?.[i] ?? 1} />
                          ),
                        )}
                      </AnimatedFrames>,
                      )
                    ) : null}
                    {ep && epBox ? (
                      // 小さな回転（逆回り）の上に衛星の点を乗せる
                      <ZStack frame={epBox} position={{ x: ep.cx, y: ep.cy }}>
                        <ZStack frame={epBox} scaleEffect={{ x: -1, y: 1 }}>
                          <ZStack frame={epBox} clockHandRotationEffect={ep.period}>
                            <PathShape
                              path={toPath([{ t: "C", cx: epBox.width / 2, cy: epBox.height / 2 - ep.rho, r: ep.dotR }])}
                              fill={color}
                              frame={epBox}
                            />
                          </ZStack>
                        </ZStack>
                      </ZStack>
                    ) : null}
                    {st.rider ? riderView(st.rider, color, th.panel, st.strokeWidth) : null}
                    {st.epi ? epiView(st.epi, color, th.panel, st.strokeWidth) : null}
                    {st.shuttle ? shuttleView(st.shuttle, color, th.panel) : null}
                    {st.fill.length ? <PathShape path={toPath(st.fill)} fill={color} frame={box} /> : null}
                    {st.stroke.length ? <PathShape path={toPath(st.stroke)} stroke={line(color, st.strokeWidth, st.dash)} frame={box} /> : null}
                  </ZStack>
                </ZStack>
              </ZStack>
            </ZStack>
          )
        })}
      </ZStack>
      <PathShape path={panel} stroke={line(th.ink, d.lineWidth)} opacity={0.35} frame={size} />
    </ZStack>
  )
}

// param: ウィジェットのパラメータ（「星座」「模様」でスタイルを、「晴れ」「くもり」「雨」「雪」「雷」で天気を決められる）
export function drawingNow(width: number, height: number, now = new Date(), env: Env = {}, param = "", rows?: number): Drawing {
  const seed = Math.floor(Math.random() * 0x100000000)
  if (chooseStyle(param, now.getHours()) === "constellation") return makeConstellation(seed, now.getHours(), width, height)
  // パラメータに「雨」「雪」などがあれば、その天気でためせる
  const sky = skyFromParam(param) ?? env.sky
  return makeDrawing(seed, now.getHours(), width, height, rows, { ...env, now, sky })
}

// ロック画面の横長ウィジェット（accessoryRectangular）用
// - ホーム画面より小さい枠なので、ひとまわり大きく描いてから縮め、線はそのぶん太くする
// - ロック画面は iOS が白一色にするので、地を黒（＝透ける）、線を白にする
// draw: 描く大きさの倍率（小さいほど図形が大きく見える）/ rows: 縦のマスの数 / line: 線の太さの倍率
// dot: 玉の半径 / len: 玉の道のマスの数（マスが少ないので、ホーム画面の 8〜14 より短くしないと玉が出ない）
export const LOCK = { draw: 1.2, rows: 2.0, line: 1.25, dot: 2.8, len: [4, 8] as [number, number] }

export function lockTheme(d: Drawing): Drawing {
  d.theme = { ...d.theme, outer: "#000000", panel: "#000000", ink: "#FFFFFF", chrome: undefined }
  return d
}

export function LockView({ d, width, height }: { d: Drawing; width: number; height: number }) {
  const k = Math.min(width / d.width, height / d.height)
  return (
    <ZStack frame={{ width, height }}>
      <ZStack frame={{ width: d.width, height: d.height }} scaleEffect={k}>
        {PatternView({ d, lineScale: LOCK.line })}
      </ZStack>
    </ZStack>
  )
}
