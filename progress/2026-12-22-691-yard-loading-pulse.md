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
