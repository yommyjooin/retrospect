# 2026-12-11 — 공개일 연출·16명 이상 시안 보충 (#282 1단계)

- **한 일**: 시안이 구현·인수 테스트에 충분한지 점검했다. 부족해서 `docs/design/reveal-spec.md`를 새로 썼다(단계별 시간, 5초 무반응, 건너뛰기 위치, 움직임 줄이기 모양, 16명 이상 자리 계산, 상태표, 접근성, 12/25 최소안). `design/current/flow-03-reveal.md`에 링크 한 줄, `references.md`에 web.dev 한 항목을 더했다.
- **결정**: HTML 시안은 고치지 않았다(값은 이미 코드에 있고 글이 없었다). 그래서 design-check는 돌리지 않았다. 앱 전환 때 5초는 화면이 보일 때만 센다(designer 판단). 16–30명 mid는 배율 5·6에서 30명까지 들어간다(시안 문서의 "배율 5에서 모자람"은 앞 판 값).
- **남은 일**: planner가 flows 06에 제안 3건 반영(아래 PR 본문). 대표가 최소안 단계(reveal-spec 9절)를 고른다. test-designer 인수 테스트, frontend-dev 구현.
- **막힌 것**: 없음.
- **다음 시작점**: `docs/design/reveal-spec.md` 1·2·5·6절.
