# 2026-12-10 — 전문가 에이전트 모델 지정 (PM)

- **한 일**:
  - `.claude/agents/*.md` 9개에 `model`을 넣었다. 판단·검수(planner, qa-reviewer, db-reviewer)는 opus, 만들기는 sonnet이다.
  - 탐색용 `Explore`를 haiku로 덮어썼다.
  - AGENTS.md에 모델 규칙 한 줄을 더했다.
- **결정과 이유**:
  - 그동안 `model`을 비워 둬서, 모든 전문가가 세션 모델(Opus)로 돌았다(Claude Code 문서: model이 없으면 부모 모델을 쓴다).
  - 내장 Explore는 Opus로 돈다. 그래서 같은 이름의 프로젝트 에이전트를 haiku로 두어 덮어썼다.
  - 값은 Opus 5.5가 입력 $4·출력 $20, Sonnet 5.5가 $2·$10, Haiku 5.5가 $0.10·$0.50(100만 토큰당)이다.
- **남은 일**: 일주일 써 보고 sonnet으로 내린 역할의 반려율(QA 반려, 다시 하기)을 주간 회고에서 본다. 반려가 늘면 그 역할만 opus로 올린다.
- **다음 시작점**: `.claude/agents/`.
