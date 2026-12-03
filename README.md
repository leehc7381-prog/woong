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

## 보안 메모 (꼭 읽기)
- **같은 github.io 계정에 시험용 앱을 올리지 마세요.** 앱 주소가 `leehc7381-prog.github.io/woong/` 라서, 같은 계정의 다른 GitHub Pages 앱(`…github.io/다른앱/`)과 휴대폰 저장소(localStorage)를 같이 써요. 그 앱이 가족 코드(`yw.family` = 아이 기록 전부)와 제미나이 키를 읽을 수 있어요.
  - 가장 좋은 방법: woong 만 올리는 별도 GitHub 계정(또는 조직)으로 옮기거나 자기 도메인을 붙이기. 주소가 바뀌면 구글 클라우드의 "승인된 자바스크립트 원본"과 앱의 `GCID_DEFAULT`, 각 휴대폰의 홈 화면 앱·알림을 다시 설정해야 해요.
  - 구글 캘린더 로그인 열쇠는 이제 휴대폰에 저장하지 않고 앱이 켜져 있는 동안 메모리에만 둬요.
- **구글 캘린더 권한**: 앱은 `https://www.googleapis.com/auth/calendar.app.created` 만 요청해요. 처음 넣을 때 내 구글 계정에 "영웅이 알람" 캘린더를 만들고 거기에만 알람을 넣어요. 다른 캘린더 일정은 못 봐요.
  - 구글 클라우드(woong-cb156) → Google 인증 플랫폼 → **데이터 액세스** 에서 범위를 `…/auth/calendar.app.created` 로 바꾸고 예전 `…/auth/calendar.events` 는 지워 주세요. **대상 → 테스트 사용자**에 아빠·엄마 Gmail 이 있어야 해요.
  - 예전 방식(기본 캘린더)으로 넣은 알람은 앱이 더 이상 지울 수 없어요. 구글 캘린더에서 "[영웅이] …" 일정을 직접 지워 주세요.
- 클라이언트 ID 는 앱 코드(`GCID_DEFAULT`)에만 있어요. 가족 문서의 `events.gcal.cid` 는 더 이상 읽지 않아요.
