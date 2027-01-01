// 앱 시험: node scripts/test-app.mjs (PR 마다 .github/workflows/test.yml 이 돌려요)
// 진짜 index.html 을 크롬으로 열고 시계를 정해진 시각에 맞춘 뒤, 비서에게 말하고 저장된 기록을 봐요.
// 진짜 가족 저장소·제미나이·구글 캘린더에는 연결하지 않아요. 제미나이와 구글은 흉내 낸 답을 주고, 두 폰 시험은 Firestore 에뮬레이터로 해요
// (FIRESTORE_EMULATOR_HOST 가 있을 때만. 여는 법은 scripts/test-rules.mjs 위쪽).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer((q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/$/, "/index.html"), f = join(ROOT, p);
  if (p === "/firebase-config.js") { r.writeHead(200, { "content-type": "text/javascript" }); return r.end(""); }   // 가족 저장소 없이 이 휴대폰에만 저장
  const opt = new URL(q.url, "http://x").searchParams;
  if (opt.has("inside")) { let h = readFileSync(f, "utf8").replace("const BOOK_FROM =", "window.__in = s => eval(s);\nconst BOOK_FROM ="); if (opt.has("nobooks")) h = h.replaceAll('collection("books")', 'collection("nobooks")'); r.writeHead(200, { "content-type": "text/html" }); return r.end(h); }
  if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f));
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;
const exe = process.env.CHROME || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : "");
const browser = await chromium.launch(exe ? { executablePath: exe } : { channel: "chrome" });

// now = 한국 시각, birth = 생일, ls = 휴대폰에 미리 있던 값, gemini = 제미나이 답을 만드는 함수(요청 글 → 답 객체)
// fam = 가족 문서를 쓸 때의 에뮬레이터 프로젝트 이름, cal = 구글 캘린더 흉내(newCal)
const EMU = process.env.FIRESTORE_EMULATOR_HOST || "", CODE = "yw-aaaa-bbbb-cccc", CAL_ID = "testcal@group.calendar.google.com";
const enc = v => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : "integerValue" in v ? +v.integerValue : v.stringValue ?? v.booleanValue ?? v.doubleValue;
const famUrl = p => `http://${EMU}/v1/projects/${p}/databases/(default)/documents/families/${CODE}`, OWN = { Authorization: "Bearer owner", "Content-Type": "application/json" };
// 지난 시험에서 남은 것을 비우고 가족 문서를 새로 둬요.
const famPut = async (p, d) => { await fetch(`http://${EMU}/emulator/v1/projects/${p}/databases/(default)/documents`, { method: "DELETE" }); assert.equal((await fetch(famUrl(p), { method: "PATCH", headers: OWN, body: JSON.stringify({ fields: enc(d).mapValue.fields }) })).status, 200); };
const famGet = async p => dec({ mapValue: { fields: (await (await fetch(famUrl(p), { headers: OWN })).json()).fields } });
// 구글 캘린더 흉내: 고친 순서(seq)를 동기화 토큰으로 써요. 지운 일정은 cancelled 로 남아요.
function newCal() {
  const evs = {}; let seq = 0;
  const put = (id, e) => { evs[id] = { ...e, id, seq: ++seq }; return evs[id]; };
  return { evs, put, del: id => put(id, { status: "cancelled" }), live: () => Object.values(evs).filter(e => e.status !== "cancelled"),
    handle(method, url, body) {
      const id = url.pathname.split("/events")[1]?.slice(1) || "", st = +url.searchParams.get("syncToken") || 0;
      if (method === "GET") return [200, { summary: "지한이", items: Object.values(evs).filter(e => e.seq > st && (st || e.status !== "cancelled")), nextSyncToken: String(seq || 1) }];
      if (method === "POST") return evs[body.id] ? [409, {}] : [200, put(body.id, body)];
      if (!evs[id]) return [404, {}];
      if (method === "DELETE") { put(id, { status: "cancelled" }); return [204]; }
      return [200, put(id, body)];
    } };
}
async function open(now, { birth = "2026-12-15", ls = {}, gemini, lite = false, fam = "", cal = null, inside = false, noBooks = false } = {}) {
  const ctx = await browser.newContext({ timezoneId: "Asia/Seoul", locale: "ko-KR", serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(), sent = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(u => !u.href.startsWith(URL0), route => {
    const u = route.request().url();
    if (fam && u.startsWith(`http://${EMU}`)) return route.continue();
    if (fam && /identitytoolkit|securetoken/.test(u)) {
      const b = o => Buffer.from(JSON.stringify(o)).toString("base64url"), idToken = `${b({ alg: "none" })}.${b({ sub: "u1", user_id: "u1", aud: fam, iss: "https://securetoken.google.com/" + fam, iat: 1, exp: 9999999999, firebase: { sign_in_provider: "anonymous", identities: {} } })}.`;
      return route.fulfill({ json: /lookup/.test(u) ? { users: [{ localId: "u1" }] } : { idToken, refreshToken: "r", expiresIn: "3600", localId: "u1", id_token: idToken, refresh_token: "r", expires_in: "3600", user_id: "u1" } });
    }
    if (cal && u.startsWith("https://www.googleapis.com/calendar/")) {
      const [status, json] = cal.handle(route.request().method(), new URL(u), route.request().postDataJSON());
      return status === 204 ? route.fulfill({ status, headers: { "access-control-allow-origin": "*" } }) : route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } });
    }
    if (!/generativelanguage/.test(u) || !gemini) return route.abort();
    if (route.request().method() === "GET") return route.fulfill({ json: { models: ["gemini-9-flash", ...(lite ? ["gemini-9-flash-lite"] : [])].map(m => ({ name: "models/" + m, supportedGenerationMethods: ["generateContent"] })) } });
    const body = route.request().postData() || ""; sent.push(body);
    const g = gemini(body, u); if (g === "멈춤") return;   // 답이 오지 않는 제미나이
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(g) }] } }] } });
  });
  if (fam) await page.route("**/firebase-config.js", route => route.fulfill({ contentType: "text/javascript", body: `window.FIREBASE_CONFIG = { apiKey: "x", projectId: "${fam}" };
    { const f = firebase.initializeApp; firebase.initializeApp = c => { const a = f.call(firebase, c); firebase.firestore().useEmulator("${EMU.split(":")[0]}", ${EMU.split(":")[1]}); return a; }; }` }));
  // inside = 시험이 앱 안쪽 함수와 값을 바로 볼 수 있게 구멍 하나를 내요. noBooks = 새 규칙을 게시하기 전처럼 달 문서를 규칙이 거부하게 해요
  if (inside) {
    const ev = page.evaluate.bind(page), wf = page.waitForFunction.bind(page), on = ([s, x]) => window.__in(`(${s})`)(x);
    page.evaluate = (f, x) => ev(on, [f.toString(), x]); page.waitForFunction = f => wf(on, [f.toString()]);
  }
  if (cal) await page.addInitScript(() => { window.google = { accounts: { oauth2: { hasGrantedAllScopes: () => true, initTokenClient: o => ({ requestAccessToken: () => o.callback({ access_token: "t", expires_in: 3600, scope: "https://www.googleapis.com/auth/calendar.events" }) }) } } }; });
  await page.clock.install({ time: new Date(now + ":00+09:00") });
  await page.addInitScript(o => { for (const [k, v] of Object.entries(o)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { ...(fam ? { "yw.family": CODE } : { "yw.birth": birth }), "yw.ledSort": "cat" /* 묶음을 다루는 시험이 많아서. 처음 차례(최신순)는 따로 시험해요 */, ...(gemini ? { "yw.geminiKey": "test-key" } : {}), ...ls });
  await page.goto(URL0 + (inside ? `?inside=1${noBooks ? "&nobooks=1" : ""}` : "")); await page.waitForSelector("#botIn");
  const recs = () => page.evaluate(() => Object.entries(JSON.parse(localStorage.getItem("yw.care") || "{}")).flatMap(([d, day]) => Object.values(day).map(e => ({ d: d.slice(1), ...e }))).sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t)));
  // 화면에 "null" 같은 글자가 새어 나오지 않았는지
  const stray = () => page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) if (/^(null|undefined|NaN|\[object Object\])$/.test(w.currentNode.data.trim()) && w.currentNode.parentElement.tagName !== "SCRIPT") l.push(w.currentNode.parentElement.outerHTML.slice(0, 120)); return l; });
  const last = () => page.locator("#botMsgs .am").last().innerText();
  const say = async t => { await page.fill("#botIn", t); await page.click("#botBtn"); await page.waitForFunction(() => !document.querySelector("#botMsgs .working")); return last(); };
  const tap = async t => { await page.locator("#botMsgs .asks button", { hasText: t }).last().click(); return last(); };
  return { page, ctx, sent, errors, recs, last, say, tap, stray, close: async () => { assert.deepEqual(errors, []); assert.deepEqual(await stray(), []); await ctx.close(); } };
}
// 알림창 (설정 옆 종) 열기·닫기
const noti = async p => { if (await p.isHidden("#notiSheet")) await p.click("#notiBtn"); await p.waitForSelector("#notiSheet:not([hidden])"); };
const notiX = async p => { await p.click("#notiX"); await p.waitForSelector("#notiSheet", { state: "hidden" }); };
// 설정에서 고른 탭의 설정으로
const goSet = async (p, t) => { if (await p.isHidden("#setView")) await p.click("#setBtn"); await p.click(`#setSeg button:text-is('${t}')`); };
// 비서 + 메뉴에서 이름으로 고르기
const plus = async (p, x) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.click("#botPlus"); await p.click(`#botAdd button >> text=/^${x}$/`); };
const ADD = "일정", later = async p => { await plus(p, ADD); await p.click("#sheet .seg button:text-is('나중에 할 일')"); };
// 비서 + → 가계부 → 종류
const led = async (p, k) => { await plus(p, "가계부"); if (k === "입금" && !await p.locator("#ledKind").count()) return; await p.click(`#ledKind button:text-is('${k}')`); };
let n = 0, bad = 0;
const only = process.argv[2];
const t = async (name, fn) => {
  if (only && !name.includes(only)) return;
  try { await fn(); n++; console.log("ok -", name); } catch (e) { bad++; console.log("실패 -", name, "\n", e.message); }
};
const OLD = "2026-08-01";   // 생후 3개월은 넘고 6개월은 안 된 생일

await t("붙여 둔 꿀팁이 꿀팁 탭 맨 위에 보이고, 누르면 주제별로 열려요", async () => {
  const a = await open("2026-12-26T14:30"), p = a.page; await p.evaluate(() => { location.hash = "#tips"; });
  await p.waitForSelector("#pins .pin"); assert.match(await p.innerText("#pins"), /퇴원 안내문/);
  assert.equal(await p.evaluate(() => document.querySelector("#tipsView").firstElementChild.id), "pins"); assert.doesNotMatch(await p.innerText("#list"), /퇴원 안내문/);
  await p.fill("#q", "쇄골"); await p.waitForSelector("#list .tcard:has-text('퇴원 안내문')"); assert.equal(await p.isVisible("#pins"), false); await p.fill("#q", "");
  await p.click("#pins .pin"); await p.waitForSelector("#sheet .blk.warn:has-text('38도 이상')"); assert.match(await p.innerText("#sheet"), /냉장한 모유는 48시간/); await a.close();
  const b = await open("2027-06-26T14:30"); await b.page.evaluate(() => { location.hash = "#tips"; }); await b.page.waitForSelector("#list .tcard"); assert.equal(await b.page.isVisible("#pins"), false); await b.close();
});
await t("설정은 탭별로 나뉘고, 보고 있던 탭의 설정부터 열려요", async () => {
  const a = await open("2026-12-26T14:30"), p = a.page, on = () => p.innerText('#setSeg [aria-pressed="true"]'), body = () => p.innerText("#setView .setb");
  await p.setViewportSize({ width: 360, height: 780 });
  for (const [tab, name, has] of [["#tabHome", "홈", /대표 사진[\s\S]*우리 기념일[\s\S]*알림/], ["#tabCal", "일정", /교대근무 설정[\s\S]*일정 휴지통[\s\S]*지한이 캘린더 ID/], ["#tabMoney", "가계부", /목표 생활비/], ["#tabGrow", "기록", /접종·검진 날을 구글 캘린더/], ["#tabTips", "꿀팁", /자동 수집 꿀팁[\s\S]*구글 검색/]]) {
    await p.click(tab); await p.click("#setBtn"); await p.waitForSelector("#setSeg"); assert.equal(await on(), name); assert.match(await body(), has); assert.doesNotMatch(await body(), /화면 테마|제미나이 API 키/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#setSeg button")].every(b => b.scrollWidth <= b.clientWidth)), name);
  }
  await goSet(p, "공통"); for (const x of ["화면 테마", "가족 공유", "제미나이 API 키", "지한이 생일", "백업"]) assert.match(await body(), new RegExp(x));
  // 답은 누른 묶음 안에
  await p.click(".blk:has(#bdayIn) button"); await p.waitForSelector(".blk:has(#bdayIn) #aiStatus:has-text('생일을 저장했어요')");
  // 창에서 고치면 줄의 값이 바로 바뀌어요
  await goSet(p, "가계부"); await p.click("#setRows .lgo:has-text('목표 생활비')"); await p.fill("#lgA", "1500000"); await p.click("#mForm button[type=submit]"); await p.waitForSelector("#setRows .lgo:has-text('1,500,000원')");
  // 달력 아래에는 색 안내만
  await p.click("#tabCal"); assert.equal(await p.locator(".calfoot button").count(), 0); await a.close();
});
await t("투약 창: 약 이름을 바로 적고, 해열제는 이름에서 성분을 알아보고, 모르는 해열제만 성분을 물어요", async () => {
  const go = async o => { const a = await open("2026-12-29T14:30", o); await plus(a.page, "투약"); await a.page.waitForSelector("#hfNm"); return a; };
  let a = await go(), p = a.page; const warn = async () => await p.isVisible("#hfWarn") ? p.innerText("#hfWarn") : "", ask = () => p.isVisible("#hfFv");
  assert.equal(await p.locator("#hForm button:text-is('다른 약')").count(), 0); assert.equal(await warn(), ""); assert.equal(await ask(), false);
  // 해열제가 아니면 아무것도 안 물어요
  for (const nm of ["유산균", "비타민D", "콜대원 콧물", "케토티펜 시럽"]) { await p.fill("#hfNm", nm); assert.equal(await warn(), "", nm); assert.equal(await ask(), false, nm); }
  // 신생아: 아는 해열제는 안 묻고 경고만, 성분을 모르는 해열제는 물어요
  for (const [nm, q] of [["타이레놀", false], ["세토펜", false], ["부루펜", false], ["맥시부펜", false], ["챔프이부펜", false], ["챔프", true], ["콜대원", true], ["해열제", true], ["애니펜시럽", true]]) { await p.fill("#hfNm", nm); assert.match(await warn(), /생후 3개월 전/, nm); assert.equal(await ask(), q, nm); }
  await p.fill("#hfNm", "챔프"); await p.click("#hfFv [data-fv=ibu]"); await p.click("#hForm button[type=submit]"); await p.waitForSelector("#sheet", { state: "hidden" }); assert.deepEqual((await a.recs()).map(x => x.nm), ["챔프 (이부프로펜)"]);
  // 성분을 고른 뒤 이름을 유산균으로 바꾸면 성분은 안 붙어요
  await plus(p, "투약"); await p.fill("#hfNm", "챔프"); await p.click("#hfFv [data-fv=acet]"); await p.fill("#hfNm", "유산균"); await p.click("#hForm button[type=submit]"); await p.waitForSelector("#sheet", { state: "hidden" }); assert.deepEqual((await a.recs()).map(x => x.nm).sort(), ["유산균", "챔프 (이부프로펜)"]);
  await a.close();
  // 3~6개월: 이부프로펜 계열만 경고, 성분을 고르면 경고도 따라 바뀌어요. 전에 먹인 같은 약은 그때 양에서 시작해요
  a = await go({ birth: OLD, ls: { "yw.care": JSON.stringify({ d20261228: { e1: { k: "med", t: "10:00", nm: "타이레놀", ds: "3ml" } } }) } }); p = a.page;
  await p.fill("#hfNm", "맥시부펜"); assert.match(await warn(), /생후 6개월부터/); await p.fill("#hfNm", "챔프"); assert.match(await warn(), /어떤 해열제인지 몰라서/);
  await p.click("#hfFv [data-fv=ibu]"); assert.match(await warn(), /생후 6개월부터/); await p.click("#hfFv [data-fv=acet]"); assert.equal(await warn(), "");
  const ds = v => p.waitForFunction(v => (document.querySelector("#hfDs .twcol")?.getAttribute("aria-valuetext")) === v, v), beat = () => p.waitForTimeout(250);
  await p.fill("#hfNm", "타이레놀"); await ds("3"); await beat(); assert.equal(await p.evaluate(() => document.querySelector("#hfDs").value), "3ml"); await p.fill("#hfNm", "유산균"); await ds("안 적음"); await beat();
  // 전에 먹인 양이 저장까지 가요
  await p.fill("#hfNm", "타이레놀"); await ds("3"); await beat(); await p.click("#hForm button[type=submit]"); await p.waitForSelector("#sheet", { state: "hidden" }); assert.deepEqual((await a.recs()).filter(x => x.nm === "타이레놀").map(x => x.ds), ["3ml", "3ml"]);
  await a.close();
});
await t("비서 +에 보는 탭의 추가가 모여 있고, 통합 창 하나로 할 일·일정·접종·검진·병원을 넣어요", async () => {
  const a = await open("2026-12-29T14:30"), p = a.page, items = async () => { await p.click("#botPlus"); const l = await p.locator("#botMenu button:visible").allInnerTexts(); await p.click("#botPlus"); return l.map(x => x.trim().split("\n")[0]); };
  const file = "사진·파일 올리기", five = [ADD, "투약", "일기", "가계부", file], kind = k => p.click(`#addKind button:text-is('${k}')`), on = () => p.innerText("#addKind [aria-pressed=true]"), save = async () => { await p.click("#sheet form button[type=submit]"); await p.waitForSelector("#sheet", { state: "hidden" }); };
  const st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events"))), won = () => p.innerText("#ledKind [aria-pressed=true]");
  // 어느 탭에서나 같은 다섯 줄, 꿀팁 탭에는 꿀팁 넣기가 하나 더. 보던 탭에 맞는 종류로 열려요
  for (const [tab, k] of [["#tabHome", "할 일"], ["#tabCal", "일정"], ["#tabMoney", "할 일"], ["#tabGrow", "할 일"], ["#tabTips", "할 일"]]) { await p.click(tab); assert.deepEqual(await items(), tab === "#tabTips" ? ["꿀팁 영상·글", ...five] : five); await plus(p, ADD); assert.equal(await on(), k); await p.click("#sheet .x"); }
  await plus(p, "꿀팁 영상·글"); await p.waitForSelector("#vidBtn"); await p.click("#sheet .x");
  await plus(p, "일기"); await p.waitForSelector("#diaryT"); await p.click("#sheet .x");
  await plus(p, "투약"); assert.deepEqual(await p.locator("#hForm .medadd button").allInnerTexts(), ["📷 약봉투 찍기", "앨범에서 고르기", "직접 등록"]); assert.equal(await p.locator("#hForm input[type=file][capture]").count(), 1);
  await p.fill("#hfNm", "유산균"); await save(); assert.deepEqual((await a.recs()).map(x => x.nm), ["유산균"]);
  // 일정: 종류를 바꿔도 적던 이름과 날짜가 따라가요
  await p.click("#tabHome"); await plus(p, ADD); assert.equal(await on(), "할 일"); await p.fill("#todoNew", "장모님 오시는 날"); await p.click("#sheet .seg button:text-is('나중에 할 일')"); await p.fill("#sheet .due input", "2027-01-03"); await kind("일정");
  assert.deepEqual([await p.inputValue("#aeT"), await p.inputValue("#aeD")], ["장모님 오시는 날", "2027-01-03"]); await p.click("#sheet button:text-is('여러 날')"); await p.fill("#aeE", "2027-01-04"); await save();
  let e = Object.values((await st()).events); assert.equal(e.length, 1); assert.deepEqual([e[0].title, e[0].d, e[0].d2, e[0].who], ["장모님 오시는 날", "2027-01-03", "2027-01-04", "all"]);
  // 할 일에 BCG라고 적다가 접종·검진으로 바꾸면 BCG가 골라져 있고, 두 가지를 한 번에 예약해요
  await plus(p, ADD); await p.fill("#todoNew", "BCG 접종"); await kind("접종·검진"); assert.deepEqual(await p.locator("#sheet .chips [aria-pressed=true]").allInnerTexts(), ["BCG 접종"]);
  await p.click("#sheet .chips button:text-is('1차 영유아검진')"); await p.fill("#avD", "2027-01-05"); await p.fill("#avP", "서구보건소"); await save();
  const bcg = () => p.locator("#homeView .todos li:has-text('BCG')").count(); assert.equal(await bcg(), 1); assert.deepEqual(Object.values((await st()).events).filter(x => x.d === "2027-01-05").map(x => x.title).sort(), ["1차 영유아검진 (서구보건소)", "BCG 접종 (서구보건소)"]);
  // 다시 넣어도 그 예약의 날만 바뀌어요
  await plus(p, ADD); await kind("접종·검진"); await p.click("#sheet .chips button:text-is('BCG 접종')"); assert.match(await p.innerText("#sheet .lnks"), /지금 예약은/); await p.fill("#avD", "2027-01-06"); await save();
  assert.equal(await bcg(), 1); e = Object.values((await st()).events).filter(x => /BCG/.test(x.title)); assert.deepEqual(e.map(x => x.d), ["2027-01-06"]);
  // 고르지 않으면 저장하지 않고 알려요. 병원도 같은 창에서
  await plus(p, ADD); await kind("접종·검진"); await p.click("#sheet form button[type=submit]"); assert.match(await p.innerText("#sheet .lnks"), /골라 주세요/); await kind("병원"); await p.fill("#hbNm", "튼튼소아과"); await p.fill("#hbD", "2027-01-08"); await save();
  assert.equal(Object.keys((await st()).events).filter(k => k.startsWith("hv")).length, 1);
  await p.setViewportSize({ width: 360, height: 780 }); await plus(p, ADD); assert.ok(await p.evaluate(() => [...document.querySelectorAll("#addKind button")].every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight < 60))); await a.close();
});
await t("비서: 제목 한 줄과 목록은 제미나이 없이 한 줄이 할 일 하나로 들어가요", async () => {
  const TD = p => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem("yw.events") || "{}").todo || {}).filter(v => !v.c).sort((a, b) => a.at - b.at));
  const run = async (text, pick) => { const a = await open("2026-12-29T13:00", { gemini: () => ({ reply: "제미나이", actions: [] }) }), r = await a.say(text); if (pick) await a.tap(pick); const l = (await TD(a.page)).map(v => [v.x, v.d || "", v.m || ""]), n = a.sent.length; await a.close(); return { r, l, n, x: l.map(v => v[0]) }; };
  const DO = ["화장실(욕조, 세면대, 바닥) 청소", "냉장고 음쓰처리", "창문 틀 청소", "러그 먼지털기", "싱크대, 주방 청소", "바닥 스팀 청소", "트립트랩 먼지 털기", "아기침대 먼지 털기", "기갈대 먼지 청소", "택배 정리"];
  const GO = ["손톱가위", "네일트리머(오늘 택배 도착 예정)", "내 팬티(임산부용 말고 일반)"], GOT = ["손톱가위 챙기기", "네일트리머 챙기기(오늘 택배 도착 예정)", "내 팬티 챙기기(임산부용 말고 일반)"];
  let o = await run("ㅇ 해야할일\n" + DO.join("\n"), "오늘 할 일"); assert.match(o.r, /10개를 어디에/); assert.deepEqual(o.l, DO.map(x => [x, "2026-12-29", ""])); assert.equal(o.n, 0);
  o = await run("ㅇ 챙겨올거\n" + GO.join("\n"), "나중에 할 일"); assert.deepEqual(o.l, GOT.map(x => [x, "", ""])); assert.equal(o.n, 0);
  for (const s of [`할일에 추가해줘 \n${GO.join("\n")}\n\n하고 각문단에 챙기기를 넣고싶어`, `할 일에 추가해줘, 각각 뒤에 챙기기 붙여줘\n${GO.join("\n")}`, `할 일에 추가해줘\n${GO.join("\n")}\n각 항목 뒤에 '챙기기' 붙여줘`, `챙길 것\n${GO.join("\n")}\n할 일에 넣어줘`]) { o = await run(s, "나중에 할 일"); assert.deepEqual(o.x, GOT, s); assert.equal(o.n, 0); }
  o = await run(`할 일에 추가해줘\n${GO.join("\n")}`, "나중에 할 일"); assert.deepEqual(o.x, GO);
  // 두 묶음을 한 번에, 오늘이라고 쓰면 묻지 않아요
  o = await run("ㅇ 오늘 해야할일\n택배 정리\n분유 살 거\n\nㅇ 내일 챙겨갈거\n1. 유축기\n2. 기저귀 가방 챙기기"); assert.deepEqual(o.l, [["택배 정리", "2026-12-29", ""], ["분유 살 거", "2026-12-29", ""], ["유축기 챙기기", "2026-12-30", ""], ["기저귀 가방 챙기기", "2026-12-30", ""]]);
  o = await run("살 거:\n- 기저귀\n- 젖병(큰 것)", "나중에 할 일"); assert.deepEqual(o.x, ["기저귀 사기", "젖병 사기(큰 것)"]);
  o = await run("해야할일\n1/5까지 서류 내기\n청소", "오늘 할 일"); assert.deepEqual(o.l, [["서류 내기", "2027-01-05", ""], ["청소", "2026-12-29", ""]]);
  o = await run("소아과에 물어볼 거\n황달 수치\n분유 언제 바꿔요?", "나중에 할 일"); assert.deepEqual(o.l, [["황달 수치 물어보기", "", "소아과에 물어볼 거"], ["분유 언제 바꿔요?", "", "소아과에 물어볼 거"]]);
  // 지시문마다 맞는 말이 붙고, 제목마다 따로. 이미 적힌 말은 두 번 붙지 않아요
  o = await run("해야할일\n창문 틀 청소\n택배 정리\n챙길것\n손톱가위\n유축기 챙기기\n살것\n기저귀\n분유 사기\n버릴 거\n헌 이불(큰 것)\n주문할 것\n물티슈\n젖병 주문\n넣을 것\n양말\n사야할거\n로션", "나중에 할 일");
  assert.deepEqual(o.l, ["창문 틀 청소", "택배 정리", "손톱가위 챙기기", "유축기 챙기기", "기저귀 사기", "분유 사기", "헌 이불 버리기(큰 것)", "물티슈 주문하기", "젖병 주문", "양말 넣기", "로션 사기"].map(x => [x, "", ""]));
  o = await run("집에서 가져갈 거\n담요", "나중에 할 일"); assert.deepEqual(o.l, [["담요 가져가기", "", "집에서 가져갈 거"]]);
  o = await run("할것\n창문 틀 청소\n분유 살 거\n빨래", "나중에 할 일"); assert.deepEqual(o.l, ["창문 틀 청소", "분유 살 거", "빨래"].map(x => [x, "", ""]));
  o = await run("ㅇ 해야할일\n" + DO.join("\n") + "\nㅇ 챙겨올거\n" + GO.join("\n"), "오늘 할 일"); assert.deepEqual(o.x, [...DO, ...GOT]);
  // 30개가 넘으면 못 넣은 것을 말해 줘요
  o = await run("오늘 할 일\n" + Array.from({ length: 32 }, (_, i) => `일감${i + 1}`).join("\n")); assert.equal(o.l.length, 30); assert.match(o.r, /2개는 못 넣었어요.*일감31, 일감32/);
  // 목록이 아닌 말은 그대로
  o = await run("오늘 할 일\n알려줘"); assert.equal(o.l.length, 0);
  for (const s of ["오늘 먹은 거\n분유 80\n모유", "오늘 일\n힘들었어", "챙겨올거"]) { o = await run(s); assert.equal(o.l.length, 0, s); assert.equal(o.n, 1, s); }
});
await t("비서: 제미나이가 답하지 않으면 빠른 모델로 다시 묻고, 그래도 없으면 1분 안에 멈추고 글을 돌려줘요", async () => {
  const Q = "지한이 황달은 언제쯤 없어질까 궁금해", go = async a => { await a.page.fill("#botIn", Q); await a.page.click("#botBtn"); await a.page.waitForSelector("#botMsgs .working"); while (!a.sent.length) await new Promise(r => setTimeout(r, 20)); };
  let a = await open("2026-12-29T13:00", { lite: true, gemini: (b, u) => /lite/.test(u) ? { reply: "보통 2주쯤이에요.", actions: [] } : "멈춤" }), p = a.page;
  await go(a); await p.clock.runFor(26000); await p.waitForSelector("#botMsgs .am:has-text('보통 2주쯤')"); assert.equal(await p.isVisible("#botMsgs .working"), false); assert.equal(a.sent.length, 2); await a.close();
  a = await open("2026-12-29T13:00", { lite: true, gemini: () => "멈춤" }); p = a.page;
  await go(a); await p.clock.runFor(26000); await p.waitForSelector("#botMsgs .working:has-text('더 빠른 모델')"); while (a.sent.length < 2) await new Promise(r => setTimeout(r, 20));
  await p.clock.runFor(35000); await p.waitForFunction(() => !document.querySelector("#botMsgs .working")); assert.match(await a.last(), /멈췄어요/); assert.equal(await p.inputValue("#botIn"), Q); assert.equal(await p.isEnabled("#botBtn"), true); await a.close();
  // 그만하기를 눌러도 글이 돌아오고, 뒤에서 더 묻지 않아요
  a = await open("2026-12-29T13:00", { lite: true, gemini: () => "멈춤" }); p = a.page;
  await go(a); await p.click("#botMsgs button:has-text('그만하기')"); assert.equal(await p.inputValue("#botIn"), Q); await p.clock.runFor(70000); assert.equal(a.sent.length, 1); await a.close();
});
await t("뒤로 가기는 열린 팝업만 닫고, 화면은 그대로 둬요", async () => {
  const a = await open("2026-12-26T14:30"), p = a.page, back = () => p.evaluate(() => history.back()), hid = s => p.waitForSelector(s, { state: "hidden" }), step = () => p.evaluate(() => [history.state?.pop || 0, location.hash]);
  await p.click("#tabTips"); await p.click("#list .tcard"); await p.waitForSelector("#sheet .detail"); assert.deepEqual(await step(), [1, "#tips"]);
  await back(); await hid("#sheet"); assert.deepEqual(await step(), [0, "#tips"]);
  // ✕ 로 닫으면 남은 걸음도 치워서, 다음 뒤로 가기가 헛돌지 않아요
  await p.click("#list .tcard"); await p.click("#sheet .x"); await hid("#sheet"); await p.clock.runFor(300); await p.waitForFunction(() => !history.state?.pop);
  await back(); await p.waitForSelector("#homeView:not([hidden])");
  // 팝업 위에 팝업: 위에 있는 것부터 하나씩
  await p.click("#tabCal"); await p.click("#calGrid [data-d='2026-12-26'], #calGrid button:has-text('26')"); await p.waitForSelector("#calSheet:not([hidden])");
  await p.evaluate(() => document.querySelector("#botPlus").click()); await p.waitForFunction(() => history.state?.pop === 2);
  await back(); await p.waitForFunction(() => document.querySelector("#calSheet").hidden || document.querySelector("#botMenu").hidden); await p.waitForFunction(() => history.state?.pop === 1);
  await back(); await hid("#calSheet"); await hid("#botMenu"); assert.deepEqual(await step(), [0, "#cal"]);
  // + 메뉴를 연 채 다른 탭을 누르면 그 탭으로 가고, 되돌아오지 않아요
  await p.click("#botPlus"); await p.waitForFunction(() => history.state?.pop === 1); await p.click("#tabTips"); await p.clock.runFor(600); await p.waitForTimeout(100);
  assert.deepEqual(await step(), [0, "#tips"]); assert.equal(await p.isVisible("#botMenu"), false); await a.close();
});
await t("팝업 안의 것은 화면 너비를 넘지 않아요 (글 칸이 넓은 휴대폰 글꼴)", async () => {
  for (const skin of ["", "clay"]) {
    const a = await open("2026-12-26T14:30", { ls: { "yw.skin": skin } }), p = a.page; await p.setViewportSize({ width: 360, height: 780 });
    await p.click("#tabTips"); await p.click("#list .tcard:has-text('재채기')"); await p.waitForSelector("#sheet .detail");
    const [w, x] = await p.evaluate(() => { document.querySelector("#sheet .chat textarea").cols = 60; const s = document.querySelector("#sheet"); return [s.scrollWidth, document.querySelector("#sheet .x").getBoundingClientRect().right]; });
    assert.ok(w <= 360 && x <= 350, `${skin} ${w} ${x}`); await a.close();
  }
});
await t("1. 오전/오후가 없는 시각은 지금보다 앞선 가장 가까운 시각", async () => {
  for (const [now, text, d, tm] of [
    ["2026-12-22T16:00", "3시에 분유 80 먹였어", "20261222", "15:00"],
    ["2026-12-22T04:00", "3시에 분유 80 먹였어", "20261222", "03:00"],
    ["2026-12-22T13:00", "11시에 분유 80 먹였어", "20261222", "11:00"],
    ["2026-12-22T00:30", "11시에 분유 80", "20261221", "23:00"],
    ["2027-01-01T00:30", "11시에 대변 봤어", "20261231", "23:00"],
    ["2026-12-22T16:00", "1시간 전에 분유 80 먹였어", "20261222", "15:00"],
    ["2026-12-22T16:00", "오전 3시에 분유 80 먹였어", "20261222", "03:00"],
    ["2026-12-22T16:00", "2시에 체온 37.2", "20261222", "14:00"],
    ["2026-12-22T16:00", "2시에 소아과 다녀왔어", "20261222", "14:00"],
  ]) {
    const a = await open(now); const said = await a.say(text), r = await a.recs();
    assert.equal(r.length, 1, `${text}: ${said}`); assert.deepEqual([r[0].d, r[0].t], [d, tm], `${now} ${text}`);
    if (/분유/.test(text)) assert.equal(r[0].ml, 80);
    await a.close();
  }
});
await t("2. 투약은 오전/오후를 확인받고 저장, 다음 약 시각이 나와요", async () => {
  const a = await open("2026-12-22T14:30", { birth: OLD });
  assert.match(await a.say("1시에 타이레놀 3ml 먹였어"), /오후 1시 맞아요\?/);
  assert.equal((await a.recs()).length, 0);
  assert.match(await a.tap("네, 오후 1시"), /다음 아세트아미노펜은 17:00 이후/);
  const r = await a.recs(); assert.equal(r.length, 1); assert.equal(r[0].t, "13:00"); assert.equal(r[0].ds, "3ml");
  await a.close();
  const b = await open("2026-12-22T14:30", { birth: OLD });
  await b.say("1시에 타이레놀 3ml 먹였어"); await b.say("오전이야"); assert.equal((await b.recs())[0].t, "01:00"); await b.close();
  const c = await open("2026-12-22T14:30", { birth: OLD });
  await c.say("오후 1시에 타이레놀 3ml 먹였어"); assert.equal((await c.recs())[0].t, "13:00"); await c.close();
  const d = await open("2026-12-22T14:30", { birth: OLD });
  await d.say("1시에 타이레놀 3ml 먹였어"); await d.tap("기록 안 할래요"); assert.equal((await d.recs()).length, 0); await d.close();
});
await t("3. 물음·부정·모르겠다는 말은 기록하지 않아요", async () => {
  const a = await open("2026-12-22T14:30");
  for (const x of ["오늘 대변 몇 번 했어?", "소변 몇 번 했어?", "대변 색이 초록인데 괜찮아?", "분유 80 먹다가 토했는데 괜찮아?", "대변 아직 안 했어", "모유 안 먹었어", "타이레놀 안 먹였어", "1시에 해열제 먹였나 기억이 안 나",
    "소변 못 봤어", "대변 보면 알려줘", "분유 80 먹일까", "소변 3번 했어", "분유 샀어", "나 타이레놀 먹었어", "분유 80 먹인 것 같아"]) {
    const r = await a.say(x); assert.equal((await a.recs()).length, 0, `${x}: ${r}`);
    await a.page.clock.runFor(5000);
  }
  await a.close();
});
await t("3. 확실히 한 말과 짧은 말은 그대로 기록해요", async () => {
  for (const [x, k] of [["분유 80", "feed"], ["대변 봤어", "poop"], ["대변", "poop"], ["타이레놀 3ml 먹였어", "med"], ["분유 80ml 기록해", "feed"], ["유축 100ml 기록해", "pump"], ["체온 37.8 기록", "temp"], ["소변 기록", "pee"], ["모유 10분 동안 먹였어", "feed"], ["분유 80 기록해 줄래?", "feed"]]) {
    const a = await open("2026-12-22T14:30"); const r = await a.say(x);
    assert.deepEqual((await a.recs()).map(e => e.k), [k], `${x}: ${r}`); await a.close();
  }
});
await t("3. 오늘 횟수는 기록을 세어서 답해요", async () => {
  const a = await open("2026-12-22T14:30"); await a.say("대변 봤어"); await a.page.clock.runFor(5000);
  assert.match(await a.say("오늘 대변 몇 번 했어?"), /대변 1번/); assert.equal((await a.recs()).length, 1); await a.close();
});
await t("3. 제미나이가 묻는 말을 기록하려 해도 막고, 12시간 틀린 시각은 바로잡아요", async () => {
  const care = { type: "care", k: "poop", date: "2026-12-22", t: "14:00" };
  const a = await open("2026-12-22T14:30", { gemini: () => ({ reply: "괜찮아요.", actions: [care] }) });
  await a.say("대변 색이 초록인데 괜찮아?"); assert.equal((await a.recs()).length, 0); await a.close();
  const b = await open("2026-12-22T14:30", { gemini: () => ({ reply: "적었어요.", actions: [{ ...care, t: "15:00" }] }) });
  await b.say("아까 대변을 많이 본 듯하게 봤다네"); assert.equal((await b.recs()).length, 0); await b.close();
  const c = await open("2026-12-22T14:30", { birth: OLD, gemini: () => ({ reply: "적었어요.", actions: [{ type: "care", k: "med", nm: "해열제", ds: "", date: "2026-12-22", t: "13:00" }] }) });
  assert.match(await c.say("1시에 아기한테 분유랑 해열제 먹였어"), /오후 1시 맞아요/); assert.match(await c.tap("네, 오후 1시"), /어떤 해열제/);
  assert.equal((await c.recs()).length, 0); await c.close();
});
await t("4. '해열제'뿐이면 어떤 약인지 묻고, 3개월 전 아기는 꼭 경고", async () => {
  for (const pick of ["아세트아미노펜", "이부프로펜 (", "덱시부프로펜", "모르겠어요"]) {
    const a = await open("2026-12-22T14:30");
    assert.match(await a.say("해열제 먹였어"), /소아과에 연락[\s\S]*어떤 해열제예요/); assert.equal((await a.recs()).length, 0);
    const r = await a.tap(pick); assert.match(r, /생후 3개월 전 아기는/); assert.doesNotMatch(r, /이후/); assert.equal((await a.recs()).length, 1); await a.close();
  }
  const b = await open("2026-12-22T14:30", { birth: OLD }); await b.say("해열제 먹였어");
  const r = await b.tap("모르겠어요"); assert.match(r, /약 이름을 확인하고 소아과나 약국에 물어보세요/); assert.doesNotMatch(r, /이후/);
  await b.close();
  const c = await open("2026-12-22T14:30", { birth: OLD }); await c.say("해열제 먹였어"); assert.match(await c.tap("아세트아미노펜"), /18:30 이후/); await c.close();
});

await t("5. 일정 질문에는 일정만 보내고, 이름·도시·생일은 안 보내요", async () => {
  const ls = { "yw.care": JSON.stringify({ d20261222: { e1: { k: "temp", t: "10:00", v: 38.4 }, e2: { k: "med", t: "10:10", nm: "해열제 (아세트아미노펜)", ds: "3ml" }, e3: { k: "feed", t: "09:00", ft: "formula", ml: 77 } } }),
    "yw.growth": JSON.stringify({ money: { xaaaa1: { d: "2026-12-20", a: 34567, c: "diaper", t: "하기스" } } }),
    "yw.events": JSON.stringify({ events: { e9: { d: "2026-12-23", t: "15:00", title: "지한이 사진 찍기", who: "all" } } }) };
  const a = await open("2026-12-22T14:30", { ls, gemini: () => ({ reply: "답이에요.", actions: [] }) }), body = i => JSON.parse(a.sent[i]).contents[0].parts.map(p => p.text || "").join("\n");
  await a.say("해열제 언제 먹였지?");
  assert.match(body(0), /38\.4/); assert.match(body(0), /아세트아미노펜\) 3ml/); assert.doesNotMatch(body(0), /하기스|34,567|77ml|사진 찍기/);
  await a.page.clock.runFor(5000); await a.say("내일 우리 뭐 하기로 했더라? 일정 뭐야");
  assert.match(body(1), /아기 사진 찍기/); assert.doesNotMatch(body(1), /체온|투약|해열제|약 이름|가계부|하기스|38\.4|77ml|주간→야간/);
  await a.page.clock.runFor(5000); await a.say("이번 달 돈 얼마 썼어?");
  assert.match(body(2), /하기스/); assert.doesNotMatch(body(2), /38\.4|3ml"|사진 찍기/);
  for (const i of [0, 1, 2]) assert.doesNotMatch(body(i), /지한|영웅|광주|2026-12-15/);
  assert.match(body(1), /생후 8일/);
  await a.close();
});
await t("8. 구글에서 지운 일정: 휴지통 → 되돌리면 앱과 구글 둘 다 (한 폰)", async () => {
  const cal = newCal(), ls = { "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true }), "yw.events": JSON.stringify({ events: { e1: { d: "2026-12-25", t: "15:00", title: "소아과", who: "baby", m: "수첩 챙기기" } } }) };
  const a = await open("2026-12-22T14:30", { ls, cal }), p = a.page;
  await noti(p); await p.click("#gcalBar button"); await p.waitForFunction(() => document.querySelector("#gcalBar").hidden); await notiX(p); await goSet(p, "일정"); await p.waitForSelector("#gcalPull:has-text('에 확인')");
  assert.equal(cal.live().length, 1); const gid = cal.live()[0].id;
  cal.del(gid); await goSet(p, "일정"); await p.click("#gcalPull button");
  await noti(p); await p.waitForSelector("#trashBar:not([hidden])"); assert.match(await p.innerText("#trashBar"), /구글에서 지운 일정 1개/);
  const evs = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")).events);
  assert.equal(Object.keys(await evs()).length, 0);
  await noti(p); await p.click("#trashBar button:has-text('되돌리기')"); assert.deepEqual(await a.stray(), []); await p.click(".trashbox button:has-text('되돌리기')");
  await p.waitForFunction(() => { const e = Object.values(JSON.parse(localStorage.getItem("yw.events")).events)[0]; return e?.g && !e.gs; });
  assert.equal(Object.values(await evs())[0].m, "수첩 챙기기"); assert.equal(cal.live().length, 1); assert.equal(cal.live()[0].summary, "소아과");
  await p.click("#sheet .x"); await notiX(p); await p.click("#gcalPull button"); await p.clock.runFor(1000);
  assert.equal(Object.keys(await evs()).length, 1); assert.ok(await p.isHidden("#trashBar")); await a.close();
});
await t("8. 한꺼번에 6개가 지워지면 먼저 물어봐요", async () => {
  const cal = newCal(), events = Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => ["e" + i, { d: "2026-12-2" + i, t: "", title: "일정" + i, who: "all" }]));
  const a = await open("2026-12-22T14:30", { ls: { "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true }), "yw.events": JSON.stringify({ events }) }, cal }), p = a.page;
  await noti(p); await p.click("#gcalBar button"); await p.waitForFunction(() => document.querySelector("#gcalBar").hidden); await notiX(p); await goSet(p, "일정"); await p.waitForSelector("#gcalPull:has-text('에 확인')"); assert.equal(cal.live().length, 6);
  cal.live().forEach(e => cal.del(e.id)); await goSet(p, "일정"); await p.click("#gcalPull button");
  await noti(p); await p.waitForSelector("#trashBar:not([hidden])"); assert.match(await p.innerText("#trashBar"), /6개가 한꺼번에/);
  const n6 = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("yw.events")).events).length); assert.equal(await n6(), 6);
  await noti(p); await p.click("#trashBar button:has-text('그대로 두기')"); await p.waitForFunction(() => document.querySelector("#gcalBar").hidden && document.querySelector("#trashBar").hidden);
  assert.equal(await n6(), 6); assert.equal(cal.live().length, 6); await a.close();
});
await t("9. 일기: 바깥을 눌러도 쓰던 글이 남아요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page;
  await p.click("#tabGrow"); await p.click("#healthNav [data-t=diary]"); await p.click("button.diary"); await p.fill("#diaryT", "오늘 처음 웃었다"); await p.click("#scrim", { position: { x: 10, y: 10 } });
  assert.match(await p.innerText("button.diary"), /오늘 처음 웃었다[\s\S]*저장 안 됨/);
  await p.reload(); await p.click("#tabGrow"); await p.click("#healthNav [data-t=diary]"); await p.click("button.diary"); assert.equal(await p.inputValue("#diaryT"), "오늘 처음 웃었다");
  await p.click(".diaryform button[type=submit]"); await p.waitForFunction(() => document.querySelector("#sheet").hidden);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("yw.growth")).diary.d20261222.t), "오늘 처음 웃었다"); assert.doesNotMatch(await p.innerText("button.diary"), /저장 안 됨/); await a.close();
});
const bkRow = p => p.locator(".todos li", { hasText: "BCG 접종" }).first();
const evLs = p => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
await t("할 일을 적으면 캘린더·접종·검진에도 들어가고, 한쪽에서 끝내거나 지우면 같이 바뀌어요", async () => {
  const a = await open("2026-12-28T21:00", { ls: { "yw.skin": "photo", "yw.events": JSON.stringify({ events: {}, todo: { ta1: { x: "1차 건강검진 및 b형간염 접종", m: "1월 12-18일", d: "2027-01-18", at: 1 }, tf1: { x: "백일상 예약하기", d: "2027-03-20", at: 2 }, tu1: { x: "손톱가위 사기", at: 3 } } }) } }), p = a.page;
  const st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events"))), on = () => p.$$eval("#sheet .lnkc button", l => l.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent)), save = () => p.click("#sheet button[type=submit]");
  // 한 달 뒤 것은 안 보이고 (한 달 안으로 들어오면 나와요), 날짜 없는 것은 보여요
  assert.match(await p.innerText("#todoList"), /손톱가위/); assert.doesNotMatch(await p.innerText("#todoList"), /백일상/);
  { const b = await open("2027-02-20T21:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { tf1: { x: "백일상 예약하기", d: "2027-03-20", at: 2 } } }) } }); assert.match(await b.page.innerText("#todoList"), /백일상/); await b.close(); }
  { const b = await open("2026-12-28T21:00"), q = b.page; await b.say("할 일 추가 여권 신청 3월 20일까지"); assert.match(await q.innerText("body"), /2\/20부터 목록에 보여요/); assert.doesNotMatch(await q.innerText("#todoList"), /여권/); await b.close(); }
  // 그냥 할 일: 캘린더는 꺼져 있고, 켜면 그날 일정이 하나 생겨요
  await later(p); assert.deepEqual(await on(), []); await p.click("#sheet [data-k=cal]"); await p.fill("#todoNew", "여권 사진 찍기"); await p.fill("#sheet input[type=date]", "2026-12-29"); assert.match(await p.innerText("#sheet .lnks"), /12\/29\(화\) 캘린더/); await save();
  let s = await st(), id = Object.keys(s.todo).find(k => s.todo[k].x === "여권 사진 찍기"), e = s.todo[id].e; assert.deepEqual([s.events[e].title, s.events[e].d], ["여권 사진 찍기", "2026-12-29"]);
  assert.equal((await p.innerText("#homeView")).match(/여권 사진 찍기/g).length, 1);   // 홈에는 한 줄만
  // 캘린더에서 날짜를 옮기면 할 일도 (이름을 고쳐도), 할 일을 고치면 캘린더도
  await p.click('#todoList .tx:has-text("여권 사진")'); await p.fill("#sheet input[type=date]", "2027-01-05"); await save(); s = await st(); assert.equal(s.events[e].d, "2027-01-05"); assert.equal(Object.keys(s.events).length, 1);
  // 끝내면 캘린더에서 빠지고, 되돌리면 돌아와요
  await p.click('#todoList li:has-text("여권 사진") input'); await p.click("#todoList .okask .yes"); s = await st(); assert.ok(s.todo[id].done && !Object.values(s.todo).some(v => v.c)); assert.ok(!s.events[e]);
  await p.click("#todoList button:has-text('끝낸 일')"); await p.click('#todoList li.done:has-text("여권 사진") input'); s = await st(); e = s.todo[id].e; assert.ok(!s.todo[id].done && s.events[e]);
  // 지우면 일정도 휴지통으로
  await p.click('#todoList li:has-text("여권 사진") .del'); await p.click("#todoList button:has-text('캘린더에서도')"); s = await st(); assert.ok(!s.todo[id] && !s.events[e] && s.trash[e]);
  // 그대로 저장하면 할 일에만
  await plus(p, ADD); await p.fill("#todoNew", "분유 사기"); await save(); s = await st(); id = Object.keys(s.todo).find(k => s.todo[k].x === "분유 사기"); assert.ok(s.todo[id].nc === 1 && !s.todo[id].e && !Object.keys(s.events).length);
  await p.click('#todoListT .tx:has-text("분유")'); assert.deepEqual(await on(), []); await p.click("#sheet .x");
  // 검진 + 접종: 적은 말로 골라 두고, 두 예약이 캘린더와 접종·검진에
  await p.click('#todoList .tx:has-text("건강검진")'); assert.deepEqual(await on(), ["캘린더", "접종", "건강검진"]); assert.match(await p.innerText("#sheet .lnks"), /접종: B형간염 2차[^]*검진: 1차 영유아검진/);
  await p.fill("#sheet .visit input", "서구보건소"); await save(); s = await st();
  assert.equal(s.todo.ta1.b, "bk_hepb2,bk_c1"); assert.deepEqual(Object.values(s.events).map(x => [x.d, x.title]).sort(), [["2027-01-18", "1개월 접종 (서구보건소)"], ["2027-01-18", "1차 영유아검진 (서구보건소)"]]);
  assert.equal((await p.innerText("#todoList")).match(/1차/g).length, 1);
  // 다시 저장해도 늘지 않고, 접종을 끄면 그 예약만 사라져요
  await p.click('#todoList .tx:has-text("건강검진")'); await save(); assert.equal(Object.keys((await st()).events).length, 2);
  await p.click('#todoList .tx:has-text("건강검진")'); await p.click("#sheet [data-k=vax]"); await save(); s = await st(); assert.deepEqual([s.todo.ta1.b, Object.keys(s.bkm).filter(k => s.bkm[k].e)], ["bk_c1", ["bk_c1"]]);
  await a.close();
});
await t("할 일에서 고른 검진·접종은 할 일을 끝내면 같이 완료, 병원은 병원 예약으로", async () => {
  const a = await open("2027-01-18T10:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: {} }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  await plus(p, ADD); await p.fill("#todoNew", "1차 건강검진, b형간염 접종"); await p.click("#sheet button[type=submit]"); let s = await st(); assert.equal(Object.keys(s.events).length, 2);
  await p.click('#todoListT li:has-text("1차 건강검진,") input'); await p.click("#todoListT .okask .yes"); s = await st(); assert.ok(!s.vax.c1 && !s.vax.hepb2); await p.click("#sheet button[type=submit]"); s = await st(); assert.deepEqual([s.vax.c1, s.vax.hepb2], ["2027-01-18", "2027-01-18"]);
  assert.doesNotMatch(await p.innerText("#todoListT"), /1차 영유아검진 \(/);
  await p.click("#todoListT button:has-text('끝낸 일')"); await p.click('#todoListT li.done:has-text("1차 건강검진,") input'); s = await st(); assert.ok(!s.vax.c1 && !s.vax.hepb2);
  // 병원: 가는 날이 없으면 '예약 전'으로 적고, 체크하면 가는 날을 물어서 같은 줄이 방문하기로
  await later(p); await p.fill("#todoNew", "튼튼소아과 황달 확인"); assert.equal(await p.innerText("#sheet .lnk [data-st][aria-pressed=true]"), "예약 전이에요"); await p.click("#sheet button[type=submit]");
  const row = p.locator('#todoList li:has-text("튼튼소아과 황달")'); assert.match(await row.innerText(), /예약하기/); s = await st(); assert.ok(Object.values(s.todo).some(v => v.st === 1) && !Object.keys(s.events).some(k => /^hv/.test(k)));
  await row.locator("input").click(); assert.deepEqual(await p.locator(".todos li.asking button").allInnerTexts(), ["이어서 할 일", "끝내기"]); await p.click(".todos .okask .more"); assert.equal(await p.inputValue("#todoNew"), "튼튼소아과 황달 확인"); assert.equal(await p.inputValue("#sheet .visit input"), "튼튼소아과"); assert.match(await p.innerText("#sheet"), /✓ 튼튼소아과[^]*끝내고 이어서 할 일을 적어요/);
  await p.fill("#sheet input[type=date]", "2027-01-20"); await p.click("#sheet button:has-text('+ 시각')"); await p.click("#sheet button[type=submit]"); assert.match(await row.innerText(), /모레/); s = await st(); assert.ok(!Object.values(s.todo).some(v => v.st)); const [id, e] = Object.entries(s.events).find(([k]) => /^hv/.test(k)); assert.deepEqual([e.title, e.m, e.d], ["튼튼소아과 진료", "튼튼소아과 황달 확인", "2027-01-20"]);
  // 날짜를 오늘로 바꾸고 병원 칸에서 완료 → 할 일도 끝
  await p.click('#todoList .tx:has-text("황달")'); assert.equal(await p.locator("#sheet button:has-text('옮기기')").isVisible(), false); await p.fill("#sheet input[type=date]", "2027-01-18"); await p.click("#sheet button[type=submit]"); assert.equal((await st()).events[id].d, "2027-01-18");
  await p.evaluate(() => { location.hash = "#health/hosp"; }); await p.click("#hBook button[aria-label='튼튼소아과 진료 완료']"); s = await st(); assert.ok(Object.values(s.todo).find(v => v.e === id).done); assert.equal((await a.recs()).filter(r => r.k === "hosp").length, 1);
  // 비서로 적은 할 일은 홈에만 (예약하기는 예약 전 단계로)
  await p.evaluate(() => { location.hash = ""; }); await a.say("할 일 추가 bcg 예약하기 1월 22일까지"); s = await st(); assert.ok(!Object.values(s.events).some(x => x.d === "2027-01-22")); assert.deepEqual(Object.values(s.todo).filter(v => v.st === 1).map(v => v.b), ["bk_bcg1"]);
  // 앱의 'BCG 예약하기' 줄은 숨고, 예약하면 그냥 일정은 접종 예약으로 바뀌어요. 끝내면 접종 완료
  assert.equal(await p.locator(".todos li", { hasText: /BCG|bcg/ }).count(), 1); await p.mouse.click(5, 5); await p.click('#todoList li:has-text("bcg") input'); await p.click(".todos .okask .more"); await p.fill("#sheet input[type=date]", "2027-01-27"); await p.click("#sheet button[type=submit]"); s = await st();
  assert.ok(!Object.values(s.events).some(x => x.d === "2027-01-22")); assert.equal(s.events[s.bkm.bk_bcg1.e].d, "2027-01-27"); assert.ok(Object.values(s.todo).some(v => v.x === "bcg" && v.d === "2027-01-27"));
  await p.click('#todoList li:has-text("bcg") input'); await p.click("#todoList .okask .yes"); await p.click("#sheet button[type=submit]"); assert.equal((await st()).vax.bcg1, "2027-01-18"); await a.close();
});
await t("할 일을 체크하면 '이어서 할 일 / 끝내기' 두 칸이 나오고, 다음 일은 그 자리에 이어져요", async () => {
  const a = await open("2026-12-28T10:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { ta1: { x: "보험사에 전화하기", d: "2026-12-28", at: 1 }, tb1: { x: "분유 사기", d: "2026-12-28", at: 2 } } }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  const li = p.locator("#todoListT li.asking"), chk = x => p.click(`#todoListT li:has-text("${x}") input`);
  await chk("보험사"); assert.deepEqual(await li.locator("button").allInnerTexts(), ["이어서 할 일", "끝내기"]); assert.doesNotMatch(await li.innerText(), /보험사/);
  // 잘못 눌렀으면: 체크를 풀거나 다른 곳을 누르면 그대로
  await li.locator("input").click(); assert.match(await p.innerText("#todoListT"), /보험사에 전화하기/); await chk("보험사"); await p.mouse.click(5, 5); assert.equal(await li.count(), 0); assert.ok(!(await st()).todo.ta1.done);
  // 창만 닫으면 안 끝나고, 적으면 앞 일은 끝나고 같은 자리에 이어져요
  await chk("보험사"); await p.click(".okask .more"); assert.match(await p.innerText("#sheet"), /✓ 보험사에 전화하기/); await p.click("#sheet .x"); assert.ok(!(await st()).todo.ta1.done);
  await chk("보험사"); await p.click(".okask .more"); await p.fill("#todoNew", "진단서 준비하기"); await p.click("#sheet button[type=submit]");
  let s = await st(); assert.ok(s.todo.ta1.done); const n = Object.values(s.todo).find(v => v.x === "진단서 준비하기"); assert.deepEqual([n.pv, n.at, n.d, n.e], ["보험사에 전화하기", 1, "2026-12-28", undefined]);
  const rows = await p.locator("#todoListT li[data-id]").allInnerTexts(); assert.match(rows[0], /진단서 준비하기/); assert.match(rows[1], /분유/);
  await chk("분유 사기"); await p.click(".okask .yes"); assert.ok((await st()).todo.tb1.done); await a.close();
});
await t("전에 적은 'BCG 예약'도 예약 전으로 보이고, 날짜 없이 예약하거나 기록 탭에서 예약해도 이어져요", async () => {
  const a = await open("2026-12-28T10:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { ta1: { x: "b형간염 예방접종 및 bcg예약", d: "2026-12-23", at: 1 }, tb1: { x: "백일상 예약하기", at: 2 } } }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  const row = p.locator(".todos li", { hasText: "b형간염" }); assert.match(await row.innerText(), /예약/); assert.doesNotMatch(await p.locator(".todos li", { hasText: "백일상" }).innerText(), /방문/);
  await row.locator("input").click(); await p.click(".todos .okask .more"); await p.click("#sheet button[type=submit]"); assert.match(await row.innerText(), /및 bcg[^]*날짜 미정/); let s = await st(); assert.ok(s.todo.ta1.st === 2 && s.vax.bk_bcg1 && s.vax.bk_hepb2 && !s.todo.ta1.d);
  assert.equal(await p.locator(".todos li", { hasText: /BCG 접종|1개월 접종/ }).count(), 0);
  // 날짜 없이도 다시 저장할 수 있고, 적으면 두 예약이 그날로
  await row.locator(".tx").click(); await p.click("#sheet button[type=submit]"); assert.equal((await st()).todo.ta1.st, 2);
  await row.locator(".tx").click(); await p.fill("#sheet input[type=date]", "2027-01-20"); await p.click("#sheet button[type=submit]"); s = await st(); assert.deepEqual(Object.values(s.events).map(e => e.d), ["2027-01-20", "2027-01-20"]); assert.equal(s.todo.ta1.st, undefined);
  // 예약 전으로 되돌리면 예약과 일정이 빠져요. 지우면 앱의 예약하기 줄이 돌아와요
  await row.locator(".tx").click(); await p.click("#sheet [data-st='1']"); await p.click("#sheet button[type=submit]"); s = await st(); assert.equal(s.todo.ta1.st, 1); assert.deepEqual([s.todo.ta1.d, Object.keys(s.events)], ["2027-01-20", []]); assert.ok(!s.vax.bk_bcg1);
  await a.say("b형간염 예방접종 및 bcg 다 했어"); s = await st(); assert.ok(s.todo.ta1.st === 2 && !s.todo.ta1.done && !Object.keys(s.events).length); await p.click("button:has-text('되돌리기')"); s = await st(); assert.deepEqual([s.todo.ta1.st, s.todo.ta1.d], [1, "2027-01-20"]);
  await p.mouse.click(5, 5); await row.locator(".del").click(); await p.click(".todos .delask .yes"); s = await st(); assert.ok(!s.todo.ta1 && !Object.keys(s.events).length); assert.equal(await p.locator(".todos li", { hasText: "BCG 접종" }).count(), 1); await a.close();
});
await t("예약하기에서 '끝내기'를 누르면 예약만 끝나고, 되돌리면 예약 전으로 / 날짜 미정 방문을 끝내면 접종 완료", async () => {
  const a = await open("2026-12-28T10:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { tb1: { x: "1차 건강검진 예약하기", at: 2 } } }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  const bcg = p.locator(".todos li", { hasText: "BCG 접종" }), chk = p.locator(".todos li", { hasText: "1차 건강검진" }), done = () => p.locator(".todos .donetog button:has-text('끝낸 일')");
  // 앱이 알려 주는 줄
  await bcg.locator("input").click(); await p.click(".okask .yes"); let s = await st(); assert.ok(s.vax.bk_bcg1 && s.bkm.bk_bcg1.f === 1 && !s.vax.bcg1); assert.equal(await bcg.count(), 0);
  await done().first().click(); assert.equal(await bcg.count(), 1); await bcg.locator("input").click(); s = await st(); assert.ok(!s.vax.bk_bcg1 && !s.bkm.bk_bcg1); assert.match(await bcg.innerText(), /BCG 접종 예약하기/);
  // 직접 적은 줄: 끝내면 앱의 예약하기 줄이 새로 뜨지 않아요
  await chk.locator("input").click(); await p.click(".okask .yes"); s = await st(); assert.ok(s.todo.tb1.done && s.vax.bk_c1); assert.equal(await p.locator(".todos li:not(.done)", { hasText: "영유아검진" }).count(), 0);
  await p.locator(".todos li.done", { hasText: "1차 건강검진" }).locator("input").click(); s = await st(); assert.ok(!s.todo.tb1.done && s.todo.tb1.st === 1 && !s.vax.bk_c1);
  // 날짜 미정으로 둔 접종을 끝내면 맞은 것으로
  await bcg.locator("input").click(); await p.click(".okask .more"); await p.click("#sheet button:has-text('+ 메모')"); await p.fill("#sheet textarea", "아기수첩"); await p.click("#sheet button[type=submit]"); assert.match(await bcg.innerText(), /BCG 접종[^]*날짜 미정/); assert.equal((await st()).bkm.bk_bcg1.m, "아기수첩");
  await bcg.locator("input").click(); await p.click(".okask .yes"); await p.click("#sheet button[type=submit]"); assert.equal((await st()).vax.bcg1, "2026-12-28"); await a.close();
});
await t("예약이나 할 일을 끝낸 것만으로는 접종 완료로 적지 않고, 정말 맞았는지 물어봐요", async () => {
  const a = await open("2026-12-29T00:05", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { tb1: { x: "b형간염 예방접종 및 bcg예약", at: 2 } } }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  const row = p.locator(".todos li:not(.done)", { hasText: "bcg" }), none = async () => { const s = await st(); assert.ok(!s.vax.bcg1 && !s.vax.hepb2, "접종 완료가 없어야 해요"); return s; };
  const end = async () => { await row.locator("input").click(); await p.click(".okask .yes"); }, NO = "#sheet button:has-text('아직 안 맞았어요')";
  // 예약만 끝내기, 되돌리기
  await end(); assert.equal(await p.isVisible("#sheet"), false); await none(); await p.locator(".todos .donetog button:has-text('끝낸 일')").first().click(); await p.locator(".todos li.done", { hasText: "bcg" }).locator("input").click();
  // 가는 날이 아직 안 된 방문: 창에서 알려 주고, 안 맞았으면 그대로
  await row.locator("input").click(); await p.click(".okask .more"); await p.fill("#sheet input[type=date]", "2027-01-06"); await p.click("#sheet button[type=submit]"); await none();
  await end(); assert.match(await p.innerText("#sheet"), /정말 맞았나요[^]*가기로 한 날은 1\/6/); await none(); await p.click(NO); let s = await none(); assert.ok(!s.todo.tb1.done);
  await row.locator("input").click(); await p.click(".okask .more"); assert.match(await p.innerText("#sheet"), /정말 맞았나요/); await p.click("#sheet .x"); await none();
  // 앞날 날짜로는 적을 수 없고, 하나만 맞았으면 그것만
  await end(); await p.fill("#sheet input[type=date]", "2027-01-06"); await p.evaluate(() => { document.querySelector("#sheet form").noValidate = true; }); await p.click("#sheet button[type=submit]"); await none();
  await p.fill("#sheet input[type=date]", "2026-12-28"); await p.click("#sheet .chips button:has-text('BCG')"); await p.click("#sheet button[type=submit]"); s = await st(); assert.ok(s.vax.hepb2 === "2026-12-28" && !s.vax.bcg1 && !s.todo.tb1.done);
  await end(); await p.click("#sheet button[type=submit]"); s = await st(); assert.ok(s.vax.bcg1 && s.todo.tb1.done);
  // 기록 탭에서 체크 취소하면 할 일과 예약이 살아나요
  await p.evaluate(() => { location.hash = "#health/vax"; }); await p.click("#vxByDate"); await p.locator("#vxList .vxd, #vxList li, #vxList div", { hasText: "BCG" }).locator("button:has-text('체크 취소')").first().click(); s = await st(); assert.ok(!s.vax.bcg1 && !s.todo.tb1.done && s.events[s.bkm.bk_bcg1.e].d === "2027-01-06");
  await p.evaluate(() => { location.hash = ""; }); assert.equal(await row.count(), 1); await a.close();
  // 가는 날 미정으로 끝낸 것도 체크를 취소하면 방문하기로 돌아와요
  const b = await open("2026-12-29T00:05", { ls: { "yw.events": JSON.stringify({ events: {}, vax: { bk_bcg1: "2026-12-29", bcg1: "2026-12-29" }, todo: { tb1: { x: "bcg", at: 2, st: 2, b: "bk_bcg1", done: true, dt: "2026-12-29" } } }) } }), q = b.page;
  assert.equal(await q.locator(".todos li:not(.done)", { hasText: /bcg/i }).count(), 0);
  await q.evaluate(() => { location.hash = "#health/vax"; }); await q.click("#vxByDate"); await q.locator("button:has-text('체크 취소')").first().click(); await q.evaluate(() => { location.hash = ""; });
  assert.match(await q.locator(".todos li:not(.done)", { hasText: "BCG" }).innerText(), /BCG 접종[^]*날짜 미정/); await b.close();
});
await t("캘린더에 적은 일정도 한 달 안이면 나중에 할 일에 보이고, 할 일과 두 번 나오지 않아요", async () => {
  const ev = (d, title, o) => ({ d, t: "", title, who: "all", ...o });
  const a = await open("2026-12-29T10:00", { ls: { "yw.events": JSON.stringify({ events: { e1: ev("2027-01-26", "정기 검진"), e2: ev("2027-01-05", "보건소", { t: "10:00" }), e3: ev("2027-01-29", "한 달째 모임"), e4: ev("2027-01-30", "먼 일정"), e5: ev("2026-12-30", "내일 일정"), e6: ev("2027-01-07", "소독"), e7: ev("2027-01-08", "소독"), e8: ev("2027-01-09", "소독"), tdx: ev("2027-01-10", "여권 사진") },
    todo: { tb1: { x: "여권 사진", d: "2027-01-10", e: "tdx", at: 2 }, tb2: { x: "서류 내기", d: "2027-01-06", nc: 1, at: 3 } } }) } }), p = a.page;
  const L = () => p.locator("#todoList li:not(.done):not(.donetog)").allInnerTexts(), n = async x => (await L()).filter(y => y.includes(x)).length;
  let l = (await L()).join("|"); assert.match(l, /내일 일정[^|]*내일[^]*보건소[^|]*1\/5\(화\)[^]*소독[^|]*외 2번[^|]*1\/7\(목\)[^]*정기 검진[^|]*1\/26[^]*한 달째 모임[^|]*1\/29/); assert.doesNotMatch(l, /먼 일정|10:00/); assert.ok(await p.evaluate(() => { const l = [...document.querySelectorAll("#todoList .day")]; return l.length > 0 && l.every(x => x.getClientRects().length === 1 && x.offsetHeight < 30); })); assert.equal(await n("1개월 접종"), 1);
  assert.equal(await n("여권 사진"), 1); assert.equal(await n("소독"), 1); assert.equal(await n("먼 일정"), 0); assert.equal(await p.locator("#todoFar").count(), 0);
  // 날짜순(기본)이면 할 일과 날짜대로 섞이고, 드롭다운으로 바꿀 수 있어요
  assert.equal(await p.inputValue("#todoSort"), "due"); l = (await L()).join("|"); assert.match(l, /보건소[^]*서류 내기[^]*소독[^]*여권 사진[^]*정기 검진/); await p.selectOption("#todoSort", "name"); l = (await L()).join("|"); assert.match(l, /정기 검진[^]*서류 내기[^]*여권 사진/); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("yw.todoSort2")).L), "name");
  // 끝내면 끝낸 일로 가고, 되돌리면 다시 나와요
  await p.locator("#todoList li", { hasText: "정기 검진" }).locator("input").click(); await p.click(".okask .yes"); assert.equal(await n("정기 검진"), 0); await p.click("#todoList button:has-text('끝낸 일')");
  await p.locator("#todoList li.done", { hasText: "정기 검진" }).locator("input").click(); assert.equal(await n("정기 검진"), 1); await a.close();
});
await t("캘린더에 직접 적은 접종·검진은 자동 일정과 하나로 합쳐지고, 끄거나 풀 수 있어요", async () => {
  const E = (d, title, who = "all") => ({ d, t: "", title, who });
  const a = await open("2026-12-29T10:00", { ls: { "yw.events": JSON.stringify({ events: { old1: E("2027-01-12", "1차 영유아검진 소아과") }, vax: { hepb2: "skip" }, todo: {} }) } }), p = a.page, st = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")));
  const on = () => p.$$eval(".evlnk .chips button", l => l.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent)), cell = d => p.locator("#calGrid").getByRole("button", { name: new RegExp(`1월 ${+d.slice(8)}일`) }).first();
  const go = async d => { if (await p.isVisible("#calSheet")) await p.click("#calClose"); if (await p.locator("#calView").isHidden()) { await p.evaluate(() => { location.hash = "#cal"; }); await p.clock.runFor(300); } if (!/2027/.test(await p.innerText("#calLabel"))) await p.click("#calNext"); await cell(d).click(); await p.clock.runFor(300); };
  const add = async (d, x) => { await go(d); await p.click("#calAddBtn"); await p.fill("#evTitle", x); };
  // 새로 적으면 미리 골라져 있고, 저장하면 권장일 대신 하나만
  await add("2027-01-06", "bcg 서구보건소"); assert.deepEqual(await on(), ["BCG 접종"]); assert.match(await p.innerText(".evlnk"), /하나만 보여요/); await p.click("#evForm button[type=submit]");
  let s = await st(), id = s.bkm.bk_bcg1.e; assert.deepEqual([s.events[id].title, s.bkm.bk_bcg1.p], ["bcg 서구보건소", "서구보건소"]); assert.ok(s.vax.bk_bcg1 && !s.vax.bcg1); await go("2027-01-06"); assert.match(await p.innerText("#calDay"), /bcg 서구보건소[^]*국가예방접종/);
  // 풀면 일정은 남고 권장일이 돌아와요. 이미 적어 둔 일정은 골라 두지 않고 물어봐요
  await p.click("#calDay .ev:has-text('bcg 서구보건소')"); await p.click("#sheet button:has-text('합치기 풀기')"); s = await st(); assert.ok(s.events[id] && !s.bkm.bk_bcg1.e && s.bkm.bk_bcg1.n === id && !s.vax.bk_bcg1); 
  await go("2027-01-12"); await p.click("#calDay button:has-text('합치기')"); assert.deepEqual(await on(), []); assert.ok(!(await st()).vax.bk_c1); await p.click(".evlnk .chips button:has-text('1차 영유아검진')"); await p.click("#evForm button[type=submit]"); assert.equal((await st()).bkm.bk_c1.e, "old1");
  // 끄고 저장하면 따로
  await add("2027-01-07", "bcg 접종"); await p.click(".evlnk .chips button:has-text('BCG')"); await p.click("#evForm button[type=submit]"); assert.ok(!(await st()).bkm.bk_bcg1?.e);
  // 엄마 검진이나 해당 없음인 접종은 고르지 않아요 (B형간염 2차 해당 없음 → 6개월 접종으로 잘못 고르지 않게)
  await add("2027-01-26", "미즈피아 검진"); assert.deepEqual(await on(), []); await p.fill("#evTitle", "b형간염 접종"); assert.deepEqual(await on(), []); assert.match(await p.innerText(".evlnk"), /해당 없음/); await p.fill("#evTitle", "가족 사진"); assert.equal(await p.isVisible(".evlnk"), false);
  await p.click("#evForm button:has-text('취소')"); await p.click("#calClose"); await p.evaluate(() => { location.hash = ""; }); await later(p); await p.fill("#todoNew", "b형간염 접종"); assert.match(await p.innerText("#sheet .lnks"), /해당 없음/); assert.doesNotMatch(await p.innerText("#sheet .lnk"), /6개월/); await p.click("#sheet .x");
  // 비서로 적어도 합쳐지고, 되돌리면 같이 풀려요
  await a.say("1월 8일 10시 bcg 접종 캘박"); const yes = p.locator("#botBox button:has-text('넣기'), #botBox button:has-text('넣어')").first(); if (await yes.count()) await yes.click(); s = await st(); assert.equal(s.events[s.bkm.bk_bcg1.e].d, "2027-01-08"); assert.match(await p.innerText("#botBox"), /합쳤어요/);
  // 이미 예약이 있으면 새 날로 바꾼다고 알려요. 되돌리면 합친 것도 풀려요
  await p.click("#botBox button:has-text('되돌리기')"); s = await st(); assert.ok(!s.bkm.bk_bcg1 && !Object.values(s.events).some(e => e.d === "2027-01-08"));
  await add("2027-01-08", "BCG"); await p.click("#evForm button[type=submit]"); await add("2027-01-09", "BCG"); assert.match(await p.innerText(".evlnk"), /1\/8[^]*바꿔요/); await p.click("#evForm button[type=submit]"); s = await st(); assert.equal(s.events[s.bkm.bk_bcg1.e].d, "2027-01-09"); assert.ok(!Object.values(s.events).some(e => e.d === "2027-01-08")); await a.close();
});
await t("예약 전인 접종·검진: 마감일까지 나중에 할 일, 당일은 오늘, 지나면 밀린 일 / 일주일 전부터 알림창", async () => {
  const at = async (day, vax = {}) => { const a = await open(`${day}T10:00`, { ls: { "yw.events": JSON.stringify({ events: {}, vax }) } }), p = a.page; return { a, p, T: await p.innerText("#todoListT"), L: await p.innerText("#todoList") }; };
  let x = await at("2027-01-04"); assert.doesNotMatch(x.T, /BCG/); assert.match(x.L, /BCG 접종[\s\S]*예약하기[\s\S]*1\/12까지/); await noti(x.p); assert.equal(await x.p.isVisible("#bookBar"), false); await x.a.close();
  x = await at("2027-01-05"); assert.match(await x.p.innerText("#notiBtn"), /1/); await noti(x.p); assert.match(await x.p.innerText("#bookBar"), /BCG 접종 예약하세요\s*1\/12\(화\)까지예요/); assert.equal(await x.p.isVisible("#lateBar"), false); await x.a.close();
  x = await at("2027-01-05", { bk_bcg1: "2027-01-04" }); await noti(x.p); assert.equal(await x.p.isVisible("#bookBar"), false); await x.a.close();   // 예약하면 사라져요
  x = await at("2027-01-12"); assert.match(x.T, /BCG 접종[\s\S]*오늘까지/); assert.doesNotMatch(x.L, /BCG/); await x.a.close();
  x = await at("2027-01-13"); assert.match(x.T, /BCG 접종/); await noti(x.p); assert.match(await x.p.innerText("#lateBar"), /밀린 일이 1건 있어요[\s\S]*1\/12 BCG 접종 예약하기/); assert.doesNotMatch(await x.p.innerText("#bookBar"), /BCG/); await x.a.close();
  // 직접 적은 예약하기가 밀렸으면 밀린 일로만 세요
  const a = await open("2027-01-08T10:00", { ls: { "yw.events": JSON.stringify({ events: {}, todo: { t1: { x: "bcg 예약하기", d: "2027-01-07", st: 1, b: "bk_bcg1", at: 1 } } }) } });
  await noti(a.page); assert.match(await a.page.innerText("#lateBar"), /1건/); assert.equal(await a.page.isVisible("#bookBar"), false); await a.close();
});
await t("이어지지 않은 BCG 예약도 모든 화면에서 한 번만 나오고, 다녀온 뒤에도 다시 안 떠요", async () => {
  const show = async (doc, day) => {
    const a = await open(`${day}T14:30`, { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify({ events: {}, ...doc }) } }), p = a.page, go = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.clock.runFor(300); }, r = {};
    r.home = await p.locator(".todos li:not(.done):not(.donetog)", { hasText: /BCG|보건소/ }).allInnerTexts();
    await go("#cal"); r.cal = await p.locator("#calGrid button", { hasText: /BCG|보건소/ }).evaluateAll(l => l.map(x => x.innerText)); if (/2027-01/.test(day)) { await p.click("#calPrev"); r.cal.push(...await p.locator("#calGrid button:not(.out)", { hasText: /BCG/ }).evaluateAll(l => l.map(x => x.innerText))); }
    await go("#health/hosp"); r.hosp = (await p.$$eval("#hBook .rec", l => l.map(x => x.innerText))).filter(x => /BCG|보건소/.test(x));
    return { a, p, go, r, one: Object.fromEntries(Object.entries(r).map(([k, l]) => [k, l.length])) };
  };
  const hv = { d: "2027-01-05", t: "", title: "보건소 진료", who: "baby", m: "BCG접종" }, zz = { ...hv, m: "", title: "BCG 접종" };
  for (const doc of [{ events: { hvtest1: hv } }, { events: { zz1: zz } }, { events: { hvtest1: hv }, todo: { tb1: { x: "BCG접종", d: "2027-01-05", e: "hvtest1", done: false, at: 1 } } }]) {
    const x = await show(doc, "2026-12-29"); assert.equal(x.one.home, 1, JSON.stringify(x.r)); assert.equal(x.one.hosp, 1, JSON.stringify(x.r)); assert.ok(x.r.cal.length <= 1 && !x.r.cal.some(c => /^22/.test(c)), JSON.stringify(x.r));
    await x.go("#health/vax"); assert.match(await x.p.innerText("#gHealth"), /1\/5\(화\)/); await x.a.close();
  }
  // 가기로 한 날이 지나면 '다녀왔나요' 한 줄만. '예약하기'가 되살아나지 않아요
  let x = await show({ events: { hvtest1: hv } }, "2027-01-07"); assert.equal(x.one.home, 1, JSON.stringify(x.r)); assert.equal(x.one.hosp, 1, JSON.stringify(x.r)); assert.doesNotMatch(JSON.stringify(x.r), /예약하기|예약 전/);
  // 병원 칸에서 완료하면 맞았는지도 묻고, 맞았으면 어디에도 다시 안 떠요
  await x.p.click("#hBook button[aria-label$='완료']"); assert.match(await x.p.innerText("#sheetTitle"), /정말 맞았나요/); await x.p.click("#sheet button[type=submit]"); assert.ok((await evLs(x.p)).vax.bcg1);
  await x.p.clock.runFor(300); assert.doesNotMatch(await x.p.innerText("#hBook"), /BCG|보건소/); await x.go("#home"); assert.equal(await x.p.locator(".todos li:not(.done):not(.donetog)", { hasText: /BCG|보건소/ }).count(), 0); await x.a.close();
});
await t("캘린더: 직접 넣은 일정이 위, 할 일에서 온 것은 아래 (날짜 창·달·주)", async () => {
  const ev = (title, t = "", o = {}) => ({ d: "2026-12-29", t, title, who: "all", ...o }), td = Object.fromEntries(["택배 정리", "손톱가위", "바닥 청소", "주방 청소"].map((x, i) => ["t" + i, { x, d: "2026-12-29", e: "tdt" + i, done: false, at: i + 1 }]));
  const events = { ...Object.fromEntries(Object.entries(td).map(([id, v]) => ["td" + id, ev(v.x, id === "t0" ? "09:00" : "")])), ggab12: ev("구글 약속"), hvtest1: ev("소아과 진료", "15:00", { who: "baby" }), etest1: ev("집들이", "18:00"), etest2: ev("외할머니 오심", "", { d2: "2026-12-30" }), todo: td };
  const a = await open("2026-12-29T10:00", { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify({ events }) } }), p = a.page, want = ["외할머니 오심", "소아과 진료", "집들이", "구글 약속", "🩺 1차 영유아검진", "택배 정리", "손톱가위", "바닥 청소", "주방 청소"];
  await p.evaluate(() => { location.hash = "#cal"; }); const cell = p.locator("#calGrid button.today");
  const cc = await cell.locator(".cc:not(.sh)").allInnerTexts(); assert.deepEqual(cc.slice(0, 2), want.slice(0, 2)); assert.match(cc.at(-1), /^\+/);
  await cell.click(); assert.deepEqual((await p.locator("#calDay .ev .ti").allInnerTexts()).map(x => x.trim()), want);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.keyboard.press("Escape"); await p.click("#calView .seg.mini button[data-m=week]"); const w = await p.locator("#calGrid button.today .it").innerText(); assert.ok(w.indexOf("구글 약속") > 0 && w.indexOf("구글 약속") < w.indexOf("택배 정리")); await a.close();
});
await t("할 일을 끝내면 같이 넣은 캘린더 줄이 빠지고, 체크를 풀면 돌아와요. 직접 넣은 일정·병원 예약은 남아요", async () => {
  const D = "2026-12-29", ev = (title, o = {}) => ({ d: D, t: "", title, who: "all", ...o }), T = (x, e, o = {}) => ({ x, d: D, e, at: 1, done: false, ...o });
  const doc = { events: { tdt1: ev("택배 정리", { t: "09:00", m: "문 앞", g: "a0746474" + "31" }), tdt2: ev("옛 청소"), etest1: ev("집들이"), hvtest1: ev("소아과 진료", { who: "baby" }) },
    todo: { t1: T("택배 정리", "tdt1", { m: "문 앞" }), t2: T("옛 청소", "tdt2", { done: true, dt: "2026-12-28" }), t3: T("집들이", "etest1", { done: true, dt: D }), t4: T("소아과 진료", "hvtest1", { done: true, dt: D }) } };
  const a = await open(`${D}T10:00`, { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify(doc), "yw.gcal": JSON.stringify({ calId: "abcde@group.calendar.google.com" }) } }), p = a.page, st = () => evLs(p), ids = async () => Object.keys((await st()).events).sort();
  assert.deepEqual(await ids(), ["etest1", "hvtest1", "tdt1"]); assert.equal((await st()).trash.tdt2.by, "t");   // 전에 끝낸 것도 정리
  const li = x => p.locator("#homeView .todos li", { hasText: x }), gd = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.gcal")).gdel || {});
  await li("택배 정리").locator("input").click(); await li("택배 정리").locator("button:has-text('끝내기')").click().catch(() => p.click(".todos .asking button:has-text('끝내기')"));
  assert.deepEqual(await ids(), ["etest1", "hvtest1"]); assert.ok((await gd())["a074647431"]);   // 구글에서도 지워요
  await p.evaluate(() => { location.hash = "#cal"; }); assert.equal(await p.locator("#calGrid button", { hasText: "택배" }).count(), 0);
  await goSet(p, "일정"); assert.doesNotMatch(await p.innerText("#setView"), /택배/);
  await p.evaluate(() => { location.hash = "#home"; }); await p.locator("#homeView li.donetog button").first().click(); await li("택배 정리").locator("input").click();
  let s = await st(); const nid = s.todo.t1.e; assert.match(nid, /^td/); assert.deepEqual([s.todo.t1.done, s.events[nid].t, s.events[nid].m, s.trash.tdt1], [false, "09:00", "문 앞", undefined]); assert.equal(s.events[nid].gs, 1);
  assert.equal(await li("택배 정리").count(), 1); assert.deepEqual(a.errors || [], []); await a.close();
});
await t("전에 저절로 달력에 들어간 할 일은 종에서 한 번에 빼고, 휴지통에서 되돌릴 수 있어요", async () => {
  const D = "2026-12-29", ev = (title, o = {}) => ({ d: D, t: "", title, who: "all", ...o }), T = (x, e, o = {}) => ({ x, d: D, e, at: 1, done: false, ...o });
  const doc = { events: { tdt1: ev("택배 정리"), tdt2: ev("바닥 청소"), tdt3: ev("수유쿠션 받기", { t: "13:00" }), tdt4: ev("일부러 넣은 일"), etest1: ev("집들이") }, todo: { t1: T("택배 정리", "tdt1"), t2: T("바닥 청소", "tdt2"), t3: T("수유쿠션 받기", "tdt3"), t4: T("일부러 넣은 일", "tdt4", { ck: 1 }) } };
  const go = () => open(`${D}T10:00`, { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify(doc) } });
  let a = await go(), p = a.page; await noti(p); assert.match(await p.innerText("#todoCalBar"), /할 일 2개가 달력에도/); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click("#todoCalBar button:has-text('빼기')"); let s = await evLs(p); assert.deepEqual(Object.keys(s.events).sort(), ["etest1", "tdt3", "tdt4"]); assert.equal(await p.isVisible("#todoCalBar"), false); await notiX(p);
  assert.equal(await p.locator("#todoListT li", { hasText: /택배 정리|바닥 청소/ }).count(), 2); assert.deepEqual([s.todo.t1.d, s.todo.t1.done], [D, false]);
  await goSet(p, "일정"); await p.click("#setView button:has-text('일정 휴지통')"); await p.click("#sheet button[aria-label='택배 정리 되돌리기']"); s = await evLs(p); assert.equal(s.events[s.todo.t1.e].title, "택배 정리"); assert.equal(s.todo.t1.ck, 1); await p.click("#sheet .x");
  assert.equal(await p.evaluate(() => document.querySelector("#todoCalBar").hidden), true); assert.deepEqual(a.errors || [], []); await a.close();
  a = await go(); p = a.page; await noti(p); await p.click("#todoCalBar button:has-text('그대로')"); s = await evLs(p); assert.equal(Object.keys(s.events).length, 5); assert.equal(await p.isVisible("#todoCalBar"), false); await a.close();
});
await t("비서로 넣은 할 일은 홈에만, 캘린더에도 넣으라고 하면 캘린더에도", async () => {
  const a = await open("2026-12-29T10:00"), p = a.page; await a.say("할 일 추가 여권 신청 1월 5일까지"); let s = await evLs(p); assert.equal(Object.values(s.todo).length, 1); assert.equal(Object.keys(s.events).length, 0);
  await a.say("할 일 추가 캘린더에도 여행 짐 싸기 1월 6일까지"); s = await evLs(p); assert.deepEqual(Object.values(s.events).map(e => e.d), ["2027-01-06"]); await a.close();
});
await t("날짜 창: 메모가 누르지 않아도 줄 아래에 보여요 (일정·병원·접종·검진)", async () => {
  const D = "2026-12-29", ev = (title, m, o = {}) => ({ d: D, t: "", title, who: "baby", ...(m ? { m } : {}), ...o });
  const a = await open(`${D}T10:00`, { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify({ events: { e1: ev("집들이", "케이크 찾기\n주차는 뒤쪽"), hvt1: ev("소아과 진료", "배꼽 육아종", { t: "10:00" }), e2: ev("BCG 접종", "수요일 오전만"), e3: ev("메모 없는 일정") }, bkm: { bk_bcg1: { e: "e2" }, bk_c1: { m: "수첩 챙기기" } } }) } }), p = a.page;
  await p.evaluate(() => { location.hash = "#cal"; }); await p.click("#calGrid button.today"); const row = x => p.locator("#calDay .ev", { hasText: x });
  for (const [x, m] of [["집들이", "케이크 찾기\n주차는 뒤쪽"], ["소아과 진료", "배꼽 육아종"], ["BCG", "수요일 오전만"], ["1차 영유아검진", "수첩 챙기기"]]) { assert.equal(await row(x).locator(".evmemo").innerText(), m); assert.ok(await row(x).locator(".evmemo").isVisible()); }
  assert.equal(await row("메모 없는").locator(".evmemo").count(), 0); if (process.env.SHOT) { await p.waitForTimeout(600); await p.clock.runFor(600); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT }); } await a.close();
});
await t("끝낸 일은 날짜별로 묶여 접었다 펴지고, 정렬 옆 '+ 추가'로 할 일·일정·병원까지 적어요", async () => {
  const D = "2026-12-29", T = (x, d, dt, o = {}) => ({ x, ...(d ? { d } : {}), at: 1, done: !!dt, ...(dt ? { dt } : {}), ...o });
  const a = await open(`${D}T10:00`, { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify({ events: { e1: { d: D, t: "", title: "집들이", who: "all" } }, todo: { a1: T("창문 청소", D, D), a2: T("택배 정리", D, D), b1: T("분유 사기", "2026-12-28", "2026-12-28"), c1: T("서류 내기", "2026-12-27", "2026-12-27"), d1: T("손톱가위", "", "2026-12-20"), l1: T("바닥 청소", D) } }) } }), p = a.page;
  const heads = () => p.locator("#todoListT .doneday").allInnerTexts(), rows = () => p.locator("#todoListT li.done .tx").allInnerTexts();
  await p.click("#todoListT button:has-text('끝낸 일 4개')"); assert.deepEqual((await heads()).map(x => x.replace(/\s+/g, " ")), ["오늘 12/29(화)2개 ▴", "12/28(월)1개 ▾", "12/27(일)1개 ▾"]); assert.deepEqual((await rows()).sort(), ["창문 청소", "택배 정리"]);
  assert.doesNotMatch((await p.locator("#todoListT li.done").allInnerTexts()).join(), /오늘/);
  await p.click("#todoListT .doneday:has-text('12/28') button"); assert.equal((await rows()).length, 3); await p.click("#todoListT .doneday:has-text('오늘') button"); assert.deepEqual(await rows(), ["분유 사기"]);
  await p.locator("#todoListT li.done", { hasText: "분유" }).locator("input").click(); assert.equal((await evLs(p)).todo.b1.done, false); assert.equal((await heads()).length, 2);
  // 체크한 캘린더 일정도 끝낸 날 아래로
  await p.locator("#todoListT li", { hasText: "집들이" }).locator("input").click(); await p.click(".okask .yes"); assert.match((await heads())[0], /3개/);
  if (process.env.SHOT) { await p.click("#todoListT .doneday:has-text('오늘') button"); await p.screenshot({ path: process.env.SHOT }); }
  // 추가: 오늘 칸은 오늘 할 일, 나중에 칸은 나중에 할 일
  for (const [b, x, d] of [["#todoNewT", "젖병 삶기", D], ["#todoNewL", "카시트 보기", undefined]]) { await p.click(b); await p.fill("#todoNew", x); await p.click("#sheet button[type=submit]"); assert.equal(Object.values((await evLs(p)).todo).find(v => v.x === x).d, d); }
  // 비서 +의 '일정'과 같은 창이라 일정·접종·병원으로 바꿀 수 있고, 돌아와도 고른 칸과 적은 말이 남아요
  const kind = k => p.click(`#addKind button:text-is('${k}')`), at = () => p.innerText("#sheet .todoform .seg [aria-pressed=true]"); await p.click("#todoNewL"); assert.deepEqual(await p.locator("#addKind button").allInnerTexts(), ["할 일", "일정", "접종·검진", "병원"]); assert.equal(await p.innerText("#addKind [aria-pressed=true]"), "할 일"); assert.equal(await at(), "나중에 할 일");
  await p.fill("#todoNew", "돌잔치 알아보기"); await kind("일정"); await kind("할 일"); assert.equal(await at(), "나중에 할 일"); assert.equal(await p.inputValue("#todoNew"), "돌잔치 알아보기"); await kind("병원"); assert.ok(await p.isVisible("#hbNm")); await p.click("#sheet .x"); await p.click("#todoNewT"); assert.equal(await at(), "오늘 할 일"); await p.click("#sheet .x");
  const box = await p.evaluate(() => ["#todoSortT", "#todoNewT"].map(q => { const r = document.querySelector(q).getBoundingClientRect(), at = (x, y) => document.elementFromPoint(x, y)?.id; return [at(r.x + r.width / 2, r.y + 2), at(r.x + r.width / 2, r.y - 8)]; })); assert.equal(box[0][0], "todoSortT"); assert.deepEqual(box[1], ["todoNewT", "todoNewT"]);
  assert.deepEqual(a.errors || [], []); await a.close();
});
await t("병원 칸 다가오는 예약: 같은 접종은 가는 날이 적힌 한 줄만 나와요", async () => {
  const go = async (events, extra = {}) => { const a = await open("2026-12-29T14:30", { ls: { "yw.birth": "2026-12-15", "yw.events": JSON.stringify({ events, ...extra }) } }); await a.page.evaluate(() => { location.hash = "#health/hosp"; }); await a.page.clock.runFor(300); const l = await a.page.$$eval("#hBook .rec", l => l.map(x => x.innerText.replace(/\s+/g, " "))); await a.close(); return l; };
  const bcg = l => l.filter(x => /BCG|보건소/.test(x)), hv = { d: "2027-01-05", t: "", title: "보건소 진료", who: "baby", m: "BCG접종" };
  let l = bcg(await go({})); assert.equal(l.length, 1); assert.match(l[0], /아직 예약 전이에요/);   // 예약 전이면 그대로
  l = bcg(await go({ hvtest1: hv })); assert.equal(l.length, 1, l.join("|")); assert.match(l[0], /1\/5\(화\).*보건소 진료/);   // 병원 예약 메모에 적은 것
  l = bcg(await go({ zz1: { ...hv, m: "", title: "BCG접종" } })); assert.equal(l.length, 1, l.join("|")); assert.match(l[0], /1\/5\(화\)/);   // 캘린더에 적은 것
  l = bcg(await go({ hvtest1: { ...hv, m: "" } }, { todo: { tb1: { x: "BCG접종", d: "2027-01-05", e: "hvtest1", done: false, at: 1 } } })); assert.equal(l.length, 1, l.join("|")); assert.match(l[0], /보건소 진료/);   // 할 일에 이어진 것
  l = bcg(await go({ zz1: { ...hv, m: "", title: "BCG 접종 (예약)" }, hvtest1: hv }, { bkm: { bk_bcg1: { e: "zz1" } }, vax: { bk_bcg1: "2026-12-28" } })); assert.equal(l.length, 1, l.join("|")); assert.match(l[0], /BCG 접종/);   // 같은 날 두 번 적은 것
  l = await go({ hvtest1: { ...hv, m: "황달 확인" } }); assert.equal(bcg(l).length, 2, l.join("|"));   // 다른 일로 가는 날은 접종 줄을 안 가려요
});
await t("같은 접종은 어디에 적었든 한 줄만 보이고, 예약 단계 글은 안 나와요. 지운 예약은 다시 안 떠요", async () => {
  const bcg = async (doc, day = "2026-12-29") => { const a = await open(`${day}T10:00`, { ls: { "yw.events": JSON.stringify({ events: {}, ...doc }) } }), l = a.page.locator(".todos li:not(.done):not(.donetog)", { hasText: /bcg/i }); return { a, p: a.page, l, n: await l.count(), x: (await l.allInnerTexts()).join("|") }; };
  const ev = (d, title, o = {}) => ({ d, t: "", title, who: "all", ...o });
  let r = await bcg({ events: { bkq: ev("2027-01-05", "BCG 접종 (예약)", { who: "baby" }) }, bkm: { bk_bcg1: { e: "bkq", m: "수요일" } }, todo: { ta: { x: "BCG접종", d: "2027-01-05", b: "bk_bcg1", pv: "BCG 접종 (예약)", at: 1 } } });   // 예약 표시만 빠진 것
  assert.equal(r.n, 1, r.x); assert.match(r.x, /BCG[^]*1\/5\(화\)/); assert.doesNotMatch(await r.p.innerText(".todos >> nth=1"), /방문하기|이어서|›|①|②/); await r.a.close();
  for (const doc of [{ todo: { ta: { x: "BCG접종", d: "2027-01-05", nc: 1, at: 1 } } },
    { events: { hvq: ev("2027-01-05", "서구보건소 진료", { who: "baby", m: "BCG접종" }) }, todo: { ta: { x: "BCG접종", d: "2027-01-05", e: "hvq", at: 1 } } },
    { events: { z1: ev("2027-01-05", "BCG 접종") } },
    { events: { z1: ev("2027-01-05", "BCG 접종") }, todo: { ta: { x: "BCG접종", d: "2027-01-05", nc: 1, at: 1 } } },
    { events: { bkq: ev("2027-01-05", "BCG 접종 (예약)", { who: "baby" }) }, bkm: { bk_bcg1: { e: "bkq" } }, vax: { bk_bcg1: "2026-12-28" }, todo: { ta: { x: "BCG 예약하기", st: 1, b: "bk_bcg1", at: 1 }, tb: { x: "BCG접종", d: "2027-01-05", b: "bk_bcg1", at: 2 } } }]) {
    r = await bcg(doc); assert.equal(r.n, 1, JSON.stringify(doc) + r.x); assert.match(r.x, /1\/5\(화\)/);
    assert.ok(!(await evLs(r.p))?.vax?.bcg1); await r.a.close();
  }
  // 이어지지 않은 것도 끝내면 정말 맞았는지 묻고, 짝 일정까지 같이 끝나요
  r = await bcg({ events: { z1: ev("2027-01-05", "BCG 접종") }, todo: { ta: { x: "BCG접종", d: "2027-01-05", nc: 1, at: 1 } } });
  await r.l.locator("input").click(); await r.p.click(".okask .yes"); assert.match(await r.p.innerText("#sheet"), /정말 맞았나요/); await r.p.click("#sheet button[type=submit]");
  assert.equal((await evLs(r.p)).vax.bcg1, "2026-12-29"); assert.equal(await r.l.count(), 0, (await r.l.allInnerTexts()).join("|") + JSON.stringify(await evLs(r.p))); await r.a.close();
  // 끝내고 지운 뒤 접종 체크를 풀어도 지운 예약이 아니라 자동 안내 한 줄만
  r = await bcg({ events: { bkq: ev("2027-01-05", "BCG 접종 (예약)", { who: "baby" }) }, bkm: { bk_bcg1: { e: "bkq" } }, vax: { bk_bcg1: "2026-12-28", bcg1: "2026-12-28" }, todo: { ta: { x: "BCG접종", d: "2027-01-05", b: "bk_bcg1", done: true, dt: "2026-12-28", at: 1 } } });
  assert.equal(r.n, 0, r.x); await r.p.click("#todoList .donetog button:has-text('끝낸 일')"); await r.p.click("#todoList li.done:has-text('BCG접종') .del"); await r.p.click(".delask .yes"); let s = await evLs(r.p); assert.ok(!s.events.bkq && !s.todo.ta && s.vax.bcg1 && !s.bkm.bk_bcg1?.e); await r.a.close();
  // 진행 중인 할 일을 지우면 일정도 같이 지워지고 자동 안내만 남아요
  r = await bcg({ events: { bkq: ev("2027-01-05", "BCG 접종 (예약)", { who: "baby" }) }, bkm: { bk_bcg1: { e: "bkq" } }, vax: { bk_bcg1: "2026-12-28" }, todo: { ta: { x: "BCG접종", d: "2027-01-05", b: "bk_bcg1", at: 1 } } });
  await r.l.locator(".del").click(); await r.p.click(".delask .yes"); s = await evLs(r.p); assert.ok(!s.events.bkq && !s.vax.bk_bcg1); assert.equal(await r.l.count(), 1); assert.match(await r.l.innerText(), /BCG 접종 예약하기[^]*1\/12/);
  // 네모는 작게, 누르는 넓이는 44px
  const k = await r.p.evaluate(() => { const i = document.querySelector("#todoList li input"), l = i.closest("label"); return [i.offsetWidth, l.offsetWidth, l.offsetHeight]; }); assert.deepEqual(k, [18, 44, 44]); await r.a.close();
});
await t("나중에 할 일 날짜: 마감일은 '1/19까지', 일정은 '1/5(화)', 내일·모레는 말로 한 줄", async () => {
  const ev = (d, title, t = "") => ({ d, t, title, who: "all" }), a = await open("2026-12-29T10:00", { ls: { "yw.events": JSON.stringify({ events: { e1: ev("2026-12-30", "가일정", "10:00"), e2: ev("2026-12-31", "나일정"), e3: ev("2027-01-05", "다일정", "14:00") }, todo: { a1: { x: "가마감", d: "2026-12-30", nc: 1, at: 1 }, a2: { x: "나마감", d: "2026-12-31", nc: 1, at: 2 }, a3: { x: "다마감", d: "2027-01-19", nc: 1, at: 3 } } }) } });
  const got = async x => a.page.locator("#todoList li", { hasText: x }).locator(".day").innerText();
  assert.deepEqual(await Promise.all(["가일정", "나일정", "다일정", "가마감", "나마감", "다마감"].map(got)), ["내일", "모레", "1/5(화)", "내일까지", "모레까지", "1/19까지"]); await a.close();
});
await t("예약하기에서 '이어서 할 일'도 같은 창: 채워서 열리고, 다른 일로 바꿔 적으면 새 할 일로", async () => {
  const go = async (bk = "BCG 접종") => { const a = await open("2026-12-29T10:00"), p = a.page; await p.locator(".todos li", { hasText: bk }).locator("input").click(); await p.click(".okask .more"); return { a, p }; };
  const on = p => p.$$eval("#sheet .lnkc button", l => l.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent)), bcg = p => p.locator(".todos li:not(.done):not(.donetog)", { hasText: /BCG/ });
  let { a, p } = await go(); assert.equal(await p.inputValue("#todoNew"), "BCG 접종"); assert.deepEqual(await on(p), ["캘린더", "접종"]);
  await p.fill("#sheet input[type=date]", "2027-01-06"); await p.fill("#sheet .visit input", "서구보건소"); await p.click("#sheet button[type=submit]");
  let s = await evLs(p); assert.equal(s.events[s.bkm.bk_bcg1.e].d, "2027-01-06"); assert.ok(!s.vax.bcg1 && s.vax.bk_bcg1); assert.equal(await bcg(p).count(), 1); assert.match(await bcg(p).innerText(), /1\/6\(수\)/); await a.close();
  // 이름만 바꾸면 그 이름으로 한 줄
  ({ a, p } = await go()); await p.fill("#todoNew", "BCG 접종 맞히러 가기"); assert.deepEqual(await on(p), ["캘린더", "접종"]); await p.fill("#sheet input[type=date]", "2027-01-06"); await p.click("#sheet button[type=submit]");
  s = await evLs(p); assert.equal(Object.values(s.todo).filter(v => /맞히러/.test(v.x)).length, 1); assert.equal(await bcg(p).count(), 1); assert.match(await bcg(p).innerText(), /맞히러 가기/); assert.ok(!s.vax.bcg1); await a.close();
  // 다른 일이면 예약하기는 끝나고 새 할 일만
  ({ a, p } = await go()); await p.fill("#todoNew", "아기수첩 챙기기"); assert.deepEqual(await on(p), []); await p.click("#sheet button[type=submit]");
  s = await evLs(p); assert.ok(Object.values(s.todo).some(v => v.x === "아기수첩 챙기기" && !v.b) && s.bkm.bk_bcg1.f === 1 && !s.vax.bcg1); assert.equal(await bcg(p).count(), 0); await a.close();
});
await t("예약하기: 메모와 병원 가는 날, 그날 캘린더·할 일", async () => {
  const a = await open("2026-12-23T05:30"), p = a.page, openRow = () => p.click(".todos button.tx:has-text('BCG 접종')");
  await openRow(); await p.fill("#sheet textarea", "보건소에 전화"); await p.click("#scrim", { position: { x: 10, y: 10 } });   // 저장을 안 눌러도 남아요
  assert.equal((await evLs(p)).bkm.bk_bcg1.m, "보건소에 전화"); assert.match(await bkRow(p).innerText(), /📝/);
  await bkRow(p).locator("input").click(); await p.click(".todos .okask .more");   // '이어서 할 일'이면 창이 열리고 아직 예약 표시는 안 돼요
  assert.equal((await evLs(p)).vax.bk_bcg1, undefined); assert.equal(await p.inputValue("#sheet textarea"), "보건소에 전화"); assert.equal(await bkRow(p).locator("input").isChecked(), false);
  await p.fill("#sheet input[type=date]", "2027-01-06"); await p.click("#sheet button:has-text('+ 시각')"); await p.click("#sheet button[type=submit]");
  let l = await evLs(p), id = l.bkm.bk_bcg1.e;
  assert.deepEqual([l.events[id].d, l.events[id].t, l.events[id].title, l.events[id].m, l.vax.bk_bcg1], ["2027-01-06", "10:00", "BCG 접종 (예약)", "보건소에 전화", "2026-12-23"]);
  // 고치기: 날짜를 옮겨도 일정은 하나
  assert.match(await p.innerText("#todoList li:has-text('BCG')"), /1\/6\(수\)/); assert.equal(await p.locator(".todos li", { hasText: "BCG" }).count(), 1);   // 같은 일이 방문하기로 한 줄만
  await openRow(); assert.match(await p.innerText("#sheet"), /2027\.0?1\.0?6\(수\) 10:00에 가요[\s\S]*12\/23에 예약 체크/);
  await p.fill("#sheet input[type=date]", "2027-01-13"); await p.fill("#sheet textarea", "아기수첩"); await p.click("#sheet button[type=submit]");
  l = await evLs(p); assert.deepEqual(Object.values(l.events).map(e => [e.d, e.t, e.m]), [["2027-01-13", "10:00", "아기수첩"]]);
  // 취소는 창에서 두 번 눌러요. 메모는 남고 일정은 휴지통으로
  await openRow(); assert.equal(Object.keys((await evLs(p)).events).length, 1);
  await p.click("#sheet button:has-text('예약 취소')"); await p.click("#sheet button:has-text('한 번 더')");
  l = await evLs(p); assert.deepEqual([Object.keys(l.events).length, Object.keys(l.trash).length, l.vax.bk_bcg1, l.bkm.bk_bcg1], [0, 1, undefined, { m: "아기수첩" }]);
  await a.close();
  // 병원 가는 날이 되면 오늘 할 일에
  const b = await open("2027-01-06T08:00", { ls: { "yw.events": JSON.stringify({ events: { bkx: { d: "2027-01-06", t: "10:00", title: "BCG 접종 (예약)", who: "baby", m: "아기수첩" } }, vax: { bk_bcg1: "2026-12-23", bk_c1: "2026-12-23" }, bkm: { bk_bcg1: { m: "아기수첩", e: "bkx" } } }) } });
  assert.match(await b.page.innerText(".todos"), /10:00 BCG 접종 \(예약\)/);
  await b.page.goto(URL0 + "#health/chk"); await b.close();
});
await t("캘린더에서 접종 날짜·장소 바꾸기: 예약한 날이 권장일을 대신해요", async () => {
  const a = await open("2026-12-24T17:25"), p = a.page, day = async d => {   // 그 달로 넘겨서 날짜 칸을 눌러요
    if (await p.locator("#calSheet").isVisible()) await p.keyboard.press("Escape");
    const [y, m, dd] = d.split("-").map(Number), at = async () => { const x = (await p.innerText("#calLabel")).match(/(\d+)년 (\d+)월/); return x[1] * 12 + +x[2]; };
    while (await at() < y * 12 + m) await p.click("#calNext"); while (await at() > y * 12 + m) await p.click("#calPrev");
    await p.locator("#calGrid").getByRole("button", { name: new RegExp(`${m}월 ${dd}일`) }).first().click();
  };
  await p.click("#tabCal"); await p.waitForFunction(() => /월/.test(document.querySelector("#calLabel").innerText)); await day("2026-12-22");   // 탭은 누른 바로 뒤가 아니라 주소가 바뀐 다음에 그려져요
  await p.click("#calDay button:has-text('바꾸기')");
  await p.fill("#sheet input[type=date]", "2027-01-06"); await p.fill("#sheet input[type=text]", "서구보건소"); await p.click("#sheet button[type=submit]");
  let l = await evLs(p); const id = l.bkm.bk_bcg1.e;
  assert.deepEqual([l.events[id].d, l.events[id].title, l.bkm.bk_bcg1.p, l.vax.bk_bcg1], ["2027-01-06", "BCG 접종 (서구보건소)", "서구보건소", "2026-12-24"]);
  assert.match(await p.innerText("#calDayTitle"), /1월 6일/); assert.match(await p.innerText("#calDay"), /BCG 접종 \(서구보건소\)[\s\S]*생후 7일/);
  assert.equal(await p.locator("#calDay button:has-text('완료')").isDisabled(), true);
  await day("2026-12-22"); assert.doesNotMatch(await p.innerText("#calDay"), /BCG/);
  // 다시 바꾸면 일정은 하나인 채로 이름의 장소도 바뀌어요
  await day("2027-01-06"); await p.click("#calDay .ev .ti"); assert.equal(await p.inputValue("#sheet input[type=text]"), "서구보건소");
  await p.fill("#sheet input[type=text]", "미즈피아"); await p.fill("#sheet input[type=date]", "2026-12-23"); await p.click("#sheet button[type=submit]");
  l = await evLs(p); assert.deepEqual(Object.values(l.events).map(e => [e.d, e.title]), [["2026-12-23", "BCG 접종 (미즈피아)"]]);
  // 완료하면 접종도 그날 맞은 것으로, 취소하면 풀려요
  await p.click("#calDay button:has-text('완료')"); assert.ok(!(await evLs(p)).vax.bcg1); await p.click("#sheet button[type=submit]"); assert.equal((await evLs(p)).vax.bcg1, "2026-12-23");
  await p.click("#calDay button:has-text('완료 취소')"); assert.equal((await evLs(p)).vax.bcg1, undefined);
  // 예약을 취소하면 권장일로 돌아와요. 검진도 똑같이 바꿔요
  await p.click("#calDay button:has-text('바꾸기')"); await p.click("#sheet button:has-text('예약 취소')"); await p.click("#sheet button:has-text('한 번 더')");
  await day("2026-12-22"); assert.match(await p.innerText("#calDay"), /💉 BCG/);
  await day("2026-12-29"); await p.click("#calDay .ev:has-text('1차 영유아검진') button:has-text('바꾸기')");
  await p.fill("#sheet input[type=date]", "2027-01-08"); await p.click("#sheet button[type=submit]");
  await day("2026-12-29"); assert.doesNotMatch(await p.innerText("#calDay"), /영유아검진/); await a.close();
});
await t("접종·병원·캘린더·할 일이 같은 예약을 봐요", async () => {
  const ls = { "yw.events": JSON.stringify({ events: { bkx: { d: "2027-01-06", t: "10:00", title: "BCG 접종 (서구보건소)", who: "baby" } }, vax: { bk_bcg1: "2026-12-23", bk_c1: "2026-12-23" }, bkm: { bk_bcg1: { p: "서구보건소", e: "bkx" } } }) };
  const a = await open("2027-01-06T11:00", { ls }), p = a.page, hosp = () => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem("yw.care") || "{}")).flatMap(d => Object.values(d)).filter(e => e.k === "hosp").map(e => [e.t, e.nm, e.memo]));
  // 할 일에서 누르면 예약 창
  await p.click(".todos button.tx:has-text('서구보건소')"); assert.equal(await p.inputValue("#sheet input[type=text]"), "서구보건소"); await p.keyboard.press("Escape");
  // 접종 칸에도 예약이 보여요
  await p.goto(URL0 + "#health/vax"); await p.click("#vxByDate"); assert.match(await p.innerText(".vx:has-text('BCG')"), /1\/6\(수\) 10:00 예약 · 서구보건소/);
  // 병원 칸에서 완료 → 접종 완료, 병원 기록 한 줄, 할 일도 끝
  await p.goto(URL0 + "#health/hosp"); assert.match(await p.innerText("#hBook"), /BCG 접종 \(서구보건소\)/);
  await p.click("#hBook button[aria-label^='BCG 접종'][aria-label$='완료']"); assert.ok(!(await evLs(p)).vax.bcg1); await p.click("#sheet button[type=submit]");
  assert.equal((await evLs(p)).vax.bcg1, "2027-01-06"); assert.deepEqual(await hosp(), [["10:00", "서구보건소", "BCG 접종"]]);
  assert.doesNotMatch(await p.innerText("#hBook"), /BCG/); assert.match(await p.innerText("#hHosp"), /서구보건소/);
  await p.goto(URL0 + "#home"); await p.click("button:has-text('끝낸 일')"); const box = p.locator(".todos li", { hasText: "BCG 접종 (서구보건소)" }).locator("input"); assert.equal(await box.isChecked(), true);
  // 할 일에서 완료를 풀면 접종과 병원 기록도 같이 풀려요
  await box.click(); assert.equal((await evLs(p)).vax.bcg1, undefined); assert.deepEqual(await hosp(), []); await a.close();
});
await t("병원 예약과 방문 기록이 캘린더·할 일과 이어져요", async () => {
  const a = await open("2026-12-27T09:30"), p = a.page, ids = async () => Object.entries((await evLs(p)).events).filter(([k]) => k.startsWith("hv"));
  const hosp = () => p.evaluate(() => Object.entries(JSON.parse(localStorage.getItem("yw.care") || "{}")).flatMap(([d, l]) => Object.entries(l).filter(([, e]) => e.k === "hosp").map(([id, e]) => [d, e.t, e.nm, e.memo, id])));
  const go = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.clock.runFor(300); };
  const book = async (nm, d, m) => { await plus(p, ADD); await p.click("#addKind button:text-is('병원')"); await p.fill("#hbNm", nm); await p.fill("#hbD", d); await p.fill("#hbM", m); await p.click("#sheet button:has-text('+ 시각 넣기')"); await p.click("#sheet button[type=submit]"); };
  // 예약 → 캘린더 일정, 다가오는 예약. 아직 병원 기록은 없어요
  await go("#health/hosp"); await book("우리소아과", "2026-12-30", "황달 확인");
  let [[id, e]] = await ids(); assert.deepEqual([e.d, e.t, e.title, e.m, e.who], ["2026-12-30", "10:00", "우리소아과 진료", "황달 확인", "baby"]); assert.deepEqual(await hosp(), []);
  assert.match(await p.innerText("#hBook"), /12\/30\(수\) 10:00[\s\S]*우리소아과 진료[\s\S]*황달 확인[\s\S]*바꾸기/);
  // 오늘로 바꾸면 일정은 하나인 채 오늘 할 일에 뜨고, 체크하면 병원 기록이 생겨요
  await p.click("#hBook button[aria-label='우리소아과 진료 바꾸기']"); await p.fill("#hbD", "2026-12-27"); await p.click("#sheet button[type=submit]"); assert.equal((await ids()).length, 1);
  await go("#home"); const li = p.locator(".todos li", { hasText: "우리소아과 진료" }); await li.locator("input").click(); await p.click(".okask .yes");
  assert.deepEqual(await hosp(), [["d20261227", "09:30", "우리소아과", "황달 확인", id]]); assert.equal(Object.values((await evLs(p)).todo).filter(x => x.c && x.done).length, 1);
  // 끝낸 일에서 풀면 기록도 풀리고, 병원 칸에서 완료해도 같아요
  await p.click("button:has-text('끝낸 일')"); await li.locator("input").click(); assert.deepEqual(await hosp(), []); assert.equal(Object.keys((await evLs(p)).todo).length, 0);
  await go("#health/hosp"); await p.click("#hBook button[aria-label='우리소아과 진료 완료']"); assert.equal((await hosp()).length, 1); assert.doesNotMatch(await p.innerText("#hBook"), /우리소아과/);
  // 기록을 고치면 일정도 옮겨지고, 지우면 일정은 휴지통으로
  await p.click("#hHosp .rtx"); await p.fill("#ceD", "2026-12-26"); await p.fill("#ceS", "수치 9"); await p.click("#sheet button[type=submit]");
  e = (await ids())[0][1]; assert.deepEqual([e.d, e.m], ["2026-12-26", "수치 9"]); assert.equal((await hosp())[0][0], "d20261226");
  await p.click("#hHosp button[aria-label$='지우기']"); await p.click("#hHosp .yes"); assert.deepEqual([(await ids()).length, (await hosp()).length, Object.keys((await evLs(p)).trash).length], [0, 0, 1]);
  // 방문 기록 → 그날 캘린더에 다녀온 일정, 오늘이면 끝낸 일. 캘린더에서 날짜를 고치면 기록도 옮겨져요
  await plus(p, ADD); await p.click("#addKind button:text-is('병원')"); await p.click("#sheet button:has-text('이미 다녀왔어요')"); await p.fill("#hfNm", "튼튼소아과"); await p.click("#hForm button[type=submit]");
  assert.deepEqual((await ids()).map(([, x]) => [x.d, x.title]), [["2026-12-27", "튼튼소아과 진료"]]); await go("#home"); assert.match(await p.innerText(".todos"), /끝낸 일/);
  await go("#cal"); await p.locator("#calGrid [aria-label*='12월 27일']").click(); assert.match(await p.innerText("#calDay"), /튼튼소아과 진료[\s\S]*다녀왔어요/);
  await p.click("#calDay .ev .ti"); await p.fill("#evDate", "2026-12-25"); await p.click("#evForm button[type=submit]"); assert.equal((await hosp())[0][0], "d20261225"); await p.keyboard.press("Escape");
  // 같은 날 예약이 있으면 말로 한 기록이 그 예약을 끝내요 (일정이 두 개가 되지 않아요). 되돌리면 예약으로 돌아와요
  await go("#health/hosp"); await book("하나소아과", "2026-12-27", "접종 상담"); const n = (await ids()).length;
  await go("#home"); await a.say("하나소아과 다녀왔어"); assert.equal((await ids()).length, n); assert.equal((await hosp()).filter(x => x[2] === "하나소아과").length, 1);
  await p.click("button:has-text('되돌리기')"); assert.equal((await hosp()).filter(x => x[2] === "하나소아과").length, 0); assert.ok((await ids()).some(([, x]) => x.title === "하나소아과 진료" && x.m === "접종 상담"));
  // 예약 취소는 두 번 눌러요
  await go("#health/hosp"); await p.click("#hBook .rtx:has-text('하나소아과')"); await p.click("#sheet button:has-text('예약 취소')"); assert.equal((await ids()).length, n); await p.click("#sheet button:has-text('한 번 더')"); assert.equal((await ids()).length, n - 1);
  assert.deepEqual(a.errors || [], []); await a.close();
});
await t("지난 병원 예약은 다녀왔는지 물어보고, 그날로 기록해요", async () => {
  const ev = { hve1: { d: "2026-12-24", t: "14:00", title: "우리소아과 진료", who: "baby" }, hve2: { d: "2026-11-01", t: "", title: "옛소아과 진료", who: "baby" } };
  const a = await open("2026-12-27T09:30", { ls: { "yw.events": JSON.stringify({ events: ev }) } }), p = a.page; await p.evaluate(() => { location.hash = "#health/hosp"; }); await p.waitForSelector("#hBook .rec");
  assert.match(await p.innerText("#hBook"), /우리소아과 진료[\s\S]*예약한 날이 지났어요/); assert.doesNotMatch(await p.innerText("#hBook"), /옛소아과/);
  await p.click("#hBook button[aria-label='우리소아과 진료 완료']"); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("yw.care")).d20261224.hve1.t), "14:00"); await a.close();
});
const GROW = p => p.evaluate(() => JSON.parse(localStorage.getItem("yw.growth") || "{}"));
await t("우리 집: 처음에는 고정지출과 할부만 넣어요. 뱅크샐러드·생활비는 숨어 있고 켜면 그대로 나와요", async () => {
  const old = { hset: { bud: 1300000, pDad: 25 }, spend: { m202612: { dad: { c: { 식비: 420000 }, n: 3, to: "2026-12-20" } } } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify(old) } }), p = a.page, view = () => p.innerText("#moneyView"); await p.click("#tabMoney");
  assert.equal(await p.locator("#houseSeg").count(), 0); await p.waitForSelector("#moneySeg button"); assert.deepEqual(await p.locator("#moneySeg button").allInnerTexts(), ["요약", "생활비", "이벤트비", "고정비", "적금"]); assert.doesNotMatch(await view(), /뱅크샐러드 파일|목표 생활비/);
  const add = async (btn, name, won, more) => { await p.click(`#moneyView button:has-text('${btn}')`); await p.fill("#fxT", name); await p.fill("#fxA", String(won)); await more(); await p.click("#mForm button[type=submit]"); };
  await p.click("#moneyView button:has-text('고정지출 넣기')"); assert.deepEqual(await p.locator("#fxK option").evaluateAll(l => l.map(x => x.value)), ["m", "v", "y", "o"]); await p.click("#sheet .x");
  await add("고정지출 넣기", "대출", 850000, () => p.selectOption("#fxD", "25"));
  await add("고정지출 넣기", "자동차 보험", 720000, async () => { await p.selectOption("#fxK", "y"); await p.selectOption("#fxD", "10"); await p.selectOption("#fxBm", "2"); });
  await add("할부 넣기", "냉장고", 1200000, async () => { assert.equal(await p.locator("#fxK").isVisible(), false); await p.fill("#fxN", "12"); await p.selectOption("#fxD", "28"); });
  // 옮길 돈·나누기 없이 이번 달 고정지출과 할부만. 1년에 한 번은 이번 달 합계에 안 넣고 아래에 펼쳐 보여요
  assert.equal(await p.innerText("#hFix"), "850,000원"); assert.equal(await p.innerText("#hInst"), "100,000원"); assert.equal(await p.innerText("#hAll"), "950,000원"); assert.equal(await p.locator("#hOut, .hpay, #moneyView details").count(), 0); assert.doesNotMatch(await view(), /목표 생활비|뱅크샐러드 파일|옮길/); assert.match(await view(), /0\/12번 냄[\s\S]*120만원 남음/);
  assert.equal(await p.locator(".hrow:has-text('냉장고')").count(), 0); assert.deepEqual(Object.values((await GROW(p)).fix).map(x => [x.k, x.p]), [["m", "bank"], ["y", "bank"], ["i", "card"]]);
  // 다른 달에 나가는 것도 체크. 해마다 따로 기억하고, 그 달에 가면 낸 것으로 보여요
  assert.match(await view(), /다른 달에 나가는 것 1건\s*720,000원[\s\S]*자동차 보험\s*26년 2월 10일/); const car = p.locator(".hrow:has-text('자동차 보험')"), on = () => car.locator("button").first().getAttribute("aria-pressed");
  assert.equal(await on(), "false"); await car.locator("button").first().click(); assert.equal(await on(), "true"); assert.deepEqual(Object.values((await GROW(p)).fix)[1].c, { m202602: 1 });
  assert.equal(await p.locator(".hrow.done").count(), 1);   // 날짜가 지나도 저절로 체크하지 않아요
  await p.click("#moneyView [aria-label='다음 달']"); assert.match(await view(), /27년 2월 10일/); assert.equal(await on(), "false"); await car.locator("button").first().click(); await p.click("#moneyView [aria-label='다음 달']"); await p.waitForFunction(() => /27년 2월/.test(document.querySelector("#moneyView .mlbl").textContent)); assert.equal(await p.innerText("#hFix"), "1,570,000원"); assert.match(await view(), /낸 것 1건\s*720,000원/); assert.equal(await on(), "true");
  await p.click("#tabHome"); assert.match(await a.say("이번 달 고정지출 얼마야?"), /고정지출은 85만원, 할부는 10만원/); await p.click("#tabMoney");
  await p.evaluate(() => { const g = JSON.parse(localStorage.getItem("yw.growth")); g.hset = { ...g.hset, full: 1 }; localStorage.setItem("yw.growth", JSON.stringify(g)); }); await p.reload(); await p.click("#tabMoney"); await p.waitForSelector("#houseSeg"); assert.equal(await p.innerText("#hOut"), "231만원"); assert.equal(await p.innerText("#hLive"), "420,000원");
  await p.click("#houseSeg button:text-is('설정')"); await p.click("button:has-text('간단히 보기로')"); assert.equal(await p.innerText("#hFix"), "850,000원"); const g = await GROW(p); assert.equal(g.hset.full, undefined); assert.equal(g.spend.m202612.dad.c.식비, 420000);
  await a.close();
});
// 지어낸 내역이에요. 진짜 가계부는 저장소에 올리지 마세요
const LTX = [["taaaa1", "2026-12-01", "월급", "in", "월급", 3000000, "공동 통장", ""], ["taaaa2", "2026-12-02", "나무마트", "live", "장보기", 50000, "공동 카드", ""], ["taaaa3", "2026-12-09", "나무마트", "live", "장보기", 30000, "공동 카드", ""], ["taaaa4", "2026-12-05", "전기요금", "live", "공과금", 40000, "공동 통장", "11월분"],
  ["taaaa5", "2026-12-10", "관리비", "fix", "주거", 200000, "공동 통장", ""], ["taaaa6", "2026-12-11", "튼튼소아과", "baby", "병원", 12000, "공동 카드", ""], ["taaaa7", "2026-12-15", "적금", "save", "적금", 500000, "공동 통장", ""], ["taaaa8", "2026-12-16", "비상금 통장", "pot", "", 100000, "공동 통장", ""], ["taaaa9", "2026-11-09", "나무마트", "live", "장보기", 70000, "공동 카드", ""]];
const ledFile = (tx, more = {}) => ({ name: "ledger.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ "yw-ledger": 1, tx, ...more })) });
const putLed = async (p, f) => { await p.evaluate(() => document.querySelector("#ledToast")?.remove()); const [c] = await Promise.all([p.waitForEvent("filechooser"), led(p, "파일").then(() => p.click("#ledAsk button:text-is('은행 파일 불러오기')"))]); await c.setFiles(f); await p.waitForSelector("#ledToast"); };
// 칸(생활비·고정비·이벤트비·적금·입금·공동 창고)마다 가계부 창에서 가는 길. i = 1 이면 개인통장
const askC = async (p, c, own) => { const [k, i] = { live: ["쓴 돈", own ? 2 : 0], baby: ["쓴 돈", own ? 2 : 0], pot: ["쓴 돈", 0], fix: ["쓴 돈", own ? 2 : 0], save: ["적금", own ? 1 : 0], in: ["입금", 0] }[c]; await askNew(p, i, k); if (["live", "fix", "baby", "pot"].includes(c)) await p.click(`#mForm [data-c=${c}]`); };
// 요약의 고정비·생활비·이벤트비 줄을 더한 돈 (할부는 속한 탭에)
const toMoney = p => p.evaluate(() => { if (location.hash !== "#money") location.hash = "#money"; });
const spentOf = async p => { await toMoney(p); await p.waitForSelector("[data-go=live]"); return (await p.locator("[data-go]:not([data-go=in]):not([data-go=save]) b").allInnerTexts()).reduce((n, t) => n + +t.replace(/[^\d-]/g, ""), 0).toLocaleString("en-US") + "원"; };
const moveRow = async (p, row, c, all) => { await p.locator(row).first().click(); await p.click("#ledMove [data-c=" + c + "]"); if (all) await p.check("#lmAll"); await p.click("#ledMove button:text-is('저장')"); if (c === "fix") await p.click("#ledMove button:text-is('옮기기')"); };
const instRow = async (p, row, n) => { await p.locator(row).first().click(); await p.check("#liOn"); if (n) await p.fill("#liN", String(n)); await p.click("#ledMove button:text-is('저장')"); };
const askNew = async (p, i = 0, btn = "쓴 돈") => { await led(p, btn); if (btn === "입금") return; await p.click(`#ledAsk .btn >> nth=${i}`); };   // 직접 넣기의 처음 버튼: 0 공동통장, 1 개인적으로, 2 개인통장, 3 월급
const moneyTab = async (p, t) => { await toMoney(p); await p.click(`#moneySeg button:text-is('${t}')`); };
await t("비서 +의 가계부: 한 창에서 쓴 돈·입금·적금·파일, 처음으로 돌아오면 고르던 종류 그대로", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ lsv: { sab12: { t: "청약", a: 100000, sb: 500000, sd: "2026-11-30" } } }) } }), p = a.page, btns = () => p.locator("#ledAsk > .btn").allInnerTexts(), on = () => p.innerText("#ledKind [aria-pressed=true]");
  await p.setViewportSize({ width: 360, height: 780 }); await plus(p, "가계부"); assert.equal(await on(), "쓴 돈"); assert.equal((await btns()).length, 4); assert.ok(await p.evaluate(() => [...document.querySelectorAll("#ledKind button")].every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight < 60)));
  // 입금은 고를 것이 없어서 바로 양식. 위에서 고른 종류는 양식에서 다시 묻지 않아요
  await p.click("#ledKind button:text-is('입금')"); assert.equal(await p.locator("#mForm [data-c]").count(), 0); assert.doesNotMatch(await p.innerText("#mForm"), /개인통장에서 바로/); await p.click("#sheet .ladback"); assert.equal(await on(), "쓴 돈"); await p.click("#ledKind button:text-is('입금')");
  await p.fill("#laT", "축하금"); await p.fill("#laA", "50000"); await p.click("#mForm button[type=submit]"); await p.waitForSelector("#sheet", { state: "hidden" }); assert.ok(await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem("yw.growth")).lad).some(x => x.c === "in" && x.a === 50000)));
  // 고정비도 쓴 돈 안에서. 고정비 탭에서 열면 고정비가 골라져 있어요
  await moneyTab(p, "고정비"); await plus(p, "가계부"); assert.equal(await on(), "쓴 돈"); await p.click("#ledAsk .btn >> nth=0"); assert.equal(await p.getAttribute("#mForm [data-c=fix]", "aria-pressed"), "true"); await p.click("#sheet .ladback"); assert.equal(await on(), "쓴 돈"); await p.click("#sheet .x"); await moneyTab(p, "요약");
  await led(p, "적금"); assert.deepEqual(await btns(), ["공동통장에서 넣었어요", "개인통장에서 넣었어요", "만기·해지로 찾았어요", "새 통장 등록"]); await p.click("#ledAsk .btn >> nth=0"); await p.waitForSelector("#laSav button:has-text('청약')"); assert.match(await p.innerText("#mForm"), /어디에서 나갔나요[\s\S]*어느 적금에 넣었나요/); assert.doesNotMatch(await p.innerText("#mForm"), /어느 통장인가요/); await p.click("#sheet .ladback");
  await p.click("#ledAsk .btn >> nth=3"); await p.waitForSelector("#lsT"); await p.click("#sheet .ladback"); await p.click("#ledAsk .btn >> nth=2"); await p.click("#ledAsk .chips button:text-is('청약')"); await p.waitForSelector("#mzD"); await p.click("#sheet .ladback"); assert.equal(await on(), "적금");
  await p.click("#ledKind button:text-is('파일')"); const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#ledAsk .btn")]); assert.ok(c); await a.close();
});
await t("탭 가계부: 정리 파일을 넣으면 요약·생활비·고정비·이벤트비로 나뉘고, 물어본 뒤에만 옮겨요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix: { faa1: { t: "냉장고", k: "i", a: 100000, tot: 1200000, n: 12, f: "2026-12", d: 28, p: "card" }, faa2: { t: "대출", k: "m", a: 850000, d: 25, p: "bank" } } }) } }), p = a.page, view = () => p.innerText("#moneyView"), tot = () => p.innerText("#ledTot"); await p.click("#tabMoney");
  await putLed(p, ledFile(LTX, { goal: 200000 })); assert.match(await p.innerText("#ledToast"), /새 내역 9건/); assert.equal(await spentOf(p), "432,000원"); assert.equal(await p.innerText("#ledLeft"), "2,068,000원"); assert.doesNotMatch(await view(), /\n쓴 돈\n/); assert.match(await view(), /입금\s*3,000,000원[\s\S]*생활비\s*220,000원[\s\S]*이벤트비\s*12,000원[\s\S]*고정비\s*200,000원[\s\S]*적금\s*500,000원[\s\S]*통장 잔액[\s\S]*밝은미래\s*잔액 적기[\s\S]*26년 11월\s*70,000원/);
  // 같은 파일을 또 넣어도 그대로, 다음 파일은 이어 붙어요
  await putLed(p, ledFile(LTX)); assert.match(await p.innerText("#ledToast"), /새로 넣을 내역이 없어요/);
  await putLed(p, ledFile([LTX[1], ["tbbbb1", "2026-12-20", "나무마트", "live", "장보기", 10000, "공동 카드", ""]])); assert.match(await p.innerText("#ledToast"), /새 내역 1건/); assert.equal(await spentOf(p), "442,000원");
  // 공동 창고: 잔액을 한 번 적으면 그 뒤에 넣고 뺀 것을 셈하고, 지난달은 거꾸로 셈해요
  await p.click("[data-wal=pot] summary"); await p.click("[data-wal=pot] button:text-is('잔액 적기')"); await p.fill("#lpA", "1000000"); await p.fill("#lpD", "2026-12-10"); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("#ledPot"), /밝은미래\s*1,100,000원/);
  await putLed(p, ledFile([["tbbbb2", "2026-12-18", "창고", "pot", "", -300000, "공동 통장", ""], ["tbbbb3", "2026-12-02", "창고", "pot", "", 50000, "공동 통장", ""]])); assert.match(await p.innerText("#ledPot"), /밝은미래\s*800,000원[\s\S]*넣은 돈\s*150,000원[\s\S]*뺀 돈\s*300,000원/); await p.click("#moneyView [aria-label='이전 달']"); assert.match(await p.innerText("#ledPot"), /밝은미래\s*950,000원/); await p.click("#moneyView [aria-label='다음 달']");
  // 생활비: 목표와 할부, 고정비로 옮기기 (취소 → 그대로, 되돌리기)
  await moneyTab(p, "생활비"); assert.equal(await tot(), "230,000원"); assert.match(await view(), /목표 200,000원 · 30,000원 넘었어요[\s\S]*소비 목록[\s\S]*냉장고/); const shut = () => p.locator(".lfold:not([open])").count(); assert.equal(await shut(), 3); await p.click("button:text-is('모두 펼치기')"); assert.deepEqual([await shut(), await p.locator(".lfold[open]").count()], [0, 3]); assert.match(await view(), /나무마트/); assert.match(await view(), /공과금\s*1건/); await p.click("button:text-is('모두 접기')"); assert.equal(await shut(), 3); assert.equal(await p.locator(".lrow.lpick").first().isVisible(), false);
  await p.click(".lfold:has-text('공과금') summary"); assert.equal(await p.locator(".lrow button").count(), await p.locator(".lrow").count()); const row = "[aria-label^='전기요금']"; await p.click(row); assert.equal(await p.getAttribute("#ledMove [data-c=live]", "aria-pressed"), "true"); await p.click("#ledMove [data-c=fix]"); await p.click("#ledMove button:text-is('저장')"); assert.match(await p.innerText("#ledMove"), /생활비에서 고정비로 옮길까요\?/); await p.click("#ledMove button:text-is('취소')"); await p.click("#ledMove button:text-is('저장')"); assert.equal(await tot(), "230,000원");
  await moveRow(p, row, "fix"); assert.equal(await tot(), "190,000원"); assert.match(await view(), /10,000원 남았어요/); await p.click("#ledToast button"); assert.equal(await tot(), "230,000원"); assert.deepEqual((await GROW(p)).lmv, {});
  // 같은 이름을 함께 옮기면 다음 파일에서도
  await p.click(".lfold:has-text('장보기') summary"); await p.locator("[aria-label^='나무마트']").first().click(); await p.click("#ledMove [data-c=fix]"); await p.check("#lmAll"); assert.match(await p.innerText("#ledMove"), /같은 이름 3건도 함께/); await p.click("#ledMove button:text-is('저장')"); await p.click("#ledMove button:text-is('옮기기')"); assert.equal(await tot(), "140,000원");
  await moneyTab(p, "고정비"); assert.equal(await tot(), "290,000원"); assert.match(await view(), /대출\s*1가지 중 0가지 나감\s*예정 850,000원[\s\S]*장보기\s*1가지 중 1가지 나감\s*90,000원/); await p.click(".lfold:has-text('대출') summary"); assert.match(await view(), /대출\s*매달 25일\s*예정 850,000원/); assert.doesNotMatch(await view(), /직접 적어 둔 고정지출|＋ 직접 넣기/); await p.click(".lfold:has-text('장보기') summary"); assert.match(await p.innerText(".lsub summary"), /나무마트\s*3번\s*90,000원/); await p.click(".lsub summary"); await moveRow(p, "[aria-label^='나무마트']", "live"); assert.equal(await tot(), "280,000원");
  // 이벤트비에서 다른 곳으로
  await moneyTab(p, "이벤트비"); await p.click(".lfold:has-text('병원') summary"); await moveRow(p, "[aria-label^='튼튼소아과']", "out"); assert.equal(await tot(), "0원"); await moneyTab(p, "요약"); assert.match(await view(), /공동 지출에서 뺀 것/); assert.equal(await spentOf(p), "430,000원");
  await p.reload(); await p.click("#tabMoney"); assert.equal(await spentOf(p), "430,000원"); await p.click("#tabHome"); assert.match(await a.say("이번 달 생활비 얼마야?"), /생활비는 15만원이에요. 목표 20만원에서 5만원 남았어요/);
  await a.close();
});
await t("탭 가계부: 파일에 없는 것은 직접 넣고, 파일에 또 나오면 한 번만 세요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ money: { xaaaa1: { d: "2026-12-10", a: 12000, c: "health", t: "소아과 진료" }, xaaaa2: { d: "2026-12-03", a: 35000, c: "diaper", t: "기저귀" } } }) } }), p = a.page, view = () => p.innerText("#moneyView"), tot = () => p.innerText("#ledTot"); await p.click("#tabMoney");
  const add = async (c, won, name, d) => { await askC(p, c); await p.fill("#laA", String(won)); await p.fill("#laT", name); await p.fill("#laD", d); await p.click("#mForm button[type=submit]"); };
  await moneyTab(p, "생활비"); assert.match(await view(), /아직 생활비 내역이 없어요/); await add("live", 30000, "시장 현금", "2026-12-08"); assert.equal(await tot(), "30,000원"); await add("in", 200000, "축하금", "2026-12-20"); await add("baby", 8000, "약국", "2026-12-18"); await add("fix", 40000, "전기 자동이체", "2026-12-06");
  await moneyTab(p, "요약"); assert.match(await view(), /입금\s*200,000원/); assert.equal(await spentOf(p), "125,000원"); assert.equal(Object.keys((await GROW(p)).money).length, 3);
  // 입금 기록: 요약의 입금을 누르면 하나씩 보이고, 여기서도 직접 넣어요
  await p.click("[data-go=in]"); assert.match(await view(), /12월 입금\s*200,000원[\s\S]*축하금\s*12\/20/); await askNew(p, 0, "입금"); await p.fill("#laA", "1000000"); await p.fill("#laT", "월급"); await p.fill("#laD", "2026-12-21"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "1,200,000원"); assert.match(await view(), /월급 ?1건\s*1,000,000원/); await p.click("button:text-is('‹ 요약으로')"); assert.match(await view(), /입금\s*1,200,000원/);
  // 파일에 같은 금액이 사흘 안에 있으면 한 번만, 묶음은 직접 고른 쪽(전기 → 고정비)
  await putLed(p, ledFile(LTX)); assert.equal(await spentOf(p), "375,000원"); await moneyTab(p, "고정비"); assert.equal(await tot(), "240,000원"); await moneyTab(p, "생활비"); assert.equal(await tot(), "80,000원");
  // 다른 내역이면 따로 세기
  await p.click(".lfold:has-text('장보기') summary"); await p.click("[aria-label='나무마트 30,000원 고치기']"); assert.match(await p.innerText("#ledMove"), /'시장 현금'와 금액이 같고|'시장 현금'/); await p.click("#ledMove button:has-text('따로 세기')"); assert.equal(await tot(), "110,000원");
  // 고치기와 지우기
  await p.click(".lfold:has-text('직접 넣음') summary"); await p.click("[aria-label='시장 현금 30,000원 고치기']"); await p.fill("#laA", "25000"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "105,000원");
  await p.click("[aria-label='시장 현금 25,000원 고치기']"); await p.click("button:text-is('이 내역 지우기')"); await p.click("button:has-text('정말 지울까요')"); assert.equal(await tot(), "80,000원"); await p.click("#ledToast button"); assert.equal(await tot(), "105,000원");
  await moneyTab(p, "이벤트비"); assert.equal(await tot(), "55,000원"); assert.match(await view(), /기저귀[\s\S]*직접 적은 것만 분류별로 보기/);
  const [c] = await Promise.all([p.waitForEvent("filechooser"), moneyTab(p, "요약").then(() => led(p, "파일")).then(() => p.click("#ledAsk button:text-is('은행 파일 불러오기')"))]); await c.setFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") }); await p.waitForSelector("text=/'x.json' \\(0KB\\)을 넣지 못했어요. 정리한 내역이 들어 있지 않아요/");
  // 뱅크샐러드 방식을 켜면 예전 화면 그대로
  await p.evaluate(() => { const g = JSON.parse(localStorage.getItem("yw.growth")); g.hset = { ...g.hset, full: 1 }; localStorage.setItem("yw.growth", JSON.stringify(g)); }); await p.reload(); await p.click("#tabMoney"); await p.waitForSelector("#houseSeg"); assert.deepEqual(await p.locator("#moneySeg button").allInnerTexts(), ["우리 집", "지한이"]);
  await p.setViewportSize({ width: 360, height: 800 }); await p.click("#houseSeg button:text-is('설정')"); await p.click("button:has-text('간단히 보기로')"); for (const x of ["요약", "생활비", "이벤트비", "고정비"]) { await moneyTab(p, x); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), x); }
  await a.close();
});
await t("탭 가계부: 매달 나가던 고정비가 아직 안 나갔으면 예정 금액으로 남아 있어요", async () => {
  const mk = (n, d, t, s, a) => ["tcc" + String(n).padStart(3, "0"), d, t, "fix", s, a, "공동 통장", ""], tx = [mk(1, "2026-09-30", "가스", "공과금", 11000), mk(2, "2026-11-02", "가스", "공과금", 12000), mk(3, "2026-11-30", "가스", "공과금", 13000), mk(4, "2026-10-26", "티브이", "통신", 20000), mk(5, "2026-11-25", "티브이", "통신", 20000), mk(6, "2026-10-15", "인터넷", "통신", 30000), mk(7, "2026-11-16", "인터넷", "통신", 30000), mk(8, "2026-12-15", "인터넷", "통신", 31000), mk(9, "2026-11-20", "자동차세", "세금", 90000)];
  const a = await open("2026-12-22T14:30"), p = a.page, view = () => p.innerText("#moneyView"); await p.click("#tabMoney"); await putLed(p, ledFile(tx)); await moneyTab(p, "고정비");
  // 한 번만 나간 자동차세는 기다리지 않아요. 합계에도 안 들어가요
  assert.equal(await p.innerText("#ledTot"), "31,000원"); assert.match(await view(), /아직 안 나간 것 2가지/); assert.match(await view(), /고정비 목록\s*3가지 중 1가지 나감/); assert.equal(await p.locator("#moneyView .lfold[open]").count(), 0); assert.ok((await view()).indexOf("공과금") < (await view()).indexOf("통신")); await p.click("button:text-is('모두 펼치기')"); assert.deepEqual((await p.locator("#moneyView .lflat .lnm").allInnerTexts()).map(x => x.split("\n")[0]), ["가스", "인터넷", "티브이"]); assert.deepEqual((await p.locator(".lwait").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()).sort(), ["가스 지난번 11/30 예정 13,000원", "티브이 지난번 11/25 예정 20,000원"]); assert.equal(await p.innerText("#ledWait"), "아직 안 나간 것 2가지 · 예정 33,000원"); assert.match(await view(), /인터넷\s*12\/15[^\n]*\s*31,000원/); assert.doesNotMatch(await view(), /자동차세/);
  // 나간 내역이 들어오면 채워져요. 이제 안 나가는 것은 뺄 수 있어요
  await moneyTab(p, "요약"); await putLed(p, ledFile([mk(10, "2026-12-31", "가스", "공과금", 14000)])); await moneyTab(p, "고정비"); assert.match(await view(), /아직 안 나간 것 1가지/);
  await p.click(".lwait button"); await p.click("button:text-is('이제 안 나가요')"); assert.equal(await p.locator(".lwait").count(), 0); await p.click("#ledToast button"); assert.equal(await p.locator(".lwait").count(), 1);
  await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await p.locator(".lwait").count(), 0); await a.close();
});
await t("탭 가계부: 손으로 넣은 것을 백업하고 비운 뒤 정리 파일을 넣고, 되돌릴 수 있어요", async () => {
  const seed = { fix: { faa1: { t: "대출", k: "m", a: 850000, d: 25, p: "bank", c: { m202611: 1 } }, faa2: { t: "아이 적금", k: "m", a: 200000, d: 20, p: "bank", ct: "save", sb: 1000000, sd: "2026-10-20" }, faa3: { t: "냉장고", k: "i", a: 100000, tot: 1200000, n: 12, f: "2026-12", d: 28, p: "card" } }, money: { xaaaa2: { d: "2026-12-03", a: 35000, c: "diaper", t: "기저귀" } } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify(seed) } }), p = a.page, view = () => p.innerText("#moneyView"); await p.click("#tabMoney");
  await goSet(p, "가계부"); await p.click("#setRows .lgo:has-text('백업하고 비우기')"); assert.match(await p.innerText("#ledMove"), /고정지출 1건[\s\S]*저축 1건[\s\S]*할부 1건[\s\S]*이벤트비 1건/); assert.deepEqual(await p.locator("#ledMove input[data-k]").evaluateAll(l => l.map(x => [x.dataset.k, x.checked])), [["fix", true], ["save", true], ["inst", false], ["money", false]]);
  await p.check("#ledMove [data-k=money]"); await p.click("button:text-is('3건 백업하고 비우기')"); await p.waitForSelector("text=3건을 백업해 두고 비웠어요"); let g = await GROW(p); assert.deepEqual([Object.keys(g.fix), Object.keys(g.money), Object.keys(g.lbk).length], [["faa3"], [], 1]);
  const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("button:text-is('이어서 은행 파일 불러오기')")]); await c.setFiles(ledFile(LTX)); await p.waitForSelector("#ledToast"); assert.equal(await spentOf(p), "432,000원"); assert.doesNotMatch(await view(), /12\/22 백업|비우기|은행 파일 불러오기/);
  await goSet(p, "가계부"); await p.click(".lbak"); assert.match(await p.innerText("#ledMove"), /고정지출 1건, 저축 1건, 이벤트비 1건/); await p.click("#ledMove button:text-is('되돌리기')"); await p.waitForSelector("#ledToast:has-text('비웠던 3건')"); g = await GROW(p); assert.deepEqual(g.fix.faa1, seed.fix.faa1); assert.deepEqual(g.money.xaaaa2, seed.money.xaaaa2); assert.equal(g.fix.faa2.sb, 1000000); assert.deepEqual(JSON.parse(Object.values(g.lbk)[0]).k.sort(), ["fix.faa1", "fix.faa2", "money.xaaaa2"]); assert.equal(await spentOf(p), "467,000원");
  // 잘못 되돌렸으면: 그 뒤에 새로 넣은 것은 두고, 되살린 것만 골라져 있어요
  await p.click("#ledPot"); await p.evaluate(() => document.querySelector("#ledToast")?.remove()); await askNew(p); await p.fill("#laA", "7000"); await p.fill("#laT", "새 내역"); await p.click("#mForm button[type=submit]"); await goSet(p, "가계부"); await p.click(".lbak:has-text('되돌림')");
  assert.match(await p.innerText("#sheet"), /다시 비울까요/); assert.doesNotMatch(await p.innerText("#ledMove"), /새 내역|할부/); await p.click("button:text-is('3건 백업하고 비우기')"); await p.waitForSelector("text=3건을 백업해 두고 비웠어요"); g = await GROW(p); assert.deepEqual([Object.keys(g.fix), Object.keys(g.money), Object.keys(g.lad).length, Object.keys(g.lbk).length], [["faa3"], [], 1, 1]); assert.equal(JSON.parse(Object.values(g.lbk)[0]).k, undefined); await a.close();
});
await t("탭 가계부: 비울 때 하나씩 고르고, 파일을 쓴 뒤 새로 넣은 것은 처음에 안 골라져 있어요", async () => {
  const id = (p, t) => p + Date.parse(t + "+09:00").toString(36) + "00abc", o = id("f", "2026-12-20T10:00:00"), n = id("f", "2026-12-22T09:00:00"), fx = t => ({ t, k: "m", a: 1000, d: 5, p: "bank" });
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix: { [o]: fx("예전 것"), faa1: fx("더 예전 것"), [n]: fx("새 것") }, lmv: { taaaa1: { c: "fix", at: Date.parse("2026-12-21T12:00:00+09:00") } } }) } }), p = a.page; await p.click("#tabMoney");
  await putLed(p, ledFile([LTX[0]])); await goSet(p, "가계부"); await p.click("#setRows .lgo:has-text('백업하고 비우기')"); assert.match(await p.innerText("#ledMove"), /고정지출 3건 중 2건/); await p.click(".lcl:has([data-id=faa1]) summary"); assert.match(await p.innerText("#ledMove"), /새 것 1,000원\s*12\/22 .*9:00에 넣음/); assert.equal(await p.isChecked(`[data-id=${n}]`), false);
  await p.uncheck("[data-id=faa1]"); await p.uncheck("[data-k=led]"); await p.click("button:text-is('1건 백업하고 비우기')"); await p.waitForSelector("text=1건을 백업해 두고 비웠어요"); assert.deepEqual(Object.keys((await GROW(p)).fix).sort(), ["faa1", n].sort()); await a.close();
});
await t("탭 가계부: 소비 목록에서 고정비·할부·이벤트비로 고르고, 할부는 속한 탭에서 세요", async () => {
  const buy = [["tdddd1", "2026-11-14", "가전마트", "live", "쇼핑", 1200000, "공동 카드", ""], ["tdddd2", "2026-12-03", "티비가게", "live", "쇼핑", 600000, "공동 카드", ""], ["tdddd3", "2026-12-04", "아기옷집", "live", "쇼핑", 40000, "공동 카드", ""], ["tdddd4", "2026-12-05", "가구점", "live", "쇼핑", 90000, "공동 카드", ""]];
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix: { faa1: { t: "텔레비전", k: "i", a: 200000, tot: 600000, n: 3, f: "2026-12", d: 20, p: "card" } } }) } }), p = a.page, view = () => p.innerText("#moneyView"), tot = () => p.innerText("#ledTot"), inst = ".lfold:has(> summary:has-text('할부'))"; await p.click("#tabMoney"); await putLed(p, ledFile(buy));
  // 손으로 적어 둔 할부와 금액이 같은 내역은 한 번만 (전액 60만원은 안 세고 이번 달 20만원만). 요약에는 할부 줄이 없어요
  assert.match(await view(), /생활비\s*330,000원/); assert.doesNotMatch(await view(), /할부/); assert.equal(await spentOf(p), "330,000원");
  await moneyTab(p, "생활비"); assert.equal(await tot(), "330,000원"); await p.click(".lfold:has-text('쇼핑') summary"); await p.click(inst + " > summary"); assert.equal(await p.locator("button:text-is('＋ 할부 넣기')").count(), 0);
  await moveRow(p, "[aria-label^='아기옷집']", "baby"); assert.equal(await tot(), "290,000원");
  // 새 할부: 몇 개월인지 묻고, 다음 달부터 내면 이번 달은 '-'
  await p.click("[aria-label^='가구점']"); await p.check("#liOn"); await p.click("#ledMove button:text-is('저장')"); assert.equal(await p.isVisible("#liN"), true); await p.fill("#liN", "3"); assert.match(await p.innerText("#ledMove"), /27년 1월부터 달마다 30,000원씩/); await p.click("#ledMove button:text-is('저장')"); assert.equal(await tot(), "200,000원"); assert.match(await p.innerText(inst), /가구점\s*12\/5에 산 90,000원 · 27년 1월부터 내요\s*-/);
  // 지난달에 산 것은 이번 달 몫만
  await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await tot(), "1,200,000원"); await instRow(p, "[aria-label^='가전마트']", 12); assert.equal(await tot(), "0원"); await p.click("#moneyView [aria-label='다음 달']"); assert.equal(await tot(), "300,000원"); assert.match(await p.innerText(inst), /300,000원[\s\S]*가전마트\s*1\/12번째 · 11\/14에 산 1,200,000원\s*100,000원/);
  // 풀면 전액이 생활비로 돌아가요. 손으로 적어 둔 할부는 목록에 남아요
  await p.click("[aria-label='가구점 할부 고치기'].lnm"); await p.click("button:text-is('할부 아니에요')"); await p.click("#ledMove button:text-is('할부에서 빼기')"); assert.equal(await tot(), "390,000원"); await p.click("[aria-label='텔레비전 할부 고치기'].lnm"); await p.click("button:text-is('할부 아니에요')"); await p.click("#ledMove button:text-is('할부에서 빼기')"); assert.equal(await tot(), "990,000원"); assert.deepEqual(Object.values((await GROW(p)).fix).map(x => x.t).sort(), ["가전마트", "텔레비전"]);
  await p.click("[aria-label^='티비가게']"); await p.check("#liOn"); assert.match(await p.innerText("#ledMove"), /적어 둔 '텔레비전' 할부와 이어요/); await p.click("#ledMove button:text-is('저장')"); assert.equal(await tot(), "390,000원"); await p.click(".hinst button:has-text('텔레비전')"); await p.fill("#fxN", "6");
  // 어느 탭에서 관리할지 바꾸면 그 탭 합계와 할부 카드로 옮겨 가고, 남은 돈은 그대로예요
  await p.click("#mForm [aria-label='어느 탭'] button:text-is('이벤트비')"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "190,000원"); assert.doesNotMatch(await p.innerText("[data-fold=inst]"), /텔레비전/); await moneyTab(p, "이벤트비"); assert.equal(await tot(), "140,000원"); assert.match(await p.innerText("[data-fold=inst]"), /텔레비전/); await moneyTab(p, "고정비"); assert.match(await p.innerText("[data-fold=inst]"), /남은 할부가 없어요/); assert.equal(await p.locator(".lwait").count(), 0);
  // 직접 넣기의 '할부예요': 산 전액을 적으면 고른 탭에 한 달 치만
  await moneyTab(p, "요약"); assert.equal(await spentOf(p), "330,000원"); await askC(p, "save"); assert.equal(await p.isVisible("#liOn"), false); await p.click("#sheet .x"); await askC(p, "fix"); await p.fill("#laA", "120000"); await p.fill("#laT", "정수기"); await p.check("#liOn"); await p.click("#mForm button[type=submit]"); assert.equal(await p.isVisible("#mForm"), true);
  await p.fill("#liN", "12"); await p.click("#mForm button:has-text('산 달')"); assert.match(await p.innerText("#mForm"), /26년 12월부터 달마다 10,000원씩/); await p.click("#mForm button[type=submit]"); assert.equal(await spentOf(p), "340,000원"); assert.match(await view(), /고정비\s*10,000원/); assert.equal(Object.values((await GROW(p)).fix).find(x => x.t === "정수기").ic, "fix"); assert.equal(Object.keys((await GROW(p)).lad).length, 0);
  await moneyTab(p, "이벤트비"); await askNew(p); await p.fill("#mfA", "60000"); await p.fill("#mfT", "카시트"); await p.check("#liOn"); await p.fill("#liN", "3"); await p.click("#mForm button:has-text('산 달')"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "160,000원"); await a.close();
});
await t("탭 가계부: 비서에게 쓴 돈을 말하면 아는 것만 채운 넣기 창이 열리고, 저장해야 들어가요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { nMom: "가람" }, lad: { aaaaa1: { d: "2026-12-10", t: "마트", c: "live", a: 10000 } } }) } }), p = a.page;
  const form = async s => { const r = await a.say(s); assert.match(r, /넣기 창을 열었어요/, s); const v = await p.evaluate(() => { const q = x => document.querySelector("#mForm " + x), on = k => q("[" + k + "][aria-pressed=true]")?.getAttribute(k) || ""; return [on("data-c"), q("#laA").value, q("#laT").value, q("#laD").value, q("#laM").value, q("#liOn").checked ? q("#liN").value : "", on("data-c") === "pot" ? on("data-dir") : ""].join("|"); }); await p.click("#sheet .x"); return v; };
  for (const [s, want] of [["생활비에 1000원썼어", "live|1,000||2026-12-22|||"], ["기저귀 3만원 샀어", "|30,000|기저귀|2026-12-22|||"], ["어제 마트에서 3만5천원 결제했어", "|35,000|마트|2026-12-21|||"], ["12월 5일에 이벤트비로 카시트 20만원 냈어", "baby|200,000|카시트|2026-12-05|||"], ["고정비 관리비 매달 25일 20만원", "fix|200,000|관리비|2026-12-25|||"], ["넷플릭스 매달 17000원 나가", "fix|17,000|넷플릭스||||"], ["농협카드로 냉장고 120만원 12개월 할부로 샀어", "|1,200,000|냉장고|2026-12-22|농협카드|12|"], ["적금 50만원 넣었어", "save|500,000|적금|2026-12-22|||"], ["월급 300만원 들어왔어", "in|3,000,000|월급|2026-12-22|||"], ["밝은미래에서 20만원 뺐어", "pot|200,000||2026-12-22|||-1"], ["온누리 10만원 충전했어", "live|100,000|온누리 충전|2026-12-22|||"], ["생활비 만두 5000원", "live|5,000|만두|2026-12-22|||"]]) assert.equal(await form(s), want, s);
  let g = await GROW(p); assert.deepEqual([Object.keys(g.lad).length, Object.keys(g.money || {}).length, a.sent.length], [1, 0, 0]);
  assert.match(await a.say("온누리로 시장 8천원 썼어"), /충전할 때 이미 생활비로/); assert.equal(await p.isVisible("#mForm"), false);
  // 칸을 모르면 고르라고 하고, 고른 뒤에 들어가요
  await a.say("기저귀 3만원 샀어"); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("#mForm"), /어디에 넣을지 골라 주세요/); await p.click("#mForm [data-c=live]"); await p.click("#mForm button[type=submit]"); g = await GROW(p); assert.deepEqual(Object.values(g.lad).map(x => [x.t, x.c, x.a]), [["마트", "live", 10000], ["기저귀", "live", 30000]]);
  // 돌려받은 돈은 빼고 세요. 묻는 말은 창을 안 열어요
  await a.say("생활비 젖병 환불 12000원 받았어"); assert.match(await p.innerText("#sheet"), /돌려받은 돈 넣기/); await p.click("#mForm button[type=submit]"); assert.equal(Object.values((await GROW(p)).lad).at(-1).a, -12000); assert.match(await a.say("이번 달 생활비 얼마야?"), /생활비는 2만 8,000원/); assert.equal(await p.isVisible("#mForm"), false); await a.close();
});
await t("탭 가계부: 직접 넣기에서 공동 창고에 넣고 빼면 창고 잔액만 바뀌고, 쓴 돈은 그대로예요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { pot: { a: 1000000, d: "2026-12-10" } }, lad: { aaaaa1: { d: "2026-12-10", t: "마트", c: "live", a: 10000 } } }) } }), p = a.page, pot = () => p.innerText("#ledPot"); await p.click("#tabMoney");
  const add = async (dir, won) => { await askC(p, "pot"); await p.click("#mForm [data-dir='" + dir + "']"); await p.fill("#laA", String(won)); await p.click("#mForm button[type=submit]"); };
  await add(1, 300000); assert.match(await pot(), /밝은미래\s*1,300,000원[\s\S]*넣은 돈\s*300,000원/); await add(-1, 100000); assert.match(await pot(), /밝은미래\s*1,200,000원[\s\S]*뺀 돈\s*100,000원/); assert.equal(await spentOf(p), "10,000원");
  // 파일에 같은 것이 있으면 한 번만 세요
  await putLed(p, ledFile([["tcccc1", "2026-12-21", "창고", "pot", "", 300000, "공동 통장", ""]])); assert.match(await pot(), /밝은미래\s*1,200,000원/);
  await p.locator("[data-wal=pot] .lnm").last().click(); await p.fill("#laA", "150000"); await p.click("#mForm button[type=submit]"); assert.match(await pot(), /밝은미래\s*1,150,000원/); await a.close();
});
await t("탭 가계부: 적금 통장을 등록해 두면 한 번 눌러 이름과 금액이 들어가요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { nMom: "가람" }, fix: { faa1: { t: "청약", k: "m", a: 100000, d: 10, p: "bank", ct: "save" } } }) } }), p = a.page; await p.click("#tabMoney"); await putLed(p, ledFile([["tcccc1", "2026-12-05", "아이 적금", "save", "적금", 200000, "공동 통장", ""]]));
  const reg = async (pick, more = async () => {}) => { await p.click("#laSav button:text-is('＋ 통장 등록')"); if (pick) await p.click("#savOld button:has-text('" + pick + "')"); await more(); await p.click("#mForm button[type=submit]"); };
  await askC(p, "save"); await p.click("#laSav button:text-is('＋ 통장 등록')"); assert.match(await p.innerText("#savOld"), /청약 10만원[\s\S]*아이 적금 20만원/); await p.click("#savOld button:has-text('아이 적금')"); await p.click("#mForm button[type=submit]"); await reg("청약");
  await reg("", async () => { await p.fill("#lsT", "비상금"); await p.click("#mForm button:text-is('가람')"); await p.fill("#lsA", "300000"); });
  assert.match(await p.innerText("#laSav"), /아이 적금 20만원 ✓[\s\S]*청약 10만원[\s\S]*가람 비상금 30만원/); await p.click("#laSav button:has-text('비상금')"); assert.deepEqual([await p.inputValue("#laA"), await p.inputValue("#laT")], ["300,000", "가람 비상금"]); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("[data-go=save]"), /적금\s*500,000원/); await a.close();
});
await t("탭 가계부: 적금 탭에서 통장마다 이번 달 넣은 돈과 모은 돈을 보고, 개인 통장 적금은 매달 알아서 채우고 남은 돈에서 안 빼요", async () => {
  // 앞은 공동통장에서 나가는 것(은행 내역과 이름·금액으로 이어요), 뒤는 월급에서 바로 나가는 것
  const file = ledFile([["tsss1", "2026-11-05", "나무 적금", "save", "적금", 700000, "공동 통장", ""], ["tsss2", "2026-12-05", "나무 적금", "save", "적금", 700000, "공동 통장", ""], ["tsss3", "2026-12-05", "구름 적금 (70만)", "save", "적금", 700000, "공동 통장", ""], ["tsss4", "2026-12-06", "여행통장", "save", "적금", 50000, "공동 통장", ""], ["tsss5", "2026-12-01", "회사", "in", "월급", 3000000, "공동 통장", ""]],
    { names: { dad: "나무", mom: "구름" }, save: [{ id: "saaaa1", t: "청년 적금", w: "dad", a: 700000, al: ["나무 적금"] }, { id: "saaaa2", t: "청년 적금", w: "mom", a: 700000, al: ["구름 적금 (70만)"] }, { id: "saaaa3", t: "공제회(월급)", w: "mom", a: 500000, own: 1, auto: 1, d: 20, f: "2026-11" }, { id: "나쁜것", t: "x" }] });
  const a = await open("2026-12-22T14:30"), p = a.page, tot = () => p.innerText("#ledTot"), box = () => p.innerText("#savBox"), acct = n => p.locator("#savBox .lfold, #savBox details").filter({ hasText: n }).first(); await p.click("#tabMoney"); await putLed(p, file);
  assert.match(await p.innerText("[data-go=save]"), /1,450,000원/); assert.equal(await p.innerText("#ledLeft"), "1,550,000원"); assert.match(await p.innerText("#moneyView"), /적금\s*1,450,000원\s*›?\s*＋ 월급에서 미리 뺀 적금\s*500,000원/); await p.click("#moneyView [aria-label='이전 달']"); await p.click("#moneyView [aria-label='다음 달']"); await p.click("[data-sub=own]"); assert.equal(await tot(), "1,950,000원"); await moneyTab(p, "요약"); await p.click("[data-go=save]"); assert.equal(await tot(), "1,950,000원"); assert.match(await p.innerText("#moneyView"), /공동통장 1,450,000원 · 개인 통장 500,000원/);
  assert.match(await box(), /나무 청년 적금\s*매달 70만원\s*700,000원[\s\S]*구름 청년 적금\s*매달 70만원\s*700,000원[\s\S]*구름 공제회\(월급\)\s*매달 20일 50만원\s*500,000원/); assert.match(await p.innerText("#moneyView"), /그 밖의 적금[\s\S]*여행통장/);
  // 저장하지 않고 셈해서, 같은 파일을 또 넣거나 다시 열어도 한 번
  assert.equal((await GROW(p)).lsv.saaaa3.v, undefined); await moneyTab(p, "요약"); await putLed(p, file); await p.reload(); await p.click("#tabMoney"); await moneyTab(p, "적금"); assert.equal(await tot(), "1,950,000원");
  // 모은 돈을 적으면 그 뒤로 넣은 것이 더해져요. 한 달만 고치거나 뺄 수도 있어요
  await acct("공제회").locator("summary").click(); await acct("공제회").locator("button:text-is('통장 고치기')").click(); await p.fill("#lsB", "1000000"); await p.click("#mForm button[type=submit]"); assert.match(await box(), /공제회\(월급\)\s*매달 20일 50만원 · 모은 돈 100만원/);
  await acct("공제회").locator("button:text-is('12월 고치기')").click(); await p.fill("#lsM", "300000"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "1,750,000원"); await acct("공제회").locator("button:text-is('12월 고치기')").click(); await p.click("#mForm button:text-is('12월에는 안 넣었어요')"); assert.equal(await tot(), "1,450,000원"); assert.match(await box(), /공제회\(월급\)[^\n]*\s*[^\n]*\s*-/);
  await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await tot(), "1,200,000원");   // 구름 청년 적금은 11월에 내역이 없음
  // 공동통장 적금도 '넣었어요'로 넣고, 뒤에 은행 파일에 나오면 한 번만 세요
  await p.click("#moneyView [aria-label='다음 달']"); await led(p, "적금"); await p.click("#ledAsk button:text-is('새 통장 등록')"); await p.fill("#lsT", "비상금"); await p.fill("#lsA", "80000"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "1,450,000원"); await acct("비상금").locator("summary").click(); await acct("비상금").locator("button:text-is('넣었어요')").click(); assert.equal(await tot(), "1,530,000원");
  await moneyTab(p, "요약"); await putLed(p, ledFile([["tsss9", "2026-12-23", "비상금", "save", "적금", 80000, "공동 통장", ""]])); await moneyTab(p, "적금"); assert.equal(await tot(), "1,530,000원");
  // 그만 넣기, 그리고 비서
  await acct("비상금").locator("button:text-is('통장 고치기')").click(); await p.click("#mForm button:text-is('이제 안 넣어요')"); assert.equal(await tot(), "1,530,000원"); await p.click("#tabHome"); assert.match(await a.say("적금 얼마 모았어?"), /공제회\(월급\)/); await a.close();
});
await t("탭 가계부: 매달 나가는 개인 통장 적금은 날이 지나야 채우고, 만기 달부터는 안 채우고, 내역에 있으면 한 번만 세요", async () => {
  const lsv = { saaaa1: { t: "자동 적금", a: 100000, d: 10, own: 1, auto: 1, f: "2026-12", mt: "2027-02", sb: 500000, sd: "2026-12-01" }, saaaa2: { t: "월급 공제", a: 50000, d: 31, own: 1, auto: 1, f: "2026-12", sb: 0, sd: "2026-12-01" } };
  const see = async (now, lad = {}) => { const a = await open(now, { ls: { "yw.growth": JSON.stringify({ lsv, lad }) } }), p = a.page; await p.click("#tabMoney"); await moneyTab(p, "적금"); const r = [await p.innerText("#ledTot"), (await p.innerText("#savBox")).match(/모은 돈 [^\s]+(?: [\d,]+원)?/g).join("/")]; await a.close(); return r; };
  assert.deepEqual(await see("2026-12-09T14:30"), ["0원", "모은 돈 50만원/모은 돈 0원"]); assert.deepEqual(await see("2026-12-10T14:30"), ["100,000원", "모은 돈 60만원/모은 돈 0원"]); assert.deepEqual(await see("2026-12-31T14:30"), ["150,000원", "모은 돈 60만원/모은 돈 5만원"]);
  assert.deepEqual(await see("2026-12-31T14:30", { aaaaa1: { d: "2026-12-11", t: "자동 적금", c: "save", a: 100000 } }), ["150,000원", "모은 돈 60만원/모은 돈 5만원"]); assert.equal((await see("2027-02-28T14:30"))[0], "50,000원");
});
await t("탭 가계부: 파일로 넣은 내역까지 비우고 새 파일로 채우고, 옮긴 칸과 이름은 남길 수 있어요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page; await p.click("#tabMoney"); await putLed(p, ledFile(LTX)); const n0 = LTX.length; await moneyTab(p, "생활비"); await p.click(".lfold:has-text('공과금') summary"); await moveRow(p, "[aria-label^='전기요금']", "fix"); const want = await p.innerText("#ledTot"); await moneyTab(p, "요약"); const before = await spentOf(p);
  await goSet(p, "가계부"); await p.click("#setRows .lgo:has-text('백업하고 비우기')"); assert.deepEqual(await p.locator("#ledMove input[data-k]").evaluateAll(l => l.map(x => [x.dataset.k, x.checked])), [["led", true], ["mv", false]]); await p.click("button:text-is('" + n0 + "건 백업하고 비우기')"); await p.waitForSelector("text=" + n0 + "건을 백업해 두고 비웠어요"); let g = await GROW(p); assert.equal(Object.keys(g.led).length, 0); assert.equal(Object.keys(g.lmv).length, 1);
  const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("button:text-is('이어서 은행 파일 불러오기')")]); await c.setFiles(ledFile(LTX)); await p.waitForSelector("#ledToast"); assert.equal(await spentOf(p), before); await moneyTab(p, "생활비"); assert.equal(await p.innerText("#ledTot"), want); await moneyTab(p, "요약");
  // 이미 채운 달은 되돌리기가 덮지 않아요. 다 비운 뒤에는 되돌아와요
  await goSet(p, "가계부"); await p.click("#setRows .lgo:has-text('백업하고 비우기')"); await p.check("#ledMove [data-k=mv]"); await p.locator("#ledMove .ldest button").last().click(); await p.waitForSelector("text=백업해 두고 비웠어요"); await p.click("button:text-is('닫기')"); g = await GROW(p); assert.deepEqual([Object.keys(g.led).length, Object.keys(g.lmv).length, Object.keys(g.lbk).length], [0, 0, 2]);
  await goSet(p, "가계부"); await p.locator(".lbak").first().click(); await p.click("#ledMove button:text-is('되돌리기')"); await p.waitForSelector("#ledToast:has-text('되돌렸어요')"); assert.equal(await spentOf(p), before); await a.close();
});
await t("탭 가계부: 파일을 못 넣으면 고른 파일 이름과 까닭을 말해요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, pick = async (name, body, re) => { const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("button:text-is('은행 파일 불러오기')")]); await c.setFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(body) }); await p.waitForFunction(s => new RegExp(s).test(document.body.innerText), re); }, good = JSON.stringify({ "yw-ledger": 1, tx: LTX }); await p.click("#tabMoney");
  await pick("bank.xlsx", "PK\x03\x04abc", "'bank.xlsx'.*압축·엑셀 파일이에요"); await pick("all.json", JSON.stringify({ app: "yeongwoong-notes" }), "'all.json'.*설정에서 불러와"); await pick("sheet.json", JSON.stringify({ fbapp_x: [] }), "새로 가져올 공동 항목이 없어요"); await pick("cut.json", good.slice(0, 300) + "}", "'cut.json'.*중간에 잘렸어요"); assert.equal((await GROW(p)).led, undefined);
  await pick("a.txt", "\uFEFF<pre>" + good + "</pre>", "새 내역 9건"); assert.equal(await spentOf(p), "332,000원"); assert.doesNotMatch(await p.innerText("body"), /넣지 못했어요/); await a.close();
});
await t("탭 가계부: 상품권 충전은 그날의 생활비이고, 전에 적은 상품권 쓴 돈은 세지 않지만 지우지도 않아요", async () => {
  const old = { hset: { wal: { onnu: { a: 100000, d: "2026-12-10" } } }, lvc: { vaaa1: { t: "바우처", a: 500000 } }, lvu: { uaaa1: { v: "vaaa1", d: "2026-12-11", t: "약국", a: 9000 } }, lmv: { tffff2: { c: "ch", at: 5 } }, lad: { aaaaa1: { d: "2026-12-10", t: "마트", c: "live", a: 10000 }, aaaaa2: { d: "2026-12-11", t: "시장", c: "live", a: 7000, w: "onnu" }, aaaaa3: { d: "2026-12-12", t: "온누리 충전", c: "ch", a: 20000, k: "onnu", f: 22000 } } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify(old) } }), p = a.page, tot = () => p.innerText("#ledTot"); await p.click("#tabMoney");
  await putLed(p, ledFile([["tffff1", "2026-12-05", "온누리 충전", "live", "상품권·상생카드", 90000, "공동 통장", ""], ["tffff2", "2026-12-06", "상생카드 충전", "live", "상품권·상생카드", 45000, "공동 통장", ""]])); assert.equal(await spentOf(p), "165,000원");
  assert.doesNotMatch(await p.innerText("#ledPot"), /온누리|상생|국민행복|캡처/); await moneyTab(p, "생활비"); assert.equal(await tot(), "165,000원"); assert.match(await p.innerText(".lfold:has-text('상품권')"), /상품권 충전[\s\S]*155,000원/); assert.equal(await p.locator("[aria-label^='시장']").count(), 0);
  // 충전을 누르면 어디에 썼는지 적어요. '상품권' 칸은 없어요
  await p.click(".lfold:has-text('상품권') summary"); await p.click("[aria-label^='상생카드 충전']"); assert.equal(await p.locator("#ledMove [data-c=ch]").count(), 0); await p.click("#sheet .x"); await p.click("[aria-label^='상생카드 충전']"); await p.click("#lgForm [data-u=baby]"); await p.click("#lgAll"); await p.click("#lgForm button[type=submit]"); assert.equal(await p.isVisible("#sheet"), false); assert.equal(await tot(), "120,000원");
  const g = await GROW(p); assert.deepEqual([g.hset.wal, g.lvc, g.lvu, g.lad.aaaaa2, g.lad.aaaaa3], [old.hset.wal, old.lvc, old.lvu, old.lad.aaaaa2, old.lad.aaaaa3]); await a.close();
});
await t("탭 가계부: 한 내역의 일부만 다른 칸으로 옮기고, 고치고 되돌리고, 새 파일을 넣어도 남아요", async () => {
  const L = a => [["tfff1", "2026-12-05", "백화점", "live", "쇼핑", a, "공동 통장", ""], ["tfff2", "2026-12-06", "마트", "live", "장보기", 30000, "공동 통장", ""]], a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ lad: { aaaaa1: { d: "2026-12-10", t: "현금", c: "live", a: 10000 } } }) } }), p = a.page, tot = () => p.innerText("#ledTot"); await p.click("#tabMoney"); await putLed(p, ledFile(L(500000)));
  const flat = async () => { const b = p.locator("button:text-is('모두 펼치기')"); if (await b.count()) await b.click(); }, part = async (row, won, name, c) => { await p.click(row); if (!await p.isVisible("#lpaA")) await p.click(".lpart summary"); await p.fill("#lpaA", String(won)); await p.fill("#lpaT", name); await p.click(`#lmPart [data-p=${c}]`); await p.click("#lmPart button:text-is('이만큼 옮기기')"); }, G = "[aria-label^='백화점']";
  await moneyTab(p, "생활비"); await flat(); await p.click(G); assert.equal(await p.isVisible("#lpaA"), false); await p.click("#sheet .x");
  await part(G, 200000, "선물", "baby"); assert.equal(await tot(), "340,000원"); assert.match(await p.innerText("#moneyView"), /백화점[^\n]*\s*[^\n]*500,000원에서 200,000원 옮김/);
  // 남은 것보다 많이는 못 옮겨요. 한 번 더 나눌 수는 있어요
  await part(G, 300001, "많이", "baby"); assert.match(await p.innerText("#lmPart"), /300,000원까지 옮길 수 있어요/); await p.click("#sheet .x"); await part(G, 100000, "", "out"); assert.equal(await tot(), "240,000원");
  await moneyTab(p, "이벤트비"); assert.equal(await tot(), "200,000원"); await flat(); if (!await p.isVisible("[aria-label^='선물']")) await p.click(".lfold:has-text('쇼핑') summary");
  // 고치기, 되돌리기, 되돌리기의 되돌리기
  await p.click("[aria-label^='선물']"); await p.fill("#lpaA", "250000"); await p.click("#lmPart button:text-is('저장')"); assert.equal(await tot(), "250,000원"); await p.click("[aria-label^='선물']"); await p.click("button:text-is('생활비로 되돌리기')"); assert.equal(await tot(), "0원"); await p.click("#ledToast button"); assert.equal(await tot(), "250,000원");
  await moneyTab(p, "요약"); assert.equal(await spentOf(p), "440,000원"); await putLed(p, ledFile(L(500000))); await p.reload(); await p.click("#tabMoney"); assert.equal(await spentOf(p), "440,000원"); assert.match(await p.innerText("[data-go=baby]"), /250,000원/);
  // 새 파일에서 금액이 줄면 그 안에서만 나눠요
  await putLed(p, ledFile(L(240000))); assert.match(await p.innerText("[data-go=baby]"), /240,000원/); assert.match(await p.innerText("[data-go=live]"), /40,000원/);
  // 직접 넣은 것도 나눠요. 뒤에 은행 파일에 같은 것이 나와도 이어져요
  await moneyTab(p, "생활비"); await flat(); await part("[aria-label^='현금']", 4000, "장난감", "baby"); await moneyTab(p, "요약"); assert.match(await p.innerText("[data-go=live]"), /36,000원/); await putLed(p, ledFile([["tfff3", "2026-12-11", "현금 결제", "live", "기타", 10000, "공동 통장", ""]])); assert.match(await p.innerText("[data-go=live]"), /36,000원/); assert.match(await p.innerText("[data-go=baby]"), /244,000원/);
  await a.close();
});
await t("탭 가계부: 개인 카드로 산 것은 보낸 돈만 세고, 이체와 한 번만 이어요 (일시불과 할부, 이자, 헷갈리는 것)", async () => {
  const a = await open("2027-02-20T14:30"), p = a.page, tot = () => p.innerText("#ledTot"), view = () => p.innerText("#moneyView"), names = { names: { dad: "나무", mom: "구름" } }, T = (id, d, t, won, m = "", c = "live", s = "메모 없는 이체") => [id, d, t, c, s, won, "공동 통장", m]; await p.click("#tabMoney");
  await putLed(p, ledFile([["tbase1", "2027-02-01", "회사", "in", "월급", 3000000, "공동 통장", ""], T("tbase2", "2027-02-02", "마트", 10000, "", "live", "장보기"), T("tbase3", "2027-01-02", "마트", 5000, "", "live", "장보기")], names));
  const add = async (won, name, date, n, who = "나무", same) => { await askNew(p, 2); await p.click(`#mForm button:text-is('${who}')`); await p.click("#mForm [data-c=live]"); await p.fill("#laA", String(won)); await p.fill("#laT", name); await p.fill("#laD", date); if (n) { await p.check("#liOn"); await p.fill("#liN", String(n)); if (same) await p.click("#mForm button:has-text('산 달')"); } await p.click("#mForm button[type=submit]"); };
  await moneyTab(p, "생활비"); await askNew(p, 2); assert.equal(await p.locator("#mForm [data-c]").count(), 3); assert.equal(await p.isVisible("#liOn"), true); await p.click("#sheet .x");
  // 할부 120만원 12번 (1월부터), 일시불 45,000원. 보내기 전에는 안 세요
  await add(1200000, "세탁기", "2027-01-15", 12, "나무", true); await moneyTab(p, "생활비"); await p.click("#moneyView [aria-label='이전 달']").catch(() => {}); if (/27년 1월/.test(await p.innerText(".mlbl"))) await p.click("#moneyView [aria-label='다음 달']");
  await add(45000, "신발", "2027-02-10", 0, "구름"); assert.equal(await tot(), "10,000원"); assert.match(await view(), /신발\s*구름 개인통장\s*아직 안 보냈어요 · 45,000원\s*-/); assert.match(await view(), /세탁기\s*나무 개인통장 · 1월 · 1\/12번째\s*아직 안 보냈어요 · 100,000원/); assert.match(await view(), /세탁기\s*나무 카드 · 0\/12번 보냄\s*120만원 남음/);
  // 이자가 붙은 금액, 메모에 이름. 실제로 보낸 돈으로 세요
  await moneyTab(p, "요약"); await putLed(p, ledFile([T("tpcc1", "2027-01-17", "김나무", 102300), T("tpcc2", "2027-02-17", "김나무", 101900), T("tpcc3", "2027-02-12", "김구름", 45000)])); await moneyTab(p, "생활비"); assert.equal(await tot(), "156,900원"); assert.match(await view(), /세탁기\s*나무 카드 · 2\/12번 보냄\s*100만원 남음\s*27년 12월에 끝 · 그 뒤 매달 10만원/); assert.doesNotMatch(await view(), /아직 안 보냈어요/);
  // 같은 파일을 또 넣고 다시 열어도 그대로, 지난달도 한 번
  await moneyTab(p, "요약"); await putLed(p, ledFile([T("tpcc2", "2027-02-17", "김나무", 101900)])); await p.reload(); await p.click("#tabMoney"); assert.match(await p.innerText("[data-go=live]"), /156,900원/); await p.click("#moneyView [aria-label='이전 달']"); assert.match(await p.innerText("[data-go=live]"), /107,300원/); await p.click("#moneyView [aria-label='다음 달']"); await moneyTab(p, "생활비");
  // 이체가 아니라고 하면 풀리고 그냥 생활비로, 다시 고르면 이어져요. 합계는 그대로
  const row = n => p.locator(`#moneyView .lrow [aria-label^='${n}']`).first(), flat = async () => { if (await p.locator("button:text-is('모두 펼치기')").count()) await p.click("button:text-is('모두 펼치기')"); }; await flat();
  await row("신발").click(); await p.click("button:text-is('이 이체가 아니에요')"); assert.equal(await tot(), "156,900원"); await flat(); assert.match(await view(), /신발[\s\S]*아직 안 보냈어요/); assert.match(await view(), /김구름/); await row("신발").click(); await p.click(".lpart summary"); await p.click(".lpart button:has-text('김구름')"); assert.equal(await tot(), "156,900원"); assert.doesNotMatch(await view(), /아직 안 보냈어요|김구름/);
  // 헷갈리면 잇지 않고 물어봐요: 같은 금액의 이체가 둘
  await add(70000, "의자", "2027-02-11", 0); await moneyTab(p, "요약"); await putLed(p, ledFile([T("tpcc5", "2027-02-13", "김나무", 70000), T("tpcc6", "2027-02-14", "김나무", 70000)])); await moneyTab(p, "생활비"); await flat(); assert.equal(await tot(), "296,900원"); assert.match(await view(), /의자[\s\S]*이 이체가 맞는지 봐 주세요/); await row("의자").click(); assert.equal(await p.locator("#pcAsk .btn").count(), 2); await p.click("#pcAsk .btn >> nth=0"); assert.equal(await tot(), "296,900원"); assert.doesNotMatch(await view(), /봐 주세요/);
  // 마트에서 산 같은 금액이나 고정비로 고른 용돈은 저절로 잇지 않아요
  await add(30000, "책상", "2027-02-15", 0); await moneyTab(p, "요약"); await putLed(p, ledFile([T("tpcc7", "2027-02-16", "나무마트", 30000, "", "live", "장보기").map((v, i) => i === 6 ? "공동 카드" : v), T("tpcc8", "2027-02-16", "나무 용돈", 30000, "", "fix", "용돈")])); await moneyTab(p, "생활비"); assert.match(await view(), /책상[\s\S]*아직 안 보냈어요 · 30,000원/); assert.equal(await tot(), "326,900원");
  await a.say("개인카드로 가방 9만원 샀어"); assert.equal(await p.isVisible("#laPb"), true); assert.equal(await p.inputValue("#laT"), "가방"); await a.close();
});
await t("탭 가계부: 월급에서 빼고 보낸 돈은 입금과 나눈 것을 짝으로 넣고, 남은 돈은 그대로예요", async () => {
  const F = (id, d, t, c, s, won, m = "") => [id, d, t, c, s, won, "공동 통장", m], M = "90만원에서 나눔", a = await open("2026-12-26T14:30"), p = a.page, left = () => p.innerText("#ledLeft"), go = k => p.innerText(`[data-go=${k}]`), start = async () => { await askNew(p, 3); }; await p.click("#tabMoney");
  await putLed(p, ledFile([F("tyyy1", "2026-11-25", "나무 월급", "in", "월급", 3000000), F("tyyy2", "2026-11-25", "나무 적금", "save", "적금", 500000, M), F("tyyy3", "2026-11-25", "나무 용돈", "fix", "용돈", 400000, M), F("tyyy4", "2026-12-25", "나무 월급", "in", "월급", 2100000), F("tyyy5", "2026-12-20", "마트", "live", "장보기", 400000)], { names: { dad: "나무", mom: "구름" } })); assert.equal(await left(), "1,700,000원");
  // 지난번 나눔을 채워 주고, 합이 다르면 저장이 안 돼요
  await start(); assert.deepEqual([await p.inputValue("#lyA"), await p.inputValue("#lyD"), await p.locator(".payrow").count()], ["900,000", "2026-12-25", 2]); assert.equal(await p.isVisible("#lyWarn"), false); await p.fill("#lyA", "1000000"); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("#lySum"), /100,000원 모자라요/); assert.equal(Object.keys((await GROW(p)).lad || {}).length, 0);
  await p.click("#mForm button:text-is('＋ 항목')"); await p.fill("[aria-label='3번째 이름']", "나무 청약"); await p.fill("#lyR2", "100000"); await p.click("#mForm button[type=submit]"); assert.equal(await left(), "1,700,000원"); assert.match(await go("in"), /3,100,000원/); assert.match(await go("save"), /600,000원/); assert.match(await go("fix"), /400,000원/);
  // 다시 넣으려 하면 알려 주고, 고치면 짝이 같이 바뀌고, 지우면 같이 지워져요
  await start(); assert.match(await p.innerText("#lyWarn"), /이미 [\s\S]*두 번 넣는 것일 수 있어요/); await p.click("#sheet .x"); await p.click("[data-go=save]"); await p.click("[aria-label^='나무 적금']"); await p.fill("#lyA", "900000"); await p.fill("#lyR0", String((await p.inputValue("[aria-label='1번째 이름']")) === "나무 적금" ? 400000 : 500000));
  if (!/나눈 합 900,000원$/.test(await p.innerText("#lySum"))) { for (const i of [0, 1, 2]) await p.fill(`#lyR${i}`, { "나무 적금": "400000", "나무 용돈": "400000", "나무 청약": "100000" }[await p.inputValue(`[aria-label='${i + 1}번째 이름']`)]); } await p.click("#mForm button[type=submit]"); await moneyTab(p, "요약"); assert.equal(await left(), "1,700,000원"); assert.match(await go("in"), /3,000,000원/); assert.match(await go("save"), /500,000원/); assert.equal(Object.keys((await GROW(p)).lad).length, 4);
  // 뒤에 은행 파일에 같은 이체가 나와도 짝이 깨지지 않고, 있다고 알려 줘요
  await putLed(p, ledFile([F("tyyy9", "2026-12-26", "나무 적금", "save", "적금", 400000, M)])); assert.equal(await left(), "1,300,000원"); await p.click("[data-go=save]"); assert.match(await p.innerText("#moneyView"), /은행 파일에도 있어요/); await p.click(".lrow:has-text('은행 파일에도') button"); await p.click("button:text-is('모두 지우기')"); await p.click("button:has-text('같이 지워요')"); await moneyTab(p, "요약"); assert.equal(await left(), "1,300,000원"); assert.equal(Object.keys((await GROW(p)).lad).length, 0); assert.match(await go("in"), /2,100,000원/);
  await p.click("#ledToast button"); assert.equal(Object.keys((await GROW(p)).lad).length, 4); await a.close();
});
await t("탭 가계부: 요약의 원형은 입금을 한 바퀴로 나누고, 더 쓴 달은 모자란 돈을 보여요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, ks = () => p.locator(".mring .seg-a").evaluateAll(l => l.map(c => c.dataset.k)), len = k => p.locator(`.mring [data-k=${k}]`).evaluate(c => parseFloat(c.getAttribute("stroke-dasharray"))); await p.click("#tabMoney");
  const R = [["thhh1", "2026-12-01", "회사", "in", "월급", 100000, "공동 통장", ""], ["thhh2", "2026-12-02", "보험사", "fix", "보험", 25000, "공동 통장", ""], ["thhh3", "2026-12-03", "마트", "live", "장보기", 50000, "생활비 통장", ""], ["thhh4", "2026-11-03", "마트", "live", "장보기", 7000, "생활비 통장", ""]]; await putLed(p, ledFile(R));
  assert.deepEqual(await ks(), ["live", "fix", "left"]); assert.equal(await len("live"), 496); assert.match(await p.innerText(".mring"), /남은 돈\s*25,000원/); assert.equal(await p.locator(".mring .over").count(), 0);
  await p.locator(".mring [data-k=live]").dispatchEvent("click"); assert.match(await p.innerText(".mring"), /생활비\s*50,000원\s*50%/); await p.locator(".mring [data-k=live]").dispatchEvent("click"); assert.match(await p.innerText(".mring"), /남은 돈/);
  // 원 옆의 이름은 조각과 같고, 색도 같고, 눌러도 돼요
  const keys = () => p.locator(".mkey .mdot").allInnerTexts(); assert.deepEqual(await keys(), ["생활비", "고정비", "남은 돈"]); for (const k of ["live", "fix", "left"]) assert.equal(await p.locator(`.mkey [data-k=${k}]`).evaluate(e => getComputedStyle(e, "::before").backgroundColor), await p.locator(`.mring [data-k=${k}]`).evaluate(e => getComputedStyle(e).stroke), k);
  await p.click(".mkey [data-k=fix]"); assert.match(await p.innerText(".mring"), /고정비\s*25,000원\s*25%/); await p.click(".mkey [data-k=fix]");
  await putLed(p, ledFile([["thhh5", "2026-12-04", "가구점", "live", "쇼핑", 125000, "생활비 통장", ""]])); assert.deepEqual(await ks(), ["live", "fix"]); assert.match(await p.innerText(".mring"), /모자란 돈\s*100,000원/); assert.deepEqual(await keys(), ["생활비", "고정비", "모자란 돈"]); assert.match(await p.locator(".mring .over").getAttribute("stroke-dasharray"), /^500/);
  // 입금이 없는 달
  await p.click("#moneyView [aria-label='이전 달']"); assert.match(await p.innerText(".mring"), /모자란 돈\s*7,000원/); await a.close();
});
await t("탭 가계부: 고정비는 같은 항목을 한 줄로 합치고, 환급은 빼고, 밀린 것은 앞 달에 세요", async () => {
  const F = (id, d, t, a, s = "대출") => [id, d, t, "fix", s, a, "공동 통장", ""], a = await open("2026-12-22T14:30"), p = a.page, tot = () => p.innerText("#ledTot"), view = () => p.innerText("#moneyView"); await p.click("#tabMoney");
  await putLed(p, ledFile([F("tmmm1", "2026-10-25", "집 대출", 100000), F("tmmm2", "2026-11-25", "집 대출", 70000), F("tmmm3", "2026-11-25", "집 대출", 30000), F("tmmm4", "2026-10-30", "가스", 10000, "공과금"), F("tmmm5", "2026-12-01", "가스", 12000, "공과금"), F("tmmm6", "2026-12-30", "가스", 13000, "공과금"), F("tmmm7", "2026-11-07", "나무보험", 27000, "보험"), F("tmmm8", "2026-11-20", "나무보험 취소 환급", -7000, "보험"), F("tmmm9", "2026-11-08", "나무보험 둘", 5000, "보험")]));
  await moneyTab(p, "고정비"); await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await tot(), "137,000원"); assert.match(await view(), /고정비 목록\s*4가지 중 4가지 나감[\s\S]*공과금\s*1가지 중 1가지 나감\s*12,000원[\s\S]*대출\s*1가지 중 1가지 나감\s*100,000원[\s\S]*보험\s*2가지 중 2가지 나감\s*25,000원/);
  await p.click("button:text-is('모두 펼치기')"); assert.match(await view(), /가스\s*12\/1[^\n]*\s*12,000원\s*나무보험\s*2번\s*20,000원\s*나무보험 둘[\s\S]*집 대출\s*2번\s*100,000원/); assert.equal(await p.isVisible("[aria-label^='집 대출 70,000원']"), false);
  await p.click(".lsub:has-text('집 대출') summary"); await moveRow(p, "[aria-label^='집 대출 30,000원']", "live"); assert.equal(await tot(), "107,000원"); assert.equal(await p.locator(".lsub").count(), 1);
  await moneyTab(p, "요약"); assert.match(await p.innerText("[data-go=fix]"), /107,000원/); await p.click("#moneyView [aria-label='다음 달']"); assert.match(await p.innerText("[data-go=fix]"), /13,000원/); await a.close();
});
await t("탭 가계부: 고정비 목록은 달마다 같고, 1년에 한 번 나가는 것은 이벤트비로, 환급은 원래 항목에서 빼요", async () => {
  const F = (id, d, t, a, s) => [id, d, t, "fix", s, a, "공동 통장", ""], file = ledFile([F("tnnn1", "2026-09-10", "아파트 관리비", 50000, "관리비"), F("tnnn2", "2026-10-10", "아파트 관리비", 50000, "관리비"), F("tnnn3", "2026-10-15", "관리비 환급", -20000, "관리비"), F("tnnn4", "2026-12-10", "아파트 관리비", 60000, "관리비"), F("tnnn5", "2026-12-12", "새 보험", 8000, "보험"), F("tnnn6", "2026-11-12", "인터넷", 30000, "통신"), F("tnnn7", "2026-12-12", "인터넷", 30000, "통신"), F("tnnn8", "2026-03-05", "옛 학원", 9000, "학원"), F("tnnn9", "2026-04-05", "옛 학원", 9000, "학원"), F("tnnna", "2026-10-20", "재산세", 70000, "세금")]);
  const fix = { faa1: { t: "자동차 보험", k: "y", bm: 10, a: 400000, d: 5, p: "bank", f: "2026-01" }, faa2: { t: "정수기", k: "m", a: 5000, d: 3, p: "bank", f: "2026-12" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix }) } }), p = a.page, names = () => p.locator("#moneyView .lflat").evaluate(b => [...b.children].map(x => x.matches("details") ? x.querySelector("summary span").firstChild.textContent : x.querySelector(".lnm").firstChild.textContent)), tot = () => p.innerText("#ledTot"), prev = () => p.click("#moneyView [aria-label='이전 달']"); await p.click("#tabMoney"); await putLed(p, file);
  const sums = async () => (await p.innerText("#moneyView")).match(/\d+가지 중 \d+가지 나감/g).map(x => x.match(/\d+/g).map(Number)); await moneyTab(p, "고정비"); await prev(); const [head, ...grp] = await sums(); assert.deepEqual([0, 1].map(i => grp.reduce((n, x) => n + x[i], 0)), head); assert.match(await p.innerText("#moneyView"), /관리비\s*1가지 중 0가지 나감\s*-/); await p.click("#moneyView [aria-label='다음 달']"); await p.click("button:text-is('모두 펼치기')"); const M = ["새 보험", "아파트 관리비", "인터넷", "정수기"]; assert.deepEqual(await names(), M); assert.equal(await p.locator("#ledWait").count(), 0); assert.equal(await tot(), "103,000원");
  await prev(); assert.deepEqual(await names(), M); assert.equal(await tot(), "30,000원"); const v = await p.innerText("#moneyView"); assert.match(v, /고정비 목록\s*4가지 중 1가지 나감/); assert.match(v, /새 보험\s*26년 12월부터 나가요\s*-\s*아파트 관리비\s*이달에는 안 나갔어요\s*-/); assert.equal(await p.locator("#ledWait").count(), 0);
  // 10월: 환급은 관리비에서 빼고, 파일에 고정비로 온 재산세는 그달에만
  await prev(); assert.deepEqual(await names(), ["새 보험", "아파트 관리비", "인터넷", "재산세", "정수기"]); assert.match(await p.innerText("#moneyView"), /아파트 관리비\s*2번\s*30,000원/); assert.equal(await tot(), "100,000원");
  await moneyTab(p, "이벤트비"); assert.equal(await tot(), "400,000원"); assert.match(await p.innerText("#moneyView"), /보험\s*1건\s*400,000원/); await moneyTab(p, "요약"); await putLed(p, ledFile([["tnnna", "2026-10-20", "재산세", "baby", "세금", 70000, "공동 통장", ""]])); await p.click("#moneyView [aria-label='이전 달']"); await p.click("#moneyView [aria-label='이전 달']"); await moneyTab(p, "고정비"); assert.deepEqual(await names(), M); assert.equal(await tot(), "30,000원"); await moneyTab(p, "이벤트비"); assert.equal(await tot(), "470,000원");
  // 오래전에 끝난 것은 끝난 뒤 석 달까지만
  await moneyTab(p, "고정비"); for (let i = 0; i < 7; i++) await prev(); assert.match(await p.innerText(".mlbl"), /3월/); assert.deepEqual(await names(), ["새 보험", "아파트 관리비", "옛 학원", "인터넷", "정수기"]); await a.close();
});
await t("탭 가계부: 석 달 내리 안 나간 고정비는 목록에서 빠지고, 다시 나가면 그달부터 다시 나와요", async () => {
  const F = (id, d, t) => [id, d, t, "fix", "기타", 1000, "공동 통장", ""], a = await open("2026-12-22T14:30"), p = a.page, seen = {}; await p.click("#tabMoney");
  // 학원: 4월까지 나가고 다섯 달 쉬었다가 10월부터 다시. 용돈: 8월 뒤 석 달 쉬고 12월에. 신문: 7월이 마지막. 렌탈: 9월이 마지막
  await putLed(p, ledFile([...["03", "04", "10", "11", "12"].map(m => F("ta" + m + "1", `2026-${m}-10`, "학원")), ...["06", "07", "08", "12"].map(m => F("tb" + m + "1", `2026-${m}-10`, "용돈")), ...["05", "06", "07"].map(m => F("tc" + m + "1", `2026-${m}-10`, "신문")), ...["08", "09"].map(m => F("td" + m + "1", `2026-${m}-10`, "렌탈"))]));
  await moneyTab(p, "고정비"); for (let m = 12; m > 3; m--) { if (!(await p.locator("#moneyView .lnm").count()) || m === 12) { const b = p.locator("#moneyView .lfold summary"); if (await b.count()) await b.first().click(); } seen[m] = (await p.locator("#moneyView .lrow").allInnerTexts()).map(x => x.split("\n")[0] + (/-$|예정 [\d,]+원$/.test(x.trim()) ? "-" : "")).join(" "); if (m > 4) await p.click("#moneyView [aria-label='이전 달']"); }
  assert.deepEqual(seen, { 12: "렌탈- 용돈 학원", 11: "렌탈- 용돈- 학원", 10: "렌탈- 신문- 용돈- 학원", 9: "렌탈 신문- 용돈-", 8: "렌탈 신문- 용돈", 7: "렌탈- 신문 용돈 학원-", 6: "렌탈- 신문 용돈 학원-", 5: "렌탈- 신문 용돈- 학원-", 4: "렌탈- 신문- 용돈- 학원" }); await a.close();
});
await t("탭 가계부: 달마다 쓴 돈은 석 달만 보이고 더보기로 열두 달을 밀어 봐요. 상품권 충전 줄은 두 번 세지 않아요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, vis = () => p.locator(".lyear button:visible").count(), gift = "[data-sub=giftlive]"; await p.click("#tabMoney");
  const ms = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2025, 10 + i, 5)).toISOString().slice(0, 10)); await putLed(p, ledFile([...ms.map((d, i) => ["tjj" + String(i).padStart(2, "0"), d, "마트", "live", "장보기", 1000 * (i + 1), "공동 통장", ""]), ["tjk01", "2026-12-06", "온누리 충전", "live", "상품권·상생카드", 50000, "공동 통장", ""], ["tjk02", "2026-12-07", "잘못 온 돈", "out", "기타", 9000, "공동 통장", ""]]));
  // 석 달 → 열두 달(카드 안에서 밀기) → 접기
  assert.equal(await vis(), 3); assert.match(await p.locator(".lyear button").first().innerText(), /26년 12월/); await p.click("button:text-is('더보기')"); assert.equal(await vis(), 12);
  const box = p.locator(".lyear"), H = await box.evaluate(e => [e.clientHeight, e.scrollHeight, e.scrollWidth - e.clientWidth]); assert.ok(H[0] <= 250 && H[1] > H[0] + 50 && H[2] === 0, String(H)); await box.hover(); const y = await p.evaluate(() => scrollY); await p.mouse.wheel(0, 100); await p.waitForFunction(() => document.querySelector(".lyear").scrollTop > 50); assert.equal(await p.evaluate(() => scrollY), y);
  await p.click("button:text-is('접기')"); assert.equal(await vis(), 3); assert.equal(await box.evaluate(e => e.scrollTop), 0);
  // 공동 지출에서 뺀 것은 달마다 쓴 돈 아래
  const view = await p.innerText("#moneyView"); assert.ok(view.indexOf("달마다 쓴 돈") < view.indexOf("공동 지출에서 뺀 것"));
  // 상품권 충전은 생활비 바로 아래에 보이기만
  assert.match(view, /생활비\s*64,000원\s*›?\s*상품권 충전\s*50,000원/); assert.equal(await spentOf(p), "64,000원"); await p.click(gift); assert.equal(await p.innerText("#ledTot"), "64,000원"); assert.equal(await p.isVisible("[aria-label^='온누리 충전']"), true);
  await moneyTab(p, "요약"); await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await p.locator("[data-sub]").count(), 0); await a.close();
});
await t("탭 가계부: 직접 넣기는 버튼 네 개로 시작하고, 뒤로 가기로 돌아오고, 개인적으로 쓴 것은 은행 내역과 한 번만 세요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, ask = "#ledAsk .btn", ids = () => p.locator("#mForm input:visible").evaluateAll(l => l.map(x => x.id)), T = (id, d, t, won, c = "live") => [id, d, t, c, "쇼핑", won, "공동 통장", ""]; await p.click("#tabMoney"); await putLed(p, ledFile([T("tka01", "2026-12-20", "옷가게", 50000), T("tka02", "2026-12-20", "마트", 30000)]));
  await led(p, "쓴 돈"); assert.deepEqual(await p.locator(ask).allInnerTexts(), ["공동통장을 썼어요", "공동통장을 개인적으로 썼어요", "개인통장으로 먼저 냈어요", "개인통장에서 바로 보냈어요"]); assert.equal(await p.locator("#mForm").count(), 0);
  // 칸 순서: 어디에, 할부, 날짜(오늘), 얼마, 메모
  await p.click(ask + " >> nth=0"); assert.equal(await p.innerText("#sheetTitle"), "공동통장을 썼어요"); assert.deepEqual(await ids(), ["laT", "liOn", "laD", "laA", "laM"]); assert.equal(await p.inputValue("#laD"), "2026-12-22"); assert.deepEqual(await p.locator("#mForm [data-c]").allInnerTexts(), ["생활비", "고정비", "이벤트비", "공동 창고"]); await p.waitForFunction(() => document.activeElement?.id === "laT");
  // 휴대폰 뒤로 가기: 양식 → 버튼 네 개 → 닫힘
  await p.waitForFunction(() => history.state?.pop === 2); await p.goBack(); await p.waitForSelector("#ledAsk"); await p.waitForFunction(() => history.state?.pop === 1); await p.goBack(); await p.waitForFunction(() => document.querySelector("#sheet").hidden); assert.equal(await p.isVisible("#moneyView"), true);
  await askNew(p, 2); assert.deepEqual(await ids(), ["laT", "liOn", "laD", "laA", "laM"]); assert.deepEqual(await p.locator("#mForm [data-c]").allInnerTexts(), ["생활비", "고정비", "이벤트비"]); await p.click("#mForm button:text-is('‹ 처음으로')"); await p.click(ask + " >> nth=1"); assert.deepEqual(await ids(), ["laT", "laD", "laA", "laM"]); assert.equal(await p.locator("#mForm [data-c]").count(), 0);
  // 개인적으로 쓴 것: 이미 있는 은행 내역이면 그 내역이 생활비에서 빠지고 한 줄만
  const mine = async (t, won, d) => { await p.fill("#laT", t); await p.fill("#laA", String(won)); await p.fill("#laD", d); await p.click("#mForm button[type=submit]"); }, out = async () => { const b = p.locator(".lfold:has-text('공동 지출에서 뺀 것')"); return (await b.locator("summary").first().innerText()).replace(/\s+/g, " ").trim(); };
  assert.equal(await spentOf(p), "80,000원"); await mine("내 옷", 50000, "2026-12-21"); assert.equal(await spentOf(p), "30,000원"); assert.match(await out(), /1건 50,000원/);
  // 나중에 파일에 들어와도 한 번만. 금액이 다르면 따로예요
  await askNew(p, 1); await mine("내 신발", 70000, "2026-12-22"); assert.match(await out(), /2건 120,000원/); assert.equal(await spentOf(p), "30,000원"); await putLed(p, ledFile([T("tka03", "2026-12-22", "신발가게", 70000), T("tka04", "2026-12-22", "마트", 7000)])); assert.equal(await spentOf(p), "37,000원"); assert.match(await out(), /2건 120,000원/);
  await p.reload(); await p.click("#tabMoney"); assert.equal(await spentOf(p), "37,000원");
  // 넣기를 마치면 뒤로 가기 단계도 남지 않아요
  await p.waitForFunction(() => !history.state?.pop);
  // 나중에 옮긴 것은 예전처럼 은행 내역을 건드리지 않고, 고쳐 저장해도 그대로예요
  await askNew(p); await p.fill("#laT", "현금"); await p.fill("#laA", "30000"); await p.fill("#laD", "2026-12-10"); await p.click("#mForm button[type=submit]"); assert.equal(await spentOf(p), "67,000원");
  const id = Object.entries((await GROW(p)).lad).find(([, x]) => x.t === "현금")[0]; await p.evaluate(id => { const g = JSON.parse(localStorage["yw.growth"]); (g.lmv ||= {})[id] = { c: "out", at: 1 }; localStorage["yw.growth"] = JSON.stringify(g); }, id); await p.reload(); await p.click("#tabMoney"); assert.equal(await spentOf(p), "37,000원"); await p.click(".lfold:has-text('공동 지출에서 뺀 것') summary"); await p.click("[aria-label^='현금']"); await p.fill("#laD", "2026-12-20"); await p.click("#mForm button[type=submit]"); assert.equal(await spentOf(p), "37,000원");
  // 이벤트비 탭도 같은 버튼, 칸 순서도 같아요. 비서가 연 창은 바로 양식
  await moneyTab(p, "이벤트비"); await askNew(p); assert.deepEqual(await ids(), ["mfT", "liOn", "mfD", "mfA", "mfM"]); await p.click("#sheet .x"); await a.say("마트에서 2만원 썼어"); assert.equal(await p.locator("#ledAsk, .ladback").count(), 0); assert.equal(await p.inputValue("#laA"), "20,000"); await a.close();
});
await t("탭 가계부: 소비 목록은 최신순으로 시작하고, 금액순·카테고리순을 고르면 기억해요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.ledSort": "" } }), p = a.page, T = (id, d, t, s, won, c = "live") => [id, d, t, c, s, won, "공동 통장", ""], names = () => p.locator("#moneyView .lrow .lnm:visible").evaluateAll(l => l.map(x => x.firstChild.textContent)), pick = v => p.selectOption("#ledSort", v), folds = () => p.locator("#moneyView .lfold").count(); await p.click("#tabMoney");
  await putLed(p, ledFile([T("tla01", "2026-12-03", "마트", "장보기", 30000), T("tla02", "2026-12-20", "국밥", "외식", 9000), T("tla03", "2026-12-10", "옷", "쇼핑", 80000), T("tla04", "2026-12-15", "옷 환불", "쇼핑", -5000), T("tla05", "2026-12-07", "온누리 충전", "상품권·상생카드", 50000), T("tla06", "2026-12-02", "꽃", "선물", 20000, "baby"), T("tla07", "2026-12-09", "케이크", "외식", 40000, "baby")]));
  await askNew(p, 2); await p.click("#mForm [data-c=live]"); await p.fill("#laT", "의자"); await p.fill("#laA", "70000"); await p.fill("#laD", "2026-12-12"); await p.click("#mForm button[type=submit]"); await moneyTab(p, "생활비");
  // 아직 안 보낸 것('-')은 최신순에서는 산 날 자리에, 금액순에서는 맨 아래에
  assert.deepEqual(await p.locator("#ledSort option").allInnerTexts(), ["최신순", "금액 높은순", "금액 낮은순", "카테고리순"]); assert.equal(await p.inputValue("#ledSort"), "new"); assert.equal(await p.locator("button:text-is('모두 펼치기')").count(), 0); assert.deepEqual(await names(), ["국밥", "옷 환불", "의자", "옷", "온누리 충전", "마트"]);
  await pick("high"); assert.deepEqual(await names(), ["옷", "온누리 충전", "마트", "국밥", "옷 환불", "의자"]); await pick("low"); assert.deepEqual(await names(), ["옷 환불", "국밥", "마트", "온누리 충전", "옷", "의자"]);
  // 이벤트비도 같은 차례, 다시 열어도 그대로. 고정비에는 없어요
  await moneyTab(p, "이벤트비"); assert.deepEqual(await names(), ["꽃", "케이크"]); await p.reload(); await p.click("#tabMoney"); await moneyTab(p, "생활비"); assert.equal(await p.inputValue("#ledSort"), "low"); await moneyTab(p, "고정비"); assert.equal(await p.locator("#ledSort").count(), 0);
  // 요약의 상품권 충전을 누르면 그 묶음을 잠깐 펼쳐 보이고, 고른 차례는 그대로
  await moneyTab(p, "요약"); await p.click("[data-sub=giftlive]"); assert.deepEqual(await names(), ["온누리 충전"]); await moneyTab(p, "요약"); await moneyTab(p, "생활비"); assert.equal(await p.inputValue("#ledSort"), "low"); assert.equal(await folds(), 0);
  await pick("cat"); assert.ok(await folds() >= 4); await p.click("button:text-is('모두 펼치기')"); assert.equal((await names()).length, 6); assert.deepEqual(await p.locator("#moneyView section:has(#ledSort) .lfold[open] > summary > span").evaluateAll(l => l.map(x => x.firstChild.textContent)), ["쇼핑", "상품권 충전", "장보기", "외식", "개인통장"]); await p.click("#moneyView section:has(#ledSort) .lfold summary >> nth=0"); await p.click("button:text-is('모두 펼치기')"); await p.waitForSelector("button:text-is('모두 접기')");
  // 제목, 건수, 버튼, 정렬이 한 줄에 (좁은 휴대폰에서도)
  for (const w of [360, 411]) { await p.setViewportSize({ width: w, height: 800 }); for (const c of ["이벤트비", "생활비"]) { await moneyTab(p, c); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); const r = await p.locator("#moneyView .ltop").evaluate(e => { const b = [...e.children].map(x => x.getBoundingClientRect()), m = b.map(x => (x.top + x.bottom) / 2); return [Math.max(...m) - Math.min(...m), b.at(-1).right - (e.closest("section").getBoundingClientRect().right - parseFloat(getComputedStyle(e.closest("section")).paddingRight))]; }); assert.ok(r[0] < 4 && r[1] <= 1, `${w} ${c} ${r}`); } } assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await a.close();
});
await t("탭 가계부: 상품권 충전을 누르면 어디에 썼는지 적고, 요약의 그 칸 아래에 보이고, 고정비 가지 수에는 안 들어가요", async () => {
  // 전에 통째로 옮기거나 일부만 옮긴 것은 세지 않고 전액 생활비에서 다시 시작해요. 바꾼 이름과 상품권이 아닌 내역은 그대로
  const old = { lmv: { tma01: { c: "baby", at: 5 }, tma02: { c: "baby", at: 5 } }, lru: { 상생카드충전: { c: "baby", at: 5, t: "상생카드 충전" } }, lsp: { tma01: { paaaa1: { c: "out", a: 5000, t: "예전" } } }, lnm: { tma01: { t: "온누리 충전 (병원)" } } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify(old) } }), p = a.page, G = "[aria-label^='온누리 충전']", F = (id, d, t, a) => [id, d, t, "fix", "공과금", a, "공동 통장", ""], sub = async () => Object.fromEntries((await p.locator("[data-sub]").evaluateAll(l => l.map(x => [x.dataset.sub, x.querySelector("b").textContent])))), head = () => p.innerText("#moneyView .ltop .lcnt"), tot = () => p.innerText("#ledTot"), sheet = () => p.innerText("#ledMove"), use = async (won, c, t = "") => { await p.click(`#lgForm [data-u=${c}]`); await p.fill("#lgT", t); if (won) await p.fill("#lgA", String(won)); else await p.click("#lgAll"); await p.click("#lgForm button[type=submit]"); }; await p.click("#tabMoney");
  const L = ledFile([["tma01", "2026-11-28", "온누리 충전", "live", "상품권·상생카드", 1000000, "공동 통장", ""], ["tma02", "2026-11-05", "마트", "live", "장보기", 30000, "공동 통장", ""], ["tma06", "2026-11-06", "상생카드 충전", "live", "상품권·상생카드", 50000, "공동 통장", ""], F("tma03", "2026-11-10", "가스", 20000), F("tma04", "2026-12-10", "가스", 21000), F("tma05", "2026-10-10", "가스", 19000)]); await putLed(p, L);
  await p.click("#moneyView [aria-label='이전 달']"); assert.deepEqual(await sub(), { giftlive: "1,050,000원" }); assert.match(await p.innerText("[data-go=baby]"), /30,000원/); assert.equal(await spentOf(p), "1,100,000원"); await moneyTab(p, "생활비"); await p.selectOption("#ledSort", "new"); assert.equal(await p.innerText("#ledGift"), "이 중 상품권 충전 1,050,000원");
  // 창에는 충전한 것과 '어디에, 무엇에, 얼마'만
  await p.click(G); assert.match(await sheet(), /^온누리 충전 \(병원\) 1,000,000원\s*11\/28/); assert.deepEqual(await p.locator("#lgForm [data-u]").allInnerTexts(), ["생활비", "이벤트비", "고정비", "적금·예금", "공동 지출 아님"]); assert.equal(await p.locator("#ledMove [data-c], #liOn, #lpaA, #lgUses").count(), 0);
  // 100만 원: 이벤트비 40만, 고정비 10만(한 번 더 물어봐요), 생활비 20만. 나머지는 생활비 그대로
  await use(400000, "baby", "아기 침대"); assert.match(await p.innerText("#lgUses"), /아기 침대\s*이벤트비\s*400,000원[\s\S]*나머지\s*생활비\s*600,000원/); await use(600001, "live"); assert.match(await p.innerText("#lgForm"), /600,000원까지 적을 수 있어요/); await use(100000, "fix", "관리비"); assert.match(await p.innerText("#lgForm"), /100,000원을 고정비로 넣을까요\?/); await p.click("#lgForm button[type=submit]"); await use(200000, "live", "장보기"); assert.match(await p.innerText("#lgUses"), /장보기\s*생활비\s*200,000원[\s\S]*나머지\s*생활비\s*300,000원/); await p.click("#sheet .x"); assert.equal(await tot(), "550,000원"); assert.match(await p.innerText("#moneyView"), /1,000,000원에서 700,000원 사용/);
  await moneyTab(p, "요약"); assert.deepEqual(await sub(), { giftlive: "550,000원", giftbaby: "400,000원", giftfix: "100,000원" }); assert.equal(await spentOf(p), "1,100,000원"); await p.click("[data-sub=giftbaby]"); assert.equal(await tot(), "430,000원"); assert.equal(await p.innerText("#ledGift"), "이 중 상품권 충전 400,000원");
  // 적은 것을 눌러 고치고 지우고 되돌리기
  await p.click("[aria-label^='아기 침대']"); assert.equal(await p.inputValue("#lgA"), "400,000"); await p.fill("#lgA", "350000"); await p.click("#lgForm button:text-is('고친 것 저장')"); await p.click("#sheet .x"); assert.equal(await tot(), "380,000원"); await p.click("[aria-label^='아기 침대']"); await p.click("#lgForm button:text-is('지우기')"); assert.doesNotMatch(await p.innerText("#lgUses"), /아기 침대/); await p.click("#sheet .x"); assert.equal(await tot(), "30,000원"); await p.click("#ledToast button"); assert.equal(await tot(), "380,000원");
  // 고정비: 합계에는 들고, 가지 수와 다음 달 '-' 줄에는 안 들어가요
  await moneyTab(p, "고정비"); assert.equal(await tot(), "120,000원"); assert.equal(await head(), "1가지 중 1가지 나감"); assert.match(await p.innerText("#moneyView"), /상품권 충전\s*1건\s*100,000원/); await p.click("#moneyView [aria-label='다음 달']"); assert.equal(await head(), "1가지 중 1가지 나감"); assert.doesNotMatch(await p.innerText("#moneyView"), /상품권|온누리|관리비/); await p.click("#moneyView [aria-label='이전 달']");
  // '전부'면 한 번에 다 적고 창이 닫혀요. 다 쓴 충전 줄은 목록에서 빠지고, 새 파일을 넣고 다시 열어도 그대로
  await moneyTab(p, "생활비"); await p.click(G); await use(0, "out"); assert.equal(await p.isVisible("#sheet"), false); assert.equal(await tot(), "250,000원"); assert.equal(await p.locator(G).count(), 0); await moneyTab(p, "요약"); await putLed(p, L); await p.reload(); await p.click("#tabMoney"); await p.click("#moneyView [aria-label='이전 달']"); assert.deepEqual(await sub(), { giftlive: "250,000원", giftbaby: "350,000원", giftfix: "100,000원" }); assert.equal(await spentOf(p), "750,000원");
  // 이름과 메모, 예전에 옮긴 값은 저장소에 그대로
  await moneyTab(p, "생활비"); await p.click("[aria-label^='장보기']"); await p.click("#ledMove .lpart summary"); await p.fill("#lnM", "11월 것"); await p.click("button:text-is('이름·메모 저장')"); const g = await GROW(p); assert.deepEqual([g.lnm.tma01, g.lmv, g.lsp.tma01.paaaa1.a], [{ t: "온누리 충전 (병원)", m: "11월 것" }, old.lmv, 5000]); await a.close();
});
await t("탭 가계부: 개인통장으로 낸 고정비는 보낸 뒤 그 한 번만 세고, 적금·예금은 적금 탭에만 더해요", async () => {
  const lsv = { saaaa1: { t: "청년 적금", w: "dad", a: 100000, d: 5, sb: 500000, sd: "2026-12-01" }, saaaa2: { t: "공제회", w: "mom", a: 50000, own: 1, auto: 1, d: 5, f: "2026-12", sb: 0, sd: "2026-12-01" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ lsv }) } }), p = a.page, view = () => p.innerText("#moneyView"), left = () => p.innerText("#ledLeft"), tot = () => p.innerText("#ledTot"), put = async (i, c, who, t, won, d = "2026-12-20") => { await moneyTab(p, "요약"); await askC(p, c, i === 2); if (who) await p.click(`#mForm button:text-is('${who}')`); await p.fill("#laT", t); await p.fill("#laA", String(won)); await p.fill("#laD", d); await p.click("#mForm button[type=submit]"); }; await p.click("#tabMoney");
  await putLed(p, ledFile([["tna01", "2026-12-01", "회사", "in", "월급", 3000000, "공동 통장", ""], ["tna02", "2026-12-10", "가스", "fix", "공과금", 20000, "공동 통장", ""], ["tna03", "2026-11-10", "가스", "fix", "공과금", 20000, "공동 통장", ""], ["tnasv", "2026-12-05", "나무 청년 적금", "save", "적금", 100000, "공동 통장", ""]], { names: { dad: "나무", mom: "구름" } }));
  assert.equal(await left(), "2,880,000원");
  // 개인 돈으로 넣은 예금과, 공동통장으로 등록한 적금에 개인 돈을 더 넣은 것: 남은 돈과 요약은 그대로
  await askC(p, "save", 1); await p.click("#mForm button:text-is('구름')"); assert.equal(await p.isVisible("#laPb"), false); assert.equal(await p.isVisible("#liOn"), false); assert.deepEqual(await p.locator("#laSav [data-s]").allInnerTexts(), ["구름 공제회 5만원 ✓", "＋ 통장 등록"]); await p.click("#laSav [data-s=new]"); await p.fill("#lsT", "청약"); await p.click("#mForm button[type=submit]"); assert.equal(await p.innerText("#sheetTitle"), "개인통장으로 먼저 냈어요"); await p.click("#sheet .x");
  await put(2, "save", "구름", "정기예금", 5000000); await put(2, "save", "나무", "나무 청년 적금", 30000); await moneyTab(p, "요약"); assert.equal(await left(), "2,880,000원"); assert.match(await p.innerText("[data-go=save]"), /100,000원/);
  await moneyTab(p, "적금"); assert.equal(await tot(), "5,180,000원"); assert.match(await view(), /공동통장 100,000원 · 개인 통장 5,080,000원/); assert.match(await view(), /나무 청년 적금[\s\S]*모은 돈 63만원[\s\S]*130,000원/); assert.match(await view(), /그 밖의 적금·예금\s*정기예금\s*12\/20 · 구름 개인통장\s*5,000,000원/); assert.doesNotMatch(await view(), /아직 안 보냈어요/);
  // 월급에서 바로 나가는 통장을 고르면: 자동 금액과 같으면 한 번, 다르면 더해요
  await put(2, "save", "구름", "구름 공제회", 50000); await moneyTab(p, "적금"); assert.equal(await tot(), "5,180,000원"); await put(2, "save", "구름", "구름 공제회", 20000); await moneyTab(p, "적금"); assert.equal(await tot(), "5,200,000원");
  // 넣은 예금 고치기, 은행 파일에 같은 금액이 있어도 따로
  await p.click("[aria-label^='정기예금']"); await p.fill("#laA", "4000000"); await p.click("#mForm button[type=submit]"); assert.equal(await tot(), "4,200,000원"); await moneyTab(p, "요약"); await putLed(p, ledFile([["tna04", "2026-12-20", "가구점", "live", "쇼핑", 4000000, "공동 통장", ""]])); assert.equal(await left(), "1,120,000원"); await p.reload(); await p.click("#tabMoney"); await moneyTab(p, "적금"); assert.equal(await tot(), "4,200,000원");
  // 공동통장에서 넣은 예금은 남은 돈에서 빠지고, 은행 파일에 나와도 한 번만
  await put(0, "save", "", "정기예금 둘", 300000); await moneyTab(p, "요약"); assert.match(await p.innerText("[data-go=save]"), /400,000원/); await putLed(p, ledFile([["tna05", "2026-12-21", "예금 이체", "live", "이체", 300000, "공동 통장", ""]])); assert.match(await p.innerText("[data-go=save]"), /400,000원/); assert.match(await p.innerText("[data-go=live]"), /4,000,000원/);
  // 개인통장으로 낸 고정비: 보내기 전에는 안 세고, 보낸 돈만. 다음 달 목록에는 안 나와요
  await put(2, "fix", "나무", "정수기 수리", 70000, "2026-11-15"); await moneyTab(p, "고정비"); await p.click(".mlbl"); await p.click(".mpick button:has-text('11월')"); assert.match(await view(), /정수기 수리/); assert.equal(await tot(), "20,000원"); assert.deepEqual(Object.values((await GROW(p)).fix).map(x => [x.k, x.n, x.ic, x.pw]), [["i", 1, "fix", "dad"]]); await moneyTab(p, "요약"); await putLed(p, ledFile([["tna06", "2026-11-17", "김나무", "live", "메모 없는 이체", 70000, "공동 통장", ""]])); await moneyTab(p, "고정비"); if (/12월/.test(await p.innerText(".mlbl"))) await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await tot(), "90,000원"); await p.click("#moneyView [aria-label='다음 달']"); assert.equal(await tot(), "20,000원"); assert.doesNotMatch(await view(), /정수기 수리/); await a.close();
});
await t("탭 가계부: 이체 내역을 상품권 충전으로 바꾸고 되돌리고, 새 파일을 넣어도 남아요", async () => {
  const T = (id, d, t, s, a) => [id, d, t, "live", s, a, "공동 통장", ""], L = ledFile([T("tpa01", "2026-12-13", "김나무", "메모 없는 이체", 180000), T("tpa02", "2026-12-14", "김나무", "메모 없는 이체", 20000), T("tpa03", "2026-12-15", "상생카드 충전", "상품권·상생카드", 50000)]), a = await open("2026-12-22T14:30"), p = a.page, gift = async () => { await moneyTab(p, "요약"); return await p.locator("[data-sub=giftlive] b").count() ? p.innerText("[data-sub=giftlive] b") : ""; }, row = async won => { await moneyTab(p, "생활비"); await p.selectOption("#ledSort", "new"); await p.click(`#moneyView .lrow [aria-label*='${won}']`); }; await p.click("#tabMoney"); await putLed(p, L);
  assert.equal(await gift(), "50,000원"); await row("180,000원"); assert.deepEqual(await p.locator("#ledMove [data-c]").allInnerTexts(), ["생활비", "고정비", "이벤트비", "적금·예금", "상품권 충전", "공동 지출 아님"]); await p.click("#ledMove [data-c=gift]"); assert.equal(await p.isVisible("#liOn"), false); assert.equal(await p.isVisible("#ledMove .lpart"), false); await p.fill("#lnT", "온누리 충전"); await p.click("#ledMove button:text-is('저장')");
  // 합계는 그대로, 같은 이름의 다른 이체도 그대로. 다른 충전처럼 사용을 적어요
  assert.equal(await gift(), "230,000원"); assert.equal(await spentOf(p), "250,000원"); await row("180,000원"); assert.equal(await p.innerText("#sheetTitle"), "상품권 충전"); await p.click("#lgForm [data-u=baby]"); await p.fill("#lgA", "100000"); await p.click("#lgForm button[type=submit]"); await p.click("#ledMove .lpart summary"); await p.fill("#lnM", "12월"); await p.click("button:text-is('이름·메모 저장')");
  assert.equal(await gift(), "130,000원"); await putLed(p, L); await p.reload(); await p.click("#tabMoney"); assert.equal(await gift(), "130,000원"); assert.match(await p.innerText("[data-go=baby]"), /100,000원/); assert.deepEqual((await GROW(p)).lnm.tpa01, { t: "온누리 충전", m: "12월", g: 1 });
  // 되돌리면 전액 생활비의 보통 내역. 파일에서 온 충전도 아니라고 할 수 있고, 다시 바꾸면 적어 둔 사용도 돌아와요
  await row("80,000원"); await p.click("button:text-is('상품권 충전이 아니에요')"); assert.equal(await gift(), "50,000원"); assert.equal(await spentOf(p), "250,000원"); assert.match(await p.innerText("[data-go=baby]"), /\s0원/); await row("50,000원"); await p.click("button:text-is('상품권 충전이 아니에요')"); assert.equal(await gift(), ""); assert.equal(await spentOf(p), "250,000원");
  await row("180,000원"); assert.equal(await p.innerText("#sheetTitle"), "내역 고치기"); await p.click("#ledMove [data-c=gift]"); await p.click("#ledMove button:text-is('저장')"); assert.equal(await gift(), "80,000원"); assert.equal(await spentOf(p), "250,000원"); await a.close();
});
await t("탭 가계부: 목록에서 금액을 눌러도 이름을 누른 것과 같은 창이 열려요", async () => {
  const T = (id, d, t, c, s, a) => [id, d, t, c, s, a, "공동 통장", ""], a = await open("2026-12-22T14:30"), p = a.page; await p.click("#tabMoney");
  await putLed(p, ledFile([T("tam01", "2026-12-10", "가게", "live", "마트", 11000), T("tam02", "2026-12-11", "사진관", "baby", "촬영", 22000), T("tam03", "2026-12-12", "인터넷", "fix", "통신", 33000), T("tam04", "2026-12-13", "적금", "save", "적금", 44000), T("tam05", "2026-12-14", "월급", "in", "급여", 55000), T("tam06", "2026-12-15", "내 옷", "out", "개인", 66000), T("tam07", "2026-11-12", "정수기", "fix", "렌탈", 77000), T("tam08", "2026-12-16", "상생카드 충전", "live", "상품권·상생카드", 88000)]));
  const seen = new Set(); for (const tab of ["요약", "입금", "생활비", "이벤트비", "고정비", "적금"]) {
    if (tab === "입금") { await moneyTab(p, "요약"); await p.click("[data-go=in]"); } else await moneyTab(p, tab); const ready = () => p.evaluate(() => { for (const d of document.querySelectorAll("#moneyView details")) d.open = true; }); await ready();
    for (let i = 0, n = await p.locator("#moneyView .lrow").count(); i < n; i++) { await ready(); const r = p.locator("#moneyView .lrow").nth(i); if (!await r.isVisible()) continue; const name = await r.locator(".lnm").getAttribute("aria-label"), b = r.locator("b").last(); await b.scrollIntoViewIfNeeded(); await b.evaluate(e => { e.scrollIntoView({ block: "center" }); return new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); });   /* 비서 줄이 숨으며 여백이 줄어 움직인 다음 자리를 재요 */ await b.evaluate(async e => { let was = "", same = 0; for (let i = 0; i < 180 && same < 5; i++) { const q = e.getBoundingClientRect(), k = `${q.x},${q.y}`, top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); same = k === was && e.contains(top) ? same + 1 : 0; was = k; await new Promise(ok => requestAnimationFrame(ok)); } });   /* 비서 줄이 다 미끄러져 내려가 금액이 멈추고 드러날 때까지. 계속 가려져 있으면 아래에서 실패해요 */ const box = await b.boundingBox(); await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await p.waitForSelector("#sheetTitle", { state: "visible", timeout: 3000 }).catch(() => assert.fail(`${tab}: ${name}`)); assert.equal(await b.evaluate(e => getComputedStyle(e).userSelect), "none"); seen.add(name.split(" ")[0]); await p.keyboard.press("Escape"); await p.waitForSelector("#sheetTitle", { state: "hidden" }); }
  }
  for (const n of ["가게", "사진관", "인터넷", "적금", "월급", "내", "정수기", "상생카드"]) assert.ok(seen.has(n), `${n}: ${[...seen]}`); await a.close();
});
await t("탭 가계부: 고정비가 어느 통장·카드에서 나갔는지, 이달 예정 금액은 얼마인지 보여요", async () => {
  const F = (id, d, t, a, p, s = "통신") => [id, d, t, "fix", s, a, p, ""], N = "농협 통장", C = "농협 신용카드", T = "토스 모임통장";
  const fix = { fab1: { t: "정수기", k: "m", a: 5000, d: 3, p: "card", b: "농협", f: "2026-12" }, fab2: { t: "학원", k: "m", a: 70000, d: 28, p: "bank", b: "농협", f: "2026-12" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix }) } }), p = a.page, src = async () => await p.locator("#ledSrc").count() ? (await p.locator("#ledSrc > div").allInnerTexts()).map(x => x.replace(/\s+/g, " ")) : []; await p.click("#tabMoney");
  await putLed(p, ledFile([F("tsrc1", "2026-12-05", "인터넷", 30000, N), F("tsrc2", "2026-12-06", "용돈", 100000, T, "용돈"), F("tsrc3", "2026-12-07", "나무보험", 9000, T, "보험"), F("tsrc4", "2026-12-08", "나무보험 취소 환급", -9000, T, "보험"), F("tsrc5", "2026-12-10", "티브이", 6000, C), F("tsrc6", "2026-11-05", "인터넷", 30000, N), F("tsrc7", "2026-11-25", "대출", 40000, N, "대출"), F("tsrc8", "2026-11-26", "대출", 60000, N, "대출"), F("tsrc9", "2026-10-26", "대출", 90000, N, "대출")]));
  await moneyTab(p, "고정비"); assert.equal(await p.innerText("#ledTot"), "141,000원"); assert.deepEqual(await src(), ["토스 통장 100,000원", "농협 통장 30,000원", "농협카드 11,000원"]);
  // 대출은 지난달에 두 번 나눠 나간 것을 더해서, 등록한 것은 등록한 금액으로. 묶음 줄에도 예정으로
  assert.equal(await p.innerText("#ledWait"), "아직 안 나간 것 2가지 · 예정 170,000원"); assert.match(await p.innerText("#moneyView"), /대출\s*1가지 중 0가지 나감\s*예정 100,000원/); await p.click("button:text-is('모두 펼치기')"); assert.deepEqual((await p.locator(".lwait b").allInnerTexts()).sort(), ["예정 100,000원", "예정 70,000원"]);
  for (const w of [360, 411]) { await p.setViewportSize({ width: w, height: 800 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  // 지난 달에 안 나간 것은 예정이 아니라 그대로 '-'
  await p.click("#moneyView [aria-label='이전 달']"); assert.deepEqual(await src(), ["농협 통장 130,000원"]); assert.equal(await p.locator("#ledWait").count(), 0); assert.ok((await p.locator(".lwait b").allInnerTexts()).every(x => x === "-")); await moneyTab(p, "생활비"); assert.deepEqual(await src(), []); await a.close();
});
await t("탭 가계부: 직접 넣을 때 어느 통장·카드인지 고르고, 고정비 넣기도 네 버튼부터 나와요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, src = async () => (await p.locator("#ledSrc > div").allInnerTexts()).map(x => x.replace(/\s+/g, " ")), on = () => p.locator("#mForm [data-fr][aria-pressed=true]").allInnerTexts(), save = () => p.click("#mForm button[type=submit]"), fill = async (t, n) => { await p.fill("#laT", t); await p.fill("#laA", String(n)); };
  await p.click("#tabMoney"); await putLed(p, ledFile([["tfrr1", "2026-12-05", "인터넷", "fix", "통신", 30000, "농협 통장", ""], ["tfrr2", "2026-12-20", "정기 구독", "fix", "구독", 9000, "농협 신용카드", ""]])); await moneyTab(p, "고정비");
  await led(p, "쓴 돈"); assert.equal(await p.innerText("#sheetTitle"), "가계부"); assert.deepEqual(await p.locator("#ledAsk .btn").allInnerTexts(), ["공동통장을 썼어요", "공동통장을 개인적으로 썼어요", "개인통장으로 먼저 냈어요", "개인통장에서 바로 보냈어요"]);
  await p.click("#ledAsk button:text-is('개인통장으로 먼저 냈어요')"); assert.equal(await p.getAttribute("#mForm [data-c=fix]", "aria-pressed"), "true"); assert.equal(await p.isVisible(".lfr"), false); await p.click("button:text-is('‹ 처음으로')");
  // 고정비: 안 골라도 되고, 고르면 어디서 나갔는지에 들어가요
  await p.click("#ledAsk button:text-is('공동통장을 썼어요')"); assert.equal(await p.isVisible("#mForm [data-k=v]"), true); assert.deepEqual(await on(), []); assert.deepEqual(await p.locator("#mForm [data-fr]").allInnerTexts(), ["토스 통장", "농협 통장", "농협카드"]); await p.click("#mForm [data-fr=toss]"); await p.click("#mForm [data-fr=toss]"); assert.deepEqual(await on(), []); await p.click("#mForm [data-fr=toss]"); await fill("학원", 50000); await save();
  await askC(p, "fix"); await p.click("#mForm [data-fr=card]"); await fill("신문", 7000); await save(); assert.deepEqual(await src(), ["토스 통장 50,000원", "농협 통장 30,000원", "농협카드 16,000원"]);
  // 은행 내역과 이어지면 그 내역의 통장으로
  await askC(p, "fix"); await p.click("#mForm [data-fr=toss]"); await fill("정기 구독", 9000); await save(); assert.deepEqual(await src(), ["토스 통장 50,000원", "농협 통장 30,000원", "농협카드 16,000원"]);
  // 입금과 적금에는 카드가 없고, 할부를 켜면 농협카드. 고칠 때도 남아 있어요
  await moneyTab(p, "생활비"); await askNew(p); await p.click("#mForm [data-fr=card]"); await p.click("#sheet .x"); await askC(p, "in"); assert.deepEqual(await p.locator("#mForm [data-fr]").allInnerTexts(), ["토스 통장", "농협 통장"]); assert.deepEqual(await on(), []); await p.click("#sheet .x"); await askC(p, "live"); await p.click("#mForm [data-fr=nh]"); await p.check("#liOn"); assert.deepEqual(await on(), ["농협카드"]); await p.uncheck("#liOn"); assert.deepEqual(await on(), ["농협 통장"]);
  await fill("시장", 12000); await save(); await p.click("#moneyView .lfold summary"); await p.click("#moneyView [aria-label='시장 12,000원 고치기']"); assert.deepEqual(await on(), ["농협 통장"]); await p.keyboard.press("Escape"); assert.match(await p.innerText("#moneyView"), /시장\s*12\/22 · 농협 통장 · 직접 넣음/);
  await askNew(p); await fill("냉장고", 600000); await p.check("#liOn"); await p.fill("#liN", "6"); await save(); await askNew(p, 1); assert.match(await p.innerText("#mForm"), /소비 합계에서는 빠져요\. 같은 금액을 공동통장에 다시 채워 넣으면 돼요\./); await p.click("#mForm [data-fr=card]"); await fill("내 옷", 40000); await save();
  await moneyTab(p, "이벤트비"); await askNew(p); await p.click("#mForm [data-fr=toss]"); await p.fill("#mfT", "젖병"); await p.fill("#mfA", "20000"); await p.setViewportSize({ width: 360, height: 800 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click("#mForm button[type=submit]"); await p.reload();
  const g = await GROW(p), f = Object.fromEntries(Object.values(g.fix).map(x => [x.t, [x.p, x.b]])); assert.deepEqual(f, { 학원: ["bank", "토스"], 신문: ["card", "농협"], "정기 구독": ["bank", "토스"], 냉장고: ["card", "농협"] }); assert.equal(Object.values(g.money)[0].fr, "toss"); assert.deepEqual(Object.values(g.lad).map(x => [x.t, x.c, x.fr]).sort(), [["내 옷", "out", "card"], ["시장", "live", "nh"]]); await a.close();
});
await t("탭 가계부: 다른 탭에 갔다가 돌아오면 요약부터, 창을 닫거나 뒤로 가면 보던 탭 그대로", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, cur = () => p.innerText("#moneySeg [aria-pressed=true]"); await p.click("#tabMoney"); await putLed(p, ledFile([["tret1", "2026-12-10", "가게", "live", "마트", 11000, "공동 통장", ""]]));
  for (const [tab, other] of [["생활비", "#tabHome"], ["고정비", "#tabCal"], ["적금", "#tabTips"], ["이벤트비", "#tabGrow"]]) { await moneyTab(p, tab); assert.equal(await cur(), tab); await p.click(other); await p.waitForSelector("#moneyView", { state: "hidden" }); await p.click("#tabMoney"); await p.waitForSelector("#moneyView", { state: "visible" }); assert.equal(await cur(), "요약"); }
  await p.click("[data-go=in]"); await p.click("#tabHome"); await p.click("#tabMoney"); await p.waitForSelector("[data-go=live]");
  // 창을 X 로 닫거나, 뒤로 가기로 닫거나, 저장하거나, 새로 고쳐도 그대로
  await moneyTab(p, "생활비"); await p.click("#moneyView .lfold summary"); for (const shut of [() => p.keyboard.press("Escape"), () => p.goBack()]) { await p.click("#moneyView .lrow .lnm"); await p.waitForSelector("#ledMove"); await shut(); await p.waitForSelector("#ledMove", { state: "hidden" }); assert.equal(await cur(), "생활비"); }
  await p.click("#moneyView .lrow .lnm"); await p.fill("#lnM", "메모"); await p.click("#ledMove button:text-is('저장')"); assert.equal(await cur(), "생활비"); await p.reload(); await p.waitForSelector("#moneySeg"); assert.equal(await cur(), "생활비"); await a.close();
});
await t("탭 가계부: 개인적으로 쓴 것은 나중에 같은 금액으로 채워 넣은 입금과 상계해요", async () => {
  const X = (id, d, t, c, a, s = "그 밖", m = "") => [id, d, t, c, s, a, "공동 통장", m], a = await open("2026-12-28T14:30"), p = a.page, inc = () => p.innerText("[data-go=in] b"), out = () => p.innerText(".gcard:has(> details:has-text('공동 지출에서 뺀 것')) summary"), openOut = () => p.evaluate(() => { for (const d of document.querySelectorAll("#moneyView details")) if (d.textContent.startsWith("공동 지출에서 뺀 것")) d.open = true; }), toast = () => p.innerText("#ledToast"); await p.click("#tabMoney");
  await putLed(p, { ...ledFile([X("tbk01", "2026-12-20", "아빠 월급", "in", 900000, "월급"), X("tbk02", "2026-12-10", "가게", "live", 113000, "쇼핑"), X("tbk03", "2026-12-15", "아빠 계좌에서", "in", 113000), X("tbk04", "2026-12-05", "아빠 계좌에서", "in", 50000), X("tbk05", "2026-12-11", "옷집", "live", 50000, "쇼핑")]) }); assert.equal(await inc(), "1,063,000원");
  // 내역 고치기에서 공동 지출 아님으로 옮기면 바로 상계. 쓰기 전에 들어온 5만원과 월급은 안 이어요
  await moneyTab(p, "생활비"); await p.click(".lfold summary"); await moveRow(p, "[aria-label^='가게']", "out"); assert.match(await toast(), /가게 → 공동 지출 아님\. 채워 넣은 돈 113,000원과 상계했어요/); await moveRow(p, "[aria-label^='옷집']", "out"); assert.doesNotMatch(await toast(), /상계/); await moneyTab(p, "요약"); assert.equal(await inc(), "950,000원"); assert.match(await out(), /50,000원/); await openOut(); assert.match(await p.innerText("[aria-label^='가게']"), /12\/15 입금 확인/); assert.match(await p.innerText("[aria-label^='옷집']"), /입금 필요/);
  // 나중에 온 파일의 입금도 저절로. 새로 고쳐도 그대로
  await putLed(p, ledFile([X("tbk06", "2026-12-27", "엄마 계좌에서", "in", 50000)])); assert.match(await toast(), /채워 넣은 돈 50,000원과 상계/); assert.equal(await inc(), "950,000원"); assert.match(await out(), /\s0원/); await p.reload(); assert.equal(await inc(), "950,000원");
  // 아니라고 하면 입금으로 돌아오고, 다시 골라서 이을 수 있어요. 이름을 고쳐도 남아요
  await openOut(); await p.click("[aria-label^='가게']"); await p.click("button:text-is('채워 넣은 돈이 아니에요')"); assert.equal(await inc(), "1,063,000원"); await openOut(); await p.click("[aria-label^='가게']"); await p.click("#backBox summary"); await p.click("#backBox button:has-text('12/15')"); assert.equal(await inc(), "950,000원"); assert.equal((await GROW(p)).lnm.tbk03.b, "tbk02");
  // 공동통장을 개인적으로 썼어요 + 직접 넣은 입금. 같은 입금이 파일로 와도 두 번 세지 않아요
  await askNew(p, 1); await p.fill("#laT", "내 신발"); await p.fill("#laA", "70000"); await p.fill("#laD", "2026-12-22"); await p.click("#mForm button[type=submit]"); await askC(p, "in"); await p.fill("#laT", "내 계좌"); await p.fill("#laA", "70000"); await p.fill("#laD", "2026-12-26"); await p.click("#mForm button[type=submit]"); assert.match(await toast(), /채워 넣은 돈 70,000원과 상계/); assert.equal(await inc(), "950,000원");
  await putLed(p, ledFile([X("tbk07", "2026-12-26", "아빠 계좌에서", "in", 70000), X("tbk08", "2026-12-22", "신발집", "live", 70000, "쇼핑")])); assert.equal(await inc(), "950,000원"); assert.equal(await spentOf(p), "0원");
  // 애매하면 물어봐요: 메모가 용돈이거나, 후보가 더 많을 때. 월급과 금액이 같아도 월급은 안 이어요
  await putLed(p, ledFile([X("tbk09", "2026-12-16", "책방", "out", 30000), X("tbk10", "2026-12-17", "아빠 계좌에서", "in", 30000, "그 밖", "이모 용돈"), X("tbk11", "2026-12-16", "꽃집", "out", 20000), X("tbk12", "2026-12-17", "아빠 계좌에서", "in", 20000), X("tbk13", "2026-12-18", "엄마 계좌에서", "in", 20000), X("tbk14", "2026-12-18", "가구", "out", 900000), X("tbk15", "2026-12-19", "통장 이자", "in", 11), X("tbk16", "2026-12-18", "껌", "out", 11)])); assert.equal(await inc(), "1,020,011원"); assert.match(await out(), /확인할 것 2건/);
  await openOut(); await p.click("[aria-label^='책방']"); assert.match(await p.innerText("#backBox"), /채워 넣은 돈이 이 중에 있나요\?/); await p.click("#backBox button:text-is('아니에요')"); assert.equal(await inc(), "1,020,011원"); await openOut(); await p.click("[aria-label^='꽃집']"); await p.click("#backBox button:has-text('12/18')"); assert.equal(await inc(), "1,000,011원"); assert.doesNotMatch(await out(), /확인할 것/);
  // 메모가 개인용품이면 후보가 여럿이어도 그것과. 일부만 옮긴 것도 돼요
  await putLed(p, ledFile([X("tbk17", "2026-12-21", "잡화", "out", 40000), X("tbk18", "2026-12-22", "아빠 계좌에서", "in", 40000), X("tbk19", "2026-12-23", "아빠 계좌에서", "in", 40000, "그 밖", "개인용품"), X("tbk20", "2026-12-21", "마트", "live", 80000, "장보기"), X("tbk21", "2026-12-24", "아빠 계좌에서", "in", 15000)])); assert.equal(await inc(), "1,055,011원"); await openOut(); assert.match(await p.innerText("[aria-label^='잡화']"), /12\/23 입금 확인/);
  await p.evaluate(() => { const g = JSON.parse(localStorage.getItem("yw.growth")); g.lsp = { tbk20: { paaaa1: { c: "out", a: 15000 } } }; localStorage.setItem("yw.growth", JSON.stringify(g)); }); await p.reload(); await p.waitForSelector("[data-go=in]"); assert.equal(await inc(), "1,040,011원"); await openOut(); await p.click("[aria-label^='마트 15,000원']"); assert.match(await p.innerText("#backBox"), /12\/24 .*상계했어요/); await a.close();
});
await t("탭 가계부: 목록은 제목을 누르면 통째로 접히고, 다시 열어도 그대로예요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, T = (id, d, t, c, s, n) => [id, d, t, c, s, n, "공동 통장", ""]; await p.click("#tabMoney"); await putLed(p, ledFile([T("tfo01", "2026-12-10", "가게", "live", "마트", 11000), T("tfo05", "2026-11-10", "가게", "live", "마트", 9000), T("tfo02", "2026-12-11", "책방", "live", "책", 12000), T("tfo03", "2026-12-12", "인터넷", "fix", "통신", 30000), T("tfo04", "2026-12-13", "상생카드 충전", "live", "상품권·상생카드", 50000)]));
  const head = "#moneyView .ltop > .hfold", open1 = () => p.getAttribute(head, "aria-expanded"), rows = () => p.locator("#moneyView .lrow").count(); await moneyTab(p, "생활비"); await p.selectOption("#ledSort", "new"); assert.equal(await open1(), "true"); assert.equal(await rows(), 3);
  await p.click(head); assert.equal(await open1(), "false"); assert.equal(await rows(), 0); assert.equal(await p.locator("#ledSort").count(), 0); assert.match(await p.innerText(head), /소비 목록\s*3건/); assert.equal(await p.innerText("#ledTot"), "73,000원");
  // 고정비 목록은 따로. 다시 열어도, 달을 넘겨도 그대로
  await moneyTab(p, "고정비"); assert.equal(await open1(), "true"); await p.reload(); await p.click("#tabMoney"); await moneyTab(p, "생활비"); assert.equal(await open1(), "false"); await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await open1(), "false"); await p.click("#moneyView [aria-label='다음 달']");
  await p.click(head); assert.equal(await rows(), 3); await p.click(head);
  // 요약에서 상품권 충전을 누르면 그 묶음을 보러 온 것이라 펴져요
  await moneyTab(p, "요약"); await p.click("[data-sub=giftlive]"); assert.equal(await open1(), "true"); assert.equal(await p.isVisible("[aria-label^='상생카드 충전']"), true);
  for (const w of [360, 411]) { await p.setViewportSize({ width: w, height: 800 }); for (const x of ["생활비", "고정비"]) { await moneyTab(p, x); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); } } await a.close();
});
await t("탭 가계부: 월급에서 빼고 보낸 적금은 개인 통장 '매달 나가기'와 이어서 한 번만 세고, 공동통장은 자동으로 안 세요", async () => {
  const H = { hset: { nDad: "나무", nMom: "구름" } }, S1 = { t: "청년 적금", w: "dad", a: 700000, d: 25, own: 1, auto: 1, f: "2026-12", sb: 5000000, sd: "2026-12-28" }, pair = (d, k = "1") => ({ [`aaaaa${k}`]: { d, t: "나무 월급", c: "in", a: 700000, g: `gaaaa${k}`, m: "월급에서 빼고 보냄" }, [`abbbb${k}`]: { d, t: "나무 적금", c: "save", a: 700000, g: `gaaaa${k}`, m: "월급에서 빼고 보냄" } });
  const go = async (now, lsv, lad) => { const a = await open(now, { ls: { "yw.growth": JSON.stringify({ ...H, lsv, lad }) } }); await a.page.click("#tabMoney"); return a; }, see = async (now, lsv, lad) => { const a = await go(now, lsv, lad), p = a.page, left = await p.innerText("#ledLeft"); await moneyTab(p, "적금"); const o = [await p.innerText("#ledTot"), left, /그 밖의/.test(await p.innerText("#moneyView"))]; await a.close(); return o; };
  // 이름이 이어져 있거나(al), 이름이 달라도 같은 사람의 같은 금액이면 한 줄. 남은 돈은 그대로
  const one = ["700,000원", "0원", false]; for (const al of [["나무 적금"], undefined]) assert.deepEqual(await see("2026-12-28T14:30", { saaaa1: { ...S1, al } }, pair("2026-12-25")), one);
  // 내역이 없으면 날이 지난 뒤 알아서, 예전에 켜 둔 공동통장은 안 세요
  assert.equal((await see("2026-12-28T14:30", { saaaa1: S1 }, {}))[0], "700,000원"); assert.equal((await see("2026-12-28T14:30", { saaaa1: { ...S1, own: undefined } }, {}))[0], "0원");
  // 12월 25일 것이 1월 2일에 나가도 12월 것, 1월 25일 것은 1월 것
  for (const own of [1, undefined]) { const a = await go("2027-01-28T14:30", { saaaa1: { ...S1, own, al: ["나무 적금"] } }, { ...pair("2027-01-02"), ...pair("2027-01-25", "2") }), p = a.page; await moneyTab(p, "적금"); assert.equal(await p.innerText("#ledTot"), "700,000원"); await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await p.innerText("#ledTot"), "700,000원"); assert.match(await p.innerText("#savBox"), /모은 돈 640만원/); await a.close(); }
  const b = await go("2027-01-03T14:30", { saaaa1: { ...S1, al: ["나무 적금"] } }, pair("2027-01-02")), q = b.page; await moneyTab(q, "적금"); assert.equal(await q.innerText("#ledTot"), "0원");
  // '매달 나가기'는 개인 통장·월급을 골랐을 때만 보여요
  await q.locator("#savBox summary").first().click(); await q.click("button:text-is('통장 고치기')"); assert.equal(await q.isVisible("#lsAuto"), true); assert.match(await q.innerText("#mForm"), /매달 나가기/); await q.click("#mForm button:text-is('공동통장')"); assert.equal(await q.isVisible("#lsAuto"), false); await q.click("#mForm button[type=submit]"); assert.equal((await GROW(q)).lsv.saaaa1.auto, undefined); await b.close();
});
await t("탭 가계부: 요약 원형 왼쪽 위에 은행 파일을 마지막으로 불러온 날을 적고, 직접 넣은 것으로는 안 바뀌어요", async () => {
  const rows = [["tup01", "2026-12-10", "가게", "live", "마트", 11000, "공동 통장", ""], ["tup02", "2026-12-20", "가게", "live", "마트", 9000, "공동 통장", ""]], upd = async p => { await p.waitForSelector("#moneyView .mring"); return p.locator("#ledUpd").allInnerTexts(); };
  const a = await open("2026-12-22T14:30"), p = a.page; await p.click("#tabMoney"); await putLed(p, ledFile(rows)); assert.deepEqual(await upd(p), ["12/22 업데이트"]); const g = await GROW(p); await p.reload(); await p.click("#tabMoney"); assert.deepEqual(await upd(p), ["12/22 업데이트"]); await a.close();
  // 날짜를 적기 전에 불러온 것은 마지막 내역 날까지. 직접 넣은 것과 통장 파일로는 그대로, 같은 은행 파일을 또 불러오면 그날로
  const b = await open("2026-12-28T14:30", { ls: { "yw.growth": JSON.stringify({ led: g.led, lad: { aaaaa1: { d: "2026-12-27", t: "빵", c: "live", a: 1000 } } }) } }), q = b.page; await q.click("#tabMoney"); assert.deepEqual(await upd(q), ["12/20까지"]);
  await putLed(q, ledFile([], { save: [{ id: "saaaa1", t: "적금", a: 1000 }] })); assert.deepEqual(await upd(q), ["12/20까지"]); await putLed(q, ledFile(rows)); assert.deepEqual(await upd(q), ["12/28 업데이트"]); await b.close();
  const c = await open("2026-12-28T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { led: "2026-12-22" }, lad: { aaaaa1: { d: "2026-12-27", t: "빵", c: "live", a: 1000 } } }) } }); await c.page.click("#tabMoney"); assert.deepEqual(await upd(c.page), []); await c.close();
});
await t("탭 가계부: 적금을 만기로 찾으면 입금과 따로 보이고, 모은 돈에서 빠지고, 은행 내역과 한 번만 세고, 되돌릴 수 있어요", async () => {
  const S1 = { t: "청년 적금", a: 700000, d: 25, own: 1, mt: "2027-01", sb: 16800000, sd: "2026-12-26" }, S2 = { t: "청약", a: 20000, sb: 1000000, sd: "2026-12-26" }, bal = (a, d) => ({ toss: { a, d }, nh: { a: 0, d } });
  const led = (...l) => ({ m202701: JSON.stringify([["tma01", "2027-01-05", "회사", "in", "월급", 3000000, "토스", ""], ["tma02", "2027-01-06", "마트", "live", "마트", 1000000, "토스", ""], ...l]) }), hset = { bal: { m202612: bal(1000000, "2026-12-31"), m202701: bal(20320000, "2027-01-25") } }, bank = ["tma03", "2027-01-20", "본인", "in", "이체", 17320000, "토스", ""];
  const go = async g => { const a = await open("2027-01-26T14:30", { ls: { "yw.growth": JSON.stringify(g) } }); await a.page.click("#tabMoney"); await a.page.waitForSelector("#moneyView .mring"); return a; }, view = p => p.innerText("#moneyView"), inn = p => p.innerText("[data-go=in]"), save = p => p.click("#mForm button[type=submit]"), box = p => p.innerText("#savBox"), sheet = async p => { await p.locator("#savBox details[data-wal=saaaa1] > summary").click(); await p.click("#savBox button:text-is('만기로 찾았어요')"); };
  // 버튼을 안 눌러도 만기 무렵에 모은 돈보다 조금 큰 입금이 있으면 물어보고, '네'를 눌러야 이어요
  let a = await go({ hset, lsv: { saaaa1: S1, saaaa2: S2 }, led: led(bank) }), p = a.page; assert.match(await inn(p), /20,320,000원/); assert.match(await p.innerText("#matAsk"), /1\/20 입금 17,320,000원, '청년 적금' 만기로 찾은 돈인가요\?/);
  await p.click("#matAsk button:text-is('네')"); assert.match(await inn(p), /3,000,000원/); assert.match(await p.innerText("[data-sub=mat]"), /17,320,000원/); assert.equal(await p.innerText("#ledLeft"), "20,320,000원"); assert.doesNotMatch(await view(p), /확인할 금액/); assert.equal(await p.locator("#matAsk").count(), 0); assert.deepEqual((await GROW(p)).lsv.saaaa1.z, { d: "2027-01-20", a: 17320000, to: "joint", b: 16800000, p: 17320000, r: "tma03" });
  await p.click("[data-sub=mat]"); assert.match(await p.innerText("#savAll"), /모은 돈 1,000,000원$/); assert.match(await box(p), /끝난 통장[\s\S]*청년 적금\s*27년 1\/20에 찾음\s*17,320,000원/); await p.locator("#savBox details[data-wal=saaaa1] > summary").click(); assert.match(await box(p), /이자\s*520,000원[\s\S]*1\/20 본인 입금과 이었어요/);
  // 되돌리면 입금도 모은 돈도 처음 그대로
  await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('안 찾은 것으로 되돌리기')"); assert.match(await p.innerText("#savAll"), /17,800,000원/); await moneyTab(p, "요약"); assert.match(await inn(p), /20,320,000원/); await p.click("#matAsk button:text-is('아니에요')"); assert.equal(await p.locator("#matAsk").count(), 0); assert.match(await inn(p), /20,320,000원/); await a.close();
  // 먼저 적고 은행 파일은 나중에: 파일 전에는 적은 것으로 한 번, 금액이 다르면 물어보고 은행 금액으로, 같으면 저절로
  for (const won of [17300000, 17320000]) { a = await go({ hset: { bal: { m202612: bal(1000000, "2026-12-31") } }, lsv: { saaaa1: S1 }, led: led() }); p = a.page; assert.equal(await p.locator("#matAsk").count(), 0); await moneyTab(p, "적금"); await sheet(p); assert.equal(await p.inputValue("#mzB"), "16,800,000"); await p.fill("#mzD", "2027-01-19"); await p.fill("#mzA", String(won)); assert.equal(await p.innerText("#mzOut"), `이자 ${(won - 16800000).toLocaleString("ko-KR")}원`); await save(p);
    await moneyTab(p, "요약"); assert.match(await inn(p), /3,000,000원/); assert.equal(await p.innerText("#ledLeft"), (3000000 + won).toLocaleString("ko-KR") + "원"); await putLed(p, ledFile([bank])); await moneyTab(p, "요약");
    if (won !== 17320000) { assert.match(await inn(p), /20,320,000원/); await p.click("#matAsk button:text-is('네')"); } assert.equal(await p.locator("#matAsk").count(), 0); assert.match(await inn(p), /3,000,000원/); assert.match(await p.innerText("[data-sub=mat]"), /17,320,000원/); assert.equal(await p.innerText("#ledLeft"), "20,320,000원"); const z = (await GROW(p)).lsv.saaaa1.z; assert.deepEqual([z.a, z.p], [17320000, 17320000]); await a.close(); }
  // 잔액을 본 뒤에 찾은 돈은 '미정산 금액'로 나오지 않아요
  a = await go({ hset: { bal: { m202612: bal(1000000, "2026-12-31"), m202701: bal(3000000, "2027-01-10") } }, lsv: { saaaa1: { ...S1, z: { d: "2027-01-20", a: 17320000, to: "joint" } } }, led: led() }); assert.doesNotMatch(await view(a.page), /확인할 금액/); await a.close();
  // 개인 통장에 두면 남은 돈은 그대로. 원금을 모르면 이자를 안 적어요
  a = await go({ hset, lsv: { saaaa1: { ...S1, sb: undefined, sd: undefined }, saaaa2: S2 }, led: led() }); p = a.page; const was = await p.innerText("#ledLeft"); await moneyTab(p, "적금"); await sheet(p); assert.equal(await p.inputValue("#mzB"), ""); await p.fill("#mzA", "17320000"); assert.equal(await p.innerText("#mzOut"), ""); await p.click("#mForm button:text-is('개인 통장')"); assert.equal(await p.isVisible("#mzP"), false); await save(p); assert.match(await box(p), /개인 통장에 두었어요/); assert.doesNotMatch(await box(p), /이자/); await moneyTab(p, "요약"); assert.equal(await p.innerText("#ledLeft"), was); assert.equal(await p.locator("[data-sub=mat]").count(), 0);
  // 일부만 공동통장에: 넣은 만큼만 남은 돈에
  await moneyTab(p, "적금"); await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('공동통장')"); assert.equal(await p.isVisible("#mzP"), false); await p.click("#mForm button:text-is('일부만 넣었어요')"); await p.fill("#mzP", "5000000"); await save(p); await moneyTab(p, "요약"); assert.match(await p.innerText("[data-sub=mat]"), /5,000,000원/);
  await moneyTab(p, "적금"); await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('개인 통장')"); await save(p); await moneyTab(p, "요약"); assert.equal(await p.innerText("#ledLeft"), was);
  // 다시 예금에: 새 통장으로 옮겨지고, 되돌리면 새 통장도 없어져요. 있던 통장에 넣으면 그 통장에 더해요
  await moneyTab(p, "적금"); await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('다시 적금·예금')"); await p.fill("#mzN", "정기예금"); await save(p); assert.match(await p.innerText("#savAll"), /18,320,000원/); assert.match(await box(p), /정기예금/); await moneyTab(p, "요약"); assert.equal(await p.innerText("#ledLeft"), was); await moneyTab(p, "적금");
  await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('청약')"); await save(p); assert.match(await p.innerText("#savAll"), /18,320,000원/); assert.equal(Object.keys((await GROW(p)).lsv).length, 2);
  await p.click("#savBox button:text-is('고치기')"); await p.click("#mForm button:text-is('안 찾은 것으로 되돌리기')"); assert.match(await p.innerText("#savAll"), /1,000,000원/); await a.close();
});
await t("알림창: 개인적으로 쓰고 안 채운 돈은 그달 마지막 날부터 뜨고, 다음 달에 채우거나 '이미 채웠어요'를 누르면 사라져요", async () => {
  const row = (id, d, t, c, won) => [id, d, t, c, "쇼핑", won, "공동 통장", ""], G = { hset: { nDad: "나무", nMom: "구름" }, led: { m202611: JSON.stringify([row("tow01", "2026-11-05", "옷집", "out", 50000)]), m202612: JSON.stringify([row("tow02", "2026-12-20", "신발", "out", 70000), row("tow03", "2026-12-20", "마트", "live", 10000)]) } };
  const go = async (now, g) => { const a = await open(now, { ls: { "yw.growth": JSON.stringify(g) } }), p = a.page; await noti(p); return { a, p, bar: async () => await p.isVisible("#oweBar") ? p.innerText("#oweBar") : "" }; };
  let { a, p, bar } = await go("2026-12-30T14:30", G); let x = await bar(); assert.match(x, /공동통장에 입금 필요 1건, 50,000원[\s\S]*11\/5 옷집 50,000원/); assert.doesNotMatch(x, /신발/); await a.close();
  ({ a, p, bar } = await go("2026-12-31T14:30", G)); assert.match(await bar(), /2건, 120,000원/); await a.close();
  // 다음 달에 채워 넣어도 쓴 달 내역이 입금 확인으로 바뀌고 알림에서 빠져요
  G.led.m202701 = JSON.stringify([row("tow04", "2027-01-10", "나무 계좌에서", "in", 70000)]);
  ({ a, p, bar } = await go("2027-02-10T14:30", G)); x = await bar(); assert.match(x, /1건, 50,000원/); assert.doesNotMatch(x, /신발/);
  await p.click("#oweBar button"); await p.waitForSelector("#ledOut [aria-label^='옷집']"); assert.match(await p.innerText("#moneyView"), /26년 11월/); assert.match(await p.innerText("#ledOut"), /옷집[\s\S]*입금 필요/);
  // 두 달이 지나 짝을 못 찾는 것은 직접 끝내요. 되돌릴 수도 있어요
  await p.click("#ledOut [aria-label^='옷집']"); await p.click("#backBox button:text-is('이미 채웠어요')"); assert.match(await p.innerText("#ledOut"), /0원[\s\S]*옷집[\s\S]*입금 확인/); assert.equal((await GROW(p)).lnm.tow01.b, "done"); await p.click("#moneyView [aria-label='다음 달']"); await p.waitForSelector("#ledOut"); assert.match(await p.innerText("#ledOut"), /신발[\s\S]*1\/10 입금 확인/); await noti(p); assert.equal(await bar(), ""); await p.click("#notiX");
  await p.click("#moneyView [aria-label='이전 달']"); await p.click("#ledOut [aria-label^='옷집']"); await p.click("#backBox button:text-is('아직 안 채웠어요')"); assert.match(await p.innerText("#ledOut"), /입금 필요/); await noti(p); assert.match(await bar(), /1건/); await a.close();
});
await t("탭 가계부: 쓰기 전에 미리 채워 넣은 입금은 처음 한 번 물어보고, 그다음 달부터는 달이 엇갈리지 않게 저절로 이어요", async () => {
  const row = (id, d, t, c, won = 12000) => [id, d, t, c, "통신", won, "공동 통장", ""], bill = (m, id) => row(id, `${m}-15`, "요금", "out"), pay = (d, id) => row(id, d, "나무 계좌에서", "in"), G = l => ({ hset: { nDad: "나무", nMom: "구름" }, led: Object.fromEntries([...new Set(l.map(r => r[1].slice(0, 7)))].map(m => ["m" + m.replace("-", ""), JSON.stringify(l.filter(r => r[1].startsWith(m)))])) });
  const go = async (now, g) => { const a = await open(now, { ls: { "yw.growth": JSON.stringify(g) } }), p = a.page; await p.click("#tabMoney"); await p.waitForSelector("#ledOut"); await p.evaluate(() => { document.querySelector("#ledOut details").open = true; }); return { a, p, out: () => p.innerText("#ledOut") }; };
  // 12/1 에 넣고 12/15 에 나감. 1/1 에 넣은 것은 1월 요금 몫이라 12월에 저절로 붙지 않아요
  const old = [row("tpr01", "2026-11-15", "요금", "fix"), pay("2026-12-01", "tpr02"), bill("2026-12", "tpr03")];
  let { a, p, out } = await go("2026-12-30T14:30", G(old)); assert.match(await out(), /요금[\s\S]*입금 필요[\s\S]*채워 넣은 돈이 맞는지 봐 주세요/); await p.click("#ledOut [aria-label^='요금']"); await p.click("#backBox button:has-text('12/1')"); assert.match(await out(), /12\/1 입금 확인/); assert.match(await p.innerText("[data-go=in]"), /\s0원/); const g = await GROW(p); await a.close();
  ({ a, p, out } = await go("2027-01-20T14:30", { ...G([...old, pay("2027-01-01", "tpr04"), bill("2027-01", "tpr05")]), lnm: g.lnm })); assert.match(await out(), /1\/1 입금 확인/); await p.click("#moneyView [aria-label='이전 달']"); assert.match(await out(), /12\/1 입금 확인/); await a.close();
  // 아직 안 골랐으면 두 입금을 다 보여 주고 물어봐요
  ({ a, p, out } = await go("2027-01-05T14:30", G([...old, pay("2027-01-01", "tpr04"), row("tpr06", "2027-01-03", "책", "out", 5000)]))); await p.click("#moneyView [aria-label='이전 달']"); assert.match(await out(), /봐 주세요/); await p.click("#ledOut [aria-label^='요금']"); assert.match(await p.innerText("#backBox"), /12\/1[\s\S]*1\/1/); await a.close();
});
await t("알림창: 월요일마다 넣을 은행 파일과 시작할 날을 띄우고, 불러오면 사라지고, 휴대폰마다 끌 수 있어요", async () => {
  const row = (id, d) => [id, d, "가게", "live", "마트", 1000, "공동 통장", ""], growth = JSON.stringify({ hset: { led: "2027-01-03" }, led: { m202701: JSON.stringify([row("tfi01", "2027-01-02")]) } });
  const a = await open("2027-01-05T14:30", { ls: { "yw.growth": growth } }), p = a.page; await noti(p);   // 화요일에 열어도 그 주 월요일 것이 남아 있어요
  assert.match(await p.innerText("#fileBar"), /가계부 파일을 넣을 때예요\s*농협카드: NH pay 이용내역\s*농협 통장: 입출금 거래내역\s*토스 모임통장: 거래내역\s*1\/2부터 1\/5까지/);
  const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#fileBar button")]); await c.setFiles(ledFile([row("tfi02", "2027-01-04")])); await p.waitForSelector("#ledToast"); assert.deepEqual((await GROW(p)).hset, { led: "2027-01-05", ledTo: "2027-01-04" }); await noti(p); assert.equal(await p.isVisible("#fileBar"), false); await a.close();
  // 이미 이번 주에 넣었으면 안 뜨고, 끄면 안 떠요. 아이폰은 꺼진 채로 시작해요
  const b = await open("2027-01-11T09:00", { ls: { "yw.growth": growth } }), q = b.page; await q.click("#setBtn"); await q.click("#setSeg [data-v=money]"); await q.uncheck("#fileChk"); await noti(q); assert.equal(await q.isVisible("#fileBar"), false); await q.click("#notiX"); await q.check("#fileChk"); await noti(q); assert.equal(await q.isVisible("#fileBar"), true); await b.close();
});
await t("팝업: 어느 테마에서나 밀어도 제목 뒤로 내용이 비치지 않아요", async () => {
  for (const skin of ["", "clay", "board", "photo", "press", "kraft", "note", "grid", "memo"]) {
    const a = await open("2026-12-22T14:30", { ls: { "yw.skin": skin } }), p = a.page; await p.setViewportSize({ width: 411, height: 500 }); await p.click("#tabMoney"); await putLed(p, ledFile([["tsh01", "2026-12-10", "가게", "live", "마트", 11000, "공동 통장", ""]])); await moneyTab(p, "생활비"); await askNew(p); await p.waitForSelector("#mForm");
    const [bg, sheet, top] = await p.evaluate(() => { const s = document.querySelector("#sheet"), h = s.querySelector(".sheet-h"); s.scrollTop = 150; return [getComputedStyle(h).backgroundColor, getComputedStyle(s).backgroundColor, [s.scrollTop, Math.round(h.getBoundingClientRect().top - s.getBoundingClientRect().top)]]; });
    assert.equal(bg, sheet, skin); assert.doesNotMatch(bg, /transparent|, 0(\.\d+)?\)$/, skin); assert.ok(top[0] > 50 && top[1] === 0, `${skin} ${top}`); await a.close();
  }
});
await t("탭 가계부: 직접 넣은 고정비는 파일의 같은 이름 묶음에 들어가고 안 나간 것에서 빠져요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, view = () => p.innerText("#moneyView"); await p.click("#tabMoney");
  await putLed(p, ledFile([["tiii1", "2026-10-25", "아빠 용돈", "fix", "용돈", 40000, "공동 통장", ""], ["tiii2", "2026-11-25", "아빠 용돈", "fix", "용돈", 40000, "공동 통장", ""], ["tiii3", "2026-12-02", "보험사", "fix", "보험", 25000, "공동 통장", ""]]));
  await moneyTab(p, "고정비"); assert.match(await p.innerText("#ledWait"), /1가지/); await askC(p, "fix"); await p.fill("#laA", "40000"); await p.fill("#laT", "아빠용돈"); await p.click("#mForm button[type=submit]");
  await p.waitForSelector("#ledWait", { state: "detached" }); assert.match(await view(), /용돈\s*1가지 중 1가지 나감\s*40,000원/); assert.doesNotMatch(await view(), /직접 넣음 ?1건/); await a.close();
});
await t("탭 가계부: 고정비 넣기는 매달 항목으로 등록하고, 은행 내역에 있으면 한 번만 세요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, view = () => p.innerText("#moneyView"), tot = () => p.innerText("#ledTot"); await p.click("#tabMoney");
  await putLed(p, ledFile([["tjjj1", "2026-11-05", "아파트 관리비", "fix", "관리비", 150000, "공동 통장", ""], ["tjjj2", "2026-12-04", "아파트 관리비", "fix", "관리비", 170000, "공동 통장", ""], ["tjjj3", "2026-12-10", "인터넷", "live", "통신", 30000, "공동 통장", ""]])); await moneyTab(p, "고정비"); assert.equal(await tot(), "170,000원");
  const add = async (t, won, d, vary) => { await askC(p, "fix"); await p.fill("#laA", String(won)); await p.fill("#laT", t); await p.fill("#laD", d); if (vary) await p.click("#mForm [data-k=v]"); await p.click("#mForm button[type=submit]"); };
  // 이름이 비슷하면(금액은 달라도) 은행 것만, 날짜가 안 됐으면 '-', 지났으면 세요
  await add("관리비", 160000, "2026-12-05", true); assert.equal(await tot(), "170,000원"); await add("보험", 50000, "2026-12-28"); assert.equal(await tot(), "170,000원"); await p.click(".lfold:has-text('보험') summary"); assert.match(await view(), /보험\s*매달 28일\s*예정 50,000원/); await add("학원", 80000, "2026-12-20"); assert.equal(await tot(), "250,000원");
  // 생활비로 들어온 같은 돈은 고정비로 옮겨서 한 번만
  await add("통신비", 30000, "2026-12-11"); assert.equal(await tot(), "280,000원"); await moneyTab(p, "생활비"); assert.equal(await tot(), "0원"); await moneyTab(p, "고정비");
  // 등록하기 전 달은 그대로
  await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await tot(), "150,000원"); await p.click("#moneyView [aria-label='다음 달']");
  // 은행 내역에서 등록한 항목을 고쳐요
  await p.click(".lfold:has-text('관리비') summary"); await p.click("[aria-label='아파트 관리비 170,000원 고치기']"); await p.click("button:text-is('매달 등록한 고정비 고치기')"); assert.equal(await p.inputValue("#fxT"), "관리비"); await p.click("button:text-is('이제 안 나가요')"); assert.equal(await tot(), "280,000원"); assert.deepEqual(Object.values((await GROW(p)).fix).map(x => x.k).sort(), ["m", "m", "m", "v"]); await a.close();
});
await t("탭 가계부: 2027년 1월부터 남은 돈은 두 통장의 실제 잔액 합이에요", async () => {
  const a = await open("2027-02-10T14:30"), p = a.page, left = () => p.innerText("#ledLeft"), view = () => p.innerText("#moneyView"); await p.click("#tabMoney");
  const R = [["tkkk1", "2026-12-02", "회사", "in", "월급", 100000, "공동 통장", ""], ["tkkk2", "2026-12-03", "마트", "live", "장보기", 30000, "공동 통장", ""], ["tkkk3", "2027-01-02", "회사", "in", "월급", 100000, "공동 통장", ""], ["tkkk4", "2027-01-03", "마트", "live", "장보기", 40000, "신용카드", ""], ["tkkk5", "2027-01-04", "창고", "pot", "", 10000, "공동 통장", ""], ["tkkk6", "2027-01-05", "온누리 충전", "live", "상품권·상생카드", 20000, "공동 통장", ""], ["tkkk7", "2027-01-06", "시장", "live", "장보기", 5000, "온누리", ""]];
  await putLed(p, ledFile(R)); assert.equal(await left(), "35,000원"); assert.match(await view(), /토스 \(주 생활비\)\s*잔액 적기[\s\S]*농협 \(부 생활비\)\s*잔액 적기/);
  // 지난달 잔액만 있으면 이어서 셈하고, 이번 달 잔액이 오면 그 잔액이에요
  await p.click("[data-bal=prev]"); assert.equal(await p.inputValue("#lpD"), "2026-12-31"); await p.fill("#lb_toss", "150000"); await p.click("#mForm button[type=submit]"); assert.equal(await left(), "35,000원"); await p.click("[data-bal=prev]"); assert.equal(await p.inputValue("#lb_toss"), "150,000"); await p.fill("#lb_nh", "50000"); await p.click("#mForm button[type=submit]"); assert.equal(await left(), "225,000원"); assert.match(await view(), /지난달 남은 돈 ?12\/31\s*200,000원/); assert.match(await view(), /밝은미래로 보낸 돈\s*10,000원/); assert.doesNotMatch(await view(), /상품권(?! 충전)/);
  await putLed(p, ledFile([], { bal: { "2027-01": { toss: { a: 200000, d: "2027-01-31" }, nh: { a: 60000, d: "2027-01-31" } }, "2026-13": { a: 1, d: "x" } }, drop: ["tzzz9"] })); assert.equal(await left(), "260,000원"); assert.match(await view(), /밝은미래로 보낸 돈\s*10,000원\s*통장 잔액\s*토스 \(주 생활비\) ?1\/31\s*200,000원[\s\S]*농협 \(부 생활비\) ?1\/31\s*60,000원[\s\S]*밝은미래\s*잔액 적기[\s\S]*합계 ?밝은미래 빼고\s*260,000원\s*미정산 금액\s*35,000원/);
  // 밝은미래에서 생활비를 꺼내면 입금이나 쓴 돈이 아니라 옮긴 돈이에요
  await putLed(p, ledFile([["tkkk8", "2027-01-08", "생활비", "pot", "", -15000, "공동 통장", ""]])); assert.match(await view(), /입금\s*100,000원[\s\S]*밝은미래에서 꺼낸 돈\s*15,000원[\s\S]*미정산 금액\s*20,000원/); assert.equal(await spentOf(p), "65,000원"); assert.equal(await left(), "260,000원");
  // 밝은미래 잔액을 적으면 합계에 들어가고, 남은 돈은 그대로 두 통장만이에요
  await p.click("[data-wal=pot] summary"); await p.click("[data-wal=pot] button:text-is('잔액 적기')"); await p.fill("#lpA", "1000000"); await p.fill("#lpD", "2027-01-06"); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("#balSum"), /^합계\s*1,245,000원/); assert.equal(await left(), "260,000원");
  // 12월까지는 전처럼 입금 − 쓴 돈
  await p.click("#moneyView [aria-label='이전 달']"); assert.equal(await left(), "70,000원"); assert.doesNotMatch(await view(), /부 생활비/); await a.close();
});
await t("탭 가계부: 안 낸 카드값은 남은 돈에서 미리 빠지고, 카드값이 나가거나 미리 결제해도 두 번 빠지지 않아요", async () => {
  const a = await open("2027-02-20T14:30"), p = a.page, left = () => p.innerText("#ledLeft"), view = () => p.innerText("#moneyView"); await p.click("#tabMoney"); const C = (id, d, won) => [id, d, "가게", "live", "장보기", won, "농협 신용카드", ""], B = (toss, nh, card, d) => ({ toss: { a: toss, d }, nh: { a: nh, d }, card: { a: card, d } });
  // 12월 말: 잔액 100만, 안 낸 카드값 30만. 1월 10일: 카드로 2만 더 씀
  const R = [C("tqqq1", "2026-12-20", 300000), C("tqqq2", "2027-01-05", 20000)]; await putLed(p, ledFile(R, { bal: { "2026-12": B(600000, 400000, 300000, "2026-12-31"), "2027-01": B(600000, 400000, 320000, "2027-01-10") } }));
  assert.equal(await left(), "680,000원"); assert.match(await view(), /지난달 남은 돈 ?12\/31\s*700,000원[\s\S]*합계 ?밝은미래 빼고\s*1,000,000원\s*미정산 금액\s*320,000원/); assert.doesNotMatch(await view(), /확인할 금액/);
  // 1월 말: 카드값 30만이 빠지고(농협 10만) 5천원을 미리 결제. 카드로 1만 더. 남은 돈은 카드로 쓴 것만 줄어요
  await putLed(p, ledFile([C("tqqq3", "2027-01-28", 10000)], { bal: { "2027-01": B(600000, 95000, 25000, "2027-01-31") } })); assert.equal(await left(), "670,000원"); assert.doesNotMatch(await view(), /확인할 금액/);
  // 2월: 잔액이 없으면 이어서 셈해요. 잔액만 오고 카드값이 안 오면 마지막 카드값에 그 뒤 쓴 것을 더하고, 빠진 내역이 있으면 숨기지 않아요
  await putLed(p, ledFile([C("tqqq4", "2027-02-03", 40000)])); assert.equal(await left(), "630,000원");
  await putLed(p, ledFile([], { bal: { "2027-02": { toss: { a: 550000, d: "2027-02-10" }, nh: { a: 95000, d: "2027-02-10" } } }, drop: ["tzzz9"] })); assert.equal(await left(), "580,000원"); assert.match(await view(), /미정산 금액\s*65,000원\s*확인할 금액\s*−50,000원/);
  // 잔액을 본 뒤에 직접 넣은 것은 바로 빠져요
  await askC(p, "live"); await p.fill("#laT", "빵집"); await p.fill("#laA", "3000"); await p.click("#mForm button[type=submit]"); assert.equal(await left(), "577,000원"); await a.close();
});
await t("탭 가계부: 다시 넣은 상품권 할인금액은 입금으로 안 세고 충전에서 빼고, 애매하면 물어봐요", async () => {
  const a = await open("2027-02-22T14:30"), p = a.page, view = () => p.innerText("#moneyView"), nums = async () => { const v = await view(); return [v.match(/입금\s*([\d,]+)원/)[1], v.match(/상품권 충전\s*([\d,]+)원/)?.[1], await p.innerText("#ledLeft")]; }; await p.click("#tabMoney");
  const R = (id, d, won, memo, t = "아빠 계좌에서") => [id, d, t, "in", "그 밖", won, "공동 통장", memo], G = (id, d, won) => [id, d, "온누리 충전", "live", "상품권·상생카드", won, "공동 통장", ""];
  // 메모에 할인이 있으면 저절로, 다른 까닭이 적힌 입금과 충전과 먼 입금은 그대로
  await putLed(p, ledFile([G("tggg1", "2027-02-19", 400000), R("tggg2", "2027-02-19", 20000, "할인금액"), R("tggg3", "2027-02-19", 30000, "사은품"), R("tggg4", "2027-02-08", 20000, "")])); assert.deepEqual(await nums(), ["50,000", "380,000", "330,000원"]); assert.equal(await p.locator("#discAsk").count(), 0);
  // 메모가 없으면 물어봐요: 네 → 남은 돈은 그대로이고 입금과 충전이 같이 줄어요
  await putLed(p, ledFile([G("tggg5", "2027-02-02", 300000), R("tggg6", "2027-02-02", 21000, ""), R("tggg7", "2027-02-03", 300000, "")])); const left = (await nums())[2]; assert.match(await p.innerText("#discAsk"), /2\/2 아빠 계좌에서 21,000원, 상품권 할인금액을 다시 넣은 건가요/); assert.equal((await nums())[0], "371,000");
  await p.click("#discAsk button:text-is('네')"); assert.deepEqual(await nums(), ["350,000", "659,000", left]); assert.equal(await p.locator("#discAsk").count(), 0);
  // 내역에서 되돌리고, 입금 기록에서 다시 할인금액으로
  await p.click("[data-sub=giftlive]"); await p.click(".lrow:has-text('21,000'), .lfold :text('21,000')"); await p.click("button:text-is('상품권 할인금액이 아니에요')"); await moneyTab(p, "요약"); assert.deepEqual(await nums(), ["371,000", "680,000", left]);
  // 2026년 것은 메모 없이 들어왔어도 안 물어보지만, 입금 기록에서 직접 고를 수 있어요
  await p.click("[data-go=in]"); await p.click(".lrow:has-text('21,000')"); await p.click("button:text-is('상품권 할인금액을 다시 넣은 거예요')"); assert.equal((await GROW(p)).lnm.tggg6.g, 1); await a.close();
  const b = await open("2027-01-05T14:30"), q = b.page; await q.click("#tabMoney"); await putLed(q, ledFile([G("tggg8", "2026-12-30", 300000), R("tggg9", "2026-12-30", 21000, "")])); await q.click("#moneyView [aria-label='이전 달']").catch(() => {}); assert.equal(await q.locator("#discAsk").count(), 0); await b.close();
});
await t("탭 가계부: 파일 내역에 이름과 메모를 적고, 새 파일을 넣어도 남아요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, tot = () => p.innerText("#ledTot"), view = () => p.innerText("#moneyView"), save = () => p.click("#ledMove button:text-is('저장')"); await p.click("#tabMoney");
  const R = [["tggg1", "2026-12-07", "김철수", "live", "이체", 30000, "생활비 통장", ""], ["tggg2", "2026-12-08", "김철수", "live", "이체", 20000, "생활비 통장", "은행 메모"], ["tggg3", "2026-12-10", "회사", "in", "월급", 500000, "공동 통장", ""]]; await putLed(p, ledFile(R));
  await moneyTab(p, "생활비"); await p.click(".lfold:has-text('이체') summary"); await p.click("[aria-label='김철수 30,000원 고치기']");
  assert.equal(await p.inputValue("#lnT"), "김철수"); assert.equal(await p.locator("#lmAll").isVisible(), false); await p.fill("#lnT", "모임 회비"); await p.fill("#lnM", "<b>12월</b> 저녁"); await save();
  assert.equal(await tot(), "50,000원"); assert.match(await view(), /모임 회비\s*12\/7 · 생활비 통장 · <b>12월<\/b> 저녁/); assert.deepEqual((await GROW(p)).lnm, { tggg1: { t: "모임 회비", m: "<b>12월</b> 저녁" } }); assert.deepEqual((await GROW(p)).lmv, {});
  // 은행에 적힌 이름도 창에 남고, 같은 이름 묶기는 은행 이름으로 해요. 이름과 옮기기를 한 번에
  await p.click("[aria-label='모임 회비 30,000원 고치기']"); assert.match(await p.innerText("#ledMove"), /김철수 30,000원/); await p.click("#ledMove [data-c=baby]"); assert.match(await p.innerText("#ledMove"), /같은 이름 1건도 함께/); await p.check("#lmAll"); await p.fill("#lnM", ""); await save(); assert.equal(await tot(), "0원");
  await moneyTab(p, "이벤트비"); assert.equal(await tot(), "50,000원"); await p.click(".lfold:has-text('이체') summary"); assert.match(await view(), /김철수\s*12\/8 · 생활비 통장 · 은행 메모/);
  // 파일에 있던 메모를 지우고, 되돌리기
  await p.click("[aria-label='김철수 20,000원 고치기']"); await p.fill("#lnM", ""); await save(); assert.doesNotMatch(await view(), /은행 메모/); await p.click("#ledToast button"); assert.match(await view(), /은행 메모/);
  // 입금에도 적을 수 있고, 새 파일을 넣고 다시 열어도 남아요
  await moneyTab(p, "요약"); await p.click("[data-go=in]"); await p.click("[aria-label='회사 500,000원 고치기']"); assert.equal(await p.locator("#ledMove [data-c]").count(), 0); await p.fill("#lnM", "보너스 포함"); await save(); assert.match(await view(), /회사\s*12\/10 · 공동 통장 · 보너스 포함/);
  await p.click("button:text-is('‹ 요약으로')"); await putLed(p, ledFile([...R, ["tggg4", "2026-12-11", "빵집", "live", "외식", 5000, "생활비 통장", ""]])); await p.reload(); await p.click("#tabMoney"); await moneyTab(p, "이벤트비"); await p.click(".lfold:has-text('이체') summary"); assert.match(await view(), /모임 회비/);
  // 이름을 비우면 은행 이름으로
  await p.click("[aria-label='모임 회비 30,000원 고치기']"); await p.fill("#lnT", ""); await save(); assert.doesNotMatch(await view(), /모임 회비/); assert.deepEqual(Object.keys((await GROW(p)).lnm), ["tggg3"]); await a.close();
});
await t("우리 집: 카테고리와 은행·카드(로고 표시, 넣고 빼기), 대납은 카드인지 통장인지", async () => {
  const fix = { faa1: { t: "넷플릭스", k: "m", a: 17000, d: 17, p: "card" }, faa2: { t: "냉장고", k: "i", a: 100000, n: 12, f: "2026-10", d: 15, p: "card", b: "신한카드" }, faa3: { t: "원리금", k: "m", a: 300000, d: 25, p: "reimburse", w: "dad", m: "농협" }, faa4: { t: "챗봇", k: "m", a: 30000, d: 25, p: "reimburse", w: "dad", m: "네이버페이" }, faa5: { t: "용돈", k: "m", a: 1000, d: 28, p: "bank", ct: "etc" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix }) } }), p = a.page, grp = () => p.locator("section:has(#fixGrp)").innerText(), names = () => p.locator("#fxB button.pt").evaluateAll(l => l.map(x => x.dataset.b)); await p.click("#tabMoney");
  // 날짜가 지나도 저절로 체크하지 않아요 (17일 넷플릭스). 메모에 은행만 적어 둔 것은 은행으로
  assert.equal(await p.locator(".hrow.done, .hrow .pbg").count(), 0); assert.match(await grp(), /용돈\s*28일 · 용돈/); assert.match(await grp(), /원리금\s*25일 · 대출 · 아빠 농협 대납[\s\S]*챗봇\s*25일 · [^\n]*아빠 네이버페이 대납/); assert.doesNotMatch(await grp(), /개인카드/);
  await p.locator(".hrow", { hasText: "넷플릭스" }).locator("button").first().click(); assert.match(await grp(), /넷플릭스/); assert.match(await grp(), /낸 것 1건\s*17,000원/);
  const add = async (name, won, more) => { await p.click("#moneyView button:has-text('고정지출 넣기')"); await p.fill("#fxT", name); await p.fill("#fxA", String(won)); await p.selectOption("#fxD", "25"); await more(); await p.click("#mForm button[type=submit]"); }, bank = async n => { if (!await p.isVisible("#fxB")) await p.click("#fxBrow"); await p.click(`#fxB [data-b="${n}"]`); };
  await add("주택담보대출", 850000, async () => { assert.equal(await p.inputValue("#fxCt"), "loan"); assert.equal(await p.isVisible("#fxB"), false); await p.click("#fxBrow"); assert.deepEqual(await names(), ["농협", "우리", "신한", "토스", "카카오", "롯데", "현대", "광주", "네이버페이", "삼성페이", "카카오페이", "토스페이"]); await bank("농협"); });
  await add("지한이 용돈", 200000, async () => { assert.equal(await p.inputValue("#fxCt"), "allow"); await p.selectOption("#fxCt", "etc"); await p.fill("#fxT", "아빠 용돈"); assert.equal(await p.inputValue("#fxCt"), "etc"); await p.selectOption("#fxCt", "allow"); await bank("농협"); });   // 직접 고른 것은 이름을 바꿔도 그대로
  // 목록에서 넣고 빼기 + 대납은 카드인지 통장인지 골라야 저장
  await add("태아보험", 80000, async () => { await p.click("#mForm button:text-is('대납 정산')"); await p.click("#fxBrow"); await p.click("button:text-is('목록에 넣기·빼기')"); await p.click("[aria-label='광주 목록에서 빼기']"); await p.fill("#fxBn", "수협은행"); await p.press("#fxBn", "Enter"); assert.match(await p.innerText("#fxBrow"), /수협은행/); 
    assert.deepEqual(await names(), ["농협", "우리", "신한", "토스", "카카오", "롯데", "현대", "수협은행", "네이버페이", "삼성페이", "카카오페이", "토스페이"]); await bank("현대"); await p.click("#mForm button[type=submit]"); assert.match(await p.innerText("#mForm"), /카드로 내는지 통장에서 나가는지 골라 주세요/); await p.click("#mForm button:text-is('통장')"); });
  assert.deepEqual(Object.values((await GROW(p)).fix).slice(5).map(x => [x.t, x.ct, x.p, x.b, x.rk]), [["주택담보대출", "loan", "bank", "농협", undefined], ["아빠 용돈", "allow", "bank", "농협", undefined], ["태아보험", "ins", "reimburse", "현대", "bank"]]);
  await p.click("#fixGrp button:text-is('카테고리')"); assert.match(await grp(), /대출 2건\s*1,150,000원|대출\s*1,150,000원/); assert.match(await grp(), /용돈\s*201,000원/); assert.doesNotMatch(await grp(), /냉장고/);
  await p.click("#fixGrp button:text-is('은행·카드')"); assert.match(await grp(), /농협 통장\s*1,050,000원[\s\S]*신한 카드\s*100,000원[\s\S]*냉장고[\s\S]*엄마 현대 통장 대납\s*80,000원/);
  await p.click(".hrow:has-text('넷플릭스') .mnrow"); assert.equal(await p.inputValue("#fxCt"), "sub"); await bank("롯데"); await bank("삼성페이"); await p.click("#mForm button[type=submit]"); const n1 = (await GROW(p)).fix.faa1; assert.deepEqual([n1.b, n1.py], ["롯데", "삼성페이"]);   // 카드와 페이를 같이
  await p.click("#fixGrp button:text-is('날짜순')"); assert.match(await grp(), /롯데 카드 \(삼성페이\)/);
  await p.click("#tabHome"); await a.say("인터넷 33000원 매달 21일 삼성카드로 나가"); assert.match(await a.say("정수기 20만원 매달 5일 카카오뱅크에서 고정지출에 넣어줘"), /카카오 통장, 매달 5일/); assert.match(await a.say("실비 5만원 매달 7일 엄마 개인통장 대납"), /엄마 개인 통장 대납/);
  assert.deepEqual(Object.values((await GROW(p)).fix).slice(8).map(x => [x.t, x.p, x.b, x.rk]), [["인터넷", "card", "삼성", undefined], ["정수기", "bank", "카카오", undefined], ["실비", "reimburse", undefined, "bank"]]); await a.close();
});
await t("우리 집: 저축은 따로 보이고, 모은 돈과 만기를 알아서 셈해요", async () => {
  const fix = { faa1: { t: "주택청약", k: "m", a: 100000, d: 5, p: "bank" }, faa2: { t: "통신비", k: "m", a: 50000, d: 10, p: "bank" }, faa3: { t: "아이 적금", k: "m", a: 200000, d: 20, p: "bank", ct: "save", sb: 1000000, sd: "2026-10-20", c: { m202611: 1, m202612: 1 }, mt: "2027-03" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ fix }) } }), p = a.page, box = () => p.innerText("#saveBox"); await p.click("#tabMoney");
  // 전에 저축으로 넣은 것(이름만 있어도)은 저축 칸으로. 체크한 11·12월 40만원이 더해지고, 만기까지 두 번 더
  assert.match(await box(), /모은 돈 140만원[\s\S]*주택청약[\s\S]*아이 적금[\s\S]*모은 돈 140만원 · 27년 3월 만기 때 180만원/); assert.equal(await p.innerText("#hFix"), "50,000원"); assert.equal(await p.innerText("#hSave"), "300,000원"); assert.equal(await p.innerText("#hSaveSum"), "300,000원"); assert.equal(await p.innerText("#hAll"), "350,000원"); 
  assert.equal(await p.locator(".gcard:has(#fixGrp) .hrow:has-text('청약')").count(), 0);
  await p.click("#moneyView button:has-text('저축 넣기')"); assert.equal(await p.locator("#fxCt").isVisible(), false); await p.fill("#fxT", "비상금"); await p.fill("#fxA", "300000"); await p.selectOption("#fxD", "28"); await p.fill("#fxS", "500000"); assert.equal(await p.locator("#fxNt").isVisible(), false); await p.click("#fxBrow"); await p.click('#fxB [data-b="토스"]'); await p.click("#mForm button[type=submit]");
  assert.match(await box(), /모은 돈 190만원[\s\S]*비상금\s*28일 · 토스 통장 · 모은 돈 50만원/); assert.equal(await p.innerText("#hSave"), "600,000원");
  let f = Object.values((await GROW(p)).fix)[3]; assert.deepEqual([f.ct, f.sb, f.sd, f.nt, f.b], ["save", 500000, "2026-12-22", undefined, "토스"]);
  // 제목 줄을 누르면 접히고, 다시 열어도 접힌 채로. 합계는 그대로 보여요
  for (const k of ["fix", "inst", "save"]) { const c = p.locator(`[data-fold=${k}]`), n = () => c.evaluate(x => x.children.length); assert.ok(await n() > 1); await c.locator(".hfold").click(); assert.equal(await n(), 1); assert.equal(await c.locator(".hfold").getAttribute("aria-expanded"), "false"); }
  assert.equal(await p.evaluate(() => localStorage.getItem("yw.hfold")), "fix,inst,save"); await p.reload(); await p.click("#tabMoney"); assert.equal(await p.locator("#saveBox .hrow").count(), 0); assert.equal(await p.innerText("#hAll"), "650,000원");
  for (const k of ["fix", "inst", "save"]) await p.click(`[data-fold=${k}] .hfold`); assert.equal(await p.locator("#saveBox .hrow").count(), 3);
  // 먼저 넣었다고 누르면 모은 돈도 늘고, 안 넣었다고 하면 빠져요
  await p.click("#saveBox [aria-label='비상금 나감']"); assert.match(await box(), /비상금[^\n]*\s*28일 · 토스 통장 · 모은 돈 80만원/); await p.click("#saveBox [aria-label='아이 적금 나감']"); assert.match(await box(), /모은 돈 120만원 · 27년 3월 만기 때 180만원|모은 돈 120만원/);
  // 금액만 고치면 모은 돈은 그대로, 만기 달부터는 안 넣어요
  await p.click("#saveBox .mnrow:has-text('비상금')"); assert.equal(await p.inputValue("#fxS"), "800,000"); await p.fill("#fxA", "400000"); await p.click("#mForm button[type=submit]"); assert.match(await box(), /모은 돈 80만원/); f = Object.values((await GROW(p)).fix)[3]; assert.deepEqual([f.sb, f.a, f.sd], [400000, 400000, "2026-12-22"]);
  for (let i = 0; i < 3; i++) await p.click("#moneyView [aria-label='다음 달']"); assert.equal(await p.innerText("#hSave"), "500,000원");
  await p.click("#tabHome"); assert.match(await a.say("적금 얼마 모았어?"), /주택청약: 매달 5일 100,000원/); assert.match(await a.say("여행 적금 10만원 매달 15일 카카오뱅크에서"), /저축에 넣었어요/); await a.close();
});
await t("우리 집: 월급날 공동통장에 옮길 돈 = 고정지출 + 연납/12 + 할부 + 목표 생활비", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { full: 1 } }) } }), p = a.page, add = async (k, name, won, more) => { await p.click("#moneyView button:has-text('직접 넣기')"); await p.selectOption("#fxK", k); await p.fill("#fxT", name); await p.fill("#fxA", String(won)); await more(); await p.click("#mForm button[type=submit]"); };
  await p.click("#tabMoney"); const D = d => () => p.selectOption("#fxD", d);
  await add("m", "대출", 850000, D("25"));
  await add("m", "통신비", 90000, async () => { await p.selectOption("#fxD", "10"); await p.click("#mForm button:text-is('공동카드')"); });
  await add("y", "자동차 보험", 720000, async () => { await p.selectOption("#fxD", "31"); await p.selectOption("#fxBm", "2"); });
  await add("i", "냉장고", 1000000, async () => { await p.fill("#fxN", "3"); await p.selectOption("#fxF", "2026-11"); await p.selectOption("#fxD", "15"); assert.match(await p.innerText("#fxPrev"), /33만 3,333원씩 3번, 27년 1월에 끝나요/); });
  // 태아보험: 엄마 개인카드로 내고 공동통장에서 정산. 합계에 한 번 들어가고, 날짜가 지나도 체크해야 끝나요
  await add("m", "태아보험", 80000, async () => { await p.selectOption("#fxD", "5"); await p.click("#mForm button:text-is('대납 정산')"); await p.click("#mForm button:text-is('카드')"); await p.fill("#fxM", "엄마 개인카드 → 정산 이체"); });
  assert.equal(await p.innerText("#hFix"), "1,080,000원"); assert.match(await p.innerText("#hOut"), /141만 3,333원/); assert.match(await p.innerText(".hduo"), /대납 정산 8만원/);
  const row = p.locator(".hrow", { hasText: "태아보험" }); assert.match(await row.innerText(), /정산 이체 전/); await row.locator("button").first().click(); await p.click(".hgone summary"); assert.match(await p.locator(".hrow", { hasText: "태아보험" }).innerText(), /정산 이체 완료/); assert.equal(await p.innerText("#hFix"), "1,080,000원");
  await p.click("#houseSeg button:text-is('설정')"); await p.click("#moneyView button:text-is('고치기')"); await p.fill("#hsbud", "1500000"); await p.click("#hSet button:text-is('비율')"); await p.fill("#hspct", "60"); await p.fill("#hspDad", "25"); await p.click("#hSet button[type=submit]");
  assert.match(await p.innerText("#hOut"), /291만 3,333원/); assert.match(await p.innerText(".hpay"), /12\/25 월급날[\s\S]*1,748,000원[\s\S]*1,166,000원/);
  await p.click(".hpay [data-w=dad]"); assert.match(await p.innerText(".hpay"), /174만 8,000원 보냄/); assert.equal((await GROW(p)).sent.m202612.dad, 1748000);
  // 2월: 할부는 끝나고, 연납은 모아 둔 돈에서 (옮길 돈은 그대로), 31일은 28일로
  await p.click("#moneyView [aria-label='다음 달']"); await p.click("#moneyView [aria-label='다음 달']"); assert.match(await p.innerText("#hOut"), /^258만원$/); assert.match(await p.innerText("#moneyView"), /자동차 보험\s*28일[\s\S]*모아 둔 돈에서/);
  await p.click("#houseSeg button:text-is('설정')"); await p.fill("#jpNew", "우리 공동카드"); await p.click("button:text-is('더하기')"); assert.deepEqual(Object.values((await GROW(p)).jp), [{ n: "우리 공동카드", p: "card" }]);
  await p.click("#moneyView button:text-is('고치기')"); await p.click("#hSet button:text-is('금액')"); await p.fill("#hswDad", "1500000"); await p.click("#hSet button[type=submit]"); assert.match(await p.innerText(".hpay"), /1,500,000원[\s\S]*1,080,000원/);
  await a.close();
});
await t("우리 집: 뱅크샐러드는 공동 결제수단만 읽고, 누른 줄만 고정지출로 기억해요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { full: 1 } }) } }), p = a.page, fx = f => join(ROOT, "scripts/fixtures", f); await p.click("#tabMoney");
  const up = async (who, f, pw) => { await p.click("#houseSeg button:text-is('내역 분류')"); await p.locator(".hduo button").nth(who).click(); await p.setInputFiles("#bsIn", fx(f)); if (pw) { await p.waitForSelector("#bsPw:visible"); for (const x of pw) { await p.fill("#bsPw", x); await p.click("#mForm button:text-is('파일 읽기')"); if (x === "9999") await p.waitForFunction(() => /비밀번호가 달라요/.test(document.querySelector("#bsMsg").textContent)); } } };
  await up(0, "dad-pw.xlsx", ["9999", "1234"]); await p.waitForSelector(".bssec");
  for (const n of ["공동 신한카드", "우리집 공동통장"]) await p.locator(".bsrow", { hasText: n }).locator("input").check(); await p.click("#mForm button[type=submit]"); await p.waitForSelector("#txList");
  let g = await GROW(p); assert.deepEqual(Object.values(g.jp).map(x => x.p).sort(), ["bank", "card"]); assert.doesNotMatch(await p.innerText("#txList"), /개인/); assert.equal(Object.keys(g.fix).length, 0);
  // 지정 전에는 지출이 모두 생활비. 카드대금·이체·들어온 돈은 안 세요
  assert.deepEqual(g.spend.m202611.dad.c, { "문화/여가": 17000, 식비: 82000, 생활: 1200000, "주거/통신": 233000 }); assert.equal(g.spend.m202611.dad.i, 3000000); assert.equal(g.spend.m202612.dad.to, "2026-12-20");
  const pick = async (nm, k, more) => { await p.locator(".txr", { hasText: nm }).first().click(); if (await p.locator("#sheet button:has-text('새 고정지출')").count()) await p.click("#sheet button:has-text('새 고정지출')"); if (k) await p.selectOption("#fxK", k); await more?.(); await p.click("#mForm button[type=submit]"); };
  await pick("넷플릭스"); await pick("관리비"); await p.click("#moneyView [aria-label='이전 달']"); await pick("대출이자"); await pick("냉장고");
  await pick("김영희", null, async () => { await p.click("#mForm button:text-is('대납 정산')"); await p.fill("#fxT", "태아보험"); });
  g = await GROW(p); assert.deepEqual(Object.values(g.fix).map(x => [x.t, x.k, x.a, x.p]).sort(), [["국민은행 대출이자", "m", 850000, "bank"], ["넷플릭스", "m", 17000, "card"], ["상무아파트 관리비", "v", 231333, "bank"], ["태아보험", "m", 80000, "reimburse"], ["하이마트 냉장고", "i", 100000, "card"]]);
  assert.deepEqual(g.spend.m202611.dad.c, { 식비: 82000 }); assert.equal(Object.values(g.fix).find(x => x.k === "v").v.m202612, 251000); assert.equal(Object.values(g.fix).find(x => x.p === "reimburse").c.m202611, 1);
  assert.doesNotMatch(JSON.stringify(g), /이마트 광주|김밥|개인/);
  // 배우자 파일(EUC-KR csv): 겹친 관리비는 한 번만, 새로 보이는 공동카드 내역만 더해요
  await up(1, "mom.csv"); await p.waitForSelector(".bssec"); assert.equal(await p.locator(".bsrow", { hasText: "우리집 공동통장" }).locator("input").isChecked(), true); await p.locator(".bsrow", { hasText: "공동 국민카드" }).locator("input").check(); await p.click("#mForm button[type=submit]"); await p.waitForFunction(() => /겹쳐서 한 번만/.test(document.querySelector("#moneyView").innerText)); g = await GROW(p);
  assert.equal(Object.keys(g.fix).length, 5); assert.deepEqual(g.spend.m202611.mom.c, { 생활: 50000 });
  const before = [g.spend, Object.values(g.fix)]; await up(0, "dad-pw.xlsx", ["1234"]); await p.waitForFunction(() => /공동 내역/.test(document.querySelector("#moneyView .saved-note")?.innerText || "") && document.querySelector("#sheet").hidden); g = await GROW(p); assert.deepEqual([g.spend, Object.values(g.fix)], before);
  // 고정지출이 아니라고 하면 다시 생활비로
  await p.click("#moneyView .txr:has-text('넷플릭스')"); await p.click("#mForm button:text-is('고정지출 아니에요')"); await p.click("#mForm .yes"); assert.equal((await GROW(p)).spend.m202612.dad.c["문화/여가"], 17000);
  await a.close();
});
await t("우리 집: 오른 금액은 그달부터, 안 보이는 고정지출은 물어봐요", async () => {
  const it = (t, a, d, q, p = "bank") => ({ t, k: "m", a, d, p, q }), jp = { jaa1: { n: "우리집 공동통장", p: "bank" }, jaa2: { n: "공동 신한카드", p: "card" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { full: 1 }, jp, fix: { faa1: it("넷플릭스", 14500, 17, "넷플릭스|card", "card"), faa2: it("정수기", 30000, 5, "정수기|bank"), faa3: { t: "관리비", k: "v", a: 200000, d: 10, p: "bank" } } }) } }), p = a.page;
  await p.click("#tabMoney"); await p.click("#houseSeg button:text-is('내역 분류')"); await p.locator(".hduo button").first().click(); await p.setInputFiles("#bsIn", join(ROOT, "scripts/fixtures/dad-pw.xlsx")); await p.waitForSelector("#bsPw:visible"); await p.fill("#bsPw", "1234"); await p.click("#mForm button:text-is('파일 읽기')"); await p.waitForSelector(".bssec"); await p.click("#mForm button[type=submit]"); await p.waitForSelector("#txList");
  assert.match(await p.innerText("#moneyView .saved-note"), /넷플릭스 1만 4,500원 → 1만 7,000원/); assert.deepEqual((await GROW(p)).fix.faa1.s, { m000000: 14500, m202612: 17000 });
  // 직접 넣어 둔 항목과 잇기
  await p.click(".txr:has-text('관리비')"); await p.click("#sheet button:has-text('관리비 ·')"); assert.equal((await GROW(p)).fix.faa3.v.m202611, 233000);
  assert.match(await p.innerText(".hsus"), /정수기, 12월 내역에 안 보여요/); await p.click(".hsus button:text-is('끝났어요')"); assert.equal((await GROW(p)).fix.faa2.e, "2026-11"); assert.equal(await p.locator(".hsus").count(), 0);
  await a.close();
});
await t("우리 집: 비서에게 말로 넣고 물어봐요 (제미나이로 보내지 않아요), 월급날엔 홈에 한 줄", async () => {
  const a = await open("2026-12-25T14:30", { gemini: () => ({ reply: "x", actions: [] }), ls: { "yw.growth": JSON.stringify({ hset: { full: 1, bud: 1000000, pDad: 25 } }) } });
  assert.match(await a.page.innerText("#keepBar"), /아빠 월급날이에요. 공동통장에 50만원/);
  assert.match(await a.say("넷플릭스 매달 17일 공동카드로 17000원 고정지출에 넣어줘"), /넷플릭스 매달 17일 17,000원/);
  assert.match(await a.say("태아보험 8만원 매달 5일 와이프 개인카드 대납 정산"), /엄마 개인 카드 대납/);
  assert.match(await a.say("에어컨 120만원 12개월 할부로 샀어"), /27년 1월부터 매달 10만원씩, 27년 12월에 끝/);
  assert.match(await a.say("이번 달 공동통장에 얼마 보내?"), /109만 7,000원이에요. 아빠 54만 9,000원, 엄마 54만 9,000원/); assert.match(await a.say("할부 언제 끝나?"), /120만원 남음, 27년 12월에 끝/); assert.match(await a.say("보험 매달 5만원"), /며칠에 나가는지/);
  const g = await GROW(a.page); assert.deepEqual(Object.values(g.fix).map(x => [x.t, x.k, x.p, x.w]), [["넷플릭스", "m", "card", undefined], ["태아보험", "m", "reimburse", "mom"], ["에어컨", "i", "card", undefined]]); assert.equal(Object.keys(g.money || {}).length, 0);
  assert.match(await a.say("기저귀 3만원 샀어"), /가계부/); assert.equal(Object.keys((await GROW(a.page)).money).length, 1); assert.equal(a.sent.length, 0);
  await noti(a.page); await a.page.click("#keepBar button:text-is('보냈어요')"); assert.equal((await GROW(a.page)).sent.m202612.dad, 549000); await a.close();
});
await t("우리 집: 쓰던 정리표 백업에서 공동 항목만 가져와요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.growth": JSON.stringify({ hset: { full: 1 } }) } }), p = a.page; await p.click("#tabMoney"); await p.click("#houseSeg button:text-is('설정')");
  const it = o => JSON.stringify({ amt: 1, day: 1, owner: "joint", method: "bank", kind: "fixed", note: "", sample: false, ...o });
  const file = { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ fbapp_item_c_1: it({ name: "대출", amt: 850000, day: 25 }), fbapp_item_c_2: it({ name: "관리비", amt: 210000, day: 28, method: "card", kind: "variable" }), "fbapp_actual_2026-12_c_2": "233000", fbapp_item_c_3: it({ name: "지운 것" }), fbapp_del_c_3: "1", fbapp_item_c_4: it({ name: "내 것", owner: "me" }), fbapp_payday_me: "25" })) };
  for (const want of [/2개를 가져왔어요. 개인 항목 1개는/, /새로 가져올 공동 항목이 없어요/]) { const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("button:has-text('정리표 백업 불러오기')")]); await fc.setFiles(file); await p.waitForFunction(re => new RegExp(re).test(document.querySelector("#moneyView").innerText), want.source); }
  const g = await GROW(p); assert.deepEqual(g.fix.fc2, { t: "관리비", k: "v", a: 210000, d: 28, p: "card", v: { m202612: 233000 } }); assert.equal(g.hset.pDad, 25); assert.equal(Object.keys(g.fix).length, 2);
  await a.close();
});
if (EMU) await t("예약하기: 두 폰이 메모와 날짜를 같이 봐요", async () => {
  const fam = "demo-book"; await famPut(fam, { createdAt: 1796000000000, birthDate: "2026-12-15", logsV: 2, growth: { done: {} }, events: {}, vax: {} });
  const a = await open("2026-12-23T05:30", { fam }), b = await open("2026-12-23T05:30", { fam });
  const row = ".todos button.tx:has-text('BCG 접종')";
  await a.page.click(row); await a.page.fill("#sheet textarea", "서구보건소"); await a.page.fill("#sheet input[type=date]", "2027-01-06"); await a.page.click("#sheet button[type=submit]");
  await b.page.waitForFunction(() => /BCG 접종[\s\S]*1\/6/.test(document.querySelector("#todoList").innerText)); await b.page.click(row);
  assert.equal(await b.page.inputValue("#sheet textarea"), "서구보건소");
  await b.page.fill("#sheet textarea", "서구보건소 10시"); await b.page.click("#sheet button[type=submit]");
  await a.page.waitForSelector(".todos .memo[title='서구보건소 10시']");
  const d = await famGet(fam), id = d.events.bkm.bk_bcg1.e; assert.equal(d.events[id].m, "서구보건소 10시"); assert.equal(d.vax.bk_bcg1, "2026-12-23");
  await a.close(); await b.close();
});
const backup = o => ({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "yeongwoong-notes", version: 3, exportedAt: "2026-12-21T03:00:00.000Z", tips: [], categories: [], ...o })) });
await t("10. 백업: 기본은 없는 것만, 일기·가계부도 들어와요 (한 폰)", async () => {
  const ls = { "yw.care": JSON.stringify({ d20261221: { e1: { k: "feed", t: "09:00", ft: "formula", ml: 100 } } }), "yw.growth": JSON.stringify({ diary: { d20261221: { t: "고친 일기", at: 2 } } }) };
  const file = backup({ care: { d20261221: { e1: { k: "feed", t: "09:00", ft: "formula", ml: 60 }, e2: { k: "pee", t: "10:00" } } }, events: { ev1: { d: "2026-12-25", t: "10:00", title: "백업 일정", who: "all", g: "a0abcdef" } },
    growth: { diary: { d20261221: { t: "옛 일기", at: 1 }, d20261220: { t: "그제 일기", at: 1 } }, money: { xaaaa1: { d: "2026-12-20", a: 1000, c: "etc", t: "젖병" } }, meds: { maaaa: { nm: "유산균", ds: "1포" } }, sup: { b06: "y" } }, vax: {} });
  const a = await open("2026-12-22T14:30", { ls: { ...ls, "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true }) } }), p = a.page;
  await goSet(p, "공통"); await p.setInputFiles("#importIn", file); await p.waitForSelector("#impBox");
  assert.deepEqual(await a.stray(), []);
  assert.match(await p.innerText("#impBox"), /새로 들어올 것 6개, 지금과 다른 것 2개/); assert.equal((await a.recs()).length, 1);   // 누르기 전에는 그대로
  await p.click("#impBox button:has-text('6개 불러오기')"); await p.waitForFunction(() => document.querySelector("#sheet").hidden);
  const g = await p.evaluate(() => [JSON.parse(localStorage.getItem("yw.growth")), JSON.parse(localStorage.getItem("yw.events"))]);
  assert.equal((await a.recs()).find(e => e.k === "feed").ml, 100); assert.equal((await a.recs()).length, 2);
  assert.equal(g[0].diary.d20261221.t, "고친 일기"); assert.equal(g[0].diary.d20261220.t, "그제 일기"); assert.equal(g[0].money.xaaaa1.a, 1000); assert.ok(g[0].meds.maaaa); assert.equal(g[0].sup.b06, "y");
  assert.equal(g[1].events.ev1.gs, 1); assert.equal(g[1].events.ev1.g, undefined);
  await p.setInputFiles("#importIn", file); await p.waitForSelector("#impBox"); await p.click("#impBox label:has-text('덮어쓰기')"); assert.match(await p.innerText("#impBox"), /되돌릴 수 없으니/);
  await p.click("#impBox button:has-text('2개 불러오기')"); await p.waitForFunction(() => document.querySelector("#sheet").hidden); assert.equal((await a.recs()).find(e => e.k === "feed").ml, 60); await a.close();
});
await t("11. 생일이 40일 전이어도 첫만남이용권은 '기한 지남'이 아니에요 + 금액·빠른 질문", async () => {
  const a = await open("2026-12-22T14:30", { birth: "2026-11-12", ls: { "yw.growth": JSON.stringify({ supDone: { b06: "2026-12-20" }, sup: { b06: "y", r21: "y" } }) } }), p = a.page;
  await p.evaluate(() => { location.hash = "#tips"; }); await p.click("#stages button:has-text('전체 시기')"); await p.click(".sp-entry"); await p.waitForSelector(".sp-card");
  await p.click(".sp-tabs button:has-text('출산')"); const card = p.locator(".sp-card[data-id=b06]"); await card.locator("summary .nm").click();
  await card.locator(".sp-amt").fill("2000000"); assert.match(await card.innerText(), /= 200만원/); await card.locator(".sp-amtrow button").click();
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("yw.growth")).supAmt.b06), 200);
  await card.locator(".sp-ck").click(); assert.match(await card.innerText(), /아직 신청할 수 있어요 \(늦으면 일부 못 받을 수 있어요\)/); assert.doesNotMatch(await card.innerText(), /지남|마감/);
  assert.match(await p.innerText(".sp-card[data-id=b05]"), /기한 12\/11 지남/);
  await p.click(".sp-tabs button:has-text('빠른 질문')"); assert.equal(await p.locator(".sp-q [aria-pressed=true]").count(), 0);
  await p.click(".sp-q button:has-text('둘째')"); await p.click("#spBox button:has-text('골라 주기')");
  const sup = await p.evaluate(() => JSON.parse(localStorage.getItem("yw.growth")).sup); assert.equal(sup.m01, "y"); assert.equal(sup.b08, undefined); assert.equal(sup.r06, undefined); assert.equal(sup.b04, undefined);
  await a.close();
});
await t("11. '홈에 있음 · 빼기'는 거기서 넣은 할 일만, 되돌리기도 돼요 / 생일을 바꿔도 고친 할 일은 그대로", async () => {
  const x = "첫만남이용권·광주 출산축하금 신청 (출생신고 때 같이)", todo = { taaa: { x: x + " (1/13까지 하면 좋아요)", d: "2027-01-13", at: 1, m: "직접 적은 것" }, tbbb: { x: "부모급여는 내가 할게", d: "2027-02-12", at: 2, sp: "r21" }, tccc: { x: "아동수당 신청 (출생신고 때 같이) (2/12까지 하면 좋아요)", d: "2027-02-12", at: 3, sp: "r19", m: "메모" } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.events": JSON.stringify({ todo }) } }), p = a.page, td = () => p.evaluate(() => JSON.parse(localStorage.getItem("yw.events")).todo);
  await p.evaluate(() => { location.hash = "#tips"; }); await p.click(".sp-entry"); await p.click(".sp-tabs button:has-text('출산')");
  const card = p.locator(".sp-card[data-id=b06]"); await card.locator("summary .nm").click(); await card.locator(".sp-todo button").click();
  assert.equal(Object.values(await td()).filter(v => v.x.startsWith(x)).length, 2); assert.match(await card.innerText(), /홈에 있음/);
  await card.locator(".sp-todo button").click(); assert.equal((await td()).taaa.m, "직접 적은 것"); assert.match(await card.innerText(), /되돌리기/);
  await card.locator(".sp-todo button").click(); assert.match(await card.innerText(), /홈에 있음/);
  await p.click("#sheet .x"); await goSet(p, "공통"); await p.fill("#bdayIn", "2026-12-20"); await p.click(".blk:has(#bdayIn) button");
  await p.waitForFunction(() => /2\/17/.test(JSON.parse(localStorage.getItem("yw.events")).todo.tccc.x));
  const n2 = await td(); assert.equal(n2.tbbb.x, "부모급여는 내가 할게"); assert.equal(n2.tbbb.d, "2027-02-12"); assert.equal(n2.tccc.d, "2027-02-17"); assert.equal(n2.tccc.m, "메모"); await a.close();
});

await t("알림창: 밀린 일 건수와 구글 소식을 모으고, 화면 위에는 띠가 남지 않아요", async () => {
  const cal = newCal(), ls = { "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true }), "yw.events": JSON.stringify({ events: { e1: { d: "2026-12-30", t: "15:00", title: "소아과", who: "baby" }, hvaaaa1111: { d: "2026-12-24", t: "10:00", title: "안과", who: "baby", g: "a0", na: 1 } },
    todo: { t1: { x: "분유 주문", at: 1, d: "2026-12-26" }, t2: { x: "여권 사진", at: 2, d: "2026-12-27" }, t3: { x: "오늘 것", at: 3, d: "2026-12-28" }, t4: { x: "다 한 것", at: 4, d: "2026-12-20", done: true, dt: "2026-12-28" } } }) };
  const a = await open("2026-12-28T10:00", { ls, cal }), p = a.page, badge = () => p.evaluate(() => { const b = document.querySelector("#notiBtn b"); return b.hidden ? "" : b.textContent; });
  assert.equal(await badge(), "2"); await noti(p);   // 밀린 일 + 구글에 안 들어간 일정
  const late = await p.innerText("#lateBar"); assert.match(late, /밀린 일이 3건 있어요/); assert.match(late, /12\/24 안과[\s\S]*12\/26 분유 주문/); assert.doesNotMatch(late, /오늘 것|다 한 것/);
  await p.click("#gcalBar button"); await p.waitForFunction(() => /구글 캘린더에 2개 반영했어요/.test(document.querySelector("#notiLog").textContent));
  assert.equal(await p.innerText("#notiMsg"), ""); assert.ok(!/구글/.test(await p.innerText("#banner"))); assert.equal(await badge(), "1");
  await p.evaluate(() => history.back()); await p.waitForSelector("#notiSheet", { state: "hidden" }); await p.waitForSelector("#homeView:not([hidden])");   // 뒤로 가기는 알림창만 닫아요
  await noti(p); await p.click("#lateBar button"); await p.waitForSelector("#notiSheet", { state: "hidden" });
  await p.click("#todoListT li:has-text('분유 주문') input"); await p.click("#todoListT button:has-text('끝내기')"); await p.waitForFunction(() => /2건/.test(document.querySelector("#lateBar").textContent));
  await p.click("#todoListT li:has-text('여권 사진') input"); await p.click("#todoListT button:has-text('끝내기')"); await p.waitForFunction(() => /1건/.test(document.querySelector("#lateBar").textContent));
  await p.click("#todoListT li:has-text('안과') input"); await p.click("#todoListT button:has-text('끝내기')"); await p.waitForFunction(() => document.querySelector("#notiBtn b").hidden);
  await p.reload(); await p.waitForSelector("#botIn"); await noti(p); assert.match(await p.innerText("#notiLog"), /개 반영했어요/); assert.ok(await p.isVisible("#notiNone")); await a.close();
});
await t("일정을 저장해도 구글 로그인 창이 저절로 뜨지 않아요 (알림창 버튼으로 한 번에)", async () => {
  const cal = newCal(), a = await open("2026-12-23T10:00", { cal, ls: { "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true }) } }), p = a.page;
  await p.evaluate(() => { window.__gReq = 0; const f = google.accounts.oauth2.initTokenClient; google.accounts.oauth2.initTokenClient = o => { const c = f(o); return { requestAccessToken: x => { window.__gReq++; c.requestAccessToken(x); } }; }; });
  const n = () => p.evaluate(() => window.__gReq);
  await a.say("내일 3시 소아과 일정 박아줘"); await a.say("1월 8일 산부인과 캘박");
  await p.clock.runFor(1000);
  assert.equal(await n(), 0, "저장할 때 로그인 창이 떴어요");
  assert.equal(cal.live().length, 0); assert.match(await p.innerText("#gcalBar"), /아직 안 들어간 일정 2개/);
  await noti(p); await p.click("#gcalBar button"); await p.waitForFunction(() => document.querySelector("#gcalBar").hidden);
  assert.equal(await n(), 1); assert.equal(cal.live().length, 2); await notiX(p);
  await a.say("1월 9일 보건소 캘박"); await p.waitForFunction(() => document.querySelector("#gcalBar").hidden);
  assert.equal(await n(), 1, "로그인이 살아 있으면 창 없이 들어가요"); assert.equal(cal.live().length, 3);
  await a.close();
});
await t("캘박: 일정 넣기 말은 제미나이 없이 바로 넣어요", async () => {
  const a = await open("2026-12-23T10:00", { gemini: () => ({ reply: "제미나이 답", actions: [] }) });
  const evs = () => a.page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("yw.events") || "{}").events || {}).filter(e => e?.title).map(e => [e.d + (e.d2 ? "~" + e.d2 : ""), e.t, e.title, e.who].join("|")));
  let seen = 0;
  const yes = async (say, want) => { const r = await a.say(say), l = await evs(); assert.equal(l.length, ++seen, `${say} → ${r}`); assert.ok(l.includes(want), `${say} → ${l.join(" / ")}`); return r; };
  await yes("1월 5일 화요일 bcg 접종 캘박해줘", "2027-01-05||BCG 접종|baby");
  assert.match(await yes("내일 3시 소아과 일정 박아줘", "2026-12-24|15:00|소아과|baby"), /오후 3시/);
  await yes("캘박 1/8 오전 10시 반 산부인과", "2027-01-08|10:30|산부인과|mom");
  await yes("다음 주 화요일 어린이집 상담 달력에 적어줘", "2026-12-29||어린이집 상담|baby");
  await yes("이번 주 일요일 할머니 방문을 캘린더에 넣어줄래?", "2026-12-27||할머니 방문|all");
  await yes("1월 11일~15일 산후조리사 캘박 부탁해", "2027-01-11~2027-01-15||산후조리사|all");
  await yes("1월 22일 야간 진료 상담 캘박", "2027-01-22||야간 진료 상담|all");
  await yes("26일 소아과 예약했어 캘박해줘", "2026-12-26||소아과 예약|baby");
  await yes("1월 20일 50일 촬영 캘박", "2027-01-20||50일 촬영|all");
  assert.match(await yes("1월 6일 화요일 보건소 캘박", "2027-01-06||보건소|all"), /화요일이 아니라 수요일/);
  assert.match(await a.say("1월 5일 BCG 접종 캘박"), /이미 캘린더에 있어요/); assert.equal((await evs()).length, seen);
  // 날짜가 없으면 바로 물어봐요
  assert.match(await a.say("사진관 캘박해줘"), /언제로 넣을까요/); await a.tap("내일"); seen++; assert.ok((await evs()).includes("2026-12-24||사진관|all"));
  await a.say("미용실 캘박"); await a.say("1월 9일 오후 2시"); seen++; assert.ok((await evs()).includes("2027-01-09|14:00|미용실|all"), (await evs()).join(" / "));
  // 근무 말뿐이면 아빠 근무로
  assert.match(await a.say("1월 7일 연차 캘박"), /아빠 근무를 연차/); assert.equal((await evs()).length, seen); assert.equal(a.sent.length, 0);
  // 여러 날·묻는 말·지우기·앞말을 봐야 하는 말은 바로 넣지 않고 제미나이로
  const no = ["1월 5,8일 산후조리사 캘박", "1월 5일이랑 8일 마사지 캘박", "그거 캘박해줘", "1월 5일 bcg 캘박했어?", "1월 5일 마사지 캘박 취소해줘", "내일 3시~5시 마사지 캘박", "매주 화요일 마사지 캘박", "1월 5일까지 서류 제출 캘박", "2월 30일 마사지 캘박"];
  for (const x of no) { const n0 = a.sent.length; assert.match(await a.say(x), /제미나이 답/, x); assert.equal(a.sent.length, n0 + 1, x); }
  assert.equal((await evs()).length, seen); assert.match(a.sent.at(-1), /캘린더에 박제/); await a.close();
});

await t("위쪽 탭: 홈·일정·가계부·기록·꿀팁, 기록은 투약·병원·접종·검진·육아 일기, 뺀 기록은 홈의 오늘 기록에서 봐요", async () => {
  const care = { d20261222: { a: { k: "feed", t: "09:00", ml: 80, ft: "formula" }, b: { k: "pump", t: "10:00", ml: 90 }, c: { k: "sleep", t: "11:00", min: 60 }, d: { k: "poop", t: "12:00" } } };
  const diary = { d20261221: { t: "첫 목욕", at: 1 }, d20261120: { t: "배 속에서 발차기", at: 1 } };
  const a = await open("2026-12-22T14:30", { ls: { "yw.care": JSON.stringify(care), "yw.growth": JSON.stringify({ diary }) } }), p = a.page, cur = () => p.locator(".tabs [aria-current=page]").getAttribute("id"), sub = () => p.locator("#healthNav [aria-current=page]").evaluateAll(l => l[0]?.dataset.t || ""), panes = () => p.locator("#growView > .gpane:visible").evaluateAll(l => l.map(x => x.id));
  const go = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.clock.runFor(200); };
  assert.deepEqual(await p.locator(".tabs a").evaluateAll(l => l.map(x => x.id)), ["tabHome", "tabCal", "tabMoney", "tabGrow", "tabTips"]);
  // 체온은 말로만 적고, 열 안내는 투약 칸에 잰 값과 함께 나와요
  await a.say("체온 38.5 기록"); await p.click("#tabGrow"); await p.waitForSelector("#gHealth:visible"); assert.equal(await sub(), "med"); assert.match(await p.innerText("#hAlert"), /체온 38\.5°.*생후 3개월 전/s);
  assert.deepEqual(await p.locator("#healthNav a").evaluateAll(l => l.map(x => x.dataset.t)), ["med", "hosp", "vax", "diary"]); assert.equal(await p.locator("#healthNav .bd").count(), 1);
  // 홈의 오늘 기록을 누르면 말로 적은 것과 예전에 적은 것이 다 보이고, 고칠 수 있어요
  await p.click("#tabHome"); await p.click("#today .hrec"); await p.waitForSelector("#gRec:visible"); assert.equal(await cur(), "tabGrow"); assert.equal(await sub(), ""); assert.deepEqual(await panes(), ["gRec"]);
  const list = await p.innerText("#careList"); for (const x of [/분유 80ml/, /유축 90ml/, /잠 1시간/, /대변/, /38\.5/]) assert.match(list, x);
  assert.match(await p.innerText("#dTempCard"), /38\.5°C · 열/); 
  // 수유·소변·대변 요약 칸, 수유 알림, 달별 표, 대변 간격은 없어요. 목록과 저장된 기록은 그대로
  assert.equal(await p.locator("#gRec :is(#careSum, #careMonths, #alarmBar, #dPoopCard, .metric)").count(), 0); assert.doesNotMatch(await p.innerText("#gRec > .gcard:first-child"), /수유|소변|보통|알림|0번/);
  // 날짜를 눌러 지난 날로 바로 가요. 기록이 없는 날도 빈 화면이 아니고, 앞날은 고를 수 없어요
  await p.fill("#dayPick", "2026-12-16"); assert.match(await p.innerText("#dayLabel"), /12월 16일/); assert.match(await p.innerText("#careNote"), /이 날에는 기록이 없어요/); await p.click("#dayNext"); assert.match(await p.innerText("#dayLabel"), /12월 17일/);
  await p.fill("#dayPick", "2026-12-22"); assert.match(await p.innerText("#careList"), /분유 80ml/);
  // 체온 카드의 '달별로 보기'와 기록 탭의 달별 표에도 대변 칸이 없고, 그 아래 링크로 하루 기록에 돌아와요
  await go("#health/med"); assert.match(await p.innerText("#hMonths"), /최고 38\.5°/); assert.doesNotMatch(await p.innerText("#hMonths"), /대변|💩|수유|소변/); await p.click("#hMonCard > .more"); await p.waitForSelector("#gRec:visible");
  // 접종·검진 한 칸에 표, 날짜별, 백신별, 검진이 다 있어요
  await go("#health/vax"); assert.match(await p.innerText("#vxList"), /예방접종[\s\S]*검진/); await p.click("#vxByChk"); assert.match(await p.innerText("#vxList"), /영유아검진|1차/); await p.click("#vxByVac"); await p.click("#vxByDate"); assert.match(await p.innerText("#vxList"), /BCG/); await p.click("#vxByTbl");
  // 육아 일기: 지난 일기를 달별로 넘겨 봐요
  await p.click("#healthNav [data-t=diary]"); await p.waitForSelector("#gDiary:visible"); assert.match(await p.innerText("#diaMonths"), /21일[\s\S]*첫 목욕/); await p.click("#diaMonths [aria-label='이전 달']"); assert.match(await p.innerText("#diaMonths"), /11월[\s\S]*발차기/);
  await p.click("#diaMonths [data-day=d20261120]"); assert.equal(await p.inputValue("#diaryT"), "배 속에서 발차기"); await p.keyboard.press("Escape"); if (await p.isVisible("#scrim")) await p.click("#scrim", { position: { x: 10, y: 10 } });
  await p.click("#diaPrev"); assert.match(await p.innerText("#diaDay"), /첫 목욕/);
  // 옛 주소도 그대로 열려요
  for (const [h, w, box] of [["#grow", "med", "gHealth"], ["#health", "med", "gHealth"], ["#grow/health", "med", "gHealth"], ["#health/med", "med", "gHealth"], ["#health/hosp", "hosp", "gHealth"], ["#health/vax", "vax", "gVax"], ["#grow/vax", "vax", "gVax"], ["#health/chk", "vax", "gVax"], ["#health/diary", "diary", "gDiary"], ["#health/day", "", "gRec"]]) {
    await go(h); assert.equal(await sub(), w, h); assert.equal(await cur(), "tabGrow", h); assert.deepEqual(await panes(), [box], h);
  }
  // 왼쪽으로 밀면 탭 순서대로
  await p.click("#tabHome"); await p.waitForSelector("#homeView:visible"); const order = [await cur()];
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => { const el = document.querySelector(".logo"), f = (n, x) => el.dispatchEvent(new TouchEvent(n, { bubbles: true, cancelable: true, touches: n === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: 200 })] })); f("touchstart", 350); f("touchmove", 320); f("touchmove", 60); f("touchend", 60); });
    for (let k = 0; k < 4; k++) await p.clock.runFor(400);
    order.push(await cur());
  }
  assert.deepEqual(order, ["tabHome", "tabCal", "tabMoney", "tabGrow", "tabTips", "tabTips"]);
  await p.goto(URL0 + "?go=feed"); await p.waitForSelector("#careForm:visible"); assert.deepEqual(await panes(), ["gRec"]);
  assert.ok((await p.evaluate(() => localStorage.getItem("yw.care"))).includes('"sleep"')); { const d = (await p.evaluate(() => JSON.parse(localStorage.getItem("yw.care")))).d20261222; assert.deepEqual([d.a, d.b, d.c, d.d].map(e => e.k), ["feed", "pump", "sleep", "poop"]); } assert.deepEqual(a.errors || [], []); await a.close();
});
await t("예전에 맞춰 둔 수유 알림이 남아 있으면 기록 설정에서 지울 수 있고, 없으면 줄도 없어요", async () => {
  for (const [h, want] of [[1, 1], [-1, 0]]) {
    const now = "2026-12-22T14:30", at = new Date(now + ":00+09:00").getTime() + h * 36e5;
    const a = await open(now, { ls: { "yw.gcal": JSON.stringify({ calId: CAL_ID, noShift: true, noVax: true, feed: { g: "a066656564", at } }) }, cal: newCal() }), p = a.page, row = p.locator("#setRows .lgo", { hasText: "맞춰 둔 수유 알림 지우기" });
    await goSet(p, "기록"); assert.equal(await row.count(), want); assert.equal(await p.isVisible("#setRows"), !!want);
    if (want) { await p.clock.runFor(1000); await row.click(); await p.waitForSelector("#aiStatus:has-text('수유 알림을 지웠어요')"); assert.equal(await row.count(), 0); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("yw.gcal")).feed), null); }
    assert.deepEqual(a.errors || [], []); await a.close();
  }
});
await t("홈: 다가오는 일정은 할 일에 합쳐져서 접지 않고 모두 보이고, 아빠 근무는 오늘 할 일 맨 위에", async () => {
  const ev = n => ({ "yw.events": JSON.stringify({ events: Object.fromEntries(Array.from({ length: n }, (_, i) => ["e" + i, { d: `2026-12-${24 + i}`, t: "", title: "일정" + i, who: "all" }])) }) });
  const a = await open("2026-12-23T12:30", { ls: ev(7) }), p = a.page, n = () => p.locator("#todoList li", { hasText: "일정" }).count(); assert.equal(await p.locator("#today > *").count(), 1);
  assert.match(await p.innerText("#todoListT li:first-child"), /^오늘은 (주간|야간|비번|휴무), 내일은 (주간|야간|비번|휴무)$/); assert.match(await p.getAttribute("#todoListT li:first-child a", "aria-label"), /아빠 근무/); assert.ok(await p.evaluate(() => document.querySelector("#todoListT li").offsetHeight <= 44)); assert.equal(await p.locator("#todoListT li:first-child input").count(), 0);
  assert.equal(await n(), 7); assert.equal(await p.locator("#todoMore").count(), 0);
  await p.selectOption("#todoSort", "hand"); assert.equal(await n(), 7);
  // 정렬: 보이는 것은 작게, 누르는 자리는 넓게
  const so = await p.$eval("#todoSort", x => [x.previousElementSibling.textContent, x.previousElementSibling.offsetHeight, x.offsetHeight]); assert.deepEqual(so, ["직접", 26, 44]); await a.close();
});
await t("끝낸 할 일은 오늘 할 일 7일, 나중에 할 일 30일 뒤 지워지고 일정·접종 기록은 남아요", async () => {
  const T = (x, dt, o) => ({ x, at: 1, done: true, dt, ...o });
  const a = await open("2027-02-01T10:00", { ls: { "yw.events": JSON.stringify({ events: { evp: { d: "2027-01-20", t: "", title: "지난 일정", who: "all" }, evf: { d: "2027-02-20", t: "", title: "앞 일정", who: "all" } }, vax: { bcg1: "2027-01-20" }, todo: {
    a1: T("오늘 8일 전", "2027-01-24", { d: "2027-01-24" }), a2: T("오늘 7일 전", "2027-01-25", { d: "2027-01-25" }), b1: T("날짜 없음 31일 전", "2027-01-01"), b2: T("날짜 없음 20일 전", "2027-01-12"), c1: T("미리 끝낸 것", "2027-01-12", { d: "2027-01-20" }),
    d1: T("지난 일정", "2027-01-20", { d: "2027-01-20", e: "evp" }), e1: T("앞 일정", "2026-12-20", { d: "2027-02-20", e: "evf" }), f1: { x: "안 끝낸 옛 일", at: 1 } } }) } }), p = a.page;
  const s = await evLs(p).then(x => ({ t: Object.keys(x.todo).sort(), e: Object.keys(x.events).sort(), v: x.vax.bcg1 })); assert.deepEqual(s, { t: ["a2", "b2", "c1", "e1", "f1"], e: ["evf", "evp"], v: "2027-01-20" });
  assert.equal(await p.locator("#todoList li:not(.done)", { hasText: "앞 일정" }).count(), 0); await a.close();
});
await t("홈 맨 위 카드: 가장 가까운 대표 날 하나만 D-며칠, 지나면 다음 것", async () => {
  for (const [now, want, wed] of [["2026-12-25", "크리스마스 D-day"], ["2026-12-27", "새해 첫날 D-5"], ["2027-01-02", "설날 D-36"], ["2027-01-02", "결혼 2주년 D-9", "2025-01-11"], ["2027-02-08", "지한이 백일 D-44"], ["2027-03-24", "지한이 백일 D-day"], ["2027-03-25", "어린이날 D-41"], ["2027-05-06", "어버이날 D-2"], ["2027-09-14", "추석 D-1"], ["2027-09-16", "지한이 첫돌 D-90"], ["2028-12-15", "지한이 2번째 생일 D-day"]]) {
    const a = await open(now + "T10:00", {}), p = a.page; if (wed) { await p.click("#homeAnn"); await p.fill("#annWed", wed); await p.click("#sheet button[type=submit]"); }
    await p.waitForFunction(w => document.querySelector("#homeEv")?.textContent === w, want, { timeout: 5000 }).catch(async () => assert.equal(await p.innerText("#homeEv"), want, now)); await a.close();
  }
});
// 시험 그림은 그 자리에서 칠한 네모예요 (진짜 사진·날짜는 저장소에 넣지 않아요)
const testPic = (p, color) => p.evaluate(c => { const x = document.createElement("canvas"); x.width = 1200; x.height = 1600; const g = x.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 1200, 1600); return x.toDataURL("image/png").split(",")[1]; }, color).then(b => ({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(b, "base64") }));
const pickPic = async (p, btn, color) => { const f = await testPic(p, color), [c] = await Promise.all([p.waitForEvent("filechooser"), p.click(btn)]); await c.setFiles(f); await p.waitForSelector("#homePhotoSave"); await p.click("#homePhotoSave"); await p.waitForSelector("#homePhoto img"); };
await t("홈 맨 위 카드: 대표 사진을 넣고 바꾸고 지우고, 기념일은 며칠째인지, 말로 적은 기록은 있을 때만 한 줄", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, hero = () => p.innerText(".hero");
  assert.match(await hero(), /사진 넣기[\s\S]*지한이 8일[\s\S]*기념일 넣기/); assert.doesNotMatch(await hero(), /수유|소변|대변|기록/);
  await pickPic(p, "#homePhoto", "#336699"); const src = () => p.getAttribute("#homePhoto img", "src"), one = await src(); assert.match(one, /^data:image\/jpeg/); assert.ok(one.length <= 200000);
  assert.deepEqual(await p.evaluate(async () => { const i = document.querySelector("#homePhoto img"); await i.decode(); return [i.naturalWidth, i.naturalHeight]; }), [640, 640]);
  await p.click("#homeAnn"); await p.fill("#annMet", "2026-12-13"); await p.fill("#annWed", "2025-12-22"); await p.click("#sheet button[type=submit]"); await p.waitForFunction(() => /만난 지 10일\s*결혼 366일/.test(document.querySelector(".hero").innerText));
  await p.waitForTimeout(1000);   // 화면은 먼저 바뀌고 저장은 그 뒤에 끝나요. 느린 기계에서 저장 전에 새로 고치지 않게
  await p.reload(); await p.waitForSelector("#homePhoto img"); assert.equal(await src(), one); assert.match(await hero(), /결혼 366일/);
  await p.click("#homePhoto"); await pickPic(p, "#sheet button:text-is('다른 사진으로 바꾸기')", "#993333"); assert.notEqual(await src(), one);
  await p.click("#homePhoto"); await p.click("#sheet button:text-is('사진 지우기')"); assert.equal(await p.locator("#homePhoto img").count(), 1); await p.click("#sheet button:text-is('정말 지울게요')"); await p.waitForSelector("#homePhoto.nopic"); assert.match(await hero(), /결혼 366일/);
  await a.say("분유 80ml 기록해"); await p.click("#tabHome"); await p.waitForSelector(".hrec"); assert.match(await p.innerText(".hrec"), /수유 1번 80ml/); await p.click(".hrec"); await p.waitForSelector("#gRec:visible"); assert.deepEqual(a.errors || [], []); await a.close();
});
// 전시관 흉내: 3D 는 CI 에서 그리지 않고, 앱과 주고받는 말만 봐요. put(…) 은 책을 닫을 때처럼 바뀐 것을 앱에 보내요
const GAL = `<body><button id="out">돌아가기</button><label id="add"><span>사진 고르기</span><input id="pick" type="file"></label><dialog id="book"></dialog><script>
  window.got = []; addEventListener("message", e => got.push(e.data)); const say = (type, d) => parent.postMessage({ type: "gallery:" + type, ...d }, location.origin);
  document.querySelector("#out").onclick = () => { say("close"); say("close"); };
  window.put = async (order, added, removed, room) => say("change", { room, order, removed, added: await Promise.all(added.map(async ([id, c, tm]) => { const x = document.createElement("canvas"); x.width = 1600; x.height = 1200; const g = x.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 1600, 1200); return { id, t: tm, blob: await new Promise(k => x.toBlob(k, "image/jpeg")) }; })) });
  say("ready");</script>`;
const galOpen = async p => {
  if (!await p.isVisible("#homeGallery")) await p.click("#homePhoto"); await p.click("#homeGallery"); await p.locator("#cloudGalleryOut").waitFor({ state: "detached" });
  const f = await (await p.waitForSelector("#cloudGalleryFrame")).contentFrame(); await f.waitForFunction(() => got.some(d => d.photos));
  return { f, ids: () => f.evaluate(() => got.filter(d => d.photos).at(-1).photos.map(x => x.id)), put: (...a) => f.evaluate(a => put(...a), a), room: async r => { await f.evaluate(r => { got.length = 0; say("room", { room: r }); }, r); await f.waitForFunction(r => got.some(d => d.photos && d.room === r), r); }, said: t => f.locator("#appSay", { hasText: t }).waitFor() };
};
const galOut = async p => { await p.frameLocator("#cloudGalleryFrame").locator("#out").click(); await p.locator("#cloudGalleryFrame").waitFor({ state: "detached" }); };
// cam.heic 은 만들어 낸 네 색 그림이에요. 옆으로 누운 채 '돌려서 보라'는 표시가 있어서, 바로 세우면 왼쪽 위부터 파랑·빨강·노랑·초록이에요
await t("카메라의 HEIC 사진: 바로 선 JPEG 로 들어가고, 다른 사진을 고를 때는 푸는 코드를 안 받아요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, heic = join(ROOT, "scripts/fixtures/cam.heic"); let lib = 0; p.context().on("request", r => { if (/libheif|heic-worker/.test(r.url())) lib++; });
  await pickPic(p, "#homePhoto", "#336699"); assert.equal(lib, 0);
  const see = (sel, pts) => p.evaluate(async ([sel, pts]) => { const im = document.querySelector(sel); await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d"); g.drawImage(im, 0, 0); return [c.width, c.height, ...pts.map(([x, y]) => { const [r, gr, b] = g.getImageData(x * c.width, y * c.height, 1, 1).data; return r > 180 && gr > 150 ? "노랑" : r > 150 ? "빨강" : gr > 130 ? "초록" : b > 150 ? "파랑" : "?"; })]; }, [sel, pts]), four = [[.2, .2], [.8, .2], [.2, .8], [.8, .8]], up = [240, 320, "파랑", "빨강", "노랑", "초록"];
  await p.click("#homePhoto"); const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("text=다른 사진으로 바꾸기")]); await c.setFiles(heic); await p.waitForSelector("#homePhotoSave"); assert.deepEqual(await see(".hcrop img", four), up); assert.ok(lib > 0);
  await p.click("#homePhotoSave"); await p.waitForSelector("#homePhoto img");
  assert.deepEqual(await p.evaluate(async () => { const b = await (await fetch("scripts/fixtures/cam.heic")).blob(), f = await unHeic(new File([b], "20261230_1.heic", { type: "" })), j = new File(["x".repeat(99)], "a.jpg", { type: "image/jpeg" }); return [f.name, f.type, await unHeic(j) === j]; }), ["20261230_1.jpg", "image/jpeg", true]);
  await a.close();
});
await t("사진 도서관: 대표 사진 창에서 열고, 대표 사진을 넘기고, 돌아가기·뒤로 가기는 전시관만 닫아요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, frame = p.locator("#cloudGalleryFrame"); let stub = true, loads = 0;
  await p.route("**/gallery.html", r => { loads++; return stub ? r.fulfill({ contentType: "text/html", body: GAL }) : r.continue(); });
  await pickPic(p, "#homePhoto", "#336699"); await p.click("#homePhoto"); assert.equal(loads, 0);
  const sheetOn = async () => { await frame.waitFor({ state: "detached" }); await p.clock.runFor(1000); assert.equal(await p.innerText("#sheetTitle"), "대표 사진"); assert.equal(await p.isVisible("#sheet"), true); };
  const g = await galOpen(p), [d, d2] = await g.f.evaluate(() => got);
  assert.equal(d.type, "gallery:set"); assert.equal(d.saves, false); assert.equal(d.hero, await p.getAttribute("#homePhoto img", "src")); assert.deepEqual([d2.photos, d2.saves], [[], true]);
  await p.frameLocator("#cloudGalleryFrame").locator("#out").click(); await sheetOn();
  await galOpen(p); await p.goBack(); await sheetOn();
  // 진짜 전시관 파일: 3D 를 못 받아도 (시험은 바깥 주소를 막아요) 돌아올 수 있고, 앱이 건드리는 칸이 그대로 있어요
  stub = false; await p.click("#homeGallery"); const real = p.frameLocator("#cloudGalleryFrame"); await real.locator("#msg:has-text('열지 못했어요')").waitFor();
  for (const q of ["#pick", "#add span", "dialog#book", "#snd[aria-pressed]"]) assert.equal(await real.locator(q).count(), 1, q);
  await p.click("#cloudGalleryOut"); await sheetOn();
  assert.match(readFileSync(join(ROOT, "gallery.html"), "utf8"), /앱에서 더한 것 \(scripts\/gallery-patch\.mjs\)/, "새 gallery.html 로 바꿨으면 node scripts/gallery-patch.mjs 를 돌려 주세요");
  await p.goBack(); await p.waitForSelector("#sheet", { state: "hidden" }); assert.equal(await p.isVisible("#homeView"), true); await a.close();
});
await t("사진 도서관: 휴대폰에서는 전체 화면으로 열고, 나가면 풀고, 풀린 뒤에는 전시관을 눌러야 다시 켜요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page, on = () => p.evaluate(() => !!document.fullscreenElement), wait = v => p.waitForFunction(v => !!document.fullscreenElement === v, v);
  await (await p.context().newCDPSession(p)).send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await p.route("**/gallery.html", r => r.fulfill({ contentType: "text/html", body: GAL }));
  await pickPic(p, "#homePhoto", "#336699"); await p.click("#homePhoto"); assert.equal(await on(), false);
  await galOpen(p); await wait(true); const g = p.frameLocator("#cloudGalleryFrame");
  await p.evaluate(() => document.exitFullscreen()); await wait(false); assert.equal(await p.locator("#cloudGalleryFrame").count(), 1);
  await p.mouse.click(200, 500); await wait(true);
  await g.locator("#out").click(); await p.locator("#cloudGalleryFrame").waitFor({ state: "detached" }); await wait(false); await a.close();
});
await t("사진 도서관: 짧은 동영상은 줄여서 조각으로 저장하고, 다시 열어도 틀 수 있고, 빼면 되돌리거나 다음에 열 때 지워요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page; await p.clock.resume(); await p.route("**/gallery.html", r => r.fulfill({ contentType: "text/html", body: GAL })); await pickPic(p, "#homePhoto", "#336699");
  // clip.js: 3초짜리 만든 영상을 줄여요
  const made = await p.evaluate(async () => {
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "clip.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const g = c.getContext("2d"), r = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm;codecs=vp8" }), q = []; r.ondataavailable = e => q.push(e.data); r.start(200);
    for (let i = 0; i < 60; i++) { g.fillStyle = `hsl(${i * 6} 60% 50%)`; g.fillRect(0, 0, 1280, 720); await new Promise(ok => setTimeout(ok, 40)); } await new Promise(ok => { r.onstop = ok; r.stop(); });
    const f = new File(q, "a.webm", { type: "video/webm" }), o = await clipVideo(f), v = document.createElement("video"); v.src = URL.createObjectURL(o.blob); await new Promise(ok => { v.onloadeddata = ok; });
    const bad = await clipVideo(new File(["x".repeat(99)], "b.mp4", { type: "video/mp4" })).catch(e => e.message); return [isVideo(f), Math.max(v.videoWidth, v.videoHeight), o.d > 1, o.poster.type, o.cut, bad];
  }); assert.deepEqual(made, [true, 854, true, "image/jpeg", false, "open"]);
  const parts = () => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("yeongwoong-notes"); r.onsuccess = () => { const q = r.result.transaction("docs").objectStore("docs").getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.map(k => k.replace("tips/", "")).filter(x => x.startsWith("lib-v1")).sort()); }; }; }));
  let g = await galOpen(p); const put = () => g.f.evaluate(async () => { const b = new Uint8Array(1200000).map((_, i) => i * 7), c = document.createElement("canvas"); c.width = c.height = 50; say("change", { room: 0, order: ["v1"], removed: [], added: [{ id: "v1", t: 0, d: 9.5, video: new Blob([b], { type: "video/webm" }), blob: await new Promise(k => c.toBlob(k, "image/jpeg")) }] }); });
  const ask = () => g.f.evaluate(async () => { say("video", { id: "v1", room: 0 }); for (let i = 0; i < 100; i++) { const m = got.find(d => d.type === "gallery:video"); if (m) { const u = m.blob && new Uint8Array(await m.blob.arrayBuffer()); return u && [m.blob.type, u.length, u[999999] === (999999 * 7) % 256]; } await new Promise(k => setTimeout(k, 50)); } });
  await put(); await g.said("1장을 저장했어요"); assert.deepEqual(await parts(), ["lib-v1", "lib-v1~0", "lib-v1~1", "lib-v1~2"]); await galOut(p);
  g = await galOpen(p); assert.equal(await g.f.evaluate(() => got.find(d => d.photos).photos[0].v.d), 9.5); assert.deepEqual(await ask(), ["video/webm", 1200000, true]);
  await g.put([], [], ["v1"]); await g.said("1장을 뺐어요"); assert.deepEqual(await parts(), ["lib-v1~0", "lib-v1~1", "lib-v1~2"]); await g.f.click("#appSay button"); await g.said("되돌렸어요"); await galOut(p);
  g = await galOpen(p); assert.deepEqual(await ask(), ["video/webm", 1200000, true]); await g.put([], [], ["v1"]); await g.said("1장을 뺐어요"); await galOut(p);
  g = await galOpen(p); for (let i = 0; i < 50 && (await parts()).length; i++) await p.waitForTimeout(100); assert.deepEqual(await parts(), []); await a.close();
});
await t("사진 도서관: 책에 넣은 사진은 다시 열어도 있고, 빼면 지우고 되돌릴 수 있고, 방마다 50장까지예요", async () => {
  const a = await open("2026-12-22T14:30"), p = a.page; await p.route("**/gallery.html", r => r.fulfill({ contentType: "text/html", body: GAL })); 
  const tips = async () => { await p.evaluate(() => { location.hash = "#tips"; }); await p.waitForFunction(() => document.querySelectorAll("#list .tcard").length > 10); let n = -1; for (;;) { const c = await p.locator("#list .tcard").count(); if (c === n) break; n = c; await p.waitForTimeout(1500); } await p.click("#tabHome"); return n; }, before = await tips();   // 꿀팁 목록에는 안 섞여요
  await pickPic(p, "#homePhoto", "#336699"); let g = await galOpen(p); await g.put(["a", "b"], [["a", "#a33", 1766000000000], ["b", "#3a3"]], []); await g.said("2장을 저장했어요"); await galOut(p);
  g = await galOpen(p); assert.deepEqual(await g.ids(), ["a", "b"]); assert.match(await g.f.evaluate(() => got.at(-1).photos[0].src), /^data:image\/jpeg/);
  await g.put(["b", "a"], [], []); await g.said("차례를 저장했어요"); await g.put(["a"], [], ["b"]); await g.said("1장을 뺐어요"); await g.f.click("#appSay button"); await g.said("되돌렸어요"); assert.deepEqual(await g.ids(), ["b", "a"]);
  await g.put(["b"], [], ["a"]); await g.said("1장을 뺐어요"); await g.f.click("#appSay button"); await g.said("되돌렸어요"); assert.deepEqual(await g.f.evaluate(() => got.filter(d => d.photos).at(-1).photos.map(x => [x.id, x.t, x.at > 0])), [["b", 0, true], ["a", 1766000000000, true]]);   // 정렬에 쓰는 찍은 때와 넣은 때
  await g.put(["b"], [], ["a"]); await g.said("1장을 뺐어요"); await galOut(p); g = await galOpen(p); assert.deepEqual(await g.ids(), ["b"]);
  const more = Array.from({ length: 51 }, (_, i) => ["c" + i, "#333"]); await g.put(["b", ...more.map(x => x[0])], more, []); await g.said("50장까지 저장돼서 2장은"); await g.f.waitForFunction(() => got.at(-1).photos?.length === 50);
  // 책을 펴 둔 채 뒤로 가도 넣은 사진을 저장해요
  await g.f.evaluate(() => { const b = document.querySelector("#book"); b.showModal(); b.addEventListener("close", () => put(["b"], [], Array.from({ length: 49 }, (_, i) => "c" + i))); }); await p.goBack(); await p.locator("#cloudGalleryFrame").waitFor({ state: "detached" }); await p.waitForTimeout(500);
  assert.equal(await p.locator("iframe").count(), 0); g = await galOpen(p); assert.deepEqual(await g.ids(), ["b"]);
  // 고래의 방: 따로 저장되고, 들어간 방의 사진만 받아요. 다 걸릴 때까지 사진 고르기는 잠겨 있어요
  await g.room(1); assert.deepEqual(await g.ids(), []); await g.put(["w1", "w2"], [["w1", "#36a"], ["w2", "#6a3"]], [], 1); await g.said("2장을 저장했어요");
  await g.room(0); assert.deepEqual(await g.ids(), ["b"]); assert.equal(await g.f.locator("#pick").isDisabled(), true); await g.f.evaluate(() => say("hung", { room: 0 })); await g.f.waitForFunction(() => !document.querySelector("#pick").disabled);
  await g.room(1); await g.put(["w2", "w1"], [], [], 1); await g.said("차례를 저장했어요"); await g.put(["w1"], [], ["w2"], 1); await g.said("1장을 뺐어요"); await g.f.click("#appSay button"); await g.said("되돌렸어요"); assert.deepEqual(await g.ids(), ["w2", "w1"]);
  await galOut(p); g = await galOpen(p); assert.deepEqual(await g.ids(), ["b"]); await g.room(1); assert.deepEqual(await g.ids(), ["w2", "w1"]); await galOut(p);
  await p.goBack(); assert.equal(await tips(), before); await a.close();
});
await t("화면 테마: 설정 맨 위에서 고르고, 클레이는 홈이 바뀌고, 골라 둔 색은 안 지워져요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.color": "dark" } }), p = a.page, root = k => p.evaluate(k => document.documentElement.getAttribute(k), k);
  await a.say("분유 80"); await goSet(p, "공통");
  assert.equal(await p.locator("#setView h4").first().innerText(), "화면 테마"); assert.equal(await root("data-theme"), "dark");
  await p.click(".skin[data-v=clay]"); assert.deepEqual([await root("data-skin"), await root("data-theme")], ["clay", "light"]);
  assert.equal(await p.locator(".skin[data-v=sage]").isVisible(), false);
  await p.click("#tabHome"); await p.clock.runFor(1000); assert.match(await p.innerText(".hero"), /지한이 8일[\s\S]*수유 1번/); assert.equal(await p.locator("#todoListT .duty").count(), 1);
  await goSet(p, "공통"); await p.click('.skin[data-v=""]'); assert.deepEqual([await root("data-skin"), await root("data-theme")], [null, "dark"]);
  await p.click("#tabHome"); await p.waitForFunction(() => document.documentElement.dataset.skin !== "clay" && document.querySelector("#today .hero")); await a.close();
});
await t("명세 테마: 색이 정해져 있고, 홈이 바뀌고, 고른 색과 저장된 글은 그대로예요", async () => {
  const a = await open("2026-12-22T14:30", { ls: { "yw.color": "dark" } }), p = a.page, root = k => p.evaluate(k => document.documentElement.getAttribute(k), k);
  await a.say("오늘 할 일 추가 💊 약 · 분유 사기"); if (await p.isVisible("#sheet")) await p.keyboard.press("Escape");
  for (const s of ["board", "photo", "press"]) {
    await goSet(p, "공통"); await p.click(`.skin[data-v=${s}]`);
    assert.deepEqual([await root("data-skin"), await root("data-theme"), await root("data-flat")], [s, "light", ""]); assert.equal(await p.locator(".skin[data-v=sage]").isVisible(), false);
    await p.click("#tabHome"); await p.waitForSelector("#todoListT .duty");
    assert.match(await p.innerText("#homeView"), /약 · 분유 사기/);
    for (const v of ["#tabCal", "#tabMoney", "#tabGrow", "#tabTips"]) { await p.click(v); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s + v + " 옆으로 넘침"); }
  }
  await goSet(p, "공통"); await p.click('.skin[data-v=""]'); assert.deepEqual([await root("data-skin"), await root("data-theme"), await root("data-flat")], [null, "dark", null]);
  await p.click("#tabHome"); await p.waitForFunction(() => !document.documentElement.hasAttribute("data-flat") && document.querySelector("#today .hero")); assert.deepEqual(a.errors || [], []); await a.close();
});
await t("화이트 포토·종이 활판: 맨 위에는 이름과 설정만 있고, 비서는 아래 탭 바로 위에 있어요", async () => { for (const skin of ["photo", "press"]) {
  const a = await open("2026-12-22T14:30", { ls: { "yw.skin": skin } }), p = a.page, y = async q => (await p.locator(q).boundingBox()).y;
  assert.deepEqual(await Promise.all([".logo", "#setBtn", "#dday", "#findBtn"].map(q => p.locator(q).isVisible())), [true, true, false, false]);
  assert.ok(await y("#botForm") > await p.evaluate(() => innerHeight) / 2); assert.ok(await y("#botForm") < await y("#tabHome"));
  await a.say("오늘 할 일 추가 분유 사기"); assert.match(await p.innerText("#todoListT"), /분유 사기/); assert.ok(await y("#botMsgs") < await y("#botForm"));
  assert.equal(((await p.innerText("#homeView")) + (await p.innerText(".top"))).match(/지한이 \d+일/g).length, 1);
  await p.evaluate(() => document.activeElement?.blur()); await p.mouse.click(5, 300);
  for (const v of ["Home", "Cal", "Money", "Grow", "Tips"]) {   // 끝까지 내려도 마지막 내용이 비서 줄과 탭에 안 가려요
    await p.click(`#tab${v}`); await p.waitForFunction(() => { const b = document.querySelector("#botBox"); return !b.classList.contains("down") && !b.getAnimations().length; });   // 앞 탭에서 숨은 비서 줄이 다 올라온 뒤에 재요
    const [end, dock, tabs, inner] = await p.evaluate(() => { scrollTo(0, 1e6); const w = document.querySelector(".wrap"), r = q => document.querySelector(q).getBoundingClientRect(); return [w.getBoundingClientRect().bottom - parseFloat(getComputedStyle(w).paddingBottom), r("#botBox"), r(".tabs"), innerHeight]; });
    assert.ok(end <= dock.top, `${skin} ${v} 가려짐`); assert.ok(Math.abs(tabs.top - dock.bottom - 10) < 1 && Math.abs(tabs.bottom - inner) < 1, `${skin} ${v} 자리`);
  }
  await p.evaluate(() => document.documentElement.style.setProperty("--kb", "300px")); assert.ok(await p.evaluate(() => Math.abs(innerHeight - document.querySelector("#botBox").getBoundingClientRect().bottom - 310) < 1), "키보드 위로"); await p.evaluate(() => document.documentElement.style.removeProperty("--kb"));
  await goSet(p, "일정"); await p.click("#setRows .lgo:has-text('교대근무')"); await p.waitForSelector("#sheet:not([hidden])"); assert.match(await p.innerText("#sheetTitle"), /교대근무 설정/); await p.click("#sheet .x");
  assert.doesNotMatch(await p.innerText("#calView"), /예방접종도우미/);
  await goSet(p, "공통"); await p.waitForSelector("#setView h4"); assert.deepEqual(a.errors || [], []); await a.close();
} });
await t("모든 테마: 내리면 비서 입력창이 숨고 올리면 나와요. 휴대폰 아래 단추 줄 색(manifest)은 테마 바닥색이에요", async () => {
  const todo = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`ts${i}`, { x: `할 일 ${i}`, d: "2026-12-22", done: false, at: i }]));
  const a = await open("2026-12-22T14:30", { ls: { "yw.events": JSON.stringify({ events: {}, todo }) } }), p = a.page;
  const seen = () => p.waitForFunction(() => { const r = document.querySelector("#botForm").getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.bottom <= innerHeight && !!x?.closest("#botBox"); });
  const gone = () => p.waitForFunction(() => { const r = document.querySelector("#botBox").getBoundingClientRect(), tabs = document.querySelector(".tabs"), top = getComputedStyle(tabs).position === "fixed" ? tabs.getBoundingClientRect().top : innerHeight; return r.top >= top; });
  const by = y => p.evaluate(y => scrollBy(0, y), y), colors = await p.evaluate(() => [...new Set([...document.documentElement.innerHTML.matchAll(/data-color="(\w+)"/g)].map(m => m[1]))]); assert.ok(colors.length >= 9);
  for (const skin of ["", "kraft", "note", "grid", "memo", "clay", "board", "photo", "press"]) {
    for (const color of ["dark", ...colors, ""]) {
      const [href, bar] = await p.evaluate(([s, c]) => { localStorage.setItem("yw.skin", s); localStorage.setItem("yw.color", c); applySkin(); return new Promise(ok => requestAnimationFrame(() => { const cs = getComputedStyle(document.documentElement); ok([document.querySelector('link[rel="manifest"]').getAttribute("href"), cs.getPropertyValue("--bg").trim().toUpperCase()]); })); }, [skin, color]);
      const m = JSON.parse(readFileSync(join(ROOT, href), "utf8")); assert.deepEqual([m.theme_color, m.background_color], [bar, bar], `${skin} ${color}`);
      for (const [x, y] of [[m.start_url, "./"], [m.scope, "./"], [m.share_target.action, "./share-target"], [m.icons[0].src, "icon-192.png"], [m.shortcuts[0].url, "./#cal"]]) assert.equal(new URL(x, new URL(href, p.url())).pathname, new URL(y, p.url()).pathname);
    }
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(80); await seen();
    await by(300); await gone(); await by(-5); await p.waitForTimeout(50); await gone(); await by(-60); await seen();
    assert.deepEqual(await p.evaluate(() => { const b = document.querySelector("#botBox"), c = getComputedStyle(b), f = document.querySelector("#botForm").getBoundingClientRect(), r = b.getBoundingClientRect(); return [c.backgroundColor, c.borderTopWidth, r.width - f.width, r.height - f.height, f.left > 8]; }), ["rgba(0, 0, 0, 0)", "0px", 0, 0, true], `${skin} 입력창만 떠요`);
    await by(200); await gone();
    await p.evaluate(() => document.querySelector("#botIn").focus()); await seen(); await by(150); await p.waitForTimeout(300); await seen();   // 쓰는 중에는 안 숨어요
    await p.evaluate(() => { document.activeElement.blur(); document.dispatchEvent(new PointerEvent("pointerdown")); });
    await by(200); await gone(); await p.evaluate(() => { location.hash = "#cal"; }); await seen(); await p.evaluate(() => { location.hash = ""; }); await seen();
    for (const h of ["", "#cal", "#money", "#grow", "#tips"]) {   // 맨 끝: 숨어 있으면 여백이 작고, 짧은 화면이라 떠 있으면 마지막 내용을 안 가려요
      await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(60);
      for (let i = 0; i < 3; i++) { await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(80); }
      const [down, gap, room] = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), w = document.querySelector(".wrap"), end = r(".wrap").bottom - parseFloat(getComputedStyle(w).paddingBottom), t = getComputedStyle(document.querySelector(".tabs")).position === "fixed" ? r(".tabs").top : innerHeight; return [document.querySelector("#botBox").classList.contains("down"), t - end, r("#botBox").top - end]; });
      if (h === "") assert.ok(down, `${skin} 홈 끝에서 숨어요`); if (down) assert.ok(gap >= 20 && gap <= 90, `${skin} ${h} 여백 ${gap}`); else assert.ok(room >= 0, `${skin} ${h} 가려짐 ${room}`);
    }
    await p.evaluate(() => { location.hash = ""; }); await seen(); await p.evaluate(() => scrollTo(0, 1e6)); await gone(); await p.waitForTimeout(400); await gone(); await by(-60); await seen(); await by(300); await gone();   // 끝에서 깜빡이지 않아요
  }
  assert.deepEqual(a.errors || [], []); await a.close();
});
await t("꿀팁 탭: 아래 비서 입력창 하나로 꿀팁을 찾고, 기록과 우리 자료를 묻는 말은 비서가 받아요", async () => {
  const tip = { reply: "정리했어요.", tips: [{ title: "목욕 순서", category: "bath", summary: "짧게 씻겨요", sources: [{ name: "질병관리청", url: "https://www.kdca.go.kr" }] }] }, isTip = b => /육아 정보 정리 도우미/.test(b);
  const a = await open("2026-12-22T14:30", { gemini: b => isTip(b) ? tip : /젖병 소독/.test(b.split("앱에서 할 수 있는")[0]) ? { reply: "", tip: true } : { reply: "답이에요.", actions: [] } }), p = a.page;
  const send = async x => { await p.fill("#botIn", x); await p.click("#botBtn"); }, added = () => p.locator("#askOut .added button").count();
  await p.click("#tabTips"); await p.waitForFunction(() => document.querySelector("#botIn").placeholder === "무엇이 궁금해요?"); assert.equal(await p.locator("#askSec textarea, #askSec input").count(), 0);
  await p.click("#askChips button:text-is('신생아 목욕 방법')"); assert.equal(await p.inputValue("#botIn"), "신생아 목욕 방법"); await p.click("#botBtn");
  await p.waitForSelector("#askOut .added button"); assert.equal(await added(), 1); assert.match(await p.innerText("#askOut"), /신생아 목욕 방법[\s\S]*목욕 순서/); assert.equal(a.sent.length, 1); assert.equal(await p.locator("#botMsgs .qm").count(), 0);
  await send("젖병 소독"); await p.waitForFunction(() => /젖병 소독/.test(document.querySelector("#askOut .q")?.textContent) && document.querySelector("#askOut .added")); assert.equal(a.sent.length, 3); assert.equal(await p.locator("#botMsgs .qm").count(), 0);
  await a.say("분유 80"); assert.deepEqual((await a.recs()).map(r => [r.k, r.ml]), [["feed", 80]]); assert.equal(a.sent.length, 3);
  assert.match(await a.say("어제 수유 간격 어땠어?"), /답이에요/); assert.equal(isTip(a.sent[3]), false);
  await p.click("#tabHome"); await p.waitForFunction(() => document.querySelector("#botIn").placeholder === "말하거나 +로 추가해 보세요");
  assert.match(await a.say("신생아 목욕 방법"), /답이에요/); assert.equal(isTip(a.sent[4]), false); await a.close();
});
await t("일정 탭: 오늘 칸의 첫 줄도 옆 날짜와 같은 높이예요 (모든 테마)", async () => {
  for (const skin of ["", "memo", "clay", "board", "photo", "press"]) {
    const a = await open("2026-12-28T09:00", { ls: { "yw.skin": skin } }), p = a.page;
    await p.click("#tabCal"); await p.waitForSelector(".cal-m button.today .cc");
    const [t0, n0] = await p.evaluate(() => { const b = document.querySelector(".cal-m button.today"), y = x => x.querySelector(".cc").getBoundingClientRect().top - x.getBoundingClientRect().top; return [y(b), y(b.nextElementSibling)]; });
    assert.ok(Math.abs(t0 - n0) < 1, `${skin || "기본"}: ${t0} / ${n0}`);
    await a.close();
  }
});
await t("일정 탭: 출근(주간·야간)과 쉬는 날은 어느 테마에서나 다른 색이에요", async () => {
  for (const skin of ["", "memo", "clay", "board", "photo", "press"]) {
    const a = await open("2026-12-28T09:00", { ls: { "yw.skin": skin } }), p = a.page;
    await p.click("#tabCal"); await p.waitForSelector(".cal-m .cc.sh");
    const c = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll(".cal-m button:not(.out) .cc.sh")].map(e => [e.textContent, getComputedStyle(e).backgroundColor])));
    const [chip, num] = await p.$$eval(".cal-m button:not(.today) .cc.sh, .cal-m button:not(.today) .dn", x => [".sh", ".dn"].map(q => parseFloat(getComputedStyle(x.find(e => e.matches(q))).fontSize)));
    assert.ok(chip === 8 && chip < num, `${skin}: 근무 ${chip} / 날짜 ${num}`);
    assert.equal(c["비번"], c["휴무"], skin); assert.equal(c["주간"], c["야간"], skin); assert.notEqual(c["주간"], c["비번"], `${skin}: ${JSON.stringify(c)}`);
    await a.close();
  }
  const a = await open("2026-12-28T09:00"), cls = await a.page.click("#tabCal").then(() => a.page.click(".cal-m button.today")).then(() => a.page.click("#calShift .toggle")).then(() => a.page.$$eval("#calShift .shpick button", b => Object.fromEntries(b.map(x => [x.textContent, x.className]))));
  assert.deepEqual([cls["초)주간"], cls["지정근무"], cls["초)야간"], cls["연차"], cls["병가"], cls["휴가"]], ["sh-work", "sh-work", "sh-work", "sh-rest", "sh-rest", "sh-rest"]); await a.close();
});
await t("일정 탭: 근무 글자를 끄면 날짜 아래 밑줄로 출근과 쉬는 날을 나눠요", async () => {
  const a = await open("2026-12-28T09:00"), p = a.page;
  await p.click("#tabCal"); await p.waitForSelector(".cal-m .cc.sh"); assert.equal(await p.locator(".cal-m .ul").count(), 0);
  const words = await p.$$eval(".cal-m .cc.sh", x => x.map(e => e.classList.contains("sh-work")));
  await goSet(p, "일정"); await p.click("#setRows .lgo:has-text('교대근무')"); await p.uncheck("#shOn"); await p.click("#sheet button[type=submit]"); await p.waitForSelector("#setRows .lgo:has-text('밑줄로 보여요')"); await p.click("#tabCal"); await p.waitForSelector(".cal-m .dn.ul");
  assert.equal(await p.locator(".cal-m .cc.sh").count(), 0);
  assert.deepEqual(await p.$$eval(".cal-m .dn", x => x.map(e => e.classList.contains("sh-work"))), words);
  const line = c => p.$eval(`.cal-m .dn.${c}`, e => getComputedStyle(e, "::after").backgroundColor); assert.notEqual(await line("sh-work"), await line("sh-rest"));
  assert.match(await p.innerText("#calLegend"), /출근\s*쉬는 날/);
  await p.click(".cal-m button.today"); assert.match(await p.innerText("#calShift"), /아빠 근무\s*(주간|야간|비번|휴무)/);
  await a.close();
});
await t("일정 탭: 공휴일은 근무 아래 붉은 글씨로, 대체공휴일까지 보여요", async () => {
  const a = await open("2027-02-05T09:00"), p = a.page;
  await p.click("#tabCal"); await p.waitForSelector(".cal-m .cc.hol");
  assert.deepEqual(await p.$$eval(".cal-m button:not(.out) .cc.hol", x => x.map(e => [e.parentNode.querySelector(".dn").textContent, e.textContent, e.previousElementSibling.classList.contains("sh"), e.parentNode.querySelector(".dn").classList.contains("sun")])),
    [["6", "설 연휴", true, true], ["7", "설날", true, true], ["8", "설 연휴", true, true], ["9", "대체공휴일", true, true]]);
  await p.click(".cal-m button:not(.out):has(.dn:text-is('9'))"); assert.match(await p.innerText("#calShift"), /아빠 근무[\s\S]*공휴일\s*대체공휴일 \(설날\)/);
  // 2026년부터 2028년까지 달을 넘기며 대체공휴일을 모아 봐요
  await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelector("#calScrim").click());
  const subs = await p.evaluate(() => {
    const out = [], go = (id, n) => { while (n--) document.querySelector(id).click(); }; go("#calPrev", 13);
    for (let i = 0; i < 36; i++, go("#calNext", 1)) for (const e of document.querySelectorAll(".cal-m button:not(.out) .cc.hol")) if (e.textContent === "대체공휴일") out.push(document.querySelector("#calLabel").textContent.replace(/\D+/g, ".") + e.parentNode.querySelector(".dn").textContent);
    return out.join(" ");
  });
  assert.equal(subs, "2026.3.2 2026.5.25 2026.8.17 2026.10.5 2027.2.9 2027.5.3 2027.7.19 2027.8.16 2027.10.4 2027.10.11 2027.12.27 2028.10.5");
  await a.close();
  await Promise.all(["", "memo", "clay", "board", "photo", "press"].map(async skin => {
    const b = await open("2027-05-13T09:00", { ls: { "yw.skin": skin } }); await b.page.click("#tabCal");
    for (const width of [320, 390]) {
      await b.page.setViewportSize({ width, height: 844 });
      assert.ok(await b.page.$$eval(".cal-m .cc.hol", x => x.length > 2 && x.every(e => e.scrollWidth <= e.clientWidth)), `${skin || "기본"} ${width}`);
    }
    assert.deepEqual(b.errors, []); await b.close();
  }));
});
await t("일정 탭: 달력 칸에 일정 이름 5글자가 들어가요 (휴대폰 폭·테마마다)", async () => {
  await Promise.all(["", "memo", "clay", "board", "photo", "press"].map(async skin => {
    const a = await open("2026-12-28T09:00", { ls: { "yw.skin": skin, "yw.events": JSON.stringify({ events: { ev1: { d: "2026-12-28", t: "", title: "자동차보험", who: "all" }, ev2: { d: "2026-12-29", t: "", title: "자동차보험", who: "all" } } }) } }), p = a.page;
    await p.click("#tabCal"); await p.waitForSelector(".cal-m .cc:not(.sh)");
    for (const width of [320, 360, 390, 411, 768]) {
      await p.setViewportSize({ width, height: 844 });
      const r = await p.$$eval(".cal-m .cc:not(.sh)", x => x.filter(e => e.textContent === "자동차보험").map(e => { const c = getComputedStyle(e); return [parseFloat(c.fontSize), parseFloat(c.letterSpacing) || 0, e.clientWidth - parseFloat(c.paddingLeft) * 2]; }));
      assert.equal(r.length, 2); const em = skin && skin !== "memo" ? 0.87 : 1;   // 한 글자 폭: 프리텐다드 / 다른 글꼴
      for (const [z, ls, w] of r) assert.ok(z > 6 && 5 * (z * em + ls) <= w + 0.5, `${skin || "기본"} ${width}: 글씨 ${z}, 칸 ${w}`);
    }
    await a.close();
  }));
});
await t("종이 활판: 어느 탭에서나 글씨체가 하나예요", async () => {
  const a = await open("2026-12-28T09:00", { ls: { "yw.skin": "press" } }), p = a.page;
  assert.equal(await p.locator('link[href*="fonts.googleapis.com"][href*="Hahmlet"]').count(), 0);
  for (const tab of ["", "#cal", "#money", "#health/day", "#tips", "#set"]) {
    await p.evaluate(h => { location.hash = h; }, tab); await p.waitForTimeout(150);
    const f = await p.evaluate(() => { const o = {}, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.data.trim() && e.checkVisibility()) o[getComputedStyle(e).fontFamily] ||= e.className + ": " + w.currentNode.data.trim().slice(0, 20); } return o; });
    assert.equal(Object.keys(f).length, 1, `${tab || "홈"}: ${JSON.stringify(f)}`); assert.match(Object.keys(f)[0], /^"Pretendard/);
  }
  await a.close();
});
await t("종이 활판: 사진 옆 날짜들은 이름은 왼쪽, 값은 오른쪽 끝에 맞고 줄 간격이 같아요", async () => {
  for (const width of [320, 390]) {
    const a = await open("2026-12-30T09:00", { ls: { "yw.skin": "press" } }), p = a.page; await p.setViewportSize({ width, height: 844 });
    await p.click("#homeAnn"); await p.fill("#annMet", "2023-12-13"); await p.fill("#annWed", "2025-12-22"); await p.click("#sheet button[type=submit]"); await p.waitForSelector(".hann .nv");
    // 저장이 끝나면 카드를 새로 그려요. 찾는 것과 재는 것을 한 번에 해서 그 사이에 바뀐 옛 칸을 재지 않게
    const rows = await p.evaluate(() => [...document.querySelectorAll(".hann > span, .hev")].map(e => { const l = e.firstElementChild.getBoundingClientRect(), v = e.querySelector(".nv").getBoundingClientRect(); return [l.left, v.right, v.top + v.height / 2, v.left - l.right].map(Math.round); }));
    assert.equal(rows.length, 3); assert.equal(new Set(rows.map(r => r[0])).size, 1); assert.equal(new Set(rows.map(r => r[1])).size, 1, JSON.stringify(rows));
    assert.ok(Math.abs((rows[2][2] - rows[1][2]) - (rows[1][2] - rows[0][2])) <= 1, JSON.stringify(rows)); assert.ok(rows.every(r => r[3] >= 4), JSON.stringify(rows));
    await a.close();
  }
});
if (EMU) {
  const base = { createdAt: 1796000000000, birthDate: "2026-12-15", logsV: 2, growth: { done: {} }, events: { gcal: { calId: CAL_ID, noShift: true, noVax: true } }, vax: {} };
  const two = async (fam, o = {}) => { const a = await open("2026-12-22T14:30", { fam, ...o }), b = await open("2026-12-22T14:30", { fam, ...o }); return [a, b]; };
  const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error("안 됨: " + what); };
  await t("두 폰: 같은 날 일기를 차례로 저장하면 두 글이 모두 남아요", async () => {
    await famPut("t-diary", base); const [a, b] = await two("t-diary");
    for (const x of [a, b]) { await x.page.click("#tabGrow"); await x.page.click("#healthNav [data-t=diary]"); await x.page.click("button.diary"); }
    await a.page.fill("#diaryT", "아빠: 처음 웃었다"); await b.page.fill("#diaryT", "엄마: 밤에 잘 잤다");
    await a.page.click(".diaryform button[type=submit]"); await a.page.waitForFunction(() => document.querySelector("#sheet").hidden);
    await b.page.click(".diaryform button[type=submit]"); await b.page.waitForSelector("#diaryBoth .warnbox");
    assert.match(await b.page.innerText("#diaryBoth"), /그 사이 가족이 일기를 고쳤어요[\s\S]*처음 웃었다[\s\S]*잘 잤다/);
    assert.equal((await famGet("t-diary")).growth.diary.d20261222.t, "아빠: 처음 웃었다");
    await b.page.click("#diaryBoth button:has-text('합치기')"); await b.page.waitForFunction(() => document.querySelector("#sheet").hidden);
    assert.equal((await famGet("t-diary")).growth.diary.d20261222.t, "아빠: 처음 웃었다\n\n엄마: 밤에 잘 잤다"); await a.close(); await b.close();
  });
  await t("두 폰: 구글에서 지운 일정이 둘 다 보이고, 한 폰에서 되돌리면 앱·구글 모두 살아나요", async () => {
    const cal = newCal(); await famPut("t-cal", { ...base, events: { ...base.events, e1: { d: "2026-12-25", t: "15:00", title: "소아과", who: "baby", m: "수첩" } } });
    const [a, b] = await two("t-cal", { cal });
    await noti(a.page); await a.page.click("#gcalBar button"); await until(async () => { const e = (await famGet("t-cal")).events.e1; return e.g && !e.gs; }, "구글에 넣기"); await notiX(a.page); await goSet(a.page, "일정"); await a.page.waitForSelector("#gcalPull:has-text('에 확인')");
    cal.del(cal.live()[0].id); await goSet(a.page, "일정"); await a.page.click("#gcalPull button");
    for (const x of [a, b]) { await noti(x.page); await x.page.waitForSelector("#trashBar:not([hidden])"); assert.match(await x.page.innerText("#trashBar"), /구글에서 지운 일정 1개/); }
    await noti(b.page); await b.page.click("#trashBar button:has-text('되돌리기')"); await b.page.click(".trashbox button:has-text('되돌리기')");
    const mine = async () => Object.entries((await famGet("t-cal")).events).filter(([, e]) => e?.title);
    // 되돌리기도 구글 창을 저절로 열지 않아요: 앱에 먼저 살아나고, 알림창 '구글에 넣기'로 구글에도.
    await until(async () => { const l = await mine(); return l.length === 1 && l[0][1].gs === 1; }, "되돌리기 (앱)");
    if (await b.page.isVisible("#sheet .x")) await b.page.click("#sheet .x");
    await noti(b.page); await b.page.waitForSelector("#gcalBar:not([hidden])"); await noti(b.page); await b.page.click("#gcalBar button");
    await until(async () => { const l = await mine(); return l.length === 1 && l[0][1].g && !l[0][1].gs; }, "되돌리기 (구글)");
    assert.equal((await mine())[0][1].m, "수첩"); assert.equal(cal.live().length, 1); assert.equal(Object.keys((await famGet("t-cal")).events.trash || {}).length, 0);
    await notiX(a.page); await a.page.click("#gcalPull button"); await a.page.clock.runFor(1500); assert.equal((await mine()).length, 1); await a.close(); await b.close();
  });
  await t("두 폰: 어제 백업을 불러와도 오늘 고친 기록이 그대로예요", async () => {
    await famPut("t-imp", { ...base, growth: { diary: { d20261221: { t: "고친 일기", at: 2 } } }, events: { ...base.events, e1: { d: "2026-12-26", title: "고친 일정", who: "all", g: "a06531" } } });
    const a = await open("2026-12-22T14:30", { fam: "t-imp" }), p = a.page; await a.say("분유 80"); await goSet(p, "공통"); await p.waitForSelector("#famCode");
    await p.setInputFiles("#importIn", backup({ care: { d20261221: { e1: { k: "pee", t: "10:00" } } }, growth: { diary: { d20261221: { t: "옛 일기", at: 1 } } }, events: { e1: { d: "2026-12-25", title: "옛 일정", who: "all", g: "a06531" }, e2: { d: "2026-12-27", title: "새 일정", who: "all", g: "a06532" } }, vax: {} }));
    await p.waitForSelector("#impBox"); assert.match(await p.innerText("#impBox"), /새로 들어올 것 2개, 지금과 다른 것 2개/);
    await p.click("#impBox button:has-text('2개 불러오기')"); await p.waitForFunction(() => document.querySelector("#sheet").hidden);
    const d = await famGet("t-imp"); assert.equal(d.growth.diary.d20261221.t, "고친 일기"); assert.equal(d.events.e1.title, "고친 일정"); assert.equal(d.events.e2.title, "새 일정"); assert.equal(d.events.e2.gs, 1); assert.equal(d.events.e2.g, undefined); await a.close();
  });
  await t("두 폰: 다른 폰이 저장해도 쓰던 금액과 빠른 질문 답이 남아요", async () => {
    await famPut("t-sup", { ...base, growth: { sup: { b06: "y" }, supDone: { b06: "2026-12-20" } } }); const [a, b] = await two("t-sup"), p = a.page;
    await p.waitForFunction(() => !document.querySelector("#homeView").hidden); await p.evaluate(() => { location.hash = "#tips"; }); await p.click(".sp-entry");
    await p.click(".sp-tabs button:has-text('빠른 질문')"); await p.click(".sp-q button:has-text('둘째')"); await p.click(".sp-tabs button:has-text('출산')");
    await p.click(".sp-card[data-id=b06] summary .nm"); await p.fill(".sp-card[data-id=b06] .sp-amt", "20");
    await b.page.click("#tabMoney"); await b.say("기저귀 3만원 샀어"); await b.page.click("#mForm [data-c=baby]"); await b.page.click("#mForm button[type=submit]"); await until(async () => Object.keys((await famGet("t-sup")).growth.money || {}).length === 1, "가계부 저장"); await new Promise(r => setTimeout(r, 500));
    assert.equal(await p.inputValue(".sp-card[data-id=b06] .sp-amt"), "20"); assert.equal(await p.evaluate(() => document.activeElement.dataset.amt), "b06");
    await p.click(".sp-tabs button:has-text('빠른 질문')"); assert.equal(await p.locator(".sp-q [aria-pressed=true]").innerText(), "둘째"); await a.close(); await b.close();
  });
  await t("두 폰: 대표 사진과 기념일이 같이 보이고, 꿀팁 목록과 가족 문서에는 안 들어가요", async () => {
    await famPut("t-home", base); const [a, b] = await two("t-home"); for (const x of [a, b]) await x.page.waitForSelector("#homePhoto");
    await pickPic(a.page, "#homePhoto", "#336699"); await b.page.waitForSelector("#homePhoto img"); assert.equal(await b.page.getAttribute("#homePhoto img", "src"), await a.page.getAttribute("#homePhoto img", "src"));
    await b.page.click("#homeAnn"); await b.page.fill("#annWed", "2025-12-22"); await b.page.click("#sheet button[type=submit]"); await a.page.waitForFunction(() => /결혼 366일/.test(document.querySelector(".hero").textContent)); assert.equal(await a.page.locator("#homePhoto img").count(), 1);
    assert.equal(JSON.stringify(await famGet("t-home")).includes("data:image"), false);
    await a.page.click("#homePhoto"); await a.page.click("#sheet button:text-is('사진 지우기')"); await a.page.click("#sheet button:text-is('정말 지울게요')"); await b.page.waitForSelector("#homePhoto.nopic"); assert.match(await b.page.innerText(".hero"), /결혼 366일/); await a.close(); await b.close();
  });
  await t("두 폰: 사진 도서관에 넣은 사진은 같이 보이고, 그새 다른 폰이 넣은 사진은 안 지워지고, 인터넷이 없으면 저장 못 했다고 말해요", async () => {
    await famPut("t-lib", base); const [a, b] = await two("t-lib"); for (const x of [a, b]) { await x.page.route("**/gallery.html", r => r.fulfill({ contentType: "text/html", body: GAL })); await x.page.waitForSelector("#homePhoto"); }
    await pickPic(a.page, "#homePhoto", "#336699"); await b.page.waitForSelector("#homePhoto img");
    let g = await galOpen(a.page), h = await galOpen(b.page); await g.put(["a1"], [["a1", "#a33"]], []); await g.said("1장을 저장했어요");
    await h.put(["b1"], [["b1", "#33a"]], []); await h.said("1장을 저장했어요"); await galOut(a.page); g = await galOpen(a.page); assert.deepEqual(await g.ids(), ["b1", "a1"]);
    await g.put(["a1"], [], ["b1"]); await g.said("1장을 뺐어요"); await galOut(b.page); h = await galOpen(b.page); assert.deepEqual(await h.ids(), ["a1"]);
    const doc = Object.keys((await famGet("t-lib")).growth || {}); assert.equal(doc.includes("lib"), false);
    await b.page.evaluate(() => firebase.firestore().disableNetwork()); await h.put(["a1", "b2"], [["b2", "#777"]], []); await h.said("저장하지 못했어요"); await b.page.evaluate(() => firebase.firestore().enableNetwork());
    await h.f.click("#appSay button"); await h.said("1장을 저장했어요"); await galOut(a.page); g = await galOpen(a.page); assert.deepEqual(await g.ids(), ["a1", "b2"]);
    // 고래의 방도 두 폰에 같이. 열 장씩 나눠 받아도 빠지거나 섞이지 않아요
    const wh = Array.from({ length: 23 }, (_, i) => "w" + String(i).padStart(2, "0")); await g.room(1); await g.put(wh, wh.map(x => [x, "#258"]), [], 1); await g.said("23장을 저장했어요"); await h.room(1); assert.deepEqual(await h.ids(), wh); await galOut(a.page); g = await galOpen(a.page); assert.deepEqual(await g.ids(), ["a1", "b2"]); await b.close();
    // 짧은 동영상: 저장소에서 조각을 모아 와요. 빼고 나서 다음에 열 때 조각도 지워져요
    const kept = await g.ids(), clip = () => g.f.evaluate(async () => { got.length = 0; say("video", { id: "v1", room: 0 }); for (let i = 0; i < 200; i++) { const m = got.find(d => d.type === "gallery:video"); if (m) return m.blob && [m.blob.type, m.blob.size]; await new Promise(k => setTimeout(k, 50)); } });
    await g.f.evaluate(async kept => { const c = document.createElement("canvas"); c.width = c.height = 50; say("change", { room: 0, order: [...kept, "v1"], removed: [], added: [{ id: "v1", t: 0, d: 9.5, video: new Blob([new Uint8Array(1200000)], { type: "video/webm" }), blob: await new Promise(k => c.toBlob(k, "image/jpeg")) }] }); }, kept); await g.said("1장을 저장했어요");
    await galOut(a.page); g = await galOpen(a.page); assert.deepEqual(await g.ids(), [...kept, "v1"]); assert.deepEqual(await clip(), ["video/webm", 1200000]);
    await g.put(kept, [], ["v1"]); await g.said("1장을 뺐어요"); await galOut(a.page); g = await galOpen(a.page); await a.page.waitForFunction(() => (localStorage.getItem("yw.libTrash") || "{}") === "{}");
    // 백업 파일에도 들어가요
    await galOut(a.page); await a.page.goBack(); await a.page.waitForSelector("#sheet", { state: "hidden" }); await goSet(a.page, "공통"); const [dl] = await Promise.all([a.page.waitForEvent("download"), a.page.click("button:text-is('백업 파일 저장')")]);
    assert.deepEqual(JSON.parse(readFileSync(await dl.path(), "utf8")).tips.map(x => x.id).filter(x => x.startsWith("lib-")).sort(), ["lib-a1", "lib-b2", ...wh.map(x => "lib-" + x)]); await a.close();
  });
  await t("두 폰: 각자 보냈다고 누르면 둘 다 남아요", async () => {
    await famPut("t-house", { ...base, growth: { fix: { faa1: { t: "통신비", k: "m", a: 100000, d: 10, p: "card" } }, hset: { full: 1, bud: 900000 } } }); const [a, b] = await two("t-house");
    for (const [x, w] of [[a, "dad"], [b, "mom"]]) { await x.page.waitForFunction(() => !document.querySelector("#homeView").hidden); await x.page.evaluate(() => { location.hash = "#money"; }); await x.page.waitForSelector(".hpay"); await x.page.waitForFunction(() => /500,000원/.test(document.querySelector(".hpay").innerText)); await x.page.click(`.hpay [data-w=${w}]`); }
    await until(async () => Object.keys((await famGet("t-house")).growth.sent?.m202612 || {}).length === 2, "보냄 저장");
    await a.page.waitForFunction(() => document.querySelectorAll(".hpay .hck.on").length === 2); await a.close(); await b.close();
  });
  await t("두 폰: 가계부를 비우면 백업과 함께 두 폰에 똑같이 적용되고, 다른 폰에서 되돌려요", async () => {
    await famPut("t-lbk", { ...base, growth: { fix: { faa1: { t: "통신비", k: "m", a: 100000, d: 10, p: "card" } } } }); const [a, b] = await two("t-lbk");
    for (const x of [a, b]) { await x.page.waitForFunction(() => !document.querySelector("#homeView").hidden); await goSet(x.page, "가계부"); await x.page.waitForSelector("#setRows .lgo:has-text('백업하고')"); }
    await a.page.click("#setRows .lgo:has-text('백업하고 비우기')"); await a.page.click("button:text-is('1건 백업하고 비우기')"); await a.page.waitForSelector("text=1건을 백업해 두고 비웠어요"); let g = (await famGet("t-lbk")).growth; assert.deepEqual([Object.keys(g.fix || {}).length, Object.keys(g.lbk).length], [0, 1]);
    await b.page.click(".lbak"); await b.page.click("#ledMove button:text-is('되돌리기')"); await until(async () => (await famGet("t-lbk")).growth.fix?.faa1?.a === 100000, "되돌리기"); g = (await famGet("t-lbk")).growth; assert.deepEqual(JSON.parse(Object.values(g.lbk)[0]).k, ["fix.faa1"]);
    // 잘못 되돌렸으면 다른 폰에서도 다시 비울 수 있어요
    await a.page.click("button:text-is('닫기')"); await a.page.click(".lbak:has-text('되돌림')"); await a.page.click("button:text-is('1건 백업하고 비우기')"); await until(async () => !(await famGet("t-lbk")).growth.fix?.faa1, "다시 비우기"); await b.page.waitForSelector(".lbak:not(:has-text('되돌림'))"); await a.close(); await b.close();
  });
  await t("두 폰: 한 폰에서 1년치 내역을 넣으면 다른 폰에도 보여요", async () => {
    await famPut("t-led", base); const [a, b] = await two("t-led"), tx = Array.from({ length: 1200 }, (_, i) => ["teee" + String(i).padStart(4, "0"), `2026-${String(i % 12 + 1).padStart(2, "0")}-${String(i % 20 + 1).padStart(2, "0")}`, "가게" + i % 40, "live", "장보기", 1000, "공동 카드", "지어낸 메모"]);
    for (const x of [a, b]) { await x.page.waitForFunction(() => !document.querySelector("#homeView").hidden); await x.page.evaluate(() => { location.hash = "#money"; }); }
    await putLed(a.page, ledFile(tx)); await a.page.waitForSelector("#ledToast:has-text('새 내역 1,200건')");
    await b.page.waitForFunction(() => [...document.querySelectorAll("[data-go]:not([data-go=in]) b")].reduce((n, b) => n + +b.textContent.replace(/[^\d-]/g, ""), 0) === 100000); assert.equal(Object.keys((await famGet("t-led")).growth.led).length, 12); await a.close(); await b.close();
  });
  // ---- 가계부·일기를 달마다 나눠 담기 (books/{달})
  const bookGet = async (p, m) => { const r = await fetch(`${famUrl(p)}/books/${m}`, { headers: OWN }); return r.status === 404 ? null : dec({ mapValue: { fields: (await r.json()).fields || {} } }); };
  // 옛 앱이 하듯 가족 문서의 한 자리만 써요
  const oldApp = async (p, path, v) => { const o = {}; let x = o; const ks = path.split("."); for (const k of ks.slice(0, -1)) x = x[k] = {}; x[ks.at(-1)] = v; assert.equal((await fetch(`${famUrl(p)}?updateMask.fieldPaths=${path}`, { method: "PATCH", headers: OWN, body: JSON.stringify({ fields: enc(o).mapValue.fields }) })).status, 200); };
  const jan = (fam, o = {}) => open("2027-01-10T14:30", { fam, inside: true, ...o }), ready = p => p.waitForFunction(() => booksReady && booksOn && famGrowthSeen), row = (id, d, t, a, c = "live") => [id, d, t, c, "장보기", a, "토스", ""];
  const old = { diary: { d20261230: { t: "12월 일기", at: 1 } }, led: { m202612: JSON.stringify([row("tdec1", "2026-12-20", "십이월가게", 5000)]) }, lad: { adec1: { d: "2026-12-21", t: "십이월손", c: "live", a: 700 } }, money: { xdec1: { d: "2026-12-22", a: 300, c: "etc", t: "십이월기저귀" } } };
  const names = p => p.evaluate(() => ledAll().map(x => x.t).sort());
  await t("달 문서: 1월 것은 달 문서에, 12월 것은 그 자리에 두고, 화면·백업에는 함께 나와요", async () => {
    const F = "t-book1"; await famPut(F, { ...base, growth: old }); const a = await jan(F), b = await jan(F), p = a.page; await ready(p); await ready(b.page);
    // 파일에 12월과 1월이 섞여 있어요
    await p.evaluate(() => { location.hash = "#money"; }); await putLed(p, ledFile([row("tdec2", "2026-12-31", "십이월둘째", 900), row("tjan1", "2027-01-05", "일월가게", 4000)]));
    await until(async () => (await bookGet(F, "2027-01"))?.led?.m202701, "1월 파일");
    await p.evaluate(() => houseSave({ "lad.ajan1": { d: "2027-01-06", t: "일월손", c: "live", a: 800 }, "lmv.tjan1": { c: "baby", at: 5 }, "lnm.tjan1": { t: "바꾼이름" }, "lsp.tjan1.p12345": { c: "live", a: 100, t: "" }, "lmv.tdec1": { c: "fix", at: 5 }, "hset.bud": 1000000 }));
    await p.evaluate(() => moneySave("xjan1", { d: "2027-01-07", a: 600, c: "etc", t: "일월기저귀" })); assert.equal(await p.evaluate(() => diaryPut("d20270110", "1월 일기", "")), null);
    const bk = await bookGet(F, "2027-01"), g = (await famGet(F)).growth;
    assert.deepEqual(Object.keys(bk).sort(), ["diary", "lad", "led", "lmv", "lnm", "lsp", "money"]); assert.equal(bk.diary.d20270110.t, "1월 일기"); assert.deepEqual([Object.keys(bk.lad), Object.keys(bk.lmv), Object.keys(bk.money)], [["ajan1"], ["tjan1"], ["xjan1"]]);
    assert.deepEqual([Object.keys(g.led), Object.keys(g.lad), Object.keys(g.money), Object.keys(g.diary), Object.keys(g.lmv), g.hset.bud], [["m202612"], ["adec1"], ["xdec1"], ["d20261230"], ["tdec1"], 1000000]); assert.equal(JSON.parse(g.led.m202612).length, 2);
    // 다른 폰에도 모두, 분류 옮긴 것까지
    await b.page.waitForFunction(() => growth.diary.d20270110 && growth.money.xjan1 && growth.lmv.tjan1);
    for (const x of [p, b.page]) { for (const w of ["십이월가게", "십이월둘째", "십이월손", "십이월기저귀", "일월가게", "일월손", "일월기저귀"]) assert.ok((await names(x)).includes(w), w); assert.equal(await x.evaluate(() => ledAll().find(x => x.id === "tjan1").c), "baby"); }
    await b.page.evaluate(() => { location.hash = "#health/diary"; }); await b.page.waitForSelector("#diaMonths:has-text('1월 일기')");
    // 백업 파일에도 모두 있고, 빈 가족에 그대로 불러와져요
    await goSet(p, "공통"); assert.match(await p.innerText("#bookNote"), /켜져 있어요/); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("button:text-is('백업 파일 저장')")]), file = await dl.path(), j = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual([Object.keys(j.growth.led).sort(), Object.keys(j.growth.lad).sort(), Object.keys(j.growth.diary).sort(), Object.keys(j.growth.money).sort()], [["m202612", "m202701"], ["adec1", "ajan1"], ["d20261230", "d20270110"], ["xdec1", "xjan1"]]);
    await famPut("t-book1b", base); const c = await jan("t-book1b"); await ready(c.page); await goSet(c.page, "공통"); await c.page.setInputFiles("#importIn", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(j)) }); await c.page.waitForSelector("#impBox"); await c.page.click("#impBox button:has-text('불러오기')"); await c.page.waitForFunction(() => document.querySelector("#sheet").hidden);
    const cb = await bookGet("t-book1b", "2027-01"), cg = (await famGet("t-book1b")).growth; assert.deepEqual(cb, bk); assert.deepEqual([Object.keys(cg.led), cg.led.m202612], [["m202612"], g.led.m202612]); assert.deepEqual(await names(c.page), await names(p));
    // 고치기와 지우기는 있는 자리에서
    await p.evaluate(() => moneySave("xjan1", null)); await p.evaluate(() => houseSave({ "lad.adec1": null, "lad.ajan1": { d: "2027-02-01", t: "이월로", c: "live", a: 800 } }));
    const bk2 = await bookGet(F, "2027-01"); assert.deepEqual([Object.keys(bk2.money || {}), bk2.lad.ajan1.t, await bookGet(F, "2027-02")], [[], "이월로", null]); assert.equal((await famGet(F)).growth.lad?.adec1, undefined);
    await a.close(); await b.close(); await c.close();
  });
  await t("달 문서: 옛 앱이 가족 문서에 쓴 1월 기록도 함께 나오고, 고치면 한 곳으로 모여요", async () => {
    const F = "t-book2"; await famPut(F, { ...base, growth: old }); const a = await jan(F), p = a.page; await ready(p);
    assert.equal(await p.evaluate(() => diaryPut("d20270110", "새 앱 글", "")), null); await p.evaluate(s => houseSave({ "led.m202701": s }), JSON.stringify([row("tjan1", "2027-01-05", "새앱가게", 4000)]));
    await oldApp(F, "growth.diary.d20270110", { t: "옛 앱 글", at: 3 }); await oldApp(F, "growth.led.m202701", JSON.stringify([row("tjan2", "2027-01-06", "옛앱가게", 100)])); await oldApp(F, "growth.money.xold1", { d: "2027-01-08", a: 50, c: "etc", t: "옛앱손" });
    await p.waitForFunction(() => growth.money.xold1); for (const w of ["새앱가게", "옛앱가게", "옛앱손", "십이월가게"]) assert.ok((await names(p)).includes(w), w);
    assert.equal(await p.evaluate(() => growth.diary.d20270110.t), "옛 앱 글\n\n새 앱 글");
    // 창을 열 때와 글이 달라졌으면 덮지 않아요
    assert.deepEqual(await p.evaluate(() => diaryPut("d20270110", "덮기", "새 앱 글")), { now: "옛 앱 글\n\n새 앱 글" }); assert.equal(await p.evaluate(() => diaryPut("d20270110", "모은 글", growth.diary.d20270110.t)), null);
    await p.evaluate(() => { location.hash = "#money"; }); await putLed(p, ledFile([row("tjan3", "2027-01-07", "셋째가게", 200)])); await until(async () => JSON.parse((await bookGet(F, "2027-01")).led.m202701).length === 3, "모으기");
    const g = (await famGet(F)).growth; assert.equal(g.diary.d20270110, undefined); assert.equal(g.led.m202701, undefined); assert.equal(g.diary.d20261230.t, "12월 일기"); assert.equal((await bookGet(F, "2027-01")).diary.d20270110.t, "모은 글");
    // 지우면 두 곳에서 모두
    await oldApp(F, "growth.diary.d20270110", { t: "또 옛 앱", at: 4 }); await p.waitForFunction(() => /또 옛 앱/.test(growth.diary.d20270110.t)); await p.evaluate(() => diaryPut("d20270110", "", growth.diary.d20270110.t)); await p.waitForFunction(() => !growth.diary.d20270110);
    assert.equal((await famGet(F)).growth.diary.d20270110, undefined); assert.equal((await bookGet(F, "2027-01")).diary?.d20270110, undefined); await a.close();
  });
  await t("달 문서: 은행 내역을 비우고 되돌려도 두 달 것이 모두 돌아와요", async () => {
    const F = "t-book3"; await famPut(F, { ...base, growth: old }); const a = await jan(F), p = a.page; await ready(p); await p.evaluate(s => houseSave({ "led.m202701": s }), JSON.stringify([row("tjan1", "2027-01-05", "새앱가게", 4000)])); const was = await names(p);
    await p.evaluate(() => ledTx(g => { const d = { led: { ...g.led } }; return { "led.m202612": null, "led.m202701": null, "lbk.btest1": JSON.stringify({ at: Date.now(), d }) }; }));
    await p.waitForFunction(() => !Object.keys(growth.led).length && growth.lbk.btest1); assert.ok((await bookGet(F, "2027-01")).lbk.btest1); await p.evaluate(() => ledRestore("btest1")); await p.waitForFunction(() => Object.keys(growth.led).length === 2);
    assert.deepEqual(await names(p), was); await a.close();
  });
  await t("달 문서: 새 보안 규칙이 없으면 지금처럼 가족 문서에 담아요", async () => {
    const F = "t-book4"; await famPut(F, { ...base, growth: old }); const a = await jan(F, { noBooks: true }), p = a.page; await p.waitForFunction(() => booksReady && famGrowthSeen); assert.equal(await p.evaluate(() => booksOn), false);
    assert.equal(await p.evaluate(() => diaryPut("d20270110", "1월 일기", "")), null); await p.evaluate(() => moneySave("xjan1", { d: "2027-01-07", a: 600, c: "etc", t: "일월기저귀" }));
    // 켜진 줄 알았는데 막힌 때에도 잃지 않아요
    await p.evaluate(() => { booksOn = true; return moneySave("xjan2", { d: "2027-01-08", a: 700, c: "etc", t: "둘째" }); }); assert.equal(await p.evaluate(() => booksOn), false);
    const g = (await famGet(F)).growth; assert.equal(g.diary.d20270110.t, "1월 일기"); assert.deepEqual(Object.keys(g.money).sort(), ["xdec1", "xjan1", "xjan2"]);
    await goSet(p, "공통"); assert.match(await p.innerText("#bookNote"), /새 보안 규칙을 게시/); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("button:text-is('백업 파일 저장')")]); assert.ok(JSON.parse(readFileSync(await dl.path(), "utf8")).growth.money.xjan2); await a.close();
  });
  await t("새 가족 코드 만들기는 막혔을 때 이유를 말해요", async () => {
    const a = await open("2026-12-22T14:30", { fam: "t-new", ls: { "yw.family": "" } }), p = a.page;
    await p.click("button:has-text('새 가족 코드 만들기')"); await p.waitForFunction(() => /잠겨 있어요/.test(document.querySelector("#aiStatus")?.textContent)); await a.close();
  });
}

await browser.close(); server.close();
console.log(`\n${n}개 통과${bad ? `, ${bad}개 실패` : ""}`);
process.exit(bad ? 1 : 0);
