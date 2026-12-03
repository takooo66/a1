// 調査用スクリプト（第12弾）
// ロック画面の Live 壁紙には、.mov の中の「live-photo-info」などのメタデータのトラックが要るらしい
// （TouSC/Video2LivePhoto も、ひな形の .mov からこのトラックを写して作っている）。
// ロック画面で動いた Live Photos の .mov をひな形にして、映像だけ自分の動画と入れ替えた F を作る

import * as S from "scripting"
import { HTML } from "./pattern"
import { buildLiveMov, readIdentifier } from "./movbuild"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const M: any = S
const G: any = globalThis

type Row = { label: string; value: string }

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
  if (typeof v !== "object") return `${typeof v} ${String(v).slice(0, 3000)}`
  let json = ""
  try { json = JSON.stringify(v).slice(0, 300) } catch {}
  const arr = Array.isArray(v) ? ` 配列(${v.length})` : ""
  return `object${arr} [${Array.isArray(v) ? "" : members(v).join(", ")}] ${json}`
}

async function step(rows: Row[], label: string, fn: () => any): Promise<{ ok: boolean; value?: any }> {
  const t0 = Date.now()
  try {
    const v = await fn()
    rows.push({ label, value: `OK ${Date.now() - t0}ms → ${show(v)}` })
    return { ok: true, value: v }
  } catch (e: any) {
    rows.push({ label, value: `失敗 → ${e?.message ?? e}` })
    return { ok: false }
  }
}

// メタデータの値を文字列にする（Promise のこともあるので待つ）
async function valueOf(x: any): Promise<string> {
  try {
    if (x && typeof x.then === "function") x = await x
    if (x === undefined || x === null) return String(x)
    if (typeof x !== "object") return String(x)
    const s = JSON.stringify(x)
    return s === "{}" ? `[${members(x).join(",")}] ${String(x)}` : s
  } catch (e: any) {
    return `読めない: ${e?.message ?? e}`
  }
}

async function dumpVideo(rows: Row[], label: string, path: string) {
  const a = new G.AVAsset(path)
  try {
    const dur = await a.loadDuration()
    rows.push({ label: `${label} 長さ`, value: await valueOf(dur) })
    for (const t of (await a.loadTracks()) ?? []) {
      const info: any = { type: t.mediaType }
      for (const k of ["loadNaturalSize", "loadNominalFrameRate", "loadTimeRange", "loadEstimatedDataRate", "loadPreferredTransform", "loadFormatDescriptions", "loadMetadata"]) {
        if (typeof t[k] === "function") {
          try { info[k.replace("load", "")] = await valueOf(await t[k]()) } catch (e: any) { info[k] = `失敗 ${e?.message ?? e}` }
        }
      }
      rows.push({ label: `${label} トラック`, value: JSON.stringify(info) })
    }
    const meta = (await a.loadMetadata()) ?? []
    for (const m of meta) {
      const o: any = {}
      for (const k of members(m)) {
        try { const v = m[k]; if (typeof v !== "function") o[k] = await valueOf(v) } catch {}
      }
      rows.push({ label: `${label} メタデータ`, value: JSON.stringify(o) })
    }
  } finally {
    try { a.dispose() } catch {}
  }
}

// ---- バイト列を調べる道具 ----
function bytesOf(x: any): Uint8Array {
  if (x instanceof Uint8Array) return x
  if (x instanceof ArrayBuffer) return new Uint8Array(x)
  if (Array.isArray(x)) return Uint8Array.from(x)
  if (x && typeof x.length === "number") return Uint8Array.from(x as ArrayLike<number>)
  throw new Error("バイト列ではない: " + show(x))
}

function hex(b: Uint8Array): string {
  return [...b].map((v) => v.toString(16).padStart(2, "0")).join("")
}

function head(x: any): string {
  const b = bytesOf(x)
  return `${b.length} バイト / 先頭 ${hex(b.subarray(0, 16))} / ${String.fromCharCode(...b.subarray(4, 12))}`
}

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "udta", "edts", "dinf", "meta", "ilst", "tref"])

// MOV のボックス構造を、大事な値と一緒に書き出す
function boxTree(x: any): string {
  const b = bytesOf(x)
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
  const cc = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  const out: string[] = [`全体 ${b.length} バイト`]
  const walk = (from: number, to: number, depth: number, parent: string) => {
    let o = from
    while (o + 8 <= to && out.length < 400) {
      let size = u32(o)
      let hdr = 8
      if (size === 1) { size = u32(o + 12); hdr = 16 } else if (size === 0) size = to - o
      if (size < 8 || o + size > to) { out.push(`${"  ".repeat(depth)}?? @${o}`); break }
      const t = cc(o + 4)
      let extra = ""
      if (t === "ftyp") extra = " " + cc(o + 8) + " " + Array.from({ length: Math.max(0, (size - 16) / 4) }, (_, i) => cc(o + 16 + i * 4)).join(",")
      if (t === "keys") {
        const n = u32(o + 12)
        let k = o + 16
        const names: string[] = []
        for (let i = 0; i < n && k < o + size; i++) { const s = u32(k); names.push(new TextDecoder().decode(b.subarray(k + 8, k + s))); k += s }
        extra = " " + names.join(" | ")
      }
      if (parent === "ilst" && cc(o + 12) === "data") {
        // ilst の中身: 型と値
        const type = u32(o + 16)
        const val = b.subarray(o + 24, o + size)
        extra = ` 型${type} ` + (type === 1 ? new TextDecoder().decode(val) : hex(val))
      }
      if (t === "hdlr") extra = " " + cc(o + 16)
      if (t === "stsd") extra = " " + cc(o + 20)
      if (t === "tkhd") extra = ` w=${u32(o + size - 8) / 65536} h=${u32(o + size - 4) / 65536}`
      if (t === "mvhd" || t === "mdhd") extra = b[o + 8] === 0 ? ` scale=${u32(o + 20)} dur=${u32(o + 24)}` : " v1"
      if (t === "stts") extra = ` n=${u32(o + 12)} ` + Array.from({ length: Math.min(u32(o + 12), 4) }, (_, i) => `${u32(o + 16 + i * 8)}x${u32(o + 20 + i * 8)}`).join(",")
      if (t === "stsz") extra = ` count=${u32(o + 16)}`
      if (t === "elst") extra = " " + hex(b.subarray(o + 8, o + size))
      if (t === "stsd" && size < 400) extra += " " + hex(b.subarray(o + 16, o + size)).slice(0, 600)
      out.push(`${"  ".repeat(depth)}${t} ${size}${extra}`)
      if (CONTAINERS.has(t) && parent !== "ilst") {
        let start = o + hdr
        if (t === "meta") { const f = cc(o + hdr + 4); if (f !== "hdlr" && f !== "keys") start += 4 }
        walk(start, o + size, depth + 1, t)
      }
      o += size
    }
  }
  walk(0, b.length, 0, "")
  return out.join("\n")
}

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

// ひな形（ロック画面で動いた Live Photos の .mov）を用意する。2 回目からは保存したものを使う
async function loadTemplate(rows: Row[]): Promise<Uint8Array | undefined> {
  const dir = G.FileManager.documentsDirectory
  rows.push({ label: "保存先フォルダ", value: String(dir) })
  if (!dir) {
    rows.push({ label: "FileManager の中身", value: members(G.FileManager).join(", ") })
    return
  }
  const templatePath = `${dir}/live-template.mov`
  try {
    if (await G.FileManager.exists(templatePath)) {
      const b = await readBytes(templatePath)
      rows.push({ label: "ひな形", value: `保存済みのものを使う ${b.length} バイト` })
      return b
    }
  } catch {}
  await G.Dialog?.alert?.({ title: "ひな形を選んでください", message: "ロック画面で動いた Live Photos（intoLive で作ったもの）を 1 枚選んでください。最初の 1 回だけです" })
  const r = await step(rows, "Photos.pick", () => G.Photos.pick({ mode: "livePhotos", limit: 1 }))
  const one = Array.isArray(r.value) ? r.value[0] : r.value
  if (!one) return
  const live = await one.livePhoto()
  const res = await live.getAssetResources()
  const mov = (res ?? []).find((x: any) => /movie/.test(x.contentType))
  if (!mov) {
    rows.push({ label: "ひな形", value: "動画が見つからない" })
    return
  }
  const bytes: Uint8Array = mov.data.toUint8Array()
  await step(rows, "ひな形を保存", () => writeBytes(templatePath, bytes))
  return bytes
}

// 1080x1920・1 秒・60 コマの mp4 を作る。アニメーションは 3 倍速で 3 秒分
async function encode(rows: Row[]): Promise<Uint8Array | undefined> {
  const c = new G.WebViewController()
  try {
    await c.loadHTML(HTML)
    await sleep(300)
    await c.evaluateJavaScript(`return encodeVideo(${Math.floor(Math.random() * 1e9)}, 1080, 1920, 1, 60, { scale: 3 })`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 60000) {
      await sleep(300)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    const r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ" }
    rows.push({ label: "動画づくり", value: r.ok ? `OK ${r.mime} ${r.frames}コマ ${(r.size / 1e6).toFixed(2)}MB` : `失敗 ${r.error}` })
    if (r.ok) return G.Data.fromBase64String(r.video).toUint8Array()
  } finally {
    try { c.dispose() } catch {}
  }
}

async function probe(): Promise<Row[]> {
  const rows: Row[] = []
  const template = await loadTemplate(rows)
  if (!template) return rows
  rows.push({ label: "ひな形の content.identifier", value: String(readIdentifier(template)) })

  const mp4 = await encode(rows)
  if (!mp4) return rows
  const mp4Path = `${G.FileManager.temporaryDirectory}/live_probe12.mp4`
  await writeBytes(mp4Path, mp4)

  // 静止画（makerApple 17 付き）と識別子は createFromVideo に作ってもらう
  const lp = (await step(rows, "createFromVideo", () => G.LivePhoto.createFromVideo({ videoPath: mp4Path }))).value
  if (!lp) return rows

  // 動画だけ、ひな形のメタデータのトラック付きのものに差し替える
  const built = await step(rows, "ひな形と合体", async () => {
    const r = buildLiveMov(template, mp4, lp.assetIdentifier)
    await writeBytes(lp.videoPath, r.bytes)
    return JSON.stringify(r.info) + ` ${r.bytes.length} バイト`
  })
  if (!built.ok) return rows
  await step(rows, "合体した動画の確認", async () => {
    const b = await readBytes(lp.videoPath)
    return `識別子 ${readIdentifier(b)}\n` + boxTree(b)
  })
  await step(rows, "F を写真に保存", () => G.Photos.saveLivePhoto(lp))
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 12">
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
