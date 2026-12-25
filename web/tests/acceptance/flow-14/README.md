> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #260), 2026-12-11. #360(닫힌 시즌 카드) 더함 2026-12-15. 상태: #260 몫 구현됨, `closed.e2e.ts`(#360)는 구현 전(실패가 정상).

# 인수 테스트: 흐름 14 — 시즌 탭 (`/seasons`)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 이슈 #260 PM 정리 댓글(12항목, 기준), #360(닫힌 시즌 카드: flows 14절 "닫힌 시즌 카드", 시안 "문구" "답 받기 멈춤"·접근 이름·정함 3, 계약 `JoinedSeasonItem.closed`), `docs/design/flows/14-season-list.md`, 시안 `design/current/flow-14-season-tab.md`(#288: 14-1~14-4, "문구", 접근 이름, "상태와 규칙"), 문구 `docs/content/season-tab-copy.md`(#285 추천안), 계약 `contracts/seasons.md` "`GET /seasons`"(#257).

## 실행

| 명령(`web/`) | 하는 일 |
| --- | --- |
| `npx playwright test tests/acceptance/flow-14 --project chromium-390` | 이 폴더 e2e(`--list` 189개 = 63 × 3 프로젝트, #360 `closed` 9개·#309 정말 보임 2개·#421 말풍선 자리 12개 포함) |
| `npx vitest run tests/acceptance/flow-14` | 라우트 검사(`routes.test.ts`, Node) |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=<chrome 경로>`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- CI 목록(ci.yml `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 `cards`, `states`, `entries`, #360 `closed` 네 파일이 들어 있다.
- 구현이 없으면 테스트마다 기다림 한도까지 기다린다. `--timeout 15000 --max-failures 3`으로 줄인다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `context.route`로 API 주소의 모든 요청을 받는다. 다른 폴더의 파일은 import하지 않는다. 예외: 공용 "정말 보인다" 검사 `../visible.ts`(#309).
- `GET /seasons`는 계약 그대로 준다: `limit` 1–50(아니면 `400 invalid_limit`), `cursor`가 틀리면 `400 invalid_cursor`, 항목은 `OwnedSeasonItem`(SeasonDetail 키 + `is_owner: true` + `stage`. #360에서 `closed`·`others_answered`와 질문 `zone`·`archived`·`has_answers`를 더해 계약 모양으로 넓힘) 또는 `JoinedSeasonItem`(일곱 키, #322 `closed`). 시드 `closed`는 기본 `false`이고 #360 테스트는 값을 늘 적어 넣는다. 테스트는 `pages`로 여러 페이지를 준다.
- 시즌 단계(`stage`)는 실제 시계 기준으로 공개 시각에서 정한다(공개 전 / 공개 뒤 14일 안 `revealed` / 그 뒤 `past`).
- 정렬 성질은 fast-check로 본다(`card_order_and_membership_follow_the_rule_for_any_list`, 8회): 아무 목록·페이지 크기에서 카드 순서 = `past`가 아닌 시즌의 `|reveal_at − 지금|` 오름차순(같으면 받은 순서) + `past` 시즌의 공개일 내림차순(#293).
- 시간대 `Asia/Seoul`, 언어 `ko-KR`. 한국 날짜 검사 하나만 `America/New_York`.

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
| --- | --- | --- |
| 카드 | 링크, 접근 이름 정확히 "{시즌 이름}, {공개 칩}[, 닫힘][, 내가 만듦]"(#360 ", 답 받기 멈춤"은 닫힌 시즌만). `href` 경로 `/i/{코드}`(보여주는 형·정규형 모두 받음). 카드 하나에 이 시즌으로 가는 링크 하나 | PM 정리 5, 시안 접근 이름 |
| 공개 칩 | 카드 안 글 "M월 D일 공개 예정"(한국 날짜, 앞 0 없음) / `stage`가 `revealed`면 "공개 완료" | PM 정리 5 |
| 주인 표시 | 카드 안 글 "내가 만듦"(주인 시즌만) | PM 정리 5 |
| 닫힘 표시(#360) | 카드 안 글 "답 받기 멈춤"(`closed: true`인 시즌만, 주인·참여 모두). 모양(점선 칩)은 보지 않는다 | 시안 "문구"·정함 3 |
| 머리글 | `heading` 이름 정확히 "참여 중" | PM 정리 10 |
| 탭 제목 | 정확히 "시즌 · Retrospect" | PM 정리 10 |
| 버튼 | 버튼이나 링크 "새 시즌 만들기", "초대 코드로 들어가기"(정확히. #489 12-17 대표 결정으로 "코드로 들어가기"에서 바뀜) | PM 정리 7 |
| 빈 상태 | 글 정확히 "답을 남기거나 만든 시즌이 여기에 모여요." | PM 정리 8 |
| 불러오는 중 | `[role="status"][aria-busy="true"]` 하나. 끝나면 없음 | PM 정리 9 |
| 불러오지 못함 | `role="alert"` 안에 "시즌을 불러오지 못했어요", 버튼이나 링크 "다시 시도하기"(정확히) | PM 정리 9 |
| 아래 탭 | `navigation` 안 링크 "시즌"(`href` `/seasons`, `aria-current="page"`). 다른 탭은 "다이어리"·"더보기"만, 이 순서 | PM 정리 11 |
| 코드 화면 | 라벨 "초대 코드", 버튼 "들어가기", 버튼이나 링크 "뒤로"(1-B·1-C와 같은 이름) | 흐름 01-C README |

## 파일

| 파일 | 보는 것 |
| --- | --- |
| `cards.e2e.ts` | 주인 시즌·답한 시즌 모두 카드, 답한 시즌만 있어도 카드, 칩 글자·"내가 만듦"은 주인만, `past`는 "지난 시즌" 구역에 "{날짜} 공개" 칩으로 보임(#293), 정렬(가까운 순, 그 아래 지난 시즌은 공개일 늦은 순, 같은 공개 시각은 받은 순서, fast-check 성질), 카드 = 링크 하나 → `/i/{code}`, 모든 페이지를 `limit=50`으로 `next_cursor`가 `null`일 때까지, 마지막 페이지의 시즌도 함께 정렬, 다른 시간대에서도 한국 날짜, 숫자 없음(화면 글·카드 이름, 칩 날짜만 예외), 시즌마다 요약·상세를 부르지 않음, 탭 제목·머리글(머리글은 정말 보임 #408), 아래 탭 "시즌" 현재 탭·순서 |
| `states.e2e.ts` | 빈 상태 문장 + 두 버튼("없어요" 없음), 빈 상태 말풍선이 정말 보임(#309: 뷰포트 안, 장면 조상에 잘리지 않음, 덮이지 않음. 계정이 비었을 때), 빈 상태 말풍선 자리(#421: 360x640·360x740·390x844·1280x800에서 세로 중심 = 트리 가운데(트리 높이 6% 안), 별 빛 아래 8px·선물 위 8px·버튼 아래, 꼬리가 위쪽 가운데에 정말 그려지고 트리를 가리킴. 트리·별 빛·선물은 `yard-geometry.ts`가 canvas 픽셀로 잼), 카드가 있으면 빈 문장 없음, 빈 첫 페이지 뒤 다음 페이지, 불러오는 중(busy status, 카드·빈 문장·오류 없음, 두 버튼 쓸 수 있음, 만들기로 감), 실패 500·503·끊김(alert + 다시 시도하기, 빈 문장 없음), 다시 시도로 회복, 다시 실패해도 다시 시도, 실패 중 만들기로 감, 뒤 페이지 실패 → 받은 카드 없이 실패 화면·다시 시도는 첫 페이지부터(PM 정리 13), `past`만 → 지난 시즌 구역, 빈 상태 아님(#293이 PM 정리 14를 덮음), 로그인 안 함 → `/` 웹 첫 주소 화면, 목록 401 → `/` 첫 화면(실패 문장 없음) |
| `entries.e2e.ts` | "새 시즌 만들기" → `/seasons/new` 1단계(목록·빈 상태), "코드로 들어가기" → 코드 화면, ← → `/seasons`(목록·빈 상태), 그 코드 화면에서 코드로 마당에 들어감. #261: 로그인한 `/` → `/seasons`(카드·빈 상태), 카드 마당에서 뒤로 → `/seasons` |
| `closed.e2e.ts`(#360) | 닫힌 참여 시즌 카드가 목록에 남고 "답 받기 멈춤"·이름 ", 답 받기 멈춤", 열린 카드엔 없음(글·이름), 닫힌 시즌이 없으면 어디에도 없음, 공개 완료 + 닫힘 이름, 주인 + 닫힘 이름 차례(닫힘이 내가 만듦 앞), 닫힌 카드도 마당으로 감, 닫힌 지난 시즌은 보이고 "답 받기 멈춤"이 없음(#293), 닫힌·열린 카드가 한 순서(가까운 순), fast-check 성질(6회): 닫힘 값은 순서·포함을 바꾸지 않고 이름에 "답 받기 멈춤"이 든 카드 수 = 닫힌 카드 수 |
| `routes.test.ts` | 라우트 id에 `/seasons`가 있다(`/seasons/new` 그대로) |

## 정하지 않아 보지 않는 것

- 코드 화면의 주소와 탭 제목(시즌 탭에서 열었을 때, PM 정리 15: 구현이 정함). ←가 시즌 탭으로 가는 것만 본다.
- 닫힘 표시 모양(점선 칩, 색). #360에서 글과 접근 이름은 본다.
- 빈 상태의 눈 마당·트리 그림 모양, 점 셋 모양, 버튼 배치·폭(시안 확인 몫). #421부터 트리·별 빛·선물의 자리만 잰다(밤 테마 색 기준, `yard-geometry.ts` 머리 주석).

## #293 지난 시즌 구역 (test-designer 12-26, acceptance-change)

"지난 시즌은 시즌 탭에 없다"를 고정하던 시험을 flows 14 "지난 시즌 구역"으로 고쳤다. 새 시험은 `../past-season-tab-293`에 있다.

| 앞 판 | 지금 |
|---|---|
| `past_seasons_are_not_shown_on_the_season_tab` | `past_seasons_are_shown_on_the_season_tab_with_the_past_chip` |
| `closed_past_season_is_not_shown_like_any_past_season` | `closed_past_season_is_shown_like_any_past_season_without_the_closed_mark` |
| `only_past_seasons_empty_line_is_really_visible` | `only_past_seasons_heading_and_card_are_really_visible_instead_of_the_empty_line` |
| `only_past_seasons_shows_the_empty_state` | `only_past_seasons_shows_the_past_section_and_not_the_empty_state` |
| `cards_are_ordered_by_distance_between_reveal_at_and_now` | 이름 그대로. 지난 시즌 둘이 참여 중 아래에 온다 |
| `chip_text_is_visible_on_each_card_and_owner_mark_only_on_owned_cards` | 이름 그대로. "내가 만듦"은 지난 시즌까지 셋이다 |
| fast-check 성질 둘 | 이름 그대로. `helpers.ts` `expectedOrder`가 지난 시즌을 넣는다 |

## #717 공개 칩 한국 날짜 시험의 시계 고정 (test-designer 12-23)

앞 판 `upcoming_chip_uses_the_korea_date_in_another_browser_time_zone`은 공개 해를 실제 UTC 해 + 1로 정해, 서울 1월 1일 00:00–09:00(UTC 해가 아직 앞 해)에 깨졌다. 이제 `page.clock.install`로 기기 지금을 고정하고 둘로 나눈다(acceptance-change). 공개는 둘 다 한국 2027-01-01 00:30(뉴욕 12-31 10:30).

| 명세 문장(0-16) | 시험 |
|---|---|
| 기기가 앞 서울 해면 "2027년 1월 1일 공개 예정" | `upcoming_chip_uses_the_korea_date_in_another_browser_time_zone_device_in_the_year_before` |
| 기준 해는 서울 해: 서울 1월 1일 00:10(UTC·뉴욕은 12-31)이면 연도 없이 "1월 1일 공개 예정" | `upcoming_chip_uses_the_korea_date_in_another_browser_time_zone_device_at_seoul_new_year_while_utc_is_still_dec_31` |

남은 것: 이 폴더의 다른 시험은 실제 시계와 지금부터의 거리(`seasonIn`)로 시즌을 만들고 기대 칩도 실제 지금으로 계산한다. 서울 12-31 자정 몇 초 앞에서 기대 계산과 화면 그리기 사이에 해가 바뀌면 흔들릴 수 있다. 폴더 전체 시계 고정은 이 폴더 가짜 API를 쓰는 다른 폴더(`date-rule/other-screens`는 직접 `page.clock.install`한다, `center-column`, `tab-title`)와 겹쳐 따로 한다.
