# 2026-12-22 — 방문 분석 Cloudflare Web Analytics (#671 2번)

- **한 일**: 수동 스니펫 방식으로 웹에 CWA 비콘을 넣었다. `web/src/lib/platform/analytics.ts`(`shouldLoadBeacon`, `beaconAttrs`, `startAnalytics`)와 `hooks.client.ts` 호출. `VITE_CWA_TOKEN`이 있고 `/i/` 밖(앞 화면도 `/i/` 아님)일 때만 싣고 `spa: false`. CSP에 `script-src` 비콘 파일 한 개, `connect-src` `https://cloudflareinsights.com` 하나. 시험: `analytics.test.ts`, `csp-config.test.ts`, `build-output.test.ts` 고침. 문서: 새 `docs/ops/analytics.md`(대표 할 일·확인·처리방침 사실), `deploy.md` 11-1 한 줄, `frontend.md` platform 줄, `web-client-auth.md` 6절·`web-client-rules.md` 측정 요청 줄의 12-05 D-6 예외.
- **결정**: (가) 자동 주입 + 규칙은 Free 플랜 규칙 0개라 불가이고 SPA 이동에도 걸리지 않는다. (나) + `spa: false` + `/i/` 미적재. 근거와 가정은 `docs/ops/analytics.md` "방식".
- **남은 일**: 대표가 대시보드·빌드 변수 작업(analytics.md). 켠 뒤 확인 3번(`location`에 `/i/` 없음, CORS 여부). 처리방침 한 줄(PM). 12-05 D-6 ADR `docs/decisions/0009-...md`·`requirements/measurement-and-errors.md`·AGENTS.md 문구는 PM이 정리.
- **막힌 것**: 없음. 가정은 첫 배포 때 확인: `Referrer-Policy: same-origin`에서 비콘 CORS.
- **다음 시작점**: `docs/ops/analytics.md` "켠 뒤 확인".

## QA 1차 반려 (2026-12-22)

- **새는 길**: 처음 노트의 "`spa: false`면 처음 주소만 남는다"는 틀렸다. 비콘의 탭 숨김(`visibilitychange`) 보고와 load 보고는 그 순간의 `location.pathname`을 보낸다. `/`에서 비콘을 싣고 `/i/CODE`로 클라이언트 이동해 탭을 숨기면 코드가 나간다.
- **고침**: `guardInviteNavigation`(`analytics.ts`)을 루트 레이아웃 `beforeNavigate`에 건다. 비콘을 실은 즉시부터 `/i/`(대소문자 무시) 이동을 취소하고 `location.assign`한다. `features/auth/index.ts`가 내보낸다(routes는 platform을 모른다). `skip` 계산을 `resolveToken`으로 뺐다(Capacitor·DEV·모의·데모 각각 단위 시험). 데모 빌드는 시험용 전역 `__cwaToken`만 쓴다.
- **시험**: `tests/acceptance/analytics/invite-leak.e2e.ts`. 훅을 빼면 실패하는 것을 확인했다(`location":"/i/ABCD-EFGH"`가 나감). CI `pw-list` 가드와 `ci-steps.test.ts`에 파일을 더했다.
- **문서**: analytics.md "방식" 3–8, web-client-auth.md 6절을 실제 동작으로. funnel.md B절 시즌 하나에 공개일 뒤 조건 한 줄.

## PM 문서 정리 (2026-12-22)

- ADR `docs/decisions/0009-web-client-spa-capacitor.md`: 끝에 "12-22 개정 (#671)" 절을 더했다. 12-05 본문은 그대로 둔다.
- `web-client-rules.md`: 1-2 "측정 요청" 줄의 CSP 문장을 예외와 함께 읽히게 고쳤다. 5절 D-6에 12-22 개정과 보호 규칙 ③ 예외를 적었다.
- `web-client.md` 4절 D-6 줄에 12-22 개정을 적었다.
- `web-client-auth.md`: 2-5 이유와 4번(제3자 스크립트)에 비콘 예외를 적었다. 6절 "감수할 것"을 고쳤다(Cloudflare 대시보드는 방문 분석만 본다).
- `requirements/measurement-and-errors.md`: 0절 표에 예외 줄, 6절 처리방침 표의 위탁 줄에 Cloudflare Web Analytics를 더했다.
- `AGENTS.md` 레포 구조 web 줄 끝에 방문 분석 한 마디를 더했다.
- 처리방침 초안 `docs/legal/privacy-policy.md`: 한눈에 보기, 8절 위탁 표, 9절 국외 이전 표, 10절 쿠키 문장에 Cloudflare Web Analytics를 더했다. 사실 확인 표 〔82〕, 대표 확인 21(보관 기간·처리 나라 문구·근거 조항·약관 동의)을 새로 두었다.
