// サイドランチャー — Scripting (iOS) 用
// 実行すると、丸いホイールが画面の横から転がって出てくる。分類を選ぶとホイールが回り、
// 外側にアプリの丸が扇形に飛び出す。タップするとそのアプリが開く。
// index.tsx（アプリや URL から）と intent.tsx（ショートカットから）の両方で使う

import * as S from "scripting"
import { App, Group, HomeMode, PRESETS, Side, fetchIcons, loadGroups, loadHomeMode, loadSide, saveGroups, saveHomeMode, saveSide, searchStore } from "./apps"
import { Art, Cmd, APP_GLYPHS, GLYPHS, appRing, boldArcs, crosses, emblem, geometry, hubRing, iconRing, orbits, outerRing, pickRing, sparkles, spoke } from "./art"
import { SKY } from "./sky"

const {
  Button, Circle, HStack, Image, List, Navigation, NavigationStack, PathShape, RoundedRectangle,
  Section, Spacer, Text, TextField, VStack, ZStack, Rectangle, useEffect, useState,
} = S as any
const G: any = globalThis
const Animation: any = (S as any).Animation ?? G.Animation
const Path2D: any = (S as any).Path2D ?? G.Path2D

// iOS にはアプリからホーム画面へ戻る方法がないので、ショートカットの「ホーム画面に移動」に頼む。
// 動きが "url" のときだけ、この名前のショートカットを開く
const HOME_SHORTCUT = "GoHome"
const HOME_LABELS: Record<HomeMode, string> = {
  result: "ホームに戻る",
  url: "ホームに戻る（GoHome を使う）",
  none: "閉じるだけ",
}
const HOME_ORDER: HomeMode[] = ["result", "url", "none"]

// 終わるときにショートカットへ返す文。ホームに戻してほしいときだけ "home"
let answer = ""

// ---- 見た目の調整 ----

const WHEEL = 290 // ホイールの直径
const HUB = 104 // 中央の丸の直径
const RING = 100 // 中心から分類の記号までの距離
const PICK = 56 // 分類の記号を押せる範囲
const FAN = 201 // 中心からアプリの丸までの距離
const APP = 62 // アプリの輪の直径
const ICON = 48 // その中のアイコンの直径
const FAN_STEP = 19.5 // アプリの丸の間隔（度）
const EDGE = 66 // 画面の端からホイールの中心までの距離
const ROLL = 220 // 出てくるときに転がる角度
const BEAT = 3000 // 星のまたたきと、輪がひとりでに回る間隔（ミリ秒）

const gold = (a: number) => `rgba(224, 184, 98, ${a})`
const C = { back: "#090A0F", disc: "rgba(7, 9, 18, 0.7)", hub: "rgba(9, 11, 22, 0.94)", bright: "#F5E6B8" }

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

async function openApp(app: App) {
  let ok: any
  try {
    ok = await G.Safari.openURL(app.url)
  } catch {
    ok = false
  }
  if (ok === false) {
    await G.Dialog.alert({
      title: `${app.name} を開けませんでした`,
      message: `アプリが入っていないか、URL（${app.url}）が違います。歯車から直せます`,
    })
    return
  }
  Navigation.dismiss()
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

// ---- 金の線 ----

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
      {glow ? <PathShape path={pathOf(art.line)} stroke={stroke(gold(0.1), 8)} frame={f} /> : null}
      {glow ? <PathShape path={pathOf(art.line)} stroke={stroke(gold(0.2), 4)} frame={f} /> : null}
      {art.line.length ? <PathShape path={pathOf(art.line)} stroke={stroke(color, width)} frame={f} /> : null}
      {art.dot.length ? <PathShape path={pathOf(art.dot)} fill={color} frame={f} /> : null}
    </ZStack>
  )
}

const ART = {
  outer: outerRing(WHEEL),
  bold: boldArcs(WHEEL),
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
    const t = setTimeout(() => setBeat(beat + 1), beat ? BEAT : 900)
    return () => clearTimeout(t)
  }, [beat])
  return beat
}

// ---- 星空 ----

const STAR_BOX = { width: 390, height: 800 }
const CROSSES = crosses(390, 800, 78)
const STARS = [sparkles(390, 800, 71, 16), sparkles(390, 800, 902, 16), sparkles(390, 800, 4406, 16)]
let skyImage: any
function sky(): any {
  if (skyImage === undefined) {
    try { skyImage = G.UIImage.fromBase64String(SKY) ?? null } catch { skyImage = null }
  }
  return skyImage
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

function Rings({ turn }: { turn: number }) {
  const beat = useBeat()
  return (
    <ZStack frame={{ width: WHEEL, height: WHEEL }}>
      <Turning art={ART.orbits} color={gold(0.28)} turn={turn} rate={0.15} drift={2} beat={beat} />
      <ZStack frame={{ width: WHEEL, height: WHEEL }} onTapGesture={() => {}}>
        <Disc size={WHEEL} color={C.disc} />
      </ZStack>
      <Turning art={ART.geometry} color={gold(0.2)} turn={turn} rate={0.5} drift={-3} beat={beat} />
      <Turning art={ART.outer} color={gold(0.85)} turn={turn} rate={-0.6} drift={5} beat={beat} />
      <Turning art={ART.bold} color={gold(0.95)} width={3} turn={turn} rate={0.8} drift={-6} beat={beat} />
      <Turning art={ART.hub} color={gold(0.75)} turn={turn} rate={-1} drift={-8} beat={beat} />
    </ZStack>
  )
}

function Glyph({ symbol, on }: { symbol: string; on: boolean }) {
  const color = on ? C.bright : gold(0.78)
  const art = GLYPHS[symbol]
  if (!art) return <Image systemName={symbol} font={22} foregroundStyle={color} />
  return <Lines art={art} color={color} width={on ? 1.4 : 1} glow={on} />
}

// 金の単色で描いたアプリの記号。用意がないアプリは本物のアイコンを丸く切り抜く
function GoldIcon({ app }: { app: App }) {
  const art = APP_GLYPHS[app.url]
  if (art) return <Lines art={art} color={gold(1)} width={1.5} />
  if (app.symbol) return <Image systemName={app.symbol} font={23} foregroundStyle={gold(1)} />
  if (!app.icon) return <Text font={22} fontWeight="light" foregroundStyle={gold(1)}>{app.name.slice(0, 1)}</Text>
  return (
    <ZStack frame={{ width: ICON, height: ICON }} clipShape="circle" opacity={0.9}>
      <AppIcon app={app} size={ICON} />
    </ZStack>
  )
}

function FanApp({ app, angle, out, index }: { app: App; angle: number; out: boolean; index: number }) {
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
          <Lines art={ART.spoke} color={gold(0.9)} />
        </ZStack>
      </ZStack>
      <ZStack
        frame={{ width: APP, height: APP }}
        scaleEffect={out ? 1 : 0.2}
        opacity={out ? 1 : 0}
        offset={polar(angle, out ? FAN : RING)}
        animation={spring(0.42, 0.4, out, delay)}
      >
        <Button buttonStyle="plain" action={() => openApp(app)}>
          <ZStack frame={{ width: APP, height: APP }}>
            <Disc size={APP - 8} color={C.hub} />
            <GoldIcon app={app} />
            <Lines art={ART.app} color={gold(1)} width={1.1} />
          </ZStack>
        </Button>
      </ZStack>
    </ZStack>
  )
}

function Wheel(props: {
  groups: Group[]; side: Side; open: boolean; slot: number; shown: number; fan: boolean
  onSlot: (slot: number) => void; onEdit: () => void
}) {
  const { groups, side, open, slot, shown, fan, onSlot, onEdit } = props
  const n = groups.length
  // 分類が少なくても輪が埋まるように、8 個以上になるまでくり返し並べる
  const slots = n * Math.ceil(8 / n)
  const step = 360 / slots
  const front = side === "right" ? 180 : 0 // 画面の内側の向き。選んだ分類がここに来る
  const dir = side === "right" ? 1 : -1
  const turn = -slot * step - (open ? 0 : ROLL * dir)
  const rolling = spring(0.7, 0.22, turn)
  const picked = ((slot % slots) + slots) % slots
  const apps = groups[shown]?.apps ?? []

  return (
    <ZStack
      frame={{ width: WHEEL, height: WHEEL }}
      offset={{ x: dir * (open ? WHEEL / 2 - EDGE : WHEEL + 20), y: 0 }}
      animation={spring(0.7, 0.22, open)}
    >
      <Rings turn={turn} />
      {apps.map((app, i) => (
        <FanApp
          key={`fan-${i}`}
          app={app}
          index={i}
          out={fan}
          // どちら側でも上から順に並べる
          angle={front + dir * ((apps.length - 1) / 2 - i) * FAN_STEP}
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
      <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={turn} animation={rolling}>
        <ZStack frame={{ width: WHEEL, height: WHEEL }} rotationEffect={front}>
          <Lines art={iconRingOf(slots)} color={gold(0.55)} />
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
          <Lines art={ART.emblem} color={gold(0.3)} />
          <Text font={19} fontWeight="light" lineLimit={1} foregroundStyle={C.bright} frame={{ width: HUB - 16 }}>
            {groups[((slot % n) + n) % n].name}
          </Text>
          <Image systemName="gearshape" font={10} foregroundStyle={gold(0.7)} offset={{ x: 0, y: 19 }} />
        </ZStack>
      </Button>
    </ZStack>
  )
}

// ---- 設定 ----

function Editor(props: {
  groups: Group[]; first: number; side: Side; onGroups: (g: Group[]) => void; onSide: (s: Side) => void; onDone: () => void
}) {
  const { groups, first, side, onGroups, onSide, onDone } = props
  const [at, setAt] = useState(first)
  const [home, setHome] = useState(loadHomeMode())
  const apps = groups[at].apps
  const onApps = (next: App[]) => onGroups(groups.map((g, i) => (i === at ? { ...g, apps: next } : g)))
  const [term, setTerm] = useState("")
  const [found, setFound] = useState([] as App[])
  const [note, setNote] = useState("")
  const rest = PRESETS.filter((p) => !apps.some((a) => a.name === p.name))

  const edit = async (i: number) => {
    const app = apps[i]
    const pick = await G.Dialog.actionSheet({
      title: app.name,
      message: app.url,
      actions: [{ label: "上へ" }, { label: "下へ" }, { label: "URL を変える" }, { label: "外す", destructive: true }],
    })
    const next = [...apps]
    if (pick === 0 && i > 0) [next[i - 1], next[i]] = [next[i], next[i - 1]]
    else if (pick === 1 && i < next.length - 1) [next[i + 1], next[i]] = [next[i], next[i + 1]]
    else if (pick === 2) {
      const url = await G.Dialog.prompt({ title: "開く URL", defaultValue: app.url })
      if (!url) return
      next[i] = { ...app, url }
    } else if (pick === 3) next.splice(i, 1)
    else return
    onApps(next)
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
    const url = app.url || (await G.Dialog.prompt({
      title: `${app.name} を開く URL`,
      message: "例: line://（「アプリ名 URLスキーム」で調べると出てきます）",
    }))
    if (!url) return
    onApps([...apps, { ...app, url }])
    setFound([])
    setTerm("")
  }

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
          <Button title="完了" action={onDone} />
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
        <Section header={<Text>変更する分類</Text>}>
          {groups.map((g, i) => (
            <Button key={`g-${i}`} title={`${i === at ? "● " : ""}${g.name}（${g.apps.length}）`} action={() => setAt(i)} />
          ))}
        </Section>
        <Section header={<Text>{`「${groups[at].name}」のアプリ（6 個までが見やすい・タップで並べ替え）`}</Text>}>
          {apps.map((a, i) => row(a, "ellipsis", () => edit(i)))}
        </Section>
        <Section header={<Text>App Store から探して追加</Text>}>
          <TextField title="アプリ名" value={term} onChanged={setTerm} />
          <Button title="検索" action={search} />
          {note ? <Text font="footnote">{note}</Text> : null}
          {found.map((a) => row(a, "plus.circle", () => addFound(a)))}
        </Section>
        <Section header={<Text>すぐ追加できるアプリ</Text>}>
          {rest.map((a) => row(a, "plus.circle", () => onApps([...apps, a])))}
        </Section>
      </List>
    </NavigationStack>
  )
}

// ---- 全体 ----

function Main() {
  const [groups, setGroups] = useState(loadGroups())
  const [side, setSide] = useState(loadSide())
  const [open, setOpen] = useState(false)
  const [slot, setSlot] = useState(0) // 正面に来ている位置。回した分だけ増減し続ける
  const [shown, setShown] = useState(0) // 扇形に出しているのがどの分類か
  const [fan, setFan] = useState(false)
  const [editing, setEditing] = useState(false)
  const n = groups.length
  const current = ((slot % n) + n) % n

  useEffect(() => {
    // 画面が出てから動かす
    const t = setTimeout(() => setOpen(true), 60)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!open || editing) return
    // 前のアプリが引っ込んでから中身を入れ替え、広げる
    const a = setTimeout(() => setShown(current), 180)
    const b = setTimeout(() => setFan(true), 230)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [open, slot, editing])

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

  const select = (next: number) => {
    if (next === slot) return
    try { G.HapticFeedback?.lightImpact?.() } catch {}
    setFan(false)
    setSlot(next)
  }

  const close = () => {
    setFan(false)
    setOpen(false)
    setTimeout(async () => {
      const mode = loadHomeMode()
      if (mode === "result") answer = "home"
      if (mode === "url") {
        try { await G.Safari.openURL(`shortcuts://run-shortcut?name=${encodeURIComponent(HOME_SHORTCUT)}`) } catch {}
      }
      Navigation.dismiss()
    }, 300)
  }

  if (editing) {
    return (
      <Editor
        groups={groups}
        first={current}
        side={side}
        onGroups={(g) => { saveGroups(g); setGroups(g) }}
        onSide={(s) => { saveSide(s); setSide(s) }}
        onDone={() => setEditing(false)}
      />
    )
  }

  return (
    <ZStack>
      <Sky onTap={close} />
      <HStack>
        {side === "right" ? <Spacer /> : null}
        <Wheel
          groups={groups}
          side={side}
          open={open}
          slot={slot}
          shown={shown}
          fan={fan}
          onSlot={select}
          onEdit={() => { setFan(false); setEditing(true) }}
        />
        {side === "left" ? <Spacer /> : null}
      </HStack>
    </ZStack>
  )
}

// ランチャーを出して、終わったらショートカットに返す文を返す
export async function showLauncher(): Promise<string> {
  await Navigation.present({ element: <Main />, modalPresentationStyle: "fullScreen" })
  return answer
}
