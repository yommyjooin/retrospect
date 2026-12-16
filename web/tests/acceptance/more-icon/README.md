> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #465), 2026-12-16. 상태: 구현 전(실패가 정상).

# 인수 테스트: 더보기의 내 사람 아이콘 #465 (#487이 모양을 덮음)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/12-more.md` "닉네임 줄의 내 사람 아이콘"(조건 표, 누르는 대상 없음, `aria-hidden`, 줄 이름 그대로, 바꾸기 없음), `docs/product/requirements/person-icon-nickname.md`(더보기 아이콘 줄), answers 계약 `GET /me/profile`의 `icon`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/more-icon --project chromium-390` | 이 폴더, 한 프로젝트 |

## 테스트 방식

- 가짜 API·손잡이는 `../nickname-change/fake-api.ts`·`helpers.ts`(#487에서 공용으로 남김)와 `../face-change/helpers.ts`를 쓴다. 아이콘은 `api.icon`을 페이지를 열기 전에 바꿔 준다.
- 아이콘이 어떤 요소인지(svg, img, canvas)는 정하지 않았다. 닉네임이 있으면 화면 위쪽 절반의 80px 이상 그림 요소 하나를 큰 얼굴로 본다(`../face-change/helpers.ts` `markBigFace`, #487). 짓기 전 줄은 그대로 줄 안 글보다 왼쪽의 12px 이상 그림 요소가 없는지 본다.
- "내 아이콘에서 온 그림"은 아이콘 값이 다른 두 계정(`testIcon(1)`·`testIcon(6)`)의 아이콘 화면 사진이 다른지로 본다.

## 파일과 명세

#487(12-16 대표 #483 ② + 연필 배지 ㉠, 12-17 프로필 수정 한 화면)이 #465의 모양을 덮었다: 닉네임 줄 왼쪽 아이콘 → 더보기 맨 위 큰 얼굴, 덩어리 전체가 링크 하나 "프로필 수정, 닉네임 {닉네임}" → `/more/profile`(`docs/design/flows/12-more.md` "더보기 프로필과 프로필 수정"). 아래는 2026-12-17 둘째 판이다. 큰 얼굴은 `../face-change/helpers.ts` `markBigFace`로 찾는다.

| 테스트 | 덮는 명세 |
|---|---|
| `the_icon_drawing_comes_from_my_profile_icon` | `GET /me/profile`의 `icon`(빈 자리·고정 그림이 아니다). 찾는 곳을 줄 왼쪽에서 큰 얼굴로 바꿈 |
| `more_has_no_redraw_or_decorate_control_for_the_icon` | 다시 뽑기·꾸미기 없음(아지트 1/8). 앞 이름 `there_is_no_way_to_change_or_redraw_the_icon_on_more`에서 "얼굴" 조작 없음을 뺐다(얼굴 바꾸기가 생김) |
| `person_without_a_nickname_has_no_icon_or_stand_in_picture_in_the_row` | 짓기 전 아이콘·대신 그림 없음(그대로) |
| `changing_the_nickname_keeps_the_same_icon` | 닉네임을 바꿔도 아이콘 그대로. 찾는 곳을 큰 얼굴로 바꿈. 12-17 둘째 판: 닉네임은 프로필 수정 화면에서 바꾸고 머리 ←로 더보기에 돌아온다(얼굴은 아직 고칠 수 있어 화면에 머문다) |

### 옮긴 테스트 (2026-12-17, #487)

| 지운 테스트 | 옮긴 곳 |
|---|---|
| `named_person_sees_their_person_icon_left_of_the_nickname_in_the_more_row` | `face-change/profile.e2e.ts`로 옮김: `profile_face_is_drawn_from_the_profile_icon`(큰 얼굴이 보이고 내 아이콘으로 그려짐) |
| `the_icon_is_hidden_from_screen_readers_and_the_row_name_is_unchanged` | `face-change/profile.e2e.ts`로 옮김: `link_contains_the_big_face_and_its_pictures_are_hidden_from_screen_readers`, `both_used_up_block_is_not_a_link_and_shows_the_label_and_name_as_text`(`aria-hidden`), `*_block_is_one_link_named_profile_edit_with_the_nickname`(줄 이름 → 덩어리 링크 이름 "프로필 수정, 닉네임 {닉네임}") |
| `pressing_the_icon_opens_the_nickname_change_screen_like_the_rest_of_the_row` | `face-change/profile.e2e.ts`로 옮김: `*_link_goes_to_more_profile`, `both_used_up_pressing_the_face_or_name_stays_on_more`(12-17 둘째 판: 덩어리 → 프로필 수정) |

## 테스트를 확인한 방법 (2026-12-16)

버린 사본에 아이콘을 대충 넣어 돌렸다(사본은 지웠다). chromium-390에서 7개 모두 통과했다. 늘 같은 그림을 그리게 바꾸면 `the_icon_drawing_comes_from_my_profile_icon`이, `aria-hidden`을 빼면 `the_icon_is_hidden_...`이 실패했다.

## 명세를 읽은 방법과 모호한 점

1. 아이콘의 요소 종류와 크기는 정해지지 않았다(모양은 designer). 테스트는 "왼쪽에 있는 12px 이상의 그림 하나"만 본다.
2. `GET /me/profile`이 실패하거나 늦을 때 줄의 닉네임 글이 무엇을 보이는지(지금 동작)를 테스트가 알 수 없어 "불러오는 중"·"실패" 줄은 보지 않는다.
3. "닉네임 짓기를 마치고 더보기로 돌아오면 그 자리에서 아이콘" 줄은 보지 않는다. 짓기 화면에서 더보기로 돌아오는 길이 이 명세에 없다.
4. CI 목록(`tests/rules/ci-steps.test.ts`, ci.yml)에 이 파일을 더해야 한다(frontend-dev·PM 몫).
