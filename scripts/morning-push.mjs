// 아침 알림: 매일 아침 GitHub Actions(.github/workflows/morning-push.yml)가 실행해요.
// 15분마다 가족 문서를 읽어서, 각 휴대폰이 고른 시간이 된 곳에 오늘 할 일·일정·아빠 근무를 웹 푸시로 보내요.
//
// 필요한 값: 저장소 Secret WOONG_FAMILY = 앱 설정의 가족 코드 (yw-xxxx-xxxx-xxxx).
// 알림 열쇠(VAPID)는 앱이 처음 알림을 켤 때 만들어서 가족 문서 events.pushKey 에 넣어 둬요.
// 휴대폰 구독은 events.push.<id> = { ep, p, a, at, dev, h: "07:00", sent: "YYYY-MM-DD" } 이에요. (보안 규칙을 바꾸지 않으려고 events 안에 둬요.)
//
// 로컬 확인: WOONG_FAMILY=yw-... DRY_RUN=1 node scripts/morning-push.mjs  (보내지 않고 내용만 찍어요. GitHub Actions 에서는 내용 대신 줄 수만 찍어요)
// TODAY=2026-12-20 으로 날짜를 바꿔 볼 수 있어요. FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST 도 따라요.
import { readFileSync } from "node:fs";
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

if (!/^yw-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(CODE)) {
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

// ---------- Dates in Korea time ----------
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const ymdOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
// 지금 한국 시각. NOW=2026-12-01T07:05 로 바꿔 볼 수 있어요.
const NOW = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(process.env.NOW || "") ? new Date(process.env.NOW + ":00Z") : new Date(Date.now() + 9 * 3600e3);
const TODAY = ymdOk(process.env.TODAY) ? process.env.TODAY : ymd(NOW);
const NOW_MIN = NOW.getUTCHours() * 60 + NOW.getUTCMinutes();
const FORCE = !!process.env.FORCE;   // 시간과 상관없이 지금 모두에게 (수동 실행 시험용)
// 각 휴대폰이 고른 시간(h, 기본 07:00)이 지났고 오늘 아직 안 보냈으면 보내요. 3시간 넘게 지났으면 (GitHub 가 오래 멈췄던 날) 건너뛰어요.
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : "07:00";
export function due(s, nowMin = NOW_MIN, today = TODAY) {
  const [h, m] = hhmm(s.h).split(":").map(Number), at = h * 60 + m;
  return s.sent !== today && nowMin >= at && nowMin < at + 180;
}
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const str = (v, max = 200) => (typeof v === "string" ? v.trim() : "").slice(0, max);

// ---------- Vaccines: read the same tables the app uses, straight from index.html ----------
function vaxTables() {
  try {
    const html = readFileSync(join(ROOT, "index.html"), "utf8");
    const vac = html.match(/const VAC = (\{[\s\S]*?\n\});/)[1];
    const doses = html.match(/const VDOSES = (\[[\s\S]*?\n\]\.map\([^\n]*\));/)[1];
    const check = html.match(/const CHECK_EV = (\[[^\n]*\]);/)[1];
    return new Function(`return { VAC: ${vac}, VDOSES: ${doses}, CHECK_EV: ${check} };`)();
  } catch (e) {
    console.warn("예방접종 표를 index.html 에서 못 읽었어요. 접종 알림은 빼고 보내요.", e.message);
    return null;
  }
}

// ---------- What today looks like (mirrors the app's 오늘 할 일 card) ----------
const SHIFT_CYCLE = ["주간", "야간", "비번", "휴무"];
const WHO = { mom: "엄마", dad: "아빠", baby: "영웅이" };
const DUE = "2026-12-15";
export function digest(doc, today = TODAY) {
  const ev = doc.events && typeof doc.events === "object" ? doc.events : {};
  const vax = doc.vax && typeof doc.vax === "object" ? doc.vax : {};
  const todo = ev.todo && typeof ev.todo === "object" ? ev.todo : {};
  const birthSet = ymdOk(doc.birthDate), birth = birthSet ? doc.birthDate : DUE;
  const t = parse(today), lines = [];

  // 아빠 근무
  const sh = ev.shift && typeof ev.shift === "object" ? ev.shift : {};
  if (sh.off !== true) {
    const a = ymdOk(sh.a) ? sh.a : "2026-11-29", n = Math.round((t - parse(a)) / 864e5);
    const o = str((sh.o || {})["d" + today.replace(/-/g, "")], 8);
    lines.push(`👷 아빠 ${o || SHIFT_CYCLE[((n % 4) + 4) % 4]}`);
  }

  // 캘린더 일정 (오늘 걸친 것). 홈에서 이미 체크한 건 빼요.
  const mark = id => ("k" + today.replace(/-/g, "") + String(id).replace(/[^a-z0-9]/gi, "")).slice(0, 30);
  const cal = [];
  for (const [id, e] of Object.entries(ev)) {
    if (!e || typeof e !== "object" || !ymdOk(e.d) || !str(e.title, 60)) continue;
    const end = ymdOk(e.d2) && e.d2 > e.d ? e.d2 : e.d;
    if (e.d > today || end < today || todo[mark(id)]?.done) continue;
    const tm = /^\d{2}:\d{2}$/.test(e.t || "") ? e.t : "";
    cal.push({ tm, s: `📅 ${tm ? tm + " " : ""}${str(e.title, 60)}${WHO[e.who] ? ` (${WHO[e.who]})` : ""}` });
  }
  cal.sort((a, b) => (a.tm || "99").localeCompare(b.tm || "99"));

  // 예방접종·영유아검진 (그날이 접종일인 것만)
  const tb = vaxTables(), est = birthSet ? "" : " (예정일 기준)";
  if (tb) {
    const b = parse(birth), on = ([m, d]) => ymd(new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + m, b.getUTCDate() + d)));
    const due = tb.VDOSES.filter(d => d.kind !== "o" && vax[d.id] !== "skip" && on(d.cal) === today);
    const left = due.filter(d => !ymdOk(vax[d.id]));
    if (left.length) {
      const byN = {};
      for (const d of left) (byN[d.n] ||= []).push(tb.VAC[d.v][0]);
      cal.push({ s: "💉 " + Object.entries(byN).sort((a, b) => +b[0] - +a[0]).map(([n, nm]) => `${nm.join("·")}${+n ? ` ${n}차` : ""}`).join(", ") + est });
    }
    for (const [id, m, d, title] of tb.CHECK_EV) if (on([m, d]) === today && !ymdOk(vax[id])) cal.push({ s: `🩺 ${title}${est}` });
  }

  // 오늘 할 일: 날짜가 붙은 것 중 아직 안 한 것 (어제 못 한 것도 남아 있어요)
  const items = Object.values(todo).filter(v => v && !v.c && !v.done && str(v.x, 80) && ymdOk(v.d) && v.d <= today)
    .sort((a, b) => (+a.at || 0) - (+b.at || 0)).map(v => `☐ ${str(v.x, 80)}${v.d < today ? " (밀린 일)" : ""}`);
  const later = Object.values(todo).filter(v => v && !v.c && !v.done && str(v.x, 80) && (!ymdOk(v.d) || v.d > today)).length;

  const body = [...cal.map(c => c.s), ...items];
  const MAX = 7, shown = body.slice(0, MAX);
  if (body.length > MAX) shown.push(`…그리고 ${body.length - MAX}개 더`);
  if (!body.length) shown.push("오늘 정해 둔 일정이나 할 일은 없어요.");
  if (later) shown.push(`그 밖의 할 일 ${later}개`);
  if (!birthSet && today < DUE) shown.push(`👶 영웅이 예정일까지 D-${Math.round((parse(DUE) - t) / 864e5)}`);
  return {
    title: `오늘 할 일 · ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 (${DOW[t.getUTCDay()]})`,
    body: [...lines, ...shown].join("\n"),
    tag: "yw-today", url: "./",
  };
}

// ---------- Send ----------
const b64u = buf => Buffer.from(buf).toString("base64url");
async function main() {
  const auth = await signIn();
  const H = { Authorization: `Bearer ${auth.idToken}` };
  try {
    const raw = await call(DOC_URL, { headers: H });
    const doc = val({ mapValue: { fields: raw.fields || {} } });
    const all = Object.entries(doc.events?.push && typeof doc.events.push === "object" ? doc.events.push : {});
    const subs = all.filter(([, s]) => s && (FORCE || due(s)));
    console.log(`${pad(Math.floor(NOW_MIN / 60))}:${pad(NOW_MIN % 60)} · 알림 켠 휴대폰 ${all.length}대 중 지금 보낼 곳 ${subs.length}대`);
    if (!subs.length) return;
    const msg = digest(doc);
    // 저장소가 공개라 GitHub Actions 기록도 누구나 볼 수 있어요. 그래서 거기서는 할 일·일정 내용을 찍지 않고 줄 수만 찍어요.
    if (process.env.GITHUB_ACTIONS) console.log(`알림 내용 ${msg.body.split("\n").length}줄을 만들었어요.`);
    else console.log(`${msg.title}\n${msg.body}\n`);
    const k = doc.events.pushKey;
    if (!k?.x || !k?.y || !k?.d) { console.log("알림 열쇠(events.pushKey)가 없어요. 앱에서 알림을 다시 켜 주세요."); return; }
    const vapid = { subject: APP_URL, publicKey: b64u(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, "base64url"), Buffer.from(k.y, "base64url")])), privateKey: k.d };
    const gone = [], sent = [];
    let ok = 0;
    for (const [id, s] of subs) {
      if (!s?.ep || !s?.p || !s?.a) { gone.push(id); continue; }
      const who = str(s.dev, 30) || "휴대폰";
      if (DRY) { console.log("보낼 곳:", who); continue; }
      try {
        await webpush.sendNotification({ endpoint: s.ep, keys: { p256dh: s.p, auth: s.a } }, JSON.stringify(msg), { vapidDetails: vapid, TTL: 6 * 3600, urgency: "high" });
        ok++; sent.push(id); console.log("보냈어요:", who);
      } catch (e) {
        console.log("못 보냈어요:", who, e.statusCode || "", String(e.body || e.message).slice(0, 200));
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(id);   // 휴대폰이 알림을 끄거나 앱을 지웠어요
      }
    }
    // 보낸 휴대폰엔 오늘 날짜(sent)를 적어서 15분 뒤에 또 보내지 않게 하고, 끝난 구독은 지워요. 한 번에 써요.
    if ((gone.length || sent.length) && !DRY) {
      const paths = [...sent.map(id => `events.push.${id}.sent`), ...gone.map(id => `events.push.${id}`)];
      const q = paths.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
      const push = Object.fromEntries(sent.map(id => [id, { mapValue: { fields: { sent: { stringValue: TODAY } } } }]));
      const body = { fields: { events: { mapValue: { fields: { push: { mapValue: { fields: push } } } } } } };
      await call(`${DOC_URL}?${q}&currentDocument.exists=true`, { method: "PATCH", headers: H, body: JSON.stringify(body) })
        .then(() => console.log(`기록했어요: 보냄 ${sent.length}, 끝난 구독 지움 ${gone.length}`), e => { console.log("보낸 기록을 못 남겼어요:", e.message); process.exitCode = 1; });
    }
    if (!DRY && !ok && subs.length > gone.length) process.exitCode = 1;
  } finally { await signOut(auth.idToken); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message || e); process.exit(1); });
