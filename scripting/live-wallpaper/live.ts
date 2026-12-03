// ロック画面の Live 壁紙で動く Live Photos を作る
//   1. gold.ts / pattern.ts の HTML で、模様のアニメーションを 1080x1920・1 秒・60 コマの mp4 にする
//   2. LivePhoto.createFromVideo で、静止画（ペアの印つき）と識別子を作ってもらう
//      静止画は動画の最後のほう（完成した模様）から取る
//   3. 動画だけ、ひな形の .mov（ロック画面で動いた Live Photos）のメタデータのトラック付きに作り直す
//      （movbuild.ts。ひな形は最初の 1 回だけ写真から選んで保存する）

import { HTML as PASTEL } from "./pattern"
import { HTML as GOLD } from "./gold"
import { buildLiveMov } from "./movbuild"

const G: any = globalThis

// 模様の種類。"gold"（金の線。時間帯で色が変わる）か "pastel"（パステルのタイル）
export const STYLE: "gold" | "pastel" = "gold"

const WIDTH = 1080
const HEIGHT = 1920
const SECONDS = 1
const FPS = 60
const FIT = 0.95 // 動画の 95% までに模様が組み上がる。最後はゆっくり減速して止まる
const STILL_TIME = 0.95 // 静止画（止まっているときに見える絵）を取る位置。完成した模様にする
// .mov の still-image-time はひな形のまま（0.5 秒）にしておく。0.95 秒に動かすとロック画面で動かなくなった（第13弾）

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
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

function templatePath(): string {
  return `${G.FileManager.documentsDirectory}/live-template.mov`
}

export async function hasTemplate(): Promise<boolean> {
  try {
    return await G.FileManager.exists(templatePath())
  } catch {
    return false
  }
}

// ひな形を写真から選んで保存する（アプリ内で実行したときだけ）
export async function pickTemplate(): Promise<boolean> {
  const picked = await G.Photos.pick({ mode: "livePhotos", limit: 1 })
  const one = Array.isArray(picked) ? picked[0] : picked
  if (!one) return false
  const live = await one.livePhoto()
  const res = (await live.getAssetResources()) ?? []
  const mov = res.find((x: any) => /movie/.test(x.contentType))
  if (!mov) throw new Error("選んだ写真に動画が入っていません。Live Photos を選んでください")
  await writeBytes(templatePath(), mov.data.toUint8Array())
  return true
}

async function encode(seed: number, fit: number, style: string, start: number, motion: string | null, hour: number): Promise<Uint8Array> {
  const c = new G.WebViewController()
  try {
    await c.loadHTML(style === "pastel" ? PASTEL : GOLD)
    await sleep(300)
    await c.evaluateJavaScript(`return encodeVideo(${seed}, ${WIDTH}, ${HEIGHT}, ${SECONDS}, ${FPS}, { fit: ${fit}, ease: true, start: ${start}, motion: ${JSON.stringify(motion)}, hour: ${hour} })`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 60000) {
      await sleep(300)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    const r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ" }
    if (!r.ok) throw new Error(`動画づくりに失敗: ${r.error}`)
    return G.Data.fromBase64String(r.video).toUint8Array()
  } finally {
    try { c.dispose() } catch {}
  }
}

export type LiveResult = { seed: number; imagePath: string; videoPath: string; stillTime: number; livePhoto: any }

// 調べるときに変えられる設定
//   fit: 動画のこの割合までに組み上がる
//   imageStill: 静止画を取る位置（秒）
//   trackStill: .mov の still-image-time の位置（秒）。null ならひな形のまま
//   style: 模様の種類（なければ STYLE）
//   start: アニメーションを始める位置（秒）
//   motion: "ripple"（時計から波紋のように星が回る）、"stars"（星が回るだけ）、"shimmer"（それに光の帯も通る）、null（組み上がる）。gold の既定は "ripple"
export type LiveOptions = {
  fit?: number
  imageStill?: number
  trackStill?: number | null
  style?: "gold" | "pastel"
  start?: number
  motion?: "ripple" | "stars" | "shimmer" | null
  hour?: number // 色のテーマを決める時刻（なければ今の時刻）
}

// Live Photos を 1 つ作る（写真への保存はしない）
export async function makeLive(seed = Math.floor(Math.random() * 0x100000000), opts: LiveOptions = {}): Promise<LiveResult> {
  if (!(await hasTemplate())) {
    throw new Error("ひな形がありません。Scripting で LiveWallpaper を一度実行して、ロック画面で動く Live Photos を選んでください")
  }
  const template = await readBytes(templatePath())
  const style = opts.style ?? STYLE
  // ロック画面は、完成した模様（静止画）→ 動画の最初のコマ →… と切り替える。
  // 組み上がる動きだと、最初に模様が消えて見えて不自然なので、gold は「完成した模様のまま動く」を既定にする（第14弾）
  const motion = opts.motion !== undefined ? opts.motion : style === "gold" ? "ripple" : null
  const mp4 = await encode(seed, opts.fit ?? FIT, style, opts.start ?? 0, motion, opts.hour ?? new Date().getHours())
  const mp4Path = `${G.FileManager.temporaryDirectory}/live-wallpaper.mp4`
  await writeBytes(mp4Path, mp4)
  const imageStill = opts.imageStill ?? STILL_TIME
  const lp = await G.LivePhoto.createFromVideo({ videoPath: mp4Path, stillTime: imageStill })
  const stillTime = typeof lp.stillTime === "number" ? lp.stillTime : imageStill
  const trackStill = opts.trackStill === undefined ? null : opts.trackStill
  const built = buildLiveMov(template, mp4, lp.assetIdentifier, trackStill ?? undefined)
  await writeBytes(lp.videoPath, built.bytes)
  return { seed, imagePath: lp.imagePath, videoPath: lp.videoPath, stillTime, livePhoto: lp }
}

// 作って写真に保存する
export async function makeAndSave(opts: LiveOptions = {}): Promise<LiveResult> {
  // 写真への保存は、電池が少ないときなどに中断されることがあるので 1 回だけやり直す
  const r = await makeLive(undefined, opts)
  try {
    await G.Photos.saveLivePhoto(r.livePhoto)
  } catch {
    await sleep(1000)
    await G.Photos.saveLivePhoto(r.livePhoto)
  }
  return r
}
