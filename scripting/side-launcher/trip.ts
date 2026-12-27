// 予定の場所までの移動時間から、家を出る時刻と準備を始める時刻を逆算する。
// 場所の検索と移動時間は Apple のマップに聞く。家の位置は、使い方の記録で登録した「家」を使う

import * as S from "scripting"
import { homeSpot } from "./journal"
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

type Spot = { name: string; coordinate: any }

// 行き先を選んでもらう。null = やめた
async function pickSpot(first: string): Promise<Spot | null> {
  let query = first, note = "例：渋谷駅。Apple のマップで探します"
  while (true) {
    if (!query) {
      const text = await G.Dialog.prompt({ title: "行き先はどこ？", message: note, defaultValue: "" })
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
        title: "行き先はここ？",
        message: `「${query}」の検索結果`,
        actions: [
          ...found.map((m, k) => ({ label: m.formattedAddress ? `${names[k]}（${String(m.formattedAddress).replace(/\s+/g, " ").slice(0, 40)}）` : names[k] })),
          { label: "行き先を入れ直す" },
        ],
      })
      if (typeof i !== "number") return null
      if (found[i]) return { name: names[i], coordinate: found[i].coordinate }
    }
    note = found.length ? "駅名やお店の名前を入れてください" : `「${query}」は見つかりませんでした。駅名などで入れ直してください`
    query = ""
  }
}

// Apple のマップで、家から行き先までの電車の経路を開く。戻ってくるまで待つ
let looking = false
export const lookingAtMap = () => looking
async function showRoute(to: Spot) {
  const home = homeSpot()
  if (!home) return
  const c = to.coordinate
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
    const ok = await G.Safari.openURL(`https://maps.apple.com/?saddr=${home.lat},${home.lon}&daddr=${c.latitude},${c.longitude}&dirflg=r`)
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

async function travel(to: Spot, arrive: number): Promise<Move | null> {
  const home = homeSpot()
  if (!home) return null
  const ask = async (transportType: string): Promise<number | null> => {
    try {
      const eta = await wait<any>(api("MapDirections").calculateETA({
        source: { latitude: home.lat, longitude: home.lon },
        destination: { latitude: to.coordinate.latitude, longitude: to.coordinate.longitude },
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

async function askTravel(to: Spot, now: string, note: string): Promise<Move | null> {
  while (true) {
    const text = await G.Dialog.prompt({ title: `${to.name}まで何分？`, message: note, defaultValue: now })
    if (!text?.trim()) return null
    const m = /^(\d{1,3})分?$/.exec(text.normalize("NFKC").trim())
    if (m) return { min: Number(m[1]), how: "入力した時間で" }
    note = "42 のように、分だけを数字で入れてください"
  }
}

// 鳴らす時刻を決めてもらう。null = やめた
export async function planTrip(p: Plan): Promise<{ at: number; label: string }[] | null> {
  let query = p.place && !/^https?:/i.test(p.place) ? p.place.replace(/\s+/g, " ") : ""
  while (true) {
    const to = await pickSpot(query)
    if (!to) return null
    let move = await travel(to, p.start - SPARE * MIN)
    if (!move) {
      move = await askTravel(to, "", homeSpot()
        ? "移動時間を調べられませんでした。乗換案内などで見た分数を入れてください"
        : "「家」が登録されていないので、調べられません。分数を入れてください")
    }
    while (move) {
      const leave = p.start - (move.min + SPARE) * MIN, ready = leave - READY * MIN
      const i = await G.Dialog.actionSheet({
        title: `${clock(p.start)}　${p.title}`,
        message: [
          to.name, `${move.how} ${move.min} 分（ほかに余裕 ${SPARE} 分）`, "",
          `準備　${clock(ready)}`, `出る　${clock(leave)}`,
        ].join("\n"),
        actions: [
          { label: "この 2 本をセットする" }, { label: "移動の分数を直す" }, { label: "行き先を変える" },
          ...(homeSpot() ? [{ label: "マップで経路を見る" }] : []),
        ],
      })
      if (i === 0) return [
        { at: ready, label: `準備　${clock(leave)} に出る` },
        { at: leave, label: `出る時間　${clock(p.start)} ${p.title}` },
      ]
      if (i === 1) move = await askTravel(to, String(move.min), "家からの分数を入れてください") ?? move
      else if (i === 2) break
      else if (i === 3) await showRoute(to)
      else return null
    }
    if (!move) return null
    query = ""
  }
}
