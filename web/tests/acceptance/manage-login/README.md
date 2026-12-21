> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #623), 2026-12-21. 상태: 구현 전. 기준 코드 35c7f15, 명세 51877a9.

# 인수 테스트: 시즌 관리를 열 때와 쓰는 중의 로그인 갈래(#623)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/10-season-manage.md` 10-B "관리를 열 때와 쓰는 중의 로그인 갈래 (#623, 12-21)" 표, `docs/architecture/web-client.md` 1-2 4(#623), `01-entry.md` 1-C "다시 시도" 줄(#609), `04-login.md` 4절 "돌아갈 곳" 그냥 로그인 × 웹 첫 주소. 커밋 51877a9.

## 실행

| 명령(`web/`)                                                                                    | 하는 일                       |
| ----------------------------------------------------------------------------------------------- | ----------------------------- |
| `npx playwright test tests/acceptance/manage-login --project=chromium-390 --project=webkit-390` | 이 폴더 e2e(브라우저마다 7개) |

가짜 서버: `../auth-late-check/helpers.ts` `installSharedApi`(flow-04 FakeApi). 세션 끝은 `endSession`(서버 `loggedIn = false`). 바꿔 넣기(replace)는 `history.length`가 늘지 않는 것으로 본다. "토스트 없음"은 글이 있는 `role=status`가 없는 것으로 본다.

## 시험과 계약

| 시험                                                                                           | 표 줄                                         | planner 목록 | 35c7f15                      |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------ | ---------------------------- |
| `manage_opened_without_login_replaces_with_web_first_address_without_toast_and_never_the_yard` | 열 때 세션 확인 401                           | 16           | 실패(마당 `/i/{코드}`로 감)  |
| `manage_opened_by_address_with_an_ended_session_goes_to_web_first_address`                     | 같음(주소로 바로 엶)                          | 16           | 실패(마당)                   |
| `manage_try_again_after_check_failure_goes_to_web_first_address_on_401`                        | 확인 실패 뒤 "다시 시도하기" × 401            | 17           | 실패(마당)                   |
| `manage_request_401_while_renaming_goes_to_web_first_address_closes_the_sheet_without_toast`   | 관리 중 요청의 401                            | 18           | 실패(마당)                   |
| `manage_logged_in_for_{someone_elses_season,unknown_code}_replaces_with_the_yard_address`      | 로그인함 × 내가 주인인 시즌이 아님            | 19           | 통과(지금 그대로, 회귀 막기) |
| `after_manage_401_login_goes_to_season_tab_with_logged_in_toast_and_not_back_to_manage`        | 열 때 401 → 로그인 → 시즌 탭 + "로그인했어요" | 20           | 실패(마당)                   |

35c7f15 결과: 브라우저마다 7개 중 5 실패, 2 통과(chromium-390·webkit-390 같음).

## 변형(2026-12-21, 커밋하지 않은 사본, chromium-390)

사본에 시험용 고침(#626: 도는 확인을 기다린 뒤 갈래, #623: 관리의 `onOut`·`unauthorized()`가 `/`)을 넣으면 이 폴더와 `../check-pending-actions`의 52개(두 브라우저)가 모두 통과한다. 그 고침에서 하나씩 틀리게 했다.

| 변형                                                            | 잡은 시험                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| N1 마당: 확인을 기다린 뒤 새 확인을 한 번 더 보냄               | 15개(새 확인 수 단언)                                                                                   |
| N2 마당: 기다린 확인이 실패하면 다시 확인을 한 번 더 보냄       | 실패 띠 시험 넷(첫 길 셋, 넓힌 줄 1 끊김), 실패 띠 뒤 다시 누름                                         |
| N3 마당: 기다리는 동안 글쓰기를 닫아도 결과대로 이어 감         | `closing_the_writer_…_after_check_logged_in_…`                                                          |
| N4 마당: 기다린 확인이 실패해도 띠를 건너뜀(결과 갈래로 넘어감) | `logged_out_look_…_shows_the_band_when_it_is_cut` (첫 길의 실패 시험은 다른 갈래로 띠가 나와 잡지 못함) |
| N5 관리: 열 때 401을 마당으로                                   | 열 때 401 시험 둘, "다시 시도하기" × 401, 401 뒤 로그인                                                 |
| N6 관리: 관리 중 요청 401을 마당으로                            | `manage_request_401_while_renaming_…`                                                                   |

## 모호한 점

1. "답만 한 시즌"(GET /seasons의 답한 시즌 항목, `is_owner` 아님)은 flow-04 가짜 서버가 만들지 않는다. 남의 시즌과 없는 코드만 본다.
2. 열 때 401의 "replace"는 앱 안 링크로 연 경우만 기록 길이로 본다. 주소로 바로 연 경우는 이동 기록에 마당이 없는 것만 본다.
