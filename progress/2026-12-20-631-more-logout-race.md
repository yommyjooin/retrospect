# 2026-12-20 — 더보기 로그아웃 경쟁 고침 (#631, #630)

- **한 일**: `web/src/routes/more/+page.svelte`의 "세션이 끝나면 웹 첫 주소로" 효과가 로그아웃 중에는 이동하지 않게 했다. `MoreScreen`의 `loggingOut`을 `$bindable` 속성으로 열어 페이지가 읽는다. 로그아웃 뒤 이동은 `confirmLogout`(시트 기록 `history.back()` 뒤 `onloggedout`) 한 길만 쓴다.
- **원인**: `logout()` 안의 `markLoggedOut()`이 상태를 끄면 페이지 효과가 시트 기록 칸에 `goto('/', {replaceState})`를 넣는다. 이어서 `history.back()`이 그 칸을 되돌리면 주소는 `/more`인데 첫 화면이 그려진다. 둘의 앞뒤는 부하에 따라 바뀐다(CI 실패 기록: 기다린 주소 "/", 받은 주소 "/more"). CI 아티팩트에 trace는 없다(설정상 끔). 순서는 코드로 확인했고, 로컬에서 그 실패를 다시 만들지는 못했다.
- **가르기**: chromium-360 `--repeat-each=20` 두 커밋 모두 20/20 통과(61f58cc, c26fddf). 부하(`--workers=16 --repeat-each=100`)에서는 61f58cc 1회, c26fddf 2회 실패. 실패 자리는 CI와 달리 `expectMemoryShowsOnly`의 `clientNavigate` 클릭(`#go-583` 불안정·떨어짐)이다. #624가 실패를 눈에 띄게 늘렸다는 증거는 없다.
- **고친 뒤**: 그 시험 chromium-360·390 각 20/20, chromium-360 부하 100/100. more-logout + auth-late-check 폴더 chromium-390 113/113, chromium-360 113/113. `npm run check` 0 오류, eslint 0, vitest 93 파일 1108 통과.
- **결정**: 시험은 고치지 않았다. 앱 순서만 고쳤다.
- **남은 일**: 부하에서 보인 `clientNavigate` 클릭 불안정(`web/tests/acceptance/auth-late-check/helpers.ts:267`)은 시험 쪽 흔들림 후보다. 앱 원인인지 test-designer가 본다. 이 경쟁을 직접 겨누는 인수 시험(로그아웃 응답 직후 `/more` 주소가 남지 않음)은 없다.
- **막힌 것**: 없음.
- **다음 시작점**: PR 열고 qa-reviewer 검수. `web/src/routes/more/+page.svelte`.
