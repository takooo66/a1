// 試作: 使い終わってもランチャーを閉じず、裏で待たせておく。
// 次に scripting://run/SideLauncher で呼ぶと、Scripting のホーム画面を挟まずに、待っていた画面がそのまま出る。
// Scripting を自分で開いたとき（呼び出しの合図が来ないとき）は、じゃまにならないように閉じる

import * as S from "scripting"

const G: any = globalThis
const Script: any = (S as any).Script

const KEY = "side_launcher_stay"
const HIDE_LIMIT = 2000 // 終わったあと、この時間（ミリ秒）たっても画面が切り替わらなければ、ふつうに閉じる
const CALL_LIMIT = 1200 // Scripting に戻ってから、この時間だけ呼び出しの合図を待つ

export const STAY_URL = "scripting://run/SideLauncher"

const phases = (): any => ((S as any).AppEvents ?? G.AppEvents)?.scenePhase
export const canStay = () => typeof Script?.onResume === "function" && typeof phases()?.addListener === "function"
export const loadStay = (): boolean => G.Storage.get(KEY) === true && canStay()
export const saveStay = (on: boolean) => G.Storage.set(KEY, on)

export type Stay = {
  hold: () => boolean // 画面が切り替わるのを待つ。待たせないときは false（呼ぶ側で閉じる）
}

export function startStay(on: {
  busy: () => boolean // 設定の途中など、そのまま残したいとき
  hide: () => void // 見えなくなった
  show: (group?: string) => void // もう一度呼び出された
  quit: () => void // 待つのをやめて閉じる
}): Stay {
  let hidden = false
  let timer: any
  const after = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(on.quit, ms)
  }
  if (canStay()) {
    try {
      phases().addListener((phase: string) => {
        if (phase === "background") {
          if (!loadStay() || on.busy()) return
          clearTimeout(timer)
          hidden = true
          on.hide()
        } else if (phase === "active" && hidden) {
          hidden = false
          after(CALL_LIMIT)
        }
      })
      Script.onResume((details: any) => {
        clearTimeout(timer)
        hidden = false
        on.show(details?.queryParameters?.group)
      })
    } catch {}
  }
  return {
    hold: () => {
      if (!loadStay()) return false
      if (!hidden) after(HIDE_LIMIT) // 先に切り替わっていたら、もう待っている
      return true
    },
  }
}
