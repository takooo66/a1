// ヘルスケアの「睡眠」から、夜ごとの眠った時間を読む。読むだけで、保存も送信もしない
import * as S from "scripting"

const G = globalThis as any
const HOUR = 60 * 60 * 1000
const DAYS = 7
const SPLIT = 2 * HOUR // これより間があけば、別の眠り（昼寝など）とみなす
const UNTIL = 18 // 夜の区切り。前の日の 18 時から、その日の 18 時までを 1 晩とする

type Span = [number, number]
export type Night = { day: number; from: number; to: number; ms: number; bed: boolean } // day = 起きた日の 0 時 / bed = 眠った時間がなく、布団にいた時間

// 重なりをまとめる
const merge = (list: Span[]): Span[] => {
  const out: Span[] = []
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}
// list から、起きていた時間 awake を抜く。どちらも merge したもの
const without = (list: Span[], awake: Span[]): Span[] => awake.reduce<Span[]>((rest, [x, y]) => rest.flatMap(([a, b]): Span[] => {
  if (y <= a || x >= b) return [[a, b]]
  return ([[a, x], [y, b]] as Span[]).filter(([p, q]) => q > p)
}), list)

export type Sample = { from: number; to: number; value: number }
const IN_BED = 0, AWAKE = 2 // HealthKit の値。ほか（1・3・4・5）は眠っている

export function nightOf(samples: Sample[], day: number): Night | null {
  const d = new Date(day), end = new Date(d).setHours(UNTIL, 0, 0, 0), start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, UNTIL).getTime()
  const mine = samples.filter((s) => s.to > s.from && s.to > start && s.to <= end)
  const pick = (ok: (value: number) => boolean) => merge(mine.filter((s) => ok(s.value)).map((s): Span => [s.from, s.to]))
  const slept = pick((v) => v !== IN_BED && v !== AWAKE), bed = !slept.length
  const spans = without(bed ? pick((v) => v === IN_BED) : slept, pick((v) => v === AWAKE))
  // いちばん長い眠りだけを数える
  const groups: Span[][] = []
  for (const s of spans) {
    const last = groups[groups.length - 1]
    if (last && s[0] - last[last.length - 1][1] <= SPLIT) last.push(s)
    else groups.push([s])
  }
  const sum = (g: Span[]) => g.reduce((n, [a, b]) => n + b - a, 0)
  const main = groups.sort((a, b) => sum(b) - sum(a))[0]
  return main ? { day, from: main[0][0], to: main[main.length - 1][1], ms: sum(main), bed } : null
}

const dayAt = (now: number, back = 0) => {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime()
}

// この 7 日間の夜。新しい順。許可がないときや、記録がないときは空
export async function loadNights(now = Date.now()): Promise<Night[]> {
  const Health = (S as any).Health ?? G.Health
  if (!Health?.queryCategorySamples) return []
  const list: any[] = (await Health.queryCategorySamples("sleepAnalysis", { startDate: new Date(dayAt(now, DAYS + 1)), endDate: new Date(now) })) ?? []
  const samples = list.map((x): Sample => ({ from: new Date(x.startDate).getTime(), to: new Date(x.endDate).getTime(), value: Number(x.value) }))
  return Array.from({ length: DAYS }, (_, k) => nightOf(samples, dayAt(now, k))).filter((n): n is Night => !!n)
}

// 昨夜の分。夕方からは出さない
export const lastNight = (nights: Night[], now: number): Night | null =>
  (new Date(now).getHours() < UNTIL ? nights.find((n) => n.day === dayAt(now)) : undefined) ?? null

export const longText = (ms: number) => {
  const min = Math.round(ms / 60000)
  return `${Math.floor(min / 60)}時間${min % 60}分`
}
