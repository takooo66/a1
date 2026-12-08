// ウィジェットの模様を GIF か動画（mp4）にして、写真アプリに保存する（アプリ内で実行したときに index.tsx から使う）
// 描くのは WebView の canvas（capturehtml.ts。gold-widget-capture/capture.js から自動生成）。
// 玉の流れがちょうど 1 周する長さでループする（夜なら 12 秒など）

import { CAPTURE_HTML } from "./capturehtml"
import { Drawing } from "./pattern"

const G: any = globalThis

export type CaptureFormat = "gif" | "mp4" | "still"
export type CaptureOptions = {
  format: CaptureFormat
  scale?: number // 何倍の大きさで描くか（中サイズのウィジェットで 2 なら 676×316）
  fps?: number
  loops?: number // 動画で何回くり返すか
  onProgress?: (x: number) => void // 0〜1
}
export type CaptureResult = { bytes: Uint8Array | null; still: string; seconds: number; frames: number; width: number; height: number }

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function capture(d: Drawing, opts: CaptureOptions): Promise<CaptureResult> {
  const c = new G.WebViewController()
  try {
    await c.loadHTML(CAPTURE_HTML)
    await sleep(200)
    const o = { format: opts.format, scale: opts.scale ?? 2, fps: opts.fps ?? 25, loops: opts.loops ?? 3 }
    await c.evaluateJavaScript(`return startCapture(${JSON.stringify(JSON.stringify(d))}, ${JSON.stringify(o)})`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 180000) {
      await sleep(300)
      raw = await c.evaluateJavaScript("return window.__capResult")
      if (!raw && opts.onProgress) {
        const p = await c.evaluateJavaScript("return window.__capProgress")
        if (typeof p === "number") opts.onProgress(p)
      }
    }
    const r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ（3 分）" }
    if (!r.ok) throw new Error(r.error)
    const bytes = r.data ? G.Data.fromBase64String(r.data).toUint8Array() : null
    return { bytes, still: r.still, seconds: r.seconds, frames: r.frames, width: r.width, height: r.height }
  } finally {
    try { c.dispose() } catch {}
  }
}

async function writeBytes(path: string, bytes: Uint8Array) {
  try {
    await G.FileManager.writeAsBytes(path, bytes)
  } catch {
    await G.FileManager.writeAsData(path, G.Data.fromUint8Array(bytes))
  }
}

// 写真アプリに保存する。GIF は写真として（動く GIF のまま）、mp4 はビデオとして
export async function saveToPhotos(bytes: Uint8Array, format: "gif" | "mp4"): Promise<void> {
  const name = `gold-widget-${Date.now()}.${format}`
  const path = `${G.FileManager.temporaryDirectory}/${name}`
  await writeBytes(path, bytes)
  const save = (x: any, o: any) => (format === "gif" ? G.Photos.savePhoto(x, o) : G.Photos.saveVideo(x, o))
  let ok: any
  try {
    ok = await save(path, { fileName: name })
  } catch {
    // ファイルの場所で受け付けないときは、中身（Data）で渡す
    ok = await save(G.Data.fromUint8Array(bytes), { fileName: name })
  }
  if (ok === false) throw new Error("写真アプリに保存できませんでした（写真へのアクセスの許可を確かめてください）")
}
