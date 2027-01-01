// 은행 내역 바로 넣기 도구(scripts/ledger-put.mjs) 시험: 에뮬레이터가 있을 때만 (여는 법은 scripts/test-rules.mjs 위쪽). 내역은 모두 지어낸 것이에요.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const EMU = process.env.FIRESTORE_EMULATOR_HOST; if (!EMU) { console.log("에뮬레이터가 없어서 건너뛰어요"); process.exit(0); }
const HERE = dirname(fileURLToPath(import.meta.url)), TMP = mkdtempSync(join(tmpdir(), "put-")), CODE = "yw-aaaa-bbbb-cccc", OWN = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const enc = v => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : "integerValue" in v ? +v.integerValue : v.stringValue ?? v.booleanValue;
const url = (f, p = "") => `http://${EMU}/v1/projects/${f}/databases/(default)/documents/families/${CODE}${p}`;
const set = async (f, d, p = "", mask = "") => assert.equal((await fetch(url(f, p) + mask, { method: "PATCH", headers: OWN, body: JSON.stringify({ fields: enc(d).mapValue.fields }) })).status, 200);
const get = async (f, p = "") => { const r = await fetch(url(f, p), { headers: OWN }); return r.status === 404 ? null : dec({ mapValue: { fields: (await r.json()).fields || {} } }); };
const run = (f, args, env = {}) => new Promise(r => execFile(process.execPath, [join(HERE, "ledger-put.mjs"), ...args], { env: { ...process.env, WOONG_FAMILY: CODE, FIREBASE_PROJECT: f, ...env } }, (e, out, err) => r({ ok: !e, out: out + err })));
const row = (id, d, n, a, g = "live", acc = "toss") => [id, d, n, g, "식비", a, acc, ""], file = (name, o) => { const p = join(TMP, name); writeFileSync(p, JSON.stringify({ "yw-ledger": 1, ...o })); return p; };
const ids = s => JSON.parse(s).map(r => r[0]).sort();
const bal = (toss, d) => ({ toss: { a: toss, d }, nh: { a: 50000, d }, card: { a: 0, d } });
const base = { createdAt: 1, logsV: 2, events: { e1: { d: "2027-01-03", title: "소아과" } }, vax: {}, geminiKey: "비밀열쇠", growth: { done: {}, led: { m202612: JSON.stringify([row("tdec1", "2026-12-20", "옛가게", 3000)]) }, hset: { bal: { m202612: bal(100000, "2026-12-31") } } } };
const week = file("week.json", { tx: [row("tdec2", "2026-12-30", "십이월가게", 7000), row("tjan1", "2027-01-02", "일월가게", 4000)], bal: { "2026-12": bal(100000, "2026-12-31"), "2027-01": bal(96000, "2027-01-02") } });
const F = `put-${Date.now()}`; let n = 0; const t = async (name, f) => { await f(); n++; console.log("ok - " + name); };
const quiet = o => assert.doesNotMatch(o, /가게|yw-aaaa|96,?000|4,?000|7,?000|비밀열쇠/);   // 기록에 남아도 되는 것만 찍어요

await t("보기만 하면 아무것도 바뀌지 않아요", async () => { await set(F, base); const r = await run(F, [week]); assert.ok(r.ok, r.out); assert.match(r.out, /새 내역 2건, 바뀌는 달 2026-12, 2027-01.*통장 잔액과 맞음[\s\S]*보기만/); quiet(r.out); assert.deepEqual(await get(F), base); assert.equal(await get(F, "/books/2027-01"), null); });
let bak;
await t("넣으면 달마다 제자리에 들어가고 다른 자료는 그대로예요", async () => {
  const r = await run(F, [week, "--put", "--keep", join(TMP, "k")]); assert.ok(r.ok, r.out); quiet(r.out); const d = await get(F), b = await get(F, "/books/2027-01"); bak = join(TMP, "k", readdirSync(join(TMP, "k"))[0]);
  assert.deepEqual(ids(d.growth.led.m202612), ["tdec1", "tdec2"]); assert.equal(d.growth.led.m202701, undefined); assert.deepEqual(ids(b.led.m202701), ["tjan1"]); assert.equal(d.growth.hset.bal.m202701.toss.a, 96000); assert.equal(d.growth.hset.ledTo, "2027-01-02"); assert.ok(d.growth.hset.led);
  assert.deepEqual([d.events, d.geminiKey, d.createdAt], [base.events, base.geminiKey, 1]); assert.doesNotMatch(readFileSync(bak, "utf8"), /비밀열쇠|소아과/);
});
await t("같은 파일을 또 넣어도 두 번 들어가지 않아요", async () => { const was = await get(F), r = await run(F, [week, "--put", "--keep", join(TMP, "k2")]); assert.ok(r.ok, r.out); assert.match(r.out, /새 내역 0건[\s\S]*이미 다 들어/); assert.deepEqual(await get(F), was); });
await t("되돌리면 넣기 전과 같고, 그사이 넣은 다른 기록은 남아요", async () => {
  await set(F, { growth: { lnm: { tdec1: "새이름" } } }, "", "?updateMask.fieldPaths=growth.lnm.tdec1"); const r = await run(F, ["--undo", bak]); assert.ok(r.ok, r.out); const d = await get(F);
  assert.deepEqual(d.growth.led, base.growth.led); assert.deepEqual(d.growth.hset.bal, { ...base.growth.hset.bal, m202701: {} }); assert.equal(d.growth.hset.ledTo, undefined); assert.equal(d.growth.lnm.tdec1, "새이름"); assert.equal((await get(F, "/books/2027-01")).led.m202701, undefined); assert.match((await run(F, ["--undo", bak])).out, /이미 넣기 전/);
});
await t("넣은 뒤 같은 달이 또 바뀌었으면 되돌리지 않아요", async () => {
  const k = join(TMP, "k3"); assert.ok((await run(F, [week, "--put", "--keep", k])).ok); const next = file("next.json", { tx: [row("tjan2", "2027-01-03", "둘째가게", 1000)], bal: { "2027-01": bal(95000, "2027-01-03") } }); assert.ok((await run(F, [next, "--put", "--keep", join(TMP, "k4")])).ok);
  const r = await run(F, ["--undo", join(k, readdirSync(k)[0])]); assert.ok(!r.ok); assert.match(r.out, /또 바뀌어서/); assert.deepEqual(ids((await get(F, "/books/2027-01")).led.m202701), ["tjan1", "tjan2"]);
});
await t("잔액이 안 맞으면 넣지 않아요", async () => { const was = await get(F), r = await run(F, [file("gap.json", { tx: [row("tjan3", "2027-01-04", "셋째가게", 1000)], bal: { "2027-01": bal(80000, "2027-01-04") } }), "--put", "--keep", join(TMP, "k5")]); assert.ok(!r.ok); assert.match(r.out, /확인할 금액/); assert.deepEqual(await get(F), was); });
await t("읽은 뒤에 다른 휴대폰이 고치면 다시 읽어서 둘 다 남아요", async () => {
  const k = join(TMP, "k6"), p = run(F, [file("race.json", { tx: [row("tjan4", "2027-01-05", "넷째가게", 1000)], bal: { "2027-01": bal(94000, "2027-01-05") } }), "--put", "--keep", k], { PUT_PAUSE: "2500" });
  let done = false; p.then(() => { done = true; }); while (!done && !(() => { try { return readdirSync(k).length; } catch { return 0; } })()) await new Promise(r => setTimeout(r, 50));
  const led = JSON.stringify([...JSON.parse((await get(F, "/books/2027-01")).led.m202701), row("tmom1", "2027-01-05", "엄마가게", 1000), row("tmom2", "2027-01-05", "엄마가게 취소", -1000)]); await set(F, { led: { m202701: led } }, "/books/2027-01", "?updateMask.fieldPaths=led.m202701");
  const r = await p; assert.ok(r.ok, r.out); assert.match(r.out, /다시 읽어요/); assert.deepEqual(ids((await get(F, "/books/2027-01")).led.m202701), ["tjan1", "tjan2", "tjan4", "tmom1", "tmom2"]); assert.equal(readdirSync(k).length, 1);
});
await t("가족 코드가 없거나, 저장소 안에 남기려 하거나, 없는 가족이면 멈춰요", async () => {
  let r = await run(F, [week], { WOONG_FAMILY: "" }); assert.ok(!r.ok); assert.match(r.out, /WOONG_FAMILY/); r = await run(F, [week, "--put", "--keep", join(HERE, "x")]); assert.ok(!r.ok); assert.match(r.out, /저장소 밖/);
  r = await run(F, [week], { WOONG_FAMILY: "yw-zzzz-zzzz-zzzz" }); assert.ok(!r.ok); assert.match(r.out, /자료가 없어요/); assert.doesNotMatch(r.out, /yw-zzzz/); r = await run(F, [file("x.json", { tx: [] })]); assert.ok(!r.ok); assert.match(r.out, /못 읽었어요/);
});
console.log(`\n${n}개 통과`);
