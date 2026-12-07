# 2026-12-07 — auto-merge는 대표가 켠다 (PM)

- **한 일**: feature 스킬 5단계와 workflow.md(리뷰 순서, 머지 충돌 줄이기)를 고쳤다. 에이전트는 auto-merge를 켜지 않고, 대표가 PR 화면에서 "Enable auto-merge"를 누르는 것이 머지 승인이다.
- **결정**: #162가 "세션이 CI 통과 뒤 auto-merge를 켠다"를 넣어서 AGENTS.md "main 머지는 대표 승인"과 어긋났다. 대표가 A안(승인 유지, 클릭 한 번으로 CI 뒤 저절로 머지)을 골랐다(12-07).
- **남은 일**: 대표: Settings → General "Allow auto-merge", Settings → Branches에서 main 필수 검사 확인(없으면 auto-merge가 CI를 기다리지 않는다).
- **막힌 것**: 없음.
- **다음 시작점**: `.claude/skills/feature/SKILL.md` 5절.
