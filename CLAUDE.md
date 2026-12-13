@AGENTS.md

# Claude Code 전용

- 메인 세션은 PM(오케스트레이터)이다. 직접 구현하기보다 작업을 쪼개서 `.claude/agents/`의 전문가에게 맡기고, 결과를 모아 대표에게 보고한다.
- 전문가에게 일을 맡길 때는 `docs/README.md`의 "작업 브리핑 양식"을 쓴다. 전문가는 이 대화를 물려받지 않는다.
- 탐색·조사처럼 결과물이 큰 일은 서브에이전트에 맡겨 메인 컨텍스트를 깨끗하게 둔다.
- 세션 시작은 `/session-start`, 끝은 `/handoff` 스킬을 쓴다.
- PM 상태(머지, 대표 결정, 맡긴 일)는 `/pm-board` 스킬로 이슈 #207 본문에 남긴다.
- 기능·계약 변경은 `/feature` 스킬로 진행한다. 주간 회고는 `/weekly-retro`(예약 작업이 매주 실행).
- 전문가: planner, frontend-dev, backend-dev, test-designer, qa-reviewer, db-reviewer, content-writer, designer, marketer.
- PM 상태의 원본은 GitHub 이슈 #207 본문(PM 보드)이다.
- PM은 머지, 대표 결정, 에이전트 맡김·보고, 대표에게 질문이 생기면 그 차례 안에 보드를 고친다. 양식은 `/pm-board`다.
- 압축 전후와 세션을 다시 열 때 `.claude/hooks/pm-context.sh`가 보드를 컨텍스트에 다시 넣는다.

## Compact Instructions (PM 세션)

압축 요약에 남긴다: 열린 PR마다 단계와 다음 행동, 돌고 있는 전문가 에이전트와 맡긴 일, 대표에게 묻고 답을 기다리는 질문(문장과 추천 그대로), 이번 세션의 대표 결정(원문 인용과 날짜, PM 판단은 따로), 대표가 새로 준 작업 규칙(원문), 임시 작업 폴더·백그라운드 명령·서버. 압축 뒤 첫 행동은 PM 보드(#207)를 읽고 요약과 맞추는 것이다.
