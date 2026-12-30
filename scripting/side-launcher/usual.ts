// 「Daily」。コマンドで開く、よく使うアプリの扇。分類には並べない。
// 固定のアプリは指で覚えられるよう場所を変えず、空いた席にだけ、最近よく開くアプリを入れる

import { bedNow, goNow } from "./alarm"
import { App, Group, PRESETS } from "./apps"
import { awayFromHome, recentUse } from "./journal"
import { PASMO, chargeDue } from "./station"
import { usesOf } from "./usage"

const G: any = globalThis
const KEY = "side_launcher_usual"
export const SEATS = 7 // 扇の 1 ページ分

// 開き方や名前を変えても同じアプリと分かる目印
export const usualKey = (app: App): string => (app.storeId ? `id${app.storeId}` : app.name)

// 家の外にいるときだけ、端に出す。タップすると家までの行き方を出す（trip.ts の askHome）
export const HOME_APP: App = { name: "帰る", url: "side-launcher://home", glyph: "house.fill", symbol: "house.fill" }

// 出る時間が近いときだけ、端に出す。タップすると、アラームをセットしたときに選んだ行き方をマップで開く（alarm.ts の goNow）
export const GO_APP: App = { name: "行く", url: "side-launcher://go", glyph: "signpost.right.fill", symbol: "signpost.right.fill" }
// 夜に家にいて、次の朝のアラームがあるときだけ、端に出す。タップすると Sleep Meister を開く（alarm.ts の bedNow）
export const BED_APP: App = { name: "寝る", url: "side-launcher://bed", glyph: "moon.stars.fill", symbol: "moon.stars.fill" }

const DEFAULTS = ["TikTok Lite", "Claude", "LINE", "Setlog", "Instagram"] // いちばん開くものを真ん中に
const defaults = () => DEFAULTS.flatMap((name) => PRESETS.filter((p) => p.name === name)).map(usualKey)

export function loadUsual(): string[] {
  const v = G.Storage.get(KEY)
  return Array.isArray(v) ? v : defaults()
}
export const saveUsual = (keys: string[]) => G.Storage.set(KEY, keys.slice(0, SEATS))

// 分類に入っているものを優先する（開き方を変えていれば、その形で開く）
function find(groups: Group[], key: string): App | undefined {
  return [...groups.flatMap((g) => g.apps), ...PRESETS].find((a) => usualKey(a) === key)
}
export const fixedApps = (groups: Group[]): App[] =>
  loadUsual().map((key) => find(groups, key)).filter((a): a is App => !!a)

// 固定のものを真ん中に、自動のものを両端に置く
export function usualGroup(groups: Group[]): Group {
  const fixed = fixedApps(groups).slice(0, SEATS)
  const taken = new Set(fixed.map(usualKey))
  // PayPay は専用のコマンドで開けるので、自動では入れない（固定はできる）
  for (const p of PRESETS) if (p.name === "PayPay") taken.add(usualKey(p)).add(p.name)
  // 最寄り駅では PASMO をいちばん上に出す（固定していれば、その場所のまま）
  const pasmo = fixed.length < SEATS && chargeDue() && !fixed.some((a) => a.name === PASMO)
    ? [...groups.flatMap((g) => g.apps), ...PRESETS].find((a) => a.name === PASMO) : undefined
  if (pasmo) taken.add(usualKey(pasmo)).add(pasmo.name)
  const recent = recentUse()
  const rest = groups.flatMap((g) => g.apps).filter((a) => {
    const key = usualKey(a)
    return !taken.has(key) && !taken.has(a.name) && !!taken.add(key)
  })
  // 最近の記録がないものは、今までに数えた回数の順
  // 両端の席。上の端は PASMO・行く・帰るの順に決め、残りの 1 つを下の端に置く
  const seats = SEATS - fixed.length
  const go = goNow() // 帰る途中なら「行く」は出さず、「帰る」から経路のページを開く
  const ends = [pasmo, go && !go.home ? GO_APP : undefined, go?.home || awayFromHome() ? HOME_APP : undefined, !awayFromHome() && bedNow() ? BED_APP : undefined].filter((a): a is App => !!a).slice(0, Math.min(2, seats))
  const auto = rest
    .map((app) => ({ app, now: recent[app.name] ?? 0, all: usesOf(app) }))
    .filter((x) => x.now > 0 || x.all > 0)
    .sort((a, b) => b.now - a.now || b.all - a.all)
    .slice(0, seats - ends.length)
    .map((x) => x.app)
  if (seats === 1) ends.unshift(...(ends.length ? [undefined as any] : [])) // 1 つだけなら下の端
  const [upper, lower] = ends
  const top: App[] = [], bottom: App[] = []
  // よく開くものほど固定のものに近く、少ない方の側へ
  for (const app of auto) {
    if (top.length + (upper ? 1 : 0) < bottom.length + (lower ? 1 : 0)) top.unshift(app)
    else bottom.push(app)
  }
  if (upper) top.unshift(upper)
  if (lower) bottom.push(lower)
  return { name: "Daily", symbol: "star.fill", apps: [...top, ...fixed, ...bottom] }
}
