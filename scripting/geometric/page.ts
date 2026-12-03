// 金 × チャコールの幾何学グリッド（Canvas）
// 注意: テンプレートリテラルなので、中の JS ではバッククォートと「ドル記号＋波かっこ」を使わない

export const HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<style>
  html, body { margin: 0; height: 100%; background: #050505; overflow: hidden; touch-action: none; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
(function () {
  var GOLD = "#bf9f74";
  var DARK = "#1c1c1c";
  var OUTER = "#050505";

  var canvas = document.getElementById("c");
  var ctx = canvas.getContext("2d");
  var W, H, DPR, S, COLS, ROWS, OX, OY, PANEL;
  var tiles = [];
  var start = 0, now = 0, nextChange = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i][1];
    var x = Math.random() * total;
    for (i = 0; i < list.length; i++) { x -= list[i][1]; if (x <= 0) return list[i][0]; }
    return list[0][0];
  }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // ---- 図形の種類 ----
  // 1x1 のマス
  var SHAPES_1 = [
    ["empty", 16], ["ring", 5], ["disc", 1.5], ["quarter", 4], ["quarterFill", 1.2],
    ["half", 3], ["dot", 2], ["split", 4], ["fill", 1.2], ["triangle", 1],
    ["star8", 1.2], ["star8inv", 0.8], ["star8ring", 0.8], ["star6", 1.2], ["sparkle", 1.2],
    ["twoRings", 1.5], ["discInv", 0.8]
  ];
  // 横 2 マス
  var SHAPES_2H = [["pill", 3], ["pillFill", 1.5], ["fill", 1], ["split", 2], ["empty", 3]];
  // 縦 2 マス
  var SHAPES_2V = [["fill", 1.5], ["twoRingsV", 2], ["empty", 3]];

  function shapesFor(t) {
    if (t.w === 2) return SHAPES_2H;
    if (t.h === 2) return SHAPES_2V;
    return SHAPES_1;
  }

  function newShape(t) {
    return {
      kind: pick(shapesFor(t)),
      rot: Math.floor(Math.random() * 4),   // 円弧などの向き
      spin: rand(0.06, 0.18) * (Math.random() < 0.5 ? -1 : 1), // 星の回転（rad/秒）
      phase: Math.random() * Math.PI * 2
    };
  }

  // ---- レイアウト ----
  function layout() {
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    var m = Math.round(Math.min(W, H) * 0.035);
    PANEL = { x: m, y: m + 6, w: W - 2 * m, h: H - 2 * m - 12, notch: Math.min(W, H) * 0.04 };
    // 横に 6.4 マスぶん → 両端は半端なマスになって、はみ出した感じが出る
    S = PANEL.w / 6.4;
    COLS = Math.ceil(PANEL.w / S) + 1;
    ROWS = Math.ceil(PANEL.h / S) + 1;
    OX = PANEL.x + (PANEL.w - COLS * S) / 2;
    OY = PANEL.y + (PANEL.h - ROWS * S) / 2;
  }

  function generate() {
    var used = [], r, c;
    for (r = 0; r < ROWS; r++) { used.push([]); for (c = 0; c < COLS; c++) used[r].push(false); }
    tiles = [];
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (used[r][c]) continue;
        var w = 1, h = 1, x = Math.random();
        if (x < 0.09 && c + 1 < COLS && !used[r][c + 1]) w = 2;
        else if (x < 0.16 && r + 1 < ROWS) h = 2;
        for (var dr = 0; dr < h; dr++) for (var dc = 0; dc < w; dc++) used[r + dr][c + dc] = true;
        var t = { c: c, r: r, w: w, h: h };
        t.cur = newShape(t);
        t.prev = null;
        t.changedAt = start + (c + r) * 0.05; // 斜めに順番に現れる
        t.appear = true;
        tiles.push(t);
      }
    }
    nextChange = start + 2.2;
  }

  // ---- 描画の部品 ----
  function circle(x, y, rad) { ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); }

  // 8 方向の星（長い 4 本＋短い 4 本）
  function star8Path(cx, cy, R, ang) {
    ctx.beginPath();
    for (var i = 0; i < 16; i++) {
      var a = ang + (i * Math.PI) / 8 - Math.PI / 2;
      var len = i % 2 === 1 ? R * 0.2 : (i % 4 === 0 ? R : R * 0.55);
      var px = cx + Math.cos(a) * len, py = cy + Math.sin(a) * len;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // 4 方向のきらめき（辺が内側にへこんだ星）
  function sparklePath(cx, cy, R, ang) {
    ctx.beginPath();
    for (var i = 0; i < 4; i++) {
      var a = ang + (i * Math.PI) / 2 - Math.PI / 2;
      var b = a + Math.PI / 2;
      var px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      var qx = cx + Math.cos(b) * R, qy = cy + Math.sin(b) * R;
      if (i === 0) ctx.moveTo(px, py);
      ctx.quadraticCurveTo(cx + Math.cos(a + Math.PI / 4) * R * 0.12, cy + Math.sin(a + Math.PI / 4) * R * 0.12, qx, qy);
    }
    ctx.closePath();
  }

  // 6 方向の立体的な星（各とがりの半分を塗る）
  function star6(cx, cy, R, ang, lw) {
    var inner = R * 0.5, pts = [], i, a;
    for (i = 0; i < 12; i++) {
      a = ang + (i * Math.PI) / 6 - Math.PI / 2;
      var len = i % 2 === 0 ? R : inner;
      pts.push([cx + Math.cos(a) * len, cy + Math.sin(a) * len]);
    }
    ctx.fillStyle = GOLD;
    for (i = 0; i < 12; i += 2) {
      var tip = pts[i], side = pts[(i + 1) % 12];
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tip[0], tip[1]); ctx.lineTo(side[0], side[1]); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = GOLD; ctx.lineWidth = lw * 1.6;
    ctx.beginPath();
    for (i = 0; i < 12; i++) { if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]); else ctx.lineTo(pts[i][0], pts[i][1]); }
    ctx.closePath(); ctx.stroke();
  }

  // 1 つのマス（またはつながったマス）の中身を描く
  function drawShape(sh, x, y, w, h, lw, time) {
    var cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h), R = s / 2;
    var spinAng = sh.phase + time * sh.spin;
    ctx.lineWidth = lw;
    ctx.strokeStyle = GOLD;
    ctx.fillStyle = GOLD;
    var k = sh.kind;

    if (k === "empty") return;
    if (k === "fill") { ctx.fillRect(x, y, w, h); return; }
    if (k === "ring") { circle(cx, cy, R); ctx.stroke(); return; }
    if (k === "disc") { circle(cx, cy, R); ctx.fill(); return; }
    if (k === "discInv") {
      ctx.fillRect(x, y, w, h); ctx.strokeStyle = DARK; circle(cx, cy, R); ctx.stroke(); return;
    }
    if (k === "dot") {
      var qx = sh.rot % 2 === 0 ? x + w * 0.5 : x, qy = sh.rot < 2 ? y : y + h * 0.5;
      circle(qx + w * 0.25 + (sh.rot % 2 === 0 ? w * 0.0 : 0), qy + h * 0.25, s * 0.24);
      if (sh.rot === 3) ctx.fill(); else ctx.stroke();
      return;
    }
    // 角を中心にした 1/4 円
    if (k === "quarter" || k === "quarterFill") {
      var corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      var p = corners[sh.rot];
      var a0 = [0, 0.5, 1, 1.5][sh.rot] * Math.PI;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.arc(p[0], p[1], s, a0, a0 + Math.PI / 2); ctx.closePath();
      if (k === "quarterFill") ctx.fill();
      else { ctx.beginPath(); ctx.arc(p[0], p[1], s, a0, a0 + Math.PI / 2); ctx.stroke(); }
      ctx.restore();
      return;
    }
    // 辺を中心にした半円
    if (k === "half") {
      var mids = [[cx, y], [x + w, cy], [cx, y + h], [x, cy]];
      var m = mids[sh.rot], b0 = [0, 0.5, 1, 1.5][sh.rot] * Math.PI;
      ctx.beginPath(); ctx.arc(m[0], m[1], R, b0, b0 + Math.PI); ctx.stroke();
      return;
    }
    // 線で区切る
    if (k === "split") {
      ctx.beginPath();
      if (w > h || sh.rot % 2 === 0) { ctx.moveTo(x, cy); ctx.lineTo(x + w, cy); }
      if (w <= h && sh.rot % 2 === 1) { ctx.moveTo(cx, y); ctx.lineTo(cx, y + h); }
      if (sh.rot === 3 && w === h) { ctx.moveTo(x, cy); ctx.lineTo(cx, cy); }
      ctx.stroke();
      return;
    }
    if (k === "triangle") {
      ctx.beginPath();
      if (sh.rot % 2 === 0) { ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y); }
      else { ctx.moveTo(x, y + h); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = DARK; ctx.beginPath();
      if (sh.rot % 2 === 0) { ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); } else { ctx.moveTo(x, y + h); ctx.lineTo(x + w, y); }
      ctx.stroke();
      return;
    }
    if (k === "twoRings") {
      var rr = s / 4;
      if (sh.rot % 2 === 0) { circle(cx, y + rr, rr); ctx.stroke(); circle(cx, y + h - rr, rr); ctx.stroke(); }
      else { circle(x + rr, cy, rr); ctx.stroke(); circle(x + w - rr, cy, rr); ctx.stroke(); }
      return;
    }
    if (k === "twoRingsV") {
      circle(cx, y + h / 4, w / 2); ctx.stroke(); circle(cx, y + (3 * h) / 4, w / 2); ctx.stroke();
      return;
    }
    // 片側が半円の長丸
    if (k === "pill" || k === "pillFill") {
      var rad = h / 2, left = sh.rot % 2 === 0;
      ctx.beginPath();
      if (left) {
        ctx.moveTo(x + w, y); ctx.lineTo(x + rad, y); ctx.arc(x + rad, cy, rad, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(x + w, y + h);
      } else {
        ctx.moveTo(x, y); ctx.lineTo(x + w - rad, y); ctx.arc(x + w - rad, cy, rad, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x, y + h);
      }
      if (k === "pillFill") { ctx.closePath(); ctx.fill(); } else ctx.stroke();
      return;
    }
    if (k === "star8") { star8Path(cx, cy, R * 0.95, spinAng); ctx.fill(); return; }
    if (k === "star8inv") {
      ctx.fillRect(x, y, w, h); ctx.fillStyle = DARK; star8Path(cx, cy, R * 0.95, spinAng); ctx.fill(); return;
    }
    if (k === "star8ring") { circle(cx, cy, R); ctx.stroke(); star8Path(cx, cy, R * 0.92, spinAng); ctx.fill(); return; }
    if (k === "sparkle") { sparklePath(cx, cy, R * 0.95, spinAng); ctx.fill(); return; }
    if (k === "star6") { star6(cx, cy, R * 0.8, spinAng, lw); return; }
  }

  // 角が内側に欠けた額縁の形
  function panelPath(dpr) {
    var x = PANEL.x * dpr, y = PANEL.y * dpr, w = PANEL.w * dpr, h = PANEL.h * dpr, n = PANEL.notch * dpr;
    ctx.beginPath();
    ctx.moveTo(x + n, y);
    ctx.lineTo(x + w - n, y);
    ctx.arc(x + w, y, n, Math.PI, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h - n);
    ctx.arc(x + w, y + h, n, -Math.PI / 2, Math.PI, true);
    ctx.lineTo(x + n, y + h);
    ctx.arc(x, y + h, n, 0, -Math.PI / 2, true);
    ctx.lineTo(x, y + n);
    ctx.arc(x, y, n, Math.PI / 2, 0, true);
    ctx.closePath();
  }

  function render() {
    var d = DPR, lw = 1 * d;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = OUTER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    panelPath(d);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.clip();

    var time = now / 1000;
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var x = (OX + t.c * S) * d, y = (OY + t.r * S) * d, w = t.w * S * d, h = t.h * S * d;
      var p = ease((time - t.changedAt) / 0.9);
      var pad = 0; // 図形はマスいっぱいに描く

      // 古い図形は縮みながら消え、新しい図形はふくらみながら出る
      if (t.prev && p < 1) drawScaled(t.prev, x, y, w, h, lw, time, 1 - p, 1 - 0.2 * p);
      if (p > 0) drawScaled(t.cur, x + pad, y + pad, w - 2 * pad, h - 2 * pad, lw, time, p, 0.8 + 0.2 * p);

      // マスの枠線（最初は順番にフェードイン）
      var g = t.appear ? ease((time - t.changedAt + 0.3) / 0.6) : 1;
      if (g >= 1) t.appear = false;
      ctx.globalAlpha = g;
      ctx.strokeStyle = GOLD; ctx.lineWidth = lw;
      ctx.strokeRect(x, y, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 額縁の線
    ctx.strokeStyle = "rgba(191,159,116,0.35)"; ctx.lineWidth = lw;
    panelPath(d); ctx.stroke();
  }

  function drawScaled(sh, x, y, w, h, lw, time, alpha, scale) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.globalAlpha = alpha;
    var cx = x + w / 2, cy = y + h / 2;
    ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
    drawShape(sh, x, y, w, h, lw / scale, time);
    ctx.restore();
  }

  // 一定間隔でいくつかのマスを別の図形に入れ替える
  function update() {
    var time = now / 1000;
    if (time < nextChange) return;
    nextChange = time + rand(0.5, 1.1);
    var n = Math.random() < 0.3 ? 2 : 1;
    for (var i = 0; i < n; i++) {
      var t = tiles[Math.floor(Math.random() * tiles.length)];
      if (time - t.changedAt < 1) continue;
      var next = newShape(t);
      if (next.kind === t.cur.kind) next = newShape(t);
      t.prev = t.cur; t.cur = next; t.changedAt = time;
    }
  }

  function frame(ts) {
    now = ts;
    update();
    render();
    requestAnimationFrame(frame);
  }

  // タップで全体を組み直す
  canvas.addEventListener("pointerup", function () { start = now / 1000; generate(); });
  window.addEventListener("resize", function () { layout(); start = now / 1000; generate(); });

  layout();
  start = performance.now() / 1000;
  generate();
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`
