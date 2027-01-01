// 정리한 은행 내역을 가족 저장소에 바로 넣기 (앱의 가계부 → 요약 → 불러오기와 같은 일을 여기에서 해요).
//   WOONG_FAMILY=yw-... node scripts/ledger-put.mjs 정리파일.json                      (보기만. 아무것도 쓰지 않아요)
//   WOONG_FAMILY=yw-... node scripts/ledger-put.mjs 정리파일.json --put --keep 폴더    (넣기 전 모습을 폴더에 남기고 넣어요)
//   WOONG_FAMILY=yw-... node scripts/ledger-put.mjs --undo 폴더/넣기전-....json         (그 파일을 넣기 전으로)
// 합치는 규칙과 담을 자리(가족 문서·달 문서)는 진짜 index.html 을 크롬으로 열어 그 안의 함수로 정해요. 앱과 따로 놀지 않게요.
// 연 앱은 인터넷에 닿지 않고, 읽기와 쓰기는 이 파일이 Firestore 에 직접 해요. 읽은 뒤에 누가 고쳤으면 쓰지 않고 다시 읽어요.
// 이 저장소는 공개라 금액, 거래처, 가족 코드는 찍지 않아요. --keep 폴더는 저장소 밖이어야 해요.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), EMU = process.env.FIRESTORE_EMULATOR_HOST || "", CODE = (process.env.WOONG_FAMILY || "").trim();
// Node 의 fetch 는 이 값이 있어야 프록시를 거쳐요
if (!EMU && (process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } }).status ?? 1);
const stop = m => { throw Object.assign(new Error(m), { plain: true }); };
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? "" : args.splice(i, 2)[1] || stop(`${k} 뒤에 자리를 적어 주세요`); }, flag = k => { const i = args.indexOf(k); if (i >= 0) args.splice(i, 1); return i >= 0; };
const cfgText = readFileSync(join(ROOT, "firebase-config.js"), "utf8"), cfg = k => (cfgText.match(new RegExp(`${k}:\\s*"([^"]+)"`)) || [])[1];
const PROJECT = process.env.FIREBASE_PROJECT || cfg("projectId"), KEY = cfg("apiKey"), DB = `projects/${PROJECT}/databases/(default)/documents`, FS = `${EMU ? `http://${EMU}` : "https://firestore.googleapis.com"}/v1/`, AUTH = "https://identitytoolkit.googleapis.com/v1/accounts";
const FAM = `${DB}/families/${CODE}`, docName = m => m ? `${FAM}/books/${m}` : FAM;

// ---------- Firestore REST ----------
let tok = "";
async function call(url, body) {
  let r; try { r = await fetch(url, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Referer: "https://leehc7381-prog.github.io/woong/", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { stop("저장소에 연결하지 못했어요"); }
  // 오류 글에는 문서 주소(가족 코드)나 내용이 들어 있을 수 있어서 종류만 찍어요
  const t = await r.text(); if (r.ok) return t ? JSON.parse(t) : {};
  let st = ""; try { const j = JSON.parse(t); st = (Array.isArray(j) ? j[0] : j).error?.status || ""; } catch {}
  throw Object.assign(new Error(`저장소가 거절했어요 (${r.status} ${/^[A-Z_]+$/.test(st) ? st : ""})`), { plain: true, code: r.status, st });
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const signIn = async () => { tok = EMU ? `${b64({ alg: "none" })}.${b64({ sub: "put", user_id: "put", aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: 1, exp: 9999999999, firebase: { sign_in_provider: "anonymous", identities: {} } })}.` : (await call(`${AUTH}:signUp?key=${KEY}`, { returnSecureToken: true })).idToken; };
const signOut = async () => { if (!EMU && tok) { const idToken = tok; tok = ""; await call(`${AUTH}:delete?key=${KEY}`, { idToken }).catch(() => {}); } };
const enc = v => v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : typeof v === "number" ? Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v } : typeof v === "boolean" ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : "arrayValue" in v ? (v.arrayValue.values || []).map(dec) : "integerValue" in v ? +v.integerValue : "doubleValue" in v ? +v.doubleValue : v.stringValue ?? v.booleanValue ?? v.timestampValue ?? null;
const same = (a, b) => { const c = v => Array.isArray(v) ? v.map(c) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, c(v[k])])) : v ?? null; return JSON.stringify(c(a)) === JSON.stringify(c(b)); };
const at = (o, p) => p.reduce((x, k) => x?.[k], o);

// 지금 저장소 모습: { docs: { "": 가족 문서, "2027-01": 달 문서 }, up: { 같은 열쇠: 마지막으로 바뀐 때 }, on: 달 문서를 쓰는지 }
async function read() {
  const docs = {}, up = {}; let on = true, f;
  try { f = await call(FS + FAM); } catch (e) { if (e.code === 404) stop("이 가족 코드로 된 자료가 없어요. 앱에서 가족 코드를 바꾸지 않았는지 봐 주세요"); throw e; }
  docs[""] = dec({ mapValue: { fields: f.fields } }); up[""] = f.updateTime;
  try { let page = ""; do { const r = await call(`${FS}${FAM}/books?pageSize=100${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`); for (const d of r.documents || []) { const m = d.name.split("/").at(-1); if (/^\d{4}-\d{2}$/.test(m)) { docs[m] = dec({ mapValue: { fields: d.fields } }); up[m] = d.updateTime; } } page = r.nextPageToken; } while (page); }
  catch (e) { if (e.code !== 403) throw e; on = false; }   // 새 보안 규칙을 게시하기 전이면 앱처럼 가족 문서에 담아요
  return { docs, up, on };
}
// plan = { 문서: [[자리, 값 (null 이면 지우기)]] }. 모두 한꺼번에 들어가고, 읽은 뒤에 바뀐 문서가 있으면 하나도 안 들어가요
const esc = k => /^[A-Za-z_]\w*$/.test(k) ? k : `\`${k.replace(/[\\`]/g, "\\$&")}\``;
const full = (m, p) => m ? p : ["growth", ...p];
function commit(plan, up) {
  const writes = Object.entries(plan).map(([m, l]) => { const o = {}; for (const [p, v] of l) if (v != null) { const ks = full(m, p); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] ||= {}); x[ks.at(-1)] = v; }
    return { update: { name: docName(m), fields: enc(o).mapValue.fields }, updateMask: { fieldPaths: l.map(([p]) => full(m, p).map(esc).join(".")) }, currentDocument: up[m] ? { updateTime: up[m] } : { exists: false } }; });
  return call(`${FS}${DB}:commit`, { writes });
}
const clash = e => ["ABORTED", "FAILED_PRECONDITION", "ALREADY_EXISTS", "NOT_FOUND"].includes(e.st);

// ---------- 인터넷 없이 연 앱 ----------
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
async function openApp() {
  const server = createServer((q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/$/, "/index.html"), f = join(ROOT, p), end = (t, b) => { r.writeHead(200, { "content-type": t }); r.end(b); };
    if (p === "/firebase-config.js") return end(MIME[".js"], ""); if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); }
    return end(MIME[extname(f)] || "application/octet-stream", p === "/index.html" ? readFileSync(f, "utf8").replace("const BOOK_FROM =", "window.__in = s => eval(s);\nconst BOOK_FROM =") : readFileSync(f)); });
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const url = `http://127.0.0.1:${server.address().port}/`;
  const exe = process.env.CHROME || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : ""), browser = await chromium.launch(exe ? { executablePath: exe } : { channel: "chrome" }), ctx = await browser.newContext({ timezoneId: "Asia/Seoul", locale: "ko-KR", serviceWorkers: "block" });
  await ctx.route(u => !u.href.startsWith(url), r => r.abort()); const page = await ctx.newPage(); await page.goto(`${url}#money`); await page.waitForSelector("#botIn");
  return { run: (f, x) => page.evaluate(([s, x]) => window.__in(`(${s})`)(x), [f.toString(), x]), close: async () => { await browser.close(); server.close(); } };
}
// 저장소 모습에 정리 파일을 합치면 어디에 무엇이 들어가는지 (앱의 ledParse → ledPut 과 같은 차례)
const planIn = ({ docs, on, text }) => {
  const { "": f, ...bk } = docs; famGrowth = f.growth || {}; books = bk; booksOn = on; growth = readGrowth(bookMerge(famGrowth, books));
  let r; try { r = ledParse(text); } catch (e) { return { err: e.message }; }
  const today = ymd(new Date()), ch = r.up && (growth.hset?.led !== today || growth.hset.ledTo !== r.to) ? { ...r.ch, "hset.led": today, "hset.ledTo": r.to } : r.ch, plan = bookPlan(ch);
  const big = docBytes(f) + sumBy(plan[""] || [], ([, v]) => docBytes(v)) > DOC_MAX - 60 * 1024 || Object.entries(plan).some(([m, l]) => m && docBytes(bk[m] || {}) + sumBy(l, ([, v]) => docBytes(v)) > DOC_MAX - 60 * 1024);
  const gap = must => { monSel.house = null; renderMoney(); const b = document.querySelector("#ledPot"); if (!b && must) throw new Error("요약 화면을 못 열었어요"); return /확인할 금액/.test(b?.textContent || ""); }, before = gap();
  for (const [p, v] of Object.entries(ch)) { const ks = p.split("."), last = ks.pop(); let o = growth; for (const k of ks) o = (o[k] ||= {}); if (v == null) delete o[last]; else o[last] = v; }
  return { plan, n: r.n, months: Object.keys(r.ch).filter(k => k.startsWith("led.")).map(k => mYm(k.slice(4))).sort(), to: r.to, big, before, after: gap(true) };
};

// 이미 저장된 값과 같은 것은 빼요 (통장 잔액은 같은 값이어도 앱이 다시 적어요)
const fresh = (plan, docs) => Object.fromEntries(Object.entries(plan).map(([m, l]) => [m, l.filter(([p, v]) => !same(at(docs[m], full(m, p)), v))]).filter(x => x[1].length));
const say = s => console.log(s);
async function put(file, keep, gapOk) {
  const text = readFileSync(file, "utf8"), app = await openApp();
  try {
    for (let i = 1; ; i++) {
      const st = await read(), r = await app.run(planIn, { ...st, text });
      if (r.err) stop(`정리 파일을 못 읽었어요. ${r.err}`);
      r.plan = fresh(r.plan, st.docs);
      say(`새 내역 ${r.n}건, 바뀌는 달 ${r.months.join(", ") || "없음"}, 마지막 내역 날 ${r.to}, 담는 곳 ${Object.keys(r.plan).map(m => m ? `달 문서 ${m}` : "가족 문서").join(", ") || "없음"}, 통장 잔액과 ${r.after ? "안 맞음" : "맞음"}`);
      if (!Object.keys(r.plan).length) return say("이미 다 들어 있어요");
      if (r.big) stop("저장소에 남은 자리가 모자라서 넣지 않았어요");
      if (r.after && !gapOk) stop(`넣으면 앱에 '확인할 금액'이 나와요${r.before ? " (지금도 나와 있어요)" : ""}. 빠진 내역을 먼저 찾아 주세요. 알고도 넣으려면 --gap-ok`);
      if (!keep) return say("보기만 했어요. 넣으려면 --put --keep 폴더");
      // 넣기 전 모습: 되돌릴 때 쓸 값과, 만일을 위한 가계부 전체
      const was = Object.fromEntries(Object.entries(r.plan).map(([m, l]) => [m, l.map(([p, v]) => [p, at(st.docs[m], full(m, p)) ?? null, v ?? null])]));
      mkdirSync(keep, { recursive: true }); const bak = join(keep, `넣기전-${new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 19).replace(/[T:]/g, "-")}.json`);
      const { "": f, ...bk } = st.docs; writeFileSync(bak, JSON.stringify({ "yw-put": 1, was, growth: f.growth || {}, books: bk }), { mode: 0o600, flag: "wx" }); JSON.parse(readFileSync(bak, "utf8"));
      if (process.env.PUT_PAUSE) await new Promise(r => setTimeout(r, +process.env.PUT_PAUSE));   // 시험용: 그사이 다른 휴대폰이 고치게
      try { await commit(r.plan, st.up); } catch (e) { if (clash(e) && i < 4) { unlinkSync(bak); say("그사이 다른 휴대폰이 고쳐서 다시 읽어요"); await new Promise(r => setTimeout(r, 1100)); continue; } throw e; }
      const now = await read(), bad = Object.entries(r.plan).some(([m, l]) => l.some(([p, v]) => !same(at(now.docs[m], full(m, p)), v))), again = await app.run(planIn, { ...now, text });
      if (bad || again.err || Object.keys(fresh(again.plan, now.docs)).length) stop(`넣은 뒤에 다시 읽어 보니 달라요. 되돌리기: --undo ${bak}`);
      return say(`넣었고, 다시 읽어 맞는 것을 확인했어요\n넣기 전 모습: ${bak}`);
    }
  } finally { await app.close(); }
}
async function undo(file) {
  const j = JSON.parse(readFileSync(file, "utf8")); if (j["yw-put"] !== 1) stop("넣기 전 모습 파일이 아니에요");
  const st = await read(), l = Object.entries(j.was).flatMap(([m, l]) => l.map(x => [m, ...x]));
  if (l.every(([m, p, a]) => same(at(st.docs[m], full(m, p)), a))) return say("이미 넣기 전 모습이에요");
  // 그 뒤에 또 바뀐 자리를 옛 값으로 덮으면 새 내역을 잃어요
  if (l.some(([m, p, , b]) => !same(at(st.docs[m], full(m, p)), b))) stop("넣은 뒤에 같은 자리가 또 바뀌어서 되돌리지 않았어요. 나중에 넣은 것부터 되돌려 주세요");
  const plan = {}; for (const [m, p, a] of l) (plan[m] ||= []).push([p, a]); await commit(plan, st.up);
  const now = await read(); if (!l.every(([m, p, a]) => same(at(now.docs[m], full(m, p)), a))) stop("되돌린 뒤에 다시 읽어 보니 달라요"); say("넣기 전으로 되돌렸어요");
}

try {
  const back = opt("--undo"), go = flag("--put"), keep = opt("--keep"), gapOk = flag("--gap-ok");
  if (!/^yw-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(CODE)) stop("환경 변수 WOONG_FAMILY 가 비었거나 모양이 달라요 (앱 설정의 가족 코드)");
  if (!back && args.length !== 1) stop("정리 파일 하나를 적어 주세요"); if (go !== !!keep) stop("--put 과 --keep 폴더는 같이 적어 주세요");
  if (keep) { const r = relative(resolve(ROOT), resolve(keep)); if (!r || !(r.startsWith("..") || isAbsolute(r))) stop("--keep 폴더는 저장소 밖이어야 해요 (저장소가 공개예요)"); }
  await signIn(); await (back ? undo(back) : put(args[0], keep, gapOk));
} catch (e) { console.error(e.plain ? e.message : `멈췄어요: ${String(e.message).replaceAll(CODE || "\0", "***").split("\n")[0].slice(0, 200)}`); process.exitCode = 1; }
finally { await signOut(); }
