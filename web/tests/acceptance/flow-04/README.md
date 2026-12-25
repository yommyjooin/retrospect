> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #171), 2026-12-07. 고침: #191, #194(2026-12-10, 가짜 API를 #172 계약 이름으로·`manage-fields.e2e.ts`), #294(2026-12-12, 가짜 API를 #280·#295·#330 계약으로, ★ 없음), #291(2026-12-14, 초대 시트 "공유하기" `invite-share.e2e.ts`), #357(2026-12-15, 공유 결과 표 `invite-share.e2e.ts`·`share-device.ts`). 상태: #294·#291·#357 바뀐 부분은 구현 전(실패가 정상).

# 인수 테스트: 흐름 04 — 시즌 만들기 4단계, 만든 뒤 초대 시트, 시즌 주인 머리, 시즌 관리, 닫기·지우기

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).
계정 삭제 화면은 `../account-delete/`(같은 가짜 API를 쓴다).

명세: `docs/design/flows.md` 0-13·0-14·0-15·4절(화면 순서 1·5, 분기표 "처음 온 사람 × 시즌 만들기")·5·6("공개 시각과 시간대", "공개일 바꾸기")·7("공개일 질문 기본 문장")·10·10-B·10-C,
`design/current/flow-04-season.md`("화면 목록과 상태", "문구", "기존 시안과 다른 점"), `docs/content/questions/christmas-2026.md`·`relationship.md`,
계약 `contracts/seasons.md`(#172, #280 "시즌 관리", #295 "질문 구역과 순서", #330 "지난 시즌 전환 간격")·`answers.md`(시즌 요약 participants, #280 효과)·`auth.md`("웹 세션"), `docs/architecture/web-client.md` 1-2(`/seasons/new`, `/i/{code}/manage`).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npm run test:e2e -- tests/acceptance/flow-04` | 이 폴더 e2e 전부(데모 경로 켠 빌드 `build-demo/`를 preview로 띄움) |
| `npm run test:e2e -- tests/acceptance/flow-04 tests/acceptance/account-delete --project chromium-390` | 두 폴더, 한 프로젝트 |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=/usr/bin/google-chrome`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- `playwright.config.ts`의 `acceptance/**/*.e2e.ts`가 이 폴더를 줍는다. 설정은 고치지 않았다.
- CI 목록(`tests/rules/ci-steps.test.ts`, ci.yml `playwright test --list`)에 이 폴더 여섯 파일(`entry`, `create-steps`, `create-errors`, `after-create`, `manage`, `principles`)과 `account-delete/delete`를 더해야 한다(frontend-dev·PM 몫, 이 작업은 고치지 않았다).
- 구현이 없으면 테스트마다 기다림 한도까지 기다려 오래 걸린다. `--max-failures`로 줄인다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `page.route`로 API 주소(`VITE_API_BASE_URL`, 없으면 `https://api.retro.dogu.im`)의 모든 요청을 받는다. MSW에 기대지 않는다(운영과 같은 빌드).
- CORS 응답 헤더(요청 출처, `Allow-Credentials: true`, `Expose-Headers: Retry-After, X-Request-Id`)와 사전 요청(OPTIONS)을 준다. 로그인 상태의 상태 바꾸는 요청에 `X-Client: web`·`Origin`이 없으면 `403 forbidden`(auth 계약 CSRF). 흐름 01 가짜 API와 같은 규칙이다.
- 흐름 01 `fake-api.ts`·`helpers.ts`는 고치지도 import하지도 않았다. 필요한 부분을 본떠 이 폴더에 새로 썼다. `../../e2e/principles.ts`(48px·13px 검사)만 그대로 쓴다.
- 시계: `installApi`가 `page.clock.install({ time: NOW })`로 브라우저 시계를 서울 2026-12-08(화) 10:00에 둔다(시간은 흐른다). 가짜 API의 "지금"도 NOW + 흐른 실제 시간이다. 그래서 3단계 기본 공개일은 2026-12-25(금) 19:00 +09:00(`DEFAULT_REVEAL_AT`).
- 시간대 `Asia/Seoul`, 언어 `ko-KR`.
- 복사: 페이지보다 먼저 `navigator.clipboard.writeText`를 감싸고 `copy` 이벤트를 듣는다(`copiedTexts`). 어느 쪽으로 복사해도 잡힌다.
- 기기 날짜·시각 선택기: 화면에 `input[type=date]`·`input[type=time]`이 하나씩 있다고 본다(system.md 8-3, 시안 3-1. 터치 기기에서 칸이 줄을 덮는지는 `../date-time-touch/`가 본다, #746). 테스트는 값을 넣고 `input`·`change`를 보낸다(`setDateTime`).

## 가짜 API 모양

#294부터 모든 요청과 응답이 계약 그대로다. 계약에 없는 임시 이름(★)은 없다. 바꾼 것은 아래 "변경 기록".
검사 순서와 오류 코드는 계약의 "검사 순서"를 따른다. 테스트는 `api.on`으로 한 응답을 덮어 서버만 아는 거절(경쟁, 보이는 답 0 검사)을 만든다.

| 요청 | 가짜 응답 |
|---|---|
| `GET /auth/me` | 로그인 상태면 `200 {user: {id, phone: "+8210****5678"}}`(계약 `mask_phone` 모양. #399에서 옛 값 `"010-****-5678"`을 고침), 아니면 `401` |
| `POST /auth/otp/request` / `verify` | `202 {expires_in:180, resend_after:60}` / 맞는 인증번호 `123456`이면 `200`(웹 응답: token 없음 + 쿠키), 틀리면 `400 invalid_code` |
| `POST /me/icon-candidates`, `GET/POST /me/profile` | 후보 8개 / 닉네임 + 아이콘. 닉네임 없는 계정만 `201`, 있으면 `409 profile_exists` |
| `POST /seasons` | 계약(#172 `visibility`·`question_set`, 질문 항목은 문자열 또는 `{text, answer_phase, zone}`). #295: 문자열·`zone` 없음·`null`은 `"present"`, 구역 값이 아니거나 공개 전 질문의 구역 순위가 줄면 `400 invalid_questions`, 공개일 질문의 `zone`은 무시하고 `null`. 공개 전 질문 1–30개, 공개일 질문 0–3개, 각 글 최대 200자(#296). `201 {season: SeasonDetail}`, 새 코드 `H8PX-2KQN` |
| `GET /season-options` | 계약 표 그대로(`question_sets` 넷, 세트 질문은 `{text, zone}` 객체 #295, `default_reveal_time: "19:00"`, `time_zone: "Asia/Seoul"`). 로그인 필요 없음 |
| `GET /seasons`, `GET /seasons/{id}` | 이 계정이 주인인 시즌만. SeasonDetail 키는 정확히 계약대로: `visibility`, `question_set`, `contribute_closes_at`(#737: 시즌 주인이 정한 시각과 공개 시각 중 이른 것, 정하지 않으면 공개 시각), `past_season_at`(공개 + 전환 간격, 기본 14일), `closed`, `others_answered`, 질문 일곱 키(`zone`, `archived`, `has_answers` 포함, 지운 질문 없음). `people`은 없다. `stage`는 `past_season_at`으로 정한다 |
| `GET /invites/{code}` | 링크 시즌이면 `InviteSeason`(질문 다섯 키 `zone` 포함, 보이는 질문만, `closed`, `people_count` = 함께한 사람 수), 혼자 시즌·없는 코드는 `404`. 공개 전에는 공개일 질문의 `text`가 `null`(#137) |
| `GET /invites/{code}/summary` | `{season, viewer: {is_owner, is_participant, reveal_seen}, summary}`. 시즌 주인이면 혼자 시즌도 열리고 `summary.participants`(닉네임 있는 주인 + 시드 `others`, 닉네임 코드 포인트 순, `is_me`)를 준다. 관리의 함께한 사람은 여기서 온다 |
| `PUT /seasons/{id}/reveal-at` | `404` → `409 season_revealed` → `409 season_closed` → `400 invalid_body` → `400 invalid_reveal_at`(지금 + 1시간 전, 365일 뒤). 보태기 마감·전환 시각 다시 계산(전환 간격 그대로) |
| `PUT /seasons/{id}/visibility` | `404` → `409 season_revealed` → `400 invalid_body` → `400 invalid_visibility` → `409 others_answered` |
| `PUT /seasons/{id}/past-season-at` | #330. `{past_season_at}` → `200 {season}`. `404` → `409 season_past` → `400 invalid_body` → `400 invalid_past_season_at`(오프셋 없음, 공개 + 1일 ~ + 90일 밖, 지금 + 1시간보다 이름 Q-330a). 공개 후·닫힌 시즌도 받는다 |
| `PATCH /seasons/{id}` | #280 이름 고치기. `{title}` → `200 {season}`. `404` → `409 season_past` → `400 invalid_body` → `400 invalid_title`(키 없음 포함). 다른 키(`past_season_at` 등)는 무시한다 |
| `POST /seasons/{id}/questions` | #280·#295. `{text, zone?}` → `201 {season}`, 그 구역의 끝 자리. `409 season_revealed` → `409 season_closed` → `400 invalid_body` → `400 invalid_question_text`(1–200자) → `400 invalid_zone` → `409 duplicate_question`(보이는 질문과 같은 글, 비교 키 Q5-17) → `409 too_many_questions`(보이는 공개 전 30개, 질문 행 200개) |
| `PATCH /seasons/{id}/questions/{qid}` | #280·#295. 키 묶음 `{text}`·`{archived}`·`{zone}`·`{text, zone}`·`{zone_index}` 중 하나(아니면 `400 invalid_body`). 글: `season_revealed` → `season_closed` → `question_locked`(보관·답 있음) → `invalid_question_text` → `duplicate_question`. 보관: 이미 보관 `200` → `reveal_question` → `last_question`. 다시 보이기: 이미 보임 `200` → `season_past` → `season_closed` → `too_many_questions`. 구역: `season_revealed` → `season_closed` → `reveal_question` → `question_locked`(보관, 또는 `text`가 있고 답 있음) → `invalid_question_text` → `invalid_zone` → `duplicate_question`, 바뀌면 새 구역 끝 자리. 순서: … → `question_locked`(보관) → `invalid_zone_index`. `question_holds_last_visible_answer`는 흉내 내지 않는다(`api.on`) |
| `DELETE /seasons/{id}/questions/{qid}` | #280. `404`(지운 질문 포함) → `409 reveal_question` → `409 last_question` → `200 {season}`. 지운 질문은 응답에서 빠지고 행·`position`은 남는다(#295 불변식) |
| `POST /seasons/{id}/close` / `reopen` | #280. 닫기: `409 season_past` → 이미 닫힘 `200`. 다시 열기: 열린 시즌 `200` → `409 season_revealed` |
| `DELETE /seasons/{id}` | #280. `409 others_answered` → `204` |
| `GET /me/delete/preview`, `POST /me/delete/otp`, `POST /me/delete` | accounts-delete 계약 그대로(`../account-delete/README.md`) |

시나리오 스위치(`installApi(page, options)`·`api.on(...)`):

| 스위치 | 뜻 |
|---|---|
| `loggedIn`, `nickname`, `isNewUser` | 로그인 상태 / 닉네임(null이면 짓기 전) / 인증 뒤 새 계정인가 |
| `seasons: SeedSeason[]` | 주인 시즌(또는 `foreign: true`면 남의 링크 시즌). `visibility`, `revealAt`(지난 값이면 공개 후), `pastSeasonAt`(기본 공개 + 14일, 지난 값이면 지난 시즌. 그 차이가 전환 간격), `closed`, `others`(함께한 사람 닉네임 → 시즌 요약 `participants`, `others_answered: true`), `othersAnswered`, `questions`(`q(text, zone, {archived, has_answers, phase})`), `title`, `code` |
| `deletePreview` | 미리 보기 응답 |
| `api.on('METHOD /경로 틀', fn)` | 한 경로를 덮는다(503, 끊김 `abort`, 429 + `retry-after`, 409 등). `undefined`를 돌려주면 기본 동작 |

## 구현이 맞춰야 할 공개 이름

셀렉터는 역할·접근 가능한 이름·입력 속성만 쓴다(`data-testid` 없음). 이름 칸의 "정함"은 대표 결정 문구, "원본"·"추천"은 시안 문구를 test-designer가 이름으로 쓴 것(바뀌면 이 표와 테스트를 함께 바꾼다), "TD"는 명세에 없어 test-designer가 정한 것.

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 첫 주소 | 새 시즌 만들기 | 버튼이나 링크 "새 시즌 만들기"(로그인한 사람만. 로그인 전은 `/seasons/new`를 직접 열어 만들기용 로그인 시트) | flows 1-C(#211, 12-05 Q0-5를 덮음) |
| 로그인 시트(만들기) | 한 줄 | 시트(`role=dialog`) 안 글 정확히 "만든 시즌을 다시 찾고 관리하려면 로그인이 필요해요." | 정함 12-06 8차 11 |
| 닉네임 짓기(만들기) | 주 버튼 | 버튼 "이 이름으로 시작하기"(정확히) | 정함 12-05 Q4-7 |
| 단계 제목 | 1·2·3단계 | `heading` 정확히 "무엇을 돌아볼까요?" / "질문 목록" / "공개일 · 시즌 이름" | flows 10 단계 표 |
| 1단계 | 카드 넷 | `role=radio` 넷, 이름이 차례로 "연말 회고"·"n일 챌린지"·"관계 회고"·"직접 짓기"로 시작. 고른 카드 `aria-checked=true`. 처음 골라진 것 연말 회고 | flows 10 "질문 세트 카드", 시안 1-1 `.tset[aria-checked]`(TD: radio) |
| 1단계 | n일 챌린지 | 이름 정확히 "n일 챌린지, 준비 중"(쉼표 뒤 공백 허용), `aria-disabled="true"`, 안에 글 "준비 중". 누르거나 Space를 눌러도 고름이 바뀌지 않는다 | 정함 12-06 12차 보충 |
| 1단계 | 관계 회고 설명 | 글 "곁에 있는 사람" | 정함 12-06 13차 |
| 단계 공통 | 다음 | 버튼 "다음"(정확히). 질문 0개여도 켜져 있다 | 시안, 12-06 11차 7 |
| 2단계 | 질문 줄 | `button` "{질문 글}, 열기". 자세한 것은 아래 "#737 시즌 주인의 질문 목록" | flows 10 "질문 목록 (12-24 #737 안 A)" |
| 2단계 | 열린 줄 | 줄 안에서 고친다(시트 없음). 버튼 "빼기"(확인 없이 바로 뺀다) | 같은 절 |
| 2단계 | 더하기 | 구역마다 버튼 "{구역}에 질문 추가하기" → 그 자리에 `textarea` 하나, 버튼 "추가하기"·"취소"(시트·구역 고르기 없음) | flows 10 "더하기 줄"(#737). |
| 2단계 | 30개 | 더하기 줄 셋 없음 + 글 정확히 "질문은 30개까지 둘 수 있어요. 하나를 빼면 다시 추가할 수 있어요." | flows 5 확정 표 |
| 2단계 | 0개로 다음 | 글이 있는 `role=alert` 하나(문구는 보지 않음) | flows 10 분기표(문구 content-writer) |
| 3단계 | 시즌 이름 | 라벨 "시즌 이름". 빈 칸·공백만으로 다음 → `role=alert` + `aria-invalid="true"` | flows 10 분기표 |
| 3단계 | 날짜·시각 | `input[type=date]` 하나(`min`=오늘, `max`=오늘 + 365일, 서울 날짜), `input[type=time]` 하나 | system.md 8-3, 시안 3-1 |
| 3단계 | 공개일 질문 | 글 "공개일에 공개돼요"와 세트의 기본 문장 | 정함 12-04, 13차 |
| 4단계 | 누가 | `role=radio` 이름이 "링크가 있는 사람"·"나만"으로 시작(처음 링크), 버튼 "시즌 만들기" | flows 10 단계 표, 원본 |
| 만들기 실패 | 시트 | 글 "만들지 못했어요"가 든 `dialog`, 안의 버튼 이름 "다시 만들기" 또는 "다시 시도…", "닫기" | flows 10 분기표, 원본 |
| 하루 20개 | 시트 | `dialog`에 "{N}시간쯤"(N = ⌈Retry-After ÷ 3600⌉), 시각 없음 | 시안 4-4·PM 확인 8 |
| 만든 뒤 | 주소 | `/i/{새 코드}` | 이슈 #171 3 |
| 초대 시트 | 시트 | `dialog` 이름 "초대장 보내기"(#737, 앞 이름 "초대 링크 보내기"), 코드 글이 보임, "복사"가 든 버튼 둘(링크 → `…/i/XXXX-XXXX`, 코드 → `XXXX-XXXX`), 복사 뒤 "복사"가 든 `role=status` | 정함 0-15 이름, 11차 코드 보임 |
| 초대 시트(#291, #737) | 주 단추 | 시트 안 버튼 "초대장 보내기"(정확히, #737 카드 준비됨. 카드 실패·닫힌 시즌은 "공유하기"이고 `../invite-card/`가 본다), 카드 아래, "링크 복사"·"코드 복사" 위(#737 시안 A-1, 앞 판 #291은 맨 아래). "카카오" 글·버튼 없음. 누르면 `navigator.share({url: …/i/XXXX-XXXX})` 한 번. 공유 창이 없으면 `navigator.clipboard.writeText(주소)` + 링크 "복사"와 같은 토스트, 복사 실패면 링크 "복사" 실패와 같은 문구(`role=status` 또는 `alert`). `AbortError`면 토스트·알림·복사 없음 | 정함 0-15 "초대 시트 구성"(12-11 #291), 시안 5-1 |
| 마당 머리(주인) | 관리 / 공유 | 버튼 "관리"(정확히) / 버튼 "초대장 보내기"(정확히, #737). 같은 줄, 관리가 오른쪽. 혼자 시즌은 공유 없음. 주인이 아니면 관리 없음 | 정함 12-04 Q10-5, 0-14, 흐름 02 |
| 마당 머리(주인) | ←(#233) | 버튼이나 링크 "시즌 목록으로"(정확히). 이름은 `aria-label` | season-head-icons.md 4절, C-198c |
| 머리 아이콘(#233) | 그림 | 아이콘만 있는 버튼(48×48) 안 svg 하나: `viewBox="0 0 7 7"`, 21×21, 칸 그림이 5절 원본(←·공유·×), `shape-rendering` crispEdges, fill = `currentColor`, 선 없음, `aria-hidden="true"`. 장면 위: 흰색 + svg~버튼 사이 `drop-shadow(2px 2px 0 var(--ink))` 하나. 종이 위: `--ink`, 그림자 없음. 관리·질문 다듬기·만들기 머리는 화면 위 56px 안의 아이콘만 있는 버튼으로 찾는다(이름 글은 보지 않음) | C-198a, D-198a A, D-198b 가 |
| 시즌 관리 | 주소 / 제목 | `/i/{code}/manage` / `heading` "시즌 관리" | web-client.md 1-2, flows 10-B |
| 시즌 관리 | 줄 | 고칠 수 있는 줄은 이름이 "시즌 이름"·"질문"·"공개일"·"공개일 질문"·"누가"로 시작하는 버튼. 고칠 수 없는 줄은 버튼이 아니다(흐린 버튼도 아님) | flows 10-B 표, 시안 C-1·C-3 |
| 시즌 관리 | 전환일 줄(#194) | 이름이 "답 받는 기간"으로 시작하는 버튼, 줄 글에 전환 날짜("1월 8일" 꼴, 서울, `SeasonDetail.past_season_at`). 지난 시즌(지금 ≥ `past_season_at`, 공개 + 14일이 아님 #330)이면 버튼이 아니다 | 추천(flows 10 "화면 이름" 1), flows 10-B |
| 전환일 시트 | 날짜·시각 | `input[type=date]` 하나(`min` = 공개 날짜 + 1일, `max` = 공개 날짜 + 90일, 서울 날짜), `input[type=time]` 하나, 버튼 "저장". 칩 없음 | flows 9 Q9-1, 10-B, 시안 C-10·3-1 |
| 시즌 관리 | 초대 | 버튼 "초대장 보내기"(정확히, #737. 혼자 시즌은 없음) | 0-15 |
| 시즌 관리 | 함께한 사람 | `role=list`의 `listitem`, 나 먼저 → 가나다순 | 시안 C-1 |
| 시즌 관리 | 맨 아래 | 버튼 "시즌 지우기" / "답 받기 멈추기" / "답 다시 받기"(정확히) 중 상태에 맞는 것 | flows 10-C |
| 관리 시트 | 저장 | 시트 안 버튼 "저장"(정확히) | 추천(시안 C-6–C-10) |
| 질문 목록(관리) | 제목 / 정리 | `heading` "질문 목록" / 질문 시트 안 "보관"이 든 버튼, "지우기"가 든 버튼 → 확인 시트 버튼 "지우기"·"그대로 두기" / 보관한 질문 "다시 보이기"가 든 버튼 | 추천(시안 C-11–C-16), flows 5 |
| 질문 목록의 열린 줄(관리, #737) | 구역 / 글 / 저장 | 아래 "#737 시즌 주인의 질문 목록"의 공개 이름 표 | flows 10 같은 절 |
| 질문 목록(만들기 2단계·관리, #737) | 줄·열린 줄·더하기 줄 | 아래 "#737 시즌 주인의 질문 목록"의 공개 이름 표 | flows 10 "질문 목록 (12-24 #737 안 A)" |
| 마지막 질문 | 안내 | `dialog` 안 "시즌 지우기"가 든 버튼 | 시안 C-15 |
| 시즌 지우기 | 확인 | `dialog` 안 버튼 "지우기". 409 `others_answered`면 `dialog` 안 버튼 "답 받기 멈추기"(C-19) | flows 10-C, 시안 C-18·C-19 |
| 답 받기 멈추기 | 확인 | `dialog` 안 버튼 "답 받기 멈추기" + "그대로 두기", "지우기" 없음. 닫으면 `/i/{code}` + 토스트 | flows 10-C, 시안 C-17 |

## 문구: 정확히 보는 것과 구조로 보는 것

- 정확히(글자 그대로): 로그인 시트 한 줄(12-06 8차 11), "이 이름으로 시작하기", "n일 챌린지, 준비 중", "곁에 있는 사람", 30개 문장(flows 5 확정 표), "공개일에 공개돼요", 공개일 질문 기본 문장 둘, 질문 세트 문장(content 파일), "링크가 있는 사람"·"나만", "시즌 관리"·"답 받기 멈추기"·"시즌 지우기"·"답 다시 받기", "초대장 보내기"(#737).
- 구조로만(역할·있음·요청): 질문 0개 오류, 시즌 이름 빈 칸 오류, 지난 시각 오류, 1시간 안 오류, 만들기 실패·하루 20개 시트의 문장(길이 "{N}시간쯤"만 봄), 복사 토스트, 확인 시트 제목·설명(닫기·지우기·질문 지우기·마지막 질문), 저장 토스트, 지운 뒤·닫은 뒤 토스트. 모두 content-writer·추천 문구다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `fake-api.ts` | 위 가짜 API, CORS·CSRF, 시계, 복사 기록 |
| `helpers.ts` | 셀렉터, 세트 문장, 단계 따라가기, 날짜 넣기, 진행 표시 없음 검사 |
| `entry.e2e.ts` | 첫 주소 "새 시즌 만들기": 로그인 전 → 시트 한 줄(남기기 한 줄 아님), 새 계정 → "이 이름으로 시작하기" → `/seasons/new` 1단계·토스트 없음, 쓰던 계정 → 짓기 없이 1단계, 로그인 뒤 → 시트 없이 1단계 |
| `create-steps.e2e.ts` | (#294) 세트 질문·구역·공개일 질문은 `GET /season-options`에서 온다, 만들기 요청의 구역 순위가 줄지 않는다. 카드 넷 순서·설명, 처음 연말 회고, n일 챌린지 비활성(이름·`aria-disabled`·눌러도·Space도 그대로), 진행 막대·단계 번호 없음(네 단계), 세트별 질문(연말 6·관계 6), 0개 오류 → 더하면 사라짐, 더하기 기본 오늘·구역 맨 끝(요청 순서), 유니코드 코드 포인트 200자에서 멈춤·200자 보냄, 30개 문장 ↔ 29개 버튼, 만들기 중 빼기는 확인 없음, 이름 빈 칸·공백만 오류, 기본 19:00 서울(요청 시각), 날짜 `min`·`max`, 칩·달력·n밤·색 없음, 지난 시각 오류, 고른 시각 그대로, 세트별 공개일 질문, 처음 "링크가 있는 사람", 요청 본문(`visibility`·`question_set`·`zone`·`after_reveal` 하나), 나만 → `private`, 두 번 눌러도 한 요청 |
| `reveal-questions.e2e.ts` | (#296) 만들기의 공개일 질문 기본 문장, 더하기·고치기·빼기·세 개 상한, 저장 순서, 빈 목록과 고친 글을 세트 변경 뒤에도 유지, 이미 저장한 공개일 질문 네 개 표시와 질문 ID별 글 고치기 |
| `create-errors.e2e.ts` | 503·끊김 → 실패 시트, 자동 재시도 없음, 다시 → 같은 본문 → `/i/{새 코드}` / 닫아도 4단계에 남음 / 429(7200·86400·3601) → "{N}시간쯤", 시각 없음 |
| `after-create.e2e.ts` | 링크 시즌 → 초대 시트(코드 보임, 숫자 없음), 링크·코드 복사, 나만 → 시트·공유 없음(GET /seasons로 찾음), 주인 머리 공유·관리 자리, 공유 → 같은 시트, 관리 → `/manage`, 혼자 시즌 공유 없음, 주인 아니면 관리 없음, 마당 인원 수 없음, 남의 시즌 관리 주소 |
| `invite-share.e2e.ts`(#291) | `invite_sheet_has_no_kakaotalk_button_or_text`: 카카오 버튼·링크·글 없음 |
| `invite-share.e2e.ts`(#291 → #737) | `main_button_is_below_the_card_and_above_both_copy_buttons_and_visible_at_390_and_360`: 카드 < 초대장 보내기 < 링크 복사·코드 복사(y, 시안 1224 10절 A-1 "링크·코드 복사는 아래 보조"), 390·360 폭 화면 안에 다 보임. 앞 판(#291)은 "공유하기"가 맨 아래였다 |
| `invite-share.e2e.ts`(#291) | `share_opens_the_device_share_sheet_once_with_the_invite_address_and_no_copy_or_toast`: 만든 직후 시트, `share` 한 번·url `/i/{코드}`·글에 숫자 없음, 복사·토스트·페이지 오류 없음 |
| `invite-share.e2e.ts`(#291) | `closing_the_device_share_sheet_shows_nothing_copies_nothing_and_keeps_the_invite_sheet`: `AbortError` → 토스트·알림·복사·페이지 오류 없음, 시트 그대로 |
| `invite-share.e2e.ts`(#291) | `share_from_the_owner_yard_head_sheet_also_opens_the_device_share_sheet_with_the_invite_address`: 머리 공유 버튼 → 시트만 열림(`share` 0번) → 공유하기 → `share` 한 번 |
| `invite-share.e2e.ts`(#291) | `share_from_the_manage_invite_row_sheet_also_opens_the_device_share_sheet`: 관리 "초대 링크 보내기" → 시트만 열림 → 공유하기 → `share` 한 번 |
| `invite-share.e2e.ts`(#291) | `without_device_share_the_address_is_copied_and_the_same_toast_as_link_copy_shows`: `share` 없음 → 주소 복사, 링크 "복사" 토스트와 같은 글, 시트 그대로 |
| `invite-share.e2e.ts`(#291) | `without_device_share_a_failed_copy_shows_the_copy_failure_message_and_keeps_the_sheet`: `share` 없음 × 복사 실패 → 링크 "복사" 실패와 같은 문구(성공 문구 아님), 시트 그대로 |
| `share-device.ts`(#357) | 가짜 기기: `navigator.share`(resolve·abort·notAllowed·pending·none), 클립보드 API(api·apiBlocked·apiMissing·fail), 복사 대체 `execCommand('copy')`(copy 이벤트 `clipboardData` 또는 선택한 글을 적는다). 토스트를 모으는 손잡이. `../flow-02/head-share.e2e.ts`도 쓴다 |
| `invite-share.e2e.ts`(#357) | `share_copies_the_address_and_shows_the_same_toast_as_link_copy__{no-share-sheet-clipboard-api-refused-fallback, no-share-sheet-clipboard-api-missing-fallback, share-refused-not-allowed-clipboard-api, share-refused-not-allowed-fallback}`: 주소 한 번 복사(대체 포함), "링크를 복사했어요" 하나, 같은 조건의 링크 "복사"와 같은 주소·같은 토스트 |
| `invite-share.e2e.ts`(#357) | `when_share_and_both_copies_fail_one_copy_failed_toast_shows_and_the_sheet_stays__{no-share-sheet, share-refused-not-allowed}`: `copyFailed` 문장 정확히 하나, 복사 없음, 시트 그대로, 링크 "복사" 실패와 같은 문장 |
| `invite-share.e2e.ts`(#357) | `copy_failed_says_long_press_so_the_link_address_text_can_be_selected`: 링크 상자 주소 글자와 조상에 `user-select: none` 없음 |
| `invite-share.e2e.ts`(#357) | `cancelled_shows_no_toast_and_does_not_fall_back_to_copy_even_when_copy_would_work`, `second_press_while_the_share_sheet_is_open_is_ignored_without_a_false_failure_toast_then_settles_{resolve,abort,notAllowed}`, `share_button_works_again_after_the_result`: 열린 동안 다시 눌러도 `share` 한 번·토스트 없음, 결과 뒤 다시 눌림 |
| `pixel-icons.e2e.ts`(#233) | 시즌 주인 머리 ←("시즌 목록으로")·공유: 픽셀 그림·흰색·2px 먹 그림자, 같은 줄. 시즌 관리 ←, 관리 · 질문 다듬기 ←(머리 아이콘 하나), 만들기 1단계 × 하나, 2단계 ←·× 둘: 픽셀 그림·먹·그림자 없음. 재는 손잡이는 `pixel-icon.ts`(그려진 칸을 `isPointInFill`로 잼, `<path>`·`<rect>` 어느 쪽이든 같다) |
| `manage.e2e.ts` | (#294) 함께한 사람은 시즌 요약 `participants`에서, 답 달린 질문 시트는 글 잠금·구역 열림, 구역만 바꾸면 `{zone}`만·새 구역 끝, 글 고치기 본문, `question_locked` 거절에 시트 남음, 공개 후·닫힌 시즌은 구역 고르기 없음, 보관·지우기 본문 `{archived}`만, `question_holds_last_visible_answer` 한 줄(누구·몇 명 없음). 상태별 줄·맨 아래(공개 전·남의 답·공개 후·닫힘 전/후·혼자 전/후), 함께한 사람 순서·숫자·번호 없음, 긴 이름 그대로, 공개일 1시간 안 오류 → 뒤 시각 저장, 서버 거절, 누가 바꾸기 둘·그사이 남김 거절, 질문 지우기 확인(그대로 두기 → 요청 없음), 지우기 요청, 마지막 질문 → 시즌 지우기 안내, 답 있는 질문·공개 후 고치기 없음, 보관 30개 ↔ 29개, 보관 요청, 시즌 지우기 확인 → 요청, 지우는 사이 남김 → 닫기 확인 → 닫기 → 마당, 닫기 확인 버튼, 다시 열기. #191: 시즌 이름 시트 빈 칸 → 요청 없음·칸 아래 오류 한 문장, `400 invalid_title` → 빈 이름 문구와 다른 한 문장·적은 값 그대로·시트 남음(문구는 글자로 보지 않음), 공개 전 `text: null`에도 주인 마당·관리가 깨지지 않음(관리 "공개일 질문"은 SeasonDetail 문장) |
| `mock-reveal-question.test.ts` | (vitest, #191) 개발용 MSW 모의: 만든 링크 시즌의 `GET /invites/{code}`·`summary`가 공개 전 공개일 질문 `text: null`, 1밀리초 전 `null`·공개 시각부터 문장, before_reveal 문장은 그대로. `src/mocks/handlers`를 import해 응답만 본다 |
| `manage-fields.e2e.ts` | (#294) 전환일은 `PUT /seasons/{id}/past-season-at`, 공개 후 지금 + 1시간 전 거절(Q-330a), `season_past` 거절, 지난 시즌은 `past_season_at`으로 판단(간격 5일·50일), 이름 고치기 `season_past` 거절, 질문 더하기 같은 글(화면·서버). (#194) 관리의 이름 고치기(저장 요청 본문 `{title}`만·화면·토스트, 40자, 41자는 보내지 않음, 공백만, 공개 후·닫힌 시즌 됨, 지난 시즌 잠김), 지난 시즌 전환일(줄에 `past_season_at` 날짜, 시트 `min`·`max`, 저장 본문 `{past_season_at}`만, 거절 시 시트 남음, 공개일을 바꾸면 응답의 새 전환일, 공개 후·닫힌 시즌 됨, 지난 시즌 잠김), 질문 더하기(기본 오늘·구역 맨 끝, 본문 `{text, zone}`만, 빈 글·유니코드 코드 포인트 200자 상한, 30개 문장, 보태기 마감 뒤에도 됨, 닫힌 시즌 없음, 실패 시 글 남음) |
| `principles.e2e.ts` | 네 단계·더하기 시트·초대 시트·관리·공개일 시트: 48px·13px·자리표시자 없음, 관리에 숫자 없음 |
| `question-drag.e2e.ts` | (#737) 만들기 2단계·관리 질문 목록의 순서: 길게 눌러 끌기(손가락), "위로·아래로 옮기기", 고친 열린 줄에서 옮기기, 실패·요청 중, 마우스는 끌지 않음 |
| `question-list.ts`(#737) | 질문 목록의 손잡이·문구(가안은 `COPY` 한 곳)·손가락 몸짓. `../create-polish/`의 목록 시험도 쓴다 |

## 명세를 읽은 방법

- #294부터 모든 칸에 계약이 있다. 공개일 질문의 `zone`은 `null`이다(Q-295a). 만들기 요청에서 공개일 질문 항목의 `zone`은 서버가 무시하므로 보지 않는다.
- 순서 바꾸기는 `question-drag.e2e.ts`가 본다(#737).
- 혼자 시즌 주인의 마당: `GET /invites/{code}`가 `404`이므로 `GET /seasons`의 `invite_code`로 찾는다(#171). 테스트는 "링크를 열 수 없음"이 아니고 머리에 "관리"가 있음을 본다.
- "고칠 수 없는 줄은 › 없이 값만"(시안 C-3)과 "흐린 버튼은 두지 않는다"(flows 10-B)를 "그 줄 이름의 버튼이 없다(꺼진 버튼도 없다)"로 읽었다.
- 시즌 주인 질문 시트의 "지우기"는 `dialog` 안 이름에 "지우기"가 든 첫 버튼("이 질문 지우기")으로 누른다. 마지막 질문은 확인 시트를 거치든 아니든 끝에 "시즌 지우기"가 든 버튼이 있는 시트가 나오면 된다.
- (#291) `navigator.share`·`canShare`·클립보드는 `invite-share.e2e.ts`의 `fakeDevice`가 `installApi`의 복사 기록 뒤에 `addInitScript`로 갈아 끼운다. 공유 창 없음은 `Navigator.prototype`에서 `share`·`canShare`를 지운다. 복사 실패는 `writeText`가 `NotAllowedError`로 거절하고 `execCommand`가 `false`다.
- (#291) "지금 복사 문구 그대로"·"지금의 복사 실패 문구"는 글자로 보지 않고, 새로 연 페이지에서 링크 "복사"가 같은 조건에서 띄운 글과 같은지 본다. 토스트가 시트 DOM 안에 있는지는 보지 않는다(페이지의 `role=status`·`alert`).
- 원칙 검사(48px)는 보이는 입력칸을 모두 잰다. 기기 선택기용 숨은 `input`은 크기 0이거나 `aria-hidden` 안이거나 보이지 않아야 걸리지 않는다.

## 변경 기록 (acceptance-change)

### #194 (2026-12-10, test-designer): 가짜 API를 seasons 계약 #172 이름으로

계약 `docs/architecture/contracts/seasons.md` #172 절(서버 PR #182 머지됨)에 맞췄다. 계약에 없는 관리 요청은 임시 이름(★) 그대로 두고 `fake-api.ts`에 주석으로 표시했다.

| 임시(#171) | 계약(#172) | 바꾼 곳 |
|---|---|---|
| SeasonDetail `transition_at` | `past_season_at` | `fake-api.ts` SeasonDetail, 시드 `pastSeasonAt` |
| (없음) | SeasonDetail `contribute_closes_at`(= 공개 − 72시간) | `fake-api.ts` |
| ★`PATCH /seasons/{id}` `{reveal_at}` | `PUT /seasons/{id}/reveal-at` `{reveal_at}` | `fake-api.ts`, `manage.e2e.ts` "changing the reveal date" 두 테스트(본문 키가 `reveal_at` 하나인지·PATCH 없음을 더 본다, 거절 테스트는 요청이 갔는지 본다) |
| ★`PATCH /seasons/{id}` `{visibility}` | `PUT /seasons/{id}/visibility` `{visibility}` | `fake-api.ts`, `manage.e2e.ts` "who can enter" 세 테스트(본문을 `toEqual`로, 거절 테스트는 PUT이 갔는지 본다) |
| ★`PATCH /seasons/{id}` `{transition_at}` | ★`PATCH /seasons/{id}` `{past_season_at}`(계약 없음, 응답 이름에 맞춘 임시) | `fake-api.ts` |
| ★`POST /seasons` `visibility`·`question_set` | 계약 그대로(그 밖의 값 `400 invalid_visibility`·`invalid_question_set`) | `fake-api.ts` |
| ★`POST /seasons` 질문은 객체만 | 문자열 항목도 받음(answers 계약). ★`zone`은 그대로 임시 | `fake-api.ts` |
| (없음) | `GET /season-options` | `fake-api.ts`(계약 표 그대로) |

그대로 둔 임시 이름(★, 계약 없음): `PATCH /seasons/{id}` `{title, past_season_at}`, 질문 `zone`·`archived`·`has_answers`, SeasonDetail `closed`·`others_answered`·`people`, `POST/PATCH/DELETE /seasons/{id}/questions…`, `POST /seasons/{id}/close`·`reopen`, `DELETE /seasons/{id}`, 오류 `season_closed`·`season_past`·`invalid_past_season_at`·`too_many_questions`·`question_locked`·`last_question`.
`manage.e2e.ts`의 #191 절(이름 고치기 오류)과 #137 절은 고치지 않았다(이름 고치기는 여전히 임시 PATCH).

### #294 (2026-12-12, test-designer): 가짜 API를 seasons 계약 #280·#295·#330과 answers 시즌 요약에 맞춤

계약 `contracts/seasons.md` #280(PR #311), #295·#330(PR #331 계약, #343 구현)에 맞췄다. ★ 임시 이름은 모두 없어졌다.

| 전(★) | 계약 | 바꾼 곳 |
|---|---|---|
| ★`PATCH /seasons/{id}` `{past_season_at}` | `PUT /seasons/{id}/past-season-at` `{past_season_at}`(#330). PATCH의 `past_season_at`은 무시 | `fake-api.ts`, `manage-fields.e2e.ts` 전환일 테스트 |
| ★`PATCH /seasons/{id}`에 `reveal_at`·`visibility`·`transition_at`이 있으면 `400 invalid_body` | 다른 키는 무시, `title` 없으면 `400 invalid_title`(#280) | `fake-api.ts`, `src/mocks/owner.test.ts` |
| ★SeasonDetail `people` | 없음. 함께한 사람은 `GET /invites/{code}/summary`의 `participants`(answers) | `fake-api.ts`, `manage.e2e.ts` 함께한 사람 테스트에 요약 요청 확인 |
| ★질문 `zone` | #295 `zone`(공개일 질문 `null`), InviteSeason에도 | `fake-api.ts` |
| ★`PATCH .../questions/{qid}` `{text?, zone?, position?, archived?}` | 키 묶음 다섯 중 하나(#295), 구역만 바꾸면 `{zone}` | `fake-api.ts`, `manage.e2e.ts` 보관·다시 보이기 본문 `toEqual` |
| `400 invalid_questions`(질문 더하기) | `400 invalid_question_text`, `invalid_zone`, `409 duplicate_question`(#280·#295) | `fake-api.ts` |
| 답 달린 질문은 고치기 시트에 글 칸 없음(구역도 없음) | 글만 잠그고 구역은 연다(Q-295c B, flows 5) | `manage.e2e.ts` `../create-polish/edit-manage.e2e.ts` `the_text_of_an_answered_question_is_locked_…`(12-25에 옮김)(옛 `editing_is_offered_only_for_unanswered_questions_before_reveal`) |
| `GET /season-options` 질문 문자열 | `{text, zone}` 객체(Q-295d) | `fake-api.ts`, `../flow-01c/fake-api.ts`, `../flow-14/fake-api.ts` |
| 공개일 바꾸기 `invalid_body`가 `season_closed`보다 먼저 | `season_closed`(3a)가 먼저(#280) | `fake-api.ts` |
| `stage`·지난 시즌 = 공개 + 14일 | `past_season_at`(공개 + 전환 간격, #330) | `fake-api.ts` |
| 지운 질문 행을 목록에서 지우고 번호를 다시 매김 | 응답에서만 빠지고 `position`은 남는다(#295 불변식) | `fake-api.ts` |

### #296 공개 전 질문과 공개일 질문의 개수 및 글자 수

시즌 만들기 질문 한도는 공개 전 1–30개와 공개일 0–3개를 따로 센다. 만들기와 관리의 질문 글은 유니코드 코드 포인트 200자까지 받는다. 근거는 seasons 계약의 만들기·질문 더하기·글 고치기와 흐름 7·10이다.

### #357 (2026-12-15, test-designer): 공유 결과 표

flows 0-15 "공유 결과 표(#357)"를 `invite-share.e2e.ts`에 더하고 가짜 기기 `share-device.ts`를 새로 뒀다. #291 테스트는 그대로 둔다. 주인 아닌 마당 머리는 `../flow-02/head-share.e2e.ts`. 상태: 구현 전(복사 대체·거절 뒤 복사·열린 동안 다시 누름 테스트가 실패하는 것이 정상).

### ~~#674 ≡ 손잡이~~, ~~#675 편집 모드~~ (2026-12-22)

12-24 #737 안 A가 덮었다. 지금 규칙과 시험은 아래 "#737 시즌 주인의 질문 목록"이다.

### #737 (2026-12-24, test-designer): 보태기 마감을 시즌 주인이 정함

seasons 계약 "보태기 마감 정하기 (#737)"이 72시간 계산을 덮었다. 화면 시험은 `../contribute-737/`에 있다.

| 바꾼 것 | 이유 |
|---|---|
| `fake-api.ts`: `contributeClosesAt(reveal, deadline)`, `SeedSeason.contributeDeadline`, `PUT /seasons/{id}/contribute-closes-at`, `POST /seasons`의 `contribute_closes_at`, 질문의 `added_by_nickname`(보탠 질문의 글 고치기는 `409 question_locked`), 요약의 새 키 | 계약의 새 모양 |
| `manage-fields.e2e.ts` `owner_can_still_add_after_the_contribute_deadline_before_reveal` | 마감이 지난 상태를 공개 − 72시간 대신 `contributeDeadline`으로 만든다. 기대는 그대로다 |
| `helpers.ts` `manageRow(p, '질문')` | 새 줄 "질문 추가하기"를 함께 잡지 않게 뺀다 |

### #737 초대장 (2026-12-24)

초대 시트 제목·입구 이름·주 단추가 "초대장 보내기"로 바뀌었다(`invite-card-737.md` "0-15에서 바뀌는 것"). `helpers.ts`의 `inviteSheet`·`shareButton`, `invite-share.e2e.ts`의 주 단추 이름을 바꾸고, 시트를 연 뒤 카드 미리보기(`img`, 이름에 "초대장")를 기다린다. `share-device.ts`와 `invite-share.e2e.ts`의 가짜 기기는 `canShare`가 파일이 든 데이터에 false(링크 공유)라 0-15 표 줄을 그대로 본다. 파일 공유·카드 실패·닫힌 시즌은 `../invite-card/`.

### #737 시즌 주인의 질문 목록 (2026-12-25, test-designer)

명세: `docs/design/flows/10-season-manage.md` "질문 목록 (만들기 2단계·관리, 12-24 #737 안 A)", 문구 표, 시험 1–50. 문구 `docs/content/737f-season-manage-copy.md`. 계약 `seasons.md`.
파일: 순서 = `question-drag.e2e.ts`(순), 만들기 = `../create-polish/edit-create.e2e.ts`(만), 관리 = `../create-polish/edit-manage.e2e.ts`(관), 두 번 누름 = `../create-polish/list-double-press.e2e.ts`(두). 만들기와 관리에서 같은 성질은 `create_`·`manage_`로 나란히 돈다.

구현이 맞춰야 할 공개 이름:

| 것 | 이름 | 근거 |
|---|---|---|
| 닫힌 줄 | `button` "{질문 글}, 열기" | 정함 |
| 열린 줄의 글 칸 | `textarea`. 잠기면 고칠 수 있는 `textarea`가 없다 | 정함(글 칸) |
| 구역 | `radio` "지난날"·"오늘"·"다가올 날". 공개 후·닫힌·지난 시즌은 누를 수 있는 radio가 없다 | 만들기·관리의 앞 이름 그대로 |
| 열린 줄 단추 | "저장", "접기", "위로 옮기기"·"아래로 옮기기"(가안), 만들기 "빼기", 관리 "보관하기"·"지우기" | 정함·가안 |
| 더하기 줄 | `button` "{구역}에 질문 추가하기" → "추가하기"·"취소". 더한 뒤 `role=status` "질문을 추가했어요" | 문구 표 16 |
| 밀린 줄의 단추 | `button` "{질문 글} 빼기"·"{질문 글} 지우기"·"{질문 글} 보관하기". 밀리지 않은 동안 접근성 트리와 Tab에 없다 | 정함(시험 37) |
| 시트 | `dialog` 또는 `alertdialog`, 이름은 "이 질문을 지울까요?"·"고친 내용을 버릴까요?"·"마지막 질문은 뺄 수 없어요" | 문구 표 |
| 토스트·옮김 알림 | `role=status` 또는 `role=alert`. 칸 아래 오류는 `role=alert` | 앞 규칙 그대로 |

시험 문장 → 시험:

| 문장 | 시험 |
|---|---|
| 1, 2 | (관) `deleting_by_{the_open_row,a_swipe_past_half,the_swiped_button}_asks_first_then_sends_one_delete` |
| 3, 25 | (관) `archiving_by_{…}_happens_at_once_and_undo_shows_it_again` |
| 4 | (만) `every_row_is_one_button_and_there_is_no_edit_mode_handle_or_minus`, (관) `rows_are_single_buttons_…` |
| 5, 35 | (만)(관) `dragging_left_with_a_mouse_reveals_nothing_and_the_guide_names_no_finger_gesture`, `the_guide_line_is_there_after_{leaving_and_coming_back,a_reload}` |
| 6 | (순) `…_by_keyboard_focus_stays_on_the_move_button_and_goes_to_the_other_one_at_the_end` |
| 7 | (순) `…_holding_and_dragging_with_a_mouse_never_moves_a_row` |
| 8 | (순) `…_move_down_in_the_open_row_moves_it_one_place_and_keeps_it_open`, (만) `the_open_row_has_…`, (관) `an_unanswered_question_has_…` |
| 9 | (순) `…_long_press_then_drag_moves_the_row_and_stores_the_order` |
| 10 | (순) `…_a_short_press_opens_the_row_and_a_long_press_without_moving_does_not`, `…_moving_before_the_long_press_threshold_does_not_lift_the_row` |
| 11 | (순) `…_a_drag_into_another_zone_stops_at_the_end_of_its_own_zone`, `…_a_drag_up_into_another_zone_…` |
| 12 | (순) `a_dragged_row_stays_at_the_dropped_place_until_the_answer_and_then_{fails,succeeds}__motion_{no-preference,reduce}` |
| 13 | (순) `…_first_row_has_no_up_last_row_has_no_down_and_a_lone_row_has_neither` |
| 14 | (순) `move_sends_only_zone_index_keeps_the_typed_text_and_save_then_sends_only_text` |
| 15 | (순) `a_failed_move_returns_the_row_and_keeps_it_open_with_the_typed_text` |
| 16 | (순) `a_failed_save_after_a_move_keeps_the_new_place_and_save_works_again` |
| 17 | (순) `…_folding_after_a_move_discards_the_text_and_the_zone_but_not_the_order` |
| 18 | 39–41과 같은 시험, (관) `pressing_another_row_with_an_edited_row_open_asks_…` |
| 19, 20 | (관) `the_text_of_an_{answered,contributed}_question_is_locked_…`, `only_a_contributed_row_shows_who_added_it_…`, `a_contributed_unanswered_question_is_deleted_by_swiping` |
| 21 | (관) `an_answer_that_arrived_meanwhile_locks_the_open_row_with_the_saved_text_and_keeps_the_zone`, `after_an_answer_locked_the_edited_text_folding_does_not_ask_to_discard` |
| 22 | (만) `removing_by_{…}_happens_at_once_and_undo_returns_the_row_to_its_place` |
| 23 | (만) `removing_every_row_leaves_three_add_rows_and_next_shows_one_error_that_undo_clears` |
| 24 | (관) "the last visible question" 묶음 |
| 26 | (관) `archiving_offers_undo_and_show_again_only_when_the_server_would_accept__{after_reveal,closed,closed_after_reveal,past_season}` |
| 27 | (관) `a_refusal_because_of_someones_only_answer_keeps_the_row_without_undo` |
| 28 | (관) `the_open_row_only_offers_archive_delete_and_fold_with_the_reason__…`, (순) `a_long_press_lifts_nothing_and_there_are_no_move_buttons__…` |
| 29 | (두) `a_second_{tap,mouse}_at_the_same_place_…`, `a_second_tap_at_the_swiped_button_deletes_nothing__…` |
| 30 | (두) `buttons_that_open_a_sheet_are_right_of_the_center_…`, `the_last_question_guide_has_its_season_button_left_of_the_center__…`, `swiped_buttons_are_right_of_the_center__…`, `pressing_remove_twice_on_an_edited_new_row_does_not_discard_it__…` |
| 31 | (두) "keyboard" 묶음 |
| 32 | (두) "one request for two presses" 묶음 |
| 33 | (관) `the_past_add_row_sends_text_and_zone_once_…`, `a_refused_add_keeps_the_field_and_the_text_with_one_line__…`, (만) `the_add_row_of_…` |
| 34 | (만) `thirty_rows_have_no_add_row_…`, (관) `thirty_visible_questions_have_no_add_row_…` |
| 36 | (만) `the_last_add_field_and_its_buttons_are_not_covered__{390,320}`, `the_last_open_row_and_its_buttons_are_not_covered__{390,320}` |
| 37 | (만) `closed_rows_expose_no_remove_button_to_the_tree_or_to_tab`, 밀면 있음은 `…_by_the_swiped_button_…` |
| 38 | (관) `tab_and_the_screen_follow_the_same_button_order`, (만) `tab_goes_text_zone_save_fold_move_then_remove_and_escape_folds` |
| 39, 40 | (만) `leaving_{an_edited_text,a_changed_zone,a_typed_add_field}_by_{fold,escape,another_row,an_add_row,next,back,quit,browser_back}_asks_once_and_keep_editing_keeps_it`, `quitting_after_a_saved_change_asks_to_discard_and_then_asks_to_stop_making_the_season`, `removing_an_edited_row_asks_first_…` |
| 41 | (관) `leaving_{an_edited_row,a_typed_add_field}_by_{the_head_arrow,browser_back}_asks_once_and_discard_goes_there` |
| "저장하지 않은 글이 있을 때"의 "가려던 곳으로 간다" | (만)(관) `discarding_after_browser_{back_two,forward}_lands_on_that_exact_history_entry` |
| 같은 절의 "마지막 질문은 안내 시트가 먼저" | (관) `{archive,delete}_on_an_edited_last_row_shows_only_the_guide_…`, `swiping_the_last_{unanswered,answered}_row_with_a_typed_add_field_…` |
| 42 | (관) `archiving_an_edited_row_asks_to_discard_first_…`, `swiping_another_row_to_archive_with_unsaved_text_…` |
| 43 | (관) `deleting_an_edited_row_shows_only_the_delete_sheet_…`, `deleting_another_row_by_swiping_keeps_the_unsaved_text` |
| 44 | (만) `leaving_an_unchanged_row_by_…_does_not_ask_to_discard`, (관) `leaving_with_an_unchanged_open_row_asks_nothing` |
| 45 | (관) `the_delete_sheet_cannot_be_closed_until_the_answer_and_then_{succeeds,fails}` |
| 46 | (순) `a_second_finger_on_another_row_is_ignored_while_the_first_row_is_held__{long_press_and_drag,swipe,tap}`(Chromium만) |
| 47, 48 | (순) `a_move_refused_by_{season_revealed,season_closed}_…`, (관) `a_save_refused_by_{…}_…`, `an_add_refused_by_{…}_…` |
| 49 | (관) `after_an_answer_locked_the_edited_text_folding_does_not_ask_to_discard`(이어서 지우기까지) |
| 50 | (관) `deleting_still_works_after_reveal`, `archiving_offers_undo_…__after_reveal` |

번호 문장이 없는 것: 같은 글 = 계약 "질문 비교 키"(만들기) → (만) `texts_that_differ_only_by_{a_plus_sign,letter_case,a_currency_sign,a_hyphen,a_fullwidth_question_mark}_…`. 요청 중 × 되돌리기 → (관) `while_an_undo_request_waits_another_row_cannot_be_saved`. 관리의 다른 줄·다른 더하기 줄로 떠남 → (관) `pressing_another_row_…`, `leaving_a_typed_add_field_for_{another_row,another_add_row}_…`.

없애거나 바꾼 옛 시험:

| 옛 시험 | 한 일 | 이유 |
|---|---|---|
| `question-drag.e2e.ts` 모두(#674·#675) | 새로 씀. 순서 저장, `{zone_index}`만, 다시 열어도 그대로, 구역을 넘지 않음, 실패면 되돌아감은 새 조작으로 옮김 | ≡·들기·화살표 키가 없어짐 |
| `../create-polish/edit-create.e2e.ts`·`edit-manage.e2e.ts` 모두 | 새로 씀. 되돌리기, 토스트 교체, 30개, 마지막 질문, 거절, 아무 줄 빼기 성질은 옮김 | 편집 모드·−·고치기 시트가 없어짐 |
| `manage.e2e.ts` "tidying questions" | 다시 보이기 하나만 남김. 나머지는 (관)이 같은 문장을 봄 | 고치기 시트가 없어짐 |
| `manage-fields.e2e.ts` "adding a question in manage" | 빈 글·200자·29개·마감 뒤·같은 글만 남기고 칸으로 바꿈. 요청 본문·자리·실패·30개·닫힌 시즌은 (관) | 더하기 시트가 없어짐 |
| `create-steps.e2e.ts` 2단계 | 더하기 줄·열린 줄 "빼기"로 바꿈. `add_sheet_starts_on_today_…`는 구역 고르기가 없어 "더하기 줄의 구역 끝"으로, `removing_a_question_while_creating_…`는 (만)으로 | 같음 |
| `../create-polish/step3-look.e2e.ts` 2단계·관리 "+ 질문 더하기" 둘 | 없앰 | 작은 단추가 구역마다의 더하기 줄로 바뀜 |
| `../feedback-737/season-manage-copy.e2e.ts` "question sheet lines" | 없앰. 문구 21·29–31은 (관) | 시트가 열린 줄로 바뀜 |
| `../contribute-737/deadline.e2e.ts` `owner_editing_the_text_of_a_contributed_question_…` | 없앰. (관) `the_text_of_an_contributed_question_is_locked_…` | 처음부터 잠김이 정해짐 |

보지 않는 것: 펜(`pointerType: pen`, Playwright가 내지 못함), 손가락 몸짓의 WebKit(CDP가 없음), 토스트가 떠 있는 시간, 끄는 중 스크롤, 들린 줄의 모양.
