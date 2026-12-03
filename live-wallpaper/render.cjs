// pattern.html のアニメーションを動画（MP4）と静止画（PNG）に書き出す
// 使い方: node render.cjs <出力フォルダ> [seed]
// 必要なもの: Playwright（Chromium）と ffmpeg

const { chromium } = require("playwright")
const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")

const W = 1170 // iPhone 14
const H = 2532
const FPS = 30
const SECONDS = 3 // 2.3 秒ほどで組み上がり、残りは止まった状態

async function main() {
  const out = path.resolve(process.argv[2] || "out")
  const seed = Number(process.argv[3] || Math.floor(Math.random() * 1e9))
  const frames = path.join(out, "frames")
  fs.mkdirSync(frames, { recursive: true })

  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.addInitScript(() => { window.__RENDERING__ = true })
  await page.goto("file://" + path.join(__dirname, "pattern.html"))
  await page.evaluate(([s, w, h]) => setup(s, w, h), [seed, W, H])

  const total = FPS * SECONDS
  for (let i = 0; i < total; i++) {
    const url = await page.evaluate((t) => drawFrame(t), i / FPS)
    fs.writeFileSync(path.join(frames, String(i).padStart(4, "0") + ".png"), Buffer.from(url.split(",")[1], "base64"))
  }
  // 最後のコマ = Live Photo の静止画
  fs.copyFileSync(path.join(frames, String(total - 1).padStart(4, "0") + ".png"), path.join(out, `still_${seed}.png`))
  await browser.close()

  const mp4 = path.join(out, `live_${seed}.mp4`)
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    "-framerate", String(FPS), "-i", path.join(frames, "%04d.png"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-preset", "slow",
    "-movflags", "+faststart",
    mp4,
  ])
  fs.rmSync(frames, { recursive: true })
  console.log(JSON.stringify({ seed, mp4, still: path.join(out, `still_${seed}.png`) }))
}

main().catch((e) => { console.error(e); process.exit(1) })
