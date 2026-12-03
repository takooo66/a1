# 幾何学グリッド（Scripting 用）

チャコールの背景に金の細い線でグリッドを引き、円・1/4円・半円・長丸・三角・星（8方向／6方向／きらめき）を敷き詰めます。

- 配置は毎回ランダムに組み立てます。始まるときは、左上から斜めに順番に現れます。
- 0.5〜1秒ごとに、どこかのマスが別の図形に入れ替わります（縮んで消え、ふくらんで出てきます）。
- 星はゆっくり回転します。
- **タップ**：全体を組み直す

## iPhone への入れ方

1. Scripting で新しいスクリプトを作ります（例：「Geometric」）。
2. 次の2ファイルを置きます（Safari で開き、すべて選択してコピーし、貼り付けます）。
   - `index.tsx`：https://raw.githubusercontent.com/takooo66/a1/claude/scriptable-scripting-comparison-tchiip/scripting/geometric/index.tsx
   - `page.ts`：https://raw.githubusercontent.com/takooo66/a1/claude/scriptable-scripting-comparison-tchiip/scripting/geometric/page.ts
3. 実行します。閉じるときは下にスワイプします。

## 調整したいとき（page.ts）

- 色：`GOLD` / `DARK` / `OUTER`
- 図形の出やすさ：`SHAPES_1`（1マス）、`SHAPES_2H`（横2マス）、`SHAPES_2V`（縦2マス）の数字。大きいほど出やすくなります。
- 横に並ぶマスの数：`S = PANEL.w / 6.4` の 6.4
