# Live 壁紙（パステルの幾何学模様）— ステップ1：見た目の試作

画面をつけたときに、パステルの図形が 2〜3 秒で組み上がって止まる Live 壁紙の試作です。iPhone 14（1170×2532）用です。

- `pattern.html`：アニメーション本体（Canvas）。ブラウザで直接開くとループ再生します。
- `render.cjs`：動画（MP4、30fps、3秒）と最後のコマの静止画（PNG）を書き出します。
  `node render.cjs <出力フォルダ> [seed]`（Playwright と ffmpeg が必要）
- `samples/`：書き出した例（seed 20261203 / 7 / 42）

## 動き

- 1/4 円：扇が開く
- 輪・的：ふくらんで出る（少し弾む）
- 三角：上下からすべり込む
- 半円：回転しながら出る
- 2×2 の小さなマス：それぞれの 1/4 円が少しずつずれて開く
- 長方形：角から広がる

各タイルは 0〜0.8 秒ずれて動き始め、約 2.3 秒で全部そろいます。最後の 0.7 秒は止まったままです。

## iPhone で Live 壁紙にする

1. 動画（`samples/live_*.mp4`）を写真アプリに保存します。
2. 「intoLive」などの、動画を Live Photos に変換するアプリで Live Photos にします。
3. ロック画面に追加し、Live（再生マーク）をオンにします。

# ステップ2：Scripting で自動化できるか調査中

ショートカットの「壁紙の写真を設定」に Live Photos を渡すと、Live のまま壁紙になることは確認できました。
残りは、Scripting の中で ① 動画を作れるか、② Live Photos として保存できるかです。

- `pattern.html` に、Web ビューの中で canvas を録画する `startRecording` を追加しました（Chromium で 1170×2532・3秒の H.264 になることを確認）。
- `build.cjs`：`pattern.html` を Scripting 用の `scripting/live-wallpaper/pattern.ts` に変換します。
- `scripting/live-wallpaper/probe.tsx`：iPhone で ①② を試す調査スクリプトです。
