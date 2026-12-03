// QuickTime（.mov）のメタデータ（moov/meta の keys と ilst）に項目を書き足す
// Scripting の UI に依存しないので、Node でもテストできる
//
// Live 壁紙で使われると言われている次の 2 つを足すために使う:
//   com.apple.quicktime.live-photo.vitality-score          = 1.0（float32）
//   com.apple.quicktime.live-photo.vitality-scoring-version = 4  （int64）

export type MetaValue = { kind: "float32"; value: number } | { kind: "int64"; value: number } | { kind: "utf8"; value: string }

type Box = { type: string; start: number; size: number; header: number }

function u32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
}
function setU32(b: Uint8Array, o: number, v: number) {
  b[o] = (v >>> 24) & 255
  b[o + 1] = (v >>> 16) & 255
  b[o + 2] = (v >>> 8) & 255
  b[o + 3] = v & 255
}
function fourcc(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
}
function ascii(s: string): number[] {
  return [...s].map((c) => c.charCodeAt(0))
}
function be32(v: number): number[] {
  return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
}

// [from, to) の範囲の子ボックスを並べる
function children(b: Uint8Array, from: number, to: number): Box[] {
  const out: Box[] = []
  let o = from
  while (o + 8 <= to) {
    let size = u32(b, o)
    let header = 8
    if (size === 1) {
      // 64bit サイズ（上位 32bit は 0 の前提）
      size = u32(b, o + 12)
      header = 16
    } else if (size === 0) {
      size = to - o
    }
    if (size < header || o + size > to) break
    out.push({ type: fourcc(b, o + 4), start: o, size, header })
    o += size
  }
  return out
}

function find(list: Box[], type: string): Box | undefined {
  return list.find((x) => x.type === type)
}

function encodeValue(v: MetaValue): number[] {
  if (v.kind === "utf8") return [0, 0, 0, 1, ...[...new TextEncoder().encode(v.value)]].slice(0) // 型 1: UTF-8
  if (v.kind === "float32") {
    const dv = new DataView(new ArrayBuffer(4))
    dv.setFloat32(0, v.value, false)
    return [0, 0, 0, 23, ...new Uint8Array(dv.buffer)] // 型 23: float32（ビッグエンディアン）
  }
  const dv = new DataView(new ArrayBuffer(8))
  dv.setBigInt64(0, BigInt(v.value), false)
  return [0, 0, 0, 21, ...new Uint8Array(dv.buffer)] // 型 21: 符号付き整数（8 バイト）
}

// moov/meta（Apple の書き方）か moov/udta/meta（ffmpeg などの書き方）を探す
// parents は meta を含む親ボックス（サイズを直す必要があるもの）
function locateMeta(b: Uint8Array): { moov: Box; parents: Box[]; meta: Box; keys: Box; ilst: Box } | null {
  const moov = find(children(b, 0, b.length), "moov")
  if (!moov || moov.header !== 8) return null
  const moovKids = children(b, moov.start + 8, moov.start + moov.size)
  const candidates: { parents: Box[]; meta?: Box }[] = [{ parents: [moov], meta: find(moovKids, "meta") }]
  const udta = find(moovKids, "udta")
  if (udta) candidates.push({ parents: [moov, udta], meta: find(children(b, udta.start + 8, udta.start + udta.size), "meta") })
  for (const c of candidates) {
    if (!c.meta || c.meta.header !== 8) continue
    // QuickTime の meta はすぐ子ボックスが始まる。MP4 式（バージョン／フラグ付き）なら 4 バイト後ろから
    const first = fourcc(b, c.meta.start + 12)
    const kidsStart = c.meta.start + (first === "hdlr" || first === "keys" ? 8 : 12)
    const kids = children(b, kidsStart, c.meta.start + c.meta.size)
    const keys = find(kids, "keys")
    const ilst = find(kids, "ilst")
    if (keys && ilst) return { moov, parents: c.parents, meta: c.meta, keys, ilst }
  }
  return null
}

// 既存のキー名を読み出す（確認用）
export function readMetaKeys(bytes: Uint8Array): string[] {
  const loc = locateMeta(bytes)
  if (!loc) return []
  const keys = loc.keys
  const out: string[] = []
  const count = u32(bytes, keys.start + keys.header + 4)
  let o = keys.start + keys.header + 8
  for (let i = 0; i < count; i++) {
    const size = u32(bytes, o)
    out.push(new TextDecoder().decode(bytes.subarray(o + 8, o + size)))
    o += size
  }
  return out
}

// moov/meta に項目を足した新しいバイト列を返す（すでにあるキーは足さない）
export function addMetadata(bytes: Uint8Array, items: { key: string; value: MetaValue }[]): Uint8Array {
  const loc = locateMeta(bytes)
  if (!loc) throw new Error("moov の中に keys / ilst のある meta が見つかりません")
  const { moov, parents, meta, keys, ilst } = loc
  const mdat = find(children(bytes, 0, bytes.length), "mdat")

  const existing = readMetaKeys(bytes)
  const todo = items.filter((it) => !existing.includes(it.key))
  if (todo.length === 0) return bytes
  const count = u32(bytes, keys.start + 12)

  // keys に足すエントリ
  const keyBytes: number[] = []
  for (const it of todo) {
    const name = ascii(it.key)
    keyBytes.push(...be32(8 + name.length), ...ascii("mdta"), ...name)
  }
  // ilst に足すアイテム（ボックスの種類 = キーの番号、1 から）
  const ilstBytes: number[] = []
  todo.forEach((it, i) => {
    const val = encodeValue(it.value)
    const data = [...be32(16 + val.length - 4), ...ascii("data"), ...val.slice(0, 4), 0, 0, 0, 0, ...val.slice(4)]
    ilstBytes.push(...be32(8 + data.length), ...be32(count + i + 1), ...data)
  })

  const keysEnd = keys.start + keys.size
  const ilstEnd = ilst.start + ilst.size
  if (!(keysEnd <= ilst.start || ilstEnd <= keys.start)) throw new Error("keys と ilst が重なっています")

  // 後ろから順に差し込む
  const inserts = [
    { at: keysEnd, data: keyBytes },
    { at: ilstEnd, data: ilstBytes },
  ].sort((a, b) => b.at - a.at)
  let out = bytes
  for (const ins of inserts) {
    const next = new Uint8Array(out.length + ins.data.length)
    next.set(out.subarray(0, ins.at), 0)
    next.set(ins.data, ins.at)
    next.set(out.subarray(ins.at), ins.at + ins.data.length)
    out = next
  }
  const delta = keyBytes.length + ilstBytes.length

  // サイズと個数を直す（差し込み位置より前にあるボックスの位置は変わらない）
  setU32(out, keys.start, keys.size + keyBytes.length)
  setU32(out, keys.start + 12, count + todo.length)
  const ilstStart = ilst.start + (keys.start < ilst.start ? keyBytes.length : 0)
  setU32(out, ilstStart, ilst.size + ilstBytes.length)
  setU32(out, meta.start, meta.size + delta)
  for (const p of parents) setU32(out, p.start, p.size + delta) // moov（と udta）

  // moov が mdat より前なら、mdat がずれるのでチャンクの位置（stco / co64）を直す
  if (mdat && moov.start < mdat.start) {
    const newMoovEnd = moov.start + moov.size + delta
    for (const trak of children(out, moov.start + 8, newMoovEnd).filter((x) => x.type === "trak")) {
      const mdia = find(children(out, trak.start + 8, trak.start + trak.size), "mdia")
      const minf = mdia && find(children(out, mdia.start + 8, mdia.start + mdia.size), "minf")
      const stbl = minf && find(children(out, minf.start + 8, minf.start + minf.size), "stbl")
      if (!stbl) continue
      for (const box of children(out, stbl.start + 8, stbl.start + stbl.size)) {
        const n = u32(out, box.start + 12)
        if (box.type === "stco") {
          for (let i = 0; i < n; i++) {
            const o = box.start + 16 + i * 4
            setU32(out, o, u32(out, o) + delta)
          }
        } else if (box.type === "co64") {
          for (let i = 0; i < n; i++) {
            const o = box.start + 16 + i * 8
            const lo = u32(out, o + 4) + delta
            setU32(out, o, u32(out, o) + Math.floor(lo / 0x100000000))
            setU32(out, o + 4, lo >>> 0)
          }
        }
      }
    }
  }
  return out
}

export const VITALITY = [
  { key: "com.apple.quicktime.live-photo.vitality-score", value: { kind: "float32", value: 1.0 } as MetaValue },
  { key: "com.apple.quicktime.live-photo.vitality-scoring-version", value: { kind: "int64", value: 4 } as MetaValue },
]
