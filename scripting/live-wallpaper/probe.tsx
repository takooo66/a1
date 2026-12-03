// 調査用スクリプト（第6弾）
// ロック画面で動いた Live Photos（intoLive で作ったもの）を選んでもらい、
// 動画と静止画のメタデータを全部書き出す。自分で作ったものと比べるため

import * as S from "scripting"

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
  if (typeof v !== "object") return `${typeof v} ${String(v).slice(0, 120)}`
  let json = ""
  try { json = JSON.stringify(v).slice(0, 300) } catch {}
  const arr = Array.isArray(v) ? ` 配列(${v.length})` : ""
  return `object${arr} [${members(v).join(", ")}] ${json}`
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

async function probe(): Promise<Row[]> {
  const rows: Row[] = []

  // 1. わざと空で呼んで、必要な引数をエラーメッセージから探る（何も作られない）
  await step(rows, "ヒント: LivePhoto.from()", () => G.LivePhoto.from())
  await step(rows, "ヒント: LivePhoto.from({})", () => G.LivePhoto.from({}))
  await step(rows, "ヒント: Photos.fetchAssets({})", () => G.Photos.fetchAssets({}))

  // 2. 写真を 1 枚選んでもらう
  await G.Dialog?.alert?.({ title: "写真を選んでください", message: "ロック画面で動いた Live Photos（intoLive で作ったもの）を 1 枚選んでください" })
  let picked: any
  for (const [label, fn] of [
    ["Photos.pick({ mode: \"livePhotos\", limit: 1 })", () => G.Photos.pick({ mode: "livePhotos", limit: 1 })],
    ["Photos.pick()", () => G.Photos.pick()],
    ["Photos.pickPhotos(1)", () => G.Photos.pickPhotos(1)],
  ] as [string, () => any][]) {
    const r = await step(rows, label, fn)
    if (r.ok && r.value && (!Array.isArray(r.value) || r.value.length)) { picked = r.value; break }
  }
  if (!picked) return rows
  const one = Array.isArray(picked) ? picked[0] : picked
  rows.push({ label: "選んだもの", value: show(one) })

  // 3. 選んだものから LivePhoto を取り出す（書き方を順に試す）
  const id = one?.assetIdentifier ?? one?.localIdentifier ?? one?.identifier
  const tries: [string, () => any][] = [
    ["LivePhoto.from(選んだもの)", () => G.LivePhoto.from(one)],
    ["LivePhoto.from({ pickerResult })", () => G.LivePhoto.from({ pickerResult: one })],
    ["LivePhoto.from({ result })", () => G.LivePhoto.from({ result: one })],
  ]
  if (id) {
    tries.push(["LivePhoto.from(識別子)", () => G.LivePhoto.from(id)])
    tries.push(["LivePhoto.from({ assetIdentifier })", () => G.LivePhoto.from({ assetIdentifier: id })])
    tries.push(["LivePhoto.from({ localIdentifier })", () => G.LivePhoto.from({ localIdentifier: id })])
  }
  if (one?.itemProvider) tries.push(["LivePhoto.from(itemProvider)", () => G.LivePhoto.from(one.itemProvider)])
  let live: any
  for (const [label, fn] of tries) {
    const r = await step(rows, label, fn)
    if (r.ok && r.value) { live = r.value; break }
  }
  if (!live) return rows
  rows.push({ label: "LivePhoto の値", value: show(live) })

  // 4. 中身を書き出す
  if (typeof live.videoPath === "string") await dumpVideo(rows, "動画", live.videoPath)
  if (typeof live.imagePath === "string") {
    await step(rows, "静止画のメタデータ", async () => JSON.stringify(await G.ImageIO.readMetadata(live.imagePath)))
  }
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 6">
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
