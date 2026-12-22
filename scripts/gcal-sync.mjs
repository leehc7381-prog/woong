// 가족 구글 캘린더 '지한이' ↔ 앱 자동 동기화: GitHub Actions(.github/workflows/gcal-sync.yml)가 돌려요.
// 앱을 안 열어도, 구글 로그인 창 없이 한 시간에 한 번 (ONCE=1, 한 번 확인하고 바로 끝나요):
//   1) 앱에서 넣고 고치고 지운 일정 + 아빠 근무·접종·검진 → 구글 캘린더
//   2) 구글 캘린더에서 넣고 고치고 지운 일정 → 앱 (가족 문서)
// 계산은 앱과 같은 파일(woong-data.js)의 gEvBody / gcalAuto / gcalPullPlan 을 써요.
//
// 필요한 값 (저장소 Settings → Secrets and variables → Actions):
//   WOONG_FAMILY = 앱 설정의 가족 코드, GCAL_SA = 구글 클라우드 서비스 계정 키(JSON 파일 내용 전체).
//   그리고 구글 캘린더 '지한이' 설정 → 특정 사용자와 공유에 서비스 계정 이메일을 '일정 변경' 권한으로 추가.
// 저장소가 공개라 Actions 기록도 공개예요: 일정 내용·가족 코드·캘린더 ID 는 절대 찍지 않고 개수만 찍어요.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_URL = "https://leehc7381-prog.github.io/woong/";
const cfgText = readFileSync(join(ROOT, "firebase-config.js"), "utf8");
const cfg = k => (cfgText.match(new RegExp(`${k}:\\s*"([^"]+)"`)) || [])[1];
const API_KEY = process.env.FIREBASE_API_KEY || cfg("apiKey"), PROJECT = process.env.FIREBASE_PROJECT || cfg("projectId");
const CODE = (process.env.WOONG_FAMILY || "").trim();
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST ? `http://${process.env.FIRESTORE_EMULATOR_HOST}` : "https://firestore.googleapis.com";
const GCAL_HOST = process.env.GCAL_HOST || "https://www.googleapis.com";
const TOKEN_URL = process.env.GCAL_TOKEN_URL || "https://oauth2.googleapis.com/token";
const DOC_URL = `${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/families/${CODE}`;
const W = (() => { const ctx = {}; vm.runInNewContext(readFileSync(join(ROOT, "woong-data.js"), "utf8"), ctx); if (!ctx.WOONG?.gcalPullPlan) throw new Error("woong-data.js 를 못 읽었어요"); return ctx.WOONG; })();

const INTERVAL = (+process.env.INTERVAL_SEC || 120) * 1e3;   // 한 번 돌 때 2분마다 확인
const MAX_RUN = (+process.env.MAX_RUN_MIN || 340) * 60e3;    // workflow timeout 360분 안에서
const ONCE = !!process.env.ONCE;
const BEAT = 10 * 60e3;                                       // 할 일이 없어도 10분마다 '살아 있음'(events.gcal.srv)을 적어요
const sleep = ms => new Promise(r => setTimeout(r, ms));

let SA = null;
try { SA = JSON.parse(process.env.GCAL_SA || ""); } catch {}
if (!/^yw-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(CODE) || !SA?.client_email || !SA?.private_key) {
  // 켜 두기(저장소 변수 GCAL_SYNC=on)로 했는데 키가 없으면 성공으로 보이지 않게 실패로 끝내요.
  console.log("::error::WOONG_FAMILY 또는 GCAL_SA 가 비었거나 모양이 달라요. 저장소 Settings → Secrets and variables → Actions 를 확인해 주세요.");
  process.exit(1);
}

// ---------- Firebase (anonymous, same as the app) ----------
const hide = t => String(t).replaceAll(CODE, "***").slice(0, 200);
async function call(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { "Content-Type": "application/json", Referer: APP_URL, ...(opt.headers || {}) } });
  const t = await r.text();
  if (!r.ok) { const e = new Error(`${r.status} ${url.includes("identitytoolkit") ? "로그인" : "가족 문서"}: ${hide(t)}`); e.status = r.status; throw e; }
  return t ? JSON.parse(t) : {};
}
let fb = null;
async function fbHeaders() {
  if (!fb || fb.exp < Date.now() + 5 * 60e3) {
    const a = await call(`${AUTH_HOST}/v1/accounts:signUp?key=${API_KEY}`, { method: "POST", body: JSON.stringify({ returnSecureToken: true }) });
    fb = { t: a.idToken, exp: Date.now() + (+a.expiresIn || 3600) * 1e3 };
  }
  return { Authorization: `Bearer ${fb.t}` };
}
function val(v) {
  if (!v || typeof v !== "object") return null;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  return null;
}
function enc(v) {
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (v && typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, enc(x)])) } };
  return { nullValue: null };
}
const seg = s => /^[A-Za-z_][A-Za-z_0-9]*$/.test(s) ? s : "`" + s.replace(/[`\\]/g, "\\$&") + "`";
// sets: { "events.x.y": value }, dels: ["events.x"]. One write, only if nobody changed the doc since we read it.
async function write(sets, dels, updateTime) {
  const paths = [...Object.keys(sets), ...dels];
  if (!paths.length) return true;
  const root = {};
  for (const [path, v] of Object.entries(sets)) {
    const parts = path.split("."); let o = root;
    for (const p of parts.slice(0, -1)) o = (o[p] ||= {});
    o[parts.at(-1)] = v;
  }
  const q = paths.map(p => `updateMask.fieldPaths=${encodeURIComponent(p.split(".").map(seg).join("."))}`).join("&");
  try {
    await call(`${DOC_URL}?${q}&currentDocument.updateTime=${encodeURIComponent(updateTime)}`, { method: "PATCH", headers: await fbHeaders(), body: JSON.stringify({ fields: enc(root).mapValue.fields }) });
    return true;
  } catch (e) { if (e.status === 400 || e.status === 409 || e.status === 412) return false; throw e; }   // changed meanwhile: next round
}

// ---------- Google (service account, no person signs in) ----------
let gtok = null;
async function gToken() {
  if (gtok && gtok.exp > Date.now() + 5 * 60e3) return gtok.t;
  const now = Math.floor(Date.now() / 1e3), b = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const data = `${b({ alg: "RS256", typ: "JWT" })}.${b({ iss: SA.client_email, scope: "https://www.googleapis.com/auth/calendar.events", aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(data).sign(SA.private_key).toString("base64url");
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${data}.${sig}` }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { const e = new Error(`구글 서비스 계정 로그인 실패 ${r.status} ${j.error || ""}`); e.code = "sa"; throw e; }
  gtok = { t: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1e3 };
  return gtok.t;
}
async function gcal(calId, method, sub = "", body) {
  const r = await fetch(`${GCAL_HOST}/calendar/v3/calendars/${encodeURIComponent(calId)}/events${sub}`,
    { method, headers: { Authorization: `Bearer ${await gToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (method === "DELETE" && (r.status === 404 || r.status === 410)) return null;
  if (!r.ok) { const e = new Error(`구글 캘린더 ${method} ${r.status}`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
async function upsert(calId, gid, body, fresh) {
  if (fresh) { try { return await gcal(calId, "POST", "", { id: gid, ...body }); } catch (e) { if (e.status !== 409) throw e; } return gcal(calId, "PUT", "/" + gid, body); }
  try { return await gcal(calId, "PUT", "/" + gid, body); } catch (e) { if (e.status !== 404) throw e; }
  try { return await gcal(calId, "POST", "", { id: gid, ...body }); } catch (e) { if (e.status !== 409) throw e; return gcal(calId, "PUT", "/" + gid, body); }
}

// ---------- one round ----------
const tally = { rounds: 0, pushed: 0, deleted: 0, pulled: 0, conflicts: 0, errors: 0 };
let lastBeat = 0, lastErr = "";
async function round() {
  const raw = await call(DOC_URL, { headers: await fbHeaders() });
  const doc = val({ mapValue: { fields: raw.fields || {} } }), ev = doc.events && typeof doc.events === "object" ? doc.events : {};
  const gc = ev.gcal && typeof ev.gcal === "object" ? ev.gcal : {}, calId = /^[a-z0-9._-]{5,200}@group\.calendar\.google\.com$/.test(gc.calId || "") ? gc.calId : "";
  if (!calId) return { idle: true };
  const sets = {}, dels = [], evs = W.userEvents(ev), gdel = ev.gdel && typeof ev.gdel === "object" ? ev.gdel : {}, auto = gc.auto && typeof gc.auto === "object" ? { ...gc.auto } : {};
  let err = "";
  try {
    // 1) app → Google: deleted events, then changed/new events, then 근무·접종·검진
    for (const gid of Object.keys(gdel)) {
      if (!/^[a-v0-9]{5,1024}$/.test(gid)) continue;
      if (!Object.entries(evs).some(([id, e]) => W.gidOf(id) === gid && (e.g || e.gs))) { await gcal(calId, "DELETE", "/" + gid); tally.deleted++; }
      dels.push(`events.gdel.${gid}`);
    }
    for (const [id, e] of Object.entries(evs)) {
      if (!(e.gs === 1 || !e.g)) continue;
      const gid = W.gidOf(id);
      await upsert(calId, gid, W.gEvBody(e), !e.g); tally.pushed++;
      sets[`events.${id}.g`] = gid; if (e.gs === 1) dels.push(`events.${id}.gs`);
    }
    const want = W.gcalAuto(doc);
    for (const [gid, body] of Object.entries(want)) { const h = W.gHash(body); if (auto[gid] === h) continue; await upsert(calId, gid, body, !auto[gid]); auto[gid] = h; sets[`events.gcal.auto.${gid}`] = h; tally.pushed++; }
    for (const gid of Object.keys(auto)) if (!want[gid]) { await gcal(calId, "DELETE", "/" + gid); delete auto[gid]; dels.push(`events.gcal.auto.${gid}`); tally.deleted++; }

    // 2) Google → app: only what changed since the last look (sync token shared with the app)
    let st = typeof gc.st === "string" ? gc.st : "", page = "", items = [], next = "";
    for (let n = 0; n < 20; n++) {
      const q = new URLSearchParams({ maxResults: "250", showDeleted: st ? "true" : "false" });
      if (st) q.set("syncToken", st); if (page) q.set("pageToken", page);
      let r;
      try { r = await gcal(calId, "GET", "?" + q); }
      catch (e) { if (e.status === 410 && st) { st = ""; page = ""; items = []; n = -1; continue; } throw e; }
      items.push(...(r?.items || []));
      if (r?.nextPageToken) { page = r.nextPageToken; continue; }
      next = r?.nextSyncToken || ""; break;
    }
    const plan = W.gcalPullPlan(items, { ...ev, gcal: { ...gc, auto } });
    for (const g of plan.autoDel) dels.push(`events.gcal.auto.${g}`);
    for (const id of plan.del) { dels.push(`events.${id}`); sets[`events.trash.${id}`] = plan.trash[id]; for (const k of Object.keys(sets)) if (k.startsWith(`events.${id}.`)) delete sets[k]; for (let i = dels.length - 1; i >= 0; i--) if (dels[i].startsWith(`events.${id}.`)) dels.splice(i, 1); }
    // 한꺼번에 많이 지워졌으면 지우지 않고 앱에서 물어보게 적어만 둬요
    for (const id of plan.hold) sets[`events.gcal.hold.${id}`] = 1;
    for (const id of plan.unhold) dels.push(`events.gcal.hold.${id}`);
    for (const id of W.trashOld(ev.trash, Date.now())) if (!plan.trash[id]) dels.push(`events.trash.${id}`);
    for (const [id, e] of Object.entries(plan.set)) { sets[`events.${id}`] = e; for (const k of Object.keys(sets)) if (k.startsWith(`events.${id}.`)) delete sets[k]; }
    for (let i = dels.length - 1; i >= 0; i--) if (Object.keys(plan.set).some(id => dels[i].startsWith(`events.${id}.`))) dels.splice(i, 1);
    tally.pulled += plan.added + plan.changed + plan.gone;
    if (next && next !== gc.st && (items.length || !gc.st)) sets["events.gcal.st"] = next;   // nothing new: keep the old token (still good), no write
  } catch (e) {
    tally.errors++;
    err = e.code === "sa" ? "sa" : e.status === 404 || e.status === 403 ? "share" : "fail";
    console.log(`::warning::${e.message}`);
  }
  if (err !== (gc.srvErr || "")) { if (err) sets["events.gcal.srvErr"] = err; else dels.push("events.gcal.srvErr"); }
  const busy = Object.keys(sets).length + dels.length > 0;
  if (busy || Date.now() - lastBeat > BEAT) sets["events.gcal.srv"] = Date.now();
  if (await write(sets, dels, raw.updateTime)) { lastBeat = Date.now(); if (busy) console.log(`반영: 구글로 ${tally.pushed}, 구글에서 ${tally.pulled}, 지움 ${tally.deleted} (누적)`); }
  else tally.conflicts++;
  lastErr = err;
  return {};
}

const t0 = Date.now();
for (;;) {
  tally.rounds++; lastErr = "";
  try { const r = await round(); if (r.idle && tally.rounds === 1) console.log("앱 설정에 구글 캘린더 ID가 아직 없어요. 기다려요."); }
  catch (e) { tally.errors++; console.log(`::warning::${e.message}`); }
  if (ONCE && tally.conflicts && tally.rounds < 3) { tally.conflicts = 0; await sleep(3000); continue; }   // 그 사이 앱이 저장했으면 다시 한 번
  if (ONCE || Date.now() - t0 + INTERVAL > MAX_RUN) break;
  await sleep(lastErr ? INTERVAL * 5 : INTERVAL);
}
console.log(`끝: ${JSON.stringify(tally)}`);
if (ONCE && tally.errors) process.exit(1);   // 초록색 성공으로 보이지 않게
