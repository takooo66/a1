// アプリを開いた回数と、よく使う順の並べ替え。
// 指が覚えた場所が勝手に変わらないよう、数えるだけにして、並べ替えは設定のボタンを押したときだけ行う

import type { App, Group } from "./apps"

const G: any = globalThis
const USE_KEY = "side_launcher_uses"
const ORDER_KEY = "side_launcher_order"
const FULL = 300 // 合計がここまで来たら全部を半分にして、最近よく使うものが上に来るようにする

type Counts = Record<string, number>
const counts = (): Counts => G.Storage.get(USE_KEY) ?? {}
export const usesOf = (app: App): number => Math.round(counts()[app.url] ?? 0)

export function countUse(app: App) {
  try {
    const c = { ...counts() }
    c[app.url] = (c[app.url] ?? 0) + 1
    if (Object.values(c).reduce((sum, n) => sum + n, 0) >= FULL) {
      for (const url of Object.keys(c)) {
        c[url] /= 2
        if (c[url] < 0.5) delete c[url]
      }
    }
    G.Storage.set(USE_KEY, c)
  } catch {} // 数えられなくても、アプリは開く
}

// 席の番号を、押しやすい順（1 ページ目から、それぞれ真ん中から上下へ）に並べたもの
function seats(total: number, page: number): number[] {
  const out: number[] = []
  for (let from = 0; from < total; from += page) {
    const n = Math.min(page, total - from)
    const mid = (n - 1) / 2
    const near = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)
    out.push(...near.map((i) => from + i))
  }
  return out
}

// よく使うものほど真ん中に置く。同じ回数のものは今の位置関係のままなので、何度押しても並びが揺れない
export function sortByUse(apps: App[], page: number): App[] {
  const c = counts()
  const order = seats(apps.length, page)
  const ranked = order.map((i) => apps[i]).sort((a, b) => (c[b.url] ?? 0) - (c[a.url] ?? 0))
  const next = [...apps]
  order.forEach((seat, rank) => { next[seat] = ranked[rank] })
  return next
}

// ---- 元の並びに戻す ----

type Order = Record<string, number> // URL → 並べ替える前に、分類の中で何番目だったか
const savedOrder = (): Order | null => G.Storage.get(ORDER_KEY)
export const canRestoreOrder = () => !!savedOrder()

// 初めて並べ替えるときの並びを覚えておく。2 回目からは、すでに覚えたものを変えない
export function keepOrder(groups: Group[]) {
  const order: Order = {}
  for (const g of groups) g.apps.forEach((a, i) => { order[a.url] = i })
  G.Storage.set(ORDER_KEY, { ...order, ...(savedOrder() ?? {}) })
}

export function restoreOrder(groups: Group[]): Group[] {
  const order = savedOrder() ?? {}
  G.Storage.set(ORDER_KEY, null)
  // 覚えていない（並べ替えていない）分類はそのまま。あとから足したアプリは後ろに置く
  return groups.map((g) =>
    g.apps.some((a) => a.url in order)
      ? { ...g, apps: [...g.apps].sort((a, b) => (order[a.url] ?? 1000) - (order[b.url] ?? 1000)) }
      : g)
}
