# 지한이 육아노트

유튜브·인스타 릴스 육아 꿀팁을 올리면 제미나이가 소리와 화면을 함께 분석해 카테고리별로 정리해 주는 웹앱이에요. 가족 코드로 부부가 같은 목록을 함께 봐요.

## 구성
- `index.html`: 앱 전체 (빌드 과정 없음)
- `firebase-config.js`: Firebase 웹 설정 (공개 값)
- `firestore.rules`: Firestore 보안 규칙(2단계). Firebase 콘솔 → Firestore → 규칙 탭에 붙여넣어요. 기록을 새 방식으로 옮긴 뒤 **예전 사본이 정리된 다음**(앱 설정 → 백업 아래 "예전 사본 정리 끝")에 게시해요. 그 전에는 `firestore-step1.rules`. 자세한 건 `docs/storage-plan.md`.
  - **새 가족 코드를 만들 때:** 평소에는 규칙이 새 가족 문서를 못 만들게 막아요(`create: if false`). 꼭 만들어야 하면 ① Firebase 콘솔 → Firestore → 규칙에서 `match /families/{code}` 안의 `allow create: if false;` 를 `allow create: if request.auth != null && request.resource.data.keys().hasOnly(famFields()) && famShapeOk(request.resource.data);` 로 바꿔 게시 → ② 앱에서 "새 가족 코드 만들기" → ③ **바로** `if false` 로 되돌려 게시해요. 꿀팁·기록 문서는 가족 문서가 있을 때만 쓸 수 있어요. 이미 쓰는 코드는 규칙을 바꿔도 그대로 돼요.
- `manifest.webmanifest`, `icon-*.png`: 홈 화면 앱 설정
- 화면 테마: `index.html` 의 `data-skin` 블록. 설정 맨 위에서 골라요. `clay`(소프트 클레이 & 벤토, 시제품)는 색까지 정해져 있고 홈 맨 위는 `clayToday()` 가 그려요.

## 시험 (PR 마다 자동)
- `node scripts/test-digest.mjs`: 날짜·알림·말로 기록하기·구글 가져오기 계산
- `node scripts/test-app.mjs`: 진짜 앱을 크롬으로 열어 눌러 봐요. 이름 일부를 붙이면 그것만 돌아요 (`node scripts/test-app.mjs "8."`).
- `node scripts/test-apps-script.mjs`: 자동 동기화 스크립트를 흉내 낸 구글과 에뮬레이터로 (에뮬레이터가 있을 때만)
- `node scripts/test-rules.mjs`: Firestore 에뮬레이터에서 보안 규칙. `FIRESTORE_EMULATOR_HOST=127.0.0.1:8099` 를 주면 `test-app.mjs` 도 "두 폰" 시험까지 해요. 에뮬레이터 띄우는 법은 `.github/workflows/test.yml` 에 있어요. 진짜 가족 자료에는 닿지 않아요.

## 데이터
- `families/{가족코드}`: `{ createdAt, geminiKey?, autoFeed?, birthDate?, growth, care, events, vax }` (보안 규칙이 이 필드만 허용해요)
  - `events.trash.{일정id}`: 지운 일정 (30일 뒤 앱이 지워요. `x` 지운 때, `by` g=구글에서·a=앱에서), `events.gcal.hold`: 구글에서 한꺼번에 5개 넘게 사라져서 물어보는 중인 일정, `events.bk`: 마지막 백업 날짜
- `families/{가족코드}/logs/{YYYY-MM}`: 달마다 육아 기록(`care`). `diary` 도 규칙은 허용하지만 아직 안 써요 (`docs/storage-plan.md`)
- `families/{가족코드}/tips/{id}`: 꿀팁
- `families/{가족코드}/categories/{id}`: AI가 새로 만든 카테고리

## 아침 알림
- `.github/workflows/morning-push.yml` 이 `scripts/morning-push.mjs` 를 돌려서 (한 시간마다 예약해요. GitHub 가 늦게 돌려도 3시간 안에 보낼 알림은 그 시각까지 기다렸다가 보내요), 휴대폰마다 고른 시간(오른쪽 위 톱니 설정, 기본 07:00)에 오늘 할 일·일정·아빠 근무를 웹 푸시로 보내요. 보낸 날은 `sent` 에 적어서 하루 한 번만 가요.
- 알림 내용 계산, 예정일·근무 기준일·접종표는 `woong-data.js` 한 곳에 있고 앱과 알림 작업이 같이 써요. `node scripts/test-digest.mjs` 로 시험해요 (PR 마다 자동).
- 저장소 Secret `WOONG_FAMILY` 에 가족 코드를 넣어야 해요. 앱에서 가족 코드를 바꾸면 이것도 바꿔야 해요. 알림 열쇠는 앱이 `events.pushKey` 에, 휴대폰별 구독은 `events.push.<id>` 에 둬요 (규칙 변경 없음).
- 각 휴대폰에서 오른쪽 위 톱니 설정 → 알림 → "이 휴대폰에서 알림 받기", 받을 시간 고르기. 아이폰은 홈 화면에 추가한 앱에서만 돼요 (iOS 16.4 이상).
- 공개 저장소에 60일 동안 커밋이 없으면 GitHub 가 예약 작업을 멈추고 메일을 보내요. 그러면 Actions → '오늘 할 일 알림' → Enable workflow. (주간 꿀팁 업데이트가 커밋을 만들어서 보통은 안 멈춰요.) 앱 설정(톱니)에 '마지막으로 알림 보낸 날'이 있고, 2일 넘게 안 가면 경고가 떠요.
- 알림 작업은 가족 코드(Secret)를 갖고 돌아서, 쓰는 GitHub Action 은 커밋 SHA 로, `web-push` 는 `package-lock.json` 으로 고정해요 (`npm ci --ignore-scripts`). 올릴 때는 버전을 확인하고 SHA·lock 을 같이 바꿔요.

## 알림 (가족 공유 구글 캘린더 "지한이")
- 일정 알림과 수유 알림은 가족이 같이 쓰는 구글 캘린더 **"지한이" 하나**로만 와요. 아이폰 단축어·시계 알람·"앱에서만" 알람은 없어졌어요.
- 앱 일정 하나 = 구글 일정 하나. 구글 일정 id 는 앱 일정 id 로 만들어서(`gidOf`) 두 폰이 늘 같은 구글 일정을 가리켜요. 제목으로 찾지 않아요.
  고치면 그 일정을 PUT(제자리 수정), 지우면 DELETE. 가족 문서: `events[id].g`(구글 id), `events[id].gs`(구글에 반영 필요), `events[id].na`(알림 끔), `events.gdel.{구글id}`(지웠는데 구글엔 아직 있음), `events.gcal = { calId, feed }`.
- 반영이 안 된 게 있으면 두 폰 모두 위에 "⚠️ 구글 캘린더에 반영 안 된 일정 N개 · 구글에 넣기"(지운 게 남으면 "알림이 아직 올 수 있어요 · 지금 지우기")가 떠요.
- **알림 설정은 사람마다 따로예요.** 앱은 일정에 `reminders.useDefault` 만 달아요. 두 사람이 각자 구글 캘린더 → 지한이 → 설정 → 일정 알림을 **30분 전, 0분 전**으로 맞춰야 둘 다 받아요.
- **아이폰은 Google 캘린더 앱**을 깔아야 알림이 와요 (기본 캘린더 앱은 구글 알림 설정을 안 따라요). 갤럭시도 Google 캘린더 앱 추천.
- **양쪽에서 고칠 수 있어요.** 구글에서 넣거나 고치거나 지운 일정은 캘린더 탭의 "구글 캘린더에서 가져오기"나 앱에서 구글에 넣을 때 들어와요. 양쪽에서 고쳤으면 앱에서 고친 게 이겨요.
- **지운 일정은 30일 동안 휴지통에 있어요** (캘린더 탭 → 지운 일정). 되돌리면 앱과 구글 둘 다 돌아와요. 구글은 지운 id 를 다시 못 써서 새 id 로 넣어요. 구글에서 한꺼번에 5개 넘게 지워졌으면 지우기 전에 물어봐요.
- **자동 동기화는 구글 앱스 스크립트가 10분마다 해요** (`apps-script/`). 아래 "자동 동기화 넣기"를 한 번 하면 돼요. 안 넣었거나 멈추면 앱 설정에 "꺼져 있음"·"멈춰 있음"이 보여요. (GitHub Actions 로는 돌리지 않아요. 약관이 서버처럼 쓰는 걸 막아요)
- 처음 한 번: 캘린더 만들기 → 엄마 Gmail 과 "일정 변경" 권한으로 공유 → 캘린더 ID(…@group.calendar.google.com)를 앱 설정 → 구글 캘린더 알림에 붙여 넣기 (가족 문서에 저장돼 두 폰이 같이 써요). 두 Gmail 모두 구글 클라우드 → 대상 → 테스트 사용자에 있어야 해요.

### 자동 동기화 넣기 (처음 한 번, 컴퓨터에서)
1. **"지한이" 캘린더를 만든 구글 계정**으로 <https://script.google.com> → 새 프로젝트.
2. 왼쪽 톱니(프로젝트 설정) → "편집기에서 'appsscript.json' 매니페스트 파일 표시" 체크. 같은 화면 아래 스크립트 속성에 `WOONG_FAMILY` = 앱 설정의 가족 코드.
3. 편집기로 돌아가 `appsscript.json` 과 `Code.gs` 내용을 이 저장소 `apps-script/` 의 같은 이름 파일로 통째로 바꾸고 저장.
4. 위쪽 함수 목록에서 `start` → 실행 → 권한 허용. 내가 만든 스크립트라 "확인하지 않은 앱" 화면이 나오면 고급 → 이동.
5. 실행 기록에 "다 됐어요!"가 보이면 끝. 끄려면 `stop` 을 실행해요.

- 권한은 캘린더 일정(`calendar.events`), 외부 요청, 예약 세 가지예요. 캘린더 권한은 이 계정의 다른 캘린더에도 닿지만 코드는 앱에 적힌 "지한이" 캘린더만 불러요. 스크립트를 다른 사람과 공유하지 마세요 (가족 코드가 들어 있어요).
- `woong-data.js` 의 근무·접종·캘린더 계산을 고치면 `node scripts/build-apps-script.mjs` 로 `Code.gs` 를 다시 만들고, 앱스 스크립트에도 다시 붙여 넣어요. 앱에서 가족 코드를 바꾸면 스크립트 속성도 바꿔요.
- 하루 한도는 개인 계정에서 모두 합쳐 90분이에요 (10분마다면 한 번에 37초까지).

## 보안 메모 (꼭 읽기)
- **같은 github.io 계정에 시험용 앱을 올리지 마세요.** 앱 주소가 `leehc7381-prog.github.io/woong/` 라서, 같은 계정의 다른 GitHub Pages 앱(`…github.io/다른앱/`)과 휴대폰 저장소(localStorage)를 같이 써요. 그 앱이 가족 코드(`yw.family` = 아이 기록 전부)와 제미나이 키를 읽을 수 있어요.
  - 지금은 `HERO-` 저장소가 같은 주소에 있어요. HERO 의 "전체 백업" 파일에는 이 앱의 **가족 코드와 제미나이 키**도 같이 들어가고, "되살리기"는 이 앱 값도 지우고 옛것으로 바꿔요. HERO 백업 파일을 남에게 보내지 말고, 육아노트를 쓰는 폰에서 되살리지 마세요.
  - 가장 좋은 방법: woong 만 올리는 별도 GitHub 계정(또는 조직)으로 옮기거나 자기 도메인을 붙이기. 주소가 바뀌면 구글 클라우드의 "승인된 자바스크립트 원본"과 앱의 `GCID_DEFAULT`, 각 휴대폰의 홈 화면 앱·알림을 다시 설정해야 해요.
- **구글 캘린더 권한은 `calendar.events`** 예요. 공유받은 캘린더에 쓰려면 이 권한이 필요해요(`calendar.app.created`, `calendar.events.owned` 로는 엄마 쪽이 못 써요). 대신 앱 코드는 `gcalApi` 한 곳에서 `calendars/{지한이 캘린더 ID}` 와 그 `/events` 만 부르고, 다른 캘린더 id 는 어디에도 안 써요.
- 구글 로그인 열쇠(access token)는 휴대폰에 저장하지 않고 앱이 켜져 있는 동안 메모리에만 둬요. 앱을 닫으면 사라져서, 다시 열고 처음 저장할 때 구글 창이 잠깐 떴다 닫혀요.
- 클라이언트 ID 는 앱 코드(`GCID_DEFAULT`)에만 있어요. 가족 문서의 `events.gcal.cid` 는 읽지 않아요.
