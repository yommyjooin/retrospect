> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #717 Q1-717a), 2026-12-23. 상태: 구현 전(공개 후·닫힌 시즌 본문 시험은 지금 실패한다).

# 인수 테스트: 초대 말풍선 본문은 시즌 상태에 따라 셋 (#717 Q1-717a)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/01-entry.md` 화면 순서 2 "본문" 표와 그 아래 줄("공개 전·후는 공개 시각(서버의 단계 값)으로 가른다. 기기 시계로 가르지 않는다"), 분기표(처음 온 사람 × 공개 전·공개 후·닫힌 시즌 × 공개 전·후, 로그인한 사람 × 이 시즌 처음), Q1-717a(12-23 대표 B), `00-common-states.md` 0-16 초대 말풍선 줄, 문구 `docs/content/reveal-after-invite-copy-717.md`, 계약 `contracts/seasons.md` `InviteSeason`(#137 공개 전 공개일 질문 `text` null, #280 `closed`, #99 `owner_nickname`, #295 `zone`).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/invite-after-reveal --project=chromium-390 --workers=1` | 이 폴더의 e2e |

- CI: `web-e2e` 작업의 `playwright test --list` 검사 목록(ci.yml, `tests/rules/ci-steps.test.ts`)에 `invite-after-reveal/bubble-body.e2e.ts`를 넣어야 한다(구현 쪽 몫).

## 테스트 방식

- 가짜 API는 흐름 03 것(`../flow-03/fake-api.ts`, 서버 시계 고정)을 그대로 쓰고, `helpers.ts` `installWorld`가 시즌 응답만 계약 모양으로 맞춘다: `closed`, 주인 닉네임, 질문 `zone`. 서버가 공개 전이면 공개일 질문 `text`가 `null`, 공개 후면 글이다(#137).
- 서버 시계(`serverNow`)와 기기 시계(`device`, `page.clock`)를 따로 둔다. 둘이 다르면 "기기 시계로 가르지 않는다"를 본다. 날짜는 모두 고정이다(실제 날짜에 기대지 않는다).
  - 공개 시각 `REVEAL_AT` 서울 2026-12-25 19:00. 공개 전 서버 = 서울 2026-12-20 12:00, 공개 후 서버 = 서울 2026-12-26 12:00. 기기는 기본으로 서버와 같은 때에서 흐른다.
- 말풍선은 글이 있는 `role="status"` 중 "회고에 초대"가 든 것이다(flow-01 README). 글 전체를 정확히 비교한다: 말하는 이 줄 + 본문 두 줄(사이는 공백·줄바꿈만).
- 처음 온 사람은 로그인 전이다. "로그인한 사람 × 이 시즌 처음"은 흐름 03의 털실(이 시즌에 답 없음)이다.

## 명세 문장 ↔ 테스트

| 명세 문장 | 테스트 |
|---|---|
| 30. 공개 전 열린 시즌: "답을 하나 남겨 주세요. / {공개일}에 함께 공개돼요."(0-16) | `first_time_visitor_open_season_before_reveal_bubble_has_the_open_season_before_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 31. 공개 후 열린 시즌: "답을 하나 남겨 주세요. / 남기면 모두의 답을 읽을 수 있어요." 날짜·"공개돼요" 없음 | `first_time_visitor_open_season_after_reveal_bubble_has_the_open_season_after_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 32. 닫힌 시즌(공개 전·후): "이 시즌은 닫혔어요. / 지금은 답을 남길 수 없어요." "남겨 주세요" 없음 | `first_time_visitor_closed_season_{before,after}_reveal_bubble_has_the_closed_season_{before,after}_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 33. 말하는 이 줄은 셋 모두 같다(주인 닉네임 있음·없음) | 위 30–32의 `_owner_named`·`_ownerless` 여덟 테스트 |
| 33. 처음 한 번, 누를 때까지(공개 후·닫힌 시즌에서도) | `open_season_after_reveal_…`, `closed_season_before_reveal_…`, `closed_season_after_reveal_invite_bubble_stays_until_tapped_and_is_not_shown_again_on_reentry`. 공개 전 열린 시즌은 `../flow-01/entry.e2e.ts`가 본다 |
| 34. 서버 공개 전 × 기기 공개 뒤 → 공개 전 문구 | `before_reveal_body_when_the_server_says_before_reveal_but_the_device_clock_is_past_reveal_at` |
| 34. 서버 공개 후 × 기기 공개 전 → 공개 후 문구 | `after_reveal_body_when_the_server_says_revealed_but_the_device_clock_is_before_reveal_at` |
| 34. 경계: 서버 `reveal_at` − 1ms는 공개 전(기기는 그 사이 공개 시각을 넘음), 정확히 `reveal_at`은 공개 후 | `before_reveal_body_when_the_server_clock_is_one_ms_before_reveal_at`, `after_reveal_body_when_the_server_clock_is_exactly_reveal_at` |
| 분기표 "로그인한 사람 × 이 시즌 처음": 처음 온 사람과 같은 말풍선 | `logged_in_person_new_to_the_season_{open_season_before_reveal,open_season_after_reveal,closed_season_before_reveal,closed_season_after_reveal}_sees_the_…_body` |
| 공개일 질문이 없는 시즌(0개, seasons 계약)도 같은 규칙 | `after_reveal_body_also_for_a_season_without_a_reveal_question`, `before_reveal_body_also_for_a_season_without_a_reveal_question` |

## 분기표 줄 ↔ 테스트

| 01 분기표 줄 | 테스트 |
|---|---|
| 처음 온 사람 × 공개 전 | `first_time_visitor_open_season_before_reveal_…` 2개 |
| 처음 온 사람 × 공개 후 | `first_time_visitor_open_season_after_reveal_…` 2개, `open_season_after_reveal_invite_bubble_stays_until_tapped_…` |
| 처음 온 사람 × 지난 시즌 | 없음: 이 줄은 "이 시즌은 끝났어요" 카드이고 초대 말풍선이 없다. #717이 바꾸지 않았다 |
| 처음 온 사람 × 닫힌 시즌 × 공개 전 | `first_time_visitor_closed_season_before_reveal_…` 2개, `closed_season_before_reveal_invite_bubble_stays_until_tapped_…` |
| 처음 온 사람 × 닫힌 시즌 × 공개 후 | `first_time_visitor_closed_season_after_reveal_…` 2개, `closed_season_after_reveal_invite_bubble_stays_until_tapped_…` |
| 로그인한 사람 × 이 시즌 함께한 사람 | 없음: 초대 말풍선이 없다. 바뀐 것 없음(`../flow-01`·`../yard-tour`가 본다) |
| 로그인한 사람 × 이 시즌 처음 | `logged_in_person_new_to_the_season_…` 4개 |

## 같이 고친 앞 시험 (#717 Q1-717a, acceptance-change. 기대 글자는 그대로)

`../flow-01/fake-api.ts`는 공개 전에도 공개일 질문의 `text`를 줘 계약(#137)과 달랐다. 서버의 단계 값으로 본문을 가르는 구현에게 이 가짜 서버는 "공개 후"로 보여, 공개 전 문구를 기대하는 시험이 공개 후 문구를 받게 된다. 그래서:

- `../flow-01/fake-api.ts`: 서버 시계 `clock`(기본 실제 지금)을 더하고, 공개 전이면 공개일 질문 `text`를 `null`로 준다.
- `../flow-01/helpers.ts`: `SAME_YEAR_BEFORE_REVEAL`(공개일 서울 2026-12-25 0시 + 서버 시계 `BEFORE_REVEAL_NOW`).
- `../flow-01/entry.e2e.ts` `yard_shows_reveal_chip_with_the_seasons_reveal_date`, `invite_bubble_says_leave_one_answer_and_the_seasons_reveal_date`: 서버 시계도 공개 전에 고정(실제 날짜가 12-25를 넘으면 가짜 서버가 공개 후가 되므로).
- `../flow-01/entry.e2e.ts` "invite bubble reveal date follows the screen date rule" 7개: 서버 시계 = 기기 시각.
- `../flow-01/owner-bubble.e2e.ts` 3개: 서버 시계 공개 전 고정.
