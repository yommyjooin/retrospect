# 2026-12-10 — 주인 모의 공개일 질문 null, invalid_title 거절 문구 (#191)

- **한 일**: test-designer 인수 테스트(1b41262: `flow-04/manage.e2e.ts` 끝 5개, `flow-04/mock-reveal-question.test.ts` 3개, 가짜 API 공개 전 `after_reveal` `text: null`). frontend-dev 구현(88db9ee 모의 `inviteOf`, 316fe60 `ManageSeason` 이름 거절 문구). 구현 보고: lint·check·test 517·build, test:acceptance 228, e2e Chromium 360·390 전부 통과.
- **결정**: 공백만 적은 이름 = 빈 이름(3단계와 같게, PM). `invalid_title` 문구 "시즌 이름은 40자까지 적을 수 있어요."는 추천 문구(content-writer 확인). 그 밖 거절은 기존 `refused` 문구.
- **남은 일**: qa-reviewer 검수(사용량 한도로 끝까지 못 감), 통과하면 PR. #194는 이 브랜치 위에서 시작(같은 파일).
- **막힌 것**: 사용량 한도(12-13 02:00 UTC 풀림).
- **다음 시작점**: `git log origin/main..fix/191-mock-invalid-title`, `/tmp/w/qa191-*.txt`가 남아 있으면 확인, 없으면 qa-reviewer를 새로.
