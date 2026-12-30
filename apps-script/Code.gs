// 지한이 육아노트 ↔ 구글 캘린더 '지한이' 자동 동기화 (구글 앱스 스크립트, 10분마다)
// 넣는 방법: 저장소 README 의 "자동 동기화". 가족 코드는 여기 말고 프로젝트 설정 → 스크립트 속성 WOONG_FAMILY 에 넣어요.
// 이 파일은 scripts/build-apps-script.mjs 가 만들어요.
const API_KEY_ = "AIzaSyCfE8xyGrv9GRCjCXoM4Z9Yc1JYRGwWltA", PROJECT_ = "woong-cb156", APP_URL_ = "https://leehc7381-prog.github.io/woong/";   // 앱과 같은 공개 값

// 처음 한 번 실행: 가족 코드를 확인하고 한 번 맞춰 본 뒤, 잘 되면 10분마다 돌게 예약해요. 다시 실행해도 예약은 하나만 남아요.
function start() {
  familyCode_();
  const r = run_();
  if (r.idle) throw new Error("앱 설정에 구글 캘린더 ID가 아직 없어요. 앱에서 먼저 넣고 다시 실행해 주세요.");
  if (r.err) throw new Error(ERR_TEXT_[r.err] + " 고친 뒤 start 를 다시 실행해 주세요.");
  stop();
  ScriptApp.newTrigger("sync").timeBased().everyMinutes(10).create();
  console.log("다 됐어요! 이제 10분마다 저절로 맞춰요. 앱 설정에 '자동 동기화 켜짐'이 보이면 끝이에요.");
}
// 끄기: 예약을 지워요.
function stop() { ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "sync").forEach(t => ScriptApp.deleteTrigger(t)); }
// 10분마다 구글이 실행해요.
function sync() { run_(); }

const ERR_TEXT_ = {
  share: "이 구글 계정이 '지한이' 캘린더를 고칠 수 없어요. 캘린더를 만든 계정으로 이 스크립트를 만들었는지 확인해 주세요.",
  fail: "구글 캘린더와 맞추다가 실패했어요. 위에 찍힌 내용을 확인해 주세요.",
};
const FIRE_LIMIT_ = 4 * 60e3;   // 한 번 실행은 6분까지라, 4분이 지나면 한 데까지 적고 다음 번에 이어서 해요
const BEAT_ = 25 * 60e3;        // 바뀐 게 없어도 이만큼 지나면 '살아 있음'(events.gcal.srv)을 적어요

function familyCode_() {
  const c = (PropertiesService.getScriptProperties().getProperty("WOONG_FAMILY") || "").trim();
  if (!/^yw-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(c)) throw new Error("프로젝트 설정 → 스크립트 속성에 WOONG_FAMILY(앱 설정의 가족 코드)를 넣어 주세요.");
  return c;
}
// 겹쳐 돌지 않게 한 번에 하나만. 그 사이 앱이 저장했으면 새로 읽어서 다시 해요 (세 번까지).
function run_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return {};
  try {
    for (let i = 0; i < 3; i++) { const r = round_(familyCode_()); if (!r.conflict) return r; Utilities.sleep(2000); }
    console.log("앱이 계속 저장하는 중이라 다음 번에 다시 해요.");
    return {};
  } finally { lock.releaseLock(); }
}

// ---------- 요청 ----------
function http_(method, url, headers, body, form) {
  const o = { method: method.toLowerCase(), headers, muteHttpExceptions: true };
  if (form) o.payload = form; else if (body) { o.contentType = "application/json"; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, o), t = r.getContentText();
  let json = null; try { json = t ? JSON.parse(t) : null; } catch (e) {}
  return { status: r.getResponseCode(), json };
}

// ---------- 가족 문서 (앱과 똑같이 익명 로그인) ----------
// 돌 때마다 새 익명 사용자를 만들지 않게, 로그인 값을 스크립트 속성에 두고 다시 써요.
function fbToken_() {
  const P = PropertiesService.getScriptProperties(), now = Date.now(), H = { Referer: APP_URL_ };
  let s = {}; try { s = JSON.parse(P.getProperty("FB_LOGIN") || "{}"); } catch (e) {}
  if (s.t && s.exp > now + 10 * 60e3) return s.t;
  let r = s.r ? http_("POST", `https://securetoken.googleapis.com/v1/token?key=${API_KEY_}`, H, null, { grant_type: "refresh_token", refresh_token: s.r }) : null;
  if (r && r.status === 200) s = { t: r.json.id_token, r: r.json.refresh_token, exp: now + (+r.json.expires_in || 3600) * 1e3 };
  else {
    r = http_("POST", `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY_}`, H, { returnSecureToken: true });
    if (r.status !== 200) throw new Error(`가족 저장소 로그인 실패 ${r.status}`);
    s = { t: r.json.idToken, r: r.json.refreshToken, exp: now + (+r.json.expiresIn || 3600) * 1e3 };
  }
  P.setProperty("FB_LOGIN", JSON.stringify(s));
  return s.t;
}
const docUrl_ = code => `https://firestore.googleapis.com/v1/projects/${PROJECT_}/databases/(default)/documents/families/${code}`;
function val_(v) {
  if (!v || typeof v !== "object") return null;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val_(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val_);
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  return null;
}
function enc_(v) {
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (v && typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, enc_(x)])) } };
  return { nullValue: null };
}
const seg_ = s => /^[A-Za-z_][A-Za-z_0-9]*$/.test(s) ? s : "`" + s.replace(/[`\\]/g, "\\$&") + "`";
// sets: { "events.x.y": 값 }, dels: ["events.x"]. 우리가 읽은 뒤에 아무도 안 고쳤을 때만 한 번에 써요. 고쳤으면 false.
function write_(code, sets, dels, updateTime) {
  const paths = [...Object.keys(sets), ...dels];
  if (!paths.length) return true;
  const root = {};
  for (const [path, v] of Object.entries(sets)) {
    const parts = path.split("."); let o = root;
    for (const p of parts.slice(0, -1)) o = (o[p] = o[p] || {});
    o[parts[parts.length - 1]] = v;
  }
  const name = docUrl_(code).split("/v1/")[1], w = { update: { name, fields: enc_(root).mapValue.fields }, updateMask: { fieldPaths: paths.map(p => p.split(".").map(seg_).join(".")) }, currentDocument: { updateTime } };
  const r = http_("POST", `https://firestore.googleapis.com/v1/projects/${PROJECT_}/databases/(default)/documents:commit`, { Authorization: `Bearer ${fbToken_()}`, Referer: APP_URL_ }, { writes: [w] });
  if (r.status === 200) return true;
  if (r.json && r.json.error && /FAILED_PRECONDITION|ABORTED/.test(r.json.error.status)) return false;
  throw new Error(`가족 문서 쓰기 실패 ${r.status}`);
}

// ---------- 구글 캘린더 (이 스크립트를 만든 사람의 권한. 앱에 적힌 '지한이' 캘린더만 불러요) ----------
function gcal_(calId, method, sub, body) {
  const r = http_(method, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events${sub || ""}`, { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` }, body);
  if (method === "DELETE" && (r.status === 404 || r.status === 410)) return null;
  if (r.status >= 300) {
    const er = (r.json && r.json.error) || {}, why = ((er.errors || [])[0] || {}).reason || er.status || "";
    const e = new Error(`구글 캘린더 ${method} ${r.status} ${why}`); e.status = r.status; e.why = why; throw e;
  }
  return r.json;
}
function upsert_(calId, gid, body, fresh) {
  const tryPost = () => gcal_(calId, "POST", "", { id: gid, ...body }), put = () => gcal_(calId, "PUT", "/" + gid, body);
  if (!fresh) { try { return put(); } catch (e) { if (e.status !== 404) throw e; } }
  try { return tryPost(); } catch (e) { if (e.status !== 409) throw e; }
  return put();
}

// ---------- 한 번 맞추기 ----------
function round_(code) {
  const W = globalThis.WOONG, t0 = Date.now(), n = { up: 0, del: 0, down: 0 };
  const raw = http_("GET", docUrl_(code), { Authorization: `Bearer ${fbToken_()}`, Referer: APP_URL_ });
  if (raw.status === 404) throw new Error("이 가족 코드로 된 기록이 없어요. WOONG_FAMILY 를 다시 확인해 주세요.");
  if (raw.status !== 200) throw new Error(`가족 문서 읽기 실패 ${raw.status}`);
  const doc = val_({ mapValue: { fields: raw.json.fields || {} } }), obj = x => x && typeof x === "object" ? x : {}, ev = obj(doc.events);
  const gc = obj(ev.gcal), calId = /^[a-z0-9._-]{5,200}@group\.calendar\.google\.com$/.test(gc.calId || "") ? gc.calId : "";
  if (!calId) { console.log("앱 설정에 구글 캘린더 ID가 아직 없어요."); return { idle: true }; }
  const sets = {}, evs = W.userEvents(ev), gdel = obj(ev.gdel), auto = { ...obj(gc.auto) };
  let dels = [], err = "", part = false;
  const late = () => part = part || Date.now() - t0 > FIRE_LIMIT_;
  // 일정 하나를 통째로 쓰거나 지울 때, 그 아래 칸(g, gs)을 따로 쓰던 건 빼요 (같은 자리를 두 번 쓰면 저장이 거절돼요)
  const whole = id => { for (const k of Object.keys(sets)) if (k.startsWith(`events.${id}.`)) delete sets[k]; dels = dels.filter(k => !k.startsWith(`events.${id}.`)); };
  try {
    // 1) 앱 → 구글: 지운 일정, 새로 넣거나 고친 일정, 아빠 근무·접종·검진
    for (const gid of Object.keys(gdel)) {
      if (!/^[a-v0-9]{5,1024}$/.test(gid) || late()) continue;
      if (!Object.entries(evs).some(([id, e]) => W.gidOf(id) === gid && (e.g || e.gs))) { gcal_(calId, "DELETE", "/" + gid); n.del++; }
      dels.push(`events.gdel.${gid}`);
    }
    for (const [id, e] of Object.entries(evs)) {
      if (!(e.gs === 1 || !e.g) || late()) continue;
      const gid = W.gidOf(id);
      upsert_(calId, gid, W.gEvBody(e), !e.g); n.up++;
      sets[`events.${id}.g`] = gid; if (e.gs === 1) dels.push(`events.${id}.gs`);
    }
    const want = W.gcalAuto(doc);
    for (const [gid, body] of Object.entries(want)) {
      const h = W.gHash(body); if (auto[gid] === h || late()) continue;
      upsert_(calId, gid, body, !auto[gid]); auto[gid] = h; sets[`events.gcal.auto.${gid}`] = h; n.up++;
    }
    for (const gid of Object.keys(auto)) if (!want[gid] && !late()) { gcal_(calId, "DELETE", "/" + gid); delete auto[gid]; dels.push(`events.gcal.auto.${gid}`); n.del++; }

    // 2) 구글 → 앱: 지난번 뒤로 바뀐 것만 (동기화 토큰은 앱과 같이 써요)
    if (!late()) {
      let st = typeof gc.st === "string" ? gc.st : "", page = "", items = [], next = "";
      for (let i = 0; i < 20; i++) {
        const q = Object.entries({ maxResults: "250", showDeleted: st ? "true" : "false", syncToken: st, pageToken: page }).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
        let r;
        try { r = gcal_(calId, "GET", "?" + q); }
        catch (e) { if (e.status === 410 && st) { st = ""; page = ""; items = []; i = -1; continue; } throw e; }
        items.push(...((r && r.items) || []));
        if (r && r.nextPageToken) { page = r.nextPageToken; continue; }
        next = (r && r.nextSyncToken) || ""; break;
      }
      const plan = W.gcalPullPlan(items, { ...ev, gcal: { ...gc, auto } });
      for (const g of plan.autoDel) { delete sets[`events.gcal.auto.${g}`]; dels.push(`events.gcal.auto.${g}`); }
      for (const id of plan.del) { whole(id); dels.push(`events.${id}`); sets[`events.trash.${id}`] = plan.trash[id]; }
      // 한꺼번에 많이 지워졌으면 지우지 않고 앱에서 물어보게 적어만 둬요
      for (const id of plan.hold) sets[`events.gcal.hold.${id}`] = 1;
      for (const id of plan.unhold) dels.push(`events.gcal.hold.${id}`);
      for (const id of W.trashOld(ev.trash, Date.now())) if (!plan.trash[id]) dels.push(`events.trash.${id}`);
      for (const [id, e] of Object.entries(plan.set)) { whole(id); sets[`events.${id}`] = e; }
      n.down = plan.added + plan.changed + plan.gone;
      if (next && next !== gc.st && (items.length || !gc.st)) sets["events.gcal.st"] = next;
    }
  } catch (e) {
    if (!e.status) throw e;   // 구글 캘린더가 준 답이 아니면(코드 오류·인터넷) 그대로 실패로 남겨요
    err = (e.status === 404 || e.status === 403) && !/limit|quota|notConfigured|SERVICE_DISABLED/i.test(e.why) ? "share" : "fail";
    console.warn(e.message);
  }
  if (err !== (gc.srvErr || "")) { if (err) sets["events.gcal.srvErr"] = err; else dels.push("events.gcal.srvErr"); }
  dels = [...new Set(dels)];
  if (Object.keys(sets).length + dels.length || !(+gc.srv > Date.now() - BEAT_)) sets["events.gcal.srv"] = Date.now();
  if (gc.srvV !== 2) sets["events.gcal.srvV"] = 2;   // 이 스크립트의 계산 방식 (직접 적은 접종·검진과 겹치는 자동 일정을 빼요)
  if (!write_(code, sets, dels, raw.json.updateTime)) return { conflict: true };
  console.log(`구글로 ${n.up}개, 구글에서 ${n.down}개, 구글에서 지움 ${n.del}개${part ? " (남은 것은 다음 번에)" : ""}`);
  return { err };
}

// ========== 여기부터는 앱의 woong-data.js 그대로 ==========
// 지한이노트에서 앱(index.html)과 알림 작업(scripts/morning-push.mjs)이 같이 쓰는 값과 "오늘 할 일" 계산.
// 여기만 고치면 앱 화면과 알림이 같이 바뀌어요. 브라우저에서는 <script src>, Node 에서는 vm 으로 읽어요.
// 고친 뒤에는 node scripts/test-digest.mjs 로 확인해요 (PR 마다 자동으로도 돌아요).
globalThis.WOONG = (() => {
  "use strict";
  const DUE = "2026-12-15";              // 지한이 예정일 (생일을 넣기 전까지 접종·검진 날짜 기준)
  const SHIFT_ANCHOR = "2026-11-29";     // 아빠 4조 2교대: 이날이 주간
  const SHIFT_CYCLE = ["주간", "야간", "비번", "휴무"];

  // 예방접종: 질병관리청 표준예방접종일정(어린이) + 많이 맞는 선택 접종
  const VAC = {
    bcg: ["BCG", "결핵 (BCG)"], hepb: ["B형간염", "B형간염 (HepB)"], dtap: ["DTaP", "디프테리아·파상풍·백일해 (DTaP)"], ipv: ["폴리오", "폴리오 (IPV)"],
    hib: ["Hib", "b형 헤모필루스 인플루엔자 (Hib)"], pcv: ["폐렴구균", "폐렴구균 (PCV)"], rv: ["로타", "로타바이러스 (RV)"], flu: ["독감", "인플루엔자 (독감)"],
    mmr: ["MMR", "홍역·유행성이하선염·풍진 (MMR)"], var: ["수두", "수두 (VAR)"], hepa: ["A형간염", "A형간염 (HepA)"], je: ["일본뇌염", "일본뇌염 (JE)"], men: ["수막구균", "수막구균 (MenACWY)"],
    rsv: ["RSV", "RSV 예방 항체주사 (베이포투스 등)"],
  };
  // [id, vaccine, dose (0 = one time), from [months, days], to [months, days], n national | c national, only for some | o optional (paid), note, calendar day]
  const VDOSES = [
    ["hepb1", "hepb", 1, [0, 0], [0, 1], "n", "태어나고 24시간 안에, 보통 분만한 병원에서 맞아요. 엄마가 B형간염 양성이면 12시간 안에 면역글로불린도 같이 맞아요."],
    ["bcg1", "bcg", 0, [0, 0], [0, 28], "n", "생후 4주 안에. 피내용(주사)은 무료예요. 경피용(도장식)은 유료(7만 원쯤)로 고를 수 있어요. 피내용 놓는 곳이 적어서 미리 물어보고 가요.", [0, 7]],
    ["rsv1", "rsv", 0, [0, 0], [0, 7], "o", "유료 선택(광주 47만~60만 원, 2026년 9월). 겨울(10~3월)에 태어나면 생후 1주 안에 한 번 맞혀요. 백신이 아니라 항체주사라 5개월쯤 지켜 줘요. 출산 병원·소아과에 재고와 가격을 물어보세요. 국가·광주 지원은 없어요."],
    ["hepb2", "hepb", 2, [1, 0], [2, 0], "c", "생후 1개월. 2·4·6개월에 6가 혼합백신(무료)으로 맞으면 이건 안 맞아요. 소아과에서 6가로 맞기로 했으면 '해당 없음'을 눌러 주세요. 엄마가 B형간염 양성이면 꼭 맞아요."],
    ["dtap1", "dtap", 1, [2, 0], [3, 0], "n", "생후 2개월. 6가 혼합백신(무료)이면 DTaP·폴리오·Hib에 B형간염까지 한 대로 맞아요. 맞은 날 DTaP·폴리오·Hib 세 개를 '맞았어요'로 눌러 주세요."], ["ipv1", "ipv", 1, [2, 0], [3, 0], "n", "생후 2개월"],
    ["hib1", "hib", 1, [2, 0], [3, 0], "n", "생후 2개월"], ["pcv1", "pcv", 1, [2, 0], [3, 0], "n", "생후 2개월. 더 많은 종류를 막는 상위 백신으로 바꾸면 차액을 내요. 소아과에 물어보세요."],
    ["rv1", "rv", 1, [2, 0], [3, 0], "n", "생후 2개월. 1차는 생후 15주 전에 맞아야 해요. 로타릭스는 2번, 로타텍은 3번 먹는 백신이에요."],
    ["men1", "men", 0, [2, 0], [24, 0], "o", "유료 선택 접종이에요. 제품에 따라 생후 2개월부터 여러 번 맞아요. 맞을지 소아과와 상의해 보세요."],
    ["dtap2", "dtap", 2, [4, 0], [5, 0], "n", "생후 4개월"], ["ipv2", "ipv", 2, [4, 0], [5, 0], "n", "생후 4개월"],
    ["hib2", "hib", 2, [4, 0], [5, 0], "n", "생후 4개월"], ["pcv2", "pcv", 2, [4, 0], [5, 0], "n", "생후 4개월"], ["rv2", "rv", 2, [4, 0], [5, 0], "n", "생후 4개월"],
    ["dtap3", "dtap", 3, [6, 0], [7, 0], "n", "생후 6개월"], ["hib3", "hib", 3, [6, 0], [7, 0], "n", "생후 6개월"], ["pcv3", "pcv", 3, [6, 0], [7, 0], "n", "생후 6개월"],
    ["hepb3", "hepb", 3, [6, 0], [7, 0], "n", "생후 6개월. 6가 혼합백신 3차에 같이 들어 있어요."], ["ipv3", "ipv", 3, [6, 0], [19, 0], "n", "생후 6~18개월"],
    ["rv3", "rv", 3, [6, 0], [7, 0], "c", "로타텍(3회)을 맞는 경우만이에요. 로타릭스(2회)였으면 '해당 없음'을 눌러 주세요."],
    ["flu1", "flu", 1, [6, 0], [12, 0], "n", "생후 6개월부터 매년 가을에 맞아요. 처음 맞는 해는 4주 간격으로 2번이에요."],
    ["flu2", "flu", 2, [6, 28], [12, 28], "n", "처음 맞는 해 2번째, 1차 4주 뒤"],
    ["mmr1", "mmr", 1, [12, 0], [16, 0], "n", "생후 12~15개월"], ["var1", "var", 0, [12, 0], [16, 0], "n", "생후 12~15개월"],
    ["hib4", "hib", 4, [12, 0], [16, 0], "n", "생후 12~15개월"], ["pcv4", "pcv", 4, [12, 0], [16, 0], "n", "생후 12~15개월"],
    ["hepa1", "hepa", 1, [12, 0], [24, 0], "n", "생후 12~23개월"],
    ["je1", "je", 1, [12, 0], [24, 0], "n", "생후 12~23개월. 불활성화 백신(5번)이나 생백신(2번) 중 하나로 맞아요."],
    ["je2", "je", 2, [13, 0], [36, 0], "n", "불활성화: 1차 7~30일 뒤 · 생백신: 1차 12개월 뒤"],
    ["dtap4", "dtap", 4, [15, 0], [19, 0], "n", "생후 15~18개월"],
    ["hepa2", "hepa", 2, [18, 0], [36, 0], "n", "1차 6~12개월 뒤"],
    ["je3", "je", 3, [24, 0], [36, 0], "c", "불활성화 백신만, 2차 12개월 뒤. 생백신으로 맞았으면 '해당 없음'을 눌러 주세요."],
    ["dtap5", "dtap", 5, [48, 0], [84, 0], "n", "만 4~6세"], ["ipv4", "ipv", 4, [48, 0], [84, 0], "n", "만 4~6세"], ["mmr2", "mmr", 2, [48, 0], [84, 0], "n", "만 4~6세"],
    ["je4", "je", 4, [72, 0], [84, 0], "c", "불활성화 백신만, 만 6세. 생백신으로 맞았으면 '해당 없음'을 눌러 주세요."],
  ];
  // 영유아검진·구강검진 [id, 시작 [months, days], title, note, 끝 [months, days], 예약 팁]. 국민건강보험공단 영유아 건강검진 (8번 + 구강 4번)
  const CHECK_EV = [
    ["c1", 0, 14, "1차 영유아검진", "생후 14~35일", [0, 35], "태어나고 2주 뒤부터라 퇴원하면 바로 예약해요."],
    ["c2", 4, 0, "2차 영유아검진", "생후 4~6개월", [7, -1], "6개월 접종 날 같이 받으면 한 번에 끝나요."],
    ["c3", 9, 0, "3차 영유아검진", "생후 9~12개월", [13, -1], ""],
    ["c4", 18, 0, "4차 영유아검진", "생후 18~24개월", [25, -1], "구강검진 1차(치과)도 같이 잡아요."],
    ["o1", 18, 0, "구강검진 1차", "생후 18~29개월 · 치과", [30, -1], "검진 기관으로 등록된 치과에서 받아요."],
    ["c5", 30, 0, "5차 영유아검진", "생후 30~36개월", [37, -1], "구강검진 2차(치과)도 같이 잡아요."],
    ["o2", 30, 0, "구강검진 2차", "생후 30~41개월 · 치과", [42, -1], "검진 기관으로 등록된 치과에서 받아요."],
    ["c6", 42, 0, "6차 영유아검진", "생후 42~48개월", [49, -1], "구강검진 3차(치과)도 같이 잡아요."],
    ["o3", 42, 0, "구강검진 3차", "생후 42~53개월 · 치과", [54, -1], "검진 기관으로 등록된 치과에서 받아요."],
    ["c7", 54, 0, "7차 영유아검진", "생후 54~60개월", [61, -1], "구강검진 4차(치과)도 같이 잡아요."],
    ["o4", 54, 0, "구강검진 4차", "생후 54~65개월 · 치과", [66, -1], "검진 기관으로 등록된 치과에서 받아요."],
    ["c8", 66, 0, "8차 영유아검진", "생후 66~71개월", [72, -1], "마지막 영유아검진이에요."],
  ];
  // 검진·접종 '예약하기' 할 일: 시작하는 날 4주(28일) 전부터 홈에 떠요. 태어나기 전에는 안 떠요 (1차 검진·BCG 는 태어나자마자).
  // 예약했으면 vax.bk_<id> = 예약 체크한 날. 검진을 받았거나(vax.<id>) 접종을 다 맞았거나 기간이 지나면 사라져요.
  const BOOK_LEAD = 28;

  // 광주 서구 지원사업 중 신청 기한이 있는 것 [태어난 날부터 며칠째까지, 알림에 쓸 이름]. seogu-support.json 의 todo.days 와 같아야 해요 (test-digest 가 확인).
  // 가족이 '해당'으로 표시하고 아직 '신청 완료'를 안 한 것만, 마감 7일 전부터 아침 알림에 나와요.
  const SUP_DUE = {
    p04: [1, "서구 임신출산축하용품"], b06: [30, "첫만남이용권·광주 출산축하금", 1], b05: [30, "서구 희망아이 산모산후관리비"],
    b04: [60, "광주형 산후조리비"], b12: [60, "산모·신생아 건강관리"], r21: [60, "부모급여", 1], r19: [60, "아동수당", 1],
  };
  // 세 번째 값 1 = 기한이 아니라 권장 날짜예요 (seogu-support.json 의 todo.soft). "마감"이라고 하지 않고, 지난 뒤에도 일주일에 한 번씩 8주 동안 알려요.
  const SUP_WARN = 7, SUP_SOFT_WEEKS = 8;
  const SUP_LATE = "아직 신청할 수 있어요 (늦으면 일부 못 받을 수 있어요)";

  // ---------- 날짜 (모두 "YYYY-MM-DD" 글자로, 시간대와 상관없이) ----------
  const pad = n => String(n).padStart(2, "0");
  const ymdOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmt = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addMD = (ds, m, d) => { const b = parse(ds); return fmt(new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + m, b.getUTCDate() + d))); };
  const dayDiff = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
  const str = (v, max = 200) => (typeof v === "string" ? v.trim() : "").slice(0, max);
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  const WHO = { mom: "엄마", dad: "아빠", baby: "지한이" };
  const obj = v => (v && typeof v === "object" ? v : {});

  // 아빠 근무 (교대 순서 + 손으로 바꾼 날)
  function shiftLabel(sh, ds) {
    sh = obj(sh);
    if (sh.off === true) return null;
    const o = str(obj(sh.o)["d" + ds.replace(/-/g, "")], 8);
    return o || SHIFT_CYCLE[((dayDiff(ds, ymdOk(sh.a) ? sh.a : SHIFT_ANCHOR) % 4) + 4) % 4];
  }

  // birth = 생일(없으면 예정일), vax = 가족 문서 vax. [{ id: "bk_c2", kind: chk|vac, title, sub, tip, d: 시작일, end: 마지막 날, booked }]
  // all = true 면 때와 상관없이 모두 (캘린더에서 날짜·장소를 바꿀 때 써요). all = "late" 면 마감이 지난 것도 (홈의 밀린 일. 접종은 맞을 때까지, 검진은 30일까지).
  function bookings(birth, vax, today, all) {
    vax = obj(vax);
    if (!ymdOk(birth) || (all !== true && today < birth)) return [];
    const out = [];
    const add = (key, kind, title, sub, tip, d, end, done) => {
      const from = addMD(d, 0, -BOOK_LEAD);
      if (all !== true && (done || (today > end && !(all === "late" && (kind === "vac" || dayDiff(today, end) <= 30))) || today < (from > birth ? from : birth))) return;
      const bk = vax["bk_" + key];
      out.push({ id: "bk_" + key, kind, title, sub, tip, d, end, booked: ymdOk(bk) ? bk : "" });
    };
    for (const [id, m, d, title, note, to, tip] of CHECK_EV)
      add(id, "chk", title, note, tip, addMD(birth, m, d), addMD(birth, ...to), ymdOk(vax[id]));
    // 접종은 같은 날 맞는 것끼리 한 번에 (캘린더와 같은 묶음). B형간염 1차는 분만한 병원에서 맞아서 빼요.
    const g = {};
    for (const [id, v, n, from, to, kind, , calDay] of VDOSES) {
      if (kind === "o" || id === "hepb1" || vax[id] === "skip") continue;
      const day = calDay || from, x = g[day.join(".")] ||= { day, ids: [], byN: {}, end: "" }, end = addMD(birth, ...to);
      x.ids.push(id); (x.byN[n] ||= []).push(VAC[v][0]);
      if (!x.end || end < x.end) x.end = end;
    }
    for (const x of Object.values(g)) {
      const [m, dd] = x.day, names = Object.entries(x.byN).sort((a, b) => +b[0] - +a[0]).map(([n, nm]) => `${nm.join("·")}${+n ? ` ${n}차` : ""}`).join(", ");
      const label = m && !dd ? (m < 36 ? `${m}개월` : `만 ${Math.floor(m / 12)}세`) : names;
      const tip = x.ids.includes("bcg1") ? "피내용 BCG(무료)는 맞히는 곳이 적어요. 소아과나 보건소에 맞힐 수 있는지 먼저 물어보고 예약해요."
        : x.ids.length > 2 ? "한 번에 여러 대를 맞아서 오래 걸려요. 예약해 두면 덜 기다려요." : "";
      add(x.ids[0], "vac", `${label} 접종`, names, tip, addMD(birth, m, dd), x.end, x.ids.every(id => ymdOk(vax[id]) || vax[id] === "skip"));
    }
    return out.sort((a, b) => a.d.localeCompare(b.d) || (a.kind === b.kind ? 0 : a.kind === "chk" ? -1 : 1));
  }


  // ---------- 비서에게 한 말 읽기 (앱의 localCommand 가 써요. 시험: scripts/test-digest.mjs, scripts/test-app.mjs) ----------
  const NUM_H = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
  const HW = "열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열";
  const CLOCK_SRC = `(?:(오전|오후|아침|점심|낮|저녁|밤|새벽)에?\\s*|(?<![가-힣\\d.:]))(?:(\\d{1,2})\\s*:\\s*(\\d{2})(?!\\d)|(\\d{1,2}|${HW})\\s*시(?!\\s*간|[럽작름])(?:\\s*(\\d{1,2})\\s*분(?!\\s*(?:동안|간|정도\\s*먹))|\\s*(반)(?![찬복응]))?)`;
  const AGO_SRC = `(?<![가-힣\\d.])(?:(\\d{1,2}|${HW})\\s*시간\\s*(?:(\\d{1,2})\\s*분|(반))?|(\\d{1,3})\\s*분)\\s*전(?:에|쯤에?|이야|이에요)?`;
  const CLOCK_SLACK = 10;   // 2시 55분에 "3시에 먹였어"는 새벽 3시가 아니라 방금이에요
  // 지난 일을 말한 시각. now = Date. 오전/오후 말이 없는 1~12시는 지금보다 앞선 시각 중 가장 가까운 것 (자정 뒤 "11시" = 어제 23:00).
  // null = 시각 말이 없음, { bad } = 이 휴대폰에서 정하기 어려움(시각이 여러 개, 앞으로 올 시각), 아니면 { at: Date, raw, guess: 오전/오후를 앱이 정했는지 }
  function sayClock(s, now) {
    const cl = [...s.matchAll(new RegExp(CLOCK_SRC, "g"))], ag = [...s.matchAll(new RegExp(AGO_SRC, "g"))];
    if (!cl.length && !ag.length) return null;
    const num = v => NUM_H[v] || +v, vague = m => !m[1] && !/^0/.test(m[2] || m[4]) && num(m[2] || m[4]) >= 1 && num(m[2] || m[4]) <= 12;
    if (cl.length + ag.length > 1) return { bad: 1, guess: cl.some(vague) };
    if (ag.length) {
      const m = ag[0], mins = m[4] ? +m[4] : num(m[1]) * 60 + (m[2] ? +m[2] : m[3] ? 30 : 0);
      return mins > 1440 ? { bad: 1 } : { at: new Date(+now - mins * 6e4), raw: m[0], guess: false };
    }
    const m = cl[0], ap = m[1] || "", hs = m[2] || m[4], mi = m[3] ? +m[3] : m[5] ? +m[5] : m[6] ? 30 : 0;
    let h = num(hs);
    if (h > 24 || mi > 59) return { bad: 1 };
    const at = (hh, back) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, hh, mi), lim = +now + CLOCK_SLACK * 6e4;
    const fit = d => d > now ? new Date(now) : d;
    if (vague(m)) {
      const c = [at(h % 12, 0), at(h % 12 + 12, 0), at(h % 12, 1), at(h % 12 + 12, 1)].filter(d => +d <= lim).sort((a, b) => b - a)[0];
      return { at: fit(c), raw: m[0], guess: true };
    }
    if (/오후|저녁/.test(ap)) { if (h < 12) h += 12; else if (ap === "저녁") h = 0; }
    else if (/낮|점심/.test(ap)) { if (h < 7) h += 12; }
    else if (ap === "밤") h = h === 12 ? 0 : h >= 6 && h < 12 ? h + 12 : h;
    else if (/오전|새벽/.test(ap) && h === 12) h = 0;
    if (h === 24) h = 0;
    const d = at(h, 0), y = at(h, 1);
    if (+d <= lim) return { at: fit(d), raw: m[0], guess: false };
    return now - y <= 12 * 36e5 ? { at: y, raw: m[0], guess: false } : { bad: 1 };   // 자정 뒤의 "밤 11시"는 어제, 낮의 "오후 11시"는 앞으로 올 시각
  }
  const PAST = "였|었|했|봤|쌌|눴|줬|갔|왔|쟀|짰|갈았|맞았|받았";
  const ASK_RE = new RegExp(`[?？]|몇|언제|얼마|어때|어떠|어떤|어떻|어디|무슨|무엇|뭐|뭘|왜|괜찮(?!대|다|았|아졌|음)|정상|알려|보여|궁금|될까|[해여]도\\s*(?:돼|되|될|괜)|(?:${PAST}|되)나|(?:(?<!열\\s?)나요|까|까요|는지|은지|던가|인가|던가요|가요|냐|(?:${PAST})니|죠|지요)\\s*[.~!ㅠㅜ]*$`);
  const NOT_RE = /못|않|말고|아직|(?<!동)안\s*(?:나(?=\s|$|요)|먹|했|하|해|함|봤|보|봄|쌌|싸|쌈|나[오왔와옴]|줬|주|줌|갔|가|감|눴|누|재|쟀|맞|돼|됐|되|받|왔|오|썼|쓰|샀|사(?=\s|$)|짰|짜|갈|넣|챙)|(?:^|\s)안\s/;
  const UNSURE_RE = /기억(?:이|은|도)?\s*(?:안|못|잘|이|가물)|모르|몰라|헷갈|헛갈|글쎄|아마|[것거]\s*같|듯/;
  // 했다고 볼 수 없는 말: 없음·취소·지우기, 앞으로 할 일, 만약, 사고 온 것
  const HOLD_RE = /없|아니|빼먹|깜빡|까먹|취소|지워|삭제|잘못|건너|뻔|[으려하]면|려고|려구|야\s*(?:했|하|해|돼|되)|토했|토하|게워|게웠|남겼|남김|말했|얘기|이야기|걱정|생각|물어|통화|을게|일게|할게|줄게|을래|일래|을\s*거|일\s*거|할\s*거|을\s*꺼|일\s*꺼|예정|주문|샀|구매|사야|사러|사\s*[오왔와]|결제|배송/;
  const DONE_RE = new RegExp(`(?:${PAST}|됐|났|나왔|올랐|내렸)(?!으면|나|던|을|어야)|먹임|먹음|했음|[가-힣\\s]함(?=\\s|$|[.!~])|(?:^|\\s)[봄쌈줌잼](?=\\s|$|[.!~])|봄(?=\\s|$)|기록|적어|적자|추가|입력|저장|완료`);
  // 비서에게 한 말이 물음 / 부정 / 모르겠음 / 이미 한 일 중 무엇인지. req = "기록해 줄래?"처럼 물음 모양의 부탁.
  function sayKind(s) {
    const req = /(?:기록|적어|추가|넣어|입력|저장)\s*(?:좀\s*)?(?:해\s*)?(?:줘|줄래|줄\s*수|주세요|주실|줄까|해\s*$)/.test(s) && !/몇|언제|얼마|괜찮|보여|알려/.test(s);
    const ask = !req && ASK_RE.test(s), unsure = UNSURE_RE.test(s), no = NOT_RE.test(s), hold = HOLD_RE.test(s);
    return { ask, unsure, no, hold, done: !ask && !unsure && !no && !hold && DONE_RE.test(s) };
  }
  // "대변", "분유 80", "열 38.2"처럼 기록할 말만 짧게 적었는지 (다른 말이 하나라도 섞이면 false)
  const SHORT_W = /분유|수유|모유|유축|맘마|젖|직접|소변|쉬야|오줌|쉬|대변|응가|똥|기저귀|체온|열|나요|나|양쪽|양측|왼쪽|오른쪽|왼|오른|오늘|지금|방금|또|한\s*번|번|회|밀리|미리|리터|씨씨|ml|cc|도|℃|°|분|동안|이랑|하고|랑|와|과|에|은|는|이|가|을|를|요|야|쯤|정도|총/gi;
  const sayShort = s => /[가-힣]/.test(s) && !s.replace(SHORT_W, "").replace(/[\d\s.,·+/~!:]/g, "");

  // ---------- 가족 구글 캘린더 '지한이' (앱과 구글 앱스 스크립트 apps-script/Code.gs 가 같이 써요. 고치면 node scripts/build-apps-script.mjs) ----------
  // 구글 일정 id 는 0-9 a-v 만 돼요. 앱 일정 id → "a0" + UTF-8 16진수. 구글에서 먼저 만든 일정은 앱 id 가 "gg" + 구글 id.
  const GAPP_URL = "https://leehc7381-prog.github.io/woong/";
  const GC_FOOT = "지한이 육아노트에서 넣은 일정이에요.";
  const utf8Hex = s => unescape(encodeURIComponent(String(s))).split("").map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  const gidOf = id => /^gg[a-v0-9]{5,200}$/.test(id) ? id.slice(2) : "a0" + utf8Hex(id);
  const appIdOf = gid => /^a0([0-9a-f]{2})+$/.test(gid) ? decodeURIComponent(gid.slice(2).replace(/../g, "%$&")) : "gg" + gid;
  const gHash = o => { const t = JSON.stringify(o); let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) >>> 0; return h.toString(36) + t.length.toString(36); };
  const nextDay = ds => addMD(ds, 0, 1);
  // 30분짜리 시간 일정 (한국 시각 그대로)
  const gTimes = (d, t, d2) => { const [h, mi] = t.split(":").map(Number), e = h * 60 + mi + 30, ed = d2 || (e >= 1440 ? nextDay(d) : d), em = d2 ? h * 60 + mi : e % 1440;
    return { start: { dateTime: `${d}T${t}:00`, timeZone: "Asia/Seoul" }, end: { dateTime: `${ed}T${pad(Math.floor(em / 60))}:${pad(em % 60)}:00`, timeZone: "Asia/Seoul" } }; };
  // 앱 일정 하나 → 구글 일정. 시간 없으면 종일(d … d2), 알림 끈 일정은 알림 없이.
  function gEvBody(e) {
    const when = e.t ? gTimes(e.d, e.t, e.d2) : { start: { date: e.d }, end: { date: nextDay(e.d2 || e.d) } };
    return { summary: e.title, description: `${e.m ? e.m + "\n\n" : ""}${GC_FOOT} 고치기·지우기는 앱에서 해도, 구글 캘린더에서 해도 돼요.\n${GAPP_URL}`, ...when,
      ...(e.t ? {} : { transparency: "transparent" }), reminders: e.t && e.na ? { useDefault: false, overrides: [] } : { useDefault: true }, status: "confirmed" };
  }
  // 가족 문서의 사람이 넣은 일정만 (events 안의 shift·todo·gcal 같은 칸은 빼고)
  function userEvents(ev) {
    const out = {};
    for (const [id, e] of Object.entries(obj(ev))) if (e && ymdOk(e.d) && str(e.title, 60)) out[id] = e;
    return out;
  }
  const vAge = ([m, d]) => !m && !d ? "출생 직후" : !m ? `생후 ${d}일` : m < 36 ? `생후 ${m}개월${d ? ` ${d}일` : ""}` : `만 ${Math.floor(m / 12)}세`;
  // 캘린더의 국가접종 묶음 (같은 날 맞는 것끼리). 앱 캘린더와 구글이 같이 써요.
  function vaxGroups(birth, vax) {
    vax = obj(vax); const g = {};
    for (const [id, v, n, from, , kind, , calDay] of VDOSES) if (kind !== "o" && vax[id] !== "skip") (g[addMD(birth, ...(calDay || from))] ||= []).push({ id, v, n, cal: calDay || from });
    return Object.entries(g).map(([ds, list]) => {
      const byN = {};
      for (const d of list) (byN[d.n] ||= []).push(VAC[d.v][0]);
      const title = Object.entries(byN).sort((a, b) => +b[0] - +a[0]).map(([n, nm]) => `${nm.join("·")}${+n ? ` ${n}차` : ""}`).join(", ");
      const dates = list.map(d => vax[d.id]).filter(ymdOk).sort();
      return { id: "vg" + ds.replace(/-/g, ""), bk: "bk_" + list[0].id, d: ds, title, doses: list.map(d => d.id), note: vAge(list[0].cal) + " · 국가예방접종 무료", done: dates.length === list.length ? dates.pop() : undefined };
    });
  }
  // 병원 가는 날을 캘린더에 넣은 접종·검진 → { 캘린더 일정 id: 접종 묶음이나 검진 { id, bk, note, doses, done } }.
  // 예약한 날의 일정이 권장일을 대신해서, 권장일 쪽은 캘린더·알림·구글에 안 떠요. 그 일정을 지우면 권장일로 돌아와요. ev = 가족 문서의 events
  function bookedEvents(birth, vax, ev) {
    ev = obj(ev); vax = obj(vax); const bkm = obj(ev.bkm), out = {};
    const add = x => { const e = obj(bkm[x.bk]).e; if (typeof e === "string" && ymdOk(obj(ev[e]).d) && str(ev[e].title, 60)) out[e] = x; };
    for (const g of vaxGroups(birth, vax)) add(g);
    for (const [id, , , , note] of CHECK_EV) add({ id, bk: "bk_" + id, note: note + " · 무료", doses: [], done: ymdOk(vax[id]) ? vax[id] : undefined });
    return out;
  }
  // ---------- 적은 말에서 접종·검진 알아보기 ----------
  const VAX_WORD = { hepb: /[bB비]\s*형\s*간염/, bcg: /bcg|비씨지|결핵/i, dtap: /dtap|디프테리아|파상풍/i, ipv: /폴리오|소아마비/, hib: /hib|뇌수막/i, pcv: /폐렴구균|폐구균/, rv: /로타/, flu: /독감|인플루엔자/, mmr: /mmr|홍역/i, var: /수두/, hepa: /[aA에]이?\s*형\s*간염/, je: /일본\s*뇌염/ };
  // 아직 안 끝난 접종·검진 예약들 (가까운 때부터)
  function linkBooks(birth, vax, today, kind) {
    const gs = vaxGroups(birth, vax);
    return bookings(birth, vax, today, true).filter(b => b.kind === kind && !(kind === "chk" ? ymdOk(obj(vax)[b.id.slice(3)]) : obj(gs.find(g => g.bk === b.id)).done));
  }
  // 적은 말을 보고 어디에 같이 넣을지 골라요. st 1 = "예약하기"라고 적은 일, skip = '해당 없음'으로 되어 있는 접종 id
  function linkGuess(birth, vax, today, x, d) {
    vax = obj(vax); const g = { hosp: false, vax: [], chk: [], st: 0, skip: "" };
    if (/전화|문의|알아보|서류|아빠|엄마|아내|남편|산모|산부인과|산후/.test(x)) return g;
    const vac = linkBooks(birth, vax, today, "vac"), chk = linkBooks(birth, vax, today, "chk"), gs = vaxGroups(birth, vax), lim = addMD(ymdOk(d) ? d : today, 0, 45), soon = b => b && b.d <= lim, next = l => l.find(b => b.end >= today) || l[0];
    let hitAny = /RSV|항체/i.test(x);
    for (const [k, re] of Object.entries(VAX_WORD)) {
      const hit = re.exec(x); if (!hit) continue; hitAny = true;
      const no = doseNo(x, hit), ds = VDOSES.filter(y => y[1] === k && y[5] !== "o" && y[0] !== "hepb1" && !ymdOk(vax[y[0]])), dose = no ? ds.find(y => y[2] === no) : ds[0];
      if (!dose) continue;
      if (vax[dose[0]] === "skip") { g.skip = dose[0]; continue; }
      const bk = obj(gs.find(y => y.doses.includes(dose[0]))).bk, b = vac.find(y => y.id === bk); if (b && (no || soon(b))) g.vax.push(b.id);
    }
    if (!hitAny && /접종|예방\s*주사/.test(x)) { const mo = /(\d{1,2})\s*개월/.exec(x), b = mo ? vac.find(y => y.title.startsWith(mo[1] + "개월")) : next(vac); if (b && (mo || soon(b))) g.vax.push(b.id); }
    // 그냥 '검진'은 엄마 검진일 수 있어서 고르지 않아요
    if (chkSaid(x)) { const no = chkNo(x), l = chk.filter(b => /구강/.test(b.title) === /구강/.test(x)), b = no ? l.find(y => y.title.includes(no + "차")) : next(l); if (b && (no || soon(b))) g.chk.push(b.id); }
    g.vax = [...new Set(g.vax)]; g.hosp = !g.vax.length && !g.chk.length && !g.skip && /병원|소아과|소아청소년과|의원|진료/.test(x);
    if ((g.hosp || g.vax.length || g.chk.length) && /예약(?!\s*(?:했|함|완료|됨|됐|확인|취소|변경|한\s))/.test(x)) g.st = 1;
    return g;
  }
  const doseNo = (x, hit) => +(/^[^\d,]{0,6}(\d)\s*차(?![^,]{0,5}검진)/.exec(x.slice(hit.index + hit[0].length)) || [])[1] || 0;
  const chkSaid = x => /영유아|건강\s*검진|구강|\d\s*차[^,\d]{0,8}검진|(?:지한|아기)[^,]*검진/.test(x) && /검진/.test(x), chkNo = x => (/(\d)\s*차[^,\d]{0,8}검진/.exec(x) || [])[1] || "";
  // ---------- 같은 접종·검진은 어디서나 한 번만 ----------
  // 캘린더에 직접 적은 "BCG 접종"이나 메모가 "BCG접종"인 병원 예약은 앱의 자동 줄과 이어져 있지 않아서, 화면마다 따로 걸러야 했어요.
  // 여기서 한 번에 알아보고 캘린더·병원 칸·할 일·아침 알림·구글이 모두 이 결과를 써요. 저장된 일정은 건드리지 않아요. bkm.<예약>.n = 사용자가 "다른 것"이라고 떼어 둔 일정.
  // hide = 자동 줄을 안 띄울 접종 묶음(vg…)·검진 id, by = { 일정 id: [예약 id] } (갈 날이 남았거나, 지난 지 30일 안인데 다녀왔다고 안 한 병원 예약)
  function planned(birth, vax, ev, today, went = () => false) {
    vax = obj(vax); ev = obj(ev); const bkm = obj(ev.bkm), linked = new Set(Object.values(bkm).map(x => obj(x).e)), hide = new Set(), by = {}; let gs = null;
    if (!ymdOk(birth)) return { hide, by };
    for (const [id, e] of Object.entries(userEvents(ev))) {
      const hv = /^hv/.test(id), x = hv ? `${str(e.title, 60)} ${str(e.m, 500)}` : str(e.title, 60);
      if (linked.has(id) || e.who === "mom" || e.who === "dad" || !/접종|주사|검진|맞히|맞추/.test(x)) continue;
      gs ||= vaxGroups(birth, vax);
      const end = ymdOk(e.d2) && e.d2 > e.d ? e.d2 : e.d, free = b => obj(bkm[b]).n !== id, g = linkGuess(birth, vax, today, x, e.d), was = saidDone(vax, gs, x, e.d);
      const open = (end < today && !Object.keys(VAX_WORD).some(k => VAX_WORD[k].test(x)) && !/\d\s*(?:개월|차)/.test(x) ? [] : [...g.vax, ...g.chk]).filter(free);   // 지난 "예방접종"은 다음 접종이 아니에요
      if (g.st === 1) continue;
      const mark = obj(obj(ev.todo)[markId(id, e.d)]).done === true;
      if (open.length && !mark && (end >= today || (hv && dayDiff(today, end) <= 30 && !went(id)))) by[id] = open;
      for (const bk of new Set([...open, ...was.filter(free)])) {
        const c = CHECK_EV.find(y => "bk_" + y[0] === bk), v = gs.find(y => y.bk === bk);
        if (c) hide.add(c[0]);
        else if (v && (v.doses.every(y => VAX_WORD[obj(VDOSES.find(z => z[0] === y))[1]]?.test(x)) || !Object.values(VAX_WORD).some(re => re.test(x)))) hide.add(v.id);   // 여러 가지를 맞는 날에 하나만 적었으면 나머지가 안 보이면 안 돼요
      }
    }
    return { hide, by };
  }
  // 이미 맞은 것: 그날 맞았다고 적혀 있거나, 한 번만 맞는 접종이거나, 몇 차인지 적은 것
  function saidDone(vax, gs, x, d) {
    const out = []; let named = false;
    for (const [k, re] of Object.entries(VAX_WORD)) {
      const hit = re.exec(x); if (!hit) continue; named = true;
      const no = doseNo(x, hit), y = VDOSES.find(y => y[1] === k && y[5] !== "o" && ymdOk(vax[y[0]]) && (no ? y[2] === no : vax[y[0]] === d || !y[2]));
      const v = y && gs.find(g => g.doses.includes(y[0])); if (v) out.push(v.bk);
    }
    if (!named && /접종|예방\s*주사/.test(x)) { const v = gs.find(g => g.done === d); if (v) out.push(v.bk); }
    if (chkSaid(x)) { const no = chkNo(x), c = CHECK_EV.find(y => ymdOk(vax[y[0]]) && /구강/.test(y[3]) === /구강/.test(x) && (no ? y[3].includes(no + "차") : vax[y[0]] === d)); if (c) out.push("bk_" + c[0]); }
    return out;
  }
  const markId = (id, d) => ("k" + d.replace(/-/g, "") + String(id).replace(/[^a-z0-9]/gi, "")).slice(0, 30);   // 홈에서 체크한 일정 (앱의 calMarkId)
  // 할 일 → 캘린더 일정: todo.e = 일정 id (그냥 일정이나 병원 예약), todo.b = 접종·검진 예약 id 들 ("bk_c1,bk_hepb2"). 지금 있는 일정의 id 만 돌려줘요.
  function todoEvs(v, ev) {
    ev = obj(ev); const bkm = obj(ev.bkm);
    return [...new Set([v.e, ...String(v.b || "").split(",").map(b => obj(bkm[b]).e)])].filter(id => typeof id === "string" && id && ymdOk(obj(ev[id]).d) && str(ev[id].title, 60));
  }
  // 할 일의 날짜: 이어진 일정이 있으면 그 일정의 날 (일정을 옮기면 할 일도 같이 옮겨져요). 여러 개면 아직 안 끝난 것 중 가장 이른 날.
  function todoDay(v, ev, isDone = () => false) {
    const ids = todoEvs(v, ev), left = ids.filter(id => !isDone(id)), ds = (left.length ? left : ids).map(id => ev[id].d).sort();
    return ds[0] || (ymdOk(v.d) ? v.d : "");
  }
  const shiftWork = l => !/휴|비번|연차|병가|쉼|off/i.test(l) && /주간|야간|초|지정|근무|출근|당직|교육|출장|일/.test(l);
  // 앱이 스스로 만드는 일정(아빠 근무, 접종 날, 영유아검진) → { 구글 id: 구글 일정 }. doc 은 가족 문서 모양.
  function gcalAuto(doc) {
    const ev = obj(doc.events), cfg = obj(ev.gcal), sh = obj(ev.shift), vax = obj(doc.vax), w = {};
    const dot = s => s.replace(/-/g, ".");
    const day = (summary, d, desc, more) => ({ summary, description: `${desc}\n${GAPP_URL}`, start: { date: d }, end: { date: nextDay(d) }, transparency: "transparent", status: "confirmed", ...more });
    const quiet = { reminders: { useDefault: false, overrides: [] } };
    if (cfg.noShift !== true && sh.off !== true) {
      const a = ymdOk(sh.a) ? sh.a : SHIFT_ANCHOR, o = {};
      for (const [k, v] of Object.entries(obj(sh.o))) if (/^d\d{8}$/.test(k) && str(v, 8)) o[`${k.slice(1, 5)}-${k.slice(5, 7)}-${k.slice(7, 9)}`] = str(v, 8);
      const base = ds => SHIFT_CYCLE[((dayDiff(ds, a) % 4) + 4) % 4];
      const desc = "아빠 4조 2교대 근무 (지한이 육아노트가 자동으로 넣어요). 바꾸기는 앱 캘린더에서 해 주세요.";
      SHIFT_CYCLE.forEach((b, i) => {
        if (!shiftWork(b)) return;
        const start = addMD(a, 0, i), ex = Object.keys(o).filter(ds => ds >= start && base(ds) === b).sort();
        w[gidOf("auto.sh" + i)] = day("아빠 " + b, start, desc, { ...quiet, colorId: "8",
          recurrence: ["RRULE:FREQ=DAILY;INTERVAL=4", ...(ex.length ? ["EXDATE;VALUE=DATE:" + ex.map(d => d.replace(/-/g, "")).join(",")] : [])] });
      });
      for (const [ds, l] of Object.entries(o)) if (l !== base(ds))
        w[gidOf("auto.o" + ds.replace(/-/g, ""))] = day("아빠 " + l, ds, `원래는 ${base(ds)}인 날을 바꿨어요. ` + desc, { ...quiet, colorId: shiftWork(l) ? "8" : "2" });
    }
    if (cfg.noVax !== true) {
      const birthSet = ymdOk(doc.birthDate), birth = birthSet ? doc.birthDate : DUE, est = birthSet ? "" : " (예정일 기준)";
      const booked = new Set(Object.values(bookedEvents(birth, vax, ev)).map(x => x.id));
      // 옛 앱스 스크립트가 돌고 있으면(srvV 없음) 그쪽이 도로 넣어서 넣었다 뺐다 하게 되니, 새 스크립트로 바뀐 뒤에만 빼요
      if (!cfg.srv || cfg.srvV >= 2) for (const id of planned(birth, vax, ev, kstParts(new Date().toISOString()).d).hide) booked.add(id);
      for (const g of vaxGroups(birth, vax)) if (!booked.has(g.id))
        w[gidOf("auto." + g.id)] = day(`${g.done ? "✅ " : ""}💉 지한이 ${g.title}`, g.d, `${g.note}${est}${g.done ? ` · ${dot(g.done)} 맞았어요` : ""}\n지한이 육아노트가 자동으로 넣은 접종 날이에요. 날짜는 권장일이라 병원과 맞춰 주세요.`, { reminders: { useDefault: true } });
      for (const [id, m, d, title, note, to] of CHECK_EV) {
        if (booked.has(id)) continue;
        const a = addMD(birth, m, d), b = addMD(birth, ...to), done = vax[id];
        w[gidOf("auto." + id)] = day(`${ymdOk(done) ? "✅ " : ""}🩺 지한이 ${title}`, a, `받을 기간: ${dot(a)} ~ ${dot(b)} · ${note} · 무료${est}${ymdOk(done) ? ` · ${dot(done)} 받았어요` : ""}\n지한이 육아노트가 자동으로 넣은 검진 기간 시작일이에요.`, { reminders: { useDefault: true } });
      }
    }
    return w;
  }
  // 구글 dateTime → 한국 날짜·시각
  function kstParts(dt) {
    if (!/([zZ]|[+-]\d\d:?\d\d)$/.test(dt)) return { d: dt.slice(0, 10), t: dt.slice(11, 16) };
    const k = new Date(Date.parse(dt) + 9 * 36e5);
    return { d: fmt(k), t: `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}` };
  }
  // 구글 일정 → 앱 일정 (앱이 못 보여 주는 건 null). old = 그 앱 일정 { id, ... } (있으면 색·누구 유지).
  function gToApp(g, old) {
    let d, t = "", d2 = "";
    if (g.start?.date) { d = g.start.date; const last = addMD(g.end?.date || nextDay(d), 0, -1); if (last > d) d2 = last; }
    else if (g.start?.dateTime) { const a = kstParts(g.start.dateTime); d = a.d; t = a.t;
      // 하루를 넘는 시간 일정만 여러 날로 (밤 11시 50분에 시작하는 30분 일정은 하루짜리)
      if (g.end?.dateTime && Date.parse(g.end.dateTime) - Date.parse(g.start.dateTime) >= 864e5) d2 = kstParts(g.end.dateTime).d; }
    if (!ymdOk(d)) return null;
    const e = { d, t, title: str(g.summary || "(제목 없음)", 60), who: old?.who || "all", g: g.id };
    if (d2) e.d2 = d2;
    const m = str(String(g.description || "").split(GC_FOOT)[0].replace(/<[^>]+>/g, ""), 500); if (m) e.m = m;
    if (old?.bg) e.bg = old.bg; if (old?.fg) e.fg = old.fg;
    if (t && g.reminders && g.reminders.useDefault === false && !(g.reminders.overrides || []).length) e.na = 1;
    return e;
  }
  // 구글에서 바뀐 일정 목록 → 가족 문서에 쓸 것 { set: { 앱id: 일정 }, del: [앱id], autoDel: [구글id] } + 개수.
  // 구글에서 지운 일정은 바로 없애지 않고 휴지통(events.trash)으로: trash = { 앱id: 버릴 일정 }. 한 번에 GONE_MAX 개가 넘으면 지우지 않고
  // hold = [앱id] 로만 알려요 (events.gcal.hold 에 적어 두고 앱에서 먼저 물어봐요). unhold = 다시 살아난 것.
  // 앱에서 바꾼 게 아직 구글에 안 간 일정(gs)은 앱이 이겨요. 앱에서 지운 일정은 되살리지 않아요. 반복 일정은 건너뛰어요.
  const GONE_MAX = 5, TRASH_DAYS = 30;
  // 휴지통에 넣을 모양. x = 버린 때, by = "g" 구글에서 지움 | "a" 앱에서 지움. 구글 표시(g, gs)는 빼요.
  function trashOf(e, by, now) { const o = {}; for (const k of ["d", "d2", "t", "title", "who", "bg", "fg", "m", "na"]) if (e[k]) o[k] = e[k]; return { ...o, x: now, by }; }
  // 되돌릴 때 쓰는 새 앱 id. 구글이 "지워졌다"고 기억하는 예전 id 를 다시 쓰지 않아서 다음 가져오기에서 또 지워지지 않아요. 두 폰이 같이 눌러도 같은 id 예요.
  const backId = (id, x) => "r" + (+x || 0).toString(36) + gHash(id);
  const trashOld = (tr, now) => Object.entries(obj(tr)).filter(([, e]) => !(+obj(e).x > now - TRASH_DAYS * 864e5)).map(([id]) => id);
  function gcalPullPlan(items, ev, now = Date.now()) {
    ev = obj(ev); const evs = userEvents(ev), gdel = obj(ev.gdel), auto = obj(obj(ev.gcal).auto), feed = gidOf("feed");
    const held = obj(obj(ev.gcal).hold), out = { set: {}, del: [], trash: {}, hold: [], unhold: [], autoDel: [], added: 0, changed: 0, gone: 0 };
    for (const g of items || []) {
      if (!/^[a-v0-9]{5,200}$/.test(g?.id || "")) continue;
      const id = appIdOf(g.id);
      if (id.startsWith("auto.")) { if (g.status === "cancelled" && auto[g.id]) out.autoDel.push(g.id); continue; }
      if (g.id === feed || gdel[g.id] || g.recurrence || g.recurringEventId) continue;
      const old = evs[id];
      if (g.status === "cancelled") { if (old && old.gs !== 1 && !out.del.includes(id)) out.del.push(id); continue; }
      if (held[id]) out.unhold.push(id);
      if (!id.startsWith("gg") && !old) continue;
      if (old?.gs === 1) continue;
      const e = gToApp(g, old ? { ...old, id } : null); if (!e) continue;
      if (old && ["d", "d2", "t", "title", "m", "na"].every(k => (old[k] || "") === (e[k] || ""))) continue;
      out.set[id] = e; old ? out.changed++ : out.added++;
    }
    out.del = out.del.filter(id => !out.set[id]);
    if (out.del.length + Object.keys(held).filter(id => evs[id] && !out.unhold.includes(id) && !out.del.includes(id)).length > GONE_MAX) { out.hold = out.del; out.del = []; }
    for (const id of out.del) out.trash[id] = trashOf(evs[id], "g", now);
    out.gone = out.del.length;
    return out;
  }

  // 매주 월요일: 가계부에 새로 넣을 은행 파일. 그 주 월요일 뒤로 아직 안 불러왔으면 { from: 어느 날부터 (마지막 내역 날. 그날 늦게 쓴 것이 빠지지 않게 그날부터) }, 불러왔으면 null
  const LED_FILES = [["농협카드", "NH pay 이용내역"], ["농협 통장", "입출금 거래내역"], ["토스 모임통장", "거래내역"]];
  function ledFiles(hset, today, last) {
    const h = obj(hset), mon = addMD(today, 0, -((parse(today).getUTCDay() + 6) % 7));
    return ymdOk(h.led) && h.led >= mon ? null : { from: ymdOk(h.ledTo) ? h.ledTo : ymdOk(last) ? last : "" };
  }

  // 알림 한 장. doc 은 가족 문서 모양 그대로 ({ events: { <일정>, shift, todo }, vax, birthDate }).
  // 앱의 '미리 보기'와 알림 작업이 둘 다 이걸 불러요.
  // file: 그 휴대폰이 월요일 파일 안내를 켰으면 마지막 내역 날(모르면 "1"), 껐으면 빈 값
  function digest(doc, today, file) {
    const ev = obj(doc.events), vax = obj(doc.vax), todo = obj(ev.todo);
    const birthSet = ymdOk(doc.birthDate), birth = birthSet ? doc.birthDate : DUE, t = parse(today), lines = [];

    const sl = shiftLabel(ev.shift, today);
    if (sl) lines.push(`👷 아빠 ${sl}`);
    const need = file && t.getUTCDay() === 1 ? ledFiles(obj(doc.growth).hset, today, file) : null;
    if (need) lines.push(`📂 가계부 파일 넣는 날: ${LED_FILES.map(x => x[0]).join(", ")}${need.from ? `, ${+need.from.slice(5, 7)}/${+need.from.slice(8)}부터` : ""}`);

    // 캘린더 일정 (오늘 걸친 것). 홈에서 이미 체크한 건 빼요.
    const mark = id => ("k" + today.replace(/-/g, "") + String(id).replace(/[^a-z0-9]/gi, "")).slice(0, 30);
    const cal = [], shown0 = new Set(), bkEv = bookedEvents(birth, vax, ev), plan = planned(birth, vax, ev, today), bkIds = new Set([...Object.values(bkEv).flatMap(x => [x.id, ...x.doses]), ...plan.hide, ...vaxGroups(birth, vax).filter(g => plan.hide.has(g.id)).flatMap(g => g.doses)]);
    for (const [id, e] of Object.entries(ev)) {
      if (!e || typeof e !== "object" || !ymdOk(e.d) || !str(e.title, 60)) continue;
      const end = ymdOk(e.d2) && e.d2 > e.d ? e.d2 : e.d;
      if (e.d > today || end < today || obj(todo[mark(id)]).done === true || (bkEv[id] && bkEv[id].done)) continue;
      const tm = /^\d{2}:\d{2}$/.test(e.t || "") ? e.t : "";
      shown0.add(id); cal.push({ tm, s: `📅 ${tm ? tm + " " : ""}${str(e.title, 60)}${WHO[e.who] ? ` (${WHO[e.who]})` : ""}` });
    }
    cal.sort((a, b) => (a.tm || "99").localeCompare(b.tm || "99"));

    // 예방접종·영유아검진: 그날이 접종일인 것 중 아직 안 맞은 것 (가는 날을 따로 정한 건 위의 일정으로)
    const est = birthSet ? "" : " (예정일 기준)", left = {};
    for (const [id, v, n, from, , kind, , calDay] of VDOSES)
      if (kind !== "o" && vax[id] !== "skip" && !ymdOk(vax[id]) && !bkIds.has(id) && addMD(birth, ...(calDay || from)) === today) (left[n] ||= []).push(VAC[v][0]);
    if (Object.keys(left).length)
      cal.push({ s: "💉 " + Object.entries(left).sort((a, b) => +b[0] - +a[0]).map(([n, nm]) => `${nm.join("·")}${+n ? ` ${n}차` : ""}`).join(", ") + est });
    for (const [id, m, d, title] of CHECK_EV) if (addMD(birth, m, d) === today && !ymdOk(vax[id]) && !bkIds.has(id)) cal.push({ s: `🩺 ${title}${est}` });

    // 검진·접종 예약하기 (4주 전부터, 예약 체크 전까지) 한 줄로
    // 할 일에 적어 둔 예약(st 1, 오늘까지 온 것)은 그 할 일 줄로 나오니 빼요
    const mine = new Set(Object.values(todo).filter(v => v && v.done !== true && v.st === 1 && ymdOk(v.d) && v.d <= today).flatMap(v => String(v.b || "").split(",")));
    // 할 일이나 캘린더에 갈 날을 직접 적어 둔 것도 빼요
    for (const l of Object.values(plan.by)) for (const b of l) mine.add(b);
    for (const v of Object.values(todo)) if (v && v.done !== true && v.c !== true && v.st !== 1 && v.st !== 9 && ymdOk(v.d)) for (const b of v.b ? String(v.b).split(",") : /접종|주사|검진|맞히|맞추/.test(v.x || "") ? (g => [...g.vax, ...g.chk])(linkGuess(birth, vax, today, v.x, v.d)) : []) mine.add(b);
    const bks = bookings(birth, vax, today).filter(b => !b.booked && !mine.has(b.id));
    if (bks.length) cal.push({ s: `📞 예약하기: ${bks.map(b => b.title).join(", ")}${est}` });

    // 지원사업 신청 마감 (해당 표시, 신청 완료 전, 마감 7일 안). 그날 날짜가 붙은 홈 할 일로 이미 나오는 건 빼요.
    const g = obj(doc.growth), sup = obj(g.sup), supDone = obj(g.supDone);
    const supLines = [];
    for (const [id, [days, name, soft]] of Object.entries(SUP_DUE)) {
      if (sup[id] !== "y" || supDone[id]) continue;
      const due = addMD(birth, 0, days - 1), left = dayDiff(due, today);
      if (left > SUP_WARN || (left < 0 && !(soft && left >= -7 * SUP_SOFT_WEEKS && left % 7 === 0))) continue;
      if (Object.values(todo).some(v => v && v.sp === id && v.done !== true && v.c !== true && ymdOk(v.d) && v.d <= today)) continue;
      supLines.push({ left, s: soft ? left < 0 ? `📌 ${name}: ${SUP_LATE}${est}` : `📌 ${name} 신청: ${+due.slice(5, 7)}/${+due.slice(8)}까지 하면 좋아요${est}` : `📌 ${name} 신청 ${left ? `마감 D-${left}` : "오늘 마감"}${est}` });
    }
    supLines.sort((a, b) => a.left - b.left).forEach(x => cal.push({ s: x.s }));

    // 오늘 할 일: 날짜가 붙은 것 중 아직 안 한 것 (밀린 것도 남아 있어요)
    const open = Object.values(todo).filter(v => v && typeof v === "object" && v.c !== true && v.done !== true && str(v.x, 80));
    // 캘린더와 이어진 할 일은 위의 일정 줄로 이미 나오면 빼고, 날짜는 그 일정의 날을 봐요
    const day = new Map(open.map(v => [v, todoDay(v, ev, id => !!(bkEv[id] && bkEv[id].done))]));
    const items = open.filter(v => day.get(v) && day.get(v) <= today && !todoEvs(v, ev).some(id => shown0.has(id))).sort((a, b) => (+a.at || 0) - (+b.at || 0))
      .map(v => `☐ ${str(v.x, 80)}${day.get(v) < today ? " (밀린 일)" : ""}`);
    const later = open.filter(v => !day.get(v) || day.get(v) > today).length;

    const body = [...cal.map(c => c.s), ...items], MAX = 7, shown = body.slice(0, MAX);
    if (body.length > MAX) shown.push(`…그리고 ${body.length - MAX}개 더`);
    if (!body.length) shown.push("오늘 정해 둔 일정이나 할 일은 없어요.");
    if (later) shown.push(`나중에 할 일 ${later}개`);
    if (!birthSet && today < DUE) shown.push(`👶 지한이 예정일까지 D-${dayDiff(DUE, today)}`);
    return {
      title: `오늘 할 일 · ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 (${DOW[t.getUTCDay()]})`,
      body: [...lines, ...shown].join("\n"),
      tag: "yw-today", url: "./?go=todo",
    };
  }

  return { DUE, SHIFT_ANCHOR, SHIFT_CYCLE, VAC, VDOSES, CHECK_EV, BOOK_LEAD, bookings, SUP_DUE, SUP_WARN, SUP_LATE, digest, LED_FILES, ledFiles, shiftLabel, addMD, dayDiff,
    sayClock, sayKind, sayShort,
    GAPP_URL, gidOf, appIdOf, gHash, gEvBody, userEvents, vaxGroups, bookedEvents, linkGuess, planned, markId, todoEvs, todoDay, gcalAuto, gToApp, gcalPullPlan, GONE_MAX, TRASH_DAYS, trashOf, trashOld, backId, kstParts };
})();
