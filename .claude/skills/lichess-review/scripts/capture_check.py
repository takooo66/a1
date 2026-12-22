#!/usr/bin/env python3
"""「取った後、相手のチェックと取る手は何？」を、1 局 1 場面ずつ盤面で見せるページを作る。

  python3 capture_check.py chess-notes/capture-check.json -o chess-notes/capture-check.html
  python3 capture_check.py --list chess-notes/games/<対局>.json   # 自分が取った手と、相手のチェック・取る手の一覧

capture-check.json は新しい対局が先頭の配列。1 件の形:
{"game": "2026-12-22_xxx_ID.json", "ply": 89, "verdict": "ng", "before": "+3.3", "after": "-4.6",
 "title": "…", "text": "…", "better": "Kg4",
 "replies": {"Rxf5+": ["ng", "Ke3", "説明"], "Nxf5": ["ok", "Rc7+", "説明"]}}
verdict は ok（取ってよい）/ warn（チェックと取る手のほかに注意）/ ng（取ってはいけなかった）。
before / after は自分から見た評価。better は取るより良かった手（あれば）。
replies には相手のチェックと取る手を全部書く。[ok か ng, 自分の返し, 説明]。抜けや反則の手があれば止まる。
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import chess

from render import piece_css


def threats(b: chess.Board) -> dict[str, str]:
    """相手のチェックと取る手（san → 種類）。チェックを先に並べる。"""
    out = {}
    for m in b.legal_moves:
        c, t = b.gives_check(m), b.is_capture(m)
        if c or t:
            out[b.san(m)] = "チェックで取る" if c and t else "チェック" if c else "取る手"
    return dict(sorted(out.items(), key=lambda kv: "チェック" not in kv[1]))


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def scene(e: dict, games: Path) -> dict:
    d = load(games / e["game"])
    m = d["moves"][e["ply"] - 1]
    name = f"{e['game']} {m['move_no']}{m['san']}"
    b0 = chess.Board(m["fen_before"])
    better = b0.parse_san(e["better"]).uci() if e.get("better") else None
    b = b0.copy()
    b.push_san(m["san"])
    kinds = threats(b)
    if set(kinds) != set(e["replies"]):
        raise SystemExit(f"{name}: 相手の手が合わない。盤では {list(kinds)}")
    rows = []
    for san, kind in kinds.items():
        verdict, answer, text = e["replies"][san]
        c = b.copy()
        u = c.push_san(san).uci()
        rows.append({"san": san, "kind": kind, "v": verdict, "uci": u, "fen": c.board_fen(),
                     "ans": answer, "ansUci": c.parse_san(answer).uci(), "text": text})
    me = d["me"]
    return {"opp": d["black" if me == "white" else "white"], "date": d["date"], "url": d["url"], "me": me,
            "move": m["move_no"] + m["san"], "uci": m["uci"], "fen0": b0.board_fen(), "fen": b.board_fen(),
            "better": e.get("better"), "betterUci": better, "rows": rows,
            **{k: e[k] for k in ("verdict", "before", "after", "title", "text")}}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("json")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("-o", "--out")
    a = ap.parse_args()
    src = Path(a.json)
    if a.list:
        d = load(src)
        for m in d["moves"]:
            if m["side"] == d["me"] and "x" in m["san"]:
                b = chess.Board(m["fen_before"])
                b.push_san(m["san"])
                print(m["ply"], m["move_no"] + m["san"], f"勝率 -{m['win_pct_loss']}%", threats(b))
        return
    scenes = [scene(e, src.parent / "games") for e in load(src)]
    payload = json.dumps(scenes, ensure_ascii=False).replace("</", "<\\/")
    out = Path(a.out) if a.out else src.with_suffix(".html")
    out.write_text(TEMPLATE.replace("%%PIECES%%", piece_css()).replace("%%DATA%%", payload), encoding="utf-8")
    print(f"保存: {out}（{len(scenes)} 局）")


TEMPLATE = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>取った後、相手の手は？</title>
<meta name="claude:search" content="自分のチェスの対局から駒を取った場面を 1 局 1 つずつ選び、取った後の相手のチェックと取る手を盤面の矢印で全部見せる練習ページ。対局のボタンで場面を選び、相手の手を押すと自分の返しが見える。">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#efe6d8,#1c1814);--card:light-dark(#fbf7f0,#29231d);--ink:light-dark(#241c14,#f1e9dd);--mute:light-dark(#6b5f51,#b3a593);--line:light-dark(#dccfbd,#3d342b);--ok:#15781b;--warn:#a65f00;--ng:#c93636;--take:#e08a00}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Zen Kaku Gothic New","Hiragino Sans",system-ui,sans-serif;overflow-x:clip}
header,main{max-width:1180px;margin:0 auto;padding:20px 16px 8px}
h1{font-size:clamp(26px,5vw,40px);line-height:1.2;margin:0 0 6px}header p{margin:0;max-width:44em}
main{display:grid;gap:20px;grid-template-columns:minmax(0,1fr);padding-bottom:40px}
.bwrap{position:relative;aspect-ratio:1;border-radius:6px;overflow:hidden}
.board{position:absolute;inset:0;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr)}
.sq{position:relative;background:#f0d9b5;color:#8a5f3c}.sq.d{background:#b58863;color:#fff}.sq.last{box-shadow:inset 0 0 0 99px rgba(155,199,0,.42)}
.pc{position:absolute;inset:0;background-size:cover;z-index:1}
.co{position:absolute;font-size:11px;font-weight:700;z-index:2;right:3px;bottom:0}.co.r{left:3px;top:0;right:auto;bottom:auto}
#arrows{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:44px;cursor:pointer}
button:focus-visible{outline:3px solid #3a9bd5;outline-offset:2px}button[aria-pressed=true]{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}
.ctrl{display:grid;grid-template-columns:1fr 1.4fr 1fr;gap:8px;margin-top:10px}
.leg{font-size:13px;color:var(--mute);margin:8px 0 0}
.panel{display:grid;gap:16px;align-content:start}
.mv{font-size:26px;font-weight:700;line-height:1.3}.mute{color:var(--mute);font-size:14px}
.tag{display:inline-block;font-size:13px;font-weight:700;color:#fff;border-radius:99px;padding:2px 10px;vertical-align:middle}
.ok{background:var(--ok)}.warn{background:var(--warn)}.ng{background:var(--ng)}
h2{font-size:18px;margin:0 0 8px}.panel p{margin:4px 0}
#rows,#games{display:grid;gap:8px}#rows button{text-align:start;padding:10px 14px;width:100%}
#rows b{font-size:18px;margin-right:8px}#rows span.t{display:block}
#games{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}#games button{padding:6px 10px;text-align:start;line-height:1.4;overflow-wrap:anywhere}
#games small{display:block;color:var(--mute);font-size:13px}#games i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
@media(min-width:900px){main{grid-template-columns:minmax(0,540px) minmax(0,1fr)}.bsec{position:sticky;top:12px;align-self:start}.all{grid-column:1/-1}}
@media(max-width:899px){.bsec{position:sticky;top:0;z-index:5;background:var(--bg);margin:0 -16px;padding:8px 16px}.bwrap{width:min(100%,44vh);margin:0 auto}}
%%PIECES%%
</style></head><body>
<header><h1>取った後、相手の「チェック」と「取る手」は？</h1><p id="lead"></p></header>
<main>
<section class="bsec"><div class="bwrap"><div class="board" id="board"></div><svg id="arrows" viewBox="0 0 8 8"></svg></div>
<div class="ctrl"><button id="prev">◀ 前の局</button><button id="before" aria-pressed="false">取る前を見る</button><button id="next">次の局 ▶</button></div>
<p class="leg" id="leg"></p></section>
<section class="panel"><div id="info"></div><div><h2>取った後の、相手の手（全部）</h2><div id="rows"></div></div></section>
<section class="all"><h2>対局を選ぶ</h2><div id="games"></div></section>
</main>
<script>
{
const S=%%DATA%%,$=i=>document.getElementById(i),JA={ok:'取ってよい',warn:'要注意',ng:'取らない方がよい'},C={red:'#d02f2f',org:'#e08a00',grn:'#15781b'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let n=0,mode=-1; // mode: -1 取った後 / -2 取る前 / 0〜 相手の手を選んだ
const at=(u,fl)=>{let f=u.charCodeAt(0)-97,r=+u[1]-1;if(fl){f=7-f;r=7-r}return[f+.5,7.5-r]};
function arrow(u,col,fl){const a=at(u,fl),b=at(u.slice(2),fl),L=Math.hypot(b[0]-a[0],b[1]-a[1]),x=(b[0]-a[0])/L,y=(b[1]-a[1])/L,ex=b[0]-x*.4,ey=b[1]-y*.4;
 return `<g opacity=".85" fill="${col}" stroke="${col}"><line x1="${a[0]}" y1="${a[1]}" x2="${ex}" y2="${ey}" stroke-width=".15" stroke-linecap="round"/><polygon stroke="none" points="${b[0]},${b[1]} ${ex-y*.25},${ey+x*.25} ${ex+y*.25},${ey-x*.25}"/></g>`}
function draw(fen,last,fl){const b={};fen.split('/').forEach((row,i)=>{let f=0;for(const c of row){if(/\d/.test(c))f+=+c;else b['abcdefgh'[f++]+(8-i)]=(c<'a'?'w':'b')+c.toLowerCase()}});
 let h='';for(let i=0;i<64;i++){const x=i%8,y=i>>3,f=fl?7-x:x,r=fl?y:7-y,s='abcdefgh'[f]+(r+1);
 h+=`<div class="sq ${(f+r)%2?'':'d'}${last&&(last.slice(0,2)===s||last.slice(2,4)===s)?' last':''}">${b[s]?`<div class="pc ${b[s]}"></div>`:''}${y===7?`<span class="co">${s[0]}</span>`:''}${x===0?`<span class="co r">${r+1}</span>`:''}</div>`}$('board').innerHTML=h}
function show(){const s=S[n],fl=s.me==='black',r=s.rows[mode];let a='',l;
 if(mode===-2){draw(s.fen0,null,fl);a=(s.betterUci?arrow(s.betterUci,C.grn,fl):'')+arrow(s.uci,C.org,fl);l='橙: 実戦の取る手'+(s.better?` ／ 緑: もっと良かった ${s.better}`:'')}
 else if(r){draw(r.fen,r.uci,fl);a=arrow(r.ansUci,C.grn,fl);l=`相手が ${r.san} と指した後。緑: 自分の返し ${r.ans}`}
 else{draw(s.fen,s.uci,fl);a=s.rows.map(r=>arrow(r.uci,r.kind==='取る手'?C.org:C.red,fl)).join('');l=`${s.move} と取った後。赤: 相手のチェック ／ 橙: 相手の取る手`}
 $('arrows').innerHTML=a;$('leg').textContent=l;$('before').setAttribute('aria-pressed',mode===-2);$('before').textContent=mode===-1?'取る前を見る':'取った後に戻る';
 $('info').innerHTML=`<div class="mute">${esc(s.date)} ・ ${esc(s.opp)} 戦（${fl?'黒':'白'}番） ・ <a href="${esc(s.url)}" style="color:inherit">Lichess で開く</a></div><div class="mv">${esc(s.move)} <span class="tag ${s.verdict}">${JA[s.verdict]}</span></div><p><b>${esc(s.title)}</b></p><p>${esc(s.text)}</p><p class="mute">評価（自分から見て。+ が有利）: 取る前 ${esc(s.before)} → 取った後 ${esc(s.after)}</p>`;
 $('rows').innerHTML=s.rows.map((r,i)=>`<button data-i="${i}" aria-pressed="${i===mode}"><b>${esc(r.san)}</b><span class="tag ${r.v}">${r.kind}・${r.v==='ng'?'危ない':'大丈夫'}</span><span class="t">${esc(r.text)}</span></button>`).join('');
 document.querySelectorAll('#games button').forEach((e,i)=>e.setAttribute('aria-pressed',i===n))}
function go(k){n=(k+S.length)%S.length;mode=-1;show()}
$('prev').onclick=()=>go(n-1);$('next').onclick=()=>go(n+1);$('before').onclick=()=>{mode=mode===-1?-2:-1;show()};
$('rows').onclick=e=>{const b=e.target.closest('button');if(b){const i=+b.dataset.i;mode=mode===i?-1:i;show()}};
$('games').innerHTML=S.map((s,i)=>`<button data-i="${i}"><i class="${s.verdict}"></i>${esc(s.opp)}<small>${esc(s.date.slice(5).replace('-','/'))} ・ ${esc(s.move)}</small></button>`).join('');
$('games').onclick=e=>{const b=e.target.closest('button');if(b){go(+b.dataset.i);scrollTo({top:0})}};
const ng=S.filter(s=>s.verdict==='ng'),ck=ng.filter(s=>s.rows.some(r=>r.v==='ng'&&r.kind!=='取る手'));
$('lead').textContent=`${S.length} 局から 1 場面ずつ。この中で、相手のチェックか取る手で痛い目にあう形は ${ng.length} つ。そのうち ${ck.length} つは「チェック」でした。相手の手を押すと、自分の返しが見えます。`;
show();
}
</script></body></html>
"""

if __name__ == "__main__":
    main()
