// 보안 규칙 시험 (Firestore 에뮬레이터). firestore.rules 를 고치면 게시하기 전에 돌려요.
//   java -jar cloud-firestore-emulator.jar --host 127.0.0.1 --port 8099 --rules firestore.rules
//   node scripts/test-rules.mjs                (1단계 규칙이면: STEP=1 node scripts/test-rules.mjs)
// 에뮬레이터는 https://storage.googleapis.com/firebase-preview-drop/emulator/ 의 cloud-firestore-emulator-v1.19.8.jar 로 시험했어요.
import assert from "node:assert/strict";
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8099", STEP1 = process.env.STEP === "1";
const BASE = `http://${HOST}/v1/projects/woong-test/databases/(default)/documents`;
const b = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const user = uid => `Bearer ${b({ alg: "none", typ: "JWT" })}.${b({ sub: uid, user_id: uid, aud: "woong-test", iss: "https://securetoken.google.com/woong-test", iat: 1, exp: 9999999999, firebase: { sign_in_provider: "anonymous", identities: {} } })}.`;
const enc = v => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
async function call(who, method, path, data, mask) {
  const q = mask ? "?" + mask.map(m => "updateMask.fieldPaths=" + encodeURIComponent(m)).join("&") : "";
  const r = await fetch(`${BASE}/${path}${q}`, { method, headers: { "Content-Type": "application/json", ...(who ? { Authorization: who } : {}) }, body: data ? JSON.stringify({ fields: enc(data).mapValue.fields }) : undefined });
  return r.status;
}
const FAM = "families/yw-aaaa-bbbb-cccc", NONE = "families/yw-zzzz-zzzz-zzzz", dad = user("dad"), mom = user("mom"), owner = "Bearer owner";
let n = 0; const t = async (name, p, want) => { const got = await p; assert.equal(got === 200 ? "됨" : got === 403 ? "거부" : got, want, name); n++; console.log(`ok - ${name}: ${want}`); };
const rec = { k: "feed", t: "15:00", ml: 80 }, tip = { title: "트림", createdAt: 1 };

assert.equal(await call(owner, "PATCH", FAM, { createdAt: 1, growth: { done: {} }, events: {}, vax: {}, logsV: 2 }), 200);   // 이미 있는 우리 가족
for (const [who, me] of [["아빠 폰", dad], ["엄마 폰", mom]]) {
  await t(`${who} 가족 문서 읽기`, call(me, "GET", FAM), "됨");
  await t(`${who} 일정 쓰기`, call(me, "PATCH", FAM, { events: { [who === "아빠 폰" ? "e1" : "e2"]: { d: "2026-12-22", title: "소아과" } } }, ["events." + (who === "아빠 폰" ? "e1" : "e2")]), "됨");
  await t(`${who} 일기·가계부 쓰기`, call(me, "PATCH", FAM, { growth: { diary: { d20261222: { t: "웃었다", at: 1 } } } }, ["growth.diary.d20261222"]), "됨");
  await t(`${who} 이번 달 기록 쓰기`, call(me, "PATCH", FAM + "/logs/2026-12", { care: { d20261222: { ["e" + (me === dad ? 1 : 2)]: rec } } }, [`care.d20261222.e${me === dad ? 1 : 2}`]), "됨");
  await t(`${who} 새 달 문서 만들기`, call(me, "PATCH", FAM + `/logs/2027-0${me === dad ? 1 : 2}`, { care: { d20270101: { e1: rec } } }), "됨");
  await t(`${who} 기록 읽기`, call(me, "GET", FAM + "/logs/2026-12"), "됨");
  await t(`${who} 꿀팁 쓰기`, call(me, "PATCH", FAM + "/tips/t" + (me === dad ? 1 : 2), tip), "됨");
  await t(`${who} 꿀팁 지우기`, call(me, "DELETE", FAM + "/tips/t" + (me === dad ? 1 : 2)), "됨");
  await t(`${who} 카테고리 쓰기`, call(me, "PATCH", FAM + "/categories/c1", { name: "새 카테고리", createdAt: 1 }), "됨");
}
await t("로그인 없이 읽기", call("", "GET", FAM), "거부");
await t("새 가족 문서 만들기", call(dad, "PATCH", NONE, { createdAt: 1 }), "거부");
await t("없는 가족에 꿀팁 쓰기", call(dad, "PATCH", NONE + "/tips/t1", tip), "거부");
await t("없는 가족에 카테고리 쓰기", call(dad, "PATCH", NONE + "/categories/c1", { name: "x", createdAt: 1 }), "거부");
await t("없는 가족에 기록 쓰기", call(dad, "PATCH", NONE + "/logs/2026-12", { care: { d20261222: { e1: rec } } }), "거부");
await t("모르는 칸 쓰기", call(dad, "PATCH", FAM, { junk: "x" }, ["junk"]), "거부");
await t("월별 문서에 모르는 칸 쓰기", call(dad, "PATCH", FAM + "/logs/2026-12", { junk: { a: 1 } }, ["junk"]), "거부");
await t("월별 문서에 일기 쓰기 (나중에 옮길 자리)", call(dad, "PATCH", FAM + "/logs/2026-12", { diary: { d20261222: { t: "웃었다", at: 1 } } }, ["diary.d20261222"]), "됨");
for (const [who, me, k] of [["아빠 폰", dad, "a1aaaa"], ["엄마 폰", mom, "a2aaaa"]]) {
  await t(`${who} 가계부·일기 달 문서 쓰기`, call(me, "PATCH", FAM + "/books/2027-01", { lad: { [k]: { d: "2027-01-02", a: 1000 } }, diary: { d20270102: { t: "웃었다", at: 1 } } }, [`lad.${k}`, "diary.d20270102"]), "됨");
  await t(`${who} 가계부·일기 달 문서 읽기`, call(me, "GET", FAM + "/books/2027-01"), "됨");
  await t(`${who} 달 문서 목록 읽기`, call(me, "GET", FAM + "/books"), "됨");
}
await t("로그인 없이 달 문서 읽기", call("", "GET", FAM + "/books/2027-01"), "거부");
await t("달 문서에 모르는 칸 쓰기", call(dad, "PATCH", FAM + "/books/2027-01", { junk: { a: 1 } }, ["junk"]), "거부");
await t("달 문서 칸을 글로 덮어쓰기", call(dad, "PATCH", FAM + "/books/2027-01", { led: "x" }, ["led"]), "거부");
await t("달이 아닌 이름으로 쓰기", call(dad, "PATCH", FAM + "/books/junk", { led: { m202701: "[]" } }), "거부");
await t("없는 가족에 달 문서 쓰기", call(dad, "PATCH", NONE + "/books/2027-01", { led: { m202701: "[]" } }), "거부");
await t("달 문서 지우기", call(dad, "DELETE", FAM + "/books/2027-01"), "거부");
await t("가족 문서의 예전 care 쓰기", call(dad, "PATCH", FAM, { care: { d20261222: { e1: rec } } }, ["care.d20261222.e1"]), STEP1 ? "됨" : "거부");
await t("가족 문서 지우기", call(dad, "DELETE", FAM), "거부");
console.log(`\n${n}개 모두 통과`);
