// 自動生成: live-wallpaper/pattern.html から node live-wallpaper/build.cjs で作る（直接編集しない）
export const HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#fff">
<canvas id="c" style="width:100%;display:block"></canvas>
<script>window.__RENDERING__ = true;</script>
<script>
// パステルの幾何学模様が「組み上がって止まる」アニメーション
// setup(seed, W, H) で模様を決め、drawFrame(t) で t 秒時点のコマを描く
(function () {
  var C = {
    coral: "#f88b77",
    sage: "#a3cec1",
    slate: "#6b8591",
    beige: "#f1e4d4",
    ice: "#f3f8fb",
    white: "#ffffff",
    mint: "#c0e0dc"
  };
  var BG_COLORS = ["coral", "sage", "slate", "beige", "ice", "white", "mint"];
  // 背景の出やすさ（白系は少なめ）
  var BG_WEIGHTS = { coral: 1, sage: 1.2, slate: 1.1, beige: 1.2, ice: 0.7, white: 0.5, mint: 1 };
  // 見分けにくい色どうし
  var SIMILAR = { ice: "white", white: "ice", sage: "mint", mint: "sage" };

  var canvas = document.getElementById("c");
  var ctx = canvas.getContext("2d");
  var W, H, S, COLS, ROWS, tiles = [];
  var rnd;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
  function expand(not) {
    var out = not.slice();
    for (var i = 0; i < not.length; i++) if (SIMILAR[not[i]]) out.push(SIMILAR[not[i]]);
    return out;
  }
  // not に入っている色（と、それに似た色）以外から選ぶ
  function other(not) {
    var ng = expand(not), c;
    do { c = pick(BG_COLORS); } while (ng.indexOf(c) >= 0);
    return c;
  }
  function pickBg(not) {
    var ng = expand(not), total = 0, i, list = [];
    for (i = 0; i < BG_COLORS.length; i++) if (ng.indexOf(BG_COLORS[i]) < 0) { list.push(BG_COLORS[i]); total += BG_WEIGHTS[BG_COLORS[i]]; }
    var x = rnd() * total;
    for (i = 0; i < list.length; i++) { x -= BG_WEIGHTS[list[i]]; if (x <= 0) return list[i]; }
    return list[0];
  }

  // ---- イージング ----
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function outCubic(x) { x = clamp(x); return 1 - Math.pow(1 - x, 3); }
  function outBack(x) { x = clamp(x); var c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function inOut(x) { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  // ---- 図形（タイル内の座標 x, y, 一辺 s、進み具合 p は 0→1） ----
  var CORNER = [[0, 0], [1, 0], [1, 1], [0, 1]];          // 左上・右上・右下・左下
  var START = [0, 0.5, 1, 1.5];                            // 各角から内側へ伸びる扇の開始角（×π）

  // 角を中心にした 1/4 円。扇が 0°→90° に開く
  function quarter(x, y, s, corner, color, p) {
    if (p <= 0) return;
    var cx = x + CORNER[corner][0] * s, cy = y + CORNER[corner][1] * s;
    var a0 = START[corner] * Math.PI;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip();
    ctx.fillStyle = C[color];
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, s, a0, a0 + (Math.PI / 2) * inOut(p));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 円（ふくらんで出る）
  function disc(cx, cy, r, color, p) {
    if (p <= 0) return;
    ctx.fillStyle = C[color];
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, r * outBack(p)), 0, Math.PI * 2); ctx.fill();
  }

  // 辺を中心にした半円（回転しながら出る）
  function half(x, y, s, edge, color, p) {
    if (p <= 0) return;
    var mids = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
    var cx = x + mids[edge][0] * s, cy = y + mids[edge][1] * s;
    var a0 = [0, 0.5, 1, 1.5][edge] * Math.PI;
    var spin = (1 - outCubic(p)) * Math.PI;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip();
    ctx.fillStyle = C[color];
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, s / 2, a0 - spin, a0 + Math.PI - spin);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 三角（すべり込む）
  function tri(pts, color, dx, dy, p) {
    if (p <= 0) return;
    var k = 1 - outCubic(p);
    ctx.fillStyle = C[color];
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var X = pts[i][0] + dx * k, Y = pts[i][1] + dy * k;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    ctx.closePath(); ctx.fill();
  }

  // 長方形（角から広がる）
  function block(x, y, w, h, anchor, color, p) {
    if (p <= 0) return;
    var e = outCubic(p), ww = w * e, hh = h * e;
    var ax = CORNER[anchor][0], ay = CORNER[anchor][1];
    ctx.fillStyle = C[color];
    ctx.fillRect(x + (w - ww) * ax, y + (h - hh) * ay, ww, hh);
  }

  // ---- タイルの種類 ----
  var KINDS = ["quarter", "quarter", "ring", "target", "triangles", "quad", "quad", "half", "blocks", "bigQuarter"];

  function makeTile(c, r, neighbors) {
    var kind = pick(KINDS);
    var not = neighbors.slice();
    if (kind === "ring") not.push("white"); // 白い輪が背景に溶けないように
    var bg = pickBg(not);
    var t = { c: c, r: r, kind: kind, bg: bg, delay: 0.05 + rnd() * 0.75 + r * 0.04 };
    t.corner = Math.floor(rnd() * 4);
    t.a = other([bg]);
    t.b = other([bg, t.a]);
    t.dir = rnd() < 0.5 ? 1 : -1;
    if (kind === "quad") {
      // 2×2 の小さなマス。それぞれに 1/4 円
      t.subs = [];
      for (var i = 0; i < 4; i++) {
        var sbg = pick(BG_COLORS);
        t.subs.push({ bg: sbg, corner: Math.floor(rnd() * 4), color: other([sbg]), delay: rnd() * 0.25 });
      }
    }
    if (kind === "blocks") {
      t.quadrant = Math.floor(rnd() * 4);
    }
    return t;
  }

  function drawTile(t, time) {
    var x = t.c * S, y = t.r * S, s = S;
    var p = (time - t.delay) / 1.0; // 1 枚あたり 1 秒で組み上がる
    ctx.fillStyle = C[t.bg];
    ctx.fillRect(x, y, s + 1, s + 1);
    switch (t.kind) {
      case "quarter":
        quarter(x, y, s, t.corner, t.a, p);
        break;
      case "bigQuarter":
        // 反対の角どうしに 2 つの 1/4 円
        quarter(x, y, s, t.corner, t.a, p);
        quarter(x, y, s, (t.corner + 2) % 4, t.b, p - 0.25);
        break;
      case "ring":
        disc(x + s / 2, y + s / 2, s / 2, "white", p);
        disc(x + s / 2, y + s / 2, s / 4, t.b === "white" ? "beige" : t.b, p - 0.2);
        break;
      case "target":
        disc(x + s / 2, y + s / 2, s / 2, t.a, p);
        disc(x + s / 2, y + s / 2, s / 4, t.b, p - 0.25);
        break;
      case "triangles": {
        var up = t.dir > 0;
        var big = up
          ? [[x, y + s * 0.75], [x + s, y + s * 0.75], [x + s / 2, y + s * 0.25]]
          : [[x, y + s * 0.25], [x + s, y + s * 0.25], [x + s / 2, y + s * 0.75]];
        var top = up
          ? [[x + s * 0.25, y + s * 0.25], [x + s * 0.75, y + s * 0.25], [x + s / 2, y]]
          : [[x + s * 0.25, y], [x + s * 0.75, y], [x + s / 2, y + s * 0.25]];
        var bot = up
          ? [[x + s * 0.25, y + s], [x + s * 0.75, y + s], [x + s / 2, y + s * 0.75]]
          : [[x + s * 0.25, y + s * 0.75], [x + s * 0.75, y + s * 0.75], [x + s / 2, y + s]];
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip();
        tri(big, t.a, 0, s * t.dir, p);
        tri(top, t.b, 0, -s * 0.5, p - 0.2);
        tri(bot, t.b, 0, s * 0.5, p - 0.3);
        ctx.restore();
        break;
      }
      case "quad":
        for (var i = 0; i < 4; i++) {
          var sb = t.subs[i], sx = x + (i % 2) * s / 2, sy = y + Math.floor(i / 2) * s / 2;
          ctx.fillStyle = C[sb.bg]; ctx.fillRect(sx, sy, s / 2 + 1, s / 2 + 1);
          quarter(sx, sy, s / 2, sb.corner, sb.color, p - sb.delay);
        }
        break;
      case "half":
        half(x, y, s, t.corner, t.a, p);
        half(x, y, s, (t.corner + 2) % 4, t.b, p - 0.2);
        break;
      case "blocks": {
        var qx = x + (t.quadrant % 2) * s / 2, qy = y + Math.floor(t.quadrant / 2) * s / 2;
        block(x, y, s, s / 2, t.quadrant < 2 ? 0 : 3, t.a, p);
        block(qx, qy, s / 2, s / 2, t.quadrant, t.b, p - 0.3);
        break;
      }
    }
  }

  window.setup = function (seed, w, h) {
    W = w; H = h;
    canvas.width = W; canvas.height = H;
    rnd = mulberry32(seed);
    COLS = 3;
    S = W / COLS;
    ROWS = Math.ceil(H / S);
    tiles = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        // 左と上のタイルと同じ背景色にならないようにする
        var nb = [];
        if (c > 0) nb.push(tiles[tiles.length - 1].bg);
        if (r > 0) nb.push(tiles[tiles.length - COLS].bg);
        tiles.push(makeTile(c, r, nb));
      }
    }
  };

  // skipExport が true なら画像データを返さない（録画中は毎コマ書き出すと重いため）
  window.drawFrame = function (time, skipExport) {
    ctx.fillStyle = C.ice;
    ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < tiles.length; i++) drawTile(tiles[i], time);
    return skipExport ? null : canvas.toDataURL("image/png");
  };

  // ---- Web ビューの中で動画にする（MediaRecorder で canvas を録画） ----
  // 結果は window.__recResult に入る（呼ぶ側は少しずつ様子を見に来る）
  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1]); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  window.features = function () {
    var mr = typeof MediaRecorder !== "undefined";
    return JSON.stringify({
      MediaRecorder: mr,
      captureStream: !!(HTMLCanvasElement.prototype.captureStream),
      mp4: mr && MediaRecorder.isTypeSupported("video/mp4"),
      mp4avc: mr && MediaRecorder.isTypeSupported("video/mp4;codecs=avc1"),
      webm: mr && MediaRecorder.isTypeSupported("video/webm"),
      VideoEncoder: typeof VideoEncoder !== "undefined",
      userAgent: navigator.userAgent
    });
  };

  window.startRecording = function (seed, w, h, seconds, fps) {
    window.__recResult = null;
    try {
      if (typeof MediaRecorder === "undefined") throw new Error("MediaRecorder がありません");
      if (!HTMLCanvasElement.prototype.captureStream) throw new Error("captureStream がありません");
      setup(seed, w, h);
      drawFrame(0, true);
      var stream = canvas.captureStream(fps);
      var types = ["video/mp4;codecs=avc1", "video/mp4", "video/webm"];
      var mime = "";
      for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; }
      var rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 16000000 } : {});
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: rec.mimeType || mime });
        drawFrame(seconds, true);
        var still = canvas.toDataURL("image/png").split(",")[1];
        blobToBase64(blob).then(function (b64) {
          window.__recResult = JSON.stringify({ ok: true, mime: blob.type, size: blob.size, video: b64, still: still });
        });
      };
      rec.start();
      var t0 = performance.now();
      (function tick() {
        var t = (performance.now() - t0) / 1000;
        drawFrame(Math.min(t, seconds), true);
        if (t < seconds) setTimeout(tick, 1000 / fps);
        else setTimeout(function () { rec.stop(); }, 100);
      })();
      return "started";
    } catch (e) {
      window.__recResult = JSON.stringify({ ok: false, error: String(e && e.message || e) });
      return "error";
    }
  };

  // ブラウザで直接開いたときはループ再生
  if (!window.__RENDERING__) {
    setup(Math.floor(Math.random() * 1e9), 390 * 2, 844 * 2);
    var t0 = performance.now();
    (function loop(now) {
      var t = ((now - t0) / 1000) % 4;
      drawFrame(t);
      requestAnimationFrame(loop);
    })(t0);
  }
})();
</script>
</body>
</html>
`
