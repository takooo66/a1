// 金の模様のウィジェットを、WebView の canvas に描いて GIF か mp4 にする（Scripting のアプリ内から使う）
// view.tsx と同じ組み立て（置く → 切る → 左右反転 → 回す）を canvas でなぞる。
// 回る速さは時計に合わせた回転（clockHandRotationEffect）と同じ：角度 = 2π × 時刻 / 周期
//
// 呼び方：startCapture(drawingJSON, opts) → "started"。結果は window.__capResult（JSON 文字列）に入る
//   opts.format: "gif" | "mp4" / opts.scale: 何倍で描くか / opts.fps / opts.loops: mp4 で何回くり返すか
//   opts.t0: 始める時刻（秒）
// 1 ループの長さは、玉の流れの周期（輪の周期 T の整数倍で、玉の動きが全部ちょうど 1 周する長さ）
(function () {
  var TAU = Math.PI * 2;
  var HALO = 1.1;

  function pathD(cmds, ox, oy) {
    ox = ox || 0; oy = oy || 0;
    var s = "", cur = null;
    for (var i = 0; i < cmds.length; i++) {
      var c = cmds[i];
      if (c.t === "M") { s += "M" + (c.x + ox) + " " + (c.y + oy); cur = 1; }
      else if (c.t === "L") { s += "L" + (c.x + ox) + " " + (c.y + oy); cur = 1; }
      else if (c.t === "Q") { s += "Q" + (c.cx + ox) + " " + (c.cy + oy) + " " + (c.x + ox) + " " + (c.y + oy); cur = 1; }
      else if (c.t === "A") {
        var sx = c.cx + Math.cos(c.a0) * c.r, sy = c.cy + Math.sin(c.a0) * c.r;
        var ex = c.cx + Math.cos(c.a0 + c.da) * c.r, ey = c.cy + Math.sin(c.a0 + c.da) * c.r;
        s += (cur ? "L" : "M") + (sx + ox) + " " + (sy + oy);
        if (Math.abs(c.da) >= TAU - 1e-9) {
          // まるごと 1 周は、半分ずつ 2 回に分ける（SVG の弧は始点と終点が同じだと描かれない）
          var mx = c.cx - (sx - c.cx), my = c.cy - (sy - c.cy), sw = c.da > 0 ? 1 : 0;
          s += "A" + c.r + " " + c.r + " 0 1 " + sw + " " + (mx + ox) + " " + (my + oy);
          s += "A" + c.r + " " + c.r + " 0 1 " + sw + " " + (sx + ox) + " " + (sy + oy);
        } else {
          s += "A" + c.r + " " + c.r + " 0 " + (Math.abs(c.da) > Math.PI ? 1 : 0) + " " + (c.da > 0 ? 1 : 0) + " " + (ex + ox) + " " + (ey + oy);
        }
        cur = 1;
      } else if (c.t === "Z") { s += "Z"; }
      else if (c.t === "C") { s += "M" + (c.cx - c.r + ox) + " " + (c.cy + oy) + "a" + c.r + " " + c.r + " 0 1 0 " + 2 * c.r + " 0a" + c.r + " " + c.r + " 0 1 0 " + -2 * c.r + " 0Z"; cur = null; }
      else if (c.t === "R") { s += "M" + (c.x + ox) + " " + (c.y + oy) + "h" + c.w + "v" + c.h + "h" + -c.w + "Z"; cur = null; }
    }
    return s;
  }
  // 同じ命令の Path2D は使いまわす
  var cache = new Map();
  function P(cmds) {
    var p = cache.get(cmds);
    if (!p) { p = new Path2D(pathD(cmds)); cache.set(cmds, p); }
    return p;
  }
  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); }

  // ---- ループの長さと、時刻 → 角度 ----
  // 玉の流れの部品（輪の玉・往復する玉・腕をつないだ玉）は、周期を変えずにそのまま回す（受け渡しがずれないように）。
  // ループの長さ L は、それらがちょうど整数回まわる、輪の周期 T の倍数（6 倍まで）。
  // ほかの回る図形（星など）は、L のあいだにちょうど整数回まわるよう、速さを少しだけ変える（つなぎ目で飛ばないように）
  function loopLength(d) {
    var ps = [];
    d.stars.forEach(function (st) {
      if (st.rider) ps.push(st.rider.period);
      if (st.shuttle) ps.push(st.shuttle.period);
      if (st.epi) st.epi.arms.forEach(function (a) { if (a.rate) ps.push(st.epi.period / Math.abs(a.rate)); });
    });
    if (!ps.length) return 12;
    var T = Math.min.apply(null, ps);
    var whole = function (x) { return Math.abs(x - Math.round(x)) < 1e-6; };
    for (var m = 1; m <= 6; m++) {
      var L = T * m;
      if (ps.every(function (p) { return whole(L / p); })) return L;
    }
    return T;
  }

  function makeClock(L, t0) {
    var whole = function (x) { return Math.abs(x - Math.round(x)) < 1e-6; };
    // 周期 period の回転が、ループの中の時刻 tau（0〜L）で何周目か（小数）
    return function (period, tau) {
      if (!period) return 0;
      var k = L / period;
      if (whole(k)) return (t0 + tau) / period;
      var kr = Math.round(k);
      if (kr === 0) return t0 / period; // ループより十分おそい回転（時計の針など）は、今の位置で止める
      return t0 / period + (kr * tau) / L;
    };
  }

  // ---- 1 コマを描く ----
  function drawFrame(ctx, d, scale, turns, tau) {
    var th = d.theme, W = d.width, H = d.height;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = th.outer;
    ctx.fillRect(0, 0, W, H);
    var panel = P(d.panel);
    ctx.fillStyle = th.panel;
    ctx.fill(panel);
    ctx.save();
    ctx.clip(panel);
    ctx.lineCap = "butt"; ctx.lineJoin = "miter";
    if (d.fills.length) { ctx.fillStyle = th.ink; ctx.fill(P(d.fills)); }
    ctx.lineWidth = d.lineWidth;
    if (d.bgStrokes.length) { ctx.strokeStyle = th.panel; ctx.stroke(P(d.bgStrokes)); }
    if (d.strokes.length) { ctx.strokeStyle = th.ink; ctx.stroke(P(d.strokes)); }
    ctx.strokeStyle = th.ink; ctx.stroke(P(d.grid));
    for (var i = 0; i < d.stars.length; i++) drawStar(ctx, d, d.stars[i], turns, tau);
    ctx.restore();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = th.ink; ctx.lineWidth = d.lineWidth; ctx.stroke(panel); ctx.globalAlpha = 1;
  }

  function drawStar(ctx, d, st, turns, tau) {
    var th = d.theme;
    var w = st.w != null ? st.w : st.size, h = st.h != null ? st.h : st.size;
    var color = st.color === "bg" ? th.panel : th.ink;
    if (st.color !== "bg" && st.chrome && th.chrome) {
      var g = ctx.createLinearGradient(0.15 * w, 0, 0.85 * w, h);
      th.chrome.forEach(function (c, i) { g.addColorStop(i / (th.chrome.length - 1), c); });
      color = g;
    }
    ctx.save();
    ctx.translate(st.x - w / 2, st.y - h / 2);
    if (st.clipPath) ctx.clip(P(st.clipPath));
    else if (st.clip) { ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); }
    if (st.spin < 0) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    if (!st.still) {
      if (st.swing) {
        var sw = st.swing, u = turns(sw.duration * 2, tau);
        var off = sw.distance * Math.sin(TAU * u);
        if (sw.axis === "x") ctx.translate(off, 0); else ctx.translate(0, off);
      } else if (!st.frames && st.period > 0) {
        ctx.translate(w / 2, h / 2); ctx.rotate(TAU * turns(st.period, tau)); ctx.translate(-w / 2, -h / 2);
      }
    }
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = st.strokeWidth || 1;
    if (st.frames && st.frames.length) drawFrames(ctx, st, color, turns, tau);
    if (st.epicycle) {
      var ep = st.epicycle, a = TAU * turns(ep.period, tau);
      circle(ctx, ep.cx - ep.rho * Math.sin(a), ep.cy - ep.rho * Math.cos(a), ep.dotR); ctx.fill();
    }
    if (st.rider) drawRider(ctx, st, color, th.panel, turns, tau);
    if (st.epi) drawEpi(ctx, st, color, th.panel, turns, tau);
    if (st.shuttle) drawShuttle(ctx, st, color, th.panel, turns, tau);
    if (st.fill.length) { ctx.fillStyle = color; ctx.fill(P(st.fill)); }
    if (st.stroke.length) {
      ctx.strokeStyle = color; ctx.lineWidth = st.strokeWidth || 1;
      ctx.setLineDash(st.dash || []); ctx.stroke(P(st.stroke)); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawFrames(ctx, st, color, turns, tau) {
    var n = st.frames.length, D = st.frameDuration || 1;
    var u = turns(D, tau); u -= Math.floor(u);
    var i = Math.min(n - 1, Math.floor(u * n));
    ctx.save();
    if (st.frameBox) ctx.translate(st.frameBox.x, st.frameBox.y);
    if (st.frameLayers) {
      st.frameLayers[i].forEach(function (l) { ctx.globalAlpha = l.opacity; ctx.fillStyle = color; ctx.fill(P(l.cmds)); });
      ctx.globalAlpha = 1;
    } else if (st.frameStrokes) {
      ctx.strokeStyle = color; ctx.lineWidth = st.strokeWidth || 1; ctx.stroke(P(st.frameStrokes[i]));
      if (st.frames[i].length) { ctx.fillStyle = color; ctx.fill(P(st.frames[i])); }
    } else {
      ctx.globalAlpha = st.frameOpacity ? st.frameOpacity[i] : 1;
      ctx.fillStyle = color; ctx.fill(P(st.frames[i]));
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawRider(ctx, st, color, bg, turns, tau) {
    var rd = st.rider, rot = TAU * turns(rd.period, tau);
    rd.balls.forEach(function (b) {
      var a = rd.a0 + b.da + rot, sa = rd.ccw ? -a : a;
      var x = rd.cx + rd.r * Math.sin(sa), y = rd.cy - rd.r * Math.cos(sa);
      if (b.fill) {
        ctx.fillStyle = bg; circle(ctx, x, y, b.r + HALO); ctx.fill();
        ctx.fillStyle = color; circle(ctx, x, y, b.r); ctx.fill();
      } else {
        ctx.fillStyle = bg; circle(ctx, x, y, b.r); ctx.fill();
        ctx.strokeStyle = color; ctx.lineWidth = st.strokeWidth || 1; ctx.stroke();
      }
    });
  }

  function drawShuttle(ctx, st, color, bg, turns, tau) {
    var sh = st.shuttle, p = TAU * turns(sh.period, tau);
    var x = sh.ax + sh.h1 * Math.cos(sh.a1 + p) + sh.h2 * Math.cos(sh.a2 - p);
    var y = sh.ay + sh.h1 * Math.sin(sh.a1 + p) + sh.h2 * Math.sin(sh.a2 - p);
    if (sh.ghost != null) {
      ctx.globalAlpha = sh.ghost; ctx.fillStyle = color; circle(ctx, x, y, sh.ballR); ctx.fill(); ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = bg; circle(ctx, x, y, sh.ballR + HALO); ctx.fill();
      ctx.fillStyle = color; circle(ctx, x, y, sh.ballR); ctx.fill();
    }
  }

  function drawEpi(ctx, st, color, bg, turns, tau) {
    var e = st.epi, p = TAU * turns(e.period, tau), x = e.ax, y = e.ay, last = 0;
    e.arms.forEach(function (a) { x += a.h * Math.cos(a.a + a.rate * p); y += a.h * Math.sin(a.a + a.rate * p); });
    var arms = e.arms.slice().sort(function (a, b) { return a.rate - b.rate; });
    last = arms.length ? arms[arms.length - 1].rate : 0;
    if (e.content) {
      ctx.save(); ctx.translate(x, y);
      if (!e.upright) ctx.rotate(last * p);
      ctx.fillStyle = color; ctx.fill(P(e.content)); ctx.restore();
    } else if (e.fill) {
      ctx.fillStyle = bg; circle(ctx, x, y, e.ballR + HALO); ctx.fill();
      ctx.fillStyle = color; circle(ctx, x, y, e.ballR); ctx.fill();
    } else {
      ctx.fillStyle = bg; circle(ctx, x, y, e.ballR); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = st.strokeWidth || 1; ctx.stroke();
    }
  }

  // ---- GIF（89a）の書き出し ----
  // 色は、何コマかから数えた多い色 256 色まで。前のコマから変わった四角だけを書く（軽くするため）
  function GifWriter() { this.bytes = []; }
  GifWriter.prototype.b = function (v) { this.bytes.push(v & 255); };
  GifWriter.prototype.w = function (v) { this.b(v); this.b(v >> 8); };
  GifWriter.prototype.s = function (str) { for (var i = 0; i < str.length; i++) this.b(str.charCodeAt(i)); };

  function lzw(indices, minCode, out) {
    out.b(minCode);
    var clear = 1 << minCode, eoi = clear + 1, next = eoi + 1, size = minCode + 1;
    var dict = new Map();
    var buf = [], acc = 0, nbits = 0;
    function emit(code) {
      acc |= code << nbits; nbits += size;
      while (nbits >= 8) { buf.push(acc & 255); acc >>>= 8; nbits -= 8; }
    }
    emit(clear);
    var prefix = indices[0];
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i], key = prefix * 4096 + k, v = dict.get(key);
      if (v !== undefined) { prefix = v; continue; }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next > (1 << size) && size < 12) size++;
      } else {
        emit(clear); dict.clear(); next = eoi + 1; size = minCode + 1;
      }
      prefix = k;
    }
    emit(prefix); emit(eoi);
    if (nbits > 0) buf.push(acc & 255);
    for (var j = 0; j < buf.length; j += 255) {
      var n = Math.min(255, buf.length - j);
      out.b(n);
      for (var q = 0; q < n; q++) out.b(buf[j + q]);
    }
    out.b(0);
  }

  function buildPalette(samples) {
    // 1 色 15 ビット（5・5・5）にまとめて数える
    var hist = new Uint32Array(32768);
    samples.forEach(function (px) {
      for (var i = 0; i < px.length; i += 4) hist[((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3)]++;
    });
    var bins = [];
    for (var c = 0; c < 32768; c++) if (hist[c]) bins.push(c);
    bins.sort(function (a, b) { return hist[b] - hist[a]; });
    var pal = bins.slice(0, 255).map(function (c) { return [((c >> 10) & 31) * 8 + 4, ((c >> 5) & 31) * 8 + 4, (c & 31) * 8 + 4]; });
    while (pal.length < 2) pal.push([0, 0, 0]);
    // 15 ビットの色 → いちばん近いパレットの番号
    var lut = new Uint8Array(32768);
    for (var q = 0; q < 32768; q++) {
      var r = ((q >> 10) & 31) * 8 + 4, g = ((q >> 5) & 31) * 8 + 4, bl = (q & 31) * 8 + 4, best = 0, bd = 1e9;
      for (var k = 0; k < pal.length; k++) {
        var dr = pal[k][0] - r, dg = pal[k][1] - g, db = pal[k][2] - bl, dd = dr * dr + dg * dg + db * db;
        if (dd < bd) { bd = dd; best = k; }
      }
      lut[q] = best;
    }
    return { pal: pal, lut: lut };
  }

  function indexFrame(px, lut) {
    var n = px.length >> 2, out = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) out[i] = lut[((px[j] >> 3) << 10) | ((px[j + 1] >> 3) << 5) | (px[j + 2] >> 3)];
    return out;
  }

  async function encodeGif(ctx, canvas, render, frames, fps, onProgress) {
    var W = canvas.width, H = canvas.height;
    // パレット：最初・1/3・2/3 のコマから
    var samples = [0, Math.floor(frames / 3), Math.floor((2 * frames) / 3)].map(function (f) {
      render(f); return ctx.getImageData(0, 0, W, H).data;
    });
    var pp = buildPalette(samples);
    var TR = pp.pal.length; // 変わらない点は透明（前のコマが見える）にする。その色の番号
    var bits = 1; while ((1 << bits) < TR + 1) bits++;
    var gw = new GifWriter();
    gw.s("GIF89a"); gw.w(W); gw.w(H);
    gw.b(0x80 | ((bits - 1) << 4) | (bits - 1)); gw.b(0); gw.b(0);
    for (var c = 0; c < (1 << bits); c++) { var col = pp.pal[c] || [0, 0, 0]; gw.b(col[0]); gw.b(col[1]); gw.b(col[2]); }
    gw.b(0x21); gw.b(0xff); gw.b(11); gw.s("NETSCAPE2.0"); gw.b(3); gw.b(1); gw.w(0); gw.b(0); // くり返し再生
    var delay = Math.round(100 / fps), prev = null;
    for (var f = 0; f < frames; f++) {
      render(f);
      var idx = indexFrame(ctx.getImageData(0, 0, W, H).data, pp.lut);
      var x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1;
      if (prev) {
        x0 = W; y0 = H; x1 = -1; y1 = -1;
        for (var y = 0; y < H; y++) {
          var row = y * W;
          for (var x = 0; x < W; x++) if (idx[row + x] !== prev[row + x]) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
      }
      var fw = x1 - x0 + 1, fh = y1 - y0 + 1, sub = new Uint8Array(fw * fh);
      for (var yy = 0; yy < fh; yy++) {
        var o = (y0 + yy) * W + x0;
        for (var xx = 0; xx < fw; xx++) sub[yy * fw + xx] = prev && idx[o + xx] === prev[o + xx] ? TR : idx[o + xx];
      }
      gw.b(0x21); gw.b(0xf9); gw.b(4); gw.b(prev ? 0x05 : 0x04); gw.w(delay); gw.b(prev ? TR : 0); gw.b(0); // 前のコマの上に重ねる（変わらない点は透明）
      gw.b(0x2c); gw.w(x0); gw.w(y0); gw.w(fw); gw.w(fh); gw.b(0);
      lzw(sub, Math.max(2, bits), gw);
      prev = idx;
      if (onProgress && f % 10 === 0) { onProgress(f / frames); await new Promise(function (r) { setTimeout(r, 0); }); }
    }
    gw.b(0x3b);
    return new Uint8Array(gw.bytes);
  }

  // ---- mp4（WebCodecs の VideoEncoder ＋ mp4-muxer）----
  async function encodeMp4(canvas, render, frames, fps, loops, onProgress) {
    if (typeof VideoEncoder === "undefined") throw new Error("この端末の WebView では動画を作れません（VideoEncoder がありません）");
    if (typeof Mp4Muxer === "undefined") throw new Error("mp4-muxer がありません");
    var W = canvas.width & ~1, H = canvas.height & ~1;
    var codecs = ["avc1.640033", "avc1.4d0033", "avc1.42003e", "avc1.640028"], config = null;
    for (var i = 0; i < codecs.length; i++) {
      var c = { codec: codecs[i], width: W, height: H, bitrate: 8000000, framerate: fps };
      var sup = await VideoEncoder.isConfigSupported(c);
      if (sup && sup.supported) { config = c; break; }
    }
    if (!config) throw new Error("H.264 で書き出せません");
    var muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: fps }, fastStart: "in-memory" });
    var encError = null;
    var enc = new VideoEncoder({ output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); }, error: function (e) { encError = e; } });
    enc.configure(config);
    var total = frames * loops;
    for (var f = 0; f < total; f++) {
      render(f % frames);
      var vf = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();
      if (enc.encodeQueueSize > 4) await new Promise(function (r) { setTimeout(r, 0); });
      if (encError) throw encError;
      if (onProgress && f % 10 === 0) onProgress(f / total);
    }
    await enc.flush();
    if (encError) throw encError;
    muxer.finalize();
    return new Uint8Array(muxer.target.buffer);
  }

  function toBase64(bytes) {
    var s = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }

  window.__capProgress = 0;
  window.startCapture = function (d, opts) {
    opts = opts || {};
    window.__capResult = null;
    window.__capProgress = 0;
    (async function () {
      try {
        if (typeof d === "string") d = JSON.parse(d);
        var scale = opts.scale || 2, fps = opts.fps || 25;
        var canvas = document.getElementById("c") || document.createElement("canvas");
        canvas.width = Math.round(d.width * scale); canvas.height = Math.round(d.height * scale);
        var ctx = canvas.getContext("2d", { willReadFrequently: opts.format !== "mp4" });
        var L = opts.seconds || loopLength(d);
        var frames = Math.max(1, Math.round(L * fps));
        var turns = makeClock(L, opts.t0 != null ? opts.t0 : Date.now() / 1000);
        var render = function (f) { drawFrame(ctx, d, scale, turns, (f / frames) * L); };
        var progress = function (x) { window.__capProgress = x; };
        if (opts.format === "still") {
          render(0);
          window.__capResult = JSON.stringify({ ok: true, still: canvas.toDataURL("image/png").split(",")[1], seconds: L, frames: frames, width: canvas.width, height: canvas.height });
          return;
        }
        var bytes = opts.format === "mp4"
          ? await encodeMp4(canvas, render, frames, fps, opts.loops || 3, progress)
          : await encodeGif(ctx, canvas, render, frames, fps, progress);
        render(0);
        var still = canvas.toDataURL("image/png").split(",")[1];
        window.__capResult = JSON.stringify({ ok: true, data: toBase64(bytes), size: bytes.length, seconds: L, frames: frames, width: canvas.width, height: canvas.height, still: still });
      } catch (e) {
        window.__capResult = JSON.stringify({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return "started";
  };
})();
