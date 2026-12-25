> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #625), 2026-12-21. 상태: 구현 전. 기준 코드 35c7f15(fix/623-625-626-login-followups).

# 인수 테스트: 같은 라우트에서 주소 인자만 바뀔 때(#625)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/architecture/web-client-auth.md` 2-2 "늦은 세션 확인" 11·12·15, 2-3 "`401 unauthorized`" 줄. `docs/design/flows/01-entry.md` 12절 분기표 "떠난 화면이 보낸 요청의 늦은 `401`" 줄. `10-season-manage.md` 10-D "다른 기기에서 계정을 지움"(`401` → 웹 첫 주소), `docs/architecture/web-client.md` 1-2 4(관리의 `401`은 `/`, #623). `11-azit-diary.md` 남의 아지트 경계 `401` 줄, 다이어리 `401` 줄. 이슈 #625 "완료·검증"과 "틀렸다면 보일 증거".

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/same-route-params --project=chromium-390 --project=webkit-390` | 이 폴더 e2e(브라우저마다 31개) |

## 재현 길

화면을 열어 링크·버튼을 모두 적어 봤다(35c7f15, 가짜 서버). 같은 라우트의 다른 인자로 바로 가는 앱 안 링크는 없다.

| 화면 | 화면의 링크·버튼 |
|---|---|
| 시즌 관리 `/i/{코드}/manage` | 마당으로, 줄 버튼들, 초대 링크 보내기, 시즌 지우기 |
| 다이어리 시즌 안 `/diary/{id}` | 시즌 목록으로(←), 마당 보기 `/i/{코드}`, 카드, 아래 탭 |
| 남의 아지트 시즌 안 `/azit/{닉네임}/{코드}` | 뒤로, 마당 보기 `/i/{코드}`, 카드, 아래 탭 |
| 남의 아지트 방 `/azit/{닉네임}` | 뒤로, 함께한 시즌 카드(같은 닉네임의 시즌 안), 아래 탭 |

그래서 두 길을 쓴다.

- 앱 안 이동(`appNavigate`): 같은 출처 `<a>`를 붙이고 눌러 SvelteKit이 문서를 다시 불러오지 않고 옮긴다. `goto`와 같은 길이다. 문서가 그대로인지 함께 본다.
- 기록 이동(`historyGo`): 앱 안 링크로 쌓인 기록에서 두 칸을 한 번에 간다(`history.go(-2)`, `go(2)`). 사용자가 브라우저 뒤로 버튼을 길게 눌러 기록 목록에서 고르는 길이다. 사이에 다른 화면(시즌 탭, 다이어리 목록, 방)이 있어도 SvelteKit은 같은 page 부품을 다시 쓴다. 다이어리는 화면의 링크만으로 기록을 쌓는 시험이 따로 있다(표지 → 아래 탭 "다이어리" → 다른 표지 → `go(-2)`).

한 칸 뒤로·앞으로 가기만으로는 같은 라우트의 두 인자가 이웃하는 기록이 앱 안 링크로 생기지 않는다(목록·방을 거친다).

## 가짜 서버

- 각 화면 폴더의 가짜 서버를 그대로 쓴다: 시즌 관리 `../flow-04/fake-api.ts`, 다이어리 `../diary/fake-api.ts`, 남의 아지트 `../azit-visit/fake-api.ts`.
- 붙잡기는 `../auth-check-failure/helpers.ts`의 `delayRequests`(page 길, 세션 확인은 붙잡지 않음)를 쓴다. 놓으면 그때의 서버 상태로 답한다(그 사이 세션이 끝났으면 401).
- 세션 끝은 가짜 서버의 `loggedIn = false`다(30일 만료·다른 기기에서 계정 삭제, 다른 탭 알림 없음).
- 고정 시간 기다림은 없다. 요청이 빌 때까지 기다리기(`settle`)와 붙잡기·놓기로 순서를 정한다.

## 시험과 계약

화면 `{id}`: `season_manage`, `diary_season`, `other_azit_season`(같은 사람, 다른 시즌 코드), `other_azit_season_other_person`(같은 시즌 코드, 다른 닉네임), `other_azit_room`(다른 닉네임).

| 시험 | 화면 | 계약 | 35c7f15 (chromium-390·webkit-390 같음) |
|---|---|---|---|
| `{id}_param_change_in_app_shows_the_new_params_content_and_not_the_previous` | 다섯 | #625 완료 기준, "틀렸다면 보일 증거" | season_manage 실패, 나머지 통과 |
| `{id}_each_load_request_is_sent_at_most_once_per_params_and_never_again_for_the_previous` | 다섯 | 같은 화면을 두 번 불러오지 않는다(아래 "요청 수") | season_manage 실패, 나머지 통과 |
| `{id}_history_jump_back_and_forward_between_params_shows_each_params_content` | 다섯 | 같음, 기록 이동 | season_manage 실패, 나머지 통과 |
| `{id}_previous_params_content_is_not_shown_while_the_new_params_load` | 다이어리 뺀 넷 | "앞 시즌의 내용이 남지 않는다" | season_manage 실패, 나머지 통과 |
| `{id}_401_of_the_new_params_load_goes_to_web_first_address` | 다이어리 뺀 넷 | 2-3 "401", 15 "지금 주소 기준" | season_manage·other_azit_season 실패 |
| `{id}_late_200_of_the_previous_params_load_never_shows_on_the_new_params` | season_manage, other_azit_season, other_azit_room | "앞 시즌의 내용이 남지 않는다" | season_manage 실패 |
| `{id}_late_401_of_the_previous_params_load_goes_to_web_first_address` | 같음 | 15 "지금 화면은 자기 규칙대로" | season_manage·other_azit_season 실패 |
| `diary_season_history_jump_over_the_list_to_the_previous_season_shows_that_season` | 다이어리(화면 링크만) | 기록 이동 | 통과 |
| `diary_season_401_of_an_action_after_param_change_goes_to_web_first_address` | 다이어리 | 다이어리 `401` 줄, 15 | 실패(시즌 안 화면에 머묾) |

35c7f15 결과: 브라우저마다 31개 중 10 실패, 21 통과(chromium-390·webkit-390 같은 목록).

### 요청 수

"같은 화면을 두 번 불러오지 않는다"를 이렇게 본다.

- 한 인자를 여는 동안(주소로 열기, 앱 안 이동, 기록 이동 각각) 같은 GET(경로 + 검색 줄)이 두 번 나가지 않는다. 세션 확인(`GET /auth/me`)도 센다.
- 인자가 바뀐 뒤에는 앞 인자만의 요청(앞 시즌 코드·id, 앞 닉네임 거르기, 앞 답의 한마디)이 나가지 않는다.
- 다이어리 시즌 안 화면이 인자가 바뀔 때 `GET /me/diary`를 다시 부르는지는 보지 않는다(0번 또는 1번).

## 변형(2026-12-21, 커밋하지 않은 사본, chromium-390)

사본에 시험용 고침(관리가 `page.params.code`를 따라 다시 부르고 `stayingHere()`를 부를 때마다 새로 잡음, 401은 `/`, 다이어리·아지트 시즌 안이 인자를 따라 `stayingHere()`를 새로 잡음)을 넣으면 두 브라우저에서 62개 모두 통과한다. 그 고침에서 하나씩 틀리게 했다.

| 변형 | 잡은 시험 |
|---|---|
| M1 관리: 인자가 바뀌면 다시 부르지만 매번 두 번 부름 | `season_manage_each_load_request_…`, `season_manage_history_jump_…` |
| M2 관리: 다시 부르지만 앞 시즌 내용을 지우지 않음 | `season_manage_previous_params_content_is_not_shown_…`, `season_manage_late_200_…` |
| M3 아지트 시즌 안: 인자를 따라 다시 부르지만 `stayingHere()`를 처음 것으로 둠 | `other_azit_season_401_…`, `other_azit_season_late_401_…`, `other_azit_season_other_person_401_…` |
| M4 관리: 앞 인자의 늦은 401을 버전이 다르다고 버림(로그아웃 안 함) | `season_manage_late_401_…` |

## 모호한 점

1. 관리의 `401` 목적지: 35c7f15 구현은 마당 주소 `/i/{코드}`로 간다. flows 10-D와 `web-client.md` 1-2 4(#623)는 웹 첫 주소 `/`다. 이 폴더는 `/`를 본다. #623 고침과 함께 통과한다.
2. 같은 라우트에서 인자만 바뀐 앞 인자의 화면이 15의 "떠난 화면"인지 계약이 말하지 않는다. 이 폴더는 "떠난 화면"으로 본다. 어느 쪽이든 지금 화면이 로그인이 필요한 화면이라 결과(`/`)는 같다. 앞 인자의 늦은 401을 버리고 로그아웃도 하지 않으면 15("상태는 로그아웃이 된다")에 어긋난다(M4).
3. 새 인자를 받는 동안 무엇을 보일지(불러오는 중 등) 계약이 정하지 않는다. 시험은 앞 인자의 내용이 없는 것만 본다.
4. "두 번 불러오지 않는다"의 셈 단위가 계약에 없다. 위 "요청 수"로 읽었다.
5. 시험하지 않은 것: 인자가 바뀐 뒤의 세션 확인 실패(오류 상태)와 "다시 시도하기", 인자가 바뀌는 사이 다른 탭 로그아웃(11), 내 닉네임으로 인자가 바뀜(`/azit/{내 닉네임}/…` → `/diary`).
