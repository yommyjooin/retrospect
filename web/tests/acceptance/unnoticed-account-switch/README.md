> 독자: frontend-dev·backend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #755), 2026-12-26. 상태: 유효. 결함을 고치기 전에는 6개가 실패한다.

# 인수 테스트: 계정이 바뀐 것을 모르는 탭의 저장 (#755)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/login-change-754.md` Q1-754c 기준 ① "A의 글이 B의 이름으로 남지 않는다". 서버 규칙: `docs/architecture/contracts/auth.md` "웹 세션"(계정은 쿠키로만 정한다), `answers.md`, `comments.md`, `seasons.md`.

실행(`web/`): `PW_PORT=4455 npx playwright test tests/acceptance/unnoticed-account-switch --project=chromium-390 --workers=4 --fully-parallel`

## 이 탭이 모르는 순서 (`helpers.ts` `Order`)

| 이름 | 순서 | 실제로 생기나 |
|---|---|---|
| `notice_lost` | 쿠키만 바뀌고 알림이 끝내 오지 않는다 | 흉내다. Chromium에서는 만들지 못했다. iOS는 확인하지 않았다 |
| `notice_not_sent_yet` | A의 세션이 서버에서 끝났다 → 다른 탭이 B로 로그인했다 → 그 탭이 `GET /me/profile`을 기다린다(알림은 그 뒤에 보낸다) → 이 탭에서 누른다 | 생긴다. 앱의 진짜 순서다 |
| `recheck_running` | 위와 같고, 알림이 와서 이 탭의 `GET /auth/me`가 답을 기다린다 → 이 탭에서 누른다 | 생긴다. 앱의 진짜 순서다 |

다른 탭에서 A가 로그아웃한 뒤 B가 로그인하면 `logout` 알림이 먼저 와서 글을 지운다. 이 길은 막혀 있다.

## 문장 ↔ 테스트

| 문장 | 테스트 | 2026-12-26 |
|---|---|---|
| A의 새 답이 B의 답으로 남지 않는다 | `leave` `text_of_the_previous_account_is_not_left_as_the_answer_of_another_account__{notice_lost,notice_not_sent_yet,recheck_running}` | 실패 |
| 같은 계정이 다시 로그인했으면 글이 한 번 남는다 | `leave` `text_is_left_once_when_the_same_account_logged_in_again_elsewhere__{notice_not_sent_yet,recheck_running}` | 통과 |
| `logout`과 `login` 알림이 모두 왔으면 보내지 않는다 | `leave` `text_of_the_previous_account_is_not_left_when_both_notices_arrived` | 통과 |
| 로그인하지 않고 쓴 글은 로그인한 계정의 답이 된다 | `leave` `text_written_before_any_login_is_left_once_by_the_account_that_logged_in_elsewhere` | 통과 |
| 고치기·나만 보기·지우기는 두 계정의 답을 바꾸지 않는다 | `other-writes` `{edit,only_me,delete}_of_the_previous_account_changes_no_answer_of_either_account` | 통과(서버 404) |
| 시즌 관리의 저장은 아무것도 바꾸지 않는다 | `other-writes` `renaming_a_season_of_the_previous_account_changes_nothing` | 통과(서버 404) |
| A의 한마디가 B의 한마디로 남지 않는다 | `other-writes` `a_comment_of_the_previous_account_is_not_written_as_another_account` | 실패 |
| A가 고른 닉네임이 B의 닉네임이 되지 않는다 | `other-writes` `a_nickname_chosen_by_the_previous_account_does_not_rename_another_account` | 실패 |
| A가 만든 시즌이 B의 시즌이 되지 않는다 | `other-writes` `a_season_made_by_the_previous_account_does_not_belong_to_another_account` | 실패 |

`other-writes`는 `notice_lost` 순서만 본다.

## 시험 없음

- 얼굴 바꾸기, 아지트 말풍선, 질문 보태기, 연출 본 기록: 서버가 쿠키의 계정에 쓰는 같은 종류다(코드로만 확인).
- 확인과 보내기 사이의 틈: 지금은 보내기 전 확인이 없어 만들 수 없다.
- 서버가 거절하는 안을 고르면 `World`에 그 규칙을 더해야 한다. 지금 가짜 서버는 지금 계약대로 거절하지 않는다.

## 브라우저 측정 (2026-12-26, Chromium 159, 빈 페이지, 한 번)

Playwright는 모든 탭을 보이는 탭으로 흉내 내서 `Page.setWebLifecycleState`를 불러도 `freeze` 이벤트가 오지 않는다. 그래서 Playwright 없이 CDP를 바로 불러 쟀다.

- 멈춘 탭: `freeze`가 왔고 타이머는 0번 돌았다. 멈춘 동안 보낸 `BroadcastChannel` 메시지 두 개가 순서대로 왔다. `resume`보다 먼저 왔다.
- 뒤로 가기 캐시: 떠나 있는 동안 메시지가 오면 문서가 버려지고 뒤로 갈 때 새로 열린다. 메시지가 없으면 옛 문서가 그대로 살아난다(`pageshow` `persisted: true`).
- WebKit: Playwright의 WebKit 27.2는 뒤로 갈 때 문서를 새로 열었다. 멈춤을 만드는 명령은 없다. iOS Safari의 멈춘 탭과 뒤로 가기 캐시는 재지 못했다.
