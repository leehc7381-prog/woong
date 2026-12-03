# 영웅이 육아노트

유튜브·인스타 릴스 육아 꿀팁을 올리면 제미나이가 소리와 화면을 함께 분석해 카테고리별로 정리해 주는 웹앱이에요. 가족 코드로 부부가 같은 목록을 함께 봐요.

## 구성
- `index.html`: 앱 전체 (빌드 과정 없음)
- `firebase-config.js`: Firebase 웹 설정 (공개 값)
- `firestore.rules`: Firestore 보안 규칙(2단계). Firebase 콘솔 → Firestore → 규칙 탭에 붙여넣어요. 기록을 새 방식으로 옮긴 뒤 **예전 사본이 정리된 다음**(앱 설정 → 백업 아래 "예전 사본 정리 끝")에 게시해요. 그 전에는 `firestore-step1.rules`. 자세한 건 `docs/storage-plan.md`.
- `manifest.webmanifest`, `icon-*.png`: 홈 화면 앱 설정

## 데이터
- `families/{가족코드}`: `{ createdAt, geminiKey?, autoFeed?, birthDate?, growth, care, events, vax }` (보안 규칙이 이 필드만 허용해요)
- `families/{가족코드}/tips/{id}`: 꿀팁
- `families/{가족코드}/categories/{id}`: AI가 새로 만든 카테고리

## 아침 알림
- `.github/workflows/morning-push.yml` 이 `scripts/morning-push.mjs` 를 돌려서 (한 시간마다 예약해요. GitHub 가 늦게 돌려도 3시간 안에 보낼 알림은 그 시각까지 기다렸다가 보내요), 휴대폰마다 고른 시간(오른쪽 위 톱니 설정, 기본 07:00)에 오늘 할 일·일정·아빠 근무를 웹 푸시로 보내요. 보낸 날은 `sent` 에 적어서 하루 한 번만 가요.
- 알림 내용 계산, 예정일·근무 기준일·접종표는 `woong-data.js` 한 곳에 있고 앱과 알림 작업이 같이 써요. `node scripts/test-digest.mjs` 로 시험해요 (PR 마다 자동).
- 저장소 Secret `WOONG_FAMILY` 에 가족 코드를 넣어야 해요. 앱에서 가족 코드를 바꾸면 이것도 바꿔야 해요. 알림 열쇠는 앱이 `events.pushKey` 에, 휴대폰별 구독은 `events.push.<id>` 에 둬요 (규칙 변경 없음).
- 각 휴대폰에서 오른쪽 위 톱니 설정 → 알림 → "이 휴대폰에서 알림 받기", 받을 시간 고르기. 아이폰은 홈 화면에 추가한 앱에서만 돼요 (iOS 16.4 이상).
- 공개 저장소에 60일 동안 커밋이 없으면 GitHub 가 예약 작업을 멈추고 메일을 보내요. 그러면 Actions → '오늘 할 일 알림' → Enable workflow. (주간 꿀팁 업데이트가 커밋을 만들어서 보통은 안 멈춰요.) 앱 설정(톱니)에 '마지막으로 알림 보낸 날'이 있고, 2일 넘게 안 가면 경고가 떠요.
- 알림 작업은 가족 코드(Secret)를 갖고 돌아서, 쓰는 GitHub Action 은 커밋 SHA 로, `web-push` 는 `package-lock.json` 으로 고정해요 (`npm ci --ignore-scripts`). 올릴 때는 버전을 확인하고 SHA·lock 을 같이 바꿔요.

## 알림 (가족 공유 구글 캘린더 "영웅이")
- 일정 알림과 수유 알림은 가족이 같이 쓰는 구글 캘린더 **"영웅이" 하나**로만 와요. 아이폰 단축어·시계 알람·"앱에서만" 알람은 없어졌어요.
- 앱 일정 하나 = 구글 일정 하나. 구글 일정 id 는 앱 일정 id 로 만들어서(`gidOf`) 두 폰이 늘 같은 구글 일정을 가리켜요. 제목으로 찾지 않아요.
  고치면 그 일정을 PUT(제자리 수정), 지우면 DELETE. 가족 문서: `events[id].g`(구글 id), `events[id].gs`(구글에 반영 필요), `events[id].na`(알림 끔), `events.gdel.{구글id}`(지웠는데 구글엔 아직 있음), `events.gcal = { calId, feed }`.
- 반영이 안 된 게 있으면 두 폰 모두 위에 "⚠️ 구글 캘린더에 반영 안 된 일정 N개 · 구글에 넣기"(지운 게 남으면 "알림이 아직 올 수 있어요 · 지금 지우기")가 떠요.
- **알림 설정은 사람마다 따로예요.** 앱은 일정에 `reminders.useDefault` 만 달아요. 두 사람이 각자 구글 캘린더 → 영웅이 → 설정 → 일정 알림을 **30분 전, 0분 전**으로 맞춰야 둘 다 받아요.
- **아이폰은 Google 캘린더 앱**을 깔아야 알림이 와요 (기본 캘린더 앱은 구글 알림 설정을 안 따라요). 갤럭시도 Google 캘린더 앱 추천.
- **앱이 원본이에요.** 구글 캘린더에서 직접 고친 내용은 앱으로 돌아오지 않아요. 고치기·지우기는 앱에서 해요.
- 처음 한 번: 캘린더 만들기 → 엄마 Gmail 과 "일정 변경" 권한으로 공유 → 캘린더 ID(…@group.calendar.google.com)를 앱 설정 → 구글 캘린더 알림에 붙여 넣기 (가족 문서에 저장돼 두 폰이 같이 써요). 두 Gmail 모두 구글 클라우드 → 대상 → 테스트 사용자에 있어야 해요.

## 보안 메모 (꼭 읽기)
- **같은 github.io 계정에 시험용 앱을 올리지 마세요.** 앱 주소가 `leehc7381-prog.github.io/woong/` 라서, 같은 계정의 다른 GitHub Pages 앱(`…github.io/다른앱/`)과 휴대폰 저장소(localStorage)를 같이 써요. 그 앱이 가족 코드(`yw.family` = 아이 기록 전부)와 제미나이 키를 읽을 수 있어요.
  - 가장 좋은 방법: woong 만 올리는 별도 GitHub 계정(또는 조직)으로 옮기거나 자기 도메인을 붙이기. 주소가 바뀌면 구글 클라우드의 "승인된 자바스크립트 원본"과 앱의 `GCID_DEFAULT`, 각 휴대폰의 홈 화면 앱·알림을 다시 설정해야 해요.
- **구글 캘린더 권한은 `calendar.events`** 예요. 공유받은 캘린더에 쓰려면 이 권한이 필요해요(`calendar.app.created`, `calendar.events.owned` 로는 엄마 쪽이 못 써요). 대신 앱 코드는 `gcalApi` 한 곳에서 `calendars/{영웅이 캘린더 ID}` 와 그 `/events` 만 부르고, 다른 캘린더 id 는 어디에도 안 써요.
- 구글 로그인 열쇠(access token)는 휴대폰에 저장하지 않고 앱이 켜져 있는 동안 메모리에만 둬요. 앱을 닫으면 사라져서, 다시 열고 처음 저장할 때 구글 창이 잠깐 떴다 닫혀요.
- 클라이언트 ID 는 앱 코드(`GCID_DEFAULT`)에만 있어요. 가족 문서의 `events.gcal.cid` 는 읽지 않아요.
