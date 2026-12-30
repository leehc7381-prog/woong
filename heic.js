// 카메라의 고효율 사진(HEIC)을 앱이 열 수 있는 JPEG 로 바꿔요. 안드로이드 크롬은 HEIC 를 못 열어요. 아이폰은 스스로 열어서 그대로 둬요.
// 푸는 코드(vendor/libheif, 약 2MB)는 HEIC 를 고른 때에만 따로 도는 일꾼(heic-worker.js)이 불러와요.
(() => {
  const BASE = document.currentScript.src, SIDE = 2560;
  let worker = null, idle = 0, seq = 0, line = Promise.resolve(); const wait = new Map();
  const stop = () => { worker?.terminate(); worker = null; for (const w of wait.values()) w.no(new Error("heic")); wait.clear(); };
  const start = () => {
    if (worker) return worker;
    worker = new Worker(new URL("heic-worker.js?v=1", BASE));
    worker.onmessage = e => { const w = wait.get(e.data.id); wait.delete(e.data.id); if (w) e.data.blob ? w.ok(e.data.blob) : w.no(new Error(e.data.err || "heic")); };
    worker.onerror = stop; return worker;
  };
  const convert = f => new Promise((ok, no) => {
    clearTimeout(idle); const id = ++seq, late = setTimeout(stop, 90000), end = g => v => { clearTimeout(late); clearTimeout(idle); idle = setTimeout(stop, 15000); g(v); };   // 다 쓰면 메모리를 비워요
    wait.set(id, { ok: end(ok), no: end(no) }); try { start().postMessage({ id, file: f, side: SIDE }); } catch (e) { stop(); }
  });
  // 이름이나 종류가 아니라 파일 앞머리로 알아봐요. 갤러리 앱에 따라 종류가 비어 있기도 해요.
  const isHeic = async f => {
    if (!(f instanceof Blob) || f.size < 32) return false;
    const s = String.fromCharCode(...new Uint8Array(await f.slice(0, 64).arrayBuffer()));
    return s.slice(4, 8) === "ftyp" && /hei[cxms]|hev[cxms]|mif1|msf1/.test(s.slice(8)) && !/avi[fs]/.test(s.slice(8));
  };
  // HEIC 가 아니거나 이 기기가 열 수 있으면 받은 그대로, 못 바꿨을 때도 받은 그대로 돌려줘요 (부른 쪽이 못 연다고 알려요).
  window.unHeic = async f => {
    try {
      if (!await isHeic(f)) return f;
      try { (await createImageBitmap(f)).close(); return f; } catch {}
      const job = line.then(() => convert(f)); line = job.catch(() => {});   // 한 장씩: 큰 사진 여러 장이 한꺼번에 메모리를 쓰지 않게
      return new File([await job], (f.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg", lastModified: f.lastModified || Date.now() });
    } catch { return f; }
  };
})();
