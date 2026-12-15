# 2026-12-15 — 닫힌 시즌에서 답 본문 고치기 없음 (#426)

- **한 일**:
  - 대표 결정(12-15, 원문): "닫힌 시즌에서는 남이 읽는 글이던, 나만 읽는 글이던 고칠 수 없는 것으로 진행하자. 그런데 댓글은 달 수 있음", 이어서 "응. 근데 다른 사람들과 함께하는 시즌일 경우  최소 하나는 다른 사람들에게 보여야해". 이름 Q-426a. 12-14 Q-322c("c 됨", 닫힌 시즌 나만 보는 답 "저장")를 뒤집었다.
  - 계약(PM, d0de672): answers `PATCH` ⑤b — 닫힌 시즌이면 `body` 키가 있거나 `is_private: false`인 요청은 모두 `409 season_closed`. `{"is_private": true}`만 받는다. ⑤b는 ⑥·⑦보다 먼저. diary·seasons 계약 맞춤.
  - flows·요구사항(planner, ed7db8e·372c147), 문구(content-writer, 0c7b3cd, 추천), 용어집 "닫힌 시즌"(PM, c32ef45).
  - 서버 인수 테스트(test-designer, 74cfc67): 3개 파일. 앞 판에서 44개 실패. 틀린 구현 4개 모두 잡힘.
  - 서버 구현(backend-dev, 17afbd5): `answers/service.py` ⑤b 조건 한 줄. SQL·잠금·스키마 변화 없음. ruff·format·mypy·lint-imports 통과, pytest `-n 2` 9235 통과(serial 13개는 `-n`에서 건너뜀). `docs/architecture/overview.md` 한 줄.
  - 웹 인수 테스트(test-designer, 2791f3d·414034f): closed-season, diary. 앞 판에서 프로젝트마다 24개 실패. 틀린 구현 3개 잡힘.
  - 웹 구현(frontend-dev, c44d482·a9ad974): `PaperWriter`(닫힌 시즌은 모든 모드 읽기 전용, 머리 버튼 없음, 닫기 "닫기", 아래 줄 "닫힌 시즌이라 고칠 수 없어요"), `+page.svelte`(닫힌 시즌은 서버 본문으로 열기, 연 사이 닫힘 409 → 토스트 + 읽기 전용, 자동 재요청 없음, 쓰던 글은 기기에), 다이어리 시트·연 사이 닫힘, 모의 API ⑤b, 칩 이름. lint·check·test(808) 통과, closed-season·diary 382 통과, 관련 폴더 1145 통과, acceptance diff 0줄.
- **결정**:
  - PM 판단(대표 확인 전): 다이어리 닫힌 시즌 나만 보는 답 동작 시트는 [지우기]만. 닫힌 시즌 "내 답" 칩 접근 이름 ", 내 답 보기". 내 답이 없는 사람이 새 답을 쓰다 닫힘 거절을 받으면 토스트 + 마당, 쓰던 글은 기기에.
  - 문구 셋은 content-writer 추천 그대로 넣었다(대표 확인 전).
  - DB 변경 없음 → db-reviewer 건너뜀.
- **남은 일**: QA(qa-reviewer, serial 테스트 따로 확인), 초안 PR(acceptance-change), C-426d(designer 시안 4-13).
- **막힌 것**: 없음.
- **다음 시작점**: `server/app/features/answers/service.py`(⑤b), `web/src/lib/features/answer/PaperWriter.svelte`, `web/tests/acceptance/closed-season/README.md`.

## QA 1차 (12-15): 반려

- 통과한 것: 서버 ruff·format·mypy·lint-imports, pytest `-n 2` 9235 + `-m serial` 13. 웹 lint·check·vitest 808, closed-season·diary 382, flow-02·03 314. acceptance diff 0줄. 수동 뮤테이션 13개(서버 5, 웹 8) 모두 잡힘. 앞 판 테스트를 지우며 잃은 성질 없음. 닫기와 동시 PATCH는 잠금으로 순서가 선다.
- 반려 사유:
  1. [frontend-dev] 닫힌 시즌 글쓰기에서 포커스가 대화 상자 안으로 가지 않는다(`PaperWriter.svelte` `if (!closed) area?.focus()`). 이 PR이 만든 회귀. system.md 296·366줄.
  2. [frontend-dev] origin/main(#432 #436)과 `+page.svelte` `prepareWriter`에서 충돌. #436 기록 처리 뒤 새 season_closed 분기의 `backToYard()`·`history.back()` 다시 확인.
- 권고: 연 사이 닫힘 뒤 서버 본문을 다시 불러온다(flows 03 95줄). 다이어리 409 뒤 그 시즌을 바로 닫힘으로 표시한다.
- 테스트 빈칸: 새 답 쓰는 중 닫힘(03 96줄), 닫힌 시즌 글쓰기 포커스.

## QA 1차 뒤 고침 (12-15~16)

- 머지(frontend-dev, 952b3ef): origin/main(#432 #436). `prepareWriter` 충돌은 양쪽 살림(main의 혼자 시즌 `mode`, 이 브랜치의 닫힌 시즌 서버 본문). main의 server 변경 없음(PM 확인). lint·check·test 816, closed-season·diary·history-entries 450 통과.
- 인수 테스트(test-designer, b6e50ae): 닫힌 시즌 글쓰기 포커스(열면 안, Tab 뒤에도 안. 공개 전·후, 보이는 답·나만 보는 답·나만 보는 답만 있는 사람, 다이어리 409 뒤), 열린 시즌 반례, 새 답 쓰는 중 닫힘(토스트 + 마당 + 기기 글 남음). 구현 전 16개 실패.
- 고침(frontend-dev, 83cc080): 닫힌 시즌은 "닫기"에 포커스, Tab·Shift+Tab은 글쓰기 안에서 돈다. 연 사이 닫힘 409 뒤 내 답을 서버에서 다시 불러온다. 다이어리 409 뒤 그 시즌을 먼저 닫힘으로 표시. lint·check·test 816, closed-season·diary 406, flow-02·03·history-entries 351 통과. acceptance diff 0줄.
- PM 판단: Tab 가두기 검사는 system.md 296줄(뒤 화면 `inert`)에서 따른다. 이 PR은 Tab 가로채기로 막는다(토스트가 `inert` 안에 들면 읽히지 않으므로). system.md대로 뒤 화면 `inert` + 토스트 밖으로 바꾸는 일은 #426 이전부터 있던 차이라 후속 이슈로 뺐다(437).
- 테스트 없는 동작(코드로만): 다이어리 409 뒤 다시 불러오기 실패, 마당 409 뒤 내 답 다시 불러오기.

## QA 2차 (12-16): 반려

- 통과한 것: 서버 바뀜 없음(`git diff 17afbd5 HEAD -- server/` 0줄). web lint·check·vitest 816, closed-season·diary 406, flow-02·03·history-entries·read-sheet-login 395. 머지(`prepareWriter`) 양쪽 의도 살아 있음, #436 기록 규칙과 맞음. 포커스·Tab 1차 전보다 나빠진 곳 없음(#437 미룸이 회귀를 남기지 않음). 다이어리 닫힘 표시는 season_closed 분기에만.
- 반려 사유:
  1. [frontend-dev] 연 사이 닫힘 뒤 서버에서 다시 받은 본문이 입력칸에 나오지 않는다. `PaperWriter`의 `body`가 `initialBody`를 처음 한 번만 읽고, 마당 `{#key}`(`question.id:season.closed`)·다이어리 key가 다시 받은 뒤 바뀌지 않는다. 다이어리는 83cc080이 만든 회귀(즉시 닫힘 표시가 key 변화를 앞당김). 위 "QA 1차 뒤 고침"의 "내 답을 서버에서 다시 불러온다"는 요청까지만 맞았고 화면은 맞지 않았다. 추천: 닫힌 시즌 입력칸은 `initialBody`를 따른다.
  2. [test-designer] "다른 기기가 본문을 바꾼 뒤 닫음 → 409 → 입력칸 = 새 서버 본문" 인수 테스트가 없다(마당 공개 전·후, 다이어리). `expectFocusStaysInsideWriter`가 Tab을 한 번만 눌러 Tab 가로채기 뮤테이션이 살아남는다.
- 권고: 빈 종이 root 포커스에서 Shift+Tab이 밖으로 나간다(#437에서 함께). 다이어리 목록 다시 받기 실패 테스트.

## QA 2차 뒤 고침 (12-16)

- 인수 테스트(test-designer, 150f300): 다른 기기가 본문을 바꾼 뒤 닫힘 → 409 → 입력칸 = 새 서버 본문(마당 공개 전·후, 다이어리). 다이어리 다시 받기 실패에도 읽기 전용. `expectFocusStaysInsideWriter`를 Tab 4번 + Shift+Tab 5번으로 바꿈(acceptance-change). 구현 전 12개 실패.
- 고침(frontend-dev, eb84f93): `PaperWriter` 입력칸 값 `closed ? initialBody : body`. 닫힌 시즌 읽기 전용 칸은 다시 받은 서버 본문을 따른다. lint·check·test 816, closed-season·diary 422, flow-02·03·history-entries·read-sheet-login 395 통과. acceptance diff 0줄.

## QA 3차 (12-16): 통과

- 서버 바뀜 없음, acceptance diff(150f300 뒤) 0줄. web lint·check(1166 파일 0 오류)·vitest 816, closed-season·diary 422, flow-02·03·history-entries·read-sheet-login 395 통과.
- 반증: 열린 시즌 한글 조합 입력(CDP IME)·쓰던 글 저장·복구·고쳐 남기기 그대로. closed가 바뀌면 `{#key}`가 글쓰기를 새로 만들어 값이 튀지 않음. 다른 기기 본문 변경 뒤 409 → 새 서버 본문(마당 공개 전·후, 다이어리).
- 뮤테이션: 2차에서 살아남은 m2·m6·m3·m4 이제 잡힘. eb84f93 되돌리기(m7)·다이어리 다시 받은 목록 무시(m9) 잡힘. 항상 `initialBody`(m8)는 지금 코드에서 동등 뮤턴트.
- acceptance-change 대상 커밋: 74cfc67, 2791f3d, 414034f, b6e50ae, 150f300(`expectFocusStaysInsideWriter` Tab 1 → Tab 4 + Shift+Tab 5).
- 남은 것(반려 아님): 빈 종이 root에서 Shift+Tab이 밖으로 나감(#437). 마당 409 뒤 다시 받기 실패 테스트 없음(409에서 `season.closed`가 바로 서므로 위험 낮음). C-426d(designer 시안 4-13).

## CI 실패 고침과 QA 4차 (12-16): 통과

- CI 실패 둘: ① 생성 API 타입 stale(17afbd5 `api.py` docstring) ② WebKit `ui/sheet-in-dialog-focus` 7개 — 83cc080이 PaperWriter dialog에 넣은 `tabindex="-1"` 때문에 WebKit이 버튼 누름 때 포커스를 루트로 보내 시트 닫은 뒤 "남기기"로 못 돌아옴. 로컬 확인이 Chromium뿐이라 놓쳤다.
- 고침(frontend-dev, 279af0b): `npm run api:types`, tabindex 지움. QA 4차 통과: web lint·check·vitest 816, WebKit CI 목록 135, Chromium closed-season·diary·ui 265. tabindex 되살리기 뮤테이션 잡힘.
- WebKit closed-season·diary 전체 35개 실패는 이 PR 회귀 아님(Playwright WebKit Backspace 뒤로 가기 25, macOS Tab 버튼 건너뛰기 10). 후속 #439.
