# 2026-12-19 — 늦은 세션 확인 후속 (#598 #599 #600)

- **한 일**: 계약 `web-client-auth.md` 2-2 7–11을 `state.svelte.ts`·`routes/+layout.svelte`·`login.ts`·`face.ts`·`nickname.ts`·`ProfileEdit.svelte`·`LoginSheet.svelte`에 구현했다.
  - 7(#600): `markLoggedIn`이 새 확인을 기다리는 시간은 20초까지(`SESSION_CHECK_TIMEOUT_MS`, 시계는 기다리기 시작할 때 한 번). 넘으면 알림 없이 끝난다. 늦게 끝난 확인이 `in`을 만들면 그때 `emitLogin`을 보낸다(`unannounced`).
  - 8(#599): 확인·다시 읽기의 401은 `markLoggedOut`을 부른다(세대가 올라 앞서 보낸 응답이 버려진다).
  - 9·10(#599): `authGeneration()`을 새로 내보냈다. 처음 짓기·닉네임 바꾸기·얼굴 바꾸기 결과에 `sentAt`을 싣고 `markProfile`·`markNickname`·`markIcon`이 다르면 무시한다.
  - 11(#598): `auth.tabLogouts`(다른 탭 logout 알림에만 오름)를 레이아웃이 보고 로그인이 필요한 화면이면 `/`로 replace.
- **결정과 이유**:
  - 9·10의 세대는 `identityGen`(로그아웃·로그인에서만 오름)이다. 계약 9가 "새 확인만 있었으면 정하지 않는다"고 해서 새 확인을 세지 않는다.
  - 11은 화면마다 고치지 않고 레이아웃 한 곳에서 한다. 트리거는 `watchSessionChanges`의 logout 경로뿐이라 이 탭 로그아웃의 "로그아웃했어요" 토스트는 그대로다.
  - 새 공개 이름: `authGeneration`(auth/index.ts), `auth.tabLogouts`. `markProfile`·`markIcon`·`markNickname`에 선택 인자 `sentAt`.
  - `login.test.ts`의 `saveProfile` 시험 한 줄에 `sentAt: 0`을 더했다(결과 모양이 바뀜).
- **QA 1차 반려(R1, 2026-12-20)**: `loadEditProfile`이 보내기 전 세대 없이 `markIcon`·`markNickname`을 불러, 로그아웃 뒤 다른 계정으로 로그인한 탭에 앞 계정 값이 들어갔다. 고침: `authGeneration()`을 세 mark(와 `markNicknameChangeable`)에 넘긴다. 새로 찾은 빨강 `checking_season_manage_…`: 관리 화면이 확인을 기다린 뒤 마당으로 이동했다. 고침: `manage`·`seasons/new`는 기다린 뒤 주소가 바뀌었으면 돌아간다. 같은 모양(`await checkSession()` 뒤 `goto`)을 찾았다: (이 노트의 앞 판단 "나머지 화면은 늘 `/`라 같은 곳"은 틀렸다. 사람이 `/`에서 시트를 열거나 마당에 들어가 있으면 늦은 확인이 그 화면을 닫는다. 아래 QA 2차 반려에서 고쳤다.) QA 권고: 기다림 시계를 `finally`에서 지움, `check()`가 다른 계정을 확인하면 `identityGen`도 올림.
- **QA 2차 반려(R2, 2026-12-20)**: 확인 중이던 화면이 다른 탭 로그아웃으로 `/`로 간 뒤, 늦은 `GET /auth/me`가 떠난 화면의 `$effect`를 깨워 `goto('/', replaceState)`를 불러 `/`의 시트가 닫히고 마당에서 끌려 나왔다. 고침: `routes/session-here.ts`의 `stayingHere()`(routes 안의 새 도우미)를 11개 화면이 쓴다. 기다린 뒤 주소가 바뀌었으면 아무것도 하지 않는다. 처음에는 기다림까지 감싼 `checkSessionHere()`로 만들었더니 두 가지가 깨졌다: 주소 읽기가 `$effect`에 추적되어 이 탭 로그아웃의 토스트가 지워졌고(`untrack`으로 고침), `await`가 늘어 목록 복귀의 스크롤 복원이 먼저 일어났다(기다림은 화면이 직접 하게 함).
- **QA 3차 (2026-12-20, qa-reviewer)**: 통과(조건). vitest 1041, auth-late-check chromium-390·360 `--repeat-each=20` 1960/1960, check·eslint 0, acceptance diff(cdce772) 빈 것. 조건: 이 맥에서 Playwright가 되풀이해 멈춰(60초 webServer 기다림이 14분, load 낮음, `caffeinate -dimsu`로도 같음) 기존 17폴더를 돌리지 못했다 → CI 전체 Chromium e2e 초록을 그 몫으로 쓴다. 뮤테이션 잡힘: M1–M4·M6, M3b·M4n·M4i·M5·M7·M10·M10n·M12, M11·H1. 확인 못함: H2·H3·H5·H6·M13b, H4(untrack 없이 읽기 → 이 탭 로그아웃 토스트, `more-logout/logout.e2e.ts`가 돌지 못함). 권고: `session-here.ts` 모양(ec84fe0 반영), 요청 401의 늦은 이동은 #612, CI WebKit 목록에 auth-late-check 없음.
- **남은 일**: #605(쓰던 글 규칙), #607(초대 마당 로그인 전 모습), #609(계약 12), #612(요청 401의 늦은 이동). H4는 맥이 깨어 있을 때 `more-logout/logout.e2e.ts` + `after-follow` 한 묶음으로 확인. WebKit 390은 확인하지 못했다(로컬은 `<html>` intercepts pointer events 환경 실패).
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/auth/state.svelte.ts`의 `markLoggedIn`.
