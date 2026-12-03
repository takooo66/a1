# GitHub ビューア（Scripting 用）

iPhone の [Scripting](https://apps.apple.com/app/id6479691128) アプリで動く、SwiftUI 風の GitHub ビューアです。

## できること

- **ホーム**：アイコン、名前、bio、リポジトリ数、フォロワー数
- **Contribution グラフ**：過去1年分（横にスクロールできます）と合計件数
- **リポジトリ一覧**：最近 push した順に並びます。フォークの表示 / 非表示を切り替えられます。
- **リポジトリ詳細**：説明、★、フォーク数、最近のコミット20件、オープンな PR と Issue。タップすると Safari で開きます。
- **引っ張って更新**（どの画面でも）
- **設定**（右上の歯車）：表示するユーザー名（既定は `takooo66`）と、任意のアクセストークン

## iPhone への入れ方

1. Scripting で新しいスクリプトを作ります（名前は例えば「GitHub」）。
2. スクリプトのフォルダに、次の2ファイルを同じ名前で置きます。
   - `index.tsx`（画面）
   - `github.ts`（API とデータの加工）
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
