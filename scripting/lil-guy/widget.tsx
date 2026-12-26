// lil guy のウィジェット：暗闇に猫の目だけが浮かぶ
// ロック画面の横長（いちばんのおすすめ）・丸・1 行と、ホーム画面の小・中・大に対応
// 形と動き（まばたき・左右を見る・ふわふわ）はホーム画面用の「Lilguy」と同じ。目の開き方は時間帯と天気で変わる
// タップすると lil guy のページを開く
// パラメータ：「左」「右」で片目だけにする。「3時」「22時」などで時刻を、「雨」「雪」などで天気をためせる

import * as S from "scripting"
import { FitEyes, moodFor, Side } from "./eyes"
import { fetchNow, skyFromParam, Now } from "./weather"

const { Widget, Text, ZStack } = S as any

function nextHalfHour(now: Date): Date {
  const d = new Date(now)
  d.setSeconds(0, 0)
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60)
  return d
}

async function run() {
  const now = new Date()
  try {
    const param = String(Widget.parameter ?? "")
    const hm = param.match(/(\d{1,2})\s*時/)
    const hour = hm ? Number(hm[1]) % 24 : now.getHours()
    const forced = skyFromParam(param)
    let w: Now = {}
    if (!forced) {
      w = await Promise.race([fetchNow().catch(() => ({}) as Now), new Promise<Now>((r) => setTimeout(() => r({}), 3000))])
    }
    const m = moodFor(hour, forced ?? w.sky, forced ? undefined : w.temp, w.isDay)
    // パラメータに「左」「右」で片目だけ（ロック画面に横長を 2 つ並べて、左右 1 つずつにする）
    const side: Side = /左|left/i.test(param) ? "left" : /右|right/i.test(param) ? "right" : "both"
    const family = String(Widget.family ?? "")
    const size = Widget.displaySize ?? { width: 160, height: 72 }
    let view
    if (family === "accessoryInline") {
      view = <Text>{`(•ᴗ•) ${m.label}`}</Text>
    } else if (family.startsWith("accessory")) {
      view = (
        <ZStack frame={{ width: size.width, height: size.height }} widgetURL="https://takooo66.github.io/lilguy/">
          <FitEyes m={m} width={size.width} height={size.height} lock side={side} margin={family === "accessoryCircular" ? 0.12 : 0.02} />
        </ZStack>
      )
    } else {
      // ホーム画面：黒い背景のまん中に
      view = (
        <ZStack frame={{ width: size.width, height: size.height }} widgetBackground="#000000" widgetURL="https://takooo66.github.io/lilguy/">
          <FitEyes m={m} width={size.width} height={size.height} side={side} margin={0} />
        </ZStack>
      )
    }
    Widget.present(view, { policy: "after", date: nextHalfHour(now) })
  } catch (e: any) {
    console.error("LilGuy:", e)
    Widget.present(<Text font="caption2">LilGuy エラー: {String(e?.message ?? e).slice(0, 120)}</Text>, {
      policy: "after",
      date: new Date(now.getTime() + 15 * 60 * 1000),
    })
  }
}

run()
