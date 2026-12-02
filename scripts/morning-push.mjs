// 오늘 할 일 알림: GitHub Actions(.github/workflows/morning-push.yml)가 15분마다 실행해요.
// 15분마다 가족 문서를 읽어서, 각 휴대폰이 고른 시간이 된 곳에 오늘 할 일·일정·아빠 근무를 웹 푸시로 보내요.
//
// 필요한 값: 저장소 Secret WOONG_FAMILY = 앱 설정의 가족 코드 (yw-xxxx-xxxx-xxxx).
// 알림 열쇠(VAPID)는 앱이 처음 알림을 켤 때 만들어서 가족 문서 events.pushKey 에 넣어 둬요.
// 휴대폰 구독은 events.push.<id> = { ep, p, a, at, dev, h: "07:00", sent: "YYYY-MM-DD" } 이에요. (보안 규칙을 바꾸지 않으려고 events 안에 둬요.)
//
// 로컬 확인: WOONG_FAMILY=yw-... DRY_RUN=1 node scripts/morning-push.mjs  (보내지 않고 내용만 찍어요. GitHub Actions 에서는 내용 대신 줄 수만 찍어요)
// NOW=2026-12-20T07:05 (한국 시각) 로 지금을 바꿔 볼 수 있어요. FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST 도 따라요.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import webpush from "web-push";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_URL = "https://leehc7381-prog.github.io/woong/";
const cfgText = readFileSync(join(ROOT, "firebase-config.js"), "utf8");
const cfg = k => (cfgText.match(new RegExp(`${k}:\\s*"([^"]+)"`)) || [])[1];
const API_KEY = process.env.FIREBASE_API_KEY || cfg("apiKey"), PROJECT = process.env.FIREBASE_PROJECT || cfg("projectId");
const CODE = (process.env.WOONG_FAMILY || "").trim();
const DRY = !!process.env.DRY_RUN;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST ? `http://${process.env.FIRESTORE_EMULATOR_HOST}` : "https://firestore.googleapis.com";
const DOC_URL = `${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/families/${CODE}`;

// 알림 내용 계산과 접종표는 앱과 같은 파일(woong-data.js)을 써요. 못 읽으면 접종 알림이 빠지니까 실패로 끝내요.
export const WOONG = (() => { const ctx = {}; vm.runInNewContext(readFileSync(join(ROOT, "woong-data.js"), "utf8"), ctx); if (!ctx.WOONG?.digest) throw new Error("woong-data.js 를 못 읽었어요"); return ctx.WOONG; })();
const MAIN = process.argv[1] === fileURLToPath(import.meta.url);

if (MAIN && !/^yw-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(CODE)) {
  // 15분마다 돌아서, 실패로 끝내면 실패 메일이 계속 가요. 경고만 남기고 끝내요.
  console.log("::warning::WOONG_FAMILY 가 비었거나 모양이 달라요. 저장소 Settings → Secrets and variables → Actions 에 가족 코드를 넣어 주세요.");
  process.exit(0);
}

// ---------- Firebase (anonymous sign-in, same as the app) ----------
async function call(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { "Content-Type": "application/json", Referer: APP_URL, ...(opt.headers || {}) } });
  const t = await r.text();
  // The URL holds the family code and the repo's Actions logs are public, so only the service name goes in the error.
  if (!r.ok) throw new Error(`${r.status} ${url.includes("identitytoolkit") ? "로그인" : "가족 문서"}: ${t.replaceAll(CODE, "***").slice(0, 300)}`);
  return t ? JSON.parse(t) : {};
}
const signIn = () => call(`${AUTH_HOST}/v1/accounts:signUp?key=${API_KEY}`, { method: "POST", body: JSON.stringify({ returnSecureToken: true }) });
const signOut = tok => call(`${AUTH_HOST}/v1/accounts:delete?key=${API_KEY}`, { method: "POST", body: JSON.stringify({ idToken: tok }) }).catch(() => {});

// Firestore REST values → plain JS
function val(v) {
  if (!v || typeof v !== "object") return null;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  return null;
}

// ---------- When to send (Korea time) ----------
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
// 지금 한국 시각. NOW=2026-12-01T07:05 로 바꿔 볼 수 있어요.
const NOW = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(process.env.NOW || "") ? new Date(process.env.NOW + ":00Z") : new Date(Date.now() + 9 * 3600e3);
const FORCE = !!process.env.FORCE;   // 시간과 상관없이 지금 모두에게 (수동 실행 시험용)
const WINDOW = 180;                   // 고른 시간부터 3시간 안에만 보내요. GitHub 가 오래 멈췄던 날 한참 늦은 알림은 건너뛰어요.
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : "07:00";
// 이 휴대폰에 지금 보낼 차례면 그 회차의 날짜("YYYY-MM-DD")를, 아니면 null 을 돌려줘요.
// 23:30 처럼 늦게 고르면 자정을 넘겨 01:00 에 돌아도 전날 회차로 쳐요. sent 에 그 날짜를 적어서 하루 한 번만 보내요.
export function slot(s, now = NOW) {
  const [h, m] = hhmm(s.h).split(":").map(Number), at = h * 60 + m, cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  const late = (cur - at + 1440) % 1440;
  if (late >= WINDOW) return null;
  const day = ymd(new Date(now.getTime() - (cur < at ? 864e5 : 0)));
  return s.sent === day ? null : day;
}

// ---------- Send ----------
const b64u = buf => Buffer.from(buf).toString("base64url");
const S = v => ({ stringValue: v });
async function patch(H, sets, dels) {
  // sets: { "<id>": { field: value } } under events.push, dels: ids to remove. One write.
  const paths = [...Object.entries(sets).flatMap(([id, f]) => Object.keys(f).map(k => `events.push.${id}.${k}`)), ...dels.map(id => `events.push.${id}`)];
  if (!paths.length) return;
  const q = paths.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
  const push = Object.fromEntries(Object.entries(sets).map(([id, f]) => [id, { mapValue: { fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, S(v)])) } }]));
  await call(`${DOC_URL}?${q}&currentDocument.exists=true`, { method: "PATCH", headers: H, body: JSON.stringify({ fields: { events: { mapValue: { fields: { push: { mapValue: { fields: push } } } } } } }) });
}
async function main() {
  const auth = await signIn();
  const H = { Authorization: `Bearer ${auth.idToken}` };
  try {
    const raw = await call(DOC_URL, { headers: H });
    const doc = val({ mapValue: { fields: raw.fields || {} } });
    const all = Object.entries(doc.events?.push && typeof doc.events.push === "object" ? doc.events.push : {}).filter(([, s]) => s && typeof s === "object");
    // 같은 휴대폰(같은 주소)이 두 번 등록돼 있으면 가장 최근 것 하나만 써요.
    const byEp = new Map();
    for (const [id, s] of all) if (s.ep && (!byEp.has(s.ep) || (+s.at || 0) > (+byEp.get(s.ep)[1].at || 0))) byEp.set(s.ep, [id, s]);
    const keep = new Set([...byEp.values()].map(([id]) => id));
    const gone = all.filter(([id, s]) => !s.ep || !s.p || !s.a || !keep.has(id)).map(([id]) => id);
    const subs = [...byEp.values()].filter(([, s]) => s.p && s.a).map(([id, s]) => [id, s, FORCE ? ymd(NOW) : slot(s)]).filter(x => x[2]);
    console.log(`${pad(NOW.getUTCHours())}:${pad(NOW.getUTCMinutes())} · 알림 켠 휴대폰 ${byEp.size}대 중 지금 보낼 곳 ${subs.length}대`);
    if (!subs.length) { if (gone.length && !DRY) await patch(H, {}, gone); return; }
    const k = doc.events.pushKey;
    if (!k?.x || !k?.y || !k?.d) { console.log("::warning::알림 열쇠(events.pushKey)가 없어요. 앱에서 알림을 다시 켜 주세요."); return; }
    const vapid = { subject: APP_URL, publicKey: b64u(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, "base64url"), Buffer.from(k.y, "base64url")])), privateKey: k.d };
    // 보내기 전에 '보냄'부터 적어요. 이 기록이 안 되면 보내지 않아요 (못 적은 채 보내면 15분마다 같은 알림이 또 가요).
    if (!DRY) await patch(H, Object.fromEntries(subs.map(([id, , day]) => [id, { sent: day }])), []);
    const msgs = {};
    let ok = 0;
    for (const [id, s, day] of subs) {
      const msg = msgs[day] ||= WOONG.digest(doc, day);
      if (!process.env.GITHUB_ACTIONS) console.log(`${msg.title}\n${msg.body}\n`);   // 공개 기록에는 내용을 남기지 않아요
      const who = String(s.dev || "휴대폰").slice(0, 30);
      if (DRY) { console.log(`보낼 곳: ${who} · 알림 ${msg.body.split("\n").length}줄`); continue; }
      try {
        await webpush.sendNotification({ endpoint: s.ep, keys: { p256dh: s.p, auth: s.a } }, JSON.stringify(msg), { vapidDetails: vapid, TTL: 6 * 3600, urgency: "high" });
        ok++; console.log(`보냈어요: ${who} · 알림 ${msg.body.split("\n").length}줄`);
      } catch (e) {
        console.log("못 보냈어요:", who, e.statusCode || "", String(e.body || e.message).slice(0, 200));
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(id);   // 휴대폰이 알림을 끄거나 앱을 지웠어요
      }
    }
    if (gone.length && !DRY) await patch(H, {}, gone).then(() => console.log(`끝난 구독 ${gone.length}개를 지웠어요.`), e => console.log("끝난 구독을 못 지웠어요:", e.message));
    if (!DRY && !ok && subs.some(([id]) => !gone.includes(id))) process.exitCode = 1;
  } finally { await signOut(auth.idToken); }
}

if (MAIN) main().catch(e => { console.error(e.message || e); process.exit(1); });
