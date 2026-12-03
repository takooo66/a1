// ロック画面の Live 壁紙で動く .mov を組み立てる
//
// ロック画面で動く Live Photos の .mov には、映像のほかに「メタデータのトラック」が入っている。
//   - com.apple.quicktime.live-photo-info（コマごとの情報。中身の形式は公開されていない）
//   - com.apple.quicktime.still-image-time ／ live-photo-still-image-transform
// これはほかのアプリからは書き出せない。そこで、実際にロック画面で動いた Live Photos の .mov を
// 「ひな形」にして、映像のトラックだけを自分で作った動画（mp4）と入れ替える。
// ひな形のメタデータのトラックと、上の階層の情報（content.identifier など）はそのまま使う。
//
// Scripting の UI に依存しないので、Node でもテストできる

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
function u64(b: Uint8Array, o: number): number {
  return u32(b, o) * 0x100000000 + u32(b, o + 4)
}
function setU64(b: Uint8Array, o: number, v: number) {
  setU32(b, o, Math.floor(v / 0x100000000))
  setU32(b, o + 4, v >>> 0)
}
function fourcc(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
}

function children(b: Uint8Array, from: number, to: number): Box[] {
  const out: Box[] = []
  let o = from
  while (o + 8 <= to) {
    let size = u32(b, o)
    let header = 8
    if (size === 1) {
      size = u64(b, o + 8)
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
function kids(b: Uint8Array, box: Box): Box[] {
  return children(b, box.start + box.header, box.start + box.size)
}
function find(list: Box[], type: string): Box | undefined {
  return list.find((x) => x.type === type)
}
function path(b: Uint8Array, box: Box, types: string[]): Box | undefined {
  let cur: Box | undefined = box
  for (const t of types) {
    if (!cur) return undefined
    cur = find(kids(b, cur), t)
  }
  return cur
}
function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
function makeBox(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length)
  setU32(out, 0, out.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(payload, 8)
  return out
}

// トラックの種類（hdlr の handler_type: vide / soun / meta など）
function handlerOf(b: Uint8Array, trak: Box): string {
  const hdlr = path(b, trak, ["mdia", "hdlr"])
  return hdlr ? fourcc(b, hdlr.start + 16) : ""
}
function trackIdOf(b: Uint8Array, trak: Box): number {
  const tkhd = find(kids(b, trak), "tkhd")!
  return u32(b, tkhd.start + 8 + (b[tkhd.start + 8] === 1 ? 20 : 12))
}
function timescaleOf(b: Uint8Array, mvhd: Box): number {
  return u32(b, mvhd.start + 8 + (b[mvhd.start + 8] === 1 ? 20 : 12))
}
function durationOf(b: Uint8Array, mvhd: Box): number {
  const v1 = b[mvhd.start + 8] === 1
  return v1 ? u64(b, mvhd.start + 8 + 24) : u32(b, mvhd.start + 8 + 16)
}

// trak を複製して、チャンクの位置（stco / co64）を map で付け替える
function remapTrak(b: Uint8Array, trak: Box, map: (offset: number) => number): Uint8Array {
  const out = b.slice(trak.start, trak.start + trak.size)
  const base = trak.start
  const stbl = path(b, trak, ["mdia", "minf", "stbl"])
  if (!stbl) return out
  for (const box of kids(b, stbl)) {
    const n = u32(b, box.start + 12)
    if (box.type === "stco") {
      for (let i = 0; i < n; i++) {
        const o = box.start + 16 + i * 4
        const v = map(u32(b, o))
        if (v > 0xffffffff) throw new Error("ファイルが大きすぎます（stco）")
        setU32(out, o - base, v)
      }
    } else if (box.type === "co64") {
      for (let i = 0; i < n; i++) {
        const o = box.start + 16 + i * 8
        setU64(out, o - base, map(u64(b, o)))
      }
    }
  }
  return out
}

// mdat の中身の位置を、新しいファイルでの位置に付け替える関数を作る
function mapper(mdats: { box: Box; newStart: number }[]): (offset: number) => number {
  return (offset: number) => {
    for (const m of mdats) {
      if (offset >= m.box.start && offset <= m.box.start + m.box.size) return offset - m.box.start + m.newStart
    }
    throw new Error(`mdat の外を指すチャンクがあります: ${offset}`)
  }
}

// moov/meta の content.identifier を書き換えた meta を作る
function rewriteIdentifier(b: Uint8Array, meta: Box, identifier: string): Uint8Array {
  const ks = kids(b, meta)
  const keys = find(ks, "keys")
  const ilst = find(ks, "ilst")
  if (!keys || !ilst) return b.slice(meta.start, meta.start + meta.size)
  // 何番目のキーか（1 から）
  const count = u32(b, keys.start + 12)
  let o = keys.start + 16
  let index = 0
  for (let i = 1; i <= count; i++) {
    const s = u32(b, o)
    const name = new TextDecoder().decode(b.subarray(o + 8, o + s))
    if (name === "com.apple.quicktime.content.identifier") index = i
    o += s
  }
  const items: Uint8Array[] = []
  for (const item of kids(b, ilst)) {
    if (u32(b, item.start + 4) === index) {
      const value = new TextEncoder().encode(identifier)
      const data = new Uint8Array(8 + value.length)
      setU32(data, 0, 1) // 型 1: UTF-8
      data.set(value, 8)
      const raw = new Uint8Array(8 + 8 + data.length)
      setU32(raw, 0, raw.length)
      setU32(raw, 4, index)
      raw.set(makeBox("data", data), 8)
      items.push(raw)
    } else {
      items.push(b.slice(item.start, item.start + item.size))
    }
  }
  const parts: Uint8Array[] = []
  // meta の中身（QuickTime 式はバージョン／フラグなし）
  const head = b.slice(meta.start + 8, ks[0].start)
  for (const k of ks) parts.push(k === ilst ? makeBox("ilst", concat(items)) : b.slice(k.start, k.start + k.size))
  return makeBox("meta", concat([head, ...parts]))
}

// still-image-time のトラックなら、編集リストの「空白」の長さを変えて、サンプルの位置を at（ムービーの時間単位）へ動かす
// 空白（media_time = -1）→ 中身 1 サンプル、という 2 つの並びのときだけ書き換える
function setStillTime(trak: Uint8Array, at: number, movieDuration: number) {
  const stsd = path(trak, { type: "trak", start: 0, size: trak.length, header: 8 }, ["mdia", "minf", "stbl", "stsd"])
  if (!stsd) return
  let text = ""
  for (let i = stsd.start; i < stsd.start + stsd.size; i++) text += String.fromCharCode(trak[i])
  if (!text.includes("still-image-time")) return
  const elst = path(trak, { type: "trak", start: 0, size: trak.length, header: 8 }, ["edts", "elst"])
  if (!elst || trak[elst.start + 8] !== 0 || u32(trak, elst.start + 12) !== 2) return
  const e0 = elst.start + 16
  const e1 = e0 + 12
  if (u32(trak, e0 + 4) !== 0xffffffff) return
  const len = u32(trak, e1)
  const v = Math.max(0, Math.min(at, movieDuration - len))
  setU32(trak, e0, v)
  // tkhd の長さ（空白＋中身）も合わせる
  const tkhd = find(children(trak, 8, trak.length), "tkhd")
  if (tkhd && trak[tkhd.start + 8] === 0) setU32(trak, tkhd.start + 8 + 20, v + len)
}

export type BuildInfo ={ templateTracks: string[]; videoTrackId: number; durationSeconds: number }

// template: ロック画面で動いた Live Photos の .mov
// video: 自分で作った動画（mp4、映像トラック 1 本）
// identifier: 静止画の makerApple 17 と同じ文字列
// stillTime（秒）を渡すと、静止画の位置（still-image-time）をそこへ動かす
export function buildLiveMov(template: Uint8Array, video: Uint8Array, identifier: string, stillTime?: number): { bytes: Uint8Array; info: BuildInfo } {
  const tTop = children(template, 0, template.length)
  const vTop = children(video, 0, video.length)
  const tMoov = find(tTop, "moov")
  const vMoov = find(vTop, "moov")
  if (!tMoov || !vMoov) throw new Error("moov が見つかりません")
  const ftyp = find(tTop, "ftyp")
  const tMdats = tTop.filter((x) => x.type === "mdat")
  const vMdats = vTop.filter((x) => x.type === "mdat")

  const tMoovKids = kids(template, tMoov)
  const tMvhd = find(tMoovKids, "mvhd")!
  const tTraks = tMoovKids.filter((x) => x.type === "trak")
  const keepTraks = tTraks.filter((t) => handlerOf(template, t) !== "vide")
  const oldVideo = tTraks.find((t) => handlerOf(template, t) === "vide")

  const vMoovKids = kids(video, vMoov)
  const vMvhd = find(vMoovKids, "mvhd")!
  const vTrak = vMoovKids.find((x) => x.type === "trak" && handlerOf(video, x) === "vide")
  if (!vTrak) throw new Error("動画に映像トラックがありません")

  // 新しいファイルの並び: ftyp | ひな形の mdat | 動画の mdat | moov
  let pos = ftyp ? ftyp.size : 0
  const tMap: { box: Box; newStart: number }[] = []
  for (const m of tMdats) {
    // ひな形の古い映像のデータは要らないが、位置の計算を簡単にするため mdat ごと持っていく
    tMap.push({ box: m, newStart: pos })
    pos += m.size
  }
  const vMap: { box: Box; newStart: number }[] = []
  for (const m of vMdats) {
    vMap.push({ box: m, newStart: pos })
    pos += m.size
  }

  // 映像トラックの番号は、ひな形の映像トラックと同じにする（なければ空いている番号）
  const usedIds = keepTraks.map((t) => trackIdOf(template, t))
  let videoId = oldVideo ? trackIdOf(template, oldVideo) : 1
  while (usedIds.includes(videoId)) videoId++

  // 映像トラック: チャンク位置を付け替え、tkhd の番号と長さ（ムービーの時間単位）を直す
  const tScale = timescaleOf(template, tMvhd)
  const vScale = timescaleOf(video, vMvhd)
  const conv = (d: number) => Math.round((d * tScale) / vScale)
  const newVideo = remapTrak(video, vTrak, mapper(vMap))
  const vt = children(newVideo, 8, newVideo.length)
  const tkhd = find(vt, "tkhd")!
  const v1 = newVideo[tkhd.start + 8] === 1
  newVideo[tkhd.start + 11] = 3 // 有効・ムービーで使う
  setU32(newVideo, tkhd.start + 8 + (v1 ? 20 : 12), videoId)
  let videoDuration = 0
  if (v1) {
    videoDuration = conv(u64(newVideo, tkhd.start + 8 + 28))
    setU64(newVideo, tkhd.start + 8 + 28, videoDuration)
  } else {
    videoDuration = conv(u32(newVideo, tkhd.start + 8 + 20))
    setU32(newVideo, tkhd.start + 8 + 20, videoDuration)
  }
  const edts = find(vt, "edts")
  const elst = edts && find(children(newVideo, edts.start + 8, edts.start + edts.size), "elst")
  if (elst) {
    const ev1 = newVideo[elst.start + 8] === 1
    const n = u32(newVideo, elst.start + 12)
    for (let i = 0; i < n; i++) {
      const o = elst.start + 16 + i * (ev1 ? 20 : 12)
      if (ev1) setU64(newVideo, o, conv(u64(newVideo, o)))
      else setU32(newVideo, o, conv(u32(newVideo, o)))
    }
  }

  // mvhd: 長さと次のトラック番号
  const mvhd = template.slice(tMvhd.start, tMvhd.start + tMvhd.size)
  const mv1 = mvhd[8] === 1
  const movieDuration = Math.max(durationOf(template, tMvhd), videoDuration)
  if (mv1) setU64(mvhd, 8 + 24, movieDuration)
  else setU32(mvhd, 8 + 16, movieDuration)
  setU32(mvhd, mvhd.length - 4, Math.max(videoId, ...usedIds) + 1)

  const tMapper = mapper(tMap)
  const moovParts: Uint8Array[] = [mvhd]
  let videoPlaced = false
  for (const k of tMoovKids) {
    if (k.type === "mvhd") continue
    if (k.type === "trak") {
      if (handlerOf(template, k) === "vide") {
        if (!videoPlaced) moovParts.push(newVideo)
        videoPlaced = true
      } else {
        const trak = remapTrak(template, k, tMapper)
        if (stillTime !== undefined) setStillTime(trak, Math.round(stillTime * tScale), movieDuration)
        moovParts.push(trak)
      }
      continue
    }
    if (k.type === "meta") {
      moovParts.push(rewriteIdentifier(template, k, identifier))
      continue
    }
    moovParts.push(template.slice(k.start, k.start + k.size))
  }
  if (!videoPlaced) moovParts.splice(1, 0, newVideo)

  const bytes = concat([
    ftyp ? template.slice(ftyp.start, ftyp.start + ftyp.size) : new Uint8Array(0),
    ...tMdats.map((m) => template.slice(m.start, m.start + m.size)),
    ...vMdats.map((m) => video.slice(m.start, m.start + m.size)),
    makeBox("moov", concat(moovParts)),
  ])
  return {
    bytes,
    info: {
      templateTracks: tTraks.map((t) => `${trackIdOf(template, t)}:${handlerOf(template, t)}`),
      videoTrackId: videoId,
      durationSeconds: movieDuration / tScale,
    },
  }
}

// ひな形の .mov から content.identifier を読む（確認用）
export function readIdentifier(bytes: Uint8Array): string | null {
  const moov = find(children(bytes, 0, bytes.length), "moov")
  const meta = moov && find(kids(bytes, moov), "meta")
  if (!meta) return null
  const ks = kids(bytes, meta)
  const keys = find(ks, "keys")
  const ilst = find(ks, "ilst")
  if (!keys || !ilst) return null
  const count = u32(bytes, keys.start + 12)
  let o = keys.start + 16
  for (let i = 1; i <= count; i++) {
    const s = u32(bytes, o)
    if (new TextDecoder().decode(bytes.subarray(o + 8, o + s)) === "com.apple.quicktime.content.identifier") {
      for (const item of kids(bytes, ilst)) {
        if (u32(bytes, item.start + 4) === i) return new TextDecoder().decode(bytes.subarray(item.start + 24, item.start + item.size))
      }
    }
    o += s
  }
  return null
}
