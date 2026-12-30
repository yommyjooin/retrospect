> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 (SvelteKit SPA + Capacitor)

- 이슈 #35, 2026-12-05 frontend-dev. `web/` 코드는 아직 없다. 이 문서는 첫 코드 전에 구조를 정하는 설계안이다.
- 문서 목록
  - 이 문서: 빌드·라우팅, 폴더, 상태, 플랫폼 어댑터.
  - [`web-client-auth.md`](web-client-auth.md): 웹 세션(쿠키)·앱 토큰, CORS·CSRF, 측정, 오류 수집, 서버 몫 표.
  - [`web-client-ui.md`](web-client-ui.md): 디자인 토큰, 글꼴, 색 테마, 키보드, 문구, 접근성.
  - [`web-client-scene.md`](web-client-scene.md): 장면 엔진, 정수 배율 그리기, 사람 아이콘.
  - [`web-client-parts.md`](web-client-parts.md): 시트 두 높이와 끌기, 쓰던 글, 입력 마스크, 남은 시간.
  - [`web-client-rules.md`](web-client-rules.md): 원칙을 테스트로, 기준 문서 부딪침, 승인되면 바꿀 문장, 대표 결정, 용어집 제안, 앱 심사 대비(7절).
- 결정 기록: [ADR 0009](../decisions/0009-web-client-spa-capacitor.md)(상태: 결정 2026-12-05).
- 표기: "결정"은 대표나 ADR이 정한 것이다. "추천"은 이 문서의 제안이다. "가정"은 확인하지 못한 사실이다. "예정"은 계획이다.
- 근거 문서
  - 구조: `docs/engineering/frontend.md`, ADR 0004(호스팅), 0007(세션 토큰), 0008(기능별 폴더), `overview.md` "플랫폼 로드맵".
  - 계약: `contracts/auth.md`, `seasons.md`, `answers.md`, `accounts-delete.md`.
  - 화면: `docs/design/mobile-a4.md` "대표 결정" 절들(결정 원본), `docs/design/system.md`, `docs/design/flows.md`(v2), `design/current/flow-01-entry.md`, `proto-yard.md`, `a4-base.css`.
- flows.md v2는 12-05 결정을 아직 반영하지 않았다. 둘이 다르면 이 문서는 mobile-a4.md를 따른다. 차이는 `web-client-rules.md` 3-4에 있다.
- 화면 이름(마당, 질문 시트, 종이 글쓰기 등)은 flows.md 0-10을 따른다. 용어집에 없는 말은 `web-client-rules.md` 6절에 모았다.

## 1. 빌드·배포·라우팅

### 1-1. 빌드 (결정: overview.md 로드맵 3, 추천 세부)

- 결정: 웹은 SvelteKit `adapter-static` SPA로 빌드한다. 서버 기능(`+page.server.ts`, `+server.ts`, `hooks.server.ts`)을 쓰지 않는다.
- 결정: 같은 빌드 결과(`web/build/`)를 Cloudflare 웹 배포와 Capacitor 8 앱에 쓴다.
- 추천 설정:
  1. `src/routes/+layout.ts`에 `export const ssr = false`를 둔다.
  2. `prerender`를 켜지 않는다(모든 화면이 fallback 한 장으로 열린다).
  3. `adapter-static({ fallback: 'index.html' })`로 둔다. 이유: Capacitor는 `webDir`의 `index.html`을 연다. Cloudflare도 없는 경로에 `index.html`을 준다(1-3).
- 적용(#84): SvelteKit 3는 `svelte.config.js`를 읽지 않는다. 위 설정은 `web/vite.config.ts`의 `sveltekit({ adapter })`에 있다. `$lib` 대신 `package.json` `imports`의 `#lib`을 쓴다(확장자 `.js` 필수, https://svelte.dev/docs/kit/migrating-to-sveltekit-3, 2026-12-05 확인).
- 확인한 사실: SvelteKit 문서는 SPA에 `ssr = false`와 `fallback`을 쓰라고 한다. `index.html`이라는 이름은 prerender와 부딪칠 수 있다고 경고한다. 우리는 prerender를 쓰지 않으므로 부딪치지 않는다(https://svelte.dev/docs/kit/single-page-apps, 2026-12-05 확인).
- 확인한 사실: SPA는 첫 화면에 네트워크 왕복이 하나 더 든다. 초대 링크 첫 화면은 "불러오는 중"(flows 1-A)으로 받는다.
- 앱은 빌드 결과를 앱 안에 묶는다. 추천: `capacitor.config`의 `server.url`(원격 주소 열기)을 쓰지 않는다. 이유: 원격 웹을 여는 앱은 App Store 4.2(`web-client-rules.md` 7-1)에서 약하다.

### 1-2. 경로 (초대 링크 `/i/` 결정 12-05 D-3, 나머지 추천)

| 경로 | 화면 | 로그인 |
|---|---|---|
| `/` | 처음 온 사람: 웹 첫 주소 화면(번호·카카오 로그인 + 보조 "코드로 들어가기", 12-10 #211이 12-05 Q0-5를 덮음). 로그인한 사람: 이 화면을 그리지 않고 `/seasons`로 replace한다(#261). 세션 확인 중은 로그인 표시 `hasLoggedIn`이 있으면 점 셋만, 없으면 웹 첫 주소 화면(#120, flows `landing-120.md`) | 필요 없음 |
| `/i/{code}` | 마당. 초대 링크가 여는 주소 | 필요 없음 |
| (경로 아님) 종이 글쓰기(전체 화면) | `/i/{code}` 위의 shallow 기록(아래 적용 4). `/i/{code}/write/{questionId}` 경로는 만들지 않는다(12-06 대표 12차). 새로고침해도 다시 열리게 한다(#126). 읽기·고치기와 시트는 `goto(…, {shallow, persistState})` 기록이라 새로고침·뒤로·앞으로에서 되살아나고, 주소로 다시 들어오면(`hooks.client.ts`의 `forgetStateOnFreshVisit`, init에서 `persistState`를 끈다) 새 방문이라 되살리지 않는다 | 필요 없음(남길 때 로그인, 3-3) |
| `/i/{code}/manage` | 시즌 관리(시즌 주인만) | 필요 |
| `/seasons` | 시즌 탭: 버튼 둘("새 시즌 만들기"·"초대 코드로 들어가기", 12-17 대표: 아지트 탭 빈 방 버튼과 같은 글자. 웹 첫 주소·링크 오류 화면의 "코드로 들어가기"는 그대로) + "참여 중" 카드(내가 주인인 시즌 + 내가 답한 시즌, #260, flows 14). 로그인한 사람의 `/`와 로그인 끝이 이 화면으로 온다(#261) | 필요 |
| `/seasons/new` | 시즌 만들기 4단계 | 필요(12-04: 로그인한 사람만 만든다) |
| `/azit` | 내 아지트 탭(#489, `features/azit` `MyAzit`): 머리 "나의 아지트"(`TabHead`, #644) 오른쪽에 닉네임(#677: 가운뎃점 "·"(aria-hidden) + 닉네임 글, h1 밖, 한 줄 말줄임. 닉네임은 `GET /me/azit`를 받았을 때만이고 불러오는 중·실패는 없다. 받아 둔 방이 있으면(목록 캐시, #714) 다시 받는 동안 받아 둔 닉네임이다) + 방 그림(`Room`: 책장·내 아이콘·받은 기념품, 높이 고정 #543) + 사람 머리 위 말풍선 자리(#552 `SpeechBubble`: 내 말풍선, 안내 말풍선, 닉네임 짓기 전엔 기념품 안내. 내 말풍선은 글자만이고 단추가 아니다: 키보드 초점 없이 마우스·손가락으로 누르면 쓰기 시트 `BubbleSheet`, 저장 `PUT /me/azit/bubbles`. 말풍선 그림자는 1px(`--shadow-press`, #644). 방 밖 바로 아래 한 줄(오른쪽 맞춤, #677) 단추 둘(#644, `MyAzit` `.tools`, #691 도구 알약: 누르는 영역 48 안에 보이는 면 36·그림자 없음): "말풍선 편집"(연필 + 글자, 판 보통 × 받음 × 닉네임 있음이면 늘 있고 쓰기 시트를 연다, 시트를 닫으면 초점은 이 단추) + 그 왼쪽 멈춤 단추("정지" ⏸ / "재생" ▶, 이름도 같다, #714). 기념품 놓기 장면의 노란 테두리는 없다(튀기만, #644). 숨김 판 스위치 `AZIT_BUBBLE_ENABLED`, `features/azit/bubble-flag.ts`, 멈춤 단추 #593(내 말풍선이 둘 이상이고 움직임 줄이기가 꺼졌을 때만, #691. 멈춘 상태 `userPaused`는 `SpeechBubble`이 쥐고 단추가 바꾼다). 안내 말풍선은 한 번 재생(#691: 나타날 때 0초, 흔들림 2번, 기념품 안내 4초 → 쓰기 안내로 한 번 바뀌어 서고, 움직임 줄이기면 재생 없음), 혼자 뜬 기념품 안내는 흔들리지 않음. 쓰기 안내 숨김은 기기 키 `seen:azit-bubble-hint`(시트가 닫힐 때 저장된 목록이 비면, 로그아웃에서 지움). 데모 빌드만 기기 키 `localStorage['dev:azit-bubble']`: 정확히 'off'면 숨김 판, 정확히 'on'이면 보통 판, 그 밖은 상수를 따름(#592)) + 시작하기 카드 둘(목록 없음, #644 B1: 링크 요소 "새 시즌 만들기" 강조 면 `/seasons/new` + "초대 코드로 들어가기" 바탕 없음 + 흰 테두리 → 코드 입력 화면, 이름은 제목 `aria-labelledby`·설명은 `aria-describedby`, 그림 `StartArt`는 장식) 또는 기념품 엽서 카드 목록(#691: 우표 칸 + 이름 줄(이름 표 `keepsake-names.ts`) + 줄 하나. 곧 올 것은 우표 그림만 blur 4px + 공개일 줄, 받은 것은 이름만 있는 단추 하나로 누르면 방 안 그 기념품이 반짝하고 튄다. 알림 줄은 없다, #714. 이름은 우표 오른쪽 칸 가운데, 간판체 `--t-scene`). 문서는 스크롤되지 않고 문서가 스크롤되고 머리와 아래 탭만 제자리다. 목록(`ListArea`)에는 안쪽 스크롤·`tabindex`가 없고 맨 아래 여백은 12 + 아래 탭 높이다(#543, 12-24 #737). `GET /me/azit`의 `keepsakes`를 서버 순서대로 그린다(화면은 세지 않는다). 아래 탭 아지트·다이어리·시즌·더보기(지금 탭 아지트). 아지트 탭 설정 `AZIT_TAB_ON`(`features/azit/tab-switch.ts`)이 꺼지면(대비책) 탭 셋이고 이 경로는 `/`로 간다. 첫 책장 장면(기기 키 `seen:furniture-bookshelf`)이 처음 열 때 뜬다. 로그인 전이면 `/` | 필요 |
| `/diary` | 다이어리 시즌 목록(책장, 공개일 해 머리, #480, `features/diary`). 아래 탭 아지트·다이어리·시즌·더보기(지금 탭 다이어리. 아지트 탭 설정이 꺼지면 아지트 빼고 셋). 로그인 전이면 `/` | 필요 |
| `/diary/{seasonId}` | 다이어리 시즌 안: 그 시즌의 내 답, '⋯' 메뉴(#480 #483). 내 다이어리에 없는 시즌이면 `/diary`로 replace + 토스트. ←·뒤로 가기는 목록(스크롤 자리 그대로) | 필요 |
| `/azit/{닉네임}` | 남의 아지트 방(#501, `features/azit`. 머리 ← 는 어두운 바탕 위라 흰색, #644): 주인의 방 그림(받은 기념품, 높이 고정, 머리 위에 주인의 말풍선 #552: 응답의 `bubbles`, 여럿이면 4초마다 돌고, 말풍선 전체가 키보드로 닿는 단추(이름 "{닉네임}의 말풍선. 지금 {글}")라 누르면 다음 글 + 멈춤, 마우스·보이는 초점이 있는 동안 잠깐 멈춤 #593) + "함께한 시즌" 목록(시즌 하나 = 큰 카드, 여럿 = 작은 카드 + "더 보기", 문서가 스크롤되고 머리와 아래 탭만 제자리. #543, 12-24 #737). 아래 탭은 그대로, 지금 탭 없음. 모든 404는 같은 방문 불가 한 줄 + ←. 내 닉네임이면 서버를 부르지 않고 `/azit`로 replace(#489. 아지트 탭 설정이 꺼지면 `/diary`). 로그인 전이면 `/` | 필요 |
| `/azit/{닉네임}/{초대 코드}` | 남의 아지트 시즌 안(#501): 그 시즌에서 주인의 답(`GET /invites/{code}/answers?author_nickname=`)을 시즌 요약의 질문 순서로. 머리는 ← 줄(위에 고정, "마당 보기" 링크 `/i/{코드}`) + 꽉 찬 띠(시즌 이름 `<h1>`, #567 안 3). 답이 없으면 띠 아래 한 줄. ←는 방 | 필요 |
| `/sky` | 하늘(12-16부터 탭이 아니라 방 창문이라 화면 없음) | 필요 |
| `/more` | 더보기: "내 계정" 라벨 + 상자(닉네임 › · "연결된 로그인" 값만) + 상자(로그아웃 ›) + 카드 밖 맨 아래 "계정 삭제" 링크, 아래 탭(`features/account` `MoreScreen`, #283, #338). 로그아웃 시트는 같은 경로의 방문 기록(`{sheet: {id: 'logout'}}`) 하나로 연다(#409). 보내는 중 뒤로 가면 시트만 닫고 결과를 기다려, 끝이면 `/` + 토스트, 실패면 더보기 + 토스트(흐름 12). 로그인 전이면 `/`. "연결된 로그인"은 누르는 동작이 없고, 값은 서버 가린 번호(`user.phone` `+8210****5678`)에서 만든 "010-••••-5678 · 나에게만 보여요"(`formatMaskedPhone`, 계약 모양 `+82XX****NNNN`만 받고 국내 화면 모양 `010-****-5678`도 틀린 모양이다. 모양이 안 맞으면 값 비움, #399) 또는 "카카오 계정"의 번호 값은 `aria-hidden`이고, 같은 자리의 `sr-only` 글이 스크린리더 이름이다("휴대폰 번호 공일공, 가운데 가림, 끝 오육칠팔, 나에게만 보여요", `maskedPhoneParts`·`spellDigits`, 서버 값 모양이 안 맞으면 이름도 없음, #400). "로그아웃"은 확인 시트("로그아웃할까요?" / "이 기기에 쓰던 글은 지워져요." / "로그아웃"·"그대로 두기") → `POST /auth/logout`. 204와 401(이미 끝난 세션)이면 `markSessionEnded`와 같이 메모리 상태·`draft:*`·`iconDraft`를 지우고 다른 탭에 알린 뒤 `/`(replace) + 토스트 "로그아웃했어요". 끊김·5xx·20초 시간 초과(`LOGOUT_TIMEOUT_MS`, 시간 초과는 5xx와 같은 서버 오류 문장)이면 시트를 닫지 않고 시트 안에 공용 실패 문장(`commonMessages.noResponseLine`·`serverLine`)을 보인다(쿠키가 남을 수 있어 로컬 상태를 지우지 않는다). 누르는 중에는 두 버튼이 꺼진다 | 필요 |
| `/more/profile` | 프로필 수정(`features/account` `ProfileEdit`, #487 12-17, 흐름 12). 얼굴 바꾸기와 닉네임 바꾸기(#283)를 합친 한 화면이다(옛 `/more/face`·`/more/nickname`은 없다). 시트는 같은 경로의 방문 기록 하나(`{sheet: {id: 'face-sheet'}}` 또는 `'nickname-confirm'`, 한 번에 하나)로 연다. 얼굴 시트(#644 C1)는 한 장에 단계가 둘이다(고르기 "얼굴 고르기" → 확인 "얼굴을 바꿀까요?", 단계가 바뀌면 `Sheet`의 `step`이 초점을 새 제목으로 옮긴다. 닫으면 어느 단계든 시트 전체가 닫힌다). 열면 `GET /me/profile`, 후보(`POST /me/icon-candidates`)는 얼굴 단추를 눌러 시트를 열 때 부르고 다시 열면 받은 후보를 첫째부터 보인다(`FacePicker.rewind`, web-client-scene.md 3-3). 짓기 전·고칠 것 없음이면 문장 없이 더보기로 바꿔 넣는다. 더보기에서 열어 바꾸면 화면과 시트 기록을 함께 되돌린다. 요청 중 뒤로 가면 늦은 응답으로 이동하지 않고 알리지 않는다. 로그인 전이면 `/` | 필요 |
| `/more/delete` | 계정 삭제(`web-client-rules.md` 7-3) | 필요 |
| `/auth/kakao` | 카카오가 돌려보내는 주소(#30). 화면은 기다림 하나. 로그인과 계정 삭제 다시 확인이 같은 주소다(아래 3-3 "카카오") | 필요 없음 |

- 결정(대표 12-05, D-3): 초대 링크 주소는 `https://retrospect.dogu.im/i/XXXX-XXXX`다(도메인 결정 12-05). 용어집 "초대 링크"는 "주소 형식은 웹이 정한다"고 한다. seasons 계약도 웹 주소 형식을 다루지 않는다.
- 이유: 짧다. 경로 첫 조각이 고정이라 유니버설 링크(1-4)의 경로 규칙 `/i/*` 하나로 앱에 넘긴다.
- 초대 링크는 사람들에게 퍼진 뒤 바꿀 수 없다. 그래서 첫 링크 전에 정했다(`web-client-rules.md` D-3).
- 화면은 경로의 코드를 seasons 계약 `normalize_invite_code`와 같은 규칙으로 고친 뒤 `replaceState`로 `XXXX-XXXX` 모양으로 바꾼다.
- 시트(질문 시트, 읽기 시트, 로그인 시트)는 경로가 아니다. 추천: SvelteKit shallow routing(`pushState`)으로 기록을 하나 쌓는다. 그래서 뒤로 가기(안드로이드 뒤로 버튼 포함)가 시트를 닫는다.
- 모르는 경로는 "링크를 열 수 없음" 화면(flows 1-A)이다. 응답 상태는 200이다(SPA 한계).
- 새 웹 라우트는 같은 PR에서 클라이언트 보고 경로 목록(`WEB_ROUTES`)에 등록한다. #283에서는 `/more`와 `/more/nickname`을 등록했고, #487(12-17)에서는 `/more/nickname`을 `/more/profile`로 바꾼다. 세부는 [클라이언트 보고 계약](contracts/client-reports.md#경로-틀).
- 적용(#89):
  1. `/`(`routes/+page.svelte`): ~~로그인 여부와 상관없이 코드 입구(`features/season` `CodeEntry`)~~ 세션에 따라 화면이 갈린다(#211, 아래 적용(#211)). 로그인한 사람은 #211까지 `CodeEntry` + "새 시즌 만들기" 임시 화면이었고(#171), #261부터 `/seasons`로 보낸다(아래 적용(#261)).
  2. `/i/[code]`(`routes/i/[code]/+page.svelte`): 경로의 코드를 `normalizeInviteCode`(계약 규칙)로 고친다. 형식이 틀리면 요청 없이 링크 오류다. 시즌을 받으면 서버가 준 `invite_code`(`XXXX-XXXX`)로 `replaceState`한다.
  3. 모르는 경로: `routes/+error.svelte`가 초대 코드 404와 같은 `LinkError`를 그린다. 데모 경로(`/demo/*`, `/dev/*`)의 운영 빌드 404도 이 화면이다.
  4. `/i/{code}/write/{questionId}` 경로는 만들지 않았다. 종이 글쓰기는 shallow routing 기록이다(`App.PageState.writer`). 이유: 로그인 시트를 닫거나 뒤로 가면 같은 글쓰기로 돌아와야 하고(flows 3 분기표), 남기면 시트·글쓰기·로그인 기록을 한 번에 돌아가 마당으로 온다(`history.go(-n)`).
  5. 기록 순서: 마당 `{}` → 질문 시트 `{sheet}` → 글쓰기 `{sheet, writer}` → 로그인 시트 `{sheet, writer, login}`. 로그인 단계(번호·인증번호·닉네임)는 기록을 쌓지 않는다. 뒤로 한 번이면 로그인 시트가 닫히고 글쓰기로 돌아온다.
- 적용(#171, 흐름 04·계정 삭제):
  1. "새 시즌 만들기"(#261부터 시즌 탭 `/seasons`의 버튼, 로그인 전에는 `/seasons/new`가 `/`로 보낸다): 로그인했고 닉네임이 있으면 `/seasons/new`. 아니면 만들기용 로그인 시트(`LoginSheet` `purpose="create"`, 기록 `{login: {start, purpose: 'create'}}`, 한 줄 12-06 8차 11, 닉네임 버튼 "이 이름으로 시작하기")를 열고 끝나면 `/seasons/new`로 바꾼다(replaceState). 시트의 카카오 버튼은 동작 `create`, 시작한 곳 `/`로 떠난다(#30, flows 4절 돌아갈 곳 표 시즌 만들기 줄). 돌아오면 `/`가 `takeKakaoRootHandoff()`로 잇는다(#211부터 동작 `login`·`create` 둘 다 꺼낸다. `/i/`에서 시작한 그냥 로그인(#262)은 건너뛴다. 그 마당이 `takeKakaoLoginHandoff(to)`로 꺼낸다): 로그인 + 닉네임 있음 → `/seasons/new`(replaceState), 닉네임 전 → 만들기용 닉네임 짓기, 취소 → 시트(문장 없음), 실패 → 시트 + 카카오 실패 문장. 탭 저장소에는 동작·경로만 둔다. 쓰던 시즌 값은 시즌 만들기가 기기에 두는 그대로다.
  2. `/seasons/new`(`features/season` `CreateSeason`): 로그인 전(닉네임 짓기 전 포함)이면 `/`로 보내고 만들기용 로그인 시트를 연다(PM 12-07). 4단계와 그 안의 시트는 화면 안 상태다(기록을 쌓지 않는다). 만들면 주소를 `/i/{새 코드}`로 바꾸고(replaceState), 링크 시즌이면 초대 시트 기록 `{sheet: {id: 'invite'}}`을 쌓는다. 혼자 시즌은 마당만.
  3. `/i/{code}` 시즌 주인: 머리를 `OwnerHead`(← | 이름 | 공유 | 관리, 혼자 시즌은 공유 없음)로 바꿔 끼운다(`Yard`의 `head`). 링크 시즌 주인은 시즌 요약 `viewer.is_owner`로 안다. 혼자 시즌은 `GET /invites/{code}`가 `404`라 로그인했으면 `GET /seasons`(내 시즌)에서 `invite_code`로 찾는다. 주인 시즌 찾기(`findOwnedSeason`, 관리 화면)는 `is_owner`가 true인 항목만 본다(답한 시즌 항목은 같은 코드여도 주인 시즌이 아니다, #257). 마당은 `findMySeason`으로 찾는다(#754): 주인 항목이 이기고, 답한 시즌 항목만 있으면 시즌 요약이 200일 때만 링크 시즌이다(404면 링크 오류 화면, 질문 글은 초대 조회가 없어 비어 있다). 목록을 받지 못하면 연결 끊김 화면이다. 마당의 출처는 `source`(`invite`·`mine-private`·`mine-link`) 하나다. 혼자 시즌(주인용 시즌의 `visibility === 'private'`)이면 질문 시트(혼자 시즌은 공개 뒤에도 이 시트다, #201)의 [함께한 사람] 맨 아래에 `features/answer` `SoloNote`: 공개 전은 문장 + 줄 전체 링크 "시즌 관리 열기 ›"(`/i/{code}/manage`), 공개 뒤는 문장만(#241). 새 요청은 없다. 혼자 시즌 마당은 요약(`GET /invites/{code}/summary`)과 내 답(`loadMyAnswers`)을 받고, 글쓰기에 `noSwitch`·`mode` edit를 쓴다. 요약을 못 받으면 내 답을 모르니 [질문] 칸은 "불러오지 못함"("다시 시도하기"는 요약과 내 답을 다시 받는다, #431). 다시 시도 응답이 `401`이면 처음 불러올 때 `401`과 같게 `markLoggedOut()` 뒤 링크 오류 화면(`view = 'link_error'`, 불러오는 중에 남지 않는다). 응답이 왔을 때 지금 시즌(`source`가 `invite`가 아니고 `season.code`가 요청 때와 같은 마당)이 아니거나 로그인이 바뀌었으면 버린다(#447, #754).
  3a. `/i/{code}` 지난 시즌(#293, 서버 `stage`가 `past`: `GET /invites/{code}`의 `InviteSeason.stage`, 요약의 `season.stage`(`SeasonViewer.seasonPast`), 혼자 시즌은 `GET /seasons` 항목. 웹이 공개일에서 14일을 세지 않고 지난 시즌을 짐작하는 타이머도 없다): 마당이 무엇을 그릴지는 `routes/i/[code]/+page.svelte`의 파생 값 `shown` 한 곳이 정한다(불러오는 중 / 링크 오류 / 불러오기 실패 / 끝난 시즌 카드 `ended` / 마당 `yard`). 지난 시즌 × 로그인 안 함이면 카드. 로그인함 × 요약 없음이면 받는 중(로그인이 바뀐 직후 포함)은 불러오는 중, 못 받았으면 불러오기 실패(404는 링크 오류). 요약이 있으면 함께한 사람·시즌 주인은 마당, 아니면 카드. 읽기 시트·질문 시트·글쓰기·넘겨보기처럼 질문이나 답이 드는 부품은 `yard`일 때만 그리고(브라우저 앞으로 가기의 기록 상태가 남아 있어도 같다) 카드 갈래에는 카드와 로그인 시트뿐이다(번호·카카오 취소·실패 모두 카드 위에 로그인 시트만, 닫으면 카드). 로그인 시트는 갈래 밖 한 곳에만 있어 갈래가 바뀌어도 같은 인스턴스가 이어지고(닉네임 짓기 단계를 잃지 않는다), 시트가 열린 동안 갈래 전체(뒤에 새로 그려진 화면 포함)는 `.branch` 한 곳이 `Sheet`의 옆 요소 inert로 막힌다(우리가 inert를 따로 걸지 않는다: 따로 걸면 시트가 닫힐 때 연 단추로 초점을 돌려주는 순간 아직 inert라 초점이 안 간다). 카드가 된 때(거절·새 요약·로그인이 바뀜) 열려 있던 시트·질문 목록·넘겨보기·글쓰기·확인의 기록은 `backToYard`(층 목록 `page.state.stack`의 길이만큼, #744)로 닫아 브라우저 뒤로 한 번이면 마당을 연 곳으로 간다(로그인 시트가 열려 있으면 기록을 두고, 닫은 뒤 같은 길로 닫는다. 되돌리는 중에는 `backToYard`가 두 번 되돌리지 않는다). 로그인 시트가 닫혀 카드가 마당이 되면 초점은 마당의 첫 단추가 받는다. 카드 제목은 위에 시트가 없고 초점이 문서 바탕일 때만 초점을 받는다. `revealed`는 들어올 때 값과 `past`에서 파생하고, 공개 전 모양으로 열어 둔 마당이 지난 시즌임을 알게 되면 답 목록을 다시 받는다. 마당은 공개 후 마당과 같은 장면이고 칩이 "{날짜} 공개"이며 쓰기 입구·초대·머리 공유·첫 진입 안내가 없다. 내 답은 읽기 전용(판단은 `features/answer/lock.ts` 한 곳, 나만 보기·다시 보이기·지우기는 규칙대로). 카드(`EndedCard`)는 시즌 이름·칩·제목·한 줄, 로그인한 사람은 "시즌 탭으로 가기", 안 한 사람은 로그인 글자 링크이며 나타나면 제목에 초점을 둔다. 남기기·저장이 `409 season_past`면(어느 글쓰기에서 보낸 요청이든) `becamePast`가 토스트 한 번 뒤 같은 화면을 지난 시즌 모양으로 바꾼다(쓰던 글은 기기에 남고 다시 보내지 않는다. 닫힌 시즌의 `season_closed`는 이 길이 아니다).
  4. `/i/{code}/manage`(`ManageSeason`): `GET /seasons`에서 이 코드를 찾는다(`is_owner`인 항목만, 답한 시즌 항목은 주인이 아니다). 남의 시즌·답만 한 시즌·없는 시즌이면 `/i/{code}`로 돌려보낸다(replace). 로그인 전(세션 확인 `401`)과 관리 중 요청의 `401`은 웹 첫 주소(`/`)로 replace한다(flows 10-B, #623). 질문 목록은 같은 화면 안 보기 전환이다. 줄 묶음은 `QuestionRows`(12-24 #737 안 A, 참여자 보기 `QuestionList`·만들기 2단계·관리가 같은 부품을 쓴다)다. 모드가 없다: 줄을 누르면 그 자리에서 열려 글·구역을 고치고([저장]), 왼쪽으로 밀면 단추 하나(답 없음 "지우기", 답 있음 "보관하기")가 드러나며, 열린 줄에는 "보관하기"·"지우기"·"위로·아래로 옮기기"가 있다. 터치·펜은 길게 눌러(400ms, `LONG_PRESS_MS`) 같은 구역 안에서 끌어 순서를 바꾼다(마우스는 밀기·끌기 없음, `pointerType`으로 가른다). 요청은 열린 시즌의 `PATCH /seasons/{id}/questions/{qid}`(`{text}`·`{zone}`·`{text,zone}`·`{zone_index}`·`{archived}`), `POST`·`DELETE`이고, 화면은 서버가 돌려준 시즌만 그린다. "지우기"는 확인 시트, "보관하기"는 바로 보관하고 "되돌리기" 토스트(`ActionToast`, `PATCH {archived:false}`, 열린 시즌만. 닫힌·지난 시즌은 되돌리기와 "다시 보이기"가 없다)다. 마지막 보이는 질문은 안내 시트다. 만들기 2단계 `/seasons/new`도 같은 부품이고 질문은 기기 안 초안이며 차례는 만들기 요청 본문에 든다("빼기"는 확인 없이 바로 빼고 "되돌리기" 토스트로 원래 구역·자리에 되돌린다). 닫으면 `/i/{code}` + 토스트, 관리 요청의 404(다른 기기에서 지운 질문 등)는 "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요." 한 줄이다(`owner.ts` `manage()`가 `refused`로 돌려준다). 지우면 `/seasons`(replace) + 토스트 "시즌을 지웠어요"(#261, 시즌 탭이 `NoticeToast`를 그린다). 화면을 옮긴 뒤 토스트는 `lib/ui/notice`: 옮겨 간 화면이 그린다(`/`·시즌 탭·관리는 `NoticeToast`, 마당은 `takeNotice()`로 제 토스트에). 알림 자리(`role=status`)를 화면마다 하나로 두려고 레이아웃에 두지 않는다.
  5. `/more/delete`(`features/account` `DeleteAccount`): 로그인 전이면 `/`. "그만두기"와 머리 ←(이름 "계정 삭제 그만두기", 모든 단계에 하나)는 직전 화면으로 간다(대표 12-15 #338, ← 는 PM 판단). 더보기 링크로 들어왔으면(`afterNavigate`가 `type === 'link'`이고 `from`이 `/more`) `history.back()`으로 `/more`에 서고, 주소로 바로 열었거나 새로고침했거나 카카오에서 돌아온 미리 보기면(앞 기록이 카카오 화면이라 되돌리면 카카오가 다시 열린다) `goto('/more', {replaceState: true})`다. 아무것도 보내지 않는다. 미리 보기를 불러오는 중에 눌러도 같고, 늦은 응답은 `alive`가 버린다. 6자리 확인(`POST /me/delete`)을 보낸 뒤 결과 전에 누르면(Q12-338a 대표 B) 버튼은 켜 둔 채 받아 두고 기다린다: 204면 위 끝(`/` + 토스트), 아니면 위 규칙대로 나간다(`DeleteAccount`의 `quitAfterConfirm`). 끝나면 로그아웃 상태(`markSessionEnded`)로 `/` + 토스트. 카카오 계정(`user.login_method === 'kakao'`, #30)은 "인증번호 받기" 대신 `KakaoDeleteConfirm`, 지워지는 것 첫 항목은 "카카오 로그인"(아래 3-3 "계정 삭제 다시 확인(카카오)").
  6. 시즌 관리·만들기는 seasons 계약의 생성 타입·경로를 쓴다(#172·#280·#295·#330). 만들기는 `GET /season-options`에서 세트의 질문 문장·구역·공개일 질문·기본 공개 시각을 받는다. 관리는 이름 `PATCH /seasons/{season_id}`의 `{title}`, 공개일 `PUT /seasons/{season_id}/reveal-at`, 누가 `PUT /seasons/{season_id}/visibility`, 지난 시즌 전환일 `PUT /seasons/{season_id}/past-season-at`의 `{past_season_at}`을 각각 쓴다. 질문 더하기·고치기·구역·순서·보관·지우기와 시즌 닫기·다시 열기·지우기는 seasons 계약을 따른다. 함께한 사람은 answers 계약 `GET /invites/{code}/summary`의 `participants`다. 지난 시즌에서는 시즌 이름과 전환일 줄에 값만 보인다. 만들기는 공개 전 질문 1–30개와 공개일 질문 0–3개를 각각 목록으로 둔다(#296). 각 질문은 앞뒤 공백을 뺀 유니코드 코드 포인트 200자까지 받는다. 관리에서는 저장한 공개일 질문을 모두 순서대로 보여 주고 각 질문 ID로 글을 고친다.
- 적용(#192, flows 1-B 12-06 12차):
  1. `/` 코드 칸(`CodeEntry` → `lib/ui/BoxedInput`): 4칸 + 고정 "-" + 4칸, 실제 입력은 투명한 `<input>` 하나(칸·"-"는 `aria-hidden`). 값은 "-" 없는 8글자까지(`features/season/inviteCode.ts` `inviteCodeValue`: ASCII 글자·숫자만, 대문자, `O`→`0`, `I`·`L`→`1`). 커서는 늘 값 끝. maxlength 없음.
  2. 붙여넣기: 글에 `/i/`가 있으면 그 뒤 조각(다음 `/`·`?`·`#` 전까지)만 읽는다(`invitePastePiece`, PM 결정 #192). 앞에 친 글에 이어 붙이고 8글자로 자른다.
  3. "들어가기"·Enter: 8글자 미만·글자 집합 밖(`U` 등)은 요청 없이 칸 아래 "초대 코드를 다시 확인해 주세요."(16). `404`도 같은 문장, 칸·주소 그대로. `429`는 칸 아래 기다림 꼬리표(시각 없음, "들어가기" 켜 둠, 저절로 다시 보내지 않음, `enterInvite`). 끊김·서버 오류·시간 초과는 화면 그대로 토스트(27·28) + "다시 시도하기". 다시 치면 오류·꼬리표·토스트가 사라진다.
  4. 링크 오류 화면(`LinkError`)의 "코드로 들어가기"는 처음 온 사람은 `/`로, 로그인한 사람은 `/seasons`로 옮긴다(#261, 같은 칸). #211부터 shallow 상태 `{code: 'link-error'}`를 넣어 보내 처음 온 사람도 웹 첫 주소 화면을 거치지 않는다(아래 적용(#211) 3).
- 적용(#211, flows 1-C 웹 첫 주소):
  1. `/`는 세션 상태(`auth.status`)로 화면을 고른다. `unknown`(세션 확인 중)은 열릴 때 한 번 읽은 로그인 표시 `hasLoggedIn`이 가른다(#120). 있으면 `--bg` 바탕에 점 셋(글자·버튼·코드 칸 없음, 스크린리더에만 "불러오는 중"), 없으면 웹 첫 주소 화면이다. 20초(`SESSION_CHECK_TIMEOUT_MS`)가 지나도 `GET /auth/me`가 안 끝나면 처음 온 사람으로 본다. `401`·응답 없음·5xx도 처음 온 사람이다(연결 끊김 화면 없음). 표시가 있는 로그인한 사람에게 웹 첫 주소 화면이 한 번도 그려지지 않는다. 표시 없는 로그인한 사람은 첫 화면이 잠깐 보인 뒤 `/seasons`로 간다(코드 화면을 열었으면 머문다).
  2. 처음 온 사람: `features/auth` `Landing`(우체통 장면 `LandingScene` + 그림 `lib/scene/mail-scene.ts`, 제목, 두 계정 안내, "휴대폰 번호로 로그인"(주)·"카카오로 로그인"(`KakaoButton`, 보조), 글자 링크 "코드로 들어가기"). 버튼은 `login-buttons.svelte.ts`가 정한다(방법 결과 전에는 카카오만, 떠나는 중에는 고정, `start` 20초). 화면 문구는 `messages.ts` `landing*`, 규칙은 flows `landing-120.md`.
  3. "코드로 들어가기"는 같은 주소의 shallow 상태 `{code: true}`다(`App.PageState.code`). `CodeEntry`를 `onback`(←, 이름 "뒤로")과 함께, "새 시즌 만들기" 없이 그린다. ←는 `history.back()`이다(마당에서 돌아온 화면도 같다). 링크 오류 화면이 `{code: 'link-error'}`를 넣어 보냈으면 `replaceState`로 상태를 지운다(#277). 코드 칸은 `snapshot()`으로 남긴다. 화면 보기는 새로 보내지 않는다(shallow 기록).
  4. "휴대폰 번호로 로그인"은 로그인 시트를 번호 입력부터 연다(`LoginSheet` `start="phone"`, `purpose="login"`, 기록 `{login: {start: 'phone', purpose: 'login'}}`, 닉네임 버튼 "이 이름으로 시작하기"). 끝나면 시트 기록을 `history.back()`으로 닫고 `/seasons`로 replace하며 토스트 "로그인했어요"(`showLoginNotice`, 시즌 탭이 그린다, #261). 닫는 동안은 바탕만 그려 뒤로 가기가 끝난 단계를 다시 열지 않는다.
  5. 카카오: 동작 `login`, 시작한 곳 `/`. 돌아오면 `/`가 `takeKakaoRootHandoff()`로 결과를 꺼낸다(`/auth/kakao`가 기록 없이 열려도 동작은 `login`. 시작한 곳이 `/i/`면 건너뛰고 그 마당이 `takeKakaoLoginHandoff(to)`로 꺼낸다, #262). 로그인 + 닉네임 있음 → `/seasons` + 토스트(#261). 닉네임 전 → 닉네임 짓기 시트(`/` 위, 다른 브라우저로 돌아온 새 계정도 같다). 취소 → 웹 첫 주소 화면(문장 없음). 실패 → 웹 첫 주소 화면 + 카카오 버튼 아래 `role="alert"` 문장. `start` 실패도 같은 자리.
  6. 다른 탭: 로그인(`auth.tabLogins`가 늘면 열린 로그인 시트를 닫고 토스트 없음, 이 탭은 `/seasons`로)·로그아웃·계정 삭제(로그인이 필요한 화면이 세션 확인 중에도 기다리지 않고 토스트 없이 `/`로, 칸 값 버림, #261 #598. `auth.tabLogouts`를 `routes/+layout.svelte`가 본다)를 따라간다. 계정 삭제 끝은 세션 확인 중을 거치지 않는다(`markSessionEnded`가 `out`으로 만든다).
  7. `/seasons/new` "그만두기"는 `/seasons`로 간다(#261. Q1-211b B의 `/` 되돌이 없음은 `/`가 로그인한 사람을 그리지 않게 되어 사라졌다).
  8. 로그인 시트의 확인 `503`(flows 4절 "확인 `503` 규칙", 12-07): 칸 아래 "인증번호 확인이 실패했어요. 잠시 뒤에 다시 시도해 주세요." + "다시 확인" 버튼(`VerifyCodeResult` `unavailable`). 칸을 고치거나 다시 받으면 사라진다. 계정 삭제 쪽은 이 작업이 건드리지 않았다.
- 적용(#260, 흐름 14 시즌 탭):
  1. `/seasons`(`routes/seasons/+page.svelte`, 화면·데이터는 `features/season` `SeasonTab`·`list.ts`): 세션이 없으면 `/`(replaceState), 목록 `401`이면 `markLoggedOut()` 뒤 `/`(실패 문장 없음). `GET /seasons?limit=50`을 `next_cursor`가 `null`일 때까지 받고, 항목은 `is_owner`로 가른다. 서버 `stage`가 `past`인 시즌은 "참여 중" 아래 "지난 시즌" 구역에 같은 카드로 그린다(#293 조각 1, 웹이 14일을 세지 않는다, 칩 "{날짜} 공개", "답 받기 멈춤" 칩 없음). 정렬은 참여 중 `|reveal_at − 지금|` 오름차순, 지난 시즌 공개일이 늦은 것이 위, 같으면 받은 순서. 페이지 하나라도 실패하면 받은 카드를 버리고 실패 화면(`role=alert` + "다시 시도하기", 첫 페이지부터).
  2. 카드는 링크 하나(`/i/{invite_code}`), 접근 이름 "{시즌 이름}, {공개 칩}[, 내가 만듦]". 공개 칩은 "M월 D일 공개 예정"(한국 시간) 또는 `stage`가 `revealed`면 "공개 완료". 남은 날·사람 수·답 수·시즌 수와 "닫힘"은 그리지 않는다(서버에 닫힌 시즌 표시가 없다, #280). 빈 상태(주인·답한 시즌 없음)는 눈 마당 `Scene`(사람 없음, 누르는 곳 없음) + 말풍선 "답을 남기거나 만든 시즌이 여기에 모여요."
  3. 시즌 탭 "초대 코드로 들어가기"(`season/messages.ts` `enterByCodeTab`, 12-17 #489. `enterByCode` "코드로 들어가기"는 웹 첫 주소·링크 오류 화면이 그대로 쓴다)는 같은 주소의 shallow 상태 `{code: true}`다(`App.PageState.code`, #211과 같은 상태. 아지트 탭 `/azit`의 빈 방 같은 이름 버튼도 같은 방식). 기존 `CodeEntry`를 `onback`(←, `history.back()`)과 함께, "새 시즌 만들기" 없이 그리고, 시즌 탭(목록 상태·빈 상태)은 `hidden`으로 두어 ← 뒤에 다시 불러오지 않는다. 코드 화면이 열려 있는 동안 탭 제목은 "코드로 들어가기", 아래 탭은 숨는다.
  4. 아래 탭: `lib/ui/TabBar` + 목록 한 곳 `routes/app-tabs.ts`(`APP_TABS`). 웹에 화면이 있는 탭만 넣는다(순서 다이어리 `/diary`·시즌 `/seasons`·더보기 `/more`, 글자는 `diaryMessages.tab*`). 다이어리 화면도 같은 목록을 쓴다. 새 탭은 화면이 생길 때 더한다.
  5. 탭 제목 "시즌 · Retrospect"(`screenNames.seasons`), 머리글 "참여 중". 경로 틀 `/seasons`가 클라이언트 보고(`routeTemplate`)의 라우트 id에 든다.
- 적용(#261, 로그인한 사람의 `/`와 로그인 끝 = 시즌 탭):
  1. `/`(`routes/+page.svelte`)는 `auth.status`가 `in`이면 `/seasons`로 `goto(replaceState)`한다. 보이는 화면은 바탕(`Loading`)뿐이라 웹 첫 주소 화면·코드 화면이 그려지지 않는다. 로그인 시트가 열려 있는 동안(닉네임 짓기, 끝 처리)과 `/seasons/new`로 가는 중(카카오·만들기용 시트 끝)에는 기다린다.
  2. 로그인 끝(번호·카카오): 토스트 "로그인했어요"를 띄우고 시트 기록을 닫은 뒤 `/seasons`로 replace한다(기록은 `/` 앞 페이지 → `/seasons`). 닉네임 짓기 ×: 시트만 닫고 로그인된 채 `/seasons`(토스트 없음). 토스트는 `/seasons`의 `NoticeToast`가 그린다.
  3. 다른 탭 로그인: 이 탭 `/`가 `/seasons`로 간다. 다른 탭 세션 끝: `/seasons`가 `auth.status`가 `in`이 아니게 된 것을 보고 토스트 없이 `/`로 replace하며 상태 `{}`로 코드 화면·입력 중인 코드를 버린다(`routes/seasons/+page.svelte`).
  4. 로그인한 링크 오류 "코드로 들어가기": `/seasons`에 상태 `{code: 'link-error'}`로 보내 시즌 탭에서 연 것과 같은 코드 화면이 열린다(`LinkError`가 `checkSession()` 뒤 `auth.status`로 고른다). ←는 `replaceState`로 상태를 지워 시즌 탭으로 돌아온다. 일반 코드 화면 ←는 `history.back()`.
  5. `CodeEntry`의 `oncreate`("새 시즌 만들기")를 없앴다. 코드 화면에는 "새 시즌 만들기"가 없다. `/`의 `newSeason()`도 없다(만들기용 로그인 시트는 `/seasons/new`가 로그인 전 사람을 `/`로 보낼 때만).
  6. 정함: 카카오에서 다른 브라우저로 돌아온 새 계정의 닉네임 짓기는 `/` 위에 열고, 끝나면 `/seasons`로 간다. `page_view`는 `/`를 따로 보내지 않는다(`/`는 replace로 바로 `/seasons`가 되어 마지막 값은 `/seasons`). 로그인한 사람의 `/seasons/new` 그만두기와 시즌 지우기는 `/seasons`로 돌아온다(`/more/delete`는 직전 화면 `/more`, #338).

### 1-3. Cloudflare 배포 (결정: ADR 0004 Cloudflare, 추천 세부)

- 확인한 사실: Cloudflare Pages는 정적 파일도 `404.html`도 없으면 루트 `index.html`을 준다(https://developers.cloudflare.com/pages/configuration/serving-pages/).
- 확인한 사실: Workers 정적 자산은 `[assets] not_found_handling = "single-page-application"`이면 없는 경로에 `/index.html`을 200으로 준다(https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/).
- 정함(#713): 빌드 결과 **루트**에는 `404.html`을 두지 않는다(루트 404.html은 SPA 폴백을 끈다). 대신 `static/_app/404.html`을 둔다. Pages는 하위 폴더의 `404.html`이 있으면 그 폴더 아래 없는 경로에 404를 주고 나머지 경로는 계속 `index.html` 200으로 연다(https://developers.cloudflare.com/pages/configuration/serving-pages/ "Single-page application (SPA) rendering"). 이유: 새 배포 직후 아직 새 파일이 없는 곳이 `/_app/immutable/*`에 `index.html` 200을 주면 `_headers`의 1년 캐시와 Cloudflare의 확장자 기준 캐시(.js는 MIME과 상관없이 캐시, https://developers.cloudflare.com/cache/concepts/default-cache-behavior/)가 그 HTML을 `.js` 주소로 붙들었다(12-22, 12-24). 앱 화면 주소는 `/_app/` 아래에 두지 않는다. 시험 `tests/rules/asset-404.test.ts`, `build-output.test.ts`. 올린 뒤 확인은 `deploy.md` 11-1.
- 추천(옛 글, 위 정함이 앞선다): Pages와 Workers 중 어느 쪽인지는 `docs/ops/deploy.md`에서 정한다(예정). 비용은 그 문서에서 따진다.
- 추천: `static/_headers`로 두 가지를 정한다.
  1. 캐시: `/_app/immutable/*`는 1년 캐시. `index.html`은 `no-cache`(새 배포가 바로 보이게).
  2. 보안 헤더: CSP(`web-client-auth.md` 2-5), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`.
- 가정: `_headers`가 Pages와 Workers 정적 자산 둘 다에서 같은 형식으로 동작한다. 배포 문서를 쓸 때 확인한다.
- 적용(#84): `web/static/_headers`가 위 두 가지를 둔다. CSP 줄은 빌드가 채운다(`web-client-auth.md` 2-5). `web/tests/rules/build-output.test.ts`가 `build/_headers`를 검사한다.
- 적용(#650): 앱 아이콘(안 C 도장 R)은 `web/static/`의 `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`(180), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`와 `manifest.webmanifest`(`name`·`short_name` Retrospect, `start_url` `/`, `display` `browser`: 지금 앱 동작을 바꾸지 않는다)다. `app.html`이 링크하고 `theme-color`·`background_color`는 남색 테마 `--bg` `#16224A`다. 원본 SVG는 `design/explorations/650-app-icon/`(브랜치 `design/650-app-icon`)이고 PNG는 SVG를 정수 배율로 내보낸 것이다. 서비스 워커는 없다. `_headers`가 manifest MIME(`application/manifest+json`)과 아이콘 하루 캐시를 준다(해시 없는 이름이라 immutable 아님).
- 가정: 없는 경로(`/i/…`)로 온 요청은 `/*` 규칙만 맞는다. 그래서 `index.html`의 `no-cache`가 붙지 않는다. 배포 문서를 쓸 때 Cloudflare 동작을 확인한다.

### 1-4. 딥링크·유니버설 링크와 웹 fallback (예정: 스토어 앱)

- 결정: 앱이 있으면 초대 링크가 앱으로 열리고, 없으면 웹으로 열린다(11-18, overview.md).
- 방식: 웹 주소 하나를 앱과 웹이 같이 쓴다. 앱이 없으면 같은 주소가 그대로 웹 마당이다. 따로 만드는 fallback 화면은 없다.
- 확인한 사실(Capacitor 딥링크 안내, https://capacitorjs.com/docs/guides/deep-links):
  - iOS: `https://retrospect.dogu.im/.well-known/apple-app-site-association`(확장자 없음), Xcode Associated Domains `applinks:retrospect.dogu.im`.
  - Android: `/.well-known/assetlinks.json`.
  - 앱은 `App.addListener('appUrlOpen', …)`으로 열린 주소를 받는다.
- 추천: 두 파일을 `web/static/.well-known/`에 두고 같은 배포로 올린다. 앱에 넘길 경로는 `/i/*`만이다.
- 가정: Cloudflare가 확장자 없는 `apple-app-site-association`을 `application/json`으로 주게 하려면 `_headers`가 필요하다. 앱 작업 때 확인한다.
- 가정: 카카오톡 안 브라우저에서 누른 링크는 앱으로 넘어가지 않을 수 있다. 그때도 웹 마당이 열리므로 흐름은 막히지 않는다.
- 앱 안의 처리: `lib/platform`의 딥링크 어댑터(5절)가 주소의 경로만 꺼내 `goto('/i/…')`를 부른다. 다른 도메인·다른 경로는 무시한다.

## 2. 폴더 구조와 의존 방향

### 2-1. 구조 (frontend.md 1절 + 추가 둘)

```
web/src/
  routes/              # URL별 페이지. 불러오기와 조립만
  lib/
    features/          # frontend.md 1절: auth, season, answer, account, yard(마당, #168)
      <기능>/index.ts  # 다른 기능이 쓰는 이름만 내보낸다
      <기능>/messages.ts
    ui/                # 디자인 시스템 부품, 토큰, 액션(키보드 등). 기능을 모른다
    scene/             # (추가) 장면 엔진: 픽셀 그림, 자리 계산, 그리기, 이미지로 굽기
    platform/          # (추가) 플랫폼 어댑터: 웹/앱 차이를 한곳에
    api/               # OpenAPI 생성 타입(schema.d.ts), fetch 클라이언트, 응답 → 화면 모델 변환
  app.html
web/static/            # _headers, .well-known/, 글꼴 파일, 앱 아이콘과 manifest.webmanifest(#650)
web/tests/acceptance/  # test-designer가 쓴다(frontend.md 4절)
```

- 장면 엔진은 마당(공개 전·공개 후), 공개일 연출, 단체 사진, 지난 시즌, 아지트 방, 닉네임 짓기 장면, 공유 이미지가 함께 쓴다. 그래서 한 기능 폴더에 두지 않는다. 세부는 `web-client-scene.md`.
- 플랫폼 어댑터는 모든 기능이 쓰는 기기 기능이다. 그래서 `lib/platform/` 한 곳에 둔다(5절).
- 기능 폴더 이름은 frontend.md 1절을 그대로 쓴다. 공개일 연출이 생기면 새 기능 폴더를 더한다(예정). `azit`(용어집 "아지트")는 #501에서 생겼다(계약 `contracts/azits.md`, 남의 아지트 방·시즌 안, 방 그림 `Room`). 이름은 그때 용어집 이름으로 정한다. `diary`는 #281에서 생겼다(계약 `contracts/diary.md`). `yard`(용어집 "마당")는 #168에서 `season`에서 나눴다: 마당 장면·머리·말풍선·반짝임·초대 링크 보내기.

### 2-2. 의존 방향 (추천)

화살표는 "import 해도 된다"이다. 표에 없는 방향은 금지다.

| 폴더 | import 해도 되는 것 |
|---|---|
| `routes/` | `features/*/index.ts`, `ui`, `scene`(그리기 부품만), `api`(타입만) |
| `features/<기능>/` | 같은 기능 안, 다른 기능의 `index.ts`, `ui`, `scene`, `api`, `platform` |
| `ui/` | `ui` 안만 |
| `scene/` | `scene` 안, `ui/tokens`(색 이름만) |
| `api/` | `api` 안만 |
| `platform/` | `platform` 안, `@capacitor/*` 플러그인 |

- `ui`는 기능도, API도, 플랫폼도 모른다. 키보드 액션은 웹 표준 `visualViewport`만 쓰므로 `ui`에 둔다(`web-client-ui.md` 2절).
- `scene`은 API를 모른다. 기능이 응답을 장면 입력(사람 자리, 장식, 색 테마)으로 바꿔 넘긴다. 그래서 장면 엔진은 남의 답 본문을 받을 길이 없다.
- `api`는 토큰을 직접 읽지 않는다. 앱이 시작할 때 `features/auth`의 `startSession()`이 `platform.session`의 값(웹: 토큰 없음·`credentials: 'include'`, 앱: Bearer 읽기 함수)을 `api` 클라이언트에 넘긴다(`web-client-auth.md` 4절). `routes/+layout.ts`는 `startSession()`만 부른다.
- 이유(#84): `routes/`는 표에서 `platform`을 import하지 않는다. 넘기는 자리를 `features/auth`(세션 담당, `platform`·`api`를 둘 다 import할 수 있음)로 옮겼다. 화면 코드는 플랫폼을 모른다(5절).

### 2-3. 경계를 lint로 막기 (적용 #84, `web/eslint.config.js`)

1. ESLint `import-x/no-restricted-paths`(eslint-plugin-import-x)의 zone으로 2-2 표를 그대로 적는다. `routes/`의 `api`는 타입만이다: `no-restricted-imports`의 `allowTypeImports`로 값 import를 막는다. `routes/`의 `scene`은 `scene/index.ts`만이다.
2. `no-restricted-imports`로 `@capacitor/*`를 `lib/platform/` 밖에서 막는다.
3. `no-restricted-globals`·`no-restricted-properties`로 아래를 정해진 폴더 밖에서 막는다.
   - `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `BroadcastChannel`, `navigator.vibrate`, `navigator.share` → `lib/platform/`만.
   - `fetch` → `lib/api/`만.
   - 한계: 이름으로만 막는다. `const w = window; w.localStorage` 같은 별칭은 잡지 못한다(`web-client-rules.md` 1절 "한계").
4. eslint-plugin-svelte `svelte/no-at-html-tags`를 켠다. 이유: `{@html}`은 XSS 길이다. XSS가 나면 스크립트가 로그인한 사람으로 요청을 보낸다(`web-client-auth.md` 2-5).
5. 기능끼리는 `index.ts`만: `no-restricted-imports` 정규식 `^#lib/features/[^/]+/(?!index\.js$)`와 기능 폴더별 zone으로 막는다.
6. 생성 타입(`lib/api/schema.d.ts`)은 `lib/api` 밖에서 import하지 않는다(`no-restricted-imports`, `web-client-rules.md` 1-1).
7. 화면에 `placeholder` 속성을 두지 않는다(`no-restricted-syntax` 선택자 `SvelteAttribute[key.name='placeholder']`, `web-client-ui.md` 3-1).
8. CI가 `npm run lint`를 돈다. 규칙을 끄는 주석은 이유를 같은 줄에 쓴다(workflow.md "린팅과 타입"과 같은 규칙).
9. 검사: `web/tests/rules/lint-boundaries.test.ts`가 금지 예시마다 lint 실패를, 허용 방향마다 통과를 확인한다.

## 3. 상태와 데이터

### 3-1. 세 가지 상태

| 상태 | 예 | 둘 곳 | 지속 |
|---|---|---|---|
| 화면 상태 | 시트 열림, 넘겨보기 위치, 닉네임 칸 값 | 컴포넌트의 Svelte `$state`. 시트 열림·넘겨보기 열림(`page.state.flip`, #201 ②)은 shallow routing의 `page.state`, 넘겨보기 안의 몇 번째 장은 `AnswerFlip`의 `$state` | 화면을 떠나면 사라진다 |
| 서버 데이터 | 시즌, 시즌 요약, 답 목록, 내 닉네임 | `lib/api`의 메모리 캐시(주소별). 바꾸는 요청이 성공하면 관련 주소를 비운다 | 메모리만. 새로고침하면 다시 받는다 |
| 기기 저장 | 쓰던 글, 첫 진입 안내 봄 표시, 얼굴 임시 저장(`iconDraft`), 앱만 세션 토큰. 웹 세션은 쿠키라 JS 저장소에 없다(`web-client-auth.md` 2절) | `lib/platform` 저장 어댑터(5절) | 아래 3-2 |

- 추천: 서버 데이터 캐시 라이브러리(TanStack Query 등)를 처음에는 쓰지 않는다. 이유: 엔드포인트가 열 개 안팎이다. 다시 볼 조건: 같은 데이터를 세 화면 넘게 따로 고치기 시작하면.
- 목록 캐시(#714 1b, `lib/api/list-cache.ts`, stale-while-revalidate): 시즌 탭(`GET /seasons`)·다이어리(`GET /me/diary`)·내 아지트(`GET /me/azit`)는 다른 탭에 갔다 돌아오면 받아 둔 목록을 점 없이 바로 그리고, 뒤에서 같은 API를 한 번 다시 부른다. 다시 받기가 실패해도 알리지 않고 받아 둔 목록을 둔다. 메모리에만 두고(기기 저장소·쿠키·Cache Storage 금지) 새로 고침하면 없다. 믿을 수 있는 때만 보인다: ① `clearLists()`가 모두 비운다(로그아웃·401·계정 삭제 `markSessionEnded`·새 세션: `features/auth` `markLoggedOut`·`markLoggedIn`·`check`와 `send`가 401을 받을 때). ② `send`가 GET이 아닌 요청을 보내기 전과 응답 뒤에 비운다(시즌 만들기·이름 바꾸기·지우기·관리, 답 쓰기·고치기, 말풍선 저장, 닉네임·얼굴 바꾸기, 한마디가 모두 그렇다. 목록을 바꾸지 않는 인증번호 요청·후보 받기·연출 본 기록·오류 보고는 `LIST_SAFE`로 거른다). ③ 요청을 보낼 때 `listTicket()`(세션 세대 + 비움 횟수)을 잡았다가 `keepList`로 둔다. 그 사이 비워졌거나 세션이 바뀌었으면(다른 계정의 늦은 응답) 두지 않는다. 다이어리는 같은 표로 `diary` 저장소의 받은 목록을 믿을지 정한다(`enterList`: 믿을 만하면 `loadFirst(true)`로 보이는 채로 다시 받고, 아니면 점 + 처음부터). 상태를 짐작하는 타이머는 없다. 고르지 않은 방법: TanStack Query(위 추천 줄, 목록 셋뿐이다), SvelteKit `load`의 `invalidate`(이 앱은 SPA에서 화면이 `onMount`로 받는다).
- 공개 전에는 답 목록(`GET /invites/{code}/answers`)에서 `is_mine: true` 행만 쓴다. 남의 행은 세지도 그리지도 않는다. 이유: #76에서 서버가 남의 행을 숨기기 전까지의 방어다(flows C-3, 12-04 Q2-5).
- 금지: 서버 데이터(남의 닉네임, 남의 답 본문, 시즌 요약, 연출 본 시각)를 기기 저장소에 쓰지 않는다. 공개 뒤의 본문도 쓰지 않는다. 이유: 열람 자격(함께한 사람, 12-05 A)이 바뀌어도 기기에 남는다. 2-3의 lint와 `web-client-rules.md` 1절의 테스트로 막는다.

### 3-2. 쓰던 글 (12-04 Q3-3 결정, 단위·지우기·기간은 결정 12-05 D-8)

- 결정: 쓰던 글은 기기에 저장된다. 로그인하러 다녀와도 남는다.
- 키: `draft:{초대 코드}:{questionId}`. 시즌 × 질문마다 하나다. 값 모양은 `web-client-parts.md` 2-2.
- 저장 때: 글이 바뀌고 0.5초 뒤. 닫을 때 묻지 않는다.
- 지울 때(결정 12-05, D-8):
  1. 남기기(또는 고쳐 남기기)가 성공하면 그 키를 지운다.
  2. 로그아웃하거나 계정 삭제(204)가 끝나면 이 기기의 `draft:*`를 모두 지운다.
  3. 앱이 시작할 때 `updatedAt`이 30일 넘은 키를 지운다(30일: 세션 기간과 같게 맞춘 값, 다른 근거 없음).
- 저장 시점·끊기는 경우·다른 계정 로그인 처리는 `web-client-parts.md` 2절.
- 둘 곳: 웹 `localStorage`, 앱 Capacitor Preferences. 쓰던 글은 비밀값이 아니지만 개인 글이다. 로그인하지 않고 떠난 글도 남기고 공용 기기 위험을 받아들인다(결정 12-05, D-8). flows ❓Q3-9 반영은 planner 몫이다.
- 가정: iOS 웹뷰의 `localStorage`는 저장 공간이 모자라면 지워질 수 있다. 그래서 앱은 Preferences를 쓴다.

### 3-3. 로그인 전에 쓴 답을 로그인 뒤 거는 흐름 (12-04 B안, 12-05 Q4-7·Q3-8)

결정: 쓰는 건 로그인 전에도 된다. 로그인은 남길 때 한다. 단계별 저장 상태 표는 `web-client-parts.md` 2-4.

1. 처음 온 사람이 종이 글쓰기에서 쓴다. 3-2 규칙으로 기기에 저장된다.
2. "남기기"를 누른다. 로그인 전이면 로그인 시트가 글쓰기 위에 열린다(shallow routing).
3. 번호 → 인증번호(`POST /auth/otp/verify`) → 세션을 받는다(웹: 서버가 쿠키를 준다, 앱: 토큰을 저장한다, `web-client-auth.md` 2-2·3절).
4. `GET /me/profile`의 닉네임이나 아이콘이 `null`이면 닉네임 짓기 화면을 연다. 얼굴은 서버 후보(`POST /me/icon-candidates`, 한 번에 8개)에서 보인다. 웹은 아이콘을 뽑지 않는다. 버튼은 "이 이름으로 남기기"다(12-05 Q4-7, 동사 12-06 3차). 누르면 `POST /me/profile {"nickname", "icon"}`으로 닉네임과 보인 얼굴을 함께 저장한다(#76 2a, 12-06 대표). 처음 짓기에 `PUT /me/nickname`을 쓰지 않는다(닉네임이 없는 계정이면 `409 profile_required`, 바꾸기 전용). 후보·임시 저장·오류는 `web-client-scene.md` 3-3·3-4.
5. 시즌 요약에서 그 질문의 `has_mine`을 본다. `summary`가 `null`(아직 볼 수 있는 계정이 아님)이면 내 답이 없다고 본다. `true`면 두 답을 보여 주고 고르게 한다(12-05 Q3-8). 고르지 않은 답의 처리는 #76 계약을 따른다(예정).
6. `POST /invites/{code}/answers`에 기기의 글을 보낸다.
7. 성공(201): 쓰던 글을 지운다. ~~마당으로 돌아가~~ 글쓰기만 닫고 연 시트에 머물며 "남겼어요" 토스트를 띄운다(12-24 대표 #737 4, flows 03-answer "남긴 뒤 가는 곳"). 공개 후 이 시즌 연출을 안 본 사람이면 바로 공개일 연출이다(flows 06-reveal "연출 분기표").
8. 실패: 글은 그대로 둔다. 닉네임을 다시 묻지 않는다. 글쓰기에 "남기지 못했어요. 다시 남겨 주세요." 띠를 띄운다(12-05 Q4-7).

- "남기려던 것"(초대 코드, 질문)은 메모리에 둔다. 문자 인증은 화면을 떠나지 않기 때문이다.
- 적용(#89, `routes/i/[code]/+page.svelte`가 조립, 규칙은 `features/answer` `hang.ts`·`features/auth` `LoginSheet.svelte`):
  1. 남기기를 누르면 먼저 쓰던 글을 바로 저장한다(로그인한 사람도. 끊겨도 글이 남는다). 남기는 중에는 다시 눌러도 요청이 하나다.
  2. 로그인 전이면 로그인 시트(처음 단계), 로그인했는데 닉네임이 없으면 닉네임 짓기부터 연다. 인증번호 확인 뒤와 앱 시작 때 늘 `GET /me/profile`로 닉네임·아이콘을 본다(`is_new_user`만 믿지 않는다). 적용(#118): 위 4단계 그대로다. `409 profile_exists`면 `GET /me/profile`로 다시 읽고 저장된 이름으로 이어 남긴다.
  3. 5단계(`has_mine` 확인과 두 답 고르기, ❓Q3-8)는 하지 않았다. 계정에 이미 답이 있으면 서버가 `409 already_answered`를 주고 화면은 새 답 쓰기 그대로 띠 "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요." + 글자 링크 "남긴 답 보기"다(#458, 12-17 문구 9). 번호·카카오 모두 `PATCH`를 보내지 않고, 내 답을 다시 받아 질문 줄을 "내 답"으로 바꾼다. 쓴 글은 기기에 남고, 그 글을 "임시 저장된 글"이라 부른다(`DraftStore.adopt`가 그 글에 이 계정을 붙인다. 고친 때는 그대로).
  4. 내 답 고치기(#479): 질문 줄 "내 답"은 먼저 내 답 읽기(서버 본문, 읽기 전용, 포커스는 닫기 ×)를 연다. 읽기에서 글 칸을 누르면 입력칸이 열리고(#691, 머리 [고치기]는 없다), 글이 바뀌면 머리가 알약 "저장"으로 바뀌는 고치기가 된다. 고치기 저장분은 새 답 쓰던 글과 다른 칸이다(`draft:{code}:{questionId}~edit`). 남기면 `PATCH /answers/{id}`, 토스트 "고쳐 남겼어요"다. 임시 저장된 글은 읽기 아래 임시 저장 줄에서 [불러와 고치기]·[지우기]로 정한다(#458, 아래 `frontend.md` 항목). 공개 뒤 읽기 시트의 내 답 카드도 같은 내 답 읽기를 연다(#870). 글쓰기가 열린 동안 읽기 시트는 그리지 않으므로, 마당 화면이 질문 id와 답 id(`restoreQ`·`restoreAnswer`)를 들고 있다가 다시 그린 시트가 그 줄을 펼치고 그 카드(없어진 답이면 줄 머리)에 한 번 초점을 둔 뒤 비운다. 두 id는 읽기를 연 길(카드, 앞으로 가기, 새로고침, 고치기에서 돌아옴)마다 적지 않고 열려 있는 내 답 글쓰기에서 정한다. 글쓰기 기록(`PageState.writer`)은 `answerId`를 실어 새로고침이 읽던 그 답을 연다. 펼친 줄(`openRows`)은 시트 기록이 있는 동안 마당 화면이 들고 있어 글쓰기·연출 다시 보기에 다녀와도 그대로다. 읽기 시트의 내 답은 `YardData`의 `myAnswers` 하나가 원본이다.
  5. 남긴 뒤 시즌 요약과 내 답을 다시 받는다. 눈길에 내 사람(`닉네임(나)`)이 선다. 1.5초 반짝은 장면 엔진에 반짝 상태가 생기면 더한다(예정).
- 적용(#30) 카카오 로그인은 다른 화면으로 다녀온다(flows 4절 "카카오 로그인 [12/25]"). 규칙은 `features/auth/kakao.ts`, 조립은 `routes/auth/kakao/+page.svelte`와 `routes/i/[code]/+page.svelte`.
  1. 돌아올 주소: `https://retrospect.dogu.im/auth/kakao`(`KAKAO_RETURN_PATH`, 쿼리·조각 없음). 운영 `KAKAO_REDIRECT_URI`와 카카오 앱에 이 값을 넣는다. 로그인과 계정 삭제 다시 확인이 같은 주소다.
  2. 떠나기 전: 탭 저장소(`platform.tab`, 웹 `sessionStorage`, 키 `kakaoReturn` 하나)에 돌아갈 곳만 둔다. 동작(`hang` 남기기, `login`, `create` 시즌 만들기, `account_delete`)·대상(초대 코드·질문 id)·시작한 곳 경로. 계정 삭제는 떠나기 전 화면을 연 계정 id도 둔다(`account`, 돌아와 그 값으로 묶어 보내고 서버에 보내기 직전에 지움, #755 `web-client-auth.md` 2-4). state·인가 코드·카카오 토큰·번호·글 본문은 두지 않는다(어댑터가 다른 칸을 거절한다). 쓰던 글은 이미 기기 저장(3-2)에 있다.
  3. `POST /auth/kakao/start` → `authorize_url`로 전체 페이지 이동(`location.assign`, https 또는 같은 출처만). start가 실패하면(503·403·끊김) 옮기지 않고 둔 것을 지우고 시트 오류 자리에 카카오 실패 문장.
  4. 돌아오면 code·state·error를 메모리로 읽고 바로 주소에서 쿼리를 지운다(`replaceState('/auth/kakao')`). 그다음 처리하고, 끝나면 시작한 곳으로 `goto(…, { replaceState: true })`. 그래서 기록·새로고침에 code·state가 남지 않는다.
  5. 로그인 동작: 이미 로그인돼 있으면 보내지 않고 시작한 곳. `error=access_denied`면 보내지 않고 시작한 곳 + 로그인 시트(문장 없음). 그 밖의 `error`, code·state 빠짐, `400 invalid_state`·`invalid_code`, `403`, `503`, 끊김은 시작한 곳 + 로그인 시트 + 카카오 실패 문장. 성공(`POST /auth/kakao/login` 200)이면 `markLoggedIn`(닉네임·아이콘 다시 읽기) 뒤 닉네임이 없으면 닉네임 짓기, 있으면 쓰던 글로 바로 남긴다(실패면 글쓰기 + 띠). 시작한 곳은 같은 기록(질문 시트 → 글쓰기 → 로그인 시트)을 다시 쌓아 뒤로 가기가 지금과 같게 한다.
  6. 탭 저장소에 돌아갈 곳이 없으면(다른 탭·브라우저로 돌아옴) 그냥 로그인 + 웹 첫 주소로 본다.
  7. 계정 삭제 동작: 아래 "계정 삭제 다시 확인(카카오)".
  8. 개발: 모의 API의 `authorize_url`은 가짜 카카오 화면 `/dev/kakao`(데모 플래그 빌드만)다. 결과(새 계정·쓰던 계정·다른 계정·취소·카카오 오류·state 틀림·코드 거절·503)를 골라 돌아온 주소로 간다. 모의 세션은 이 한 번만 탭에 넘긴다(frontend.md 2절 "모의 API 상태").
- 카카오 버튼 모양(flows Q4-11, #30 정함): 카카오 디자인 가이드 모양이다. 근거(Kakao Developers "카카오 로그인 > 디자인 가이드", https://developers.kakao.com/docs/ko/kakaologin/design-guide, Context7 `/websites/developers_kakao_ko`로 12-09 읽음): 표준 버튼을 권장하고, 고쳐 쓸 때도 "카카오 고유의 이미지를 해치지 않는 범위 내에서 아래 버튼 디자인 규정을 따라" 만든다. 규정은 금지형이다: 컨테이너 `#FEE500`·심볼 `#000000`·레이블 `#000000` 85%에서 "벗어난 색상을 적용해서는 안 됩니다", "심볼 없이 카카오 로그인 버튼을 구성할 수 없습니다", 심볼 모양·비율·색 변경 불가, 레이블은 완성형 "카카오 로그인" 또는 축약형 "로그인", 모서리 12px. 그래서 우리 보조 버튼(흰 테두리) 모양은 쓰지 않는다.
  - 적용: 로그인 시트 처음 단계, 주 버튼 "휴대폰 번호로 로그인" 아래. 노란 바탕·검은 말풍선 심볼·"카카오 로그인"(OS 기본 서체), 테두리·그림자 없이 52px. 주 버튼(56px, 먹 테두리, 그림자)이 한 화면에 하나로 보이게 둔다(`docs/design/system.md` 5-1). 심볼은 인라인 SVG로 그렸다. designer가 카카오 리소스(https://developers.kakao.com/tool/resource/login)의 심볼로 바꿀 수 있다.
  - 두 계정 안내 한 줄("처음 로그인한 방법으로 다시 들어와야 내 답이 보여요.")은 지금 상황 문구 아래 작은 글씨다. 자리는 designer 몫(flows C-30a).
- 계정 삭제 다시 확인(카카오, #30, flows 12절): `features/account` `KakaoDeleteConfirm`(주 버튼 "카카오로 확인하기")이 `goKakao({kind:'account_delete'})`로 떠난다. 돌아오면 `finishKakaoDelete`가 로그인 확인이 끝나 보내기로 정해진 뒤 요청이 나가기 바로 앞에서 탭 저장소에 "보냄"을 두고(`send()`의 `beforeSend`, 응답을 못 받으면 그 기록을 남기고, 살아 있는 문서가 미리 보기로 옮긴 뒤 지운다. 새로고침으로 죽는 문서에만 남는다, #755) `POST /me/delete/kakao`를 한 번 보낸다(응답이 10초쯤 걸릴 수 있어 돌아온 주소의 기다림 화면이 그동안 떠 있다). 204면 로그아웃 상태(쓰던 글 지움, 다른 탭 알림)로 웹 첫 주소, `kakao_mismatch`면 미리 보기 + 그 문장, 그 밖 실패는 "아직 아무것도 지워지지 않았어요.", 취소는 문장 없이 미리 보기, 이미 보냄(새로고침)이면 다시 보내지 않는다. 결과는 `takeDeleteHandoff()`로 미리 보기에 넘긴다.
  - 적용(#30 웹 마무리): `/more/delete`의 `DeleteAccount`가 `GET /auth/me`의 `login_method`(없으면 번호 계정으로 봄)로 나눈다. 카카오 계정이면 미리 보기 `.actions`에 `KakaoDeleteConfirm` + "그만두기"(인증번호 받기 없음), 지워지는 것 첫 항목은 `deleteKakaoLoginItem`, 미리 보기 모델 `maskedPhone`은 `null`. 미리 보기를 불러온 뒤 `takeDeleteHandoff()`의 `back` 문장(`mismatch` → `kakao_mismatch` 문장, `failed` → "아직 아무것도 지워지지 않았어요.", `null` → 문장 없음)을 `KakaoDeleteConfirm`에 넘긴다. 지워졌으면(204) 돌아온 주소가 `showNotice(deleteMessages.done)` 뒤 `/`로 간다(미리 보기를 거치지 않는다. `/more/delete`는 로그아웃 상태면 `/`로 보내기 때문). `gone`은 돌아왔을 때 "보냄" 표시가 있었으면(`afterSent`, 보낸 뒤 끊겨 새로고침) 같은 끝 토스트, 보내기 전부터 세션이 없던 401이면 토스트 없이 `/`(PM 12-09, flows 12 "보낸 뒤 끊겨 결과를 못 받음"). 카카오 계정 미리 보기 한 줄은 `previewLineKakao`("카카오에서 확인되면 바로 지워지고, 되돌릴 수 없어요.")이고, 같은 뜻이 두 번 보이지 않게 `KakaoDeleteConfirm`에는 설명 한 줄을 두지 않는다(PM 12-09, 문구는 대표가 고를 것). 보내는 동안(최대 ~10초)은 돌아온 주소의 기다림 화면이 떠 있다.
  - 적용(#338): 더보기 "연결된 로그인" 줄은 `linkedLoginLabel`이 아니라 `MoreScreen`이 `auth.loginMethod`·`auth.maskedPhone`으로 직접 만든다(번호는 `formatMaskedPhone(서버 값, '•')`). 계정 삭제 인증번호 화면의 상황 문구도 같은 함수를 `*` 모양으로 쓴다(`010-****-5678`, `loadPreview`). 모양이 틀려 `null`이면(#399) 번호가 든 상황 문장을 빼고 인증번호 칸은 그대로 연다. `linkedLoginLabel`은 지웠다.

### 3-4. 서버 시각과 공개일

- 공개 전·공개 판단은 서버가 한다(계약 answers). 화면은 응답 모양으로 그린다.
- 적용(#201): 마당 모양(공개 전 그림 / 공개 후 그림)은 기기 시계로 정한다(`features/season` `isRevealedAt(revealAt, Date.now())`). 답 본문을 줄지는 서버가 정한다. 그래서 기기 시계가 어긋나도 공개 전 답 본문은 보이지 않는다. 서버 신호(공개일 질문, `summary.participants`)와 함께 보는 일은 ③ 연출에서 다시 본다.
- 화면의 남은 시간(인증번호 3:00)은 서버가 준 길이를 `performance.now()`로 센다. 다시 받기는 이 3:00이 0:00이 된 뒤에만 나타나고 서버의 `resend_after`(60)는 쓰지 않는다(#290). 벽시계를 쓰지 않는다(`web-client-parts.md` 4절).
- 마당을 연 채로 공개 시각이 지나면 다음 진입 때 공개일 연출을 보인다(12-04 Q6-3). 화면이 스스로 다시 불러오지 않는다.

### 3-5. 공개일 연출 봄 기록 (결정 12-05 D-5)

- 결정: "연출 봄" 기록은 서버에 둔다. 시즌 × 사람마다 "연출 본 시각" 하나다. 계약은 #76에 더한다(예정, `web-client-auth.md` 8절 10).
- 결정: 로그인 전에는 연출을 보지 않는다. 로그인 전 사람의 공개 후 마당은 flows Q6-9가 정한다(planner 몫).
- 순서:
  1. 로그인한 사람이 공개 후 그 시즌 마당에 들어온다.
  2. 웹은 서버 응답에서 그 사람의 "연출 본 시각"을 본다. 값이 있으면 공개 후 마당을 그린다.
  3. 값이 없으면 연출을 시작한다. 시작할 때 웹이 서버에 기록 요청을 보낸다.
  4. 추천: 기록 요청이 실패해도 연출은 이어 간다. 다시 보내지 않는다. 다음 진입에 연출을 다시 보인다.
- 추천: 움직임 줄이기로 마지막 장면만 그릴 때도 같은 때 기록한다.
- 결정: "연출 다시 보기"를 둔다. 기록을 바꾸지 않는다. 서버에 요청을 보내지 않는다. 몇 번이든 본다.
  - 추천: 자리는 공개 후 마당 메뉴다. 자리와 문구는 designer·content-writer가 정한다.
- 추천: "첫 진입 안내 봄"은 기기 저장 그대로다(`platform.storage`). 이유: 로그인 전 사람이 보는 안내다.
- 적용(#89, `features/yard/bubbles.ts`, #168에서 `features/season`에서 옮김): 키 `seen:invite-{코드}`(초대 말풍선을 눌러 닫음), `seen:hint-{코드}`(공개 전 첫 진입 안내를 띄움). 한 진입에 말풍선 하나다. 초대 말풍선은 함께한 사람(참여자·시즌 주인)이 아니고 그 시즌에 내 답(나만 보는 답 포함)이 하나도 없고 이 기기에서 닫은 적이 없을 때, 그 밖의 진입은 첫 진입 안내 규칙(답이 없으면 매번, 있으면 처음 한 번)이다. 로그인한 사람의 "안내 봄"도 기기에 둔다(서버 칸이 없다).
- 적용(#717 Q1-717a, 12-23): 초대 말풍선 본문은 시즌 상태별 셋이다(01 화면 순서 2 "본문" 표): 열린 시즌 × 공개 전 "답을 하나 남겨 주세요. / {공개일}에 함께 공개돼요.", 열린 시즌 × 공개 후 "답을 하나 남겨 주세요. / 남기면 모두의 답을 읽을 수 있어요.", 닫힌 시즌 "이 시즌은 닫혔어요. / 지금은 답을 남길 수 없어요.". 말하는 이 줄은 셋 모두 "{주인}님이 회고에 초대했어요"(주인 닉네임이 없으면 "회고에 초대받았어요"). 공개 전·후는 마당 그림을 고르는 `revealed`(기기 시계와 공개 시각, 3-4) 하나에서 온다: `routes/i/[code]`가 같은 값으로 `Yard`/`RevealedYard`와 `inviteText`(`features/yard/invite-text.ts`)를 부른다. 서버 신호(공개일 질문 `text` null)로 따로 가르지 않는다. 공개 후 마당(`RevealedYard`)도 초대 말풍선을 그린다(`CenterBubble` `'invite'`, 누를 때까지). 초대 말풍선이 뜨는 진입(`inviteDue`)에는 첫 진입 안내·둘러보기를 띄우지 않는다. 키 `seen:invite-{코드}`는 시즌마다 하나라 공개 전에 닫았으면 공개 후에도 다시 뜨지 않는다.
- 적용(#201, 흐름 03 ①): 공개 후 첫 진입 안내 키는 `seen:hint-revealed-{코드}`다(`revealedEntryBubble`). 읽는 사람 중 내 답이 있으면 처음 한 번만, 답이 없는 시즌 주인과 함께하지 않은 사람은 매번 띄운다. 공개일 질문 말풍선은 없다(12-23 #714: 읽기 시트를 어떻게 닫아도 뜨지 않는다. 앞 판은 처음 닫을 때 한 번이었다).
- 적용(#489, 12-17): 아지트 장면 봄 키는 기기에 둘이다: 첫 책장 장면 `seen:furniture-bookshelf`(계정 하나에 한 번, `/azit`를 처음 열 때), 기념품 도착 장면 `seen:keepsake-tree-{서울 해}`(오브제 × 해마다 하나, 마당 Q8-1의 세 때). 장면이 뜰 때 적고(`features/azit/scene-keys.ts` `claimShelfScene`·`claimKeepsakeScene`), 적지 못하면 장면을 띄우지 않는다. 로그아웃·계정 삭제 때 이 키들만 지운다(`clearSceneKeysOnLogout`, 앱 시작 때 `routes/+layout.ts`가 등록). 둘러보기·첫 진입 안내 같은 다른 `seen:*`는 남긴다. 아지트 탭 설정이 꺼져 있으면 두 장면 모두 없다(키도 적지 않는다).
- 적용(#462, 12-16): 둘러보기 말풍선 봄 키는 기기에 판마다 하나다: 공개 전 판 `seen:tour-before`, 공개 후 판 `seen:tour-after`(시즌 코드를 붙이지 않는다, Q2-462b·c 추천 A). 첫 말풍선이 뜰 때 적는다. 적지 못하면 둘러보기를 띄우지 않는다(flows 2절 "둘러보기 말풍선"). 인수 테스트는 둘러보기를 보지 않는 테스트에서 이 두 키를 미리 적는다. 구현(`features/yard`): `entryBubble`이 초대 말풍선이 없고 닫힌 시즌이 아니며 표시가 없으면 `'tour'`를 돌려주고(공개 후 판은 `routes/i/[code]`가 연출이 열리지 않는 진입에서 `tourPending('after')`로 정한다), 마당이 시트 없이 보일 때 `startTour`가 표시와 그 시즌의 첫 진입 안내 봄을 적은 뒤 `Tour.svelte`를 띄운다. 저장소를 읽거나 적지 못하면 띄우지 않는다.
- 적용(#201): ①은 `viewer.reveal_seen`이 false여도 연출 없이 공개 후 마당을 그린다. 연출과 기록 요청은 ③에서 붙인다.

## 4. 인증·측정·오류 수집 (→ `web-client-auth.md`)

- 전문은 [`web-client-auth.md`](web-client-auth.md)에 있다. 서버가 할 일 목록은 그 문서 8절이다.
- 결정(대표 12-05, D-1): 웹 세션은 API가 주는 `HttpOnly`·`Secure`·`SameSite` 쿠키다. 브라우저 JS는 토큰을 읽지 않는다. `fetch`는 `credentials: 'include'`다.
- 결정(D-2): 앱은 `Authorization: Bearer` + Keychain/Keystore다. 서버는 쿠키와 Bearer를 둘 다 받는다.
- 결정(D-6): 측정은 웹 → 우리 API → GCP + 서버 이벤트다. 개정(대표 12-22, #671): 방문 분석용 Cloudflare Web Analytics 비콘 하나를 더한다(수동 스니펫, `spa: false`, 허용 목록: 로그인 전 `/`와 `/privacy`에서만, 그 밖으로는 문서를 새로 연다, #787). 다른 제3자 스크립트는 없다(`web-client-auth.md` 6절). 결정(D-9): 오류는 클라이언트와 서버 모두에서 모은다. 도구는 E1(우리 API → GCP Cloud Logging·Error Reporting)이다.

## 5. 플랫폼 어댑터 (`lib/platform/`)

화면 코드는 플랫폼을 모른다. 웹과 앱이 다른 것은 이 폴더의 어댑터 하나로만 부른다.

| 어댑터 | 웹 | 앱(Capacitor 8) | 첫 출시 |
|---|---|---|---|
| `haptics.tick()` | `navigator.vibrate`가 있으면(Android Chrome) 짧게, 없으면(iOS Safari) 아무것도 안 함 | `@capacitor/haptics` | 웹만. 진동 끄기 설정과 움직임 줄이기를 따른다(11-18) |
| `push` | 없음(알림은 미룸, 12-04 Q6-2·Q13-1) | `@capacitor/push-notifications`(APNs/FCM) | 아니오 [이후] |
| `share({ text, url })` | `navigator.share`. 없거나 `AbortError`가 아닌 오류로 거절하면 링크 복사와 같은 방법(클립보드 API, 막히면 숨은 칸 복사, `copyText`. 코드는 `lib/platform/clipboard.ts` 한 곳이고 초대 시트는 `features/season/copy.ts`로 다시 내보낸 것을 쓴다)으로 주소를 복사한다. 결과 `shared`·`cancelled`·`copied`·`failed`를 돌려준다. 토스트는 부른 화면이 띄운다(flows 0-15 공유 결과 표, #357) | `@capacitor/share` | 예(초대 링크 다시 보내기, 12-04 Q10-6) |
| `saveImage(blob, name)` | 파일을 줄 수 있으면 `navigator.share({ files })`, 아니면 내려받기 | 가정: 커뮤니티 사진첩 플러그인(예: `@capacitor-community/media`) 또는 Filesystem + 공유. 앱 작업 때 고른다 | 단체 사진 [1/8 전], 공유 이미지 [12/25 넘김 2] |
| `session` | 토큰 없음(no-op). `credentials: 'include'`, 로그인·로그아웃을 `BroadcastChannel`로 다른 탭에 알림(`web-client-auth.md` 2-4) | Bearer. 토큰은 Keychain/Keystore 플러그인(`web-client-auth.md` 3절, D-2) | 예 |
| `storage`(비밀 아닌 값: 쓰던 글, 첫 진입 안내 봄, `iconDraft`, `hasLoggedIn`) | `localStorage` | `@capacitor/preferences` | 예 |
| `tab`(이 탭에서만: 카카오 돌아갈 곳 `kakaoReturn`, #30) | `sessionStorage` | 없음(스토어 앱 카카오는 로드맵 9) | 예 |
| `deepLinks.onOpen(cb)` | 없음(주소가 곧 경로) | `@capacitor/app` `appUrlOpen` | 아니오 |
| `backButton.onPress(cb)` | 없음(브라우저 뒤로 = 기록) | `@capacitor/app` `backButton` → 열린 시트를 닫거나 `history.back()` | 아니오 |
| `info` | `{ native: false }` | `{ native: true, os }` | 예 |

- 고르는 법: 시작할 때 `Capacitor.isNativePlatform()`으로 한 번 고른다. 앱 구현은 동적 `import()`로 불러 웹 묶음에 플러그인 코드가 들어가지 않게 한다(추천).
- 가정: 위 공식 플러그인(`@capacitor/haptics`, `share`, `preferences`, `app`, `push-notifications`, `keyboard`)에 Capacitor 8용 판이 있다. 앱 작업 첫날 버전을 확인한다.
- 확인한 사실(Capacitor 8): 새 iOS 프로젝트는 Swift Package Manager가 기본이다. iOS 최소 15.0, Android minSdk 24·targetSdk 36, Node 22 이상이다(https://ionic.io/blog/announcing-capacitor-8, https://capawesome.io/blog/how-to-upgrade-your-capacitor-app-to-capacitor-8/).
- 각 어댑터는 같은 TypeScript 인터페이스를 웹·앱 두 구현이 만족한다. 화면 테스트(Vitest)는 가짜 구현을 넣는다.
- 적용(#84):
  1. 인터페이스: `web/src/lib/platform/types.ts`. 웹 구현: `platform/web/`. 앱 구현 자리: `platform/app.ts`(비어 있다, 부르면 거절). 진입: `platform/index.ts`의 `getPlatform()`.
  2. 고르는 법: 웹 묶음이 `@capacitor/core`를 import하지 않도록 앱 웹뷰의 전역 `Capacitor.isNativePlatform()`을 읽는다. 앱이면 `import('./app')`으로 불러온다.
  3. 표에 더한 어댑터: `lifecycle.onHide`(`web-client-parts.md` 2-1). `push`는 이후라 아직 없다.
  4. 저장 키: `draft:{초대 코드}:{questionId}`, `iconDraft`, `seen:{이름}`(첫 진입 안내 봄 등). 키 모양이 값 타입(`Draft`, `IconDraft`, `SeenFlag`)을 정한다. 웹 구현은 실행 중에도 다른 키를 거절한다. 탭 저장(`tab`, #30)의 키는 `kakaoReturn` 하나, 값은 `KakaoReturn`(동작·시작한 곳·대상·보냄·계정 삭제의 계정 id)이고 다른 칸이 있는 값을 거절한다.
  5. `session`은 `lib/api`의 `SessionTransport`와 같은 모양이다. `features/auth`의 `startSession()`이 넘긴다(2-2).
