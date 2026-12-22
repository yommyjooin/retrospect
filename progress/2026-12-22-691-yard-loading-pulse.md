# 2026-12-22 — 마당 불러오기 점·트리 반짝 쉼·트리 초점 모양 (#691 조각 C)

- **한 일**:
  - 불러오기 점 `web/src/lib/ui/PixelDots.svelte`: 점 `i` 셋, CSS 애니메이션(`dot-hop`, 4px씩 `step-end`), 토큰 `--dot-*`을 `tokens.css`·`design/current/a4-base.css`에 같이 넣음. 움직임 줄이기는 전역 `animation: none !important`를 이기는 `!important`로 `dot-lit`(100% ↔ 50%, 점마다 음수 지연으로 .7s씩 차례).
  - `Loading.svelte`: 글이 있을 때 점 + `role="status"` 글(글 없으면 점 없음). 흰 종이 불러오는 줄 5곳(`AzitRoom`·`MyAzit`·`SeasonView`·`DiaryList`·`SeasonPage`)에 `PixelDots small`(6px, `currentColor`).
  - 트리 가장자리 선: `scene/draw/ring.ts`(트리 모양 둘레 2px, 초점은 남색 받침 2px 더함), `Scene.svelte`에 선 캔버스·반짝 쉼(`pulse` prop, 페이지 타이머 40ms + `performance.now`, 5초)·키보드 초점 선(`:focus-visible`일 때만). 트리 `outline`은 `forced-colors`에서만.
  - `Yard`·`RevealedYard`에 `pulse` prop, `routes/i/[code]/+page.svelte`가 `mine.size === 0`(나만 보는 답 포함)을 넘김.
  - 단위 테스트 `scene/draw/ring.test.ts`(선은 트리 칸 밖, 4×4 덩어리 없음, 받침). 문서: frontend.md, web-client-scene.md 4-2, web-client-rules.md 1-3.
- **결정**:
  - 반짝 쉼 시계는 CSS가 아니라 JS 타이머(인수 테스트 가정). 깜빡임은 선 캔버스 `opacity`만 바꿔 다시 그리지 않는다.
  - `pulse`는 장면이 처음 보일 때 켜져 있어야 시작한다(둘러보기가 뜬 진입·답 있는 사람은 이 장면에서 안 함). 켜진 뒤 꺼지면 멈추고 다시 안 한다.
  - 선 굵기는 안1(2px). 시안의 안2(6px)가 아니라 인수 테스트·system.md 7-1이 정한 2px.
- **e2e (12-22, HEAD a4da5aae, origin/main 이미 최신)**: yard-loading 28개 chromium-390 통과, webkit-390 27 통과·1 skip, chromium-360 28 통과. 영향받는 기존 폴더 chromium-390: flow-01·02·03·03-flip·diary·azit-tab·tour-buttons·scene 등 1221 통과, yard-tour·season-view·azit-*·flow-01b/c·seats-center·history-entries·closed-season·my-answer·hanmadi·center-column 1431 통과, 실패 0. 구현 수정 없음.
- **남은 일**: 없음.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/scene/Scene.svelte`(반짝 쉼), `web/src/lib/ui/PixelDots.svelte`. e2e 실패가 나면 선 색 거리(GOLD_TOL 40)와 반짝 켜짐 구간(`pulseOpacity`)부터 본다.

## QA (12-22, qa-reviewer, HEAD 07dd4a77)

- 판정: 통과.
- 실행: `npm run lint` 0, `npm run check` 0 오류·0 경고, `npx vitest run` 1214 통과. e2e yard-loading chromium-390·webkit-390·chromium-360 83 통과·1 skip(WebKit forced-colors). 기존 폴더 23개(flow-01·01b·01c·02·03·03-flip·03-reveal, diary, azit-tab·visit·layout, scene, tour-buttons, yard-tour, season-view, seats-center, reveal-participants, center-column, ui, visible, closed-season, my-answer, hanmadi) chromium-390 2231 통과·15 skip·실패 0.
- 인수 테스트: `git diff f6c7b6bb -- web/tests/acceptance/` 빈 출력. 구현 커밋은 인수 테스트를 바꾸지 않았다. 구현에 테스트 환경 분기 없음.
- 수동 뮤테이션 7개(버린 사본): 5초→7.5초, 답 있는 사람에게도 pulse, 초점에서 `:focus-visible` 확인 뺌, blur에서 초점 선 안 지움, 움직임 줄이기 점의 `!important` 뺌은 모두 잡힘. `Yard`의 `picked === undefined` 뺌은 살아남음: 사람 누름은 `press()`가 먼저 멈추므로 같은 동작이다.
- 타이머: 40ms interval과 5초 timeout은 `stopPulse`와 장면 정리(`$effect` 정리)에서 모두 지운다. 5초 뒤 타이머가 남지 않는다. 상태를 짐작으로 푸는 타이머는 없다.
- 권고(반려 아님, 후속 이슈 후보):
  1. 선 캔버스가 선이 없을 때도 장면 전체 기기 픽셀 크기로 잡힌다(390×844 @3x에 약 12MB). 공개일 연출 `RevealStage`의 passive 장면 둘에도 생긴다. `passive`이거나 `ringMode === null`이면 그리지 않거나 크기를 0으로 두기.
  2. `Loading`의 `role="status"`는 글과 같이 DOM에 들어가고 바깥 `main`이 `aria-busy="true"`다. 화면 읽기가 읽지 않을 수 있다. 빈 status를 먼저 두고 글을 나중에 채우는 쪽이 낫다. 명세(loading.md)가 `aria-busy` 유지를 정해 designer와 같이 볼 일.
  3. 탭이 가려진 채 마당이 열리면 반짝 쉼이 보이지 않고 끝난다(visibilitychange 미처리). 명세 밖.
  4. `PixelDots.svelte` 주석의 "web-client-ui.md 5절의 예외"는 그 문서에 적혀 있지 않다. web-client-ui.md 5절 움직임 줄이기 줄에 예외 한 줄 보태기.
  5. 마우스로 초점을 받은 트리에서 키보드를 쓰면 `:focus-visible`로 바뀌어도 focus 이벤트가 다시 오지 않는다. 그러면 outline도 선도 없다. 드문 경우다.
