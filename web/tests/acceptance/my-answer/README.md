> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #458, #479), 2026-12-16. 12-17: 임시 저장된 글·바꿔 남기기 확인(대표 결정 12-17) 더함. 상태: 구현됨(ac2d5e9). QA 2차에서 chromium-360·webkit-390 모두 134 passed. 12-17 #506 #508: 확인 뒤 `401`·`404`·`409`와 지우기 시트 새로고침 더함(`replace-confirm-401.e2e.ts`, `session.ts`, `temp-saved` 한 테스트). 12-22 #691: 글 칸을 눌러 고치기·머리 ⋯/"저장"·저장 중·⋯ 메뉴 상자·초점 색·시트 높이(아래 "#691" 절). 상태: 구현 전. 12-22 검증(main 구현, chromium-390): 바꾼 시험 572개 중 284 실패·288 통과. 실패는 모두 #691로 바뀐 동작([고치기] 있음, 글 칸 눌러도 안 고쳐짐, 다이어리 "저장" 없음, 시트 높이·메뉴 상자)이고, 바뀌지 않은 동작 시험은 통과.

# 인수 테스트: 내 답 읽기·고치기·미리보기(#479), 이미 답이 있는 질문에 새 답 남기기(#458)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:

- `docs/design/flows/03-answer.md` "쓰던 글 저장", "내 답 읽기와 고치기"(글쓰기 모양 셋, 아래 줄과 링크, 고치기에서 나가기, 확인 시트, 글쓰기 모양별 저장, 경계), "이미 답이 있는 질문에 새 답 남기기 — 두 답 고르기 전 (#458)", 분기표 "× '내 답'을 누름"·"닫힌 시즌 × 내 답 열기"·"글쓰기·로그인 중 새로고침"·"고치던 중 나만 보기"(Q3-12 B).
- `02-yard-before.md` "내 답 미리보기", "내 답 미리보기 × 경계", "'내 답'을 누름". `07-after-reveal.md` 질문 줄 "쓰기"/"내 답", 읽기 시트 [질문] 접힌 줄, 칩 접근 이름. `04-login.md` 돌아갈 곳 "같은 질문에 이 계정의 답이 있음"(카카오·번호). `17-conflicts.md` C-458a, C-479a–e.
- 요구사항 `docs/product/requirements/my-answer-read-edit.md` "수용 기준".
- 문구 `docs/content/my-answer-read-edit-copy.md` "최종 문장"과 "PM 판단"(flows의 임시 글자와 다르면 이 파일이 맞다). 모양 `design/current/my-answer-479.md`(읽기 글 칸, 확인 시트 포커스, 미리보기 `aria-describedby`).
- 12-17 더함: 03 "임시 저장된 글"(표, 보이지 않는 곳, 지워지는 때, 경계 표), "바꿔 남기기 확인 시트"(누름 표, 보낼 때마다 묻는다), "planner 판단: 새로고침"·"planner 판단: 나만 보기". 요구사항 "임시 저장된 글". 문구 9–15와 덧붙임(나가기 확인 시트 보조 줄, 6ab2ad8). 시안 7절(74eb75a).
- 12-17 #506 #508 더함: 03 "planner 판단: 고치기 중 `401`과 계정 (12-17 #506)"(표, 그냥 [고치기]의 `401`, "절대 일어나지 않는다"), "경계" 표 `401` 줄, "임시 저장된 글" 경계 표(시트를 연 사이 그 답이 지워짐·시즌이 닫힘, 지우기 확인 시트가 열린 채 새로고침, 확인 뒤 `401`). `04-login.md` 화면 순서 1–3, 분기표 "로그인 중 시트를 닫음"·"번호·닉네임 단계에서 새로고침". 문구 5.
- 계약: 새 계약 없음. `contracts/answers.md` `POST` 9(`409 already_answered`), `PATCH {"body"?, "is_private"?}`(① `401` ② `404` ⑤b `409 season_closed`). `contracts/auth.md` 로그인 응답 `user.id`, `GET /auth/me`.

## 실행

| 명령(`web/`)                                                                                     | 하는 일                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| `PW_PORT=4393 npx playwright test tests/acceptance/my-answer --project=chromium-360 --workers 2` | 이 폴더 e2e                                 |
| `npx playwright test tests/acceptance/my-answer/read-mode.e2e.ts --project=webkit-390`           | 읽기 모양을 WebKit으로(CI `web-e2e-webkit`) |

- CI 목록(`ci.yml` `playwright test --list` 단계, `tests/rules/ci-steps.test.ts`)에 여덟 파일이 있다(12-17 `temp-saved`, `replace-confirm`, #506 `replace-confirm-401`(#539) 더함. #529에서는 ci.yml을 바꾸지 않으려고 뺐다가 #539에서 넣음). WebKit 작업은 `read-mode.e2e.ts`를 돌린다.

## 테스트 방식

- 가짜 API는 다른 폴더의 것을 그대로 쓴다(고치지 않는다): 공개 전 `../flow-02/fake-api.ts`, 공개 후 `../flow-03/fake-api.ts`(시계 고정), 공개 후 로그인 `../read-sheet-login/helpers.ts` `installReadSheetApi`, 닫힌 시즌 `../closed-season/helpers.ts`.
- 공개 전 로그인: `helpers.ts` `installBeforeWithLogin`이 흐름 02 가짜 API를 처음 온 사람으로 깔고 번호(`/auth/otp/*`)·카카오(`/auth/kakao/*`, 같은 출처 `/auth/kakao?code&state`로 돌아옴)를 덮어쓰기로 더한다. `mine`은 그 계정에 이미 있는 답(다른 기기에서 남김)이다. 로그인 전에는 `401`이라 보이지 않는다.
- 글쓰기: 글 칸이 든 dialog(`writer`). 글 칸은 입력칸(`textarea`)이거나 내 답 읽기의 읽기 글 칸(`role="article"`, 이름 "내 답", 시안 1절)이다. 둘 다 받는다(`textBox`, `textOf`).
- 내 답 읽기(`expectReadMode`): 글 칸의 글 = 서버 본문, "닫기"(문구 7b)에 포커스, 포커스가 글을 바꿀 수 있는 곳에 없음, "남기기"·"저장" 없음, ~~[고치기] 있음~~ 머리 ⋯ "이 답에 할 수 있는 것" 있음·[고치기] 없음(12-22 #691). 고칠 수 있는 내 답은 글 칸 접근 설명 "눌러서 고칠 수 있어요"(문구 27), 읽기 전용(`{editable: false}`, 닫힌 시즌)은 글을 바꿀 수 있는 칸·접근 설명이 없다.
- 내 답 고치기(12-22 #691에서 둘로 나뉨): `tapToEdit`(글 칸 클릭 → 입력칸 포커스). `expectEditMode` = 고치기(바뀐 글 없음): 입력칸 = 서버 본문, 쓸 수 있음, 포커스, 머리 ⋯, 알약 없음, × "닫기". `expectChanged` = 고치기(바뀐 글 있음)·불러온 고치기: 머리 알약 "저장"(보이는 답도), ⋯ 없음, "남기기" 없음, × "고치지 않고 내 답으로 돌아가기"(문구 7a). 커서가 글 끝(`caretAtEnd`).
- "묻지 않는다": 브라우저 확인 창(`confirm`·`beforeunload`), `role="alertdialog"`, 확인 시트(제목 "고친 글을 저장하지 않고 나갈까요?", 12-22 #691)를 센다(`countAsks`).
- 기기 저장: 키 모양에 기대지 않는다. 기기 저장소 전체(localStorage·sessionStorage·쿠키·IndexedDB·Cache, `../flow-01/helpers.ts` `dumpDeviceStorage`)에 글이 있는지 본다(`deviceHas`). 고치기 저장분을 어디에 두는지는 frontend-dev가 정한다(03 "새 답 쓰던 글과 따로").
- 탭 닫기(❓Q3-479c A): 탭을 닫고(`page.close({runBeforeUnload: true})`, 확인 창이 뜨면 실패) 같은 브라우저 문맥에 새 탭을 연다. 같은 가짜 API(같은 서버 상태)를 새 탭에 잇는다(`routeSameApi`). 새로고침은 `page.reload()`.
- 뒤로: 같은 문서 안 이동이라 `history.back()`.
- 요청: 답을 바꾸는 요청(`/answers`의 `POST`·`PATCH`·`DELETE`)을 가짜 API 기록에서 센다.
- 미리보기: 본문 앞 세 낱말로 보이는 요소를 찾는다(`previewOf`). 줄바꿈 없음은 `innerText`, 두 줄은 글 노드의 줄 상자 가운데 잘라 내는 조상 안에 든 줄의 수(`visibleLineCount`), 날짜·개수 없음은 질문 줄 글에 숫자가 없음으로 본다(질문·본문에 숫자가 없다). 칩의 설명(`aria-describedby`, 시안 3절)은 `toHaveAccessibleDescription`.
- 임시 저장된 글 만들기(`makeTempSaved`): 로그인한 사람이 질문 0 새 답 쓰기에 쓰는 사이 다른 기기에서 같은 질문에 남김(`answerElsewhere`) → "남기기" → `409` → 띠(03 #458 "생기는 길 (b)"). 번호 로그인 길 (a)와 공개 후는 한 테스트씩.
- 다른 기기: 새 브라우저 문맥(기기 저장소 빔)에 같은 가짜 API를 잇는다.
- 30일: 브라우저 시계(`page.clock.install` → `setSystemTime`)를 옮기고 새로고침한다. 서버(가짜 API)는 실제 시계, 공개일은 넉 달 뒤. 경계는 29일 23시간(남음)과 30일 5분(지움)이다(정확히 30일은 보지 않는다, 모호한 점 10).
- "서버 요청 0"([불러와 고치기], [지우기]): `GET`이 아닌 요청 수가 그대로인지 본다(모호한 점 11).
- 세션 끊기와 계정 둘(#506, `session.ts` `addAccounts`): 공개 전 가짜 API에 덮어쓰기로 `GET /auth/me`·`POST /auth/otp/*`를 단다. `cut()`은 다음 요청부터 세션을 없앤다(모든 로그인 필요 요청이 `401`). 번호 로그인은 `nextLogin`이 `"same"`이면 같은 `user.id`, `"other"`이면 다른 `user.id`(닉네임 "솔방울", 질문 1에 그 계정의 답 하나)의 세션을 준다. 다른 계정이 되면 서버의 내 답이 그 계정의 것으로 바뀌고 앞 계정의 답은 서버에 그대로 남는다(`previousMine`). 그래서 새 세션으로 앞 계정의 답에 `PATCH`를 보내면 가짜 API는 `404`를 준다. 테스트는 그 `PATCH`가 나간 것 자체를 실패로 본다.
- 로그인 시트(#506): 한 줄 문장에 기대지 않는다. 번호 로그인 버튼·번호 칸·인증번호 칸 가운데 하나가 든 dialog다(`loginDialog`, 모호한 점 17). 닫기는 그 안의 "닫기"·Esc·`history.back()`.
- 잠깐 뜨는 글(#506, `watchTexts`): 페이지보다 먼저 심은 감시가 보이는 글(`document.body.innerText`)에 바꿔 남기기 확인 시트 제목·나만 보기 시트 제목·"이 답은 이제 없어요"·"남기지 못했어요"·"로그인했어요"가 나타날 때마다 시각과 함께 센다. "다시 열지 않는다"는 로그인 직전 시각 뒤의 수가 0인 것이다.
- 앞 계정의 글이 없음(#506): 화면의 보이는 글과 모든 입력칸 값(`screenText`)에 앞 계정의 글(임시 저장된 글, 덧붙인 글, 앞 계정의 서버 본문 둘)이 없고, 기기 저장소(`deviceHas`)에 임시 저장된 글·덧붙인 글이 없다. 마당, 질문 시트, 새 계정의 질문 0 새 답 쓰기(빈 칸)에서 본다.
- 성질 두 개(fast-check, 4회씩): 덧붙였다가 같은 수만큼 지운 글은 바뀐 글이 아니다. 어떤 본문이든 미리보기는 줄바꿈 없이 두 줄까지다. 12-17 하나 더(3회): 불러온 고치기에서 글을 고치고 "남기기" 뒤 시트를 어떻게 닫든 `PATCH`는 0이다.

## 구현이 맞춰야 할 공개 이름

| 요소                               | 셀렉터                                                                                                                                                                 | 근거                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 질문 줄(열린·닫힌 시즌, 보이는 답) | 버튼 `{질문}, 내 답 보기`(정확히)                                                                                                                                      | 문구 6, 07 칩 접근 이름     |
| 질문 줄(나만 보는 답)              | 버튼 `{질문}, 나만 보는 내 답 보기`                                                                                                                                    | 문구 덧붙임·PM 판단         |
| 칩 설명                            | 미리보기 글. 나만 보는 답이면 앞에 "나만 보는 답,"                                                                                                                     | 07, 문구 8b, 시안 3절       |
| ~~[고치기]~~ 머리 ⋯                | ~~글쓰기 안 버튼 "고치기"~~ 글쓰기 안 버튼 "이 답에 할 수 있는 것"(내 답 읽기·바뀐 글 없는 고치기). 머리 알약은 바뀐 글이 있을 때만 "저장" | 문구 26, 16–19(12-22 #691) |
| 읽기 × / 고치기 × / 새 답 ×        | "닫기" / "고치지 않고 내 답으로 돌아가기" / "쓰지 않고 닫기"                                                                                                           | 문구 7a·7b, 03 화면 순서 2  |
| 읽기 아래 줄                       | "털실 이름으로 남긴 답이에요"                                                                                                                                          | 문구 3                      |
| 읽기 글 칸                         | `textarea`(읽기 전용) 또는 `role="article"` 이름 "내 답"                                                                                                               | 시안 1절                    |
| 확인 시트                          | `dialog`·`alertdialog`, 이름 ~~"고친 글을 남기지 않고 나갈까요?"~~ "고친 글을 저장하지 않고 나갈까요?"(12-22 #691 PM 판단), 보조 줄 "지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요."(12-17), 버튼 "그만 고치기"·"계속 고치기"·"닫기", 열리면 "계속 고치기"에 포커스 | 문구 1·2, PM 판단, 시안 2절 |
| #458 띠                            | `role="status"`, "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요."                                                                            | 문구 9(4를 덮음, 12-17)     |
| 띠 링크                            | 버튼 또는 링크 "남긴 답 보기"                                                                                                                                          | 문구 4a                     |

| 임시 저장 줄 | `role="region"` 이름 "임시 저장된 글"(글쓰기 안), 제목 "이 기기에 임시 저장된 글이 있어요", 작은 줄 "이 글은 이 기기에만 있어요. 쓴 날부터 30일이 지나거나 로그아웃하면 지워져요." | 시안 7절, 문구 10·12 |
| 줄의 버튼 | 버튼(또는 링크) "불러와 고치기"·"지우기". 앞에 "임시 저장된 글 "이 붙은 이름도 받는다 | 문구 11, 시안 7절 스크린리더(모호한 점 12) |
| 지우기 확인 시트 | `dialog`·`alertdialog`, 이름 "임시 저장된 글을 지울까요?", 보조 줄 "지운 글은 다시 볼 수 없어요. 전에 남긴 답은 바뀌지 않아요.", 버튼 "그대로 두기"(처음 포커스)·"지우기"·"닫기" | 문구 13, 시안 7절 |
| 바꿔 남기기 확인 시트 | `dialog`·`alertdialog`, 이름 ~~"전에 남긴 답이 이 글로 바뀌어요. 남길까요?"~~ "전에 남긴 답이 이 글로 바뀌어요. 저장할까요?"(12-22 #691 문구 14a·25. "다시 남기기" 길은 앞 판 "…남길까요?"·"남기기", 모호한 점 #691-2)(나만 보는 답 "전에 저장한 나만 보는 답이 이 글로 바뀌어요. 저장할까요?"), 보조 줄 "바뀌기 전의 답은 다시 볼 수 없어요.", 버튼 ~~"남기기"(나만 보는 답 "저장")~~ "저장"·"계속 고치기"(처음 포커스)·"닫기" | 문구 14·15, 시안 7절 |

## 명세 문장 ↔ 테스트

| 명세(요구사항·03)                                                                                                                           | 테스트(파일)                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 409 뒤 새 답 쓰기 모양 그대로, 쓴 글 그대로, 띠와 "남긴 답 보기"(번호·카카오, 공개 전·후)                                                   | `before_reveal_{phone,kakao}_login_on_an_already_answered_question_shows_the_band_keeps_the_text_and_never_patches`, `after_reveal_{phone,kakao}_…`(already-answered)                                                                                                                                                                |
| 그 뒤 "남기기"를 몇 번 눌러도 PATCH 없음, 기존 본문 그대로                                                                                  | 위 넷(세 번 더 누름), `logged_in_new_answer_refused_because_another_device_answered_shows_the_band_and_never_patches`                                                                                                                                                                                                                |
| "남긴 답 보기" → 기존 답의 내 답 읽기, 쓴 글 채우지 않음                                                                                    | `already_answered_link_opens_read_mode_of_the_existing_answer_and_never_fills_the_written_text`, `…_private_read_mode_when_the_existing_answer_is_private`, `after_reveal_already_answered_link_opens_read_mode_with_the_edit_button_of_an_open_season`                                                                              |
| 질문 줄이 "내 답"이 된다, 닫기·Esc는 묻지 않음, 쓴 글은 기기에                                                                              | `closing_the_writer_after_the_band_does_not_ask_keeps_the_text_and_the_row_becomes_my_answer_with_the_server_preview`, `esc_after_the_band_closes_like_the_close_button_without_asking`, `band_link_on_a_private_existing_answer_row_becomes_the_private_my_answer_row`                                                              |
| 그 뒤 "내 답" → 내 답 읽기(서버 본문). C-458a 번호 경로 새로고침                                                                            | `reopening_my_answer_after_the_band_opens_read_mode_with_the_server_body`, `phone_path_after_reload_my_answer_shows_the_server_body_not_the_text_written_before_login`                                                                                                                                                               |
| 고치기 저장분은 새 답 쓰던 글을 덮지도 지우지도 않는다                                                                                      | `editing_and_stopping_the_existing_answer_keeps_the_text_written_before_login_on_the_device`                                                                                                                                                                                                                                         |
| 공개 후 × 연출 안 봄 → 연출을 열지 않는다                                                                                                   | `after_reveal_already_answered_does_not_open_the_reveal_for_an_account_that_has_not_seen_it`                                                                                                                                                                                                                                         |
| "내 답" → 내 답 읽기: 포커스 없음, 서버 본문, [고치기], 아래 줄                                                                             | `my_answer_opens_in_read_mode_with_the_server_body_focus_on_close_and_the_edit_button`, `my_answer_row_is_named_view_my_answer_and_the_old_edit_name_is_gone`(read-mode)                                                                                                                                                             |
| 글을 누르거나 키를 쳐도 바뀌지 않음, [고치기]만 고치기를 연다                                                                               | `typing_or_tapping_the_text_in_read_mode_does_not_change_it_or_start_editing`                                                                                                                                                                                                                                                        |
| 읽기 닫기·Esc, 새로고침, 두 기기                                                                                                            | `read_mode_close_returns_to_the_question_sheet_without_asking_or_sending`, `esc_in_read_mode_closes_it_like_the_close_button`, `reload_in_read_mode_reopens_read_mode_with_the_server_body`, `read_mode_shows_the_body_another_device_left_after_reloading`                                                                          |
| 나만 보는 답 읽기, 읽기의 나만 보기(본문 없이), 다시 남기기(본문 없이)                                                                      | `private_answer_opens_in_read_mode_with_the_private_line_the_edit_button_and_no_private_link`, `make_private_from_read_mode_sends_is_private_true_without_a_body`, `leave_again_from_private_read_mode_sends_is_private_false_without_a_body`                                                                                        |
| 닫힌 시즌은 [고치기] 없음, 공개 후 열린 시즌은 있음                                                                                         | `closed_season_my_answer_opens_read_mode_without_the_edit_button`, `closed_season_private_answer_opens_read_mode_without_edit_save_or_leave_again`, `counterexample_reopened_season_my_answer_has_the_edit_button`, `after_reveal_my_answer_chip_…`, `after_reveal_closed_season_…`, `after_reveal_private_only_person_…`(read-mode) |
| [고치기] → 포커스(글 끝), 서버 본문, "남기기"/"저장"                                                                                        | `edit_button_opens_edit_mode_with_the_server_body_focus_at_the_end_and_the_leave_button`, `private_answer_edit_mode_has_the_save_button`(edit-mode)                                                                                                                                                                                  |
| 바뀐 글 없이 ×·Esc·뒤로 → 묻지 않고 읽기로                                                                                                  | `{close,esc,back}_without_changes_returns_to_read_mode_without_asking_or_sending`, `changing_and_restoring_the_same_text_is_no_change_and_does_not_ask`, `property_any_typed_text_that_is_deleted_again_is_no_change`, `a_second_close_after_returning_to_read_mode_closes_to_the_question_sheet`                                    |
| 바뀐 글 있으면 ×·Esc·뒤로 → 확인 시트(제목·보조 줄·포커스)                                                                                  | `{close,esc,back}_with_changes_opens_the_confirm_sheet_with_focus_on_keep_editing`, `one_changed_character_is_a_change_and_opens_the_confirm_sheet`, `deleting_one_character_is_a_change_and_opens_the_confirm_sheet`, `confirm_sheet_names_are_not_the_draft_words`                                                                 |
| "나가기": 읽기로, 서버 본문, 요청 없음, 기기에 남지 않음, 새로고침·다시 열어도 안 보임                                                 | `stop_editing_returns_to_read_mode_with_the_server_body_sends_nothing_and_leaves_nothing_on_the_device`, `after_stop_editing_reload_and_reopen_never_show_the_stopped_text`, `after_reveal_close_with_changes_asks_and_stop_editing_returns_to_read_mode`                                                                            |
| "이어서 하기"·닫기 ×·Esc·뒤로 → 고치기에 머묾, 글 그대로, 입력칸 포커스                                                                     | `confirm_sheet_{keep_button,esc,sheet_close,back}_stays_in_edit_mode_with_the_text_and_focus_in_the_field`                                                                                                                                                                                                                           |
| 고치기 중 새로고침 → 고치기 모양 + 고치던 글                                                                                                | `reload_while_editing_reopens_edit_mode_with_the_edited_text_without_asking`, `reload_while_editing_then_close_still_asks_because_the_text_differs_from_the_server_body`                                                                                                                                                             |
| 탭 닫기 → 다음 "내 답"은 읽기(서버 본문), 남은 고치던 글은 지움                                                                             | `closing_the_tab_while_editing_then_my_answer_opens_read_mode_with_the_server_body`                                                                                                                                                                                                                                                  |
| 고쳐 남기기·저장 성공 → 마당 + 토스트, 저장분 지움                                                                                          | `edited_leave_sends_the_body_returns_to_the_yard_with_the_edited_toast_and_clears_the_device_text`, `private_answer_save_with_changed_text_sends_the_body`, `after_reveal_edit_and_leave_sends_the_body_with_the_edited_toast`                                                                                                       |
| 바뀐 글 있는 채 나만 보기 → `{body, is_private: true}`(Q3-12 B, C-479d)                                                                     | `make_private_with_changed_text_sends_the_body_and_is_private_true_in_one_request`, `make_private_without_changes_in_edit_mode_sends_is_private_true_and_keeps_the_body`                                                                                                                                                             |
| (12-17) 띠 문장 9, 번호 로그인 길 → 읽기 + 임시 저장 줄 | `band_says_the_written_text_was_temp_saved_on_this_device_and_offers_the_view_link`, `after_phone_login_409_the_band_link_shows_read_mode_with_the_temp_saved_row`(temp-saved) |
| (12-17) 임시 저장 줄: 제목·버튼 둘·작은 줄, 본문 없음, 숫자 없음, "내 답"마다·새로고침 뒤, 나만 보는 답 | `band_link_opens_read_mode_with_the_temp_saved_row_title_buttons_and_note_without_the_text`, `temp_saved_row_shows_every_time_my_answer_opens_and_after_reload`, `temp_saved_row_shows_on_a_private_existing_answer_read_mode` |
| (12-17) 줄이 없는 곳: 고치기, 미리보기, 닫힌 시즌, 다른 기기 | `edit_mode_from_the_plain_edit_button_has_no_temp_saved_row_and_uses_the_server_body`, `question_sheet_and_preview_never_show_the_temp_saved_row_or_text`, `closed_season_read_mode_has_no_temp_saved_row_and_keeps_the_text_on_the_device`, `another_device_has_no_temp_saved_row` |
| (12-17) 그냥 [고치기]는 서버 본문, 묻지 않음, 임시 저장된 글 그대로 | `plain_edit_and_leave_does_not_ask_patches_the_server_body_and_keeps_the_temp_saved_text`(temp-saved), `plain_edit_{leave,make_private,private_save,leave_again}_…`(replace-confirm) |
| (12-17) [불러와 고치기]: 임시 저장된 글로 채움, 요청 0, 바로 나가도 묻고 "나가기" → 읽기 + 줄 | `load_and_edit_fills_the_field_with_the_temp_saved_text_and_sends_nothing`, `load_and_edit_private_existing_answer_has_the_save_button`, `load_and_edit_then_close_asks_and_stop_editing_returns_to_read_mode_with_the_row_again`, `load_edit_change_then_stop_editing_drops_only_the_change_and_keeps_the_temp_saved_text` |
| (12-17) [지우기]: 시트, 포커스, "지우기"만 지움, 요청 0, 다른 닫기는 아무것도 지우지 않음 | `delete_opens_the_confirm_sheet_with_title_note_buttons_and_focus_on_keep`, `delete_confirm_removes_the_temp_saved_text_and_the_row_without_any_request`, `delete_sheet_{keep_button,esc,sheet_close,back}_closes_only_the_sheet_and_deletes_nothing` |
| (12-17) 그 답이 지워지면 "쓰기"에 임시 저장된 글, 공개 후 줄 | `when_the_existing_answer_is_deleted_write_fills_the_new_answer_with_the_temp_saved_text`, `after_reveal_band_link_shows_the_temp_saved_row_in_an_open_season` |
| (12-17) 30일(마지막으로 고친 때부터), [불러와 고치기]는 다시 세지 않음 | `temp_saved_row_still_shows_29_days_and_23_hours_after_writing`, `temp_saved_text_is_removed_after_30_days_and_the_row_is_gone`, `load_and_edit_does_not_restart_the_30_days` |
| (12-17) 계약 1–4: 불러온 고치기 "남기기"·"저장" → 요청 전 시트(고쳤든 안 고쳤든), 확인 때만 `PATCH {body}`, 성공하면 임시 저장된 글 지움, 취소 넷은 요청 0·머묾·다시 물음 | `loaded_edit_leave_opens_the_replace_sheet_before_any_request_even_without_changes`, `loaded_edit_leave_after_changing_the_text_also_opens_the_replace_sheet`, `replace_sheet_leave_patches_the_loaded_text_returns_to_the_yard_and_clears_the_temp_saved_text`, `replace_sheet_{keep_button,esc,sheet_close,back}_sends_nothing_stays_in_loaded_edit_and_the_next_leave_asks_again`, `property_any_sequence_of_edits_and_cancelled_leaves_never_patches`, `private_existing_answer_loaded_edit_save_opens_the_private_replace_sheet_and_keeps_it_private`(replace-confirm) |
| (12-17) 계약 5·6: 나만 보기 = 바꿔 남기기 시트 → 나만 보기 시트 → `{body, is_private: true}`, 마지막 보이는 답은 토스트만, 다시 남기기 → `{body, is_private: false}` | `loaded_edit_make_private_goes_through_the_replace_sheet_then_the_private_sheet_and_sends_body_and_is_private_true`, `loaded_edit_make_private_keep_editing_on_the_replace_sheet_never_opens_the_private_sheet`, `loaded_edit_make_private_cancelled_on_the_private_sheet_sends_nothing`, `loaded_edit_make_private_on_the_last_visible_answer_shows_only_the_toast`, `private_existing_answer_loaded_edit_leave_again_{goes_through_the_replace_sheet_and_sends_body_and_is_private_false,cancelled_sends_nothing}` |
| (12-17) 계약 7·8·10: 새로고침 뒤에도 시트, 시트 열린 채 새로고침, 실패 뒤 다시 물음, 탭 닫기 → 읽기 + 줄, 불러옴 표시 없음 | `reload_in_loaded_edit_reopens_loaded_edit_and_leave_still_asks`, `reload_in_loaded_edit_then_make_private_still_goes_through_the_replace_sheet`, `reload_with_the_replace_sheet_open_reopens_loaded_edit_without_the_sheet_and_sends_nothing`, `after_confirm_a_failed_patch_{server_error,network_down}_stays_in_loaded_edit_and_the_next_leave_asks_again`, `closing_the_tab_in_loaded_edit_then_my_answer_shows_read_mode_with_the_row_and_no_load_mark` |
| (12-17) 계약 11: 나가기 확인 시트 보조 줄, 불러온 고치기 Esc는 나가기 시트 | `{close,esc,back}_with_changes_opens_the_confirm_sheet_with_focus_on_keep_editing`, `confirm_sheet_names_are_not_the_draft_words`(edit-mode), `esc_in_loaded_edit_asks_the_discard_sheet_not_the_replace_sheet` |
| (12-17) 공개 후 불러온 고치기 | `after_reveal_loaded_edit_leave_goes_through_the_replace_sheet_before_patching` |
| (12-17 #506) 확인된 보냄 `401` → 같은 계정 번호 로그인: 시트를 다시 열지 않고 그 모양 그대로 한 번 더, 성공하면 마당 + 토스트, 임시 저장된 글 지움. 또 `401`이면 다시 로그인 시트 | `after_confirm_401_same_account_login_resends_the_loaded_text_without_reopening_the_replace_sheet`, `after_confirm_401_same_account_login_resends_{make_private,leave_again}_in_the_same_shape_without_asking_again`, `after_confirm_401_and_login_a_second_401_opens_the_login_sheet_again_and_the_next_login_resends`(replace-confirm-401) |
| (12-17 #506) 확인된 보냄 `401` → 다른 계정: `/answers`의 `PATCH`·`POST`·`DELETE` 0, 기기·화면에 앞 계정의 글 없음, 글쓰기 닫힘, 마당 다시 받음 + "로그인했어요", "이 답은 이제 없어요"·"남기지 못했어요" 없음, 앞 계정의 답 그대로 | `after_confirm_401_other_account_login_sends_no_answer_request_and_leaves_no_previous_account_text`, `after_confirm_401_other_account_login_never_sends_the_confirmed_{make_private,leave_again}` |
| (12-17 #506, 12-27 #755) 로그인 시트 ×·Esc·뒤로: 요청 0, 불러온 고치기, 글 그대로, 입력칸 포커스, 다음 "저장"은 다시 묻고 확인하면 보내지 않고 바로 로그인 시트, 같은 계정으로 로그인하면 묻지 않고 한 번 보냄, 다른 계정이면 0 | `after_confirm_401_closing_the_login_sheet_by_{close_button,esc,back}_stays_in_loaded_edit_sends_nothing_and_the_next_save_asks_again`, `after_confirm_401_closing_the_login_sheet_and_confirming_again_then_another_account_login_sends_nothing` |
| (12-17 #506) 이어 보낸 요청 실패: 서버 오류·끊김 → 머묾 + 다시 물음, `404` → "이 답은 이제 없어요" + 글쓰기 닫힘 + 내 답 다시 받음 + 고치던 글 지움, `409 season_closed` → 닫힌 시즌 읽기 + 글은 기기에 | `after_confirm_401_and_same_account_login_a_failed_resend_{server_error,network_down}_stays_in_loaded_edit_and_the_next_leave_asks_again`, `after_confirm_401_and_same_account_login_a_resend_404_shows_the_answer_is_gone_and_closes_the_writer`, `after_confirm_401_and_same_account_login_a_resend_409_season_closed_shows_closed_read_mode_and_keeps_the_text_on_the_device` |
| (12-17) 경계 표: 시트를 연 사이 그 답이 지워짐(`404`), 시즌이 닫힘(`409 season_closed`) | `replace_sheet_open_while_the_answer_is_deleted_elsewhere_then_leave_gets_404_and_shows_the_answer_is_gone`, `replace_sheet_open_while_the_season_is_closed_then_leave_gets_409_and_shows_closed_read_mode` |
| (12-17 #506) 그냥 [고치기]의 `401`: 같은 계정은 묻지 않고 이어 보냄, 다른 계정은 `PATCH` 0 + 고치기 저장분 지움, 로그인 시트를 닫으면 고치기에 머물고 다음 "저장"은 묻지도 보내지도 않고 로그인 시트, 로그인하면 한 번 보냄(12-27 #755) | `plain_edit_401_same_account_login_resends_without_asking`, `plain_edit_401_other_account_login_sends_nothing_and_clears_the_edit_text`, `plain_edit_401_closing_the_login_sheet_stays_in_edit_and_the_next_save_opens_the_login_sheet_without_asking_or_sending` |
| (12-17 #506) 로그인 시트를 연 채(번호 단계) 새로고침: 불러온 고치기 + 로그인 시트, 로그인을 끝내도 저절로 `PATCH` 없음, 다음 "남기기"는 다시 물음 | `reload_at_the_phone_step_reopens_loaded_edit_and_finishing_login_does_not_resend_and_the_next_leave_asks_again` |
| (12-17 #506) 로그인 시트를 연 채 새로고침 × 다른 계정으로 로그인: `/answers` 요청 0(PATCH는 401을 받은 하나 그대로), 글쓰기 닫힘, 화면·기기에 앞 계정의 글 없음 | `reload_at_the_phone_step_then_other_account_login_sends_nothing_closes_the_writer_and_leaves_no_previous_account_text` |
| (12-17 #506) 계정이 붙지 않은 고치기 저장분은 다른 계정과 같이 다룬다: 새로고침 뒤 세션 없이 고친 글(로그인 시트 Esc → 한 글자 → 남기기 → 확인 → 로그인 시트)도 다른 계정 로그인 뒤 보내지 않고 지운다, 글쓰기 닫힘 | `edit_text_saved_while_logged_out_after_reload_is_treated_as_another_account_and_never_sent_by_the_other_account` |
| (12-17 #508) 지우기 확인 시트가 열린 채 새로고침: 시트 없음, 내 답 읽기(서버 본문, 닫기 × 포커스), 임시 저장 줄, 임시 저장된 글 그대로, `GET`이 아닌 요청 0 | `reload_with_the_delete_sheet_open_reopens_read_mode_with_the_row_and_keeps_the_temp_saved_text`(temp-saved) |
| 새 답 쓰기는 그대로(포커스, 묻지 않고 닫힘, 기기에 남음, 다시 열면 채움)                                                                    | new-answer 전부                                                                                                                                                                                                                                                                                                                      |
| 미리보기: 서버 본문, 줄바꿈 없음, 두 줄, 날짜·개수 없음, 나만 보는 답 표시, 바로 바뀜, 닫힌 시즌, 공개 후 접힌 줄·펼치면 숨김, 남의 답 없음 | preview 전부                                                                                                                                                                                                                                                                                                                         |

## 다른 폴더와 부딪히는 것: 풀림(12-16 test-designer, PM 지시)

1. ~~`read-sheet-login/kakao-leave.e2e.ts` 네 테스트의 `409` 띠~~: #458 띠와 링크로 바꿈(아래 acceptance-change).
2. ~~옛 이름과 "내 답"을 누르면 바로 고치기~~: 공용 도우미를 새 이름으로 바꾸고, 고치는 테스트는 내 답 읽기 → [고치기]로 간다(아래).
3. ~~`closed-season/helpers.ts` `expectReadOnlyWriter`가 `textarea`만 봄~~: 읽기 전용 `textarea`와 `role="article"` "내 답" 둘 다 받는다(PM 판단 12-16, 아래 모호한 점 1).

## acceptance-change: #479 #458로 바꾼 기존 인수 테스트

새 흐름: 질문 줄·칩 "내 답" → 내 답 읽기(닫기 "닫기", [고치기]) → [고치기] → 내 답 고치기(닫기 "고치지 않고 내 답으로 돌아가기", 바뀐 글 없으면 내 답 읽기로). `409 already_answered` 뒤 띠는 #458 문구 4와 링크 "남긴 답 보기", `PATCH` 없음.

공용 도우미(이름만 바뀜, 쓰는 모든 테스트에 든다):

| 파일 | 앞 판 | 지금 |
|---|---|---|
| `flow-01/helpers.ts` `myAnswerRow` | `{질문}, 내 답 고치기` | `{질문}, 내 답 보기`. 새 도우미 `editButton`, `openMyAnswerEditor`(누름 → [고치기] → 입력칸 쓸 수 있음) |
| `flow-02/helpers.ts` `privateRow` | `{질문}, 나만 보는 내 답 열기` | `{질문}, 나만 보는 내 답 보기` |
| `flow-02/helpers.ts` `closeWithoutEditing` | "고치지 않고 닫기" | "고치지 않고 내 답으로 돌아가기". 새 도우미 `closeReadMode`("닫기"), `editRow`(질문 시트 줄 → 읽기 → [고치기]) |
| `flow-03/helpers.ts` `myAnswerChip`·`privateChip` | `, 내 답 고치기`·`, 나만 보는 내 답 열기` | `, 내 답 보기`·`, 나만 보는 내 답 보기`. `editButton`·`openMyAnswerEditor`·`closeReadMode`를 다시 내보냄 |
| `closed-season/helpers.ts` `expectReadOnlyWriter`·`expectWriterShown`·`focusIsInsideWriter` | 글 칸 = `textarea` | 글 칸 = 읽기 전용 `textarea` 또는 `role="article"` "내 답"(`readBox`, `readBoxText`, `expectReadOnlyBody`) |

"내 답"을 누른 뒤 [고치기]를 한 번 더 누르게 바꾼 테스트(기대는 그대로):

- `flow-02/write.e2e.ts`: 고쳐 남기기 테스트 전부(`openRow` → `editRow`).
- `flow-02/private.e2e.ts`, `private-only.e2e.ts`, `last-visible.e2e.ts`, `principles.e2e.ts`: `openRow(… myAnswerRow|privateRow)` → `editRow`.
- `flow-02/solo-note.e2e.ts` `openMyAnswerWriter`(줄 이름 정규식도 새 이름), `solo-summary-failed.e2e.ts`·`solo-summary-retry.e2e.ts`(줄 이름 "내 답 보기", 누른 뒤 [고치기]).
- `flow-03/write.e2e.ts` "only me after reveal" 아홉, `flow-03/last-visible.e2e.ts` `openMyAnswer…`, `owner-last-visible.e2e.ts` 두 여는 함수, `principles.e2e.ts` "공개 후 고치기".
- `closed-season/before-reveal.e2e.ts`·`after-reveal.e2e.ts`·`open-season-backspace.e2e.ts`: 열린 시즌(또는 다시 연 시즌)에서 연 내 답 전부 `openMyAnswerEditor`.
- `history-entries/kakao-leave-unfinished.e2e.ts` `refused_then_edited_from_the_read_sheet`: 읽기 시트 "내 답" → [고치기].
- `writer-esc/writer-esc.e2e.ts`: 닫힌 시즌 Esc, 나만 보기 확인 시트 Esc 둘.

기대가 바뀐 테스트:

| 파일 · 테스트 | 앞 판 | 지금 | 근거 |
|---|---|---|---|
| `writer-esc` `esc_on_my_answer_editor_with_no_change_closes_back_to_the_question_sheet` → `esc_on_my_answer_editor_with_no_change_returns_to_read_mode_and_a_second_esc_returns_to_the_question_sheet` | 바뀐 글 없는 고치기 Esc → 질문 시트 | Esc → 내 답 읽기, 한 번 더 Esc → 질문 시트 | 03 "고치기에서 나가기" 바뀐 글 없음(❓Q3-479a A) |
| `writer-esc` `a_second_esc_after_closing_the_private_confirm_sheet_closes_the_writer` | 두 번째 Esc → 질문 시트 | 두 번째 Esc → 내 답 읽기, 세 번째 → 질문 시트 | 같음 |
| `flow-02/write.e2e.ts` `closing_without_editing_sends_nothing_and_returns` | "고치지 않고 닫기" → 마당 쪽으로 닫힘 | "고치지 않고 내 답으로 돌아가기" → 내 답 읽기([고치기] 보임) → "닫기" → 닫힘, `PATCH` 없음 | 문구 7a·7b |
| `read-sheet-login/kakao-leave.e2e.ts` `{kakao,control_phone}_leave_{before,after}_reveal_on_a_question_this_account_already_answered_does_not_overwrite_and_shows_the_failed_band` → `…_shows_the_already_answered_band` | 띠 "남기지 못했어요" | `role="status"` 띠 "이 질문에 남긴 답이 이미 있어요. 쓴 글은 이 기기에 그대로 둘게요." + "남긴 답 보기". `PATCH` 없음 그대로 | 03 #458, 문구 4 |
| `history-entries/kakao-leave-unfinished.e2e.ts` `expectRefused`(모든 `kakao_*refused*`) | 띠 "남기지 못했어요" | #458 띠, `PATCH` 없음 | 같음 |
| `closed-season/before-reveal.e2e.ts` `rows_without_my_answer_have_no_write_chip_in_a_closed_season`, `rows_without_my_answer_show_write_chip_in_an_open_season`; `after-reveal.e2e.ts` `rows_and_reveal_card_have_no_write_chip_for_a_reader_in_a_closed_season`(`myAnswerChip` 0개), `reader_writer_of_my_shared_answer_has_leave_button_in_an_open_season`(`closedMyAnswerChip` 0개) | 열린 시즌 `내 답 고치기`와 닫힌 시즌 `내 답 보기`가 서로 없음 | 그 검사를 뺐다(이제 같은 이름). 옛 이름 `, 내 답 고치기`가 없는 검사는 남김 | #479 문구 6 |
| `closed-season` 함께하지 않은 사람 줄 검사(정규식) | `쓰기 / 내 답 고치기 / 나만 보는 내 답 열기` 없음 | 새 이름 `내 답 보기 / 나만 보는 내 답 보기`도 없음 | #479 |

12-17(대표 결정)로 기대 문장이 바뀐 테스트(테스트 코드는 공용 상수만 바뀜):

| 파일 · 테스트 | 앞 판(12-16) | 지금(12-17) | 근거 |
|---|---|---|---|
| `my-answer/helpers.ts` `ALREADY_BAND`(`alreadyBand`) → `already-answered` 전부, `read-sheet-login/kakao-leave.e2e.ts` `…_shows_the_already_answered_band` 넷, `history-entries/kakao-leave-unfinished.e2e.ts` `expectRefused`(모든 `kakao_*refused*`) | 띠 "…쓴 글은 이 기기에 그대로 둘게요." | "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요." | 문구 9(12-17 대표) |
| `my-answer/helpers.ts` `DISCARD_SUB` → `edit-mode` `{close,esc,back}_with_changes_opens_the_confirm_sheet_with_focus_on_keep_editing` | 보조 줄 "남긴 답은 그대로예요" | "지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요." | 덧붙임(12-17 대표 "가 a") |
| `edit-mode` `confirm_sheet_names_are_not_the_draft_words` | — | 앞 판 보조 줄이 없다는 검사를 더함 | 같음 |

`read-sheet-login/README.md`와 `kakao-leave.e2e.ts` 주석의 띠 문장도 맞췄다.

바꾸지 않은 것: `diary/`의 "고치지 않고 닫기"(03 "내 답 읽기와 고치기" 범위가 마당의 질문 시트·읽기 시트이고, 다이어리에서 연 글쓰기는 #480이 정한다).

## 모호한 점

1. 읽기 글 칸이 `textarea`(읽기 전용)인지 `role="article"` 요소인지: flows는 "입력칸 읽기만", 시안은 article. PM 판단(12-16): 둘 다 받는다. `closed-season/helpers.ts`도 둘 다 받게 바꿨다.
2. `409` 뒤 다시 "남기기": 03은 "새 답 남기기(`POST`)만 다시 보낸다"이다. 이 폴더는 `PATCH`가 없고 보낸 것이 모두 `POST`인 것만 본다. 아무것도 보내지 않는 구현도 통과한다.
3. `409` 뒤 글쓰기를 연 채 새로고침하면 어느 모양인지(새 답 쓰기 + 띠? 띠 없이?) 정해지지 않았다. 테스트하지 않는다. 닫은 뒤 새로고침만 본다.
4. 확인 시트의 가림막 누름: 시안 2절은 "이어서 하기"와 같다고 한다. 가림막의 공개 이름이 없어 테스트하지 않는다.
5. 미리보기 뒤 "…": CSS(`line-clamp`)인지 글자인지 정하지 않았다. 보이는 줄이 두 줄까지인 것만 본다.
6. 미리보기 설명(`aria-describedby`)의 나만 보는 답 앞말: 문구 8b는 "나만 보는 답, ", 시안은 "나만 보는 답 ·". 쉼표와 가운뎃점 둘 다 받는다.
7. 혼자 시즌(링크 없음, [고치기] 있음, 미리보기 있음): 공개 전 가짜 API(흐름 02)에 혼자 시즌이 없다. PM 판단(12-16): 이번에는 뺀다. 아래 "남은 것".
8. 바뀐 글 없는 고치기에서 "남기기"를 누를 때: 명세가 없다. 테스트하지 않는다.
9. 고치기에서 바뀐 글 없이 나만 보기: 03은 "바뀐 글이 있으면 `{body, is_private: true}`, 내 답 읽기에서는 본문 없이"만 말한다. 이 폴더는 `is_private: true`와, `body`가 있으면 서버 본문과 같은 것만 본다.

10. 30일 경계: 문구 12 "쓴 날부터 30일이 지나거나", 03 "마지막으로 고친 때부터 30일 뒤 지움". 정확히 30일 0초에 지우는지 남기는지 정하지 않았다. 29일 23시간(남음)과 30일 5분(지움)만 본다. 지우는 때(앱 시작, "내 답"을 열 때)도 정하지 않아 새로고침 뒤 "내 답"을 연 다음 기기 저장소를 본다.
11. "서버에 아무것도 보내지 않는다"([불러와 고치기], [지우기]): 읽기 요청(`GET`, 예: 내 답 다시 받기)도 금지인지 정하지 않았다. `GET`이 아닌 요청이 없는 것만 본다.
12. 줄 버튼의 접근 이름: 문구 11은 "보이는 글자 그대로", 시안 7절 스크린리더는 "임시 저장된 글 불러와 고치기"·"임시 저장된 글 지우기". 둘 다 받는다(문구 파일이 이기는 규칙 C-479e).
13. 바꿔 남기기 확인 시트 성공 뒤 `PATCH` 본문: 03은 `{body}`. 이 폴더는 `body`가 그 글이고, `is_private`가 있으면 지금 값과 같은 것만 본다. "다시 남기기"·"나만 보기"는 03 표대로 정확히 `{body, is_private}`를 본다.
14. 바꿔 남기기 시트를 연 채 다른 누름(예: 시트 뒤 "나만 보기로 바꾸기")은 시트가 막는다고 보고 테스트하지 않는다. ~~확인 뒤 `401`은 끊는 장치가 없어 테스트하지 않는다~~ 12-17 #506: `session.ts`가 세션을 끊고 같은·다른 계정으로 로그인시킨다. `replace-confirm-401.e2e.ts`가 본다.
15. 불러온 고치기에서 확인 뒤 실패의 띠 문장: "지금 규칙(띠)"이라 문장을 보지 않는다. 고치기에 머무는 것과 다음 "남기기"가 다시 묻는 것만 본다.
16. 로그아웃·계정 삭제·다른 계정 로그인 때 지움: 지금 규칙(Q3-9, Q3-170b)이라 이 폴더에서 다시 보지 않는다. 예외: 확인 뒤 `401` → 다른 계정(#506)은 `replace-confirm-401`이 본다.
17. (#506) `401` 뒤 로그인 시트의 한 줄: 03은 "로그인 시트(지금 규칙)"라고만 한다. 남기기에서 연 시트의 줄("쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.")인지 정하지 않았다. 줄을 보지 않는다.
18. (#506) 다른 계정 로그인 뒤 토스트: 04 화면 순서 5는 "남기기에서 왔으면 '로그인했어요'는 띄우지 않는다"이고, 03 #506 표는 "토스트 '로그인했어요'"다. 03 #506 표를 따른다(나타난 적이 있는지만 본다).
19. (#506) "이 답은 이제 없어요"(문구 5)의 자리와 "닫기": 03은 "글쓰기를 닫고"다. 이 폴더는 문장이 보이고 글쓰기(글 칸이 든 dialog)가 닫히는 것을 본다. 문장이 글쓰기 안에 남아 "닫기"를 눌러야 닫히는 모양이면 실패한다. `404` 뒤 임시 저장된 글(새 답 쓰던 글)을 지우는지는 명세가 없다. 고치던 글(덧붙인 글)이 지워지는 것만 본다.
20. (#506) 로그인 시트를 연 채 새로고침: 세션이 없는 채 다시 불러오므로 `GET /auth/me`·요약이 `401`이다. 03은 "불러온 고치기로 다시 연다"고 한다. 로그인을 끝낸 뒤 어디에 있는지는 명세가 없다. 이 폴더는 로그인 시트가 닫히고 불러온 고치기(글 그대로)에 머문다고 본다. 번호 단계에서 새로고침만 본다(인증번호 단계는 04가 번호 입력부터 다시 연다).
21. (#506) `409 season_closed` 뒤 닫힌 시즌 내 답 읽기의 포커스와 토스트 문장은 보지 않는다(분기표 "위 줄 문구 토스트"의 문장이 이 폴더에 없다). "그 밖의 `409`"(`question_archived`·`question_deleted`·`season_deleted`)는 그 오류의 지금 규칙이라 보지 않는다.
22. (#506) "그 모양 그대로": 이어 보낸 `PATCH`의 본문이 첫 `PATCH`(401을 받은 것)의 본문과 같은지 본다. 남기기는 `{body}`이고 `is_private`가 있으면 지금 값과 같은 것만 본다(모호한 점 13).

## 첫 실행과 변형 확인(test-designer 12-16)

- 지금 구현(390a3a4 위)에서 chromium-360: 82개 중 73개 실패, 9개 통과. 통과는 새 답 쓰기 여섯(회귀 막기), 닫힌 시즌 읽기 둘, 로그인 전 미리보기 없음 하나.
- 폐기용 사본에서 구현을 일부러 틀리게 한 변형 넷을 모두 잡았다.
  1. 띠 글자만 문구 4로 바꾸고 `409` 뒤 다시 "남기기"가 지금처럼 `PATCH`로 덮음: `before_reveal_kakao_…`, `after_reveal_kakao_…` 실패(번호 경로는 지금도 덮지 않아 통과).
  2. 읽기 모양에서 입력칸에 포커스: `closed_season_my_answer_opens_read_mode_without_the_edit_button`, `after_reveal_closed_season_…` 실패.
  3. 새 답 쓰기에서 입력칸에 포커스를 주지 않음: new-answer 넷 실패.
  4. 새 답 쓰기 닫기 ×가 기기의 쓰던 글을 지움: `close_on_a_new_answer_…` 실패.

## 첫 실행과 변형 확인(test-designer 12-17)

- 지금 구현(e09c9d8 위)에서 chromium-360: 새 두 파일 52개 모두 실패. 모두 띠 문장(문구 9)에서 멈춘다.
- 시험 장치 확인(폐기용 사본에서 띠 상수만 앞 판으로, 임시 저장 줄 검사를 건너뜀): 지금 구현에 이미 있는 길(그냥 [고치기], 닫힌 시즌, 다른 기기, 그 답이 지워짐, 30일 두 경계, 미리보기)의 12개가 통과했다. 띠만 앞 판으로 돌렸을 때 실패 48개의 멈춘 곳은 모두 임시 저장 줄(없음)이다.
- 폐기용 사본에서 구현을 일부러 틀리게 한 변형 넷을 모두 잡았다.
  1. 30일을 60일로: `temp_saved_text_is_removed_after_30_days_and_the_row_is_gone` 실패.
  2. 30일을 29일로: `temp_saved_row_still_shows_29_days_and_23_hours_after_writing` 실패.
  3. 그냥 [고치기]로 고쳐 남기면 그 질문의 새 답 쓰던 글(임시 저장된 글)도 지움: `plain_edit_and_leave_does_not_ask_patches_the_server_body_and_keeps_the_temp_saved_text`, `plain_edit_leave_sends_without_the_replace_sheet` 실패.
  4. "내 답"을 열면 임시 저장된 글을 말없이 지움: 위 둘과 `edit_mode_from_the_plain_edit_button_has_no_temp_saved_row_and_uses_the_server_body` 실패.
- 불러온 고치기·바꿔 남기기 확인 시트의 변형(확인 없이 `PATCH`, [지우기]가 글을 남김, 그냥 [고치기]에서도 시트)은 그 기능이 아직 없어 만들 수 없었다. 구현 뒤 qa-reviewer가 확인한다.

## 첫 실행과 변형 확인(test-designer 12-17 #506 #508)

- 지금 구현(8e787a8 위)에서 chromium-360: 새 테스트 21개 가운데 3개 통과, 18개 실패.
  - 통과: `plain_edit_401_same_account_login_resends_without_asking`(지금 규칙), 경계 표 둘(`replace_sheet_open_while_the_answer_is_deleted_elsewhere_…`, `replace_sheet_open_while_the_season_is_closed_…`).
  - 불러온 고치기의 확인 뒤 `401` 열다섯과 새로고침 하나: 로그인 시트가 열리지 않고 "남기지 못했어요" 띠가 뜬다(`expectLoginSheet`에서 멈춤).
  - `plain_edit_401_other_account_…`: 다른 계정 세션으로 `PATCH`가 나간다. `plain_edit_401_closing_the_login_sheet_…`: 로그인 시트를 닫은 뒤 입력칸에 포커스가 없다.
  - `reload_with_the_delete_sheet_open_…`(#508): 새로고침 뒤 글쓰기가 열리지 않는다.
- 폐기용 사본에서 구현을 바꾼 변형으로 시험 장치를 확인했다.
  - M0(장치 확인): 확인 뒤 `401`이면 바꿔 남기기 확인 시트 기록을 로그인 시트 기록으로 바꿔 끼우고, 로그인 뒤 지금처럼 이어 보낸다. 같은 계정의 남기기·나만 보기 테스트가 통과했다. 다른 계정 테스트는 "새로 로그인한 계정으로 /answers의 PATCH·POST·DELETE가 나가지 않는다"에서 실패했다(다른 계정이어도 `PATCH`를 보내는 변형을 잡는다).
  - M2: M0 + 로그인 뒤 바꿔 남기기 확인 시트를 다시 연다: `after_confirm_401_same_account_login_resends_the_loaded_text_…`가 "한 번 더 보낸다"에서 실패.
  - #508 고침(지우기 시트 기록을 새로고침에 남기고 시작 때 한 칸 돌아감): `reload_with_the_delete_sheet_open_…` 통과.
  - M4: 새로고침 때 [지우기]를 한 것으로 본다: "시트는 닫힌 채"에서 실패. M4b: 시트는 닫고 임시 저장된 글만 말없이 지운다: "임시 저장된 글이 말없이 지워지지 않는다"에서 실패.

## 남은 것

- 혼자 시즌의 내 답 읽기·[고치기]·미리보기: 흐름 02 가짜 API에 혼자 시즌이 없다(모호한 점 7, PM 판단 12-16). `flow-02/solo-note.e2e.ts`는 혼자 시즌 고치기에 내 답 읽기 → [고치기]로 닿는 것만 본다.
- 다이어리에서 연 글쓰기의 읽기·고치기: #480.
- ~~(12-17) 바꿔 남기기 확인 뒤 `401`, 시트를 연 사이 그 답이 지워짐(`404`), 불러온 고치기 중 시즌이 닫힘(`409 season_closed`)~~ 12-17 #506에서 `replace-confirm-401.e2e.ts`가 본다.
- (#506) 카카오 길: 03 #506 표의 카카오 줄(돌아오면 불러온 고치기를 되살리고 이어 보냄, 다른 계정이면 보내지 않음). `04-login.md` 4절 "돌아갈 곳" 표에 "고쳐 남기기" 줄이 아직 없다. PM이 후속 이슈로 뺐다.
- (#506) 다른 계정이 닉네임 짓기 전 계정일 때(닉네임 짓기 → 마당), 로그인 실패(인증번호 잠금 등) 뒤 머묾, 그 밖의 `409`.

## #691 글 칸을 눌러 고치기·머리 ⋯/"저장"·확인 시트 높이 (test-designer 12-22)

명세: `03-answer.md` "글 칸을 눌러 고치기"(상태 이름, 화면 표, 1–10, 새로고침 표, 경계, "절대 일어나지 않는다" 1–4), "확인 시트 높이", `04-login.md` "로그인 시트 높이", `system.md` 4·6·6-0·6-1·8-1 "초점 색", 문구 `my-answer-read-edit-copy.md` 14a·14c·16–28. 결정: Q3-691a B("저장"), Q3-691b A(첫 안내 없음), Q3-691c A(다이어리 처음부터 "저장"), Q3-691d A(바뀐 글 없음 × 닫기 = 글쓰기 닫힘).

새 파일: `tap-to-edit.e2e.ts`(WebKit 목록에도), `save-states.e2e.ts`, `more-menu-box.e2e.ts`, `focus-color.e2e.ts`, `sheet-height.e2e.ts`. CI `--list`와 `tests/rules/ci-steps.test.ts`에 넣음.

### 명세 문장 ↔ 테스트 (#691)

| 명세 | 테스트 |
| --- | --- |
| 화면 표 "내 답 읽기": ⋯, 키보드 닫힘, 연필, 읽기 아래 줄 | `read-mode` 전부(`expectReadMode`), `tap-to-edit` `pencil_is_shown_in_read_mode_and_hidden_from_assistive_technology` |
| 화면 표 "고치기(바뀐 글 없음)": ⋯, 포커스, 연필 없음, 읽기 아래 줄 | `tap-to-edit` `pressing_the_text_box_once_enters_unchanged_edit_with_focus_and_sends_nothing`, `the_bottom_line_and_head_change_with_the_text_and_come_back_when_restored`, `pencil_is_gone_in_unchanged_edit_and_in_changed_edit_and_comes_back_in_read_mode` |
| 화면 표 "고치기(바뀐 글 있음)": "저장"(보이는 답·나만 보는 답), 고치기 아래 줄, 임시 저장 줄 숨김 | `edit-mode` `pressing_the_text_box_opens_edit_mode_with_the_server_body_and_the_save_pill_appears_only_after_a_change`, `private_answer_edit_shows_the_save_pill_only_after_a_change`, `temp-saved` `pressing_the_text_box_uses_the_server_body_and_the_temp_saved_row_hides_only_while_the_text_is_changed`, `flow-02/write` `my_answer_edit_opens_filled_with_focus_and_shows_the_save_pill_and_edit_line_only_after_a_change` |
| 화면 표 "읽기 전용": ⋯, 누르면 고르기만, 연필 없음, "닫힌 시즌이라 고칠 수 없어요" | `tap-to-edit` `pressing_the_read_only_text_box_does_not_focus_change_or_show_a_pencil`, `the_read_only_text_box_can_still_be_selected_for_copying`, `read-mode` `closed_season_*` |
| ⋯와 알약은 함께 보이지 않는다(절대 3) | `tap-to-edit` `property_the_more_button_and_the_save_pill_are_never_shown_together`(fast-check 4회) |
| ⋯ 메뉴: [지우기] 하나, ⋯ 아래 오른쪽 맞춤, 폭 128–min(240, 폭−40), 줄 48 | `more-menu-box` 넷 × 360·390 |
| 1 짧게 한 번 누름(탭·클릭) → 고치기(바뀐 글 없음), 보내지 않음 | `tap-to-edit` `pressing_the_text_box_once_…`, `tapping_the_text_box_with_a_finger_enters_unchanged_edit`, `pressing_the_text_box_of_a_private_answer_…` |
| 1 끌어 스크롤 → 바뀌지 않음(절대 4) | `drag_scrolling_over_the_text_box_with_a_finger_does_not_enter_edit`(Chromium) |
| 1 길게 눌러 고름 → 바뀌지 않음, 고른 글 남음 | `a_press_that_ends_with_selected_text_does_not_enter_edit_and_keeps_the_selection` |
| 1 마우스로 끌어 고름 → 바뀌지 않음 | `mouse_drag_selecting_text_does_not_enter_edit_and_keeps_the_selection` |
| 1 고른 글이 있는 채 짧게 누름 → 고르기만 풀림, 다음 누름이 고치기 | `pressing_the_text_box_with_selected_text_only_clears_the_selection_and_the_next_press_enters_edit` |
| 1 연필을 누름 = 글 칸 | `pressing_the_pencil_enters_edit_like_pressing_the_text_box` |
| 1 글 칸 아래 빈 곳 = 글 칸 | `pressing_the_empty_space_below_a_short_text_inside_the_text_box_enters_edit` |
| 1 질문 줄·아래 줄·임시 저장 줄 빈 곳 → 바뀌지 않음 | `pressing_the_question_line_does_not_enter_edit`, `pressing_the_bottom_line_does_not_enter_edit`, `pressing_the_blank_of_the_temp_saved_row_does_not_enter_edit` |
| 1 Tab → 고치기, 2 커서 글 끝 | `tab_into_the_text_box_enters_unchanged_edit_with_the_caret_at_the_end` |
| 1 메뉴가 열린 채 누름 → 메뉴만 닫힘 | `pressing_the_text_box_while_the_menu_is_open_only_closes_the_menu` |
| 1 연 직후 내 답 읽기, 포커스 닫기 ×(절대 2) | `right_after_opening_the_writer_it_is_read_mode_with_focus_on_close`, `read-mode` 전부 |
| 3 바뀐 글 없음 × 포커스 나감 → 내 답 읽기, 묻지 않음, 연필 다시 | `focus_leaving_an_unchanged_edit_returns_to_read_mode_without_asking`, `pencil_is_gone_…_comes_back_in_read_mode` |
| 3 바뀐 글 없음 × 닫기·Esc·뒤로 → 글쓰기 닫힘(Q3-691d A) | `edit-mode` `close_/esc_/back_without_changes_closes_the_writer_to_the_question_sheet_without_asking_or_sending`, `writer-esc` `esc_on_my_answer_editor_with_no_change_closes_the_writer_to_the_question_sheet`, `flow-02/write` `closing_without_editing_sends_nothing_and_closes_the_writer` |
| 3 바뀐 글 있음 × 포커스만 나감 → 알약 그대로, 다시 누르면 포커스 | `focus_leaving_a_changed_edit_keeps_the_save_pill_and_pressing_the_text_box_again_focuses_it` |
| 3 바뀐 글 있음 × 닫기·Esc·뒤로 → 확인 시트, "나가기" → 내 답 읽기 | `edit-mode` "leaving edit mode with changes" 절(그대로), `diary/yard-back`, `azit-visit/yard-link` |
| 3 기준 글로 되돌림 → 바로 ⋯, 아래 줄·임시 저장 줄 돌아옴 | `the_bottom_line_and_head_change_with_the_text_and_come_back_when_restored`, `madang-delete/flow` `edit_mode_has_the_more_button_only_while_the_text_is_unchanged`, `temp-saved` 위 테스트 |
| 3 × 이름 "닫기"/"고치지 않고 내 답으로 돌아가기" | `close_names_follow_the_text_change`, `flow-03/write` `my_answer_chip_opens_the_editor_filled_with_the_private_link` |
| 4 ⋯를 누르면 포커스가 빠져 내 답 읽기 + 메뉴 | `more_in_unchanged_edit_leaves_the_text_box_and_opens_the_menu_with_only_delete` |
| 4 알약이 생겨도 포커스 그대로, aria-live 없음 | `the_save_pill_appearing_keeps_focus_in_the_text_box_and_is_not_announced` |
| 5 낱말: 고칠 때 "저장", 새 답 "남기기" | `new-answer` `expectNewAnswerWriter`, `already-answered` 띠 글쓰기, `save-states` `counterexample_*`, 바꾼 기존 테스트들(아래) |
| 5 다이어리 고치기 처음부터 "저장"(Q3-691c A) | `diary/actions` `edit_opens_the_paper_writer_with_the_body_and_the_save_pill_from_the_start_and_save_sends_patch_body_then_returns_to_diary`, `writer-inert` `diary_writer_open_takes_the_diary_and_the_tab_bar_out_of_the_accessibility_tree` |
| 6 보내는 중 "저장 중…"(12-26 #454), 두 번 눌러도 한 번 | `save-states` `while_saving_the_pill_says_saving_and_a_double_press_sends_once` |
| 6 보내는 중 입력칸 막음, 포커스 그대로 | `while_saving_the_text_box_does_not_take_input_and_keeps_focus` |
| 6 500·503·끊김 → "저장하지 못했어요. 다시 해 주세요.", 글·알약 그대로 | `server_500_/server_503_/disconnected_shows_the_save_failed_band_…`, `save_failure_of_a_private_answer_shows_the_same_save_failed_band`, `flow-02/write` `editing_my_answer_fails_with_the_save_failed_banner_and_keeps_the_edit` |
| 6 새 답 쓰기 실패 띠는 그대로 | `counterexample_new_answer_failure_keeps_the_leave_failed_band` |
| 6 `409 season_closed` → 읽기 전용, 고치던 글은 기기에 | `closed-season/before-reveal` `save_of_my_shared_answer_after_the_season_closed_…`, `closed-season/after-reveal` `save_after_the_season_closed_after_reveal_…` |
| 6 `401` | `replace-confirm-401`(그대로, "저장"으로 바꿈) |
| 7 읽기 전용 ⋯ [지우기] 있음 | `more-menu-box` `closed_season_more_menu_at_*`, `madang-delete/flow` `closed_season_read_mode_has_the_more_button_and_deletes` |
| 8 접근 설명 "눌러서 고칠 수 있어요", 읽기 전용에는 없음 | `the_editable_text_box_has_the_accessible_description`, `expectReadMode({editable:false})` |
| 9 빈 글 → "저장" 보임, "한 줄만 적어도 저장할 수 있어요"(보이는 답도) | `emptying_a_visible_/private_answer_…`, `counterexample_empty_new_answer_says_one_line_is_enough_to_leave`, `flow-02/write` `saving_an_emptied_edit_shows_the_save_toast_and_sends_nothing` |
| 9 링크는 바뀐 글 없음이면 본문 없이, 있으면 고친 글로 | `edit-mode` `make_private_without_changes_in_edit_mode_sends_is_private_true_without_a_body`, `make_private_with_changed_text_sends_the_body_and_is_private_true_in_one_request`, `tap-to-edit` `leave_again_from_an_unchanged_edit_sends_is_private_false_without_a_body`, `leave_again_from_a_changed_edit_sends_the_edited_body_with_is_private_false` |
| 10 불러온 고치기: 처음부터 "저장", ⋯ 없음 | `replace-confirm` `loadedEdit`(`expectChanged`), `madang-delete/flow` `loaded_edit_has_no_more_button` |
| 10 임시 저장된 글이 기준 글과 같아도 불러온 고치기(알약, 나가면 확인 시트) | `tap-to-edit` `loaded_edit_of_a_text_equal_to_the_server_body_still_shows_save_without_more_and_asks_on_close` |
| 7 글쓰기를 연 사이 시즌이 다시 열림 → 연 때 그대로 읽기 전용, 다시 열면 고칠 수 있음 | `tap-to-edit` `a_season_reopened_while_the_writer_is_open_stays_read_only_until_it_is_opened_again` |
| 14a·14c 바꿔 남기기 시트 "저장할까요?"·"저장" | `replace-confirm` `expectReplaceSheet`, `replace-confirm-401` |
| 새로고침: 바뀐 글 없음 → 내 답 읽기, 있음 → 고치기 + 고치던 글 | `tap-to-edit` `reload_in_unchanged_edit_reopens_read_mode_with_the_server_body`, `edit-mode` 새로고침 테스트 |
| 새로고침 표 아래: 기준 글로 되돌리면 고치기 저장분을 지운다 | `tap-to-edit` `restoring_the_base_text_removes_the_edit_copy_and_reload_reopens_read_mode` |
| 경계: 끊긴 채 글 칸을 누름 → 고치기 | `tap-to-edit` `pressing_the_text_box_while_offline_still_enters_edit` |
| 초점 색 파랑(8-1), caret·selection | `focus-color` 다섯 |
| 확인 시트 넷 내용 높이, 390 × 844 위끝 > 56 | `sheet-height` `discard_/temp_delete_/replace_/private_confirm_sheet_is_content_height_below_the_header_at_390x844` |
| 확인 시트에 줄이 생기면 아래 끝 그대로, 위끝 올라감 | `when_a_failure_line_appears_in_the_private_confirm_sheet_its_bottom_stays_and_its_top_rises` |
| 로그인 4-1 내용 맞춤, 줄이 생기면 위끝만 | `login_sheet_4_1_is_content_height_below_the_header_at_390x844`, `when_kakao_start_fails_on_4_1_the_bottom_stays_and_the_top_rises` |
| 번호 → 인증번호 높이 같음, 오류에도 그대로 | `phone_and_code_steps_have_the_same_top_and_an_error_does_not_move_it` |

시험하지 않은 줄: 끌어내림(손잡이)으로 닫기(글쓰기에 손잡이가 있는지 명세가 정하지 않음), 화면 돌림·창 크기 바뀜 뒤 최대 다시 잼, 인증번호 → 닉네임 짓기·어떤 단계에서 4-1로 돌아감(머리 ←의 공개 이름이 없음), 첫 방문 안내 없음(보이지 않는 것을 셀 기준이 없음), 보내는 중 닫기 ×·Esc(❓Q3-448a 열림), 두 기기·공개 시각이 지남 경계(앞 판 테스트 그대로).

### 공개 이름 (#691)

| 요소 | 셀렉터 | 근거 |
| --- | --- | --- |
| 머리 ⋯ | 글쓰기 안 버튼 "이 답에 할 수 있는 것" | 문구 26 |
| 머리 알약(고칠 때) | 글쓰기 안 버튼 "저장". 보내는 중은 이름이 정확히 "저장 중…"이고 `aria-busy="true"`(12-26 #454 acceptance-change) | 문구 16–20 |
| 글 칸 접근 설명 | `aria-describedby`(또는 `aria-description`)에 "눌러서 고칠 수 있어요" | 문구 27 |
| 메뉴 | `role="menu"`, 항목 `role="menuitem"` "지우기" 하나 | #525, 6-0 |
| 실패 띠 | "저장하지 못했어요. 다시 해 주세요." | 문구 22 |
| 빈 글 토스트 | `role="status"` "한 줄만 적어도 저장할 수 있어요" | 문구 21 |

### acceptance-change: #691로 바꾼 기존 인수 테스트

모두 같은 뜻 둘 가운데 하나다: (가) 머리 [고치기] 대신 글 칸을 눌러 고친다(`tapToEdit`, `flow-01/helpers.ts` `openMyAnswerEditor`·`editRow`가 글 칸을 누름, `myAnswerTextBox`·`expectMyAnswerText` 더함), (나) 고칠 때 알약은 바뀐 글이 생긴 뒤 "저장"(보이는 답도), 바뀐 글 없이 닫으면 글쓰기가 닫힌다, 다이어리 고치기는 처음부터 "저장".

| 파일 | 앞 이름 → 새 이름(또는 바뀐 것) |
| --- | --- |
| `my-answer/helpers.ts` | `expectReadMode` [고치기] 있음 → ⋯ 있음·접근 설명, `{withEdit}` → `{editable}`. `expectEditMode` 뜻이 고치기(바뀐 글 없음)로. `expectChanged`·`tapToEdit`·`moreIn`·`accessibleDescriptionOf` 더함. `REPLACE_TITLE` "…남길까요?" → "…저장할까요?", `REPLACE_TITLE_LEAVE_AGAIN` 더함 |
| `my-answer/read-mode.e2e.ts` | `…_and_the_edit_button` → `…_and_the_more_button`; `typing_or_tapping_in_read_mode_does_not_change_it` → `typing_in_read_mode_without_pressing_the_text_box_does_not_change_it`; `closed_season_my_answer_opens_read_mode_without_the_edit_button` → `closed_season_my_answer_opens_read_only_read_mode`; 닫힌 시즌 나만 보는 답·다시 연 시즌·공개 후 셋 이름 맞춤 |
| `my-answer/edit-mode.e2e.ts` | `pressing_edit_…` → `pressing_the_text_box_opens_edit_mode_with_the_server_body_and_the_save_pill_appears_only_after_a_change`; `${how}_without_changes_returns_to_read_mode…` → `${how}_without_changes_closes_the_writer_to_the_question_sheet_without_asking_or_sending`; `a_second_close…` → `after_stop_editing_a_second_close_from_read_mode_closes_to_the_question_sheet`; 성질 테스트(되돌린 글은 묻지 않고 닫힘); `…_leave_…` → `…_save_…` |
| `my-answer/replace-confirm.e2e.ts`, `replace-confirm-401.e2e.ts` | 알약 "남기기" → "저장", 시트 버튼 "남기기" → "저장"(다시 남기기 길은 그대로), 이름의 `leave` → `save`(`loaded_edit_save_opens…`, `replace_sheet_save_patches…`, `…next_save_asks_again`, `…then_save_gets_404/409` 등) |
| `my-answer/temp-saved.e2e.ts` | `edit_mode_from_the_plain_edit_button…` → `pressing_the_text_box_uses_the_server_body_and_the_temp_saved_row_hides_only_while_the_text_is_changed` |
| `my-answer/already-answered.e2e.ts`, `preview.e2e.ts`, `new-answer.e2e.ts` | [고치기] → 글 칸 누름, 고친 뒤 "저장"; 새 답 글쓰기에 "저장" 없음 확인 더함; `preview_is_updated_right_after_edit_and_save` |
| `flow-02/write.e2e.ts` | `editing_my_answer_fails_…` 띠 "저장하지 못했어요", `my_answer_edit_opens_filled_…_only_after_a_change`, `closing_without_editing_sends_nothing_and_closes_the_writer`, `saving_an_edit_…`, `saving_an_emptied_edit_shows_the_save_toast…`, `double_tapping_save_on_an_edit_…` |
| `flow-02/private.e2e.ts`, `private-only.e2e.ts`, `last-visible.e2e.ts` | "저장"은 바뀐 글 뒤에만; 링크 뒤 글은 `textOf`(읽기 글 칸일 수 있음); `edited_text_stays_in_the_writer_after_the_refusal_and_can_be_saved_as_an_edit` |
| `flow-02/solo-note.e2e.ts`, `solo-summary-failed.e2e.ts`, `solo-summary-retry.e2e.ts` | [고치기] → 글 칸 누름; `solo_season_owner_editing_a_leftover_private_answer_sees_no_private_marks_and_leaves_with_namgigi` → `…_and_saves_with_the_edit_pill`("남기기" → "저장", 모호한 점 #691-6) |
| `flow-03/write.e2e.ts`, `last-visible.e2e.ts`, `owner-last-visible.e2e.ts` | × "닫기"(바뀐 글 없음)·"고치지 않고…"(있음); `editing_my_answer_after_reveal_patches_the_body_only` 알약 "저장"; `my_private_answer_opens_with_save_and_leave_again_after_reveal` "저장"은 바뀐 글 뒤 |
| `closed-season/before-reveal.e2e.ts` | `leave_after_the_season_closed_…` → `save_of_my_shared_answer_after_the_season_closed_…`; `writer_of_my_shared_answer_has_leave_button_in_an_open_season` → `…_shows_the_save_pill_after_a_change_in_an_open_season`; `…_leaves_an_edit_…` → `…_saves_an_edit_…`; `reopened_season_writer_is_editable_again_with_leave_and_save` → `…_and_saves`; `leave_of_my_shared_answer_after_another_device…` → `save_of_my_shared_answer_…` |
| `closed-season/after-reveal.e2e.ts` | `leave_after_the_season_closed_after_reveal_…` → `save_after_…`; `reader_writer_of_my_shared_answer_has_leave_button_in_an_open_season` → `…_shows_the_save_pill_after_a_change_in_an_open_season`; `leave_of_my_shared_answer_after_reveal_after_another_device…` → `save_of_…` |
| `writer-esc/writer-esc.e2e.ts` | `esc_on_my_answer_editor_with_no_change_returns_to_read_mode_and_a_second_esc_returns_to_the_question_sheet` → `esc_on_my_answer_editor_with_no_change_closes_the_writer_to_the_question_sheet`; `a_second_esc_after_closing_the_private_confirm_sheet_closes_the_writer` 두 번째 Esc가 바로 질문 시트로 |
| `madang-delete/flow.e2e.ts` | `edit_mode_has_no_more_button` → `edit_mode_has_the_more_button_only_while_the_text_is_unchanged`; 닫힌 시즌 [고치기] 없음 → 쓸 수 있는 입력칸 없음 |
| `history-entries/kakao-leave-unfinished.e2e.ts` | 거절 뒤 고치기 알약 "저장" |
| `diary/actions.e2e.ts` | `edit_opens_the_paper_writer_with_the_body_and_leave_sends_patch_body_then_returns_to_diary` → `…_and_the_save_pill_from_the_start_and_save_sends_patch_body_then_returns_to_diary`; 다른 고치기 "남기기" → "저장" |
| `diary/closed-writer.e2e.ts`, `closed-save.e2e.ts`, `refusals.e2e.ts`, `reload-after-writer.e2e.ts`, `writer-inert/writer-inert.e2e.ts` | 다이어리 고치기 알약 "남기기" → "저장"(Q3-691c A) |
| `diary/yard-back.e2e.ts`, `azit-visit/yard-link.e2e.ts` | 읽기 표시 [고치기] → ⋯; 고치기는 글 칸 누름 + 바뀐 글 → × → "나가기" |

### 모호한 점 (#691)

1. 연필은 공개 이름이 없다(장식, `aria-hidden`). `tap-to-edit` `pencilBox`는 글쓰기 안의 보이는 `aria-hidden` 요소 가운데 8–64px이고 가운데가 글 칸(바깥 24px까지) 오른쪽 아래 사분면에 있는 것을 연필로 본다. 다른 장식이 그 자리에 있으면 틀릴 수 있다. 구현이 연필에 `data-` 이름을 붙이지 않는 한 이 방법을 쓴다.
2. "다시 남기기" 길(나만 보는 답을 고친 뒤 "다시 남기기")의 바꿔 남기기 시트 제목·버튼: 문구 파일 14a는 보이는 답 머리 "저장" 길만 고쳤다. 테스트는 앞 판 "…남길까요?"·"남기기"를 그대로 기대한다(`REPLACE_TITLE_LEAVE_AGAIN`). content-writer 확인이 필요하다.
3. ~~나가기 확인 시트 제목이 "저장하지 않고"로 바뀌는지 열려 있다.~~ 풀림(12-22 PM 판단, 대표 "둘 다 저장으로 바꿈"): "고친 글을 저장하지 않고 나갈까요?"를 기대한다(`DISCARD_TITLE`). 문구 문서는 PM이 맞춘다. 2·6도 PM 답: 쓴 대로("다시 남기기" 길은 "남기기", 혼자 시즌도 "저장").
4. 풀림(12-26 #454, `system.md` 5-3): 보내는 중 알약은 글자 "저장 중…"과 `aria-busy`를 둘 다 가진다. 끊김의 띠는 "저장됐는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요."다(`save-states` `disconnected`).
5. 시트 판(바탕이 있는 상자)은 공개 이름이 없다. `sheet-height` `sheetBox`는 제목에서 위로 올라가 바탕이 투명하지 않은 첫 요소를 판으로, 그 안 잎 요소·단추의 위·아래 끝을 내용으로 본다. "내용 높이"는 판 빈 곳 합 ≤ 120px로 잰다(고정 620이면 실패). 숫자 120은 명세 값이 아니라 손잡이 위 8·아래 여백을 넉넉히 본 test-designer 값이다.
6. 혼자 시즌의 남은 나만 보는 답(Q0-169g (b), 머리 "남기기")과 Q3-691a B("고칠 때는 모두 저장")가 부딪친다. 테스트는 "저장"으로 읽었다(`solo-note`). planner 확인이 필요하다.
7. 초점 고리가 요소 자신에 있는지 조상(`:focus-within`)에 있는지 정하지 않았다. `focus-color`는 요소 또는 글쓰기 안 가장 가까운 조상의 `outline`을 본다. 고리를 `box-shadow`로 그리면 실패한다(8-1 "3px 실선 outline").
8. `::selection` 바탕 "`--focus` 22%"의 정확한 알파: `0.2x`로 받는다. Chromium에서만 잰다.
9. 다이어리 글쓰기 머리에 ⋯가 없는지: 명세는 "처음부터 알약"과 "⋯와 알약은 함께 보이지 않는다"만 적었다. 테스트는 둘을 합쳐 다이어리 고치기에 ⋯가 없다고 본다.
10. 길게 누름은 브라우저마다 click을 내는지가 다르다. 테스트는 "누름이 끝날 때 고른 글이 있음" 모양(pointerdown → 고름 → pointerup → click)을 합성해 본다.
11. 7 "다음에 '내 답'을 열면 고칠 수 있다": 질문 시트가 시즌 상태를 언제 다시 받는지(시트를 다시 열 때인지, 새로고침 때만인지) 명세가 정하지 않았다. 테스트는 새로고침 뒤 다시 연 글쓰기가 고칠 수 있는지만 본다.

### 시험 범위 (12-22 구현 뒤)

- `nonGetCalls`는 `POST /client-reports`(화면 보기·Web Vitals 보고, `contracts/client-reports.md`)를 세지 않는다. 답·시즌·계정 API의 POST·PUT·PATCH·DELETE는 센다.
- `diary/actions` "다이어리 글쓰기 머리에는 ⋯가 없다"는 글쓰기 dialog 안만 센다(뒤 다이어리 카드의 ⋯는 대상이 아니다).
- `diary/action-menu` 줄 높이는 48이다(`system.md` 6-0 "⋯ 메뉴" 12-22: 48, 전 52, 다이어리 등 다른 ⋯ 메뉴는 항목만 다르다. 시안 `rules.md` 표 "⋯ 메뉴 줄" `diary/AnswerMenu` 52 → 48). `11-azit-diary.md` "답 동작"의 "줄 높이 52px"(12-16)는 앞 판이다.

### 시점에 기대지 않기 (12-22 검증)

상자 위치·크기·계산된 색을 재는 시험(`more-menu-box`, `sheet-height`, `focus-color`, `tap-to-edit` 연필)은 재기 전에 `settled(scope)`(`helpers.ts`)를 부른다: 그 요소 안·위에서 도는 끝이 있는 움직임(transition·animation)이 끝나고 두 프레임 뒤. 시간으로 기다리지 않는다. 연필이 사라지는 것은 `expect.poll`로 기다린다. 번호·인증번호 단계 높이는 dialog 상자가 아니라 시트 판(`sheetBox`) 위끝을 잰다(dialog가 화면 전체를 덮으면 y가 늘 0이라 아무것도 재지 않는다).

### 새로고침 뒤 다시 열린 화면을 쓴다 (acceptance-change, 12-26 #744)

`03-answer.md` "글쓰기·로그인 중 새로고침": 질문 시트와 새 답 글쓰기가 다시 열린다. 그래서 새로고침 뒤에 트리를 누르지 않고 다시 열린 것을 쓴다. 지키는 것은 그대로다: `already-answered`의 `phone_path_after_reload_…`, `preview`의 `property_preview_never_shows_…`, `read-mode`의 `read_mode_shows_the_body_another_device_left_…`(시트), `new-answer`의 `new_answer_draft_survives_a_reload_…`(글쓰기). `edit-mode`의 `after_stop_editing_reload_and_reopen_…`은 내 답 읽기가 다시 열리는 것을 조건 없이 기대한다(앞 판은 화면이 그려지기 전에 `isVisible()`로 갈래를 나눠 트리를 눌렀다).

## 공개 뒤 내 답 카드는 내 답 읽기로 연다 (12-27 대표 #870)

대표 원문: "그리고 공개일 이후에 질문 목록에서 내 글 눌렀을 때 수정하는 화면이 아니라 읽는 화면이 나와야 함". 새 파일 `card-opens-read.e2e.ts`.

| 명세 문장 | 테스트 |
| --- | --- |
| 07 펼침 표 "내 답 있음 × 열린 시즌": 내 답 읽기, 서버 본문, 입력칸에 포커스 없음 | `pressing_my_card_opens_read_mode_with_the_server_body_and_no_focus_in_the_text`, `pressing_my_card_with_{enter,space}_opens_read_mode_too` |
| 03 "글쓰기 모양 셋" 내 답 읽기는 하나다(공개 전 질문 시트와 같은 화면) | `read_mode_from_my_card_is_the_same_screen_as_read_mode_from_the_question_sheet_before_reveal` |
| 나만 보는 답 | `my_private_card_opens_read_mode_with_the_leave_again_line_and_no_save` |
| 공개일 질문 카드도 같은 표 | `my_card_on_a_reveal_question_opens_read_mode` |
| 한 질문에 내 답이 둘 이상 | `each_of_my_two_cards_on_one_question_opens_its_own_answer_in_read_mode` |
| 접근 이름 "내 답, 읽기", 나만 보는 답 "나만 보는 답, 읽기", 닫힌·지난 시즌도 같다(PM 12-27) | `my_card_is_named_read_my_answer_in_an_open_season`, `my_card_on_a_reveal_question_is_named_read_my_answer`, `my_private_card_is_named_read_only_me_answer`, `my_cards_in_a_closed_season_have_the_same_names`, `../past-season-yard-293/my-answer.e2e.ts` `my_cards_are_named_like_in_an_open_season` |
| 글 칸을 누르면 고치기, 고쳐 남기면 읽기 시트·펼친 줄·카드에 초점 | `tapping_the_text_starts_editing_and_saving_returns_to_the_unfolded_row_with_focus_on_my_card` |
| 03 3 나가기: 바뀐 글 있음은 확인 → 내 답 읽기 → 읽기 시트 | `leaving_a_changed_edit_goes_to_read_mode_first_and_then_to_the_read_sheet` |
| 03 3 나가기: 바뀐 글 없음은 묻지 않고 읽기 시트, 줄은 펼친 채, 초점은 그 카드(PM 12-27), 기록 칸 없음 | `{close_button,esc,browser_back}_from_{read_mode,an_unchanged_edit}_returns_to_the_unfolded_row_with_focus_on_my_card_without_asking_and_leaves_no_history_entry`, `opening_and_closing_my_card_three_times_still_needs_one_back_to_close_the_sheet` |
| 닫힌·지난 시즌도 닫으면 줄은 펼친 채, 초점은 그 카드(PM 12-27) | `{close_button,esc,browser_back}_in_a_closed_season_returns_to_the_unfolded_row_with_focus_on_my_card`, `../past-season-yard-293/my-answer.e2e.ts` `{close_button,esc,browser_back}_returns_to_the_unfolded_row_with_focus_on_my_card` |
| 닫힌 시즌·지난 시즌은 읽기 전용 그대로다 | `../feedback-714-w2/read-sheet-rows` `pressing_my_card_in_a_closed_season_opens_my_answer_read_only`, `read-mode` `after_reveal_closed_season_…`, `../past-season-yard-293/my-answer.e2e.ts` |

acceptance-change(카드가 곧바로 고치기를 연다는 단언 → 내 답 읽기, 그 뒤 글 칸을 눌러 고치기까지 본다): `read-mode` `after_reveal_my_card_opens_my_answer_in_edit_state_…` → `after_reveal_my_card_opens_editable_read_mode_in_an_open_season`, `edit-mode` 공개 후 둘, `../feedback-714-w2/read-sheet-rows` 다섯, `../feedback-737/stay-on-sheet-after-save` `saving_an_edit_from_my_card_…`, `../hanmadi/solo` `…_opens_my_answer_edit_not_a_flip` → `…_opens_my_answer_read_mode_not_a_flip`, `../past-season-yard-293/became-past-while-open` `a_summary_after_a_saved_answer_…`(여는 길만).

### 모호한 점과 PM 판단 (#870, 12-27)

1. 남기지 않고 닫은 뒤(×·Esc·뒤로): 줄은 펼친 채, 초점은 그 카드.
2. 나만 보는 답 카드의 이름: "나만 보는 답, 읽기".
3. 닫힌 시즌·지난 시즌 카드의 이름: 열린 시즌과 같다.

### 읽기 시트로 돌아온 뒤 (#870 QA, PM 판단 12-28)

새 파일 `card-return.e2e.ts`. 공개 후 링크 시즌이고, 목록을 다시 받는 응답은 붙잡았다가 놓는다(시간으로 기다리지 않는다).

| 명세 문장(07 "[질문] 칸: 접힌 줄과 펼침") | 테스트 |
| --- | --- |
| 연 답이 없어짐: 줄은 펼친 채, 그 답의 카드 없음, 초점은 줄의 머리. 목록을 다시 받아도 그대로. 다른 내 답이 남아도 같다 | `{deleting_my_only_answer_on_the_question,deleting_the_first_of_my_two_answers,deleting_the_second_of_my_two_answers,saving_an_answer_that_is_gone_404,deleting_an_answer_that_is_gone_404}_returns_to_the_unfolded_row_with_focus_on_the_row_head_even_after_the_list_reloads` |
| 돌아온 뒤 사람이 접거나 펼친 모습이 이긴다. "공개일 연출 다시 보기"에 다녀와도 떠날 때 그대로 | `after_the_reveal_replay_{the_row_i_folded_stays_folded,the_row_i_folded_stays_folded_and_the_other_row_i_unfolded_stays_unfolded,the_row_i_left_unfolded_and_the_other_row_i_unfolded_both_stay_unfolded}` |
| 내 답 카드를 연 적이 없어도 펼침은 떠날 때 그대로(PM 12-28) | `after_the_reveal_replay_rows_i_unfolded_by_hand_stay_as_i_left_them_without_ever_opening_my_card` |
| 연출에서 돌아온 초점은 "공개일 연출 다시 보기" 단추(PM 12-28) | `after_the_reveal_replay_the_focus_is_on_the_replay_button_{without_ever_opening_my_card,after_closing_my_card}` |
| 구역 접힘 기억: 공개일 질문에서 돌아와도 접은 "오늘"은 접힌 채 | `closing_my_reveal_question_answer_keeps_the_today_group_folded` |
| 03 "남긴 뒤 가는 곳": 초점은 새 내 답 카드(앞서 읽은 카드가 아님) | `a_new_answer_after_reading_my_other_answer_gets_the_focus_on_its_own_card` |
| 되돌리기는 돌아온 때 한 번만: 시트를 닫았다 열면 되돌릴 줄이 없다 | `closing_and_reopening_the_sheet_brings_no_row_back` |
| 앞으로 가기로 되살린 내 답 읽기도(03 "되살리는 것은 새로고침과 뒤로·앞으로") 남기지 않고 닫으면 줄은 펼친 채, 초점은 그 카드(QA 2차) | `read_mode_reopened_by_forward_and_closed_by_{close_button,browser_back}_…`, `read_mode_of_my_second_answer_reopened_by_forward_…`, `going_forward_and_closing_again_and_again_…` |
| 고치는 중 기록 두 칸을 한 번에 뒤로 → 나가기 확인 시트 → 내 답 읽기 → 닫기도 같다(QA 2차) | `after_jumping_back_two_entries_while_editing_and_leaving_the_edit_closing_read_mode_by_{close_button,browser_back}_…` |
| 읽기가 어떻게 열렸든(새로고침, 마당에서 앞으로 두 번) 닫으면 그 답의 줄은 펼친 채, 초점은 그 카드. 시트를 닫았다 열면 되돌릴 줄이 없는 것은 그대로(PM 12-30) | `read_mode_of_{my_answer,my_second_answer}_reloaded_and_closed_by_{close_button,browser_back}_…`, `read_mode_reopened_by_going_forward_twice_from_the_yard_and_closed_by_{close_button,browser_back}_…` |
| 읽기에서 기록 두 칸을 한 번에 뒤로 가 마당에 닿은 뒤 시트를 새로 열어도 되돌릴 줄이 없다(QA 3차) | `jumping_back_two_entries_from_read_mode_to_the_yard_and_opening_the_sheet_anew_brings_no_row_back` |
| 03 "새로고침과 저장분"·"남은 고치기 저장분": 읽거나 고치던 답이 다른 기기에서 지워지고 같은 질문에 새 답이 생긴 뒤 새로고침하면, 새 답(다른 답 id)을 읽기로 연다. 옛 답을 고치던 글로 채우지 않는다. 화면이 멈추지 않는다(QA 3차). 옛 고치던 글이 기기에 남는지는 보지 않는다(명세에 없음) | `{reading,editing_with_the_text_put_back,editing_with_changed_text}_opens_the_new_answer_in_read_mode_and_closing_returns_to_its_card` |
