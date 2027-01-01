// lil guy のウィジェット：暗闇に猫の目だけが浮かぶ
// ロック画面の横長（いちばんのおすすめ）・丸・1 行と、ホーム画面の小・中・大に対応
// 形と動き（まばたき・左右を見る・ふわふわ）はホーム画面用の「Lilguy」と同じ。目の開き方は時間帯と天気で変わる
// ロック画面ではタップすると描き直す（アプリは開かない）。ホーム画面ではタップすると lil guy のページを開く
// パラメータ：「左」「右」で片目だけにする。「3時」「22時」などで時刻を、「雨」「雪」などで天気をためせる

import * as S from "scripting"
import { FitEyes, moodFor, Side } from "./eyes"
import { fetchNow, savedNow, skyFromParam, Now } from "./weather"
import { WakeIntent } from "./app_intents"

const { Widget, Text, ZStack, Button } = S as any

// 次に描き直す時刻：表情が切りかわる時刻（0・4・12・16・21 時の 5 秒すぎ）か、1 時間後の早いほう
// （30 分ごとに頼むと、iOS が描き直しを後回しにして、朝の閉じた目のまま夕方まで残ることがあった）
function nextReload(now: Date): Date {
  const starts = [0, 4, 12, 16, 21]
  const h = now.getHours()
  const next = new Date(now)
  next.setMinutes(0, 5, 0)
  const start = starts.find((r) => r > h)
  if (start === undefined) next.setDate(next.getDate() + 1)
  next.setHours(start ?? 0)
  const hourLater = new Date(now.getTime() + 60 * 60 * 1000)
  return next < hourLater ? next : hourLater
}

async function run() {
  const now = new Date()
  try {
    const param = String(Widget.parameter ?? "")
    const hm = param.match(/(\d{1,2})\s*時/)
    const hour = hm ? Number(hm[1]) % 24 : now.getHours()
    const forced = skyFromParam(param)
    const family = String(Widget.family ?? "")
    // ロック画面では天気を取りに行かず、保存してある天気（3 時間以内）だけ使う（描くのを速くして、描き直しの失敗を減らす）
    // 天気は、アプリを開いたときやホーム画面のウィジェットを描いたときに取りに行って保存される
    let w: Now = {}
    if (!forced) {
      w = family.startsWith("accessory") ? savedNow() : await fetchNow().catch(() => ({}) as Now)
    }
    const m = moodFor(hour, forced ?? w.sky, forced ? undefined : w.temp, w.isDay)
    // パラメータに「左」「右」で片目だけ（ロック画面に横長を 2 つ並べて、左右 1 つずつにする）
    const side: Side = /左|left/i.test(param) ? "left" : /右|right/i.test(param) ? "right" : "both"
    const size = Widget.displaySize ?? { width: 160, height: 72 }
    let view
    if (family === "accessoryInline") {
      view = <Text>{`(•ᴗ•) ${m.label}`}</Text>
    } else if (family.startsWith("accessory")) {
      view = (
        // タップすると描き直す（時間帯の顔に追いつかないときのため）
        <Button intent={WakeIntent(undefined)} buttonStyle="plain">
          {/* 目を閉じている（何も描かない）ときもタップできるように、枠全体をタップの範囲にする */}
          <ZStack frame={{ width: size.width, height: size.height }} contentShape="rect">
            <FitEyes m={m} width={size.width} height={size.height} lock side={side} margin={family === "accessoryCircular" ? 0.12 : 0.02} />
          </ZStack>
        </Button>
      )
    } else {
      // ホーム画面：黒い背景のまん中に
      view = (
        <ZStack frame={{ width: size.width, height: size.height }} widgetBackground="#000000" widgetURL="https://takooo66.github.io/lilguy/">
          <FitEyes m={m} width={size.width} height={size.height} side={side} margin={0} />
        </ZStack>
      )
    }
    Widget.present(view, { policy: "after", date: nextReload(now) })
  } catch (e: any) {
    console.error("LilGuy:", e)
    Widget.present(<Text font="caption2">LilGuy エラー: {String(e?.message ?? e).slice(0, 120)}</Text>, {
      policy: "after",
      date: new Date(now.getTime() + 15 * 60 * 1000),
    })
  }
}

run()
