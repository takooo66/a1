#!/usr/bin/env python3
"""定番の作戦を「どの計画を選ぶ？」の 3 択と、続きの手順で学ぶページ（1 ファイルの HTML）を作る。

  python3 strategy_page.py chess-notes/strategy/plans.json            # 同じ場所に .html を作る
  python3 strategy_page.py chess-notes/strategy/plans.json --check    # Stockfish で選択肢と続きを確かめる

JSON の形:
{"title": "...", "lessons": [
  {"id": "ne5", "group": "london", "side": "white", "kind": "作戦", "name": "e5 にナイトを置く",
   "setup": "d4 d5 ...",              問題の局面までの手（SAN）
   "question": "...",
   "options": [{"san": "Ne5", "text": "...", "why": "...", "grade": "best|ok|bad"}],  最初の 1 つが正解
   "idea": "...",                     考え方。答えた後に出す
   "marks": ["e5"], "arrows": ["f3e5"],  答えた後の盤に付けるマスと矢印
   "line": "Ne5 cxd4 ...",            正解の続き
   "steps": {"1": {"note": "...", "marks": [...], "arrows": [...]}},   line の何手目（1 から）に付ける説明
   "own": "...", "ownUrl": "...",     （任意）自分の対局で出た場面
   "remember": "..."}]}               持ち帰る 1 文
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import chess
import chess.engine

from opening_trainer import piece_css


def play(b: chess.Board, sans: str) -> list[dict]:
    out = []
    for san in sans.split():
        mv, white, no = b.parse_san(san), b.turn == chess.WHITE, b.fullmove_number
        b.push(mv)
        out.append({"san": san, "uci": mv.uci(), "w": white, "no": no, "fen": b.board_fen()})
    return out


def build(spec: dict) -> list[dict]:
    lessons = []
    for ls in spec["lessons"]:
        b = chess.Board()
        setup = play(b, ls["setup"])
        assert b.turn == (ls["side"] == "white"), f"{ls['id']}: 手番が違います"
        opts = [{**o, "uci": b.parse_san(o["san"]).uci()} for o in ls["options"]]
        assert opts[0]["san"] == ls["line"].split()[0], f"{ls['id']}: 続きの 1 手目が正解と違います"
        line = play(b, ls["line"])
        for k, st in ls.get("steps", {}).items():
            line[int(k) - 1].update(st)
        lessons.append({**ls, "setup": setup, "options": opts, "line": line})
    return lessons


def check(spec: dict, depth: int) -> None:
    path = shutil.which("stockfish") or "/usr/games/stockfish"
    with chess.engine.SimpleEngine.popen_uci(path) as en:
        en.configure({"Threads": 4, "Hash": 256})
        for ls in spec["lessons"]:
            b = chess.Board()
            play(b, ls["setup"])
            me, limit = b.turn, chess.engine.Limit(depth=depth, time=5)
            top = en.analyse(b, limit)
            print(f"## {ls['id']}  最善 {b.san(top['pv'][0])} {top['score'].pov(me)}")
            for o in ls["options"]:
                r = en.analyse(b, limit, root_moves=[b.parse_san(o["san"])])
                print(f"   {o['grade']:4} {o['san']:6} {r['score'].pov(me)}")
            row = []
            for san in ls["line"].split():
                b.push_san(san)
                row.append(f"{san} {en.analyse(b, limit)['score'].pov(me)}")
            print("   続き: " + " / ".join(row))


def render(spec: dict) -> str:
    data = json.dumps(build(spec), ensure_ascii=False).replace("</", "<\\/")
    return TEMPLATE.replace("%%TITLE%%", spec["title"]).replace("%%PIECES%%", piece_css()).replace("%%DATA%%", data)


TEMPLATE = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%%TITLE%%</title>
<meta name="claude:search" content="チェスのロンドン・システムとカロカンの定番の作戦と戦術を、盤面の 3 択で学ぶページ。計画を 1 つ選ぶと理由が出て、続きの手順をマスの色と矢印つきで 1 手ずつ見られる。木目の盤のポジショナルチェス、ストラテジーの教材。">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#efe6d8,#1c1814);--card:light-dark(#fbf7f0,#29231d);--ink:light-dark(#241c14,#f1e9dd);--mute:light-dark(#6f6254,#b8aa98);--line:light-dark(#d6c7b2,#443a30);
--good:light-dark(#15701f,#7fcf86);--bad:light-dark(#b93232,#f08a80);--fill:#15701f;--lt:#f0d9b5;--dk:#b58863}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 "Zen Kaku Gothic New","Hiragino Sans",system-ui,sans-serif;overflow-x:clip}
header,main{max-width:1120px;margin:0 auto;padding:16px}
header{padding-bottom:0}h1{font-size:clamp(26px,5vw,38px);line-height:1.2;margin:0}
header p{margin:4px 0 0;color:var(--mute)}
main{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.bwrap{position:relative;aspect-ratio:1;border-radius:6px;overflow:hidden;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.board{position:absolute;inset:0;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr)}
.sq{position:relative}.l{background:var(--lt)}.d{background:var(--dk)}
.last{box-shadow:inset 0 0 0 99px rgba(155,199,0,.4)}
.mark::before{content:"";position:absolute;inset:0;background:rgba(255,196,0,.55);box-shadow:inset 0 0 0 3px #b97800}
.pc{position:absolute;inset:0;background-size:cover}
.co{position:absolute;font-size:11px;font-weight:700;line-height:1.2}.f{right:3px;bottom:1px}.r{left:3px;top:1px}.l .co{color:#8a5a33}.d .co{color:#fff3dc}
svg{position:absolute;inset:0;width:100%;height:100%}
button{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:44px;cursor:pointer}
button:focus-visible{outline:3px solid #3a7bd5;outline-offset:2px}button:disabled{opacity:.4;cursor:default}
.ctrl{display:grid;grid-template-columns:1fr 1.6fr;gap:8px;margin-top:8px}
#fwd:not(:disabled){background:var(--fill);border-color:var(--fill);color:#fff;font-weight:700}
.info{display:grid;gap:12px;align-content:start}
h2{font-size:23px;line-height:1.3;margin:0}.kind{color:var(--mute);font-size:14px}
p{margin:0}.q{font-size:18px;font-weight:700}
.opts{display:grid;gap:8px}.opts button{display:grid;grid-template-columns:34px 1fr;gap:10px;text-align:left;padding:10px 12px;align-items:start}
.opts i{font-style:normal;font-weight:700;width:30px;height:30px;line-height:30px;border-radius:50%;text-align:center;color:#fff}
.opts small{display:block;font-size:15px;margin-top:2px}.opts .best{border:2px solid var(--good)}.opts .v{font-weight:700}.best .v,.ok .v{color:var(--good)}.bad .v{color:var(--bad)}
.opts button:disabled{opacity:1}
.note{background:var(--card);border-radius:12px;padding:14px 16px;display:grid;gap:8px}.note b.mv{font-size:20px}
.seq{font-size:15px;color:var(--mute)}.seq span{padding:1px 4px;border-radius:4px;white-space:nowrap;display:inline-block}.seq .now{background:rgba(155,199,0,.42);color:var(--ink);font-weight:700}
.rem{font-weight:700;font-size:18px}.own{font-size:15px}a{color:inherit}
nav{border-top:1px solid var(--line);padding-top:12px}nav h3{font-size:16px;margin:8px 0}
.list{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
.list button{text-align:left;padding:8px 12px;display:flex;justify-content:space-between;gap:8px;align-items:center}.list .cur{border:2px solid var(--good);font-weight:700}
.list span:last-child{font-size:13px;color:var(--mute);white-space:nowrap}
[hidden]{display:none!important}
@media(min-width:820px){main{grid-template-columns:minmax(0,520px) minmax(0,1fr)}.bsec{position:sticky;top:12px;align-self:start}nav{grid-column:1/-1}}
@media(max-width:819px){.bsec{position:sticky;top:0;z-index:5;background:var(--bg);margin:0 -16px;padding:8px 16px;box-shadow:0 6px 10px -8px rgba(0,0,0,.4)}.bwrap{width:min(100%,46vh);margin:0 auto}.ctrl{max-width:max(46vh,300px);margin:8px auto 0}}
%%PIECES%%
</style></head><body>
<header><h1>%%TITLE%%</h1><p>次の計画を 3 つから選んでから、続きを 1 手ずつ見ます。</p></header>
<main>
<section class="bsec"><div class="bwrap"><div class="board" id="board"></div><svg id="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg></div>
<div class="ctrl"><button id="back">◀ 戻る</button><button id="fwd">続きを見る ▶</button></div></section>
<section class="info" id="info">
<div><div class="kind" id="kind"></div><h2 id="name"></h2></div>
<div class="note" id="step" aria-live="polite"></div>
<p class="q" id="q"></p><div class="opts" id="opts"></div>
<div class="note" id="idea"></div>
<div class="seq" id="seq"></div>
</section>
<nav><h3>ロンドン（白番）</h3><div class="list" id="london"></div><h3>カロカン（黒番）</h3><div class="list" id="caro"></div></nav>
</main>
<script>
{
const D=%%DATA%%,$=i=>document.getElementById(i),COL=['#2456a6','#a34a00','#7a3a9a'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let S={done:{}};try{S=Object.assign(S,JSON.parse(localStorage.getItem('chess-plans')||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem('chess-plans',JSON.stringify(S))}catch(e){}};
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
let L=0,i=0,pick=null; // i: 0=問題の局面、正=続き、負=問題より前の手順
const ls=()=>D[L],flip=()=>ls().side==='black';
const at=()=>i>0?ls().line[i-1]:ls().setup[ls().setup.length-1+i];
function xy(s){let f=s.charCodeAt(0)-97,r=+s[1]-1;if(flip()){f=7-f;r=7-r}return[f+.5,7.5-r]}
function arrow(u,c){const a=xy(u.slice(0,2)),b=xy(u.slice(2,4)),dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy),x=dx/n,y=dy/n,ex=b[0]-x*.42,ey=b[1]-y*.42;
 return`<line x1="${a[0]}" y1="${a[1]}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width=".16" stroke-linecap="round" opacity=".85"/><polygon points="${b[0]},${b[1]} ${ex-y*.25},${ey+x*.25} ${ex+y*.25},${ey-x*.25}" fill="${c}" opacity=".9"/>`}
function dot(u,c,t){const b=xy(u.slice(2,4));return`<circle cx="${b[0]}" cy="${b[1]}" r=".27" fill="${c}"/><text x="${b[0]}" y="${b[1]+.12}" text-anchor="middle" font-size=".34" font-weight="700" fill="#fff">${t}</text>`}
function board(){const m=at(),p={},o=ls();(m?m.fen:START).split('/').forEach((w,k)=>{let f=0;for(const c of w){if(c>'0'&&c<'9')f+=+c;else p['abcdefgh'[f++]+(8-k)]=(c<'a'?'w':'b')+c.toLowerCase()}});
 const src=i>0?m:i===0&&pick!==null?o:{},mk=new Set(src.marks||[]);let h='';
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){const f=flip()?7-x:x,r=flip()?y:7-y,s='abcdefgh'[f]+(r+1);
  h+=`<div class="sq ${(f+r)%2?'l':'d'}${m&&(m.uci.slice(0,2)===s||m.uci.slice(2,4)===s)?' last':''}${mk.has(s)?' mark':''}">${p[s]?`<div class="pc ${p[s]}"></div>`:''}${y===7?`<span class="co f">${'abcdefgh'[f]}</span>`:''}${x===0?`<span class="co r">${r+1}</span>`:''}</div>`}
 $('board').innerHTML=h;
 $('arrows').innerHTML=i===0&&pick===null?o.order.map((k,n)=>arrow(o.options[k].uci,COL[n])+'|'+dot(o.options[k].uci,COL[n],'ABC'[n])).map(x=>x.split('|')).reduce((r,x)=>[r[0]+x[0],r[1]+x[1]],['','']).join(''):(src.arrows||[]).map(u=>arrow(u,'#15701f')).join('')}
const num=m=>m.no+(m.w?'.':'...')+m.san;
const V={best:'おすすめ',ok:'指せる手',bad:'良くない'};
function show(){const o=ls(),m=at(),q=i===0,end=i===o.line.length;
 $('kind').textContent=(flip()?'カロカン・黒番':'ロンドン・白番')+'・'+o.kind;$('name').textContent=pick===null?'次の計画は？':o.name;
 $('step').hidden=q;if(!q){$('step').innerHTML=`<div><b class="mv">${esc(m?num(m):'開始局面')}</b></div>`+(i<0?'<p>問題の局面までの手順です。</p>':m.note?`<p>${esc(m.note)}</p>`:'')+(end?`<p class="rem">${esc(o.remember)}</p>`+(o.own?`<p class="own">自分の対局では: ${esc(o.own)}${o.ownUrl?` <a href="${esc(o.ownUrl)}">対局を見る</a>`:''}</p>`:''):'')}
 $('q').hidden=$('opts').hidden=!q;$('q').textContent=o.question;
 $('opts').innerHTML=o.order.map((k,n)=>{const a=o.options[k];return`<button data-k="${k}" ${pick!==null?'disabled':''} class="${pick!==null?a.grade:''}"><i style="background:${COL[n]}">${'ABC'[n]}</i><span><b>${esc(a.san)}</b>　${esc(a.text)}${pick!==null?`<small><span class="v">${V[a.grade]}${pick===k?'（選んだ手）':''}</span>　${esc(a.why)}</small>`:''}</span></button>`}).join('');
 $('idea').hidden=!(q&&pick!==null);$('idea').innerHTML=`<p>${esc(o.idea)}</p>`;
 $('seq').hidden=pick===null;$('seq').innerHTML=o.line.map((x,k)=>`<span class="${k===i-1?'now':''}">${esc(x.w||k===0?num(x):x.san)}</span>`).join(' ');
 $('fwd').disabled=q&&pick===null;$('fwd').textContent=q&&pick===null?'先に 1 つ選ぶ':end?'次の場面 ▶':'続きを見る ▶';
 $('back').disabled=i===-o.setup.length;
 for(const g of['london','caro'])$(g).innerHTML=D.map((x,k)=>x.group===g?`<button data-l="${k}" class="${k===L?'cur':''}"><span>${esc(S.done[x.id]?x.name:x.teaser)}</span><span>${S.done[x.id]?(S.done[x.id]==='best'?'正解':'見た'):x.kind}</span></button>`:'').join('');
 board()}
function open(k){L=(k+D.length)%D.length;i=0;pick=null;S.at=ls().id;save();show()}
D.forEach((o,n)=>{o.order=[[1,0,2],[0,2,1],[2,1,0]][n%3]});
$('opts').onclick=e=>{const b=e.target.closest('button');if(!b||pick!==null)return;pick=+b.dataset.k;const g=ls().options[pick].grade;if(S.done[ls().id]!=='best')S.done[ls().id]=g;save();show()};
function fwd(){if($('fwd').disabled)return;if(i===ls().line.length){open(L+1);scrollTo({top:0})}else{i++;show()}}
function back(){if(i>-ls().setup.length){i--;show()}}
$('fwd').onclick=fwd;$('back').onclick=back;
addEventListener('keydown',e=>{if(e.key==='ArrowRight')fwd();if(e.key==='ArrowLeft')back()});
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b){open(+b.dataset.l);scrollTo({top:0})}};
open(Math.max(0,D.findIndex(x=>x.id===S.at)));
}
</script></body></html>
"""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("json")
    ap.add_argument("-o", "--out")
    ap.add_argument("--check", action="store_true", help="ページは作らず、Stockfish の評価を出す")
    ap.add_argument("--depth", type=int, default=20)
    a = ap.parse_args()
    spec = json.loads(Path(a.json).read_text(encoding="utf-8"))
    if a.check:
        check(spec, a.depth)
        return
    out = Path(a.out) if a.out else Path(a.json).with_suffix(".html")
    out.write_text(render(spec), encoding="utf-8")
    print(f"保存: {out}")


if __name__ == "__main__":
    main()
