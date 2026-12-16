# 2026-12-16 — 넓은 화면에서 모든 화면을 가운데 한 칸으로 (#457)

브랜치 `feat/457-center-column`(origin/main 9f01431에서). 대표 요청(12-16, 원문): "웹 ui는 전체적으로 반응형이 아니라 가운데에만 고정되어 있는 형태로 되면 좋을텐데.. 로그인화면처럼."

## 대표 결정과 이어서 한 일 (12-16)

- Q-457b 확정(원문 "b: ㅇㅇ"): 가림막은 창 전체를 덮는다. 구현은 그대로다.
- Q-457a 확정. 대표 원문: "종이화면도 테마색으로 하는게 낫지 않나...? 중간에 바뀌면 어색한거 아니야?" → "응 그렇게 해줘."
  - 칸 밖은 늘 테마색 `--bg`(지금은 남색)다. system.md 10-1에 반영했다(99bede5).
  - frontend-dev(2f31456):
    - `html:has(.paper-screen)`을 없앴다. `.col:has(.paper-screen)`이 칸 안만 종이로 칠한다.
    - 440px 이하에서만 html을 종이로 칠한다(칸 = 창, overscroll 대비).
    - PaperWriter에서 `paper-screen`을 뺐다.
    - 검사: vitest 818개, center-column 98개, 종이 화면 휴대폰 회귀 681개 통과.
- 남은 일: 시즌별 테마(`theme-fir`)를 화면에 켤 때 칸 밖도 그 테마를 따르게 한다(system.md 10-1).

## QA 2차 (통과, Q-457a 변경만)

- qa-reviewer, HEAD d9418ea, 범위 bdeec08..HEAD. 반려 사유 없음.
- 검사: lint 0, svelte-check 0, vitest 818개, 종이 화면 휴대폰 회귀 681개, center-column 98개, QA 직접 검사 176개(화면 11종 × 크기 8개, chromium·webkit) 모두 통과.
- 768 이상에서 html은 늘 `--bg`다. 종이 화면은 칸 안이 아래 끝까지 종이색이다(1280×1200, 내용이 짧은 더보기도). 440 이하에서는 전과 같다.
- 후속: 칸 밖 색 회귀 테스트를 #467에 보탰다.

## QA 1차 (통과)

- qa-reviewer, HEAD b0178e0. 반려 사유 없음. `features.json` `web-center-column`의 `passes`를 `true`로 바꿨다(QA 판단).
- 검사: lint 0, svelte-check 0, vitest 818개 통과, center-column chromium-390·webkit-390 98개 통과. 휴대폰 회귀(chromium-360·390, 16폴더) 3122개 통과, 2개 건너뜀, 0개 실패. `git diff 6319485 -- web/tests/acceptance/`는 비어 있다.
- 뮤테이션: M1·M1b(900 경계), M2(440 값), M4(가림막을 칸 기준으로), M5(루트 칸 지우기)는 잡혔다.
- 살아남은 뮤턴트: M3(`columnWidth()`가 창 너비를 돌려줌), M6(AnswerFlip `inset: 0`), M7(PaperWriter `inset: 0`), M8(BottomAction). 직접 잰 값과 스크린샷으로는 칸 안이다. 테스트 빈칸은 후속 #467에 있다.
- 직접 본 화면: 1280에서 13장, 768에서 3장(`~/.claude/jobs/84399d2e/tmp/qa/shots/`). 시즌 만들기의 아래 버튼도 칸 안이다.
- 후속
  - #467: 테스트 빈칸, `columnWidth` 주석의 tokens.css를 global.css로.
  - #468: 칸 식 `100vw`와 스크롤 막대. Windows에서 고정 요소가 약 7.5px 어긋날 수 있다. 재현하지 못했다.

## 한 일

- PM: `features.json`에 `web-center-column` 추가(5fb26d5, `passes: false`).
- designer: `docs/design/system.md` "10-1. 넓은 화면: 가운데 한 칸"(c1932dc).
  - 칸 너비 `--col-w`: 창 W < 900이면 min(W, 440px), W ≥ 900이면 480px. 로그인 `.col`과 같다. 가로 가운데.
  - 휴대폰(360·390·430)에서는 칸 = 창이다. 모양이 바뀌지 않는다.
- PM 명확화(43d9259): 확인 기준 표에서 오류 카드·토스트는 모든 너비에서 "칸 안"이다. 칸 좌우 `--pad` 안쪽이라 너비가 칸과 같지 않다.
- PM 명확화(이 노트 커밋): 10-1 구현 메모의 `tokens.css`를 `global.css`로 고쳤다. `tokens.css`는 시안 `a4-base.css`와 같아야 한다(`tests/rules/tokens-match.test.ts`).
- test-designer: `web/tests/acceptance/center-column/`(6319485). 파일 5개(screens, sheet, toast, widths, scene-scale)에 테스트 49개. 창 크기는 파일 안에서 정한다. chromium-360에서는 건너뛴다. CI 등록은 `ci.yml` pw-list grep과 `tests/rules/ci-steps.test.ts` 두 곳.
  - main 코드에서 29개 실패: 탭 막대·시트·장면·토스트·오류 카드가 창 기준이다.
  - 변형 M1–M5가 모두 잡힌다. M5(가림막을 칸 안에만)는 바탕 색 검사를 더한 뒤 잡혔다.
- frontend-dev(6dd0b6b, d0a8865)
  - `global.css`에 `--col-w`·`--col-x`를 더했다. `+layout.svelte` 루트에 칸을 두었다.
  - 창 기준 fixed 요소를 칸 기준으로 바꿨다: TabBar, BottomAction, Toast, ActionToast, CodeEntry, Sheet(`.sheet`만), PaperWriter, AnswerFlip, Yard, RevealedYard, RevealStage.
  - `viewport.ts`에 `columnWidth()`를 더했다. RevealStage·RevealedYard의 `window.innerWidth` 첫 값을 이 함수로 바꿨다.
  - 종이 화면에 `paper-screen` 클래스를 붙였다. `html:has(.paper-screen)`이 칸 밖을 `--paper`로 칠한다.
  - `docs/engineering/frontend.md` 3절에 칸 규칙 한 줄을 더했다.

## 결정과 이유

- Q-457a(칸 밖 바탕 색)와 Q-457b(시트 가림막 범위)는 대표 답 대기다(이슈 #457 댓글, `needs-owner`). 추천안으로 구현했다.
  - Q-457a: 그 화면의 `--bg`/`--paper`를 이어 칠한다.
  - Q-457b: 가림막은 창 전체를 덮는다.
  - 답이 바뀌면 칸 밖 색은 `global.css` 규칙 하나를 고친다. 가림막은 `Sheet.svelte` `.backdrop`을 고치고, 테스트는 `sheet.e2e.ts`의 Q-457b describe 하나를 고친다.
- 칸에 `transform`을 걸지 않았다. 걸면 가림막이 칸 안에 갇힌다.
- 글쓰기(PaperWriter)는 종이 바탕이다. 그래서 칸 밖도 종이로 이어 칠한다(frontend-dev 판단).

## 검사(frontend-dev 보고)

- lint와 svelte-check는 0이다. vitest는 818개가 통과했다. `test:acceptance`(ui)는 228개가 통과했다.
- center-column: chromium-390 49개 통과, webkit-390 49개 통과.
- 휴대폰 회귀(chromium-360·390, 흐름·다이어리·더보기·닫힌 시즌 등 18폴더): 3330개 통과, 2개 건너뜀, 0개 실패.
- `git diff 6319485 -- web/tests/acceptance/`는 비어 있다.
- 1280×800 스크린샷 13장(`~/.claude/jobs/84399d2e/tmp/shots/`, 커밋하지 않음). PM이 글쓰기·시즌 탭·로그아웃 시트·공개 후 마당을 보았다. 모두 480 칸 안에 있다.

## 남은 일

- 대표 답: Q-457a, Q-457b(이슈 #457).
- 머지: 대표 승인 뒤 PM이 한다.
- 테스트의 한계: RevealStage가 연출을 열 때 창 너비로 한 번 정하는 값은 테스트가 잡지 못한다(center-column README "한계").
- `columnWidth()`(JS)와 `--col-w`(CSS)는 같은 식을 두 곳에 쓴다. 식을 바꾸면 두 곳을 함께 고친다.
- 제안(planner): `docs/design/flows/00-common-states.md`에 "넓은 화면은 system.md 10-1을 따른다" 한 줄.

## 다음 시작점

`docs/design/system.md` 10-1, `web/src/lib/ui/global.css`, `web/tests/acceptance/center-column/README.md`.
