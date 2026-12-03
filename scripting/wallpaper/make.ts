// 今の時刻の壁紙画像を作る（WebView の Canvas で描いて UIImage にする）
// 調査で動作を確認した書き方: evaluateJavaScript は「return 付き」、UIImage.fromBase64String

import { HEIGHT, HTML, WIDTH, seedFor } from "./render"

export type Wallpaper = { image: UIImage; base64: string; seed: number; hour: number }

export async function makeWallpaper(date: Date = new Date()): Promise<Wallpaper> {
  const seed = seedFor(date)
  const hour = date.getHours()
  const controller = new WebViewController()
  try {
    await controller.loadHTML(HTML)
    const url: string = await controller.evaluateJavaScript(
      `return renderWallpaper(${seed}, ${hour}, ${WIDTH}, ${HEIGHT})`,
    )
    const prefix = "data:image/png;base64,"
    if (typeof url !== "string" || !url.startsWith(prefix)) {
      throw new Error("画像を作れませんでした")
    }
    const base64 = url.slice(prefix.length)
    const image = UIImage.fromBase64String(base64)
    if (!image) throw new Error("画像に変換できませんでした")
    return { image, base64, seed, hour }
  } finally {
    controller.dispose()
  }
}
