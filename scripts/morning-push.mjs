// 오늘 할 일 알림: GitHub Actions(.github/workflows/morning-push.yml)가 한 시간마다 실행해요.
// 돌 때마다 가족 문서를 읽어서, 각 휴대폰이 고른 시간이 된 곳에 오늘 할 일·일정·아빠 근무를 웹 푸시로 보내요.
//
// 필요한 값: 저장소 Secret WOONG_FAMILY = 앱 설정의 가족 코드 (yw-xxxx-xxxx-xxxx).
// 알림 열쇠(VAPID)는 앱이 처음 알림을 켤 때 만들어서 가족 문서 events.pushKey 에 넣어 둬요.
// 휴대폰 구독은 events.push.<id> = { ep, p, a, at, dev, h: "07:00", sent: "YYYY-MM-DD", fl: 월요일 가계부 파일 안내 (마지막 내역 날이나 "1", 끄면 "") } 이에요. (보안 규칙을 바꾸지 않으려고 events 안에 둬요.)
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
  // 한 시간마다 돌아서, 실패로 끝내면 실패 메일이 계속 가요. 경고만 남기고 끝내요.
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
// 예약은 한 시간마다지만 GitHub 가 늦게 돌리기도 해요 (15분으로 해도 2시간쯤마다 돌았어요, 2026-12 실측).
// 그래서 한 번 돌 때 앞으로 LOOKAHEAD 안에 보낼 알림이 있으면 그 시각까지 기다렸다가 정확히 보내요. (공개 저장소라 기다리는 시간도 무료)
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
// 지금 한국 시각(UTC 필드로 읽어요). NOW=2026-12-01T07:05 로 바꿔 볼 수 있고, FAST_SLEEP=1 이면 기다리는 척만 하고 시계만 앞으로 가요 (시험용).
const T0 = Date.now(), BASE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(process.env.NOW || "") ? new Date(process.env.NOW + ":00Z").getTime() : T0 + 9 * 3600e3;
let skipped = 0;
const kstNow = () => new Date(BASE + (Date.now() - T0) + skipped);
const sleep = ms => process.env.FAST_SLEEP ? (skipped += ms, Promise.resolve()) : new Promise(r => setTimeout(r, ms));
const FORCE = !!process.env.FORCE;   // 시간과 상관없이 지금 모두에게 (수동 실행 시험용)
const WINDOW = 180;                   // 고른 시간부터 3시간 안에만 보내요. GitHub 가 오래 멈췄던 날 한참 늦은 알림은 건너뛰어요.
const LOOKAHEAD = 190;                // 앞으로 이만큼 안에 보낼 게 있으면 기다려요 (GitHub 실행 간격 최대 2시간 반쯤 + 여유)
const MAX_RUN = 5 * 60;               // 한 번 실행은 최대 5시간 (workflow timeout 330분 안)
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : "07:00";
const mins = d => d.getUTCHours() * 60 + d.getUTCMinutes();
// 이 휴대폰에 지금 보낼 차례면 그 회차의 날짜("YYYY-MM-DD")를, 아니면 null 을 돌려줘요.
// 23:30 처럼 늦게 고르면 자정을 넘겨 01:00 에 돌아도 전날 회차로 쳐요. sent 에 그 날짜를 적어서 하루 한 번만 보내요.
export function slot(s, now = kstNow()) {
  const at = hhmm(s.h).split(":").map(Number).reduce((h, m) => h * 60 + m), cur = mins(now);
  const late = (cur - at + 1440) % 1440;
  if (late >= WINDOW) return null;
  const day = ymd(new Date(now.getTime() - (cur < at ? 864e5 : 0)));
  return s.sent === day ? null : day;
}
// 아직 시간이 안 됐지만 LOOKAHEAD 안에 차례가 오면 남은 분을, 아니면 null.
export function waitFor(s, now = kstNow()) {
  const at = hhmm(s.h).split(":").map(Number).reduce((h, m) => h * 60 + m), cur = mins(now);
  const ahead = (at - cur + 1440) % 1440;
  if (ahead === 0 || ahead > LOOKAHEAD) return null;
  const day = ymd(new Date(now.getTime() + ahead * 60e3));
  return s.sent === day ? null : ahead;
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
const tally = { phones: 0, sent: 0, failed: 0, expired: 0, gone: 0, waited: 0 };
// One look at the family doc: send to every phone whose time has come. Returns minutes until the next phone's time (within LOOKAHEAD) or null.
async function once(first) {
  const auth = await signIn();
  const H = { Authorization: `Bearer ${auth.idToken}` };
  try {
    const now = kstNow();
    const raw = await call(DOC_URL, { headers: H });
    const doc = val({ mapValue: { fields: raw.fields || {} } });
    const all = Object.entries(doc.events?.push && typeof doc.events.push === "object" ? doc.events.push : {}).filter(([, s]) => s && typeof s === "object");
    // 같은 휴대폰(같은 주소)이 두 번 등록돼 있으면 가장 최근 것 하나만 써요.
    const byEp = new Map();
    for (const [id, s] of all) if (s.ep && (!byEp.has(s.ep) || (+s.at || 0) > (+byEp.get(s.ep)[1].at || 0))) byEp.set(s.ep, [id, s]);
    const keep = new Set([...byEp.values()].map(([id]) => id));
    const gone = all.filter(([id, s]) => !s.ep || !s.p || !s.a || !keep.has(id)).map(([id]) => id);
    const live = [...byEp.values()].filter(([, s]) => s.p && s.a);
    const subs = live.map(([id, s]) => [id, s, FORCE && first ? ymd(now) : slot(s, now)]).filter(x => x[2]);
    const next = FORCE ? null : live.map(([, s]) => waitFor(s, now)).filter(v => v != null).sort((a, b) => a - b)[0] ?? null;
    tally.phones = byEp.size;
    console.log(`${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} · 알림 켠 휴대폰 ${byEp.size}대 · 지금 보낼 곳 ${subs.length}대${next != null ? ` · 다음은 ${next}분 뒤` : ""}`);
    if (!subs.length) { if (gone.length && !DRY) { await patch(H, {}, gone); tally.gone += gone.length; } return next; }
    const k = doc.events.pushKey;
    if (!k?.x || !k?.y || !k?.d) { console.log("::warning::알림 열쇠(events.pushKey)가 없어요. 앱에서 알림을 다시 켜 주세요."); return null; }
    const vapid = { subject: APP_URL, publicKey: b64u(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, "base64url"), Buffer.from(k.y, "base64url")])), privateKey: k.d };
    // 보내기 전에 '보냄'부터 적어요. 이 기록이 안 되면 보내지 않아요 (못 적은 채 보내면 같은 알림이 또 가요).
    if (!DRY) await patch(H, Object.fromEntries(subs.map(([id, , day]) => [id, { sent: day }])), []);
    const msgs = {};
    for (const [id, s, day] of subs) {
      const file = typeof s.fl === "string" ? s.fl.slice(0, 10) : "", msg = msgs[day + file] ||= WOONG.digest(doc, day, file);   // fl: 월요일 가계부 파일 안내를 켠 휴대폰(아빠)만
      if (!process.env.GITHUB_ACTIONS) console.log(`${msg.title}\n${msg.body}\n`);   // 공개 기록에는 내용을 남기지 않아요
      const who = String(s.dev || "휴대폰").slice(0, 30);
      if (DRY) { console.log(`보낼 곳: ${who} · 알림 ${msg.body.split("\n").length}줄`); continue; }
      try {
        await webpush.sendNotification({ endpoint: s.ep, keys: { p256dh: s.p, auth: s.a } }, JSON.stringify(msg), { vapidDetails: vapid, TTL: 6 * 3600, urgency: "high" });
        tally.sent++; console.log(`보냈어요: ${who} · 알림 ${msg.body.split("\n").length}줄`);
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          // 휴대폰 쪽 알림 주소가 끝났어요 (크롬이 주소를 바꾸거나, 알림을 끄거나, 앱을 지웠을 때). 실패가 아니라 정리할 일이에요.
          // 지우면 그 휴대폰이 앱을 열 때 새 주소로 다시 등록되고, 그날 못 받은 알림은 다음 실행에서 가요.
          tally.expired++; gone.push(id);
          // 원인 찾기용 숫자만: 그 주소가 등록된 지 몇 시간 됐는지, 왜 새로 등록됐었는지 (내용·주소는 안 남겨요)
          const age = s.at ? Math.round((Date.now() - +s.at) / 36e5) : "?";
          console.log(`::warning::${who} 알림 주소가 만료됐어요 (등록 ${age}시간 뒤, ${String(s.why || "-").slice(0, 12)}). 이 휴대폰에서 앱을 한 번 열면 다시 연결돼요.`);
        } else {
          tally.failed++;
          console.log(`::warning::못 보냈어요: ${who} ${e.statusCode || ""} ${String(e.body || e.message).replace(/\s+/g, " ").slice(0, 160)}`);
        }
      }
    }
    if (gone.length && !DRY) await patch(H, {}, gone).then(() => { tally.gone += gone.length; console.log(`끝난 구독 ${gone.length}개를 지웠어요.`); }, e => console.log("끝난 구독을 못 지웠어요:", e.message));
    return next;
  } finally { await signOut(auth.idToken); }
}
async function main() {
  let first = true;
  try {
    for (;;) {
      const next = await once(first); first = false;
      const used = (kstNow() - BASE) / 60e3;
      if (next == null || used + next > MAX_RUN) break;
      console.log(`${next}분 기다렸다가 보낼게요.`);
      tally.waited += next;
      await sleep(next * 60e3 + 20e3);   // 정각을 살짝 넘겨서
    }
  } finally {
    // 기록 요약 (숫자만, 공개 기록이라 내용은 안 남겨요). 실행 목록의 주석으로도 보여요.
    console.log(`::notice::휴대폰 ${tally.phones}대 · 보냄 ${tally.sent} · 실패 ${tally.failed} · 만료 ${tally.expired} · 지운 구독 ${tally.gone} · 기다린 시간 ${tally.waited}분`);
  }
  // 진짜 실패(알림 서버 오류 등)만 빨간 실패로. 만료된 주소 정리는 실패 메일을 보내지 않아요.
  if (!DRY && tally.failed && !tally.sent) process.exitCode = 1;
}

if (MAIN) main().catch(e => { console.error(e.message || e); process.exit(1); });
