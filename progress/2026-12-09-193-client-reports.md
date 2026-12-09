# 2026-12-10 — 클라이언트 보고 전송 (#193)

- **한 일**: test-designer 인수 테스트 `web/tests/acceptance/client-reports/` 35개(a09e8c4·f62fdeb). frontend-dev 구현 f7402de·1515a10(`lib/api/report.ts`, `hooks.client.ts`, `result.ts` 5xx·끊김, 루트 `afterNavigate` → `features/auth/screen-view.ts`, `web-vitals` 6.2.3, 모의 `mocks/reports.ts`, 빌드 sendBeacon 없음 검사). PM CI 목록 be1b05c. 구현 보고: 단위 539, acceptance 228, e2e 전부 통과, CSP `connect-src` 그대로.
- **결정**: 계약이 기준(시각 키 없음, 스택 4096자). 모르는 경로 `"unknown"`. 떠날 때(`visibilitychange` hidden·`pagehide`) keepalive fetch, `credentials:'omit'`, `sendBeacon` 없음. 한 번 떠날 때 60000바이트까지. routes가 `lib/api` 값을 못 불러 화면 보기 연결을 `features/auth`에 둠(자리는 QA 판단 대기).
- **남은 일**: qa-reviewer 검수(한도로 중단됐을 수 있음), 통과하면 PR. `frontend.md` "핸들러는 기능별 파일" 문장에 `reports.ts` 빠짐.
- **막힌 것**: 사용량 한도(12-13 02:00 UTC 풀림).
- **다음 시작점**: `/tmp/w/qa193-*.txt` 확인, 없으면 qa-reviewer를 새로.
