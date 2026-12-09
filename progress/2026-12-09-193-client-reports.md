# 2026-12-10 — 클라이언트 보고 전송 (#193)

- **한 일**: test-designer 인수 테스트 `web/tests/acceptance/client-reports/` 35개(a09e8c4·f62fdeb). frontend-dev 구현 f7402de·1515a10(`lib/api/report.ts`, `hooks.client.ts`, `result.ts` 5xx·끊김, 루트 `afterNavigate` → `features/auth/screen-view.ts`, `web-vitals` 6.2.3, 모의 `mocks/reports.ts`, 빌드 sendBeacon 없음 검사). PM CI 목록 be1b05c. 구현 보고: 단위 539, acceptance 228, e2e 전부 통과, CSP `connect-src` 그대로.
- **결정**: 계약이 기준(시각 키 없음, 스택 4096자). 모르는 경로 `"unknown"`. 떠날 때(`visibilitychange` hidden·`pagehide`) keepalive fetch, `credentials:'omit'`, `sendBeacon` 없음. 한 번 떠날 때 60000바이트까지. routes가 `lib/api` 값을 못 불러 화면 보기 연결을 `features/auth`에 둠(자리는 QA 판단 대기).
- **남은 일**: qa-reviewer 검수(한도로 중단됐을 수 있음), 통과하면 PR. `frontend.md` "핸들러는 기능별 파일" 문장에 `reports.ts` 빠짐.
- **막힌 것**: 사용량 한도(12-13 02:00 UTC 풀림).
- **다음 시작점**: `/tmp/w/qa193-*.txt` 확인, 없으면 qa-reviewer를 새로.

## 12-10 QA (main 합친 뒤 cdaeb1f)

- **판정: 통과**(qa-reviewer). lint·check 0/0·vitest 573·build·acceptance 228. e2e Chromium 360·390 shard 4개: 870 통과, 4 실패 — `login-errors:269`는 다시 6/6 통과(부하), `ui/sheet.e2e.ts:65·71` 빠르게 튕기기는 origin/main에서도 이 기기에서 12번 중 9번 실패(기존 타이밍 문제, 이번 변경 무관). 뮤테이션 12개 잡힘, 4개 살아남음(모두 명세상 중요하지 않음).
- 권고(반려 아님): `features/auth/screen-view.ts` 머리 주석 "로그인 상태를 아는 auth가 다리"는 사실과 다름(나중에 측정용 폴더나 주석 고치기). `source: 'handle_error'` e2e 없음. `features.json` `client-reports`는 배포 뒤 로그 버킷 확인까지 `passes: false`.
- PM: `frontend.md` 모의 핸들러 목록에 `reports.ts`(2b91216).
- **다음 시작점**: PR 머지 승인 대기. 머지 전 origin/main 합치기.
