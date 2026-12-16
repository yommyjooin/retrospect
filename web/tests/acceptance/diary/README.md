> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #281), 2026-12-11. #420(마지막 보이는 답 공개 전에도, 새 토스트 문장, 공개 전 마지막 답 확인 문장 없앰) 고침 2026-12-15, 구현 전. #360(질문 상태·닫힌 시즌) 더함 2026-12-15. #385(닫힌 시즌 나만 보는 답 저장·질문 보관 거절) 더함 2026-12-15. #397(닫힌 시즌 글쓰기 링크·거절 뒤 닫기) 더함 2026-12-15(`closed-writer.e2e.ts`, 구현됨 92ee687). 상태: #281·#360·#385 몫 구현됨(#385 `closed-save.e2e.ts`는 ba1b29a).

# 인수 테스트: 다이어리(`/diary`, 12/25 몫)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 계약 `contracts/diary.md`(`GET /me/diary`, `DiarySeason`·`DiaryAnswer`, 순서, 페이지 나누기와 "예외(db-reviewer 12-11)", "화면이 셀 수 있는 것"),
`contracts/answers.md`(`PATCH`·`DELETE /answers/{answer_id}` 검사 순서, `hide_problem`, `AnswerItem`), 요구사항 `docs/product/requirements/diary.md`,
`docs/design/flows/11-azit-diary.md` "다이어리", `docs/design/flows/03-answer.md` "나만 보기와 다시 남기기", `docs/design/flows/02-yard-before.md`(아래 탭),
시안 `design/current/diary-more.md`("화면 목록과 상태", "상태별 규칙", "문구").
#360: 계약 `contracts/diary.md` "질문 상태와 닫힌 시즌 (#322)"·"질문 상태와 닫힌 시즌의 경계"·Q-322a, `contracts/answers.md` "닫힌 시즌·보관한 질문 (#280)",
`docs/design/flows/05-questions.md` "보관·지우기를 했을 때 보이는 것", 요구사항 `diary.md` 분기표 2·3, 시안 3-1·3-4·3-5·4-5·4-6·4-7·4-13·4-14.
#385: 계약 `contracts/answers.md` "`PATCH` 검사 순서 표 (#353)"(⑤a `question_deleted`·`question_archived`, ⑤b `season_closed`, Q-322b·Q-322c), `contracts/diary.md` "화면이 셀 수 있는 것", 요구사항 `diary.md` 분기표 2·3, `docs/design/flows/03-answer.md` "질문이 그 사이 보관·지워짐", 시안 4-10·4-13·4-14·"문구".

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/diary --list` | 수집만(#397 `closed-writer` 13개 × 3 프로젝트를 더한다. #360 `question-state` 38개, #385 `closed-save` 20개 포함) |
| `npm run test:e2e -- tests/acceptance/diary --project chromium-390` | 이 폴더 e2e(데모 경로 켠 빌드 `build-demo/`를 preview로 띄움) |

- `PW_CHROMIUM_PATH`, `PW_PORT`는 흐름 04 README와 같다. 구현이 없으면 테스트마다 기다림 한도까지 기다린다. `--max-failures`로 줄인다.
- `playwright.config.ts`의 `acceptance/**/*.e2e.ts`가 이 폴더를 줍는다. 설정은 고치지 않았다.
- CI 목록(`.github/workflows/ci.yml` web-e2e의 `playwright test --list` 검사, `tests/rules/ci-steps.test.ts`)에 이 폴더 여덟 파일(`entry`, `list`, `actions`, `refusals`, `principles`, #360 `question-state`, #385 `closed-save`, #397 `closed-writer`)이 들어 있다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `page.route`로 API 주소(`VITE_API_BASE_URL`, 없으면 `https://api.retro.dogu.im`)의 모든 요청을 받는다. MSW에 기대지 않는다.
- 흐름 04 `fake-api.ts`를 본떠 새로 썼다(다른 폴더 파일을 import하지 않는다). `../../e2e/principles.ts`만 쓴다.
- CORS 헤더와 사전 요청(OPTIONS)을 준다. 로그인 상태의 상태 바꾸는 요청에 `X-Client: web`·`Origin`이 없으면 `403 forbidden`(auth 계약 CSRF).
- 브라우저 시계는 `NOW` = 2026-12-11 10:00(서울)에서 흐른다. 시간대 `Asia/Seoul`, 언어 `ko-KR`.

## 가짜 API 모양(계약 그대로)

| 요청 | 가짜 응답 |
|---|---|
| `GET /auth/me` | 로그인이면 `200 {user: {id, phone: "010-****-5678"}}`, 아니면 `401` |
| `GET /me/diary` | `200 {seasons: [DiarySeason], next_cursor}`. `DiarySeason` 키 여덟 개(#322 `is_closed`), `DiaryAnswer.question_state`는 `visible`·`archived`·`deleted`(시드 `questionState`, 기본 `visible`; 시즌 시드 `closed`, 기본 `false`. #360 테스트는 값을 늘 적어 넣는다). 계약 순서(지운 시즌 아닌 묶음 먼저, `reveal_at` 내림차순, `id` 오름차순). `revealed`는 응답 때 시각으로. `limit` 1–50(기본 20), 커서는 가짜가 정한 불투명 문자열 |
| `PATCH /answers/{answer_id}` | 계약 검사 순서(#353 "`PATCH` 검사 순서 표"): `404` → `400 invalid_body` → `400 invalid_answer_body` → `409 season_deleted` → ⑤a `409 question_deleted`(지운 질문, 요청 키와 상관없음) → ⑤a `409 question_archived`(보관한 질문에 `body` 키나 `is_private: false`) → ⑤b `409 season_closed`(닫힌 시즌에 `is_private: false`, 또는 `is_private` 키 없이 `body`를 보냈고 지금 보이는 답) → `409 solo_season`(값이 바뀔 때) → `409 last_visible_answer`(`hide_problem`). 성공 `200 {answer: AnswerItem}`. 닫힌 시즌의 나만 보는 답 `{body}`(저장)는 `200` |
| `DELETE /answers/{answer_id}` | `404` → `409 last_visible_answer`(`hide_problem`) → `204`. 닫힌 시즌도 받는다. 묶음의 마지막 답이면 묶음도 없어진다 |

`hide_problem`의 보이는 답은 `question_state`가 `visible`이고 `is_private`가 `false`인 답이다(#360에서 고침. 전에는 `is_private`만 셌다. #281 테스트의 시드는 모두 `visible`이라 결과가 같다).
| `GET /invites/{code}`, `/summary`, `/answers` | 다이어리 화면이 부르면 안 되는 요청(`principles.e2e.ts`). 첫 링크 시즌을 코드 `7K3M-Q9TD`로 준다. `/answers`는 공개 뒤 남의 답(`귤껍질`)을 섞는다. 다이어리 화면은 이 요청을 부르면 안 된다 |

- 가짜 API가 실제로 준 응답(덮는 함수의 응답 포함)의 상태와 `error`는 `api.sent`에 남는다. `helpers.ts` `lastPatchSent`가 마지막 `PATCH` 응답을 준다(#385).

시나리오는 `api.on('GET /me/diary' | 'PATCH /answers/{answer_id}' | 'DELETE /answers/{answer_id}', …)`로 덮는다: 늦은 응답, `503`, 연결 끊김, 두 페이지(`next_cursor`), 같은 시즌이 두 페이지에 옴, 다른 기기 변화(덮는 함수 안에서 가짜 서버 상태를 바꾸고 `409`·`404`).

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 다이어리 | 경로 | `/diary`(아래 "가정" 1) | — |
| 다이어리 | 제목 | `heading` 이름 정확히 "다이어리" | 시안 1-1 일반 헤더 |
| 아래 탭 | 바 | `navigation` 또는 `tablist` | 시안 1-1 |
| 아래 탭 | 탭 | 바 안의 `link`·`tab`·`button`, 이름 정확히 "다이어리"·"시즌"·"더보기". 왼쪽부터 이 차례, 화면 아래 절반 | 정함 12-10 #207 5(D-196a A) |
| 아래 탭 | 지금 탭 | 다이어리 화면에서 "다이어리"에 `aria-current="page"` 또는 `aria-selected="true"`. 다른 탭에는 없음 | 접근성(시안 "화면 읽기") |
| 목록 | 묶음 머리 | 시즌 `title`이 정확히 그 글인 요소 하나(자르지 않음). 지운 시즌은 머리 곁에 글 정확히 "지운 시즌" | 시안 "상태별 규칙", 3-5 |
| 목록 | 닫힘 꼬리표(#360) | 닫힌 시즌(`is_closed: true`, `is_deleted: false`) 머리 곁(이름 위 40px 안 ~ 그 묶음 첫 답 위)에 글 정확히 "닫힘" 하나. 다이어리 답 안에는 없다. 지운 시즌이면서 닫힌 시즌은 "지운 시즌"만 | 시안 3-4·"상태별 규칙", Q-322a |
| 목록 | 다이어리 답 | `article`, 안에 질문 글·본문·날짜. 그 묶음 머리 아래, 다음 묶음 머리 위 | 시안 "화면 읽기" |
| 다이어리 답 | 더 읽기 | 버튼이나 링크 "더 읽기". 세 줄 넘는 본문만. 누르면 그 자리에서 펼치고 사라짐. 접힌 동안 본문 요소(또는 article 안 조상)가 넘침을 숨긴다(`overflow` ≠ `visible`, `scrollHeight > clientHeight`) | 시안 2-5·2-6 |
| 다이어리 답 | 날짜 | 서울 기준 "12월 9일", 다른 해 "2025년 11월 20일" | 정함 12-04 Q7-3 / 추천 Q7-11 |
| 다이어리 답 | 표시 | 글 정확히 "나만 보는 답"(링크 시즌·지운 시즌의 나만 보는 답). 혼자 시즌은 없음 | 정함 12-04, Q0-169g |
| 다이어리 답 | 질문 상태 표시(#360) | `article` 안 글 정확히 "시즌에서 보관된 질문"(`archived`) / "시즌에서 지워진 질문"(`deleted`). 보이는 질문의 답에는 없다. "나만 보는 답"과 함께 붙을 수 있다 | 정함 12-04, 시안 3-1 |
| 다이어리 답 | ⋯ | `button` 이름 정확히 "이 답에 할 수 있는 것" | 시안 "화면 읽기" |
| 동작 시트 | 시트 | `dialog` 이름 정확히 "이 답"(※임시), 안에 질문 글. Esc로 닫히고 포커스가 ⋯로 | 시안 "상태별 규칙" |
| 동작 시트 | 줄 | `button`, 위에서 아래 차례(닫기 × 제외: 글이 비었거나 "닫기"·"×"인 버튼은 줄로 세지 않는다) | 분기표, 시안 4-1–4-6 |
| 나만 보기 확인 | 시트 | `dialog` 이름 "이 답을 나만 볼까요?", 공개 전·후 설명 한 줄, 버튼 "나만 보기"·"그대로 두기" | 정함 flows 3 |
| 지우기 확인 | 시트 | `dialog` 이름 "이 답을 지울까요?"(※), 한 줄(※), 버튼 "지우기"·"그대로 두기" | 시안 5-5·5-6 |
| 시트 안 실패 | 문장 | 그 `dialog` 안의 글(아래 문구) | 시안 5-10 |
| 토스트 | 알림 | `role=status`, 글 정확히 그 문장 | 시안 "상태별 규칙" |
| 고치기 | 글쓰기 | `textarea`(본문이 채워짐), 머리 `button` "남기기" / 나만 보는 답은 "저장"(그때 "남기기" 없음) | flows 3 Q3-11 |
| 불러오기 | 실패 | 버튼 정확히 "다시 시도하기" | 정함(흐름 01) |

## 문구: 정확히 본다

| 자리 | 문구 | 상태 |
|---|---|---|
| 탭 | "다이어리", "시즌", "더보기" | 정함 |
| 불러오는 중 | "불러오는 중…" | 추천(흐름 01과 같게) |
| 처음 실패 | "다이어리를 불러오지 못했어요" / "연결을 확인하고 다시 시도해 주세요." / "다시 시도하기" | **임시** / **임시** / 정함 |
| 빈 상태 | "아직 남긴 답이 없어요." | **임시** |
| 표시·꼬리표 | "나만 보는 답" / "지운 시즌" / "더 읽기" | 정함 / 추천 / 정함 |
| #360 표시·꼬리표 | "시즌에서 보관된 질문" / "시즌에서 지워진 질문" / "닫힘" | 정함 / 정함 / 추천 |
| #360 연 채 닫힘 거절 | 토스트 "이 시즌은 닫혔어요." | **임시**(시안 4-14, content-writer 확인) |
| #385 연 채 질문 보관·지워짐 거절 | 토스트 "이 질문은 이제 없어요."(동작 시트·확인 시트에서). 글쓰기에서는 같은 문장이 화면 어딘가에(끝 마침표는 있어도 없어도 된다, flows 3절에는 없다) | **임시**(시안 4-14, content-writer 확인) |
| 동작 시트 | 제목 "이 답", 줄 "고치기"·"나만 보기로 바꾸기"·"다시 남기기"·"지우기" | 제목 **임시**, 줄 정함 |
| 나만 보기 확인 | "이 답을 나만 볼까요?", 공개 전 "다른 사람에게는 보이지 않고, 나에게는 그대로 남아요.", 공개 후 "이 답에 남은 한마디도 다른 사람에게 보이지 않고, 나에게는 그대로 남아요.", "나만 보기"·"그대로 두기", 토스트 "이제 나만 봐요" | 정함(flows 3) |
| 다시 남기기 | 토스트 "다시 남겼어요" | 자리 문구(flows 3) |
| 고치기 | 토스트 "고쳐 남겼어요" / "나만 보기로 저장했어요" | 정함(flows 3) |
| 지우기 확인 | "이 답을 지울까요?" / "지운 답은 되돌릴 수 없어요." / "지우기"·"그대로 두기" | **임시** ×3 / 정함 |
| 지운 뒤 | 토스트 "답을 지웠어요" | **임시** |
| 실패 | "나만 보기로 바꾸지 못했어요. 다시 해 주세요"(시트 안) / "지우지 못했어요. 다시 해 주세요."(시트 안) / "다시 남기지 못했어요. 다시 해 주세요."(토스트). 끝 마침표는 있어도 없어도 된다 | **임시** |
| 마지막 보이는 답(공개 전후) | 토스트 "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요." | 정함(12-15 #420 P13, PM. flows 03-answer.md 3절 분기표, 시안 diary-more.md ed4e177) |

- 구조로만 본다(문구 없음): `409 solo_season`·`season_deleted`·`404` 거절 토스트(글이 있는 `role=status`). 시안 4-14의 거절 문장은 닫힌 시즌·질문 보관용이라 이 셋에 맞는 문장이 없다(모호한 점 5).
- 임시 문구는 content-writer가 바꿀 수 있다. 바뀌면 PM이 이 표와 `helpers.ts` 상수를 같은 작업에서 고친다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `entry.e2e.ts` | 아래 탭 순서 다이어리·시즌·더보기, 다이어리 탭이 지금 탭(`/diary` 화면 자신의 탭만), 로그인 전 `/diary` → `/`(로그인 화면, 탭 없음, 답 없음) |
| `list.e2e.ts` | 불러오는 중, 처음 실패(503·끊김) → "다시 시도하기" → 목록, 빈 상태 한 줄(버튼·숫자 없음), 묶음 차례(지운 시즌 맨 아래), 답이 제 묶음 아래 서버 차례로, "지운 시즌" 꼬리표, 긴 시즌 이름, 질문·본문, 세 줄 뒤 "더 읽기"·펼침, 짧은 본문은 없음, 날짜(서울, 다른 해), 모든 답에 날짜, "나만 보는 답"(링크·지운 시즌 있음, 혼자 시즌 없음), `next_cursor` `null`이면 한 번만, 커서로 다음 묶음, 두 페이지에 온 같은 시즌은 한 번, 다음 페이지 끊김 → 보인 묶음 그대로 + 토스트 "연결이 끊겼어요."(※) + "다시 시도"·"더 불러오기"로 다시 받음(QA 12-11) |
| `actions.e2e.ts` | 분기표(공개 전 보이는 답, 나만 보는 답, 혼자 시즌, 지운 시즌, 공개 후 보이는 답 둘, 공개 후 마지막 보이는 답도 같은 줄), 동작 시트 Esc·포커스, 나만 보기 확인(공개 전·후 문장) → `PATCH {is_private: true}` → 토스트·표시, 그대로 두기, 다시 남기기(확인 없이 `PATCH {is_private: false}`), 지우기 확인 → `DELETE` → 답 빠짐·토스트, 공개 전 마지막 답 문장·묶음 빠짐, 공개 후 나만 보는 답 지우기, 공개 후 나만 보는 답만 남은 묶음의 지우기는 보통 문장(QA 12-11), 혼자 시즌·지운 시즌 마지막 답은 보통 확인, 고치기 → 글쓰기 → `PATCH {body}` → `/diary` + "고쳐 남겼어요", 나만 보는 답 "저장" → "나만 보기로 저장했어요", 공개 후 마지막 보이는 답도 고치기 됨, 고치기 실패면 글쓰기에 글 그대로 |
| `refusals.e2e.ts` | 마지막 보이는 답의 나만 보기·지우기 → 공개 전후 시트·요청 없이 토스트(숫자 없음, 12-15 #420), 보이는 답 둘이면 시트, 공개 전: 줄은 그대로·고치기 됨·둘 중 하나는 됨·나만 보는 답은 지움·혼자 시즌 마지막 답은 보통 확인으로 지움·서버 `409` 뒤 같은 토스트, 서버 `409 last_visible_answer`(나만 보기·지우기) → 시트 닫힘 + 같은 토스트 + 다시 불러오기, `409 solo_season` → 토스트 + 다시 불러오기(나만 보기 줄 사라짐), `409 season_deleted`(다시 남기기) → 토스트 + 다시 불러오기("지운 시즌"), `404`(다른 기기에서 지움) → 토스트 + 다시 불러오기, 나만 보기 `503`·지우기 끊김·`500` → 시트에 머묾 + 한 문장 + 다시 누르면 다시 보냄(다시 불러오지 않음), 다시 남기기 실패 토스트 |
| `principles.e2e.ts` | 남의 닉네임·답 없음, `/invites/*` 요청 없음, 답 수·사람 수·진행 막대·연속·점수 없음, 48px·13px(목록, 동작 시트, 나만 보기·지우기 확인 시트, 빈 상태, 처음 실패) |
| `question-state.e2e.ts`(#360) | 보관한 질문의 답: 질문·본문·날짜 그대로 + "시즌에서 보관된 질문"(공개 전·후), 지운 질문의 답: 질문 글·본문·날짜 + "시즌에서 지워진 질문"(공개 전·후), 보이는 질문의 답에는 표시 없음, 나만 보는 답과 함께, 질문 상태는 순서를 안 바꿈, 지운 질문 답만 남은 묶음. 동작 시트: 보관 → 나만 보기로 바꾸기·지우기(4-5), 지운 질문 → 지우기만(4-6), 보관한 나만 보는 답 → 고치기·다시 남기기 없음, 같은 묶음 보이는 답은 그대로. 공개 후: 보관·지운 질문의 답은 보이는 답으로 세지 않음(남은 보이는 답 하나는 토스트로 막힘, 보관 답은 나만 보기·지우기 됨). 닫힌 시즌: 머리 "닫힘"(자리, 열린 묶음엔 없음, 공개 후도), 답 그대로, 지운+닫힌 시즌은 "지운 시즌"만(Q-322a), 동작 시트 나만 보기로 바꾸기·지우기(4-7), 나만 보는 답에 다시 남기기 없음, 나만 보기는 `{is_private: true}`만, 지우기 됨, 공개 후 마지막 보이는 답은 그대로 막힘, 연 채 닫힘 → `409 season_closed` 토스트 + 다시 불러오기 + "닫힘". fast-check 성질(6회): 아무 묶음·답 조합에서 표시·꼬리표 수. 원칙: 숫자·진행 없음, 48px·13px |
| `closed-save.e2e.ts`(#385, #426) | 닫힌 시즌의 나만 보는 답(#426 Q-426a, flows 11절 PM 판단 12-15): 동작 시트는 [지우기]만(공개 전·후), 요청 없음. 고치는 중 시즌이 닫힘(나만 보는 답 "저장"·보이는 답 고쳐 남기기): `409 season_closed` → 상태 글 + 성공 토스트 없음 + 목록 다시 불러오기 + 글쓰기 읽기 전용(서버 본문, "저장"·"남기기"·"다시 남기기" 없음) + 다시 보내지 않음. 회귀: 닫힌 시즌 보이는 답은 나만 보기로 바꾸기·지우기만(공개 전·후). ⑤a가 ⑤b보다 먼저: 닫힌 시즌의 보관한 질문 나만 보는 답에 고치기·다시 남기기 없음(공개 전·후), 지운 질문 나만 보는 답은 지우기만, 보관한 질문 보이는 답은 나만 보기로 바꾸기·지우기, 열린 시즌에서 보관한 답 옆 보이는 질문 나만 보는 답은 고치기 그대로. 연 채 질문이 보관·지워짐(시안 4-14): 다시 남기기 → `409 question_archived`·`question_deleted` → 토스트 "이 질문은 이제 없어요." + 시트 닫힘 + 다시 불러오기 + 질문 상태 표시 + 고치기·다시 남기기 없음, 지운 질문의 나만 보기 → 확인 시트 닫힘 + 같은 토스트 + 다시 불러오기 + 지우기만, 반례: 보관한 질문의 나만 보기(`{is_private: true}`만)는 `200` 거절 없음. 글쓰기에서 거절(flows 3절): 보이는 답 고쳐 남기기·나만 보는 답 저장 × 보관·지움 → 문장 "이 질문은 이제 없어요" + 글쓰기와 고친 글 그대로 + 성공 토스트 없음 + 답 그대로 |
| `closed-writer.e2e.ts`(#397) | PM 판단 12-15(이슈 #397 댓글). #426: 닫힌 시즌 나만 보는 답의 동작 시트에 "고치기"·"다시 남기기"가 없다(공개 전·후, 글쓰기를 여는 길이 없다). 반례: 열린 시즌 나만 보는 답 글쓰기에는 링크가 있고 누르면 `{is_private: false}` 200. 글쓰기에서 `409 question_archived`·`question_deleted` 거절(고쳐 남기기·"저장") 뒤 "고치지 않고 닫기" → `/diary`, `GET /me/diary`를 정확히 한 번 더 부름(거절 직후 0.8초 뒤부터 센다) + 질문 상태 표시 + 답 본문 그대로, 나만 보는 답이면 "나만 보는 답"도 함께. 반례: 거절 없이 닫으면 다시 부르지 않음(다른 기기에서 질문을 보관했어도 표시 없음). QA 1차(12-15): 한 페이지 안에서 거절 뒤 닫기(정확히 +1) → 다른 답의 글쓰기를 거절 없이 닫기(늘지 않음), `after_a_{archived,deleted}_refusal_and_close_closing_another_writer_without_a_refusal_does_not_reload_again`(닫을 때 거절 표시를 끄지 않는 구현을 잡는다) |
| `reload-after-writer.e2e.ts`(#425) | flows 11절 "글쓰기 결과 뒤 다이어리 다시 부르기 (12-15 #414)". 글쓰기 `409 season_closed` 뒤 글쓰기는 flows 03 3절 95줄(#426 Q-426a, PM 판단 12-15)대로 머물고 읽기 전용·서버 본문(`expectReadOnlyDiaryWriter`, closed-save와 같은 단언)이며, "닫기"(`docs/content/closed-season-writer-copy.md`)로 닫은 뒤 목록을 본다. 11절 표의 이 줄은 37fb38c에서 3절에 맞췄다. `404` 뒤에는 글쓰기가 닫힌다. 다시 부르는 동안 묶음이 사라지는지는 글쓰기(textarea를 품은 `role=dialog`) 밖에서 잰다. C-414a(B): 글쓰기 `409 season_closed`(더 불러온 23번째 묶음)·`404`(첫 페이지 묶음) 뒤 다시 부름의 첫 요청은 커서 없이 `limit` = 받은 묶음 수(25), 55개면 `limit` 50 + 커서로 이어 받기, 3개면 20(또는 빼기), 다시 부른 뒤 모든 묶음이 있고 다시 부르는 동안에도 사라지지 않음(MutationObserver로 잼), 연 답의 묶음 머리가 같은 높이(4px 안). C-414b: 글쓰기 아래 "나만 보기로 바꾸기" 확인 시트에서 `409 last_visible_answer`·`409 solo_season` → 확인 시트만 닫힘 + 토스트 + 글쓰기·고친 글 그대로 + 글쓰기를 연 채 바로 다시 부름, 닫으면 다른 기기 변화("나만 보는 답", 나만 보기 줄 없음)가 보임 |

테스트하지 않는 것(후속 #292, #293 또는 12/25 밖): 지난 시즌 묶음, 다이어리에서 답 쓰기, 나만 보는 제목, 글쓰기에서 질문 보관·지움 거절의 띠·토스트 모양(#385 모호한 점 1. 닫은 뒤 다시 불러오기와 "다시 남기기" 링크(모호한 점 2)는 #397 `closed-writer`가 본다), 한마디, 두 답 고르기 시트(Q11-169c), 고쳐 남긴 답 강조(`--cta-soft` 1.4초), 두 번 누름, 마당의 아래 탭 → #260(PM 결정 12-11).

## 가정

1. 다이어리 경로는 `/diary`다(PM 확정 12-11, `docs/architecture/web-client.md` 1-2 경로 표). 라우트 id 목록 `flow-01c/routes.test.ts`에도 더했다.
2. 로그인 전에 `/diary`를 열면 웹 첫 주소 `/`(로그인 화면)로 보낸다. 근거: `web-client.md` 1-2 적용(#171) 5 `/more/delete` "로그인 전이면 `/`", 요구사항 자격 표 "처음 온 사람: 없음". 로그인 시트를 함께 여는지는 보지 않는다.
3. 다음 페이지는 목록 끝까지 내리면(무한 스크롤) 또는 "더 보기"·"더 불러오기" 버튼으로 받는다. 테스트는 아래로 내리고, 그 버튼이 보이면 누른다(`scrollUntilVisible`).
4. 서버 거절(`409`·`404`) 뒤 "다시 불러오기"는 `GET /me/diary`를 처음부터 다시 부르는 것으로 본다(요청 수가 는다).
5. 나만 보기 요청은 `is_private: true`만 보내거나 원래 본문을 함께 보내도 된다. 고치기는 `body`만(또는 `is_private`가 지금과 같은 값). 예외: 닫힌 시즌(#360)과 연 채 보관된 질문(#385)의 나만 보기는 `{is_private: true}`만 본다(보관한 질문에 `body` 키를 보내면 `409 question_archived`, answers 계약 ⑤a).
6. (#385) 서버 거절의 반례: 가짜 API가 #353 계약대로 거절 코드를 준다고 기대하고, 테스트가 그 응답(`lastPatchSent`)을 직접 본다. 가짜 API가 거절 코드를 주지 않으면 테스트가 실패한다. 테스트 안에서 `409`를 직접 지정하지 않는 이유: 덮는 함수는 다른 기기의 바뀜(질문 보관·지움, 시즌 닫힘)만 흉내 내고, 판정은 계약 순서(⑤a가 ⑤b보다 먼저)를 따르는 가짜 API가 한다.

## 모호한 점과 PM 결정(12-11)

- 경로 `/diary`: 확정.
- 마당의 아래 탭: #260(시즌 탭 화면·아래 탭) 몫. #281은 `/diary` 화면 자신의 아래 탭(다이어리·시즌·더보기, 다이어리가 지금 탭)만 본다. "시즌"·"더보기" 탭이 어디로 가는지도 보지 않는다.
- 아래는 지금 테스트대로 둔다. frontend-dev가 정하고, 문구는 임시다:
  1. 다음 페이지를 받는 방식(무한 스크롤 / "더 보기" 버튼). 테스트는 둘 다 받는다(가정 3).
  2. `409 solo_season`·`409 season_deleted`·`404 not_found` 거절의 토스트 문장. 문구 표에 없어 글이 있는 토스트만 본다.
  3. 고치기에서 `409 season_deleted`가 글쓰기 띠인지 토스트 + 다시 불러오기인지. 테스트는 다시 남기기에서만 `season_deleted`를 본다.
  4. ~~공개 전 마지막 답 지우기 문장("…함께한 사람에서도 빠져요")이 혼자 시즌·지운 시즌에도 드는지.~~ 12-15 #420으로 그 문장이 없어져 풀림. 테스트는 그 문장이 나오지 않는 것만 본다.
  5. 혼자 시즌에서 나만 보는 상태로 남은 답(Q0-169g)을 고칠 때 머리가 "저장"인지 "남기기"인지. 테스트하지 않는다.
- 시안 문구 표의 나만 보기 실패 문장만 끝 마침표가 없다. 테스트는 마침표가 있어도 없어도 받는다.

## #360 모호한 점(test-designer 12-15)

1. ~~닫힌 시즌의 나만 보는 답 "저장"(시안 4-13 고치기 줄): 테스트하지 않는다.~~ #385에서 풀림, #426에서 다시 바뀜: 닫힌 시즌 나만 보는 답은 [지우기]만.
2. 보관한 질문의 나만 보는 답 동작 시트: 분기표는 "나만 보기로 바꾸기, 지우기"(보이는 답 기준)라 나만 보는 답의 줄은 그리지 않았다. "지우기"가 맨 아래에 있고 고치기·다시 남기기가 없는 것만 본다.
3. ~~연 채 질문이 보관·지워짐(시안 4-14 "이 질문은 이제 없어요."): 테스트하지 않는다.~~ #385에서 풀림: #353의 `409 question_archived`·`question_deleted`로 `closed-save.e2e.ts`가 본다.
4. ~~공개 전 링크 시즌에서 보관한 질문의 답만 남았을 때 지우기 확인 문장("…함께한 사람에서도 빠져요")이 드는지.~~ 12-15 #420으로 그 문장이 없어져 풀림.
5. 토스트 "이 시즌은 닫혔어요."는 시안 4-14의 content-writer 확인 전 문구다. 바뀌면 `helpers.ts` `TOAST_SEASON_CLOSED`를 같은 작업에서 고친다.

## #385 모호한 점(test-designer 12-15)

1. 글쓰기에서 `409 question_archived`·`question_deleted`를 받았을 때: 시안 4-14는 동작 시트의 거절(시트 닫힘 + 토스트 + 다시 불러오기)만 그렸다. flows 3절 "질문이 그 사이 보관·지워짐"은 "거절 문장, 글은 입력칸에 남긴다"이다. 테스트는 문장(토스트든 띠든)과 글쓰기·고친 글이 그대로인 것, 성공 토스트가 없는 것만 본다. 문장이 토스트인지 띠인지, 글쓰기에 머무는 동안 다이어리 목록을 다시 불러오는지는 보지 않는다.
2. ~~닫힌 시즌의 나만 보는 답 글쓰기의 아래 줄~~: #426에서 풀림(그 글쓰기를 여는 줄이 없다).
3. 보관한 질문의 나만 보는 답 동작 시트의 줄(#360 모호한 점 2와 같음): 서버가 받는 것은 `{is_private: true}`(바뀌는 것 없음)와 지우기뿐이라 "지우기"만일 것 같지만 시안이 그리지 않았다. 고치기·다시 남기기 없음과 "지우기"가 맨 아래인 것만 본다.
4. 토스트 "이 질문은 이제 없어요."는 content-writer 확인 전 문구다. flows 3절에는 끝 마침표가 없다. 토스트는 시안 4-14대로 정확히 보고, 글쓰기 문장은 마침표가 있어도 없어도 된다. 바뀌면 `helpers.ts` `TOAST_QUESTION_GONE`·`QUESTION_GONE_LINE`을 같은 작업에서 고친다.

## #397 모호한 점(test-designer 12-15)

1. 글쓰기를 닫는 길: 테스트는 머리 닫기 "고치지 않고 닫기"(flows 03 14줄)만 누른다. Esc·브라우저 뒤로 가기로 닫을 때도 다시 불러오는지는 보지 않는다.
2. "거절": `409 question_archived`·`question_deleted`만 본다. 글쓰기의 다른 실패(`503`·끊김, `409 season_closed`·`season_deleted`, `404`) 뒤 닫을 때 다시 불러오는지는 PM 판단에 없어 보지 않는다(#397 본문 M6).
3. 거절을 받은 뒤 같은 글쓰기에서 다시 보내 성공한 다음 닫으면: 생기지 않는 경우다(보관·지운 질문은 계속 거절). 보지 않는다.
4. 닫힌 시즌 글쓰기 아래 줄의 글: "나만 보는 답이에요"가 보이는 것만 본다. 끝 가운뎃점 없음 말고는 모양(글자 크기·자리)을 보지 않는다.

## #426 바꾼 테스트(acceptance-change, Q-426a 12-15 대표가 Q-322c를 뒤집음)

| 파일 | 앞 판 | 지금 | 이유 |
|---|---|---|---|
| `closed-save` | `closed_season_private_answer_offers_edit_and_delete_without_leave_again_{before,after}_reveal` | `closed_season_private_answer_offers_only_delete_{before,after}_reveal` | 동작 시트 [지우기]만(flows 11절, PM 판단 12-15, C-426d) |
| `closed-save` | `closed_season_private_answer_edit_opens_the_writer_with_the_body_and_a_save_head`, `closed_season_private_save_sends_body_without_is_private_false_and_returns_to_diary_with_the_saved_toast_*` | 뺌 | "고치기" 줄이 없다. 닫힌 시즌 `{"body"}`는 `409` |
| `closed-save` | `season_closed_while_editing_still_saves_a_private_answer` | `season_closed_while_editing_refuses_the_{save_of_a_private_answer,edit_of_a_visible_answer}_with_the_closed_toast_and_turns_the_writer_read_only` | 분기표 3: 본문이 있는 요청은 `409 season_closed`, 거절 뒤 읽기 전용 |
| `closed-save` | `visible_question_private_answer_next_to_an_archived_one_keeps_edit_in_a_closed_season` | `..._in_an_open_season` | 닫힌 시즌에는 "고치기"가 없어 질문 상태 차이를 볼 수 없다. 같은 반례를 열린 시즌에서 본다 |
| `closed-save`, `closed-writer` | `WRITER_CASES`의 `archived_save_of_a_private_answer_in_a_closed_season` | 뺌 | 닫힌 시즌 글쓰기에 "저장"이 없다. ⑤a가 ⑤b보다 먼저인 것은 서버 인수 테스트가 본다 |
| `closed-writer` | `closed_season_private_answer_writer_keeps_the_private_line_without_the_leave_again_link_*`, `closed_season_private_answer_writer_still_saves_without_is_private_false` | `closed_season_private_answer_has_no_edit_or_leave_again_row_*` | 글쓰기를 여는 줄이 없다 |
| `closed-writer` | `closing_the_private_writer_of_a_closed_season_without_a_refusal_does_not_reload_the_diary` | 뺌 | 위와 같음 |

`fake-api.ts` ⑤b도 새 계약으로 바꿨다(닫힌 시즌에서 `body` 키가 있으면 어느 답이든 `409 season_closed`).

## #426 모호한 점(test-designer 12-15)

1. 거절 뒤 상태 글은 자리 문구다(flows 3절 "위 줄 문구"). 글이 있는 상태 글과 성공 토스트가 없는 것만 본다. 토스트인지 띠인지 보지 않는다.
2. 읽기 전용이 `readonly`인지 `disabled`인지는 보지 않는다.
