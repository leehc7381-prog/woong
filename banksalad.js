// 뱅크샐러드 '파일로 받기' 읽기 (가계부 탭 > 우리 집 > 내역 분류에서 파일을 올릴 때만 불러와요).
// 파일은 이 휴대폰 안에서만 풀고 읽어요. 어디로도 보내지 않고, 내역 하나하나는 저장하지 않아요. 콘솔에도 남기지 않아요.
// read(File, 비밀번호) → 내역 줄들, methods(줄들) → 결제수단 이름들, joint(줄들, 공동 결제수단) → 공동통장·공동카드 내역만.
(() => {
  const td = new TextDecoder(), te = new TextEncoder();
  const cat = (...l) => { const o = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
  const le32 = n => new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24]);
  const dv = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const same = (a, b) => a.length <= b.length && a.every((x, i) => x === b[i]);
  const fail = code => Object.assign(new Error(code), { code });   // pw: 비밀번호 필요, badpw: 틀림, kind: 모르는 파일, empty: 내역 없음
  const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());

  // ---- zip (암호 없는 것, 옛 암호 ZipCrypto, WinZip AES) ----
  let CRC = null;
  const crc1 = (c, b) => { CRC ||= [...Array(256)].map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); return (CRC[(c ^ b) & 255] ^ (c >>> 8)) >>> 0; };
  function unzipList(b) {
    const v = dv(b); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw fail("kind");
    const out = []; let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw fail("kind");
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), h = v.getUint32(p + 42, true), x = b.subarray(p + 46 + nl, p + 46 + nl + xl);
      const at = h + 30 + v.getUint16(h + 26, true) + v.getUint16(h + 28, true), flag = v.getUint16(p + 8, true);
      out.push({ name: td.decode(b.subarray(p + 46, p + 46 + nl)), enc: flag & 1, m: v.getUint16(p + 10, true), chk: flag & 8 ? v.getUint16(p + 12, true) >>> 8 : v.getUint32(p + 16, true) >>> 24, x, data: b.subarray(at, at + v.getUint32(p + 20, true)) });
      p += 46 + nl + xl + v.getUint16(p + 32, true);
    }
    return out;
  }
  async function unzip1(f, pw) {
    let d = f.data, m = f.m;
    if (f.enc) {
      if (!pw) throw fail("pw");
      if (m === 99) {   // WinZip AES: 소금 + 확인 2바이트 + 내용 + 인증 10바이트
        let i = 0; const xv = dv(f.x); while (i + 4 <= f.x.length && xv.getUint16(i, true) !== 0x9901) i += 4 + xv.getUint16(i + 2, true);
        const s = f.x[i + 8]; m = xv.getUint16(i + 9, true); const kl = 8 + s * 8, sl = kl / 2;
        const base = await crypto.subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveBits"]);
        const k = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-1", salt: d.slice(0, sl), iterations: 1000 }, base, (kl * 2 + 2) * 8));
        if (k[kl * 2] !== d[sl] || k[kl * 2 + 1] !== d[sl + 1]) throw fail("badpw");
        const key = await crypto.subtle.importKey("raw", k.slice(0, kl), "AES-CTR", false, ["encrypt"]), c = d.subarray(sl + 2, d.length - 10), out = new Uint8Array(c.length);
        for (let n = 0; n < c.length; n += 16 * 512) await Promise.all([...Array(Math.min(512, Math.ceil((c.length - n) / 16)))].map(async (_, j) => { const q = n + j * 16; out.set(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CTR", counter: cat(le32(q / 16 + 1), new Uint8Array(12)), length: 32 }, key, c.slice(q, q + 16))), q); }));
        d = out;
      } else {
        let a = 0x12345678, b = 0x23456789, c = 0x34567890; const up = x => { a = crc1(a, x); b = (Math.imul((b + (a & 255)) >>> 0, 134775813) + 1) >>> 0; c = crc1(c, b >>> 24); };
        for (const x of te.encode(pw)) up(x);
        const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) { const t = (c | 2) & 0xffff; o[i] = d[i] ^ (Math.imul(t, t ^ 1) >>> 8 & 255); up(o[i]); }
        if (o[11] !== f.chk) throw fail("badpw"); d = o.subarray(12);
      }
    }
    try { return m === 8 ? await inflate(d) : d; } catch { throw fail(f.enc ? "badpw" : "kind"); }
  }

  // ---- 비밀번호 걸린 xlsx (OLE 묶음 안의 EncryptionInfo + EncryptedPackage) ----
  function ole(b) {
    const v = dv(b), ss = 1 << v.getUint16(30, true), sec = n => b.subarray((n + 1) * ss, (n + 2) * ss), END = 0xFFFFFFF0;
    const fs = []; for (let i = 0; i < 109; i++) { const n = v.getUint32(76 + i * 4, true); if (n < END) fs.push(n); }
    for (let n = v.getUint32(68, true); n < END;) { const s = dv(sec(n)); for (let i = 0; i < ss / 4 - 1; i++) { const x = s.getUint32(i * 4, true); if (x < END) fs.push(x); } n = s.getUint32(ss - 4, true); }
    const fat = fs.flatMap(n => { const s = dv(sec(n)); return [...Array(ss / 4)].map((_, i) => s.getUint32(i * 4, true)); });
    const chain = (n, get, f) => { const l = []; for (let g = 0; n < END && g < 1e6; g++) { l.push(get(n)); n = f[n]; } return cat(...l); };
    const dir = chain(v.getUint32(48, true), sec, fat), D = dv(dir), ents = {}; let root = null;
    for (let i = 0; i + 128 <= dir.length; i += 128) { const nl = D.getUint16(i + 64, true); if (!nl) continue; const e = { at: D.getUint32(i + 116, true), size: D.getUint32(i + 120, true) }; if (dir[i + 66] === 5) root = e; ents[new TextDecoder("utf-16le").decode(dir.subarray(i, i + nl - 2))] = e; }
    const mb = chain(v.getUint32(60, true), sec, fat), M = dv(mb), mfat = [...Array(mb.length / 4)].map((_, i) => M.getUint32(i * 4, true)), mini = root ? chain(root.at, sec, fat) : new Uint8Array();
    return n => { const e = ents[n]; if (!e) throw fail("kind"); return (e.size < v.getUint32(56, true) ? chain(e.at, k => mini.subarray(k * 64, k * 64 + 64), mfat) : chain(e.at, sec, fat)).slice(0, e.size); };
  }
  // 채움 없는 AES-CBC 풀기: 웹 표준 함수는 채움이 있어야 해서 맞는 채움 덩어리를 뒤에 붙여요
  async function cbc(k, iv, d) {
    const key = await crypto.subtle.importKey("raw", k, "AES-CBC", false, ["encrypt", "decrypt"]), last = d.slice(-16);
    const pad = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: last }, key, new Uint8Array(0)));
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, key, cat(d, pad)));
  }
  const fit = (h, n) => h.length >= n ? h.slice(0, n) : cat(h, new Uint8Array(n - h.length).fill(0x36));
  async function unlock(b, pw) {
    const get = ole(b), info = get("EncryptionInfo"), pack = get("EncryptedPackage"); if (!pw) throw fail("pw");
    const v = dv(info), u16 = new Uint8Array(pw.length * 2); [...pw].join("").split("").forEach((c, i) => { u16[i * 2] = c.charCodeAt(0) & 255; u16[i * 2 + 1] = c.charCodeAt(0) >> 8; });
    const size = dv(pack).getUint32(0, true), body = pack.subarray(8);
    const spin = async (alg, salt, n) => { const H = async (...x) => new Uint8Array(await crypto.subtle.digest(alg, cat(...x))); let h = await H(salt, u16); const buf = new Uint8Array(4 + h.length); for (let i = 0; i < n; i++) { buf[0] = i; buf[1] = i >>> 8; buf[2] = i >>> 16; buf[3] = i >>> 24; buf.set(h, 4); h = new Uint8Array(await crypto.subtle.digest(alg, buf)); } return [h, H]; };
    if (v.getUint16(0, true) === 4 && v.getUint16(2, true) === 4) {
      const x = new DOMParser().parseFromString(td.decode(info.subarray(8)), "text/xml"), kd = x.getElementsByTagName("keyData")[0], ek = x.getElementsByTagNameNS("*", "encryptedKey")[0]; if (!kd || !ek) throw fail("kind");
      const B = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), alg = e => e.getAttribute("hashAlgorithm").replace(/^SHA-?/, "SHA-"), at = (e, n) => e.getAttribute(n);
      const salt = B(at(ek, "saltValue")), kb = +at(ek, "keyBits") / 8, [h, H] = await spin(alg(ek), salt, +at(ek, "spinCount")), key = async bk => fit(await H(h, new Uint8Array(bk)), kb), iv = fit(salt, 16);
      const vi = await cbc(await key([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]), iv, B(at(ek, "encryptedVerifierHashInput"))), vh = await cbc(await key([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]), iv, B(at(ek, "encryptedVerifierHashValue")));
      if (!same(await H(vi.subarray(0, +at(ek, "saltSize"))), vh)) throw fail("badpw");
      const dk = (await cbc(await key([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]), iv, B(at(ek, "encryptedKeyValue")))).slice(0, kb), ds = B(at(kd, "saltValue")), out = [];
      for (let i = 0; i * 4096 < body.length; i++) { const iv2 = fit(new Uint8Array(await crypto.subtle.digest(alg(kd), cat(ds, le32(i)))), 16), seg = body.slice(i * 4096, (i + 1) * 4096); out.push(await cbc(dk, iv2, seg.slice(0, seg.length & ~15))); }
      return cat(...out).subarray(0, size);
    }
    if (v.getUint16(2, true) !== 2) throw fail("kind");   // 표준 암호 (AES-ECB, SHA-1)
    const hl = v.getUint32(8, true), kb = v.getUint32(12 + 16, true) / 8, q = 12 + hl, salt = info.slice(q + 4, q + 20), [h, H] = await spin("SHA-1", salt, 50000), hf = await H(h, le32(0));
    const der = async c => { const x = new Uint8Array(64).fill(c); hf.forEach((y, i) => { x[i] ^= y; }); return H(x); }, k = cat(await der(0x36), await der(0x5c)).slice(0, kb);
    const ecb = async d => { d = d.slice(0, d.length & ~15); const o = await cbc(k, new Uint8Array(16), d); for (let i = 16; i < o.length; i++) o[i] ^= d[i - 16]; return o; };
    const vi = await ecb(info.slice(q + 20, q + 36)), vh = await ecb(info.slice(q + 40, q + 72)); if (!same(await H(vi), vh)) throw fail("badpw");
    return (await ecb(body)).subarray(0, size);
  }

  // ---- xlsx·csv → 칸 표 ----
  const xml = b => new DOMParser().parseFromString(td.decode(b), "text/xml"), tags = (n, t) => [...n.getElementsByTagNameNS("*", t)];
  const isHead = r => r && r.some(x => /^날짜$/.test(String(x).trim())) && r.some(x => /^금액$/.test(String(x).trim()));
  async function xlsx(files) {
    const F = Object.fromEntries(files.map(f => [f.name.replace(/^\//, ""), f])), part = async n => F[n] ? xml(await unzip1(F[n])) : null;
    const text = n => tags(n, "t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("");
    const ssx = await part("xl/sharedStrings.xml"), ss = ssx ? tags(ssx, "si").map(text) : [];
    const wb = await part("xl/workbook.xml"), rel = await part("xl/_rels/workbook.xml.rels"), map = Object.fromEntries((rel ? tags(rel, "Relationship") : []).map(r => [r.getAttribute("Id"), r.getAttribute("Target").replace(/^\/?(xl\/)?/, "xl/")]));
    const sheets = (wb ? tags(wb, "sheet") : []).map(s => ({ n: s.getAttribute("name"), f: map[s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")] })).sort((a, b) => /가계부/.test(b.n) - /가계부/.test(a.n));
    for (const s of sheets) {
      const x = await part(s.f); if (!x) continue;
      const rows = tags(x, "row").map(r => { const o = []; let next = 0; for (const c of tags(r, "c")) { const ref = (c.getAttribute("r") || "").match(/^[A-Z]+/)?.[0], i = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next; next = i + 1; const ty = c.getAttribute("t"), v = tags(c, "v")[0]?.textContent ?? ""; o[i] = ty === "s" ? ss[+v] ?? "" : ty === "inlineStr" ? text(c) : ty === "str" || v === "" ? v : +v; } return Array.from(o, z => z ?? ""); });
      if (rows.slice(0, 20).some(isHead)) return rows;
    }
    throw fail("empty");
  }
  function csv(b) {
    let s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { s = new TextDecoder("euc-kr").decode(b); }
    const sep = (s.split("\n")[0].match(/\t/g) || []).length > 2 ? "\t" : ",", rows = [[]]; let q = false, cur = "";
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += c; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === sep) { rows.at(-1).push(cur); cur = ""; } else if (c === "\n") { rows.at(-1).push(cur.replace(/\r$/, "")); cur = ""; rows.push([]); } else cur += c; }
    rows.at(-1).push(cur); return rows;
  }
  const p2 = n => String(n).padStart(2, "0");
  const dateOf = v => { if (typeof v === "number") { if (v < 20000 || v > 80000) return ""; const d = new Date(Math.floor(v + 1e-6) * 864e5 - 25569 * 864e5); return d.toISOString().slice(0, 10); } const m = String(v).match(/(20\d{2})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/); return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${p2(m[2])}-${p2(m[3])}` : ""; };
  const timeOf = v => { if (typeof v === "number") { const m = Math.round((v % 1) * 1440) % 1440; return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; } const m = String(v).match(/(\d{1,2}):(\d{2})/); return m ? `${p2(m[1])}:${m[2]}` : ""; };
  function toTx(rows) {
    const hi = rows.findIndex(isHead); if (hi < 0) throw fail("empty");
    const H = rows[hi].map(x => String(x).trim()), col = (...n) => H.findIndex(x => n.includes(x)), I = { d: col("날짜"), t: col("시간"), ty: col("타입", "구분"), c: col("대분류", "분류"), c2: col("소분류"), nm: col("내용", "거래처"), a: col("금액"), cur: col("화폐", "통화"), p: col("결제수단"), m: col("메모") };
    const out = []; let foreign = 0;
    for (const r of rows.slice(hi + 1)) {
      const g = k => I[k] < 0 ? "" : r[I[k]] ?? "", S = k => String(g(k)).trim(), d = dateOf(g("d")), n = typeof g("a") === "number" ? g("a") : +S("a").replace(/[^\d.\-]/g, "") * (/^\s*\(/.test(S("a")) ? -1 : 1);
      if (!d || !Number.isFinite(n) || !n) continue;
      if (I.cur >= 0 && S("cur") && !/^(KRW|원|₩)$/i.test(S("cur"))) { foreign++; continue; }
      out.push({ d, t: timeOf(g("t")), ty: S("ty") || (n < 0 ? "지출" : "수입"), c: S("c") || "미분류", c2: S("c2"), nm: S("nm"), n, p: S("p"), m: S("m") });
    }
    if (!out.length) throw fail("empty");
    // 지출은 보통 마이너스예요. 플러스로만 적힌 표도 읽게, 지출 줄의 부호가 많은 쪽을 '쓴 돈'으로 봐요
    const ex = out.filter(x => x.ty === "지출"), sign = ex.filter(x => x.n > 0).length > ex.length / 2 ? 1 : -1;
    for (const x of out) { x.a = Math.round(x.ty === "지출" ? x.n * sign : -x.n); delete x.n; }
    out.foreign = foreign; return out;
  }
  async function read(file, pw = "") {
    let b = new Uint8Array(await file.arrayBuffer());
    if (same([0xD0, 0xCF, 0x11, 0xE0], b)) b = await unlock(b, pw);
    if (!same([0x50, 0x4B, 3, 4], b)) { if (b.slice(0, 2000).some(x => x === 0)) throw fail("kind"); return toTx(csv(b)); }
    const l = unzipList(b); if (l.some(f => /xl\/workbook\.xml$/.test(f.name))) return toTx(await xlsx(l));
    const f = l.find(f => /\.xlsx$/i.test(f.name)) || l.find(f => /\.csv$/i.test(f.name)); if (!f) throw fail("kind");
    return read(new Blob([await unzip1(f, pw)]), pw);   // 압축 파일 안의 엑셀 (엑셀에도 비밀번호가 있으면 같은 것으로)
  }

  // ---- 공동 내역만 남기기 ----
  // 거래처 이름을 고르게: 괄호·숫자·기호·'(주)'·'자동이체'를 빼요. "○○관리비 12월분"과 "○○관리비 11월분"이 같은 이름이 돼요
  const norm = s => String(s).toLowerCase().replace(/㈜|주식회사|\(.*?\)|\d+\s*(월분?|년|회차?)/g, "").replace(/[\d\s\-_*.,/:#[\]()]+/g, "").replace(/(자동이체|자동납부|정기결제)$/g, "").slice(0, 40);
  const guessP = n => /카드|체크|페이/.test(n) && !/통장|계좌|입출금/.test(n) ? "card" : "bank";
  const BANKS = "신한|국민|kb|kb국민|nh|nh농협|농협|삼성|현대|롯데|하나|우리|bc|비씨|씨티|카카오|카카오뱅크|토스|토스뱅크|ibk|기업|광주|전북|수협|신협|새마을";
  const cardBill = r => /카드\s*(대금|결제\s*대금|이용\s*대금|값|결제$)|카드대금/.test(`${r.nm} ${r.c} ${r.c2}`) || new RegExp(`^(${BANKS})(공동)?카드$`).test(norm(r.nm));
  const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = Math.imul(a, 33) ^ s.charCodeAt(i); b = Math.imul(b, 31) + s.charCodeAt(i) | 0; } return ((a >>> 0) * 4096 + (b & 4095)).toString(36).padStart(9, "0").slice(-6); };
  function methods(tx) { const m = new Map(); for (const r of tx) if (r.p) m.set(r.p, (m.get(r.p) || 0) + 1); return [...m].map(([n, cnt]) => ({ n, cnt, p: guessP(n) })).sort((a, b) => b.cnt - a.cnt); }
  // shared = { 결제수단 이름: "bank" | "card" }. 여기 없는 결제수단(개인 것)의 줄은 돌려주지 않아요.
  // ty: out 지출(취소는 마이너스) | move 나간 이체(생활비에는 안 셈, 고정지출로는 지정할 수 있음) | bill 카드대금(정산이라 안 셈) | in 공동통장에 들어온 돈
  function joint(tx, shared) {
    const cnt = {}, all = tx.map(r => r.d).sort(), rows = [];
    for (const r of tx) {
      const p = shared[r.p]; if (!p) continue;
      const mv = /이체/.test(r.ty), ty = p === "bank" && cardBill(r) ? "bill" : p === "bank" && (r.ty === "수입" || (mv && r.a < 0)) ? "in" : mv ? "move" : "out";
      const key = norm(r.nm) || norm(r.c2) || "이름없음", k = `${r.d}|${r.a}|${key}`; cnt[k] = (cnt[k] || 0) + 1;
      rows.push({ d: r.d, ym: r.d.slice(0, 7), ty, c: r.c.slice(0, 20), nm: (r.nm || r.c2 || "이름 없음").replace(/\s+/g, " ").slice(0, 40), a: r.a, p, q: `${key}|${p}`, n: +(`${r.nm} ${r.m}`.match(/(\d{1,2})\s*개월/) || [])[1] || 0, h: hash(`${k}|${cnt[k]}`) });
    }
    return { rows, from: all[0], to: all.at(-1), foreign: tx.foreign || 0 };
  }
  window.BANKSALAD = { read, methods, joint };
})();
