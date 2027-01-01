// サイドランチャー — Scripting (iOS) 用
// 実行すると、丸いホイールが画面の横から転がって出てくる。分類を選ぶとホイールが回り、
// 外側にアプリの丸が扇形に飛び出す。タップするとそのアプリが開く。
// 終わり方は signal.ts で、裏で待っている intent.tsx に伝える

import * as S from "scripting"
import { App, availableHaptics, FONTS, Group, HomeMode, HubFont, MAX_GROUPS, PRESETS, ThemeName, Side, WEATHER_GROUP, appGroups, fetchIcons, groupIndex, groupURL, loadFont, loadGroups, loadHaptic, loadHomeMode, loadShow, loadSide, loadTheme, saveFont, playHaptic, presetURL, saveGroups, saveHaptic, saveHomeMode, saveShow, saveSide, saveTheme, searchStore, isStorePage, shortcutItem, shortcutName, siteItem, siteName, storePage, toURL, urlsOf } from "./apps"
import { AIM, Art, Cmd, APP_GLYPHS, GLYPHS, aimMarks, appRing, boldArcs, crosses, debris, emblem, geometry, hatch, hubRing, iconRing, orbits, outerRing, pickRing, rimArcs, signal, sparkles, spoke, thorns, waveRing } from "./art"
import { ARM, Branch, CELL_AT, CHARGE, COMMANDS, Command, DOWN, GATE, HOLD, Joint, LANCE, LINGER, NodeName, OPENS, Piece, Ray, Spot, THROUGH, TRACK, UP, arcGauge, armArt, cellPlate, finished, isBack, isStraight, joints, knobArt, lanceArt, sceneArt, spot, trace, trackArt, treeArt, trunkArt, waves } from "./command"
import { BLURS, Backdrop, DIMS, blurredHome, homeImage, loadBackdrop, pickHomeImage, saveBackdrop } from "./backdrop"
import { applyBackup, exportBackup, isSort, readBackup } from "./backup"
import { askOpen, lastAsk, sendEnding } from "./signal"
import { SKY } from "./sky"
import { CHARM_AT, Charm, CHARM_BOX, CharmPair, GEAR, bigCharm, charmPair, gearArt, smallCharm } from "./charm"
import { Slant, ruleArt } from "./slant"
import { DOME_MID, DOME_STEP, ICONS, RAIN_STRIP, SKIES, SNOW_STRIP, Strip, domeRing, numberArt, panelArt } from "./dome"
import { Block, GAUGE, GAUGE_END, Plan, SCALE, batteryLevel, blockArt, clock, dayPlan, gaugeArt, headOf, lastPlans, loadPlanOn, loadPlans, mainBlock, planReadable, savePlanOn, scaleArt } from "./plan"
import { alarmOf, askAlarm, bedNow, goNow, keepTrip, syncAlarms, watchDepart, wentToBed } from "./alarm"
import { type Night, lastNight, loadNights, longText } from "./sleep"
import { askHome, lookingAtMap } from "./trip"
import { CATS, M_END, MoneyArt, Month, Pay, SKIP, catOf, chainOf, clearBook, dayAngle, dayText, importPays, isUnknown, loadBook, loadBudget, moneyBlock, moneyHead, moneyScale, monthOf, reach, saveBudget, setRule, yen } from "./money"
import { STAY_URL, Stay, canStay, loadStay, saveStay, startStay } from "./stay"
import { addPlace, awayFromHome, clearJournal, journalSize, journalText, loadJournalOn, lookAround, placeNames, record, removePlace, saveJournalOn } from "./journal"
import { canRestoreOrder, countUse, keepOrder, renameOrder, restoreOrder, sortByUse, usesOf, usesOfAll } from "./usage"
import { PASMO, chargeDue, markCharged } from "./station"
import { BED_APP, GO_APP, HOME_APP, SEATS, fixedApps, loadUsual, saveUsual, usualGroup, usualKey } from "./usual"
import { Emblem, Mark, NO_MARK, TRAIL, TRAIL_AT, crownArt, emblemsOf, marksOf, trailArt } from "./trail"
import { Forecast, Panel, dayPanels, hourPanels, isFresh, loadForecast, savedForecast, tempNow } from "./weather"

const {
  Button, Circle, HStack, Image, List, Navigation, NavigationStack, PathShape, RoundedRectangle,
  Section, Spacer, Text, TextField, VStack, ZStack, Rectangle, useEffect, useMemo, useRef, useState,
} = S as any
const G: any = globalThis
const Animation: any = (S as any).Animation ?? G.Animation
const Path2D: any = (S as any).Path2D ?? G.Path2D
const Device: any = (S as any).Device ?? G.Device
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
const LOCK = 170 // タップしてから、照準が合って光るまで（ミリ秒）
const READY = 20 // 部品を置いてから動かし始めるまで
const LAUNCH = 300 // タップしてから、アプリを開くまで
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
const CROWN = crownArt(78)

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

// 文字のだいたいの幅
const textWidth = (text: string, size: number) => [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0) * size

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

const ask = (app: App) => (app.relay ? askOpen(shortcutName(app) ?? app.name) : undefined)

// asked = 待っているショートカットに頼んだ結果。開けていれば、ここでは開かない
async function openApp(app: App, finish: () => void, asked = ask(app)): Promise<boolean> {
  if (asked && (await asked)) {
    countUse(app)
    finish()
    return true
  }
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
    return false
  }
  countUse(app)
  finish()
  return true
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
const paths = new Map<Cmd[], any>()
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
  wave: waveRing(APP),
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

// 場所 at に、angle だけ傾けて置く。offset と rotationEffect を同じ部品に付けると、
// iPhone では「ずらしてから、元の場所を中心に回す」ことになり、別の場所へ飛んでしまう
function placed(key: string, at: { x: number; y: number }, width: number, height: number, angle: number, body: any) {
  return (
    <ZStack key={key} frame={{ width, height }} offset={at}>
      <ZStack frame={{ width, height }} rotationEffect={angle}>{body}</ZStack>
    </ZStack>
  )
}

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

// ダイヤルから外へ行くほど、遅れて付いてくる
const LAG = {
  orbit: (turn: number) => spring(0.8, 0.2, turn), // 薄い円
  gear: (turn: number) => spring(0.95, 0.26, turn), // 余白の輪
  charm: (turn: number) => spring(1.15, 0.38, turn), // 矢。最後にふらっと揺れる
}

function Rings({ turn }: { turn: number }) {
  const beat = useBeat()
  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      {/* 外の薄い円は、ダイヤルと同じ角度だけ回す。ひとりでに進む分は、内側でゆっくり動かす */}
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={turn} animation={LAG.orbit(turn)}>
        <Turning art={ART.orbits} color={ink(0.28)} turn={0} rate={1} drift={2} beat={beat} />
      </ZStack>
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
  const art = (app.glyph && GLYPHS[app.glyph]) || APP_GLYPHS[app.url] || APP_GLYPHS[presetURL(app)]
  if (art) return <Lines art={art} color={C.shine} width={1.5} />
  if (app.symbol) return <Image systemName={app.symbol} font={23} foregroundStyle={ink(1)} />
  if (!app.icon) return <Text font={22} fontWeight="light" foregroundStyle={ink(1)}>{app.name.slice(0, 1)}</Text>
  return (
    <ZStack frame={{ width: ICON, height: ICON }} clipShape="circle" opacity={0.9}>
      <AppIcon app={app} size={ICON} />
    </ZStack>
  )
}

// いちばん使うアプリを囲む輪
function Crown() {
  const f = { width: CROWN.ring.size, height: CROWN.ring.size }
  return (
    <ZStack frame={f}>
      <Disc size={f.width - 8} color={C.hub} />
      <PathShape path={pathOf(CROWN.plates)} fill={C.shine} frame={f} />
      <Lines art={CROWN.ring} color={C.bright} width={1.4} />
    </ZStack>
  )
}

const NO_EMBLEM: Emblem = { kind: "moon", side: 1 }

// 使った跡。アプリが出たあとに、軸が外へ伸びて、主役の形、矢じりの順に出る
function TrailView({ mark, emblem, angle, way, on, wait }: { mark: Mark; emblem: Emblem; angle: number; way: number; on: boolean; wait: number }) {
  const { step, top } = mark
  const art = trailArt(step, way, FAN_STEP, emblem)
  const v = step / 12
  const wide = { width: FAN * 2, height: FAN * 2 }
  const f = { width: TRAIL, height: TRAIL }
  const color = top ? C.bright : ink(0.62 + v * 0.33)
  const move = (long: number, delay: number) => spring(on ? long : 0.12, 0, on, on ? wait + delay : 0)
  // back = 出る前に、どれだけ内側にいるか
  const layer = (back: number, delay: number, body: any) => (
    <ZStack frame={f} offset={{ x: on ? 0 : -back, y: 0 }} opacity={on ? 1 : 0} animation={move(0.34, delay)}>{body}</ZStack>
  )
  return (
    <ZStack frame={wide} rotationEffect={angle}>
      <ZStack frame={f} offset={{ x: TRAIL_AT, y: 0 }}>
        {layer(8, 0, <PathShape path={pathOf(art.base)} stroke={stroke(ink(top ? 0.7 : 0.34), 0.7)} frame={f} />)}
        {step ? layer(22, 0.06, <Lines art={art.stem} color={color} width={top ? 1 : 0.8} />) : null}
        {art.body.line.length ? (
          <ZStack frame={f} scaleEffect={on ? 1 : 0.4} opacity={on ? 1 : 0} animation={move(0.4, 0.14)}>
            {art.pale.length ? <PathShape path={pathOf(art.pale)} fill={ink(top ? 0.5 : 0.32)} frame={f} /> : null}
            <Lines art={art.body} color={color} width={top ? 1.1 : 0.9} />
          </ZStack>
        ) : null}
        {step ? layer(34, 0.2, <PathShape path={pathOf(art.tip)} fill={color} frame={f} />) : null}
      </ZStack>
    </ZStack>
  )
}

// 余白の輪。触っていなくても、薄い円とは逆向きにゆっくり進む
function GearView({ art }: { art: Art }) {
  return <Turning art={art} color={ink(0.45)} width={0.7} turn={0} rate={1} drift={-3} beat={useBeat()} />
}

// 余白の飾りの濃さ。アプリや使った跡より目立たないようにする
const CHARM = { line: 0.5, pale: 0.16, tip: 0.72 }

// 開いたときの分類の、余白の飾り。開いたときだけ、軸が外へ伸びて、主役の形、矢じりの順に出る（slow）
function CharmView({ art, angle, on, slow, wait }: { art: Charm; angle: number; on: boolean; slow: boolean; wait: number }) {
  const wide = { width: FAN * 2, height: FAN * 2 }
  const f = { width: art.size, height: art.size }
  const move = (long: number, delay: number) => (!slow ? spring(0.35, 0, on) : on ? spring(long, 0, on, wait + delay) : spring(0.15, 0, on))
  // back = 出る前に、どれだけ内側にいるか
  const layer = (back: number, delay: number, part: any) => (
    <ZStack frame={f} offset={{ x: on || !slow ? 0 : -back, y: 0 }} opacity={on ? 1 : 0} animation={move(0.45, delay)}>{part}</ZStack>
  )
  return (
    <ZStack frame={wide} rotationEffect={angle}>
      <ZStack frame={f} offset={{ x: art.at, y: 0 }}>
        {layer(20, 0, <Lines art={art.head} color={ink(CHARM.line)} width={0.8} />)}
        {layer(34, 0.08, <Lines art={art.stem} color={ink(CHARM.line)} width={0.8} />)}
        <ZStack frame={f} scaleEffect={on || !slow ? 1 : 0.5} opacity={on ? 1 : 0} animation={move(0.5, 0.2)}>
          {art.pale.length ? <PathShape path={pathOf(art.pale)} fill={ink(CHARM.pale)} frame={f} /> : null}
          <Lines art={art.body} color={ink(CHARM.line)} width={0.8} />
        </ZStack>
        {layer(50, 0.3, <PathShape path={pathOf(art.tip)} fill={ink(CHARM.tip)} frame={f} />)}
      </ZStack>
    </ZStack>
  )
}

// ほかの分類の飾り。大小 1 組を 1 枚にまとめてあり、選ばれたときに、回りながら浮かび上がる
function CharmPairView({ pair, on }: { pair: CharmPair; on: boolean }) {
  const f = { width: CHARM_BOX, height: CHARM_BOX }
  return (
    <ZStack frame={f} opacity={on ? 1 : 0} animation={spring(0.35, 0, on)}>
      {pair.pale.length ? <PathShape path={pathOf(pair.pale)} fill={ink(CHARM.pale)} frame={f} /> : null}
      <Lines art={pair.art} color={ink(CHARM.line)} width={0.8} />
      <PathShape path={pathOf(pair.tip)} fill={ink(CHARM.tip)} frame={f} />
    </ZStack>
  )
}

// app がない席は、閉じたまま置いておく
// grow は起動の演出で選ばれているときの大きさ
function FanApp({ app, angle, out: open, index, grow, top, onOpen }: {
  top: boolean // このページでいちばん使っている
  app?: App; angle: number; out: boolean; index: number; grow: number; onOpen: (app: App, index: number, angle: number) => void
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
          <Button buttonStyle="plain" action={() => onOpen(app, index, angle)}>
            <ZStack frame={{ width: APP, height: APP }} scaleEffect={grow} animation={spring(0.28, 0.35, grow)}>
              {top ? <Crown /> : null}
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

// ---- アプリを開くときの演出 ----
// 照準がアイコンに合い、中央から信号が走り、折れ線の先に名前が出て、光って開く。
// 動かすときに足すと急に出てしまうので、部品は見えないまま置いておく

const AIM_ART = aimMarks(170)
const RIMS = [1, -1].map((way) => ({ way, art: rimArcs(340, way) }))
const SIGNAL = signal(FAN * 2, HUB / 2 + 5, FAN - AIM, 10)
const HATCH = hatch(56)
const DEBRIS = debris(270)
const LINE_UP = 66 // アイコンの中心から、名前の線までの高さ
const NAME_MAX = 14

// 細かいブロックが、ぱらぱらと出て消える
function Debris({ on }: { on: boolean }) {
  const [step, setStep] = useState(-1)
  useEffect(() => {
    if (!on) return setStep(-1)
    const all = [0, 1, 2, 3].map((i) => setTimeout(() => setStep(i), i * 38))
    return () => all.forEach(clearTimeout)
  }, [on])
  return (
    <ZStack frame={{ width: 270, height: 270 }}>
      {DEBRIS.map((art, i) => (
        <ZStack key={`bit-${i}`} frame={{ width: 270, height: 270 }} opacity={i === step ? 0.95 : i === step - 1 ? 0.35 : 0}>
          <Lines art={art} color={C.bright} />
        </ZStack>
      ))}
    </ZStack>
  )
}

function LaunchShow({ name, angle, side, stage }: { name: string; angle: number; side: Side; stage: number }) {
  const on = stage > 0, lit = stage > 1
  const wide = { width: FAN * 2, height: FAN * 2 }
  const box = { width: APP, height: APP }
  const spot = polar(angle, FAN)
  const way = side === "right" ? -1 : 1
  // delay は、照準が動き始めてからの秒数
  const show = (delay: number) => ({ opacity: on ? 1 : 0, animation: spring(0.08, 0, on, on ? delay : 0) })

  // 名前の線。画面の端に収まるよう、真ん中のアイコンほど内側から始める
  const screen = Device?.screen?.width
  const end = (typeof screen === "number" && screen > 0 ? screen : 390) - EDGE - 14
  const begin = Math.min(way * spot.x + 48, end - 130)
  const long = end - begin
  const left = way > 0 ? begin : -end
  const y = spot.y - LINE_UP
  const bend: Cmd[] = useMemo(() => [
    { t: "M", x: way > 0 ? 0 : 18, y: LINE_UP - AIM }, { t: "L", x: way > 0 ? 18 : 0, y: 0 },
  ], [way])
  const chars = [...name]
  const word = chars.length > NAME_MAX ? [...chars.slice(0, NAME_MAX - 1), "…"] : chars
  const room = word.reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.58 : 1), 0)
  const size = Math.min(19, (long - 6) / Math.max(room, 1))
  return (
    <ZStack frame={wide}>
      <ZStack frame={wide} rotationEffect={angle}>
        {RIMS.map(({ way: turn, art }) => (
          <ZStack
            key={`rim-${turn}`}
            frame={{ width: 340, height: 340 }}
            rotationEffect={turn * (on ? 7 : 34)}
            opacity={on ? 1 : 0}
            animation={spring(0.2, 0.15, on)}
          >
            <Lines art={art} color={C.bright} width={1.6} />
          </ZStack>
        ))}
        {SIGNAL.map((art, i) => (
          <ZStack key={`signal-${i}`} frame={wide} {...show(0.03 + i * 0.011)}>
            <Lines art={art} color={C.bright} />
          </ZStack>
        ))}
      </ZStack>
      <ZStack frame={box} offset={spot}>
        <ZStack frame={box} scaleEffect={lit ? 1.16 : 0.8} opacity={lit ? 1 : 0} animation={spring(0.22, 0, lit)}>
          <Disc size={APP + 12} color={ink(0.1)} />
          <Disc size={APP + 2} color={ink(0.16)} />
        </ZStack>
        <ZStack frame={box} scaleEffect={lit ? 2 : 0.9} opacity={on && !lit ? 0.9 : 0} animation={spring(0.45, 0, stage)}>
          <Lines art={ART.wave} color={C.bright} width={1.3} />
        </ZStack>
        <ZStack
          frame={{ width: AIM_ART.size, height: AIM_ART.size }}
          scaleEffect={on ? 1 : 1.9}
          opacity={on ? 1 : 0}
          animation={spring(0.19, 0.3, on)}
        >
          <Lines art={AIM_ART} color={C.bright} width={1.8} />
        </ZStack>
        <Debris on={lit} />
      </ZStack>

      <ZStack frame={{ width: 18, height: LINE_UP - AIM }} offset={{ x: way * (begin - 9), y: y + (LINE_UP - AIM) / 2 }} {...show(0.09)}>
        <PathShape path={pathOf(bend)} stroke={stroke(C.bright, 1.2)} frame={{ width: 18, height: LINE_UP - AIM }} />
        <ZStack frame={{ width: 5, height: 5 }} offset={{ x: -way * 9, y: (LINE_UP - AIM) / 2 }}><Disc size={5} color={C.bright} /></ZStack>
      </ZStack>
      {/* 線は、枠で切り抜いた中を滑らせて、伸びていくように見せる */}
      <ZStack frame={{ width: long, height: 8 }} offset={{ x: left + long / 2, y }} clipShape={{ type: "rect", cornerRadius: 0 }}>
        <ZStack
          frame={{ width: long, height: 8 }}
          offset={{ x: on ? 0 : -way * long, y: 0 }}
          animation={spring(0.16, 0, on, on ? 0.11 : 0)}
        >
          <Rectangle fill={C.bright} frame={{ width: long, height: 1.2 }} />
          <ZStack frame={{ width: 44, height: 3.2 }} offset={{ x: 22 - long / 2, y: 0 }}><Rectangle fill={C.bright} frame={{ width: 44, height: 3.2 }} /></ZStack>
          <ZStack frame={{ width: 8, height: 8 }} offset={{ x: way * (long / 2 - 4), y: 0 }}><Rectangle fill={C.bright} frame={{ width: 8, height: 8 }} /></ZStack>
        </ZStack>
      </ZStack>
      <HStack spacing={0} frame={{ width: long, height: 24 }} offset={{ x: left + long / 2 + 3, y: y - 15 }}>
        {word.map((c, i) => (
          <Text
            key={`char-${i}`}
            font={size}
            fontWeight="light"
            lineLimit={1}
            foregroundStyle={C.bright}
            {...show(0.13 + (i / word.length) * 0.08)}
          >
            {c === " " ? "\u00A0" : c}
          </Text>
        ))}
        <Spacer minLength={0} />
      </HStack>
      {[0, 1, 2, 3, 4].map((i) => (
        <ZStack key={`dot-${i}`} frame={{ width: 4, height: 4 }} offset={{ x: left + 6 + i * 7, y: y + 9 }} {...show(0.13 + i * 0.025)}>
          <Rectangle fill={C.bright} frame={{ width: 4, height: 4 }} />
        </ZStack>
      ))}
      <ZStack frame={{ width: 56, height: 56 }} offset={{ x: left + long - 25, y: y + 10 }} {...show(0.17)}>
        <Lines art={HATCH} color={C.bright} />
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
const WEATHER_PIECES = 1 + WORD_AT.length + 7 // 点線の輪・文字・パネル

// 一度に全部置くと、その間ダイヤルの回転が引っかかる。見えないうちに 1 つずつ置いて、そろってから開く
function usePieces(total: number) {
  const [count, setCount] = useState(1)
  const reached = useRef(1)
  const reach = (n: number) => {
    if (n <= reached.current) return
    reached.current = n
    setCount(n)
  }
  useEffect(() => {
    if (count > total) return
    const t = setTimeout(() => reach(count + 1), 150) // onAppear が来ないときの備え
    return () => clearTimeout(t)
  }, [count])
  // i 番目が画面に出たら、少し間をあけて次を置く
  return { count, onAppear: (i: number) => { setTimeout(() => reach(i + 2), 16) } }
}

// active = 天気が正面に出ている。それまでは閉じて隠したまま、予報も読まない
function WeatherFan({ side, front, dir, daily: wanted, open, active, calls, onTouch }: {
  side: Side; front: number; dir: number; daily: boolean; open: boolean; active: boolean; calls: number; onTouch: () => boolean
}) {
  const { count, onAppear } = usePieces(WEATHER_PIECES)
  const out = open && active && count > WEATHER_PIECES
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
  }, [tries, active, calls])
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

// ---- 今日の予定 ----

const PLAN_SEATS = 10 // 板の数の上限（plan.ts の MOST と同じ）
const SCALE_BOX = { width: SCALE, height: SCALE }

// 内側が明るく、外へ向かって消える金属の色
function sheen(angle: number, alphas: number[]): any {
  const p = polar(angle, 0.5)
  return {
    gradient: alphas.map((a, i) => ({ color: ink(a), location: i / (alphas.length - 1) })),
    startPoint: { x: 0.5 - p.x, y: 0.5 - p.y },
    endPoint: { x: 0.5 + p.x, y: 0.5 + p.y },
  }
}

// width に収まるように、長い文字を … で切る
function fit(text: string, size: number, width: number): string {
  let room = width / size
  let out = ""
  for (const c of text) {
    room -= c.charCodeAt(0) < 256 ? 0.6 : 1
    if (room < 0) return `${out.slice(0, -1)}…`
    out += c
  }
  return out
}

// 予定 1 件の板。out = 針が通って開いた / on = 光っている
function PlanBlock({ block, side, turn, now, out, on, delay, onTap }: {
  block: Block; side: Side; turn: (a: number) => number; now: number; out: boolean; on: boolean; delay: number; onTap: () => void
}) {
  const { plan, a, b, lanes } = block
  const art = useMemo(() => blockArt(block, turn), [a, b, block.lane, lanes, side])
  const f = { width: art.size, height: art.size }
  const angle = turn((a + b) / 2)
  const past = now >= block.to
  const going = on && now >= block.from && !past
  const done = useMemo(() => art.done(now), [art, Math.floor(now / 60000)])
  const color = on ? C.bright : ink(past ? 0.42 : 0.86)
  const width = art.r1 - art.r0 - 18
  const roomy = b - a > 11 // 2 行入る
  const inner = polar(angle, -26)
  const row = (text: string, size: number, bold: boolean) => (
    <HStack spacing={0} frame={{ width }}>
      {side === "right" ? <Spacer minLength={0} /> : null}
      <Text font={size} fontWeight={bold ? "semibold" : "regular"} lineLimit={1} foregroundStyle={color}>{fit(text, size, width)}</Text>
      {side === "left" ? <Spacer minLength={0} /> : null}
    </HStack>
  )
  return (
    <ZStack
      frame={f}
      offset={{ x: art.x + (out ? 0 : inner.x), y: art.y + (out ? 0 : inner.y) }}
      scaleEffect={out ? 1 : 0.82}
      opacity={out ? 1 : 0}
      animation={out ? spring(0.4, 0.2, out, delay) : spring(0.18, 0, out)}
    >
      <Button buttonStyle="plain" action={onTap}>
        <ZStack frame={f}>
          <PathShape path={pathOf(art.shape)} fill={GLASS} frame={f} />
          <PathShape path={pathOf(art.shape)} fill={sheen(angle, [0.16, 0.05])} frame={f} opacity={past ? 0.3 : 1} />
          <PathShape path={pathOf(art.shape)} fill={sheen(angle, [0.62, 0.3, 0.06])} frame={f} opacity={on ? 1 : 0} animation={spring(0.5, 0, on)} />
          <PathShape path={pathOf(art.grid)} stroke={stroke(ink(past ? 0.05 : 0.1), 0.5)} frame={f} />
          {going && done.length ? <PathShape path={pathOf(done)} fill="rgba(5, 7, 14, 0.5)" frame={f} /> : null}
          <PathShape path={pathOf(art.shape)} stroke={stroke(on ? C.bright : ink(past ? 0.2 : 0.45), on ? 1.4 : 0.8)} frame={f} />
          <VStack spacing={1} rotationEffect={side === "left" ? angle : angle - 180}>
            {row(plan.title, roomy ? 14 : 12, on)}
            {roomy ? row(lanes > 1 ? clock(plan.start) : `${clock(plan.start)} – ${clock(plan.end)}`, 10, false) : null}
          </VStack>
        </ZStack>
      </Button>
    </ZStack>
  )
}

// 斜めの板と線の飾り。板 → 光る板と太い線 → 細かい線の順に、dx・dy だけずれた所から滑り込む
function SlantView({ art, on, dx, dy, bar }: { art: Slant; on: boolean; dx: number; dy: number; bar: number }) {
  const f = { width: art.size, height: art.size }
  const layer = (far: number, delay: number, body: any) => (
    <ZStack
      frame={f}
      offset={{ x: on ? 0 : dx * far, y: on ? 0 : dy * far }}
      opacity={on ? 1 : 0}
      animation={on ? spring(0.42, 0, on, delay) : spring(0.15, 0, on)}
    >
      {body}
    </ZStack>
  )
  return (
    <ZStack frame={f}>
      {layer(1, 0, (
        <ZStack frame={f}>
          {art.soft.length ? <PathShape path={pathOf(art.soft)} fill={ink(0.2)} frame={f} /> : null}
          <PathShape path={pathOf(art.main)} fill={ink(0.36)} frame={f} />
          <PathShape path={pathOf(art.rim)} stroke={stroke(ink(0.45), 0.8)} frame={f} />
        </ZStack>
      ))}
      {layer(1.7, 0.07, (
        <ZStack frame={f}>
          <PathShape path={pathOf(art.bar)} stroke={stroke(ink(0.75), bar)} frame={f} />
          <PathShape path={pathOf(art.solid)} fill={C.bright} frame={f} />
        </ZStack>
      ))}
      {layer(0.6, 0.18, <Lines art={art.fine} color={ink(0.55)} width={0.8} />)}
    </ZStack>
  )
}

// 右上（右に出しているときは左上）の、次の予定までの時間。rule = 数字の下の線を、斜めの板の付いた形にする
function PlanHead({ side, on, label, big, unit, title, note, extra, onTap, size = 42, rule = false }: {
  rule?: boolean
  side: Side; on: boolean; label: string; big: string; unit: string; title: string; note: string; extra: string; onTap?: () => void; size?: number
}) {
  const screen = Device?.screen
  const wide = typeof screen?.width === "number" && screen.width > 0 ? screen.width : 390
  const tall = typeof screen?.height === "number" && screen.height > 0 ? screen.height : 846
  if (tall < 740) return <ZStack frame={{ width: 1, height: 1 }} /> // 背の低い画面では板と重なる
  const way = side === "right" ? -1 : 1
  const width = Math.min(184, wide - 170)
  const ruler = useMemo(() => (rule ? ruleArt(width, way, !big) : null), [rule, width, way, !big])
  // 大きい数字がないときの文。幅に収まる範囲で大きくする
  const words = Math.min(19, (width - 4) / [...unit].reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0.01))
  const row = (inside: any, delay: number, slide = 14) => (
    <HStack
      spacing={5}
      alignment="lastTextBaseline"
      frame={{ width }}
      offset={{ x: on ? 0 : way * slide, y: 0 }}
      opacity={on ? 1 : 0}
      animation={on ? spring(0.4, 0.1, on, delay) : spring(0.15, 0, on)}
    >
      {way > 0 ? <Spacer minLength={0} /> : null}
      {inside}
      {way < 0 ? <Spacer minLength={0} /> : null}
    </HStack>
  )
  return (
    <ZStack
      frame={{ width, height: 118 }}
      offset={{ x: way * (wide - EDGE - 24 - width / 2), y: 4 - Math.min(322, tall / 2 - 101) }}
      {...(onTap ? { onTapGesture: onTap } : {})}
    >
      <VStack spacing={3} frame={{ width, height: 118 }}>
        {row([
          extra ? <Text key="extra" font={11} lineLimit={1} foregroundStyle={ink(0.72)}>{fit(extra, 11, width - 64)}</Text> : null,
          extra ? <Spacer key="gap" minLength={0} /> : null,
          <Text key="label" font={11} foregroundStyle={ink(0.78)}>{[...label].join(" ")}</Text>,
        ], 0)}
        {big ? row([
          <Text key="big" font={size} fontWeight="thin" lineLimit={1} foregroundStyle={C.bright}>{big}</Text>,
          unit ? <Text key="unit" font={13} lineLimit={1} foregroundStyle={C.bright}>{unit}</Text> : null,
        ], 0.06) : row(<Text font={words} lineLimit={1} foregroundStyle={C.bright}>{unit}</Text>, 0.06)}
        {ruler ? (
          <ZStack frame={{ width, height: 0.8 }}><SlantView art={ruler} on={on} dx={-30 * way} dy={0} bar={1} /></ZStack>
        ) : <Rectangle fill={ink(0.5)} frame={{ width, height: 0.8 }} opacity={on ? 1 : 0} animation={spring(0.45, 0, on, on ? 0.05 : 0)} />}
        {title ? row(<Text font={14} lineLimit={1} foregroundStyle={ink(0.95)}>{fit(title, 14, width)}</Text>, 0.12) : null}
        {note ? row(<Text font={12} lineLimit={1} foregroundStyle={ink(0.75)}>{fit(note, 12, width)}</Text>, 0.16) : null}
        <Spacer minLength={0} />
      </VStack>
    </ZStack>
  )
}

// 今日やること（Google のタスク）。残り時間の反対側の上に並べる。タップすると全部出す
const TASK_ROWS = 4
function TaskList({ side, on, tasks, onTap }: { side: Side; on: boolean; tasks: string[]; onTap: () => void }) {
  const screen = Device?.screen
  const wide = screen?.width > 0 ? screen.width : 390, tall = screen?.height > 0 ? screen.height : 846
  const low = tall < 740 // 背の低い画面では板と重なるので、角に件数だけ出す
  const way = side === "right" ? -1 : 1
  const width = low ? 76 : Math.min(150, wide - 240)
  const shown = low ? [] : tasks.slice(0, tasks.length > TASK_ROWS ? TASK_ROWS - 1 : TASK_ROWS)
  const row = (key: string, i: number, body: any) => (
    <HStack
      key={key}
      spacing={6}
      frame={{ width, height: 16 }}
      offset={{ x: on ? 0 : way * -12, y: 0 }}
      opacity={on ? 1 : 0}
      animation={on ? spring(0.4, 0.1, on, i * 0.06) : spring(0.15, 0, on)}
    >
      {way < 0 ? <Spacer minLength={0} /> : null}
      {/* タップは、出ている間の文字の所だけで受ける。空いた所はホームに戻る */}
      <HStack spacing={6} {...(on ? { contentShape: "rect", onTapGesture: onTap } : {})}>{body}</HStack>
      {way > 0 ? <Spacer minLength={0} /> : null}
    </HStack>
  )
  return (
    <ZStack
      frame={{ width, height: 110 }}
      offset={{ x: way * (20 - EDGE + width / 2), y: low ? 79 - tall / 2 : -Math.min(322, tall / 2 - 101) }}
    >
      <VStack spacing={3} frame={{ width, height: 110 }}>
        {row("label", 0, <Text font={11} foregroundStyle={ink(0.78)}>{`T O D O　${tasks.length}`}</Text>)}
        {/* 3 件目からは、見出しの線の飾りと同じ高さになるので短くする */}
        {shown.map((t, i) => {
          const old = t.match(/^(.*)（(\d+\/\d+)から）$/) // 前の日から残っているもの
          const parts = [
            <ZStack key="box" frame={{ width: 9, height: 9 }}>
              <PathShape path={pathOf(BOX)} stroke={stroke(ink(0.8), 1)} frame={{ width: 9, height: 9 }} />
            </ZStack>,
            <Text key="name" font={12.5} lineLimit={1} foregroundStyle={C.bright}>{fit(old ? old[1] : t, 12.5, width - (old ? 52 : 16) - (i > 1 ? 28 : 0))}</Text>,
            old ? <Text key="old" font={9.5} lineLimit={1} foregroundStyle={ink(0.7)}>{`${old[2]}〜`}</Text> : null,
          ]
          return row(`task-${i}`, i + 1, way > 0 ? parts : parts.reverse())
        })}
        {!low && tasks.length > shown.length ? row("more", shown.length + 1, <Text font={10} foregroundStyle={ink(0.65)}>{`ほか ${tasks.length - shown.length} 件`}</Text>) : null}
        <Spacer minLength={0} />
      </VStack>
    </ZStack>
  )
}
const BOX: Cmd[] = [{ t: "M", x: 1, y: 1 }, { t: "L", x: 8, y: 1 }, { t: "L", x: 8, y: 8 }, { t: "L", x: 1, y: 8 }, { t: "Z" }]

// 今日 1 日を扇形の時間軸に並べる。針が朝から今まで走り、板が上から順に開いて、最後に次の予定が光る
const REREAD = 1800 // 出してから予定を読み直すまで（ミリ秒）。開く動きが終わるのを待つ
const SWEEP = 0.7 // 針が走る時間（秒）
function PlanFan({ side, front, dir, open, active, calls, onTouch }: {
  side: Side; front: number; dir: number; open: boolean; active: boolean; calls: number; onTouch: () => boolean
}) {
  const [plans, setPlans] = useState(null as Plan[] | null)
  const [error, setError] = useState("")
  const [tries, setTries] = useState(0)
  const [phase, setPhase] = useState(0) // 1 = 針が走り、板が開く / 2 = 光って、数字が出る
  const [picked, setPicked] = useState(-1)
  const [now, setNow] = useState(Date.now())
  const { count, onAppear } = usePieces(3)
  const turn = (a: number) => front - dir * a

  // 回している最中に読んで作り直すと引っかかる。前に読めていれば、隠れて止まっている間に用意しておき、
  // 出したあとは、開く動きが終わってから読み直す
  const spare = !active && count > 3
  useEffect(() => {
    if (!active && (!spare || plans || !planReadable())) return
    let stale = false
    const known = lastPlans()
    if (active) setNow(Date.now())
    if (known) setPlans(known)
    const read = () => {
      loadPlans()
        .then((next) => {
          if (stale) return
          setPlans(next)
          setError("")
        })
        .catch((e: any) => { if (!stale && active) setError(String(e?.message ?? e)) })
    }
    if (!known) {
      read()
      return () => { stale = true }
    }
    const t = setTimeout(read, REREAD)
    return () => { stale = true; clearTimeout(t) }
  }, [active, spare, tries, calls])

  // 眠りは、出している間だけ読む。はじめは iPhone が許可を聞くので、裏では読まない
  const [nights, setNights] = useState(nightsRead)
  useEffect(() => {
    if (!active || !open) return
    let stale = false
    const t = setTimeout(() => {
      loadNights().then((next) => { nightsRead = next; if (!stale) setNights(next) }).catch(() => {}) // 読めなければ出さないだけ
    }, REREAD)
    return () => { stale = true; clearTimeout(t) }
  }, [active, open, calls])

  // 出している間は、針と残り時間を進める
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => setNow(Date.now()), 20000)
    return () => clearTimeout(t)
  }, [open, now])

  const ready = !!plans || !!error
  const out = open && active && count > 3
  useEffect(() => {
    setPhase(0)
    setPicked(-1)
    if (!out || !ready) return
    const a = setTimeout(() => setPhase(1), 60) // 見えないまま置いてから動かす
    const b = setTimeout(() => setPhase(2), 60 + SWEEP * 1000)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [out, ready])

  const minute = Math.floor(now / 60000)
  const day = useMemo(() => dayPlan(plans ?? [], now), [plans, minute])
  const { hours, blocks } = day
  const range = `${hours[0].hour}-${hours[hours.length - 1].hour}`
  const scale = useMemo(() => scaleArt(hours, turn), [side, range])
  const level = useMemo(() => batteryLevel(), [active, minute])
  const gauge = useMemo(() => (level === null ? null : gaugeArt(level, turn)), [side, level])
  const started = out && phase >= 1, lit = out && phase >= 2
  const main = blocks[picked] ? picked : mainBlock(blocks, now)
  const head = error && !plans
    ? { label: "ERROR", big: "", unit: "予定を読めません", title: "タップでもう一度", note: error, extra: "" }
    : headOf(day, main, now)

  const top = hours[0].angle
  const hand = turn(started ? day.angleOf(now) : top)
  const during = blocks.some((b) => b.from <= now && now < b.to)
  const tip = polar(front, 1).x // 針は正面向きに描いて、回す
  const fade = (delay: number) => ({ opacity: started ? 1 : 0, animation: started ? spring(0.5, 0, started, delay) : spring(0.18, 0, started) })
  const percent = level === null ? [] : [...`${Math.round(level * 100)}%`]

  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <ZStack frame={SCALE_BOX} {...fade(0)} onAppear={() => onAppear(0)}>
        <PathShape path={pathOf(scale.ends)} stroke={stroke(ink(0.55), 1)} frame={SCALE_BOX} />
        <PathShape path={pathOf(scale.strong)} stroke={stroke(ink(0.8), 1.1)} frame={SCALE_BOX} />
        <PathShape path={pathOf(scale.faint)} stroke={stroke(ink(0.26), 0.7)} frame={SCALE_BOX} />
      </ZStack>
      {count > 1 ? (
        <ZStack frame={SCALE_BOX} {...fade(0.15)} onAppear={() => onAppear(1)}>
          {gauge ? <PathShape path={pathOf(gauge.empty)} fill={ink(0.2)} frame={SCALE_BOX} /> : null}
          {gauge ? <PathShape path={pathOf(gauge.full)} fill={C.bright} frame={SCALE_BOX} /> : null}
          {percent.map((c, i) => {
            const a = turn(-GAUGE_END - 5 - (side === "left" ? percent.length - 1 - i : i) * 4)
            return (
              placed(`level-${i}`, polar(a, GAUGE), 16, 16, a - dir * 90 + (side === "left" ? 0 : 180), <Text font={10} foregroundStyle={ink(0.9)}>{c}</Text>)
            )
          })}
          {hours.filter((h) => h.hour % 2 === 0 && !blocks.some((b) => h.angle > b.a - 3 && h.angle < b.b + 3)
            && Math.abs(h.angle - day.angleOf(now)) > 3).map((h) => (
            placed(`hour-${h.hour}`, polar(turn(h.angle), 197), 24, 16, side === "left" ? turn(h.angle) : turn(h.angle) - 180, <Text font={10} foregroundStyle={ink(0.65)}>{String(h.hour)}</Text>)
          ))}
        </ZStack>
      ) : null}
      {blocks.slice(0, PLAN_SEATS).map((b, i) => (
        <PlanBlock
          key={`plan-${i}`}
          block={b}
          side={side}
          turn={turn}
          now={now}
          out={started}
          on={lit && i === main}
          delay={0.1 + (i / Math.max(1, blocks.length)) * SWEEP * 0.7}
          onTap={() => { if (lit && onTouch()) setPicked(i) }}
        />
      ))}
      {count > 2 ? (
        <ZStack
          frame={SCALE_BOX}
          opacity={started ? 1 : 0}
          rotationEffect={hand - front}
          onAppear={() => onAppear(2)}
          animation={started ? spring(SWEEP, 0, hand) : spring(0.15, 0, hand)}
        >
          {/* 予定の最中は、文字に重ならないように両端だけ出す */}
          <Rectangle fill={C.bright} frame={{ width: during ? 22 : 156, height: 1.4 }} offset={{ x: tip * (during ? 179 : 246), y: 0 }} />
          {during ? <Rectangle fill={C.bright} frame={{ width: 14, height: 1.4 }} offset={{ x: tip * 317, y: 0 }} /> : null}
          {placed("hand-mark", { x: tip * 168, y: 0 }, 7, 7, 45, <Rectangle fill={C.bright} frame={{ width: 7, height: 7 }} />)}
          <ZStack frame={{ width: 5, height: 5 }} offset={{ x: tip * 324, y: 0 }}><Disc size={5} color={C.bright} /></ZStack>
        </ZStack>
      ) : null}
      {day.tasks.length ? (
        <TaskList
          side={side}
          on={lit}
          tasks={day.tasks}
          onTap={() => { if (lit && onTouch()) G.Dialog.alert({ title: `今日やること（${day.tasks.length}）`, message: day.tasks.join("\n") }) }}
        />
      ) : null}
      <PlanHead
        side={side}
        on={lit}
        {...head}
        rule={!(error && !plans)}
        onTap={error && !plans
          ? () => { if (onTouch()) { setError(""); setTries(tries + 1) } }
          : lit ? () => { if (onTouch()) askAlarm() } : undefined}
      />
      <SleepNote side={side} on={lit} nights={nights} now={now} onTouch={onTouch} />
    </ZStack>
  )
}

// ---- 家計簿 ----

const SPEND = 1.1 // 予算の輪が、今の残りまで欠けていく時間（秒）

// 分類の板。out = 出てきた / on = いちばん使っている
function MoneyBlock({ art, name, sum, side, turn, out, on, delay, onTap }: {
  art: MoneyArt; name: string; sum: number; side: Side; turn: (a: number) => number; out: boolean; on: boolean; delay: number; onTap: () => void
}) {
  const f = { width: art.size, height: art.size }
  const g = art.fill ? { width: art.fill.size, height: art.fill.size } : null
  const angle = turn(art.mid)
  const at = polar(angle, 9 + 78 / 2)
  const row = (text: string, size: number, bold: boolean) => (
    <HStack spacing={0} frame={{ width: 78 }}>
      {side === "right" ? <Spacer minLength={0} /> : null}
      <Text font={size} fontWeight={bold ? "semibold" : "regular"} lineLimit={1} foregroundStyle={on || size > 12 ? C.bright : ink(0.95)}>{text}</Text>
      {side === "left" ? <Spacer minLength={0} /> : null}
    </HStack>
  )
  const show = (wait: number) => ({ opacity: out ? 1 : 0, animation: out ? spring(0.35, 0, out, wait) : spring(0.18, 0, out) })
  return (
    <ZStack frame={f} offset={{ x: art.x, y: art.y }}>
      <Button buttonStyle="plain" action={onTap}>
        <ZStack frame={f}>
          <ZStack frame={f} {...show(delay)}>
            <PathShape path={pathOf(art.frame)} fill="rgba(12, 15, 24, 0.5)" frame={f} />
            <PathShape path={pathOf(art.lines)} stroke={stroke(ink(0.1), 0.5)} frame={f} />
            <PathShape path={pathOf(art.frame)} stroke={stroke(ink(0.22), 0.8)} frame={f} />
          </ZStack>
          {art.fill && g ? (
            <ZStack
              frame={f}
              scaleEffect={out ? 1 : 0.02}
              opacity={out ? 1 : 0}
              animation={out ? spring(0.5, 0.18, out, delay + 0.14) : spring(0.18, 0, out)}
            >
              <ZStack frame={g} offset={{ x: art.fill.x, y: art.fill.y }}>
                <PathShape path={pathOf(art.fill.shape)} fill={sheen(angle, on ? [0.28, 0.5, 0.84] : [0.12, 0.28, 0.5])} frame={g} />
                <PathShape path={pathOf(art.fill.shape)} stroke={stroke(on ? C.bright : ink(0.55), on ? 1.3 : 0.8)} frame={g} />
              </ZStack>
              <PathShape path={pathOf(art.edge)} stroke={stroke(C.bright, on ? 2.6 : 1.6)} frame={f} />
            </ZStack>
          ) : null}
          <ZStack frame={f} {...show(delay + 0.34)}>
            <ZStack frame={{ width: 78, height: 36 }} offset={at}>
              <VStack spacing={1} rotationEffect={side === "left" ? angle : angle - 180}>
                {row(name, 13.5, on)}
                {row(yen(sum), 10.5, false)}
              </VStack>
            </ZStack>
          </ZStack>
        </ZStack>
      </Button>
    </ZStack>
  )
}

// 右上の残り。予算から今の残りまで、輪が欠けるのに合わせて減っていく
const COUNTS = 14
function MoneyHead({ side, on, month, now, onTap }: { side: Side; on: boolean; month: Month; now: number; onTap: () => void }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!on) return setStep(0)
    if (step >= COUNTS) return
    const t = setTimeout(() => setStep(step + 1), (reach((step + 1) / (COUNTS + 0.2), SPEND) - reach(step / (COUNTS + 0.2), SPEND)) * 1000)
    return () => clearTimeout(t)
  }, [on, step])
  const big = yen(Math.abs(month.budget - (month.spent * step) / COUNTS))
  return <PlanHead side={side} on={on} big={big} unit="" extra="" size={big.length > 7 ? 32 : 40} rule {...moneyHead(month, now)} onTap={onTap} />
}

// 下の角に出す 3 行。左下（右に出しているときは右下）
function CornerNote({ side, on, label, big, small, onTap }: { side: Side; on: boolean; label: string; big: string; small: string; onTap?: () => void }) {
  const screen = Device?.screen
  const wide = screen?.width > 0 ? screen.width : 390, tall = screen?.height > 0 ? screen.height : 846
  if (tall < 740) return <ZStack frame={{ width: 1, height: 1 }} />
  const way = side === "right" ? -1 : 1
  const width = Math.min(150, wide - 200)
  const row = (text: string, size: number, color: string, bold = false) => (
    <HStack spacing={0} frame={{ width }}>
      {way < 0 ? <Spacer minLength={0} /> : null}
      <Text font={size} fontWeight={bold ? "semibold" : "regular"} lineLimit={1} foregroundStyle={color}>{fit(text, size, width)}</Text>
      {way > 0 ? <Spacer minLength={0} /> : null}
    </HStack>
  )
  const body = (
    <VStack spacing={3} {...(onTap ? { contentShape: "rect" } : {})}>
      {row(label, 9.5, ink(0.7))}
      {row(big, 15, C.bright, true)}
      {row(small, 10.5, ink(0.8))}
    </VStack>
  )
  return (
    <ZStack frame={{ width, height: 56 }} offset={{ x: way * (20 - EDGE + width / 2 - (on ? 0 : 10)), y: 229 }} opacity={on ? 1 : 0} animation={spring(on ? 0.4 : 0.15, 0, on)}>
      {onTap ? <Button buttonStyle="plain" action={onTap}>{body}</Button> : body}
    </ZStack>
  )
}

// 最後の支払い
const LastPay = ({ side, on, pay, now }: { side: Side; on: boolean; pay: Pay; now: number }) => (
  <CornerNote side={side} on={on} label="L A S T" big={chainOf(pay.shop)} small={`${yen(pay.yen)}・${dayText(pay.at, now)} ${clock(pay.at)}`} />
)

// 昨夜の眠り。タップすると、この 7 日間を出す
let nightsRead: Night[] = [] // 前に読んだもの。開き直したときに、すぐ出すため
const spanText = (n: Night) => `${clock(n.from)} → ${clock(n.to)}`
function SleepNote({ side, on, nights, now, onTouch }: { side: Side; on: boolean; nights: Night[]; now: number; onTouch: () => boolean }) {
  const last = lastNight(nights, now)
  if (!last) return <ZStack frame={{ width: 1, height: 1 }} />
  const show = () => {
    if (!on || !onTouch()) return
    const real = nights.filter((n) => !n.bed), list = real.length ? real : nights
    G.Dialog.alert({
      title: "この 7 日間の眠り",
      message: [
        ...nights.map((n) => `${new Date(n.day).getMonth() + 1}/${new Date(n.day).getDate()}　${longText(n.ms)}${n.bed ? "（布団にいた時間）" : ""}　${spanText(n)}`), "",
        `平均　${longText(list.reduce((sum, n) => sum + n.ms, 0) / list.length)}（${list.length} 日分）`,
      ].join("\n"),
    })
  }
  return <CornerNote side={side} on={on} label={last.bed ? "I N   B E D" : "S L E E P"} big={longText(last.ms)} small={spanText(last)} onTap={show} />
}

// 今月の予算の残りを輪で、使った先を外の板で見せる
function MoneyFan({ side, front, dir, open, active, visit, calls, onTouch, onBook }: {
  side: Side; front: number; dir: number; open: boolean; active: boolean; visit: number; calls: number; onTouch: () => boolean; onBook: (cat: string) => void
}) {
  const [month, setMonth] = useState(null as Month | null)
  const [error, setError] = useState("")
  const [now, setNow] = useState(Date.now())
  const [phase, setPhase] = useState(0) // 1 = 輪が欠け、板が伸びる / 2 = 今日の印と最後の支払い
  const { count, onAppear } = usePieces(3)
  const turn = (a: number) => front - dir * a

  useEffect(() => {
    if (!active) return
    let stale = false
    const at = Date.now()
    loadBook()
      .then((b) => {
        if (stale) return
        setNow(at)
        setMonth(monthOf(b, at, loadBudget()))
        setError("")
      })
      .catch((e: any) => { if (!stale) setError(String(e?.message ?? e)) })
    return () => { stale = true }
  }, [active, visit, calls])

  const ready = !!month || !!error
  const out = open && active && count > 3
  useEffect(() => {
    setPhase(0)
    if (!out || !ready) return
    const a = setTimeout(() => setPhase(1), 60) // 見えないまま置いてから動かす
    const b = setTimeout(() => setPhase(2), 60 + SPEND * 1000)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [out, ready])

  const used = month ? month.spent / month.budget : 0
  const scale = useMemo(() => moneyScale(used, month?.days ?? 31, turn), [side, used, month?.days])
  const sums = month?.sums ?? CATS.map(() => 0)
  const most = Math.max(...sums)
  const arts = useMemo(() => CATS.map((_, i) => moneyBlock(i, most > 0 ? Math.max(0, sums[i]) / most : 0, turn)), [side, sums.join()])
  const started = out && phase >= 1, done = out && phase >= 2
  const spentTo = -M_END + 2 * M_END * Math.max(0, Math.min(1, used))
  const hand = turn(started ? spentTo : -M_END)
  const tip = polar(front, 1).x // 針は正面向きに描いて、回す
  const fade = (delay: number) => ({ opacity: started ? 1 : 0, animation: started ? spring(0.5, 0, started, delay) : spring(0.18, 0, started) })
  const tap = (cat: string) => { if (started && onTouch()) onBook(cat) }
  const today = month ? turn(dayAngle(month.today - 0.5, month.days)) : front
  const empty = !!month && !month.readAt

  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <ZStack frame={SCALE_BOX} {...fade(0)} onAppear={() => onAppear(0)}>
        <PathShape path={pathOf(scale.dots)} stroke={stroke(ink(0.4), 0.9)} frame={SCALE_BOX} />
        <PathShape path={pathOf(scale.strong)} stroke={stroke(ink(0.75), 1)} frame={SCALE_BOX} />
        <PathShape path={pathOf(scale.faint)} stroke={stroke(ink(0.32), 0.8)} frame={SCALE_BOX} />
        {[1, month?.days ?? 31].map((d, i) => {
          const a = turn(i ? M_END + 4 : -M_END - 4)
          return placed(`day-${i}`, polar(a, 178), 20, 14, side === "left" ? a : a - 180, <Text font={8.5} foregroundStyle={ink(0.7)}>{String(d)}</Text>)
        })}
      </ZStack>
      {count > 1 ? (
        <ZStack frame={SCALE_BOX} {...fade(0)} onAppear={() => onAppear(1)}>
          <PathShape path={pathOf(scale.empty)} fill={ink(0.18)} frame={SCALE_BOX} />
          {scale.full.length ? <PathShape path={pathOf(scale.full)} fill={C.bright} frame={SCALE_BOX} /> : null}
          {scale.gone.map((g, i) => (
            <ZStack
              key={`gone-${i}`}
              frame={SCALE_BOX}
              opacity={started ? 0 : 1}
              animation={started ? spring(0.12, 0, started, reach(g.at * 0.995, SPEND)) : spring(0.01, 0, started)}
            >
              <PathShape path={pathOf(g.art)} fill={C.bright} frame={SCALE_BOX} />
            </ZStack>
          ))}
        </ZStack>
      ) : null}
      {arts.map((art, i) => (
        <MoneyBlock
          key={`cat-${i}`}
          art={art}
          name={CATS[i]}
          sum={sums[i]}
          side={side}
          turn={turn}
          out={started}
          on={most > 0 && sums[i] === most && sums.indexOf(most) === i}
          delay={0.1 + i * 0.09}
          onTap={() => tap(CATS[i])}
        />
      ))}
      {count > 2 ? (
        <ZStack
          frame={SCALE_BOX}
          opacity={started ? 1 : 0}
          rotationEffect={hand - front}
          onAppear={() => onAppear(2)}
          animation={started ? spring(SPEND, 0, hand) : spring(0.15, 0, hand)}
        >
          <Rectangle fill={C.bright} frame={{ width: 38, height: 1.4 }} offset={{ x: tip * 169, y: 0 }} />
          {placed("money-mark", { x: tip * 162, y: 0 }, 7, 7, 45, <Rectangle fill={C.bright} frame={{ width: 7, height: 7 }} />)}
        </ZStack>
      ) : null}
      {/* 今日。針がこれより手前なら、使いすぎていない */}
      {month ? placed("money-today", polar(today, 180), 12, 12, today, (
        <ZStack frame={{ width: 12, height: 12 }} opacity={done ? 1 : 0} animation={spring(0.3, 0, done)}>
          <PathShape path={pathOf(TODAY_MARK)} fill={C.back} frame={{ width: 12, height: 12 }} />
          <PathShape path={pathOf(TODAY_MARK)} stroke={stroke(C.bright, 1.2)} frame={{ width: 12, height: 12 }} />
        </ZStack>
      )) : null}
      {error || empty || !month ? (
        <PlanHead
          side={side}
          on={started}
          label={error ? "ERROR" : "MONEY"}
          big=""
          unit={error ? "記録を読めません" : "PayPay の履歴を読み込む"}
          title={error ? error : "ここをタップ"}
          note=""
          extra=""
          onTap={() => tap("")}
        />
      ) : <MoneyHead side={side} on={started} month={month} now={now} onTap={() => tap("")} />}
      {month?.last ? <LastPay side={side} on={done} pay={month.last} now={now} /> : null}
    </ZStack>
  )
}
const TODAY_MARK: Cmd[] = [{ t: "M", x: 1.5, y: 6 }, { t: "L", x: 10, y: 1.6 }, { t: "L", x: 10, y: 10.4 }, { t: "Z" }]

const HOW_TO = "PayPay アプリの「取引履歴」の右上のボタンから期間を選んで申請し（1 回に 1 年分まで）、準備ができたと通知が来たら、24 時間以内にファイルを保存します。そのファイルをここで選びます。同じ支払いは二重に入らないので、期間が重なっても大丈夫です。"
const LIST_MAX = 100

// 支払いの一覧。読み込みと予算、分類の直しもここでする
function MoneyBook({ first, onDone }: { first: string; onDone: () => void }) {
  const [book, setBook] = useState(null as Awaited<ReturnType<typeof loadBook>> | null)
  const [error, setError] = useState("")
  const [budget, setBudget] = useState(loadBudget())
  const [cat, setCat] = useState(first) // "" はすべて
  const [back, setBack] = useState(0) // 何か月前か
  const [busy, setBusy] = useState(false)
  const now = Date.now()
  const refresh = () => loadBook().then(setBook).catch((e: any) => setError(String(e?.message ?? e)))
  useEffect(() => { refresh() }, [])

  const load = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await importPays()
      if (r) {
        await refresh()
        await G.Dialog.alert({ title: `${r.added} 件を足しました`, message: r.same ? `すでに入っていた ${r.same} 件は飛ばしました` : "" })
      }
    } catch (e: any) {
      await G.Dialog.alert({ title: "読み込めませんでした", message: String(e?.message ?? e) })
    }
    setBusy(false)
  }
  const askBudget = async () => {
    const text = await G.Dialog.prompt({ title: "1 か月の予算（円）", defaultValue: String(budget) })
    if (!text?.trim()) return
    const value = Number(text.normalize("NFKC").replace(/[^0-9]/g, ""))
    if (!(value > 0)) return
    saveBudget(value)
    setBudget(value)
  }
  const choose = async (shop: string) => {
    const list = [...CATS, SKIP]
    const i = await G.Dialog.actionSheet({
      title: `「${chainOf(shop)}」の分類`,
      message: "ほかの支店も、前の分もこれからの分も、選んだ分類になります",
      actions: list.map((label) => ({ label })),
    })
    if (typeof i !== "number" || !list[i]) return
    try {
      await setRule(shop, list[i])
      await refresh()
    } catch (e: any) {
      await G.Dialog.alert({ title: "保存できませんでした", message: String(e?.message ?? e) })
    }
  }
  const clear = async () => {
    const i = await G.Dialog.actionSheet({
      title: "支払いの記録をすべて消しますか？",
      message: "店ごとに選んだ分類も消えます。PayPay の中の履歴は消えません",
      actions: [{ label: "すべて消す", destructive: true }],
    })
    if (i !== 0) return
    try {
      await clearBook()
      setError("")
      setBack(0)
      await refresh()
    } catch (e: any) {
      await G.Dialog.alert({ title: "消せませんでした", message: String(e?.message ?? e) })
    }
  }

  const month = book ? monthOf(book, now, budget, back) : null
  // 読み込んだ全部の期間から、額の多い順に
  const unknown = useMemo(() => {
    const lost = new Map<string, number>()
    for (const p of book?.pays ?? []) if (isUnknown(book!, p)) lost.set(chainOf(p.shop), (lost.get(chainOf(p.shop)) ?? 0) + p.yen)
    return [...lost].sort((a, b) => b[1] - a[1])
  }, [book])
  // 1 つ選ぶと次の店が出る。閉じたらそこまで
  const sortAll = async () => {
    const list = [...CATS, SKIP, "飛ばす"]
    try {
      for (let k = 0; k < unknown.length; k++) {
        const [shop, sum] = unknown[k]
        const i = await G.Dialog.actionSheet({
          title: `${shop}　${yen(sum)}`,
          message: `${k + 1} / ${unknown.length}　閉じると、ここまでを残してやめます`,
          actions: list.map((label) => ({ label })),
        })
        if (typeof i !== "number" || !list[i]) break
        if (i < list.length - 1) await setRule(shop, list[i])
      }
    } catch (e: any) {
      await G.Dialog.alert({ title: "保存できませんでした", message: String(e?.message ?? e) })
    }
    await refresh()
  }
  const pays = book && month ? month.pays.filter((p) => !cat || catOf(book, p) === cat) : []
  const skipped = book && month ? month.pays.some((p) => catOf(book, p) === SKIP) : false
  const d = month ? new Date(month.start) : new Date(now)
  const older = !!book?.pays.length && book.pays[book.pays.length - 1].at < +d
  return (
    <NavigationStack>
      <List navigationTitle="家計簿">
        <Section footer={<Text>{HOW_TO}</Text>}>
          <Button title="完了" action={onDone} />
          <Button title={busy ? "読み込んでいます…" : "PayPay の履歴を読み込む"} action={load} />
          <Button title={`1 か月の予算：${yen(budget)}（タップで変更）`} action={askBudget} />
          {error ? <Text foregroundStyle="red">{error}</Text> : null}
        </Section>
        {unknown.length ? (
          <Section header={<Text>{`分からなかった店（${unknown.length}）`}</Text>} footer={<Text>タップして分類を選ぶと、次からは自動で分かれます。今は「その他」に入っています。1 年分を読み込んで分けておくと、あとはほとんど自動になります。</Text>}>
            {unknown.length > 1 ? <Button title="続けて分ける" action={sortAll} /> : null}
            {unknown.slice(0, 20).map(([shop, sum]) => <Button key={`shop-${shop}`} title={`${shop}　${yen(sum)}`} action={() => choose(shop)} />)}
            {unknown.length > 20 ? <Text font="footnote">{`ほかに ${unknown.length - 20} 店`}</Text> : null}
          </Section>
        ) : null}
        {month && book?.pays.length ? (
          <Section header={<Text>{`${d.getFullYear()} 年 ${d.getMonth() + 1} 月`}</Text>}>
            <Button title={`${cat ? "" : "● "}すべて　${yen(month.spent)}`} action={() => setCat("")} />
            {CATS.map((c, i) => <Button key={`sum-${c}`} title={`${cat === c ? "● " : ""}${c}　${yen(month.sums[i])}`} action={() => setCat(c)} />)}
            {skipped ? <Button title={`${cat === SKIP ? "● " : ""}${SKIP}`} action={() => setCat(SKIP)} /> : null}
            {older ? <Button title="前の月を見る" action={() => setBack(back + 1)} /> : null}
            {back ? <Button title="次の月を見る" action={() => setBack(back - 1)} /> : null}
          </Section>
        ) : null}
        {month && book?.pays.length ? (
          <Section footer={skipped ? <Text>{`人への送金は、はじめは「${SKIP}」に入ります。割り勘などで数えたいときは、タップして分類を選んでください。`}</Text> : null} header={<Text>{`${cat || "すべて"}の支払い（${pays.length} 件・タップで分類を変更）`}</Text>}>
            {pays.length ? null : <Text foregroundStyle="gray">この月の支払いはありません</Text>}
            {pays.slice(0, LIST_MAX).map((p) => (
              <Button key={p.id} buttonStyle="plain" action={() => choose(p.shop)}>
                <HStack spacing={10} contentShape="rect">
                  <Text font="footnote" foregroundStyle="gray">{`${new Date(p.at).getMonth() + 1}/${new Date(p.at).getDate()}`}</Text>
                  <Text lineLimit={1}>{p.shop}</Text>
                  <Spacer />
                  <Text>{yen(p.yen)}</Text>
                </HStack>
              </Button>
            ))}
            {pays.length > LIST_MAX ? <Text font="footnote">{`新しい ${LIST_MAX} 件だけ出しています`}</Text> : null}
          </Section>
        ) : null}
        {book?.readAt || error ? (
          <Section footer={<Text>記録は、この iPhone の中だけにあります。設定のバックアップには入りません。</Text>}>
            <Button title="記録をすべて消す" role="destructive" action={clear} />
          </Section>
        ) : null}
      </List>
    </NavigationStack>
  )
}

// ---- コマンド ----
// 真ん中を長押しすると、ダイヤルの外の輪が指でなぞる道に変わる。
// 奥へ引き、輪に沿って上か下へ曲げると、どの分類からでも予定や天気が開く

const GATES = [1, -1].map((way) => ({
  joints: joints(way), arm: armArt(way), up: trackArt(-1, way), down: trackArt(1, way), trunk: trunkArt(way), waves: waves(way), lance: lanceArt(way),
}))
const KNOB = knobArt()
const LAP = markRing(26)
const MONO = "Menlo"
const DARK = "rgb(5, 7, 12)"
const SLACK = 16 // 真ん中のどこを押しても、引き始めるまではつまみを動かさない
const QUIET_TURN = 40 // コマンドの間に、ダイヤルの飾りが回る角度

// 指の動きは速いので、ここだけを描き直す。Main からは pad.current を通して伝える
type PadState = {
  stage: number // 0 なし / 1 ためている / 2 なぞる / 3 完成 / 4 広がりながら消える
  hits: NodeName[]; tip: Spot | null
  fly: number // 「今日」の記号が、ダイヤルのどの角度にあるか
}
const PAD_OFF = { stage: 0, hits: ["hub"] as NodeName[], tip: null as Spot | null }

function markRing(r: number): Art {
  return { size: r * 2 + 6, line: [{ t: "C", cx: r + 3, cy: r + 3, r }], dot: [] }
}

// 幅を決めて、左か右に寄せた 1 行の文字
function Line({ text, size, color, width, right = false, bold = false }: {
  text: string; size: number; color: string; width: number; right?: boolean; bold?: boolean
}) {
  return (
    <HStack spacing={0} frame={{ width, height: size * 1.5 }}>
      {right ? <Spacer /> : null}
      <Text font={{ name: bold ? `${MONO}-Bold` : `${MONO}-Regular`, size }} lineLimit={1} foregroundStyle={color}>{text}</Text>
      {right ? null : <Spacer />}
    </HStack>
  )
}

function Bar({ x, y, w, h, color }: { x: number; y: number; w: number; h: number; color: string }) {
  return (
    <ZStack frame={{ width: w, height: h }} offset={{ x, y }}>
      <Rectangle fill={color} frame={{ width: w, height: h }} />
    </ZStack>
  )
}

// 銀の板
function Plates({ cmds, size }: { cmds: Cmd[]; size: number }) {
  return <PathShape path={pathOf(cmds)} fill={C.shine} frame={{ width: size, height: size }} />
}

// 枝の 1 区間。shown のとき、根元から先へ伸びる。消えるときは、先の枝から順に縮む
function BranchView({ branch: b, shown, back }: { branch: Branch; shown: boolean; back: number }) {
  const f = { width: b.art.size, height: b.art.size }
  const wait = shown ? b.delay : back
  return (
    <ZStack frame={f} offset={{ x: b.x, y: b.y }}>
      {/* 縮みきった線が、点として残らないように消す */}
      <ZStack frame={f} opacity={shown ? 1 : 0} animation={spring(b.grows ? 0.04 : shown ? b.long : 0.08, 0, shown, shown || !b.grows ? wait : wait + 0.08)}>
        <ZStack frame={f} scaleEffect={shown || !b.grows ? 1 : 0.02} animation={spring(shown ? b.long * 1.3 : 0.12, 0, shown, wait)}>
          <Lines art={b.art} color={b.alpha === 1 || !b.art.line.length ? C.bright : ink(b.alpha)} width={b.width} />
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// なぞったときに光る線。輪の中心から外へ、弦が弾けるように飛び出して光る
function RayView({ ray, on, delay = 0 }: { ray: Pick<Ray, "art"> & { width?: number }; on: boolean; delay?: number }) {
  const f = { width: GATE, height: GATE }
  return (
    <ZStack
      frame={f}
      scaleEffect={on ? 1 : 0.93}
      opacity={on ? 1 : 0}
      animation={spring(on ? 0.3 : 0.22, on ? 0.5 : 0, on, on ? delay : 0)}
    >
      <Lines art={ray.art} color={C.bright} width={ray.width ?? 1.6} />
    </ZStack>
  )
}

// 関節。出るときに回りながら大きくなり、spin で回る
function JointView({ joint, at, up, spin, delay, dim = 1, wind = 140, long = 0.42 }: {
  joint: Joint; at: Spot; up: boolean; spin: number; delay: number; dim?: number
  wind?: number; long?: number // 出るときに回る角度と、かける時間
}) {
  const f = { width: joint.size, height: joint.size }
  return (
    <ZStack frame={f} offset={at}>
      <ZStack
        frame={f}
        rotationEffect={up ? spin : spin - wind}
        scaleEffect={up ? 1 : 0.2}
        opacity={up ? dim : 0}
        animation={spring(up ? (spin ? 0.42 : long) : 0.24, up ? 0.18 : 0, `${up}${spin}${dim}`, up && !spin && dim === 1 ? delay : 0)}
      >
        <Disc size={joint.back} color={DARK} />
        <Lines art={joint.fine} color={C.bright} width={1} />
        <Plates cmds={joint.plates} size={joint.size} />
      </ZStack>
    </ZStack>
  )
}

const pad2 = (n: number) => String(n).padStart(2, "0")

// 次の予定。short = 短い残り時間、near = 近づき具合（0〜1）、alarm = アラームの有無（alarm.ts の alarmOf。null なら出さない）
type Next = { alarm: string | null; label: string; title: string; left: string; short: string; near: number }
function nextPlan(plans: Plan[] | null, now: number): Next | null {
  if (!plans) return null
  const day = dayPlan(plans, now)
  const b = day.blocks[mainBlock(day.blocks, now)]
  if (!b) {
    const t = day.tomorrow
    return t
      ? { alarm: alarmOf(plans, t, now), label: `TOMORROW ${clock(t.start)}`, title: t.title, left: "", short: "", near: 0 }
      : { alarm: null, label: "TODAY", title: "予定なし", left: "", short: "", near: 0 }
  }
  const during = b.from <= now
  const m = Math.max(0, Math.ceil(((during ? b.to : b.from) - now) / 60000))
  const rest = m < 60 ? `${m}M` : `${Math.floor(m / 60)}H${pad2(m % 60)}`
  return {
    alarm: during ? null : alarmOf(plans, b.plan, now),
    label: during ? "NOW" : `NEXT PLAN ${clock(b.plan.start)}`,
    title: b.plan.title,
    left: `${pad2(Math.floor(m / 60))}:${pad2(m % 60)} ${during ? "のこり" : "後"}`,
    short: during ? "NOW" : rest,
    near: during ? (now - b.from) / Math.max(1, b.to - b.from) : Math.max(0, 1 - m / 720), // 12 時間前から伸び始める
  }
}

// 「予定」の関節から線で引き出す、次の予定とアラームの有無。線の太い所は、予定までの近さ
const NOTE = { width: 178, y: -193, tag: 70 }
const noteArt = (way: number): { line: Art; empty: Art } => {
  const c = GATE / 2, j = spot(UP, TRACK, way), x = (k: number) => c + k * way
  const at = Math.abs(j.x), foot = c + j.y - 33, y = c + NOTE.y, end = x(20 - EDGE), w = NOTE.tag, h = 14
  const seg = (x0: number, y0: number, x1: number, y1: number): Cmd[] => [{ t: "M", x: x0, y: y0 }, { t: "L", x: x1, y: y1 }]
  const dash: Cmd[] = [] // アラームがないときの、点線の枠
  for (let k = 0; k < w; k += 5.4) for (const v of [0.5, h - 0.5]) dash.push(...seg(k, v, Math.min(w, k + 3), v))
  for (let v = 0.5; v < h; v += 5.4) for (const k of [0.5, w - 0.5]) dash.push(...seg(k, v, k, Math.min(h - 0.5, v + 3)))
  return {
    line: {
      size: GATE,
      line: [...seg(x(at + 6), foot, x(at + 14), y), { t: "L", x: end, y }],
      dot: [
        { t: "M", x: end, y: y - 3.4 }, { t: "L", x: end + 3.4, y }, { t: "L", x: end, y: y + 3.4 }, { t: "L", x: end - 3.4, y }, { t: "Z" },
        { t: "C", cx: x(at + 6), cy: foot, r: 2.4 },
      ],
    },
    empty: { size: w, line: dash, dot: [] },
  }
}
const NOTES = { left: noteArt(1), right: noteArt(-1) }

function PlanNote({ next, way, dim }: { next: Next; way: number; dim: number }) {
  const right = way < 0, art = right ? NOTES.right : NOTES.left
  const { width, y, tag } = NOTE, edge = 20 - EDGE, x = (edge + width / 2) * way
  const long = Math.abs(spot(UP, TRACK, way).x) + 14 - edge
  const box = { width: tag, height: 14 }
  return (
    <ZStack frame={{ width: GATE, height: GATE }} opacity={dim} animation={spring(0.2, 0, dim)}>
      <Lines art={art.line} color={ink(0.8)} width={1} />
      {next.near > 0 ? <Bar x={(edge + (long * next.near) / 2) * way} y={y} w={Math.max(1, long * next.near)} h={2.6} color={C.bright} /> : null}
      <ZStack frame={{ width, height: 16 }} offset={{ x, y: y - 36 }}><Line text={next.label} size={9.5} color={ink(0.8)} width={width} right={right} /></ZStack>
      <ZStack frame={{ width, height: 24 }} offset={{ x, y: y - 16 }}><Line text={next.title} size={15} color={C.bright} width={width} right={right} bold /></ZStack>
      <HStack spacing={7} frame={{ width, height: 16 }} offset={{ x, y: y + 14 }}>
        {right ? <Spacer /> : null}
        {next.alarm === null ? null : (
          <ZStack frame={box}>
            {next.alarm ? <Rectangle fill={next.alarm === "済" ? ink(0.7) : C.bright} frame={box} /> : <PathShape path={pathOf(art.empty.line)} stroke={stroke(ink(0.6), 0.8)} frame={box} />}
            <Text font={{ name: `${MONO}-Bold`, size: 8.5 }} lineLimit={1} foregroundStyle={next.alarm ? DARK : ink(0.75)}>{next.alarm ? `ALARM ${next.alarm}` : "NO ALARM"}</Text>
          </ZStack>
        )}
        {next.left ? <Text font={{ name: `${MONO}-Bold`, size: 9 }} lineLimit={1} foregroundStyle={ink(0.85)}>{next.left}</Text> : null}
        {right ? null : <Spacer />}
      </HStack>
    </ZStack>
  )
}

// 端の席の「行く」から線で引き出す、予定の名前と出る時刻。at = その席の位置（ホイールの中心から）。下の席なら下へ引き出す
type Note = { title: string; tag: string; more: string; near: number } // tag = 白い札 / near = 太い線の長さ（0〜1）
function GoNote({ on, way, at, note }: { on: boolean; way: number; at: Spot; note: Note }) {
  const right = way < 0, m = at.y < 0 ? -1 : 1, edge = 20 - EDGE, far = Math.abs(at.x) + 6
  const y = at.y + 55 * m, width = far - edge, x = (edge + width / 2) * way, tag = { width: Math.max(80, 18 + textWidth(note.tag, 8.5)), height: 14 }
  const art = useMemo((): Art => {
    const c = GATE / 2, end = c + edge * way, foot = { x: c + (far - 8) * way, y: c + at.y + 32 * m }
    return {
      size: GATE,
      line: [{ t: "M", ...foot }, { t: "L", x: c + far * way, y: c + y }, { t: "L", x: end, y: c + y }],
      dot: [
        { t: "M", x: end, y: c + y - 3.4 }, { t: "L", x: end + 3.4, y: c + y }, { t: "L", x: end, y: c + y + 3.4 }, { t: "L", x: end - 3.4, y: c + y }, { t: "Z" },
        { t: "C", cx: foot.x, cy: foot.y, r: 2.4 },
      ],
    }
  }, [way, at.x, at.y])
  return (
    <ZStack frame={{ width: GATE, height: GATE }} opacity={on ? 1 : 0} animation={spring(on ? 0.35 : 0.15, 0, on, on ? 0.25 : 0)}>
      <Lines art={art} color={ink(0.8)} width={1} />
      {note.near > 0 ? <Bar x={(edge + (width * note.near) / 2) * way} y={y} w={Math.max(1, width * note.near)} h={2.6} color={C.bright} /> : null}
      <ZStack frame={{ width: width - 8, height: 24 }} offset={{ x: x - 4 * way, y: y - 16 }}><Line text={note.title} size={15} color={C.bright} width={width - 8} right={right} bold /></ZStack>
      <HStack spacing={7} frame={{ width, height: 16 }} offset={{ x, y: y + 14 }}>
        {right ? <Spacer /> : null}
        <ZStack frame={tag}>
          <Rectangle fill={C.bright} frame={tag} />
          <Text font={{ name: `${MONO}-Bold`, size: 8.5 }} lineLimit={1} foregroundStyle={DARK}>{note.tag}</Text>
        </ZStack>
        <Text font={{ name: `${MONO}-Bold`, size: 9 }} lineLimit={1} foregroundStyle={ink(0.85)}>{note.more}</Text>
        {right ? null : <Spacer />}
      </HStack>
    </ZStack>
  )
}

type Route = NonNullable<ReturnType<typeof goNow>>
// 経路のページ。駅を上から順に並べ、乗る線をその間に書く。今の 1 本だけを太い白の帯にする
const ROUTE_R = 300, ROUTE_X = 170 // 駅を並べる弧の半径と、いちばん外側の位置
const ROUTE_KEY: Art = { size: 92, line: [{ t: "M", x: 6, y: 33 }, { t: "L", x: 92, y: 33 }, { t: "L", x: 92, y: 53 }, { t: "L", x: 86, y: 59 }, { t: "L", x: 0, y: 59 }, { t: "L", x: 0, y: 39 }, { t: "Z" }], dot: [] }
const SLEEP_APP = "sleepmeisterlite://" // Sleep Meister Lite
const ROAD_KEY: Art = { size: 58, line: [{ t: "M", x: 4, y: 19 }, { t: "L", x: 58, y: 19 }, { t: "L", x: 58, y: 35 }, { t: "L", x: 54, y: 39 }, { t: "L", x: 0, y: 39 }, { t: "L", x: 0, y: 23 }, { t: "Z" }], dot: [] }
const routeX = (y: number) => Math.sqrt(ROUTE_R ** 2 - y * y) - ROUTE_R + ROUTE_X
function RouteFan({ on, way, go, onMap }: { on: boolean; way: number; go: Route; onMap: (url: string) => void }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 20000)
    return () => clearInterval(t)
  }, [on])
  const right = way < 0, all = go.legs ?? [], c = GATE / 2
  // 着く時刻を過ぎたら、次の 1 本へ。4 本以上あれば、今の 1 本の前後だけを出す
  const next = all.findIndex((l) => l.arr > now)
  const from = Math.max(0, Math.min((next < 0 ? all.length : next) - 1, all.length - 3))
  const legs = all.slice(from, from + 3)
  // 駅までと、駅から。乗るものを全部出しているときの端にだけ付ける
  const first = from === 0 ? go.first : undefined, last = from + legs.length === all.length ? go.last : undefined, step = 50
  const tall = Math.min(100, (first || last ? 270 : 300) / legs.length), gap = Math.min(46, 92 / Math.max(1, legs.length - 1))
  const total = legs.length * tall + (legs.length - 1) * gap + (first ? step : 0) + (last ? step : 0), head = -total / 2 + 12, top = head + (first ? step : 0)
  const rows = legs.map((leg, i) => ({ leg, i, a: top + i * (tall + gap), b: top + i * (tall + gap) + tall }))
  const ring = (y: number, r: number): Cmd => ({ t: "C", cx: c + routeX(y) * way, cy: c + y, r })
  // 弧に沿った点。y = 高さ / d = 弧から外側へ離す量
  const off = (y: number, d: number): Spot => ({ x: c + (routeX(y) + (d * Math.sqrt(ROUTE_R ** 2 - y * y)) / ROUTE_R) * way, y: c + y + (d * y) / ROUTE_R })
  // 乗る区間の帯。h = 太さの半分 / cut = 落とす角の大きさ
  const band = (a: number, b: number, h: number, cut: number): Cmd[] => {
    const n = 12, pts: Spot[] = []
    for (let k = 0; k <= n; k++) pts.push(off(a + ((b - cut - a) * k) / n, -h))
    pts.push(off(b, -h + cut))
    for (let k = 0; k <= n; k++) pts.push(off(b - ((b - a - cut) * k) / n, h))
    pts.push(off(a, h - cut))
    return pts.map((q, k): Cmd => ({ t: k ? "L" : "M", ...q })).concat({ t: "Z" })
  }
  // 帯の切れ目。降りる駅の手前に入れる
  const slit = (y: number, h: number): Cmd[] => [off(y - 1.3, -h), off(y - 1.3, h), off(y + 1.3, h), off(y + 1.3, -h)].map((q, k): Cmd => ({ t: k ? "L" : "M", ...q })).concat({ t: "Z" })
  // 帯の外に添える細い線
  const along = (a: number, b: number, d: number): Cmd[] => Array.from({ length: 13 }, (_, k) => ({ t: k ? "L" : "M", ...off(a + ((b - a) * k) / 12, d) } as Cmd))
  // 文字は駅の印の外側。画面の端まで
  const text = (key: string, y: number, body: string, size: number, color: string, bold = false, x = routeX(y) + 19) => {
    const width = 393 - EDGE - 14 - x
    return <ZStack key={key} frame={{ width, height: size + 8 }} offset={{ x: (x + width / 2) * way, y }}><Line text={body} size={size} color={color} width={width} right={right} bold={bold} /></ZStack>
  }
  const headX = Math.max(96, routeX(head)), headY = head - 74, footY = head + total + 58
  const gem = (y: number): Cmd[] => [[0, -5], [5, 0], [0, 5], [-5, 0]].map(([x, dy], k): Cmd => ({ t: k ? "L" : "M", x: c + routeX(y) * way + x, y: c + y + dy })).concat({ t: "Z" })
  // s = 出る所か着く所 / y = その行 / a = 点線の上の端
  const tip = (key: string, s: NonNullable<Route["first"]>, y: number, a: number) => (
    <ZStack key={key} frame={{ width: GATE, height: GATE }}>
      <Lines art={{ size: GATE, line: [], dot: Array.from({ length: 4 }, (_, k) => ring(a + 14 + ((step - 28) * k) / 3, 1)) }} color={ink(0.6)} width={1} />
      <Lines art={{ size: GATE, line: gem(y), dot: [] }} color={ink(0.85)} width={1.2} />
      {text("name", y, `${clock(s.at)}  ${s.name}`, 12, ink(0.85), true)}
      {text("how", a + step / 2, s.how, 9, ink(0.7))}
      {s.way ? (
        <ZStack frame={{ width: 66, height: 34 }} offset={{ x: (routeX(a + step / 2) + 58 + textWidth(s.how, 9)) * way, y: a + step / 2 }}>
          <Button buttonStyle="plain" action={() => onMap(next < 0 ? s.way!.replace(/saddr=[^&]*&/, "") : s.way!)}>
            <ZStack frame={{ width: 66, height: 34 }} contentShape="rect">
              <Rectangle fill="rgba(0, 0, 0, 0.01)" frame={{ width: 66, height: 34 }} />
              <Lines art={ROAD_KEY} color={ink(0.75)} width={1} />
              <Text font={{ name: `${MONO}-Bold`, size: 8.5 }} lineLimit={1} foregroundStyle={C.bright}>道を見る</Text>
            </ZStack>
          </Button>
        </ZStack>
      ) : null}
    </ZStack>
  )
  return (
    <ZStack frame={{ width: GATE, height: GATE }} opacity={on ? 1 : 0} animation={spring(on ? 0.35 : 0.15, 0, on, on ? 0.2 : 0)}>
      {text("title", headY, go.title, 18, C.bright, true, headX)}
      {text("sub", headY + 23, `${clock(go.leave)} に出る   ${clock(go.start)} ${go.free ? "着" : "から"}`, 10, ink(0.85), true, headX)}
      {first ? tip("first", first, head, head) : null}
      {last ? tip("last", last, head + total, head + total - step) : null}
      {rows.map(({ leg, i, a, b }) => {
        const lit = i + from === next, dim = lit ? 1 : leg.arr <= now ? 0.4 : 0.65, last = i === legs.length - 1, mid = (a + b) / 2, side = Math.max(routeX(mid - 9), routeX(mid + 9)) + 25
        const color = lit ? C.bright : ink(dim)
        return (
          <ZStack key={`leg-${i}`} frame={{ width: GATE, height: GATE }}>
            {lit ? <Lines art={{ size: GATE, line: [], dot: band(a - 9, b + 9, 7, 6) }} color={C.bright} width={1} glow /> : null}
            {lit ? null : <Lines art={{ size: GATE, line: [], dot: band(a - 8, b + 8, 5, 4) }} color={ink(leg.arr <= now ? 0.1 : 0.2)} width={1} />}
            {lit ? null : <Lines art={{ size: GATE, line: band(a - 8, b + 8, 5, 4), dot: [] }} color={ink(dim * 0.75)} width={1} />}
            {lit ? <Lines art={{ size: GATE, line: along(a + 12, b - 12, 11.5), dot: [] }} color={ink(0.75)} width={1} /> : null}
            {lit ? <Lines art={{ size: GATE, line: [], dot: [0, 1, 2, 3].flatMap((k) => slit(b - 30 + k * 5.2, 7)) }} color={DARK} width={1} /> : null}
            {last ? null : <Lines art={{ size: GATE, line: [], dot: Array.from({ length: 4 }, (_, k) => ring(b + 14 + ((gap - 28) * k) / 3, 1)) }} color={ink(0.6)} width={1} />}
            <Lines art={{ size: GATE, line: lit ? [] : [ring(a, 2.6), ring(b, 2.6)], dot: lit ? [ring(a, 3), ring(b, 3)] : [] }} color={lit ? DARK : color} width={1.2} />
            {text("from", a, `${clock(leg.dep)}  ${leg.from}`, 12, color, true)}
            {text("line", mid - 9, leg.line, lit ? 14 : 12, color, true, side)}
            {text("track", mid + 9, [leg.track, leg.bound].filter(Boolean).join("  "), 9.5, ink(lit ? 0.85 : dim), false, side)}
            {text("to", b, `${clock(leg.arr)}  ${leg.to}`, 12, color, true)}
            {last ? null : text("walk", b + gap / 2, leg.to === legs[i + 1].from ? "乗り換え" : "歩いて乗り換え", 8.5, ink(0.6))}
          </ZStack>
        )
      })}
      {[["マップで見る", next < 0 ? go.here ?? go.map : go.map], // 最後の駅に着いたあとは、今いる場所から
         ["ヤフーで見る", go.url]].map(([label, url], k) => url ? (
        // 位置をずらす枠と押す所を分ける。同じ所に付けると、押せる範囲だけが元の位置に残る
        <ZStack key={`open-${k}`} frame={{ width: 92, height: 36 }} offset={{ x: (393 - EDGE - 14 - 46 - (1 - (right ? 1 - k : k)) * 100) * way, y: footY }}>
          <Button buttonStyle="plain" action={() => onMap(url)}>
            <ZStack frame={{ width: 92, height: 36 }} contentShape="rect">
              <Rectangle fill="rgba(0, 0, 0, 0.01)" frame={{ width: 92, height: 36 }} />
              <Lines art={ROUTE_KEY} color={ink(0.8)} width={1} />
              <Text font={{ name: `${MONO}-Bold`, size: 10 }} lineLimit={1} foregroundStyle={C.bright}>{label}</Text>
            </ZStack>
          </Button>
        </ZStack>
      ) : null)}
    </ZStack>
  )
}

// 秒まで進む時計。ここだけを 1 秒ごとに描き直す
function Seconds({ on, right }: { on: boolean; right: boolean }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setNow(Date.now()), 1000 - (Date.now() % 1000))
    return () => clearTimeout(t)
  }, [on, now])
  useEffect(() => { if (on) setNow(Date.now()) }, [on])
  const s = new Date(now)
  return <Line text={`${s.getHours()}:${pad2(s.getMinutes())}:${pad2(s.getSeconds())}`} size={9} color={ink(0.8)} width={60} right={right} />
}

function CommandPad({ side, list, pad }: {
  side: Side; list: Command[]
  pad: { current: (next: Partial<PadState>) => void }
}) {
  const [state, setState] = useState({ ...PAD_OFF, fly: 0 })
  const kept = useRef({ ...PAD_OFF, fly: 0 } as PadState)
  pad.current = (next) => {
    kept.current = { ...kept.current, ...next }
    setState(kept.current)
  }
  // 部品がとても多く、見えないまま置いておくだけで、分類を切り替えるたびに引っかかる。
  // 真ん中を押している間だけ置き、使い終わってしばらくしたら片付ける
  const [placedAll, setPlacedAll] = useState(false)
  const { stage, hits, tip, fly } = state as PadState
  const wanted = stage > 0
  useEffect(() => {
    if (wanted) return setPlacedAll(true)
    if (!placedAll) return
    const t = setTimeout(() => setPlacedAll(false), 3000)
    return () => clearTimeout(t)
  }, [wanted, placedAll])

  const way = side === "right" ? -1 : 1
  const up = stage === 2 || stage === 3, done = stage === 3, gone = stage === 4
  const gate = GATES[way > 0 ? 0 : 1]
  const f = { width: GATE, height: GATE }
  const canPlan = list.some((c) => c.id === "plan"), canPay = list.some((c) => c.id === "pay")

  // 出すときの電池・予定・気温。前に読めていれば、長押しの間に予定を読み直しておく
  const [plans, setPlans] = useState(null as Plan[] | null)
  const [synced, setSynced] = useState(0)
  useEffect(() => {
    if (!wanted) return
    let stale = false
    setPlans(lastPlans())
    if (canPlan && planReadable()) {
      loadPlans().then((next) => { if (!stale) setPlans(next) }).catch(() => {})
      syncAlarms().then(() => { if (!stale) setSynced((n: number) => n + 1) }).catch(() => {})
    }
    return () => { stale = true }
  }, [wanted])
  const facts = useMemo(
    () => {
      const now = new Date()
      return { level: batteryLevel(), temp: tempNow(), next: nextPlan(plans, +now), day: (now.getHours() + now.getMinutes() / 60) / 24 }
    },
    [wanted, plans, synced],
  )

  // つまみは道から外れない。奥まで引くと曲がり、そこからは輪に沿って動く
  const bent = hits.includes("bend")
  const end = done ? (hits.includes("top") ? -1 : hits.includes("far") ? 2 : hits.length > 2 && hits[2] === "hub" ? 3 : 1) : 0 // 2 は奥へ突き抜けた、3 は真ん中へ戻した
  const straight = canPay && bent && !end && !!tip && isStraight(tip, way)
  const past = end === 2 ? 1 : straight ? Math.min(1, ((tip!.x * way) - TRACK - 10) / (THROUGH - TRACK - 10)) : 0 // どこまで突き抜けたか
  const back = !end && bent && !!tip && isBack(tip, way) // 真ん中へ戻す途中
  const across = end === 3 ? 0 : bent && !back ? TRACK : Math.max(0, Math.min(TRACK, ((tip?.x ?? 0) * way - SLACK) * (TRACK / (TRACK - SLACK))))
  const finger = tip ? (Math.atan2(tip.y, Math.max(1, tip.x * way)) * 180) / Math.PI : 0
  const turned = past || back || end === 3 ? 0 : end ? (end < 0 ? UP : DOWN) : bent ? Math.max(canPlan ? UP : 0, Math.min(DOWN, finger)) : 0
  const aim = end || (past ? 2 : 0) || (turned < -9 ? -1 : turned > 9 ? 1 : 0) // 向かっている方。2 は奥
  const amount = Math.round((bent && !back ? turned / (turned < 0 ? UP : DOWN) : across / TRACK) * 100)
  const knob = past ? { x: (end ? LANCE : tip!.x * way) * way, y: 0 } : bent && !back && end !== 3 ? spot(turned, TRACK, way) : { x: across * way, y: 0 }
  const click = spring(0.14, 0, `${hits.length}${done}`) // 曲がる所と行き先では、かちっとはまる
  const armLit = gate.arm.pieces.filter((p) => across >= p.at).length
  const upLit = gate.up.filter((p) => -turned >= p.at).length
  const downLit = gate.down.filter((p) => turned >= p.at).length

  const fade = (delay: number) => spring(up ? 0.22 : 0.15, 0, up, up ? delay : 0)
  // 輪の外へ伸びる名前。角度 a の向きに傾け、r の所に置く。down = 下の行
  const tag = (key: string, a: number, r: number, down: number, body: any) => {
    const p = spot(a, r, way), t = (a * way * Math.PI) / 180, d = down
    return placed(key, { x: p.x - Math.sin(t) * d, y: p.y + Math.cos(t) * d }, 110, 18, a * way, body)
  }

  const spread = up ? OPENS.filter((x) => across >= x).length : 0 // 扇が何段まで開いたか

  // 長押しの間に、真ん中から奥へ伸びる幹。なぞり始めると、腕に変わる
  const trunk = useMemo(() => (
    <ZStack frame={f} opacity={up ? 0 : 1} animation={spring(up ? 0.2 : 0.01, 0, up, up ? 0.06 : 0)}>
      <BranchView branch={gate.trunk} shown={wanted && !gone} back={0} />
    </ZStack>
  ), [wanted, gone, up, side, themeName])

  // 枝。幹の先から分かれて、関節と文字まで広がる
  const tree = useMemo(() => treeArt(way, canPlan), [side, canPlan])
  // 扇の上半分と下半分。向かっていない側は薄くする
  const halves = useMemo(() => [-1, 1].map((m) => ({
    m, body: tree.list.filter((b) => b.half === m).map((b, i) => <BranchView key={`branch-${i}`} branch={b} shown={up && spread >= b.level} back={0} />),
  })), [up, spread, tree, themeName])
  const branches = useMemo(() => (
    <ZStack frame={f} opacity={up ? 1 : 0} animation={spring(up ? 0.01 : 0.14, 0, up)}>
      {halves.map((h) => (
        <ZStack key={`half-${h.m}`} frame={f} opacity={aim && aim !== h.m ? 0.28 : 1} rotationEffect={end === 2 ? h.m * 9 * way : 0} animation={spring(0.24, 0, `${aim}${end}`)}>{h.body}</ZStack>
      ))}
    </ZStack>
  ), [up, halves, aim, end])
  // 扇の下地と、電池・一日の目盛り。輪の側から外へ広がる
  const scene = useMemo(() => {
    const gauges = [!facts.next || !canPlan ? null : arcGauge(-1, facts.next.near, way), arcGauge(1, facts.day, way)]
    return (
      <ZStack frame={f}>
        {sceneArt(way).map((art, i) => {
          const shown = spread > i
          return (
            <ZStack key={`scene-${i}`} frame={f} scaleEffect={shown ? 1 : 0.88} opacity={shown ? 1 : 0} animation={spring(shown ? 0.36 : 0.16, shown ? 0.2 : 0, shown)}>
              {[-1, 1].map((m, k) => canPlan || m > 0 ? (
                <ZStack key={`slab-${m}`} frame={f} opacity={!aim ? 0.6 : aim === m ? 1 : 0.2} rotationEffect={end === 2 ? m * 9 * way : 0} animation={spring(0.26, 0, `${aim}${end}`)}>
                  <PathShape path={pathOf(art.soft[k].dot)} fill={ink(0.26)} frame={f} />
                  <PathShape path={pathOf(art.heavy[k].dot)} fill={C.shine} frame={f} opacity={0.88} />
                </ZStack>
              ) : null)}
              <Lines art={art.line} color={ink(0.34)} width={0.8} />
              {i === 0 ? gauges.map((g, k) => g ? (
                <ZStack key={`gauge-${k}`} frame={f} opacity={aim && aim !== (k ? 1 : -1) ? 0.3 : 1} animation={spring(0.24, 0, aim)}>
                  <PathShape path={pathOf(g.rest.dot)} fill={ink(0.2)} frame={f} />
                  <PathShape path={pathOf(g.lit.dot)} fill={ink(0.8)} frame={f} />
                </ZStack>
              ) : null) : null}
            </ZStack>
          )
        })}
      </ZStack>
    )
  }, [spread, side, canPlan, facts, aim, end, themeName])

  // なぞりに合わせて光るもの。光る本数が変わったときだけ描き直す
  const wave = up ? gate.waves.filter((w) => across >= w.at).length : 0
  const passed = up ? tree.rays.filter((ray) => turned * ray.half >= ray.at).length : 0
  const glow = useMemo(() => (
    <ZStack frame={f}>
      {gate.waves.map((w, i) => (
        <ZStack key={`wave-${i}`} frame={f} opacity={(aim && aim !== w.half) || (!canPlan && w.half < 0) ? 0 : 0.7} animation={spring(0.24, 0, aim)}>
          <RayView ray={w} on={i < wave} />
        </ZStack>
      ))}
      {tree.rays.map((ray, i) => <RayView key={`ray-${i}`} ray={ray} on={up && turned * ray.half >= ray.at} delay={end ? Math.max(0, ray.at - 30) * 0.006 : 0} />)}
      {/* 届いたとき、針が外へ突き出す */}
      {tree.needles.map((ray, i) => (
        <ZStack
          key={`needle-${i}`}
          frame={f}
          scaleEffect={end === ray.half ? 1.16 : 1}
          opacity={end === ray.half ? 1 : 0}
          animation={spring(0.3, 0.35, end === ray.half)}
        >
          <Lines art={ray.art} color={C.bright} width={2} />
        </ZStack>
      ))}
    </ZStack>
  ), [up, side, canPlan, tree, wave, passed, aim, end, themeName])

  // 腕と、輪に沿った板。骨組みの上に、なぞった分だけ銀の板がはまる
  const track = useMemo(() => {
    const lit = (key: string, p: Piece, on: boolean, body?: any) => (
      <ZStack key={key} frame={{ width: p.art.size, height: p.art.size }} offset={{ x: p.x, y: p.y }}>
        <ZStack
          frame={{ width: p.art.size, height: p.art.size }}
          scaleEffect={on ? 1 : 1.35}
          opacity={on ? 1 : 0}
          animation={spring(0.16, 0.2, on)}
        >
          {p.art.dot.length ? <Plates cmds={p.art.dot} size={p.art.size} /> : <Lines art={p.art} color={C.bright} width={1.8} />}
          {body}
        </ZStack>
      </ZStack>
    )
    const word = (color: string) => <Text font={{ name: `${MONO}-Bold`, size: 6 }} foregroundStyle={color}>COMMAND</Text>
    const tagAt = gate.arm.pieces[0].x
    return (
      <ZStack frame={f} opacity={up ? 1 : 0} animation={fade(0.1)}>
        <ZStack frame={{ width: 200, height: 200 }} offset={{ x: ((ARM.from + ARM.to) / 2) * way, y: 0 }}>
          <Lines art={gate.arm.frame} color={ink(0.6)} width={0.9} />
        </ZStack>
        <ZStack frame={{ width: 60, height: 12 }} offset={{ x: tagAt, y: 0 }}>{word(ink(0.75))}</ZStack>
        {canPlan ? gate.up.map((p, i) => (
          <ZStack key={`frame-${i}`} frame={{ width: p.art.size, height: p.art.size }} offset={{ x: p.x, y: p.y }}>
            <PathShape path={pathOf(p.art.dot)} fill={DARK} frame={{ width: p.art.size, height: p.art.size }} />
            <PathShape path={pathOf(p.art.dot)} stroke={stroke(ink(0.6), 0.9)} frame={{ width: p.art.size, height: p.art.size }} />
          </ZStack>
        )) : null}
        {gate.arm.pieces.map((p, i) => lit(`arm-${i}`, p, i < armLit, i ? null : word(DARK)))}
        {canPlan ? gate.up.map((p, i) => lit(`up-${i}`, p, i < upLit)) : null}
        {gate.down.map((p, i) => lit(`down-${i}`, p, i < downLit))}
      </ZStack>
    )
  }, [up, side, canPlan, armLit, upLit, downLit, themeName])

  // 真ん中の輪と曲がる所は、指に合わせて歯車のように回る（少しずつ、段で動かす）
  const turnHub = Math.round((across / TRACK) * 9) * 10 + Math.round(turned / 7) * 10 + Math.round(past * 6) * 10
  // 関節と、そこへ飛んでくる記号
  const nodes = useMemo(() => {
    const j = gate.joints
    const cell = facts.level === null ? null : cellPlate(facts.level, way)
    const start = spot(fly, RING, way)
    const glyph = (key: string, symbol: string, to: Spot, size: number, dim: number) => (
      <ZStack
        key={key}
        frame={{ width: 40, height: 40 }}
        offset={up || gone ? to : start}
        opacity={up ? dim : 0}
        animation={spring(up ? 0.45 : 0.28, up ? 0.12 : 0, `${up}${dim}`)}
      >
        <ZStack frame={{ width: 40, height: 40 }} scaleEffect={up ? size : 1} animation={spring(0.45, 0.12, up)}>
          <Glyph symbol={symbol} on={up} />
        </ZStack>
      </ZStack>
    )
    return (
      <ZStack frame={f}>
        <JointView joint={j.hub} at={{ x: 0, y: 0 }} up={up} spin={turnHub * way} delay={0} />
        <JointView joint={j.bend} at={spot(0, TRACK, way)} up={up} spin={bent ? 45 - (Math.round(turned / 7) - Math.round(past * 6)) * 10 * way : 0} delay={0} />
        {canPlan ? <JointView joint={j.plan} at={spot(UP, TRACK, way)} up={up} spin={end < 0 ? 60 * way : 0} delay={0.24} dim={aim > 0 ? 0.4 : 1} /> : null}
        <JointView joint={j.weather} at={spot(DOWN, TRACK, way)} up={up} spin={end === 1 ? 60 * way : 0} delay={0.24} dim={aim && aim !== 1 ? 0.4 : 1} />
        {/* 電池。線が届くと大きく回りながら開き、そのあとは指に合わせて逆向きに回る */}
        <JointView joint={j.cell} at={{ x: CELL_AT.x * way, y: CELL_AT.y }} up={up} spin={-turnHub * way} delay={0.4} dim={aim > 0 ? 0.4 : 1} wind={400} long={0.9} />
        {cell ? (
          <ZStack frame={{ width: cell.size, height: cell.size }} offset={{ x: CELL_AT.x * way, y: CELL_AT.y }} opacity={up ? (aim > 0 ? 0.4 : 1) : 0} animation={spring(up ? 0.22 : 0.14, 0, `${up}${aim > 0}`, up && !turnHub ? 0.8 : 0)}>
            <Plates cmds={cell.dot} size={cell.size} />
          </ZStack>
        ) : null}
        {canPlan ? glyph("fly-plan", "calendar", spot(UP, TRACK, way), 0.82, aim > 0 ? 0.4 : 1) : null}
        {glyph("fly-weather", "cloud.sun.fill", spot(DOWN, TRACK, way), 0.72, aim && aim !== 1 ? 0.4 : 1)}
      </ZStack>
    )
  }, [up, gone, side, canPlan, bent, turnHub, end, aim, fly, facts, themeName])

  // 奥へ突き抜ける槍と、その先の関節。扇が 2 段まで開いたら出す
  const lanceUp = up && spread >= 2
  const lanceLit = gate.lance.pieces.filter((p) => past >= p.at).length
  const lanceDim = aim && aim !== 2 ? 0.3 : 1
  const lance = useMemo(() => canPay ? (
    <ZStack frame={f}>
      <ZStack frame={f} opacity={lanceUp ? lanceDim : 0} animation={spring(0.24, 0, `${lanceUp}${lanceDim}`)}>
        <Lines art={gate.lance.line} color={ink(0.5)} width={0.8} />
        {gate.lance.pieces.map((p, i) => {
          const g = { width: p.art.size, height: p.art.size }
          return (
            <ZStack key={`lance-${i}`} frame={g} offset={{ x: p.x, y: 0 }}>
              <PathShape path={pathOf(p.art.dot)} fill={DARK} frame={g} />
              <PathShape path={pathOf(p.art.dot)} stroke={stroke(ink(0.6), 0.9)} frame={g} />
              <ZStack frame={g} scaleEffect={i < lanceLit ? 1 : 1.35} opacity={i < lanceLit ? 1 : 0} animation={spring(0.16, 0.2, i < lanceLit)}>
                <Plates cmds={p.art.dot} size={p.art.size} />
              </ZStack>
            </ZStack>
          )
        })}
        <ZStack frame={{ width: 70, height: 14 }} offset={{ x: LANCE * way, y: 33 }}>
          <Text font={{ name: `${MONO}-Bold`, size: 9 }} lineLimit={1} foregroundStyle={C.bright}>PayPay</Text>
        </ZStack>
      </ZStack>
      <JointView joint={gate.joints.weather} at={{ x: LANCE * way, y: 0 }} up={lanceUp} spin={Math.round(past * 6) * 15 * way} delay={0.08} dim={lanceDim} />
      <ZStack frame={{ width: 40, height: 40 }} offset={{ x: LANCE * way, y: 0 }}>
        <ZStack frame={{ width: 40, height: 40 }} scaleEffect={lanceUp ? 0.62 : 0.2} opacity={lanceUp ? lanceDim : 0} animation={spring(0.3, 0.1, `${lanceUp}${lanceDim}`)}>
          <Glyph symbol="yensign.circle.fill" on={lanceUp} />
        </ZStack>
      </ZStack>
    </ZStack>
  ) : null, [canPay, lanceUp, lanceLit, lanceDim, Math.round(past * 6), side, themeName])

  // 文字。扇の線と同じ向きに置く
  const words = useMemo(() => {
    const { next, temp, level } = facts
    const nearSide = way < 0 // 寄せる向き。文字はホイールのある側にそろえる
    const names = (c: Command) => {
      const plan = c.id === "plan", a = plan ? UP : DOWN, m = plan ? 1 : -1
      const note = plan ? next?.short : temp
      return (
        <ZStack key={`to-${c.id}`} frame={f} opacity={aim && aim !== (plan ? -1 : 1) ? 0.32 : 1} animation={spring(0.2, 0, aim)}>
          {tag(`en-${c.id}`, a, 247, m * (plan ? 13 : 28), <Line text={plan ? "PLAN" : "WEATHER"} size={13} color={C.bright} width={110} right={nearSide} bold />)}
          {tag(`ja-${c.id}`, a, 247, m * (plan ? 28 : 13), <Line text={`${c.name}${note ? ` ${note}` : ""}`} size={10} color={ink(0.8)} width={110} right={nearSide} />)}
        </ZStack>
      )
    }
    const code = `00-${bent ? "01" : "__"}-${done ? (end < 0 ? "02" : end === 1 ? "03" : end === 2 ? "04" : "05") : "__"}`
    const x = (TRACK + 27 + 60) * way
    return (
      <ZStack frame={f} opacity={up ? 1 : 0} animation={fade(0.5)}>
        {list.filter((c) => c.id === "plan" || c.id === "weather").map(names)}
        {level === null ? null : (
          <ZStack frame={{ width: 50, height: 16 }} offset={{ x: CELL_AT.x * way, y: CELL_AT.y + 33 }}>
            <Text font={{ name: `${MONO}-Bold`, size: 9 }} foregroundStyle={C.bright}>{`${Math.round(level * 100)}%`}</Text>
          </ZStack>
        )}
        <ZStack frame={{ width: 120, height: 18 }} offset={{ x, y: canPay ? -21 : -7 }}>
          <Line text={done ? "ACCESS GRANTED" : "COMMAND INPUT"} size={11} color={C.bright} width={120} right={nearSide} bold />
        </ZStack>
        <ZStack frame={{ width: 120, height: 16 }} offset={{ x, y: canPay ? 22 : 8 }}>
          <HStack spacing={0} frame={{ width: 120, height: 16 }}>
            {nearSide ? <Line text={code} size={9} color={ink(0.6)} width={60} right /> : <Seconds on={up} right={false} />}
            {nearSide ? <Seconds on={up} right /> : <Line text={code} size={9} color={ink(0.6)} width={60} />}
          </HStack>
        </ZStack>

        {next && canPlan ? <PlanNote next={next} way={way} dim={aim > 0 ? 0.32 : 1} /> : null}
      </ZStack>
    )
  }, [up, side, facts, aim, bent, done, end, canPlan, canPay, list, themeName])

  if (!placedAll) return <ZStack frame={{ width: WHEEL, height: WHEEL }}>{trunk}</ZStack>
  const hand = spot(turned, TRACK + 48, way), dot = spot(turned, TRACK + 50, way)
  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <ZStack
        frame={f}
        scaleEffect={gone ? 1.3 : 1}
        opacity={gone ? 0 : 1}
        animation={spring(gone ? 0.3 : 0.01, 0, gone)}
      >
        {scene}
        {branches}
        {glow}
        {trunk}
        {track}
        {lance}
        {nodes}
        {words}

        {/* 指に付いて回る線と、どこまで曲げたか */}
        <ZStack frame={f} opacity={up && aim && aim !== 2 && !done ? 1 : 0} animation={spring(0.12, 0, `${up}${aim}${done}`)}>
          {placed("hand", hand, 62, 1.2, turned * way, <Rectangle fill={C.bright} frame={{ width: 62, height: 1.2 }} />)}
          <ZStack frame={{ width: 6, height: 6 }} offset={dot}><Disc size={5.5} color={C.bright} /></ZStack>
          <ZStack frame={{ width: 30, height: 16 }} offset={{ x: dot.x + 14 * way, y: dot.y + 9 }}>
            <Text font={{ name: `${MONO}-Bold`, size: 10 }} foregroundStyle={C.bright}>{pad2(Math.max(0, amount))}</Text>
          </ZStack>
        </ZStack>

        {/* つまみ */}
        <ZStack frame={{ width: KNOB.size, height: KNOB.size }} offset={knob} animation={click}>
          <ZStack
            frame={{ width: KNOB.size, height: KNOB.size }}
            scaleEffect={up ? 1 : 2.4}
            opacity={up && !done ? 1 : 0}
            animation={spring(0.24, 0, `${up}${done}`)}
          >
            <Disc size={24} color={DARK} />
            <Lines art={KNOB} color={C.bright} width={1.6} />
            <Disc size={34} color={ink(0.12)} />
          </ZStack>
        </ZStack>
        {/* 行き先に届いたときに広がる輪 */}
        <ZStack frame={{ width: LAP.size, height: LAP.size }} offset={end === 2 ? { x: LANCE * way, y: 0 } : end === 3 ? { x: 0, y: 0 } : spot(end < 0 ? UP : DOWN, TRACK, way)}>
          <ZStack frame={{ width: LAP.size, height: LAP.size }} scaleEffect={done ? 2.4 : 0.8} opacity={done ? 0.8 : 0} animation={spring(0.36, 0, done)}>
            <Lines art={LAP} color={C.bright} width={0.7} />
          </ZStack>
        </ZStack>
      </ZStack>
    </ZStack>
  )
}

// index = 選んだアプリの席、angle = その向き / stage = 0 何もしていない、1 照準が合う途中、2 光った
type Launch = { index: number; name: string; angle: number; stage: number }

// アプリが多い分類は、PAGE 個ずつに分けて出す
function pagesOf(group?: Group): number {
  if (group?.kind === "weather") return loadPlanOn() ? 3 : 2 // 予定・時間ごと・曜日ごと
  const pages = Math.ceil((group?.apps.length ?? 0) / PAGE)
  return Math.max(1, pages + (group?.money ? 1 : 0))
}
// 家計簿は何ページ目か。なければ -1
const moneyPage = (group?: Group) => (group?.money === "first" ? 0 : group?.money === "last" ? pagesOf(group) - 1 : -1)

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
  onSlot: (slot: number) => void; onEdit: () => void; onRoute: (url: string) => void; onOpen: (app: App, index: number, angle: number) => void
  launch: Launch // 起動の演出
  settled: boolean // 動きが止まっている。天気の部品を先に用意してよい
  quiet: boolean // コマンドを打っている
  pad: any // コマンドの画面
  onTouch: () => boolean // 天気のパネルをタップした。なぞった直後なら false
  onBook: (cat: string) => void // 家計簿の一覧を開く
  visit: number // 一覧を閉じた回数。変わったら読み直す
  calls: number // 待たせていたものを出し直した時刻。変わったら読み直す
}) {
  const { groups, side, hubFont, open, slot, shown, page, fan, rest, dragging, snap, settled, launch, quiet, pad, onSlot, onEdit, onRoute, onOpen, onTouch, onBook, visit, calls } = props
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
  const money = moneyPage(groups[shown]) === at
  const leaf = groups[shown]?.money === "first" ? at - 1 : at // アプリの何ページ目か
  const apps = money ? [] : (groups[shown]?.apps ?? []).slice(leaf * PAGE, (leaf + 1) * PAGE)
  const spot = polar(front, RING)
  // どちら側でも上から順に並べる
  const angleOf = (i: number) => (apps[i] ? front + dir * ((apps.length - 1) / 2 - i) * FAN_STEP : front)
  const launching = launch.stage > 0
  // 「行く」や「寝る」が端の席にあるときだけ、名前と時刻を引き出す
  const seated = apps.map((a) => a.url).filter((url) => [GO_APP, HOME_APP, BED_APP].some((a) => a.url === url)).join()
  const pulled = useMemo((): { at: number; note: Note } | null => {
    const at = (app: App) => apps.findIndex((a) => a.url === app.url)
    const go = seated ? goNow() : null, seat = go ? at(go.home ? HOME_APP : GO_APP) : -1
    if (go && seat >= 0) return { at: seat, note: { title: go.title, tag: `${clock(go.leave)} に出る`, more: `${clock(go.start)} ${go.free ? "着" : "から"}`, near: go.near } }
    const bed = seated && at(BED_APP) >= 0 ? bedNow() : null
    return bed && { at: at(BED_APP), note: { title: BED_APP.name, tag: `${clock(bed.at)} に合わせる`, more: `${clock(bed.from)}〜${clock(bed.at)}`, near: bed.left } }
  }, [seated, groups[shown], calls])
  // 部品が多いので、ダイヤルが動くたびには作り直さない
  const launchShow = useMemo(
    () => <LaunchShow name={launch.name} angle={launch.angle} side={side} stage={launch.stage} />,
    [launch.name, launch.angle, side, launch.stage],
  )
  const today = groups[shown]?.kind === "weather"
  const plan = today && loadPlanOn() && at === 0
  const weather = today && !plan
  const daily = weather && at === pages - 1
  // ダイヤルが動くたびに作り直さないよう、天気に関わるものが変わったときだけ作る
  const coming = groups[picked % n].kind === "weather"
  const waiting = settled && groups.some((g) => g.kind === "weather")
  const early = waiting || (coming && !loadPlanOn())
  const spread = fan && weather
  const weatherFan = useMemo(
    () => weather || early
      ? <WeatherFan side={side} front={front} dir={dir} daily={daily} open={spread} active={weather} calls={calls} onTouch={onTouch} />
      : null,
    [side, weather, early, daily, spread, calls],
  )
  const planEarly = loadPlanOn() && (coming || waiting)
  const planOpen = fan && plan
  const planFan = useMemo(
    () => plan || planEarly
      ? <PlanFan side={side} front={front} dir={dir} open={planOpen} active={plan} calls={calls} onTouch={onTouch} />
      : null,
    [side, plan, planEarly, planOpen, calls],
  )
  const moneyEarly = moneyPage(groups[picked % n]) === 0 || (settled && groups.some((g) => g.money))
  const moneyOpen = fan && money
  const moneyFan = useMemo(
    () => money || moneyEarly
      ? <MoneyFan side={side} front={front} dir={dir} open={moneyOpen} active={money} visit={visit} calls={calls} onTouch={onTouch} onBook={onBook} />
      : null,
    [side, money, moneyEarly, moneyOpen, visit, calls],
  )

  // アプリの出し入れのたびに輪やダイヤルまで組み直すと、回る動きが止まって見える。変わったときだけ作る。
  // 押したときの動きは、いつも最新のものを使う
  const acts = useRef({} as { onEdit: () => void; onOpen: typeof onOpen; onPick: (k: number) => void })
  acts.current = {
    onEdit, onOpen,
    onPick: (k) => {
      // 近い方へ回す
      let d = (((k - picked) % slots) + slots) % slots
      if (d > slots / 2) d -= slots
      onSlot(slot + d)
    },
  }
  const rings = useMemo(() => (
    <ZStack frame={{ width: WHEEL, height: WHEEL }} opacity={quiet ? 0.6 : 1} animation={spring(0.3, 0, quiet)}>
      <Rings turn={turn + (quiet ? QUIET_TURN * dir : 0)} />
    </ZStack>
  ), [turn, quiet, dir, themeName])
  const dial = useMemo(() => (
    <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={turn} animation={rolling}>
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={front} opacity={quiet ? 0.3 : 1} animation={spring(0.3, 0, quiet)}>
        <Lines art={iconRingOf(slots)} color={ink(0.55)} />
      </ZStack>
      {Array.from({ length: slots }, (_, k) => (
        <ZStack
          key={`slot-${k}`}
          frame={{ width: PICK, height: PICK }}
          offset={polar(front + k * step + (quiet ? (k % 2 ? 26 : -18) : 0), quiet ? 34 + (k % 3) * 24 : RING)}
          opacity={quiet ? 0 : 1}
          animation={spring(quiet ? 0.3 : 0.4, quiet ? 0 : 0.15, quiet)}
        >
          <Button
            buttonStyle="plain"
            action={() => acts.current.onPick(k)}
          >
            <ZStack frame={{ width: PICK, height: PICK }} rotationEffect={-turn} animation={rolling}>
              <Disc size={PICK - 8} color="rgba(7, 9, 18, 0.5)" />
              <Glyph symbol={groups[k % n].symbol} on={k === picked} />
            </ZStack>
          </Button>
        </ZStack>
      ))}
    </ZStack>
  ), [turn, dragging, snap, groups, picked, slots, front, quiet, themeName])
  const hubName = groups[((slot % n) + n) % n].name
  // 完全に消すと、指を離して触り直したときに反応しないので、ごく薄く残す
  const hub = useMemo(() => (
    <ZStack frame={{ width: HUB, height: HUB }} scaleEffect={quiet ? 0.6 : 1} opacity={quiet ? 0.02 : 1} animation={spring(0.24, 0, quiet)}>
    <Button buttonStyle="plain" action={() => acts.current.onEdit()}>
      <ZStack frame={{ width: HUB, height: HUB }}>
        <Disc size={HUB} color={C.hub} />
        <Lines art={ART.emblem} color={ink(0.3)} />
        <NameText name={hubName} hubFont={hubFont} width={HUB - 16} color={C.bright} />
        <Image systemName="gearshape" font={10} foregroundStyle={ink(0.7)} offset={{ x: 0, y: 19 }} />
      </ZStack>
    </Button>
    </ZStack>
  ), [hubName, hubFont, quiet, themeName])
  // 使った跡。数えた回数は、扇を出し入れするときに読み直す
  const marks = useMemo(() => marksOf(usesOfAll(apps)), [groups, shown, at, fan, calls])
  const emblems = emblemsOf(apps.map((a) => a.url))
  const trails = Array.from({ length: PAGE }, (_, i) => {
    const mark = marks[i] ?? NO_MARK
    const on = fan && !launching && !!apps[i]
    const angle = angleOf(i)
    const { kind, side: lean } = emblems[i] ?? NO_EMBLEM
    const wait = 0.2 + Math.abs(i - (apps.length - 1) / 2) * 0.045 // 真ん中から上下へ
    return useMemo(
      () => <TrailView key={`trail-${i}`} mark={mark} emblem={{ kind, side: lean }} angle={angle} way={-dir} on={on} wait={wait} />,
      [mark.step, mark.top, kind, lean, angle, dir, on, wait, themeName],
    )
  })
  // 余白の飾り。分類ごとに 1 組ずつあり、選んだ分類のものだけ見せる。開くたびに形を変え、開いている間は変えない
  const charms = useMemo(() => ({
    list: Array.from({ length: slots }, (_, k) => {
      const big = bigCharm(-dir, Math.random()), small = smallCharm(-dir, Math.random())
      const from = k * step + dir * CHARM_AT, to = k * step - dir * CHARM_AT
      return { big, small, from, to, pair: charmPair([{ charm: big, at: from }, { charm: small, at: to }]) }
    }),
    gear: gearArt(step),
  }), [dir, slots, calls])
  // first = 開いたときの分類。その飾りだけ、開くときに順に伸びて出る
  const charmed = useRef({ shown: false, slow: true, first: picked })
  if (!open) charmed.current = { shown: false, slow: true, first: picked }
  else {
    if (fan) charmed.current.shown = true
    if (picked !== charmed.current.first) charmed.current.slow = false
  }
  const roomy = !((Device?.screen?.height ?? 846) < 740)
  const free = charmed.current.shown && !quiet && !launching && roomy
  // 右上に文字が出る分類では消す
  const own = groups[picked % n]
  const charmOn = free && !(fan && !apps.length) && !own.kind && moneyPage(own) !== (own === groups[shown] ? at : 0)
  const { slow, first } = charmed.current
  const lit = charmOn ? picked : -1
  // 分類の数は設定で変わるので、useMemo は分類ごとに分けず 1 つにまとめる
  const charmViews = useMemo(() => charms.list.map(({ big, small, from, to, pair }, k) => (k === first ? (
    <ZStack key={`charm-${k}`} frame={{ width: WHEEL, height: WHEEL }}>
      <CharmView art={big} angle={from} on={k === lit} slow={slow} wait={0.3} />
      <CharmView art={small} angle={to} on={k === lit} slow={slow} wait={0.4} />
    </ZStack>
  ) : <CharmPairView key={`charm-${k}`} pair={pair} on={k === lit} />)), [charms, lit, first, slow, themeName])
  // ダイヤル → 薄い円（Rings）→ 輪 → 矢 の順に、外側ほど遅れて付いてきて、最後にふらっと揺れて止まる
  const gearView = useMemo(() => (
    <ZStack
      frame={{ width: GEAR, height: GEAR }}
      opacity={charmOn ? 1 : 0}
      animation={charmOn && slow ? spring(0.5, 0, charmOn, 0.45) : spring(0.2, 0, charmOn)}
    >
      <GearView art={charms.gear} />
    </ZStack>
  ), [charms, charmOn, charmOn && slow, themeName])
  const charm = (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={front + turn + dir * CHARM_AT} animation={LAG.gear(turn)}>{gearView}</ZStack>
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={front + turn} animation={LAG.charm(turn)}>{charmViews}</ZStack>
    </ZStack>
  )
  // 席はいつも PAGE 個。あとから増やすと、増えた分だけ動かずに急に出てしまう
  const seats = Array.from({ length: PAGE }, (_, i) => {
    const out = fan && (!launching || launch.index === i)
    const grow = launch.index === i ? [1, 1.05, 1.16][launch.stage] : 1
    const angle = angleOf(i)
    const top = !!marks[i]?.top
    return useMemo(
      () => <FanApp key={`fan-${i}`} top={top} app={apps[i]} index={i} out={out} grow={grow} onOpen={(...a) => acts.current.onOpen(...a)} angle={angle} />,
      [apps[i], out, grow, angle, top, themeName],
    )
  })

  return (
    <ZStack
      frame={{ width: WHEEL, height: WHEEL }}
      offset={{ x: dir * (open ? WHEEL / 2 - EDGE : WHEEL + 20), y: 0 }}
      animation={spring(0.7, 0.22, open)}
    >
      {/* コマンドを打っている間は、後ろを少し暗くし、ダイヤルの飾りを薄く残す */}
      <ZStack frame={{ width: WHEEL, height: WHEEL }} opacity={quiet ? 1 : 0} animation={spring(0.2, 0, quiet)}>
        <Rectangle fill="rgba(2, 3, 6, 0.32)" frame={{ width: 1600, height: 2400 }} />
      </ZStack>
      {rings}
      {weatherFan}
      {planFan}
      {moneyFan}
      {charm}
      {trails}
      {launchShow}
      {pulled && (pulled.at === 0 || pulled.at === apps.length - 1) ? <GoNote on={fan && !launching} way={dir === 1 ? -1 : 1} at={polar(angleOf(pulled.at), FAN)} note={pulled.note} /> : null}
      {groups[shown]?.route ? <RouteFan on={fan} way={dir === 1 ? -1 : 1} go={groups[shown].route} onMap={onRoute} /> : null}
      {seats}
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
      {dial}
      {hub}
      {pad}
    </ZStack>
  )
}

// ---- 設定 ----

const SAME_NAME = "ショートカットアプリに表示されている名前と、まったく同じにしてください"
const SYMBOL_ROWS = Array.from({ length: Math.ceil(Object.keys(GLYPHS).length / 6) }, (_, i) => Object.keys(GLYPHS).slice(i * 6, i * 6 + 6))

// 設定のページ。"" は最初の一覧
type Part = "" | "apps" | "look" | "move" | "save"
const PARTS: Record<Part, string> = { "": "ランチャーの設定", apps: "分類とアプリ", look: "見た目", move: "動き", save: "バックアップ" }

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
  const [show, setShow] = useState(loadShow())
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
    if (!name?.trim()) return
    renameOrder(groups[at].name, name.trim())
    setGroup({ name: name.trim() })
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

  // 使い方の記録
  const [journalOn, setJournalOn] = useState(loadJournalOn())
  const [spots, setSpots] = useState(placeNames())
  const [logged, setLogged] = useState(journalSize())
  const copyJournal = async () => {
    try {
      await G.Pasteboard.setString(journalText())
      await G.Dialog.alert({ title: `${logged} 件をコピーしました`, message: "Claude との会話に貼り付けると、使い方を調べられます" })
    } catch (e: any) {
      await G.Dialog.alert({ title: "コピーできませんでした", message: String(e?.message ?? e) })
    }
  }
  const eraseJournal = async () => {
    const pick = await G.Dialog.actionSheet({
      title: "使い方の記録を消しますか？",
      message: "時刻と場所の記録だけを消します。よく使う順の回数と、登録した場所は残ります",
      actions: [{ label: "消す", destructive: true }],
    })
    if (pick !== 0) return
    clearJournal()
    setLogged(0)
  }
  const namePlace = async () => {
    const name = await G.Dialog.prompt({ title: "今いる場所の名前", message: "例：家、学校、職場" })
    if (!name?.trim()) return
    try {
      await addPlace(name.trim())
      setSpots(placeNames())
    } catch (e: any) {
      await G.Dialog.alert({ title: "登録できませんでした", message: String(e?.message ?? e) })
    }
  }
  const forgetPlace = async (name: string) => {
    const pick = await G.Dialog.actionSheet({ title: `「${name}」の登録を消しますか？`, actions: [{ label: "消す", destructive: true }] })
    if (pick !== 0) return
    removePlace(name)
    setSpots(placeNames())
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
  const [planOn, setPlanOn] = useState(loadPlanOn())
  const removeGroup = async () => {
    const g = groups[at]
    const pick = await G.Dialog.actionSheet({
      title: `「${g.name}」を削除しますか？`,
      message: g.kind ? "「＋ 今日（予定と天気）」でまた追加できます" : g.apps.length ? `中の ${g.apps.length} 個のアプリも一覧から外れます（アプリ自体は消えません）` : "中身は空です",
      actions: [{ label: "削除する", destructive: true }],
    })
    if (pick !== 0) return
    onGroups(groups.filter((_, i) => i !== at))
    setAt(Math.max(0, at - 1))
  }

  const [marking, setMarking] = useState(-1) // 記号を選んでいる項目

  // 「Daily」に固定するアプリ
  const [fixed, setFixed] = useState(loadUsual())
  const fix = (keys: string[]) => { saveUsual(keys); setFixed(loadUsual()) }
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
    const viaShortcut = {
      label: "ショートカットで開くようにする",
      run: async () => {
        const name = (await G.Dialog.prompt({
          title: "ショートカットの名前",
          message: `このアプリには、直接開く URL が見つかっていません。代わりに、「アプリを開く」だけのショートカットを使います。${SAME_NAME}`,
          defaultValue: app.name,
        }))?.trim()
        if (!name) return
        put({ url: shortcutItem(name).url })
        const pick = await G.Dialog.actionSheet({
          title: `次に、ショートカット「${name}」を作ります`,
          message: `① アクションの「アプリを開く」を追加\n② 「アプリ」を押して ${app.name} を選ぶ\n③ 名前を「${name}」にして完了\n\nもう作ってあれば、このまま使えます`,
          actions: [{ label: "ショートカットを作りに行く" }],
        })
        if (pick === 0) await G.Safari.openURL("shortcuts://create-shortcut")
      },
    }
    const relay = {
      label: app.relay ? "ショートカットの画面を通して開く" : "ショートカットの画面を見せずに開く",
      run: async () => {
        if (app.relay) return put({ relay: undefined })
        const word = shortcut ?? app.name
        const pick = await G.Dialog.actionSheet({
          title: `いつもの呼び出しショートカットに、${app.name} を開く「もし」を足します`,
          message: `① 最後に「もし」を追加\n② 条件を「インテントスクリプト実行」の結果が「${word}」と「次と等しい」にする\n③ 「もし」の中に「アプリを開く」を入れ、${app.name} を選ぶ\n\n足す前や、出してから 24 秒を過ぎたときは、今までどおりショートカットの画面を通して開きます`,
          actions: [{ label: `「${word}」をコピーして、この方法にする` }],
        })
        if (pick !== 0) return
        put({ relay: true })
        try { await G.Pasteboard.setString(word) } catch {}
      },
    }
    const choices: { label: string; destructive?: boolean; run: () => any }[] = [
      ...(isStorePage(app) ? [viaShortcut] : []),
      ...(shortcut !== null && app.storeId ? [relay] : []),
      { label: "上へ", run: () => swap(i - 1) },
      { label: "下へ", run: () => swap(i + 1) },
      {
        label: "名前を変える",
        run: async () => {
          const name = await G.Dialog.prompt({ title: "ランチャーでの名前", defaultValue: app.name })
          if (name?.trim()) put({ name: name.trim() })
        },
      },
      {
        label: fixed.includes(usualKey(app)) ? "「Daily」の固定をやめる" : "「Daily」に固定する",
        run: async () => {
          const key = usualKey(app)
          if (fixed.includes(key)) return fix(fixed.filter((k) => k !== key))
          if (fixedApps(groups).length < SEATS) return fix([...fixed, key])
          await G.Dialog.alert({ title: "いっぱいです", message: `固定できるのは ${SEATS} 個までです。先にどれかを外してください` })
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
      message: shortcut === null ? app.url
        : !app.storeId ? `ショートカット「${shortcut}」を実行`
        : app.relay ? `画面を見せずに開く：オン\n前回：${lastAsk()}`
        : `画面を見せずに開く：オフ\nショートカット「${shortcut}」を実行`,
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

  // よく使う順に並べ替える。only がなければ全部の分類
  const [sorted, setSorted] = useState(canRestoreOrder())
  const sortUse = async (only?: number) => {
    const targets = groups.filter((g, i) => !g.kind && (only === undefined || i === only))
    const top = targets.flatMap((g) => g.apps).filter((a) => usesOf(a) > 0).sort((a, b) => usesOf(b) - usesOf(a))
    if (!top.length) {
      await G.Dialog.alert({ title: "まだ記録がありません", message: "ランチャーからアプリを開くと、回数を数え始めます。何日か使ってから押してください" })
      return
    }
    const pick = await G.Dialog.actionSheet({
      title: only === undefined ? "全部の分類を、よく使う順に並べ替えますか？" : `「${groups[only].name}」を、よく使う順に並べ替えますか？`,
      message: `よく使うものほど真ん中に来ます。多い順：${top.slice(0, 5).map((a) => `${a.name} ${usesOf(a)} 回`).join("、")}`,
      actions: [{ label: "並べ替える" }],
    })
    if (pick !== 0) return
    keepOrder(targets)
    setSorted(true)
    setMarking(-1)
    onGroups(groups.map((g) => (targets.includes(g) ? { ...g, apps: sortByUse(g.apps, PAGE) } : g)))
  }
  const unsortUse = async () => {
    const pick = await G.Dialog.actionSheet({
      title: "並べ替える前の並びに戻しますか？",
      message: "よく使う順にした分類を、すべて元の並びに戻します。アプリや回数の記録は消えません",
      actions: [{ label: "元に戻す" }],
    })
    if (pick !== 0) return
    onGroups(restoreOrder(groups))
    setSorted(false)
    setMarking(-1)
  }

  const row = (app: App, mark: string, action: () => void, uses = 0) => (
    <Button key={`${app.name}-${app.storeId ?? app.url}`} buttonStyle="plain" action={action}>
      <HStack spacing={12} contentShape="rect">
        <AppIcon app={app} size={34} />
        <Text>{app.name}</Text>
        <Spacer />
        {uses ? <Text font="footnote" foregroundStyle="gray">{`${uses} 回`}</Text> : null}
        <Image systemName={mark} foregroundStyle="gray" />
      </HStack>
    </Button>
  )

  const [part, setPart] = useState("" as Part)
  const on = (p: Part) => part === p
  const goTo = (p: Part) => { setMarking(-1); setPart(p) }
  const link = (p: Part, icon: string, about: string) => (
    <Button key={`part-${p}`} buttonStyle="plain" action={() => goTo(p)}>
      <HStack spacing={12} contentShape="rect">
        <Image systemName={icon} foregroundStyle="gray" />
        <Text>{PARTS[p]}</Text>
        <Spacer />
        <Text font="footnote" foregroundStyle="gray">{about}</Text>
        <Image systemName="chevron.right" foregroundStyle="gray" />
      </HStack>
    </Button>
  )

  // key をページごとに変えて、ページを移ったら一番上から見せる
  return (
    <NavigationStack>
      <List key={`part-${part}`} navigationTitle={PARTS[part as Part]}>
        <Section>
          <Button title="完了" action={() => onDone(at)} />
          {on("") ? null : <Button title="‹ 設定の一覧にもどる" action={() => goTo("")} />}
        </Section>
        {on("") ? (
          <Section>
            {link("apps", "square.grid.2x2", "追加・編集・並べ替え")}
            {link("look", "paintpalette", "色・背景・文字・振動")}
            {link("move", "hand.tap", "出る側・タップ")}
            {link("save", "arrow.clockwise", "保存・復元")}
          </Section>
        ) : null}
        {on("look") ? <Section>
          <Button
            title={theme === "silver" ? "色：銀（タップで金に）" : "色：金（タップで銀に）"}
            action={() => onTheme(theme === "silver" ? "gold" : "silver")}
          />
          <Button
            title={`アプリを開くときの演出：${show ? "する" : "しない"}（タップで変更）`}
            action={() => { saveShow(!show); setShow(!show) }}
          />
        </Section> : null}
        {on("move") ? <Section>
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
        </Section> : null}
        {on("move") && canStay() ? (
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
        {on("look") ? <Section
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
        </Section> : null}
        {on("look") ? <Section header={<Text>中央の文字のフォント</Text>}>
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
        </Section> : null}
        {on("look") ? <Section header={<Text>回したときの振動（タップで試せます）</Text>}>
          {availableHaptics().length === 0 ? <Text>この Scripting では、振動の機能が見つかりませんでした</Text> : null}
          {[...availableHaptics(), { name: "", label: "なし" }].map((h) => (
            <Button
              key={`haptic-${h.name}`}
              title={`${h.name === haptic ? "● " : ""}${h.label}`}
              action={() => pickHaptic(h.name)}
            />
          ))}
        </Section> : null}
        {on("apps") ? <Section header={<Text>変更する分類</Text>}>
          {groups.map((g, i) => (
            <Button key={`g-${i}`} title={`${i === at ? "● " : ""}${g.name}${g.kind ? "" : `（${g.apps.length}）`}`} action={() => { setAt(i); setMarking(-1) }} />
          ))}
          {appGroups(groups).length < MAX_GROUPS ? <Button title="＋ 新しい分類" action={addGroup} /> : null}
          {groups.some((g) => g.kind === "weather") ? null : (
            <Button title="＋ 今日（予定と天気）" action={() => { onGroups([...groups, WEATHER_GROUP]); setAt(groups.length); setMarking(-1) }} />
          )}
        </Section> : null}
        {on("apps") ? <Section header={<Text>{`「${groups[at].name}」の設定`}</Text>}>
          <Button title="名前を変える" action={rename} />
          <Button title="この分類を開く URL をコピー" action={copyURL} />
          {symbolRows(groups[at].symbol, (symbol) => setGroup({ symbol }))}
          {at > 0 ? <Button title="1 つ前へ" action={() => move(-1)} /> : null}
          {at < groups.length - 1 ? <Button title="1 つ後ろへ" action={() => move(1)} /> : null}
          {groups.length > 1 ? <Button title="この分類を削除" role="destructive" action={removeGroup} /> : null}
        </Section> : null}
        {on("apps") && weather ? (
          <Section
            header={<Text>予定と天気</Text>}
            footer={<Text>{`正面の記号をもう一度タップすると、${planOn ? "予定・" : ""}時間ごとの天気・曜日ごとの天気の順に切り替わります。予定は iPhone の「カレンダー」から読むだけで、書き換えません。${planOn ? "カレンダーと" : ""}位置情報の許可が必要です。\n\n真ん中の丸を長押しして、指を離さずに奥へ引き、${planOn ? "上へ曲げると予定、" : ""}下へ曲げると天気が、どの分類からでも開きます。曲げずに奥へ突き抜けると PayPay が開きます。`}</Text>}
          >
            <Button title={`今日の予定：${planOn ? "出す" : "出さない"}（タップで変更）`} action={() => { savePlanOn(!planOn); setPlanOn(!planOn) }} />
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section
            header={<Text>家計簿</Text>}
            footer={<Text>PayPay の履歴から、今月の残りと使った先を扇形に出します。正面の記号をもう一度タップすると、アプリと切り替わります。</Text>}
          >
            <Button
              title={`この分類に家計簿を出す：${{ first: "最初に出す", last: "アプリのあとに出す", none: "出さない" }[groups[at].money ?? "none"]}（タップで変更）`}
              action={() => {
                const next = ({ none: "first", first: "last", last: undefined } as const)[groups[at].money ?? "none"]
                onGroups(groups.map((g, i) => ({ ...g, money: i === at ? next : next ? undefined : g.money }))) // 置けるのは 1 か所
              }}
            />
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section header={<Text>{`「${groups[at].name}」の中身（${PAGE} 個ごとに 1 ページ・タップで並べ替えや変更）`}</Text>}>
            {apps.flatMap((a, i) => [
              ...(i > 0 && i % PAGE === 0 ? [<Text key={`page-${i}`} font="footnote">{`ここから ${i / PAGE + 1} ページ目`}</Text>] : []),
              row(a, "ellipsis", () => edit(i), usesOf(a)),
            ])}
            {apps[marking] ? <Text font="footnote">{`「${apps[marking].name}」の記号を選んでください`}</Text> : null}
            {apps[marking]
              ? symbolRows(apps[marking].glyph ?? "", (symbol) => {
                  onApps(apps.map((a, k) => (k === marking ? { ...a, glyph: symbol, symbol } : a)))
                  setMarking(-1)
                })
              : null}
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section
            header={<Text>Daily（固定するアプリ）</Text>}
            footer={<Text>{`真ん中の丸を長押しして、指を離さずに奥へ引き、そのまま真ん中へ戻すと開きます。${SEATS} 個まで固定でき、空いた席には最近よく開くアプリが入ります。タップすると外れます。足すときは、上の一覧でアプリをタップします。`}</Text>}
          >
            {fixedApps(groups).map((a) => row(a, "minus.circle", () => fix(fixed.filter((k: string) => k !== usualKey(a)))))}
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section
            header={<Text>よく使う順に並べ替え</Text>}
            footer={<Text>ランチャーから開いた回数を数えています。勝手には並べ替えません。</Text>}
          >
            {apps.length > 1 ? <Button title={`「${groups[at].name}」を並べ替える`} action={() => sortUse(at)} /> : null}
            <Button title="全部の分類を並べ替える" action={() => sortUse()} />
            {sorted ? <Button title="元の並びに戻す" action={unsortUse} /> : null}
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section
            header={<Text>アプリ以外を追加</Text>}
            footer={<Text>追加したあと、上の一覧でタップすると、名前や記号を変えられます。</Text>}
          >
            <Button title="＋ ショートカット" action={addShortcut} />
            <Button title="＋ サイト" action={addSite} />
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section header={<Text>App Store から探して追加</Text>}>
            <TextField title="アプリ名" value={term} onChanged={setTerm} />
            <Button title="検索" action={search} />
            {note ? <Text font="footnote">{note}</Text> : null}
            {found.map((a) => row(a, "plus.circle", () => addFound(a)))}
          </Section>
        ) : null}
        {on("apps") && !weather ? (
          <Section header={<Text>すぐ追加できるアプリ</Text>}>
            {rest.map((a) => row(a, "plus.circle", () => onApps([...apps, a])))}
          </Section>
        ) : null}
        {on("save") ? <Section
          header={<Text>バックアップ</Text>}
          footer={<Text>分類・アプリ・見た目・背景の画像をまとめて保存します。iCloud Drive に置くと、機種変更しても残ります。</Text>}
        >
          <Button title="バックアップを保存" action={backUp} />
          <Button title="バックアップから戻す" action={restore} />
        </Section> : null}
        {on("save") ? <Section
          header={<Text>使い方の記録</Text>}
          footer={<Text>ランチャーからアプリを開いた時刻と、登録した場所の名前を残します。記録は iPhone の中だけに置き、バックアップには入りません。場所を登録すると、ランチャーを出すたびに位置情報を使います。</Text>}
        >
          <Button title={`記録：${journalOn ? "する" : "しない"}（タップで変更）`} action={() => { saveJournalOn(!journalOn); setJournalOn(!journalOn) }} />
          {spots.map((name) => <Button key={`spot-${name}`} title={`場所：${name}（タップで消す）`} action={() => forgetPlace(name)} />)}
          <Button title="＋ 今いる場所を登録" action={namePlace} />
          {logged ? <Button title={`記録をコピー（${logged} 件）`} action={copyJournal} /> : null}
          {logged ? <Button title="記録を消す" role="destructive" action={eraseJournal} /> : null}
        </Section> : null}
      </List>
    </NavigationStack>
  )
}

// ---- 全体 ----

const MEET = 2500 // 出してからこの時間（ミリ秒）までなら、駅の近くと分かったときに画面を替える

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
  // コマンドで開く「Daily」。正面の分類の代わりに出し、回すか正面の記号をタップすると元の分類に戻る
  const [usual, setUsual] = useState(null as Group | null)
  const [shownUsual, setShownUsual] = useState(null as Group | null) // 扇形に出しているもの
  const [fan, setFan] = useState(false)
  const [settled, setSettled] = useState(false)
  const [editing, setEditing] = useState(false)
  const [visit, setVisit] = useState(0)
  const [booking, setBooking] = useState(null as string | null) // 家計簿の一覧。中身は、はじめに見せる分類
  const [rest, setRest] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [snap, setSnap] = useState(false) // なぞって離したあとは、タップのときよりきびきび動かす
  const [launch, setLaunch] = useState({ index: 0, name: "", angle: 0, stage: 0 } as Launch)
  const launching = useRef(false) // 演出の間は、ほかの操作を受け付けない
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
    if (settled || !open || dragging || editing || booking !== null) return
    const t = setTimeout(() => setSettled(true), 1200)
    return () => clearTimeout(t)
  }, [settled, open, slot, page, dragging, editing])

  useEffect(() => {
    if (!open || editing || booking !== null || dragging) return
    // 前のアプリが引っ込んでから中身を入れ替え、広げる
    const a = setTimeout(() => { setShown(current); setShownPage(page); setShownUsual(usual) }, 180)
    const b = setTimeout(() => setFan(true), 230)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [open, slot, page, usual, editing, booking, dragging])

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
  const fresh = useRef({ at: Date.now(), slot: first, free: !group, why: "", put: null as Group | null }) // 出したときの様子
  const now = useRef({ groups, slot, current, page, usual, editing: editing || booking !== null })
  now.current = { groups, slot, current, page, usual, editing: editing || booking !== null }
  const endLaunch = () => {
    launching.current = false
    setLaunch((l: Launch) => ({ ...l, stage: 0 }))
  }
  const fold = () => {
    shutPad()
    setFan(false)
    setOpen(false)
    endLaunch()
    drag.current.active = false
    setDragging(false)
    setRest(0)
    setPage(0)
    setShownPage(0)
    setUsual(null)
    setShownUsual(null)
  }
  useEffect(() => {
    stay.current = startStay({
      busy: () => now.current.editing || lookingAtMap(), // マップで経路を見ている間は、選んでいる途中のまま待つ
      hide: fold,
      show: (wanted) => {
        const at = groupIndex(now.current.groups, wanted)
        fresh.current = { at: Date.now(), slot: at, free: !wanted, why: "", put: null }
        fold()
        setEditing(false)
        setBooking(null)
        setSlot(at)
        setShown(at)
        setCalls(Date.now())
      },
      turn: (wanted) => {
        const at = groupIndex(now.current.groups, wanted)
        if (at === now.current.current && now.current.page === 0 && !now.current.usual) return // もう出ている。閉じると、開き直すきっかけがない
        setFan(false)
        setPage(0)
        setUsual(null)
        setSlot(at)
      },
      quit: leave,
    })
  }, [])
  // 登録した駅の近くや、出る時間が近いときに開いたら、Daily（いちばん上が PASMO か「行く」）を最初に出す。
  // 押し間違えないよう、出てすぐの、まだ何も触っていないときだけ。分類を決めて呼ばれたときも出さない
  const greet = () => {
    const f = fresh.current, c = cast.current, v = now.current
    if (!f.free || Date.now() - f.at > MEET || !(chargeDue() || goNow() || (bedNow() && !awayFromHome()))) return
    if (v.editing || (v.usual && v.usual !== f.put) || v.page || v.slot !== f.slot || launching.current || drag.current.active || c.down || c.on) return
    const next = usualGroup(v.groups)
    const why = next.apps.filter((a) => a.name === PASMO || a.url === GO_APP.url || a.url === BED_APP.url || (a.url === HOME_APP.url && goNow()?.home)).map((a) => a.name).join()
    if (!why || why === f.why) return // 「行く」を出したあとで駅にいると分かったら、もう一度だけ替える
    f.why = why
    f.put = next
    setFan(false)
    setUsual(next)
  }
  // 出てくるたびに、今の場所を裏で調べる
  useEffect(() => {
    let stale = false
    const met = () => { if (!stale) greet() }
    met() // 少し前の位置をまだ覚えているとき
    lookAround(met)
    return () => { stale = true }
  }, [calls])
  useEffect(() => {
    if (!calls) return
    const t = setTimeout(() => setOpen(true), 150) // アプリが切り替わる動きに隠れないように
    return () => clearTimeout(t)
  }, [calls])
  const finish = () => { if (!stay.current?.hold()) leave() }

  const tick = () => { playHaptic(loadHaptic()) }

  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
  // 「帰る」。選んだ行き方をマップで開く
  // 「寝る」。時刻は渡せないので、開いたあとで合わせてもらう
  const goToBed = async () => {
    const undo = wentToBed() // 開くとすぐ終わることがあるので、先に控える
    if (!(await openApp({ ...BED_APP, url: SLEEP_APP }, finish))) undo()
  }
  const goHome = () => {
    if (goNow()?.home) return goOut() // もう経路を決めてある
    return openRoute(HOME_APP, async () => {
      const trip = await askHome()
      if (trip?.go) keepTrip(trip.go) // 経路のページが出る
      return trip?.go ? null : trip?.url ?? null
    })
  }
  // 「行く」。コピーした経路があれば経路のページを出し、なければ、アラームをセットしたときに選んだ行き方を開く
  const goOut = () => {
    const go = goNow()
    if (go?.legs?.length) {
      setFan(false)
      setUsual({ name: "Daily", symbol: "star.fill", apps: [], route: go })
      return
    }
    openRoute(GO_APP, async () => {
      if (!go) throw new Error("予定が始まったか、アラームが消されています")
      return go.url
    })
  }
  watchDepart(goOut) // いつも最新のものを使う
  const openRoute = async (app: App, ask: () => Promise<string | null>) => {
    try {
      const url = await ask()
      if (!url) return
      await sendEnding("app")
      if ((await G.Safari.openURL(url)) === false) throw new Error("経路を開けませんでした")
      try { record(app.name) } catch {}
      finish()
    } catch (e: any) {
      await G.Dialog.alert({ title: "経路を開けません", message: String(e?.message ?? e) })
    }
  }
  const start = async (app: App, index: number, angle: number) => {
    if (justDragged()) return
    if (app.url === HOME_APP.url || app.url === GO_APP.url || app.url === BED_APP.url) {
      tick()
      if (app.url === GO_APP.url) goOut()
      else if (app.url === BED_APP.url) goToBed()
      else goHome()
      return
    }
    if (app.name === PASMO) markCharged()
    if (!loadShow()) {
      openApp(app, finish)
      return
    }
    launching.current = true
    const asked = ask(app) // 返事を待つ間に演出を進める
    // 途中でほかの画面に移った。頼んだアプリが先に開いたのなら、回数だけ数える
    const away = () => { asked?.then((ok) => { if (ok) countUse(app) }) }
    const at = { index, name: app.name, angle }
    setLaunch({ ...at, stage: 0 }) // 名前と位置を先に決める。動かすのと同時に変えると、動かずに急に出てしまう
    await wait(READY)
    if (!launching.current) return away()
    setLaunch({ ...at, stage: 1 })
    await wait(LOCK - READY)
    if (!launching.current) return away()
    tick()
    setLaunch({ ...at, stage: 2 })
    await wait(LAUNCH - LOCK)
    if (!launching.current) return away()
    if (!(await openApp(app, finish, asked))) endLaunch() // 開けなかったら元に戻す
  }

  // ---- コマンド ----
  const [casting, setCasting] = useState(false) // コマンドの画面が出ている
  const pad = useRef((_: Partial<PadState>) => {})
  const cast = useRef({
    down: false, on: false, done: false, lingering: false, waited: false, endedAt: 0,
    start: null as Spot | null, last: { x: 0, y: 0 } as Spot, hits: ["hub"] as NodeName[], timers: [] as any[], exit: null as any,
  })
  const todayAt = groups.findIndex((g: Group) => g.kind === "weather")
  const commands = todayAt < 0 ? [] : COMMANDS.filter((c) => c.id !== "plan" || loadPlanOn())
  const padView = useMemo(
    () => <CommandPad side={side} list={commands} pad={pad} />,
    [side, theme, commands.length],
  )
  // through = 行き先が開く。広がりながら消えて、次の画面につながる
  function shutPad(through = false) {
    const c = cast.current
    clearTimeout(c.exit)
    c.timers.forEach(clearTimeout)
    c.timers = []
    if (c.on) c.endedAt = Date.now()
    c.on = c.done = c.lingering = false
    if (through) {
      pad.current({ stage: 4 })
      c.exit = setTimeout(() => pad.current(PAD_OFF), 340)
    } else pad.current(PAD_OFF)
    setCasting(false)
  }
  // 「今日」の記号が、いまダイヤルのどの角度にあるか。同じ記号が 2 つあれば、上に近い方
  const flyFrom = () => {
    const slots = slotsFor(n), way = side === "right" ? -1 : 1
    const angles = Array.from({ length: slots }, (_, k) => k).filter((k) => k % n === todayAt)
      .map((k) => ((((k - slot) * way * 360) / slots + 180) % 360 + 360) % 360 - 180)
    return angles.sort((a, b) => Math.abs(a - UP) - Math.abs(b - UP))[0] ?? 0
  }
  // 画面の上の位置を、ホイールの中心からの位置に直す。真ん中は、上下の余白（時計と下の線）の差の分だけ下にある
  const fromHub = (p: any): Spot | null => {
    if (typeof p?.x !== "number" || typeof p?.y !== "number") return null
    const screen = Device?.screen
    const w = screen?.width > 0 ? screen.width : 393, h = screen?.height > 0 ? screen.height : 852
    return { x: p.x - (side === "right" ? w - EDGE : EDGE), y: p.y - (h / 2 + 12) }
  }
  // 奥へ突き抜けたとき。分類に入っている PayPay（開き方を変えていればその形）を開く
  const pay = async () => {
    const app = groups.flatMap((g: Group) => g.apps).find((a: App) => a.name === "PayPay") ?? PRESETS.find((p) => p.name === "PayPay")
    if (!app) return shutPad()
    launching.current = true
    setFan(false) // コマンドが消えたあとに、アプリの扇を出さない
    shutPad(true)
    if (await openApp(app, finish)) return
    endLaunch() // 開けなかったら元に戻す
    setFan(true)
  }
  // どの分類からでも開く。もう開いているときは、そのまま開く動きをやり直す（コマンドが閉じると、ひとりでに開き直す）
  const jump = (command: Command) => {
    const to = command.id === "plan" || !loadPlanOn() ? 0 : 1
    if (((slot % n) + n) % n === todayAt && page === to && !usual) return
    const slots = slotsFor(n)
    let d = (((todayAt - slot) % slots) + slots) % slots
    if (d > slots / 2) d -= slots
    setFan(false)
    setSnap(false)
    setUsual(null)
    setPage(to)
    setSlot(slot + d)
  }
  const showUsual = () => {
    if (usual && !usual.route) return
    setFan(false)
    setPage(0)
    setUsual(usualGroup(groups))
  }
  const onPress = (d: any) => {
    const p = fromHub(d?.location), from = fromHub(d?.startLocation) ?? p
    if (!p || !from) return
    const c = cast.current
    if (!c.down || !c.start || Math.hypot(from.x - c.start.x, from.y - c.start.y) > 1) {
      // 指を置いた
      c.down = true
      c.start = from
      c.last = p
      if (c.on || !commands.length || !open || launching.current || drag.current.active) return
      if (Math.hypot(from.x, from.y) > HUB / 2) return
      c.timers.forEach(clearTimeout)
      clearTimeout(c.exit)
      c.timers = [
        setTimeout(() => pad.current({ ...PAD_OFF, stage: 1, fly: flyFrom() }), CHARGE),
        setTimeout(() => {
          c.on = true
          c.waited = false
          c.timers = []
          c.hits = ["hub"]
          pad.current({ ...PAD_OFF, stage: 2 })
          setCasting(true)
          tick()
        }, HOLD),
      ]
      return
    }
    if (!c.on) {
      if (Math.hypot(p.x - from.x, p.y - from.y) > GRAB && c.timers.length) shutPad() // 長押しではなく、ダイヤルを回している
      return
    }
    if (c.done) return
    if (c.lingering) {
      c.lingering = false
      c.timers.forEach(clearTimeout)
      c.timers = []
    }
    const way = side === "right" ? -1 : 1
    const hits = trace(commands, c.hits, c.last, p, way)
    c.last = p
    if (hits.length > c.hits.length) tick()
    c.hits = hits
    const command = finished(commands, hits)
    if (!command) return pad.current({ hits, tip: p })
    c.done = true
    pad.current({ stage: 3, hits, tip: null })
    c.timers = [setTimeout(() => {
      if (command.id === "pay") return void pay()
      shutPad(true)
      if (command.id === "usual") showUsual()
      else jump(command)
    }, 380)]
  }
  const onRelease = () => {
    const c = cast.current
    const still = !!c.start && Math.hypot(c.last.x - c.start.x, c.last.y - c.start.y) <= GRAB
    c.down = false
    if (!c.on) {
      if (c.timers.length) shutPad()
      return
    }
    if (c.done) return
    // 長押ししただけで離したら、もう一度触ってなぞるのを少し待つ
    if (still && c.hits.length === 1 && !c.lingering && c.start && Math.hypot(c.start.x, c.start.y) <= HUB / 2 && !c.waited) {
      c.waited = true
      c.lingering = true
      c.timers.forEach(clearTimeout)
      c.timers = [setTimeout(() => shutPad(), LINGER)]
      return
    }
    shutPad()
  }
  // 外側に、ほかの操作と同時に働く形で付ける。中に付けると、回す動きが優先されて、指を離すまで届かない
  const press = DragGesture
    ? { simultaneousGesture: DragGesture({ minDistance: 0, coordinateSpace: "global" }).onChanged(onPress).onEnded(onRelease) }
    : {}

  // なぞった指を離したときに、下にあったボタンや背景が反応しないようにする
  const justDragged = () => cast.current.on || Date.now() - cast.current.endedAt < 250 || launching.current || drag.current.active || Date.now() - drag.current.endedAt < 250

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
      if (!open || launching.current || cast.current.on) return
      // 動き出しで跳ねないよう、ここを 0 とする
      Object.assign(g, { active: true, base: slot, pos: slot, near: slot, from: y, beganAt: now, drawnAt: 0, trail: [] })
      setFan(false)
      setUsual(null)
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
    if (usual) {
      tick()
      setSnap(false)
      setFan(false)
      setUsual(usual.route && next === slot ? usualGroup(groups) : null) // 経路のページからは Daily へ戻る
      setSlot(next)
      return
    }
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
          setUsual(null)
          setShownUsual(null)
          setEditing(false)
        }}
      />
    )
  }

  const view = shownUsual ? groups.map((g: Group, i: number) => (i === shown ? shownUsual : g)) : groups
  if (booking !== null) return <MoneyBook key={`book-${visit}`} first={booking} onDone={() => { setVisit(visit + 1); setBooking(null) }} />

  return (
    <ZStack {...press}>
    <ZStack {...swipe}>
      <Background backdrop={backdrop} onTap={close} />
      <HStack>
        {side === "right" ? <Spacer /> : null}
        <Wheel
          groups={view}
          side={side}
          hubFont={hubFont}
          open={open}
          slot={slot}
          shown={shown}
          page={shownPage}
          fan={fan && !casting}
          quiet={casting}
          pad={padView}
          rest={rest}
          dragging={dragging}
          snap={snap}
          settled={settled}
          onSlot={select}
          launch={launch}
          onOpen={start}
          onRoute={(url) => {
            if (justDragged()) return
            tick()
            openRoute(GO_APP, async () => url)
          }}
          onTouch={() => {
            if (justDragged()) return false
            tick()
            return true
          }}
          visit={visit}
          calls={calls}
          onBook={(cat) => {
            setFan(false)
            setBooking(cat)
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
    </ZStack>
  )
}

// group = 最初に正面へ出す分類の名前
export async function showLauncher(group?: string) {
  await Navigation.present({ element: <Main group={group} />, modalPresentationStyle: "fullScreen" })
}
