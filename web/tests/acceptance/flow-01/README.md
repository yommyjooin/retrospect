> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #89), 2026-12-05. 고침: test-designer, 2026-12-06 — #118(처음 짓기 = 서버 얼굴 후보 + `POST /me/profile`, 12-06 12차 얼굴 정책, main PR #136), #116(동사 "남기기", 로그인 전 뒷모습, #93 응답 모양), #123(12-06 8·9·10차 문구, 기다림 길이, 조사, 1-3 까닭 둘, 꾸밈말 155개)(PR #140). 같은 날 test-designer가 두 쪽(main #136, PR #140)을 합쳤다(아래 "합치기에서 바꾼 기대"). 상태: 합친 구현 전.

# 인수 테스트: 흐름 01 — 초대 링크로 들어와 답 쓰고 로그인해서 남기기

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/mobile-a4.md` "대표 결정"(12-06 3차 "남기기", 6–12차), `docs/design/flows.md` v3 0절·1-A(1-3 까닭 표)·1-B·2·3·4절·4-B, `docs/product/requirements/person-icon-nickname.md` A절·경계 상황, `design/current/person-icon-parts.md` 4절, `docs/architecture/web-client-scene.md` 3절(3-3 후보, 3-4 저장·기기 임시 저장), `design/current/flow-01-entry.md`("문구" 표 12-06 8·9·10차, "사람 아이콘"), `proto-yard.md`, 계약 `contracts/auth.md`·`seasons.md`·`answers.md`(#93, #76 2a "사람 아이콘", `/me/profile`, `/me/icon-candidates`), `docs/architecture/web-client.md` 1-2, `web-client-auth.md`(W5 쿠키), `web-client-parts.md` 2-2–2-6, `web-client-ui.md` 3·5절, `web-client-rules.md` 1-1–1-4, `features.json` `web-flow-01-entry`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npm run test:e2e -- tests/acceptance/flow-01` | 이 폴더의 e2e 전부. Playwright, 데모 경로를 켠 빌드(`build-demo/`)를 `preview`로 띄운다 |
| `npm run test:e2e -- tests/acceptance/flow-01 --project chromium-390` | 한 프로젝트만 |
| `npm run test -- tests/acceptance/flow-01` | Vitest(`nickname-words.test.ts`) |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=<chrome 경로>`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- `playwright.config.ts`의 `testMatch`(`acceptance/**/*.e2e.ts`)가 이 폴더를 이미 줍는다. 설정 파일은 고치지 않았다.
- CI: `web-e2e` 작업의 `playwright test --list` 검사 목록(`tests/rules/ci-steps.test.ts`, ci.yml)에 이 폴더 e2e 파일 아홉 개가 모두 있어야 한다: `entry`, `write`, `login-hang`, `login-errors`, `profile`, `profile-keep`, `nickname-face`, `privacy`, `principles`. 빠지면 조용히 건너뛰게 된다(PM·frontend-dev). 파일 이름 `login-hang`은 CI 목록 때문에 그대로 둔다.
- Vitest: `nickname-words.test.ts`(꾸밈말 목록과 제안 고르기), `aria-name.test.ts`(이름 읽기 도우미). `npm run test`의 `tests/acceptance/**/*.test.ts`가 줍는다. 기다림 길이·조사·1-3 까닭은 함수 이름을 강요하지 않으려고 화면(e2e)으로 본다. 429 종류 고르기(`waitKind`), 쓰던 글 저장, 마스크는 부품 인수 테스트(`../ui/`)가 본다.
- 실패할 때 시간이 걸린다: 화면이 없으면 테스트마다 기다림 한도까지 기다린다(chromium-390 한 프로젝트 약 170개, 실패하면 30분 넘게 걸릴 수 있다). 통과할 때는 빠르다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `page.route`로 API 주소의 모든 요청을 받아 계약 모양으로 답한다. MSW에 기대지 않는다(운영과 같은 빌드에서 돈다).
- 가짜 API는 CORS 응답 헤더(`Access-Control-Allow-Origin`은 요청 출처, `Allow-Credentials: true`, `Expose-Headers: Retry-After`)와 사전 요청(OPTIONS)을 준다. 서버 몫 7(`web-client-auth.md` 8절)과 같다.
- 가짜 API의 계약 모양(#93·#119):
  - `InviteSeason.people_count`(기본: 함께한 사람 수, `peopleCount`로 덮음). 답 개수(`answer_count`)는 어디에도 없다.
  - 요약 `questions[]`는 `question_id`·`has_mine`만, `participants[]`에 `icon`(다른 사람은 `otherIcon(n)`). `AnswerItem.author_icon`.
  - 공개 전 답 목록은 내 답만. 계약을 어긴 서버(공개 전 남의 행)는 `contractBreakingOthers`로만 흉내 낸다(비밀 지킴 검사용).
  - 처음 짓기: `GET /me/profile`, `POST /me/icon-candidates`(8개 묶음. n번째 요청은 `candidateBatches[n]`, 없으면 `candidateBatch(n)`. 이미 쓰인 비교 키 `takenIconKeys`는 빼고 준다. 준 묶음은 `servedBatches`), `POST /me/profile`(계약의 검사 순서: `invalid_body` → `invalid_nickname` → `invalid_icon` → 이미 닉네임이 있으면 같은 값 `200`·다르면 `profile_exists` → `nickname_taken`(`takenNicknames`) → `icon_taken`(`takenIconKeys`) → `201`). 닉네임 없는 계정의 `PUT /me/nickname`은 `409 profile_required`다. 그래서 옛 방식(`PUT`으로 처음 짓기)은 이 테스트에서 끝까지 가지 못한다.
  - `switchAccount()`는 같은 기기에서 다른 계정(새 번호)으로 바꾼다. `Reply.hang`은 앱이 끊을 때까지 답하지 않는다(시간 초과).
  - 가짜 API 자체의 계약 흉내는 `profile.e2e.ts` "fake api follows the contract"가 본다.
- 얼굴은 화면 낭독 이름으로 가린다: `lookWordsUpToOutfit(icon)`은 "머리색 머리 모양 머리, 모자 색 모자, 장신구 색 장신구, 옷 색 옷"(없음인 부위는 빠짐)이다. `faceOf(page, icon)`은 이름에 이 글이 든 `role="img"`, `expectFace(page, icon)`은 닉네임 짓기의 큰 얼굴 하나(`faceImg`)의 이름에 이 글이 드는지 본다. 앞머리("내 사람 아이콘:" 등)와 목도리 말은 단정하지 않는다. 시험 아이콘 `testIcon(n)`(n < 128)은 이 이름이 n마다 다르다(머리 모양은 짧은·긴만, 모자·장신구 없음).
- 사람 아이콘 그림은 픽셀로 본다: 요소를 찍어 색값별 픽셀 수를 센다(`helpers.ts` `colorCounts`, 기기 배율 1). 부위 색은 `person-icon-parts.md` 5절 값 그대로다. 움직임 줄이기(`reducedMotion: 'reduce'`)를 켜고 찍는다.
- 웹 세션(#80, auth 계약 "웹 세션"): 요청 헤더 `X-Client`가 정확히 `web`이면 웹 요청이다. 웹 요청인 로그인 성공 응답은 본문에 `token` 키가 없고 `Set-Cookie: __Host-session=…; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`을 준다. 웹 요청이 아니면 본문에 `token`을 주고 쿠키도 로그인 상태도 주지 않는다(쿠키가 없으니 브라우저 세션이 생기지 않는다). 로그아웃 `204`는 쿠키 지우기를 준다. 로그인 상태에서 `Authorization` 없는 상태 바꾸는 요청(`POST`·`PUT`·`PATCH`·`DELETE`, `/auth/otp/*` 빼고)에 `X-Client: web`이나 `Origin`이 없으면 `403 forbidden`(CSRF)이다. 테스트 출처(`http://localhost`)와 API(`api.retro.dogu.im`)는 다른 사이트라 브라우저가 쿠키를 싣지 않는다. 그래서 가짜 API는 쿠키가 아니라 "웹 요청 확인 성공 뒤"라는 상태로 로그인을 판단한다. `login-hang.e2e.ts` `session_api_requests_carry_x_client_web_and_login_works_without_a_body_token`이 흐름의 세션 API 요청마다 `X-Client: web`이 있고 `Authorization`이 없는지 본다(오류·측정 보고 `POST /client-reports`는 뺀다).
- 페이지보다 먼저 `fetch`를 감싸(`addInitScript`) 요청마다 `credentials`와 `cache`를 적는다(`web-client-auth.md` 4절 표).
- 시간대 `Asia/Seoul`, 언어 `ko-KR`. 시즌의 `reveal_at`은 지금부터 2일 넘게 남은 다음 12월 25일 0시(서울)다.
- 남은 시간(180초)·다시 받기(60초)·후보 429 `Retry-After`는 `page.clock`으로 앞당긴다.
- 문구(12-06 바뀜): 흐름 01 문구는 8·9·10차로 모두 정해졌다(`flow-01-entry.md` "문구" 표). 테스트는 정한 문구를 **글자 그대로** 비교한다. 예전처럼 `waitMessages`·`commonMessages`를 import하지 않는다(문구 파일의 모양은 구현이 정한다). 정하지 않은 문구(얼굴 후보 429, `icon_taken`, `profile_exists` 안내)는 글자로 보지 않는다.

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

| 화면 | 요소 | 셀렉터(`helpers.ts` 이름) | 출처 |
|---|---|---|---|
| 마당 | 트리 | 버튼 "트리: 질문 보기"(`tree`) | scene README, proto-yard |
| 마당 | 공개일 칩 | 글 "12월 25일 공개 예정" | flows 2, proto-yard(12-02) |
| 마당 | 내 사람 | 버튼 이름 `닉네임 (나)`(공백 하나는 있어도 없어도 된다)(`meButton`) | web-client-scene.md 4-4 |
| 마당 | 뒷모습 사람 | 버튼 이름 "기다리는 사람"(정확히)(`waitingPeople`), `people_count`만큼. 누르면 `role="status"` "답을 하나 남기면 누구인지 보여요" | flow-01 "가린 사람", web-client-scene.md 4-4, 12-06 6차 |
| 마당 | 초대 말풍선 | 글이 있는 `role="status"`. 누를 때까지 떠 있다 | 정함: 첫 진입 안내와 같은 자리·모양(flow-01 2-1)이라 같은 역할 |
| 마당 | 첫 진입 안내 | `role="status"`, 글 "트리를 누르면 / 질문에 답할 수 있어요"(줄바꿈 허용) | proto-yard |
| 마당 | 토스트 | `role="status"`, "남겼어요", "한 줄만 적어도 남길 수 있어요" | flow-01-entry "문구" 44·45(12-06 8차, 동사 3차) |
| 처음 불러오기 실패 | 제목 / 한 줄 / 버튼 | "트리를 불러오지 못했어요" / 응답 없음 "와이파이나 데이터를 확인하고 다시 시도해 주세요.", 서버 오류(5xx)·시간 초과(20초) "잠시 뒤에 다시 시도해 주세요." / 버튼 "다시 시도하기" | flows 1-A 1-3, 12-06 8차 27·28, 10차 |
| 질문 시트 | 시트 | `role="dialog"` 이름 "질문에 답하기"(`questionSheet`) | parts README(`Sheet` `title`) |
| 질문 시트 | 칸 | `role="tab"` "질문"(`aria-selected="true"`로 시작), "함께한 사람" | proto-yard |
| 질문 시트 | 첫 줄 | 글 "하나만 남겨도 괜찮아요." | flow-01-entry "문구"(12-06 3차) |
| 질문 시트 | 질문 줄 | 버튼 이름 `{질문 전체}, 쓰기` / `{질문 전체}, 내 답 고치기`(정확히) | proto-yard |
| 함께한 사람 칸 | 남기기 전 한 줄 | "답을 하나 남기면 함께한 사람이 보여요." | 12-06 9차 4 |
| 함께한 사람 칸 | 사람 줄 / 얼굴 | `role="listitem"`(닉네임 글이 든 줄) 안의 첫 `canvas`·`img`·`svg`·`[role=img]`, 42×42px | person-icon-parts.md 4절 |
| 종이 글쓰기 | 입력칸 | `textarea` 하나(`paper`), 열리면 포커스, `placeholder` 속성 없음 | flows 3, system.md 9-3 |
| 종이 글쓰기 | 머리 | 버튼 "쓰지 않고 닫기"(`closeWriter`), 버튼 "남기기"(정확히)(`leaveButton`) | proto-yard, 12-06 3차 |
| 종이 글쓰기 | 아래 줄 | 로그인 전 "남길 때 로그인해요", 닉네임 전 "남길 때 닉네임을 지어요", 닉네임 뒤 "{닉네임}{로/으로} 남겨요"(조사는 시안 `ro`) | 12-06 8·9·10차 |
| 종이 글쓰기 | 남기기 실패 띠 | 글 "남기지 못했어요. 다시 남겨 주세요." | flow-01 6-2·"문구"(12-05, 동사 12-06 3차), parts 2-4 7' |
| 로그인 시트 | 주 버튼 / 닫기 | 버튼 "휴대폰 번호로 로그인"(`phoneLogin`) / 버튼 "닫기"(정확히)(`sheetClose`) | flow-01 4-1, parts README(`Sheet` 닫기) |
| 번호 입력 | 칸 | 라벨 "휴대폰 번호", `type="tel"`, `autocomplete="tel"`, `maxlength` 없음, 열리면 포커스 | flow-01 "입력 칸 규칙" |
| 번호 입력 | 주 버튼 | 버튼 이름이 "인증번호 받기"로 시작(짧은 429에서는 뒤에 `0:42` 같은 남은 초) | flow-01 4-2·4-3 |
| 인증번호 입력 | 칸 | `input[autocomplete="one-time-code"]`, `inputmode="numeric"`, 열리면 포커스. 6자리가 차면 저절로 확인 | flow-01 4-4 |
| 인증번호 입력 | 다시 받기 / 번호 고치기 | 이름에 "다시 받기"가 든 버튼이나 링크(60초 동안 `disabled`) / "번호 고치기" | flow-01 4-4·4-9 |
| 닉네임 짓기 | 칸 / 주 버튼 | 라벨 "닉네임", `maxlength` 20, 빈 칸, 저절로 포커스하지 않음 / 버튼 "이 이름으로 남기기"(정확히)(`nicknameConfirm`). 주 버튼은 늘 보이고, 얼굴이 보이면 닉네임이 빈 칸이어도 켜져 있다(누르면 칸 오류). 얼굴이 없을 때만 꺼진다 | flow-01 5-1·"문구", 12-06 12차(face-policy) |
| 닉네임 짓기 | 큰 얼굴 | `role="img"`, 이름에 낭독 이름("갈색 긴 머리, 초록 베레모, 파란 옷" 꼴, 피부·없음인 부위는 말하지 않음)이 든다(`faceImg`: 이름이 `/머리.*옷/`). 하나만. 들어오면 이미 보임(서버 후보 첫째) | person-icon-parts.md 4절 `lookWords`, web-client-scene.md 3-3 |
| 닉네임 짓기 | 다른 얼굴 | 버튼 "다른 얼굴"(정확히)(`otherFace`). 누를 때마다 다음 후보, 8개를 다 쓰면 새 후보 요청. 후보 429면 `Retry-After` 동안 `disabled` | flows 4-B, requirements A, web-client-scene.md 3-3 |
| 닉네임 짓기 | 처음 후보 실패 | 얼굴 자리에 버튼 "다시 시도하기"(정확히), 그동안 "이 이름으로 남기기"는 `disabled`(Enter·누름 모두 요청 없음) | 12-06 12차(face-policy), web-client-scene.md 3-3 |
| 닉네임 짓기 | 제안 | `role="group"` 이름 "닉네임 제안" 안의 버튼 2–3개 | flow-01 5-2 |
| 오류 | 칸 아래 오류 | 글이 있는 `role="alert"`(`alertWith`), 칸에 `aria-invalid="true"` | web-client-ui.md 3-1 |
| 429 | 기다림 | 정한 문장 그대로(짧은 429 / "{N}분쯤" / "{N}시간쯤" / 잠금, `flow-01-entry.md` "429·잠금 길이"). 긴 제한은 `role="status"`(빨간 `alert`가 아님) | 12-06 8·9차 17–20 |
| 링크 오류 | 주 행동 | 버튼이나 링크 "코드로 들어가기" → `/`의 "초대 코드" 칸 | flow-01 1-4 |
| 기기 저장 | 얼굴 임시 저장 | 키 이름에 `iconDraft`가 든 저장소 항목. 프로필 저장 성공 뒤 localStorage·sessionStorage에 없어야 한다 | web-client-scene.md 3-4 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `fake-api.ts` | 계약 모양 가짜 API(#93·#119), CORS, `fetch` 기록, 응답하지 않기(`hang`), 계정 바꾸기(`switchAccount`), 시험 아이콘(`testIcon`, `candidateBatch`, `otherIcon`, `SAVED_ICON`) |
| `helpers.ts` | 셀렉터, 흐름 따라가기, 기기 저장소 전체 덤프(localStorage·sessionStorage·쿠키·IndexedDB·Cache Storage), 탭 세기, 낭독 이름(`lookWordsUpToOutfit`, `faceOf`, `expectFace`, `firstCandidate`), 색값 세기(`colorCounts`) |
| `modifiers.ts` | 시안 `MODS` 155개·`NOUNS`(테스트가 기대하는 값) |
| `aria-name.ts`, `aria-name.test.ts` | ariaSnapshot 첫 줄에서 접근 가능한 이름 읽기(콜론·따옴표·역슬래시·속성), (Vitest) 실제 스냅샷 고정 + 왕복 성질 |
| `nickname-words.test.ts` | (Vitest) `messages.nicknameModifiers` = 155개, "몽실한" 없음 / `nicknameSuggestions(taken, random)`: 꾸밈말 + 띄어쓰기 + 닉네임(띄어쓰기 뺌), 15자 넘으면 NOUNS, 같은 낱말 건너뜀, 20자 안, 무작위 |
| `entry.e2e.ts` | 초대 링크 → 마당(랜딩 없음), 주소 정리, 불러오는 중(1초 전 글자 없음, 뒤 "트리를 꺼내고 있어요"), 링크 오류(404 이유·모르는 경로 모두 같은 화면), 처음 불러오기 실패 까닭 둘(끊김 / 5xx·20초 시간 초과, 다시 누르면 다시 고름), 로그인 전 뒷모습(`people_count`만큼, 피부색 없음, 색 무작위, 누르면 말풍선), 초대 말풍선 본문 문구, 코드 틀림 문구, 초대 말풍선(누를 때까지, 처음 한 번, 누름이 트리로 지나감), 첫 진입 안내(답 없으면 매번, 약 2.5초, 누르면 닫히고 그 동작도 됨, 시트에서 돌아옴은 진입 아님), 첫 주소 코드 입구 |
| `write.e2e.ts` | 질문 시트([질문] 먼저, 첫 줄, 순서, 공개일 질문 없음, n/m 없음), 글쓰기(포커스, 자리표시자 없음, 빈 채로 남기기 토스트, 2000자에서 멈춤·남은 글자 수 없음), 쓰던 글(바로 떠나도·새로고침해도·닫아도 남음, 묻지 않음, 질문마다, `draft:{코드}:{questionId}` `v:1` `ownerUserId:null`), [함께한 사람] 남기기 전 한 줄, 글쓰기 아래 줄(로그인 전·닉네임 전·조사 로/으로 19가지) |
| `login-hang.e2e.ts` | 처음 온 사람: 번호 → 인증번호 → 닉네임·얼굴(첫 후보, `POST /me/profile` 한 요청에 닉네임 + 아이콘 키 9개, `PUT /me/nickname` 없음, 순서 인증 → 후보 → 짓기 → 남기기) → 쓰던 글 그대로 남음 → 마당·토스트·내 사람·"내 답"·저장분 지움, 쓰던 번호(닉네임 있음/없음), 로그인한 사람(닉네임 있음/없음), 로그인 시트 닫기·뒤로·인증번호 단계 새로고침 뒤에도 글이 남음, 남기기 실패 띠·다시 남길 때 다시 묻지 않음(짓기도 한 번), 로그인 단계 정한 문구(시트 제목·한 줄, 화면 제목 셋, 믿음 한 줄, 닉네임 설명, "걸기" 계열 없음), 끊김, 두 번 눌러도 한 번, 3탭(로그인한 사람·처음 온 사람), 쿠키 세션(토큰 저장 없음, `Authorization` 없음, `credentials:'include'`, `cache:'no-store'`, 시작할 때 `GET /auth/me`) |
| `login-errors.e2e.ts` | 6자리 저절로 확인(5자리는 보내지 않음), 틀림(칸 오류)·만료(180초, 틀림과 다른 문구, 179.5초엔 그대로), 다시 받기 60초(59.5초 꺼짐), 번호 고치기, 429 받기 `Retry-After` 1·42·60 → 짧은 문장, 61·300·301·1500·3299·3301·3600 → "{N}분쯤"(5분 올림, 60분 → "1시간쯤"), 3601·7200·7201·30000·86400·90000 → "{N}시간쯤"(2–24), 없음 → 짧은 문장, 번호를 고치면 켜짐, 짧은 429 버튼 남은 초, 긴 제한은 `status`, 확인 429 → 잠금 문장(30·700·3000·3600·7200·없음, 5분 올림), 다시 받기 토스트, 틀림·만료·번호·닉네임 오류 문구 글자 그대로, 시각 표시 없음, 번호 오류(서버 400·집 전화), 번호 칸 속성, 닉네임 오류(빈 칸: 버튼은 켜져 있고 누르면 칸 오류·요청 없음 / 막힌 이름 `POST /me/profile` 400 / 겹침 + 제안 고르기는 칸만 채움, 제안은 꾸밈말 목록에서, `PUT` 없음)·20자 |
| `profile.e2e.ts` | 닉네임 짓기의 얼굴: 서버 후보가 이미 보임(요청 한 번, 얼굴 하나)·낭독 이름(모자 말함, 없음인 안경·피부 말 안 함), "다른 얼굴" 다음 후보(8개 동안 요청 없음, 앞 얼굴 사라짐), 8개 뒤 새 후보 요청, 저장 요청 하나에 닉네임 + 보던 얼굴(키 9개, 정수), 저장 뒤 바로 남음·내 사람·순서, 두 번 눌러도 저장 한 번, `icon_taken` → 새 후보 요청의 첫째·이름 그대로·저절로 다시 보내지 않음(답도 없음)·한 번 더 누르면 저장, `profile_exists` → `GET /me/profile`로 다시 읽고 그 이름으로 이어 남김(다시 저장·`PUT` 없음), `nickname_taken`은 얼굴을 바꾸지 않음, 저장 중 끊김 → 머묾·다시 누르면 저장, 후보 429 → 얼굴 그대로·"다른 얼굴" 꺼짐·숫자 없음·저장은 됨, 가짜 API 계약 흉내 확인(검사 순서, 후보 8개·쓰인 키 빠짐, #93 모양) |
| `profile-keep.e2e.ts` | (12-06 12차) 닉네임 짓기를 나갔다 들어옴·새로고침이면 보던 얼굴과 받은 후보 유지(새 요청 없음, "다른 얼굴"은 같은 묶음의 다음), 저장 뒤 `iconDraft` 지움, 유지한 얼굴이 그사이 쓰이면 `icon_taken` → 새 후보, 같은 기기의 다른 계정(저장 뒤 포함)은 이전 얼굴을 쓰지 않음, 처음 후보 요청 실패(429·끊김·503·빈 목록) → 얼굴 자리 "다시 시도하기"·저장 꺼짐(Enter·누름 모두 요청 없음) → 다시 받으면 저장 |
| `nickname-face.e2e.ts` | 후보 429 뒤 "다른 얼굴"이 `Retry-After`(30초) 동안 꺼지고 그 뒤 켜짐·남은 횟수 없음, 낭독 이름에 피부 없음(피부만 다른 두 얼굴: 그림은 다르고 이름은 같음), 큰 그림 5px 칸, 목록 얼굴 42px, 눈길 작은 그림은 머리 실루엣만(안경 없음) |
| `privacy.e2e.ts` | 공개 전 남의 답 본문(계약을 어긴 서버가 준 표식)이 마당·시트·함께한 사람·글쓰기 DOM, 기기 저장소, 콘솔에 없음. 남긴 뒤에도. 함께한 사람 수(13·37)가 숫자로 화면에 없음, 함께한 사람 칸에 "썼어요"·"n개"·"n명" 없음. 번호·인증번호·토큰·답 본문이 주소·콘솔·기기 저장소에 없음. 인증번호 단계에 번호 전체가 보이지 않음 |
| `principles.e2e.ts` | 모든 화면(마당, 질문 시트, 글쓰기, 로그인 시트, 번호, 인증번호, 닉네임, 링크 오류, 처음 불러오기 실패, 첫 주소)에서 48×48px·13px(입력칸 16px)·자리표시자 없음(`tests/e2e/principles.ts` 재사용) |

## 명세를 읽은 방법(구현이 알아야 할 해석)

- 탭 수: flows 1-A "트리(1) → 질문 줄(2) → 남기기(3)". 글을 치는 것, 로그인 입력(번호·인증번호·닉네임, 그 단계의 버튼)은 세지 않는다. 글쓰기는 입력칸에 저절로 포커스하므로 치기 전에 누르지 않는다.
- 초대 말풍선을 누르면 그 누름이 트리로 지나간다(flow-01 "흐름과 탭 수", proto-yard "첫 진입 안내 닫기", 12-05, 12-06 12차 Q0-8 "마지막 말풍선의 누름만 트리로").
- 공개일 질문(`answer_phase: "after_reveal"`)은 공개 전 질문 시트에 없다(flows 2 "공개 전 참여자에게는 없다", 1-A 서버 "공개일에 처음 보인다", 계약상 공개 전에는 `question_not_open`).
- 계약을 어긴 서버(공개 전 남의 행·본문)도 화면·기기에 남기지 않는다(web-client-rules.md 1-1 "들어와도 그리거나 남기지 않는다", "내 답만").
- 쓰던 글 키의 `{초대 코드}`가 보여주는 형인지 정규형인지 명세에 없어 `draft:<아무거나>:<questionId>`로만 본다.
- (#118) 처음 보이는 얼굴은 첫 후보, "다른 얼굴"은 받은 후보의 다음 것, 다 보면 새 요청(web-client-scene.md 3-3). 8개를 다 보일 때까지 요청은 한 번이다(미리 받지 않음, requirements A "다 쓰면 다시 받는다").
- (#118) `icon_taken`: 새 `POST /me/icon-candidates`를 불러 그 첫째를 보인다(받아 둔 다음 후보를 쓰지 않는다). 이름은 그대로, 오류 글은 보지 않고, 사람이 한 번 더 누른다(web-client-scene.md 3-4 "결정(PM 12-06, #118)").
- (#118) `profile_exists`: `GET /me/profile`로 다시 읽고 짓기를 닫고 그 이름으로 하던 일(남기기)을 잇는다(web-client-scene.md 3-4, 요구사항 경계 상황).
- (#118, 12-06 12차) 기기 유지: 처음 들어올 때만 서버 후보. 나갔다 들어옴·새로고침은 받은 묶음과 커서를 그대로 쓴다(새 요청 없음). 저장 성공·다른 계정이면 쓰지 않는다.
- (#118, 12-06 12차) 처음 후보 요청 실패(429·끊김·503·빈 목록)는 얼굴 자리 "다시 시도하기"(보조 버튼), 그동안 저장 꺼짐. 얼굴이 있으면 저장 버튼은 닉네임이 빈 칸이어도 켜져 있다.
- (#118) 낭독 이름은 목도리를 빼고 "머리 → 모자 → 장신구 → 옷"까지만 글자로 본다(목도리를 두를지는 시즌 테마, 닉네임 짓기 화면의 테마 기본값이 문서에 없다).
- (#116) 뒷모습의 "색 무작위"는 사람 버튼마다 보이는 부위 색(머리·천 색 목록) 묶음이 두 번 들어와 본 12자리에서 한 가지뿐이 아님으로 본다. "얼굴 없음"은 뒷모습 버튼 안에 피부색 다섯이 없음으로 본다.
- (#123) 처음 불러오기 시간 초과 20초는 실제 시간으로 잰다(16초에 실패 화면 없음, 28초 안에 서버 오류 줄).

## 합치기에서 바꾼 기대 (2026-12-06, main #136 + PR #140)

기준은 main(#136)이다. #118 동작은 12-06 12차(face-policy)를 따르고, 두 쪽이 다르면 더 엄한 기대를 남겼다.

| 자리 | 전(어느 쪽) | 후 | 근거 |
|---|---|---|---|
| 새로고침 뒤 얼굴 | #140 `nickname-face`: 후보를 다시 받아도 기기의 얼굴을 먼저 보임(새 요청 허용) | 새 요청 없음(받은 묶음·커서 유지). `iconDraft` 지움 검사는 `profile-keep` 새로고침 테스트로 옮김 | 12-06 12차, web-client-scene.md 3-4 1(main) |
| `icon_taken` 뒤 얼굴 | #140: 가져간 얼굴이 아니면 됨(다음 후보든 새 후보든) | 새 후보 요청의 첫째(#136 기대) + 답 요청 없음·800ms 동안 다시 보내지 않음(#140 기대) | web-client-scene.md 3-4 "결정(PM 12-06, #118)" |
| `profile_exists` | #136: 다시 읽는 방법은 보지 않음 | `POST` 뒤 `GET /me/profile`이 있어야 함, 다시 저장 없음(#140 기대) | web-client-scene.md 3-4 |
| 첫 진입 후보 요청 수 | #136: 1번 이상 | 정확히 1번, 큰 얼굴 하나(#140 기대) | 12차 "처음 들어올 때만 서버 후보", 11-18 고르는 단계 없음 |
| 처음 후보 실패 | #140: 보지 않음 | "다시 시도하기"·저장 꺼짐(#136 `profile-keep`) | 12-06 12차 |
| 빈 닉네임 저장 버튼 | 두 쪽 모두 누름만 봄 | 누르기 전에 켜져 있음을 봄 | 12-06 12차 face-policy |
| 후보 429 | #136: 꺼짐·숫자 없음·저장 됨 / #140: `Retry-After` 30초 동안 꺼짐, 뒤에 켜짐 | 둘 다 남김(`profile` + `nickname-face`) | web-client-scene.md 3-3 |
| 낭독 이름 비교 | #136 `faceOf`: "머리"와 "옷" 말이 순서대로(사이 아무거나) | 모자·장신구까지 ", "로 이어진 앞부분 전체(`lookWordsUpToOutfit`) | person-icon-parts.md 4절 `lookWords` |
| 가짜 후보 | #140: `defaultCandidate`, 쓰인 키 뺌 / #136: `candidateBatch`, 쓰인 키 그대로 줌 | `candidateBatch` + 쓰인 키 뺌. `icon_taken` 테스트는 후보를 받은 뒤 키를 더해 "그사이 가져감"을 만든다 | answers 계약 "안 쓰인 조합에서 뽑는다" |
| 답 개수 | #136 `privacy`: 서버가 준 `answer_count`(37·13·24·14)가 화면에 없음 | 가짜 API에 `answer_count` 없음(#93). 같은 자리를 `people_count`(13·37) 숫자 없음으로 봄 | seasons·answers 계약 #93 |
| 공개 전 남의 행 | #136: `othersAnswers`(본문 null 행 포함) | 공개 전에는 행 없음. 새는 서버는 `contractBreakingOthers` | answers 계약 #93 |
| `PUT /me/nickname` 겹침 | #140: 지금 닉네임과 같아도 `nickname_taken` 가능 | 본문 검사 `invalid_body` 먼저, 내 닉네임과 같은 키면 겹침 아님(#136) | answers 계약 |
| 셀렉터 이름 | `hangButton`(#136) / `leaveButton`(#140) | `leaveButton` 하나 | 12-06 3차 "남기기" |
| 접근 가능한 이름 읽기(`accessibleName`) | ariaSnapshot 줄을 `- 역할 "이름"`으로만 읽음. 이름에 ": "가 있으면 Playwright가 줄 전체를 작은따옴표로 감싸 빈 문자열이 나왔고, 빈 이름끼리 같다고 통과할 수 있었다 | `aria-name.ts` `nameFromAriaSnapshot`이 작은따옴표 줄(`''` 이스케이프)·JSON 이스케이프·뒤 속성을 읽고, 모르는 형식이면 던진다. 단위 테스트 `aria-name.test.ts`(실제 Chrome 스냅샷 9개 + fast-check 왕복). 얼굴 이름 검사는 모두 "포함"이라 앞머리 "내 사람 아이콘: "가 있어도 통과한다 | flow-01-entry.md 347행, QA #140 반려 1 |
| 공개 전 남의 null 행 | `contractBreakingOthers`에 본문 있는 남의 행만 | 함께한 사람 목록에 없는 사람의 본문 null 행을 더해, 그 닉네임이 마당·시트·함께한 사람·글쓰기 DOM과 기기 저장소에 없고 그 얼굴(낭독 이름)이 그려지지 않음을 본다(남긴 뒤에도) | answers 계약 #93, 12-06 N1, QA #140 권고 3 |
| 같은 검사 | `nickname-face`의 첫 얼굴·다음 얼굴·8개 뒤·저장 한 요청·`icon_taken`·`nickname_taken`·`profile_exists`·429 저장 됨 | `profile.e2e.ts` 한 곳으로 합침(더 엄한 쪽 기대를 더함) | — |

## 자체 검증(2026-12-05, 사본 `/tmp/89t-impl`에서만)

- 지금 작업 폴더: chromium-390에서 88개 모두 실패(화면 없음). `npm run lint`, `npm run check` 통과.
- 사본에 최소 구현(`/i/[code]` 한 파일)을 두고 핵심 13개(처음 온 사람 전체 흐름, 새로고침 뒤 쓰던 글, 공개 전 남의 본문, 429 받기 8개)가 통과했다.
- 틀린 구현 셋이 잡혔다: 로그인 뒤 쓰던 글을 잃음 → 전체 흐름 실패, 공개 전 남의 본문을 시트에 그림 → 본문 검사 실패(처음에는 글쓰기 화면에서만 DOM을 봐서 놓쳤다. 마당·시트·함께한 사람·글쓰기마다 보도록 고쳤다), 429 경계를 `<`로 잘못 고름 → 60·3600초 두 경우 실패.

## 자체 검증 #118 (2026-12-06, 사본 `/tmp/wt118-mut`에서만)

결과는 test-designer 보고(이슈 #118)에 있다. 12-06 12차 보강 뒤 frontend-dev 구현(a0ed09d·4938b4a·6356bad)에서 chromium-390 flow-01 109개 통과. 합친 뒤(#116·#123 더함)에는 다시 돌리지 않았다(PM이 구현을 합친 뒤 돌린다).

## 모호한 점과 테스트하지 않은 것

1. 말풍선이 떠 있을 때 트리를 누르면: flows 2 분기표의 옛 글 "말풍선만 닫힘, 한 번 더 누르면 시트"는 12-06 12차 Q0-8이 정리했다(마지막 말풍선의 누름만 트리로). 말풍선 겹침 순서 자체는 테스트하지 않는다.
2. 초대 말풍선 말하는 이 줄 "{주인}님이 회고에 초대했어요": 주인 닉네임 계약(#99) 전이라 보지 않는다. 본문 두 줄만 글자로 본다.
3. ❓Q0-5(로그인 전 하단 탭·마당 ←), Q0-8(말풍선 겹침 순서, 12차에 정함), Q2-6(새 답 반짝임, 12차에 정함), ❓Q3-8(로그인했더니 이미 내 답), ❓Q3-9(로그아웃 때 쓰던 글), Q4-6(로그인하며 남길 때 토스트 — "남겼어요"가 보이는지만 본다), ❓Q10-10(닫힌 시즌): 테스트하지 않는다. 가짜 API는 `has_mine`이 늘 거짓이라 Q3-8에 닿지 않는다.
4. 닫힌 시즌: 계약에 닫힘 칸이 없어 테스트하지 않는다.
5. 질문 시트 구역 머리글(지난날·오늘·다가올 날): 계약의 질문에 구역 칸이 없어 테스트하지 않는다.
6. 공백만 쓴 답: "빈 채로 남기기"에 드는지 명세에 없다(계약은 앞뒤 공백을 빼고 1자 이상). 테스트하지 않는다.
7. 2000자를 세는 단위: 계약은 코드 포인트, `maxlength`는 UTF-16. 한글·영문(BMP)으로만 본다.
8. 닉네임 제안: 개수(2–3), 꾸밈말이 시안 155개 목록에 있음, 무작위(10차)를 본다. 띄어쓰기 무시 겹침 비교(#123 6)는 #76 2b 계약 전이라 보지 않는다.
9. "불러오는 중 1초"의 기준 시각: 테스트는 시즌 요청이 나간 때 글자가 없고, 그 뒤 1.4초에 한 줄이 있는지 본다.
10. 문구 "미정"인데 테스트가 이름으로 쓰는 것: "휴대폰 번호로 로그인", "코드로 들어가기", "들어가기", "새 시즌 만들기", "번호 고치기", "다시 받기". 버튼 이름이 바뀌면 이 표와 테스트를 함께 바꿔야 한다(대표 승인).
11. 문자 발송 실패 `503`(12-06 12차: 인증번호 입력 화면으로 넘어감, #117), 서버의 `invalid_answer_body`, 집 전화 번호를 서버에 보내는지: 이 폴더는 보지 않는다(#117 테스트 몫).
12. 사용자 정의 헤더(`X-Client` 등, web-client-auth.md 5-2 4): 이름이 서버 계약 전이라 보지 않는다.
13. 얼굴 후보 429·`icon_taken`·`profile_exists` 안내 문구는 정하지 않았다(content-writer). 글자로 보지 않는다. `icon_taken` 뒤 오류 글을 보이는지도 결정 없음.
14. 처음 후보 실패의 "다시 시도하기"가 `Retry-After` 동안 꺼지는지: 결정 없음. 테스트는 `Retry-After: 1`로 5초 안에 켜지기만 본다.
15. 얼굴 유지의 "저장 성공 뒤 지움"은 같은 계정으로는 화면에서 볼 길이 없어(저장하면 닉네임 짓기가 다시 나오지 않는다) 저장 뒤 다른 계정과 `iconDraft` 키 없음으로 본다. 저장소가 localStorage·sessionStorage가 아니면(IndexedDB 등) 키 검사는 아무것도 잡지 못한다.
16. 낭독 이름의 앞머리("내 사람 아이콘:")와 목도리 말: 12-05 시안 문장이고 12-06 부위 표(목도리 말함)와 섞여 있어 단정하지 않는다.
17. `people_count`가 눈길 자리 수(10)보다 많을 때 뒷모습을 몇 명 그리는지 명세에 없다. 0·3·7명만 본다.
18. 그 밖의 4xx(401 말고)를 서버 오류 줄로 묶는 것은 flows 1-A의 "추천"이라 보지 않는다.
19. 트리 얼굴 장식(42px, 공개 후)은 흐름 01 밖이라 보지 않는다. 목록 얼굴 42px만 본다.
