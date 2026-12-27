// 「今日」の予定。カレンダーを読むところと、扇形の時間軸（上が朝、下が夜）の計算

import * as S from "scripting"
import type { Cmd } from "./art"

const G: any = globalThis
const CalendarEvent: any = (S as any).CalendarEvent ?? G.CalendarEvent
const Device: any = (S as any).Device ?? G.Device

export type Plan = { title: string; start: number; end: number; allDay: boolean; task?: boolean; place?: string }

const TASK = /^☐\s*/ // Google のタスクを写したもの（scripting/google-tasks）に付いている印
const TASK_BACK = 3 // 写しが今日に移る前でも出せるように、タスクだけ何日前の分まで読むか
const HOUR = 60 * 60 * 1000
const PLAN_KEY = "side_launcher_plan"

// 予定を出すか。出さないときは天気だけになる
let on: boolean | null = null
export const loadPlanOn = (): boolean => (on ??= G.Storage.get(PLAN_KEY) !== false)
export function savePlanOn(next: boolean) {
  on = next
  G.Storage.set(PLAN_KEY, next)
}

// 前に予定を読めたか。まだなら、コマンドの途中で許可を聞かないように、読みに行かない
const READ_KEY = "side_launcher_plan_read"
export const planReadable = (): boolean => G.Storage.get(READ_KEY) === true
let last: Plan[] | null = null
export const lastPlans = (): Plan[] | null => last

const midnight = (at: number, days = 0) => {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

// 今日と明日の予定
export async function loadPlans(): Promise<Plan[]> {
  if (typeof CalendarEvent?.getAll !== "function") throw new Error("この版の Scripting では予定を読めません")
  const now = Date.now()
  let timer: any
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error("カレンダーから返事がありません")), 60000) // 許可を聞かれている間も待つ
  })
  try {
    const found: any[] = await Promise.race([
      CalendarEvent.getAll(new Date(midnight(now, -TASK_BACK)), new Date(midnight(now, 2))), late,
    ])
    if (!planReadable()) G.Storage.set(READ_KEY, true)
    const next = (found ?? [])
      .map((e: any): Plan => {
        const title = String(e.title ?? "").trim()
        const task = !!e.isAllDay && TASK.test(title)
        return {
          title: (task ? title.replace(TASK, "") : title) || "（名前なし）",
          task,
          start: +new Date(e.startDate),
          end: +new Date(e.endDate),
          allDay: !!e.isAllDay,
          place: String(e.location ?? "").trim(),
        }
      })
      .filter((p) => isFinite(p.start) && isFinite(p.end))
      .sort((a, b) => a.start - b.start || b.end - a.end)
    // 中身が同じなら前のものを返す。画面を作り直さずに済む
    if (!last || JSON.stringify(last) !== JSON.stringify(next)) last = next
    return last
  } finally {
    clearTimeout(timer)
  }
}

export function batteryLevel(): number | null {
  try {
    const v = Device?.batteryLevel
    return typeof v === "number" && v >= 0 && v <= 1 ? v : null
  } catch {
    return null
  }
}

// ---- 並べ方 ----

export const PLAN_IN = 190 // ホイールの中心から板の内側まで
export const PLAN_OUT = 320
const SPAN = 81 // 時間軸の端の角度（正面が 0、上がマイナス）
const MIN = 6.4 // 短い予定でも、文字が入るようにこの角度は取る
const LANES = 2 // 重なった予定を、内側と外側に分けて置く数
const MOST = 10 // 板の数。多すぎると開く動きが引っかかる

export type Block = { plan: Plan; from: number; to: number; a: number; b: number; lane: number; lanes: number }
export type DayPlan = {
  blocks: Block[]
  hours: { hour: number; angle: number }[]
  angleOf: (at: number) => number
  allDay: Plan[]
  tasks: string[] // 今日やること。前の日から残っているものが先
  more: number // 置ききれなかった予定の数
  tomorrow: Plan | null
}

export function dayPlan(plans: Plan[], now: number): DayPlan {
  const day = midnight(now), next = midnight(now, 1)
  const all = plans.filter((p) => p.start < next && (p.end > day || p.start >= day))
  const today = all.filter((p) => !p.task)
  const LATE = /（\d+\/\d+から）$/
  const late = (t: string) => LATE.test(t) ? 0 : 1
  // 前の日のまま残っている写しは、まだ終わっていないタスク
  const taskName = (p: Plan) => {
    const d = new Date(p.start)
    return p.start >= day || LATE.test(p.title) ? p.title : `${p.title}（${d.getMonth() + 1}/${d.getDate()}から）`
  }
  const timed = today.filter((p) => !p.allDay && !(p.start <= day && p.end >= next)) // 丸 1 日のものは終日と同じ
  const cut = timed.map((plan) => ({ plan, from: Math.max(plan.start, day), to: Math.min(Math.max(plan.end, plan.start), next) }))

  // ふだんは 8 時から 22 時。はみ出す予定や今の時刻があれば広げる
  const hourOf = (at: number) => (at - day) / HOUR
  const first = Math.max(0, Math.min(8, Math.floor(hourOf(now)), ...cut.map((c) => Math.floor(hourOf(c.from)))))
  const last = Math.min(24, Math.max(22, Math.ceil(hourOf(now)), ...cut.map((c) => Math.ceil(hourOf(c.to)))))
  const per = (2 * SPAN) / (last - first)
  const angleOf = (at: number) => -SPAN + (hourOf(at) - first) * per

  const blocks: Block[] = []
  let group: Block[] = [] // 続けて重なっている予定
  let more = 0
  const close = () => {
    const lanes = Math.max(0, ...group.map((b) => b.lane)) + 1
    group.forEach((b) => { b.lanes = lanes })
    group = []
  }
  for (const c of cut) {
    let a = angleOf(c.from)
    let b = Math.max(angleOf(c.to), a + MIN)
    if (b > SPAN + 2) { // 夜遅くの短い予定
      b = SPAN + 2
      a = Math.min(a, b - MIN)
    }
    if (group.length && group.every((x) => x.b <= a + 0.01)) close()
    const lane = Array.from({ length: LANES }, (_, i) => i).find((i) => group.every((x) => x.lane !== i || x.b <= a + 0.01))
    if (lane === undefined || blocks.length >= MOST) {
      more++
      continue
    }
    const block = { ...c, a, b, lane, lanes: 1 }
    group.push(block)
    blocks.push(block)
  }
  close()

  const hours: DayPlan["hours"] = []
  for (let hour = first; hour <= last; hour++) hours.push({ hour, angle: -SPAN + (hour - first) * per })
  return {
    blocks, hours, angleOf, more,
    allDay: today.filter((p) => !timed.includes(p)),
    tasks: plans.filter((p) => p.task && p.start < next).map(taskName).sort((a, b) => late(a) - late(b)),
    tomorrow: plans.find((p) => !p.allDay && !p.task && p.start >= next) ?? null,
  }
}

// はじめに光らせる予定。最中のもの、なければ次のもの
export function mainBlock(blocks: Block[], now: number): number {
  const during = blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.from <= now && now < b.to)
  if (during.length) return during[during.length - 1].i // 重なっていたら、あとから始まった方
  return blocks.findIndex((b) => b.from > now)
}

const two = (n: number) => String(n).padStart(2, "0")
export function clock(at: number): string {
  const d = new Date(at)
  return `${d.getHours()}:${two(d.getMinutes())}`
}

// 大きく出す数字と、その後ろの文字
export function span(ms: number, tail: string): { big: string; unit: string } {
  const m = Math.max(0, Math.ceil(ms / 60000))
  if (m < 60) return { big: String(m), unit: `分${tail}` }
  return { big: String(Math.floor(m / 60)), unit: m % 60 ? `時間 ${m % 60} 分${tail}` : `時間${tail}` }
}

// extra = 終日の予定など、いちばん上に小さく出すもの
export type Head = { label: string; big: string; unit: string; title: string; note: string; extra: string }

export function headOf(day: DayPlan, picked: number, now: number): Head {
  const b = day.blocks[picked]
  const extra = [
    day.allDay.length ? `終日 ${day.allDay[0].title}${day.allDay.length > 1 ? ` ほか ${day.allDay.length - 1} 件` : ""}` : "",
    day.more ? `ほかに ${day.more} 件` : "",
  ].filter(Boolean).join("　")
  if (b) {
    const time = `${clock(b.plan.start)} – ${clock(b.plan.end)}`
    const line = { title: b.plan.title, note: time, extra }
    if (now >= b.to) return { ...line, label: "DONE", big: "", unit: "終わった予定" }
    if (now >= b.from) return { ...line, label: "NOW", ...span(b.to - now, "のこり") }
    return { ...line, label: "NEXT", ...span(b.from - now, "後") }
  }
  return {
    label: "TODAY", big: "", note: "", extra,
    unit: day.blocks.length ? "予定は終わりました" : "予定はありません",
    title: day.tomorrow ? `明日 ${clock(day.tomorrow.start)}　${day.tomorrow.title}` : "",
  }
}

// ---- 図形 ----

const rad = (deg: number) => (deg * Math.PI) / 180

// 中心から angle 度・r の位置を、箱の中の座標にする。箱の真ん中は (mx, my)
type Box = { size: number; mx: number; my: number }
const at = (box: Box, angle: number, r: number) => ({
  x: box.size / 2 + r * Math.cos(rad(angle)) - box.mx,
  y: box.size / 2 + r * Math.sin(rad(angle)) - box.my,
})
const arc = (box: Box, r: number, from: number, to: number): Cmd => (
  { t: "A", cx: box.size / 2 - box.mx, cy: box.size / 2 - box.my, r, a0: rad(from), da: rad(to - from) }
)
export function wedge(box: Box, from: number, to: number, r0: number, r1: number): Cmd[] {
  return [
    { t: "M", ...at(box, from, r0) }, { t: "L", ...at(box, from, r1) }, arc(box, r1, from, to),
    { t: "L", ...at(box, to, r0) }, arc(box, r0, to, from), { t: "Z" },
  ]
}
const curve = (box: Box, r: number, from: number, to: number): Cmd[] => [{ t: "M", ...at(box, from, r) }, arc(box, r, from, to)]
const ray = (box: Box, a: number, r0: number, r1: number): Cmd[] => [{ t: "M", ...at(box, a, r0) }, { t: "L", ...at(box, a, r1) }]

const GAP = 0.45 // 板どうしのすき間（度）

export type BlockArt = { size: number; x: number; y: number; r0: number; r1: number; shape: Cmd[]; grid: Cmd[]; done: (now: number) => Cmd[] }

// turn(a) = 時間軸の角度を、画面の向きに直す（左右で上下の回り方が逆になる）
export function blockArt(b: Block, turn: (a: number) => number): BlockArt {
  const wide = (PLAN_OUT - PLAN_IN) / b.lanes
  const r0 = PLAN_IN + wide * b.lane + (b.lane ? 1.5 : 0)
  const r1 = PLAN_IN + wide * (b.lane + 1) - (b.lane < b.lanes - 1 ? 1.5 : 0)
  const from = b.a + GAP, to = b.b - GAP, mid = (b.a + b.b) / 2, r = (r0 + r1) / 2
  const mx = r * Math.cos(rad(turn(mid))), my = r * Math.sin(rad(turn(mid)))
  const far = [r0, r1].flatMap((q) => [from, mid, to].map((a) =>
    Math.max(Math.abs(q * Math.cos(rad(turn(a))) - mx), Math.abs(q * Math.sin(rad(turn(a))) - my))))
  const box = { size: Math.ceil(Math.max(...far)) * 2 + 4, mx, my }
  const grid: Cmd[] = []
  for (let q = PLAN_IN + 26; q < PLAN_OUT; q += 26) if (q > r0 + 4 && q < r1 - 4) grid.push(...curve(box, q, turn(from), turn(to)))
  for (let a = from + 4; a < to - 1; a += 4) grid.push(...ray(box, turn(a), r0, r1))
  return {
    size: box.size, x: mx, y: my, r0, r1, grid,
    shape: wedge(box, turn(from), turn(to), r0, r1),
    done: (now) => {
      const a = from + (to - from) * Math.min(1, Math.max(0, (now - b.from) / Math.max(1, b.to - b.from)))
      return a - from > 0.2 ? wedge(box, turn(from), turn(a), r0, r1) : []
    },
  }
}

export const SCALE = 660 // 目盛りを描く正方形の大きさ
const whole: Box = { size: SCALE, mx: 0, my: 0 }

// 時間の目盛り。strong = 1 時間ごと / faint = その間 / ends = 点線
export function scaleArt(hours: DayPlan["hours"], turn: (a: number) => number): { strong: Cmd[]; faint: Cmd[]; ends: Cmd[] } {
  const strong = hours.flatMap((h) => ray(whole, turn(h.angle), 177, 185))
  const faint: Cmd[] = [...curve(whole, PLAN_OUT, turn(-SPAN), turn(SPAN))]
  const step = hours.length > 1 ? (hours[1].angle - hours[0].angle) / 4 : 0
  hours.slice(0, -1).forEach((h) => { for (let k = 1; k < 4; k++) faint.push(...ray(whole, turn(h.angle + step * k), 177, k === 2 ? 182 : 180)) })
  const ends: Cmd[] = []
  for (let a = -SPAN - 3; a < SPAN + 2; a += 2.4) ends.push(...curve(whole, 171.5, turn(a), turn(a + 1.35)))
  return { strong, faint, ends }
}

export const GAUGE = 160 // 電池の目盛りの半径
const CELLS = 40
export const GAUGE_END = 66 // 電池の目盛りの端の角度

// 電池。下から上へ増える
export function gaugeArt(level: number, turn: (a: number) => number): { full: Cmd[]; empty: Cmd[] } {
  const full: Cmd[] = [], empty: Cmd[] = []
  const count = level > 0 ? Math.max(1, Math.round(level * CELLS)) : 0
  for (let i = 0; i < CELLS; i++) {
    const a = GAUGE_END - ((i + 0.5) * 2 * GAUGE_END) / CELLS
    const lit = i < count, h = lit ? 2.5 : 1.5
    ;(lit ? full : empty).push(...wedge(whole, turn(a - 1.15), turn(a + 1.15), GAUGE - h, GAUGE + h))
  }
  return { full, empty }
}
