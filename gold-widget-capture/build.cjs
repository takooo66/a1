// capture.js と mp4-muxer を 1 つの HTML にまとめて、Scripting から読める TypeScript（scripting/gold-widget/capturehtml.ts）にする
// 使い方：node gold-widget-capture/build.cjs
const fs = require("fs"), path = require("path")
const capture = fs.readFileSync(path.join(__dirname, "capture.js"), "utf8")
const muxer = fs.readFileSync(path.join(__dirname, "../live-wallpaper/vendor/mp4-muxer.js"), "utf8")
const safe = (js) => js.replace(/<\/script/gi, "<\\/script")
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#000"><canvas id="c"></canvas>
<script>${safe(muxer)}</script>
<script>${safe(capture)}</script>
</body></html>`
const escaped = html.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
const out = `// 自動生成（gold-widget-capture/build.cjs）。直接は書きかえない
// ウィジェットの模様を GIF・動画にする HTML（gold-widget-capture/capture.js ＋ mp4-muxer（MIT License））
export const CAPTURE_HTML = \`${escaped}\`
`
fs.writeFileSync(path.join(__dirname, "../scripting/gold-widget/capturehtml.ts"), out)
console.log("wrote capturehtml.ts", out.length)
