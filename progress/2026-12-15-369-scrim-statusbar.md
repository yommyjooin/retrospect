# 2026-12-15 — 시트 막이 상태 표시줄까지 덮기 (#369)

- **한 일**:
  - 시안(fdc7260, 07f79a2): `design/current/` 9개(flow-01-entry, flow-02-before, flow-03-reveal, flow-04-season, flow-12-account-delete, flow-12-nickname-change, otp-header-back-1214, proto-yard, type-ac-1205)에 `.phone>.status::after` 막을 넣었다. `.phone:has(.scrim.on)`(전환 없는 시안은 `:has(.scrim)`)일 때 같은 색 rgba(0,0,0,.45)로 켜진다. 막이 있는 나머지 시안은 상태 표시줄이 막 아래 일반 흐름이라 이미 덮인다. designer가 07f79a2 뒤 27개 시안 전체를 막 켬·끔 픽셀로 다시 재서 덮이지 않은 폰 0을 확인했다.
  - 규칙: `docs/design/system.md` 6절 시트 표 "가림막 범위" — 가림막은 상태 표시줄까지 덮는다.
  - design-check: 8개 fir·night 모두 콘솔·48px·13px·대비 0.
- **결정**:
  - 웹은 고치지 않는다. 대표(12-15): "실제로 핸드폰에서는 아직 테스트 안 해봤어. 고칠필요가 있다고 보면 가고 아니면 냅두고??" → PM 판단: 웹 막은 이미 `fixed; inset: 0` + `viewport-fit=cover`다. 브라우저 탭의 상태 표시줄은 브라우저가 정하고, iOS 26 Safari는 theme-color를 쓰지 않는다는 보고가 있다. theme-color 조작은 효과가 불확실한데 시트 전체에 복잡도(열린 시트 수, 끌어 닫기, 뒤로 가기)를 더한다. 실기기 확인 뒤 정한다(#372).
- **QA 1차 (반려)**: type-ac-1205 "6 · 질문 시트" 폰 2개가 막 켬에도 상태 표시줄이 밝게 남았다(켬 24.1 / 끔 24.1). 그런데 노트와 system.md는 "나머지는 이미 덮인다"고 적었다. 원인: designer의 첫 측정이 직계 자식(`:scope >`)만 봤다. 고침: 07f79a2(규칙 추가, system.md 목록 맞춤), 이 노트.
- **QA 2차 (통과)**: 27개 시안 전체 다시 잼, 막 켬에서 밝게 남은 폰 0. type-ac-1205 6번 켬 12.4 / 끔 24.1. 막 없는 폰 16개 비율 1.0(반증 2 없음). system.md·노트가 구현과 맞음. 범위: design/current 9개 + system.md + 노트, 추가만.
- **남은 일**: 대표 머지 승인. 실기기 확인(#372). docs/design/flows/에 규칙 한 줄이 필요하면 planner.
- **막힌 것**: 없음.
- **다음 시작점**: #372, `web/src/lib/ui/sheet/Sheet.svelte` 233줄.
