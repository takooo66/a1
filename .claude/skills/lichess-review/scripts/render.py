#!/usr/bin/env python3
"""analyze.py の JSON から、盤面で見られる振り返りページ（1 ファイルの HTML）を作る。

  python3 render.py chess-notes/games/<対局>.json --notes notes.json -o chess-notes/reviews/<対局>.html

notes.json（Claude が書く解説。無くても動く）:
{
  "title": "ひとことで（ページの見出し）",
  "summary": "この対局の分かれ目を 1〜2 文で",
  "next": "次の対局で試すこと",
  "moments": [
    {"ply": 13, "kind": "good",    "title": "ただの駒を逃さず取った", "text": "…", "question": "…"},
    {"ply": 19, "kind": "miss",    "title": "逃げ道の無いビショップ", "text": "…", "question": "…",
     "best": "Rc1", "bestLine": "10.Rc1 …"}
  ]
}
ply は手の通し番号（1.e4 が 1、1...e5 が 2）。kind は good / miss / inaccuracy / mistake / blunder / info
（省くと解析の分類を使う）。best / bestLine は、check.py で深く調べ直して最善手が JSON と違ったときだけ書く。
"""

from __future__ import annotations

import argparse
import html
import json
import math
import re
from pathlib import Path

import chess

HERE = Path(__file__).resolve().parent
PIECE_CSS = HERE.parent / "assets" / "pieces-cburnett.css"
NAMES = {"pawn": "p", "knight": "n", "bishop": "b", "rook": "r", "queen": "q", "king": "k"}


def piece_css() -> str:
    css = PIECE_CSS.read_text(encoding="utf-8")
    return re.sub(r"\.cg-wrap piece\.(\w+)\.(white|black)",
                  lambda m: f".pc.{m.group(2)[0]}{NAMES[m.group(1)]}", css)


def white_win(ev: str) -> float:
    if ev.startswith("#"):
        return 100.0 if not ev.startswith("#-") else 0.0
    cp = float(ev) * 100
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


def build(data: dict, notes: dict) -> dict:
    board = chess.Board(data["moves"][0]["fen_before"]) if data["moves"] else chess.Board()
    fens = [board.board_fen()]
    plies = []
    wins = [round(white_win(data["moves"][0]["eval_before"]), 1)] if data["moves"] else [50]
    for m in data["moves"]:
        before = chess.Board(m["fen_before"])
        best_uci = None
        if m.get("candidates"):
            c = m["candidates"][0]
            best_uci = c.get("uci")
            if not best_uci:
                try:
                    best_uci = before.parse_san(c["move"]).uci()
                except ValueError:
                    best_uci = None
        mv = chess.Move.from_uci(m["uci"])
        after = before.copy()
        after.push(mv)
        threat = None
        if m.get("refutation"):
            first = re.sub(r"^\d+\.+", "", m["refutation"].split()[0])
            try:
                threat = after.parse_san(first).uci()
            except ValueError:
                pass
        note = next((x for x in notes.get("moments", []) if x.get("ply") == len(plies) + 1), None)
        best_san, best_line = m.get("best"), (m["candidates"][0]["line"] if m.get("candidates") else "")
        if note and note.get("best"):  # 深く調べ直した最善手で上書きする
            try:
                best_uci = before.parse_san(note["best"]).uci()
                best_san, best_line = note["best"], note.get("bestLine", "")
            except ValueError:
                pass
        fens.append(after.board_fen())
        wins.append(round(white_win(m["eval_after"]), 1))
        plies.append({
            "n": m["move_no"], "san": m["san"], "uci": m["uci"], "side": m["side"][0],
            "mark": m.get("mark"), "cls": m.get("class"), "loss": m["win_pct_loss"],
            "ev": m["eval_after"], "evb": m["eval_before"],
            "best": best_san, "bestUci": best_uci, "bestLine": best_line,
            "ref": m.get("refutation", ""), "threat": threat,
            "clk": m.get("clock_after"), "url": m.get("analysis_url"),
            "check": after.is_check(),
        })
    return {"fens": fens, "plies": plies, "wins": wins}


def render(data: dict, notes: dict) -> str:
    g = build(data, notes)
    me = data.get("me") or "white"
    opp = data["black"] if me == "white" else data["white"]
    payload = json.dumps({"g": g, "notes": notes, "me": me}, ensure_ascii=False).replace("</", "<\\/")
    esc = html.escape
    title = notes.get("title") or f"{data['white']} vs {data['black']}"
    meta = (f"{data['date']} ・ {data['white']}（{data.get('white_elo') or '?'}） vs "
            f"{data['black']}（{data.get('black_elo') or '?'}） ・ {data['result']} ・ "
            f"{data.get('opening') or ''} ・ {data.get('time_control') or ''}")
    summary = notes.get("summary", "")
    nxt = notes.get("next", "")
    return TEMPLATE.replace("%%TITLE%%", esc(title)) \
        .replace("%%DOCTITLE%%", esc(f"振り返り {data['date']} vs {opp}")) \
        .replace("%%META%%", esc(meta)) \
        .replace("%%URL%%", esc(data.get("url") or "")) \
        .replace("%%SUMMARY%%", esc(summary)) \
        .replace("%%NEXT%%", esc(nxt)) \
        .replace("%%NEXTSTYLE%%", "" if nxt else "display:none") \
        .replace("%%PIECES%%", piece_css()) \
        .replace("%%DATA%%", payload)


TEMPLATE = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%%DOCTITLE%%</title>
<meta name="claude:search" content="チェスの対局を盤面で 1 手ずつ振り返るページ。矢印で実戦の手と最善手を見比べ、勝率のグラフや分かれ目の解説から局面に飛べる。Lichess の解析画面に似た、木目の盤の棋譜ビューア。">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#efe6d8,#1c1814);--card:light-dark(#fbf7f0,#29231d);--ink:light-dark(#241c14,#f1e9dd);--mute:light-dark(#76695a,#b3a593);--line:light-dark(#dccfbd,#3d342b);
--lt:#f0d9b5;--dk:#b58863;--good:#4f9a2c;--best:#15781b;--inacc:#3a9bd5;--mist:#e08a00;--blun:#d64545;--hl:rgba(155,199,0,.42)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Zen Kaku Gothic New","Hiragino Sans",system-ui,sans-serif;overflow-x:clip}
header{max-width:1180px;margin:0 auto;padding:22px 16px 8px}
h1{font-size:clamp(26px,5vw,40px);line-height:1.15;margin:0 0 6px}
.meta{color:var(--mute);font-size:14px}.meta a{color:inherit}
main{max-width:1180px;margin:0 auto;padding:8px 16px 40px;display:grid;gap:22px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){main{grid-template-columns:minmax(0,560px) minmax(0,1fr)}.bsec{position:sticky;top:12px;align-self:start}}
.bwrap{position:relative;aspect-ratio:1;width:100%;border-radius:6px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.25)}
.board{position:absolute;inset:0;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr)}
.sq{position:relative}.sq.l{background:var(--lt)}.sq.d{background:var(--dk)}
.sq.last::after{content:"";position:absolute;inset:0;background:var(--hl)}
.sq.chk{background:radial-gradient(circle,#ff2a2a 0,rgba(231,0,0,.9) 25%,rgba(169,0,0,0) 89%)}
.pc{position:absolute;inset:0;background-size:cover;z-index:1}
.co{position:absolute;font-size:11px;font-weight:700;z-index:2;pointer-events:none}
.co.f{right:3px;bottom:1px}.co.r{left:3px;top:1px}.sq.l .co{color:var(--dk)}.sq.d .co{color:var(--lt)}
svg.arrows{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
.ctrl{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:12px}
button{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:46px;cursor:pointer}
button:focus-visible{outline:3px solid var(--inacc);outline-offset:2px}
button.on{background:var(--best);color:#fff;border-color:var(--best)}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:var(--mute);margin-top:10px}
.legend i{display:inline-block;width:22px;height:5px;border-radius:3px;vertical-align:middle;margin-right:6px}
.panel{display:grid;gap:18px;align-content:start}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px}
.mv{font-size:28px;font-weight:700;line-height:1.2;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.tag{font-size:13px;font-weight:700;padding:2px 10px;border-radius:99px;color:#fff}
.ev{font-size:14px;color:var(--mute)}
.card h3{margin:12px 0 4px;font-size:18px}.card p{margin:6px 0}
.q{border-left:4px solid var(--best);padding:4px 0 4px 12px;margin-top:10px}
.line{font-size:14px;color:var(--mute)}
.graph{width:100%;height:120px;display:block;cursor:pointer;touch-action:pan-y}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips button{min-height:40px;padding:0 12px;font-size:14px}
.moves{display:grid;grid-template-columns:2.6em minmax(0,1fr) minmax(0,1fr);font-size:15px;max-height:340px;overflow:auto}
.moves span{padding:4px 6px;border-bottom:1px solid var(--line)}
.moves .no{color:var(--mute)}.moves .m{cursor:pointer}.moves .m.cur{background:var(--hl);font-weight:700}
.sum{font-size:17px}.next{background:var(--best);color:#fff;border:0}
.next b{display:block;font-size:13px;opacity:.85}
h2{font-size:15px;margin:0 0 8px;color:var(--mute);font-weight:700}
/* スマホ: 盤面と操作ボタンを上に固定し、その下で解説を読む */
@media(max-width:899px){main{padding-top:0;gap:14px}.bsec{position:sticky;top:0;z-index:5;background:var(--bg);padding:8px 0 8px;margin:0 -16px;padding-inline:16px;box-shadow:0 6px 10px -8px rgba(0,0,0,.35)}
.bwrap{width:min(100%,44vh);margin:0 auto}.ctrl{margin-top:8px;gap:6px;max-width:max(44vh,300px);margin-inline:auto}.ctrl button{min-height:44px;white-space:nowrap;font-size:15px}.legend{display:none}}
%%PIECES%%
</style></head><body>
<header>
<h1>%%TITLE%%</h1>
<div class="meta">%%META%% ・ <a href="%%URL%%">Lichess で開く</a></div>
</header>
<main>
<section class="bsec">
 <div class="bwrap"><div class="board" id="board"></div><svg class="arrows" id="arrows" viewBox="0 0 8 8"></svg></div>
 <div class="ctrl">
  <button id="first" aria-label="最初へ">⏮</button><button id="prev" aria-label="1 手戻る">◀</button>
  <button id="cmp" aria-label="最善手と比べる">比べる</button>
  <button id="next" aria-label="1 手進む">▶</button><button id="last" aria-label="最後へ">⏭</button>
 </div>
 <div class="legend"><span><i style="background:var(--mist)"></i>実戦の手</span><span><i style="background:var(--best)"></i>最善手</span><span><i style="background:var(--blun)"></i>次に狙える手</span></div>
</section>
<section class="panel">
 <div class="card" id="cur"></div>
 <div class="card sum">%%SUMMARY%%</div>
 <div><h2>分かれ目</h2><div class="chips" id="chips"></div></div>
 <div><h2>勝率の流れ（上が白）</h2><svg class="graph" id="graph" preserveAspectRatio="none"></svg></div>
 <div class="card next" style="%%NEXTSTYLE%%"><b>次の対局で試すこと</b>%%NEXT%%</div>
 <div><h2>棋譜</h2><div class="moves" id="moves"></div></div>
</section>
</main>
<script>
{
const D=%%DATA%%, G=D.g, P=G.plies, N=P.length, flip=D.me==='black';
const M={}; (D.notes.moments||[]).forEach(m=>M[m.ply]=m);
const COL={inaccuracy:'var(--inacc)',mistake:'var(--mist)',blunder:'var(--blun)',good:'var(--good)',miss:'var(--mist)',info:'var(--mute)'};
const JA={inaccuracy:'疑問手',mistake:'悪手',blunder:'大悪手',good:'好手',miss:'もっと良い手があった',info:'メモ'};
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let i=0, cmp=false;
function sqName(f,r){return 'abcdefgh'[f]+(r+1)}
function xy(s){let f=s.charCodeAt(0)-97,r=+s[1]-1;if(flip){f=7-f;r=7-r}return [f+.5,7-r+.5]}
function parse(fen){const b={};fen.split('/').forEach((row,ri)=>{let f=0;for(const c of row){if(/\d/.test(c))f+=+c;else{b[sqName(f,7-ri)]=(c===c.toUpperCase()?'w':'b')+c.toLowerCase();f++}}});return b}
function arrow(u,col,w){if(!u)return'';const[a,b]=[xy(u.slice(0,2)),xy(u.slice(2,4))];const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy),ux=dx/L,uy=dy/L,h=.42,
 ex=b[0]-ux*h,ey=b[1]-uy*h;return `<line x1="${a[0]}" y1="${a[1]}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity=".85"/>`+
 `<polygon points="${b[0]},${b[1]} ${ex-uy*.27},${ey+ux*.27} ${ex+uy*.27},${ey-ux*.27}" fill="${col}" opacity=".85"/>`}
function drawBoard(fen,last,chk){
 const b=parse(fen);let h='';
 for(let row=0;row<8;row++)for(let col=0;col<8;col++){const f=flip?7-col:col,r=flip?row:7-row,s=sqName(f,r),p=b[s];
  const isLast=last&&(last.slice(0,2)===s||last.slice(2,4)===s);
  const isChk=chk&&p===chk;
  h+=`<div class="sq ${(f+r)%2?'l':'d'}${isLast?' last':''}${isChk?' chk':''}">${p?`<div class="pc ${p}"></div>`:''}${row===7?`<span class="co f">${'abcdefgh'[f]}</span>`:''}${col===0?`<span class="co r">${r+1}</span>`:''}</div>`}
 $('board').innerHTML=h}
function css(v){return getComputedStyle(document.documentElement).getPropertyValue(v.slice(4,-1))}
function show(){
 const p=P[i-1], note=M[i];
 let arrows='';
 if(cmp&&p){ // 指す前の局面に、実戦の手と最善手
  drawBoard(G.fens[i-1],null,null);
  if(p.bestUci&&p.bestUci!==p.uci)arrows+=arrow(p.bestUci,css('var(--best)'),.2);
  arrows+=arrow(p.uci,css('var(--mist)'),.16);
 }else{
  drawBoard(G.fens[i],p?p.uci:null,p&&p.check?(p.side==='w'?'bk':'wk'):null);
  if(p&&(p.cls||note&&note.kind!=='good')&&p.threat)arrows+=arrow(p.threat,css('var(--blun)'),.15);
 }
 $('arrows').innerHTML=arrows;
 $('cmp').classList.toggle('on',cmp);$('cmp').disabled=!p;
 let c='';
 if(!p)c=`<div class="mv">開始局面</div><p class="line">▶ で 1 手ずつ進めるか、下の「分かれ目」から飛べます。</p>`;
 else{
  const kind=note?.kind||p.cls||(note?'info':null); const who=(p.side===D.me[0])?'自分':'相手';
  c=`<div class="mv">${esc(p.n)}${esc(p.san)}${esc(p.mark||'')}${kind?`<span class="tag" style="background:${COL[kind]}">${JA[kind]}</span>`:''}</div>`+
    `<div class="ev">${who}の手 ・ 評価 ${esc(p.evb)} → ${esc(p.ev)}${p.loss>=3?` ・ 勝率 -${p.loss}%`:''}${p.clk!=null?` ・ 残り ${Math.floor(p.clk/60)}:${String(p.clk%60).padStart(2,'0')}`:''}</div>`;
  if(note)c+=`<h3>${esc(note.title)}</h3><p>${esc(note.text)}</p>${note.question?`<p class="q">${esc(note.question)}</p>`:''}`;
  if(p.best&&p.bestUci!==p.uci&&(p.loss>=3||note))c+=`<p class="line">最善: <b>${esc(p.best)}</b>　${esc(p.bestLine)}<br>実戦の後の続き: ${esc(p.ref)}</p><p class="line">「比べる」で、指す前の局面に実戦の手（橙）と最善手（緑）を出します。</p>`;
  if(p.url)c+=`<p class="line"><a href="${esc(p.url)}" style="color:inherit">この局面を Lichess の解析盤で開く</a></p>`;
 }
 $('cur').innerHTML=c;
 document.querySelectorAll('.moves .m').forEach(e=>e.classList.toggle('cur',+e.dataset.i===i));
 const cur=document.querySelector('.moves .m.cur'),box=$('moves');if(cur){const t=cur.offsetTop-box.offsetTop;if(t<box.scrollTop||t>box.scrollTop+box.clientHeight-30)box.scrollTop=t-box.clientHeight/2}
 drawGraph();
}
function go(k,scroll){i=Math.max(0,Math.min(N,k));cmp=false;show();
 if(scroll&&matchMedia('(max-width:899px)').matches){const top=$('cur').getBoundingClientRect().top,h=document.querySelector('.bsec').offsetHeight;if(top<h||top>innerHeight*.8)scrollBy({top:top-h-8,behavior:'smooth'})}}
$('first').onclick=()=>go(0);$('prev').onclick=()=>go(i-1);$('next').onclick=()=>go(i+1);$('last').onclick=()=>go(N);
$('cmp').onclick=()=>{cmp=!cmp;show()};
addEventListener('keydown',e=>{if(e.key==='ArrowLeft')go(i-1);if(e.key==='ArrowRight')go(i+1)});
// 分かれ目
const keys=[...new Set([...Object.keys(M).map(Number),...P.map((p,k)=>p.cls&&p.side===D.me[0]?k+1:0).filter(Boolean)])].sort((a,b)=>a-b);
$('chips').innerHTML=keys.map(k=>{const p=P[k-1],n=M[k],kind=n?.kind||p.cls||'info';return `<button data-k="${k}" style="border-color:${COL[kind]}"><b style="color:${COL[kind]}">●</b> ${esc(p.n+p.san+(p.mark||''))}${n?' '+esc(n.title):''}</button>`}).join('')||'<span class="line">大きなミスはありませんでした。</span>';
$('chips').onclick=e=>{const b=e.target.closest('button');if(b)go(+b.dataset.k,1)};
// 棋譜
let mh='';for(let k=0;k<N;k++){const p=P[k];if(p.side==='w'||k===0)mh+=`<span class="no">${parseInt(p.n)}.</span>`;if(k===0&&p.side==='b')mh+='<span></span>';
 const kind=M[k+1]?.kind||p.cls||(M[k+1]?'info':null);mh+=`<span class="m" data-i="${k+1}"${kind?` style="color:${COL[kind]};font-weight:700"`:''}>${esc(p.san+(p.mark||''))}</span>`}
$('moves').innerHTML=mh;$('moves').onclick=e=>{const m=e.target.closest('.m');if(m)go(+m.dataset.i,1)};
// 勝率グラフ
function drawGraph(){const s=$('graph'),W=s.clientWidth||600,H=120,x=k=>k/Math.max(1,N)*W,y=v=>H-v/100*H;
 let pts=G.wins.map((v,k)=>`${x(k)},${y(v)}`).join(' ');
 let h=`<rect width="${W}" height="${H}" fill="#3a3129"/><polygon points="0,${H} ${pts} ${W},${H}" fill="#f4eee4"/><line x1="0" x2="${W}" y1="${H/2}" y2="${H/2}" stroke="#a08f7c" stroke-dasharray="4 4"/>`;
 keys.forEach(k=>{const p=P[k-1],kind=M[k]?.kind||p.cls||'info';h+=`<circle cx="${x(k)}" cy="${y(G.wins[k])}" r="5" fill="${css(COL[kind])||'#888'}" stroke="#fff" stroke-width="1.5"/>`});
 h+=`<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H}" stroke="${css('var(--blun)')}" stroke-width="2"/>`;
 s.setAttribute('viewBox',`0 0 ${W} ${H}`);s.innerHTML=h}
$('graph').addEventListener('click',e=>{const r=e.currentTarget.getBoundingClientRect();go(Math.round((e.clientX-r.left)/r.width*N),1)});
const ro=new ResizeObserver(drawGraph);ro.observe($('graph'));
go(keys.length?keys[0]:0);
}
</script>
</body></html>
"""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("json")
    ap.add_argument("--notes")
    ap.add_argument("-o", "--out")
    a = ap.parse_args()
    data = json.loads(Path(a.json).read_text(encoding="utf-8"))
    notes = json.loads(Path(a.notes).read_text(encoding="utf-8")) if a.notes else {}
    out = Path(a.out) if a.out else Path(a.json).with_suffix(".html")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(data, notes), encoding="utf-8")
    print(f"保存: {out}")


if __name__ == "__main__":
    main()
