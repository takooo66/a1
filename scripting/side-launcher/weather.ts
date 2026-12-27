// 天気のパネルに出すデータ。iPhone の天気データ（WeatherKit）から、時間ごとと曜日ごとの予報を読む

import * as S from "scripting"

const G: any = globalThis
const Location: any = (S as any).Location ?? G.Location
const Weather: any = (S as any).Weather ?? G.Weather

export type Kind = "sun" | "part" | "cloud" | "rain" | "snow" | "storm"
export type SkyName = "sun" | "dawn" | "dusk" | "part" | "cloud" | "rain" | "moon" | "snow" | "storm" | "none"
export type Panel = { label: string; sub: string; temp: string; icon: Kind | "moon" | null; sky: SkyName }

type Hour = { at: number; temp: number; kind: Kind; night: boolean; chance?: number }
type Day = { at: number; high: number; low: number; kind: Kind; chance?: number }
export type Forecast = { at: number; hours: Hour[]; days: Day[] }

const KEY = "side_launcher_weather"
const FRESH = 30 * 60 * 1000 // この間に読んだものがあれば、読み直さない
const KEEP = 6 * 60 * 60 * 1000 // 読めなかったときに、前の予報を使ってよい時間
const HOUR = 60 * 60 * 1000
const COUNT = 7 // パネルの数
const STEP = 2 // 時間ごとのパネルの間隔（時間）

const KIND_NAMES: Record<Kind, string> = { sun: "晴れ", part: "晴れ時々くもり", cloud: "くもり", rain: "雨", snow: "雪", storm: "雷雨" }
const WEEK = ["日", "月", "火", "水", "木", "金", "土"]

function kindOf(w: any): Kind {
  const t = `${w?.condition ?? ""} ${w?.symbolName ?? ""}`.toLowerCase()
  if (/thunder|storm|hurricane|tropical|bolt/.test(t)) return "storm"
  if (/snow|flurr|blizzard|sleet|wintry|hail/.test(t)) return "snow"
  if (/rain|drizzle|shower/.test(t)) return "rain"
  if (/partly|mostlyclear|cloud\.(sun|moon)/.test(t)) return "part"
  if (/cloud|fog|haze|smok|dust/.test(t)) return "cloud"
  return "sun"
}

// 日時は、版によって Date・数値・文字のどれで来ても読めるようにする
function timeOf(d: any): number {
  if (typeof d === "number") return d < 1e11 ? d * 1000 : d
  return new Date(d).getTime()
}

const tempOf = (t: any): number => (typeof t === "number" ? t : Number(t?.value ?? parseFloat(t?.formatted)))
const chanceOf = (w: any) => {
  const c = w?.precipitationChance
  return typeof c === "number" && isFinite(c) ? c : undefined
}

function isNight(w: any, at: number): boolean {
  if (typeof w?.isDaylight === "boolean") return !w.isDaylight
  const symbol = String(w?.symbolName ?? "")
  if (/moon/.test(symbol)) return true
  if (/sun/.test(symbol)) return false
  const h = new Date(at).getHours()
  return h < 6 || h >= 18
}

export function savedForecast(): Forecast | null {
  const f = G.Storage.get(KEY)
  return f && Array.isArray(f.hours) && f.hours.length && Array.isArray(f.days) && Date.now() - f.at < KEEP ? f : null
}

export const isFresh = (f: Forecast | null) => !!f && Date.now() - f.at < FRESH

function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${what}を読めませんでした`)), ms))])
}

export async function loadForecast(): Promise<Forecast> {
  // 初めてのときは許可を聞く画面が出るので、長めに待つ
  const here: any = await within(Location.requestCurrent(), 30000, "現在地")
  if (!here) throw new Error("現在地を読めませんでした")
  const now = Date.now()
  const hourly = async () => {
    try {
      // 少し前の時間も出したいので、過去から頼む
      const r = await Weather.requestHourlyForecast(here, { startDate: new Date(now - 8 * HOUR), endDate: new Date(now + 26 * HOUR) })
      if (r?.forecast?.length) return r
    } catch {}
    return await Weather.requestHourlyForecast(here)
  }
  const [h, d]: any[] = await within(Promise.all([hourly(), Weather.requestDailyForecast(here)]), 15000, "天気")
  const f: Forecast = {
    at: now,
    hours: (h?.forecast ?? []).map((w: any) => {
      const at = timeOf(w.date)
      return { at, temp: tempOf(w.temperature), kind: kindOf(w), night: isNight(w, at), chance: chanceOf(w) }
    }).filter((w: Hour) => isFinite(w.at) && isFinite(w.temp) && w.at < now + 30 * HOUR),
    days: (d?.forecast ?? []).map((w: any) => ({
      at: timeOf(w.date), high: tempOf(w.highTemperature), low: tempOf(w.lowTemperature), kind: kindOf(w), chance: chanceOf(w),
    })).filter((w: Day) => isFinite(w.at) && isFinite(w.high)),
  }
  if (!f.hours.length || !f.days.length) throw new Error("天気を読めませんでした")
  G.Storage.set(KEY, f)
  return f
}

// from から to までに雨や雪が降りそうか。降りそうなら最初の時刻と確率、降らなければ "dry"、予報が届かなければ null
export type Wet = { at: number; chance?: number; snow: boolean }
export async function rainBetween(from: number, to: number): Promise<Wet | "dry" | null> {
  const saved = savedForecast()
  const f = isFresh(saved) ? saved : await loadForecast().catch(() => saved)
  const hours = (f?.hours ?? []).filter((w) => w.at > from - HOUR && w.at < to)
  const wet = hours.find((w) => w.kind === "rain" || w.kind === "storm" || w.kind === "snow" || (w.chance ?? 0) >= 0.5)
  if (wet) return { at: wet.at, chance: wet.chance, snow: wet.kind === "snow" }
  return hours.length && hours[hours.length - 1].at >= to - 2 * HOUR ? "dry" : null
}

const round = (t: number) => String(Math.round(t)).replace("-0", "0")
const rainText = (chance: number | undefined, kind: Kind) =>
  chance === undefined ? KIND_NAMES[kind] : `降水 ${Math.round(chance * 100)}%`

function skyAt(w: Hour): SkyName {
  if (w.kind !== "sun" && w.kind !== "part") return w.kind
  if (w.night) return "moon"
  const h = new Date(w.at).getHours()
  return h < 8 ? "dawn" : h >= 15 ? "dusk" : w.kind
}

// 今の気温。前に読んだ予報がないときは空
export function tempNow(): string {
  const f = savedForecast()
  if (!f) return ""
  const { panels, main } = hourPanels(f)
  return panels[main].temp && `${panels[main].temp}°`
}

// 時間ごと。過去があれば今を真ん中に、なければ今を最初に置く。main = 初めに光らせるパネル
export function hourPanels(f: Forecast): { panels: Panel[]; main: number } {
  const now = new Date()
  now.setMinutes(0, 0, 0)
  const find = (offset: number) => f.hours.find((w) => Math.abs(w.at - (now.getTime() + offset * HOUR)) < HOUR / 2)
  const half = (COUNT - 1) / 2
  const past = find(-half * STEP) ? half : 0
  const list = Array.from({ length: COUNT }, (_, i) => ({ offset: (i - past) * STEP, w: find((i - past) * STEP) }))
  return {
    main: past,
    panels: list.map(({ offset, w }) => {
      const time = `${new Date(now.getTime() + offset * HOUR).getHours()}:00`
      const label = offset === 0 ? `NOW ${time}` : time
      if (!w) return { label, sub: "", temp: "", icon: null, sky: "none" }
      return {
        label,
        sub: rainText(w.chance, w.kind),
        temp: round(w.temp),
        icon: w.night && w.kind === "sun" ? "moon" : w.night && w.kind === "part" ? "cloud" : w.kind,
        sky: skyAt(w),
      }
    }),
  }
}

// 曜日ごと。今日から 7 日
export function dayPanels(f: Forecast): { panels: Panel[]; main: number } {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = f.days.filter((w) => w.at >= today.getTime() - HOUR).slice(0, COUNT)
  return {
    main: 0,
    panels: days.map((w, i) => {
      const week = WEEK[new Date(w.at + HOUR).getDay()]
      const wet = w.kind === "rain" || w.kind === "snow" || w.kind === "storm"
      return {
        label: i ? week : `TODAY ${week}`,
        sub: (wet && w.chance !== undefined) || !isFinite(w.low) ? rainText(w.chance, w.kind) : `最低 ${round(w.low)}°`,
        temp: round(w.high),
        icon: w.kind,
        sky: w.kind,
      }
    }),
  }
}
