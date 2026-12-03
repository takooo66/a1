# GitHub ビューア（Scripting 用）

iPhone の [Scripting](https://apps.apple.com/app/id6479691128) アプリで動く、SwiftUI 風の GitHub ビューアです。

## できること

- **ホーム**：アイコン、名前、bio、リポジトリ数、フォロワー数
- **Contribution グラフ**：過去1年分（横にスクロールできます）と合計件数
- **リポジトリ一覧**：最近 push した順に並びます。フォークの表示 / 非表示を切り替えられます。
- **リポジトリ詳細**：説明、★、フォーク数、最近のコミット20件、オープンな PR と Issue。タップすると Safari で開きます。
- **引っ張って更新**（どの画面でも）
- **設定**（右上の歯車）：表示するユーザー名（既定は `takooo66`）と、任意のアクセストークン

## ウィジェット（`widget.tsx`）

| 置き場所 | サイズ | 表示 |
|---|---|---|
| ロック画面 | 長方形 | 直近十数週のグラフ ＋ 今日の件数 ＋ 🔥連続日数 |
| ロック画面 | 円形 | 連続日数 |
| ロック画面 | 1行（時計の上） | 「今日 3 ・ 🔥5日連続」 |
| ホーム画面 | 小・中 | 緑のグラフ（中は約半年分） |

- ユーザー名とトークンは、ビューアの設定画面で登録したものを使います。
- 1時間ごとの更新を iOS に頼んでいます。実際にいつ更新されるかは iOS が決めます。
- 通信できないときは前回のデータを表示し、⚠︎ を付けます。
- 連続日数は、今日がまだ 0 件なら昨日までの分で数えます（夜まで連続が途切れません）。

### ロック画面に置く

1. `widget.tsx` をスクリプトのフォルダに追加します（中身は https://raw.githubusercontent.com/takooo66/a1/claude/scriptable-scripting-comparison-tchiip/scripting/github-viewer/widget.tsx からコピーします）。
2. ロック画面を長押し →「カスタマイズ」→「ロック画面」→ 時計の下のウィジェット欄をタップします。
3. **Scripting** を選び、長方形（または円形）のウィジェットを追加します。
4. 追加したウィジェットをタップし、スクリプトにこのスクリプト（例：「GitHub」）を選びます。

## iPhone への入れ方

1. Scripting で新しいスクリプトを作ります（名前は例えば「GitHub」）。
2. スクリプトのフォルダに、次のファイルを同じ名前で置きます。
   - `index.tsx`（画面）
   - `github.ts`（API とデータの加工）
   - `widget.tsx`（ウィジェット。使うときだけ）
3. 実行します。

## トークンについて（任意）

トークンがなくても動きます。登録すると、次のようになります。

- API の上限が 1 時間あたり 60 回から 5000 回に増えます。
- Contribution の件数が GraphQL から取れるので正確になります（トークンがないときは公開ページの HTML から読みます）。

作り方：GitHub → Settings → Developer settings → **Fine-grained tokens** で、
Repository access を「Public repositories (read-only)」にして作れば十分です。
トークンは Scripting の Keychain に保存されます。

## 動作確認の状況

- `github.ts`（データの解析、週への分け方、相対時刻、エラー処理）は Node でテスト済みです。
- `index.tsx` は TypeScript の構文チェックだけ通しています。実機ではまだ動かしていません。
  Scripting の部品名や props がバージョンで違うときは、アプリ内のドキュメントに合わせて直してください。
  特に次の箇所は違っている可能性があります。
  - `Navigation.present({ element: ... })`：古い版では `Navigation.present(<HomeView />)`
  - `toolbar={{ topBarTrailing: ... }}`
  - `Image` の `imageUrl` / `clipShape`
  - `Safari.openURL`
  - `widget.tsx` の `Widget.family` / `Widget.displaySize` / `Widget.present(view, reloadPolicy)` と、図形の `opacity`
