// 알림 계산 시험: node scripts/test-digest.mjs (PR 마다 .github/workflows/test.yml 이 돌려요. 설치할 것 없음)
// - 앱의 '미리 보기'와 알림 작업이 같은 woong-data.js 계산을 쓰는지
// - 근무·일정·접종·할 일 줄이 맞게 나오는지
// - 보낼 시간 계산(자정 넘김, 하루 한 번, 일찍 돌면 기다리기)이 맞는지
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ctx = {}; vm.runInNewContext(readFileSync(join(ROOT, "woong-data.js"), "utf8"), ctx);
const W = ctx.WOONG;
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("앱과 알림 작업이 같은 계산을 써요", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8"), job = readFileSync(join(ROOT, "scripts/morning-push.mjs"), "utf8");
  assert.match(html, /<script src="woong-data\.js\?v=\d+"><\/script>/);
  assert.match(html, /function pushPreview\(\) \{\n\s+return WOONG\.digest\(/);
  for (const k of ["VAC", "CHECK_EV", "SHIFT_CYCLE", "SHIFT_ANCHOR"]) assert.match(html, new RegExp(`const ${k} = WOONG\\.${k};`));
  assert.match(html, /const VDOSES = WOONG\.VDOSES\.map/);
  assert.match(html, /WOONG\.DUE/);
  assert.match(job, /WOONG\.digest\(doc, day, file\)/);
});

t("월요일 가계부 파일 안내는 켠 휴대폰에만, 그 주에 아직 안 불러왔을 때만", () => {
  const b = (day, file, hset) => W.digest({ events: {}, growth: { hset } }, day, file).body, R = /📂 가계부 파일 넣는 날: 농협카드, 농협 통장, 토스 모임통장/;
  assert.match(b("2027-01-04", "2026-12-25", {}), /토스 모임통장, 12\/25부터/); assert.match(b("2027-01-04", "1", { led: "2027-01-03", ledTo: "2027-01-02" }), /토스 모임통장, 1\/2부터/);
  assert.match(b("2027-01-04", "1", {}), R); assert.doesNotMatch(b("2027-01-04", "1", {}), /부터/);
  assert.doesNotMatch(b("2027-01-04", "", {}), R); assert.doesNotMatch(b("2027-01-05", "1", {}), R); assert.doesNotMatch(b("2027-01-04", "1", { led: "2027-01-04" }), R);
  assert.equal(W.ledFiles({ led: "2027-01-04" }, "2027-01-10"), null); assert.ok(W.ledFiles({ led: "2027-01-03" }, "2027-01-10")); assert.ok(W.ledFiles({ led: "2027-01-10" }, "2027-01-11"));
});

t("표가 다 있어요", () => {
  assert.ok(W.VDOSES.length >= 30); assert.equal(W.CHECK_EV.filter(c => c[0][0] === "c").length, 8); assert.equal(W.CHECK_EV.filter(c => c[0][0] === "o").length, 4);
  for (const d of W.VDOSES) assert.ok(W.VAC[d[1]], `VAC 에 ${d[1]} 없음`);
});

const doc = {
  events: {
    e1: { d: "2026-12-01", t: "10:30", title: "산부인과 정기검진", who: "mom" },
    e2: { d: "2026-11-30", d2: "2026-12-01", title: "장모님 방문", who: "all" },
    e3: { d: "2026-12-01", title: "체크한 일정", who: "dad" },
    shift: { a: "2026-11-29", off: false, o: {} },
    todo: {
      t0: { x: "출생신고 서류 챙기기", d: "2026-11-30", done: false, at: 1 },
      t1: { x: "기저귀 사기", d: "2026-12-01", done: false, at: 2 },
      t2: { x: "젖병 소독기 고르기", done: false, at: 3 },
      t3: { x: "끝난 일", d: "2026-12-01", done: true, at: 4 },
      k20261201e3: { x: "체크한 일정", c: true, d: "2026-12-01", done: true, at: 5 },
    },
  },
};
t("오늘 할 일 한 장", () => {
  const m = W.digest(doc, "2026-12-01");
  assert.equal(m.title, "오늘 할 일 · 12월 1일 (화)");
  assert.equal(m.body, ["👷 아빠 비번", "📅 10:30 산부인과 정기검진 (엄마)", "📅 장모님 방문", "☐ 출생신고 서류 챙기기 (밀린 일)", "☐ 기저귀 사기", "나중에 할 일 1개", "👶 지한이 예정일까지 D-14"].join("\n"));
  assert.equal(m.url, "./?go=todo");
});
t("마감일이 붙은 할 일은 그날(한국 자정이 지나면) 오늘 할 일로 와요", () => {
  const d2 = { events: { shift: { off: true }, todo: { a: { x: "분유 주문", d: "2026-12-03", done: false, at: 1 } } }, birthDate: "2026-12-15" };
  assert.equal(W.digest(d2, "2026-12-02").body, ["오늘 정해 둔 일정이나 할 일은 없어요.", "나중에 할 일 1개"].join("\n"));
  assert.equal(W.digest(d2, "2026-12-03").body, "☐ 분유 주문");
  assert.equal(W.digest(d2, "2026-12-04").body, "☐ 분유 주문 (밀린 일)");
});
t("근무: 손으로 바꾼 날과 끈 경우", () => {
  assert.equal(W.shiftLabel({ a: "2026-11-29", o: { d20261202: "연차" } }, "2026-12-02"), "연차");
  assert.equal(W.shiftLabel({ a: "2026-11-29" }, "2026-12-03"), "주간");
  assert.equal(W.shiftLabel({ off: true }, "2026-12-03"), null);
  assert.equal(W.shiftLabel(undefined, "2026-11-28"), "휴무");
});
t("접종·검진 날", () => {
  assert.match(W.digest({}, "2026-12-15").body, /💉 B형간염 1차 \(예정일 기준\)/);
  const b = W.digest({ birthDate: "2026-12-10" }, "2027-02-10").body;
  assert.match(b, /💉 DTaP·폴리오·Hib·폐렴구균·로타 1차$/m);
  assert.doesNotMatch(b, /예정일/);
  assert.doesNotMatch(W.digest({ birthDate: "2026-12-10", vax: { dtap1: "2027-02-10", ipv1: "2027-02-10", hib1: "2027-02-10", pcv1: "2027-02-10", rv1: "skip" } }, "2027-02-10").body, /💉/);
  assert.match(W.digest({ birthDate: "2026-12-10" }, "2026-12-24").body, /🩺 1차 영유아검진/);
});
t("예약한 날이 권장일을 대신해요 (알림·구글)", () => {
  const doc = { birthDate: "2026-12-15", vax: { bk_bcg1: "2026-12-20", bk_c1: "2026-12-20" }, events: { shift: { off: true }, b1: { d: "2027-01-06", t: "", title: "BCG 접종 (서구보건소)", who: "baby" }, bkm: { bk_bcg1: { p: "서구보건소", e: "b1" }, bk_c1: { e: "gone" } } } };
  assert.doesNotMatch(W.digest(doc, "2026-12-22").body, /BCG/); assert.match(W.digest(doc, "2027-01-06").body, /BCG 접종 \(서구보건소\)/);
  assert.doesNotMatch(W.digest({ ...doc, vax: { ...doc.vax, bcg1: "2027-01-06" } }, "2027-01-06").body, /BCG/);
  const g = W.gcalAuto(doc); assert.equal(g[W.gidOf("auto.vg20261222")], undefined);
  assert.ok(g[W.gidOf("auto.vg20270115")]); assert.ok(g[W.gidOf("auto.c1")]);   // 일정이 지워진 예약은 권장일 그대로
});
t("많으면 7줄까지", () => {
  const todo = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`t${i}`, { x: `일 ${i}`, d: "2027-01-05", at: i }]));
  const b = W.digest({ birthDate: "2026-12-10", vax: { bk_c1: "2026-12-11", bk_bcg1: "2026-12-11", bk_hepb2: "2026-12-11" }, events: { shift: { off: true }, todo } }, "2027-01-05").body.split("\n");
  assert.equal(b.length, 8); assert.equal(b[7], "…그리고 3개 더");
});

t("직접 적은 접종은 자동 접종과 겹치지 않아요 (아침 알림·구글)", () => {
  const birthDate = "2026-12-15", gid = W.gidOf("auto.vg20261222"), ev = (m, o = {}) => ({ hvq: { d: "2027-01-05", title: "보건소 진료", who: "baby", m, ...o } }), g = (events, vax = {}) => W.gcalAuto({ birthDate, events, vax });
  assert.ok(g({})[gid]); assert.ok(g(ev("황달 확인"))[gid]); assert.equal(g(ev("BCG접종"))[gid], undefined); assert.equal(g(ev("BCG접종"), { bcg1: "2027-01-05" })[gid], undefined);   // 맞은 뒤에도 하나만
  assert.ok(g({ ...ev("BCG접종"), gcal: { srv: 1 } })[gid]); assert.equal(g({ ...ev("BCG접종"), gcal: { srv: 1, srvV: 2 } })[gid], undefined);   // 옛 스크립트와 넣었다 뺐다 하지 않게
  assert.ok(g(ev("BCG접종", { who: "mom" }))[gid]); assert.ok(g({ ...ev("BCG접종"), bkm: { bk_bcg1: { n: "hvq" } } })[gid]);   // 엄마 일정, 떼어 둔 일정
  const two = W.vaxGroups(birthDate, {}).find(x => x.d === "2027-02-15"); assert.ok(two.doses.length > 1);
  assert.ok(g({ zz: { d: "2027-02-15", title: "로타 접종" } })[W.gidOf("auto." + two.id)]); assert.equal(g({ zz: { d: "2027-02-16", title: "2개월 접종" } })[W.gidOf("auto." + two.id)], undefined);   // 하나만 적었으면 나머지가 보여야 해요
  const body = (events, d) => W.digest({ birthDate, events: { shift: { off: true }, ...events } }, d).body;
  assert.match(body({}, "2026-12-29"), /예약하기: .*BCG/); assert.doesNotMatch(body(ev("BCG접종"), "2026-12-29"), /BCG/); assert.doesNotMatch(body({ todo: { t1: { x: "BCG접종", d: "2027-01-05", at: 1 } } }, "2026-12-29"), /BCG/);
  assert.doesNotMatch(body(ev("BCG접종"), "2026-12-22"), /BCG/); assert.match(body({}, "2026-12-22"), /💉 BCG/);
});
t("검진·접종 예약하기: 4주 전부터, 태어난 뒤에만", () => {
  const ids = (vax, day, birth = "2026-12-15") => W.bookings(birth, vax, day).filter(b => !b.booked).map(b => b.id).join(",");
  assert.equal(ids({}, "2026-12-14"), "");                              // 태어나기 전엔 없어요
  assert.equal(ids({}, "2026-12-15"), "bk_bcg1,bk_c1");                  // 1차 검진·BCG 는 태어나자마자
  assert.equal(ids({}, "2026-12-18"), "bk_bcg1,bk_c1,bk_hepb2");         // 1개월 접종(1/15) 28일 전
  assert.equal(ids({ bk_bcg1: "2026-12-16", c1: "2027-01-02" }, "2027-01-03"), "bk_hepb2");
  assert.equal(ids({ hepb2: "2027-01-15" }, "2027-01-20"), "bk_dtap1");   // 다 맞으면 사라지고, 2개월 접종(2/15)은 1/18부터
  assert.equal(ids({ bk_dtap1: "x" }, "2027-03-17"), "");                // 2차 검진(4/15) 은 3/18부터
  assert.equal(ids({ bk_dtap1: "2027-01-20" }, "2027-03-18"), "bk_c2,bk_dtap2");
  assert.equal(ids({}, "2028-05-18", "2026-12-15").split(",").filter(x => /bk_[co]/.test(x)).join(","), "bk_c4,bk_o1"); // 4차 + 구강 1차
  assert.equal(ids({}, "2026-12-29", "2026-12-25"), "bk_bcg1,bk_c1,bk_hepb2"); // 생일을 바꾸면 같이 옮겨져요
  const one = W.bookings("2026-12-15", {}, "2027-03-20").find(b => b.id === "bk_c2");
  assert.equal(one.d, "2027-04-15"); assert.equal(one.end, "2027-07-14");
  assert.match(W.digest({ birthDate: "2026-12-15", events: { shift: { off: true } } }, "2026-12-16").body, /^📞 예약하기: BCG 접종, 1차 영유아검진$/m);
  assert.match(W.digest({ events: { shift: { off: true } } }, "2026-12-16").body, /📞 예약하기: .*\(예정일 기준\)/);
  assert.doesNotMatch(W.digest({ birthDate: "2026-12-15", vax: { bk_bcg1: "2026-12-15", bk_c1: "2026-12-15" } }, "2026-12-16").body, /📞/);
});

process.env.WOONG_FAMILY = "yw-test-0000-0000";
const { slot, waitFor } = await import("./morning-push.mjs");
const at = s => new Date(s + ":00Z");
t("보낼 시간", () => {
  assert.equal(slot({ h: "07:00" }, at("2026-12-01T06:59")), null);
  assert.equal(slot({ h: "07:00" }, at("2026-12-01T07:00")), "2026-12-01");
  assert.equal(slot({ h: "07:00", sent: "2026-12-01" }, at("2026-12-01T07:15")), null);
  assert.equal(slot({ h: "07:00", sent: "2026-11-30" }, at("2026-12-01T09:59")), "2026-12-01");
  assert.equal(slot({ h: "07:00" }, at("2026-12-01T10:00")), null);
  assert.equal(slot({}, at("2026-12-01T07:30")), "2026-12-01");          // 시간 없으면 07:00
  assert.equal(slot({ h: "23:30" }, at("2026-12-02T00:45")), "2026-12-01"); // 자정 넘김 = 전날 회차
  assert.equal(slot({ h: "23:30", sent: "2026-12-01" }, at("2026-12-02T01:00")), null);
  assert.equal(slot({ h: "23:30" }, at("2026-12-02T02:30")), null);
});
t("GitHub 가 일찍 돌면 기다렸다가 보내요", () => {
  assert.equal(waitFor({ h: "07:00" }, at("2026-12-03T06:43")), 17);          // 오늘 아침처럼 06:43 에 돌면 17분 기다림
  assert.equal(waitFor({ h: "07:00" }, at("2026-12-03T03:50")), 190);
  assert.equal(waitFor({ h: "07:00" }, at("2026-12-03T03:49")), null);         // 너무 멀면 다음 실행에 맡겨요
  assert.equal(waitFor({ h: "07:00" }, at("2026-12-03T07:00")), null);         // 지금이면 기다리지 않고 바로 (slot)
  assert.equal(waitFor({ h: "07:00", sent: "2026-12-03" }, at("2026-12-03T06:43")), null);
  assert.equal(waitFor({ h: "07:00", sent: "2026-12-02" }, at("2026-12-03T06:43")), 17);
  assert.equal(waitFor({ h: "00:30" }, at("2026-12-02T23:00")), 90);           // 자정 넘어 다음 날 회차
  assert.equal(waitFor({ h: "00:30", sent: "2026-12-03" }, at("2026-12-02T23:00")), null);
});

t("지원사업 신청 마감 알림", () => {
  const sup = JSON.parse(readFileSync(join(ROOT, "seogu-support.json"), "utf8"));
  const days = Object.fromEntries(sup.stages.flatMap(s => s.sections.flatMap(x => x.items)).filter(i => i.todo?.days).map(i => [i.id, i.todo.days]));
  assert.deepEqual(Object.fromEntries(Object.entries(W.SUP_DUE).map(([k, v]) => [k, v[0]])), days, "seogu-support.json 의 todo.days 와 SUP_DUE 가 달라요");
  const base = { birthDate: "2026-12-15", events: { todo: {} }, growth: { sup: { b06: "y", r21: "y", b05: "n" }, supDone: {} } };
  const soft = sup.stages.flatMap(s => s.sections.flatMap(x => x.items)).filter(i => i.todo?.soft).map(i => i.id).sort().join();
  assert.equal(soft, "b06,r19,r21"); assert.equal(Object.entries(W.SUP_DUE).filter(([, v]) => v[2]).map(([k]) => k).sort().join(), soft);
  // b06(권장 날짜): 12/15 + 29일 = 1/13. 1/6 부터, 1/5 는 아직. "마감"이라고 하지 않아요.
  assert.match(W.digest(base, "2027-01-06").body, /📌 첫만남이용권·광주 출산축하금 신청: 1\/13까지 하면 좋아요/);
  assert.doesNotMatch(W.digest(base, "2027-01-06").body, /마감|지남/);
  assert.doesNotMatch(W.digest(base, "2027-01-05").body, /📌/);
  assert.match(W.digest(base, "2027-01-13").body, /첫만남이용권·광주 출산축하금 신청: 1\/13까지/);
  assert.match(W.digest(base, "2027-01-20").body, /첫만남이용권·광주 출산축하금: 아직 신청할 수 있어요 \(늦으면 일부 못 받을 수 있어요\)/);   // 지난 뒤 일주일마다
  assert.doesNotMatch(W.digest(base, "2027-04-07").body, /첫만남/);
  const hard = { ...base, growth: { sup: { b05: "y" } } };   // 진짜 기한은 그대로
  assert.match(W.digest(hard, "2027-01-06").body, /희망아이 산모산후관리비 신청 마감 D-7/); assert.match(W.digest(hard, "2027-01-13").body, /오늘 마감/); assert.doesNotMatch(W.digest(hard, "2027-01-20").body, /희망아이/);
  assert.doesNotMatch(W.digest(base, "2027-01-14").body, /첫만남/);
  // 신청 완료했거나, 오늘 날짜 홈 할 일로 이미 나오면 빼요. 미해당은 안 나와요.
  assert.doesNotMatch(W.digest({ ...base, growth: { ...base.growth, supDone: { b06: "2026-12-20" } } }, "2027-01-10").body, /첫만남/);
  const withTodo = { ...base, events: { todo: { t1: { x: "첫만남 신청", d: "2027-01-10", done: false, at: 1, sp: "b06" } } } };
  assert.doesNotMatch(W.digest(withTodo, "2027-01-10").body, /📌 첫만남/);
  assert.match(W.digest(withTodo, "2027-01-10").body, /☐ 첫만남 신청/);
  assert.doesNotMatch(W.digest(base, "2027-01-12").body, /희망아이/);
  // 생일을 안 넣었으면 예정일 기준이라고 붙여요.
  assert.match(W.digest({ ...base, birthDate: undefined }, "2027-01-06").body, /하면 좋아요 \(예정일 기준\)/);
});

t("구글에서 지운 일정: 휴지통으로, 많으면 먼저 물어봐요", () => {
  const ev = Object.fromEntries([..."abcdefg"].map(c => ["e" + c, { d: "2026-12-25", t: "", title: "일정 " + c, who: "all", m: "메모 " + c, g: W.gidOf("e" + c) }]));
  const gone = l => l.map(c => ({ id: W.gidOf("e" + c), status: "cancelled" }));
  const p = W.gcalPullPlan(gone(["a", "b"]), ev, 1000);
  assert.equal(p.del.join(), "ea,eb"); assert.equal(p.gone, 2); assert.equal(p.trash.ea.m, "메모 a"); assert.equal(p.trash.ea.by, "g"); assert.equal(p.trash.ea.g, undefined);
  const q = W.gcalPullPlan(gone([..."abcdef"]), ev); assert.equal(q.del.length, 0); assert.equal(q.hold.length, 6);
  assert.equal(W.gcalPullPlan(gone([..."abcde"]), ev).del.length, 5);
  // 물어보는 중에 더 지워지면 그것도 물어봐요
  assert.equal(W.gcalPullPlan(gone(["a"]), { ...ev, gcal: { hold: { eb: 1, ec: 1, ed: 1, ee: 1, ef: 1 } } }).hold.join(), "ea");
  const id = W.backId("ea", 1000); assert.match(id, /^r[a-z0-9]+$/); assert.equal(W.appIdOf(W.gidOf(id)), id);
  assert.equal(W.gcalPullPlan(gone(["a"]), { [id]: { ...ev.ea, g: W.gidOf(id) } }).del.length, 0);   // 되돌린 일정은 다시 안 지워져요
  assert.equal(W.trashOld({ a: { x: 0 }, b: { x: 29 * 864e5 } }, 31 * 864e5).join(), "a");
});
t("할 일이 캘린더와 이어져 있으면 알림에는 한 번만, 날짜는 일정의 날", () => {
  const doc = { birthDate: "2026-12-15", vax: { bk_c1: "2026-12-28" }, events: { tdt1: { d: "2027-01-09", t: "", title: "여권 사진", who: "all" }, bkx: { d: "2027-01-18", t: "10:00", title: "1차 영유아검진 (서구보건소)", who: "baby" }, bkm: { bk_c1: { e: "bkx" } },
    todo: { t1: { x: "여권 사진", d: "2027-01-09", e: "tdt1", at: 1 }, t2: { x: "검진 가기", d: "2027-01-10", b: "bk_c1", at: 2 } } } };
  assert.equal(W.digest(doc, "2027-01-09").body.match(/여권 사진/g).length, 1);
  assert.match(W.digest(doc, "2027-01-10").body, /☐ 여권 사진 \(밀린 일\)/); assert.doesNotMatch(W.digest(doc, "2027-01-10").body, /검진 가기/);
  const b = W.digest(doc, "2027-01-18").body; assert.match(b, /10:00 1차 영유아검진/); assert.doesNotMatch(b, /검진 가기/);
  // 할 일에 적어 둔 'BCG 예약하기'(예약 전)는 앱이 알려 주는 예약하기 줄과 겹치지 않아요
  const pre = d => W.digest({ birthDate: "2026-12-15", events: { todo: { t1: { x: "bcg 예약하기", d, st: 1, b: "bk_bcg1", at: 1 } } } }, "2026-12-28").body;
  assert.doesNotMatch(pre("2026-12-28"), /📞.*BCG/); assert.match(pre("2026-12-30"), /📞.*BCG/);
  // 일정이 지워졌으면 할 일에 적은 날로
  delete doc.events.bkx; assert.match(W.digest(doc, "2027-01-10").body, /☐ 검진 가기/);
});

console.log(`\n${n}개 모두 통과`);
