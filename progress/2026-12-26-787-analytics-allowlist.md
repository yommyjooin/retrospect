# 2026-12-26 — 방문 분석 비콘 허용 목록 (#787)

- **한 일**: 비콘을 로그인 전 `/`(로그인 화면이 보인 뒤)와 `/privacy`에서만 싣게 바꿨다. `web/src/lib/platform/analytics.ts`(허용 목록, 목록 밖에 있었던 문서·우리 출처 referrer 막기, `beforeNavigate`·`popstate`로 목록 밖 이동은 새 문서, 떠날 때 보고 막기), `web/src/routes/+page.svelte`(신호, 로그인 뒤 `replaceTo`), `+layout.svelte`(가드, 토스트 이어받기), `hooks.client.ts`. 문서 `docs/ops/analytics.md`, `web-client-rules.md` 1-2·D-6, `web-client-auth.md`, `web-client.md`, `frontend.md`, 0009 ADR, `measurement-and-errors.md`.
- **결정**: 공식 설정으로는 떠날 때 보고의 경로를 바꿀 수 없다(공식 FAQ: 탭이 hidden일 때 보냄). 그래서 비콘보다 먼저 건 window 캡처 `visibilitychange` 리스너로 목록 밖 주소의 보고를 막는다. 뒤로·앞으로는 `popstate`에서 `location.reload()`(`beforeNavigate`는 이동 중 popstate에 안 불린다). 타이머로 상태를 짐작하지 않는다. CSP는 넓히지 않았다.
- **남은 일**: `/privacy` 라우트(#120)가 오면 `/` ↔ `/privacy` 앱 안 이동 시험. 처리방침 8·9절은 건드리지 않았다(PM).
- **QA 반려 뒤(12-26)**: 새로고침·뒤로로 연 문서(`performance` 탐색 type이 `navigate`가 아님)는 비콘을 싣지 않는다. 로그인 토스트는 열 주소와 함께 맡기고 바로 다음 문서가 쓰든 안 쓰든 지운다. 탭 저장소 차단에도 던지지 않는다.
- **QA 재검수 뒤(12-26)**: 첫 방어를 탭 표시(`sessionStorage` `analytics:tab-left-list`)로 바꿨다. navigation type 조건과 문서 안 `closedSeen`은 없앴다(referrer 조건은 새 탭 `noopener` 때문에 남김). 토스트의 navigate 조건은 그대로다.
- **정리(12-26)**: popstate의 `script` 떼기는 `window.stop()`으로 충분해 두지 않는다(`reload`와 함께 둘만). 실제 비콘은 떼기만으로도 막힌다. 가짜 비콘은 `data-cf-beacon`을 읽지 않아 시험에서 효과가 없는 것처럼 보였다(QA가 실제 비콘으로 확인). 한 번 흔들린 시험(`the_mark_kept_in_the_tab...`)의 원인은 화면이 그려지기 전에 시험이 끼운 링크를 눌러 라우터가 받지 못한 것이었다(9b12acee에서 시험이 고침).
- **막힌 것**: 없음. 비콘의 떠날 때 보고는 document `visibilitychange` 하나로 확인됐다(QA).
- **다음 시작점**: 배포 뒤 `docs/ops/analytics.md` "켠 뒤 확인" 3번.
- **QA 세 번째(12-26, 2ccb77cf)**: 코드와 시험 통과. 실제 비콘으로 탭 표시가 꺼진 상태에서 12번 모두 새지 않음, `stop()`까지 빼면 chromium 6번 중 6번 샘. 문장 셋을 고쳤다. 세션 복원과 탭 복제는 실제 브라우저로 보지 못했다. 배포 뒤 `docs/ops/analytics.md` "켠 뒤 확인"을 한다.
