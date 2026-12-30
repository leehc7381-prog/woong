// 사진 도서관에 넣는 짧은 동영상: 휴대폰 안에서 480p 로 줄이고, 첫 장면 그림도 만들어요. 사진과 같은 무료 저장소에 넣으려면 작아야 해요.
// 화면에 그린 것을 다시 찍는 방법이라 영상 길이만큼 걸려요. 새로 만든 파일이라 촬영 장소 같은 정보는 남지 않아요.
(() => {
  const SEC = 15, SIDE = 854, BYTES = 1.9e6, MAX = 3.2e6;   // 한 번에 넣는 길이(초), 긴 변, 목표 크기, 넘으면 안 되는 크기
  const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm"];
  const once = (el, ev, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(ev)), ms); el.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); el.addEventListener("error", () => { clearTimeout(t); no(new Error("open")); }, { once: true }); });
  const jpeg = c => new Promise(ok => c.toBlob(ok, "image/jpeg", .86));
  const paint = (v, side) => { const k = Math.min(1, side / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas"); c.width = Math.max(2, Math.round(v.videoWidth * k / 2) * 2); c.height = Math.max(2, Math.round(v.videoHeight * k / 2) * 2); return c; };
  async function shrink(file, type, tell) {
    const url = URL.createObjectURL(file), v = document.createElement("video"); let ac = null, raf = 0, rec = null, hide = null, tracks = [];
    v.playsInline = true; v.preload = "auto"; v.src = url;
    try {
      if (v.readyState < 2) await once(v, "loadeddata");
      if (!v.videoWidth) throw new Error("open");
      const full = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0, len = Math.min(full || SEC, SEC);
      const big = paint(v, 1280); big.getContext("2d").drawImage(v, 0, 0, big.width, big.height); const poster = await jpeg(big);
      const c = paint(v, SIDE), g = c.getContext("2d"); g.drawImage(v, 0, 0, c.width, c.height);
      const out = c.captureStream(30);
      // 소리는 스피커로 내지 않고 새 영상에만 담아요. 소리를 못 담는 기기에서는 그림만 담아요
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); const d = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(d); await Promise.race([ac.resume(), new Promise(ok => setTimeout(ok, 1500))]); if (ac.state === "running") d.stream.getAudioTracks().forEach(t => out.addTrack(t)); else v.muted = true; } catch { v.muted = true; }
      tracks = out.getTracks();
      const parts = []; rec = new MediaRecorder(out, { mimeType: type, videoBitsPerSecond: Math.min(1.5e6, BYTES * 8 / len - 64e3), audioBitsPerSecond: 64e3 });
      const done = new Promise((ok, no) => { rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.onstop = ok; rec.onerror = () => no(new Error("record")); });
      let away = false; hide = () => { if (document.hidden) away = true; }; document.addEventListener("visibilitychange", hide);
      let sec = 0; const t0 = performance.now(); rec.start(1000); await v.play();
      await Promise.race([done, new Promise((ok, no) => { const step = () => {
        if (away) return no(new Error("away")); if (performance.now() - t0 > len * 3000 + 20000) return no(new Error("slow"));
        g.drawImage(v, 0, 0, c.width, c.height); sec = Math.max(sec, v.currentTime); tell?.(Math.min(1, sec / len));
        if (v.ended || sec >= len) return ok(); raf = requestAnimationFrame(step);
      }; step(); })]);
      const ended = v.ended; v.pause(); if (rec.state !== "inactive") rec.stop(); await done;
      const blob = new Blob(parts, { type: type.split(";")[0] }); if (blob.size < 500 || blob.size > MAX) throw new Error("size");
      // 다시 열리는지 보고 나서 넘겨요
      const u = URL.createObjectURL(blob), w = document.createElement("video"); w.muted = true; w.preload = "auto"; w.src = u; try { if (w.readyState < 2) await once(w, "loadeddata"); if (!w.videoWidth) throw new Error("record"); } finally { w.removeAttribute("src"); w.load(); URL.revokeObjectURL(u); }
      return { blob, poster, d: Math.round(sec * 10) / 10, cut: full ? full > SEC + .5 : !ended };
    } finally {
      cancelAnimationFrame(raf); if (hide) document.removeEventListener("visibilitychange", hide); if (rec && rec.state !== "inactive") try { rec.stop(); } catch {}
      tracks.forEach(t => t.stop()); v.pause(); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); ac?.close().catch(() => {});
    }
  }
  window.isVideo = f => /^video\//.test(f.type) || (!f.type && /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name || ""));
  // 못 줄이면 Error 를 던져요. message: open 못 여는 영상, away 화면을 벗어남, slow·size·record 줄이지 못함
  window.clipVideo = async (file, tell) => {
    const types = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? TYPES.filter(t => MediaRecorder.isTypeSupported(t)) : []; let err = new Error("record");
    for (const t of types) try { return await shrink(file, t, tell); } catch (e) { err = e; if (/open|away|slow/.test(e.message)) break; }
    throw err;
  };
  // 휴대폰이 적어 둔 찍은 때 (mp4·mov 의 moov/mvhd). 영상 전체를 읽지 않게 상자 머리만 따라가요
  window.videoShotAt = async f => {
    try {
      for (let p = 0, n = 0; p < f.size - 16 && n < 60; n++) {
        const h = new DataView(await f.slice(p, p + 16).arrayBuffer()), kind = h.getUint32(4); let size = h.getUint32(0); if (size === 1) size = Number(h.getBigUint64(8)); if (!size) size = f.size - p; if (size < 8) return 0;
        if (kind === 0x6d6f6f76) { const b = new DataView(await f.slice(p + 8, p + 36).arrayBuffer()); if (b.getUint32(4) !== 0x6d766864) return 0; const s = b.getUint8(8) === 1 ? Number(b.getBigUint64(12)) : b.getUint32(12), t = (s - 2082844800) * 1000; return t > 631152000000 && t < Date.now() + 864e5 ? t : 0; }
        p += size;
      }
    } catch {}
    return 0;
  };
})();
