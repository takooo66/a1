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

type Spot = { name: string; coordinate: { latitude: number; longitude: number } }

const known = () => knownSpots().map((p) => ({ home: p.home, spot: { name: p.name, coordinate: { latitude: p.lat, longitude: p.lon } } as Spot }))

const search = async (query: string, options = {}): Promise<any[]> => {
  try { return ((await wait<any[]>(api("MapSearch").locate({ query, ...options }))) ?? []).filter((m) => m?.coordinate) } catch { return [] }
}
const isStation = (m: any) => /駅$/.test(String(m.name ?? "")) || /transport/i.test(String(m.pointOfInterestCategory ?? ""))
// 場所を探す。「○○」だけだと同じ名前の町が見つかることがあるので、「○○駅」も探して先に出す
async function findSpots(query: string): Promise<{ name: string; address: string; coordinate: Spot["coordinate"] }[]> {
  const key = stationKey(query), bare = !/駅$/.test(query) && key.length <= 12
  const [all, near] = await Promise.all([search(query), bare ? search(`${query}駅`, { resultTypes: ["pointOfInterest"] }) : []])
  const station = near.find((m) => isStation(m) && stationKey(String(m.name ?? "")) === key)
  const same = (m: any) => Math.hypot(m.coordinate.latitude - station.coordinate.latitude, m.coordinate.longitude - station.coordinate.longitude) < 0.001 // 100 m くらい
  // 駅の名前には「駅」を付けて、町と見分けられるようにする
  const rest = station ? all.filter((m) => !(isStation(m) && stationKey(String(m.name ?? "")) === key && same(m))) : all
  return [...(station ? [station] : []), ...rest].slice(0, 5).map((m) => ({
    name: m === station ? `${String(m.name).replace(/駅$/, "")}駅` : String(m.name ?? query),
    address: String(m.formattedAddress ?? "").replace(/\s+/g, " ").slice(0, 40),
    coordinate: { latitude: m.coordinate.latitude, longitude: m.coordinate.longitude },
  }))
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
      if (found[i]) return { name: found[i].name, coordinate: found[i].coordinate }
    }
    note = found.length ? "駅名やお店の名前を入れてください" : `「${query}」は見つかりませんでした。駅名などで入れ直してください`
    query = ""
  }
}

// 出発場所を選んでもらう。登録した場所が先で、ほかは検索する
async function pickFrom(): Promise<Spot | null> {
  const list = known().map((k) => k.spot)
  if (!list.length) return pickSpot("出発場所")
  const i = await G.Dialog.actionSheet({
    title: "どこから出る？",
    message: "この 1 回だけです。次はまた家からになります",
    actions: [...list.map((p) => ({ label: p.name })), { label: "ほかの場所を探す" }],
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
async function travel(from: Spot, to: Spot, arrive: number, wet: boolean): Promise<Move[]> {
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
      walk && walk.min <= (trains.size ? FAR : train ? 0 : WALK) ? { min: walk.min, how: "全部歩き", start: from, by: "walk" } : null,
    ]
  }
  const all = await Promise.all([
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
export type Go = { url: string; title: string; start: number; legs?: Leg[]; map?: string; here?: string }

const copies = async (): Promise<unknown> => { try { return await api("Pasteboard").changeCount } catch { return undefined } }
// コピーしてある経路を読む。null = 使えない（理由は知らせてある）
async function copiedRoute(p: Plan): Promise<Route | null> {
  const no = async (message: string) => { await G.Dialog.alert({ title: "経路を読めませんでした", message }); return null }
  let text = ""
  try { text = String((await api("Pasteboard").getString()) ?? "") } catch {}
  const r = parseRoute(text)
  if (!r) return no("ヤフーの乗換案内で使う経路を開き、共有から経路をコピーして戻ってください")
  if (r.dep <= Date.now()) return no(`コピーした経路は ${clock(r.dep)} 発で、もう過ぎています。ヤフーで ${clock(p.start - SPARE * MIN)} 着になっているか確かめてください`)
  if (r.dep >= p.start || p.start - r.arr > 6 * 60 * MIN) return no(`コピーした経路は ${new Date(r.dep).getMonth() + 1}/${new Date(r.dep).getDate()} の ${clock(r.dep)} 発です。この予定と時間が合いません`)
  return r
}
// 出発場所から、経路の最初の駅のホームまでの分数。選んだ行き方の駅を先に見る。null = やめた
async function access(from: Spot, r: Route, now: Move, ways: Move[]): Promise<number | null> {
  const same = (name: string) => stationKey(name) === stationKey(r.from)
  if (same(from.name)) return 0
  const known = [now, ...ways.filter((m) => m.by === now.by), ...ways].find((m) => m.reach !== undefined && same(m.start.name))
  return known?.reach ?? askMin(`${from.name}から${r.from}まで何分？`, "10", "ホームに着くまでの分数を入れてください")
}

// 鳴らす時刻を決めてもらう。null = やめた
export async function planTrip(p: Plan): Promise<{ at: number; label: string; go?: Go }[] | null> {
  const place = p.place && !/^https?:/i.test(p.place) ? p.place.replace(/\s+/g, " ") : ""
  let to = await pickSpot("行き先", place)
  if (!to) return null
  let from = known().find((k) => k.home)?.spot ?? await pickFrom()
  if (!from) return null
  let ways: Move[] = [], move: Move | null = null
  let copied: { route: Route; min: number } | null = null // ヤフーからコピーした経路。あれば、時刻はこちらで決める
  // 行くときから帰ってくるころまでの天気。自転車を使わないなら調べない
  const usesBike = () => stations("bike").length > 0
  let wet: Wet | "dry" | null | undefined
  const rain = () => (wet && wet !== "dry" ? `${wetText(wet)}${stations("bus").length ? "" : "。バスの駅を登録すると、選べます"}` : "行き先に着くまでの時間です")
  while (true) {
    if (!move) {
      if (wet === undefined && isHome(from) && usesBike()) {
        wet = await wait(rainBetween(p.start - 2 * 60 * MIN, Math.min(p.end, p.start + 12 * 60 * MIN) + 60 * MIN)).catch(() => null)
      }
      ways = await travel(from, to, p.start - SPARE * MIN, !!wet && wet !== "dry")
      move = ways.length ? await pickWay(ways, rain()) : await askTravel(from, to, "", "移動時間を調べられませんでした。乗換案内などで見た分数を入れてください")
    }
    if (!move) return null
    const a: Spot = from, b: Spot = to, now: Move = move
    const c = copied as { route: Route; min: number } | null
    const leave = c ? c.route.dep - c.min * MIN : p.start - (now.min + SPARE) * MIN, ready = leave - READY * MIN
    // 選び直すのをやめたときは、何も変えずに同じ画面へ戻る
    const station = isKnown(now.start) ? "" : now.start.name // 「家」のような自分で付けた名前では、ヤフーで探せない
    const yahoo = searchURL(station, b.name, p.start - SPARE * MIN)
    // ヤフーで経路をコピーして戻ったら読み込む。何もコピーしていなければ、そのまま
    const choose = async () => {
      const before = await copies()
      if (!(await lookAt(yahoo.app, yahoo.web))) return
      const after = await copies()
      if (after !== undefined && after === before) return
      const route = await copiedRoute(p)
      const min = route && await access(a, route, now, ways)
      if (route && typeof min === "number") copied = { route, min }
    }
    const acts: { label: string; run: () => Promise<void> }[] = [
      ...(ways.length > 1 ? [{
        label: "行き方を変える",
        run: async () => { const next = await pickWay(ways, rain()); if (next) { move = next; copied = null } },
      }] : []),
      { label: "出発場所を変える", run: async () => { const next = await pickFrom(); if (next) { from = next; move = copied = null } } },
      { label: "行き先を変える", run: async () => { const next = await pickSpot("行き先"); if (next) { to = next; move = copied = null } } },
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
    const lead = c ? Math.floor((p.start - c.route.arr) / MIN) : 0, early = lead < 60 ? `${lead} 分` : `${Math.floor(lead / 60)} 時間${lead % 60 ? ` ${lead % 60} 分` : ""}`
    // 経路の最初の駅。行き方で出した駅なら、その位置を使う
    const board = (name: string) => [now, ...ways].find((m) => m.reach !== undefined && stationKey(m.start.name) === stationKey(name))?.start ?? (stationKey(a.name) === stationKey(name) ? a : `${stationKey(name)}駅`)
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
          ...(c.min ? [`${c.route.from}まで ${c.min} 分`] : []),
          ...c.route.legs.map((x) => `${clock(x.dep)} ${x.from} → ${clock(x.arr)} ${x.to}`),
          ...(c.route.arr > p.start ? ["予定の時刻より遅く着きます"] : p.start - c.route.arr >= EARLY * MIN ? [`予定の ${early}前に着きます`] : []),
        ] : [`${a.name} → ${b.name}　${now.min} 分（余裕 ${SPARE} 分）`, ...(now.how ? [now.how] : []), ...(whole ? [] : [`${clock(p.start - SPARE * MIN)} までに着く路線を調べます`])]), "",
        gone ? `出る時間（${clock(leave)}）を過ぎています` : late ? `出る　${clock(leave)}` : `準備　${clock(ready)}　/　出る　${clock(leave)}`,
      ].join("\n"),
      actions: steps.map(({ label }) => ({ label })),
    })
    const pick = typeof i === "number" ? steps[i]?.id : undefined
    if (pick === "set") return [
      { at: ready, label: `準備　${clock(leave)} に出る` },
      { at: leave, label: `出る時間　${clock(p.start)} ${p.title}`, go: {
        title: p.title, start: p.start, ...(c ? { legs: c.route.legs, map: routeURL(board(c.route.from), b), here: routeURL(null, b) } : {}),
        url: c ? c.route.url : routeURL(now.start, b, now.by === "walk" || now.by === "ride"),
      } },
    ]
    if (pick === "route") await choose()
    else if (pick === "more") await more()
    else return null
  }
}

// ---- 帰る ----

type Way = { at: number; label: string; note: string; url: string; late: boolean }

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
// 家までの行き方を選んでもらい、マップの URL を返す。null = やめた
export async function askHome(): Promise<string | null> {
  if (asking) return null
  asking = true
  try {
    const home = known().find((k) => k.home)?.spot
    if (!home) {
      await G.Dialog.alert({ title: "「家」が登録されていません", message: "設定の「バックアップ」→「＋ 今いる場所を登録」で、家にいるときに登録してください" })
      return null
    }
    const l = await wait<any>(api("Location").requestCurrent({ forceRequest: true })).catch(() => null)
    const ways: Way[] = []
    if (l && isFinite(l.latitude) && isFinite(l.longitude)) {
      const here: Spot = { name: "今いる場所", coordinate: { latitude: l.latitude, longitude: l.longitude } }
      const via = (by: By) => stations(by).map(async (st): Promise<Way | null> => {
        const r = await reach(here, st)
        const word = by === "bike" ? "自転車" : "バス"
        const at = r && r.at + (st.min + (by === "bike" ? PARK : CHANGE)) * MIN
        return r && at ? {
          at, late: r.late, url: toURL(st, r.walk), label: `${clock(at)} 着　${st.name}から${word}`,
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
      return i === 0 ? toURL(home) : null
    }
    const i = await G.Dialog.actionSheet({
      title: "帰る",
      message: [
        ...ways.map((w) => w.note).filter(Boolean), "", "今すぐ出たときの目安です",
        ...(ways.some((w) => w.late) ? ["待ち時間の長い行き方があります。終電のあとかもしれません"] : []),
      ].join("\n").trim(),
      actions: ways.map((w) => ({ label: w.label })),
    })
    return typeof i === "number" && ways[i] ? ways[i].url : null
  } finally {
    asking = false
  }
}
