#!/usr/bin/env bash
# セッション開始時に、lichess-review スキルが使う python-chess と Stockfish を用意する。
# すでに入っていれば何もしない。失敗してもセッションは止めない（最後に必ず exit 0）。

msg=()

# python-chess
if python3 -c "import chess" 2>/dev/null; then
  msg+=("python-chess: OK")
else
  if pip install -q chess 2>/dev/null || pip install -q --break-system-packages chess 2>/dev/null; then
    msg+=("python-chess: 入れました")
  else
    msg+=("python-chess: 入れられませんでした（pip install chess を試してください）")
  fi
fi

# Stockfish
if command -v stockfish >/dev/null 2>&1 || [ -x /usr/games/stockfish ]; then
  msg+=("Stockfish: OK")
else
  SUDO=""
  if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo -n"; fi
  if command -v apt-get >/dev/null 2>&1 && \
     { $SUDO apt-get install -y -qq stockfish >/dev/null 2>&1 || \
       { $SUDO apt-get update -qq >/dev/null 2>&1 && $SUDO apt-get install -y -qq stockfish >/dev/null 2>&1; }; }; then
    msg+=("Stockfish: 入れました")
  elif command -v brew >/dev/null 2>&1 && brew install stockfish >/dev/null 2>&1; then
    msg+=("Stockfish: 入れました")
  else
    msg+=("Stockfish: 入れられませんでした（SKILL.md の準備の手順を試してください）")
  fi
fi

# ここで出した文字は、セッションの最初に Claude が読む
out=""
for m in "${msg[@]}"; do out="${out:+$out / }$m"; done
echo "チェスの準備: $out"
exit 0
