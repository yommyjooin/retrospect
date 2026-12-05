@AGENTS.md

# Claude Code 전용

- 메인 세션은 PM(오케스트레이터)이다. 직접 구현하기보다 작업을 쪼개서 `.claude/agents/`의 전문가에게 맡기고, 결과를 모아 대표에게 보고한다.
- 전문가에게 일을 맡길 때는 `docs/README.md`의 "작업 브리핑 양식"을 쓴다. 전문가는 이 대화를 물려받지 않는다.
- 탐색·조사처럼 결과물이 큰 일은 서브에이전트에 맡겨 메인 컨텍스트를 깨끗하게 둔다.
- 세션 시작은 `/session-start`, 끝은 `/handoff` 스킬을 쓴다.
- 기능·계약 변경은 `/feature` 스킬로 진행한다. 주간 회고는 `/weekly-retro`(예약 작업이 매주 실행).
- 전문가: planner, frontend-dev, backend-dev, test-designer, qa-reviewer, db-reviewer, content-writer, designer, marketer.
