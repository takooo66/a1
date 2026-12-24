// ランチャー（アプリ側）から、裏で待っている intent.tsx へ、どう終わったかを伝える。
// 別々に動くので、両方から見える場所にファイルを置く

const G: any = globalThis

export type Ending = "home" | "app" | "close"

const FILE = "side_launcher_signal.json"

function paths(): string[] {
  const dirs: string[] = []
  // どこが両方から見えるかは版によって違うかもしれないので、あるものすべてに書く
  for (const k of ["appGroupDocumentsDirectory", "scriptsDirectory", "documentsDirectory"]) {
    try {
      const d = G.FileManager[k]
      if (typeof d === "string" && d) dirs.push(d.replace(/\/+$/, ""))
    } catch {}
  }
  return dirs.map((d) => `${d}/${FILE}`)
}

export async function sendEnding(ending: Ending) {
  const text = JSON.stringify({ ending, at: Date.now() })
  await Promise.all(paths().map(async (p) => {
    try { await G.FileManager.writeAsString(p, text) } catch {}
  }))
}

// since より後に届いた終わり方。まだなら null
async function readEnding(since: number): Promise<Ending | null> {
  for (const p of paths()) {
    try {
      const s = JSON.parse(await G.FileManager.readAsString(p))
      if (s.at > since) return s.ending
    } catch {}
  }
  return null
}

// 終わるまで待つ。ショートカットの制限時間に入るように、limit ミリ秒であきらめる
export async function waitEnding(limit: number): Promise<Ending | "timeout"> {
  const start = Date.now()
  while (Date.now() - start < limit) {
    const e = await readEnding(start - 1000)
    if (e) return e
    await new Promise((r) => setTimeout(r, 150))
  }
  return "timeout"
}
