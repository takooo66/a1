// pattern.html を Scripting 用の pattern.ts（HTML を文字列で export）に変換する
// 使い方: node build.cjs
const fs = require("fs")
const path = require("path")
let html = fs.readFileSync(path.join(__dirname, "pattern.html"), "utf8")
if (/`|\$\{/.test(html)) throw new Error("pattern.html にバッククォートか ${ があります")
// 自動のループ再生を止める
html = html.replace("<script>", "<script>window.__RENDERING__ = true;</script>\n<script>")
const out = `// 自動生成: live-wallpaper/pattern.html から node live-wallpaper/build.cjs で作る（直接編集しない）\nexport const HTML = \`${html}\`\n`
fs.writeFileSync(path.join(__dirname, "../scripting/live-wallpaper/pattern.ts"), out)
console.log("wrote scripting/live-wallpaper/pattern.ts", out.length, "bytes")
