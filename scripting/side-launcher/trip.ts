// 予定の場所までの移動時間から、家を出る時刻と準備を始める時刻を逆算する。
// 場所の検索と移動時間は Apple のマップに聞く。出発はふだん「家」（使い方の記録で登録した場所）で、途中で変えられる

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

type Move = { min: number; how: string }

async function travel(from: Spot, to: Spot, arrive: number): Promise<Move | null> {
  const ask = async (transportType: string): Promise<number | null> => {
    try {
      const eta = await wait<any>(api("MapDirections").calculateETA({
        source: from.coordinate,
        destination: to.coordinate,
        transportType,
        arrivalDate: new Date(arrive),
      }))
      const sec = eta?.expectedTravelTime
      return typeof sec === "number" && isFinite(sec) && sec >= 0 ? Math.ceil(sec / 60) : null
    } catch {
      return null
    }
  }
  const train = await ask("transit")
  if (train !== null) return { min: train, how: "電車などで" }
  const walk = await ask("walking")
  return walk !== null && walk <= WALK ? { min: walk, how: "歩いて" } : null
}

async function askTravel(from: Spot, to: Spot, now: string, note: string): Promise<Move | null> {
  while (true) {
    const text = await G.Dialog.prompt({ title: `${from.name}から${to.name}まで何分？`, message: note, defaultValue: now })
    if (!text?.trim()) return null
    const m = /^(\d{1,3})分?$/.exec(text.normalize("NFKC").trim())
    if (m) return { min: Number(m[1]), how: "入力した時間で" }
    note = "42 のように、分だけを数字で入れてください"
  }
}

// 鳴らす時刻を決めてもらう。null = やめた
export async function planTrip(p: Plan): Promise<{ at: number; label: string }[] | null> {
  const place = p.place && !/^https?:/i.test(p.place) ? p.place.replace(/\s+/g, " ") : ""
  let to = await pickSpot("行き先", place)
  if (!to) return null
  let from = known().find((k) => k.home)?.spot ?? await pickFrom()
  if (!from) return null
  let move: Move | null = null
  while (true) {
    move ??= await travel(from, to, p.start - SPARE * MIN)
      ?? await askTravel(from, to, "", "移動時間を調べられませんでした。乗換案内などで見た分数を入れてください")
    if (!move) return null
    const leave = p.start - (move.min + SPARE) * MIN, ready = leave - READY * MIN
    const i = await G.Dialog.actionSheet({
      title: `${clock(p.start)}　${p.title}`,
      message: [
        `${from.name} → ${to.name}`, `${move.how} ${move.min} 分（ほかに余裕 ${SPARE} 分）`, "",
        `準備　${clock(ready)}`, `出る　${clock(leave)}`,
      ].join("\n"),
      actions: [
        { label: "この 2 本をセットする" }, { label: "出発場所を変える" }, { label: "行き先を変える" },
        { label: "移動の分数を直す" }, { label: "マップで経路を見る" },
      ],
    })
    if (i === 0) return [
      { at: ready, label: `準備　${clock(leave)} に出る` },
      { at: leave, label: `出る時間　${clock(p.start)} ${p.title}` },
    ]
    // 選び直すのをやめたときは、前のままの画面に戻る
    if (i === 1 || i === 2) {
      const next = i === 1 ? await pickFrom() : await pickSpot("行き先")
      if (!next) continue
      if (i === 1) from = next
      else to = next
      move = null
    } else if (i === 3) move = await askTravel(from, to, String(move.min), "移動にかかる分数を入れてください") ?? move
    else if (i === 4) await showRoute(from, to)
    else return null
  }
}
