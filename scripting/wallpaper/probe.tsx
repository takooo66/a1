// 調査用スクリプト（第2弾）
// "scripting" から import できるもの、Intent / Script / Photos / FileManager などのメンバーを調べ、
// 実際に壁紙を1枚作ってプレビューする。結果はクリップボードにもコピーする

import * as S from "scripting"
import { makeWallpaper } from "./make"

const { Image, List, Navigation, NavigationStack, Section, Text } = S as any
const G: any = globalThis
const M: any = S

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

function describe(label: string, obj: any): Row {
  if (obj === undefined) return { label, value: "なし" }
  const m = members(obj)
  const proto = typeof obj === "function" && obj.prototype ? members(obj.prototype) : []
  return {
    label,
    value: `${typeof obj} | ${m.join(", ") || "(メンバー見えず)"}${proto.length ? ` | インスタンス: ${proto.join(", ")}` : ""}`,
  }
}

async function probe() {
  const rows: Row[] = []
  rows.push({ label: '"scripting" の export', value: Object.keys(M).sort().join(", ") })
  for (const name of ["Intent", "Script", "Photos", "FileManager", "Pasteboard", "Device", "Shortcuts", "AppIntentManager", "Notification"]) {
    rows.push(describe(name, M[name] ?? G[name]))
  }
  rows.push({ label: "Script.env", value: String(M.Script?.env) })
  try {
    rows.push({ label: "FileManager.documentsDirectory", value: String(G.FileManager?.documentsDirectory) })
    rows.push({ label: "FileManager.iCloudDocumentsDirectory", value: String(G.FileManager?.iCloudDocumentsDirectory) })
  } catch {}

  let preview: any
  const t0 = Date.now()
  try {
    const wp = await makeWallpaper()
    preview = wp.image
    rows.unshift({
      label: "壁紙づくり",
      value: `OK ${Date.now() - t0}ms seed=${wp.seed} ${wp.image.width}x${wp.image.height} scale=${wp.image.scale}`,
    })
  } catch (e: any) {
    rows.unshift({ label: "壁紙づくり", value: `失敗: ${e?.message ?? e}` })
  }
  return { rows, preview }
}

function ResultView({ rows, preview }: { rows: Row[]; preview: any }) {
  return (
    <NavigationStack>
      <List navigationTitle="調査結果 2">
        {preview ? (
          <Section header={<Text>今の時刻の壁紙</Text>}>
            <Image image={preview} resizable scaleToFit frame={{ height: 360 }} />
          </Section>
        ) : null}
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
  const result = await probe()
  const text = result.rows.map((r) => `${r.label}: ${r.value}`).join("\n")
  try {
    if (G.Pasteboard?.setString) await G.Pasteboard.setString(text)
    else if (G.Clipboard?.copyString) await G.Clipboard.copyString(text)
  } catch {}
  await Navigation.present({ element: <ResultView {...result} /> })
  M.Script.exit()
}

run()
