# スピログラフ（Scripting 用）

黒い背景に、白い線のスピログラフがゆっくり描かれていきます。

- 1つの模様を 16〜26 秒かけて描き、描き終わったら少し眺める時間をおいて、フェードして次の模様に移ります。
- 模様は毎回ランダムです。内側を転がる形（HYPO）と、外側を転がる形（EPI）があります。
- 全体がゆっくり回転し、下にパラメータ（R・r・d）が出ます。
- **タップ**：次の模様へ
- **長押し**：歯車（固定円・転がる円・ペン）をはっきり表示

## iPhone への入れ方

1. Scripting で新しいスクリプトを作ります（例：「Spirograph」）。
2. 次の2ファイルを置きます（Safari で開き、すべて選択してコピーし、貼り付けます）。
   - `index.tsx`：https://raw.githubusercontent.com/takooo66/a1/claude/scriptable-scripting-comparison-tchiip/scripting/spirograph/index.tsx
   - `page.ts`：https://raw.githubusercontent.com/takooo66/a1/claude/scriptable-scripting-comparison-tchiip/scripting/spirograph/page.ts
3. 実行します。閉じるときは下にスワイプします。

## 動作確認の状況

- 描画部分（`page.ts` の HTML）は、ブラウザ（Chromium）で動かして確認済みです。
- `index.tsx` の `WebViewController`（`loadHTML` / `present` / `dispose`）は実機で確かめていません。
  動かない場合は、アプリ内のドキュメントに合わせて直してください。
