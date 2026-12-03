// 調査用スクリプト（第10弾）
// ロック画面で動いた Live Photos（intoLive で作ったもの）を選んでもらい、
// 動画と静止画の中身を全部書き出す。自分で作ったものと比べるため
// 第6弾で、Photos.pick の結果に videoPath / imagePath が直接入っていると分かった

import * as S from "scripting"
import { HTML } from "./pattern"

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

// intoLive と同じ 1080x1920 で Live Photos を 1 枚作って保存する（C、第9弾で使用。今回は呼ばない）
function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}
async function makeC(rows: Row[]) {
  const c = new G.WebViewController()
  let r: any
  try {
    await c.loadHTML(HTML)
    await sleep(300)
    await c.evaluateJavaScript(`return encodeVideo(${Math.floor(Math.random() * 1e9)}, 1080, 1920, 3, 30)`)
    const t0 = Date.now()
    let raw: any = null
    while (!raw && Date.now() - t0 < 60000) {
      await sleep(300)
      raw = await c.evaluateJavaScript("return window.__recResult")
    }
    r = raw ? JSON.parse(raw) : { ok: false, error: "時間切れ" }
    rows.push({ label: "C: 動画づくり", value: r.ok ? `OK ${r.frames}コマ ${(r.size / 1e6).toFixed(2)}MB` : `失敗 ${r.error}` })
  } finally {
    try { c.dispose() } catch {}
  }
  if (!r?.ok) return
  const videoPath = `${G.FileManager.temporaryDirectory}/live_probe9.mp4`
  await G.FileManager.writeAsData(videoPath, G.Data.fromBase64String(r.video))
  const lp = await step(rows, "C: createFromVideo", () => G.LivePhoto.createFromVideo({ videoPath }))
  if (lp.value) await step(rows, "C を写真に保存", () => G.Photos.saveLivePhoto(lp.value))
}

async function probe(): Promise<Row[]> {
  const rows: Row[] = []

  // 1. 写真を 1 枚選んでもらう
  await G.Dialog?.alert?.({ title: "写真を選んでください", message: "ロック画面で動いた Live Photos（intoLive で作ったもの）を 1 枚選んでください" })
  const r = await step(rows, "Photos.pick({ mode: \"livePhotos\", limit: 1 })", () => G.Photos.pick({ mode: "livePhotos", limit: 1 }))
  const one = Array.isArray(r.value) ? r.value[0] : r.value
  if (!one) return rows

  // 2. 選んだものに入っているファイルをそのまま調べる
  // 第8弾: livePhoto() は getAssetResources を持つ。静止画は 1080x1920 の JPEG だった
  const lp = await step(rows, "livePhoto()", () => one.livePhoto())
  const live = lp.value
  if (live) {
    await step(rows, "livePhoto.size", () => live.size)
    const res = await step(rows, "getAssetResources()", () => live.getAssetResources())
    const list = Array.isArray(res.value) ? res.value : res.value ? [res.value] : []
    for (const [n, item] of list.entries()) {
      rows.push({ label: `リソース${n}`, value: show(item) })
      for (const k of members(item)) {
        let v: any
        try { v = item[k] } catch (e: any) { v = `読めない ${e?.message ?? e}` }
        rows.push({ label: `リソース${n}.${k}`, value: typeof v === "function" ? "関数" : show(v) })
      }
    }
    // 第9弾: リソースの data が Data なので、そこから中身を取り出す
    for (const item of list) {
      const bytes: Uint8Array = item.data.toUint8Array()
      const ext = String(item.originalFilename).split(".").pop()
      const path = `${G.FileManager.temporaryDirectory}/probe10_${Date.now()}.${ext}`
      await G.FileManager.writeAsData(path, item.data)
      if (/movie/.test(item.contentType)) {
        await step(rows, "動画のボックス構造", () => boxTree(bytes))
        try { await dumpVideo(rows, "動画", path) } catch (e: any) { rows.push({ label: "動画", value: `失敗 ${e?.message ?? e}` }) }
      } else {
        await step(rows, "静止画の先頭バイト", () => head(bytes))
        await step(rows, "静止画のメタデータ", async () => JSON.stringify(await G.ImageIO.readMetadata(path)))
      }
    }
  }
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 10">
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
