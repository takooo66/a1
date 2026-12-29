// Yahoo!乗換案内で検索結果を開く URL と、アプリの共有からコピーした文の読み取り。
// ページの中身は読みに行かない。コピーした文だけを使う

export type Leg = { from: string; to: string; dep: number; arr: number; line: string; bound: string; track: string }
export type Route = { url: string; from: string; to: string; dep: number; arr: number; legs: Leg[] } // legs は乗るものだけ（歩きは入れない）

const two = (n: number) => String(n).padStart(2, "0")

const query = (list: [string, string | number][]) => list.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")
// at に着く経路の検索（leave なら、at に出る経路）。from が空なら、開いた先で入れてもらう。
// サイトの URL はアプリに引き取られると時刻が無視されるので、アプリ専用の URL を先に試す。web = アプリがないとき
export function searchURL(from: string, to: string, at: number, leave = false): { app: string; web: string } {
  const type = leave ? 1 : 4
  const d = new Date(at), y = d.getFullYear(), m = two(d.getMonth() + 1), day = two(d.getDate()), hh = two(d.getHours()), mm = two(d.getMinutes())
  const kinds: [string, number][] = ["ex", "se", "al", "hb", "lb", "sr"].map((k) => [k, 1]) // 乗り物の種類。省くと、使わない扱いになる
  return {
    app: `ytransit://conditions?${query([["from", from], ["to", to], ["d", `${y}${m}${day}`], ["t", hh + mm], ["type", type], ["prop", "y"], ...kinds])}`,
    web: `https://transit.yahoo.co.jp/search/result?${query([["from", from], ["to", to], ["y", y], ["m", m], ["d", day], ["hh", hh], ["m1", mm[0]], ["m2", mm[1]], ["type", type]])}`,
  }
}

// 駅の名前をくらべるときの形
export const stationKey = (name: string) => name.normalize("NFKC").replace(/[(（].*$/, "").replace(/\s+/g, "").replace(/駅$/, "")

// 「■駅」と、その間の「↓」の行を順に読む。経路の文でなければ null
export function parseRoute(text: string): Route | null {
  const rows = text.normalize("NFKC").split(/\r?\n/).map((s) => s.trim())
  const day = rows.map((s) => /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(s)).find(Boolean)
  const url = /https:\/\/(?:yahoo\.jp|transit\.yahoo\.co\.jp\/search)\/[^\s]+/.exec(text)?.[0]
  if (!day || !url) return null
  let last = 0
  const timeOf = (h: string, m: string) => {
    const at = (days: number) => new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + days, Number(h), Number(m)).getTime()
    last = at(0) < last ? at(1) : at(0) // 日をまたいだ
    return last
  }
  const stops: { name: string; rows: string[] }[] = []
  for (const s of rows) {
    if (s.startsWith("■")) stops.push({ name: s.slice(1).trim(), rows: [] })
    else if (s.startsWith("↓") && stops.length) stops[stops.length - 1].rows.push(s.slice(1).trim())
    else if (/^-+$/.test(s) && stops.length) break
  }
  const all = stops.slice(0, -1).map((stop, i): (Leg & { walk: boolean }) | null => {
    const time = stop.rows.map((s) => /^(\d{1,2}):(\d{2})\s*\D\s*(\d{1,2}):(\d{2})/.exec(s)).find(Boolean)
    const name = stop.rows.find((s) => !/^\d{1,2}:\d{2}/.test(s) && !/番線|のりば/.test(s)) ?? ""
    if (!time || !name) return null
    const bound = /\S+行き?$/.exec(name)?.[0] ?? ""
    return {
      from: stop.name, to: stops[i + 1].name, dep: timeOf(time[1], time[2]), arr: timeOf(time[3], time[4]),
      line: name.slice(0, name.length - bound.length).trim() || name, bound, walk: /^徒歩/.test(name),
      track: stop.rows.map((s) => /^(\S*(?:番線|のりば))\s*発/.exec(s)).find(Boolean)?.[1] ?? "",
    }
  })
  if (!all.length || all.some((x) => !x)) return null
  const legs = (all as (Leg & { walk: boolean })[]).filter((x) => !x.walk).map(({ walk, ...leg }) => leg)
  if (!legs.length) return null
  return { url, from: stops[0].name, to: stops[stops.length - 1].name, dep: all[0]!.dep, arr: all[all.length - 1]!.arr, legs }
}
