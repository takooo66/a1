// 今の天気と気温を iPhone の天気データ（WeatherKit）から読む（widget.tsx から使う）
// 30 分以内に取れた値があれば取りに行かない。取れなければ前の値（3 時間以内）か、なし。全体で 3 秒まで待つ

import * as S from "scripting"
import { Sky } from "./eyes"

const g: any = globalThis as any
const Location: any = (S as any).Location ?? g.Location
const Weather: any = (S as any).Weather ?? g.Weather
const Storage: any = (S as any).Storage ?? g.Storage

const KEY = "lil-guy.weather"
const FRESH_MS = 30 * 60 * 1000
const KEEP_MS = 3 * 60 * 60 * 1000
const LIMIT_MS = 2500
const TOTAL_MS = 3000

export type Now = { sky?: Sky; temp?: number; isDay?: boolean }

function skyOf(condition?: string, symbol?: string): Sky | undefined {
  const t = `${condition ?? ""} ${symbol ?? ""}`.toLowerCase()
  if (!t.trim()) return undefined
  if (/thunder|storm|hurricane|tropical|bolt/.test(t)) return "storm"
  if (/snow|flurr|blizzard|sleet|wintry|hail/.test(t)) return "snow"
  if (/rain|drizzle|shower/.test(t)) return "rain"
  if (/fog|haze|smok|dust/.test(t)) return "fog"
  if (/partly/.test(t)) return "clear"
  if (/cloud/.test(t)) return "cloudy"
  return "clear"
}

function toC(m: any): number | undefined {
  const v = Number(m?.value)
  if (!isFinite(v)) return undefined
  return /f/i.test(String(m?.symbol ?? m?.unit ?? "")) ? ((v - 32) * 5) / 9 : v
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))])
}

export async function fetchNow(): Promise<Now> {
  let old: any = null
  try { old = Storage?.get(KEY) } catch {}
  const now = Date.now()
  if (old && now - old.at < FRESH_MS) return old
  const kept: Now = old && now - old.at < KEEP_MS ? old : {}
  return (await withTimeout(load().catch(() => null), TOTAL_MS)) ?? kept
}

// 保存してある天気だけを使う（取りに行かない）。ロック画面用：取りに行くと時間切れで描き直しに失敗するかもしれないので
// 昼か夜かは古いと時刻とずれるので使わない
export function savedNow(): Now {
  let old: any = null
  try { old = Storage?.get(KEY) } catch {}
  if (!old || Date.now() - old.at >= KEEP_MS) return {}
  return { sky: old.sky, temp: old.temp }
}

async function load(): Promise<Now> {
  const loc = await withTimeout(Location.requestCurrent(), LIMIT_MS)
  if (!loc) throw new Error("no location")
  const w: any = await withTimeout(Weather.requestCurrent(loc), LIMIT_MS)
  const sky = skyOf(w?.condition !== undefined ? String(w.condition) : undefined, w?.symbolName !== undefined ? String(w.symbolName) : undefined)
  if (!sky) throw new Error("no weather")
  const res: Now = { sky, temp: toC(w?.temperature), isDay: typeof w?.isDaylight === "boolean" ? w.isDaylight : undefined }
  try { Storage?.set(KEY, { ...res, at: Date.now() }) } catch {}
  return res
}

// パラメータで天気をためす（「晴れ」「くもり」「きり」「雨」「雪」「雷」）
export function skyFromParam(p: string): Sky | undefined {
  if (/雷|storm/i.test(p)) return "storm"
  if (/雪|snow/i.test(p)) return "snow"
  if (/雨|rain/i.test(p)) return "rain"
  if (/霧|きり|fog/i.test(p)) return "fog"
  if (/曇|くもり|cloud/i.test(p)) return "cloudy"
  if (/晴|clear|sun/i.test(p)) return "clear"
  return undefined
}
