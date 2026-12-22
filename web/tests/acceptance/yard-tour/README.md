> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #462), 2026-12-16. 상태: 구현 전(실패가 정상).

# 인수 테스트: 둘러보기 말풍선 #462

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/02-yard-before.md` "둘러보기 말풍선"(공개 전 판이 가리키는 것, 언제 뜨나 1–5, 넘기기와 건너뛰기, 다시 뜨지 않는 조건과 저장, 사람에 따라, 다른 것과 겹칠 때, 접근성 1–7), `07-after-reveal.md` "마당 구성"(공개 후 판), `00-common-states.md` Q0-8 둘러보기 줄, ❓Q2-462a·b·c 기본값 A, `docs/domain/glossary.md` "둘러보기 말풍선", PM 브리핑 12-16(확정 문구, 버튼 이름, 묶음 이름).

## 실행

| 명령(`web/`)                                                            | 하는 일                   |
| ----------------------------------------------------------------------- | ------------------------- |
| `npx playwright test tests/acceptance/yard-tour --project chromium-390` | 이 폴더 전부, 한 프로젝트 |

- 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`. 구현이 없으면 `--timeout=10000`이 빠르다.

## 테스트 방식

- 가짜 API는 있는 것을 고치지 않고 쓴다. 로그인한 사람의 공개 전 마당은 `../flow-02/fake-api.ts`, 처음 온 사람은 `../flow-01/fake-api.ts`, 시즌 주인의 혼자 시즌은 `../flow-04/fake-api.ts`, 공개 후 마당은 `../flow-03/fake-api.ts`.
- 기기 저장소의 키 이름은 계약(web-client.md 5절, 56f0891)대로 `seen:tour-before`·`seen:tour-after`다. 값은 SeenFlag `{v: 1, seenAt}`. "다시 뜨지 않음"은 새로고침·다시 들어오기로도 본다. "같은 기기"는 같은 브라우저 문맥의 다른 페이지다.
- 있는 가짜 API(흐름 01·01b·01c·02·03·04, client-reports)의 `installApi`는 두 키를 미리 적는다(`../tour-seen.ts`). 이 폴더는 `tourSeen: false`를 주어 미리 적지 않는다.
- 막힌 저장소: 페이지보다 먼저 `Storage.prototype.setItem`이 `QuotaExceededError`를 던지게 한다(`blockStorageWrites`).
- "아래를 누름"은 트리·사람 버튼을 `force: true`로 누른다. 그 자리의 가장 위 요소가 누름을 받는다(사람이 그 자리를 누른 것과 같다).
- `page.clock`은 브라우저 문맥 전체에 남는다. 흐름 03 가짜(시계 12-26)를 연 문맥에서 공개 전 마당을 다시 열 때는 공개일을 다음 해로 둔다.

## 구현이 맞춰야 할 공개 이름

| 요소         | 셀렉터                                                                                                                                                                                                                                                   | 근거                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 둘러보기     | 이름 정확히 "마당 둘러보기"인 `group`(또는 `region`·`dialog`·`status`). 말풍선 글과 버튼이 이 안에 있다. 끝나면 없어진다(DOM에서 빠지거나 숨김)                                                                                                          | 정함 PM 12-16 "묶음 이름"             |
| 넘기기       | 안의 버튼 정확히 "다음"(마지막이 아닌 말풍선)                                                                                                                                                                                                            | 정함 PM 12-16                         |
| 끝           | 안의 버튼 정확히 "알겠어요"(마지막 말풍선만)                                                                                                                                                                                                             | 정함 PM 12-16                         |
| 건너뛰기     | 안의 버튼 정확히 "건너뛰기"(마지막이 아닌 말풍선만)                                                                                                                                                                                                      | 정함 PM 12-16, 02 "넘기기와 건너뛰기" |
| 공개 전 문구 | 트리 "트리를 누르면 질문이 열려요" / 사람(함께한 사람·시즌 주인) "사람을 누르면 닉네임이 보여요" / 사람(함께하지 않은 사람) "답을 하나 남기면 누구인지 보여요" / 칩 "이 날 모두의 답이 함께 공개돼요"                                                    | 확정 PM·content-writer 12-16          |
| 공개 후 문구 | 트리(읽는 사람) "트리를 누르면 모두의 답을 볼 수 있어요" / 트리(함께하지 않은 사람) "트리를 누르고 하나 남기면 모두의 답이 열려요" / 얼굴(읽는 사람) "얼굴을 누르면 그 사람의 답이 보여요" / 얼굴(함께하지 않은 사람) "답을 하나 남기면 누구인지 보여요" | 확정 PM·content-writer 12-16          |
| 트리         | 공개 전 버튼 "트리: 질문 보기", 공개 후 읽는 사람 "트리: 모두의 답 읽기"(흐름 01·03 그대로)                                                                                                                                                              | 흐름 01·03 README                     |

## 파일과 명세

| 파일            | 테스트                                                                                                    | 덮는 명세                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `before.e2e.ts` | `participant_first_entry_shows_tree_then_person_then_chip_one_at_a_time`                                  | 공개 전 판 차례 1·2·3, 한 번에 하나, 버튼, "사람에 따라" 함께한 사람 × 처음 |
|                 | `bubbles_stay_until_pressed_and_do_not_fade_by_themselves`                                                | "누를 때까지 떠 있다"                                                       |
|                 | `tour_shows_no_step_count_dots_or_progress`                                                               | "1/3"·진행 막대 없음                                                        |
|                 | `without_another_pressable_person_the_tour_is_tree_then_chip`                                             | 차례 2 빠짐 → 2개                                                           |
|                 | `tour_bubble_text_is_really_visible_on_the_scene`                                                         | 장면 위 글이 정말 보임(testing.md 7절)                                      |
|                 | `pressing_the_tree_on_a_non_last_bubble_shows_the_next_bubble_and_opens_nothing`                          | 앞 말풍선 누름은 지나가지 않는다                                            |
|                 | `pressing_a_person_on_a_non_last_bubble_shows_the_next_bubble_not_the_person_bubble`                      | 같은 것, 사람 말풍선 안 뜸                                                  |
|                 | `pressing_the_tree_on_the_last_bubble_ends_the_tour_and_opens_the_question_sheet`                         | 마지막 말풍선 누름은 지나간다                                               |
|                 | `pressing_a_head_button_ends_the_tour_and_does_what_the_button_does`                                      | 머리 ← 누름: 끝 + 그 동작                                                   |
|                 | `skip_ends_the_tour_at_once_and_opens_nothing`, `skip_on_the_second_bubble_also_ends_the_tour`            | 건너뛰기                                                                    |
|                 | `escape_ends_the_tour_on_the_first_bubble_and_opens_nothing`, `..._on_the_last_bubble_...`                | 접근성 4                                                                    |
|                 | `focus_goes_to_the_next_button_enter_and_space_advance_and_enter_on_the_last_ends_with_focus_on_the_tree` | 접근성 2·3·6                                                                |
|                 | `got_it_ends_the_tour_and_focus_goes_to_the_tree`                                                         | "알겠어요", 접근성 6                                                        |
|                 | `tabbing_out_of_the_bubble_ends_the_tour_without_trapping_focus`                                          | 접근성 5                                                                    |
|                 | `reloading_while_the_first_bubble_is_up_does_not_show_the_tour_again`                                     | 표시는 첫 말풍선이 뜰 때 적는다                                             |
|                 | `a_finished_tour_does_not_show_again_on_later_entries`                                                    | 다시 뜨지 않음(새로고침, 떠났다 돌아옴)                                     |
|                 | `the_seen_mark_is_per_device_not_per_season`                                                              | Q2-462b A(시즌마다가 아님)                                                  |
|                 | `when_the_device_storage_cannot_be_written_the_tour_is_not_shown`                                         | 막힌 저장소 → 띄우지 않음(지금도 통과: 반례 지킴)                           |
|                 | `first_time_visitor_sees_only_the_invite_bubble_and_the_tour_on_the_next_entry_with_a_back_figure`        | Q2-462a A, 처음 온 사람 × 첫·다음 진입, 뒷모습(닉네임 없음)                 |
|                 | `logged_in_person_without_answers_gets_the_tour_on_the_entry_after_the_invite_bubble_and_no_entry_hint`   | 로그인한 함께하지 않은 사람, 둘러보기 진입에 첫 진입 안내 없음              |
|                 | `person_with_only_a_private_answer_gets_the_tour_on_the_first_entry_with_a_back_figure`                   | 나만 보는 답만 있는 사람(P8)                                                |
|                 | `solo_season_owner_gets_tree_then_chip`                                                                   | 시즌 주인 × 혼자 시즌 1·3                                                   |
| `after.e2e.ts`  | `reader_first_entry_after_reveal_shows_tree_then_face_and_no_chip_bubble`                                 | 공개 후 판 1·2, 칩 없음                                                     |
|                 | `pressing_the_tree_on_the_last_after_bubble_opens_the_reading_sheet`                                      | 마지막 누름 지나감(읽기 시트)                                               |
|                 | `after_reveal_tour_shows_once_per_device`                                                                 | 공개 후 판 한 번                                                            |
|                 | `the_before_reveal_mark_does_not_hide_the_after_reveal_tour_and_vice_versa`                               | Q2-462b A(판마다 따로)                                                      |
|                 | `an_entry_that_opens_the_reveal_show_has_no_tour_and_the_next_entry_has_it`                               | 연출이 열리는 진입: 없음, 표시 안 적음                                      |
|                 | `a_person_who_did_not_take_part_gets_the_outsider_after_tour`                                             | 공개 후 함께하지 않은 사람 문구                                             |

## 테스트를 확인한 방법 (2026-12-16)

버린 사본에 둘러보기를 대충 만들어 돌렸다(사본은 지웠다). chromium-390에서 30개 모두 통과했다. chromium-360·webkit-390에서는 `tabbing_out_...` 하나만 실패했다(아래 모호한 점 4, 사본 구현의 Tab 처리 문제). 그 뒤 일부러 틀리게 바꿨다.

| 틀린 구현                        | 잡은 테스트                                                                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 표시를 저장하지 않음             | 6개(`reloading_...`, `a_finished_tour_...`, `the_seen_mark_...`, `after_reveal_tour_shows_once_...`, `the_before_reveal_mark_...`, `when_the_device_storage_...`) |
| 초대 말풍선 진입에도 둘러보기    | `first_time_visitor_...`, `logged_in_person_without_answers_...`                                                                                                  |
| 앞 말풍선의 누름이 아래로 지나감 | `pressing_the_tree_on_a_non_last_...`, `pressing_a_person_on_a_non_last_...`                                                                                      |

## 명세를 읽은 방법과 모호한 점

1. ~~넘기기 버튼 이름~~ 풀림(56f0891): 02 "접근성" 2가 "다음"·"알겠어요"로 바뀌었다.
2. 묶음의 역할이 정해지지 않았다("묶음"). `group`·`region`·`dialog`·`status` 중 하나면 된다.
3. 공개 후 함께하지 않은 사람의 첫 진입에 초대 말풍선이 뜨는지 명세에 없다. 테스트는 첫 진입에 둘러보기가 없으면 다음 진입에서 본다.
4. WebKit(Playwright)에서는 버튼에서 Tab을 누르면 포커스가 `body`로 간다(버튼이 Tab 순서에 없다). 테스트는 이것도 "말풍선 밖으로 나감"으로 보고 둘러보기가 끝나기를 기다린다. 같은 까닭으로 접근성 7("건너뛰기는 Tab으로 닿는다")은 보지 않는다.
5. 보지 않은 것: 닫힌 시즌(흐름 02 가짜에 `closed`가 없다), 만든 직후 초대 시트가 닫힌 뒤 시작, 공개일 바뀜 말풍선 뒤 차례, 16명 이상 앞줄, 화면 크기 바뀜, `prefers-reduced-motion`, 200% 글자.
6. CI 목록(`tests/rules/ci-steps.test.ts`, ci.yml)에 이 폴더 두 파일을 더해야 한다(frontend-dev·PM 몫).

## 있는 인수 테스트에 생길 영향 (12-16 PM: A로 풀림)

둘러보기가 생기면 첫 진입에 트리를 눌러 시트를 여는 테스트와 두 번째 진입의 첫 진입 안내를 보는 테스트가 깨진다(사본 구현에서 flow-02/sheet 13, flow-03/read-sheet 24, flow-02/yard 5, flow-01/entry 3개).
PM 결정 A: 키를 계약 이름으로 정하고(web-client.md 5절), 있는 가짜 API의 `installApi`가 페이지보다 먼저 두 키를 적는다(`../tour-seen.ts`, 바꾼 줄에 `// #462` 주석).

- 미리 적기를 넣은 곳: `flow-01`·`flow-01b`·`flow-01c`·`flow-02`·`flow-03`·`flow-04`·`client-reports`의 `fake-api.ts` `installApi`. closed-season·read-sheet-login·history-entries·page-titles·ui·writer-inert·flow-03-flip·flow-03-reveal은 이 가짜를 쓴다.
- 확인(12-16, chromium-390): 지금 구현에서 영향 폴더 전부 + flow-04가 1202개 통과, 1개 건너뜀, 실패 0. 키를 읽는 사본 구현에서 위 네 파일과 이 폴더가 127개 모두 통과.

## #717 닉네임 말풍선 날짜 고정 (test-designer 12-23)

`personBubble`(`../flow-02/helpers.ts`)은 "답은 12월 25일에 함께 공개돼요"를 정확히 찾는다. 가짜 API 기본 공개일이 서울 12-23부터 다음 해가 되어 화면이 "2027년 12월 25일"을 보이자, `pressing_a_person_on_a_non_last_bubble_shows_the_next_bubble_not_the_person_bubble`의 `toBeHidden`은 아무것도 찾지 못한 채 늘 통과했다. 이제 `enterAsParticipant`가 기기·서버 시계와 공개일을 같은 해로 고정하고(`pinDeviceClock`, `SAME_YEAR_BEFORE_REVEAL`), 같은 시험 끝에 대조를 더한다: 둘러보기를 건너뛴 뒤 같은 사람을 누르면 그 말풍선이 보인다(acceptance-change).

