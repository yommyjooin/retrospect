# 2026-12-22 — 방문 분석 Cloudflare Web Analytics (#671 2번)

- **한 일**: 수동 스니펫 방식으로 웹에 CWA 비콘을 넣었다. `web/src/lib/platform/analytics.ts`(`shouldLoadBeacon`, `beaconAttrs`, `startAnalytics`)와 `hooks.client.ts` 호출. `VITE_CWA_TOKEN`이 있고 `/i/` 밖(앞 화면도 `/i/` 아님)일 때만 싣고 `spa: false`. CSP에 `script-src` 비콘 파일 한 개, `connect-src` `https://cloudflareinsights.com` 하나. 시험: `analytics.test.ts`, `csp-config.test.ts`, `build-output.test.ts` 고침. 문서: 새 `docs/ops/analytics.md`(대표 할 일·확인·처리방침 사실), `deploy.md` 11-1 한 줄, `frontend.md` platform 줄, `web-client-auth.md` 6절·`web-client-rules.md` 측정 요청 줄의 12-05 D-6 예외.
- **결정**: (가) 자동 주입 + 규칙은 Free 플랜 규칙 0개라 불가이고 SPA 이동에도 걸리지 않는다. (나) + `spa: false` + `/i/` 미적재. 근거와 가정은 `docs/ops/analytics.md` "방식".
- **남은 일**: 대표가 대시보드·빌드 변수 작업(analytics.md). 켠 뒤 확인 3번(`location`에 `/i/` 없음, CORS 여부). 처리방침 한 줄(PM). 12-05 D-6 ADR `docs/decisions/0009-...md`·`requirements/measurement-and-errors.md`·AGENTS.md 문구는 PM이 정리.
- **막힌 것**: 없음. 가정 둘은 첫 배포 때 확인: `spa: false`의 마지막 보고 주소, `Referrer-Policy: same-origin`에서 비콘 CORS.
- **다음 시작점**: `docs/ops/analytics.md` "켠 뒤 확인".
