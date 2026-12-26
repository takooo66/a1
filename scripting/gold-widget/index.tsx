// アプリ内で実行したときの画面
// ・ウィジェットのプレビュー（中サイズ）
// ・今の模様を、動く GIF か動画（mp4）にして写真アプリに保存する
// （ホーム画面に置くには、Scripting のウィジェットを置いて、スクリプトに GoldWidget を選ぶ）

import * as S from "scripting"
import { drawingNow } from "./view"
import { fetchEnv } from "./weather"
import { Drawing, Env } from "./pattern"
import { capture, saveToPhotos } from "./capture"

const { Button, HStack, Image, List, Navigation, NavigationStack, ProgressView, Section, Text, useEffect, useState, Widget } = S as any
const Script: any = (S as any).Script
const G: any = globalThis

// 中サイズのウィジェットの大きさ（ポイント）
const SIZE = { width: 338, height: 158 }

const SKIES: { label: string; param: string }[] = [
  { label: "今の天気", param: "" },
  { label: "晴れ", param: "晴れ" },
  { label: "くもり", param: "くもり" },
  { label: "雨", param: "雨" },
  { label: "雪", param: "雪" },
  { label: "雷", param: "雷" },
]

const SCALES: { label: string; scale: number }[] = [
  { label: "ふつう（2倍）", scale: 2 },
  { label: "大きい（3倍）", scale: 3 },
]

async function envWithin(ms: number): Promise<Env> {
  try {
    const timer = new Promise<Env>((r) => setTimeout(() => r({}), ms))
    return await Promise.race([fetchEnv().catch(() => ({}) as Env), timer])
  } catch {
    return {}
  }
}

function MainView() {
  const [sky, setSky] = useState("")
  const [scale, setScale] = useState(2)
  const [drawing, setDrawing] = useState(null as Drawing | null)
  const [still, setStill] = useState(null as any)
  const [info, setInfo] = useState("")
  const [busy, setBusy] = useState(null as string | null)
  const [message, setMessage] = useState(null as string | null)

  // 新しい模様をつくって、最初のコマを見せる
  async function renew(param = sky) {
    setBusy("模様をつくっています")
    setMessage(null)
    try {
      const env = await envWithin(3000)
      const d = drawingNow(SIZE.width, SIZE.height, new Date(), env, param)
      const r = await capture(d, { format: "still", scale: 2 })
      setDrawing(d)
      setStill(G.UIImage.fromBase64String(r.still))
      setInfo(`1 ループ ${Math.round(r.seconds * 10) / 10} 秒`)
    } catch (e: any) {
      setMessage(`模様をつくれませんでした: ${e?.message ?? e}`)
    } finally {
      setBusy(null)
    }
  }

  async function save(format: "gif" | "mp4") {
    if (!drawing || busy) return
    const label = format === "gif" ? "GIF" : "動画"
    setMessage(null)
    setBusy(`${label}をつくっています`)
    try {
      const r = await capture(drawing, {
        format,
        scale,
        loops: 3,
        onProgress: (x) => setBusy(`${label}をつくっています ${Math.round(x * 100)}%`),
      })
      if (!r.bytes) throw new Error("中身がありません")
      setBusy("写真アプリに保存しています")
      await saveToPhotos(r.bytes, format)
      const mb = Math.round((r.bytes.length / 1048576) * 10) / 10
      setMessage(`${label}を写真アプリに保存しました（${r.width}×${r.height}・${mb}MB）`)
    } catch (e: any) {
      setMessage(`${label}を保存できませんでした: ${e?.message ?? e}`)
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    renew("")
  }, [])

  return (
    <NavigationStack>
      <List
        navigationTitle="金の模様"
        toolbar={{ topBarLeading: <Button title="閉じる" action={() => Navigation.dismiss()} /> }}
      >
        <Section header={<Text>今の模様</Text>} footer={<Text>{info}</Text>}>
          {still ? <Image image={still} resizable scaleToFit frame={{ height: 170 }} /> : <ProgressView />}
          <Button title="新しい模様にする" systemImage="arrow.clockwise" action={() => renew()} disabled={!!busy} />
        </Section>

        <Section header={<Text>天気</Text>}>
          <HStack spacing={6}>
            {SKIES.slice(0, 3).map((s) => (
              <Button title={s.label} buttonStyle={sky === s.param ? "borderedProminent" : "bordered"} action={() => { setSky(s.param); renew(s.param) }} />
            ))}
          </HStack>
          <HStack spacing={6}>
            {SKIES.slice(3).map((s) => (
              <Button title={s.label} buttonStyle={sky === s.param ? "borderedProminent" : "bordered"} action={() => { setSky(s.param); renew(s.param) }} />
            ))}
          </HStack>
        </Section>

        <Section header={<Text>大きさ</Text>}>
          <HStack spacing={6}>
            {SCALES.map((s) => (
              <Button title={s.label} buttonStyle={scale === s.scale ? "borderedProminent" : "bordered"} action={() => setScale(s.scale)} />
            ))}
          </HStack>
        </Section>

        <Section
          header={<Text>写真アプリに保存</Text>}
          footer={<Text>{busy ?? message ?? "GIF は写真アプリで動く画像に、動画は 1 ループを 3 回くり返した mp4 になります"}</Text>}
        >
          <Button title="GIF で保存" systemImage="photo.on.rectangle" action={() => save("gif")} disabled={!drawing || !!busy} />
          <Button title="動画で保存" systemImage="video" action={() => save("mp4")} disabled={!drawing || !!busy} />
        </Section>

        <Section>
          <Button title="ウィジェットのプレビュー" systemImage="rectangle.on.rectangle" action={() => Widget.preview({ family: "systemMedium" })} disabled={!!busy} />
          <Button title="ロック画面のプレビュー" systemImage="lock.rectangle" action={() => Widget.preview({ family: "accessoryRectangular" })} disabled={!!busy} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present({ element: <MainView /> })
  Script.exit()
}

run()
