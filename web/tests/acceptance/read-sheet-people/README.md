> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #460, #459 "(나)"), 2026-12-16. 상태: 구현 전(지금 실패한다).

# 인수 테스트: 읽기 시트 [함께한 사람] 펼침(#460)과 내 표시 "(나)"(#459)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/07-after-reveal.md` "[함께한 사람] 칸: 사람 아래 답 목록"(세 표, 서버, 페이지, 접근성, 숨기는 것), "누르는 곳 → 결과", 읽기 시트 "내 표시 (나)", ❓Q7-460a B·Q7-460b A·Q7-460c A·Q7-459b B(추천대로, 대표 답 전), `02-yard-before.md` 질문 시트 [함께한 사람], `10-season-manage.md` 함께한 사람 보기. 문구: `docs/content/read-sheet-459-460-copy.md` 1·2·3·4·6절. 계약 변경 없음(`contracts/answers.md`).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/read-sheet-people --project=chromium-390 --project=chromium-360 --project=webkit-390` | 이 폴더 e2e |

- CI 목록(`ci.yml` `playwright test --list`)에 `unfold`, `me-mark`를 더해야 한다(PM 몫).

## 테스트 방식

- 가짜 API는 흐름 03 ①(`../flow-03/fake-api.ts`, 시계 NOW = 서울 12-26 낮, 공개 12-25 19:00), 닫힌 시즌은 `../closed-season/helpers.ts` `installAfter`, 공개 전 질문 시트는 흐름 02, 시즌 관리는 흐름 04 가짜 API를 그대로 쓴다.
- 펼친 목록은 사람 줄의 `aria-controls`가 가리키는 요소로 찾는다(`../flow-03/helpers.ts` `personPanel`·`unfoldPerson`). 07 접근성 줄 "`aria-controls` = 펼친 목록".
- 사람별 넘겨보기의 시트 입구(`../flow-03-flip/helpers.ts` `openPersonFlipFromSheet`)는 "사람 줄 펼침 → 첫 답 줄"로 바뀌었다.

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| 사람 줄 | 버튼, 이름 정확히 `{닉네임}[(나)], 답 목록`, `aria-expanded`(처음 `false`), `aria-controls` = 펼친 목록 | copy 1-A, 07 접근성 |
| 펼친 답 줄 | 펼친 목록 안 버튼, 이름 정확히 `{질문}, [나만 보는 답, ]{날짜}, 넘겨 읽기`. 글에 질문·답 미리보기·날짜. 얼굴·닉네임·칩 없음 | copy 2, Q7-460a B |
| 남의 빈 줄 | 펼친 목록 안 글 "아직 남겨 둔 답이 없어요", 버튼 없음 | copy 4 |
| 내 빈 줄(열린 시즌) | 위 글 + "질문을 골라 지금 남겨도 바로 함께 읽어요." + 버튼 "질문 보고 쓰기"(누르면 시트가 [질문] 칸, 시트 열린 채) | copy 4, 07 |
| 내 빈 줄(닫힌 시즌) | 보이는 글이 정확히 "아직 남겨 둔 답이 없어요" 한 줄, 버튼 없음 | 07 #427 줄 |
| 펼친 자리 실패 | 펼친 목록 안 글 "답을 불러오지 못했어요." + 버튼 "다시 시도하기" | copy 3 |
| 내 표시 | 내 닉네임 바로 뒤 "(나)"(글 사이 빈칸·줄바꿈은 받는다). 따로 선 정확히 "나"인 글 요소 없음(읽기 시트·넘겨보기·질문 시트). 남의 닉네임 옆에는 없음 | 07 "내 표시", copy 6 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `helpers.ts` | 문구, 이름 틀, 칸 이동, 줄 이름 모으기, 위아래 판단 |
| `unfold.e2e.ts` | 처음 모두 접힘, 줄 이름 "…, 답 목록"(옛 이름 없음), 누르면 그 줄 바로 아래(문서 순서·화면 위아래) 펼침·넘겨보기 안 열림, 답 줄 이름·글(질문·미리보기·날짜), 질문 순서(서버 순서 거꾸로인 다온), 칩·닉네임 없음, 다시 누르면 접힘, 여럿 펼침, 개수 없음, 답 없는 주인 빈 줄(버튼 없음), 내 빈 줄(열린 시즌: 문장·버튼, 누르면 [질문] 칸·시트 열린 채), 닫힌 시즌 내 빈 줄 한 줄만(반례: 열린 시즌), 닫힌 시즌 펼침 같음, 내 나만 보는 답(내 줄에만, 표시와 함께, 질문 순서 자리), 남의 줄에 나만 보는 답 없음, 답 줄 → 사람별 넘겨보기 그 답부터(←로 같은 순서), ←·Esc → 펼친 채 [함께한 사람] 칸, ← → 스크롤 자리 그대로(15명), 사람 줄마다 `aria-controls`가 제 목록 하나를 가리킴, 불러오기 실패(500·끊김) → 펼친 자리 한 줄 + 다시 시도 → 다시 부름, 답 60개(둘째 페이지 답까지) |
| `me-mark.e2e.ts` | "(나)": 읽기 시트 내 답 카드(글·이름), 내 카드에만 한 번, [함께한 사람] 내 줄, 질문별 넘겨보기 카드(남의 카드에는 없음), 사람별 넘겨보기 머리(남 머리에는 없음), 공개 전 질문 시트 [함께한 사람], 시즌 관리 함께한 사람 보기 |

장면의 "나"(얼굴 장식 아래·눈길 위)는 `../flow-03-reveal/seats.e2e.ts`가 정확히 "나"인 표로 본다(바꾸지 않음). 마당에서 사람별 넘겨보기로 가는 길(Q7-460c A)은 `../flow-03-flip/person-flip.e2e.ts`의 마당 테스트가 그대로 본다.

## 바꾼 기존 테스트(acceptance-change)

| 파일 | 앞 판 | 지금 | 이유 |
|---|---|---|---|
| `flow-03/helpers.ts` | `personRows`·`personRow` 이름 `…, 답 넘겨 읽기` | `…, 답 목록`. `personPanel`·`unfoldPerson`·`personAnswerLines`·`personAnswerLine` 더함 | copy 1-A, #460 |
| `flow-03-flip/helpers.ts` | `openPersonFlipFromSheet`: 사람 줄 누름 → 넘겨보기 | 사람 줄 펼침 → 첫 답 줄 | #460 "답 줄 누름" |
| `flow-03-flip/flip-controls.e2e.ts` | 시트에서 가람 줄 누름 | 가람 줄 펼침 → 첫 답 줄 | 같음 |
| `flow-03-flip/person-flip.e2e.ts` | `an_answerless_owner_row_shows_the_no_answers_yet_card`, `answerless_owner_opening_their_own_row_gets_the_empty_card_with_a_write_button` | 뺌. `unfold.e2e.ts`의 빈 줄 테스트로 | 시트에서는 빈 장으로 가지 않는다(07) |
| `flow-03-flip/flip-write-and-failure.e2e.ts` | `write_from_my_empty_card_opened_from_the_people_tab_shows_the_questions_tab` | `write_from_my_empty_row_unfolded_in_the_people_tab_shows_the_questions_tab` | 같음 |
| `closed-season/my-empty-page.e2e.ts` | 시트·마당 두 입구 | 마당만(시트 쪽은 `unfold.e2e.ts` 닫힌 시즌 빈 줄) | 같음 |

## 모호한 점

1. 펼친 목록을 사람 줄의 `aria-controls`로 찾는다. 07은 "`aria-controls` = 펼친 목록"이라 적었지만 접힌 동안에도 두는지는 말하지 않는다. 테스트는 펼친 뒤에만 본다.
2. "그 줄 바로 아래": 문서 순서(사람 줄 → 목록 → 다음 사람 줄)와 화면 위아래만 본다. 사이 여백은 보지 않는다.
3. 답 미리보기 "두 줄까지 …": 가짜 답이 짧아 줄임을 재지 않는다. 본문이 글에 있는지만 본다.
4. 펼친 자리 실패에서 "다시 시도하기"를 누른 뒤 펼친 채인지 다시 접히는지 정해지지 않았다. 테스트는 다시 펼쳐(이미 펼쳤으면 그대로) 줄을 본다.
5. 남의 빈 줄 "버튼 없음"을 펼친 목록 안 버튼 0개로 본다.
6. 내 표시 "(나)"와 닉네임 사이 빈칸: copy 6은 "사이 빈칸 없음"이지만 모양(색·굵기)을 달리하면(Q7-459d A) 요소가 나뉘어 글에 줄바꿈이 낄 수 있다. 테스트는 빈칸·줄바꿈을 받는다. 접근 이름은 빈칸 없이 `털실(나), `로 본다.
7. 시즌 관리 "(나)" 잘림 방지(두 줄 줄임)는 보지 않는다(긴 닉네임 장면이 가짜 API에 없다).
