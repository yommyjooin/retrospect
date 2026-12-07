# 2026-12-07 — Actions 사용량 줄이기 (#163)

- **한 일**: `ci.yml` — 초안 PR에서는 모든 job 건너뜀(`ready_for_review`에 돈다). "server 검사" job을 없애고 정적 검사(ruff, format, mypy, import-linter)는 집계 job `server (lint, type, test)`로, 명령줄 마이그레이션 왕복은 "server 테스트 (직렬)"로. 규칙: `AGENTS.md` 한 줄, `docs/engineering/workflow.md` "Actions 사용량 아끼기"·PR 리뷰 순서, `/feature` 스킬 마무리 단계(초안 → QA → ready → CI → auto-merge), `/weekly-retro`는 ready 뒤 CI 결과만 센다.
- **결정**: 12월 첫 주 과금 약 4,140분(job별 1분 올림 합)으로 포함 분량 초과 → 대표가 예산을 올림. 비용의 대부분은 횟수(작업 중 push마다 약 35분)라 초안 건너뛰기와 push 규칙이 핵심이다. job 합치기는 한 번에 약 1분. 대가: lint 실패를 샤드가 끝난 뒤(약 5분 뒤)에 본다 — 로컬 pre-commit으로 먼저 잡는다. 충돌이 있는 PR은 GitHub이 CI를 아예 돌리지 않는다(검수에서 확인).
- **남은 일**: 이 PR(#164)을 ready로 바꿔 모든 job이 도는지 확인.
- **막힌 것**: 없음.
- **다음 시작점**: 다음 작업부터 PR은 초안으로 연다(`workflow.md` "Actions 사용량 아끼기").
