// 時刻で変わる幾何学模様の壁紙を作る HTML（Canvas）
// window.renderWallpaper(seed, hour, width, height) が PNG の data URL を返す
// 注意: テンプレートリテラルなので、中の JS ではバッククォートと「ドル記号＋波かっこ」を使わない

export const HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#000">
<canvas id="c" style="width:100%;display:block"></canvas>
<script>
(function () {
  // ---- 時間帯ごとのテーマ ----
  // weights: 図形の出やすさの倍率（stars: 星、fills: 塗りつぶし、empty: 何もないマス）
  var THEMES = [
    { name: "midnight", from: 0,  to: 5,  outer: "#000000", panel: "#0d0f14", ink: "#9aa3b5", stars: 2.2, fills: 0.35, empty: 1.5 },
    { name: "dawn",     from: 5,  to: 10, outer: "#e6ddcd", panel: "#f2ebdf", ink: "#b08a57", stars: 0.8, fills: 0.9,  empty: 1.1 },
    { name: "day",      from: 10, to: 16, outer: "#050505", panel: "#1c1c1c", ink: "#bf9f74", stars: 1.0, fills: 1.0,  empty: 1.0 },
    { name: "dusk",     from: 16, to: 19, outer: "#0a0812", panel: "#1d1a2b", ink: "#d08c5a", stars: 1.0, fills: 1.2,  empty: 0.9 },
    { name: "night",    from: 19, to: 24, outer: "#000000", panel: "#121212", ink: "#d4b98c", stars: 2.5, fills: 0.6,  empty: 1.2 }
  ];

  function themeFor(hour) {
    for (var i = 0; i < THEMES.length; i++) if (hour >= THEMES[i].from && hour < THEMES[i].to) return THEMES[i];
    return THEMES[2];
  }

  // 同じ seed なら必ず同じ模様になる乱数
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var STAR = { star8: 1, star8inv: 1, star8ring: 1, star6: 1, sparkle: 1 };
  var FILL = { fill: 1, disc: 1, quarterFill: 1, pillFill: 1, discInv: 1, triangle: 1 };

  var BASE_1 = [
    ["empty", 16], ["ring", 5], ["disc", 1.5], ["quarter", 4], ["quarterFill", 1.2],
    ["half", 3], ["dot", 2], ["split", 4], ["fill", 1.2], ["triangle", 1],
    ["star8", 1.2], ["star8inv", 0.8], ["star8ring", 0.8], ["star6", 1.2], ["sparkle", 1.2],
    ["twoRings", 1.5], ["discInv", 0.8]
  ];
  var BASE_2H = [["pill", 3], ["pillFill", 1.5], ["fill", 1], ["split", 2], ["empty", 3]];
  var BASE_2V = [["fill", 1.5], ["twoRingsV", 2], ["empty", 3]];

  // 時計まわり用: 塗りと星をなくし、空白を増やす
  function quiet(list) {
    return list.map(function (e) {
      var k = e[0], w = e[1];
      if (STAR[k] || FILL[k] || k === "dot") w = 0;
      if (k === "ring" || k === "twoRings" || k === "twoRingsV") w *= 0.3;
      if (k === "empty") w *= 3;
      return [k, w];
    });
  }

  function weighted(list, th) {
    return list.map(function (e) {
      var k = e[0], w = e[1];
      if (STAR[k]) w *= th.stars;
      if (FILL[k]) w *= th.fills;
      if (k === "empty") w *= th.empty;
      return [k, w];
    });
  }

  window.renderWallpaper = function (seed, hour, PW, PH) {
    var rnd = mulberry32(seed);
    function rand(a, b) { return a + rnd() * (b - a); }
    function pick(list) {
      var total = 0, i;
      for (i = 0; i < list.length; i++) total += list[i][1];
      var x = rnd() * total;
      for (i = 0; i < list.length; i++) { x -= list[i][1]; if (x <= 0) return list[i][0]; }
      return list[0][0];
    }

    var th = themeFor(hour);
    var INK = th.ink, BG = th.panel;
    var S1 = weighted(BASE_1, th), S2H = weighted(BASE_2H, th), S2V = weighted(BASE_2V, th);
    var Q1 = quiet(S1), Q2H = quiet(S2H), Q2V = quiet(S2V);

    var canvas = document.getElementById("c");
    canvas.width = PW; canvas.height = PH;
    var ctx = canvas.getContext("2d");
    var u = PW / 390;            // 1pt ぶんのピクセル（iPhone 14 なら 3）
    var lw = 1 * u;
    // 時計・日付・ロック画面ウィジェットがある範囲（上から 300pt）
    var CLEAR_BOTTOM = 300 * u;

    // 額縁
    var m = Math.round(390 * 0.035 * u);
    var P = { x: m, y: m + 6 * u, w: PW - 2 * m, h: PH - 2 * m - 12 * u, n: 390 * 0.04 * u };
    var S = P.w / 6.4;
    var COLS = Math.ceil(P.w / S) + 1, ROWS = Math.ceil(P.h / S) + 1;
    var OX = P.x + (P.w - COLS * S) / 2, OY = P.y + (P.h - ROWS * S) / 2;

    function panelPath() {
      ctx.beginPath();
      ctx.moveTo(P.x + P.n, P.y);
      ctx.lineTo(P.x + P.w - P.n, P.y);
      ctx.arc(P.x + P.w, P.y, P.n, Math.PI, Math.PI / 2, true);
      ctx.lineTo(P.x + P.w, P.y + P.h - P.n);
      ctx.arc(P.x + P.w, P.y + P.h, P.n, -Math.PI / 2, Math.PI, true);
      ctx.lineTo(P.x + P.n, P.y + P.h);
      ctx.arc(P.x, P.y + P.h, P.n, 0, -Math.PI / 2, true);
      ctx.lineTo(P.x, P.y + P.n);
      ctx.arc(P.x, P.y, P.n, Math.PI / 2, 0, true);
      ctx.closePath();
    }

    function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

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

    function sparklePath(cx, cy, R, ang) {
      ctx.beginPath();
      for (var i = 0; i < 4; i++) {
        var a = ang + (i * Math.PI) / 2 - Math.PI / 2, b = a + Math.PI / 2;
        var px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
        var qx = cx + Math.cos(b) * R, qy = cy + Math.sin(b) * R;
        if (i === 0) ctx.moveTo(px, py);
        ctx.quadraticCurveTo(cx + Math.cos(a + Math.PI / 4) * R * 0.12, cy + Math.sin(a + Math.PI / 4) * R * 0.12, qx, qy);
      }
      ctx.closePath();
    }

    function star6(cx, cy, R, ang) {
      var pts = [], i, a;
      for (i = 0; i < 12; i++) {
        a = ang + (i * Math.PI) / 6 - Math.PI / 2;
        var len = i % 2 === 0 ? R : R * 0.5;
        pts.push([cx + Math.cos(a) * len, cy + Math.sin(a) * len]);
      }
      ctx.fillStyle = INK;
      for (i = 0; i < 12; i += 2) {
        var tip = pts[i], side = pts[(i + 1) % 12];
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tip[0], tip[1]); ctx.lineTo(side[0], side[1]); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.6;
      ctx.beginPath();
      for (i = 0; i < 12; i++) { if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]); else ctx.lineTo(pts[i][0], pts[i][1]); }
      ctx.closePath(); ctx.stroke();
      ctx.lineWidth = lw;
    }

    function drawShape(sh, x, y, w, h) {
      var cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h), R = s / 2, k = sh.kind;
      ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.fillStyle = INK;
      if (k === "empty") return;
      if (k === "fill") { ctx.fillRect(x, y, w, h); return; }
      if (k === "ring") { circle(cx, cy, R); ctx.stroke(); return; }
      if (k === "disc") { circle(cx, cy, R); ctx.fill(); return; }
      if (k === "discInv") { ctx.fillRect(x, y, w, h); ctx.strokeStyle = BG; circle(cx, cy, R); ctx.stroke(); return; }
      if (k === "dot") {
        var qx = sh.rot % 2 === 0 ? x + w * 0.5 : x, qy = sh.rot < 2 ? y : y + h * 0.5;
        circle(qx + w * 0.25, qy + h * 0.25, s * 0.24);
        if (sh.rot === 3) ctx.fill(); else ctx.stroke();
        return;
      }
      if (k === "quarter" || k === "quarterFill") {
        var corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], p = corners[sh.rot];
        var a0 = [0, 0.5, 1, 1.5][sh.rot] * Math.PI;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        ctx.beginPath();
        if (k === "quarterFill") { ctx.moveTo(p[0], p[1]); ctx.arc(p[0], p[1], s, a0, a0 + Math.PI / 2); ctx.closePath(); ctx.fill(); }
        else { ctx.arc(p[0], p[1], s, a0, a0 + Math.PI / 2); ctx.stroke(); }
        ctx.restore();
        return;
      }
      if (k === "half") {
        var mids = [[cx, y], [x + w, cy], [cx, y + h], [x, cy]], mm = mids[sh.rot], b0 = [0, 0.5, 1, 1.5][sh.rot] * Math.PI;
        ctx.beginPath(); ctx.arc(mm[0], mm[1], R, b0, b0 + Math.PI); ctx.stroke();
        return;
      }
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
        ctx.strokeStyle = BG; ctx.beginPath();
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
      if (k === "twoRingsV") { circle(cx, y + h / 4, w / 2); ctx.stroke(); circle(cx, y + (3 * h) / 4, w / 2); ctx.stroke(); return; }
      if (k === "pill" || k === "pillFill") {
        var rad = h / 2;
        ctx.beginPath();
        if (sh.rot % 2 === 0) { ctx.moveTo(x + w, y); ctx.lineTo(x + rad, y); ctx.arc(x + rad, cy, rad, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(x + w, y + h); }
        else { ctx.moveTo(x, y); ctx.lineTo(x + w - rad, y); ctx.arc(x + w - rad, cy, rad, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x, y + h); }
        if (k === "pillFill") { ctx.closePath(); ctx.fill(); } else ctx.stroke();
        return;
      }
      if (k === "star8") { star8Path(cx, cy, R * 0.95, sh.ang); ctx.fill(); return; }
      if (k === "star8inv") { ctx.fillRect(x, y, w, h); ctx.fillStyle = BG; star8Path(cx, cy, R * 0.95, sh.ang); ctx.fill(); return; }
      if (k === "star8ring") { circle(cx, cy, R); ctx.stroke(); star8Path(cx, cy, R * 0.92, sh.ang); ctx.fill(); return; }
      if (k === "sparkle") { sparklePath(cx, cy, R * 0.95, sh.ang); ctx.fill(); return; }
      if (k === "star6") { star6(cx, cy, R * 0.8, sh.ang); return; }
    }

    // ---- 描く ----
    ctx.fillStyle = th.outer;
    ctx.fillRect(0, 0, PW, PH);
    ctx.save();
    panelPath(); ctx.fillStyle = BG; ctx.fill(); ctx.clip();

    var used = [], r, c;
    for (r = 0; r < ROWS; r++) { used.push([]); for (c = 0; c < COLS; c++) used[r].push(false); }
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (used[r][c]) continue;
        var w = 1, h = 1, xr = rnd();
        if (xr < 0.09 && c + 1 < COLS && !used[r][c + 1]) w = 2;
        else if (xr < 0.16 && r + 1 < ROWS) h = 2;
        for (var dr = 0; dr < h; dr++) for (var dc = 0; dc < w; dc++) used[r + dr][c + dc] = true;
        var inClock = OY + r * S < CLEAR_BOTTOM; // マスの上端が時計の範囲にかかるか
        var list = inClock ? (w === 2 ? Q2H : h === 2 ? Q2V : Q1) : (w === 2 ? S2H : h === 2 ? S2V : S1);
        var sh = { kind: pick(list), rot: Math.floor(rnd() * 4), ang: rand(0, Math.PI / 4) };
        var px = OX + c * S, py = OY + r * S, pw = w * S, ph = h * S;
        ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
        drawShape(sh, px, py, pw, ph);
        ctx.restore();
        ctx.globalAlpha = inClock ? 0.5 : 1; // 時計まわりは線も薄く
        ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.strokeRect(px, py, pw, ph);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    ctx.globalAlpha = 0.35; ctx.strokeStyle = INK; ctx.lineWidth = lw;
    panelPath(); ctx.stroke();
    ctx.globalAlpha = 1;

    return canvas.toDataURL("image/png");
  };

  window.wallpaperTheme = function (hour) { return themeFor(hour).name; };
})();
</script>
</body>
</html>`

// 1 時間ごとに変わる seed（例: 2026-12-03 14時 → 2026120314）
export function seedFor(date: Date): number {
  return (
    date.getFullYear() * 1000000 +
    (date.getMonth() + 1) * 10000 +
    date.getDate() * 100 +
    date.getHours()
  )
}

// iPhone 14 の画面（ピクセル）
export const WIDTH = 1170
export const HEIGHT = 2532
