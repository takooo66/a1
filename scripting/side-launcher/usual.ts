// 「Daily」。コマンドで開く、よく使うアプリの扇。分類には並べない。
// 固定のアプリは指で覚えられるよう場所を変えず、空いた席にだけ、最近よく開くアプリを入れる

import { App, Group, PRESETS } from "./apps"
import { recentUse } from "./journal"
import { usesOf } from "./usage"

const G: any = globalThis
const KEY = "side_launcher_usual"
export const SEATS = 7 // 扇の 1 ページ分

// 開き方や名前を変えても同じアプリと分かる目印
export const usualKey = (app: App): string => (app.storeId ? `id${app.storeId}` : app.name)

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
  const recent = recentUse()
  const rest = groups.flatMap((g) => g.apps).filter((a) => {
    const key = usualKey(a)
    return !taken.has(key) && !taken.has(a.name) && !!taken.add(key)
  })
  // 最近の記録がないものは、今までに数えた回数の順
  const auto = rest
    .map((app) => ({ app, now: recent[app.name] ?? 0, all: usesOf(app) }))
    .filter((x) => x.now > 0 || x.all > 0)
    .sort((a, b) => b.now - a.now || b.all - a.all)
    .slice(0, SEATS - fixed.length)
    .map((x) => x.app)
  const top = auto.filter((_, i) => i % 2 === 1).reverse(), bottom = auto.filter((_, i) => i % 2 === 0)
  return { name: "Daily", symbol: "star.fill", apps: [...top, ...fixed, ...bottom] }
}
