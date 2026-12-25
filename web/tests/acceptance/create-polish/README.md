> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #675), 2026-12-22. 상태: 구현 전(실패가 정상). 지금 구현에서 통과하는 것은 아래 "지금 결과".

# 인수 테스트: 시즌 만들기 다듬기 #675

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 커밋 d6e06466 `docs/design/flows/10-season-manage.md` 새 절 "3단계 모양", "고른 선택지 표시", "시즌 이름 칸", "요약 '이렇게 만들어요'", 분기표("× 그만두기", "시즌 이름 빈 칸으로 다음", "질문 0개로 다음", "오류가 보인 뒤 질문을 하나 더함"), `05-questions.md` 확정 표·화면 순서 "다른 길", `docs/product/requirements/season-create.md` 수용 기준 세 줄(12-22 #675), `docs/design/system.md` `--cta-soft`·`--t-title`.
대표 결정 12-22: "1절 R2", 2절 안 A, "3절 안A", "4절 ㅇㅋ", 5절 "p2 ios 그대로로 해줘". 새 ❓(Q10-675a–e)는 문서의 기본값 A로 본다.

## 실행

| 명령(`web/`)                                                                                                                           | 하는 일                                |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `PW_PORT=4675 npx playwright test tests/acceptance/create-polish --project=chromium-390 --project=webkit-390`                          | 이 폴더 전부                           |

- 구현이 없으면 테스트마다 기다림 한도까지 기다린다. `--timeout=10000`이 빠르다.
- 가짜 API·시계·단계 손잡이는 흐름 04 것을 쓴다(`../flow-04/fake-api.ts`, `../flow-04/helpers.ts`). 지금 = 서울 2026-12-08(화) 10:00.
- 30개 세트는 가짜 `GET /season-options`의 연말 회고를 30개로 바꿔 만든다(`setYearEndQuestions`).
- 성질 시험(fast-check, 시드 675): `season-name.e2e.ts` 마지막(아무 글자 1–60개 → 앞 40 코드 포인트, 31 이상에서만 수 표시), `edit-create.e2e.ts` 마지막(아무 줄 1–5개를 빼고 마지막 것을 되돌리거나 말거나 → 요청의 질문 = 남은 질문, 원래 차례).

## 구현이 맞춰야 할 공개 이름

"정함"은 명세 문장, "TD"는 명세에 없어 test-designer가 정한 것이다.

| 화면                     | 요소               | 셀렉터                                                                                                                                                                                        | 근거                                           |
| ------------------------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 관리                     | 지우기 확인        | `dialog`에 "이 질문을 지울까요?", 버튼 정확히 "지우기"·"그대로 두기"                                                                                                                          | 정함(10), 흐름 04 README                       |
| 관리                     | 마지막 질문 안내   | `dialog`에 "마지막 질문은 뺄 수 없어요", 이름에 "시즌 지우기"가 든 버튼                                                                                                                       | 정함(10, "지금" 문장)                          |
| 관리                     | 한 줄 알림         | `role=alert` 또는 `role=status`. 정한 문장: "이 질문에만 답을 남긴 사람이 있어요.", "질문이 30개라, 하나를 빼야 다시 보이게 할 수 있어요.", "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요." | 정함(10 경계·되돌리기 표)                      |
| 3단계                    | 시즌 이름 칸       | 라벨 "시즌 이름"(흐름 04). 지우기 × = 버튼 정확히 "시즌 이름 지우기". 수 표시 = 글 정확히 "{n}/40"                                                                                            | 정함(10 "칸 동작")                             |
| 3단계                    | 공개일 질문 추가하기 | 버튼 이름 정확히 "질문 추가하기"(보이는 글에 "+")                                                                                                                                               | 정함(10 "3단계 모양")                          |
| 4단계                    | 요약               | 글 "이렇게 만들어요", `dl`의 `dt` 정확히 "시즌 이름"·"질문"·"공개일"·"누가"와 바로 뒤 `dd`                                                                                                    | 정함(10 "요약")                                |
| 만들기                   | 그만두기 ×         | 이름에 "그만두기"가 든 버튼이나 링크(flow-01c와 같음)                                                                                                                                         | 10 헤더                                        |
| 2–4단계                  | ←                  | 버튼 정확히 "앞 단계로"(reveal-questions.e2e.ts와 같음)                                                                                                                                       | 시안 flow-04                                   |

## 정한 것 (재는 법, TD)

1. 고른 카드(`chosen-card.e2e.ts`): radio에서 위로, 다른 radio를 담지 않는 가장 큰 조상이 카드 뿌리다. 카드 상자는 그 안에서 바탕을 칠한 보이는 요소 중 가장 넓은 것이다. 바탕 = 카드 상자의 `background-color`. 기대 값은 남색 테마 `--cta-soft` = `rgb(255, 233, 210)`(첫 시즌은 남색, 만들기에는 시즌이 없어도 남색으로 읽었다).
2. 체크: 같은 카드를 고르기 전·후로 재서, 고른 뒤 새로 보이는 요소가 하나 이상이고 그것이 모두 `aria-hidden="true"` 안에 있으면 체크로 본다. 고름이 옮겨 간 카드에서는 보이던 요소가 사라져야 한다. 읽는 이름(ariaSnapshot에서 `[checked]`를 뺀 것)은 바뀌지 않는다.
3. 눌림: 카드 상자(없으면 radio)의 `box-shadow`가 고르기 전·후 모두 `none`이고, 고른 뒤 카드 상자 위쪽이 0.4px 넘게 내려간다. 12-22 system.md 3절 "모든 카드 그림자 없음"(#691 조각 A)이 앞 문장 "그림자가 줄고 카드가 내려앉음"의 그림자 부분을 덮었다.
4. outline: 포커스를 푼 뒤 radio와 카드 상자의 `outline-style`이 두 카드에서 같다.
5. 포커스 고리: Tab으로 고른 카드에 닿으면 outline이나 box-shadow가 포커스 없을 때와 달라진다(간격은 designer라 보지 않음). Chromium만.
6. 3단계 그림자: 글(날짜 "12월 25일 금요일", 시각 "저녁 7시", 공개일 질문 글)에서 위로, 다른 줄의 글을 담기 전까지 올라간 상자와 그 자손 모두(`::before`·`::after` 포함)의 `box-shadow`가 `none`이고 `filter`에 drop-shadow가 없다. 2단계 질문 줄도 같은 방법으로 그림자가 없다(12-22 system.md 3절 "모든 카드 그림자 없음", #691 조각 A. 앞에는 "그림자 그대로"였다).
7. 작은 보조 버튼: 높이 47–49, 폭 < 줄 폭 × 0.75, 왼쪽이 줄 왼쪽과 ±2, 줄 아래.
8. 0개 공개일 질문: 머리글 아래부터 단추 위까지 칩 말고 다른 글이 없다.
9. 시즌 이름 "붙여넣기"는 `keyboard.insertText`로 흉내 낸다(브라우저 편집 명령이라 `maxlength`가 걸린다. `maxlength`만 쓰면 이모지에서 서버와 어긋나는 것을 잡는다, 17 C-675d).
10. {올해}: 기기 시간대를 서울과 다르게 두고(로스앤젤레스, 키리티마티) 서울 연도를 쓰는지 본다.

## 파일과 명세 문장

| 파일                 | 테스트                                                                                                                                                            | 명세 문장                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `step3-look.e2e.ts`  | `step3_date_time_and_reveal_question_boxes_have_no_shadow`                                                                                                        | 3단계 모양 "누르는 상자의 그림자"(시험 문장)                                                                        |
|                      | `step2_question_rows_have_no_shadow`                                                                                                                           | system.md 3절 "모든 카드 그림자 없음"(12-22, #691 조각 A)                                                                                    |
|                      | `reveal_chip_sits_on_the_reveal_heading_line_to_its_right`                                                                                                        | "칩 자리"(같은 줄, 누르지 않음)                                                                                     |
|                      | `reveal_chip_stays_inside_a_320px_screen`                                                                                                                         | "한 줄에 안 들어가면 머리글 아래로 접힌다"(320에서 화면 밖으로 나가지 않음)                                         |
|                      | `reveal_add_is_a_small_left_aligned_48px_button_below_the_rows_named_without_plus`                                                                                | "질문 더하기 단추"(내용 폭, 왼쪽 정렬, 48, "+" 안 읽음)                                                             |
|                      | `reveal_add_is_gone_with_three_questions_and_no_sentence_replaces_it`                                                                                             | "3개일 때"                                                                                                          |
|                      | `reveal_zero_shows_only_the_heading_chip_and_button`                                                                                                              | "0개일 때"                                                                                                          |
|                      | `reveal_question_list_has_no_edit_mode`                                                                                                                           | 공개일 질문 목록 "편집 모드가 없다"                                                                                 |
| `chosen-card.e2e.ts` | `{set_card,who_card,manage_who_sheet}_chosen_card_background_is_cta_soft_and_the_other_is_not`                                                                    | 고른 선택지 표시 "고름"(시험 문장), "안 고름" 종이                                                                  |
|                      | `{…}_chosen_card_shows_a_check_hidden_from_readers_and_the_other_has_none`                                                                                        | "안 고름"(시험 문장), "스크린리더"(체크 원 aria-hidden)                                                             |
|                      | `{…}_chosen_and_other_cards_share_the_outline_style_without_focus`                                                                                                | "두 상태 공통"(시험 문장)                                                                                           |
|                      | `{…}_chosen_card_has_no_shadow_and_sits_lower`                                                                                                 | "고름" 눌림, "색만으로 알리지 않는다"                                                                               |
|                      | `set_card_keyboard_focus_ring_on_the_chosen_card_is_visible`                                                                                                      | "포커스"                                                                                                            |
| `season-name.e2e.ts` | `name_is_prefilled_from_the_{year_end,relationship,custom}_set`                                                                                                   | 미리 채우기 표 1–3줄                                                                                                |
|                      | `name_is_prefilled_from_the_set_chosen_at_first_without_pressing_a_card`                                                                                          | "처음 골라진 세트"                                                                                                  |
|                      | `changing_the_reveal_date_to_next_year_keeps_the_name`                                                                                                            | {올해} "공개일을 바꿔도 이름은 바뀌지 않는다"(Q10-675e A)                                                           |
|                      | `seoul_new_year_while_the_device_is_still_in_the_old_year_uses_the_seoul_year`, `device_in_the_new_year_while_seoul_is_still_in_the_old_year_uses_the_seoul_year` | {올해} "만들기 화면을 연 때의 서울 연도"                                                                            |
|                      | `prefilled_name_is_sent_in_the_create_request`                                                                                                                    | 수용 기준 "화면은 시즌 이름 칸을 미리 채운다"                                                                       |
|                      | `untouched_name_follows_every_set_change`                                                                                                                         | "세트를 바꿈 × 손대지 않은 이름"                                                                                    |
|                      | `touched_name_{typed,cleared_by_x,typed_then_restored}_stays_when_the_set_changes`                                                                                | "세트를 바꿈 × 손댄 이름"(빈 칸이어도, 값이 처음과 같아져도)                                                        |
|                      | `pressing_the_field_puts_the_caret_at_the_end_without_selecting`                                                                                                  | 칸 동작 "칸을 누름": 칸 가운데(글 끝보다 오른쪽)를 누름. 이것만으로는 브라우저 기본으로도 통과한다                  |
|                      | `pressing_inside_the_prefilled_text_puts_the_caret_at_the_end_without_selecting`                                                                                  | 칸 동작 "칸을 누름": 미리 채운 글의 앞쪽 글자 위를 마우스·손가락으로 누름 → 커서가 글 끝, 선택 없음 (QA 반려 12-22) |
|                      | `tabbing_into_the_field_puts_the_caret_at_the_end_without_selecting`                                                                                              | 칸 동작 "칸을 누름(포커스가 들어옴)": Tab으로 들어와도 커서가 글 끝, 선택 없음 (PM 결정 12-22: 키보드 포함)         |
|                      | `clear_button_shows_with_a_value_inside_the_field_and_is_48px`                                                                                                    | "값이 있음"                                                                                                         |
|                      | `pressing_clear_empties_the_name_keeps_focus_in_the_field_and_asks_nothing`                                                                                       | "× 누름", "값이 없음"                                                                                               |
|                      | `no_clear_button_when_empty_and_it_appears_after_typing`                                                                                                          | "값이 없음"                                                                                                         |
|                      | `counter_is_hidden_up_to_30_and_shows_n_of_40_from_31_to_40`                                                                                                      | "글자 수 30 이하"·"31–40"(30·31·40·29)                                                                              |
|                      | `typing_stops_at_40_without_an_error_line`                                                                                                                        | "40자"                                                                                                              |
|                      | `pasting_more_than_40_keeps_the_first_40`                                                                                                                         | "40자 넘는 글을 붙여넣음"                                                                                           |
|                      | `emoji_count_one_each_so_the_21st_after_20_trees_goes_in`                                                                                                         | 글자 수 규칙 1(시험 문장)                                                                                           |
|                      | `pasting_41_trees_keeps_40_trees_and_shows_40_of_40`                                                                                                              | 글자 수 규칙 1("40에서 멈추는 기준도 코드 포인트")                                                                  |
|                      | `counter_counts_leading_spaces_as_typed`                                                                                                                          | 글자 수 규칙 2                                                                                                      |
|                      | `counter_is_in_the_field_description_and_is_not_announced_live`                                                                                                   | 글자 수 규칙 3                                                                                                      |
|                      | `counter_sits_under_the_field_on_the_right`                                                                                                                       | "31–40" 칸 아래 오른쪽                                                                                              |
|                      | `empty_name_next_shows_the_error_under_the_field_on_the_left`                                                                                                     | "빈 칸으로 다음"(왼쪽 오류 한 줄, 지금 문장)                                                                        |
|                      | `spaces_only_is_the_same_as_empty`                                                                                                                                | "공백만 적고 다음"                                                                                                  |
|                      | `no_hint_line_no_placeholder_and_prefilled_text_has_the_normal_color`                                                                                             | "안내 문구가 없다", "같은 글자색"                                                                                   |
|                      | `quit_on_step1_after_only_choosing_a_set_goes_to_the_season_tab_without_asking`                                                                                   | 그만두기(시험 문장)                                                                                                 |
|                      | `a_touched_name_counts_as_written_when_quitting`                                                                                                                  | "손댄 이름만 든다"                                                                                                  |
|                      | `any_inserted_text_keeps_the_first_40_code_points_and_the_counter_shows_only_from_31`                                                                             | 성질: 40 멈춤·수 표시                                                                                               |
| `summary.e2e.ts`     | `summary_is_a_dl_titled_this_way_in_order_name_questions_reveal_who` | 줄 순서(시즌 이름 → 질문 → 공개일 → 누가), 스크린리더 dl. 테마 줄 없음(12-21 #675·#730 "테마 칸 없앰", 명세 2698575b. 앞 판 이름 `…_name_theme_questions_reveal_who`) |
|                      | `summary_has_no_theme_row_when_the_theme_is_empty` | 직접 짓기도 테마 줄 없음(#730 뒤에는 어느 세트든 없다) |
|                      | `summary_uses_the_new_labels_not_the_old_ones`(요약 `dt`만 본다. 4단계 화면 제목은 범위 밖)                                                                       | 공개일(전 "날짜"), 누가(전 "누가 들어올까요?")                                                                      |
|                      | `each_summary_row_has_its_name_above_its_value_at_the_same_left`                                                                                                  | 줄 모양                                                                                                             |
|                      | `summary_has_nothing_to_press`                                                                                                                                    | 틀 "누르는 곳이 없다"                                                                                               |
|                      | `summary_name_is_the_full_40_character_name_in_the_title_text_style`                                                                                              | 시즌 이름 `--t-title`(18, 700), 줄이지 않음                                                                         |
|                      | `summary_name_is_the_name_from_step3`                                                                                                                             | 시즌 이름 값                                                                                                        |
|                      | `summary_questions_show_the_first_question_and_others_count_without_reveal_questions`                                                                             | 질문 "외 N개", 공개일 질문은 들지 않음                                                                              |
|                      | `summary_questions_follow_the_step2_order_and_count`                                                                                                              | "2단계 순서의 첫 공개 전 질문"                                                                                      |
|                      | `summary_with_one_question_has_no_others_count`                                                                                                                   | "1개면 '외 N개'가 없다"                                                                                             |
|                      | `summary_with_thirty_questions_says_others_29`                                                                                                                    | 30개 경계                                                                                                           |
|                      | `summary_reveal_value_is_date_weekday_and_time_{default,next_year}`                                                                                               | 공개일 값, "날짜 줄·요약의 글자"                                                                                    |
|                      | `summary_who_follows_the_chosen_card`                                                                                                                             | 누가 값                                                                                                             |
| `edit-create.e2e.ts` | `../flow-04/README.md` "#737 시즌 주인의 질문 목록" 표 | flows 10 "질문 목록 (12-24 #737 안 A)"(만들기) |
| `edit-manage.e2e.ts`, `list-double-press.e2e.ts` | 같은 표 | 같은 절(관리, 두 번 누름) |

## 분기표 줄 → 테스트

`edit-create`·`edit-manage`·`list-double-press`는 12-25에 #737 안 A(시즌 주인의 질문 목록)로 새로 썼다. 문장 ↔ 시험 표와 없앤 시험은 `../flow-04/README.md` "#737 시즌 주인의 질문 목록"에 있다. #675 편집 모드의 분기표는 덮여서 지웠다.

## 바꾼 기존 시험 (acceptance-change, 2026-12-22)

`../flow-04/README.md` "#675" 절에 같은 내용을 적었다.

## 모호한 점 (PM 확인)

1. 토스트가 저절로 사라지는 시간이 명세에 없다. 시험은 토스트를 띄운 뒤 몇 초 안에 되돌리기를 누른다. `create_undo_with_thirty_visible_is_refused_with_the_thirty_line`은 "완료" → 더하기 시트로 30개를 채우는 동안(약 1–3초) 토스트가 남는다고 본다(그 경계에 닿는 다른 길이 없다). 고치기·더하기 시트를 여는 것이 "화면을 떠남"인지도 명세에 없다. 시험은 떠남이 아니라고 읽었다.
2. ~~만들기 고치기 시트의 "이 질문 빼기"와 토스트~~ 12-25 #737 안 A로 없어졌다(열린 줄 "빼기"도 토스트가 뜬다).
3. 그만두기: "2단계 이상이면 지금 규칙 그대로 확인 시트"는 2단계 이상에 있을 때인지, 2단계 이상을 거쳐 1단계로 돌아온 때도인지 모호하다. 손대지 않은 이름으로 3단계를 다녀와 1단계에서 ×를 누르는 경우는 시험하지 않았다.
4. 빈 칸 오류가 보인 채 31자를 적으면 오류가 남는지(그래서 "같은 줄이면 오류 왼쪽, 수 오른쪽"이 생기는지) 명세에 없다. 시험은 오류가 왼쪽, 수가 오른쪽인 것만 따로 본다.
5. 고른 카드의 "눌림" 크기(그림자를 얼마나 줄이고 얼마나 내려앉는지)가 없다. 시험은 "줄고(작아짐)", "0.4px 넘게 내려감"만 본다.
6. 관리 "누가" 시트의 카드 바탕: 시즌 색 테마가 초록이면 #FFF4CF다. 지금 시즌에는 색 테마 값이 없어 남색으로 본다.
7. 관리 질문 다듬기에서 "←"로 관리 화면에 돌아갈 때 토스트가 사라지는지(되돌리기 표 "화면을 떠남")는 머리 ← 이름이 정해지지 않아 새로고침으로만 본다.
8. 4단계 화면 제목: flows 10 단계 표는 화면 이름을 "누가"로, 지금 화면 제목은 "누가 들어올까요?"다. 3절은 요약의 이름 칸만 "누가"로 바꿨다. 시험은 요약 `dt`만 본다.
9. 요약의 테마 줄: ~~연말 회고·관계 회고는 테마가 세트 이름으로 채워져 기본 요약은 다섯 줄이다.~~ 12-21 #675·#730 "테마 칸 없앰"(명세 2698575b)으로 테마 줄이 없다. 요약은 늘 네 줄이다(test-designer 12-23).

## 지난 결과 (2026-12-22, #675 구현 전. 목록 시험은 그 뒤 #737로 새로 씀)

`chromium-390`: 이 폴더 + `question-drag.e2e.ts` + `create-steps.e2e.ts` 178개 중 132개 실패, 46개 통과. `webkit-390`: 179개 중 126개 실패, 8개 건너뜀, 45개 통과. `create-steps.e2e.ts`(고친 빈 이름 시험 포함)는 두 엔진 모두 통과.
지금도 통과하는 새 시험은 지금 동작이 이미 명세와 같은 것이다: 평소 모드 질문 → 고치기 시트, 직접 짓기의 빈 칸, 한글 45자 붙여넣기 → 40자, 빈 칸·공백 오류, 안내 줄·자리표시자 없음, 1단계 그만두기(이름을 아직 채우지 않음), 손댄 이름 그만두기, 공개일 질문 3개·0개·320 칩, 2단계 줄 그림자, 요약 누르는 곳 없음·1개 질문. 실패는 모두 아직 없는 것(편집 단추, 미리 채우기, ×, 수 표시, 코드 포인트, `--cta-soft` 바탕, 칩 자리, "+", 요약 이름 칸·"외 N개"·`--t-title`·세로 줄, 공개일 질문 줄 그림자)에서 난다.

## 변형 확인 (버린 사본, 지운 뒤)

사본의 `CreateSeason.svelte`에 미리 채우기(서울 연도, 손댄 이름)와 요약("외 N개", 이름 칸 "공개일"·"누가", 이름 18/700)만 맞게 넣고 시험을 돌린 뒤, 한 곳씩 틀리게 바꿨다.

| 틀린 구현                                        | 잡은 시험                                                                                                                                                                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| {올해}를 기기 연도(`new Date().getFullYear()`)로 | `seoul_new_year_while_the_device_is_still_in_the_old_year_uses_the_seoul_year`, `device_in_the_new_year_while_seoul_is_still_in_the_old_year_uses_the_seoul_year`                                                            |
| 세트를 바꾸면 손댄 이름도 덮어씀                 | `touched_name_typed_stays_when_the_set_changes`, `touched_name_typed_then_restored_stays_when_the_set_changes`                                                                                                               |
| "외 N개"에 공개일 질문도 셈                      | `summary_questions_show_the_first_question_and_others_count_without_reveal_questions`, `summary_with_thirty_questions_says_others_29`                                                                                        |
| 질문 1개에도 "외 0개"                            | `summary_with_one_question_has_no_others_count`                                                                                                                                                                              |
| (지금 코드 그대로) `maxlength=40`(UTF-16)        | `emoji_count_one_each_so_the_21st_after_20_trees_goes_in`, `pasting_41_trees_keeps_40_trees_and_shows_40_of_40`, 성질 시험(처음 `size` 기본값으로는 길이 10 안팎만 만들어 놓쳤다. `size: "max"`와 경계 예 넷을 넣은 뒤 잡음) |
