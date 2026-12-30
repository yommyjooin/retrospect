> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 원칙 검사, 부딪침, 대표 결정

- 이슈 #35, 2026-12-05 frontend-dev. 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".

## 1. 원칙을 코드와 테스트로

- 이 절의 검사는 frontend-dev가 만든다. 인수 테스트(`web/tests/acceptance/`)는 test-designer가 따로 쓴다(frontend.md 4절).
- CI가 PR마다 돈다: `svelte-check`(타입), `eslint`, `vitest`, `playwright`.
- Playwright 프로젝트: Chromium·WebKit, 폭 360×740과 390×844, 색 테마 남색·초록. 화면은 모의 API로 상태마다 연다(화면 목록은 flow-01-entry.md 정지 화면 번호를 따른다).
- 가정: Playwright WebKit은 iOS Safari의 키보드 동작을 흉내 내지 못한다. 키보드는 2절의 실제 기기 확인으로 본다.
- 적용(#84, 화면 전 뼈대):
  - 설정: `web/playwright.config.ts`(프로젝트 `chromium-360`, `chromium-390`, `webkit-390`). 실행: `npm run test:e2e`. 브라우저를 받을 수 없는 곳은 `PW_CHROMIUM_PATH`로 설치된 Chrome을 쓴다.
  - 검사 틀: `web/tests/e2e/principles.ts`(`findSmallTouchTargets` 48px, `findSmallText` 13px·입력칸 16px, `findSecretsInStorage`). 화면 테스트가 이 함수를 부른다.
  - 지금 도는 것: 타입(1-1 `answers.test.ts`), 기기 저장 키 제한(`platform.test.ts`), 요청 규칙(`client.test.ts`), 토큰 맞춤(`tokens-match.test.ts`), 13px 정적 검사(`min-font-size.test.ts`), lint 경계(`lint-boundaries.test.ts`), 빌드 결과 `_headers`(`build-output.test.ts`).
  - CI가 도는 것: `eslint`, `svelte-check`, `vitest`, 인수 테스트(`npm run test:acceptance`, #87), 빌드, Playwright(`chromium-*`). WebKit은 화면이 생기면 더한다.
- 적용(#87, 화면 부품):
  - 인수 테스트 `web/tests/acceptance/ui/`(test-designer)는 Vitest browser mode(실제 Chromium)라 `npm run test`(Node)에 들지 않는다. CI `web` 작업이 `npx playwright install --with-deps chromium` 뒤 `npm run test:acceptance`를 따로 돈다. `sheet.e2e.ts`는 `web-e2e` 작업의 Playwright가 줍는다.
  - CI가 이 두 단계를 빼면 `web/tests/rules/ci-steps.test.ts`가 실패한다(조용히 건너뛰지 않게).
  - 부품 48px·13px·대비(axe `color-contrast`)는 인수 테스트가 실제 렌더로 잰다. 시트 안 누르는 것은 `Sheet`가 최소 48×48px을 준다(내용 부품이 따로 정하지 않아도).
  - 기기 저장 키: `platform.test.ts`가 금지 키(`token`, `session`, `phone`, `user`)가 `StorageKey`에 없음을 `expectTypeOf`로 직접 단언한다(#85 검수 권고).
- 한계(#85 검수 권고): `no-restricted-globals`·`no-restricted-properties`는 이름으로만 막는다. `const w = window; w.localStorage`처럼 별칭을 거치면 lint가 잡지 못한다(`globalThis`·`self`도 같다). 막는 것은 두 겹이다: 기기 저장은 `lib/platform`의 저장 어댑터 타입(`StorageKey`)과 실행 중 키 거절, 기기 저장에 비밀값이 없는지는 e2e `findSecretsInStorage`. 코드 리뷰(qa-reviewer)가 별칭 우회를 본다.

### 1-1. 공개 전 남의 답 본문이 클라이언트 상태에 들어오지 않는다

서버가 주지 않는 것이 먼저다(AGENTS.md). 클라이언트 검사는 "들어와도 그리거나 남기지 않는다"를 더한다.

| 무엇 | 어떻게 | 도구 |
|---|---|---|
| 타입 | `lib/api/answers.ts`의 `toAnswerView(item)`만 `AnswerItem`을 화면 모델로 바꾼다. 결과는 `MyAnswer { isMine: true; body: string }` / `SealedAnswer { isMine: false; body: null }` / `OpenAnswer { isMine: false; body: string }` 셋 중 하나다. 남의 본문을 그리는 부품은 `OpenAnswer`만 받는다. `OpenAnswer`는 응답 `body`가 `null`이 아닐 때만 만들어진다 | `svelte-check`, Vitest `expectTypeOf` |
| 생성 타입 직접 쓰기 금지 | `lib/api/schema.d.ts`의 `AnswerItem`을 `lib/api` 밖에서 import하지 않는다 | eslint `no-restricted-imports` |
| 장면 엔진 | `SceneInput`에 본문 칸이 없다(`web-client-scene.md` 1-3) | `svelte-check` |
| 개수 | 화면 모델에 답 개수가 없다. 결정 12-04 Q2-5: 공개 전 개수를 화면과 API에서 뺀다. `answer_count`는 #93(#76 첫 덩어리)으로 계약에서 빠졌다. `lib/api` 변환은 응답에 남은 개수 키가 있어도 화면 모델에 넣지 않는다 | Vitest: 변환 결과에 `count`가 든 키가 없다 |
| 기기 저장 | 저장 어댑터는 `Draft`, `SeenFlag`, `IconDraft` 타입과 `hasLoggedIn`(참만)을 받는다. `Token`은 앱 토큰 어댑터만 받는다. `localStorage` 등은 `lib/platform` 밖에서 금지 | `svelte-check`, eslint(`web-client.md` 2-3) |
| 실제 흐름 | 시험 서버에 공개 전 시즌을 만들고 다른 계정의 답 본문에 표식 글(예: `LEAK-<무작위>`)을 넣는다. 내 계정으로 마당·질문 시트·글쓰기를 돈다. ① 받은 모든 응답 본문 ② `localStorage`·`sessionStorage`·IndexedDB·Cache Storage ③ 화면 글 ④ 콘솔 메시지 어디에도 표식이 없다 | Playwright + 진짜 서버(`docs/engineering/testing.md` "진짜 DB") |
| 내 답만 | 공개 전 답 목록 응답에 남의 행이 있어도(#76 전) 화면 모델에는 `is_mine: true` 행만 남는다. 남의 행 수가 화면 어디에도 나오지 않는다 | Vitest(모의 응답) |
| HTTP 캐시 | `lib/api`의 모든 `fetch`가 `cache: 'no-store'`다. 진짜 서버의 인증이 필요한 응답에 `Cache-Control: no-store`가 있다(서버 이슈 뒤) | Vitest(가짜 `fetch`), Playwright 응답 헤더 검사 |
| 공개 뒤 | 같은 시즌을 공개 뒤로 돌린 뒤 ②에 표식이 없다(공개 뒤 본문도 기기에 남기지 않는다, `web-client.md` 3-1) | Playwright |

### 1-2. 웹 세션은 쿠키, JS는 토큰을 읽지 않는다 (결정 12-05 D-1)

서버 쪽 검사(쿠키 속성, `Origin` 거절)는 서버 계약의 인수 테스트(test-designer)가 맡는다. 아래는 웹이 만드는 검사다. "진짜 서버" 줄은 서버 몫(`web-client-auth.md` 8절 1–6) 뒤에 돈다.

| 무엇 | 어떻게 | 도구 |
|---|---|---|
| 요청 | 웹: `credentials: 'include'`, `Authorization` 없음, 사용자 정의 헤더 있음. 앱: `credentials: 'omit'` + `Authorization: Bearer`. 오류 보고·측정 요청은 둘 다 `'omit'` | Vitest(가짜 `fetch`, 가짜 `platform.session` 둘) |
| JS에 토큰 없음 | 로그인 흐름 뒤 `document.cookie`에 세션 쿠키 이름이 없다. `localStorage`·`sessionStorage`·IndexedDB에 토큰 값이 없다. 로그인 응답 본문에 `token`이 없다 | Playwright + 진짜 서버 |
| 쿠키 속성 | `context.cookies()`의 세션 쿠키가 `httpOnly: true`, `secure: true`, `sameSite`가 `Lax` 또는 `Strict`, 만료가 30일 이하 | Playwright + 진짜 서버 |
| 로그아웃·계정 삭제 | 끝난 뒤 세션 쿠키가 없고 `GET /auth/me`가 401이다. `draft:*`·`iconDraft`가 없다 | Playwright + 진짜 서버 |
| 401 | 웹: 메모리 로그인 상태가 꺼지고 쓰던 글은 남는다. 앱: 토큰이 지워지고 쓰던 글은 남는다 | Vitest |
| 탭 여러 개 | 한 탭에서 로그아웃하면 다른 탭이 로그인 전 상태가 된다(`BroadcastChannel`). 알림 없이도 다음 요청 401에 로그인 전이 된다 | Playwright(한 context에 page 둘) |
| 민감한 값이 새지 않음 | 시험 번호(`010-0000-xxxx` 표식), 받은 인증번호, 세션 토큰, 내 답 본문 표식이 로그인·남기기 흐름 동안 콘솔, URL(쿼리·해시 포함), 오류 화면 글에 없다. 기기 저장소에는 `Draft.body`의 내 본문만 있다(`web-client-auth.md` 2-6). 앱 `Token` 저장값에 `phone` 키가 없다 | Playwright, Vitest |
| 오류 보고 | 일부러 낸 오류(메시지에 번호·인증번호·초대 코드·`Bearer` 표식)의 보고 본문에 표식이 없다. 경로는 경로 틀(`/i/[code]/…`)이다(`web-client-auth.md` 2-6 5, 7-1) | Vitest(거르기 함수), Playwright(요청 가로채기) |
| 측정 요청 | 웹이 우리 API로 보내는 측정·오류 보고 요청에 실제 초대 코드·id(경로 틀만), 번호, 인증번호, 토큰, 답 본문, 쿼리·해시가 없다. 웹이 우리 API 밖으로 보내는 측정 요청은 방문 분석 비콘(12-22 #671)뿐이다. 비콘 요청은 로그인하지 않은 사람의 웹 첫 주소 화면(`/`)과 `/privacy`에서만 나간다. 그 밖의 모든 경로(새 라우트 포함)에서는 요청이 없다(허용 목록, 12-26 #787). CSP `script-src`·`connect-src`에서 `'self'`와 API 주소 밖의 출처는 방문 분석 비콘 둘뿐이다: 비콘 파일 한 개(`script-src`)와 보고 주소 하나(`connect-src`, 12-22 #671, `docs/ops/analytics.md`). `Referrer-Policy: same-origin` | Playwright(요청 가로채기), 빌드 결과 `_headers` 검사 |
| XSS 줄이기 | `{@html}` 금지, CSP 헤더가 배포 결과에 있다 | eslint `svelte/no-at-html-tags`, 빌드 결과 `_headers` 검사(Vitest) |

### 1-3. 터치 48px · 글자 13px · 대비 AA · 움직임 줄이기

`design/tools/check.py`가 시안에서 하는 검사를 웹 화면에 같은 기준으로 한다.

| 검사 | 기준 | 도구 |
|---|---|---|
| 터치 영역 | 보이는 `button`, `a[href]`, `input`, `textarea`, `select`, `[role=button]`, `[role=tab]`, `[tabindex="0"]`의 상자가 48×48px 이상. 예외 목록은 비어 있다 | Playwright `boundingBox()` |
| 글자 크기 | 보이는 글이 있는 모든 요소의 계산된 `font-size`가 13px 이상. 입력칸은 16px 이상 | Playwright `getComputedStyle` |
| 13px 쓰임 | 13px(`--fs-1`) 글자는 `--t-meta`·`--t-meta-strong` 역할(메타, 아래 탭 라벨, 질문 줄 구역 표시)에만 있다. 다른 역할의 계산된 크기는 14px 이상이다 | Playwright(요소의 역할 클래스와 계산된 크기 대조), stylelint(`--fs-1`을 역할 토큰 밖에서 쓰지 않음, 가정: 규칙은 첫 PR에서 고른다) |
| 대비 | axe 규칙 `color-contrast`(태그 `wcag2aa`) 위반 0. 장면 위 글처럼 axe가 판단하지 못한 항목(incomplete)은 목록으로 남겨 PR에 붙인다 | `@axe-core/playwright` |
| 토큰 대비 | 글자·바탕 토큰 쌍(`--tx`/`--bg` 두 색 테마, `--tx-sub`/`--bg`, `--cta-ink`/`--cta`, `--err`/`--paper`, `--meta`/`--paper2`)이 4.5:1 이상 | Vitest(대비 계산 함수) |
| 움직임 줄이기 | `reducedMotion: 'reduce'`로 열면 `document.getAnimations()`가 비어 있고(예외: 불러오기 점 `PixelDots`의 한 개씩 밝아짐 밝기 애니메이션과, 늦게 나타나기 `.wait-late`(`ScreenDots`·`Loading`·아지트 불러오는 줄)의 `wait-show` visibility 애니메이션 지연만, 위치는 안 움직임, system.md 7-1, #691 #714), 공개일 연출이 마지막 장면으로 바로 간다 | Playwright |
| 토큰 맞춤 | `tokens.css`와 `design/current/a4-base.css`의 같은 이름 변수 값이 같다 | Vitest(`web-client-ui.md` 1-1) |

### 1-4. 문구와 흐름

| 검사 | 기준 | 도구 |
|---|---|---|
| 자리표시자 없음 | 화면에 `[placeholder]` 요소가 없다 | Playwright. 가정: eslint-plugin-svelte AST로 `placeholder` 속성을 막는 `no-restricted-syntax` 선택자를 쓸 수 있다(첫 PR에서 확인) |
| 오류 문구 빠짐 없음 | 각 `messages.ts`가 `satisfies Record<엔드포인트 오류 코드, string>` | `svelte-check` |
| 429 고르기 | `waitKind`가 `web-client-ui.md` 3-3 표의 경계값(60/61, 3600/3601, 헤더 없음)대로 | Vitest |
| 번호·코드·인증번호 칸 | `web-client-parts.md` 3-3 표(입력 → 화면 값 → 보낼 값, 커서) | Vitest, Playwright |
| 남은 시간 | `web-client-parts.md` 4-5(단조 시계, 벽시계를 바꿔도 같음, 복귀 때 다시 계산) | Vitest |
| 시트 | `web-client-parts.md` 1-4(`settle` 표, 끌기·누르기·뒤로 가기) | Vitest, Playwright |
| 쓰던 글 | `web-client-parts.md` 2-6(로그인 다녀오기, 새로고침, 로그아웃, 다른 계정) | Vitest, Playwright |
| 장면 배율·아이콘 | `web-client-scene.md` 2-5, 3-5(배율 표, 스냅샷, 판 호환) | Vitest, Playwright |
| 3탭 | 로그인한 사람이 초대 링크에서 트리 → 질문 줄 → 남기기 3번 누름으로 답을 남긴다 | Playwright(인수 테스트와 겹치면 인수 테스트를 따른다) |

## 2. 실제 기기 확인 (자동 검사 밖)

1. 아이폰 Safari 1대: 번호·인증번호·닉네임 화면에서 주 버튼이 키보드 바로 위에 있다. 종이 글쓰기의 아래 줄이 키보드 위에 있다.
2. Android Chrome 1대: 같은 화면.
3. 카카오톡 안 브라우저(아이폰·Android): 초대 링크가 마당으로 열린다. 로그인 뒤 다시 열어도 로그인이 남아 있다.
4. 공개일 연출: 중간급 Android에서 끊김(초당 30프레임 아래)이 있는지 본다(`web-client-scene.md` 1-2 다시 볼 조건).

## 3. 기준 문서끼리 부딪침

### 3-1. 세션 토큰 쿠키 규칙 ↔ adapter-static SPA (풀림: D-1 W5)

- `web-client-auth.md` 1절에 원문과 결정이 있다. 대표 결정 D-1(12-05): API가 쿠키를 준다. requirements/auth.md 37행도 W5로 고쳤다(적용 12-05).

### 3-2. 버튼 44px ↔ 48px

| 문서 | 문장 | 날짜·상태 |
|---|---|---|
| `docs/engineering/frontend.md` 3절 | "버튼 크기 44px 이상" | 2026-11-19 확정(ADR 0008 때). `web/`이 없을 때 쓴 규칙 |
| `docs/design/mobile-cyworld.md` 19행 | "누르는 것: 최소 48px" | a3 폰 규칙 |
| `docs/design/mobile-a4.md` "규칙" | "a3 폰 규칙을 그대로 지킨다: … 48px 터치" | a4 기준 |
| `docs/design/system.md` 5절 234행 | "누르는 영역은 모든 단계에서 48×48px 이상" | 초안(5절) |
| `.claude/agents/designer.md` 21행 | "터치 영역 48px 이상, 글자 13px 이상" | 12-04에 맞춤(progress.md 12-05 노트) |
| `system.md` 1-5 규칙 7 | "최소 크기. 13px은 메타·탭 라벨에만" | 12-05 확정 |

- 판단: 48px이 맞다. 디자인 기준 문서 모두와 시안 점검(`check.py` "48px미만 0")이 48px이다. 44px은 디자인 기준이 정해지기 전의 프론트 문서에만 있다.
- 사실: 48px을 대표가 따로 결정한 문장은 찾지 못했다. a3·a4 규칙과 designer 원칙이 출처다. frontend.md는 13px 하한도 적지 않았다.
- 이 문서와 테스트(1-3)는 48px·13px을 쓴다. frontend.md 3절 문장은 승인 뒤 바꾼다(4절 표).

### 3-3. frontend.md 1절 폴더에 장면 엔진·플랫폼 어댑터가 없다

- frontend.md 1절은 `features/`(auth, season, answer, account), `ui/`, `api/`만 둔다. 오브제는 `ui/`에서 "틀 + 시즌 정보"로 그린다고 한다.
- 12-03 이후 장면이 마당·공개일 연출·단체 사진·지난 시즌·아지트·닉네임 짓기에 되풀이된다(`web-client-scene.md` 1-1). 장면은 자리 계산·움직임·이미지 굽기가 있어 디자인 부품(`ui/`)보다 크다.
- 추천: `lib/scene/`, `lib/platform/`을 더한다(`web-client.md` 2절). "오브제는 `ui/`에서" 문장은 "오브제는 `scene/`에서"로 바꾼다. 기능 코드가 오브제 종류를 분기하지 않는다는 규칙은 그대로다.

### 3-4. flows.md v2 ↔ 12-05 결정 (웹 구조에 닿는 것만)

| flows.md v2 | 12-05 결정(mobile-a4.md) | 이 문서가 따른 것 |
|---|---|---|
| ❓Q0-5 로그인 전 첫 주소·아래 탭 | Q0-5: 로그인 안 한 사람의 첫 주소는 "코드로 들어가기" 칸 + "새 시즌 만들기"만 | 12-05(`web-client.md` 1-2 `/`). 12-10 #211이 덮음: 처음 온 사람의 `/`는 로그인 + 보조 "코드로 들어가기"(`flows/01-entry.md` 1-C) |
| ❓Q0-7 눈길 닉네임 | Q0-7: 로그인 전·남기기 전에는 닉네임 없는 모습(뒷모습 A안) | 12-05(`web-client-scene.md` 1-3) |
| 4절 오류 표 429: "다시 받을 수 있는 시각"을 보인다 | 시각을 쓰지 않는다. `Retry-After` 길이로 문구를 고른다 | 12-05(`web-client-ui.md` 3-3) |
| ❓Q4-7 닉네임 화면 | 인증번호 다음 한 화면, 버튼 "이 이름으로 남기기"/"이 이름으로 시작하기"(12-06 동사), 실패 뒤 다시 묻지 않음 | 12-05(`web-client.md` 3-3) |
| ❓Q3-8 로그인 뒤 같은 질문에 답이 있음 | 두 답을 보여 주고 고르게 한다 | 12-05(`web-client.md` 3-3 5단계) |
| 1-A 오류 "네트워크 끊김: 토스트 + 다시 시도" | 처음 불러올 때 끊김은 한 화면(다시 시도 = 다시 불러오기), 링크 오류 화면과 나눈다 | 12-05. 마당을 본 뒤의 끊김은 flows가 정할 때까지 토스트(flow-01-entry.md 명세 빈 곳 6) |
| 0-4 공개 후 본문 "로그인한 사람에게, ❓Q7-12" | A: 함께한 사람과 시즌 주인만 | 12-05. 서버가 정한다. 웹은 응답대로 그린다 |
| system.md 9-6 종이 글쓰기 흐린 안내 미정 | "둔다"(12-05 221행) | 12-05(`web-client-ui.md` 3-1) |
| system.md 8-2 번호 `autocomplete=tel-national` | flow-01 "입력 칸 규칙" `autocomplete=tel` | flow-01(나중 문서) |
| system.md 8-2 인증번호 `type=text`, `enterkeyhint=done` | flow-01 "토큰과 부품"에는 두 속성이 없다 | 둘을 합친다(`web-client-parts.md` 3-2) |
| system.md 8-4 저절로 포커스: 종이 글쓰기, 인증번호 칸 | flow-01 356행: 글쓰기, 번호 칸, 인증번호 칸 | flow-01(나중 문서) |
| system.md 6절 시트를 열면 포커스는 제목 | proto-yard "질문 시트 두 높이": 닫기 버튼(`data-autofocus`) | proto-yard(나중 문서, 기준 화면) |
| flows 10절 분기표(1209행) 하루 20개를 넘김: "다시 만들 수 있는 시각"을 보인다 | 12-05: 시각을 쓰지 않는다(인증번호 429 결정) | 시각 없이 한 문장. 시즌 만들기 429는 `waitKind` 밖이다(인증 엔드포인트만 다룸). 문구는 content-writer |
| frontend.md 3절(38행) "번호는 … 서버가 준 가린 번호만" | 인증번호 화면 상황 문구 "010-****-5678로 보냈어요"(system.md 9-2, flow-01)는 클라이언트가 방금 입력한 값으로 만든다 | 화면 결정을 따른다. 본인 화면, 입력 직후라 서버 값이 없다. frontend.md 문장은 4절 표에서 고친다(D-4 범위) |

- 위 system.md와의 차이 넷(번호 `autocomplete`, 인증번호 속성, 저절로 포커스, 시트 포커스)은 designer가 system.md를 나중 문서에 맞출 거리다. 웹은 그동안 오른쪽 열을 따른다.

### 3-5. 계약과 화면 결정이 다른 곳 (웹은 계약을 기다린다)

로드맵 15–21은 `docs/21-sms-limit-note` 브랜치의 `roadmap.md`(main에 아직 없음), #76 15–17은 이슈 #76 댓글이다.

| 웹이 필요로 하는 것 | 지금 계약 | 맡는 곳 | 그때까지 웹 |
|---|---|---|---|
| 로그인 없이 마당 보기 + 뒷모습 사람 수(12-04 B안, 12-05 Q0-7) | 맞춤(#93: 로그인 없는 `GET /invites/{code}`의 `season.people_count`) | — | 로그인 전 눈길에 `people_count`만큼 뒷모습(얼굴 없음, 색 무작위)을 그린다(#116) |
| 공개 전 개수 없음(12-04 Q2-5) | 맞춤(#93에서 `answer_count` 뺌) | — | 1-1 검사는 그대로 둔다 |
| 사람 아이콘 부위 조합 저장·처음 받기·다른 얼굴(12-05 Q1-8) | 맞춤(#119: `POST /me/icon-candidates`, `POST /me/profile`, `GET /me/profile`) | — | 서버 후보를 그린다(D-7, #118) |
| 닉네임 규칙 보강·바꾸기, 겹칠 때 제안 칩(12-04, 12-05 5-2) | RFC 8266 규칙, 띄어쓰기 비교 안 함(flows C-30) | 로드맵 19, #76 | `409 nickname_taken` 문구와 제안 칩(꾸밈말 155개 무작위, 클라이언트가 만듦, 12-06 10차). 띄어쓰기 무시 비교는 #76 2b 뒤 |
| 문자 요청 제한 숫자(12-05) | 1시간 5번·하루 10번 | 로드맵 20(대표 승인) | 영향 없음. 429는 `Retry-After` 길이로 고른다(`web-client-ui.md` 3-3) |
| 색 테마, 19:00 기본, 공개일 바꾸기, 지난 시즌 전환(12-04, 12-05 Q6-7) | 색 테마 칸 없음(flows C-10), 수정 API 없음(C-42) | 로드맵 21, #76 16 | 남색만(`web-client-ui.md` 1-3). 시즌 만들기에서 시각 기본값 19:00을 화면이 채운다 |
| 질문 보태기(참여자), 공개 3일 전 마감, 30개(12-04 Q5-2) | 참여자 질문 보태기는 계약 없음. 시즌 주인이 두는 공개 전 질문은 1–30개, 각 200자까지(C-31, #296) | 로드맵 16, #76 17 | 화면을 만들지 않는다([12/25 넘김 1]) |
| 공개 후 남기기·나만 보기·시즌 닫기·공개일 질문(12-02·12-04·12-05) | 공개 후 남기기·고치기·지우기, 나만 보기(`PATCH` `is_private`), 연출 본 기록(`POST /invites/{code}/reveal-seen`)은 계약·서버 구현됨(#76 3덩어리, `question_closed`·`answer_locked` 없앰). 시즌 닫기·다시 열기는 #280, 새 시즌에 공개일 질문은 0–3개(C-31, #296) | 로드맵 15, #76, #296 | 만들기에선 공개일 질문의 더하기·고치기·빼기, 관리에선 저장한 질문마다 글 고치기. 읽기 시트는 해당 질문을 모두 보인다 |
| 공개 전 나만 보기·나만 보는 답 저장·다시 남기기, 새 답 반짝임(12-04, 12-06 Q3-11·12차 Q2-6) | 나만 보기는 계약 #76 3덩어리(`AnswerItem.is_private`, `PATCH /answers/{answer_id}` `{"body"?, "is_private"?}`). 새 답 반짝임 `summary.has_new_answers`는 아직 계약에 없음 | #76 | 웹은 나만 보기를 계약 이름으로 보낸다(#190, 생성 타입 `AnswerPatchWire`, `features/answer/hang.ts`). `has_new_answers`만 #168 임시 이름으로 `features/answer/pending-wire.ts` 한 곳에 남았다. 계약이 다르게 나오면 그 파일만 고친다 |

## 4. 승인되면 바꿀 문장

frontend.md 줄은 D-4 결정(대표 12-05)으로 적용했다. 2절 토큰 문장은 D-1 결정(12-05, W5)으로 적용했다. 나머지 줄은 주인이 고친다.

| 상태 | 파일 | 전 | 후 |
|---|---|---|---|
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 1절 구조 블록 | `ui/`, `api/`만 | `scene/   # 장면 엔진: 픽셀 그림, 자리 계산, 그리기, 이미지 굽기`, `platform/   # 플랫폼 어댑터: 웹/앱 차이(진동, 공유, 사진첩, 토큰, 딥링크)` 두 줄을 더한다 |
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 1절 | "오브제(트리, 케이크 등)는 `ui/`에서 …" | "오브제(트리, 케이크 등)는 `scene/`에서 …" |
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 1절 | (없음) | "의존 방향과 lint 규칙은 `docs/architecture/web-client.md` 2절을 따른다." |
| 적용(12-05, D-1 W5) | `docs/engineering/frontend.md` 2절 | "세션 토큰은 SvelteKit 서버(`hooks.server.ts`)가 httpOnly 쿠키에 두고, 서버 API에는 `Authorization: Bearer`로 보낸다. 브라우저 JS가 토큰을 읽지 않는다(`docs/product/requirements/auth.md`)." | "세션: 웹은 API가 주는 `HttpOnly`·`Secure`·`SameSite` 쿠키를 쓴다. 브라우저 JS는 세션 토큰을 읽지도 저장하지도 않는다. 웹 `fetch`는 `credentials: 'include'`다. 앱(Capacitor)은 `Authorization: Bearer`로 보낸다. 토큰은 Keychain/Keystore에 두고 `lib/platform`만 다룬다. 근거와 세부(CORS·CSRF·XSS 줄이기)는 ADR 0009, `docs/architecture/web-client-auth.md`. 서버의 쿠키 발급은 auth 계약 변경 뒤다(예정)." |
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 3절 | "버튼 크기 44px 이상" | "누르는 영역 48×48px 이상, 글자 13px 이상(13px은 메타·탭 라벨만), 대비 AA" |
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 4절 | (없음) | "원칙 검사(48px·13px·대비·본문 누출·JS에 토큰 없음)는 `web-client-rules.md` 1절." |
| 적용(12-05, planner 초안·PM 커밋 0a3e4fb) | `docs/product/requirements/auth.md` 37행 "세션 전달" 근거 칸 | "… 웹은 SvelteKit 서버가 토큰을 자기 httpOnly 쿠키에 둔다" | "… 웹은 API가 `HttpOnly`·`Secure`·`SameSite` 쿠키로 세션을 준다(JS가 못 읽음). 앱은 Bearer + Keychain/Keystore에 둔다(ADR 0009)" |
| 적용(PM, 12-05) | `docs/domain/glossary.md` "초대 링크" | "주소 형식은 웹이 정한다." | "주소는 `https://retrospect.dogu.im/i/XXXX-XXXX`다." |
| 적용(12-05, D-4) | `docs/engineering/frontend.md` 3절 | "개인정보(번호)는 입력 화면 밖에서 보여주지 않는다. 보여줄 때는 서버가 준 가린 번호만." | "… 보여줄 때는 서버가 준 가린 번호만. 예외: 인증번호 화면의 상황 문구는 방금 입력한 번호를 가려 보인다(`010-****-5678`)." |
| 적용(PM, c854645) | `docs/README.md` 문서 목록 표 | (없음) | `architecture/web-client.md`(+ `-auth`, `-ui`, `-scene`, `-parts`, `-rules`) 한 줄(내용: 웹 클라이언트 구조, 독자: 둘 다, 주인: frontend-dev). PM이 같은 PR에서 고침 |

## 5. 대표 결정이 필요한 것 (2026-12-05 대표 답 반영)

남은 결정: 없음(API 연결은 Cloudflare Worker로 결정 12-05, `docs/ops/domain.md`).

| # | 상태 | 질문 | 선택지 (장점 / 단점) | 추천과 이유 | 기한 |
|---|---|---|---|---|---|
| D-1 | 결정 12-05: W5 | 웹에서 로그인 토큰을 어디에 두나. frontend.md 2절·요구사항 auth 37행의 "httpOnly 쿠키, JS가 못 읽음"과 SPA가 부딪쳤다 | W1 `localStorage` / 30일 유지, 서버 변경 없음, XSS면 토큰이 털림. W2 `sessionStorage` / 탭 닫으면 끝, 카카오톡에서 열 때마다 문자 인증(비용). W4 Cloudflare 프록시 + httpOnly 쿠키 / JS가 못 읽음, 서버 기능 없음 결정을 되돌리고 요청마다 한 번 더 거침(비용 가능). W5 API가 같은 사이트 쿠키 발급 / JS가 못 읽음, 계약 auth 변경 + 도메인 정리 먼저 | 결정: W5. 웹은 API가 `HttpOnly`·`Secure`·`SameSite`(Lax 이상) 쿠키로 세션을 준다. JS는 토큰을 읽지 않는다. 앱은 Bearer + Keychain/Keystore(D-2). 서버는 둘 다 받는다. 근거(대표): RFC 10017(BCP 212, 2026-08)은 개인정보를 다루는 앱에 서버 쪽 쿠키 세션을 권한다. OWASP HTML5 Security Cheat Sheet는 세션 식별자를 `localStorage`에 두지 말라고 한다. 조건: 웹과 API가 같은 사이트(`retrospect.dogu.im` ↔ `api.retrospect.dogu.im`, D-3). frontend-dev의 처음 추천(W1)은 바뀌었다. 세부는 `web-client-auth.md` 1·2·5절, 서버 몫은 8절 | 코드 시작 전. 서버 쿠키 발급은 계약 auth 변경(`/feature`, 대표 승인) 뒤 |
| D-2 | 결정 12-05: A2 | 앱에서 토큰을 어디에 두나 | A1 Preferences / 공식, 암호화 아님. A2 Keychain/Keystore 커뮤니티 플러그인 / 암호화, 커뮤니티 유지·SPM 확인 필요. A3 웹뷰 `localStorage` / 코드 하나, 가장 약함 | A2. 토큰은 30일 동안 계정 전체 권한이다. 플랫폼 어댑터라 웹 코드는 바뀌지 않는다 | 앱 출시 전 |
| D-3 | 결정 12-05: 경로 `/i/XXXX-XXXX`. 도메인: 웹 `retrospect.dogu.im`, API `api.retrospect.dogu.im`(대표 12-05, 가진 도메인이라 등록비 없음. 12-21 #658에서 주소를 바꿈, API는 #665, 웹은 12-22 #668에서 retrospect.dogu.im) | 초대 링크 주소와 웹 도메인 | 경로: `/i/XXXX-XXXX` / 짧고 앱 링크 규칙이 하나. `/s/…`·`/invite/…` / 뜻이 보이나 길다. 쿼리(`/?code=`) / 유니버설 링크 경로 규칙이 어렵다. 도메인은 비용(등록비)이 든다 | `/i/XXXX-XXXX`. 퍼진 링크는 바꿀 수 없으므로 첫 초대 전에 고정한다. 도메인은 `retro.dogu.im`으로 결정(12-05, 대표가 가진 도메인). 12-21 #658에서 `retrospect.dogu.im`으로 바꿈(대표) | 경로: 코드 시작 전. 도메인: 첫 초대 링크를 내보내기 전(12/25 배포 전) |
| D-4 | 결정 12-05: 고친다(이번 커밋에서 적용) | frontend.md를 이 설계에 맞게 고쳐도 되나(4절 표: 48px·13px, `scene/`·`platform/`, 토큰 문장) | 고친다 / frontend.md가 이 설계와 같아진다. 그대로 둔다 / 에이전트가 44px·쿠키 규칙을 읽고 따른다 | 고친다. 디자인 기준(48px·13px)과 SPA 결정에 맞춘다 | 코드 시작 전 |
| D-5 | 결정 12-05: 서버에 둔다 | "첫 진입 안내 봄", "공개일 연출 봄" 기록을 어디에 두나(proto-yard.md "저장 위치는 frontend-dev·backend-dev가 정함") | 기기 저장 / 계약 변경 없음, 다른 기기에서는 연출을 다시 봄. 서버(계정별) / "사람마다 한 번"(12-04 Q6-3)을 정확히 지킴, 계약·데이터 모델 추가(#76) | 결정: "연출 봄"은 서버에 둔다(시즌 × 사람 "연출 본 시각"). 로그인한 사람이 공개 후 그 시즌 마당에 처음 들어와 연출이 시작될 때 웹이 기록 요청을 보낸다. 추천: 실패하면 다음 진입에 다시 연출한다. 결정: 로그인 전에는 연출을 보지 않는다(flows Q6-9 반영은 planner). 결정: "연출 다시 보기"를 둔다. 기록을 바꾸지 않고 몇 번이든 본다. 추천: 자리는 공개 후 마당 메뉴(자리·문구는 designer·content-writer). 추천: "첫 진입 안내 봄"은 기기 저장 그대로(로그인 전 사람이 본다). 계약은 #76에 더한다. 세부 `web-client.md` 3-5 | 공개일 연출 구현 전 |
| D-6 | 결정 12-05: 넣는다. 도구: 우리 API → GCP + 서버 이벤트(대표 12-05, Cloudflare Web Analytics에서 바꿈). 개정 12-22(대표 "응", #671): 방문 분석용 Cloudflare Web Analytics 비콘을 더한다. 수동 스니펫, `spa: false`. 개정 12-26(#787): 허용 목록 방식이다. 비콘은 로그인하지 않은 사람의 웹 첫 주소 화면(`/`)과 `/privacy`에서만 싣고 그 밖은 모두 막는다(새 라우트는 저절로 막힌다). 목록 밖 경로에 있었던 문서와 앞 주소(referrer)가 우리 출처의 목록 밖이면 싣지 않는다. 비콘 문서에서 목록 밖으로는 문서를 새로 연다(`web-client-auth.md` 6절, `docs/ops/analytics.md`) | 웹에 측정 스크립트(접속 분석)를 넣나, 무엇으로 재나 | 넣지 않는다 / XSS 표면·개인정보 최소, 사용 통계 없음. 넣는다 / 통계, CSP에 외부 출처를 열고 같은 페이지에서 남의 코드가 돈다 | 결정: 화면 보기·Web Vitals는 웹이 우리 API로 보내 GCP에 남긴다(오류 보고와 같은 길). 이유: 초대 링크는 능력 URL이고 W3C Capability URLs 권고는 그런 페이지에 제3자 스크립트를 두지 말라고 한다. Cloudflare는 경로를 보내고 가리는 설정이 없다(PM 확인 12-05). 행동 지표는 서버 이벤트(`web-client-auth.md` 6-1). 보호 규칙: ① 경로 틀만 보냄 ② `Referrer-Policy: same-origin` ③ CSP에 외부 출처 없음(예외 12-22: 비콘 파일 한 개와 보고 주소 하나) ④ 1-2 "측정 요청" 검사 | 코드 시작 전 |
| D-7 | 결정 12-06(대표): **서버가 뽑는다**(12-05 "클라이언트가 뽑는다"를 덮음). 기기 임시 저장(`iconDraft`) 유지(12-06 12차) | 사람 아이콘을 누가 뽑고 어디에 저장하나(#76, 로드맵 18) | 12-05 선택지(클라이언트가 뽑음 / 서버가 뽑음 / 계정 id로 계산)는 기록으로 남긴다. 아이콘이 서비스 전체에서 하나만이 되면서(12-06) 겹침을 서버만 알 수 있어 서버가 뽑는다 | 결정: 웹은 뽑지 않는다. 닉네임 짓기에 들어오면 `POST /me/icon-candidates`(후보 최대 8개)의 첫째를 보이고, "다른 얼굴"은 다음 후보, 8개를 다 보인 뒤에만 다시 요청한다. "이 이름으로 남기기"는 `POST /me/profile {nickname, icon}` 한 요청이다. 처음 짓기에 `PUT /me/nickname`을 쓰지 않는다(닉네임 없는 계정에는 `409 profile_required`). 결정(12-06 12차): 나갔다 다시 들어오면 받은 후보 묶음과 커서를 기기에 유지한다(`iconDraft`, 값 모양 `web-client-scene.md` 3-4). 적용 #118(`features/auth/faces.ts`, 정책은 `face-policy.ts`) | 적용됨(#118) |
| D-8 | 결정 12-05: 추천안 그대로 | 쓰던 글(로그인 전에 쓴 답 포함)을 기기에 어떻게 두나. flows ❓Q3-9(막음)가 열려 있다 | 기기에 둔다, 로그아웃·계정 삭제 때 지움, 30일 뒤 지움 / 로그인하러 다녀와도·탭을 닫아도 남는다(12-04 Q3-3), 공용 기기에 남은 글을 다음 사람이 볼 수 있다. 기기에 두되 로그인하지 않고 떠난 글은 탭을 닫으면 지움(`sessionStorage`) / 공용 기기 위험이 줄어든다, 새로고침은 버티지만 탭을 닫거나 카카오톡에서 다시 열면 글을 잃는다. 기간을 7일로 줄임 / 남는 기간이 짧다, 30일과 마찬가지로 근거가 없다 | 기기에 두고, 로그아웃·계정 삭제 때 모두 지우고, 30일 뒤 지운다. 로그인하지 않고 떠난 글도 남긴다. 이유: 12-04 Q3-3("로그인하러 다녀와도 남음")을 지키는 길이고, 글은 본인이 쓴 것이며 남의 본문은 저장하지 않는다. 30일은 세션 기간과 같게 맞춘 값이고 다른 근거는 없다 | 글쓰기 구현 전 |
| D-9 | 결정 12-05: 수집함, 도구 E1(GCP Cloud Logging·Error Reporting, 대표 "우선 GCP") | 오류를 모으나, 무엇으로 모으나. 처음 결정("나중에 붙인다", 12-05)을 대표가 취소했다 | E1 제3자 스크립트 없이 웹·앱이 걸러낸 오류 보고를 우리 API의 수집 엔드포인트로 보낸다. 서버는 구조화 로그로 Cloud Logging에 남기고 GCP Error Reporting이 묶는다(ADR 0004: Cloud Run). 서버 자체 오류도 같은 곳 / 제3자 코드 없음(D-1 W5·CSP와 맞음), 개인정보가 우리 인프라 밖으로 안 나감, CSP에 출처 추가 없음. 엔드포인트·거르기·소스맵 처리를 우리가 만든다. E2 Sentry(웹·Capacitor·FastAPI SDK, 소스맵 올리기) / 묶기·소스맵·알림이 이미 있다. 제3자 스크립트가 같은 페이지에서 돈다, CSP에 출처 추가, 보내기 전 걸러내기 필수, 무료 요금제 한도를 넘으면 유료 | 결정: 클라이언트와 서버 모두에서 모은다(12/25부터). 도구는 E1이다(대표 12-05, "우선"이라 나중에 다시 볼 수 있다). 이유: 제3자 코드가 없고 개인정보가 밖으로 나가지 않는다. 가정: 비용은 GCP 무료 사용량 안이다(확인 필요, 비용 설정이면 대표 승인). 가정: Error Reporting이 우리 구조화 로그를 묶는다(구현 때 GCP 문서로 확인). 어느 쪽이든 조건: `web-client-auth.md` 2-6 민감한 값 규칙(번호·인증번호·토큰·답 본문 걸러내기)과 1-2 "오류 보고" 검사. 범위(가정): 소스맵은 배포하지 않고 볼 때 바꾼다. 앱(Capacitor) 네이티브 충돌은 JS 오류 수집 밖이다. 웹 쪽 세부 `web-client-auth.md` 7절 | 도구: 12/25 배포 전 |

- 대표가 아니라 다른 주인이 정하는 것(참고): Cloudflare Pages/Workers 고르기(PM, `docs/ops/deploy.md`. 요청 수 과금이 생기는 쪽이나 W4 프록시를 고르면 비용 설정이라 대표 승인이 필요하다), 서버 CORS·CSRF·`Cache-Control`(backend-dev, `web-client-auth.md` 5절·8절), 카카오·Apple 로그인 계약(로드맵 9).

## 6. 용어집 제안 (PM이 정한다)

이 문서들은 아래 말을 용어집에 없이 썼다. 넣을지, 다른 이름으로 바꿀지 PM이 정한다.

| 말 | 뜻(제안) | 코드 이름 |
|---|---|---|
| 장면 엔진 | 픽셀 장면(마당, 공개일 연출, 단체 사진, 아지트 방)을 그리고 자리를 계산하는 웹 모듈 | `lib/scene` |
| 플랫폼 어댑터 | 웹과 스토어 앱이 다르게 하는 기기 기능(진동, 공유, 사진첩, 토큰 보관, 딥링크)을 한곳에 모은 웹 모듈 | `lib/platform` |
| 쓰던 글 | 남기기 전 기기에 저장된 답 글(12-04 Q3-3) | `Draft` |
| 색 테마 | 시즌 화면의 바탕·강조색 묶음(남색, 초록). 용어집 "테마"(주제 글)와 다르다(flows C-10). flows 18절의 후보 이름 "빛깔"과 함께 PM이 고른다 | `theme-night`, `theme-fir` |
| 사람 아이콘 | 계정마다 하나인 부위 조합 그림(12-05 Q1-8). 서비스 전체에서 하나만, 서버가 뽑는다(12-06). 뒷모습은 로그인 전·남기기 전 눈길에 그리는 무작위 그림이다 | `Icon`(계약, 웹 `IconWire`·장면 `PersonIcon`), `renderPerson`, `describePerson`, `renderBack`(`lib/scene/sprites/person/`), 그리기 `PersonIcon.svelte` |
| 공개일 연출 | 공개 후 사람마다 한 번 보는 불 켜기 장면(flows 0-2). flows 18절 제안에는 없다 | — |
| 단체 사진, 함께한 사람 | flows 18절 제안과 같다. "얼굴 장식"은 용어집 "마당" 정의 안에 이미 쓰인다(따로 행은 없다) | — |

## 7. 앱 심사 대비 (예정: 스토어 앱)

지침 번호와 글은 2026-12-05 https://developer.apple.com/app-store/review/guidelines/ 에서 다시 확인했다. 4.8·5.1.1(v) 해석은 `requirements/login-methods.md`(11-18 확인)를 따른다.

### 7-1. 4.2 최소 기능("repackaged website"를 넘어야 한다)

- 구조로 받는 것:
  1. 앱은 웹 묶음을 앱 안에 담는다(`web-client.md` 1-1, `server.url` 없음). 연결이 없어도 화면 틀은 뜬다.
  2. 앱에서만 되는 기능은 모두 플랫폼 어댑터 뒤에 있다: 공개일 연출의 진동(11-18), 푸시, 유니버설·앱 링크, 사진첩 저장, 공유 시트(overview.md 로드맵 3).
  3. 장면 엔진이 단체 사진·공유 이미지를 기기에서 그림으로 굽는다(`web-client-scene.md`). 앱은 그것을 사진첩에 바로 넣는다.
- 가정: 이 기능들로 4.2를 통과한다. 심사 결과는 알 수 없다.

### 7-2. 4.8 로그인 서비스

- 결정(11-18): 카카오 로그인을 넣으면 Apple 로그인도 함께 넣는다.
- 구조로 받는 것: `features/auth`가 로그인 수단을 목록으로 다룬다. 로그인 시트는 `platform.info`와 설정으로 받은 수단만 그린다. 수단을 더할 때 화면 흐름(`web-client.md` 3-3)은 바뀌지 않는다.
- 사실: 웹 카카오 로그인 계약은 승인됐다(12-09 #30, `contracts/auth.md` "카카오 로그인"). 웹은 #30에서 넣었다: 로그인 시트의 카카오 버튼(카카오 디자인 가이드 모양, `web-client.md` 3-3 "카카오 버튼 모양"), 돌아온 주소 `/auth/kakao`, 돌아갈 곳은 탭 저장소(`platform.tab`, `sessionStorage`). 스토어 앱의 카카오·Apple 로그인 계약은 아직 없다.

### 7-3. 5.1.1(v) 앱 안 계정 삭제

- 사실: 계약 `accounts-delete.md`(미리 보기 → 삭제 인증번호 → 삭제)가 main에 있다.
- 결정(12-04 Q12-3): 12/25 웹에는 "내 데이터 지우기" 화면을 넣지 않고 문의로 받는다. 스토어 앱 전에는 넣는다.
- 구조로 받는 것: 삭제 화면은 `features/account`의 `/more/delete` 한 곳이다. 같은 경로를 앱 안과 웹에서 연다. Google Play가 요구하는 "앱 밖 웹 링크"(login-methods.md)도 이 주소다.
- 부딪침(앱 전 예정): 삭제 확인은 문자 인증번호다(계약). Apple 로그인만 쓰는 계정은 번호가 없어 지금 계약으로는 지울 수 없다. Apple 로그인 계약 때 다시 본다.
