> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #487), 2026-12-17. 상태: 구현 전(실패가 정상).

# 인수 테스트: 더보기 프로필(② + 연필 배지 ㉠)과 얼굴 바꾸기 #487

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/12-more.md` "더보기 프로필과 얼굴 바꾸기"(상태, 프로필 덩어리, 누르는 곳 나누기, 화면 순서, 분기표, 경계, 스크린리더). 열린 질문은 기본값으로 쓴다: ❓Q12-487a A(얼굴·배지 → 얼굴 바꾸기, 라벨·이름 → 닉네임 바꾸기), ❓Q12-487b A(되돌리기 없음). 계약 `contracts/answers.md`(커밋 4fa01cf) `GET /me/profile`의 `icon_changeable`, `POST /me/icon-candidates`, `PUT /me/icon`. 문구 `docs/content/face-change-copy.md`(커밋 3429caf)의 추천 굵은 글. 시안 `design/current/small-ui-1216.html` D-7·D-8.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/face-change --project chromium-390` | 이 폴더, 한 프로젝트 |

## 테스트 방식

- 가짜 API: `fake-api.ts`의 `installFaceApi`. `../nickname-change/fake-api.ts`(더보기·닉네임 바꾸기·로그인)를 고치지 않고 띄운 뒤, 세 요청(`GET /me/profile`, `POST /me/icon-candidates`, `PUT /me/icon`)만 덮는다. `PUT /me/icon`은 계약 검사 순서 1–6을 따른다(같은 얼굴이면 변경권 0이어도 `200`). 시나리오는 `api.on(key, …)`, `api.takeByAnotherAccount(icon)`(다음 저장 `409 icon_taken`), `api.changeFromAnotherDevice(icon)`(변경권 0, 얼굴 바뀜), `api.tickets = 0`으로 만든다.
- 후보: 묶음 b의 j번 = `candidate(b, j)`. 화면 낭독 이름 앞부분("머리색 머리 모양 머리, 옷 색 옷")이 묶음 안·앞뒤 묶음·지금 얼굴(`OLD_ICON`)과 모두 다르다. 화면의 새 얼굴이 어느 후보인지는 `role=img` 이름 "새 얼굴: …"으로 본다(`../flow-01/helpers.ts` `lookWordsUpToOutfit`).
- 얼굴 바꾸기 화면의 주소는 정하지 않았다(흐름: frontend-dev가 정함). 주소를 바로 여는 테스트는 더보기 얼굴 링크의 `href`를 읽어 연다.
- 그림이 어느 아이콘에서 왔는지(더보기 큰 얼굴, 마당 얼굴 장식, 답 카드)는 머리색 픽셀 수로 본다(`../flow-01/helpers.ts` `colorCounts`). 새 얼굴의 머리색이 9점 이상 있고 전 얼굴의 머리색은 0점이어야 한다. 지금 빌드의 마당 얼굴 장식·답 카드에서 이 방법이 저장된 아이콘의 머리색(54점)만 잡는 것을 확인했다(2026-12-17).
- 더보기 큰 얼굴은 "화면 위쪽 절반의 80px 이상 그림 요소 하나"로 찾는다(요소 종류는 정하지 않았다).

## 완료 기준을 확인하는 방법 (`everywhere.e2e.ts`)

- 흐름 03 가짜 API(`../flow-03/fake-api.ts`, 공개 후 마당, 내 답 있음)를 고치지 않고 띄운 뒤 그 인스턴스의 `iconOf(나)`와 얼굴 세 요청만 덮는다. 가짜 서버의 "내 지금 아이콘"은 하나이고 `PUT /me/icon`만 바꾼다.
- 더보기에서 바꾼 뒤 마당 얼굴 장식(`summary.ornament_roster`), 읽기 시트 답 카드(`author_icon`), [함께한 사람] 줄이 새 얼굴을 그리는지, 새로고침 뒤에도 그런지 본다. 새로고침은 화면이 기기에 남긴 값이 아니라 서버가 다시 준 값을 그리는지 본다.
- 진짜 서버를 띄우는 웹 e2e는 레포에 없다(`tests/e2e/`도 `page.route` 가짜). 그래서 이 방식만 썼다. 서버 쪽 "다음 요청부터 `author_icon`이 새 얼굴"은 서버 인수 테스트 몫이다.
- 다이어리는 넣지 않았다: `contracts/diary.md`의 `DiaryAnswer`·`DiarySeason`에 얼굴이 없다(아래 모호한 점 1).

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 더보기 | 얼굴 링크 | `link` 이름 정확히 "얼굴 바꾸기". 안에 이름 있는 그림 없음. 상자 ≥ 120 × 120. 이름 링크보다 위, 겹치지 않음. `icon_changeable: false`·불러오는 중·실패·짓기 전에는 없다 | flows 프로필 덩어리·누르는 곳 나누기, copy 4 |
| 더보기 | 이름 링크 | `link` 이름 정확히 "닉네임 바꾸기, 지금 이름 {닉네임}". 글 "닉네임"과 닉네임이 보인다. 높이 ≥ 48. 누르면 `/more/nickname` | flows 스크린리더, copy 4 |
| 더보기 | 큰 얼굴 | 위쪽 절반의 80px 이상 그림 요소 하나, `aria-hidden` 안. 지금 아이콘을 그린다 | flows 프로필 덩어리 |
| 얼굴 바꾸기 | 제목 | `heading` "얼굴 바꾸기", 처음 포커스 | copy 1, flows 스크린리더 |
| 얼굴 바꾸기 | 한 줄 | 글 정확히 "얼굴은 한 번만 바꿀 수 있어요." | copy 1 |
| 얼굴 바꾸기 | 새 얼굴 | `role=img`, 이름 "새 얼굴: {부위 설명}". 불러오는 중·처음 후보 실패에는 없다 | flows 스크린리더, copy 4 |
| 얼굴 바꾸기 | 버튼 | `button` "다른 얼굴", "이 얼굴로 바꾸기". 머리 ← `button`·`link` "더보기로 돌아가기" | copy 1 |
| 얼굴 바꾸기 | 처음 후보 실패 한 줄 | 글 정확히 "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요." | copy 3(49) |
| 시트 | 대화 상자 | `role=dialog`, `aria-modal="true"`, 글 "얼굴을 바꿀까요?", 한 줄 정확히 "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.", `button` "바꾸기"·"취소"·"닫기" | copy 2 |
| 시트 | 두 얼굴 | `role=img` 이름 "지금 얼굴: {설명}" 하나, 바꿀 얼굴의 설명을 담은 `role=img` 하나(앞말은 보지 않는다, 모호한 점 3) | copy 4 |
| 토스트 | 글 | `role=status` 안에 copy 3 문장: "얼굴을 바꿨어요", "이미 얼굴을 바꿨어요", "그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요", "새 얼굴을 받지 못했어요", "얼굴을 바꾸지 못했어요", "얼굴을 불러오지 못했어요", "잠시 뒤에 다시 시도해 주세요." | copy 3 |
| 토스트 | 버튼 | `button` "다시 시도하기". 성공 토스트에는 "되돌리기"·"다시 시도하기" 없음 | copy 3 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `profile.e2e.ts` | 프로필 덩어리 상태표(바꿀 수 있음·다 씀·짓기 전·불러오는 중·실패), 누르는 곳 나누기(위아래·겹침 없음·120·48), 스크린리더 이름 두 개, 얼굴 그림 `aria-hidden`, 큰 얼굴 = `GET /me/profile`의 `icon` |
| `screen.e2e.ts` | 화면 순서 1–5: 열 때 두 요청, 불러오는 중 꺼짐, 제목·한 줄·새 얼굴·버튼, 처음 포커스, "다른 얼굴"(다음 후보, 알림 줄, 8개 뒤 다시 받기), 새로고침 = 새 후보, ← = 더보기·보내지 않음, 시트(모달·문구·두 얼굴), 닫기 다섯 길(취소·×·Esc·바깥·뒤로) = 보내지 않음·같은 얼굴, 바꾸기 = `PUT` 하나에 보인 얼굴, 성공 = 더보기 + 토스트 + 되돌리기 없음 + 배지 없음 + 새 얼굴(응답만으로도) + `GET /me/profile` 다시 + 새로고침 뒤 그대로, 두 번 눌러도 하나, 보내는 중 꺼짐 |
| `branches.e2e.ts` | 분기표: `icon_taken`(시트 닫힘·새 후보·토스트·다시 시트), `icon_change_unavailable`(더보기·토스트·다른 기기 얼굴), 두 기기 배지, 주소를 바로 엶(변경권 0 → 더보기 + 토스트, 바꿔 넣기 / 짓기 전 → 더보기, 문장 없음 / 변경권 있음 → 화면), 열 때 프로필 실패(503·끊김 → 더보기 + 토스트 + 다시 시도, 자동 재시도 없음), 처음 후보 실패·빈 후보, "다른 얼굴" 뒤 실패·429, 바꾸기 503·끊김·20초, 다시 시도 = 시트를 다시 거침, 결과 모름 뒤 다시 보냄, `invalid_icon`, `profile_required`, `401`, 닉네임 요청 없음 |
| `everywhere.e2e.ts` | 완료 기준: 마당 얼굴 장식·읽기 시트 답 카드·[함께한 사람] 줄의 새 얼굴, 새로고침 뒤 더보기·마당·읽기 시트 |

## 테스트를 확인한 방법 (2026-12-17)

- 지금 빌드(chromium-390): 71개 중 67개 실패, 4개 통과. 실패는 모두 더보기에 "얼굴 바꾸기"·"닉네임 바꾸기, 지금 이름 털실" 링크가 없어서다(기능 없음). 통과 4개는 반례 지킴(짓기 전 큰 얼굴 없음, 프로필 실패에 얼굴 링크·오류 문장 없음, 바꾸기 전 마당 = 지금 아이콘)과 시험 데이터 검사다.
- 버린 사본에 대충 만든 대역 구현(더보기 프로필 + `/more/face` 화면)으로 돌렸다(사본은 지웠다). 71개 중 69개 통과. 남은 둘은 대역이 만들지 않은 동작이다("다른 얼굴" 429 쉼, `PUT` 20초 시간 초과).
- 변형 1(성공 뒤 `GET /me/profile`을 다시 부르지 않음): `more_asks_for_the_profile_again_after_success`가 실패.
- 변형 2(시트를 닫을 때 `PUT`을 보냄): `sheet_cancel_…`, `sheet_close_x_…`, `sheet_escape_…`, `sheet_outside_…` 4개가 실패(브라우저 뒤로는 닫기 함수를 거치지 않아 대역에서 통과).

## 기존 테스트와 부딪침 (PM 판단 필요)

새 명세는 #465의 "닉네임 줄"과 줄 이름을 덮는다. 이 폴더는 기존 파일을 고치지 않았다. 아래는 새 화면에서 실패한다:

- `../more-icon/icon.e2e.ts`: `the_icon_is_hidden_from_screen_readers_and_the_row_name_is_unchanged`(줄 이름 "닉네임 털실, 바꾸기"), `pressing_the_icon_opens_the_nickname_change_screen_like_the_rest_of_the_row`(얼굴 → 얼굴 바꾸기로 바뀜), `there_is_no_way_to_change_or_redraw_the_icon_on_more`(링크 "얼굴 바꾸기"가 생김), `named_person_sees_their_person_icon_left_of_the_nickname_in_the_more_row`(얼굴이 이름 위로 감).
- `../nickname-change/`: `COPY.rowAria`("닉네임 {닉네임}, 바꾸기")를 쓰는 `toHaveAccessibleName` 줄. `more.e2e.ts` 32·65줄, `change-screen.e2e.ts` 99줄, `branches.e2e.ts` 213줄, `leave.e2e.ts` 82줄, `undo.e2e.ts` 44·64·146·172·188줄, `sheet.e2e.ts` 177줄, `history-and-refresh.e2e.ts` 71·81·143·150·157줄. 줄 찾기(`nicknameRow`, 이름이 "닉네임"으로 시작)와 누르면 닉네임 바꾸기로 가는 것은 새 이름에서도 그대로 맞다.
