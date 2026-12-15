# #320 시즌 탭 빈 상태 말풍선 대조 (designer)

## 한 일
- 시안 14-2·14-2s를 `design-check`로 찍고(fir·night 0건), main f5050b6 실제 화면을 운영 빌드 + 가짜 API(page.route)로 390·360·1280에서 찍어 대조했다. 스크린샷은 레포 밖(`/tmp/shots320`, `/tmp/real320-*.png`).
- `design/current/flow-14-season-tab.md`에 "구현 기준: 빈 상태 말풍선"을 더했다.
- QA 1차 반려(세로 위치 clamp, 겹침 문장, 정함 5 표현)를 구현 기준 절에서 고쳤다.

## 결정과 이유
- 위치는 이미 시안과 같다(트리 중간 높이). QA(#261)가 본 "트리 가운데에 겹침"은 정함 5(트리 중간 높이)대로다. 정함 2의 "트리 위"는 정함 5가 대체했다. 기준은 정함 5와 시안 14-2다.
- 다른 점은 꼬리 없음, 세로 중심 둘이다(세로는 장면 top clamp 때문에 `top: 50%`가 아니라 `cssY(g, CENTER_Y)`로 고친다). 위치 수치는 구현 기준 절.

## 남은 일
- frontend-dev: `SeasonTab.svelte` 74줄·295줄 고치기(구현 기준 절). 

## 막힌 것
- 개발 서버(MSW)는 `/seasons` 직접 열기가 404여서 빌드 + preview로 찍었다. 모의 API에 빈 시즌 목록 상태가 없다(모의는 늘 시즌이 있다). 제안: 모의에 "시즌 없음" 전환.

## 다음 시작점
- `web/src/lib/features/season/SeasonTab.svelte`

## 구현 (frontend-dev)
- `SeasonTab.svelte`: 말풍선 `top`을 `cssY(g, CENTER_Y)`로, `.bubble::before` 꼬리(14x14, top -9px, left calc(50% - 7px), 왼쪽·위 2px --line, 45도) 추가. `scene/layout/index.ts`가 `CENTER_Y`를 내보낸다.
- 겹침: 390·360·1280 모두 별 빛·선물과 겹치지 않는다(8px 이상 띄움). 360은 글이 두 줄.
- 스크린샷(레포 밖): `/tmp/shots320b/season-empty-{390,360,1280}.png`.
- 검사: lint·check·vitest 794 통과, flow-14 인수 테스트 chromium-390 49 통과.
