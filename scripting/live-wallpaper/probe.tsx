// 調査用スクリプト: Scripting の中で Live 壁紙を作れるか調べる
// ① Web ビューで canvas を録画して動画にできるか
// ② 静止画＋動画を Photos.saveLivePhoto で Live Photos として保存できるか
// 結果は一覧で表示し、クリップボードにもコピーする

import * as S from "scripting"
import { HTML } from "./pattern"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const M: any = S
const G: any = globalThis

type Row = { label: string; value: string }

const WIDTH = 1170
const HEIGHT = 2532
const SECONDS = 3
const FPS = 30

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function step<T>(rows: Row[], label: string, fn: () => Promise<T>, show?: (v: T) => string) {
  const t0 = Date.now()
  try {
    const v = await fn()
    rows.push({ label, value: `OK ${Date.now() - t0}ms${show ? " → " + show(v) : ""}` })
    return v
  } catch (e: any) {
    rows.push({ label, value: `失敗 ${Date.now() - t0}ms → ${e?.message ?? e}` })
    return undefined
  }
}

async function probe(): Promise<Row[]> {
  const rows: Row[] = []

  // Scripting にある大文字で始まるグローバル（動画まわりの API を探す）
  try {
    const names = Object.getOwnPropertyNames(G).filter((n) => /^[A-Z]/.test(n)).sort()
    rows.push({ label: "グローバル", value: names.join(", ") })
  } catch {}
  rows.push({
    label: "Photos.saveLivePhoto",
    value: typeof G.Photos?.saveLivePhoto === "function"
      ? `引数の数=${G.Photos.saveLivePhoto.length} ${String(G.Photos.saveLivePhoto).slice(0, 80)}`
      : "なし",
  })

  // ① 録画
  const c = new G.WebViewController()
  let result: any
  try {
    await step(rows, "loadHTML", () => c.loadHTML(HTML))
    await sleep(300)
    await step(rows, "Web ビューの機能", () => c.evaluateJavaScript("return features()"), (v: any) => String(v))
    const seed = Math.floor(Math.random() * 1e9)
    await step(rows, "録画開始", () => c.evaluateJavaScript(`return startRecording(${seed}, ${WIDTH}, ${HEIGHT}, ${SECONDS}, ${FPS})`), String)
    // 録画が終わるまで様子を見る（最大 30 秒）
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 30000) {
      await sleep(500)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    rows.push({ label: "録画の待ち時間", value: `${Date.now() - t0}ms` })
    result = raw ? JSON.parse(raw) : { ok: false, error: "30 秒待っても終わらなかった（画面に出ていないと動かない可能性）" }
    rows.push({
      label: "録画結果",
      value: result.ok ? `OK ${result.mime} ${(result.size / 1e6).toFixed(2)}MB` : `失敗 ${result.error}`,
    })
  } finally {
    try { c.dispose() } catch {}
  }

  if (!result?.ok) return rows

  // ファイルに書き出す
  const dir = G.FileManager.temporaryDirectory
  const ext = String(result.mime).includes("mp4") ? "mp4" : String(result.mime).includes("quicktime") ? "mov" : "webm"
  const videoPath = `${dir}/live_probe.${ext}`
  const imagePath = `${dir}/live_probe.png`
  await step(rows, "動画を保存", () => G.FileManager.writeAsData(videoPath, G.Data.fromBase64String(result.video)), () => videoPath.split("/").pop()!)
  await step(rows, "静止画を保存", () => G.FileManager.writeAsData(imagePath, G.Data.fromBase64String(result.still)), () => imagePath.split("/").pop()!)

  // ② Live Photos として保存（書き方を何通りか試し、最初に成功したところで止める）
  const tries: [string, () => Promise<any>][] = [
    ["saveLivePhoto(画像パス, 動画パス)", () => G.Photos.saveLivePhoto(imagePath, videoPath)],
    ["saveLivePhoto({ imagePath, videoPath })", () => G.Photos.saveLivePhoto({ imagePath, videoPath })],
    ["saveLivePhoto({ image, video })", () => G.Photos.saveLivePhoto({ image: imagePath, video: videoPath })],
  ]
  for (const [label, fn] of tries) {
    const v = await step(rows, label, fn, (x: any) => String(x))
    if (v !== undefined && v !== false) break
  }
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査">
        <Section footer={<Text>この内容はクリップボードにコピー済みです。写真アプリに LIVE の写真が増えたかも確認してください。</Text>}>
          {rows.map((r) => (
            <Text font="footnote">{`${r.label}: ${r.value}`}</Text>
          ))}
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  const rows = await probe()
  try {
    await G.Pasteboard.setString(rows.map((r) => `${r.label}: ${r.value}`).join("\n"))
  } catch {}
  await Navigation.present({ element: <ResultView rows={rows} /> })
  M.Script.exit()
}

run()
