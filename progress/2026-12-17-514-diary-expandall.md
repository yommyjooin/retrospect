# 2026-12-17 — 다이어리 e2e expandAll 클릭 경합으로 180초 멈춤 (#514)

- **한 일**: `web/tests/acceptance/diary/helpers.ts` `expandAll`을 고쳤다(test-designer). click은 2초까지만 기다리고, 시간 초과면 닫힌 머리를 다시 센다. 클릭 뒤 닫힌 수가 줄기를 2초 기다린다. 30번 뒤에도 남으면 `expandAll: 30번 시도한 뒤에도 접힌 머리 N개가 남았다`로 실패한다(예전에는 조용히 return). 단언·생성기·`numRuns`·`setTimeout`은 그대로.
- **원인**: `count()`가 닫힌 머리를 본 뒤 `click()` 전에 그 머리가 펼쳐지거나 사라지면, 제한 없는 click이 맞는 요소 0개를 시험 제한 180초까지 기다렸다. 근거: 수정 전 부하 실행(`--repeat-each=6 --workers=10`, chromium-360·390) 12번 중 2번 재현, call log에 "waiting for locator"만 있음(`question-state.e2e.ts:847` goBack 뒤 expandAll). CI의 "page.goto … closed"는 fast-check 줄이기가 시간 초과로 잘린 뒤의 증상. 처음 PM 추정(numRuns 기본 100)은 틀렸다(이미 `numRuns: 6`).
- **확인**: 수정 뒤 같은 부하 실행 12/12 세 번(test-designer 두 번, QA 한 번), diary/ 전체 chromium-390 220 passed, eslint·check 0. qa-reviewer: 코드 통과, 이 노트 없음으로 반려 → 이 노트로 해소.
- **결정**: 같은 원인일 수 있는 #510 "e2e 속성 테스트 브라우저 닫힘"은 call log 모양을 대조한 뒤 함께 닫을지 PM이 정한다.
- **남은 일**: (1) goBack 직후 목록이 그려지기 전에 `expandAll`이 0을 세고 바로 끝날 수 있다. 앞에 "첫 머리가 보일 때까지" 기다리기(test-designer 후속, 지금은 다음 `enterSeason`이 실패로 드러냄). (2) 돌아온 뒤 머리가 손 밑에서 바뀌는 이유가 제품 쪽(`DiaryList.svelte`, `store.svelte.ts` `enterList`)에 있는지, 지운 혼자 시즌이 무리 밖에 보이는지 → #522(frontend-dev).
- **막힌 것**: 없음.
- **다음 시작점**: PR #521 CI. 머지 뒤 #510 대조, #522 분류.
