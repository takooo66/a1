// 試作: 使い終わってもランチャーを閉じず、裏で待たせておく。
// 次に scripting://run/SideLauncher で呼ぶと、Scripting のホーム画面を挟まずに、待っていた画面がそのまま出る。
// Scripting を自分で開いたとき（呼び出しの合図が来ないとき）も、空の画面にならないように出す。
// そのときに何もない所をタップすると、ランチャーを終えて Scripting の画面に戻る

import * as S from "scripting"

const G: any = globalThis
const Script: any = (S as any).Script

const KEY = "side_launcher_stay"
const HIDE_LIMIT = 2000 // 終わったあと、この時間（ミリ秒）たっても画面が切り替わらなければ、ふつうに閉じる
const CALL_WAIT = 300 // 戻ってきてから出すまでに、分類の指定つきの合図が来ないか待つ時間
const LATE = 3000 // 出したあとでも、この時間までに来た合図は、同じ呼び出しのものとみなす

export const STAY_URL = "scripting://run/SideLauncher"

const phases = (): any => ((S as any).AppEvents ?? G.AppEvents)?.scenePhase
export const canStay = () => typeof Script?.onResume === "function" && typeof phases()?.addListener === "function"
export const loadStay = (): boolean => G.Storage.get(KEY) === true && canStay()
export const saveStay = (on: boolean) => G.Storage.set(KEY, on)

export type Stay = {
  called: () => boolean // ショートカットなどから呼ばれて出ている。自分で Scripting を開いたときは false
  hold: () => boolean // 画面が切り替わるのを待つ。待たせないときは false（呼ぶ側で閉じる）
}

export function startStay(on: {
  busy: () => boolean // 設定の途中など、そのまま残したいとき
  hide: () => void // 見えなくなった
  show: (group?: string) => void // 戻ってきた。出し直す
  turn: (group: string) => void // もう出ている。その分類へ回すだけ
  quit: () => void // 待つのをやめて閉じる
}): Stay {
  let hidden = false
  let called = true
  let shownAt = 0 // 合図なしで出した時刻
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
        } else if (hidden) {
          hidden = false
          clearTimeout(timer)
          timer = setTimeout(() => {
            called = false
            shownAt = Date.now()
            on.show()
          }, CALL_WAIT)
        }
      })
      Script.onResume((details: any) => {
        const group = details?.queryParameters?.group
        const late = !hidden && !called && Date.now() - shownAt < LATE
        clearTimeout(timer)
        hidden = false
        called = true
        if (!late) on.show(group)
        else if (group) on.turn(group)
      })
    } catch {}
  }
  return {
    called: () => called,
    hold: () => {
      if (!loadStay()) return false
      if (!hidden) after(HIDE_LIMIT) // 先に切り替わっていたら、もう待っている
      return true
    },
  }
}
