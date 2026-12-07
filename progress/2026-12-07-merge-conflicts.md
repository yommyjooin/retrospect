# 2026-12-07 — 머지 충돌 줄이기: 핸드오프를 PR마다 새 파일로 (PM)

- **한 일**: `progress/` 폴더와 양식(`progress/README.md`)을 만들고, `progress.md`를 보관용으로 돌렸다. AGENTS.md, docs/README.md(규칙 9·10), workflow.md "머지 충돌 줄이기", tasks.md, PR·이슈 템플릿, README, 스킬(handoff, session-start, feature, weekly-retro), 에이전트(qa-reviewer, planner)를 새 규칙에 맞췄다. 웹 모의 API 나누기와 frontend.md 모의 상태 목록은 frontend-dev가 따로 PR(chore/web-mocks-split).
- **결정**: 12-06~07 충돌이 모두 "여러 PR이 같은 줄에 보태는" 곳(progress.md 맨 위, frontend.md 모의 API 문단, handlers.ts 머리 주석, server-foundation.md 내보내기 줄, flows ❓·C 다음 번호)에서 났다. 새 파일, 한 줄에 하나, 이슈 번호 붙인 번호로 같은 줄을 고치지 않게 한다. CI 통과 뒤 auto-merge로 PR이 오래 열려 있지 않게 한다.
- **남은 일**: `docs/architecture/server-foundation.md` 내보내기 목록을 한 줄에 하나로(#141 머지 뒤, backend-dev). flows.md "읽는 법"에 새 번호 규칙 한 줄(planner). 저장소 설정 "Allow auto-merge"(대표).
- **막힌 것**: 없음.
- **다음 시작점**: `progress/README.md`.
