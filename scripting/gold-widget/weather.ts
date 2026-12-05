// 今の風と天気（晴れ・くもり・雨・雪・雷）を iPhone の天気データ（Apple の WeatherKit）から読む（widget.tsx から使う）
// 位置か天気が取れないときは、前に取れた値（3 時間以内）を使う。それもなければ undefined（いつもの揺れ）
// 表示を速くするため、50 分以内に取れた値があれば取りに行かない。取れなかったときは 30 分は取りに行かない

import * as S from "scripting"
import { Env, skyOf } from "./pattern"

const g: any = globalThis as any
const Location: any = (S as any).Location ?? g.Location
const Weather: any = (S as any).Weather ?? g.Weather
const Storage: any = (S as any).Storage ?? g.Storage

const KEY = "gold-widget.wind"
const TRIED = "gold-widget.wind.tried"
const KEEP_MS = 3 * 60 * 60 * 1000 // 前の値を使ってよい時間
const FRESH_MS = 50 * 60 * 1000 // この間に取れた値があれば、取りに行かずにそれを使う（表示を速くする）
const RETRY_MS = 30 * 60 * 1000 // 取れなかったときは、この間は取りに行かない（毎回待たされないように）
const LIMIT_MS = 2500 // 位置・天気それぞれを待つ時間

// 速さを秒速メートルにする
function toMs(speed: any): number | undefined {
  const v = Number(speed?.value)
  if (!isFinite(v)) return undefined
  const u = String(speed?.symbol ?? "").toLowerCase()
  if (u.includes("km")) return v / 3.6
  if (u.includes("mph") || u.includes("mi")) return v * 0.44704
  if (u.includes("kn")) return v * 0.514444
  return v // m/s
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))])
}

function saved(): { wind?: number; windFrom?: number; sky?: Env["sky"]; at: number } | null {
  try {
    const old = Storage?.get(KEY)
    return old && typeof old.at === "number" ? old : null
  } catch {
    return null
  }
}

export async function fetchEnv(): Promise<Env> {
  const old = saved()
  const now = Date.now()
  // 最近取れた値があれば、すぐそれを使う
  if (old && now - old.at < FRESH_MS) return { wind: old.wind, windFrom: old.windFrom, sky: old.sky }
  // 少し前に取れなかったばかりなら、取りに行かない（前の値か、いつもの揺れ）
  let tried = 0
  try { tried = Number(Storage?.get(TRIED)) || 0 } catch {}
  if (now - tried < RETRY_MS) return old && now - old.at < KEEP_MS ? { wind: old.wind, windFrom: old.windFrom, sky: old.sky } : {}
  try { Storage?.set(TRIED, now) } catch {}
  try {
    const loc = await withTimeout(Location.requestCurrent(), LIMIT_MS)
    if (!loc) throw new Error("no location")
    const w: any = await withTimeout(Weather.requestCurrent(loc), LIMIT_MS)
    const wind = toMs(w?.wind?.speed)
    const sky = skyOf(w?.condition !== undefined ? String(w.condition) : undefined, w?.symbolName !== undefined ? String(w.symbolName) : undefined)
    if (wind === undefined && sky === undefined) throw new Error("no weather")
    const dir = Number(w?.wind?.direction?.value)
    const env: Env = { wind, windFrom: isFinite(dir) ? dir : undefined, sky }
    try { Storage?.set(KEY, { ...env, at: Date.now() }) } catch {}
    return env
  } catch {
    if (old && Date.now() - old.at < KEEP_MS) return { wind: old.wind, windFrom: old.windFrom, sky: old.sky }
    return {}
  }
}
