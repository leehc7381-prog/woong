// 영웅이노트에서 앱(index.html)과 알림 작업(scripts/morning-push.mjs)이 같이 쓰는 값과 "오늘 할 일" 계산.
// 여기만 고치면 앱 화면과 알림이 같이 바뀌어요. 브라우저에서는 <script src>, Node 에서는 vm 으로 읽어요.
// 고친 뒤에는 node scripts/test-digest.mjs 로 확인해요 (PR 마다 자동으로도 돌아요).
globalThis.WOONG = (() => {
  "use strict";
  const DUE = "2026-12-15";              // 영웅이 예정일 (생일을 넣기 전까지 접종·검진 날짜 기준)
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
    p04: [1, "서구 임신출산축하용품"], b06: [30, "첫만남이용권·광주 출산축하금"], b05: [30, "서구 희망아이 산모산후관리비"],
    b04: [60, "광주형 산후조리비"], b12: [60, "산모·신생아 건강관리"], r21: [60, "부모급여"], r19: [60, "아동수당"],
  };
  const SUP_WARN = 7;

  // ---------- 날짜 (모두 "YYYY-MM-DD" 글자로, 시간대와 상관없이) ----------
  const pad = n => String(n).padStart(2, "0");
  const ymdOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmt = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addMD = (ds, m, d) => { const b = parse(ds); return fmt(new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + m, b.getUTCDate() + d))); };
  const dayDiff = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
  const str = (v, max = 200) => (typeof v === "string" ? v.trim() : "").slice(0, max);
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  const WHO = { mom: "엄마", dad: "아빠", baby: "영웅이" };
  const obj = v => (v && typeof v === "object" ? v : {});

  // 아빠 근무 (교대 순서 + 손으로 바꾼 날)
  function shiftLabel(sh, ds) {
    sh = obj(sh);
    if (sh.off === true) return null;
    const o = str(obj(sh.o)["d" + ds.replace(/-/g, "")], 8);
    return o || SHIFT_CYCLE[((dayDiff(ds, ymdOk(sh.a) ? sh.a : SHIFT_ANCHOR) % 4) + 4) % 4];
  }

  // birth = 생일(없으면 예정일), vax = 가족 문서 vax. [{ id: "bk_c2", kind: chk|vac, title, sub, tip, d: 시작일, end: 마지막 날, booked }]
  function bookings(birth, vax, today) {
    vax = obj(vax);
    if (!ymdOk(birth) || today < birth) return [];
    const out = [];
    const add = (key, kind, title, sub, tip, d, end, done) => {
      const from = addMD(d, 0, -BOOK_LEAD);
      if (done || today > end || today < (from > birth ? from : birth)) return;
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

  // 알림 한 장. doc 은 가족 문서 모양 그대로 ({ events: { <일정>, shift, todo }, vax, birthDate }).
  // 앱의 '미리 보기'와 알림 작업이 둘 다 이걸 불러요.
  function digest(doc, today) {
    const ev = obj(doc.events), vax = obj(doc.vax), todo = obj(ev.todo);
    const birthSet = ymdOk(doc.birthDate), birth = birthSet ? doc.birthDate : DUE, t = parse(today), lines = [];

    const sl = shiftLabel(ev.shift, today);
    if (sl) lines.push(`👷 아빠 ${sl}`);

    // 캘린더 일정 (오늘 걸친 것). 홈에서 이미 체크한 건 빼요.
    const mark = id => ("k" + today.replace(/-/g, "") + String(id).replace(/[^a-z0-9]/gi, "")).slice(0, 30);
    const cal = [];
    for (const [id, e] of Object.entries(ev)) {
      if (!e || typeof e !== "object" || !ymdOk(e.d) || !str(e.title, 60)) continue;
      const end = ymdOk(e.d2) && e.d2 > e.d ? e.d2 : e.d;
      if (e.d > today || end < today || obj(todo[mark(id)]).done === true) continue;
      const tm = /^\d{2}:\d{2}$/.test(e.t || "") ? e.t : "";
      cal.push({ tm, s: `📅 ${tm ? tm + " " : ""}${str(e.title, 60)}${WHO[e.who] ? ` (${WHO[e.who]})` : ""}` });
    }
    cal.sort((a, b) => (a.tm || "99").localeCompare(b.tm || "99"));

    // 예방접종·영유아검진: 그날이 접종일인 것 중 아직 안 맞은 것
    const est = birthSet ? "" : " (예정일 기준)", left = {};
    for (const [id, v, n, from, , kind, , calDay] of VDOSES)
      if (kind !== "o" && vax[id] !== "skip" && !ymdOk(vax[id]) && addMD(birth, ...(calDay || from)) === today) (left[n] ||= []).push(VAC[v][0]);
    if (Object.keys(left).length)
      cal.push({ s: "💉 " + Object.entries(left).sort((a, b) => +b[0] - +a[0]).map(([n, nm]) => `${nm.join("·")}${+n ? ` ${n}차` : ""}`).join(", ") + est });
    for (const [id, m, d, title] of CHECK_EV) if (addMD(birth, m, d) === today && !ymdOk(vax[id])) cal.push({ s: `🩺 ${title}${est}` });

    // 검진·접종 예약하기 (4주 전부터, 예약 체크 전까지) 한 줄로
    const bks = bookings(birth, vax, today).filter(b => !b.booked);
    if (bks.length) cal.push({ s: `📞 예약하기: ${bks.map(b => b.title).join(", ")}${est}` });

    // 지원사업 신청 마감 (해당 표시, 신청 완료 전, 마감 7일 안). 그날 날짜가 붙은 홈 할 일로 이미 나오는 건 빼요.
    const g = obj(doc.growth), sup = obj(g.sup), supDone = obj(g.supDone);
    const supLines = [];
    for (const [id, [days, name]] of Object.entries(SUP_DUE)) {
      if (sup[id] !== "y" || supDone[id]) continue;
      const due = addMD(birth, 0, days - 1), left = dayDiff(due, today);
      if (left < 0 || left > SUP_WARN) continue;
      if (Object.values(todo).some(v => v && v.sp === id && v.done !== true && v.c !== true && ymdOk(v.d) && v.d <= today)) continue;
      supLines.push({ left, s: `📌 ${name} 신청 ${left ? `마감 D-${left}` : "오늘 마감"}${est}` });
    }
    supLines.sort((a, b) => a.left - b.left).forEach(x => cal.push({ s: x.s }));

    // 오늘 할 일: 날짜가 붙은 것 중 아직 안 한 것 (밀린 것도 남아 있어요)
    const open = Object.values(todo).filter(v => v && typeof v === "object" && v.c !== true && v.done !== true && str(v.x, 80));
    const items = open.filter(v => ymdOk(v.d) && v.d <= today).sort((a, b) => (+a.at || 0) - (+b.at || 0))
      .map(v => `☐ ${str(v.x, 80)}${v.d < today ? " (밀린 일)" : ""}`);
    const later = open.filter(v => !ymdOk(v.d) || v.d > today).length;

    const body = [...cal.map(c => c.s), ...items], MAX = 7, shown = body.slice(0, MAX);
    if (body.length > MAX) shown.push(`…그리고 ${body.length - MAX}개 더`);
    if (!body.length) shown.push("오늘 정해 둔 일정이나 할 일은 없어요.");
    if (later) shown.push(`나중에 할 일 ${later}개`);
    if (!birthSet && today < DUE) shown.push(`👶 영웅이 예정일까지 D-${dayDiff(DUE, today)}`);
    return {
      title: `오늘 할 일 · ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 (${DOW[t.getUTCDay()]})`,
      body: [...lines, ...shown].join("\n"),
      tag: "yw-today", url: "./?go=todo",
    };
  }

  return { DUE, SHIFT_ANCHOR, SHIFT_CYCLE, VAC, VDOSES, CHECK_EV, BOOK_LEAD, bookings, SUP_DUE, SUP_WARN, digest, shiftLabel, addMD, dayDiff };
})();
