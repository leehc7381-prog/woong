// 자동 동기화 스크립트 시험: FIRESTORE_EMULATOR_HOST=127.0.0.1:8099 node scripts/test-apps-script.mjs
// apps-script/Code.gs 를 그대로 읽어 돌려요. 구글 캘린더·로그인·예약은 흉내 내고, 가족 문서는 에뮬레이터(보안 규칙 적용)에 있어요.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8099", CODE = "yw-aaaa-bbbb-cccc", CAL = "testcal@group.calendar.google.com";
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../apps-script/Code.gs"), "utf8"), PROJECT = src.match(/PROJECT_ = "([^"]+)"/)[1];
const DOC = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/families/${CODE}`;
const b = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = `${b({ alg: "none", typ: "JWT" })}.${b({ sub: "s", user_id: "s", aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, iat: 1, exp: 9999999999, firebase: { sign_in_provider: "anonymous", identities: {} } })}.`;
// UrlFetchApp 은 기다리지 않는(동기) 함수라 curl 로 흉내 내요
const curl = (method, url, headers, body) => { const out = execFileSync("curl", ["-sS", "-g", "--noproxy", "*", "-X", method, "-w", "\n%{http_code}", ...Object.entries(headers).flatMap(([k, v]) => ["-H", `${k}: ${v}`]), ...(body ? ["-H", "Content-Type: application/json", "--data-binary", "@-"] : []), url], { input: body || "", encoding: "utf8" }), i = out.lastIndexOf("\n"); return [+out.slice(i + 1), out.slice(0, i)]; };
const enc = v => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : "integerValue" in v ? +v.integerValue : v.stringValue ?? v.booleanValue ?? v.doubleValue;
const own = { Authorization: "Bearer owner" };
const famPut = (d, mask) => assert.equal(curl("PATCH", DOC + (mask ? "?" + mask.map(m => "updateMask.fieldPaths=" + m).join("&") : ""), own, JSON.stringify({ fields: enc(d).mapValue.fields }))[0], 200);
const fam = () => dec({ mapValue: { fields: JSON.parse(curl("GET", DOC, own)[1]).fields } });
const titled = () => Object.entries(fam().events).filter(([, e]) => e?.title);

function world() {
  const evs = {}, props = { WOONG_FAMILY: CODE }, triggers = [], logs = [], w = { evs, props, triggers, logs, logins: 0, deny: 0, before: null, calls: 0 }; let seq = 0;
  const put = (id, e) => { evs[id] = { ...e, id, seq: ++seq }; return evs[id]; };
  w.put = put; w.del = id => put(id, { status: "cancelled" }); w.live = () => Object.values(evs).filter(e => e.status !== "cancelled");
  const res = (code, o) => ({ getResponseCode: () => code, getContentText: () => typeof o === "string" ? o : o ? JSON.stringify(o) : "" });
  const cal = (method, url, body) => {
    w.calls++; assert.equal(decodeURIComponent(url.pathname.split("/")[4]), CAL);
    if (w.deny) return res(w.deny, { error: { errors: [{ reason: "requiredAccessLevel" }] } });
    const id = url.pathname.split("/events")[1]?.slice(1) || "", st = +url.searchParams.get("syncToken") || 0;
    if (method === "GET") return res(200, { items: Object.values(evs).filter(e => e.seq > st && (st || e.status !== "cancelled")), nextSyncToken: String(seq || 1) });
    if (method === "POST") return evs[body.id] ? res(409, {}) : res(200, put(body.id, body));
    if (!evs[id]) return res(404, {});
    if (method === "DELETE") { put(id, { status: "cancelled" }); return res(204, ""); }
    return res(200, put(id, body));
  };
  const ctx = { console: { log: t => logs.push(t), warn: t => logs.push(t) }, Utilities: { sleep() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    ScriptApp: { getOAuthToken: () => "g", getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: f => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => triggers.push({ m, getHandlerFunction: () => f }) }) }) }) },
    UrlFetchApp: { fetch(u, o) {
      const url = new URL(u), method = o.method.toUpperCase();
      if (url.host === "identitytoolkit.googleapis.com") { w.logins++; return res(200, { idToken: token, refreshToken: "r", expiresIn: "3600" }); }
      if (url.host === "securetoken.googleapis.com") return res(200, { id_token: token, refresh_token: "r", expires_in: "3600" });
      if (url.host === "www.googleapis.com") return cal(method, url, o.payload && JSON.parse(o.payload));
      assert.equal(url.host, "firestore.googleapis.com");
      if (/:commit$/.test(url.pathname) && w.before) { const f = w.before; w.before = null; f(); }
      return res(...curl(method, u.replace("https://firestore.googleapis.com", "http://" + HOST), o.headers, o.payload));
    } } };
  vm.createContext(ctx); vm.runInContext(src, ctx); w.run = f => vm.runInContext(f + "()", ctx); return w;
}
const base = (ev = {}, gc = { noShift: true, noVax: true }) => ({ createdAt: 1, birthDate: "2026-12-15", logsV: 2, growth: { done: {} }, vax: {}, events: { gcal: { calId: CAL, ...gc }, ...ev } });
let n = 0; const t = (name, f) => { f(); n++; console.log("ok -", name); };
const E1 = { d: "2026-12-25", t: "15:00", title: "소아과", who: "baby", m: "수첩" };

t("start: 앱 일정이 구글로 가고 10분 예약이 하나만 생겨요", () => {
  famPut(base({ e1: E1 })); const w = world(); w.run("start"); w.run("start");
  assert.equal(w.triggers.length, 1); assert.equal(w.triggers[0].m, 10); assert.equal(w.live().length, 1); assert.equal(w.live()[0].summary, "소아과");
  const f = fam(); assert.equal(f.events.e1.g, w.live()[0].id); assert.ok(f.events.gcal.srv > 0); assert.equal(w.logins, 1);
  assert.ok(!w.logs.join().includes(CODE)); w.run("stop"); assert.equal(w.triggers.length, 0);
});
t("구글에서 넣고·고치고·지운 것이 앱으로 와요 (지운 건 휴지통)", () => {
  famPut(base({ e1: E1 })); const w = world(); w.run("sync"); const g = w.live()[0];
  w.put("abcdef12345", { summary: "외할머니 오심", start: { date: "2026-12-28" }, end: { date: "2026-12-29" } }); w.put(g.id, { ...g, summary: "소아과 (변경)" }); w.run("sync");
  assert.deepEqual(titled().map(([, e]) => e.title).sort(), ["소아과 (변경)", "외할머니 오심"]);
  w.del(g.id); w.run("sync"); const f = fam(); assert.equal(f.events.e1, undefined); assert.equal(f.events.trash.e1.title, "소아과 (변경)"); assert.equal(f.events.trash.e1.m, "수첩"); assert.equal(f.events.trash.e1.by, "g");
});
t("6개가 한꺼번에 지워지면 앱에서 지우지 않고 물어보게 적어요", () => {
  famPut(base(Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => ["e" + i, { d: "2026-12-2" + i, title: "일정" + i, who: "all" }])))); const w = world(); w.run("sync");
  w.live().forEach(e => w.del(e.id)); w.run("sync"); assert.equal(titled().length, 6); assert.equal(Object.keys(fam().events.gcal.hold).length, 6);
});
t("동기화하는 사이에 앱이 저장해도 그 내용이 남고 구글에도 가요", () => {
  famPut(base({ e1: E1 })); const w = world();
  w.before = () => famPut({ events: { e1: { ...E1, title: "방금 고침", gs: 1 }, e2: { d: "2026-12-30", title: "방금 넣음", who: "all" } } }, ["events.e1", "events.e2"]);
  w.run("sync"); assert.deepEqual(titled().map(([, e]) => e.title).sort(), ["방금 고침", "방금 넣음"]); assert.deepEqual(w.live().map(e => e.summary).sort(), ["방금 고침", "방금 넣음"]);
  assert.ok(titled().every(([, e]) => e.g && !e.gs));
});
t("앱에서 지운 일정은 구글에서도 지워져요", () => {
  famPut(base({ e1: E1 })); const w = world(); w.run("sync"); const gid = w.live()[0].id;
  famPut(base({ gdel: { [gid]: 1 } }, { noShift: true, noVax: true, st: fam().events.gcal.st })); w.run("sync"); assert.equal(w.live().length, 0); assert.equal(Object.keys(fam().events.gdel || {}).length, 0); assert.equal(titled().length, 0);
});
t("근무·접종도 들어가고, 바뀐 게 없으면 다시 쓰지 않아요", () => {
  famPut(base({}, {})); const w = world(); w.run("sync"); assert.ok(w.live().length > 5); const c = w.calls, srv = fam().events.gcal.srv; w.run("sync"); assert.equal(w.calls, c + 1); assert.equal(fam().events.gcal.srv, srv);
});
t("권한이 없으면 앱에 이유를 적고, 예약하지 않아요. 고치면 이유가 지워져요", () => {
  famPut(base({ e1: E1 })); const w = world(); w.deny = 403; assert.throws(() => w.run("start"), /고칠 수 없어요/); assert.equal(w.triggers.length, 0); assert.equal(fam().events.gcal.srvErr, "share"); assert.equal(titled().length, 1);
  w.deny = 0; w.run("start"); assert.equal(fam().events.gcal.srvErr, undefined); assert.equal(w.triggers.length, 1);
});
t("가족 코드가 없거나 틀리면 알려 줘요", () => {
  const w = world(); delete w.props.WOONG_FAMILY; assert.throws(() => w.run("start"), /WOONG_FAMILY/); w.props.WOONG_FAMILY = "yw-zzzz-zzzz-zzzz"; assert.throws(() => w.run("start"), /가족 코드로 된 기록이 없어요/);
});
console.log(`\n${n}개 모두 통과`);
