> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #262), 2026-12-15. 상태: 구현 전(링크가 보여야 하는 테스트는 지금 실패한다).

# 인수 테스트: 공개 후 읽기 시트의 로그인 링크 (#262)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/01-entry.md` 1-C "공개 후 읽기 시트의 로그인 링크" 두 표, `07-after-reveal.md` "함께하지 않은 사람의 읽기 시트"(로그인 링크·닫힌 시즌 줄), `04-login.md` 들어오는 길·화면 순서 1·4·5·"카카오 로그인" 돌아갈 곳 표. 문구: `docs/content/season-tab-copy.md` 6·7·8절, `kakao-login-copy.md` 1-D. 계약: `contracts/auth.md`(새 계약 없음).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/read-sheet-login --project=chromium-390 --project=chromium-360 --workers 2` | 이 폴더 e2e |

- CI 목록(`ci.yml` `playwright test --list` 단계, `tests/rules/ci-steps.test.ts`)에 `link`, `sheet`, `after-login`, `kakao-leave`(#402) 네 파일이 있다.

## 테스트 방식

- 흐름 03 ①의 가짜 API(`../flow-03/fake-api.ts`, `page.route`, 시계 NOW = 12-26 낮, 공개 12-25 19:00)를 그대로 쓴다. `helpers.ts` `installReadSheetApi`가 덮어쓰기(`api.on`)로 로그인(`/auth/otp/*`, `/auth/kakao/*`), 처음 짓기(`POST /me/profile`), `GET /auth/me`(user 키 셋), 닫힌 시즌(`InviteSeason.closed: true`)을 더한다.
- 처음 온 사람으로 시작한다(`loggedIn: false`). 로그인을 마치면 옵션의 계정이 된다: 함께한 사람(털실, `standardSeeds`), 시즌 주인(`viewerIsOwner`), 다른 계정(이 시즌에 답 없음), 새 계정(`isNewUser`, 닉네임 없음).
- 연출을 봤는지는 `revealSeenAt`(`SEEN_AT` / `null`)로 고른다. 연출이 열린 것은 "건너뛰기" 버튼으로 본다.
- "토스트 없음"은 `watchLoginToast`로 본다. 페이지보다 먼저 감시를 심어, 새로고침·주소 이동을 지나도 "로그인했어요"가 상태 알림에 나타난 횟수를 센다.
- 카카오: `authorize_url`은 같은 출처 `/auth/kakao?code&state`다(flow-01c와 같은 방법).

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| 링크 | 읽기 시트 안 버튼이나 링크, 이름 정확히 "이미 답을 남겼다면 로그인, 로그인 시트 열기". 보이는 글 정확히 "이미 답을 남겼다면 로그인". 밑줄(`text-decoration: underline` 또는 아래 테두리) | copy 6-B·8-A |
| 링크 자리 | 맨 위 한 줄 "답을 하나 남기면 모두의 답을 읽을 수 있어요." 다음, 첫 질문 줄 앞(문서 순서·위아래). 둘 사이에 보이는 글 없음. 닫힌 시즌은 모든 질문 글 앞 | 1-C 자리·닫힌 시즌 |
| 로그인 시트 | 읽기 시트가 아닌 `dialog`. 글 "로그인"(제목), "로그인하면 내가 남긴 답과 시즌이 이어져요.", 두 계정 안내, 버튼 "휴대폰 번호로 로그인"·카카오. 번호 칸 없음(4-1부터). "나중에" 없음, 남기기 한 줄 없음. 닫기 "닫기" | copy 7-A·7-a, 04 화면 순서 1 |
| 로그인 뒤 | 주소 `/i/{code}`(정규형이 같은 코드). 토스트 `role="status"` 정확히 "로그인했어요". 연출은 "건너뛰기". 주인 "관리". 함께한 사람 트리 "트리: 모두의 답 읽기", 함께하지 않은 사람 "트리: 질문 보기" | 1-C 두 번째 표, flow-03 README |
| 새 계정 | "닉네임" 칸 + "이 이름으로 시작하기"("이 이름으로 남기기" 없음) | 1-C, Q4-7 |

## 모호한 점

1. 로그인 뒤 읽기 시트를 닫고 마당만 보일지, 읽기 시트를 다시 열어 둘지 명세가 말하지 않는다. 테스트는 시트가 열려 있든 아니든 "링크가 없다"와 "마당 트리가 있다"만 본다.
2. 닫힌 시즌의 맨 위 한 줄(닫힌 시즌 문장 또는 없음, content-writer)이 정해지지 않았다. 링크가 모든 질문 글 앞에 있는지만 본다.
3. 링크와 [질문 | 함께한 사람] 칸·시트 제목의 위아래는 정해지지 않았다. 보지 않는다. [함께한 사람] 칸에서 링크를 보일지도 보지 않는다.

## `kakao-leave.e2e.ts` (#402, 2026-12-15)

남기기 → 카카오 로그인 → 돌아옴 뒤에 쓰던 글이 남겨지는지 본다. 명세: `04-login.md` 화면 순서 5(로그인을 연 동작을 마저 한다), "카카오 로그인" 화면 순서 2·7과 돌아갈 곳 표 첫 세 줄, `07-after-reveal.md` "로그인한 함께하지 않은 사람"(하나 남기면 바로 연출).

| 테스트 | 가짜 API | 보는 것 |
|---|---|---|
| `guest_leaves_before_reveal_with_kakao_…` | 흐름 01(공개 전) + 카카오 덮어쓰기 | `POST /invites/{code}/answers` 하나(쓴 글), 토스트 "남겼어요", 그 마당 |
| `outsider_who_saw_the_reveal_leaves_with_kakao_…` | 흐름 03(공개 후), 답 없는 털실, 연출 본 기록 있음 | 같은 질문·쓴 글로 남기기 하나, 토스트 "남겼어요", 그 마당 |
| `outsider_who_has_not_seen_the_reveal_leaves_with_kakao_…` | 위, 연출 본 기록 없음 | 남기기 하나, 그 뒤 연출("건너뛰기") |
| `new_kakao_account_from_leave_…` | 위, 새 계정 | 닉네임 짓기 주 버튼 "이 이름으로 남기기"(시작하기 아님), 짓기 전에는 남기지 않음, 지은 뒤 남기기 하나 |
| `control_outsider_…_phone_login_…` | 공개 후, 번호 로그인 | 비교용: 같은 경로를 번호로 하면 남겨진다 |

2026-12-15 실행 결과(구현 `29e5432`): 공개 전 카카오와 공개 후 번호는 통과한다. 공개 후 카카오 세 테스트는 실패한다(돌아온 뒤 마당만 보이고 남기기 요청이 없다).
