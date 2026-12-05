> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 원칙 검사, 부딪침, 대표 결정

- 이슈 #35, 2026-12-05 frontend-dev. 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".

## 1. 원칙을 코드와 테스트로

- 이 절의 검사는 frontend-dev가 만든다. 인수 테스트(`web/tests/acceptance/`)는 test-designer가 따로 쓴다(frontend.md 4절).
- CI가 PR마다 돈다: `svelte-check`(타입), `eslint`, `vitest`, `playwright`.
- Playwright 프로젝트: Chromium·WebKit, 폭 360×740과 390×844, 색 테마 남색·초록. 화면은 모의 API로 상태마다 연다(화면 목록은 flow-01-entry.md 정지 화면 번호를 따른다).
- 가정: Playwright WebKit은 iOS Safari의 키보드 동작을 흉내 내지 못한다. 키보드는 2절의 실제 기기 확인으로 본다.

### 1-1. 공개 전 남의 답 본문이 클라이언트 상태에 들어오지 않는다

서버가 주지 않는 것이 먼저다(AGENTS.md). 클라이언트 검사는 "들어와도 그리거나 남기지 않는다"를 더한다.

| 무엇 | 어떻게 | 도구 |
|---|---|---|
| 타입 | `lib/api/answers.ts`의 `toAnswerView(item)`만 `AnswerItem`을 화면 모델로 바꾼다. 결과는 `MyAnswer { isMine: true; body: string }` / `SealedAnswer { isMine: false; body: null }` / `OpenAnswer { isMine: false; body: string }` 셋 중 하나다. 남의 본문을 그리는 부품은 `OpenAnswer`만 받는다. `OpenAnswer`는 응답 `body`가 `null`이 아닐 때만 만들어진다 | `svelte-check`, Vitest `expectTypeOf` |
| 생성 타입 직접 쓰기 금지 | `lib/api/schema.d.ts`의 `AnswerItem`을 `lib/api` 밖에서 import하지 않는다 | eslint `no-restricted-imports` |
| 장면 엔진 | `SceneInput`에 본문 칸이 없다(`web-client-scene.md` 1-3) | `svelte-check` |
| 개수 | `lib/api` 변환이 `answer_count`(InviteSeason, SeasonDetail, SeasonSummary)를 화면 모델에 넣지 않는다. 결정 12-04 Q2-5: 공개 전 개수를 화면과 API에서 뺀다. 계약에서 빠지기(#76) 전까지 클라이언트가 버린다 | Vitest: 변환 결과에 `count`가 든 키가 없다 |
| 기기 저장 | 저장 어댑터는 `Token`, `Draft`, `SeenFlag` 타입만 받는다. `localStorage` 등은 `lib/platform` 밖에서 금지 | `svelte-check`, eslint(`web-client.md` 2-3) |
| 실제 흐름 | 시험 서버에 공개 전 시즌을 만들고 다른 계정의 답 본문에 표식 글(예: `LEAK-<무작위>`)을 넣는다. 내 계정으로 마당·질문 시트·글쓰기를 돈다. ① 받은 모든 응답 본문 ② `localStorage`·`sessionStorage`·IndexedDB·Cache Storage ③ 화면 글 ④ 콘솔 메시지 어디에도 표식이 없다 | Playwright + 진짜 서버(`docs/engineering/testing.md` "진짜 DB") |
| 내 답만 | 공개 전 답 목록 응답에 남의 행이 있어도(#76 전) 화면 모델에는 `is_mine: true` 행만 남는다. 남의 행 수가 화면 어디에도 나오지 않는다 | Vitest(모의 응답) |
| HTTP 캐시 | `lib/api`의 모든 `fetch`가 `cache: 'no-store'`다. 진짜 서버의 인증이 필요한 응답에 `Cache-Control: no-store`가 있다(서버 이슈 뒤) | Vitest(가짜 `fetch`), Playwright 응답 헤더 검사 |
| 공개 뒤 | 같은 시즌을 공개 뒤로 돌린 뒤 ②에 표식이 없다(공개 뒤 본문도 기기에 남기지 않는다, `web-client.md` 3-1) | Playwright |

### 1-2. 인증은 Bearer, 쿠키에 기대지 않는다

| 무엇 | 어떻게 | 도구 |
|---|---|---|
| 요청 | `lib/api` 클라이언트가 `credentials: 'omit'`과 `Authorization: Bearer`를 붙인다 | Vitest(가짜 `fetch`) |
| 쿠키 없음 | 로그인 흐름 뒤 `document.cookie === ''`이고 브라우저 쿠키 저장소가 비어 있다 | Playwright `context.cookies()` |
| 민감한 값이 새지 않음 | 시험 번호(`010-0000-xxxx` 표식), 받은 인증번호, 세션 토큰, 내 답 본문 표식이 로그인·걸기 흐름 동안 콘솔, URL(쿼리·해시 포함), 오류 화면 글, 오류 보고(D-9로 도구를 쓰면 보내는 내용)에 없다. 기기 저장소에는 `Draft.body`의 내 본문만 있다(`web-client.md` 4-2). `Token` 저장값에 `phone` 키가 없다 | Playwright, Vitest |
| 401 | `401`을 받으면 토큰이 지워지고 쓰던 글은 남는다 | Vitest |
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
| 움직임 줄이기 | `reducedMotion: 'reduce'`로 열면 `document.getAnimations()`가 비어 있고, 공개일 연출이 마지막 장면으로 바로 간다 | Playwright |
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
| 3탭 | 로그인한 사람이 초대 링크에서 트리 → 질문 줄 → 걸기 3번 누름으로 답을 건다 | Playwright(인수 테스트와 겹치면 인수 테스트를 따른다) |

## 2. 실제 기기 확인 (자동 검사 밖)

1. 아이폰 Safari 1대: 번호·인증번호·닉네임 화면에서 주 버튼이 키보드 바로 위에 있다. 종이 글쓰기의 아래 줄이 키보드 위에 있다.
2. Android Chrome 1대: 같은 화면.
3. 카카오톡 안 브라우저(아이폰·Android): 초대 링크가 마당으로 열린다. 로그인 뒤 다시 열어도 로그인이 남아 있다.
4. 공개일 연출: 중간급 Android에서 끊김(초당 30프레임 아래)이 있는지 본다(`web-client-scene.md` 1-2 다시 볼 조건).

## 3. 기준 문서끼리 부딪침

### 3-1. 세션 토큰 쿠키 규칙 ↔ adapter-static SPA

- `web-client.md` 4-1에 원문과 선택지가 있다. 대표 결정 D-1.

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
| ❓Q0-5 로그인 전 첫 주소·아래 탭 | Q0-5: 로그인 안 한 사람의 첫 주소는 "코드로 들어가기" 칸 + "새 시즌 만들기"만 | 12-05(`web-client.md` 1-2 `/`) |
| ❓Q0-7 눈길 닉네임 | Q0-7: 로그인 전·걸기 전에는 닉네임 없는 모습(뒷모습 A안) | 12-05(`web-client-scene.md` 1-3) |
| 4절 오류 표 429: "다시 받을 수 있는 시각"을 보인다 | 시각을 쓰지 않는다. `Retry-After` 길이로 문구를 고른다 | 12-05(`web-client-ui.md` 3-3) |
| ❓Q4-7 닉네임 화면 | 인증번호 다음 한 화면, 버튼 "이 이름으로 걸기"/"이 이름으로 시작하기", 실패 뒤 다시 묻지 않음 | 12-05(`web-client.md` 3-3) |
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
| 로그인 없이 마당 보기 + 뒷모습 사람 수(12-04 B안, 12-05 Q0-7) | 시즌 요약은 로그인이 필요하다(flows C-35) | 로드맵 15, #76 | 로그인 전 눈길을 비워 그린다(추천) |
| 공개 전 개수 없음(12-04 Q2-5) | `answer_count`가 있다(flows C-2) | 로드맵 15, #76 | 1-1대로 버린다 |
| 사람 아이콘 부위 조합 저장·처음 받기·다른 얼굴(12-05 Q1-8) | 없음 | 로드맵 18, #76 15 | `web-client-scene.md` 3절 모양으로 만들고 서버 저장 없이 시안처럼 그린다. 누가 뽑나는 D-7 |
| 닉네임 규칙 보강·바꾸기, 겹칠 때 제안 칩(12-04, 12-05 5-2) | RFC 8266 규칙, 띄어쓰기 비교 안 함(flows C-30) | 로드맵 19, #76 | `409 nickname_taken` 문구만. 제안 칩 자리는 비워 둔다 |
| 문자 요청 제한 숫자(12-05) | 1시간 5번·하루 10번 | 로드맵 20(대표 승인) | 영향 없음. 429는 `Retry-After` 길이로 고른다(`web-client-ui.md` 3-3) |
| 색 테마, 19:00 기본, 공개일 바꾸기, 지난 시즌 전환(12-04, 12-05 Q6-7) | 색 테마 칸 없음(flows C-10), 수정 API 없음(C-42) | 로드맵 21, #76 16 | 남색만(`web-client-ui.md` 1-3). 시즌 만들기에서 시각 기본값 19:00을 화면이 채운다 |
| 질문 보태기(참여자), 공개 3일 전 마감, 30개(12-04 Q5-2) | 없음, 질문 1–10개(flows C-31) | 로드맵 16, #76 17 | 화면을 만들지 않는다([12/25 넘김 1]) |
| 공개 후 걸기·나만 보기·시즌 닫기·공개일 질문(12-02·12-04·12-05) | `question_closed`, `answer_locked`(flows C-32·C-36·C-42) | 로드맵 15, #76 | 계약 뒤에 만든다 |

## 4. 승인되면 바꿀 문장

이번 작업은 아래 파일을 고치지 않는다. 대표가 D-1·D-4를 정하면 PM(공용)·주인이 고친다.

| 파일 | 전 | 후 |
|---|---|---|
| `docs/engineering/frontend.md` 1절 구조 블록 | `ui/`, `api/`만 | `scene/   # 장면 엔진: 픽셀 그림, 자리 계산, 그리기, 이미지 굽기`, `platform/   # 플랫폼 어댑터: 웹/앱 차이(진동, 공유, 사진첩, 토큰, 딥링크)` 두 줄을 더한다 |
| `docs/engineering/frontend.md` 1절 | "오브제(트리, 케이크 등)는 `ui/`에서 …" | "오브제(트리, 케이크 등)는 `scene/`에서 …" |
| `docs/engineering/frontend.md` 1절 | (없음) | "의존 방향과 lint 규칙은 `docs/architecture/web-client.md` 2절을 따른다." |
| `docs/engineering/frontend.md` 2절 | "세션 토큰은 SvelteKit 서버(`hooks.server.ts`)가 httpOnly 쿠키에 두고, 서버 API에는 `Authorization: Bearer`로 보낸다. 브라우저 JS가 토큰을 읽지 않는다(`docs/product/requirements/auth.md`)." | (D-1이 W1이면) "세션 토큰은 `lib/platform/token`만 읽고 쓴다. 웹은 `localStorage`, 앱은 Keychain/Keystore에 둔다. 서버 API에는 `Authorization: Bearer`로 보내고 쿠키를 쓰지 않는다. XSS 줄이기는 `web-client.md` 4-2를 따른다." |
| `docs/engineering/frontend.md` 3절 | "버튼 크기 44px 이상" | "누르는 영역 48×48px 이상, 글자 13px 이상(13px은 메타·탭 라벨만), 대비 AA" |
| `docs/engineering/frontend.md` 4절 | (없음) | "원칙 검사(48px·13px·대비·본문 누출·쿠키 없음)는 `web-client-rules.md` 1절." |
| `docs/product/requirements/auth.md` 37행 "세션 전달" 근거 칸 | "… 웹은 SvelteKit 서버가 토큰을 자기 httpOnly 쿠키에 둔다" | (D-1이 W1이면) "… 웹은 브라우저 저장소(`localStorage`), 앱은 Keychain/Keystore에 둔다(ADR 0009)" |
| `docs/domain/glossary.md` "초대 링크" | "주소 형식은 웹이 정한다." | (D-3 뒤) "주소는 `https://<웹 도메인>/i/XXXX-XXXX`다." |
| `docs/engineering/frontend.md` 3절 | "개인정보(번호)는 입력 화면 밖에서 보여주지 않는다. 보여줄 때는 서버가 준 가린 번호만." | "… 보여줄 때는 서버가 준 가린 번호만. 예외: 인증번호 화면의 상황 문구는 방금 입력한 번호를 가려 보인다(`010-****-5678`)." |
| `docs/README.md` 문서 목록 표 | (없음) | `architecture/web-client.md`, `web-client-ui.md`, `web-client-scene.md`, `web-client-parts.md`, `web-client-rules.md` 다섯 줄(내용: 웹 클라이언트 구조, 독자: 둘 다, 주인: frontend-dev). PM이 같은 PR에서 고칠 예정 |

## 5. 대표 결정이 필요한 것

| # | 질문 | 선택지 (장점 / 단점) | 추천과 이유 | 기한 |
|---|---|---|---|---|
| D-1 | 웹에서 로그인 토큰을 어디에 두나. frontend.md 2절·요구사항 auth 37행의 "httpOnly 쿠키, JS가 못 읽음"을 바꾸는 보안 규칙 변경이다 | W1 `localStorage` / 30일 유지, 서버 변경 없음, XSS면 토큰이 털릴 수 있음. W2 `sessionStorage` / 탭 닫으면 끝, 카카오톡에서 열 때마다 문자 인증(비용). W4 Cloudflare 프록시 + httpOnly 쿠키 / JS가 못 읽음, 서버 기능 없음 결정을 되돌리고 요청마다 한 번 더 거침(비용 가능). W5 API가 같은 사이트 쿠키 발급 / JS가 못 읽음, 계약 auth 변경 + 도메인 정리 먼저 | W1 + CSP·`{@html}` 금지·제3자 스크립트 없음. 서버 기능 없음과 30일 로그인을 함께 지키는 길이 이것뿐이다. 도메인이 같은 사이트로 정해지면 W5를 다시 본다 | 코드 시작 전 |
| D-2 | 앱에서 토큰을 어디에 두나 | A1 Preferences / 공식, 암호화 아님. A2 Keychain/Keystore 커뮤니티 플러그인 / 암호화, 커뮤니티 유지·SPM 확인 필요. A3 웹뷰 `localStorage` / 코드 하나, 가장 약함 | A2. 토큰은 30일 동안 계정 전체 권한이다. 플랫폼 어댑터라 웹 코드는 바뀌지 않는다 | 앱 출시 전 |
| D-3 | 초대 링크 주소와 웹 도메인 | 경로: `/i/XXXX-XXXX` / 짧고 앱 링크 규칙이 하나. `/s/…`·`/invite/…` / 뜻이 보이나 길다. 쿼리(`/?code=`) / 유니버설 링크 경로 규칙이 어렵다. 도메인은 비용(등록비)이 든다 | `/i/XXXX-XXXX`. 퍼진 링크는 바꿀 수 없으므로 첫 초대 전에 고정한다. 도메인 이름·비용은 대표가 고른다 | 경로: 코드 시작 전. 도메인: 첫 초대 링크를 내보내기 전(12/25 배포 전) |
| D-4 | frontend.md를 이 설계에 맞게 고쳐도 되나(4절 표: 48px·13px, `scene/`·`platform/`, 토큰 문장) | 고친다 / frontend.md가 이 설계와 같아진다. 그대로 둔다 / 에이전트가 44px·쿠키 규칙을 읽고 따른다 | 고친다. 디자인 기준(48px·13px)과 SPA 결정에 맞춘다 | 코드 시작 전 |
| D-5 | "첫 진입 안내 봄", "공개일 연출 봄" 기록을 어디에 두나(proto-yard.md "저장 위치는 frontend-dev·backend-dev가 정함") | 기기 저장 / 계약 변경 없음, 다른 기기에서는 연출을 다시 봄. 서버(계정별) / "사람마다 한 번"(12-04 Q6-3)을 정확히 지킴, 계약·데이터 모델 추가(#76) | 12/25는 기기 저장. 연출을 두 번 보는 것은 해가 작고, 계약 정리(#76)가 이미 크다. 사람이 여러 기기를 쓰는 일이 늘면 서버로 옮긴다 | 공개일 연출 구현 전(코드 시작 전 권장) |
| D-6 | 웹에 제3자 스크립트(접속 분석 등)를 넣나 | 넣지 않는다 / XSS 표면·개인정보 최소, 사용 통계 없음. 넣는다 / 통계, CSP에 외부 출처를 열고 토큰과 같은 페이지에서 남의 코드가 돈다(D-1 W1의 위험이 커짐) | 넣지 않는다. 필요하면 서버 로그로 센다. 넣고 싶어지면 그때 D-1을 다시 본다 | 코드 시작 전 |
| D-7 | 사람 아이콘을 누가 뽑고 어디에 저장하나(#76 15항목, 로드맵 18) | 클라이언트가 뽑아 닉네임과 함께 보냄, 서버는 범위 검사 후 저장 / "다른 얼굴"이 즉시·오프라인으로 되고 요청이 하나, API로 아무 조합이나 고를 수 있다(꾸미기가 어차피 허용할 일). 서버가 뽑음 / 서버가 값을 정한다, "다른 얼굴"마다 요청이 하나씩 늘고 닉네임 저장 전 아이콘을 따로 받아야 한다. 저장 없이 계정 id로 계산 / 저장이 없다, "다른 얼굴"과 꾸미기를 할 수 없다 | 클라이언트가 뽑는다. 문자열 `"판.부위…"`(`web-client-scene.md` 3-1)로 `PUT /me/nickname`과 같은 요청이나 `PUT /me/icon`에 보낸다. 서버와 웹이 같은 판별 범위를 계약에 둔다. 다시 뽑기가 많은 화면이라 요청을 줄인다 | 코드 시작 전(#76 15항목 계약 전) |
| D-8 | 쓰던 글(로그인 전에 쓴 답 포함)을 기기에 어떻게 두나. flows ❓Q3-9(막음)가 열려 있다 | 기기에 둔다, 로그아웃·계정 삭제 때 지움, 30일 뒤 지움 / 로그인하러 다녀와도·탭을 닫아도 남는다(12-04 Q3-3), 공용 기기에 남은 글을 다음 사람이 볼 수 있다. 기기에 두되 로그인하지 않고 떠난 글은 탭을 닫으면 지움(`sessionStorage`) / 공용 기기 위험이 줄어든다, 새로고침은 버티지만 탭을 닫거나 카카오톡에서 다시 열면 글을 잃는다. 기간을 7일로 줄임 / 남는 기간이 짧다, 30일과 마찬가지로 근거가 없다 | 기기에 두고, 로그아웃·계정 삭제 때 모두 지우고, 30일 뒤 지운다. 로그인하지 않고 떠난 글도 남긴다. 이유: 12-04 Q3-3("로그인하러 다녀와도 남음")을 지키는 길이고, 글은 본인이 쓴 것이며 남의 본문은 저장하지 않는다. 30일은 세션 기간과 같게 맞춘 값이고 다른 근거는 없다 | 글쓰기 구현 전 |
| D-9 | 웹 오류 보고·로그 수집 도구(Sentry 등)를 쓰나. D-6과 같은 원칙(제3자 코드)이지만 따로 정한다 | 쓰지 않는다 / 제3자 코드·비용·개인정보 위험 없음, 사용자 기기에서 난 오류를 모른다. 쓴다 / 오류를 빨리 안다, 제3자 코드가 토큰과 같은 페이지에서 돌고 유료 요금제가 될 수 있다(비용 설정 = 대표 승인), 보내는 내용에서 번호·인증번호·토큰·답 본문을 걸러야 한다(`web-client.md` 4-2) | 12/25는 쓰지 않는다. 오류는 서버 로그와 사용자 문의로 받는다. 쓰게 되면 조건: 4-2 민감한 값 규칙대로 보내기 전에 걸러내고(요청 본문·URL 쿼리·로컬 저장소·화면 글 수집 끔), CSP에 그 출처만 열고, 1-2 검사에 그 도구로 보내는 내용을 더한다 | 코드 시작 전 |

- 대표가 아니라 다른 주인이 정하는 것(참고): Cloudflare Pages/Workers 고르기(PM, `docs/ops/deploy.md`. 요청 수 과금이 생기는 쪽이나 W4 프록시를 고르면 비용 설정이라 대표 승인이 필요하다), 서버 CORS·`Cache-Control`(backend-dev, `web-client.md` 4-5), 카카오·Apple 로그인 계약(로드맵 9).

## 6. 용어집 제안 (PM이 정한다)

이 문서들은 아래 말을 용어집에 없이 썼다. 넣을지, 다른 이름으로 바꿀지 PM이 정한다.

| 말 | 뜻(제안) | 코드 이름 |
|---|---|---|
| 장면 엔진 | 픽셀 장면(마당, 공개일 연출, 단체 사진, 아지트 방)을 그리고 자리를 계산하는 웹 모듈 | `lib/scene` |
| 플랫폼 어댑터 | 웹과 스토어 앱이 다르게 하는 기기 기능(진동, 공유, 사진첩, 토큰 보관, 딥링크)을 한곳에 모은 웹 모듈 | `lib/platform` |
| 쓰던 글 | 걸기 전 기기에 저장된 답 글(12-04 Q3-3) | `Draft` |
| 색 테마 | 시즌 화면의 바탕·강조색 묶음(남색, 초록). 용어집 "테마"(주제 글)와 다르다(flows C-10). flows 18절의 후보 이름 "빛깔"과 함께 PM이 고른다 | `theme-night`, `theme-fir` |
| 사람 아이콘 | 계정마다 하나인 부위 조합 그림(12-05 Q1-8). 뒷모습은 로그인 전·걸기 전 눈길에 그리는 무작위 그림이다 | `IconSpec`, `renderBack` |
| 공개일 연출 | 공개 후 사람마다 한 번 보는 불 켜기 장면(flows 0-2). flows 18절 제안에는 없다 | — |
| 단체 사진, 함께한 사람 | flows 18절 제안과 같다. "얼굴 장식"은 용어집 "마당" 정의 안에 이미 쓰인다(따로 행은 없다) | — |
