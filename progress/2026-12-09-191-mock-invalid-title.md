# 2026-12-10 — 주인 모의 공개일 질문 null, invalid_title 거절 문구 (#191)

- **한 일**: test-designer 인수 테스트(1b41262: `flow-04/manage.e2e.ts` 끝 5개, `flow-04/mock-reveal-question.test.ts` 3개, 가짜 API 공개 전 `after_reveal` `text: null`). frontend-dev 구현(88db9ee 모의 `inviteOf`, 316fe60 `ManageSeason` 이름 거절 문구). 구현 보고: lint·check·test 517·build, test:acceptance 228, e2e Chromium 360·390 전부 통과.
- **결정**: 공백만 적은 이름 = 빈 이름(3단계와 같게, PM). `invalid_title` 문구 "시즌 이름은 40자까지 적을 수 있어요."는 추천 문구(content-writer 확인). 그 밖 거절은 기존 `refused` 문구.
- **남은 일**: qa-reviewer 검수(사용량 한도로 끝까지 못 감), 통과하면 PR. #194는 이 브랜치 위에서 시작(같은 파일).
- **막힌 것**: 사용량 한도(12-13 02:00 UTC 풀림).
- **다음 시작점**: `git log origin/main..fix/191-mock-invalid-title`, `/tmp/w/qa191-*.txt`가 남아 있으면 확인, 없으면 qa-reviewer를 새로.

## 12-10 QA (main 합친 뒤 e6c44d0)

- **판정: 통과**(qa-reviewer). lint·check 0/0·vitest 551·build·acceptance 228. 뮤테이션 2개 모두 잡힘(① 모의 공개 전 문장 → `mock-reveal-question.test.ts` 2개, ② `invalid_title`에 빈 이름 문구 → `manage.e2e.ts` 2개).
- e2e Chromium 360·390: 814 중 811 통과. 실패 3개는 `ui/sheet.e2e.ts:65·71` 빠르게 튕기기 — 이 브랜치에서 그 코드·테스트는 main과 같고, #193 QA가 origin/main에서도 이 기기에서 12번 중 9번 실패를 확인(부하 타이밍, 이번 변경 무관).
- 권고: `design/current/flow-04-season.md` 문구 표에 `invalid_title` 줄(designer). 공백만 이름 인수 테스트는 #194 `manage-fields.e2e.ts`가 더함.
- **다음 시작점**: PR 머지 승인 대기. #194(`feat/194-manage-contract`)가 이 브랜치 위에 있다.
