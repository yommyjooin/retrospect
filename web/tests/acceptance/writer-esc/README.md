> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #448), 2026-12-16. 상태: 구현됨(229e5d9). QA 1차(12-16)에서 chromium-390·webkit-390 27개 통과, 1개 건너뜀(WebKit 한글 조합).

# 인수 테스트: 종이 글쓰기의 Esc

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:

- `docs/design/flows/03-answer.md` "### Esc (12-16 #448)" 표: 쓰던 글 없음, 쓰던 글 있음, 읽기 전용(닫힌 시즌, Q-426a), 글쓰기 위에 시트가 열려 있음, 한글 입력을 조합하는 중, 보내는 중(❓Q3-448a). 기준은 머리 닫기 ×다. Esc는 닫기 ×와 같은 일을 한다.
- 같은 문서 "쓰던 글 저장"(닫을 때 묻지 않는다, 글은 기기에 남는다, 다시 열면 채운다), 분기표 "닫기 × 바뀐 글 있음", "닫힌 시즌 × 내 답 열기".
- `docs/design/system.md` 6절 "닫는 법"(닫기 버튼, 가림막, Esc).
- `docs/design/flows/11-azit-diary.md`(다이어리에서 연 글쓰기도 같다), `07` 공개일 질문 말풍선(읽기 시트를 처음 닫을 때 뜬다. 글쓰기를 닫는 것은 읽기 시트를 닫는 것이 아니다).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/writer-esc --project=chromium-390` | 이 폴더 e2e |
| `npx playwright test tests/acceptance/writer-esc --project=webkit-390` | 같은 테스트를 WebKit으로(한글 조합 테스트는 건너뜀) |

- 4173 포트를 다른 작업이 쓰고 있으면 `PW_PORT=4391`처럼 다른 포트를 준다.

## 테스트 방식

- 가짜 API는 다른 폴더의 것을 그대로 쓴다(고치지 않는다): 공개 전 `../flow-02/fake-api.ts`, 공개 후 `../flow-03/fake-api.ts`, 다이어리 `../diary`, 닫힌 시즌 `../closed-season/helpers.ts` `installBefore`. 셀렉터도 그 폴더의 `helpers.ts`를 쓴다.
- Esc는 글쓰기 입력칸에 포커스를 두고 누른다(`pressEscInWriter`).
- "묻지 않는다": 브라우저 확인 창(`confirm`·`beforeunload`)과 `role="alertdialog"`를 센다(`countAsks`). 0이어야 한다.
- 쓰던 글: 기기 저장분(`localStorage`의 `draft:*`)을 Esc 전후로 비교한다. 다시 열었을 때 입력칸이 그 글로 채워지는지 본다.
- "닫기 ×와 같은 일": 같은 상태에서 닫기 ×로 닫은 결과(화면, 기기 저장분, 요청)와 Esc로 닫은 결과를 비교한다.
- 요청: 답을 바꾸는 요청(`/answers`의 `POST`·`PATCH`·`DELETE`)이 Esc 뒤에 없어야 한다.
- 한글 조합: Chromium CDP `Input.imeSetComposition`으로 조합 상태를 만든 뒤 Esc를 누른다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `writer-esc.e2e.ts` | 질문 시트에서 연 글쓰기: 빈 새 답 Esc → 묻지 않고 질문 시트로, 쓰던 글 Esc → 묻지 않고 닫힘·기기에 남음·다시 열면 채움, Esc와 닫기 ×의 결과가 같음, 바꾼 글 없는 내 답 고치기 Esc → 내 답 읽기로, 한 번 더 Esc → 질문 시트로(#479) / 공개 후 읽기 시트에서 연 글쓰기: Esc → 읽기 시트로·쓰던 글 남음, Esc와 닫기 × 모두 공개일 질문 말풍선이 뜨지 않음 / 다이어리에서 연 글쓰기: Esc → 다이어리로·묻지 않음·요청 없음, 바꾼 글 없음 Esc → 다이어리로 / 닫힌 시즌 읽기 전용 글쓰기: Esc → 닫힘·기기의 쓰던 글은 그대로 / 글쓰기 위 시트: 나만 보기 확인 시트 Esc → 그 시트만 닫힘·요청 없음·글쓰기 남음, 로그인 시트 Esc → 로그인 시트만 닫힘·글 그대로, 확인 시트를 닫은 뒤 두 번째 Esc → 내 답 읽기, 세 번째 Esc → 질문 시트(#479) / 한글 조합 중 Esc → 글쓰기를 닫지 않음·조합하던 글 남음(Chromium만) |

## 모호한 점

1. 두 답 고르기 위의 Esc: 03 표는 "두 답 고르기: 아무것도 바꾸지 않는다"라고 정한다. 그러나 두 답 고르기 시트는 아직 화면에 없다(웹에 문구 "이 질문에 남겨 둔 답이 있어요"가 없음). 계약도 질문 하나에 계정의 답 하나다(`17-conflicts.md` C-47 남음). 볼 화면이 없어 테스트하지 않는다. 그 시트가 생기면 "Esc → 그 시트만 닫힘, 요청 없음, 방금 쓴 글은 기기에 남음, 남겨 둔 답 그대로"를 더한다.
2. 보내는 중의 Esc와 닫기 ×: 03 표가 ❓Q3-448a(대표 결정 대기, #454)로 둔다. 추천은 A(보내는 중에는 닫지 않음)이지만 정해지지 않아 테스트하지 않는다. 지금 구현은 닫기 ×와 같이 닫는다(progress 노트 12-16). 정해지면 두 가지(Esc, 닫기 ×)를 함께 더한다.
3. WebKit의 한글 조합: Playwright로 조합 상태를 만드는 길은 Chromium CDP(`Input.imeSetComposition`)뿐이다. WebKit에서는 `esc_during_hangul_composition_does_not_close_the_writer`를 건너뛴다(`test.skip`). Safari에서 조합 중 Esc의 `isComposing`·`keyCode 229` 처리는 이 폴더가 지키지 못한다. 손으로 확인한다.
4. Esc가 뒤 시트로 번지지 않음: 03 C-448a는 글쓰기 뒤 시트(질문 시트·읽기 시트)가 창 전체에서 Esc를 받는 문제를 적었다. 그러나 글쓰기가 열리면 마당은 질문 시트·읽기 시트를 내린다(QA 1차 12-16). 그래서 Esc가 뒤 시트의 닫기로 번져도 화면으로 드러나지 않는다. 구현의 번짐 막기(`preventDefault`·`stopPropagation`)를 빼는 뮤턴트는 이 폴더로 잡지 못한다(QA 1차 뮤턴트, 살아남음). 화면에 보이는 결과(공개일 질문 말풍선이 뜨지 않음, 연 곳으로 돌아감)만 본다.

## #691 acceptance-change (test-designer 12-22)

12-22 대표 "답화면 A1"(#691): 머리 [고치기]가 없고 글 칸을 눌러 고친다. 고칠 때 머리 알약은 바뀐 글이 생긴 뒤 "저장"(보이는 답도, Q3-691a B)이고, 바뀐 글 없이 닫기 ×·Esc·뒤로를 누르면 글쓰기가 닫힌다(Q3-691d A). 다이어리 ⋯ "고치기"로 연 글쓰기는 처음부터 "저장"이다(Q3-691c A). 이 폴더에서 바꾼 테스트와 앞 이름은 `../my-answer/README.md` "#691" 절 "acceptance-change" 표에 있다. 명세: `docs/design/flows/03-answer.md` "글 칸을 눌러 고치기".
