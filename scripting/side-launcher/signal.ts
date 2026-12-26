// ランチャー（アプリ側）から、裏で待っている intent.tsx へ、どう終わったかを伝える。
// 別々に動くので、両方から見える場所にファイルを置く

import * as S from "scripting"

const G: any = globalThis

// "home" = ホームに戻す / "app" = アプリを開いた / "close" = 閉じただけ。
// ほかの文字は、待っているショートカットに開いてもらうアプリの名前
export type Ending = string

const FILE = "side_launcher_signal.json"
const REPLY = "side_launcher_reply.json" // 受け取ったという返事
const REPLY_KEY = "side_launcher_reply"

function paths(file: string): string[] {
  const dirs: string[] = []
  // どこが両方から見えるかは版によって違うかもしれないので、あるものすべてに書く
  for (const k of ["appGroupDocumentsDirectory", "scriptsDirectory", "documentsDirectory"]) {
    try {
      const d = G.FileManager[k]
      if (typeof d === "string" && d) dirs.push(d.replace(/\/+$/, ""))
    } catch {}
  }
  return dirs.map((d) => `${d}/${file}`)
}

async function writeAll(file: string, data: any) {
  const text = JSON.stringify(data)
  await Promise.all(paths(file).map(async (p) => {
    try { await G.FileManager.writeAsString(p, text) } catch {}
  }))
}

export async function sendEnding(ending: Ending) {
  await writeAll(FILE, { ending, at: Date.now() })
}

// since より後に届いた終わり方。まだなら null
async function readEnding(since: number): Promise<{ ending: Ending; at: number } | null> {
  for (const p of paths(FILE)) {
    try {
      const s = JSON.parse(await G.FileManager.readAsString(p))
      if (s.at > since && s.ending) return s
    } catch {}
  }
  return null
}

// 終わるまで待つ。ショートカットの制限時間に入るように、limit ミリ秒であきらめる
export async function waitEnding(limit: number): Promise<Ending | "timeout"> {
  const start = Date.now()
  while (Date.now() - start < limit) {
    const e = await readEnding(start - 1000)
    if (e) {
      try { G.Storage.set(REPLY_KEY, e.at) } catch {} // ファイルを書けない版のために、両方で返事をする
      await writeAll(REPLY, { at: e.at })
      return e.ending
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  return "timeout"
}

// ---- 待っているショートカットに、アプリを開いてもらう ----

const REPLY_WAIT = 900 // この間（ミリ秒）に返事がなければ、だれも待っていない
const SWITCH_WAIT = 2500 // 返事のあと、この間にアプリが切り替わらなければ、開けなかったとみなす

// 前に頼んだときの結果。設定に出して、どこで止まったか分かるようにする
const LAST_KEY = "side_launcher_ask_last"
export const lastAsk = (): string => G.Storage.get(LAST_KEY) ?? "まだ使っていません"
function done(ok: boolean, text: string): boolean {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, "0")
  try { G.Storage.set(LAST_KEY, `${two(d.getHours())}:${two(d.getMinutes())} ${text}`) } catch {}
  return ok
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

let leftAt = 0 // 最後に裏へ回った時刻
let watching = false
function watch(): boolean {
  if (watching) return true
  try {
    const phase = ((S as any).AppEvents ?? G.AppEvents)?.scenePhase
    if (typeof phase?.addListener !== "function") return false
    phase.addListener((p: string) => { if (p === "background") leftAt = Date.now() })
    watching = true
  } catch {}
  return watching
}

// 開けたら true。だれも待っていないときや、ショートカットが何もしなかったときは false（呼ぶ側で別の方法を使う）
export async function askOpen(name: string): Promise<boolean> {
  const at = Date.now()
  const canSee = watch()
  await writeAll(FILE, { ending: name, at })
  const replied = async () => {
    try { if (G.Storage.get(REPLY_KEY) === at) return true } catch {}
    for (const p of paths(REPLY)) {
      try {
        if (JSON.parse(await G.FileManager.readAsString(p)).at === at) return true
      } catch {}
    }
    return false
  }
  while (!(await replied())) {
    if (leftAt >= at) return done(true, "開けました（返事より先に切り替わり）")
    if (Date.now() - at > REPLY_WAIT) return done(false, "待っているショートカットから返事がありませんでした")
    await sleep(50)
  }
  const from = Date.now()
  const took = `返事 ${((from - at) / 1000).toFixed(2)} 秒`
  if (!canSee) return done(true, `${took}。切り替わりは確かめられません`) // その版では、返事を信じる
  while (leftAt < at) {
    if (Date.now() - from > SWITCH_WAIT) return done(false, `${took}。でもアプリが切り替わりませんでした（「もし」の条件か中身を確認）`)
    await sleep(50)
  }
  return done(true, `開けました（${took}）`)
}
