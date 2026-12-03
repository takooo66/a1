// 模様の HTML を Scripting 用の .ts（HTML を文字列で export）に変換する
// mp4-muxer（vendor/mp4-muxer.js、MIT License）と encoder.js も埋め込む
// 使い方: node build.cjs
const fs = require("fs")
const path = require("path")

const muxer = fs.readFileSync(path.join(__dirname, "vendor/mp4-muxer.js"), "utf8")
const encoder = fs.readFileSync(path.join(__dirname, "encoder.js"), "utf8")
const safe = (js) => js.replace(/<\/script/gi, "<\\/script")

for (const name of ["pattern", "gold"]) {
  let html = fs.readFileSync(path.join(__dirname, `${name}.html`), "utf8")
  // 自動のループ再生を止め、mp4-muxer を先に、encoder.js を最後に読み込む
  html = html.replace(
    "<script>",
    "<script>window.__RENDERING__ = true;</script>\n" +
      "<script>/* mp4-muxer (MIT License, Copyright (c) 2023 Vanilagy) */\n" + safe(muxer) + "</script>\n<script>",
  )
  html = html.replace("</body>", "<script>\n" + safe(encoder) + "</script>\n</body>")
  // テンプレートリテラルに入れるため、\ と ` と ${ をエスケープする
  const escaped = html.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
  const header = `// 自動生成: live-wallpaper/${name}.html から node live-wallpaper/build.cjs で作る（直接編集しない）\n`
  fs.writeFileSync(path.join(__dirname, `../scripting/live-wallpaper/${name}.ts`), header + "export const HTML = `" + escaped + "`\n")
  console.log(`wrote scripting/live-wallpaper/${name}.ts`)
}
