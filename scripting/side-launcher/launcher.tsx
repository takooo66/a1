// サイドランチャー — Scripting (iOS) 用
// 実行すると、丸いホイールが画面の横から転がって出てくる。分類を選ぶとホイールが回り、
// 外側にアプリの丸が扇形に飛び出す。タップするとそのアプリが開く。
// 終わり方は signal.ts で、裏で待っている intent.tsx に伝える

import * as S from "scripting"
import { App, availableHaptics, FONTS, Group, HomeMode, HubFont, MAX_GROUPS, PRESETS, ThemeName, Side, WEATHER_GROUP, appGroups, fetchIcons, groupIndex, groupURL, loadFont, loadGroups, loadHaptic, loadHomeMode, loadSide, loadTheme, saveFont, playHaptic, saveGroups, saveHaptic, saveHomeMode, saveSide, saveTheme, searchStore, shortcutItem, shortcutName, siteItem, siteName, storePage, toURL, urlsOf } from "./apps"
import { Art, Cmd, APP_GLYPHS, GLYPHS, appRing, boldArcs, crosses, emblem, geometry, hubRing, iconRing, orbits, outerRing, pickRing, sparkles, spoke, thorns } from "./art"
import { BLURS, Backdrop, DIMS, blurredHome, homeImage, loadBackdrop, pickHomeImage, saveBackdrop } from "./backdrop"
import { applyBackup, exportBackup, isSort, readBackup } from "./backup"
import { sendEnding } from "./signal"
import { SKY } from "./sky"
import { DOME_MID, DOME_STEP, ICONS, RAIN_STRIP, SKIES, SNOW_STRIP, Strip, domeRing, numberArt, panelArt } from "./dome"
import { STAY_URL, Stay, canStay, loadStay, saveStay, startStay } from "./stay"
import { CLOCK, Face, HALO, HEAD, Label, REACH, TAG, TAIL, battery, clockBody, clockFace, loadClock, loadPlace, saveClock, tagArt } from "./clock"
import { Forecast, Panel, dayPanels, hourPanels, isFresh, loadForecast, savedForecast } from "./weather"

const {
  Button, Circle, HStack, Image, List, Navigation, NavigationStack, PathShape, RoundedRectangle,
  Section, Spacer, Text, TextField, VStack, ZStack, Rectangle, useEffect, useMemo, useRef, useState,
} = S as any
const G: any = globalThis
const Animation: any = (S as any).Animation ?? G.Animation
const Path2D: any = (S as any).Path2D ?? G.Path2D
const DragGesture: any = (S as any).DragGesture ?? G.DragGesture

// iOS にはアプリからホーム画面へ戻る方法がないので、ショートカットの「ホーム画面に移動」に頼む。
// 動きが "url" のときだけ、この名前のショートカットを開く
const HOME_SHORTCUT = "GoHome"
const HOME_LABELS: Record<HomeMode, string> = {
  result: "ホームに戻る",
  url: "ホームに戻る（GoHome を使う）",
  none: "閉じるだけ",
}
const HOME_ORDER: HomeMode[] = ["result", "url", "none"]

// ---- 見た目の調整 ----

const WHEEL = 290 // ホイールの直径
const HUB = 104 // 中央の丸の直径
const RING = 100 // 中心から分類の記号までの距離
const PICK = 56 // 分類の記号を押せる範囲
const FAN = 201 // 中心からアプリの丸までの距離
const APP = 62 // アプリの輪の直径
const ICON = 48 // その中のアイコンの直径
const FAN_STEP = 19.5 // アプリの丸の間隔（度）
const PAGE = 7 // 扇形に一度に出すアプリの数。これより多いときはページに分ける
const EDGE = 66 // 画面の端からホイールの中心までの距離
const ROLL = 220 // 出てくるときに転がる角度
// なぞったときの動き。ページめくりと同じで、1 回はらうと強さに関係なく 1 つ進む
const GRAB = 10 // 指がこの長さ動いたら回し始める
const PITCH = 70 // なぞり続けるとき、分類を 1 つ進めるのに指を動かす長さ
const FLICK = 150 // 離したときにこれより速ければ（1 秒に進む長さ）、はらったとみなす
const ONE = 300 // なぞり始めてからこの時間（ミリ秒）までは、1 つより先へ進めない
const TURN_OVER = 0.3 // ゆっくり離したとき、これだけ（分類いくつ分か）動いていれば次へ進む
const BEAT = 3000 // 星のまたたきと、輪がひとりでに回る間隔（ミリ秒）

// 磨いた金属のようなグラデーション（左上から右下へ）
function metal(colors: string[]): any {
  return {
    gradient: colors.map((color, i) => ({ color, location: i / (colors.length - 1) })),
    startPoint: { x: 0.15, y: 0 },
    endPoint: { x: 0.85, y: 1 },
  }
}

// line = 線の色 / bright = 選択中や文字 / shine = 太い弧とアプリの記号
const THEMES: Record<ThemeName, any> = {
  silver: {
    line: "204, 212, 230", bright: "#F4F7FF", back: "#050608",
    disc: "rgba(5, 6, 9, 0.74)", hub: "rgba(7, 8, 12, 0.95)",
    shine: metal(["#FFFFFF", "#9BA4B8", "#EEF2FB", "#7F889C", "#E4E9F5"]),
  },
  gold: {
    line: "224, 184, 98", bright: "#F5E6B8", back: "#090A0F",
    disc: "rgba(7, 9, 18, 0.7)", hub: "rgba(9, 11, 22, 0.94)",
    shine: "rgba(224, 184, 98, 1)",
  },
}
let themeName: ThemeName = loadTheme()
let C = THEMES[themeName]
const ink = (a: number) => `rgba(${C.line}, ${a})`

function applyTheme(name: ThemeName) {
  themeName = name
  C = THEMES[name]
}

function spring(duration: number, bounce: number, value: any, delay = 0): any {
  try {
    const a = Animation.spring({ duration, bounce })
    return { animation: delay ? a.delay(delay) : a, value }
  } catch {
    return undefined // 動きが使えない版では、そのまま表示する
  }
}

// 中心から angle 度・距離 r の位置（0 度が右、時計回り）
function polar(angle: number, r: number) {
  const t = (angle * Math.PI) / 180
  return { x: r * Math.cos(t), y: r * Math.sin(t) }
}

// 画面を閉じて終わる。ホームやほかのアプリへの切り替えと重なると、閉じる指示が効かずに画面が残ることがあるので、
// アプリに戻ってきたときと、少したったあとに、まだ残っていれば閉じ直す（ふつうに閉じたら、その前にスクリプトが終わる）
function leave() {
  const again = () => {
    try { Navigation.dismiss() } catch {}
    setTimeout(() => (S as any).Script.exit(), 400)
  }
  try {
    const events = (S as any).AppEvents ?? G.AppEvents
    events?.scenePhase?.addListener?.((phase: string) => { if (phase === "active") again() })
  } catch {}
  setTimeout(again, 1500)
  Navigation.dismiss()
}

async function openApp(app: App, finish: () => void) {
  let ok: any = false
  await sendEnding("app") // アプリが切り替わる前に、待っている側を終わらせる
  for (const url of urlsOf(app)) {
    try {
      ok = await G.Safari.openURL(url)
    } catch {
      ok = false
    }
    if (ok !== false) break
  }
  if (ok === false) {
    await G.Dialog.alert({
      title: `${app.name} を開けませんでした`,
      message: `アプリが入っていないか、URL（${app.url}）が違います。設定から直せます`,
    })
    return
  }
  finish()
}

// ---- アイコン ----

function SymbolIcon({ app, size }: { app: App; size: number }) {
  return (
    <ZStack frame={{ width: size, height: size }}>
      <RoundedRectangle cornerRadius={size * 0.23} fill={app.color ?? "#6B7280"} />
      {app.symbol ? (
        <Image systemName={app.symbol} font={size * 0.45} foregroundStyle="white" />
      ) : (
        <Text font={size * 0.45} foregroundStyle="white">{app.name.slice(0, 1)}</Text>
      )}
    </ZStack>
  )
}

function AppIcon({ app, size }: { app: App; size: number }) {
  const spare = <SymbolIcon app={app} size={size} />
  if (!app.icon) return spare
  return (
    <Image
      imageUrl={app.icon}
      resizable
      placeholder={spare}
      frame={{ width: size, height: size }}
      clipShape={{ type: "rect", cornerRadius: size * 0.23 }}
    />
  )
}

// ---- 線画 ----

function toPath(cmds: Cmd[]): any {
  const p = new Path2D()
  for (const c of cmds) {
    if (c.t === "M") p.move({ x: c.x, y: c.y })
    else if (c.t === "L") p.addLine({ x: c.x, y: c.y })
    else if (c.t === "A") p.addRelativeArc({ center: { x: c.cx, y: c.cy }, radius: c.r, startAngle: c.a0, delta: c.da })
    else if (c.t === "Z") p.closeSubpath()
    else p.addEllipse({ x: c.cx - c.r, y: c.cy - c.r, width: c.r * 2, height: c.r * 2 })
  }
  return p
}

// 同じ図形のパスは 1 回だけ作る
const paths = new WeakMap<Cmd[], any>()
function pathOf(cmds: Cmd[]): any {
  if (!paths.has(cmds)) paths.set(cmds, toPath(cmds))
  return paths.get(cmds)
}

function stroke(color: string, lineWidth: number) {
  return { shapeStyle: color, strokeStyle: { lineWidth, lineCap: "round", lineJoin: "miter" } }
}

function Lines({ art, color, width = 0.9, glow = false }: { art: Art; color: string; width?: number; glow?: boolean }) {
  const f = { width: art.size, height: art.size }
  return (
    <ZStack frame={f}>
      {glow ? <PathShape path={pathOf(art.line)} stroke={stroke(ink(0.1), 8)} frame={f} /> : null}
      {glow ? <PathShape path={pathOf(art.line)} stroke={stroke(ink(0.2), 4)} frame={f} /> : null}
      {art.line.length ? <PathShape path={pathOf(art.line)} stroke={stroke(color, width)} frame={f} /> : null}
      {art.dot.length ? <PathShape path={pathOf(art.dot)} fill={color} frame={f} /> : null}
    </ZStack>
  )
}

const ART = {
  outer: outerRing(WHEEL),
  bold: boldArcs(WHEEL),
  thorns: thorns(WHEEL),
  geometry: geometry(WHEEL),
  hub: hubRing(HUB + 26),
  emblem: emblem(HUB),
  pick: pickRing(PICK + 12),
  app: appRing(APP),
  orbits: orbits(620),
  spoke: spoke(FAN * 2, WHEEL / 2 + 3, FAN - APP / 2),
}
const iconRings = new Map<number, Art>()
function iconRingOf(slots: number): Art {
  if (!iconRings.has(slots)) iconRings.set(slots, iconRing(WHEEL, RING, slots, 17.5))
  return iconRings.get(slots)!
}

// BEAT ごとに 1 ずつ増える数
function useBeat(): number {
  const [beat, setBeat] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setBeat(beat + 1), beat ? BEAT : 2200) // 最初は、出てくる動きが済んでから
    return () => clearTimeout(t)
  }, [beat])
  return beat
}

// ---- 星空 ----

const STAR_BOX = { width: 390, height: 800 }
const CROSSES = crosses(390, 800, 78)
const STARS = [sparkles(390, 800, 71, 16), sparkles(390, 800, 902, 16), sparkles(390, 800, 4406, 16)]
const skyImages: Partial<Record<ThemeName, any>> = {}
function sky(): any {
  if (skyImages[themeName] === undefined) {
    try {
      skyImages[themeName] = G.UIImage.fromBase64String(SKY[themeName]) ?? null
    } catch {
      skyImages[themeName] = null
    }
  }
  return skyImages[themeName]
}

function Sky({ onTap }: { onTap: () => void }) {
  const beat = useBeat()
  const image = sky()
  return (
    <ZStack>
      <Rectangle fill={C.back} ignoresSafeArea onTapGesture={onTap} />
      {image ? <Image image={image} resizable ignoresSafeArea onTapGesture={onTap} /> : null}
      <PathShape path={pathOf(CROSSES)} stroke={stroke("rgba(111, 136, 181, 0.32)", 0.7)} frame={STAR_BOX} />
      {STARS.map((s, i) => {
        const o = [0.95, 0.3, 0.6][(beat + i) % 3]
        return (
          <PathShape
            key={`star-${i}`}
            path={pathOf(s)}
            fill={C.bright}
            frame={STAR_BOX}
            opacity={o}
            animation={spring(2.6, 0, o)}
          />
        )
      })}
    </ZStack>
  )
}

// ---- ホーム画面のスクリーンショット ----

function HomeBack({ image, dim, blur, shade, onTap }: { image: any; dim: number; blur: number; shade: boolean; onTap: () => void }) {
  const soft = blur ? blurredHome(blur) : null
  return (
    <ZStack>
      <Rectangle fill={C.back} ignoresSafeArea />
      <Image image={soft ?? image} resizable ignoresSafeArea />
      {/* ぼかした画像を作れない版では、その場でぼかす。端が薄くなるので、下に元の画像を残しておく */}
      {blur && !soft ? <Image image={image} resizable blur={blur} ignoresSafeArea /> : null}
      {/* 写っている古い時計や電池を隠す。上には本物が表示される */}
      {shade ? (
        <VStack spacing={0} ignoresSafeArea>
          <Rectangle
            fill={{
              gradient: [
                { color: "rgba(5, 6, 9, 1)", location: 0 },
                { color: "rgba(5, 6, 9, 1)", location: 0.72 },
                { color: "rgba(5, 6, 9, 0)", location: 1 },
              ],
              startPoint: { x: 0.5, y: 0 },
              endPoint: { x: 0.5, y: 1 },
            }}
            frame={{ height: 78 }}
          />
          <Spacer />
        </VStack>
      ) : null}
      <Rectangle fill={`rgba(4, 5, 9, ${dim})`} ignoresSafeArea onTapGesture={onTap} />
    </ZStack>
  )
}

function Background({ backdrop, onTap }: { backdrop: Backdrop; onTap: () => void }) {
  const image = backdrop.mode === "home" ? homeImage() : null
  if (!image) return <Sky onTap={onTap} />
  return <HomeBack image={image} dim={backdrop.dim} blur={backdrop.blur} shade={backdrop.shade} onTap={onTap} />
}

// ---- ホイール ----

function Disc({ size, color }: { size: number; color: string }) {
  return <Circle fill={color} frame={{ width: size, height: size }} />
}

// 回る輪。ホイールの回転に rate を掛けて回り、何もしなくても beat ごとに少しずつ進む
function Turning({ art, color, width, turn, rate, drift, beat }: {
  art: Art; color: string; width?: number; turn: number; rate: number; drift: number; beat: number
}) {
  const angle = turn * rate + beat * drift
  return (
    <ZStack
      frame={{ width: art.size, height: art.size }}
      rotationEffect={angle}
      animation={spring(1.6, 0.12, angle)}
    >
      <Lines art={art} color={color} width={width} />
    </ZStack>
  )
}

function Rings({ turn, plain }: { turn: number; plain: boolean }) {
  const beat = useBeat()
  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      {plain ? <Turning art={ART.orbits} color={ink(0.28)} turn={turn} rate={0.15} drift={2} beat={beat} /> : null}
      <ZStack frame={{ width: WHEEL, height: WHEEL }} onTapGesture={() => {}}>
        <Disc size={WHEEL} color={C.disc} />
      </ZStack>
      <Turning art={ART.geometry} color={ink(0.2)} turn={turn} rate={0.5} drift={-3} beat={beat} />
      <Turning art={ART.outer} color={ink(0.85)} turn={turn} rate={-0.6} drift={5} beat={beat} />
      <Turning art={ART.bold} color={C.shine} width={3} turn={turn} rate={0.8} drift={-6} beat={beat} />
      {themeName === "silver" ? (
        <Turning art={ART.thorns} color={C.shine} turn={turn} rate={0.8} drift={-6} beat={beat} />
      ) : null}
      <Turning art={ART.hub} color={ink(0.75)} turn={turn} rate={-1} drift={-8} beat={beat} />
    </ZStack>
  )
}

function Glyph({ symbol, on }: { symbol: string; on: boolean }) {
  const color = on ? C.bright : ink(0.78)
  const art = GLYPHS[symbol]
  if (!art) return <Image systemName={symbol} font={22} foregroundStyle={color} />
  return <Lines art={art} color={color} width={on ? 1.4 : 1} glow={on} />
}

// 銀・金の単色で描いたアプリの記号。用意がないアプリは本物のアイコンを丸く切り抜く
function GoldIcon({ app }: { app: App }) {
  const art = (app.glyph && GLYPHS[app.glyph]) || APP_GLYPHS[app.url]
  if (art) return <Lines art={art} color={C.shine} width={1.5} />
  if (app.symbol) return <Image systemName={app.symbol} font={23} foregroundStyle={ink(1)} />
  if (!app.icon) return <Text font={22} fontWeight="light" foregroundStyle={ink(1)}>{app.name.slice(0, 1)}</Text>
  return (
    <ZStack frame={{ width: ICON, height: ICON }} clipShape="circle" opacity={0.9}>
      <AppIcon app={app} size={ICON} />
    </ZStack>
  )
}

// app がない席は、閉じたまま置いておく
function FanApp({ app, angle, out: open, index, onOpen }: {
  app?: App; angle: number; out: boolean; index: number; onOpen: (app: App) => void
}) {
  const out = open && !!app
  const delay = out ? index * 0.05 : 0
  return (
    <ZStack frame={{ width: APP, height: APP }}>
      <ZStack frame={{ width: FAN * 2, height: FAN * 2 }} rotationEffect={angle}>
        <ZStack
          frame={{ width: FAN * 2, height: FAN * 2 }}
          scaleEffect={out ? 1 : 0.8}
          opacity={out ? 1 : 0}
          animation={spring(0.35, 0, out, delay)}
        >
          <Lines art={ART.spoke} color={ink(0.9)} />
        </ZStack>
      </ZStack>
      <ZStack
        frame={{ width: APP, height: APP }}
        scaleEffect={out ? 1 : 0.2}
        opacity={out ? 1 : 0}
        offset={polar(angle, out ? FAN : RING)}
        animation={spring(0.42, 0.4, out, delay)}
      >
        {app ? (
          <Button buttonStyle="plain" action={() => onOpen(app)}>
            <ZStack frame={{ width: APP, height: APP }}>
              <Disc size={APP - 8} color={C.hub} />
              <GoldIcon app={app} />
              <Lines art={ART.app} color={C.shine} width={1.1} />
            </ZStack>
          </Button>
        ) : null}
      </ZStack>
    </ZStack>
  )
}

// 分類が少なくても輪が埋まるように、くり返し並べる（6 個からはそのまま）
function slotsFor(n: number): number {
  return n >= 6 ? n : n * Math.ceil(8 / n)
}

// ---- 天気 ----

const DOME_RING = domeRing()
const PANEL_ART = { left: panelArt(1), right: panelArt(-1) }
const DOME_WORD = [..."WEATHER CONTROL"]
const GLASS = "rgba(10, 14, 24, 0.78)"

function skyFill(name: Panel["sky"]): any {
  return {
    gradient: SKIES[name].map((color, i) => ({ color, location: i / 2 })),
    startPoint: { x: 0.5, y: 0.08 },
    endPoint: { x: 0.5, y: 0.92 },
  }
}

// ---- 色の付いたパネルの中の動き ----
// 数秒に 1 回だけ次の行き先を伝え、間の動きは iPhone に任せる

function linear(seconds: number, value: any): any {
  try {
    return { animation: Animation.linear(seconds), value }
  } catch {
    return undefined
  }
}

// on の間、seconds ごとに 1 ずつ増える数
function usePulse(on: boolean, seconds: number): number {
  const [beat, setBeat] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setBeat(beat + 1), beat ? seconds * 1000 : 60)
    return () => clearTimeout(t)
  }, [on, beat])
  return beat
}

// 雨や雪が流れ続ける
function Falling({ strip, seconds, fill, line }: { strip: Strip; seconds: number; fill?: string; line?: any }) {
  const beat = usePulse(true, seconds)
  const f = { width: strip.size, height: strip.size }
  return (
    <ZStack frame={f} opacity={beat ? 1 : 0} animation={spring(0.8, 0, beat > 0)}>
      <ZStack
        frame={f}
        offset={{ x: strip.dx * beat, y: strip.dy * beat }}
        animation={linear(seconds, beat)}
      >
        {[beat - 2, beat - 1, beat].filter((k) => k >= 0).map((k) => (
          <ZStack key={`strip-${k}`} frame={f} offset={{ x: -strip.dx * k, y: -strip.dy * k }}>
            <PathShape path={pathOf(strip.cmds)} {...(line ? { stroke: line } : { fill })} frame={f} />
          </ZStack>
        ))}
      </ZStack>
    </ZStack>
  )
}

// 夜の星が、2 組に分かれて交互にまたたく
const starSets = new Map<Cmd[], Cmd[][]>()
function Twinkle({ dust, size }: { dust: Cmd[]; size: number }) {
  const beat = usePulse(true, 1.8)
  if (!starSets.has(dust)) starSets.set(dust, [0, 1].map((k) => dust.filter((_, i) => i % 2 === k)))
  const f = { width: size, height: size }
  return (
    <ZStack frame={f}>
      {starSets.get(dust)!.map((stars, k) => {
        const o = beat ? ((beat + k) % 2 ? 1 : 0.2) : 0.5
        return (
          <PathShape key={`stars-${k}`} path={pathOf(stars)} fill="rgba(255, 255, 255, 0.95)" frame={f} opacity={o} animation={spring(1.8, 0, o)} />
        )
      })}
    </ZStack>
  )
}

// ときどき、雲の奥がやわらかく光る
function Lightning({ shape, size }: { shape: Cmd[]; size: number }) {
  const beat = usePulse(true, 5)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (!beat) return
    const a = setTimeout(() => setFlash(true), 900)
    const b = setTimeout(() => setFlash(false), 1020)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [beat])
  return (
    <PathShape
      path={pathOf(shape)}
      fill="rgba(226, 224, 255, 1)"
      frame={{ width: size, height: size }}
      opacity={flash ? 0.4 : 0}
      animation={spring(flash ? 0.1 : 0.9, 0, flash)}
    />
  )
}

// 天気の記号。太陽は光が回り、雲は横にゆれ、月と雪は少し傾く
function WeatherIcon({ icon, on, color }: { icon: NonNullable<Panel["icon"]>; on: boolean; color: string }) {
  const sun = icon === "sun"
  const beat = usePulse(on, sun ? 6 : 3)
  const swing = on && beat ? (beat % 2 ? 1 : -1) : 0
  const angle = sun ? beat * 45 : icon === "snow" ? swing * 14 : icon === "moon" ? swing * 7 : 0
  const x = sun || icon === "snow" || icon === "moon" ? 0 : swing * 2
  return (
    <ZStack
      frame={{ width: 40, height: 40 }}
      rotationEffect={angle}
      offset={{ x, y: 0 }}
      animation={sun ? linear(6, angle) : spring(3, 0, swing)}
    >
      <Lines art={ICONS[icon]} color={color} width={1.6} />
    </ZStack>
  )
}

// 出し方: 重なったまま正面に出て（out）、扇子のように開き、中身が順に入って（full）、最後に色が灯る（on）
function WeatherPanel({ panel, side, front, tilt, out, full, on, index, far, onAppear, onTap }: {
  panel: Panel; side: Side; front: number; tilt: number; out: boolean; full: boolean; on: boolean
  index: number; far: number; onAppear: () => void; onTap: () => void // far = 真ん中から何枚目か
}) {
  const art = PANEL_ART[side]
  const f = { width: art.size, height: art.size }
  const turn = front + (out ? tilt : 0)
  const way = side === "left" ? 1 : -1
  const white = on ? "rgba(255, 255, 255, 1)" : "rgba(255, 255, 255, 0.82)"
  const wet = panel.sky === "rain" || panel.sky === "storm"
  const dusty = panel.sky === "snow" || panel.sky === "moon"
  return (
    <ZStack
      frame={{ width: WHEEL, height: WHEEL }}
      onAppear={onAppear}
      rotationEffect={turn}
      animation={out ? spring(0.6, 0.28, turn, 0.12 + far * 0.03) : spring(0.22, 0, turn)}
    >
      <ZStack
        frame={f}
        scaleEffect={out ? 1 : 0.6}
        opacity={out ? 1 : 0}
        offset={{ x: out ? DOME_MID + (on ? 3 : 0) : RING + 40, y: 0 }}
        animation={spring(out ? 0.4 : 0.22, out ? 0.2 : 0, `${out}${on}`)}
      >
        <Button buttonStyle="plain" action={onTap}>
          <ZStack frame={f} rotationEffect={-front}>
            <PathShape path={pathOf(art.shape)} fill={GLASS} frame={f} />
            <PathShape
              path={pathOf(art.shape)}
              fill={skyFill(panel.sky)}
              frame={f}
              opacity={on ? 1 : 0.26}
              animation={spring(0.6, 0, on)}
            />
            <PathShape path={pathOf(art.mesh)} stroke={stroke("rgba(220, 230, 250, 0.1)", 0.5)} frame={f} />
            <PathShape
              path={pathOf(art.shape)}
              stroke={stroke(on ? "rgba(238, 243, 255, 0.95)" : "rgba(238, 243, 255, 0.45)", on ? 1.4 : 0.8)}
              frame={f}
            />
            <ZStack
              frame={f}
              opacity={full ? 1 : 0}
              offset={{ x: full ? 0 : way * -16, y: 0 }}
              animation={full ? spring(0.45, 0.2, full, index * 0.05) : spring(0.12, 0, full)}
            >
              {/* ふだんは止まった模様。色が灯ると、動く模様に入れ替わる */}
              {wet || dusty ? (
                <ZStack frame={f} opacity={on ? 0 : 1} animation={spring(0.6, 0, on)}>
                  {wet ? <PathShape path={pathOf(art.rain)} stroke={stroke("rgba(255, 255, 255, 0.28)", 0.7)} frame={f} /> : null}
                  {dusty ? <PathShape path={pathOf(art.dust)} fill="rgba(255, 255, 255, 0.5)" frame={f} /> : null}
                </ZStack>
              ) : null}
              {on && (wet || dusty) ? (
                <ZStack frame={f} clipShape={pathOf(art.shape)}>
                  {panel.sky === "storm" ? <Lightning shape={art.shape} size={art.size} /> : null}
                  {wet ? <Falling strip={RAIN_STRIP} seconds={1.8} line={stroke("rgba(255, 255, 255, 0.36)", 0.8)} /> : null}
                  {panel.sky === "snow" ? <Falling strip={SNOW_STRIP} seconds={9} fill="rgba(255, 255, 255, 0.75)" /> : null}
                  {panel.sky === "moon" ? <Twinkle dust={art.dust} size={art.size} /> : null}
                </ZStack>
              ) : null}
              {panel.icon ? (
                <ZStack frame={{ width: 40, height: 40 }} offset={{ x: way * -40, y: 0 }}>
                  <WeatherIcon icon={panel.icon} on={on} color={white} />
                </ZStack>
              ) : null}
              <ZStack frame={{ width: 90, height: 90 }} offset={{ x: way * 22, y: 2 }}>
                <Lines art={numberArt(panel.temp)} color={white} width={2.6} />
              </ZStack>
              <Text font={11.5} lineLimit={1} foregroundStyle={white} offset={{ x: way * 24, y: -26 }}>{panel.label}</Text>
              <Text font={10} lineLimit={1} foregroundStyle={white} offset={{ x: way * 22, y: 29 }}>{panel.sub}</Text>
            </ZStack>
          </ZStack>
        </Button>
      </ZStack>
    </ZStack>
  )
}

const NO_PANEL: Panel = { label: "", sub: "", temp: "", icon: null, sky: "none" }

// 扇形に並ぶ予報のパネル。daily = 曜日ごと
const WORD_AT = [-36, 36] // 正面から何度のところに文字を置くか
const PIECES = 1 + WORD_AT.length + 7 // 点線の輪・文字・パネル

// 一度に全部置くと、その間ダイヤルの回転が引っかかる。見えないうちに 1 つずつ置いて、そろってから開く
function usePieces() {
  const [count, setCount] = useState(1)
  const reached = useRef(1)
  const reach = (n: number) => {
    if (n <= reached.current) return
    reached.current = n
    setCount(n)
  }
  useEffect(() => {
    if (count > PIECES) return
    const t = setTimeout(() => reach(count + 1), 150) // onAppear が来ないときの備え
    return () => clearTimeout(t)
  }, [count])
  // i 番目が画面に出たら、少し間をあけて次を置く
  return { count, onAppear: (i: number) => { setTimeout(() => reach(i + 2), 16) } }
}

// active = 天気が正面に出ている。それまでは閉じて隠したまま、予報も読まない
function WeatherFan({ side, front, dir, daily: wanted, open, active, onTouch }: {
  side: Side; front: number; dir: number; daily: boolean; open: boolean; active: boolean; onTouch: () => boolean
}) {
  const { count, onAppear } = usePieces()
  const out = open && active && count > PIECES
  const [daily, setDaily] = useState(wanted)
  useEffect(() => {
    if (active) return setDaily(wanted)
    const t = setTimeout(() => setDaily(false), 900) // ほかの分類へ回っている間は書き換えない
    return () => clearTimeout(t)
  }, [active, wanted])
  const [data, setData] = useState(savedForecast() as Forecast | null)
  const [error, setError] = useState("")
  const [tries, setTries] = useState(0)
  const [phase, setPhase] = useState(0) // 1 = 中身を出す / 2 = 色を灯す
  const [picked, setPicked] = useState(-1) // タップしたパネル。-1 は今・今日

  useEffect(() => {
    if (!active || isFresh(data)) return
    let stale = false
    loadForecast()
      .then((f) => {
        if (stale) return
        if (!data) setPhase(0) // 初めて読めたときは、中身を出すところからやり直す
        setData(f)
        setError("")
      })
      .catch((e: any) => { if (!stale) setError(String(e?.message ?? e)) })
    return () => { stale = true }
  }, [tries, active])
  useEffect(() => { setPicked(-1) }, [daily, active])

  const ready = !!data
  useEffect(() => {
    setPhase(0)
    if (!out) return
    const a = setTimeout(() => setPhase(1), 320)
    const b = setTimeout(() => setPhase(2), 780)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [out, ready, daily])

  const { panels, main } = data
    ? (daily ? dayPanels(data) : hourPanels(data))
    : {
        main: 3,
        panels: Array.from({ length: 7 }, (_, i): Panel =>
          i !== 3 ? NO_PANEL : error
            ? { ...NO_PANEL, label: "天気を読めません", sub: "タップでもう一度" }
            : { ...NO_PANEL, label: "読み込み中…" }),
      }
  const lit = panels[picked] ? picked : main

  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <ZStack
        frame={{ width: DOME_RING.size, height: DOME_RING.size }}
        opacity={out ? 1 : 0}
        scaleEffect={out ? 1 : 0.88}
        rotationEffect={out ? 0 : dir * 50}
        animation={out ? spring(0.9, 0.15, out) : spring(0.22, 0, out)}
      >
        <ZStack onAppear={() => onAppear(0)}>
          <Lines art={DOME_RING} color="rgba(238, 243, 255, 0.7)" width={1} />
        </ZStack>
        {WORD_AT.slice(0, count - 1).map((middle, w) => (
          <ZStack key={`word-${middle}`} frame={{ width: DOME_RING.size, height: DOME_RING.size }} onAppear={() => onAppear(1 + w)}>
          {DOME_WORD.map((c, i) => {
            const a = middle + (i - (DOME_WORD.length - 1) / 2) * 4.6 * -dir
            return (
              <ZStack key={`word-${middle}-${i}`} offset={polar(front + a, 161)}>
                <Text font={9.5} foregroundStyle="rgba(238, 243, 255, 0.85)" rotationEffect={front + a - dir * 90}>{c}</Text>
              </ZStack>
            )
          })}
          </ZStack>
        ))}
      </ZStack>
      {panels.slice(0, Math.max(0, count - 1 - WORD_AT.length)).map((p, i) => {
        const a = dir * ((panels.length - 1) / 2 - i) * DOME_STEP
        return (
          <WeatherPanel
            key={`panel-${i}`}
            panel={p}
            side={side}
            index={i}
            onAppear={() => onAppear(1 + WORD_AT.length + i)}
            front={front}
            tilt={a}
            far={Math.abs((panels.length - 1) / 2 - i)}
            out={out}
            full={out && phase >= 1}
            on={ready && phase >= 2 && i === lit}
            onTap={() => {
              if (!out || !onTouch()) return
              if (data) setPicked(i)
              else if (error) {
                setError("")
                setTries(tries + 1)
              }
            }}
          />
        )
      })}
    </ZStack>
  )
}

// ---- 天文時計 ----

const Device: any = (S as any).Device ?? G.Device
const MOON = 24
const CLOCK_BOX = { width: CLOCK, height: CLOCK }
const BODIES = { left: clockBody(1), right: clockBody(-1) }
const TAGS = { left: tagArt(1), right: tagArt(-1) }
const PLATE: any = {
  gradient: [{ color: "rgba(30, 34, 46, 0.82)", location: 0 }, { color: "rgba(6, 7, 11, 0.88)", location: 1 }],
  startPoint: { x: 0.2, y: 0.1 },
  endPoint: { x: 0.9, y: 0.8 },
}
// 狭い画面では、右の出っ張りがはみ出さないように少し縮める
const CLOCK_SCALE = (() => {
  const w = Device?.screen?.width
  return typeof w === "number" && w > 0 ? Math.max(0.93, Math.min(1, (w - EDGE - 3) / REACH)) : 1
})()

function Draw({ cmds, line, fill, width = 0.8, box = CLOCK_BOX }: { cmds: Cmd[]; line?: any; fill?: any; width?: number; box?: any }) {
  if (!cmds.length) return <ZStack frame={box} />
  return <PathShape path={pathOf(cmds)} {...(line ? { stroke: stroke(line, width) } : { fill })} frame={box} />
}

// 60 秒で 1 周する光。10 秒ごとに行き先を伝え、間の動きは iPhone に任せる
function Comet() {
  const start = useRef(Date.now()).current
  const beat = usePulse(true, 10)
  const angle = ((start / 1000) % 60) * 6 - 90 + beat * 60
  return (
    <ZStack frame={CLOCK_BOX} opacity={beat ? 1 : 0} animation={spring(0.8, 0, beat > 0)}>
      <ZStack frame={CLOCK_BOX} rotationEffect={angle} animation={linear(10, beat)}>
        {TAIL.map((t, i) => <Draw key={`tail-${i}`} cmds={t} line={ink(0.85 * (1 - i / 6) ** 1.6)} width={1.8} />)}
        <Draw cmds={HALO} fill={ink(0.28)} />
        <Draw cmds={HEAD} fill="#FFFFFF" />
      </ZStack>
    </ZStack>
  )
}

function ClockTag({ side, face, out }: { side: Side; face: Face; out: boolean }) {
  const art = TAGS[side]
  const way = side === "right" ? -1 : 1
  const box = { width: TAG.width, height: TAG.height }
  const word = (text: string, x: number, y: number, width: number, size: number, color: string, left: boolean) => (
    <HStack spacing={0} frame={{ width, height: size + 4 }} offset={{ x: x + width / 2 - TAG.width / 2, y: y - TAG.height / 2 }}>
      {left ? null : <Spacer />}
      <Text font={size} fontWeight="light" lineLimit={1} foregroundStyle={color}>{text}</Text>
      {left ? <Spacer /> : null}
    </HStack>
  )
  const shift = side === "right" ? 6 : 0 // 右側では、札の斜めの端が右に来る
  return (
    <ZStack frame={CLOCK_BOX} opacity={out ? 1 : 0} animation={spring(0.35, 0, out, out ? 0.5 : 0)}>
      <Draw cmds={art.lead} line={C.bright} width={0.9} />
      <Draw cmds={art.knot} fill={C.bright} />
      <ZStack
        frame={box}
        offset={{ x: way * (TAG.x - (out ? 0 : 24)), y: TAG.y }}
        animation={spring(0.5, 0.25, out, out ? 0.5 : 0)}
      >
        <Draw cmds={art.card} fill="rgba(9, 11, 17, 0.94)" box={box} />
        <Draw cmds={art.card} line={ink(0.9)} width={1} box={box} />
        <Draw cmds={art.bars} fill={ink(0.8)} box={box} />
        {word(face.month, 8, 14.5, 66, 7, ink(0.75), true)}
        {word(face.week, 8, 25.5, 52, 12.5, C.bright, true)}
        {word(face.day, 35, 19, 52, 26, C.bright, false)}
        {face.next ? <Draw cmds={art.strip} fill="rgba(9, 11, 17, 0.82)" box={box} /> : null}
        {face.next ? <Draw cmds={art.strip} line={ink(0.4)} width={0.7} box={box} /> : null}
        {face.next ? word(face.next.name, 17 - shift * 1.5, 45, 58, 7.5, ink(0.8), true) : null}
        {face.next ? word(face.next.time, 44 - shift, 45, 44, 7.5, C.bright, false) : null}
      </ZStack>
    </ZStack>
  )
}

// 止まった板の上で、目盛りだけが 1 時間に 15 度ずつ回る。右（左側に出すときは左）の針が今
function Clock({ side, open, onTap }: { side: Side; open: boolean; onTap: () => void }) {
  const [, setBeat] = useState(0)
  const [lively, setLively] = useState(false)
  const minute = Math.floor(Date.now() / 60000)
  const place = loadPlace()
  const face = useMemo(
    () => clockFace(side === "right" ? -1 : 1, Date.now(), place, battery(Device)),
    [side, minute, open, `${place?.lat},${place?.lon}`],
  )
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => setBeat(minute), 60000 - (Date.now() % 60000) + 50)
    return () => clearTimeout(t)
  }, [open, minute])
  // 出てくる動きが済んでから、秒の光を流す
  useEffect(() => {
    if (!open) return setLively(false)
    const t = setTimeout(() => setLively(true), 1000)
    return () => clearTimeout(t)
  }, [open])

  const body = BODIES[side]
  const way = side === "right" ? -1 : 1
  const wait = open ? 0.18 : 0
  const number = (l: Label, i: number) => (
    <ZStack key={`label-${i}`} frame={{ width: 26, height: 16 }} offset={{ x: l.x, y: l.y }}>
      <ZStack frame={{ width: 26, height: 16 }} rotationEffect={l.turn}>
        <Text font={l.small ? 9.5 : 11} fontWeight="light" lineLimit={1} foregroundStyle={C.bright}>{l.text}</Text>
      </ZStack>
    </ZStack>
  )
  const moon = { x: face.moon.x - CLOCK / 2, y: face.moon.y - CLOCK / 2 }
  return (
    <ZStack frame={CLOCK_BOX} scaleEffect={CLOCK_SCALE} onTapGesture={onTap}>
      <ZStack
        frame={CLOCK_BOX}
        scaleEffect={open ? 1 : 0.84}
        rotationEffect={open ? 0 : -34 * way}
        opacity={open ? 1 : 0}
        animation={spring(0.75, 0.18, open, wait)}
      >
        <Draw cmds={body.shape} fill={PLATE} />
        <Draw cmds={body.outer} line={ink(0.9)} width={1.1} />
        <Draw cmds={body.inner} line={ink(0.55)} width={0.9} />
        <Draw cmds={body.fine} line={ink(0.5)} />
        <Draw cmds={body.dim} fill={ink(0.35)} />
        <Draw cmds={body.lit} fill={ink(0.78)} />
        <Draw cmds={body.track} line={ink(0.18)} width={0.7} />
        <Draw cmds={face.age.track} fill={ink(0.35)} />
        <Draw cmds={face.age.on} fill={C.bright} />
        {[34, 29].map((d) => (
          <ZStack key={`moon-${d}`} frame={{ width: d, height: d }} offset={moon}><Disc size={d} color={ink(0.09)} /></ZStack>
        ))}
        <ZStack frame={{ width: MOON, height: MOON }} offset={moon}><Disc size={MOON} color="#10131C" /></ZStack>
        <Draw cmds={face.moon.lit} fill={C.shine} />
        <Draw cmds={face.moon.seas} fill="rgba(50, 56, 74, 0.28)" />
        <Draw cmds={face.cells.off} fill={ink(0.2)} />
        <Draw cmds={face.cells.on} fill={C.bright} />
        {face.gauge ? number(face.gauge, 0) : null}
        {/* 目盛りは、板より遅れて回り込んでくる */}
        <ZStack
          frame={CLOCK_BOX}
          rotationEffect={open ? 0 : -50 * way}
          animation={spring(1.1, 0.1, open, wait)}
        >
          <Draw cmds={face.quarters} line={ink(0.45)} width={0.7} />
          <Draw cmds={face.hours} line={ink(0.95)} width={1.2} />
          <Draw cmds={face.night} line={ink(0.3)} width={0.7} />
          <Draw cmds={face.rim} fill="#0A0C12" />
          <Draw cmds={face.rim} line={C.bright} width={1} />
          <Draw cmds={face.half} fill={C.bright} />
          {face.labels.map(number)}
        </ZStack>
        <Draw cmds={body.needle} line={ink(0.12)} width={8} />
        <Draw cmds={body.needle} line={ink(0.22)} width={3.5} />
        <Draw cmds={body.needle} fill="#FFFFFF" />
      </ZStack>
      {lively && open ? <Comet /> : null}
      <ClockTag side={side} face={face} out={open} />
    </ZStack>
  )
}

// アプリが多い分類は、PAGE 個ずつに分けて出す
function pagesOf(group?: Group): number {
  if (group?.kind === "weather") return 2 // 時間ごとと曜日ごと
  return Math.max(1, Math.ceil((group?.apps.length ?? 0) / PAGE))
}

// 分類の名前。幅 width に収まる大きさで、選んだフォントで表示する
function NameText({ name, hubFont, width, color }: { name: string; hubFont: HubFont; width: number; color: string }) {
  const chars = [...name]
  const w = chars.reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.7 : 1), 0)
  const size = Math.max(9, Math.min(21, (width - 4) / Math.max(w, 1)))
  const family = chars.every((c) => c.charCodeAt(0) < 256) ? hubFont.latin : hubFont.ja
  const look = family ? { font: { name: family, size } } : { font: size, fontWeight: "light" }
  return (
    <Text {...look} lineLimit={1} foregroundStyle={color} frame={{ width }}>
      {name}
    </Text>
  )
}

function Wheel(props: {
  groups: Group[]; side: Side; hubFont: HubFont; open: boolean; slot: number; shown: number; page: number; fan: boolean
  rest: number; dragging: boolean; snap: boolean // なぞっている途中の、slot からの角度のずれ
  onSlot: (slot: number) => void; onEdit: () => void; onOpen: (app: App) => void
  settled: boolean // 動きが止まっている。天気の部品を先に用意してよい
  onEmpty: () => void // 時計の上をタップした（何もない所と同じ）
  onTouch: () => boolean // 天気のパネルをタップした。なぞった直後なら false
}) {
  const { groups, side, hubFont, open, slot, shown, page, fan, rest, dragging, snap, settled, onSlot, onEdit, onOpen, onEmpty, onTouch } = props
  const n = groups.length
  const slots = slotsFor(n)
  const step = 360 / slots
  const front = side === "right" ? 180 : 0 // 画面の内側の向き。選んだ分類がここに来る
  const dir = side === "right" ? 1 : -1
  const turn = -slot * step + rest - (open ? 0 : ROLL * dir)
  const rolling = dragging ? spring(0.08, 0, turn) : snap ? spring(0.35, 0.15, turn) : spring(0.7, 0.22, turn)
  const picked = ((slot % slots) + slots) % slots
  const pages = pagesOf(groups[shown])
  const at = page % pages
  const apps = (groups[shown]?.apps ?? []).slice(at * PAGE, (at + 1) * PAGE)
  const spot = polar(front, RING)
  const weather = groups[shown]?.kind === "weather"
  const daily = weather && at === 1
  // ダイヤルが動くたびに作り直さないよう、天気に関わるものが変わったときだけ作る
  const early = groups[picked % n].kind === "weather" || (settled && groups.some((g) => g.kind === "weather"))
  const spread = fan && weather
  const weatherFan = useMemo(
    () => weather || early
      ? <WeatherFan side={side} front={front} dir={dir} daily={daily} open={spread} active={weather} onTouch={onTouch} />
      : null,
    [side, weather, early, daily, spread],
  )
  // 時計もダイヤルとは別に動く。天気のパネルと重なるので、その間は引っ込める
  const timed = loadClock()
  const empty = useRef(onEmpty)
  empty.current = onEmpty
  const clock = useMemo(
    () => (timed ? <Clock side={side} open={open && !weather} onTap={() => empty.current()} /> : null),
    [timed, side, open, weather, themeName],
  )

  return (
    <ZStack
      frame={{ width: WHEEL, height: WHEEL }}
      offset={{ x: dir * (open ? WHEEL / 2 - EDGE : WHEEL + 20), y: 0 }}
      animation={spring(0.7, 0.22, open)}
    >
      {clock}
      <Rings turn={turn} plain={!timed} />
      {weatherFan}
      {/* 席はいつも PAGE 個。あとから増やすと、増えた分だけ動かずに急に出てしまう */}
      {Array.from({ length: PAGE }, (_, i) => (
        <FanApp
          key={`fan-${i}`}
          app={apps[i]}
          index={i}
          out={fan}
          onOpen={onOpen}
          // どちら側でも上から順に並べる
          angle={apps[i] ? front + dir * ((apps.length - 1) / 2 - i) * FAN_STEP : front}
        />
      ))}
      <ZStack
        frame={{ width: PICK, height: PICK }}
        offset={polar(front, RING)}
        scaleEffect={fan ? 1 : 0.75}
        opacity={fan ? 1 : 0}
        animation={spring(0.45, 0.35, fan)}
      >
        <Lines art={ART.pick} color={C.bright} width={1.2} glow />
      </ZStack>
      {pages > 1 ? Array.from({ length: pages }, (_, i) => (
        <ZStack
          key={`page-${i}`}
          frame={{ width: 5, height: 5 }}
          offset={{ x: spot.x + (i - (pages - 1) / 2) * 9, y: spot.y + PICK / 2 + 8 }}
          opacity={fan ? 1 : 0}
          animation={spring(0.35, 0, fan)}
        >
          <Disc size={i === at ? 5 : 4} color={i === at ? C.bright : ink(0.4)} />
        </ZStack>
      )) : null}
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={turn} animation={rolling}>
        <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={front}>
          <Lines art={iconRingOf(slots)} color={ink(0.55)} />
        </ZStack>
        {Array.from({ length: slots }, (_, k) => (
          <ZStack
            key={`slot-${k}`}
            frame={{ width: PICK, height: PICK }}
            offset={polar(front + k * step, RING)}
          >
            <Button
              buttonStyle="plain"
              action={() => {
                // 近い方へ回す
                let d = (((k - picked) % slots) + slots) % slots
                if (d > slots / 2) d -= slots
                onSlot(slot + d)
              }}
            >
              <ZStack frame={{ width: PICK, height: PICK }} rotationEffect={-turn} animation={rolling}>
                <Disc size={PICK - 8} color="rgba(7, 9, 18, 0.5)" />
                <Glyph symbol={groups[k % n].symbol} on={k === picked} />
              </ZStack>
            </Button>
          </ZStack>
        ))}
      </ZStack>
      <Button buttonStyle="plain" action={onEdit}>
        <ZStack frame={{ width: HUB, height: HUB }}>
          <Disc size={HUB} color={C.hub} />
          <Lines art={ART.emblem} color={ink(0.3)} />
          <NameText name={groups[((slot % n) + n) % n].name} hubFont={hubFont} width={HUB - 16} color={C.bright} />
          <Image systemName="gearshape" font={10} foregroundStyle={ink(0.7)} offset={{ x: 0, y: 19 }} />
        </ZStack>
      </Button>
    </ZStack>
  )
}

// ---- 設定 ----

const SAME_NAME = "ショートカットアプリに表示されている名前と、まったく同じにしてください"
const SYMBOL_ROWS = Array.from({ length: Math.ceil(Object.keys(GLYPHS).length / 6) }, (_, i) => Object.keys(GLYPHS).slice(i * 6, i * 6 + 6))

function Editor(props: {
  groups: Group[]; first: number; side: Side; theme: ThemeName; onTheme: (t: ThemeName) => void
  backdrop: Backdrop; onBackdrop: (b: Backdrop) => void
  onRestored: () => void
  hubFont: HubFont; onFont: (f: HubFont) => void; onGroups: (g: Group[]) => void; onSide: (s: Side) => void; onDone: (at: number) => void
}) {
  const { groups, first, side, theme, onTheme, hubFont, onFont, backdrop, onBackdrop, onRestored, onGroups, onSide, onDone } = props
  const [chosen, setAt] = useState(first)
  const at = Math.min(chosen, groups.length - 1) // 分類を消した直後でもはみ出さないように
  const [home, setHome] = useState(loadHomeMode())
  const [staying, setStaying] = useState(loadStay())
  const [timed, setTimed] = useState(loadClock())
  const apps = groups[at].apps
  const onApps = (next: App[]) => onGroups(groups.map((g, i) => (i === at ? { ...g, apps: next } : g)))
  const [term, setTerm] = useState("")
  const [found, setFound] = useState([] as App[])
  const [note, setNote] = useState("")
  const rest = PRESETS.filter((p) => !apps.some((a) => a.name === p.name))

  const setGroup = (change: Partial<Group>) =>
    onGroups(groups.map((g, i) => (i === at ? { ...g, ...change } : g)))

  const chooseHome = async () => {
    try {
      if (await pickHomeImage()) onBackdrop({ ...backdrop, mode: "home" })
    } catch (e: any) {
      await G.Dialog.alert({ title: "背景にできませんでした", message: String(e?.message ?? e) })
    }
  }
  // 次の段階へ。最後まで行ったら最初に戻る
  const step = (list: { value: number; label: string }[], value: number) => {
    const i = list.findIndex((x) => x.value === value)
    return { label: list[i]?.label ?? "", next: list[(i + 1) % list.length].value }
  }
  const dim = step(DIMS, backdrop.dim)
  const blur = step(BLURS, backdrop.blur)
  const homeOn = backdrop.mode === "home" && !!homeImage()

  const [haptic, setHaptic] = useState(loadHaptic())
  const pickHaptic = async (name: string) => {
    saveHaptic(name)
    setHaptic(name)
    const error = playHaptic(name)
    if (error) await G.Dialog.alert({ title: "振動できませんでした", message: error })
  }

  const backUp = async () => {
    try {
      if (await exportBackup()) await G.Dialog.alert({ title: "バックアップを保存しました", message: "「ファイル」アプリで確認できます" })
    } catch (e: any) {
      await G.Dialog.alert({ title: "保存できませんでした", message: String(e?.message ?? e) })
    }
  }
  const restore = async () => {
    try {
      const b = await readBackup()
      if (!b) return
      const names = b.groups.map((g: Group) => g.name).join("、")
      const sort = isSort(b)
      const i = await G.Dialog.actionSheet(sort ? {
        title: "アプリを追加して整理しますか？",
        message: `分類：${names}。今のアプリは消えず、見た目や背景も変わりません`,
        actions: [{ label: "整理する" }],
      } : {
        title: `${b.savedAt ?? ""} のバックアップに戻しますか？`,
        message: `今の設定は消えます。戻す分類：${names}`,
        actions: [{ label: "戻す", destructive: true }],
      })
      if (i !== 0) return
      await applyBackup(b)
      onRestored()
      setAt(0)
      setMarking(-1)
      setHaptic(loadHaptic())
      setHome(loadHomeMode())
      await G.Dialog.alert({ title: sort ? "整理しました" : "設定を戻しました", message: "「完了」を押すとホイールに反映されます" })
    } catch (e: any) {
      await G.Dialog.alert({ title: "戻せませんでした", message: String(e?.message ?? e) })
    }
  }

  const pickFont = async () => {
    try {
      const name = await G.FontPicker.pickFont()
      if (name) onFont({ label: name, latin: name, ja: name })
    } catch (e: any) {
      await G.Dialog.alert({
        title: "フォントの一覧を開けませんでした",
        message: `Scripting の有料版（PRO）の機能です。上の一覧からは選べます（${e?.message ?? e}）`,
      })
    }
  }

  const rename = async () => {
    const name = await G.Dialog.prompt({ title: "分類の名前", message: "4 文字くらいまでが見やすいです", defaultValue: groups[at].name })
    if (name?.trim()) setGroup({ name: name.trim() })
  }

  const copyStayURL = async () => {
    try {
      await G.Pasteboard.setString(STAY_URL)
      await G.Dialog.alert({ title: "コピーしました", message: `いつものショートカットの「URL を開く」に貼り付けてください\n${STAY_URL}` })
    } catch (e: any) {
      await G.Dialog.alert({ title: "コピーできませんでした", message: String(e?.message ?? e) })
    }
  }
  const copyURL = async () => {
    const name = groups[at].name
    try {
      await G.Pasteboard.setString(groupURL(name, staying))
      await G.Dialog.alert({
        title: `「${name}」を開く URL をコピーしました`,
        message: "ショートカットの「URL を開く」に貼り付けてください。分類の名前を変えたら、コピーし直してください",
      })
    } catch (e: any) {
      await G.Dialog.alert({ title: "コピーできませんでした", message: String(e?.message ?? e) })
    }
  }

  const addGroup = async () => {
    const name = await G.Dialog.prompt({ title: "新しい分類の名前", message: "4 文字くらいまでが見やすいです" })
    if (!name?.trim()) return
    // まだ使っていない記号を選んでおく
    const symbols = Object.keys(GLYPHS)
    const symbol = symbols.find((k) => !groups.some((g) => g.symbol === k)) ?? symbols[0]
    onGroups([...groups, { name: name.trim(), symbol, apps: [] }])
    setAt(groups.length)
  }

  const move = (d: number) => {
    const to = at + d
    if (to < 0 || to >= groups.length) return
    const next = [...groups]
    ;[next[at], next[to]] = [next[to], next[at]]
    onGroups(next)
    setAt(to)
  }

  const weather = groups[at].kind === "weather"
  const removeGroup = async () => {
    const g = groups[at]
    const pick = await G.Dialog.actionSheet({
      title: `「${g.name}」を削除しますか？`,
      message: g.kind ? "「＋ 天気」でまた追加できます" : g.apps.length ? `中の ${g.apps.length} 個のアプリも一覧から外れます（アプリ自体は消えません）` : "中身は空です",
      actions: [{ label: "削除する", destructive: true }],
    })
    if (pick !== 0) return
    onGroups(groups.filter((_, i) => i !== at))
    setAt(Math.max(0, at - 1))
  }

  const [marking, setMarking] = useState(-1) // 記号を選んでいる項目

  const edit = async (i: number) => {
    const app = apps[i]
    const shortcut = shortcutName(app)
    const put = (change: Partial<App>) => onApps(apps.map((a, k) => (k === i ? { ...a, ...change } : a)))
    const swap = (k: number) => {
      if (k < 0 || k >= apps.length) return
      const next = [...apps]
      ;[next[i], next[k]] = [next[k], next[i]]
      onApps(next)
    }
    setMarking(-1)
    const choices: { label: string; destructive?: boolean; run: () => any }[] = [
      { label: "上へ", run: () => swap(i - 1) },
      { label: "下へ", run: () => swap(i + 1) },
      {
        label: "名前を変える",
        run: async () => {
          const name = await G.Dialog.prompt({ title: "ランチャーでの名前", defaultValue: app.name })
          if (name?.trim()) put({ name: name.trim() })
        },
      },
      ...(app.glyph ? [{ label: "記号を変える", run: () => setMarking(i) }] : []),
      shortcut !== null
        ? {
            label: "実行するショートカットを変える",
            run: async () => {
              const name = await G.Dialog.prompt({ title: "ショートカットの名前", message: SAME_NAME, defaultValue: shortcut })
              if (name?.trim()) put({ url: shortcutItem(name.trim()).url })
            },
          }
        : {
            label: "URL を変える",
            run: async () => {
              const text = await G.Dialog.prompt({ title: "開く URL", defaultValue: app.url })
              if (!text) return
              const url = toURL(text)
              if (url) put({ url })
              else await badURL()
            },
          },
      { label: "外す", destructive: true, run: () => onApps(apps.filter((_, k) => k !== i)) },
    ]
    const pick = await G.Dialog.actionSheet({
      title: app.name,
      message: shortcut !== null ? `ショートカット「${shortcut}」を実行` : app.url,
      actions: choices.map(({ label, destructive }) => (destructive ? { label, destructive } : { label })),
    })
    await choices[pick ?? -1]?.run()
  }

  const badURL = () => G.Dialog.alert({ title: "URL を確認してください", message: "例: https://example.com　空白は入れられません" })

  const addShortcut = async () => {
    const name = await G.Dialog.prompt({ title: "ショートカットの名前", message: SAME_NAME })
    if (name?.trim()) onApps([...apps, shortcutItem(name.trim())])
  }

  const addSite = async () => {
    const text = await G.Dialog.prompt({ title: "サイトの URL", message: "Safari の共有ボタンの「コピー」で写した URL を貼り付けられます" })
    if (!text?.trim()) return
    const url = toURL(text)
    if (!url) return badURL()
    const name = await G.Dialog.prompt({ title: "ランチャーでの名前", defaultValue: siteName(url) })
    if (name === null || name === undefined) return
    onApps([...apps, siteItem(url, name.trim() || siteName(url))])
  }

  const search = async () => {
    if (!term.trim()) return
    setNote("検索しています…")
    try {
      const r = await searchStore(term.trim())
      setFound(r)
      setNote(r.length ? "" : "見つかりませんでした")
    } catch (e: any) {
      setNote(String(e?.message ?? e))
    }
  }

  const addFound = async (app: App) => {
    let url = app.url
    if (!url) {
      const pick = await G.Dialog.actionSheet({
        title: `${app.name} の開き方`,
        message: "このアプリを直接開く URL は、一覧にありません。あとから「URL を変える」で直せます",
        actions: [{ label: "App Store のページから開く（調べなくてよい）" }, { label: "URL を入力する" }],
      })
      if (pick === 0) url = storePage(app.storeId!)
      else if (pick === 1) {
        const text = await G.Dialog.prompt({ title: `${app.name} を開く URL`, message: "例: line://（「アプリ名 URLスキーム」で調べると出てきます）" })
        if (!text?.trim()) return
        const checked = toURL(text)
        if (!checked) return badURL()
        url = checked
      } else return
    }
    onApps([...apps, { ...app, url }])
    setFound([])
    setTerm("")
  }

  const symbolRows = (current: string, onPick: (symbol: string) => void) =>
    SYMBOL_ROWS.map((symbols, i) => (
      <HStack key={`sym-${i}`} spacing={8}>
        {symbols.map((symbol) => {
          const on = current === symbol
          return (
            <Button key={symbol} buttonStyle="plain" action={() => onPick(symbol)}>
              <ZStack frame={{ width: 44, height: 44 }}>
                <Disc size={44} color={on ? ink(1) : C.back} />
                <Disc size={40} color={C.back} />
                <ZStack frame={{ width: 40, height: 40 }} scaleEffect={0.8}>
                  <Glyph symbol={symbol} on={on} />
                </ZStack>
              </ZStack>
            </Button>
          )
        })}
      </HStack>
    ))

  const row = (app: App, mark: string, action: () => void) => (
    <Button key={`${app.name}-${app.storeId ?? app.url}`} buttonStyle="plain" action={action}>
      <HStack spacing={12} contentShape="rect">
        <AppIcon app={app} size={34} />
        <Text>{app.name}</Text>
        <Spacer />
        <Image systemName={mark} foregroundStyle="gray" />
      </HStack>
    </Button>
  )

  return (
    <NavigationStack>
      <List navigationTitle="ランチャーの設定">
        <Section>
          <Button title="完了" action={() => onDone(at)} />
          <Button
            title={theme === "silver" ? "色：銀（タップで金に）" : "色：金（タップで銀に）"}
            action={() => onTheme(theme === "silver" ? "gold" : "silver")}
          />
          <Button
            title={`外側の天文時計：${timed ? "出す" : "出さない"}（タップで変更）`}
            action={() => { saveClock(!timed); setTimed(!timed) }}
          />
          <Button
            title={side === "right" ? "出てくる側：右（タップで左に）" : "出てくる側：左（タップで右に）"}
            action={() => onSide(side === "right" ? "left" : "right")}
          />
          <Button
            title={`何もない所をタップ：${HOME_LABELS[home as HomeMode]}`}
            action={() => {
              const next = HOME_ORDER[(HOME_ORDER.indexOf(home) + 1) % HOME_ORDER.length]
              saveHomeMode(next)
              setHome(next)
            }}
          />
        </Section>
        {canStay() ? (
          <Section
            header={<Text>すばやく出す（試作）</Text>}
            footer={<Text>使い終わったランチャーを裏で待たせておき、2 回目から Scripting の画面を挟まずに出します。ショートカットの「URL を開く」を、コピーした URL に変えてください。</Text>}
          >
            <Button
              title={`裏で待たせておく：${staying ? "する" : "しない"}（タップで変更）`}
              action={() => { saveStay(!staying); setStaying(!staying) }}
            />
            {staying ? <Button title="呼び出し用の URL をコピー" action={copyStayURL} /> : null}
          </Section>
        ) : null}
        <Section
          header={<Text>背景</Text>}
          footer={<Text>「ホーム画面」は、ホーム画面のスクリーンショットを敷いて、透けているように見せます。</Text>}
        >
          <Button title={`${homeOn ? "" : "● "}星空`} action={() => onBackdrop({ ...backdrop, mode: "sky" })} />
          <Button
            title={`${homeOn ? "● " : ""}ホーム画面`}
            action={() => (homeImage() ? onBackdrop({ ...backdrop, mode: "home" }) : chooseHome())}
          />
          {homeImage() ? <Button title="スクリーンショットを選び直す" action={chooseHome} /> : null}
          {homeOn ? <Button title={`暗さ：${dim.label}（タップで変更）`} action={() => onBackdrop({ ...backdrop, dim: dim.next })} /> : null}
          {homeOn ? <Button title={`ぼかし：${blur.label}（タップで変更）`} action={() => onBackdrop({ ...backdrop, blur: blur.next })} /> : null}
          {homeOn ? (
            <Button
              title={`上を暗くして古い時計を隠す：${backdrop.shade ? "する" : "しない"}（タップで変更）`}
              action={() => onBackdrop({ ...backdrop, shade: !backdrop.shade })}
            />
          ) : null}
        </Section>
        <Section header={<Text>中央の文字のフォント</Text>}>
          {[...FONTS, ...(FONTS.some((f) => f.label === hubFont.label) ? [] : [hubFont])].map((f) => (
            <Button key={`font-${f.label}`} buttonStyle="plain" action={() => onFont(f)}>
              <HStack spacing={12} contentShape="rect">
                <ZStack frame={{ width: 176, height: 40 }}>
                  <RoundedRectangle cornerRadius={10} fill={C.back} />
                  <HStack spacing={4}>
                    <NameText name={groups[at].name} hubFont={f} width={84} color={C.bright} />
                    <NameText name={/^[\x00-\xff]*$/.test(groups[at].name) ? "作業" : "SNS"} hubFont={f} width={76} color={C.bright} />
                  </HStack>
                </ZStack>
                <Text>{f.label}</Text>
                <Spacer />
                {f.label === hubFont.label ? <Image systemName="checkmark" foregroundStyle="gray" /> : null}
              </HStack>
            </Button>
          ))}
          <Button title="iPhone のフォントから選ぶ" action={pickFont} />
        </Section>
        <Section header={<Text>回したときの振動（タップで試せます）</Text>}>
          {availableHaptics().length === 0 ? <Text>この Scripting では、振動の機能が見つかりませんでした</Text> : null}
          {[...availableHaptics(), { name: "", label: "なし" }].map((h) => (
            <Button
              key={`haptic-${h.name}`}
              title={`${h.name === haptic ? "● " : ""}${h.label}`}
              action={() => pickHaptic(h.name)}
            />
          ))}
        </Section>
        <Section header={<Text>変更する分類</Text>}>
          {groups.map((g, i) => (
            <Button key={`g-${i}`} title={`${i === at ? "● " : ""}${g.name}${g.kind ? "" : `（${g.apps.length}）`}`} action={() => { setAt(i); setMarking(-1) }} />
          ))}
          {appGroups(groups).length < MAX_GROUPS ? <Button title="＋ 新しい分類" action={addGroup} /> : null}
          {groups.some((g) => g.kind === "weather") ? null : (
            <Button title="＋ 天気" action={() => { onGroups([...groups, WEATHER_GROUP]); setAt(groups.length); setMarking(-1) }} />
          )}
        </Section>
        <Section header={<Text>{`「${groups[at].name}」の設定`}</Text>}>
          <Button title="名前を変える" action={rename} />
          <Button title="この分類を開く URL をコピー" action={copyURL} />
          {symbolRows(groups[at].symbol, (symbol) => setGroup({ symbol }))}
          {at > 0 ? <Button title="1 つ前へ" action={() => move(-1)} /> : null}
          {at < groups.length - 1 ? <Button title="1 つ後ろへ" action={() => move(1)} /> : null}
          {groups.length > 1 ? <Button title="この分類を削除" role="destructive" action={removeGroup} /> : null}
        </Section>
        {weather ? (
          <Section header={<Text>天気の見方</Text>}>
            <Text font="footnote">正面の記号をもう一度タップすると、時間ごとと曜日ごとが切り替わります。位置情報の許可が必要です。</Text>
          </Section>
        ) : null}
        {weather ? null : (
          <Section header={<Text>{`「${groups[at].name}」の中身（${PAGE} 個ごとに 1 ページ・タップで並べ替えや変更）`}</Text>}>
            {apps.flatMap((a, i) => [
              ...(i > 0 && i % PAGE === 0 ? [<Text key={`page-${i}`} font="footnote">{`ここから ${i / PAGE + 1} ページ目`}</Text>] : []),
              row(a, "ellipsis", () => edit(i)),
            ])}
            {apps[marking] ? <Text font="footnote">{`「${apps[marking].name}」の記号を選んでください`}</Text> : null}
            {apps[marking]
              ? symbolRows(apps[marking].glyph ?? "", (symbol) => {
                  onApps(apps.map((a, k) => (k === marking ? { ...a, glyph: symbol, symbol } : a)))
                  setMarking(-1)
                })
              : null}
          </Section>
        )}
        {weather ? null : (
          <Section
            header={<Text>アプリ以外を追加</Text>}
            footer={<Text>追加したあと、上の一覧でタップすると、名前や記号を変えられます。</Text>}
          >
            <Button title="＋ ショートカット" action={addShortcut} />
            <Button title="＋ サイト" action={addSite} />
          </Section>
        )}
        {weather ? null : (
          <Section header={<Text>App Store から探して追加</Text>}>
            <TextField title="アプリ名" value={term} onChanged={setTerm} />
            <Button title="検索" action={search} />
            {note ? <Text font="footnote">{note}</Text> : null}
            {found.map((a) => row(a, "plus.circle", () => addFound(a)))}
          </Section>
        )}
        {weather ? null : (
          <Section header={<Text>すぐ追加できるアプリ</Text>}>
            {rest.map((a) => row(a, "plus.circle", () => onApps([...apps, a])))}
          </Section>
        )}
        <Section
          header={<Text>バックアップ</Text>}
          footer={<Text>分類・アプリ・見た目・背景の画像をまとめて保存します。iCloud Drive に置くと、機種変更しても残ります。</Text>}
        >
          <Button title="バックアップを保存" action={backUp} />
          <Button title="バックアップから戻す" action={restore} />
        </Section>
      </List>
    </NavigationStack>
  )
}

// ---- 全体 ----

function Main({ group }: { group?: string }) {
  const [groups, setGroups] = useState(loadGroups())
  const first = groupIndex(groups, group)
  const [side, setSide] = useState(loadSide())
  const [theme, setTheme] = useState(loadTheme())
  applyTheme(theme)
  const [hubFont, setHubFont] = useState(loadFont())
  const [backdrop, setBackdrop] = useState(loadBackdrop())
  const [open, setOpen] = useState(false)
  const [slot, setSlot] = useState(first) // 正面に来ている位置。回した分だけ増減し続ける
  const [shown, setShown] = useState(first) // 扇形に出しているのがどの分類か
  const [page, setPage] = useState(0) // 正面の分類の何ページ目か
  const [shownPage, setShownPage] = useState(0) // 扇形に出しているページ
  const [fan, setFan] = useState(false)
  const [settled, setSettled] = useState(false)
  const [editing, setEditing] = useState(false)
  const [rest, setRest] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [snap, setSnap] = useState(false) // なぞって離したあとは、タップのときよりきびきび動かす
  const drag = useRef({
    active: false, base: 0, from: 0, pos: 0, near: 0, beganAt: 0, drawnAt: 0, endedAt: 0,
    trail: [] as { at: number; y: number }[],
  })
  const n = groups.length
  const current = ((slot % n) + n) % n

  useEffect(() => {
    // 画面が出てから動かす
    const t = setTimeout(() => setOpen(true), 60)
    return () => clearTimeout(t)
  }, [])

  // 出てくる動きや回転が止まって、しばらく触られていないときに、天気の部品を用意し始める
  useEffect(() => {
    if (settled || !open || dragging || editing) return
    const t = setTimeout(() => setSettled(true), 1200)
    return () => clearTimeout(t)
  }, [settled, open, slot, page, dragging, editing])

  useEffect(() => {
    if (!open || editing || dragging) return
    // 前のアプリが引っ込んでから中身を入れ替え、広げる
    const a = setTimeout(() => { setShown(current); setShownPage(page) }, 180)
    const b = setTimeout(() => setFan(true), 230)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [open, slot, page, editing, dragging])

  useEffect(() => {
    let stale = false
    fetchIcons(groups)
      .then((next) => {
        if (!next || stale) return
        saveGroups(next)
        setGroups(next)
      })
      .catch(() => {}) // 通信できないときは記号のアイコンのまま使う
    return () => { stale = true }
  }, [groups])

  // 裏で待たせておく（試作）。呼ばれるのはあとなので、いつも最新の中身を使う
  const [calls, setCalls] = useState(0)
  const stay = useRef(null as Stay | null)
  const now = useRef({ groups, editing })
  now.current = { groups, editing }
  const fold = () => {
    setFan(false)
    setOpen(false)
    drag.current.active = false
    setDragging(false)
    setRest(0)
    setPage(0)
    setShownPage(0)
  }
  useEffect(() => {
    stay.current = startStay({
      busy: () => now.current.editing,
      hide: fold,
      show: (wanted) => {
        const at = groupIndex(now.current.groups, wanted)
        fold()
        setEditing(false)
        setSlot(at)
        setShown(at)
        setCalls(Date.now())
      },
      turn: (wanted) => {
        setFan(false)
        setPage(0)
        setSlot(groupIndex(now.current.groups, wanted))
      },
      quit: leave,
    })
  }, [])
  useEffect(() => {
    if (!calls) return
    const t = setTimeout(() => setOpen(true), 150) // アプリが切り替わる動きに隠れないように
    return () => clearTimeout(t)
  }, [calls])
  const finish = () => { if (!stay.current?.hold()) leave() }

  const tick = () => { playHaptic(loadHaptic()) }

  // なぞった指を離したときに、下にあったボタンや背景が反応しないようにする
  const justDragged = () => drag.current.active || Date.now() - drag.current.endedAt < 250

  const along = (move: any) => (move?.height ?? move?.y ?? 0) * (side === "right" ? 1 : -1)

  // ホイールを pos（分類いくつ分か。小数あり）の位置まで回す
  const turnTo = (pos: number) => {
    const g = drag.current
    const near = Math.round(pos)
    if (near !== g.near) {
      tick()
      setPage(0)
    }
    g.pos = pos
    g.near = near
    setSlot(near)
    setRest((near - pos) * (360 / slotsFor(n)))
  }

  // 指の位置から、ホイールをどこまで回すか
  const follow = (y: number) => {
    const g = drag.current
    let moved = (y - g.from) / PITCH
    if (Date.now() - g.beganAt < ONE && Math.abs(moved) > 1) {
      // 勢いよくはらっても 1 つで止める。はみ出した分は捨てて、なぞり続けたらここから進む
      moved = Math.sign(moved)
      g.from = y - moved * PITCH
    }
    return g.base + moved
  }

  const onDrag = (d: any) => {
    const g = drag.current
    const y = along(d.translation)
    const now = Date.now()
    if (!g.active) {
      if (!open) return
      // 動き出しで跳ねないよう、ここを 0 とする
      Object.assign(g, { active: true, base: slot, pos: slot, near: slot, from: y, beganAt: now, drawnAt: 0, trail: [] })
      setFan(false)
      setDragging(true)
    }
    g.trail = [...g.trail.filter((t) => now - t.at < 100), { at: now, y }]
    if (now - g.drawnAt < 16) return // 描き直しが重ならないように間引く
    g.drawnAt = now
    turnTo(follow(y))
  }

  // 離した瞬間の速さ（1 秒に進む長さ）
  const speed = (d: any) => {
    if (typeof (d.velocity?.height ?? d.velocity?.y) === "number") return along(d.velocity)
    const { trail } = drag.current
    const a = trail[0], b = trail[trail.length - 1]
    if (!a || b.at - a.at < 10 || Date.now() - b.at > 80) return 0
    return ((b.y - a.y) / (b.at - a.at)) * 1000
  }

  const onDragEnd = (d: any) => {
    const g = drag.current
    if (!g.active) return
    g.active = false
    g.endedAt = Date.now()
    const pos = follow(along(d.translation))
    const moved = pos - g.base
    const v = speed(d)
    let goal = Math.round(pos)
    if (Math.abs(v) > FLICK) {
      // はらった: その向きの次の分類へ
      const way = Math.sign(v)
      goal = way > 0 ? Math.ceil(pos - 0.15) : Math.floor(pos + 0.15)
      if (goal === g.base && way === Math.sign(moved)) goal += way
    } else if (Math.abs(moved) < 1) {
      goal = g.base + (Math.abs(moved) > TURN_OVER ? Math.sign(moved) : 0)
    }
    turnTo(goal)
    setSnap(true)
    setDragging(false)
  }

  const swipe = DragGesture
    ? { highPriorityGesture: DragGesture({ minDistance: GRAB, coordinateSpace: "global" }).onChanged(onDrag).onEnded(onDragEnd) }
    : { onDragGesture: { minDistance: GRAB, coordinateSpace: "global", onChanged: onDrag, onEnded: onDragEnd } }

  const select = (next: number) => {
    if (justDragged()) return
    // 正面の記号をもう一度タップしたら、次のページへ
    const pages = pagesOf(groups[current])
    if (next === slot && pages === 1) return
    tick()
    setSnap(false)
    setFan(false)
    setPage(next === slot ? (page + 1) % pages : 0)
    setSlot(next)
  }

  const close = () => {
    if (justDragged()) return
    if (!open && loadStay()) return setOpen(true) // 空の画面が残っていたら、タップで出し直す
    setFan(false)
    setOpen(false)
    // 自分で Scripting を開いて出てきたときは、ホームに戻すショートカットが待っていないので、すぐ終える
    const alone = stay.current?.called() === false
    setTimeout(async () => {
      if (alone) return leave()
      const mode = loadHomeMode()
      await sendEnding(mode === "result" ? "home" : "close")
      if (mode === "url") {
        try { await G.Safari.openURL(`shortcuts://run-shortcut?name=${encodeURIComponent(HOME_SHORTCUT)}`) } catch {}
      }
      if (mode === "none") leave()
      else finish()
    }, 300)
  }

  if (editing) {
    return (
      <Editor
        groups={groups}
        first={current}
        side={side}
        theme={theme}
        hubFont={hubFont}
        backdrop={backdrop}
        onBackdrop={(b: Backdrop) => { saveBackdrop(b); setBackdrop(b) }}
        onFont={(f: HubFont) => { saveFont(f); setHubFont(f) }}
        onTheme={(t: ThemeName) => { saveTheme(t); setTheme(t) }}
        onGroups={(g) => { saveGroups(g); setGroups(g) }}
        onSide={(s) => { saveSide(s); setSide(s) }}
        onRestored={() => {
          setGroups(loadGroups())
          setSide(loadSide())
          setTheme(loadTheme())
          setHubFont(loadFont())
          setBackdrop(loadBackdrop())
        }}
        onDone={(at: number) => {
          // 編集していた分類を正面にして戻る
          setSlot(at)
          setShown(at)
          setPage(0)
          setShownPage(0)
          setEditing(false)
        }}
      />
    )
  }

  return (
    <ZStack {...swipe}>
      <Background backdrop={backdrop} onTap={close} />
      <HStack>
        {side === "right" ? <Spacer /> : null}
        <Wheel
          groups={groups}
          side={side}
          hubFont={hubFont}
          open={open}
          slot={slot}
          shown={shown}
          page={shownPage}
          fan={fan}
          rest={rest}
          dragging={dragging}
          snap={snap}
          settled={settled}
          onSlot={select}
          onOpen={(app: App) => { if (!justDragged()) openApp(app, finish) }}
          onEmpty={close}
          onTouch={() => {
            if (justDragged()) return false
            tick()
            return true
          }}
          onEdit={() => {
            if (justDragged()) return
            setFan(false)
            setEditing(true)
          }}
        />
        {side === "left" ? <Spacer /> : null}
      </HStack>
    </ZStack>
  )
}

// group = 最初に正面へ出す分類の名前
export async function showLauncher(group?: string) {
  await Navigation.present({ element: <Main group={group} />, modalPresentationStyle: "fullScreen" })
}
