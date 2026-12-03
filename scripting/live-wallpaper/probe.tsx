// 調査用スクリプト（第5弾）
// コマを 1 枚ずつ描いて動画にする → LivePhoto を 2 つ作って写真に保存する
//   A: そのまま
//   B: 動画に vitality-score などのメタデータを書き足したもの
// どちらがロック画面の Live 壁紙で動くかを比べる

import * as S from "scripting"
import { HTML } from "./pattern"
import { VITALITY, addMetadata, readMetaKeys } from "./movmeta"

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

async function step<T>(rows: Row[], label: string, fn: () => Promise<T> | T, show?: (v: T) => string): Promise<T | undefined> {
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

async function readBytes(path: string): Promise<Uint8Array> {
  const v = await G.FileManager.readAsBytes(path)
  if (v instanceof Uint8Array) return v
  if (Array.isArray(v)) return new Uint8Array(v)
  const d = await G.FileManager.readAsData(path)
  return d.toUint8Array()
}

async function writeBytes(path: string, bytes: Uint8Array) {
  try {
    await G.FileManager.writeAsBytes(path, bytes)
  } catch {
    await G.FileManager.writeAsData(path, G.Data.fromUint8Array(bytes))
  }
}

async function encode(rows: Row[]): Promise<any> {
  const c = new G.WebViewController()
  try {
    await c.loadHTML(HTML)
    await sleep(300)
    const seed = Math.floor(Math.random() * 1e9)
    await c.evaluateJavaScript(`return encodeVideo(${seed}, ${WIDTH}, ${HEIGHT}, ${SECONDS}, ${FPS})`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 60000) {
      await sleep(300)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    const r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ" }
    rows.push({
      label: "動画づくり",
      value: r.ok ? `OK ${Date.now() - t0}ms ${r.mime} ${r.frames}コマ ${(r.size / 1e6).toFixed(2)}MB` : `失敗 ${r.error}`,
    })
    return r
  } finally {
    try { c.dispose() } catch {}
  }
}

async function videoInfo(path: string) {
  const a = new G.AVAsset(path)
  const tracks = await a.loadTracks()
  const out: any[] = []
  for (const t of tracks ?? []) {
    const info: any = { type: t.mediaType }
    try { info.size = await t.loadNaturalSize() } catch {}
    try { info.fps = Math.round((await t.loadNominalFrameRate()) * 10) / 10 } catch {}
    out.push(info)
  }
  try { a.dispose() } catch {}
  return JSON.stringify(out)
}

async function probe(): Promise<Row[]> {
  const rows: Row[] = []
  const r = await encode(rows)
  if (!r?.ok) return rows

  const dir = G.FileManager.temporaryDirectory
  const videoPath = `${dir}/live_probe5.mp4`
  await G.FileManager.writeAsData(videoPath, G.Data.fromBase64String(r.video))
  await step(rows, "動画の中身", () => videoInfo(videoPath), String)

  // A: そのまま
  const a = await step(rows, "A: createFromVideo", () => G.LivePhoto.createFromVideo({ videoPath }),
    (v: any) => `${v.width}x${v.height} ${Math.round(v.duration * 100) / 100}秒 stillTime=${v.stillTime} reencoded=${v.reencoded}`)
  // B: メタデータを書き足す
  const b = await step(rows, "B: createFromVideo", () => G.LivePhoto.createFromVideo({ videoPath }),
    (v: any) => `${v.width}x${v.height} ${Math.round(v.duration * 100) / 100}秒`)

  if (b) {
    await step(rows, "B: メタデータを書き足す", async () => {
      const before = await readBytes(b.videoPath)
      const after = addMetadata(before, VITALITY)
      await writeBytes(b.videoPath, after)
      const check = readMetaKeys(await readBytes(b.videoPath))
      return check.join(", ")
    }, String)
  }

  // 保存（A を先、B を後に保存するので、B が最新になる）
  if (a) await step(rows, "A を写真に保存", () => G.Photos.saveLivePhoto(a))
  if (b) await step(rows, "B を写真に保存", () => G.Photos.saveLivePhoto(b))
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 5">
        <Section footer={<Text>この内容はクリップボードにコピー済みです。写真アプリの最新 2 枚（新しい方が B、その前が A）をロック画面で試してください。</Text>}>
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
