#!/usr/bin/env python3
"""オープニングの手順を、盤面をタップして指して覚える練習ページ（1 ファイルの HTML）を作る。

  python3 opening_trainer.py chess-notes/openings/caro-kann.json -o chess-notes/openings/caro-kann.html

JSON の形:
{
 "title": "カロカンの練習", "side": "black",
 "lines": [
  {"id": "classical", "name": "3.Nc3", "moves": "e4 c6 d4 d5 ...",
   "notes": {"c6": "自分の手（side 側）の解説", ...},
   "desc": "（任意）手順の説明。最初に表示",
   "ask": {"Qa5+": "（任意）その手を指す前に出す問いかけ。例: チェック・取る手は？"}}
 ]
}
手順の途中から始める攻めの練習（例: chess-notes/openings/caro-kann-attack.json）では、次も使える（全部任意）:
 全体: "sub" = 見出しの下の説明、"pick" = 手順を選ぶ欄の見出し
 手順ごと: "setup" = 練習を始める局面までの手（SAN）。moves はその続き
           "target": ["d4"] = 狙うマス。金の枠と、当たっている駒の数（黒と白）を毎手表示
           "ok": {"Qb6": ["Nge7"]} = 答えの代わりに指しても良い手。間違い扱いにせず、もう 1 つ探してもらう
moves は SAN を空白区切りで。notes と ask は自分の側の手だけに付く（同じ SAN が相手の手にあっても使わない）。
"""

from __future__ import annotations

import argparse
import html
import json
import re
from pathlib import Path

import chess

HERE = Path(__file__).resolve().parent
NAMES = {"pawn": "p", "knight": "n", "bishop": "b", "rook": "r", "queen": "q", "king": "k"}


def piece_css() -> str:
    css = (HERE.parent / "assets" / "pieces-cburnett.css").read_text(encoding="utf-8")
    return re.sub(r"\.cg-wrap piece\.(\w+)\.(white|black)",
                  lambda m: f".pc.{m.group(2)[0]}{NAMES[m.group(1)]}", css)


def hits(b: chess.Board, targets: list[int]) -> list[dict]:
    """狙うマスごとに、そこへ当たっている黒と白の駒のマス（守りの駒も含む。ピンは考えない）。"""
    return [{"sq": chess.square_name(t),
             "b": [chess.square_name(s) for s in b.attackers(chess.BLACK, t)],
             "w": [chess.square_name(s) for s in b.attackers(chess.WHITE, t)]} for t in targets]


def build(spec: dict) -> dict:
    me = spec.get("side", "black")[0]
    lines = []
    for ln in spec["lines"]:
        b = chess.Board()
        for san in ln.get("setup", "").split():
            b.push_san(san)
        targets = [chess.parse_square(t) for t in ln.get("target", [])]
        begin = hits(b, targets)
        plies = []
        for san in ln["moves"].split():
            mv = b.parse_san(san)
            side = "w" if b.turn == chess.WHITE else "b"
            alt = None
            if b.is_castling(mv):  # キングでなくルークをタップしても OK にする
                rook = {chess.G1: "h1", chess.C1: "a1", chess.G8: "h8", chess.C8: "a8"}[mv.to_square]
                alt = chess.square_name(mv.from_square) + rook
            fen, no = b.board_fen(), b.fullmove_number
            ok = {b.parse_san(s).uci(): s for s in ln.get("ok", {}).get(san, [])} if side == me else {}
            b.push(mv)
            plies.append({"san": san, "uci": mv.uci(), "alt": alt, "side": side, "no": no,
                          "before": fen, "after": b.board_fen(), "ok": ok, "hits": hits(b, targets),
                          "note": ln.get("notes", {}).get(san, "") if side == me else "",
                          "ask": ln.get("ask", {}).get(san, "") if side == me else ""})
        lines.append({"id": ln["id"], "name": ln["name"], "desc": ln.get("desc", ""), "plies": plies,
                      "hits": begin})
    return {"me": me, "lines": lines}


def render(spec: dict) -> str:
    data = json.dumps(build(spec), ensure_ascii=False).replace("</", "<\\/")
    t = html.escape(spec.get("title", "オープニングの練習"))
    sub = html.escape(spec.get("sub", "駒をタップしてから、動かしたいマスをタップ。相手の手は自動で指されます。"))
    pick = html.escape(spec.get("pick", "白の手で選ぶ"))
    return TEMPLATE.replace("%%TITLE%%", t).replace("%%SUB%%", sub).replace("%%PICK%%", pick).replace("%%PIECES%%", piece_css()).replace("%%DATA%%", data)


TEMPLATE = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%%TITLE%%</title>
<meta name="claude:search" content="チェスのオープニングの手順を、盤面の駒をタップして実際に指しながら覚える練習ページ。見て覚えるモードと自分で指すモードがあり、間違えるとヒントの矢印が出る。木目の盤のオープニング・トレーナー。">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#efe6d8,#1c1814);--card:light-dark(#fbf7f0,#29231d);--ink:light-dark(#241c14,#f1e9dd);--mute:light-dark(#76695a,#b3a593);--line:light-dark(#dccfbd,#3d342b);
--lt:#f0d9b5;--dk:#b58863;--best:#15781b;--bad:#d64545;--opp:#3a7bd5;--hl:rgba(155,199,0,.42);--sel:rgba(20,85,30,.5)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Zen Kaku Gothic New","Hiragino Sans",system-ui,sans-serif;overflow-x:clip}
header{max-width:1180px;margin:0 auto;padding:18px 16px 4px}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;margin:0 0 4px}
.sub{color:var(--mute);font-size:14px;margin:0}
main{max-width:1180px;margin:0 auto;padding:8px 16px 40px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){main{grid-template-columns:minmax(0,540px) minmax(0,1fr)}.bsec{position:sticky;top:12px;align-self:start}}
.bwrap{position:relative;aspect-ratio:1;width:100%;border-radius:6px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.25);touch-action:manipulation}
.board{position:absolute;inset:0;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr)}
.sq{position:relative;cursor:pointer}.sq.l{background:var(--lt)}.sq.d{background:var(--dk)}
.sq.last::after,.sq.sel::after,.sq.hint::after,.sq.wrong::after{content:"";position:absolute;inset:0}
.sq.last::after{background:var(--hl)}.sq.sel::after{background:var(--sel)}.sq.hint::after{box-shadow:inset 0 0 0 4px var(--best)}
.sq.tgt::before{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 4px #e0a100;z-index:2;pointer-events:none}
.hits{display:grid;gap:6px;margin:0 0 10px}.hits div{display:flex;flex-wrap:wrap;gap:2px 14px;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:6px}
.hits b{font-size:20px}.hits .up{color:var(--best);font-weight:700}.hits:empty{display:none}
.sq.wrong::after{background:rgba(214,69,69,.55);animation:fade .6s forwards}@keyframes fade{to{opacity:0}}
@media(prefers-reduced-motion:reduce){.sq.wrong::after{animation:none}}
.pc{position:absolute;inset:0;background-size:cover;z-index:1;pointer-events:none}
.co{position:absolute;font-size:11px;font-weight:700;z-index:2;pointer-events:none}
.co.f{right:3px;bottom:1px}.co.r{left:3px;top:1px}.sq.l .co{color:var(--dk)}.sq.d .co{color:var(--lt)}
svg.arrows{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
.ctrl{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}
button{font:inherit;font-size:15px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:44px;cursor:pointer;white-space:nowrap}
button:focus-visible{outline:3px solid var(--opp);outline-offset:2px}
button.on{background:var(--best);color:#fff;border-color:var(--best)}
.panel{display:grid;gap:16px;align-content:start}
.mode{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 18px}
.say{font-size:22px;font-weight:700;line-height:1.3}
.ask{border-left:5px solid #d9a400;background:light-dark(#fff6d6,#3a3016);border-radius:8px;padding:8px 12px;margin:8px 0;font-weight:700}
.say.ok{color:var(--best)}.say.ng{color:var(--bad)}
.card p{margin:6px 0}.mute{color:var(--mute);font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chips button{min-height:40px;padding:0 12px;font-size:14px}
.chips button.cur{border:2px solid var(--best);font-weight:700}
.chips .done{color:var(--best)}
.seq{font-size:15px;line-height:1.9}.seq span{white-space:nowrap;padding:1px 4px;border-radius:4px}.seq .now{background:var(--hl);font-weight:700}.seq .hide{color:var(--mute)}
h2{font-size:15px;margin:0 0 8px;color:var(--mute)}
@media(max-width:899px){main{padding-top:0;gap:14px}.bsec{position:sticky;top:0;z-index:5;background:var(--bg);margin:0 -16px;padding:8px 16px;box-shadow:0 6px 10px -8px rgba(0,0,0,.35)}
.bwrap{width:min(100%,44vh);margin:0 auto}.ctrl button{font-size:14px;padding:0 2px}.ctrl{gap:6px;max-width:max(44vh,300px);margin:8px auto 0}}
%%PIECES%%
</style></head><body>
<header><h1>%%TITLE%%</h1><p class="sub">%%SUB%%</p></header>
<main>
<section class="bsec">
 <div class="bwrap"><div class="board" id="board"></div><svg class="arrows" id="arrows" viewBox="0 0 8 8"></svg></div>
 <div class="ctrl"><button id="back">◀ 戻る</button><button id="hint">ヒント</button><button id="restart">最初から</button><button id="nextLine">次の手順 ▶</button></div>
</section>
<section class="panel">
 <div class="mode"><button id="mLearn">見て覚える</button><button id="mPlay">自分で指す</button></div>
 <div class="card"><div class="hits" id="hits"></div><div id="msg"></div></div>
 <div><h2>手順</h2><div class="card seq" id="seq"></div></div>
 <div><h2>%%PICK%%</h2><div class="chips" id="chips"></div></div>
</section>
</main>
<script>
{
const D=%%DATA%%, ME=D.me, flip=ME==='b';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let store={};try{store=JSON.parse(localStorage.getItem('opening-trainer')||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem('opening-trainer',JSON.stringify(store))}catch(e){}};
let L=0,i=0,mode=store.mode||'learn',sel=null,miss=0,said=null,timer=null,alsoOk=false;
const line=()=>D.lines[L],P=()=>line().plies;
function sqName(f,r){return 'abcdefgh'[f]+(r+1)}
function xy(s){let f=s.charCodeAt(0)-97,r=+s[1]-1;if(flip){f=7-f;r=7-r}return [f+.5,7-r+.5]}
function parse(fen){const b={};fen.split('/').forEach((row,ri)=>{let f=0;for(const c of row){if(/\d/.test(c))f+=+c;else{b[sqName(f,7-ri)]=(c===c.toUpperCase()?'w':'b')+c.toLowerCase();f++}}});return b}
function css(v){return getComputedStyle(document.documentElement).getPropertyValue(v).trim()}
function arrow(u,col){if(!u)return'';const[a,b]=[xy(u.slice(0,2)),xy(u.slice(2,4))];const dx=b[0]-a[0],dy=b[1]-a[1],L2=Math.hypot(dx,dy),ux=dx/L2,uy=dy/L2,h=.42,ex=b[0]-ux*h,ey=b[1]-uy*h;
 return `<line x1="${a[0]}" y1="${a[1]}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width=".18" stroke-linecap="round" opacity=".85"/><polygon points="${b[0]},${b[1]} ${ex-uy*.27},${ey+ux*.27} ${ex+uy*.27},${ey-ux*.27}" fill="${col}" opacity=".85"/>`}
function fenNow(){return i===0?P()[0].before:P()[i-1].after}
function hitsNow(){return (i===0?line().hits:P()[i-1].hits)||[]}
function hits(){const b=parse(fenNow());$('hits').innerHTML=hitsNow().map(h=>{const me=h[ME].length,op=h[ME==='b'?'w':'b'].length,foe=b[h.sq]&&b[h.sq][0]!==ME;
 return `<div><b>${h.sq}</b><span>${ME==='b'?'黒':'白'}の当たり ${me}</span><span>${ME==='b'?'白':'黒'}の当たり ${op}</span>${foe&&me>op?'<span class="up">数で勝っている</span>':''}</div>`}).join('')}
function draw(extra){
 const tg=new Set(hitsNow().map(h=>h.sq));
 const b=parse(fenNow()),last=i>0?P()[i-1].uci:null;let h='';
 for(let row=0;row<8;row++)for(let col=0;col<8;col++){const f=flip?7-col:col,r=flip?row:7-row,s=sqName(f,r),p=b[s];
  const cls=['sq',(f+r)%2?'l':'d'];if(last&&(last.slice(0,2)===s||last.slice(2,4)===s))cls.push('last');if(tg.has(s))cls.push('tgt');if(sel===s)cls.push('sel');if(extra?.hint===s)cls.push('hint');if(extra?.wrong===s)cls.push('wrong');
  h+=`<div class="${cls.join(' ')}" data-s="${s}">${p?`<div class="pc ${p}"></div>`:''}${row===7?`<span class="co f">${'abcdefgh'[f]}</span>`:''}${col===0?`<span class="co r">${r+1}</span>`:''}</div>`}
 $('board').innerHTML=h;
 let a='';const nx=P()[i];
 for(const h of hitsNow())for(const s of h[ME]){const p=xy(s),q=xy(h.sq);a+=`<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="#e0a100" stroke-width=".08" stroke-dasharray=".16 .1" opacity=".95"/>`}
 if(nx&&nx.side===ME&&(mode==='learn'||miss>=2))a+=arrow(nx.uci,css('--best'));
 if(i>0&&P()[i-1].side!==ME)a+=arrow(P()[i-1].uci,css('--opp'));
 $('arrows').innerHTML=a;
}
function seq(){let h='';P().forEach((p,k)=>{const hide=mode==='play'&&k>=i&&p.side===ME;const txt=(p.side==='w'?p.no+'.':(k===0?p.no+'...':''))+(hide?'？':p.san);
 h+=`<span class="${k===i?'now':''} ${hide?'hide':''}">${esc(txt)}</span> `});$('seq').innerHTML=h}
function msg(){const nx=P()[i];let prev=null;for(let k=i-1;k>=Math.max(0,i-2);k--)if(P()[k].side===ME){prev=P()[k];break}let h='';
 if(!P().slice(0,i).some(p=>p.side===ME)&&line().desc)h+=`<p class="mute">${esc(line().desc)}</p>`;
 if(said)h+=`<div class="say ${said.ok?'ok':'ng'}">${esc(said.t)}</div>`;
 if(alsoOk){h+=`<p>形勢はほとんど変わりません。ここで練習したい手は別にあるので、もう 1 つ探してみてください。</p>`;prev=null}
 if(prev&&prev.note)h+=`<p><b>${esc(prev.san)}</b>　${esc(prev.note)}</p>`;
 if(!nx){h+=`<div class="say ok">手順の最後まで来ました</div><p>「最初から」でもう一度、または「次の手順」へ。</p>`}
 else if(nx.side===ME){
  if(nx.ask)h+=`<div class="ask">🔍 ${esc(nx.ask)}</div>`;
  if(mode==='learn')h+=`<p class="mute">次の黒の手は <b>${esc(nx.san)}</b>（緑の矢印）。盤の上でその手を指してください。</p><p>${esc(nx.note)}</p>`;
  else h+=`<p class="mute">黒の番です。何を指しますか？${miss?'（もう一度）':''}</p>`}
 else h+=`<p class="mute">相手が考えています…</p>`;
 $('msg').innerHTML=h}
function chips(){$('chips').innerHTML=D.lines.map((l,k)=>{const n=store['done-'+l.id]||0;return `<button data-k="${k}" class="${k===L?'cur':''}">${esc(l.name)}${n?` <span class="done">✓${n}</span>`:''}</button>`}).join('')}
function show(extra){draw(extra);hits();seq();msg();chips();$('mLearn').classList.toggle('on',mode==='learn');$('mPlay').classList.toggle('on',mode==='play')}
function auto(){clearTimeout(timer);const nx=P()[i];
 if(!nx){if(mode==='play'&&!line().counted){store['done-'+line().id]=(store['done-'+line().id]||0)+1;line().counted=1;save()}show();return}
 if(nx.side!==ME)timer=setTimeout(()=>{i++;show();auto()},i===0?350:650)}
function start(k){clearTimeout(timer);L=(k+D.lines.length)%D.lines.length;i=0;sel=null;miss=0;said=null;line().counted=0;store.line=L;save();show();auto()}
$('board').addEventListener('click',e=>{const sq=e.target.closest('.sq');if(!sq)return;const s=sq.dataset.s,nx=P()[i];if(!nx||nx.side!==ME)return;
 const b=parse(fenNow());
 if(!sel){if(b[s]&&b[s][0]===ME){sel=s;draw()}return}
 if(b[s]&&b[s][0]===ME&&s!==sel&&!(nx.alt&&sel+s===nx.alt)){sel=s;draw();return}
 const u=sel+s;sel=null;
 const promo=nx.uci.length===5&&u===nx.uci.slice(0,4);
 if(u===nx.uci||u===nx.alt||promo){i++;miss=0;said={ok:true,t:mode==='play'?'正解！ '+nx.san:nx.san};show();auto()}
 else if(nx.ok&&nx.ok[u]){said={ok:true,t:nx.ok[u]+' も良い手です'};alsoOk=true;show();alsoOk=false}
 else{miss++;said={ok:false,t:miss>=2?'違います。緑の矢印が正解です':'違います。もう一度'};show({wrong:s,hint:miss>=1?nx.uci.slice(0,2):null})}
});
$('back').onclick=()=>{clearTimeout(timer);let k=i-1;while(k>=0&&P()[k].side!==ME)k--;i=Math.max(k,0);sel=null;miss=0;said=null;show();auto()};
$('hint').onclick=()=>{const nx=P()[i];if(!nx||nx.side!==ME)return;miss=miss>=1?2:1;said={ok:false,t:miss>=2?'緑の矢印が正解です':'動かす駒は緑の枠のマス'};show({hint:nx.uci.slice(0,2)})};
$('restart').onclick=()=>start(L);$('nextLine').onclick=()=>start(L+1);
$('chips').onclick=e=>{const b=e.target.closest('button');if(b){start(+b.dataset.k);scrollTo({top:0})}};
$('mLearn').onclick=()=>{mode='learn';store.mode=mode;save();start(L)};$('mPlay').onclick=()=>{mode='play';store.mode=mode;save();start(L)};
start(Math.min(store.line||0,D.lines.length-1));
}
</script>
</body></html>
"""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("json")
    ap.add_argument("-o", "--out")
    a = ap.parse_args()
    spec = json.loads(Path(a.json).read_text(encoding="utf-8"))
    out = Path(a.out) if a.out else Path(a.json).with_suffix(".html")
    out.write_text(render(spec), encoding="utf-8")
    print(f"保存: {out}")


if __name__ == "__main__":
    main()
