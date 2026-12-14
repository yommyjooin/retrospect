# 2026-12-15 — flow-01c 로그인 뒤 뒤로 가기 테스트 흔들림 (#318, #324 합침)

- **한 일**:
  - CI 실패 두 번(#306 CI, PR #308 run 48822182023 → 실제 로그는 run 48929519235, chromium-360)을 읽었다. 두 번 모두 #310(`1e1b764`, #261 시즌 탭으로 보내기) 머지 전이다. 그때 테스트는 goBack 전에 `expectSignedInCodeScreen`(경로 `/`, 코드 칸·"들어가기"·"새 시즌 만들기")을 기다렸다.
  - 원인: 옛 화면(`1e1b764^` `web/src/routes/+page.svelte:51-57`)은 인증번호 확인 뒤 `auth.status === 'in'`이 되면 닉네임 짓기 시트 **아래**에 로그인한 사람의 코드 화면을 그렸다. 그래서 옛 기다림 조건이 시트가 열린 채(저장 요청 중, `done()`의 `history.back()` 전) 통과했다. 테스트의 goBack이 화면의 `history.back()`과 겹쳐 `/`에 머물 수 있었다. 화면 버그가 아니라 테스트가 명세의 끝 상태(시트가 닫히고 다음 화면)를 기다리지 않은 문제다.
  - 확인: 옛 코드에 임시 탐침 테스트(커밋 안 함)를 돌려 기다림이 통과한 순간 대화 상자가 열려 있음을 봤다(`POST /me/profile` 지연 0ms에서 8번 중 2번, 100ms 7/8, 300ms 이상 8/8). 지금 코드·테스트에서는 같은 탐침이 0/24다. 지금 테스트는 `expectSeasonTab`(경로 `/seasons`)을 기다린다. `/seasons`는 `history.back()`의 popstate로 `closing`이 풀린 뒤 `goto('/seasons', { replaceState: true })`로만 간다(`web/src/routes/+page.svelte:91-98,118,157-170`). 그래서 goBack 때 기록은 이미 `[BROKEN, /seasons]`이다.
  - 재현 시도(지금 코드): 390 40회·4 workers 80/80, CPU 부하 + 12 workers로 flow-01c 전체 360·390 4회 888 passed. 마지막 확인: `-g browser_back_after` 360·390 20회 80/80.
- 이슈 완료 조건 명령(`login.e2e.ts` 전체, 390, 20회): 520 passed.
- **결정**: 인수 테스트는 바꾸지 않는다. #310이 기다림 조건을 명세 끝 상태(시즌 탭 경로)로 이미 바꿔 원인이 없어졌다. 기다림 시간을 늘리거나 확인을 더 넣을 근거가 없다.
- **남은 일**: 없음. 다시 흔들리면 실패한 run의 trace에서 goBack 직전 대화 상자 수와 `history.length`를 본다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/tests/acceptance/flow-01c/login.e2e.ts:166`
