#!/usr/bin/env python3
"""Lichess の対局を取ってきて Stockfish で 1 手ずつ調べ、振り返り用のデータを書き出す。

使い方:
  python3 analyze.py --user NAME            # NAME の最新 1 局
  python3 analyze.py --user NAME --n 3      # 最新 3 局
  python3 analyze.py --game https://lichess.org/abcdEFGH
  python3 analyze.py --pgn game.pgn --player NAME

出力（--out、既定は chess-notes/games）:
  <日付>_<相手>_<id>.json   1 手ごとの評価・最善手・悪手の理由になる読み筋
  <日付>_<相手>_<id>.pgn    ?! ? ?? と最善手のコメント付き PGN（Lichess の研究に貼れる）
標準出力には、Claude が読む要約（悪手の一覧）を出す。
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import re
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path

try:
    import chess
    import chess.engine
    import chess.pgn
except ImportError:
    sys.exit("python-chess が入っていません: pip install chess")

UA = "lichess-review-skill (personal study script)"

# Lichess と同じ考え方: 勝率（0〜100）がどれだけ落ちたかで分類する
THRESHOLDS = [(30, "blunder", "??"), (20, "mistake", "?"), (10, "inaccuracy", "?!")]
NAG = {"??": chess.pgn.NAG_BLUNDER, "?": chess.pgn.NAG_MISTAKE, "?!": chess.pgn.NAG_DUBIOUS_MOVE}
JA = {"blunder": "大悪手", "mistake": "悪手", "inaccuracy": "疑問手"}


# ---------------------------------------------------------------- 取得

def http_get(url: str) -> str:
    req = urllib.request.Request(url, headers={"Accept": "application/x-chess-pgn", "User-Agent": UA})
    token = os.environ.get("LICHESS_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def game_id_from(s: str) -> str:
    m = re.search(r"lichess\.org/([A-Za-z0-9]{8})", s)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Za-z0-9]{8}([A-Za-z0-9]{4})?", s):
        return s[:8]
    sys.exit(f"対局 ID が読めません: {s}")


def fetch_pgn(args) -> str:
    q = "clocks=true&opening=true&evals=false"
    if args.pgn:
        return Path(args.pgn).read_text(encoding="utf-8")
    if args.game:
        return http_get(f"https://lichess.org/game/export/{game_id_from(args.game)}?{q}")
    params = f"max={args.n}&{q}"
    if args.perf:
        params += f"&perfType={urllib.parse.quote(args.perf)}"
    return http_get(f"https://lichess.org/api/games/user/{urllib.parse.quote(args.user)}?{params}")


# ---------------------------------------------------------------- 評価

def win_pct(cp: int) -> float:
    """白から見た評価値（センチポーン）を白の勝率 0〜100 にする（Lichess の式）。"""
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


def score_cp(score: chess.engine.PovScore) -> int:
    return score.white().score(mate_score=10000)


def score_text(score: chess.engine.PovScore) -> str:
    w = score.white()
    if w.is_mate():
        m = w.mate()
        return f"#{m}" if m > 0 else f"#-{-m}"
    return f"{w.score() / 100:+.2f}"


def pv_san(board: chess.Board, pv, n: int = 8) -> str:
    b = board.copy()
    out = []
    for mv in pv[:n]:
        if mv not in b.legal_moves:
            break
        prefix = f"{b.fullmove_number}." if b.turn == chess.WHITE else (f"{b.fullmove_number}..." if not out else "")
        out.append(prefix + b.san(mv))
        b.push(mv)
    return " ".join(out)


def find_engine(path: str | None) -> str:
    cands = [path, os.environ.get("STOCKFISH_PATH"), shutil.which("stockfish"),
             "/usr/games/stockfish", "/opt/homebrew/bin/stockfish", "/usr/local/bin/stockfish"]
    for c in cands:
        if c and Path(c).exists():
            return c
    sys.exit("Stockfish が見つかりません。apt install stockfish / brew install stockfish で入れるか、--engine で場所を指定してください。")


def analyse_game(game: chess.pgn.Game, engine, limit, multipv: int, player: str | None) -> dict:
    h = game.headers
    white, black = h.get("White", "?"), h.get("Black", "?")
    me = None
    if player:
        if white.lower() == player.lower():
            me = "white"
        elif black.lower() == player.lower():
            me = "black"

    # 全局面を先に並べる（局面 i の評価 = 手 i-1 を指した後の評価）
    nodes = list(game.mainline())
    boards = [game.board()]
    for nd in nodes:
        b = boards[-1].copy()
        b.push(nd.move)
        boards.append(b)

    infos = []
    for b in boards:
        if b.is_game_over():
            outcome = b.outcome()
            if outcome and outcome.winner is not None:
                cp = 10000 if outcome.winner == chess.WHITE else -10000
                infos.append([{"score": chess.engine.PovScore(chess.engine.Cp(cp), chess.WHITE), "pv": []}])
            else:
                infos.append([{"score": chess.engine.PovScore(chess.engine.Cp(0), chess.WHITE), "pv": []}])
            continue
        res = engine.analyse(b, limit, multipv=multipv)
        infos.append(res if isinstance(res, list) else [res])

    moves = []
    counts = {"white": {}, "black": {}}
    for i, nd in enumerate(nodes):
        before, after = boards[i], boards[i + 1]
        side = "white" if before.turn == chess.WHITE else "black"
        best = infos[i][0]
        cp_before, cp_after = score_cp(best["score"]), score_cp(infos[i + 1][0]["score"])
        wp_b, wp_a = win_pct(cp_before), win_pct(cp_after)
        loss = (wp_b - wp_a) if side == "white" else (wp_a - wp_b)
        loss = max(0.0, loss)
        cls, mark = None, None
        best_move = best["pv"][0] if best.get("pv") else None
        if best_move != nd.move:
            for th, c, m in THRESHOLDS:
                if loss >= th:
                    cls, mark = c, m
                    break
        if cls:
            counts[side][cls] = counts[side].get(cls, 0) + 1

        alts = []
        for line in infos[i]:
            if line.get("pv"):
                alts.append({"move": before.san(line["pv"][0]), "uci": line["pv"][0].uci(), "eval": score_text(line["score"]),
                             "line": pv_san(before, line["pv"])})
        clock = nd.clock()
        moves.append({
            "ply": i + 1,
            "move_no": f"{before.fullmove_number}{'.' if side == 'white' else '...'}",
            "side": side,
            "san": before.san(nd.move),
            "uci": nd.move.uci(),
            "fen_before": before.fen(),
            "eval_before": score_text(best["score"]),
            "eval_after": score_text(infos[i + 1][0]["score"]),
            "win_pct_loss": round(loss, 1),
            "class": cls,
            "mark": mark,
            "best": alts[0]["move"] if alts else None,
            "candidates": alts,
            # 指した手の後の、相手の最善の続き（＝なぜその手が悪いかの答え）
            "refutation": pv_san(after, infos[i + 1][0].get("pv", [])),
            "clock_after": None if clock is None else round(clock),
            "analysis_url": "https://lichess.org/analysis/standard/" + before.fen().replace(" ", "_"),
        })
    site = h.get("Site", "")
    gid = h.get("GameId") or (site.rstrip("/").split("/")[-1] if "lichess.org" in site else None)
    return {
        "id": gid,
        "url": f"https://lichess.org/{gid}" if gid else site,
        "date": h.get("UTCDate", h.get("Date", "")).replace(".", "-"),
        "event": h.get("Event"),
        "time_control": h.get("TimeControl"),
        "white": white, "black": black,
        "white_elo": h.get("WhiteElo"), "black_elo": h.get("BlackElo"),
        "result": h.get("Result"),
        "termination": h.get("Termination"),
        "opening": h.get("Opening"), "eco": h.get("ECO"),
        "me": me,
        "counts": counts,
        "moves": moves,
    }


# ---------------------------------------------------------------- 書き出し

def add_comment(node, text: str) -> None:
    """python-chess 1.x（comment: str）と 2.x（comments: list）の両方に対応する。"""
    if hasattr(node, "comments"):
        node.comments = list(node.comments) + [text]
    else:
        node.comment = ((node.comment or "") + " " + text).strip()


def annotated_pgn(game: chess.pgn.Game, data: dict) -> str:
    g = game
    node = g
    for mv, nd in zip(data["moves"], g.mainline()):
        node = nd
        if mv["class"]:
            node.nags.add(NAG[mv["mark"]])
            txt = f"{JA[mv['class']]}（勝率 -{mv['win_pct_loss']}%）。最善は {mv['best']}。"
            if mv["refutation"]:
                txt += f" 実戦の手の後: {mv['refutation']}"
            add_comment(node, txt)
            parent_board = chess.Board(mv["fen_before"])
            best_line = mv["candidates"][0]["line"] if mv["candidates"] else ""
            if best_line and mv["best"]:
                try:
                    var = node.parent.add_variation(parent_board.parse_san(mv["best"]))
                    add_comment(var, f"最善 {mv['candidates'][0]['eval']}")
                except ValueError:
                    pass
    exporter = chess.pgn.StringExporter(headers=True, variations=True, comments=True)
    return g.accept(exporter)


def slug(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "-", s or "x").strip("-")[:30]


def summary_lines(data: dict) -> list[str]:
    me = data["me"]
    opp = None
    if me:
        opp = data["black"] if me == "white" else data["white"]
    head = f"# {data['date']} {data['white']}({data['white_elo']}) vs {data['black']}({data['black_elo']}) {data['result']}"
    out = [head, f"URL: {data['url']}  開局: {data['opening']} ({data['eco']})  持ち時間: {data['time_control']}  終局: {data['termination']}"]
    if me:
        out.append(f"自分: {me}（相手 {opp}）")
    out.append(f"数え: 白 {data['counts']['white']} / 黒 {data['counts']['black']}")
    out.append("悪手一覧（勝率の落ち幅が大きい順の上位は★）:")
    bad = [m for m in data["moves"] if m["class"]]
    top = sorted(bad, key=lambda m: -m["win_pct_loss"])[:5]
    for m in bad:
        star = "★" if m in top else " "
        who = "自分" if me and m["side"] == me else ("相手" if me else m["side"])
        out.append(f"{star} {m['move_no']}{m['san']}{m['mark']} [{who}] {m['eval_before']}→{m['eval_after']} "
                   f"(-{m['win_pct_loss']}%) 最善 {m['best']} | 最善の続き: {m['candidates'][0]['line'] if m['candidates'] else ''}"
                   f" | 実戦の続き: {m['refutation']} | 残り時間 {m['clock_after']}s")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--user", help="Lichess のユーザー名（最新の対局を取る）")
    src.add_argument("--game", help="対局の URL か ID")
    src.add_argument("--pgn", help="PGN ファイル")
    ap.add_argument("--n", type=int, default=1, help="--user のとき何局取るか")
    ap.add_argument("--perf", help="blitz / rapid / classical など、種類で絞る")
    ap.add_argument("--player", help="自分のユーザー名（--user なら同じ名前を使う）")
    ap.add_argument("--depth", type=int, default=16)
    ap.add_argument("--time", type=float, help="1 局面あたりの秒数（--depth の代わり）")
    ap.add_argument("--multipv", type=int, default=3)
    ap.add_argument("--engine")
    ap.add_argument("--threads", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    ap.add_argument("--out", default="chess-notes/games")
    args = ap.parse_args()

    player = args.player or args.user
    text = fetch_pgn(args)
    stream = io.StringIO(text)
    games = []
    while (g := chess.pgn.read_game(stream)) is not None:
        if g.headers.get("Variant", "Standard") not in ("Standard", "From Position"):
            continue
        games.append(g)
    if not games:
        sys.exit("対局が見つかりませんでした。")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    limit = chess.engine.Limit(time=args.time) if args.time else chess.engine.Limit(depth=args.depth)
    with chess.engine.SimpleEngine.popen_uci(find_engine(args.engine)) as engine:
        engine.configure({"Threads": args.threads, "Hash": 128})
        for idx, g in enumerate(games, 1):
            data = analyse_game(g, engine, limit, args.multipv, player)
            opp = data["black"] if data["me"] == "white" else data["white"]
            base = out / f"{data['date']}_{slug(opp)}_{data['id'] or f'game{idx}'}"
            base.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            base.with_suffix(".pgn").write_text(annotated_pgn(g, data) + "\n", encoding="utf-8")
            print("\n".join(summary_lines(data)))
            print(f"保存: {base}.json / {base}.pgn\n")


if __name__ == "__main__":
    main()
