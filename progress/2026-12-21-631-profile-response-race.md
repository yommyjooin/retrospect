# 2026-12-21 — profile-response.e2e.ts:107 흔들림 조사 (#631)

- **한 일**: CI run 50630407690의 실패 기록(error-context.md, 화면 2장, pw-results.json)을 읽었다. 앱 코드는 고치지 않았다.
  - 실패 단계: `locator.click: waiting for locator('#go-583')`, 30초 시간 초과. `logoutFromMore`가 아니다. 107행 시험 끝의 `expectMemoryShowsOnly` → `clientNavigate(a, '/more')` 안이다(`auth-late-check/helpers.ts` 252–268행). 그러니 #632(더보기 로그아웃 경쟁) 추정과 다른 길이다.
  - 화면 2장(탭 A·B 모두)은 시즌 탭 `/seasons`가 다 그려진 모습이다. 오류 문맥의 탭도 같다.
  - 이 CI는 trace를 만들지 않는다(`playwright.config.ts` 주석, PR #603). 그래서 시각별 순서는 없다.
- **원인(가설, 재현 못 함)**: `clientNavigate`가 `<a id="go-583">`를 `document.querySelector('main')` 안에 붙인 뒤 누른다. 탭 A는 로그인 알림을 받고 `/`(로그인 시트 닫기) → `/seasons`(`Loading`의 `<main aria-busy>` → 시즌 탭의 `<main>`)로 스스로 옮겨 간다. 시험은 A의 `GET /me/profile` 200만 기다리고 이 이동이 끝나기를 기다리지 않는다(`settle`은 링크를 붙이고 누른 뒤에 돈다). 붙인 링크가 붙이고 누르는 사이(몇 ms)에 이 교체로 사라지면 `#go-583`를 영영 못 찾는다. 앱의 이동은 설계대로다(`routes/+page.svelte`, `routes/seasons/+page.svelte`). 앱 결함이 아니라 시험 도우미의 경쟁이다.
- **결정**: 시험은 이 역할이 고치지 않는다(작업 규칙). 고칠 곳: `web/tests/acceptance/auth-late-check/helpers.ts` `clientNavigate`. 제안: (1) 링크를 `main`이 아니라 `document.body`에 붙인다(Svelte가 그리는 화면 교체에 안 지워진다). (2) 누르기는 `locator('#go-583').evaluate((el) => (el as HTMLAnchorElement).click())`처럼 자리에 안 매이게 하거나, 붙이기+누르기를 한 번의 `page.evaluate` 안에서 한다. (3) 앞서 `expect(page.locator('main[aria-busy="true"]')).toHaveCount(0)`로 A의 이동·불러오기가 끝났음을 본다. 기다림을 늘리는 방식은 아니다.
- **재현**: chromium-360 workers 4 fully-parallel, auth-late-check 폴더 `--repeat-each=10`(490개) 전부 통과. 107행만 `--repeat-each=60` + CPU 부하(yes 6개) 통과. 임시 시험에서 CDP CPU 6배·12배 느리게, 청크 지연 0.4초·0.7초·2.5초·무작위 0–1.2초(60회) 모두 통과. 실패 모양은 못 만들었다.
- **남은 일**: PM이 test-designer에게 위 `clientNavigate` 고치기를 맡긴다. 고친 뒤 107행 chromium-360 반복 통과를 본다. 앱 쪽 바뀐 문장 없음(계약·flows 그대로).
- **막힌 것**: CI에 trace가 없어 시각별 순서를 못 봤다. 다시 실패하면 그 job의 error-context.md가 같은 `#go-583` 대기인지 먼저 본다.
- **다음 시작점**: `web/tests/acceptance/auth-late-check/helpers.ts` `clientNavigate`

## 시험 도우미 고치기 (test-designer, 같은 날)

- **가설 확인**: 폐기용 시험(커밋 안 함)에서 `#go-583`이 `<main>`에 붙으면 다음 차례(`setTimeout 0`)에 그 `<main>`을 새 `<main>`으로 바꾸게 했다. 옛 `clientNavigate`는 CI와 같은 모양으로 실패했다: `locator.click: waiting for locator('#go-583')`, 시간 초과(chromium-360). 가설이 맞다.
- **고친 것**: `web/tests/acceptance/auth-late-check/helpers.ts` `clientNavigate`.
  - 먼저 `main[aria-busy="true"]`가 0개인지 본다(앱이 스스로 옮겨 가는 중이면 끝나기를 본다). 기다림 시간은 늘리지 않았다.
  - 링크 붙이기·`a.click()`·떼기를 한 번의 `page.evaluate` 안에서 한다. 붙이고 누르는 사이에 `<main>`이 바뀔 틈이 없다. SvelteKit이 이 누르기를 가로채는지는 기존 단언(`__sameDoc583`가 남음, `navigations`에 그 주소)이 그대로 본다.
  - 시험의 뜻(앱 안 이동으로 더보기에 가서 메모리를 본다)은 같다. `web/src`는 고치지 않았다.
- **검증**: 같은 폐기용 시험이 고친 도우미로 chromium-360·390 `--repeat-each=5` 10/10 통과. `clientNavigate`를 쓰는 세 파일(profile-response, after-logout, delete-401) chromium-360·390 20/20. 107행 chromium-360 workers 4 `--repeat-each=30` 30/30. auth-late-check 폴더 전체 chromium-360·390 98/98. `npm run check`·eslint 통과.
- **남은 일**: main CI에서 107행이 다시 흔들리는지 본다. 다시 실패하면 error-context.md의 대기 대상을 먼저 본다.
