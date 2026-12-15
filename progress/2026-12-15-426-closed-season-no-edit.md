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
