// 予定の場所までの移動時間から、家を出る時刻と準備を始める時刻を逆算する。
// 場所の検索と移動時間は Apple のマップに聞く。出発はふだん「家」（使い方の記録で登録した場所）で、途中で変えられる。
// 家からは、登録した駅まで自転車で行く場合も調べて、早い方を選ぶ。
// 雨の予報なら、登録した駅までバスで行く場合を先にする

import * as S from "scripting"
import { knownSpots } from "./journal"
import { clock } from "./plan"
import type { Plan } from "./plan"
import { rainBetween } from "./weather"
import type { Wet } from "./weather"
import { parseRoute, searchURL, stationKey } from "./yahoo"
import type { Leg, Route } from "./yahoo"

const G: any = globalThis
const MIN = 60 * 1000
const SPARE = 10 // 早めに着くための余裕（分）
const EARLY = 30 // コピーした経路がこの分数より早く着くなら知らせる
const READY = 60 // 出る何分前に準備を始めるか
const FAR = 90 // 歩きを選べるようにするのは、この分数まで
const RIDE = 60 // 行き先まで自転車で行くのを選べるようにするのは、この分数まで
const STROLL = 40 // 近くの駅として出すのは、歩いてこの分数まで
const NEARBY = 2500 // 近くの駅を探す範囲（m）
const AT_HOME = 400 // 家からこの距離までなら、家にいるとみなす（m）
const WALK = 30 // 電車の時間が分からないとき、歩きでこの分数までなら歩きとみなす
const AWAY = 2500 // マップへ切り替わるのを待つ時間（ミリ秒）
const PARK = 5 // 自転車を停めてホームに着くまで（分）
const BIKE = 200 // 自転車で 1 分に進む距離（m）。はじめに入れておく分数を見積もるだけ
const CHANGE = 5 // バスを降りてホームに着くまで（分）
const BUS_KEY = "side_launcher_home_buses"
const STATION_KEY = "side_launcher_home_stations"
const LATE = 15000 // 返事をあきらめるまで（ミリ秒）

const api = (name: string): any => (S as any)[name] ?? G[name]

function wait<T>(job: Promise<T>): Promise<T> {
  let timer: any
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("返事がありません")), LATE) })
  return Promise.race([job, late]).finally(() => clearTimeout(timer))
}

type Spot = { name: string; coordinate: { latitude: number; longitude: number }; station?: boolean; here?: boolean } // here = 今いる場所

const known = () => knownSpots().map((p) => ({ home: p.home, spot: { name: p.name, coordinate: { latitude: p.lat, longitude: p.lon } } as Spot }))

const search = async (query: string, options = {}): Promise<any[]> => {
  try { return ((await wait<any[]>(api("MapSearch").locate({ query, ...options }))) ?? []).filter((m) => m?.coordinate) } catch { return [] }
}
const isStation = (m: any) => /駅$/.test(String(m.name ?? "")) || /transport/i.test(String(m.pointOfInterestCategory ?? ""))
// 場所を探す。「○○」だけだと同じ名前の町が見つかることがあるので、「○○駅」も探して先に出す
async function findSpots(query: string): Promise<(Spot & { address: string })[]> {
  const key = stationKey(query), bare = !/駅$/.test(query) && key.length <= 12
  const [all, near] = await Promise.all([search(query), bare ? search(`${query}駅`, { resultTypes: ["pointOfInterest"] }) : []])
  const station = near.find((m) => isStation(m) && stationKey(String(m.name ?? "")) === key)
  const same = (m: any) => Math.hypot(m.coordinate.latitude - station.coordinate.latitude, m.coordinate.longitude - station.coordinate.longitude) < 0.001 // 100 m くらい
  // 駅の名前には「駅」を付けて、町と見分けられるようにする
  const rest = station ? all.filter((m) => !(isStation(m) && stationKey(String(m.name ?? "")) === key && same(m))) : all
  return [...(station ? [station] : []), ...rest].slice(0, 5).map((m) => ({
    name: m === station ? `${String(m.name).replace(/駅$/, "")}駅` : String(m.name ?? query),
    station: isStation(m),
    address: String(m.formattedAddress ?? "").replace(/\s+/g, " ").slice(0, 40),
    coordinate: { latitude: m.coordinate.latitude, longitude: m.coordinate.longitude },
  }))
}

// 2 点の間のまっすぐな距離（m）
const apart = (a: Spot, b: Spot) => {
  const p = a.coordinate, q = b.coordinate
  return 111320 * Math.hypot(p.latitude - q.latitude, (p.longitude - q.longitude) * Math.cos((p.latitude * Math.PI) / 180))
}
type Near = { spot: Spot; min: number }
// 近くの駅と、歩く分数。近い順。back = 駅から歩いてくるとき
async function nearStations(p: Spot, back = false): Promise<Near[]> {
  const found = await search("駅", { region: { center: p.coordinate, span: { latitudeDelta: 0.04, longitudeDelta: 0.04 } }, resultTypes: ["pointOfInterest"] })
  const seen = new Set<string>()
  const list = found.filter((m) => isStation(m) && !/バス|停留所|のりば|乗り場|出口|改札/.test(String(m.name ?? "")))
    .map((m): Spot => ({ name: `${stationKey(String(m.name ?? ""))}駅`, station: true, coordinate: { latitude: m.coordinate.latitude, longitude: m.coordinate.longitude } }))
    .filter((s) => s.name !== "駅" && apart(p, s) <= NEARBY).sort((a, b) => apart(p, a) - apart(p, b))
    .filter((s) => !seen.has(s.name) && !!seen.add(s.name)).slice(0, 4)
  const walks = await Promise.all(list.map(async (spot) => ({ spot, walk: await (back ? eta(spot, p, "walking") : eta(p, spot, "walking")) })))
  return walks.flatMap(({ spot, walk }) => (walk && walk.min <= STROLL ? [{ spot, min: walk.min }] : [])).sort((a, b) => a.min - b.min)
}
// 今いる場所。分からなければ null
async function whereNow(): Promise<Spot | null> {
  let l: any = null
  try { l = await wait<any>(api("Location").requestCurrent({ forceRequest: true })) } catch {}
  return l && isFinite(l.latitude) && isFinite(l.longitude) ? { name: "今いる場所", here: true, coordinate: { latitude: l.latitude, longitude: l.longitude } } : null
}

// 場所を探して選んでもらう。what = 「行き先」か「出発場所」。null = やめた
async function pickSpot(what: string, first = ""): Promise<Spot | null> {
  let query = first, note = "例：渋谷駅。Apple のマップで探します"
  while (true) {
    if (!query) {
      const text = await G.Dialog.prompt({ title: `${what}はどこ？`, message: note, defaultValue: "" })
      if (!text?.trim()) return null
      query = text.trim()
    }
    const found = await findSpots(query)
    if (found.length) {
      const i = await G.Dialog.actionSheet({
        title: `${what}はここ？`,
        message: `「${query}」の検索結果`,
        actions: [
          ...found.map((m) => ({ label: m.address ? `${m.name}（${m.address}）` : m.name })),
          { label: `${what}を入れ直す` },
        ],
      })
      if (typeof i !== "number") return null
      if (found[i]) return { name: found[i].name, coordinate: found[i].coordinate, station: found[i].station }
    }
    note = found.length ? "駅名やお店の名前を入れてください" : `「${query}」は見つかりませんでした。駅名などで入れ直してください`
    query = ""
  }
}

// 出発場所を選んでもらう。今いる場所と登録した場所が先で、ほかは検索する
async function pickFrom(here: Spot | null): Promise<Spot | null> {
  const list = [...(here ? [here] : []), ...known().map((k) => k.spot)]
  if (!list.length) return pickSpot("出発場所")
  const i = await G.Dialog.actionSheet({
    title: "どこから出る？",
    message: here ? "今いる場所なら、近い駅を探します" : "この 1 回だけです。次はまた家からになります",
    actions: [...list.map((p) => ({ label: p.name })), { label: "ほかの場所…" }],
  })
  if (typeof i !== "number") return null
  return list[i] ?? pickSpot("出発場所")
}

// 経路をほかのアプリで開く。戻ってくるまで待つ
let looking = false
export const lookingAtMap = () => looking
const routeURL = (from: Spot | string | null, to: Spot, walk = false) => { // from は名前だけでもよい。なければ、今いる場所から
  const at = ({ coordinate: c }: Spot) => `${c.latitude},${c.longitude}`
  return `https://maps.apple.com/?${from ? `saddr=${typeof from === "string" ? encodeURIComponent(from) : at(from)}&` : ""}daddr=${at(to)}&dirflg=${walk ? "w" : "r"}`
}
async function lookAt(url: string, other?: string): Promise<unknown> { // other = url を開けるアプリがないとき
  const events = api("AppEvents")?.scenePhase
  let left = false, back = () => {}
  const returned = new Promise<void>((done) => { back = done })
  const listen = (phase: string) => {
    if (phase === "background") left = true
    else if (phase === "active" && left) back()
  }
  looking = true
  try {
    events?.addListener?.(listen)
    let ok = await Promise.resolve(G.Safari.openURL(url)).catch((e: any) => { if (!other) throw e; return false })
    if (ok === false && other) ok = await G.Safari.openURL(other)
    if (ok === false) throw new Error("経路を開けませんでした")
    await new Promise((r) => setTimeout(r, AWAY))
    if (left) await returned
    await new Promise((r) => setTimeout(r, 400)) // 戻ってすぐだと、次の選択画面が出ないことがある
    return true
  } catch (e: any) {
    await G.Dialog.alert({ title: "経路を開けません", message: String(e?.message ?? e) })
  } finally {
    try { events?.removeListener?.(listen) } catch {}
    looking = false
  }
}

// how = 画面に出す説明 / by = bike・bus・foot（歩き）は駅まで行って電車、ride・walk は行き先まで自転車か歩き、なしは Apple のマップの行き方
// reach = 出発場所から start の駅のホームまでの分数 / start = 地図で経路を見るときの出発点
type Move = { min: number; how: string; start: Spot; by?: By | "foot" | "ride" | "walk"; reach?: number }

async function eta(from: Spot, to: Spot, transportType: string, arrive?: number): Promise<{ min: number; distance: number } | null> {
  try {
    const e = await wait<any>(api("MapDirections").calculateETA({
      source: from.coordinate, destination: to.coordinate, transportType,
      ...(arrive ? { arrivalDate: new Date(arrive) } : {}),
    }))
    const sec = e?.expectedTravelTime
    return typeof sec === "number" && isFinite(sec) && sec >= 0 ? { min: Math.ceil(sec / 60), distance: Number(e.distance) } : null
  } catch {
    return null
  }
}

// ---- 家から自転車やバスで行く駅 ----

type Station = Spot & { min: number } // min = 家から駅までの分数
type By = "bike" | "bus"
const WAYS = { bike: "自転車", bus: "バス", foot: "歩き" }
const KINDS = { bike: "駅まで自転車 ＋ 電車", bus: "駅までバス ＋ 電車", foot: "駅まで歩き ＋ 電車", ride: "全部自転車", walk: "全部歩き" }
const KEYS: Record<By, string> = { bike: STATION_KEY, bus: BUS_KEY }
const stations = (by: By): Station[] => {
  const v = G.Storage.get(KEYS[by])
  return Array.isArray(v) ? v.map((x: any) => ({ name: x.name, coordinate: x.coordinate, min: x.min ?? x.bike })) : [] // 前は bike という名前だった
}
export const homeStations = (): Spot[] => [...stations("bike"), ...stations("bus")].filter((s) => s.coordinate)
const isKnown = (p: Spot) => known().some((k) => k.spot.name === p.name)
const isHome = (p: Spot) => known().some((k) => k.home && k.spot.name === p.name)

// 駅までの分数の見積もり。バスは arrive に着くときの時刻表で調べる
async function guess(by: By, home: Spot, to: Spot, arrive: number): Promise<number | null> {
  if (by === "bus") return (await eta(home, to, "transit", arrive))?.min ?? null
  const walk = await eta(home, to, "walking")
  return walk && walk.distance > 0 ? Math.ceil(walk.distance / BIKE) : null
}

// 駅と分数を登録してもらう。途中でやめたら、前のまま
async function askStations(home: Spot, arrive: number) {
  const pick = await G.Dialog.actionSheet({
    title: "家から駅まで",
    message: (["bike", "bus"] as By[]).map((by) => `${by === "bike" ? "自転車" : "雨の日のバス"}：${stations(by).map((x) => `${x.name} ${x.min} 分`).join("、") || "まだありません"}`).join("\n"),
    actions: [{ label: "自転車で行く駅" }, { label: "雨の日にバスで行く駅" }],
  })
  if (pick !== 0 && pick !== 1) return
  const by: By = pick === 0 ? "bike" : "bus", word = by === "bike" ? "自転車で" : "バスで"
  const old = stations(by)
  const text = await G.Dialog.prompt({
    title: `${word}行く駅`, message: "2 つ以上は空白で区切ってください。登録は iPhone の中だけに残ります", defaultValue: old.map((x) => x.name).join(" "),
  })
  if (text === null || text === undefined) return
  const next: Station[] = []
  for (const name of [...new Set<string>(text.split(/[\s,、・]+/).filter(Boolean))].slice(0, 4)) {
    const before = old.find((x) => x.name === name)
    // もう一方で登録した駅なら、場所を選び直さない
    const spot = before ?? stations(by === "bike" ? "bus" : "bike").find((x) => x.name === name) ?? await pickSpot("駅", name)
    if (!spot) return
    const about = before ? before.min : await guess(by, home, spot, arrive)
    const min = await askMin(`${name}まで${word}何分？`, about === null ? "" : String(about), [
      by === "bus" ? "家を出てから駅に着くまで。バス停までの歩きと待ち時間も入れてください。" : "",
      before || about === null ? "分だけを数字で入れてください" : "入っているのは見積もりです。違えば直してください",
    ].join(""))
    if (min === null) return
    next.push({ name, coordinate: spot.coordinate, min })
  }
  G.Storage.set(KEYS[by], next)
}

// 行き方を、すすめる順に並べる。空 = 調べられなかった
// 駅まで歩いて電車に乗る行き方
async function walkTo(st: Spot, min: number, to: Spot, arrive?: number): Promise<Move | null> {
  const train = await eta(st, to, "transit", arrive)
  return train && { min: min + CHANGE + train.min, start: st, by: "foot", reach: min + CHANGE, how: `${st.name}まで歩き ${min} 分` }
}
async function travel(from: Spot, to: Spot, arrive: number | undefined, wet: boolean): Promise<Move[]> {
  const near = isHome(from) || from.station ? [] : (await nearStations(from)).filter((n) => stationKey(n.spot.name) !== stationKey(to.name))
  const bikes = isHome(from) ? stations("bike") : [], buses = isHome(from) ? stations("bus") : []
  // 同じ駅を、自転車でもバスでも登録していることがある
  const trains = new Map([...bikes, ...buses].map((st) => [st.name, { st, train: eta(st, to, "transit", arrive) }]))
  const via = async (by: By | "foot", st: Spot, get: number): Promise<Move | null> => {
    const train = await trains.get(st.name)!.train
    const reach = get + (by === "bike" ? PARK : CHANGE)
    return train && { min: reach + train.min, start: st, by, reach, how: `${st.name}まで${WAYS[by]} ${get} 分` }
  }
  const foot = async ({ st }: { st: Spot }): Promise<Move | null> => {
    const walk = await eta(from, st, "walking", arrive)
    return walk && walk.min <= FAR ? via("foot", st, walk.min) : null
  }
  const direct = async (): Promise<(Move | null)[]> => {
    const [train, walk] = await Promise.all([eta(from, to, "transit", arrive), eta(from, to, "walking", arrive)])
    // 自転車の時間はもらえないので、歩く道のりから見積もる
    const ride = bikes.length && walk && walk.distance > 0 ? Math.ceil(walk.distance / BIKE) : 0
    return [
      train && { min: train.min, how: "", start: from },
      ride && ride <= RIDE ? { min: ride, how: "全部自転車（見積もり）", start: from, by: "ride" } : null,
      walk && walk.min <= (trains.size ? FAR : train && isHome(from) ? 0 : WALK) ? { min: walk.min, how: "全部歩き", start: from, by: "walk" } : null,
    ]
  }
  const all = await Promise.all([
    ...near.map(({ spot, min }) => walkTo(spot, min, to, arrive)),
    ...bikes.map((st) => via("bike", st, st.min)), ...buses.map((st) => via("bus", st, st.min)), ...[...trains.values()].map(foot),
  ])
  // 雨の日はバスを先頭に、自転車を後ろにする。マップの行き方はいつも最後。同じ組の中では早い順
  const order = wet ? ["bus", "foot", "walk", "bike", "ride", undefined] : ["bike", "foot", "bus", "ride", "walk", undefined]
  return [...all, ...(await direct())].filter((m): m is Move => !!m).sort((a, b) => order.indexOf(a.by) - order.indexOf(b.by) || a.min - b.min)
}
// どうやって行くかを選び、電車に乗るなら次に駅を選ぶ。null = やめた
async function pickWay(ways: Move[], note: string): Promise<Move | null> {
  const kinds = [...new Set(ways.map((m) => m.by))]
  while (true) {
    let k: number | null | undefined = 0
    if (kinds.length > 1) k = await G.Dialog.actionSheet({
      title: "どうやって行く？", message: note,
      actions: kinds.map((x) => ({ label: `${x ? KINDS[x] : "マップにまかせる"}　${x === "ride" ? "約 " : ""}${Math.min(...ways.filter((m) => m.by === x).map((m) => m.min))} 分` })),
    })
    if (typeof k !== "number" || k < 0 || k >= kinds.length) return null
    const by = kinds[k], list = ways.filter((m) => m.by === by).sort((a, b) => a.min - b.min)
    if (list.length === 1 || !by || by === "ride" || by === "walk") return list[0]
    const i = await G.Dialog.actionSheet({
      title: `${WAYS[by]}でどの駅へ？`, message: "選んだ駅からの路線を調べます",
      actions: list.map((m) => ({ label: `${m.start.name}　${m.min} 分` })),
    })
    if (typeof i === "number" && list[i]) return list[i]
    if (kinds.length === 1) return null
  }
}

const wetText = (w: Wet) => `${w.snow ? "雪" : "雨"}の予報（${new Date(w.at).getHours()} 時ごろから${w.chance === undefined ? "" : `・${Math.round(w.chance * 100)}%`}）`

// 家の外から出るとき。乗る駅を選んでもらう。undefined = 近くに駅がない。ways には、自分で入れた駅も足す
async function pickStation(from: Spot, to: Spot, arrive: number | undefined, ways: Move[]): Promise<Move | null | undefined> {
  const list = ways.filter((m) => m.by === "foot").sort((a, b) => a.reach! - b.reach!)
  if (!list.length) return undefined
  const rest = ways.filter((m) => m.by === "walk")
  while (true) {
    const i = await G.Dialog.actionSheet({
      title: "どの駅から乗る？", message: "歩いて行ける駅です",
      actions: [
        ...list.map((m) => ({ label: `${m.start.name}　歩き ${m.reach! - CHANGE} 分` })),
        ...rest.map((m) => ({ label: `全部歩き　${m.min} 分` })), { label: "ほかの駅…" },
      ],
    })
    if (typeof i !== "number") return null
    const picked = [...list, ...rest][i]
    if (picked) return picked
    const st = await pickSpot("乗る駅")
    if (!st) continue
    const walk = await eta(from, st, "walking")
    const min = walk && walk.min <= FAR ? walk.min : await askMin(`${st.name}まで何分？`, "", "駅に着くまでの分数を入れてください")
    if (min === null) continue
    const move = await walkTo(st, min, to, arrive)
    if (move) { ways.push(move); return move }
    await G.Dialog.alert({ title: "調べられませんでした", message: `${st.name}から${to.name}までの時間が分かりませんでした` })
  }
}
async function askMin(title: string, value: string, note: string): Promise<number | null> {
  while (true) {
    const text = await G.Dialog.prompt({ title, message: note, defaultValue: value })
    if (!text?.trim()) return null
    const m = /^(\d{1,3})分?$/.exec(text.normalize("NFKC").trim())
    if (m) return Number(m[1])
    note = "42 のように、分だけを数字で入れてください"
  }
}
async function askTravel(from: Spot, to: Spot, now: string, note: string): Promise<Move | null> {
  const min = await askMin(`${from.name}から${to.name}まで何分？`, now, note)
  return min === null ? null : { min, how: "入力した時間", start: from }
}

// 選んだ行き方。「出る」のアラームに付けて覚え、出る時間が近いと「行く」に使う（alarm.ts の goNow）
// legs = ヤフーからコピーした経路の、乗るもの。map = 経路の最初の駅から行き先までをマップで開く / here = 今いる場所から（どちらも legs があるときだけ）
export type Go = { url: string; title: string; start: number; legs?: Leg[]; map?: string; here?: string; first?: Step; last?: Step; free?: boolean; home?: boolean } // free = 「今から行く」で決めたもの。start は着く時刻
export type Trip = Go & { leave: number }
// 経路の前と後ろ。first = 出る場所と最初の駅まで / last = 着く時刻と、最後の駅から行き先まで
export type Step = { at: number; name: string; how: string; way?: string } // way = 歩く道をマップで開く URL

const copies = async (): Promise<unknown> => { try { return await api("Pasteboard").changeCount } catch { return undefined } }
// コピーしてある経路を読む。wrong = 使えない理由。null = 使えない（理由は知らせてある）
async function copiedRoute(wrong: (r: Route) => string | null): Promise<Route | null> {
  const no = async (message: string) => { await G.Dialog.alert({ title: "経路を読めませんでした", message }); return null }
  let text = ""
  try { text = String((await api("Pasteboard").getString()) ?? "") } catch {}
  const r = parseRoute(text)
  if (!r) return no("ヤフーの乗換案内で使う経路を開き、共有から経路をコピーして戻ってください")
  const bad = wrong(r)
  return bad ? no(bad) : r
}
// 出発場所から、経路の最初の駅のホームまでの分数。選んだ行き方の駅を先に見る。null = やめた
async function access(from: Spot, r: Route, now: Move, ways: Move[]): Promise<number | null> {
  const same = (name: string) => stationKey(name) === stationKey(r.from)
  if (same(from.name)) return 0
  const known = [now, ...ways.filter((m) => m.by === now.by), ...ways].find((m) => m.reach !== undefined && same(m.start.name))
  return known?.reach ?? askMin(`${from.name}から${r.from}まで何分？`, "10", "ホームに着くまでの分数を入れてください")
}

// 経路の最後の駅から行き先までの分数。ends = 行き先の近くの駅。null = やめた
async function leaveStation(to: Spot, r: Route, ends: Near[]): Promise<number | null> {
  const same = (name: string) => stationKey(name) === stationKey(r.to)
  if (same(to.name)) return 0
  const end = ends.find((n) => same(n.spot.name))
  if (end) return end.min
  const found = (await search(`${stationKey(r.to)}駅`, { region: { center: to.coordinate, span: { latitudeDelta: 0.1, longitudeDelta: 0.1 } }, resultTypes: ["pointOfInterest"] }))
    .find((m) => isStation(m) && same(String(m.name ?? "")))
  const walk = found && await eta({ name: r.to, coordinate: found.coordinate }, to, "walking")
  return walk && walk.min <= FAR ? walk.min : askMin(`${r.to}から${to.name}まで何分？`, "", "駅から歩く分数を入れてください")
}

type Copied = { route: Route; min: number; out: number; outHow?: string; exit?: Spot } // min = 最初の駅のホームまで / out = 最後の駅から行き先まで（分） / outHow = 歩きでないとき / exit = 最後の駅
const boards = (m: Move, r: Route) => m.reach !== undefined && stationKey(m.start.name) === stationKey(r.from)
// 経路のページに出すもの
function legsOf(a: Spot, b: Spot, now: Move, ways: Move[], c: Copied, leave: number, reached: number): Partial<Go> {
  // 経路の最初の駅。行き方で出した駅なら、その位置を使う
  const board = [now, ...ways].find((m) => boards(m, c.route))?.start ?? (stationKey(a.name) === stationKey(c.route.from) ? a : `${stationKey(c.route.from)}駅`)
  const how = boards(now, c.route) ? now.how.slice(now.start.name.length).replace(/^まで(?=歩き)/, "").replace(/^まで/, "駅まで") : `駅まで ${c.min} 分`
  // 知っている道（家と駅の間）には付けない
  const enter = typeof board === "string" ? encodeURIComponent(board) : `${board.coordinate.latitude},${board.coordinate.longitude}`
  return {
    legs: c.route.legs, map: routeURL(board, b), here: routeURL(null, b),
    ...(c.min ? { first: { at: leave, name: a.name, how, ...(isHome(a) ? {} : { way: `https://maps.apple.com/?daddr=${enter}&dirflg=w` }) } } : {}),
    ...(c.out ? { last: { at: reached, name: b.name, how: c.outHow ?? `歩き ${c.out} 分`, ...(isHome(b) ? {} : { way: routeURL(c.exit ?? `${stationKey(c.route.to)}駅`, b, true) }) } } : {}),
  }
}

// 鳴らす時刻を決めてもらう。null = やめた
export async function planTrip(p: Plan): Promise<{ at: number; label: string; go?: Go }[] | null> {
  const today = new Date(p.start).toDateString() === new Date().toDateString()
  const looking = today ? whereNow() : Promise.resolve(null) // 行き先を選んでいる間に調べておく
  const place = p.place && !/^https?:/i.test(p.place) ? p.place.replace(/\s+/g, " ") : ""
  let to = await pickSpot("行き先", place)
  if (!to) return null
  const home = known().find((k) => k.home)?.spot, here = await looking
  // 今日の予定で、家の外にいるときだけ聞く
  let from = home && !(here && apart(here, home) > AT_HOME) ? home : await pickFrom(here)
  if (!from) return null
  let ways: Move[] = [], move: Move | null = null
  let ends: Near[] | null = null // 行き先の近くの駅。行き先が駅なら空
  let copied: Copied | null = null // ヤフーからコピーした経路。あれば、時刻はこちらで決める
  // 行くときから帰ってくるころまでの天気。自転車を使わないなら調べない
  const usesBike = () => stations("bike").length > 0
  let wet: Wet | "dry" | null | undefined
  const rain = () => (wet && wet !== "dry" ? `${wetText(wet)}${stations("bus").length ? "" : "。バスの駅を登録すると、選べます"}` : "行き先に着くまでの時間です")
  const choosing = async (list: Move[]) => {
    const st = isHome(from!) ? undefined : await pickStation(from!, to!, p.start - SPARE * MIN, list)
    return st === undefined ? pickWay(list, rain()) : st
  }
  while (true) {
    if (!move) {
      const ending = ends ?? (to.station ? [] : nearStations(to, true))
      if (wet === undefined && isHome(from) && usesBike()) {
        wet = await wait(rainBetween(p.start - 2 * 60 * MIN, Math.min(p.end, p.start + 12 * 60 * MIN) + 60 * MIN)).catch(() => null)
      }
      ways = await travel(from, to, p.start - SPARE * MIN, !!wet && wet !== "dry")
      ends = await ending
      move = ways.length ? await choosing(ways) : await askTravel(from, to, "", "移動時間を調べられませんでした。乗換案内などで見た分数を入れてください")
    }
    if (!move) return null
    const a: Spot = from, b: Spot = to, now: Move = move
    const c = copied as Copied | null
    const leave = c ? c.route.dep - c.min * MIN : p.start - (now.min + SPARE) * MIN, ready = leave - READY * MIN
    // 選び直すのをやめたときは、何も変えずに同じ画面へ戻る
    const station = isKnown(now.start) || now.start.here ? "" : now.start.name // 「家」のような自分で付けた名前では、ヤフーで探せない
    const end = (ends ?? []).find((n) => stationKey(n.spot.name) !== stationKey(station)) // 行き先の最寄り駅
    const aim = p.start - (SPARE + (end?.min ?? 0)) * MIN, reached = c ? c.route.arr + c.out * MIN : 0
    const yahoo = searchURL(station, end?.spot.name ?? b.name, aim)
    // ヤフーで経路をコピーして戻ったら読み込む。何もコピーしていなければ、そのまま
    const choose = async () => {
      const before = await copies()
      if (!(await lookAt(yahoo.app, yahoo.web))) return
      const after = await copies()
      if (after !== undefined && after === before) return
      const route = await copiedRoute((r) => r.dep <= Date.now() ? `コピーした経路は ${clock(r.dep)} 発で、もう過ぎています。ヤフーで ${clock(aim)} 着になっているか確かめてください`
        : r.dep >= p.start || p.start - r.arr > 6 * 60 * MIN ? `コピーした経路は ${new Date(r.dep).getMonth() + 1}/${new Date(r.dep).getDate()} の ${clock(r.dep)} 発です。この予定と時間が合いません` : null)
      const min = route && await access(a, route, now, ways)
      const out = route && typeof min === "number" ? await leaveStation(b, route, ends ?? []) : null
      if (route && typeof min === "number" && typeof out === "number") copied = { route, min, out, exit: (ends ?? []).find((n) => stationKey(n.spot.name) === stationKey(route.to))?.spot }
    }
    const acts: { label: string; run: () => Promise<void> }[] = [
      ...(ways.length > 1 ? [{
        label: "行き方を変える",
        run: async () => { const next = await choosing(ways); if (next) { move = next; copied = null } },
      }] : []),
      { label: "出発場所を変える", run: async () => { const next = await pickFrom(await whereNow()); if (next) { from = next; move = copied = null } } },
      { label: "行き先を変える", run: async () => { const next = await pickSpot("行き先"); if (next) { to = next; move = copied = ends = null } } },
      { label: "移動の分数を直す", run: async () => {
        const next = await askTravel(a, b, String(now.min), "全部でかかる分数を入れてください")
        if (next) { move = next; copied = null }
      } },
      ...(isHome(a) ? [{ label: "自転車・バスの駅を登録", run: async () => { await askStations(a, p.start - 60 * MIN); move = copied = null } }] : []),
      { label: "マップで経路を見る", run: () => lookAt(routeURL(now.start, b, now.by === "walk" || now.by === "ride")) },
    ]
    const more = async () => {
      const i = await G.Dialog.actionSheet({ title: "ほかの変更", message: `${a.name} → ${b.name}`, actions: acts.map(({ label }) => ({ label })) })
      if (typeof i === "number" && acts[i]) await acts[i].run()
    }
    const lead = c ? Math.floor((p.start - reached) / MIN) : 0, early = lead < 60 ? `${lead} 分` : `${Math.floor(lead / 60)} 時間${lead % 60 ? ` ${lead % 60} 分` : ""}`
    // 選んだ行き方の駅から乗るか。歩く分数などは、その行き方のものを書く
    const boarding = !!c && boards(now, c.route)
    const gone = leave <= Date.now(), late = ready <= Date.now()
    // 次にすることを上に置く。経路を選ぶ前は調べる方、選んだあとはセットする方。過ぎていればセットは出さない
    const set = gone ? [] : [{ id: "set", label: late ? "「出る」の 1 本をセットする" : "この 2 本をセットする" }]
    const whole = now.by === "walk" || now.by === "ride" // 電車に乗らない
    const look = whole ? [] : [{ id: "route", label: c ? "ヤフーで選び直す" : station ? `${station}からの路線を調べる` : "ヤフーで路線を調べる" }]
    const steps = [...(c || whole ? [...set, ...look] : [...look, ...set]), { id: "more", label: "ほかの変更…" }]
    const i = await G.Dialog.actionSheet({
      title: `${clock(p.start)}　${p.title}`,
      message: [
        ...(c ? [
          ...(c.min ? [boarding ? now.how : `${c.route.from}まで ${c.min} 分`] : []),
          ...c.route.legs.map((x) => `${clock(x.dep)} ${x.from} → ${clock(x.arr)} ${x.to}`),
          ...(c.out ? [`${c.route.to}から歩き ${c.out} 分（${clock(reached)} 着）`] : []),
          ...(reached > p.start ? ["予定の時刻より遅く着きます"] : p.start - reached >= EARLY * MIN ? [`予定の ${early}前に着きます`] : []),
        ] : [...(!isHome(a) && now.reach !== undefined ? [] : [`${a.name} → ${b.name}　${now.min} 分（余裕 ${SPARE} 分）`]), ...(now.how ? [now.how] : []), ...(whole ? [] : [...(end ? [`${end.spot.name}から歩き ${end.min} 分`] : []), `${clock(aim)} までに着く路線を調べます`])]), "",
        gone ? `出る時間（${clock(leave)}）を過ぎています` : late ? `出る　${clock(leave)}` : `準備　${clock(ready)}　/　出る　${clock(leave)}`,
      ].join("\n"),
      actions: steps.map(({ label }) => ({ label })),
    })
    const pick = typeof i === "number" ? steps[i]?.id : undefined
    if (pick === "set") return [
      { at: ready, label: `準備　${clock(leave)} に出る` },
      { at: leave, label: `出る時間　${clock(p.start)} ${p.title}`, go: {
        title: p.title, start: p.start, ...(c ? legsOf(a, b, now, ways, c, leave, reached) : {}),
        url: c ? c.route.url : routeURL(a.here ? null : now.start, b, now.by === "walk" || now.by === "ride"),
      } },
    ]
    if (pick === "route") await choose()
    else if (pick === "more") await more()
    else return null
  }
}

// ---- 今から行く ----

// 予定がなくても、今すぐ出るときの行き方を決めてもらう。マップを開くだけなら url だけ、経路をコピーしたら go も返す。null = やめた
export async function planNow(): Promise<{ url: string; go?: Trip } | null> {
  const looking = whereNow() // 行き先を選んでいる間に調べておく
  const b = await pickSpot("行き先")
  if (!b) return null
  const home = known().find((k) => k.home)?.spot, here = await looking
  const a = here ? (home && apart(here, home) <= AT_HOME ? home : here) : await pickFrom(null)
  if (!a) return null
  const ending = b.station ? Promise.resolve([]) : nearStations(b, true)
  const wet = isHome(a) && stations("bike").length ? await wait(rainBetween(Date.now(), Date.now() + 6 * 60 * MIN)).catch(() => null) : null
  const rainy = !!wet && wet !== "dry"
  const ways = await travel(a, b, undefined, rainy), ends = await ending
  const choosing = async () => {
    const st = isHome(a) ? undefined : await pickStation(a, b, undefined, ways)
    return st === undefined ? pickWay(ways, rainy ? wetText(wet as Wet) : "行き先に着くまでの時間です") : st
  }
  const trip = await leaveNow(a, b, ways, choosing, ends)
  return trip === "back" ? null : trip
}

type Last = { st: Station; how: string; min: number } // 家の駅と、そこから家までの行き方。min はホームを出てから家まで
// 今出たときの路線を調べ、使う経路を決めてもらう。last = 家へ帰るとき。"back" = 帰り方を選び直す
async function leaveNow(a: Spot, b: Spot, ways: Move[], choosing: () => Promise<Move | null>, ends: Near[], last?: Last): Promise<{ url: string; go?: Trip } | "back" | null> {
  let move: Move | null = ways.length ? await choosing() : { min: 0, how: "", start: a } // 時間が分からなくても、路線は調べられる
  let c = null as Copied | null
  while (true) {
    if (!move) return null
    const now: Move = move, whole = now.by === "walk" || now.by === "ride", url = routeURL(a.here ? null : a, last?.st ?? b, whole)
    const station = isKnown(now.start) || now.start.here ? "" : now.start.name
    const end = ends.find((n) => stationKey(n.spot.name) !== stationKey(station))
    const tail = last ? `${last.st.name}から${last.how}` : end ? `${end.spot.name}から歩き ${end.min} 分` : ""
    const from = Date.now() + (now.reach ?? 0) * MIN // 今出て、ホームに着く時刻
    const leave = c ? c.route.dep - c.min * MIN : 0, reached = c ? c.route.arr + c.out * MIN : 0
    const steps = [
      ...(c ? [{ id: "go", label: last ? "これで帰る" : "これで行く" }] : []),
      ...(whole ? [] : [{ id: "route", label: c ? "ヤフーで選び直す" : station ? `${station}からの路線を調べる` : "ヤフーで路線を調べる" }]),
      { id: "map", label: "マップで行く" },
      ...(last || ways.length > 1 ? [{ id: "way", label: "行き方を変える" }] : []),
    ]
    const i = await G.Dialog.actionSheet({
      title: `${b.name}へ`,
      message: (c ? [
        ...(c.min ? [boards(now, c.route) ? now.how : `${c.route.from}まで ${c.min} 分`] : []),
        ...c.route.legs.map((x) => `${clock(x.dep)} ${x.from} → ${clock(x.arr)} ${x.to}`),
        ...(c.out ? [`${c.route.to}から${c.outHow ?? `歩き ${c.out} 分`}`] : []), "",
        leave < Date.now() - MIN ? `${clock(leave)} に出ないと間に合いません。次の電車を選んでください` : `${clock(leave)} までに出る　/　${clock(reached)} 着`,
      ] : [
        ...(whole && last ? [`${last.st.name}まで歩き ${now.min} 分`, tail] : now.how ? [now.how] : []),
        ...(whole ? [`${clock(Date.now() + (now.min + (last?.min ?? 0)) * MIN)} ごろ着きます`] : [...(tail ? [tail] : []), `${clock(from)} から乗れる路線を調べます`]),
      ]).join("\n"),
      actions: steps.map(({ label }) => ({ label })),
    })
    const pick = typeof i === "number" ? steps[i]?.id : undefined
    if (pick === "map") return { url }
    if (pick === "go" && c) return { url, go: { title: b.name, start: reached, free: true, url: c.route.url, leave, ...(last ? { home: true } : {}), ...legsOf(a, b, now, ways, c, leave, reached) } }
    if (pick === "way") {
      if (last) return "back"
      const next = await choosing()
      if (next) { move = next; c = null }
    } else if (pick === "route") {
      const yahoo = searchURL(station, last?.st.name ?? end?.spot.name ?? b.name, from, true), before = await copies()
      if (!(await lookAt(yahoo.app, yahoo.web))) continue
      const after = await copies()
      if (after !== undefined && after === before) continue
      const route = await copiedRoute((r) => r.dep <= Date.now() ? `コピーした経路は ${clock(r.dep)} 発で、もう過ぎています`
        : r.dep > Date.now() + 6 * 60 * MIN ? `コピーした経路は ${new Date(r.dep).getMonth() + 1}/${new Date(r.dep).getDate()} の ${clock(r.dep)} 発です。日時を確かめてください` : null)
      const min = route && await access(a, route, now, ways)
      if (!route || typeof min !== "number") continue
      // 帰るときは、降りる駅が違っても、登録した駅ならその分数を使う
      const st = last && [last, ...homeWays()].find((x) => stationKey(x.st.name) === stationKey(route.to))
      const out = st ? st.min : await leaveStation(b, route, ends)
      if (typeof out === "number") c = { route, min, out, ...(st ? { outHow: st.how } : { exit: ends.find((n) => stationKey(n.spot.name) === stationKey(route.to))?.spot }) }
    } else return null
  }
}

// ---- 帰る ----

type Way = { at: number; label: string; note: string; url: string; late: boolean; last?: Last }
const homeWays = (): Last[] => (["bike", "bus"] as By[]).flatMap((by) => stations(by).map((st) => ({ st, how: `${WAYS[by]} ${st.min} 分`, min: st.min + (by === "bike" ? PARK : CHANGE) })))

// 今いる場所から to までの電車など。at = 着く時刻（終電のあとは、始発を待った時刻になる）
async function reach(here: Spot, to: Spot): Promise<{ at: number; walk: boolean; late: boolean } | null> {
  const now = Date.now()
  for (const type of ["transit", "walking"]) {
    try {
      const e = await wait<any>(api("MapDirections").calculateETA({ source: here.coordinate, destination: to.coordinate, transportType: type }))
      const sec = Number(e?.expectedTravelTime)
      if (!isFinite(sec) || sec < 0 || (type === "walking" && sec > WALK * 60)) continue
      const told = new Date(e.expectedArrivalDate ?? NaN).getTime()
      const at = Math.max(now + sec * 1000, isFinite(told) ? told : 0)
      return { at, walk: type === "walking", late: at - now > sec * 1000 + 60 * MIN }
    } catch {}
  }
  return null
}

const toURL = (to: Spot, walk = false) => `https://maps.apple.com/?daddr=${to.coordinate.latitude},${to.coordinate.longitude}&dirflg=${walk ? "w" : "r"}`

let asking = false
// 家までの行き方を選んでもらう。マップを開くだけなら url だけ、経路をコピーしたら go も返す。null = やめた
export async function askHome(): Promise<{ url: string; go?: Trip } | null> {
  if (asking) return null
  asking = true
  try {
    const home = known().find((k) => k.home)?.spot
    if (!home) {
      await G.Dialog.alert({ title: "「家」が登録されていません", message: "設定の「バックアップ」→「＋ 今いる場所を登録」で、家にいるときに登録してください" })
      return null
    }
    const here = await whereNow()
    const ways: Way[] = []
    if (here) {
      const via = (by: By) => stations(by).map(async (st): Promise<Way | null> => {
        const r = await reach(here, st)
        const word = by === "bike" ? "自転車" : "バス"
        const at = r && r.at + (st.min + (by === "bike" ? PARK : CHANGE)) * MIN
        return r && at ? {
          at, late: r.late, url: toURL(st, r.walk), last: homeWays().find((x) => x.st.name === st.name && x.how.startsWith(word)), label: `${clock(at)} 着　${st.name}から${word}`,
          note: `${st.name} ${clock(r.at)} 着 → ${word}など ${st.min + (by === "bike" ? PARK : CHANGE)} 分`,
        } : null
      })
      const direct = async (): Promise<Way | null> => {
        const r = await reach(here, home)
        return r && { at: r.at, late: r.late, url: toURL(home, r.walk), label: `${clock(r.at)} 着　${r.walk ? "歩き" : "マップの行き方"}`, note: "" }
      }
      ways.push(...(await Promise.all([...via("bike"), ...via("bus"), direct()])).filter((w): w is Way => !!w).sort((a, b) => a.at - b.at))
    }
    if (!ways.length) {
      const i = await G.Dialog.actionSheet({ title: "帰る", message: "着く時刻を調べられませんでした", actions: [{ label: "家までの経路をマップで開く" }] })
      return i === 0 ? { url: toURL(home) } : null
    }
    while (true) {
      const i = await G.Dialog.actionSheet({
        title: "帰る",
        message: [
          ...ways.map((w) => w.note).filter(Boolean), "", "今すぐ出たときの目安です",
          ...(ways.some((w) => w.late) ? ["待ち時間の長い行き方があります。終電のあとかもしれません"] : []),
        ].join("\n").trim(),
        actions: ways.map((w) => ({ label: w.label })),
      })
      const way = typeof i === "number" ? ways[i] : undefined
      if (!way) return null
      if (!way.last || !here) return { url: way.url }
      // 家の駅までの路線を、乗る駅を選んで調べる
      const last = way.last, moves = await travel(here, last.st, undefined, false)
      const trip = await leaveNow(here, home, moves, async () => {
        const st = await pickStation(here, last.st, undefined, moves)
        return st === undefined ? pickWay(moves, `${last.st.name}に着くまでの時間です`) : st
      }, [], last)
      if (trip !== "back") return trip
    }
  } finally {
    asking = false
  }
}
