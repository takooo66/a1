// サイドランチャー — Scripting (iOS) 用
// 実行すると、よく使うアプリのアイコンが画面の横から順番に出てきて、タップするとそのアプリが開く。
// ショートカットの「URL を開く」で scripting://run_single/SideLauncher を開いて使う

import * as S from "scripting"
import { App, PRESETS, Side, fetchIcons, loadApps, loadSide, saveApps, saveSide, searchStore } from "./apps"

const {
  Button, HStack, Image, List, Navigation, NavigationStack, RoundedRectangle, Script, ScrollView,
  Section, Spacer, Text, TextField, VStack, ZStack, Rectangle, useEffect, useState,
} = S as any
const G: any = globalThis
const Animation: any = (S as any).Animation ?? G.Animation

const ICON = 60
const PANEL = 104
const HIDDEN = PANEL + 40 // 隠れているときに画面の外へずらす量

// 出てくるときの動き。1 つずつ少し遅らせる
function slide(open: boolean, index: number): any {
  try {
    const a = Animation.spring({ duration: 0.4, bounce: 0.25 })
    return { animation: index ? a.delay(index * 0.035) : a, value: open }
  } catch {
    return undefined // 動きが使えない版では、そのまま表示する
  }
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

// ---- 横から出るパネル ----

function Panel({ apps, side, open, onEdit }: { apps: App[]; side: Side; open: boolean; onEdit: () => void }) {
  const away = side === "right" ? HIDDEN : -HIDDEN
  const x = open ? 0 : away
  return (
    <VStack
      spacing={10}
      padding={{ vertical: 14 }}
      frame={{ width: PANEL }}
      background={<RoundedRectangle cornerRadius={30} fill="#26262B" />}
      offset={{ x, y: 0 }}
      animation={slide(open, 0)}
    >
      <ScrollView scrollIndicator="hidden">
        <VStack spacing={14} frame={{ width: PANEL }}>
          {apps.map((app, i) => (
            <Button key={`${app.name}-${i}`} buttonStyle="plain" action={() => openApp(app)}>
              <VStack spacing={4} offset={{ x, y: 0 }} animation={slide(open, i + 1)}>
                <AppIcon app={app} size={ICON} />
                <Text font="caption2" lineLimit={1} foregroundStyle="white" frame={{ width: PANEL - 12 }}>
                  {app.name}
                </Text>
              </VStack>
            </Button>
          ))}
        </VStack>
      </ScrollView>
      <Button buttonStyle="plain" action={onEdit}>
        <Image systemName="gearshape.fill" font={20} foregroundStyle="gray" frame={{ width: 44, height: 36 }} />
      </Button>
    </VStack>
  )
}

// ---- 設定 ----

function Editor(props: {
  apps: App[]; side: Side; onApps: (a: App[]) => void; onSide: (s: Side) => void; onDone: () => void
}) {
  const { apps, side, onApps, onSide, onDone } = props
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
        </Section>
        <Section header={<Text>表示するアプリ（タップで並べ替え・外す）</Text>}>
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
  const [apps, setApps] = useState(loadApps())
  const [side, setSide] = useState(loadSide())
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    // 画面が出てから動かす
    const t = setTimeout(() => setOpen(true), 60)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    let stale = false
    fetchIcons(apps)
      .then((next) => {
        if (!next || stale) return
        saveApps(next)
        setApps(next)
      })
      .catch(() => {}) // 通信できないときは記号のアイコンのまま使う
    return () => { stale = true }
  }, [apps])

  const close = () => {
    setOpen(false)
    setTimeout(() => Navigation.dismiss(), 250)
  }

  if (editing) {
    return (
      <Editor
        apps={apps}
        side={side}
        onApps={(a) => { saveApps(a); setApps(a) }}
        onSide={(s) => { saveSide(s); setSide(s) }}
        onDone={() => setEditing(false)}
      />
    )
  }

  const panel = <Panel apps={apps} side={side} open={open} onEdit={() => setEditing(true)} />
  return (
    <ZStack>
      <Rectangle fill="#0E0E11" ignoresSafeArea onTapGesture={close} />
      <HStack padding={{ horizontal: 8, vertical: 24 }}>
        {side === "right" ? <Spacer /> : null}
        {panel}
        {side === "left" ? <Spacer /> : null}
      </HStack>
    </ZStack>
  )
}

async function run() {
  await Navigation.present({ element: <Main />, modalPresentationStyle: "fullScreen" })
  Script.exit()
}

run()
