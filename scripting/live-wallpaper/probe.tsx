// 調査用スクリプト（第4弾）: 録画 → LivePhoto.createFromVideo → 中身の情報（メタデータ）を書き出す
// 写真への保存はしない。結果は一覧で表示してクリップボードにもコピーする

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

  // LivePhoto を作る（第3弾で動いた書き方）
  const r = await step(rows, "LivePhoto.createFromVideo({ videoPath })", () => G.LivePhoto.createFromVideo({ videoPath }))
  if (!r.ok || !r.value) return rows
  const live = r.value
  rows.push({
    label: "LivePhoto の値",
    value: JSON.stringify({
      width: live.width, height: live.height, duration: live.duration, stillTime: live.stillTime,
      reencoded: live.reencoded, assetIdentifier: live.assetIdentifier,
      image: String(live.imagePath).split("/").pop(), video: String(live.videoPath).split("/").pop(),
    }),
  })

  // 動画（.mov）に入っているメタデータ
  await step(rows, "動画のメタデータ", async () => {
    const a = new G.AVAsset(live.videoPath)
    const meta = await a.loadMetadata()
    const tracks = await a.loadTracks()
    const out: any = {
      metadata: (meta ?? []).map((m: any) => {
        const o: any = {}
        for (const k of members(m)) {
          try { const v = m[k]; if (typeof v !== "function") o[k] = v } catch {}
        }
        return o
      }),
      tracks: [],
    }
    for (const t of tracks ?? []) {
      const info: any = { type: t.mediaType }
      try { info.size = await t.loadNaturalSize() } catch {}
      try { info.fps = await t.loadNominalFrameRate() } catch {}
      out.tracks.push(info)
    }
    try { a.dispose() } catch {}
    rows.push({ label: "動画のメタデータ（全文）", value: JSON.stringify(out) })
    return `${out.metadata.length} 件、トラック ${out.tracks.length} 本`
  })

  // 静止画に入っているメタデータ
  await step(rows, "静止画のメタデータ", async () => {
    const md = await G.ImageIO.readMetadata(live.imagePath)
    rows.push({ label: "静止画のメタデータ（全文）", value: JSON.stringify(md) })
    return "OK"
  })
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 4">
        <Section footer={<Text>この内容はクリップボードにコピー済みです</Text>}>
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
