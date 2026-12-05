// 今の風を iPhone の天気データ（Apple の WeatherKit）から読む（widget.tsx から使う）
// 位置か天気が取れないときは、前に取れた値（3 時間以内）を使う。それもなければ undefined（いつもの揺れ）

import * as S from "scripting"
import { Env } from "./pattern"

const g: any = globalThis as any
const Location: any = (S as any).Location ?? g.Location
const Weather: any = (S as any).Weather ?? g.Weather
const Storage: any = (S as any).Storage ?? g.Storage

const KEY = "gold-widget.wind"
const KEEP_MS = 3 * 60 * 60 * 1000 // 前の値を使ってよい時間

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

export async function fetchEnv(): Promise<Env> {
  try {
    const loc = await withTimeout(Location.requestCurrent(), 8000)
    if (!loc) throw new Error("no location")
    const w: any = await withTimeout(Weather.requestCurrent(loc), 8000)
    const wind = toMs(w?.wind?.speed)
    if (wind === undefined) throw new Error("no wind")
    const dir = Number(w?.wind?.direction?.value)
    const env: Env = { wind, windFrom: isFinite(dir) ? dir : undefined }
    try { Storage?.set(KEY, { ...env, at: Date.now() }) } catch {}
    return env
  } catch {
    try {
      const old = Storage?.get(KEY)
      if (old && Date.now() - old.at < KEEP_MS) return { wind: old.wind, windFrom: old.windFrom }
    } catch {}
    return {}
  }
}
