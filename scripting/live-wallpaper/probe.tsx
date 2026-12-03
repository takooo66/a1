// 調査用スクリプト（第3弾）: 録画 → LivePhoto.createFromVideo / LivePhoto.from → 写真に保存
// 書き方を何通りか試し、結果を一覧で表示してクリップボードにもコピーする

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

function members(obj: any): string[] {
  const names = new Set<string>()
  try { for (const k in obj) names.add(k) } catch {}
  let o = obj
  for (let d = 0; o && o !== Object.prototype && o !== Function.prototype && d < 5; d++) {
    try { for (const k of Object.getOwnPropertyNames(o)) names.add(k) } catch {}
    o = Object.getPrototypeOf(o)
  }
  names.delete("constructor")
  return [...names].sort()
}

function show(v: any): string {
  if (v === undefined) return "undefined"
  if (v === null) return "null"
  if (typeof v !== "object") return `${typeof v} ${String(v).slice(0, 80)}`
  let json = ""
  try { json = JSON.stringify(v).slice(0, 160) } catch {}
  return `object [${members(v).join(", ")}] ${json}`
}

async function step(rows: Row[], label: string, fn: () => Promise<any> | any): Promise<{ ok: boolean; value?: any }> {
  const t0 = Date.now()
  try {
    const v = await fn()
    rows.push({ label, value: `OK ${Date.now() - t0}ms → ${show(v)}` })
    return { ok: true, value: v }
  } catch (e: any) {
    rows.push({ label, value: `失敗 ${Date.now() - t0}ms → ${e?.message ?? e}` })
    return { ok: false }
  }
}

async function record(rows: Row[]): Promise<any> {
  const c = new G.WebViewController()
  try {
    await c.loadHTML(HTML)
    await sleep(300)
    const seed = Math.floor(Math.random() * 1e9)
    await c.evaluateJavaScript(`return startRecording(${seed}, ${WIDTH}, ${HEIGHT}, ${SECONDS}, ${FPS})`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 30000) {
      await sleep(500)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    const r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ" }
    rows.push({ label: "録画", value: r.ok ? `OK ${Date.now() - t0}ms ${r.mime} ${(r.size / 1e6).toFixed(2)}MB` : `失敗 ${r.error}` })
    return r
  } finally {
    try { c.dispose() } catch {}
  }
}

async function probe(): Promise<Row[]> {
  const rows: Row[] = []
  const rec = await record(rows)
  if (!rec?.ok) return rows

  const dir = G.FileManager.temporaryDirectory
  const videoPath = `${dir}/live_probe3.mp4`
  const imagePath = `${dir}/live_probe3.png`
  await G.FileManager.writeAsData(videoPath, G.Data.fromBase64String(rec.video))
  await G.FileManager.writeAsData(imagePath, G.Data.fromBase64String(rec.still))

  // 録画した動画の解像度と長さ
  await step(rows, "動画の情報", async () => {
    const a = new G.AVAsset(videoPath)
    const duration = await a.loadDuration()
    const tracks = await a.loadTracks()
    const info = { duration, tracks: (tracks ?? []).map((t: any) => ({ members: members(t).slice(0, 30), size: t.naturalSize, type: t.mediaType })) }
    try { a.dispose() } catch {}
    return info
  })

  // LivePhoto を作る（書き方を順に試す）
  const attempts: [string, () => any][] = [
    ["createFromVideo(動画パス)", () => G.LivePhoto.createFromVideo(videoPath)],
    ["createFromVideo({ videoPath })", () => G.LivePhoto.createFromVideo({ videoPath })],
    ["createFromVideo({ path })", () => G.LivePhoto.createFromVideo({ path: videoPath })],
    ["from({ imagePath, videoPath })", () => G.LivePhoto.from({ imagePath, videoPath })],
    ["from(画像パス, 動画パス)", () => G.LivePhoto.from(imagePath, videoPath)],
  ]
  let live: any
  for (const [label, fn] of attempts) {
    const r = await step(rows, `LivePhoto.${label}`, fn)
    if (r.ok && r.value) { live = r.value; break }
  }
  if (!live) return rows

  // 写真に保存（書き方を順に試す）
  const saves: [string, () => any][] = [
    ["saveLivePhoto(LivePhoto)", () => G.Photos.saveLivePhoto(live)],
    ["saveLivePhoto({ livePhoto })", () => G.Photos.saveLivePhoto({ livePhoto: live })],
  ]
  // LivePhoto にファイルの場所が入っていれば、それでも試す
  const ip = live.imagePath ?? live.photoPath ?? live.image
  const vp = live.videoPath ?? live.pairedVideoPath ?? live.video
  if (typeof ip === "string" && typeof vp === "string") {
    saves.push(["saveLivePhoto({ imagePath, videoPath })（LivePhoto の中のパス）", () => G.Photos.saveLivePhoto({ imagePath: ip, videoPath: vp })])
  }
  for (const [label, fn] of saves) {
    const r = await step(rows, label, fn)
    if (r.ok && r.value !== false) break
  }
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 3">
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
