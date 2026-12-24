> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #717 Q1-717a), 2026-12-23. 상태: 구현 전(공개 후·닫힌 시즌 본문 시험은 지금 실패한다).

# 인수 테스트: 초대 말풍선 본문은 시즌 상태에 따라 셋 (#717 Q1-717a)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/01-entry.md` 화면 순서 2 "본문" 표와 그 아래 줄(f6184abc, PM 판단 12-23: 공개 전·후는 지금 보이는 마당 그림과 같은 기준(`web-client.md` 3-4: 기기 시계와 공개 시각), 어긋나는 화면 없음, 떠 있는 동안 그림이 바뀌면 본문도 함께, "처음 한 번"은 시즌마다 하나, 공개 후에도 초대 말풍선이 뜨는 진입에는 첫 진입 안내 없음), 분기표(처음 온 사람 × 공개 전·공개 후·닫힌 시즌 × 공개 전·후, 로그인한 사람 × 이 시즌 처음), Q1-717a(12-23 대표 B), `00-common-states.md` 0-16 초대 말풍선 줄, 문구 `docs/content/reveal-after-invite-copy-717.md`, 계약 `contracts/seasons.md` `InviteSeason`(#137 공개 전 공개일 질문 `text` null, #280 `closed`, #99 `owner_nickname`, #295 `zone`).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/invite-after-reveal --project=chromium-390 --workers=1` | 이 폴더의 e2e |

- CI: `web-e2e` 작업의 `playwright test --list` 검사 목록(ci.yml, `tests/rules/ci-steps.test.ts`)에 `invite-after-reveal/bubble-body.e2e.ts`를 넣어야 한다(구현 쪽 몫).

## 테스트 방식

- 가짜 API는 흐름 03 것(`../flow-03/fake-api.ts`, 서버 시계 고정)을 그대로 쓰고, `helpers.ts` `installWorld`가 시즌 응답만 계약 모양으로 맞춘다: `closed`, 주인 닉네임, 질문 `zone`. 서버가 공개 전이면 공개일 질문 `text`가 `null`, 공개 후면 글이다(#137).
- 서버 시계(`serverNow`)와 기기 시계(`device`, `page.clock`)를 따로 둔다. 본문은 마당 그림과 같은 기준(기기 시계)을 따른다. 서버 시계를 기기와 다르게 두는 시험은 서버 신호(공개일 질문 `text` null 여부)로 가르는 구현을 잡는다. 경계 시험은 기기 시계를 멈춘다(`deviceFixed`, `page.clock.setFixedTime`). 날짜는 모두 고정이다(실제 날짜에 기대지 않는다).
- 마당 그림은 칩으로 가린다: 공개 전 그림 "{날짜} 공개 예정", 공개 후 그림 "공개 완료"(`../flow-03/helpers.ts`).
  - 공개 시각 `REVEAL_AT` 서울 2026-12-25 19:00. 공개 전 서버 = 서울 2026-12-20 12:00, 공개 후 서버 = 서울 2026-12-26 12:00. 기기는 기본으로 서버와 같은 때에서 흐른다.
- 말풍선은 글이 있는 `role="status"` 중 "회고에 초대"가 든 것이다(flow-01 README). 글 전체를 정확히 비교한다: 말하는 이 줄 + 본문 두 줄(사이는 공백·줄바꿈만).
- 처음 온 사람은 로그인 전이다. "로그인한 사람 × 이 시즌 처음"은 흐름 03의 털실(이 시즌에 답 없음)이다.

## 명세 문장 ↔ 테스트

| 명세 문장 | 테스트 |
|---|---|
| 30. 공개 전 열린 시즌: "답을 하나 남겨 주세요. / {공개일}에 함께 공개돼요."(0-16) | `first_time_visitor_open_season_before_reveal_bubble_has_the_open_season_before_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 31. 공개 후 열린 시즌: "답을 하나 남겨 주세요. / 남기면 모두의 답을 읽을 수 있어요." 날짜·"공개돼요" 없음 | `first_time_visitor_open_season_after_reveal_bubble_has_the_open_season_after_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 32. 닫힌 시즌(공개 전·후): "이 시즌은 답 받기를 멈췄어요. / 지금은 답을 남길 수 없어요." "남겨 주세요" 없음 | `first_time_visitor_closed_season_{before,after}_reveal_bubble_has_the_closed_season_{before,after}_reveal_body_and_the_same_speaker_line_{owner_named,ownerless}` |
| 33. 말하는 이 줄은 셋 모두 같다(주인 닉네임 있음·없음) | 위 30–32의 `_owner_named`·`_ownerless` 여덟 테스트 |
| 33. 처음 한 번, 누를 때까지(공개 후·닫힌 시즌에서도) | `open_season_after_reveal_…`, `closed_season_before_reveal_…`, `closed_season_after_reveal_invite_bubble_stays_until_tapped_and_is_not_shown_again_on_reentry`. 공개 전 열린 시즌은 `../flow-01/entry.e2e.ts`가 본다 |
| 34. 기기 공개 뒤 × 서버 공개 전 → 공개 후 그림 + 공개 후 문구 | `after_reveal_yard_and_after_reveal_body_when_the_device_clock_is_past_reveal_at_while_the_server_is_before` |
| 34. 기기 공개 전 × 서버 공개 후 → 공개 전 그림 + 공개 전 문구 | `before_reveal_yard_and_before_reveal_body_when_the_device_clock_is_before_reveal_at_while_the_server_is_after` |
| 34. 경계(기기 시계): 공개 시각 − 1ms는 공개 전, 정확히 공개 시각은 공개 후 | `before_reveal_yard_and_body_when_the_device_clock_is_one_ms_before_reveal_at`, `after_reveal_yard_and_body_when_the_device_clock_is_exactly_reveal_at` |
| 34. 말풍선이 떠 있는 채로 공개 시각을 넘김: 본문은 그때 보이는 그림과 같다 | `passing_reveal_time_while_the_bubble_is_up_keeps_the_body_matching_the_yard_picture` |
| 공개 후에도 초대 말풍선이 뜨는 진입에는 첫 진입 안내가 없다(다음 진입으로) | `after_reveal_entry_with_the_invite_bubble_shows_no_entry_hint_until_the_next_entry`. 말풍선을 닫은 뒤는 기기 시계를 멈추고(안내 수명 2.5초가 지나지 않게) 키 없이 뒤로 가기로 시트를 닫아 본다(Esc는 안내를 닫는다) |
| 말하는 이 줄 모양(굵기·크기·색)은 공개 전·후 같다(분기표 "초대 말풍선 규칙은 공개 전과 같다", `system.md` 라벨 `--t-label`·`--tx-meta`: 700, 14px) | `speaker_line_has_the_same_weight_size_and_color_before_and_after_reveal` |
| "처음 한 번"은 시즌마다 하나(공개 전에 닫으면 공개 후에도 다시 뜨지 않음) | `bubble_dismissed_before_reveal_is_not_shown_again_after_reveal` |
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

## 모호한 점

- 떠 있는 동안 공개 시각을 넘김: 명세는 "마당 그림이 공개 후로 바뀌면 본문도 함께 바뀐다"이고 `web-client.md` 3-4는 "마당을 연 채로 공개 시각이 지나면 다음 진입 때"(화면이 스스로 다시 불러오지 않음)다. 그림이 그 자리에서 바뀌는지는 정하지 않고, 넘긴 뒤 그림과 본문이 같은 기준인지만 본다.

## 다른 가짜 API (범위 밖, 적기만)

`../flow-01b`, `../flow-01c`, `../flow-02`, `../client-reports`의 가짜 API는 공개 전에도 공개일 질문 `text`를 준다(계약 #137과 다름). 본문은 마당 그림(기기 시계) 기준이라 이 시험들에 영향이 없다. 고치지 않았다(PM 판단 12-23).

## 같이 고친 앞 시험 (#717 Q1-717a, acceptance-change. 기대 글자는 그대로)

`../flow-01/fake-api.ts`는 공개 전에도 공개일 질문의 `text`를 줘 계약(#137)과 달랐다. 계약대로 맞춘다(PM 판단 12-23 유지). 서버 시계를 실제 시각에 두면 실제 날짜가 공개일을 넘을 때 가짜 서버가 공개 후가 되므로, 공개일을 고정한 시험은 서버 시계도 고정한다:

- `../flow-01/fake-api.ts`: 서버 시계 `clock`(기본 실제 지금)을 더하고, 공개 전이면 공개일 질문 `text`를 `null`로 준다.
- `../flow-01/helpers.ts`: `SAME_YEAR_BEFORE_REVEAL`(공개일 서울 2026-12-25 0시 + 서버 시계 `BEFORE_REVEAL_NOW`).
- `../flow-01/entry.e2e.ts` `yard_shows_reveal_chip_with_the_seasons_reveal_date`, `invite_bubble_says_leave_one_answer_and_the_seasons_reveal_date`: 서버 시계도 공개 전에 고정(실제 날짜가 12-25를 넘으면 가짜 서버가 공개 후가 되므로).
- `../flow-01/entry.e2e.ts` "invite bubble reveal date follows the screen date rule" 7개: 서버 시계 = 기기 시각.
- `../flow-01/owner-bubble.e2e.ts` 3개: 서버 시계 공개 전 고정.
