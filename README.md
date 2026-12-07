# Retrospect

1년 내내, 내 가치관과 삶이 정한 타이밍에 멈춰서 돌아보는 회고 커뮤니티와 앱.

- 무엇을 왜 만드는가: [`docs/product/vision.md`](docs/product/vision.md)
- 지금 만드는 범위: [`docs/product/mvp.md`](docs/product/mvp.md)
- 시스템 구조: [`docs/architecture/overview.md`](docs/architecture/overview.md)
- 진행 상황: [`progress/`](progress/) (2026-12-07 이전은 [`progress.md`](progress.md))

## 에이전트와 함께 일하는 방식

이 레포는 여러 AI 에이전트가 역할을 나눠 일하도록 구성되어 있다.

- 공통 규칙: [`AGENTS.md`](AGENTS.md) (Claude Code는 [`CLAUDE.md`](CLAUDE.md)가 이를 가져온다)
- 전문가 정의: `.claude/agents/` — frontend-dev, backend-dev, test-designer, qa-reviewer, content-writer, designer, marketer
- 스킬: `.claude/skills/` — session-start, handoff, feature(기능 파이프라인), weekly-retro(주간 회고)
- 문서 규칙: [`docs/README.md`](docs/README.md)
