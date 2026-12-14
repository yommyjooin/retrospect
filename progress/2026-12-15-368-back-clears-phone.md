# 2026-12-15 — ← 뒤 번호 칸 비우기, Q4-290b B (#368)

- **한 일**:
  - 흐름 `docs/design/flows/04-login.md` 머리 ← 표와 Q4-290a·b·c를 정함으로 고쳤다(planner, fec33ae).
  - 인수 테스트 flow-01 login-errors·login-503 5개를 "번호 칸이 비고 포커스는 번호 칸"으로 바꿨다(test-designer, 6d57618).
  - 구현: `LoginSheet.svelte` `backToPhone`이 번호와 번호 오류를 비운다(frontend-dev, 30743ff). 받은 기록(같은 번호로 3분 안에 다시 받으면 요청이 없음)은 그대로다.
- **결정**: 대표 12-15 원문 "Q4-290a a / b 비운다 / c a". a·c는 #363에 이미 구현되어 있다.
- **남은 일**: QA, PR.
- **막힌 것**: 없음. 앞 작업 폴더(retrospect--feature-290-3-00)가 세션 중에 지워져서 `.claude/worktrees/feat-368`을 다시 만들었다. push한 커밋이라 잃은 것은 없다.
- **다음 시작점**: PR 본문. 바뀐 파일은 `web/src/lib/features/auth/LoginSheet.svelte`다.

## QA (2026-12-15, qa-reviewer 새 컨텍스트): 통과

- lint 0, check 0 오류 0 경고, vitest 778 통과, 인수 테스트(login-errors·login-503, chromium-390) 84개 통과.
- 반증: ← 뒤 번호 칸이 비고 포커스가 번호 칸에 간다. 받은 기록은 지우지 않는다(`forgetSent`는 한 곳에서만 부른다). 받기 429 대기(`phoneWait`)는 흐름대로 남는다. 구현 커밋은 인수 테스트를 바꾸지 않았다.
- 뮤테이션 2개("번호 비우기 빼기"는 5개 실패, "← 때 받은 기록 지우기"는 1개 실패)를 모두 테스트가 잡았다.
- 후속: ← 뒤 긴 429 번호 경로 인수 테스트 → #362에 더했다.
