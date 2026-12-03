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

## 第1回の調査（iPhone 14 / iOS 18.7）

- ① Web ビューの MediaRecorder で、3秒の動画（video/mp4、avc1）を作れた（約5秒）。
- ② `Photos.saveLivePhoto({ imagePath, videoPath })` の形で受け付けられたが、PHPhotosErrorDomain 3302 で失敗。静止画と動画にペアの印（content identifier）がないのが原因と思われる。
- グローバルに `LivePhoto`、`AVAssetWriter`、`AVMetadataItem`、`ImageIO`、`VideoEditor` などがある。第2弾でこれらの中身を調べる。

## 第2回の調査

- `LivePhoto` に `createFromVideo` と `from` がある。`ImageIO` に `readMetadata` / `writeImage`、`AVAssetWriter` もある。
- 第3弾で、録画 → `LivePhoto.createFromVideo` → `Photos.saveLivePhoto` を、書き方を変えながら試す。

## 第3回の調査

- `LivePhoto.createFromVideo({ videoPath })` で Live Photos ができた（約30秒。動画を作り直している）。結果は assetIdentifier, duration, height, imagePath, reencoded, stillTime, videoPath, width。
- `Photos.saveLivePhoto(LivePhoto)` で写真に保存できた。
- ただし、ロック画面の Live 壁紙としては使えなかった。intoLive で作ったものとの違い（動画のメタデータ）を第4弾で調べる。

## 第4回の調査

- 録画した動画は 毎秒約3コマ・4.6秒だった（画面に出ていない Web ビューで描画が間引かれたため）。
- 動画のメタデータは content.identifier だけ。静止画には makerApple の 17 番にペアの印が入っていた。

## 対策（第5弾）

- `encodeVideo`：コマを 1 枚ずつ描いて WebCodecs の VideoEncoder で H.264 にし、mp4-muxer（`vendor/`、MIT）で mp4 にする。Chromium で 90 コマ・30fps・3.0秒になることを確認。
- `scripting/live-wallpaper/movmeta.ts`：.mov の moov/meta（または moov/udta/meta）に項目を書き足す。
  vitality-score（float32 1.0）と vitality-scoring-version（int64 4）を足す。moov が前後どちらでも、映像のコマが変わらないことを ffmpeg で確認。
- iPhone で A（そのまま）と B（メタデータを書き足したもの）の 2 枚を保存し、どちらが Live 壁紙で動くかを比べる。

## 第5回の調査

- 90コマ・30fps・3秒の動画から A（そのまま）と B（vitality を書き足し）を作って保存できたが、どちらもロック画面の Live 壁紙には使えなかった。
- `stillTime` は 1.5（動画の真ん中）になっていた。
- 第6弾では、動いた intoLive の Live Photos を選んで、中身を比べる。

### 第8〜10弾: ロック画面で動く Live Photos（intoLive）の中身

- `Photos.pick({ mode: "livePhotos" })` の結果は `livePhoto()` / `imagePath()` などの関数を持つ。
  `livePhoto().getAssetResources()` で元ファイル（`.heic` と `.mov`）の `data` が取れる
- 静止画: HEIC 1080x1920、makerApple 17 = content identifier
- 動画: QuickTime（ftyp `qt`）、HEVC（hvc1）1080x1920、**60fps・60 コマ・1 秒**
  - メタデータトラックが 2 本（57 サンプルの mebx と、still-image-time ＋ live-photo-still-image-transform）
  - moov/meta: content.identifier, make, model, software, creationdate
- こちらの 1080x1920・3 秒・30fps・H.264（C）はロック画面で動かなかった

### 第11弾: 1 秒・60fps で D（H.264）と E（HEVC）を作って試す
- D（1 秒・60fps・H.264）、E（同・HEVC）も動かなかった

### 第12弾: ひな形の .mov からメタデータのトラックを写す

TouSC/Video2LivePhoto（iOS 17 の壁紙で動くと報告がある）は、ひな形の `metadata.mov` から
メタデータのトラックをそのまま写して .mov を作っている。ひな形のトラックは
`com.apple.quicktime.live-photo-info`（60 サンプル）と
`still-image-time` ＋ `live-photo-still-image-transform`（1 サンプル）で、intoLive の .mov と同じ形。

`scripting/live-wallpaper/movbuild.ts` の `buildLiveMov(template, mp4, identifier)` で、
ロック画面で動いた Live Photos の .mov をひな形にして映像トラックだけ入れ替える
（ひな形は最初の 1 回だけ写真から選んで Scripting の Documents に `live-template.mov` として保存）。
Node と ffmpeg で、映像のコマとメタデータのパケットが元と同じになることを確認済み。
