// heic.js 가 부르는 일꾼. 화면이 멈추지 않게 따로 돌아요. libheif 가 사진 방향(회전·뒤집기)을 바로잡아서 풀어 줘요.
importScripts("vendor/libheif/libheif-bundle.js");
const lib = Promise.resolve(typeof libheif === "function" ? libheif() : libheif);
const ready = m => m.ready ? Promise.resolve(m.ready).then(() => m) : m;
onmessage = async e => {
  const { id, file, side } = e.data; let imgs = [];
  try {
    const m = await lib.then(ready), buf = new Uint8Array(await file.arrayBuffer());
    imgs = new m.HeifDecoder().decode(buf); const im = imgs.find(i => i.is_primary?.()) || imgs[0]; if (!im) throw new Error("no image");
    const w = im.get_width(), h = im.get_height(), k = Math.min(1, side / Math.max(w, h));
    // 요즘 폰은 색이 더 넓은 Display P3 로 찍어요. 그대로 옮기면 빛깔이 바래서 알려 주고 그려요.
    const p3 = new TextDecoder("latin1").decode(buf.subarray(0, 65536)).replace(/\0/g, "").includes("Display P3");
    let px; try { px = new ImageData(w, h, { colorSpace: p3 ? "display-p3" : "srgb" }); } catch { px = new ImageData(w, h); }
    await new Promise((ok, no) => im.display(px, d => d ? ok() : no(new Error("decode"))));
    const big = new OffscreenCanvas(w, h); big.getContext("2d").putImageData(px, 0, 0); px = null;
    let out = big; if (k < 1) { out = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)); const g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(big, 0, 0, out.width, out.height); big.width = big.height = 1; }
    postMessage({ id, blob: await out.convertToBlob({ type: "image/jpeg", quality: .92 }) });
  } catch (err) { postMessage({ id, err: String(err && err.message || err) }); } finally { for (const i of imgs) try { i.free(); } catch {} }
};
