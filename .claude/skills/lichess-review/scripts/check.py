#!/usr/bin/env python3
"""局面を盤の図で見せ、答えの手を Stockfish で確かめる（復習クイズ用）。

  python3 check.py "<FEN>"            # 盤の図と、手番・合法手の数を出す
  python3 check.py "<FEN>" Nf3        # その手の評価を最善手と比べる
  python3 check.py "<FEN>" --flip     # 黒から見た向きで出す
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analyze import find_engine, pv_san, score_text, win_pct  # noqa: E402

import chess
import chess.engine

PIECES = {"K": "♔", "Q": "♕", "R": "♖", "B": "♗", "N": "♘", "P": "♙",
          "k": "♚", "q": "♛", "r": "♜", "b": "♝", "n": "♞", "p": "♟"}


def diagram(board: chess.Board, flip: bool) -> str:
    ranks = range(8) if flip else range(7, -1, -1)
    files = range(7, -1, -1) if flip else range(8)
    rows = []
    for r in ranks:
        cells = []
        for f in files:
            p = board.piece_at(chess.square(f, r))
            cells.append(PIECES[p.symbol()] if p else ("·" if (r + f) % 2 else " "))
        rows.append(f"{r + 1} " + " ".join(cells))
    rows.append("  " + " ".join("abcdefgh"[f] for f in files))
    return "\n".join(rows)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("fen")
    ap.add_argument("move", nargs="?")
    ap.add_argument("--flip", action="store_true")
    ap.add_argument("--depth", type=int, default=18)
    ap.add_argument("--engine")
    a = ap.parse_args()

    board = chess.Board(a.fen)
    print(diagram(board, a.flip))
    print(f"手番: {'白' if board.turn == chess.WHITE else '黒'}  合法手: {board.legal_moves.count()}")
    if not a.move:
        return
    try:
        mv = board.parse_san(a.move)
    except ValueError:
        try:
            mv = chess.Move.from_uci(a.move)
            if mv not in board.legal_moves:
                raise ValueError
        except ValueError:
            sys.exit(f"{a.move} はこの局面で指せない手です。")

    with chess.engine.SimpleEngine.popen_uci(find_engine(a.engine)) as eng:
        lim = chess.engine.Limit(depth=a.depth)
        best = eng.analyse(board, lim)
        after = board.copy()
        after.push(mv)
        got = eng.analyse(after, lim) if not after.is_game_over() else None

    sign = 1 if board.turn == chess.WHITE else -1
    wb = win_pct(best["score"].white().score(mate_score=10000))
    if got is None:
        wa = 100.0 if after.is_checkmate() and sign == 1 else (0.0 if after.is_checkmate() else 50.0)
        got_txt = "終局"
    else:
        wa = win_pct(got["score"].white().score(mate_score=10000))
        got_txt = score_text(got["score"])
    loss = max(0.0, (wb - wa) * sign)
    best_move = board.san(best["pv"][0])
    verdict = "正解" if mv == best["pv"][0] or loss < 2 else ("ほぼ同等で OK" if loss < 5 else ("まずまず" if loss < 10 else "違う"))
    print(f"あなたの手: {board.san(mv)}  評価 {got_txt}  （勝率 -{loss:.1f}%）→ {verdict}")
    print(f"最善: {best_move}  評価 {score_text(best['score'])}  続き: {pv_san(board, best['pv'])}")
    if got is not None and mv != best["pv"][0]:
        print(f"あなたの手の後の続き: {pv_san(after, got.get('pv', []))}")


if __name__ == "__main__":
    main()
