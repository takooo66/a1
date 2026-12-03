// pattern.html を Scripting 用の pattern.ts（HTML を文字列で export）に変換する
// mp4-muxer（vendor/mp4-muxer.js、MIT License）も埋め込む
// 使い方: node build.cjs
const fs = require("fs")
const path = require("path")

let html = fs.readFileSync(path.join(__dirname, "pattern.html"), "utf8")
const muxer = fs.readFileSync(path.join(__dirname, "vendor/mp4-muxer.js"), "utf8")

// 自動のループ再生を止め、mp4-muxer を先に読み込む
html = html.replace(
  "<script>",
  "<script>window.__RENDERING__ = true;</script>\n" +
    "<script>/* mp4-muxer (MIT License, Copyright (c) 2023 Vanilagy) */\n" +
    muxer.replace(/<\/script/gi, "<\\/script") +
    "</script>\n<script>",
)

// テンプレートリテラルに入れるため、\ と ` と ${ をエスケープする
const escaped = html.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
const header = "// 自動生成: live-wallpaper/pattern.html から node live-wallpaper/build.cjs で作る（直接編集しない）\n"
fs.writeFileSync(
  path.join(__dirname, "../scripting/live-wallpaper/pattern.ts"),
  header + "export const HTML = `" + escaped + "`\n",
)
console.log("wrote scripting/live-wallpaper/pattern.ts")
