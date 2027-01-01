// 寝る前のアラーム。今日のこれからと明日の予定を見せて、予定ごとに「何分前に鳴らすか」でセットする。
// 何分前かは予定の名前と場所で覚え、次からは選ぶだけで済む。毎回場所が違う予定は、移動時間から逆算する（trip.ts）。
// 時計アプリではなく、Scripting のアラーム（iOS 26 以上）にセットする

import * as S from "scripting"
import { clock, lastPlans, loadPlans } from "./plan"
import type { Plan } from "./plan"
import { type Trip, planNow, planTrip } from "./trip"
import type { Go } from "./trip"

const G: any = globalThis
const manager = (): any => (S as any).AlarmManager ?? G.AlarmManager
const uuid = (): string => ((S as any).UUID ?? G.UUID).string()

const KEY = "side_launcher_alarms"
const RULE_KEY = "side_launcher_alarm_rules"
const MIN = 60 * 1000
const FIRST = "60 35" // まだ覚えていない予定で、はじめに入れておく分数
const NIGHT = 5 // この時刻までは、まだ寝る前とみなして「今日」の予定だけを出す
const MOST = 6 // 選べる予定の数

// key = どの予定のアラームか。選び直したときに、同じ予定のものだけを入れ替える
type Alarm = { id: string; at: number; key: string; label: string; go?: Go }
// trip = 毎回、移動時間から決める予定の名前
type Rules = { title: Record<string, number[]>; place: Record<string, number[]>; trip: Record<string, boolean> }

const dayStart = (at: number, days = 0) => {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d.getTime()
}
const dateOf = (at: number) => {
  const d = new Date(at)
  return `${d.getMonth() + 1}/${d.getDate()}（${"日月火水木金土"[d.getDay()]}）`
}

// 出す日ごとの、これからの予定。終日の予定とタスクは、鳴らす時刻がないので出さない。朝 5 時までは今日だけ、そのあとは今日の残りと明日。
// 今日の残りがなければ、明日だけにする
export function nextDays(plans: Plan[], now: number): { day: number; name: string; list: Plan[] }[] {
  const listOf = (day: number) => {
    const next = dayStart(day, 1)
    return plans.filter((p) => !p.task && !p.allDay && p.start >= day && p.start < next && p.start > now)
  }
  const today = { day: dayStart(now), name: "今日", list: listOf(dayStart(now)) }
  if (new Date(now).getHours() < NIGHT) return [today]
  const tomorrow = { day: dayStart(now, 1), name: "明日", list: listOf(dayStart(now, 1)) }
  return today.list.length ? [today, tomorrow] : [tomorrow]
}

// ---- 何分前か ----

const loadRules = (): Rules => ({ title: {}, place: {}, trip: {}, ...G.Storage.get(RULE_KEY) })
const plain = (t: string) => t.normalize("NFKC").trim().toLowerCase()

// 名前で覚えたものが先。なければ、同じ場所のもの
export function ruleOf(p: Plan, rules: Rules = loadRules()): number[] | null {
  if (rules.trip[plain(p.title)]) return null
  return rules.title[plain(p.title)] ?? (p.place ? rules.place[plain(p.place)] : undefined) ?? null
}
const isTrip = (p: Plan) => !!loadRules().trip[plain(p.title)]
function saveTrip(p: Plan) {
  const rules = loadRules()
  rules.trip[plain(p.title)] = true
  delete rules.title[plain(p.title)]
  G.Storage.set(RULE_KEY, rules)
}
function saveRule(p: Plan, mins: number[]) {
  const rules = loadRules()
  delete rules.trip[plain(p.title)]
  rules.title[plain(p.title)] = mins
  if (p.place) rules.place[plain(p.place)] = mins
  G.Storage.set(RULE_KEY, rules)
}

// 「60 35」「60分前、35分前」を、早く鳴る順の分数にする。読めなければ null
export function parseMins(text: string): number[] | null {
  const parts = text.normalize("NFKC").replace(/分前?|前/g, " ").split(/[\s,、・と]+/).filter(Boolean)
  if (!parts.length || parts.length > 5 || !parts.every((x) => /^\d{1,3}$/.test(x))) return null
  return [...new Set(parts.map(Number))].sort((a, b) => b - a)
}

// 「7:30」「730」「7時半」などを、次にその時刻になるときに直す。読めなければ null
export function parseTime(text: string, now: number): number | null {
  const s = text.normalize("NFKC").replace(/\s/g, "").replace(/半$/, "30分")
  const m = /^(\d{1,2}):(\d{2})$/.exec(s) ?? /^(\d{1,2})時(?:(\d{1,2})分?)?$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s) ?? /^(\d{1,2})$/.exec(s)
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2] ?? 0)
  if (h > 23 || min > 59) return null
  const d = new Date(now)
  d.setHours(h, min, 0, 0)
  if (d.getTime() <= now) d.setDate(d.getDate() + 1)
  return d.getTime()
}

// ---- セットと取り消し ----

const idsIn = async (): Promise<string[]> => ((await manager().alarms()) ?? []).map((a: any) => String(a.id).toLowerCase())
const has = (ids: string[], id: string) => ids.includes(id.toLowerCase())
const saved = (): Alarm[] => {
  const v = G.Storage.get(KEY)
  return Array.isArray(v) ? v : []
}

// 今セットしてあるもの。消えているものは控えからも外す
async function current(): Promise<Alarm[]> {
  let list = saved().filter((a) => a.at > Date.now())
  try {
    const ids = await idsIn()
    list = list.filter((a) => has(ids, a.id))
    // 今日鳴り終わったものは、予定の横に「済」と出すために、その日のうちだけ残しておく。行き方は予定が始まるまで残す
    const rang = saved().filter((a) => a.at <= Date.now() && (a.at >= dayStart(Date.now()) || (a.go?.start ?? 0) > Date.now()))
    G.Storage.set(KEY, [...rang, ...list])
  } catch {} // 確かめられないときは、控えを信じる
  return list.sort((a, b) => a.at - b.at)
}

// 同じ名前の予定が 1 日に 2 つあっても分かるように、その日の何番目かも付ける。過ぎた予定も数えて、番号がずれないようにする
function keyIn(plans: Plan[], p: Plan): string {
  const day = dayStart(p.start)
  const same = plans.filter((x) => !x.task && !x.allDay && dayStart(x.start) === day && plain(x.title) === plain(p.title))
  return `${day}/${plain(p.title)}/${same.indexOf(p)}`
}

// 予定のアラームの有無。次に鳴る時刻、もう鳴り終わった（"済"）、まだない（""）。アラームを使えない iPhone では null。
// 時刻を入れてセットしたものも、同じ日の予定より前なら数える
export function alarmOf(plans: Plan[], p: Plan, now: number): string | null {
  if (!manager()?.isAvailable || p.task || p.allDay) return null
  const key = keyIn(plans, p)
  const mine = saved().filter((a) => a.at <= p.start && (a.key === key ? !moved(a, p) : a.key.startsWith("time/") && dayStart(a.at) === dayStart(p.start)))
  const next = mine.filter((a) => a.at > now).sort((a, b) => a.at - b.at)[0]
  return next ? clock(next.at) : mine.some((a) => a.key === key) ? "済" : ""
}
// セットしたあとで予定の時刻が変わったか。名前の前に、そのときの予定の時刻が入っている
const moved = (a: Alarm, p: Plan): boolean => {
  const at = a.label.startsWith("準備") ? null : /　(\d+:\d\d) /.exec(a.label)
  return !!at && at[1] !== clock(p.start)
}
// 出る時間が近い予定の行き方。移動時間から逆算してセットしたものだけ。出る 30 分前から、予定が始まるまで
const SOON = 30 * MIN
// 「今から行く」で決めた経路。着いて少したつまで出す
const NOW_KEY = "side_launcher_now_trip"
const STAY = 10 * MIN
const nowTrip = (now = Date.now()): Trip | null => {
  const t = G.Storage.get(NOW_KEY)
  return t?.legs && now < t.start + STAY && t.leave - now < 12 * 60 * MIN ? t : null
}
let depart = () => {}
export const watchDepart = (f: () => void) => { depart = f } // f = 「今から行く」の経路が決まったとき
export function keepTrip(go: Trip) {
  G.Storage.set(NOW_KEY, go)
  depart()
}
async function goFree() {
  const t = await planNow()
  if (!t) return
  if (t.go) keepTrip(t.go)
  else if ((await G.Safari.openURL(t.url)) === false) await tell("経路を開けません", "Apple のマップを開けませんでした")
}
export function goNow(now = Date.now()): (Go & { leave: number; near: number }) | null {
  const free = nowTrip(now)
  if (free) return { ...free, near: 1 }
  const plans = lastPlans() // まだ読めていなければ、セットしたときのままとみなす
  const [a] = saved()
    .filter((x) => x.go && now >= x.at - SOON && now < x.go.start)
    .filter((x) => !plans || plans.some((p) => p.start === x.go!.start && p.title === x.go!.title))
    .sort((x, y) => x.at - y.at)
  return a ? { ...a.go!, leave: a.at, near: Math.min(1, 1 - (a.at - now) / SOON) } : null
}
// ---- 寝る ----

// 夜に、眠りの浅い所で起こすアプリ（Sleep Meister）で合わせる時刻。次の朝にいちばん早く鳴るアラームから決める。
// at = 合わせる時刻（5 分きざみ） / from = 鳴り始めるころ / left = 寝られる残り（0〜1）
const BED_KEY = "side_launcher_bed" // 最後に開いた時刻
const REST = 60 * MIN // 開いてからこの間は出さない。早めに開いただけのときは、寝るころにまた出す
const EARLY = 30 * MIN // アプリが、合わせた時刻の何分前から鳴らすか
export function bedNow(now = Date.now()): { at: number; from: number; left: number } | null {
  const h = new Date(now).getHours()
  if (h < 21 && h >= 4) return null
  const day = dayStart(now, h >= 21 ? 1 : 0), hour = (n: number) => new Date(day).setHours(n, 0, 0, 0)
  const ago = now - Number(G.Storage.get(BED_KEY) ?? 0)
  if (ago >= 0 && ago < REST) return null
  const [first] = saved().map((a) => a.at).filter((at) => at >= hour(4) && at <= hour(12)).sort((a, b) => a - b)
  if (!first) return null
  const at = Math.floor(first / (5 * MIN)) * 5 * MIN, from = at - EARLY
  return from > now ? { at, from, left: Math.min(1, (at - now) / (at - hour(-3))) } : null
}
// 開いたことを控える。返すのは、開けなかったときに元へ戻すもの
export function wentToBed(now = Date.now()): () => void {
  const before = G.Storage.get(BED_KEY) ?? 0
  G.Storage.set(BED_KEY, now)
  return () => { G.Storage.set(BED_KEY, before) }
}

// 設定などで消されたものを、控えからも外す
export async function syncAlarms() {
  if (manager()?.isAvailable && saved().length) await current()
}

async function drop(list: Alarm[]) {
  for (const a of list) {
    const ok = await manager().cancel(a.id)
    if (ok === false && has(await idsIn(), a.id)) throw new Error("前のアラームを消せませんでした")
    G.Storage.set(KEY, saved().filter((x) => x.id !== a.id))
  }
}

async function add(a: Omit<Alarm, "id">): Promise<Alarm> {
  const M = manager()
  const attributes = M.Attributes.create({
    alert: M.AlertPresentation.create({
      title: a.label,
      stopButton: M.Button.create({ title: "止める", textColor: "#ffffff", systemImageName: "stop.fill" }),
    }),
    tintColor: "#c9b27c",
  })
  const configuration = attributes && M.Configuration.alarm({
    schedule: M.Schedule.fixed(new Date(a.at)), attributes, sound: M.Sound.default(),
  })
  if (!configuration) throw new Error("アラームの中身を作れませんでした")
  const next = { ...a, id: uuid() }
  await M.schedule(next.id, configuration)
  G.Storage.set(KEY, [...saved(), next])
  return next
}

type Item = { at: number; label: string; go?: Go }
// 全部入ったのを確かめてから、同じ予定の前のものを消す。途中で失敗したら、足した分を戻して前のものを残す
async function replace(key: string, items: Item[]) {
  const old = (await current()).filter((a) => a.key === key)
  const added: Alarm[] = []
  try {
    for (const it of items) added.push(await add({ ...it, key }))
    const ids = await idsIn()
    if (!added.every((a) => has(ids, a.id))) throw new Error("アラームが入ったことを確かめられませんでした")
  } catch (e) {
    try { await drop(added) } catch {}
    throw e
  }
  await drop(old)
  // 前に決めた、もう鳴り終わった分も忘れる。古い行き方が「行く」に残らないように
  G.Storage.set(KEY, saved().filter((a) => a.key !== key || added.some((x) => x.id === a.id)))
}

// ---- 選ぶ画面 ----

const tell = (title: string, message: string) => G.Dialog.alert({ title, message })
const timesOf = (list: Alarm[]) => list.map((a) => `${dateOf(a.at)} ${clock(a.at)}　${a.label}`).join("\n")

async function askMins(p: Plan): Promise<number[] | null> {
  const text = await G.Dialog.prompt({
    title: `「${p.title}」の何分前に鳴らす？`,
    message: "空白で区切ると何本でもセットできます。次からも同じ分数にします",
    defaultValue: ruleOf(p)?.join(" ") ?? FIRST,
  })
  if (!text?.trim()) return null
  const mins = parseMins(text)
  if (!mins) await tell("セットしていません", "分数を読めませんでした。60 35 のように入れてください")
  return mins
}

async function setAll(key: string, all: Item[]) {
  const items = all.filter((x) => x.at > Date.now())
  if (!items.length) {
    await tell("セットしていません", "鳴らす時刻がもう過ぎています")
    return
  }
  await replace(key, items)
  const late = all.length - items.length
  await tell("アラームをセットしました", items.map((x) => `${dateOf(x.at)} ${clock(x.at)}`).join("\n") + (late ? `\n\n過ぎている ${late} 本は入れていません` : ""))
}

const setMins = (p: Plan, key: string, mins: number[]) =>
  setAll(key, mins.map((m) => ({ at: p.start - m * MIN, label: `${m ? `${m} 分前` : "時間です"}　${clock(p.start)} ${p.title}` })))

async function setTrip(p: Plan, key: string) {
  const items = await planTrip(p)
  if (!items) return
  saveTrip(p)
  await setAll(key, items)
}

// 決め方を選んでもらってセットする
async function decide(p: Plan, key: string) {
  const i = await G.Dialog.actionSheet({
    title: `「${p.title}」の決め方`,
    message: "次からも同じ決め方にします",
    actions: [{ label: "移動時間から逆算する" }, { label: "何分前かを決める" }],
  })
  if (i === 0) await setTrip(p, key)
  if (i !== 1) return
  const mins = await askMins(p)
  if (!mins) return
  saveRule(p, mins)
  await setMins(p, key, mins)
}

let busy = false
export async function askAlarm() {
  if (busy) return
  busy = true
  try {
    if (!manager()?.isAvailable) {
      await tell("アラームを使えません", "この iPhone か、この版の Scripting では使えません（iOS 26 以上が必要です）")
      return
    }
    let plans: Plan[] = [], unread = false
    try { plans = await loadPlans() } catch { unread = true }
    const days = nextDays(plans, Date.now())
    const timed = days.flatMap((d) => d.list)
    const alarms = await current()
    const shown = timed.slice(0, MOST)
    const keyOf = (p: Plan) => keyIn(plans, p)
    const both = days.length > 1
    const nameOf = (p: Plan) => (both ? `${dayStart(p.start) === days[0].day ? "今日" : "明日"} ${p.title}` : p.title)

    const lines = days.flatMap((d, i) => {
      const out = d.list.slice(0, 8).map((p) => `${clock(p.start)}　${p.title}`)
      if (d.list.length > 8) out.push(`ほか ${d.list.length - 8} 件`)
      if (!out.length) out.push(unread ? "予定を読めませんでした" : "予定はありません")
      return both ? [...(i ? [""] : []), `${d.name} ${dateOf(d.day)}`, ...out] : out
    })
    // セット中のものは、予定ごとに 1 行にまとめる
    const sets = new Map<string, Alarm[]>()
    for (const a of alarms) sets.set(a.key, [...(sets.get(a.key) ?? []), a])
    if (alarms.length) lines.push("", "セット中のアラーム", ...[...sets].map(([key, list]) => {
      const p = timed.find((x) => keyOf(x) === key)
      const day = dayStart(list[0].at), now = Date.now()
      const when = day === dayStart(now) ? "今日" : day === dayStart(now, 1) ? "明日" : dateOf(day)
      const name = p?.title ?? (key.startsWith("time/") ? "" : key.split("/").slice(1, -1).join("/"))
      return `${when}${name && ` ${name}`}：${list.map((a) => clock(a.at)).join("・")}`
    }))
    // もう入っている予定の印。分数で決めた予定は、時刻がずれていたら（予定が動いたら）付けない
    const mark = (p: Plan) => {
      const set = (sets.get(keyOf(p)) ?? []).map((a) => a.at), mins = isTrip(p) ? null : ruleOf(p)
      const want = mins?.map((m) => p.start - m * MIN).filter((at) => at > Date.now())
      return set.length && (!want || (want.length === set.length && want.every((at) => set.includes(at)))) ? "✓ " : ""
    }

    type Act = { label: string; destructive?: boolean; run: () => Promise<void> }
    const going = nowTrip()
    const acts: Act[] = shown.map((p) => {
      const mins = ruleOf(p)
      if (isTrip(p)) return { label: `${mark(p)}${nameOf(p)}：移動時間から逆算`, run: () => setTrip(p, keyOf(p)) }
      if (!mins) return { label: `${nameOf(p)}：時刻を決める`, run: () => decide(p, keyOf(p)) }
      return { label: `${mark(p)}${nameOf(p)}：${mins.map((m) => clock(p.start - m * MIN)).join(" と ")}`, run: () => setMins(p, keyOf(p), mins) }
    })
    const known = shown.filter((p) => isTrip(p) || ruleOf(p))
    if (known.length) acts.push({
      label: "決め方を変える",
      run: async () => {
        const i = known.length === 1 ? 0 : await G.Dialog.actionSheet({ title: "どの予定？", message: "", actions: known.map((p) => ({ label: nameOf(p) })) })
        const p = typeof i === "number" ? known[i] : undefined
        if (p) await decide(p, keyOf(p))
      },
    })
    acts.push({ label: "今から行く…", run: goFree })
    if (going) acts.push({ label: `「${going.title}」へ行くのをやめる`, run: async () => { G.Storage.set(NOW_KEY, null) } })
    acts.push({
      label: "時刻を入力する",
      run: async () => {
        const text = await G.Dialog.prompt({ title: "鳴らす時刻", message: "例：7:30、730、7時半", defaultValue: "" })
        if (!text?.trim()) return
        const at = parseTime(text, Date.now())
        if (at === null) {
          await tell("セットしていません", "時刻を読めませんでした。7:30 のように入れてください")
          return
        }
        await replace(`time/${at}`, [{ at, label: "時間です" }]) // 時刻が違えば、何本でも足せる
        await tell("アラームをセットしました", `${dateOf(at)} ${clock(at)}`)
      },
    })
    if (alarms.length) acts.push({
      label: "アラームをすべて消す",
      destructive: true,
      run: async () => {
        await drop(alarms)
        await tell("アラームを消しました", timesOf(alarms))
      },
    })
    const i = await G.Dialog.actionSheet({
      title: both ? "アラーム" : `${days[0].name} ${dateOf(days[0].day)}`,
      message: lines.join("\n"),
      actions: acts.map(({ label, destructive }) => (destructive ? { label, destructive } : { label })),
    })
    if (typeof i === "number" && acts[i]) await acts[i].run()
  } catch (e: any) {
    const left = await current()
    await tell("アラームでエラーが出ました", `${String(e?.message ?? e)}\n\n${left.length ? `今セットしてあるもの\n${timesOf(left)}` : "アラームはセットされていません。時計アプリでかけてください"}`)
  } finally {
    busy = false
  }
}
