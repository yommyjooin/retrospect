# 2026-12-15 — flow-01 entry.e2e 다시 들어오기 안내 reload 흔들림 (#393)

- **한 일**: `web/tests/acceptance/flow-01/entry.e2e.ts`에 `closeSheetWithEscape`를 두고, Esc로 시트를 닫은 바로 뒤에 `page.reload()`를 부르던 세 테스트(`entry_hint_appears_on_reentry_...`, `tapping_the_tree_while_entry_hint_is_up_...`, `returning_from_sheet_is_not_an_entry_...`)가 시트가 사라질 때까지 기다린 뒤 reload하게 했다. 기대값(보임 → 1.5초 뒤 보임 → 2.5초 안에 사라짐)은 그대로다.
- **원인**: 시트 닫기는 `history.back()`이다(`web/src/routes/i/[code]/+page.svelte:664`, `src/lib/ui/sheet/Sheet.svelte` 머리말). 뒤로 가기는 비동기라 Esc 직후의 reload와 겹칠 수 있다. 뒤로 가기가 reload가 시작된 뒤에 닿으면 reload가 끊긴다. 임시 검사(reload 직후 0–10ms에 `history.back()`)에서 30번 중 24번 `page.reload: net::ERR_ABORTED ... waiting for navigation until "load"`이 났다. CI의 시간 초과도 같은 겹침으로 본다(끊긴 reload를 Playwright가 load까지 기다린다). 화면 결함은 아니다. 사람은 닫기가 끝나기 전에 다시 불러오지 않고, 그래도 브라우저는 마지막 이동을 따른다.
- **결정**: 시간 초과를 늘리지 않고, 닫기가 끝난 것(시트가 사라짐 = popstate로 `page.state`가 바뀜)을 기다린다. 같은 파일의 `invite_bubble_is_shown_only_once_per_device`가 이미 쓰던 방법이다.
- **반복 결과**: 고치기 전 chromium-390 40번 모두 통과(이 맥에서는 겹침이 안 났다). 고친 뒤 세 테스트 × chromium-360·390 × 20번 = 120 통과. entry.e2e.ts 전체 chromium-390·webkit-390 36 통과.
- **남은 일**: PR에 `acceptance-change` 라벨(PM). 다른 흐름 테스트에도 "Esc/닫기 바로 뒤 reload·goto"가 있으면 같은 겹침이 날 수 있다(이번 범위 밖, 살피지 않았다).
- **막힌 것**: 없음.
- **다음 시작점**: `web/tests/acceptance/flow-01/entry.e2e.ts` `closeSheetWithEscape`.
