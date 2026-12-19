# a1

iPhone の [Scripting](https://apps.apple.com/app/id6479691128) アプリ用のスクリプト集です。

| フォルダ | 中身 |
|---|---|
| [`scripting/github-viewer/`](scripting/github-viewer/) | GitHub ビューアと、contribution のロック画面ウィジェット |
| [`scripting/spirograph/`](scripting/spirograph/) | モノクロのスピログラフのアニメーション |
| [`scripting/geometric/`](scripting/geometric/) | 金とチャコールの幾何学模様のアニメーション |
| [`scripting/wallpaper/`](scripting/wallpaper/) | 時刻で模様が変わる壁紙（ショートカットで自動設定） |
| [`scripting/live-wallpaper/`](scripting/live-wallpaper/) | ロック画面で動く Live 壁紙（金の線・パステル） |
| [`scripting/gold-widget/`](scripting/gold-widget/) | 金の模様のウィジェット（星が回り続ける・時間帯で色が変わる） |
| [`scripting/updater/`](scripting/updater/) | GitHub からスクリプトのファイルをまとめて更新する |

ファイルは `https://raw.githubusercontent.com/takooo66/a1/main/scripting/<フォルダ>/<ファイル名>` を Safari で開き、コピーして Scripting に貼り付けます。

## Claude 用のスキル

| フォルダ | 中身 |
|---|---|
| [`.claude/skills/lichess-review/`](.claude/skills/lichess-review/SKILL.md) | Lichess の対局を Stockfish で調べて日本語で振り返り、自分のミスから復習クイズを作る |

このリポジトリで Claude Code を開き、「最新の対局を振り返って」と頼むと使われます。
