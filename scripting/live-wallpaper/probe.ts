// 調査用（第15弾）
// 第14弾: still-image-time は 0.5 秒から動かせない（0.1・0.25 だと Live にできない）。
// 画面収録では、ロック画面は「完成した模様の静止画 → 動画の最初のコマ（空っぽ）→ 組み上がり」と切り替わり、
// 空っぽのところで歪んで見えた。そこで、最初と最後のコマが完成した模様と同じになる動きを 2 つ作る
//   N: 光の帯が上から下へ通る（線が明るく太くなり、星が回る）。live.ts の gold の既定
//   O: パステル（組み上がり。比べるため）

import { makeAndSave } from "./live"

export async function runProbe(): Promise<string[]> {
  const lines: string[] = []
  const cases: [string, any][] = [
    ["O", { style: "pastel" }],
    ["N", { style: "gold", motion: "shimmer" }],
  ]
  for (const [name, opts] of cases) {
    try {
      await makeAndSave(opts)
      lines.push(`${name}: 保存しました`)
    } catch (e: any) {
      lines.push(`${name}: エラー ${e?.message ?? e}`)
    }
  }
  lines.push("写真アプリの新しい順に N → O です")
  return lines
}
