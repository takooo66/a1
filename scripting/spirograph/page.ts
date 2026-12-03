// スピログラフの HTML（Canvas）
// 注意: この文字列はテンプレートリテラルなので、中の JS ではバッククォートと「ドル記号＋波かっこ」を使わない

export const HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; touch-action: none; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; }
  #label {
    position: fixed; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 18px);
    text-align: center; color: rgba(255,255,255,0.35);
    font: 11px/1.4 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.12em;
    pointer-events: none; transition: opacity 1.2s;
  }
  #hint {
    position: fixed; left: 0; right: 0; top: calc(env(safe-area-inset-top) + 18px);
    text-align: center; color: rgba(255,255,255,0.25);
    font: 10px/1.4 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.12em;
    pointer-events: none; transition: opacity 2s;
  }
</style>
</head>
<body>
<canvas id="c"></canvas>
<div id="label"></div>
<div id="hint">tap: next ・ hold: show gears</div>
<script>
(function () {
  var canvas = document.getElementById("c");
  var ctx = canvas.getContext("2d");
  var ink = document.createElement("canvas"); // 線を貯めていく画用紙
  var inkCtx = ink.getContext("2d");
  var label = document.getElementById("label");
  var hint = document.getElementById("hint");

  var W = 0, H = 0, DPR = 1, SCALE = 1;

  function gcd(a, b) { while (b) { var t = b; b = a % b; a = t; } return a; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  // ---- 模様のパラメータ ----
  // 固定円の半径 R、転がる円の半径 r、ペンの位置 d
  // inside=true は内側を転がる（ハイポトロコイド）、false は外側（エピトロコイド）
  function newPattern() {
    var R = 120, r, loops, inside;
    for (var i = 0; i < 200; i++) {
      r = randInt(18, 105);
      loops = R / gcd(R, r);           // 何周で閉じるか（花びらの数）
      if (r !== R && loops >= 5 && loops <= 36) break;
    }
    inside = Math.random() < 0.75;
    var d = r * rand(0.45, 1.25);
    var periodTurns = r / gcd(R, r);   // 閉じるまでに t が 2π の何倍進むか
    return {
      R: R, r: r, d: d, inside: inside,
      tEnd: Math.PI * 2 * periodTurns,
      t: 0,
      seconds: rand(16, 26),           // 描き終わるまでの時間
      spin: rand(0.012, 0.03) * (Math.random() < 0.5 ? -1 : 1), // 全体の回転（rad/秒）
      lineAlpha: rand(0.55, 0.85),
    };
  }

  // 模様の最大半径（画面に収める倍率の計算用）
  // 歯車（固定円・転がる円）も画面に収まるよう、大きい方に合わせる
  function extent(p) {
    var curve = p.inside ? Math.abs(p.R - p.r) + p.d : p.R + p.r + p.d;
    var gears = p.inside ? Math.max(p.R, Math.abs(p.R - p.r) + p.r) : p.R + 2 * p.r;
    return Math.max(curve, gears);
  }

  function point(p, t) {
    var x, y, k;
    if (p.inside) {
      k = (p.R - p.r) / p.r;
      x = (p.R - p.r) * Math.cos(t) + p.d * Math.cos(k * t);
      y = (p.R - p.r) * Math.sin(t) - p.d * Math.sin(k * t);
    } else {
      k = (p.R + p.r) / p.r;
      x = (p.R + p.r) * Math.cos(t) - p.d * Math.cos(k * t);
      y = (p.R + p.r) * Math.sin(t) - p.d * Math.sin(k * t);
    }
    return { x: x, y: y };
  }

  // 転がる円の中心
  function rollingCenter(p, t) {
    var c = p.inside ? p.R - p.r : p.R + p.r;
    return { x: c * Math.cos(t), y: c * Math.sin(t) };
  }

  // ---- 状態 ----
  var cur = null;        // 描いている模様
  var phase = "draw";    // draw → hold → fade
  var phaseTime = 0;
  var angle = 0;
  var inkAlpha = 1;
  var showGears = false;
  var last = null;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    var size = Math.ceil(Math.min(W, H) * DPR);
    ink.width = size; ink.height = size;
    if (cur) restart(cur); // 画用紙が消えるので今の模様を最初から描き直す
  }

  function restart(p) {
    cur = p;
    cur.t = 0;
    SCALE = (Math.min(W, H) * 0.46) / extent(cur);
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, ink.width, ink.height);
    phase = "draw"; phaseTime = 0; inkAlpha = 1;
    label.style.opacity = "0";
    setTimeout(function () {
      label.textContent =
        (cur.inside ? "HYPO" : "EPI") + "  R " + cur.R + " · r " + cur.r + " · d " + cur.d.toFixed(1);
      label.style.opacity = "1";
    }, 600);
  }

  // 画用紙の座標（中心原点、模様の単位）→ ピクセル
  function inkXY(pt) {
    return { x: ink.width / 2 + pt.x * SCALE * DPR, y: ink.height / 2 + pt.y * SCALE * DPR };
  }

  // t0 → t1 の区間を細かく区切って線を引く
  function drawSegment(p, t0, t1) {
    var steps = Math.max(2, Math.ceil((t1 - t0) / 0.004));
    inkCtx.strokeStyle = "rgba(255,255,255," + p.lineAlpha + ")";
    inkCtx.lineWidth = 0.7 * DPR;
    inkCtx.lineCap = "round";
    inkCtx.lineJoin = "round";
    inkCtx.beginPath();
    var a = inkXY(point(p, t0));
    inkCtx.moveTo(a.x, a.y);
    for (var i = 1; i <= steps; i++) {
      var b = inkXY(point(p, t0 + ((t1 - t0) * i) / steps));
      inkCtx.lineTo(b.x, b.y);
    }
    inkCtx.stroke();
  }

  function frame(now) {
    if (last === null) last = now;
    var dt = Math.min(0.05, (now - last) / 1000); // タブ復帰時の大ジャンプを防ぐ
    last = now;
    phaseTime += dt;
    angle += cur.spin * dt;

    if (phase === "draw") {
      var t0 = cur.t;
      cur.t = Math.min(cur.tEnd, cur.t + (cur.tEnd / cur.seconds) * dt);
      drawSegment(cur, t0, cur.t);
      if (cur.t >= cur.tEnd) { phase = "hold"; phaseTime = 0; }
    } else if (phase === "hold") {
      if (phaseTime > 6) { phase = "fade"; phaseTime = 0; }
    } else if (phase === "fade") {
      inkAlpha = Math.max(0, 1 - phaseTime / 2.5);
      if (inkAlpha <= 0) restart(newPattern());
    }

    render();
    requestAnimationFrame(frame);
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 中心へ移動して全体を回転
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle);

    // 描いた線
    ctx.globalAlpha = inkAlpha;
    ctx.drawImage(ink, -ink.width / 2, -ink.height / 2);
    ctx.globalAlpha = 1;

    if (phase !== "draw") return;

    var s = SCALE * DPR;
    var pen = point(cur, cur.t);
    var c = rollingCenter(cur, cur.t);

    // 歯車（押している間だけはっきり、普段はうっすら）
    var gearAlpha = showGears ? 0.35 : 0.07;
    ctx.lineWidth = 1 * DPR;
    ctx.strokeStyle = "rgba(255,255,255," + gearAlpha + ")";
    ctx.beginPath(); ctx.arc(0, 0, cur.R * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(c.x * s, c.y * s, cur.r * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c.x * s, c.y * s); ctx.lineTo(pen.x * s, pen.y * s); ctx.stroke();

    // ペン先の光
    var g = ctx.createRadialGradient(pen.x * s, pen.y * s, 0, pen.x * s, pen.y * s, 10 * DPR);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(pen.x * s, pen.y * s, 10 * DPR, 0, Math.PI * 2); ctx.fill();
  }

  // ---- 操作 ----
  var pressTimer = null, longPressed = false;
  canvas.addEventListener("pointerdown", function () {
    longPressed = false;
    pressTimer = setTimeout(function () { longPressed = true; showGears = true; }, 350);
  });
  function release() {
    clearTimeout(pressTimer);
    if (!longPressed) {
      // タップ: 次の模様へ（描いている途中でもフェードして切り替え）
      if (phase !== "fade") { phase = "fade"; phaseTime = 0; }
    }
    showGears = false;
    hint.style.opacity = "0";
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", function () { clearTimeout(pressTimer); showGears = false; });
  setTimeout(function () { hint.style.opacity = "0"; }, 5000);

  window.addEventListener("resize", resize);
  resize();
  restart(newPattern());
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`
