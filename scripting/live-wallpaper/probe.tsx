// 調査用スクリプト（第2弾）: Live Photos の「ペアの印」を付けられそうな API の中身を調べる
// 結果は一覧で表示し、クリップボードにもコピーする

import * as S from "scripting"

const { List, Navigation, NavigationStack, Section, Text } = S as any
const M: any = S
const G: any = globalThis

type Row = { label: string; value: string }

// オブジェクトとそのプロトタイプをたどって、メンバー名を全部集める
function members(obj: any): string[] {
  const names = new Set<string>()
  try {
    for (const k in obj) names.add(k)
  } catch {}
  let o = obj
  for (let depth = 0; o && o !== Object.prototype && o !== Function.prototype && depth < 5; depth++) {
    try {
      for (const k of Object.getOwnPropertyNames(o)) names.add(k)
    } catch {}
    o = Object.getPrototypeOf(o)
  }
  for (const k of ["length", "name", "prototype", "caller", "arguments", "constructor"]) names.delete(k)
  return [...names].sort()
}

function describe(name: string): Row {
  const obj = G[name] ?? M[name]
  if (obj === undefined) return { label: name, value: "なし" }
  const m = members(obj)
  const proto = typeof obj === "function" && obj.prototype ? members(obj.prototype) : []
  return {
    label: name,
    value: `${typeof obj} | 静的: ${m.join(", ") || "-"}${proto.length ? ` | インスタンス: ${proto.join(", ")}` : ""}`,
  }
}

function probe(): Row[] {
  const rows: Row[] = []
  for (const name of [
    "LivePhoto", "ImageIO", "AVAssetWriter", "AVAssetWriterInput", "AVMetadataItem",
    "AVAssetExportSession", "AVAsset", "AVAssetReader", "VideoEditor", "MediaComposer",
    "MediaTime", "PHAsset", "UUID",
  ]) {
    rows.push(describe(name))
  }
  // 静的メソッドの引数の数（手がかりになることがある）
  for (const name of ["LivePhoto", "ImageIO", "AVAssetWriter", "VideoEditor"]) {
    const obj = G[name]
    if (!obj) continue
    const fns = members(obj).filter((k) => {
      try { return typeof obj[k] === "function" } catch { return false }
    })
    rows.push({ label: `${name} の静的メソッドの引数の数`, value: fns.map((k) => `${k}(${obj[k].length})`).join(", ") || "-" })
  }
  return rows
}

function ResultView({ rows }: { rows: Row[] }) {
  return (
    <NavigationStack>
      <List navigationTitle="Live 調査 2">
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
  const rows = probe()
  try {
    await G.Pasteboard.setString(rows.map((r) => `${r.label}: ${r.value}`).join("\n"))
  } catch {}
  await Navigation.present({ element: <ResultView rows={rows} /> })
  M.Script.exit()
}

run()
