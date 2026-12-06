> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #89), 2026-12-05. 고침: test-designer(이슈 #118), 2026-12-06 — 처음 닉네임 짓기를 `POST /me/profile`(닉네임 + 사람 아이콘)으로, 얼굴·"다른 얼굴" 시나리오, 화면 말 "남기기"(12-06 3차). 상태: #118 구현 전(아래 "자체 검증 #118").

# 인수 테스트: 흐름 01 — 초대 링크로 들어와 답 쓰고 로그인해서 남기기

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows.md` 0절·1-A·1-B·2·3·4절·4-B, `design/current/flow-01-entry.md`("문구" 표 12-06 8·9차, "사람 아이콘"), `design/current/person-icon-parts.md` 4절, `docs/product/requirements/person-icon-nickname.md` A절, `proto-yard.md`, 계약 `contracts/auth.md`·`seasons.md`·`answers.md`(#76 2a "사람 아이콘", `/me/profile`, `/me/icon-candidates`), `docs/architecture/web-client.md` 1-2, `web-client-auth.md`(W5 쿠키), `web-client-parts.md` 2-2–2-6, `web-client-ui.md` 3·5절, `web-client-rules.md` 1-1–1-4, `features.json` `web-flow-01-entry`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npm run test:e2e -- tests/acceptance/flow-01` | 이 폴더 전부. Playwright, 데모 경로를 켠 빌드(`build-demo/`)를 `preview`로 띄운다 |
| `npm run test:e2e -- tests/acceptance/flow-01 --project chromium-390` | 한 프로젝트만 |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=<chrome 경로>`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- `playwright.config.ts`의 `testMatch`(`acceptance/**/*.e2e.ts`)가 이 폴더를 이미 줍는다. 설정 파일은 고치지 않았다.
- CI(제안, 구현이 붙인다): `web-e2e` 작업의 `playwright test --list` 검사에 이 폴더 파일(`entry`, `write`, `login-hang`, `login-errors`, `profile`, `profile-keep`, `privacy`, `principles`)을 더한다. 빠지면 조용히 건너뛰게 된다.
- Vitest(순수 함수) 테스트는 두지 않았다. 이유: 흐름의 분기(첫 진입 안내, 로그인 뒤 다음 단계)는 명세가 ❓를 남긴 곳(Q0-8, Q3-8)과 겹치고, 남은 분기는 얇아서 함수 이름을 정하면 내부 구조를 강요하게 된다. 429 고르기(`waitKind`), 쓰던 글 저장(`createDraftStore`), 마스크는 부품 인수 테스트(`../ui/`)가 이미 본다.
- 실패할 때 시간이 걸린다: 화면이 없으면 테스트마다 기다림 한도까지 기다린다(chromium-390 한 프로젝트 88개, 약 14분). 통과할 때는 빠르다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `page.route`로 API 주소의 모든 요청을 받아 계약 모양으로 답한다. MSW에 기대지 않는다(운영과 같은 빌드에서 돈다).
- 가짜 API는 CORS 응답 헤더(`Access-Control-Allow-Origin`은 요청 출처, `Allow-Credentials: true`, `Expose-Headers: Retry-After`)와 사전 요청(OPTIONS)을 준다. 서버 몫 7(`web-client-auth.md` 8절)과 같다.
- 처음 닉네임 짓기(#118): 가짜 API는 `GET /me/profile`, `POST /me/icon-candidates`(8개 묶음, 묶음 n번은 `candidateBatch(n)` 또는 `candidateBatches[n]`), `POST /me/profile`(계약의 검사 순서: `invalid_body` → `invalid_nickname` → `invalid_icon` → 이미 닉네임이 있으면 같은 값 `200`·다르면 `profile_exists` → `nickname_taken`(`takenNicknames`) → `icon_taken`(`takenIconKeys`) → `201`)를 흉내 낸다. 닉네임 없는 계정의 `PUT /me/nickname`은 `409 profile_required`다. 그래서 옛 방식(`PUT`으로 처음 짓기)은 이 테스트에서 끝까지 가지 못한다. `AnswerItem.author_icon`, `participants[].icon`도 계약대로 준다.
- 얼굴은 화면 낭독 이름으로 가린다: 시험 아이콘 `testIcon(n)`(n < 128)은 "머리색 머리 모양 머리"와 "옷 색 옷"의 짝이 n마다 다르다(머리 모양은 짧은·긴만, 모자·장신구 없음). `faceOf(page, icon)`은 이름에 그 두 말이 순서대로 든 `role="img"`다. 이름 전체 문장(앞머리 "내 사람 아이콘:" 등)은 단정하지 않는다.
- 웹 세션(#80, auth 계약 "웹 세션"): 요청 헤더 `X-Client`가 정확히 `web`이면 웹 요청이다. 웹 요청인 로그인 성공 응답은 본문에 `token` 키가 없고 `Set-Cookie: __Host-session=…; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`을 준다. 웹 요청이 아니면 본문에 `token`을 주고 쿠키도 로그인 상태도 주지 않는다(쿠키가 없으니 브라우저 세션이 생기지 않는다). 로그아웃 `204`는 쿠키 지우기를 준다. 로그인 상태에서 `Authorization` 없는 상태 바꾸는 요청(`POST`·`PUT`·`PATCH`·`DELETE`, `/auth/otp/*` 빼고)에 `X-Client: web`이나 `Origin`이 없으면 `403 forbidden`(CSRF)이다. 테스트 출처(`http://localhost`)와 API(`api.retro.dogu.im`)는 다른 사이트라 브라우저가 쿠키를 싣지 않는다. 그래서 가짜 API는 쿠키가 아니라 "웹 요청 확인 성공 뒤"라는 상태로 로그인을 판단한다. `login-hang.e2e.ts` `session_api_requests_carry_x_client_web_and_login_works_without_a_body_token`이 흐름의 세션 API 요청마다 `X-Client: web`이 있고 `Authorization`이 없는지 본다(오류·측정 보고 `POST /client-reports`는 뺀다).
- 페이지보다 먼저 `fetch`를 감싸(`addInitScript`) 요청마다 `credentials`와 `cache`를 적는다(`web-client-auth.md` 4절 표).
- 시간대 `Asia/Seoul`, 언어 `ko-KR`. 시즌의 `reveal_at`은 지금부터 2일 넘게 남은 다음 12월 25일 0시(서울)다.
- 남은 시간(180초)·다시 받기(60초)는 `page.clock`으로 앞당긴다.
- 문구: content-writer가 정하지 않은("미정") 문구는 글자로 비교하지 않는다. 오류는 "글이 있는 `role=alert`"로 본다. 정해진 문구와 proto 문구만 글자로 본다(아래 표). 429·끊김 문구는 `src/lib/ui/messages.ts`의 `waitMessages`·`commonMessages`(`web-client-ui.md` 3-2·3-3이 정한 이름)를 import해서 비교한다. 문구가 바뀌어도 테스트를 고치지 않는다.

## 구현이 맞춰야 할 공개 이름

셀렉터는 역할·접근 가능한 이름·명세의 입력 속성만 쓴다. `data-testid`는 쓰지 않는다. "정함"은 명세에 없어 test-designer가 정한 것이다.

### 경로와 API 주소

| 이름 | 값 | 출처 |
|---|---|---|
| 첫 주소 | `/`: 로그인 전에는 "초대 코드" 칸 + "들어가기" + "새 시즌 만들기" | web-client.md 1-2, flow-01 7-1, 12-05 Q0-5 |
| 초대 링크 | `/i/{code}`. 코드를 `normalize_invite_code`와 같은 규칙으로 고쳐 주소를 `/i/XXXX-XXXX`로 바꾼다(`replaceState`) | web-client.md 1-2 |
| 모르는 경로 | "링크를 열 수 없음" 화면(초대 코드 404와 같은 화면) | web-client.md 1-2 |
| 종이 글쓰기 | 테스트는 주소로 열지 않는다. 늘 트리 → 질문 줄로 연다 | — |
| API 주소 | 빌드 환경변수 `VITE_API_BASE_URL`, 없으면 `https://api.retro.dogu.im`(지금 `src/lib/api/config.ts`와 같다). 테스트는 같은 규칙으로 가로챌 출처를 정한다(`fake-api.ts` `API_ORIGIN`). Playwright 빌드에는 이 변수가 없으므로 운영 주소를 가로챈다 | 정함(web-client-auth.md D-3 주소) |

### 화면 요소

| 화면 | 요소 | 셀렉터 | 출처 |
|---|---|---|---|
| 마당 | 트리 | 버튼 "트리: 질문 보기" | scene README, proto-yard |
| 마당 | 공개일 칩 | 글 "12월 25일 공개 예정" | flows 2, proto-yard(12-02) |
| 마당 | 내 사람 | 버튼 이름 `닉네임 (나)`(공백 하나는 있어도 없어도 된다) | web-client-scene.md 4-4 |
| 마당 | 초대 말풍선 | 글이 있는 `role="status"`. 누를 때까지 떠 있다 | 정함: 첫 진입 안내와 같은 자리·모양(flow-01 2-1)이라 같은 역할 |
| 마당 | 첫 진입 안내 | `role="status"`, 글 "트리를 누르면 / 질문에 답할 수 있어요"(줄바꿈 허용) | proto-yard |
| 마당 | 토스트 | `role="status"`, "남겼어요", "한 줄만 적어도 남길 수 있어요" | flow-01-entry "문구" 44·45(12-06 8차, 동사 3차) |
| 질문 시트 | 시트 | `role="dialog"` 이름 "질문에 답하기" | parts README(`Sheet` `title`) |
| 질문 시트 | 칸 | `role="tab"` "질문"(`aria-selected="true"`로 시작), "함께한 사람" | proto-yard |
| 질문 시트 | 첫 줄 | 글 "하나만 남겨도 괜찮아요." | flow-01-entry "문구"(12-06 3차) |
| 질문 시트 | 질문 줄 | 버튼 이름 `{질문 전체}, 쓰기` / `{질문 전체}, 내 답 고치기`(정확히) | proto-yard |
| 종이 글쓰기 | 입력칸 | `textarea` 하나, 열리면 포커스, `placeholder` 속성 없음 | flows 3, system.md 9-3 |
| 종이 글쓰기 | 머리 | 버튼 "쓰지 않고 닫기", 버튼 "남기기"(정확히) | proto-yard, 12-06 3차 동사 |
| 종이 글쓰기 | 남기기 실패 띠 | 글 "남기지 못했어요. 다시 남겨 주세요." | flow-01 6-2·"문구"(12-05, 동사 12-06 3차), parts 2-4 7' |
| 로그인 시트 | 주 버튼 / 닫기 | 버튼 "휴대폰 번호로 로그인" / 버튼 "닫기"(정확히) | flow-01 4-1, parts README(`Sheet` 닫기) |
| 번호 입력 | 칸 | 라벨 "휴대폰 번호", `type="tel"`, `autocomplete="tel"`, `maxlength` 없음, 열리면 포커스 | flow-01 "입력 칸 규칙" |
| 번호 입력 | 주 버튼 | 버튼 이름이 "인증번호 받기"로 시작(짧은 429에서는 뒤에 `0:42` 같은 남은 초) | flow-01 4-2·4-3 |
| 인증번호 입력 | 칸 | `input[autocomplete="one-time-code"]`, `inputmode="numeric"`, 열리면 포커스. 6자리가 차면 저절로 확인 | flow-01 4-4 |
| 인증번호 입력 | 다시 받기 / 번호 고치기 | 이름에 "다시 받기"가 든 버튼이나 링크(60초 동안 `disabled`) / "번호 고치기" | flow-01 4-4·4-9 |
| 닉네임 짓기 | 칸 / 주 버튼 | 라벨 "닉네임", `maxlength` 20, 빈 칸, 저절로 포커스하지 않음 / 버튼 "이 이름으로 남기기"(정확히) | flow-01 5-1·"문구"(동사 12-06 3차) |
| 닉네임 짓기 | 얼굴 | `role="img"`, 이름에 "{머리색} {머리 모양} 머리"·"{모자 색} {모자}"·"{옷 색} 옷". 피부·없음인 부위는 말하지 않음. 들어오면 이미 보임(서버 후보) | flow-01 "사람 아이콘", person-icon-parts 4절 `lookWords` |
| 닉네임 짓기 | 다른 얼굴 | 버튼 "다른 얼굴"(정확히). 누를 때마다 다음 후보, 8개를 다 쓰면 새 후보 요청. 후보 429면 `disabled` | flows 4-B, requirements A |
| 닉네임 짓기 | 제안 | `role="group"` 이름 "닉네임 제안" 안의 버튼 2–3개 | flow-01 5-2 |
| 오류 | 칸 아래 오류 | 글이 있는 `role="alert"`, 칸에 `aria-invalid="true"` | web-client-ui.md 3-1 |
| 429 | 기다림 | `waitMessages[waitKind]` 글. 긴 제한은 `role="status"`(빨간 `alert`가 아님) | web-client-ui.md 3-3, flow-01 |
| 링크 오류 | 주 행동 | 버튼이나 링크 "코드로 들어가기" → `/`의 "초대 코드" 칸 | flow-01 1-4 |
| 연결 끊김 | 제목 / 버튼 | 글 `commonMessages.offlineTitle` / 버튼 `commonMessages.retry` | flow-01 1-3, web-client-ui.md 3-2 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `fake-api.ts` | 계약 모양 가짜 API, CORS, `fetch` 기록 |
| `helpers.ts` | 셀렉터, 흐름 따라가기, 기기 저장소 전체 덤프(localStorage·sessionStorage·쿠키·IndexedDB·Cache Storage), 탭 세기 |
| `entry.e2e.ts` | 초대 링크 → 마당(랜딩 없음), 주소 정리, 불러오는 중(1초 전 글자 없음, 뒤 한 줄), 링크 오류(404 이유·모르는 경로 모두 같은 화면), 끊김 + 다시 시도, 초대 말풍선(누를 때까지, 처음 한 번, 누름이 트리로 지나감), 첫 진입 안내(답 없으면 매번, 약 2.5초, 누르면 닫히고 그 동작도 됨, 시트에서 돌아옴은 진입 아님), 첫 주소 코드 입구 |
| `write.e2e.ts` | 질문 시트([질문] 먼저, 첫 줄, 순서, 공개일 질문 없음, n/m 없음), 글쓰기(포커스, 자리표시자 없음, 빈 채로 남기기 토스트, 2000자에서 멈춤·남은 글자 수 없음), 쓰던 글(바로 떠나도·새로고침해도·닫아도 남음, 묻지 않음, 질문마다, `draft:{코드}:{questionId}` `v:1` `ownerUserId:null`) |
| `login-hang.e2e.ts` | 처음 온 사람: 번호 → 인증번호 → 닉네임(얼굴, `POST /me/profile`에 닉네임 + 첫 후보, `PUT /me/nickname` 없음) → 쓰던 글 그대로 남음 → 마당·토스트·내 사람·"내 답"·저장분 지움, 쓰던 번호(닉네임 있음/없음), 로그인한 사람(닉네임 있음/없음), 로그인 시트 닫기·뒤로·인증번호 단계 새로고침 뒤에도 글이 남음, 남기기 실패 띠·다시 남길 때 다시 묻지 않음, 끊김, 두 번 눌러도 한 번, 3탭(로그인한 사람·처음 온 사람), 쿠키 세션(토큰 저장 없음, `Authorization` 없음, `credentials:'include'`, `cache:'no-store'`, 시작할 때 `GET /auth/me`) |
| `profile.e2e.ts` | (#118) 닉네임 짓기의 얼굴: 서버 후보가 이미 보임·낭독 이름, "다른 얼굴" 다음 후보(8개 동안 요청 없음), 8개 뒤 새 후보 요청, 저장 요청 하나에 닉네임 + 보던 얼굴(키 9개), 저장 뒤 바로 남음·내 사람, 두 번 눌러도 저장 한 번, `icon_taken` → 새 후보 얼굴·이름 그대로·한 번 더 누르면 저장, `profile_exists` → 저장된 이름으로 이어 남김, `nickname_taken`은 얼굴을 바꾸지 않음, 저장 중 끊김 → 머묾·다시 누르면 저장, 후보 429 → 얼굴 그대로·"다른 얼굴" 꺼짐·저장은 됨, 가짜 API 계약 흉내 확인 |
| `profile-keep.e2e.ts` | (#118, 12-06 12차) 닉네임 짓기를 나갔다 들어옴·새로고침이면 보던 얼굴과 받은 후보 유지(새 요청 없음, "다른 얼굴"은 같은 묶음의 다음), 유지한 얼굴이 그사이 쓰이면 `icon_taken` → 새 후보, 같은 기기의 다른 계정(저장 뒤 포함)은 이전 얼굴을 쓰지 않음, 처음 후보 요청 실패(429·끊김·503·빈 목록) → 얼굴 자리 "다시 시도하기"·저장 꺼짐(Enter·누름 모두 요청 없음) → 다시 받으면 저장 |
| `login-errors.e2e.ts` | 6자리 저절로 확인(5자리는 보내지 않음), 틀림(칸 오류)·만료(180초, 틀림과 다른 문구, 179.5초엔 그대로), 다시 받기 60초(59.5초 꺼짐), 번호 고치기, 429 받기 `Retry-After` 1·42·60/61·3600/3601·86400·없음 → short/hour/day, 번호를 고치면 켜짐, 짧은 429 버튼 남은 초, 긴 제한은 `status`, 확인 429 → locked(30·3600·없음), 시각 표시 없음, 번호 오류(서버 400·집 전화), 번호 칸 속성, 닉네임 오류(빈 칸·막힌 이름·겹침 + 제안 고르기는 칸만 채움)·20자 |
| `privacy.e2e.ts` | 공개 전 남의 답 본문(계약을 어긴 서버가 준 표식 포함)이 마당·시트·함께한 사람·글쓰기 DOM, 기기 저장소, 콘솔에 없음. 남긴 뒤에도. 서버가 준 개수(37·13·24·14)가 화면에 없음. 번호·인증번호·토큰·답 본문이 주소·콘솔·기기 저장소에 없음. 인증번호 단계에 번호 전체가 보이지 않음 |
| `principles.e2e.ts` | 모든 화면(마당, 질문 시트, 글쓰기, 로그인 시트, 번호, 인증번호, 닉네임, 링크 오류, 끊김, 첫 주소)에서 48×48px·13px(입력칸 16px)·자리표시자 없음(`tests/e2e/principles.ts` 재사용) |

## 명세를 읽은 방법(구현이 알아야 할 해석)

- 탭 수: flows 1-A "트리(1) → 질문 줄(2) → 남기기(3)". 글을 치는 것, 로그인 입력(번호·인증번호·닉네임, 그 단계의 버튼)은 세지 않는다. 글쓰기는 입력칸에 저절로 포커스하므로 치기 전에 누르지 않는다.
- 초대 말풍선을 누르면 그 누름이 트리로 지나간다(flow-01 "흐름과 탭 수", proto-yard "첫 진입 안내 닫기", 12-05). flows 2 분기표의 "말풍선만 닫힘, 한 번 더 누르면 시트"[proto 디자이너]는 이보다 앞선 글이라 따르지 않았다(아래 모호한 점 1).
- 공개일 질문(`answer_phase: "after_reveal"`)은 공개 전 질문 시트에 없다(flows 2 "공개 전 참여자에게는 없다", 1-A 서버 "공개일에 처음 보인다", 계약상 공개 전에는 `question_not_open`).
- 계약을 어긴 서버(공개 전 남의 `body`가 null이 아님)도 화면·기기에 남기지 않는다(web-client-rules.md 1-1 "들어와도 그리거나 남기지 않는다", "내 답만").
- 쓰던 글 키의 `{초대 코드}`가 보여주는 형인지 정규형인지 명세에 없어 `draft:<아무거나>:<questionId>`로만 본다.

## 자체 검증(2026-12-05, 사본 `/tmp/89t-impl`에서만)

- 지금 작업 폴더: chromium-390에서 88개 모두 실패(화면 없음). `npm run lint`, `npm run check` 통과.
- 사본에 최소 구현(`/i/[code]` 한 파일)을 두고 핵심 13개(처음 온 사람 전체 흐름, 새로고침 뒤 쓰던 글, 공개 전 남의 본문, 429 받기 8개)가 통과했다.
- 틀린 구현 셋이 잡혔다: 로그인 뒤 쓰던 글을 잃음 → 전체 흐름 실패, 공개 전 남의 본문을 시트에 그림 → 본문 검사 실패(처음에는 글쓰기 화면에서만 DOM을 봐서 놓쳤다. 마당·시트·함께한 사람·글쓰기마다 보도록 고쳤다), 429 경계를 `<`로 잘못 고름 → 60·3600초 두 경우 실패.

## 자체 검증 #118 (2026-12-06, 사본 `/tmp/wt118-mut`에서만)

결과는 test-designer 보고(이슈 #118)에 있다. 12-06 12차 보강 뒤 frontend-dev 구현(a0ed09d·4938b4a·6356bad)에서 chromium-390 flow-01 109개 통과. 지금 main 구현(옛 방식 `PUT /me/nickname`, "걸기")에서는 닉네임 짓기를 지나는 테스트와 "남기기"·"남겼어요" 문구를 보는 테스트가 실패하는 것이 정상이다.

## 모호한 점과 테스트하지 않은 것 (#118에서 더함)

- 13. `icon_taken` 뒤 화면에 오류 글을 보이는지: 결정 없음(requirements A "새 후보를 받아 보이고, 사람이 한 번 더 누른다"뿐). 테스트는 오류 글을 보지 않고 새 후보 요청·얼굴 바뀜·이름 그대로·저절로 다시 저장하지 않음만 본다.
- 14. `icon_taken` 뒤 보일 얼굴: "새 후보를 받아"를 새 `POST /me/icon-candidates`로 읽고, 새 묶음의 첫 후보가 보인다고 본다.
- 15. "다른 얼굴"이 미리 받기(8개를 다 쓰기 전에 다음 묶음 요청)를 하는지: requirements A "다 쓰면 다시 받는다"로 읽어, 8개를 다 보일 때까지 요청은 한 번이다.
- 16. 후보 429의 문구·다시 켜지는 때: 결정 없음. 꺼짐·얼굴 그대로·저장됨·`Retry-After` 숫자가 화면에 없음만 본다. 처음 들어올 때의 실패는 12-06 12차로 정함(`profile-keep.e2e.ts`). 그때 "다시 시도하기"가 `Retry-After` 동안 꺼지는지는 결정 없음: 테스트는 `Retry-After: 1`로 5초 안에 켜지기만 본다.
- 17. 얼굴 유지: 12-06 12차로 정함(유지, flows 0-12를 덮음). "저장 성공 뒤 지움"은 같은 계정으로는 화면에서 볼 길이 없어(저장하면 닉네임 짓기가 다시 나오지 않는다) 저장 뒤 다른 계정으로만 본다. 그래서 계정별로만 나누고 저장 뒤 지우지 않는 구현도 통과한다.
- 18. `profile_exists` 뒤 저장된 이름을 어떻게 아는지(`GET /me/profile` 등)는 보지 않는다. 그 이름이 내 사람 이름표에 보이고 답이 남는지만 본다.
- 19. 낭독 이름의 앞머리("내 사람 아이콘:")와 목도리 말: 12-05 시안 문장이고 12-06 부위 표(목도리 말함)와 섞여 있어 단정하지 않는다.

## 모호한 점과 테스트하지 않은 것

1. 말풍선이 떠 있을 때 트리를 누르면: flows 2 분기표는 "말풍선만 닫힘, 한 번 더 누르면 시트", flow-01·proto-yard(12-05)는 "누름이 지나가 시트가 열림". 테스트는 뒤의 것을 따른다. planner가 flows를 맞춰야 한다.
2. 초대 말풍선의 역할(`role`)과 말하는 이 줄 "솔방울님의 초대": `InviteSeason`에 시즌 주인 닉네임이 없다. 테스트는 글을 보지 않고 `role="status"`로만 찾는다.
3. ❓Q0-5(로그인 전 하단 탭·마당 ←), ❓Q0-7(로그인 전 눈길 사람: 계약은 로그인 전에 사람 수도 주지 않는다), ❓Q0-8(말풍선 겹침 순서), ❓Q2-6(새 답 반짝임), ❓Q3-8(로그인했더니 이미 내 답), ❓Q3-9(로그아웃 때 쓰던 글), ❓Q4-6(로그인하며 남길 때 토스트 — "남겼어요"가 보이는지만 본다), ❓Q10-10(닫힌 시즌): 테스트하지 않는다. 가짜 API는 `has_mine`이 늘 거짓이라 Q3-8에 닿지 않는다.
4. 닫힌 시즌: 계약에 닫힘 칸이 없어 테스트하지 않는다.
5. 질문 시트 구역 머리글(지난날·오늘·다가올 날): 계약의 질문에 구역 칸이 없어 테스트하지 않는다.
6. 공백만 쓴 답: "빈 채로 남기기"에 드는지 명세에 없다(계약은 앞뒤 공백을 빼고 1자 이상). 테스트하지 않는다.
7. 2000자를 세는 단위: 계약은 코드 포인트, `maxlength`는 UTF-16. 한글·영문(BMP)으로만 본다.
8. 닉네임 제안의 출처(클라이언트 목록, content-writer. requirements B는 서버 요청 — #76 2b): 개수(2–3)와 고르면 칸만 채움만 본다.
9. "불러오는 중 1초"의 기준 시각: 테스트는 시즌 요청이 나간 때 글자가 없고, 그 뒤 1.4초에 한 줄이 있는지 본다.
10. 문구 "미정"인데 테스트가 이름으로 쓰는 것: "휴대폰 번호로 로그인", "코드로 들어가기", "들어가기", "새 시즌 만들기", "번호 고치기", "다시 받기". 버튼 이름이 바뀌면 이 표와 테스트를 함께 바꿔야 한다(대표 승인).
11. `503 unavailable`(문자 발송 실패), 서버의 `invalid_answer_body`, 집 전화 번호를 서버에 보내는지: 화면이 명세에 없어 보지 않는다.
12. 사용자 정의 헤더(`X-Client` 등, web-client-auth.md 5-2 4): 이름이 서버 계약 전이라 보지 않는다.
