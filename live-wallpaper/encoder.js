// コマを 1 枚ずつ描いて mp4 にする（WebCodecs の VideoEncoder ＋ mp4-muxer）
// 模様の HTML が window.setup(seed, w, h, opts) / window.drawFrame(t, skipExport) / window.finishTime() を用意し、
// <canvas id="c"> に描く前提。build.cjs が各 HTML に埋め込む
(function () {
  var canvas = document.getElementById("c");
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

  // ---- コマを 1 枚ずつ描いて動画にする（WebCodecs の VideoEncoder ＋ mp4-muxer） ----
  // リアルタイムの録画と違い、描画が間引かれてもコマが抜けない
  // 結果は window.__recResult に入る
  // opts.scale: 動画 1 秒あたりに進めるアニメーションの秒数（既定 1）
  // opts.fit: 0〜1 の数。動画のこの割合までに組み上がりが終わるように scale を決める（後ろは完成した模様のまま）
  // opts.ease: true なら、最初は速く、最後はゆっくり減速して止まる（opts.fit と一緒に使う）
  // opts.hevc: true なら HEVC（H.265）を先に試す
  window.encodeVideo = function (seed, w, h, seconds, fps, opts) {
    opts = opts || {};
    var scale = opts.scale || 1;
    window.__recResult = null;
    (async function () {
      try {
        if (typeof VideoEncoder === "undefined") throw new Error("VideoEncoder がありません");
        if (typeof Mp4Muxer === "undefined") throw new Error("mp4-muxer がありません");
        setup(seed, w, h, opts);
        if (opts.fit) scale = finishTime() / (seconds * opts.fit);
        var finish = finishTime();
        // 動画の時刻 v（秒）→ アニメーションの時刻
        var animTime = function (v) {
          // opts.motion: 模様側が「完成した模様のまま動く」アニメーションを持つ。0〜1 の進み具合を渡す
          if (opts.motion) return v / seconds;
          if (!opts.ease || !opts.fit) return v * scale;
          // opts.start（秒）までは組み上がる前のまま。そこから seconds * fit までに組み上がる
          var st = opts.start || 0;
          var u = Math.max(0, Math.min(1, (v - st) / (seconds * opts.fit - st)));
          return finish * (1 - Math.pow(1 - u, 2.2));
        };
        var avc = ["avc1.640033", "avc1.4d0033", "avc1.42003e", "avc1.640028"];
        var hevc = ["hvc1.1.6.L123.B0", "hev1.1.6.L123.B0", "hvc1.1.6.L120.90", "hvc1.1.6.L150.90"];
        var codecs = opts.hevc ? hevc.concat(avc) : avc;
        var config = null;
        for (var i = 0; i < codecs.length; i++) {
          var c = { codec: codecs[i], width: w, height: h, bitrate: 12000000, framerate: fps };
          var sup = await VideoEncoder.isConfigSupported(c);
          if (sup && sup.supported) { config = c; break; }
        }
        if (!config) throw new Error("H.264 で書き出せません");
        var muxer = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(),
          video: { codec: config.codec.indexOf("avc") === 0 ? "avc" : "hevc", width: w, height: h, frameRate: fps },
          fastStart: "in-memory"
        });
        var encError = null;
        var encoder = new VideoEncoder({
          output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
          error: function (e) { encError = e; }
        });
        encoder.configure(config);
        var total = Math.round(seconds * fps);
        for (var f = 0; f < total; f++) {
          drawFrame(animTime(f / fps), true);
          var frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
          encoder.encode(frame, { keyFrame: f === 0 });
          frame.close();
          if (encoder.encodeQueueSize > 4) await new Promise(function (r) { setTimeout(r, 0); });
          if (encError) throw encError;
        }
        await encoder.flush();
        if (encError) throw encError;
        muxer.finalize();
        var buf = muxer.target.buffer;
        drawFrame(animTime(seconds), true);
        var still = canvas.toDataURL("image/png").split(",")[1];
        var b64 = await blobToBase64(new Blob([buf], { type: "video/mp4" }));
        window.__recResult = JSON.stringify({ ok: true, scale: scale, mime: "video/mp4; " + config.codec, size: buf.byteLength, frames: total, video: b64, still: still });
      } catch (e) {
        window.__recResult = JSON.stringify({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return "started";
  };

})();
