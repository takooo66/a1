# 動く Live 壁紙（Scripting ＋ ショートカット）

幾何学模様のアニメーションを Live Photos にして、ロック画面の Live 壁紙にします。
実行するたびにランダムな模様になります。模様は 2 種類で、`live.ts` の `STYLE` で選びます。

- `"gold"`（標準）：金の線の模様（scripting/wallpaper と同じ）。時間帯で色のテーマが変わり、時計まわりは空けてある。
  マスの枠が上から順に引かれ、線は伸び、塗りと星は中心から広がって組み上がる
- `"pastel"`：パステルのタイルが組み上がる模様iPhone 14・iOS 18 で、ロック画面で動くことを確認しました。

## しくみ

1. `pattern.ts` の HTML（WebView）で、模様のアニメーションを 1080×1920・1 秒・60 コマの mp4 にする
2. `LivePhoto.createFromVideo` で、静止画とペアの印を作ってもらう
3. 動画を、**ひな形**（ロック画面で動いた Live Photos の .mov）のメタデータのトラック付きに作り直す（`movbuild.ts`）
4. 写真アプリに保存する

ロック画面の Live 壁紙は、.mov の中の `com.apple.quicktime.live-photo-info` などのトラックがないと
「モーションは利用できません」になります。このトラックはほかのアプリからは書き出せないので、
本物の Live Photos から写しています。ひな形は最初の 1 回だけ選び、Scripting の Documents に
`live-template.mov` として保存されます。

## ファイル

- `index.tsx`：アプリ内で実行したときの入口（最初の 1 回はひな形を選ぶ → 1 枚作って保存）
- `intent.tsx`：ショートカットから実行したときの入口（1 枚作って保存）
- `live.ts`：Live Photos を作る本体
- `movbuild.ts`：ひな形の .mov の映像トラックを入れ替える
- `gold.ts`、`pattern.ts`：模様の HTML（`live-wallpaper/gold.html`、`pattern.html` から `node live-wallpaper/build.cjs` で自動生成）
- `probe.ts`：調査用（index.tsx の「調査」ボタンから呼ぶ）
- `movmeta.ts`：調査用（もう使いません）

## iPhone への入れ方

1. Scripting のスクリプト（例: LiveWallpaper）に、`index.tsx`、`intent.tsx`、`live.ts`、`movbuild.ts`、`gold.ts`、`pattern.ts`、`probe.ts` を置きます（2 回目からは Updater スクリプトでまとめて更新できます）
   （URL は https://raw.githubusercontent.com/takooo66/a1/<ブランチ>/scripting/live-wallpaper/ のあとにファイル名）
2. アプリ内で一度実行して、ロック画面で動く Live Photos（intoLive で作ったものなど）をひな形に選びます
3. ショートカット「Live 壁紙を変える」を作ります
   - Scripting の「インテントスクリプト実行」→ LiveWallpaper
   - 「写真を検索」：メディアの種類が Live Photo、並び順は作成日（新しい順）、制限 1 枚
   - 「壁紙の写真を設定」（プレビューを表示：オフ、被写体を切り取る：オフ）
4. オートメーション（時刻・App を閉じたとき など）で「Live 壁紙を変える」を実行します（すぐに実行）

作った Live Photos は写真アプリにたまっていくので、ときどき削除してください。
