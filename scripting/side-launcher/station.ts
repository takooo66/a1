// 登録した最寄り駅（trip.ts の「家から駅まで」）の近くにいる間、PASMO をいちばん先に出す。
// 一度開いたら、しばらくは出さない。残高は読めないので、足りているかどうかは見ていない

import { hereNow } from "./journal"
import { homeStations } from "./trip"

const G: any = globalThis
const KEY = "side_launcher_charged"
const NEAR = 250 // 駅からこの距離（m）まで
const REST = 3 * 60 * 60 * 1000 // 開いたあと、出さない時間
export const PASMO = "PASMO"

const nearStation = (): boolean => {
  const here = hereNow()
  return !!here && homeStations().some((s) => here.to(s.coordinate.latitude, s.coordinate.longitude) <= NEAR)
}

export const chargeDue = (): boolean => Date.now() - (Number(G.Storage.get(KEY)) || 0) > REST && nearStation()

// 駅で PASMO を開いた
export function markCharged() {
  if (nearStation()) G.Storage.set(KEY, Date.now())
}
