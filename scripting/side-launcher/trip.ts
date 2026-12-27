// 予定の場所までの移動時間から、家を出る時刻と準備を始める時刻を逆算する。
// 場所の検索と移動時間は Apple のマップに聞く。出発はふだん「家」（使い方の記録で登録した場所）で、途中で変えられる。
// 家からは、登録した駅まで自転車で行く場合も調べて、早い方を選ぶ

import * as S from "scripting"
import { knownSpots } from "./journal"
import { clock } from "./plan"
import type { Plan } from "./plan"

const G: any = globalThis
const MIN = 60 * 1000
const SPARE = 10 // 早めに着くための余裕（分）
const READY = 60 // 出る何分前に準備を始めるか
const WALK = 30 // 電車の時間が分からないとき、歩きでこの分数までなら歩きとみなす
const AWAY = 2500 // マップへ切り替わるのを待つ時間（ミリ秒）
const PARK = 5 // 自転車を停めてホームに着くまで（分）
const BIKE = 200 // 自転車で 1 分に進む距離（m）。はじめに入れておく分数を見積もるだけ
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

// 場所を探して選んでもらう。what = 「行き先」か「出発場所」。null = やめた
async function pickSpot(what: string, first = ""): Promise<Spot | null> {
  let query = first, note = "例：渋谷駅。Apple のマップで探します"
  while (true) {
    if (!query) {
      const text = await G.Dialog.prompt({ title: `${what}はどこ？`, message: note, defaultValue: "" })
      if (!text?.trim()) return null
      query = text.trim()
    }
    let found: any[] = []
    try {
      found = ((await wait<any[]>(api("MapSearch").locate({ query }))) ?? []).filter((m) => m?.coordinate).slice(0, 5)
    } catch {}
    if (found.length) {
      const names = found.map((m) => String(m.name ?? query))
      const i = await G.Dialog.actionSheet({
        title: `${what}はここ？`,
        message: `「${query}」の検索結果`,
        actions: [
          ...found.map((m, k) => ({ label: m.formattedAddress ? `${names[k]}（${String(m.formattedAddress).replace(/\s+/g, " ").slice(0, 40)}）` : names[k] })),
          { label: `${what}を入れ直す` },
        ],
      })
      if (typeof i !== "number") return null
      if (found[i]) return { name: names[i], coordinate: { latitude: found[i].coordinate.latitude, longitude: found[i].coordinate.longitude } }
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

// Apple のマップで、出発場所から行き先までの電車の経路を開く。戻ってくるまで待つ
let looking = false
export const lookingAtMap = () => looking
async function showRoute(from: Spot, to: Spot) {
  const at = ({ coordinate: c }: Spot) => `${c.latitude},${c.longitude}`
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
    const ok = await G.Safari.openURL(`https://maps.apple.com/?saddr=${at(from)}&daddr=${at(to)}&dirflg=r`)
    if (ok === false) throw new Error("マップを開けませんでした")
    await new Promise((r) => setTimeout(r, AWAY))
    if (left) await returned
    await new Promise((r) => setTimeout(r, 400)) // 戻ってすぐだと、次の選択画面が出ないことがある
  } catch (e: any) {
    await G.Dialog.alert({ title: "経路を開けません", message: String(e?.message ?? e) })
  } finally {
    try { events?.removeListener?.(listen) } catch {}
    looking = false
  }
}

// how = 画面に出す説明 / start = 地図で経路を見るときの出発点
type Move = { min: number; how: string; start: Spot }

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

// ---- 家から自転車で行く駅 ----

type Station = Spot & { bike: number }
const stations = (): Station[] => {
  const v = G.Storage.get(STATION_KEY)
  return Array.isArray(v) ? v : []
}
const isHome = (p: Spot) => known().some((k) => k.home && k.spot.name === p.name)

// 駅と自転車の分数を登録してもらう。途中でやめたら、前のまま
async function askStations(home: Spot) {
  const old = stations()
  const text = await G.Dialog.prompt({
    title: "自転車で行く駅", message: "2 つ以上は空白で区切ってください。登録は iPhone の中だけに残ります", defaultValue: old.map((x) => x.name).join(" "),
  })
  if (text === null || text === undefined) return
  const next: Station[] = []
  for (const name of [...new Set<string>(text.split(/[\s,、・]+/).filter(Boolean))].slice(0, 4)) {
    const before = old.find((x) => x.name === name)
    const spot = before ?? await pickSpot("駅", name)
    if (!spot) return
    const walk = before ? null : await eta(home, spot, "walking")
    const guess = before ? before.bike : walk && walk.distance > 0 ? Math.ceil(walk.distance / BIKE) : ""
    const min = await askMin(`${name}まで自転車で何分？`, String(guess), before || guess === "" ? "分だけを数字で入れてください" : "道のりから見積もった分数です。違えば直してください")
    if (min === null) return
    next.push({ name, coordinate: spot.coordinate, bike: min })
  }
  G.Storage.set(STATION_KEY, next)
}

// 行き方を早い順に並べる。空 = 調べられなかった
async function travel(from: Spot, to: Spot, arrive: number): Promise<Move[]> {
  const byBike = (isHome(from) ? stations() : []).map(async (st): Promise<Move | null> => {
    const train = await eta(st, to, "transit", arrive)
    return train && {
      min: st.bike + PARK + train.min, start: st,
      how: `${st.name}から（自転車 ${st.bike} 分・駐輪など ${PARK} 分・電車など ${train.min} 分）`,
    }
  })
  const direct = async (): Promise<Move | null> => {
    const train = await eta(from, to, "transit", arrive)
    if (train) return { min: train.min, how: byBike.length ? "自転車なしで、電車など" : "電車など", start: from }
    const walk = await eta(from, to, "walking", arrive)
    return walk && walk.min <= WALK ? { min: walk.min, how: "歩き", start: from } : null
  }
  const all = await Promise.all([...byBike, direct()])
  return all.filter((m): m is Move => !!m).sort((a, b) => a.min - b.min)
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

// 鳴らす時刻を決めてもらう。null = やめた
export async function planTrip(p: Plan): Promise<{ at: number; label: string }[] | null> {
  const place = p.place && !/^https?:/i.test(p.place) ? p.place.replace(/\s+/g, " ") : ""
  let to = await pickSpot("行き先", place)
  if (!to) return null
  let from = known().find((k) => k.home)?.spot ?? await pickFrom()
  if (!from) return null
  let ways: Move[] = [], move: Move | null = null
  while (true) {
    if (!move) {
      ways = await travel(from, to, p.start - SPARE * MIN)
      move = ways[0] ?? await askTravel(from, to, "", "移動時間を調べられませんでした。乗換案内などで見た分数を入れてください")
    }
    if (!move) return null
    const a: Spot = from, b: Spot = to, now: Move = move
    const leave = p.start - (now.min + SPARE) * MIN, ready = leave - READY * MIN
    // 選び直すのをやめたときは、何も変えずに同じ画面へ戻る
    const acts: { label: string; run: () => Promise<void> }[] = [
      ...(ways.length > 1 ? [{
        label: "行き方を選ぶ",
        run: async () => {
          const i = await G.Dialog.actionSheet({ title: "行き方", message: "早い順です", actions: ways.map((w) => ({ label: `${w.min} 分　${w.how}` })) })
          if (typeof i === "number" && ways[i]) move = ways[i]
        },
      }] : []),
      { label: "出発場所を変える", run: async () => { const next = await pickFrom(); if (next) { from = next; move = null } } },
      { label: "行き先を変える", run: async () => { const next = await pickSpot("行き先"); if (next) { to = next; move = null } } },
      { label: "移動の分数を直す", run: async () => { move = await askTravel(a, b, String(now.min), "全部でかかる分数を入れてください") ?? now } },
      { label: "マップで経路を見る", run: () => showRoute(now.start, b) },
      ...(isHome(a) ? [{ label: stations().length ? "自転車で行く駅を変える" : "自転車で行く駅を登録", run: async () => { await askStations(a); move = null } }] : []),
    ]
    const i = await G.Dialog.actionSheet({
      title: `${clock(p.start)}　${p.title}`,
      message: [
        `${a.name} → ${b.name}　${now.min} 分`, now.how, `ほかに余裕 ${SPARE} 分`, "",
        `準備　${clock(ready)}`, `出る　${clock(leave)}`,
      ].join("\n"),
      actions: [{ label: "この 2 本をセットする" }, ...acts.map(({ label }) => ({ label }))],
    })
    if (i === 0) return [
      { at: ready, label: `準備　${clock(leave)} に出る` },
      { at: leave, label: `出る時間　${clock(p.start)} ${p.title}` },
    ]
    if (typeof i !== "number" || !acts[i - 1]) return null
    await acts[i - 1].run()
  }
}
