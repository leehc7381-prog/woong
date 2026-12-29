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
