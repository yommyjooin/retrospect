> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #478), 2026-12-16. 상태: 구현 전(시즌 탭 테스트가 실패한다).

# 인수 테스트: 세 탭 제목 한 자리 (#478)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/system.md` "4-1. 탭 첫 화면의 제목 자리"(표, "테스트가 재는 값" 1–3, 허용 오차 ±1px). 넓은 화면의 칸은 10-1(1280에서 칸 왼쪽 400).

## 실행

| 명령(`web/`) | 하는 일 |
| --- | --- |
| `npx playwright test tests/acceptance/tab-title --project=chromium-390` | 이 폴더 e2e |

- 창 크기는 테스트가 정한다(390×844, 1280×800). 그래서 `chromium-360`에서는 건너뛴다.
- 가짜 API는 `../flow-14/fake-api.ts`를 고치지 않고 쓰고, `GET /me/diary`만 계약 모양 빈 목록으로 더한다(`helpers.ts`).
- CI 목록(ci.yml `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 `acceptance/tab-title/tab-title.e2e.ts`를 더하는 것을 제안한다(frontend-dev·PM).

## 재는 것

- 제목 = 보이는 `heading` level 1 하나. 상자는 `getBoundingClientRect`(뷰포트 기준), 글자는 계산된 `font-size`·`font-weight`·`font-family`·`color`·`text-shadow`.
- 두 번 잰 값이 같을 때 잰다(화면 전환 중 값을 피한다).
- "탭을 오가며": 시즌 → 다이어리 → 더보기 → 시즌 → 더보기 → 다이어리 → 시즌을 아래 탭 링크로 누르고 화면마다 잰다. 모든 값이 첫 값과 ±1px, 글자 크기·굵기·글꼴이 같다.

## 정한 것 (명세에 없어 test-designer가 정함)

| 무엇 | 정한 내용 |
| --- | --- |
| 제목 옆 버튼 없음 | 화면 위 0–56 띠에 보이는 button·a[href]·role=button/link가 없다(아래 탭 `nav` 안은 뺀다) |
| 두 버튼 줄이 머리 밖 | "새 시즌 만들기"·"초대 코드로 들어가기"(#489) 요소 위 y ≥ 56. 4-1의 "첫 요소 위 여백 8"(y 64)은 재지 않는다(아래 README 모호한 점) |
| 제목 색 | 시즌 탭 `rgb(255, 255, 255)` + `text-shadow` 있음, 다이어리·더보기 `rgb(20, 20, 20)`(#141414) + `none` |

## 모호한 점

1. "머리 아래 첫 요소 위 여백 8px": 버튼 요소 상자 기준인지, 보이는 모양 기준인지 정하지 않았다. 그래서 y = 64를 재지 않고 머리 밖(y ≥ 56)만 본다.
