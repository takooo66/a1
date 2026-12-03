// 調査用スクリプト: この iPhone の Scripting で、壁紙づくりに使えそうな API を調べる
// 実行すると結果を一覧で表示し、同じ内容をクリップボードにもコピーする

import {
  Image,
  List,
  Navigation,
  NavigationStack,
  Script,
  Section,
  Text,
} from "scripting"
import { HEIGHT, HTML, WIDTH, seedFor } from "./render"

const G: any = globalThis

type Row = { label: string; value: string }

function describe(name: string): Row[] {
  const obj = G[name]
  if (obj === undefined) return [{ label: name, value: "なし" }]
  const rows: Row[] = [{ label: name, value: typeof obj }]
  try {
    const own = Object.getOwnPropertyNames(obj).filter((k) => !["length", "name", "prototype", "caller", "arguments"].includes(k))
    if (own.length) rows.push({ label: `${name} の静的メンバー`, value: own.sort().join(", ") })
    if (obj.prototype) {
      const proto = Object.getOwnPropertyNames(obj.prototype).filter((k) => k !== "constructor")
      if (proto.length) rows.push({ label: `${name} のメソッド`, value: proto.sort().join(", ") })
    }
  } catch (e: any) {
    rows.push({ label: `${name} の中身`, value: `読めない: ${e?.message ?? e}` })
  }
  return rows
}

function short(v: any): string {
  if (v === undefined) return "undefined"
  if (v === null) return "null"
  if (typeof v === "string") return `string(${v.length}文字) ${v.slice(0, 40)}…`
  try {
    return `${typeof v} ${JSON.stringify(v).slice(0, 60)}`
  } catch {
    return typeof v
  }
}

async function tryStep<T>(rows: Row[], label: string, fn: () => Promise<T>): Promise<T | undefined> {
  const t0 = Date.now()
  try {
    const v = await fn()
    rows.push({ label, value: `OK ${Date.now() - t0}ms → ${short(v)}` })
    return v
  } catch (e: any) {
    rows.push({ label, value: `失敗 ${Date.now() - t0}ms → ${e?.message ?? e}` })
    return undefined
  }
}

async function probe(): Promise<{ apis: Row[]; steps: Row[]; preview: any }> {
  const apis: Row[] = []
  for (const name of [
    "WebViewController", "UIImage", "Data", "Photos", "FileManager", "Intent",
    "Script", "Pasteboard", "Clipboard", "Shortcuts", "Notification", "Device",
  ]) {
    apis.push(...describe(name))
  }
  apis.push({ label: "Script.env など", value: short({ env: G.Script?.env, name: G.Script?.name }) })

  const steps: Row[] = []
  let preview: any = undefined
  const now = new Date()
  const call = `renderWallpaper(${seedFor(now)}, ${now.getHours()}, ${WIDTH}, ${HEIGHT})`

  if (typeof G.WebViewController === "function") {
    const c = new G.WebViewController()
    await tryStep(steps, "loadHTML", () => c.loadHTML(HTML))
    await new Promise((r) => setTimeout(r, 500))
    // 書き方を何通りか試す
    let url: any = await tryStep(steps, "evaluateJavaScript（式）", () => c.evaluateJavaScript(call))
    if (typeof url !== "string") {
      url = await tryStep(steps, "evaluateJavaScript（return 付き）", () => c.evaluateJavaScript(`return ${call}`))
    }
    if (typeof url !== "string" && typeof c.callJavaScript === "function") {
      url = await tryStep(steps, "callJavaScript", () => c.callJavaScript(`return ${call}`))
    }
    try { c.dispose() } catch {}

    if (typeof url === "string" && url.startsWith("data:image/png;base64,")) {
      const b64 = url.slice("data:image/png;base64,".length)
      steps.push({ label: "PNG データ", value: `${(b64.length / 1e6).toFixed(2)}MB（base64）` })
      if (G.UIImage?.fromBase64String) {
        preview = await tryStep(steps, "UIImage.fromBase64String", async () => G.UIImage.fromBase64String(b64))
      }
      if (!preview && G.Data?.fromBase64String && G.UIImage?.fromData) {
        preview = await tryStep(steps, "Data.fromBase64String → UIImage.fromData", async () =>
          G.UIImage.fromData(G.Data.fromBase64String(b64)),
        )
      }
      if (G.FileManager) {
        const dir = G.FileManager.documentsDirectory ?? G.FileManager.temporaryDirectory
        steps.push({ label: "FileManager のフォルダ", value: short(dir) })
      }
    }
  } else {
    steps.push({ label: "WebViewController", value: "ないので画像を作れません" })
  }

  return { apis, steps, preview }
}

function ResultView({ apis, steps, preview }: { apis: Row[]; steps: Row[]; preview: any }) {
  return (
    <NavigationStack>
      <List navigationTitle="調査結果">
        <Section header={<Text>画像づくりの手順</Text>}>
          {steps.map((r) => (
            <Text font="footnote">{`${r.label}: ${r.value}`}</Text>
          ))}
        </Section>
        {preview ? (
          <Section header={<Text>できた画像</Text>}>
            <Image image={preview} resizable scaleToFit frame={{ height: 300 }} />
          </Section>
        ) : null}
        <Section header={<Text>使える API</Text>} footer={<Text>この内容はクリップボードにコピー済みです</Text>}>
          {apis.map((r) => (
            <Text font="footnote">{`${r.label}: ${r.value}`}</Text>
          ))}
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  const result = await probe()
  const text = [...result.steps, ...result.apis].map((r) => `${r.label}: ${r.value}`).join("\n")
  try {
    if (G.Pasteboard?.setString) await G.Pasteboard.setString(text)
    else if (G.Clipboard?.copyString) await G.Clipboard.copyString(text)
  } catch {}
  await Navigation.present({ element: <ResultView {...result} /> })
  Script.exit()
}

run()
