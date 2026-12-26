// ランチャー（アプリ側）から、裏で待っている intent.tsx へ、どう終わったかを伝える。
// 別々に動くので、両方から見える場所にファイルを置く

import * as S from "scripting"

const G: any = globalThis

// "home" = ホームに戻す / "app" = アプリを開いた / "close" = 閉じただけ。
// ほかの文字は、待っているショートカットに開いてもらうアプリの名前
export type Ending = string

const FILE = "side_launcher_signal.json"
const REPLY = "side_launcher_reply.json" // 受け取ったという返事
const WAITING = "side_launcher_waiting.json" // 待っている間、書き続ける印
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

// 待っている側の様子。start = 待ち始め / beat = 最後に印を書いた時刻 / end = 待ち終わった理由
type Waiting = { start: number; beat: number; end?: string }
const BEAT = 450 // 印を書く間隔（ミリ秒）

async function readWaiting(): Promise<Waiting | null> {
  let last: Waiting | null = null
  for (const p of paths(WAITING)) {
    try {
      const w = JSON.parse(await G.FileManager.readAsString(p))
      if (typeof w.beat === "number" && w.beat > (last?.beat ?? 0)) last = w
    } catch {}
  }
  return last
}

// 終わるまで待つ。ショートカットの制限時間に入るように、limit ミリ秒であきらめる
export async function waitEnding(limit: number): Promise<Ending | "timeout"> {
  const start = Date.now()
  let beat = 0
  while (Date.now() - start < limit) {
    const e = await readEnding(start - 1000)
    if (e) {
      try { G.Storage.set(REPLY_KEY, e.at) } catch {} // ファイルを書けない版のために、両方で返事をする
      await writeAll(REPLY, { at: e.at })
      await writeAll(WAITING, { start, beat: Date.now(), end: e.ending })
      return e.ending
    }
    if (Date.now() - beat > BEAT) {
      beat = Date.now()
      await writeAll(WAITING, { start, beat })
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  await writeAll(WAITING, { start, beat: Date.now(), end: "timeout" })
  return "timeout"
}

// ---- 待っているショートカットに、アプリを開いてもらう ----

const REPLY_WAIT = 900 // この間（ミリ秒）に返事も印もなければ、だれも待っていない
const REPLY_LONG = 4000 // 待っている印があるときは、ここまで返事を待つ
const FRESH = 2000 // 印がこれより古ければ、もう待っていない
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

// 返事がなかった理由
function whyNoReply(w: Waiting | null, at: number): string {
  if (!w) return "ショートカットが待った記録がありません"
  const ago = Math.round((at - w.start) / 1000)
  if (w.end === "timeout") return `${ago} 秒前に出したので、待ち時間（24 秒）が終わっていました`
  if (w.end) return `ショートカットは先に終わっていました（${w.end}・${ago} 秒前に開始）`
  if (at - w.beat > FRESH) return `ショートカットが途中で止まっていました（${ago} 秒前に開始、${Math.round((w.beat - w.start) / 1000)} 秒で停止）`
  return `ショートカットは待っていましたが、返事が来ませんでした（${ago} 秒前に開始）`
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
    if (Date.now() - at > REPLY_WAIT) {
      const w = await readWaiting()
      const waiting = !!w && !w.end && at - w.beat < FRESH
      if (!waiting || Date.now() - at > REPLY_LONG) return done(false, whyNoReply(w, at))
    }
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
