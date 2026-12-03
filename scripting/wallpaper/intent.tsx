// ショートカットから実行されたときの入口
// 今の時刻の壁紙画像を作って、ショートカットに返す
//
// 返し方は、この Scripting で使えるものを上から順に試す:
//   1. Intent.image（画像として返す）
//   2. Intent.file（PNG ファイルとして返す）
//   3. Intent.text（base64 の文字列。ショートカット側で「Base64 デコード」が必要）

import * as S from "scripting"
import { makeWallpaper } from "./make"

const Intent: any = (S as any).Intent
const Script: any = (S as any).Script

async function run() {
  let result: any
  try {
    const wp = await makeWallpaper()
    if (Intent?.image) {
      result = Intent.image(wp.image)
    } else if (Intent?.file && typeof FileManager !== "undefined") {
      const path = `${FileManager.temporaryDirectory}/wallpaper.png`
      await (FileManager as any).writeAsData(path, Data.fromBase64String(wp.base64))
      result = Intent.file(path)
    } else if (Intent?.text) {
      result = Intent.text(wp.base64)
    } else {
      result = wp.base64
    }
  } catch (e: any) {
    result = Intent?.text ? Intent.text(`エラー: ${e?.message ?? e}`) : `エラー: ${e?.message ?? e}`
  }
  Script.exit(result)
}

run()
