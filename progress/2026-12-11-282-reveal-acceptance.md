# 2026-12-11 — 공개일 연출·16명 이상 마당 인수 테스트 (#282)

- **한 일**: `web/tests/acceptance/flow-03-reveal/`에 e2e 세 파일(`reveal-run` 13, `reveal-once` 17, `crowd` 10 — 프로젝트마다)과 `helpers.ts`·`README.md`. CI 목록(`.github/workflows/ci.yml`, `web/tests/rules/ci-steps.test.ts`)에 세 파일을 더했다.
- **결정**: 가짜 API는 흐름 03 ①의 `fake-api.ts`를 고치지 않고 쓴다(새 모의 상태 없음). 연출 시간은 Playwright 가짜 시계를 멈추고 밀어 본다. 그래서 구현은 단계 시간과 5초를 페이지 시계(setTimeout·rAF·performance.now)로 세야 한다(README "테스트 방식").
- **남은 일**: frontend-dev 구현(이 테스트를 고치지 않고 통과), qa-reviewer 검수. README "모호한 점" 네 개를 planner·designer가 답한다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/tests/acceptance/flow-03-reveal/README.md`.
