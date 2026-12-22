// 앱 시험: node scripts/test-app.mjs (PR 마다 .github/workflows/test.yml 이 돌려요)
// 진짜 index.html 을 크롬으로 열고 시계를 정해진 시각에 맞춘 뒤, 비서에게 말하고 저장된 기록을 봐요.
// 가족 저장소와 제미나이에는 연결하지 않아요 (제미나이 요청은 가로채서 내용만 봐요).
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
  if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f));
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;
const exe = process.env.CHROME || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : "");
const browser = await chromium.launch(exe ? { executablePath: exe } : { channel: "chrome" });

// now = 한국 시각, birth = 생일, ls = 휴대폰에 미리 있던 값, gemini = 제미나이 답을 만드는 함수(요청 글 → 답 객체)
async function open(now, { birth = "2026-12-15", ls = {}, gemini } = {}) {
  const ctx = await browser.newContext({ timezoneId: "Asia/Seoul", locale: "ko-KR", serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(), sent = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(u => !u.href.startsWith(URL0), route => {
    const u = route.request().url();
    if (!/generativelanguage/.test(u) || !gemini) return route.abort();
    if (route.request().method() === "GET") return route.fulfill({ json: { models: [{ name: "models/gemini-9-flash", supportedGenerationMethods: ["generateContent"] }] } });
    const body = route.request().postData() || ""; sent.push(body);
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(gemini(body)) }] } }] } });
  });
  await page.clock.install({ time: new Date(now + ":00+09:00") });
  await page.addInitScript(o => { for (const [k, v] of Object.entries(o)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { "yw.birth": birth, ...(gemini ? { "yw.geminiKey": "test-key" } : {}), ...ls });
  await page.goto(URL0); await page.waitForSelector("#botIn");
  const recs = () => page.evaluate(() => Object.entries(JSON.parse(localStorage.getItem("yw.care") || "{}")).flatMap(([d, day]) => Object.values(day).map(e => ({ d: d.slice(1), ...e }))).sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t)));
  const last = () => page.locator("#botMsgs .am").last().innerText();
  const say = async t => { await page.fill("#botIn", t); await page.click("#botBtn"); await page.waitForFunction(() => !document.querySelector("#botMsgs .working")); return last(); };
  const tap = async t => { await page.locator("#botMsgs .asks button", { hasText: t }).last().click(); return last(); };
  return { page, ctx, sent, errors, recs, last, say, tap, close: async () => { assert.deepEqual(errors, []); await ctx.close(); } };
}
let n = 0, bad = 0;
const only = process.argv[2];
const t = async (name, fn) => {
  if (only && !name.includes(only)) return;
  try { await fn(); n++; console.log("ok -", name); } catch (e) { bad++; console.log("실패 -", name, "\n", e.message); }
};
const OLD = "2026-08-01";   // 생후 3개월은 넘고 6개월은 안 된 생일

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

await browser.close(); server.close();
console.log(`\n${n}개 통과${bad ? `, ${bad}개 실패` : ""}`);
process.exit(bad ? 1 : 0);
