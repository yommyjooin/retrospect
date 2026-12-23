> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #552 아지트 말풍선 웹), 2026-12-19. 명세 커밋 66bf479, 문구 16ccb8c, 시안 42b6512, features 030df91. 상태: 구현 전(실패가 정상).

# 인수 테스트: 아지트 말풍선(내 아지트 `/azit`, 남의 아지트 `/azit/{닉네임}`, 쓰기 시트, 계정 삭제 줄, 숨김 판)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/11-azit-diary.md` "아지트 말풍선" 절 전부, `docs/design/flows/12-more.md` 12절 "아지트 말풍선" 줄, `docs/product/requirements/azit.md` "아지트 말풍선".
계약: `docs/architecture/contracts/azits.md` "아지트 말풍선"(`bubbles`, `PUT /me/azit/bubbles`, 오류 코드). API 타입 `web/src/lib/api/schema.d.ts`(`MyAzit`, `Azit`, `Bubbles`).
문구: `docs/content/azit-bubble-copy.md` 1–8절(이 폴더 `copy.ts`에만 둔다). 시안: `design/current/azit-bubble-552.md`.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4188 npx playwright test tests/acceptance/azit-bubble --project=chromium-390 --project=chromium-360 --project=webkit-390` | 이 폴더 e2e(보통 판 + `hidden.e2e.ts` 숨김 판) |
| `PW_PORT=4188 npx playwright test tests/acceptance/azit-bubble/pause.e2e.ts --project=chromium-390` | 멈춤(#593)만 |
| `npx vitest run tests/acceptance/azit-bubble` | 모의 API 모양(`mock-bubbles.test.ts`), 판 판정(`bubble-flag.test.ts`) |

- CI 목록(`ci.yml` web-e2e `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 `mine`, `visit`, `sheet`, `save`, `principles`, `hidden`, `delete-line`을 더한다(PM 몫). #593: `pause`를 pw-list와 WebKit 목록에 더했다(test-designer, ci-steps 정확한 목록도 같이).

## 판 스위치와 12-22 스위치 절차

판 스위치(PM 판단 12-20, #592): 운영 빌드는 상수 `AZIT_BUBBLE_ENABLED`(`web/src/lib/features/azit/bubble-flag.ts`)만 본다. 데모 빌드(`VITE_DEMO_ROUTES=1`, Playwright가 쓰는 빌드)에서는 기기 키 `localStorage['dev:azit-bubble']`가 두 방향으로 상수를 이긴다: `'off'`면 숨김 판, `'on'`이면 보통 판. 키가 없거나 다른 값이면 상수를 따른다.

| 쓰는 곳 | 방법 |
|---|---|
| 보통 판 e2e(`mine`·`visit`·`sheet`·`save`·`principles`·`delete-line`) | 파일 맨 위 `test.beforeEach(({ context }) => useNormalBubbleEdition(context))`(`hidden-edition.ts`). 키 `'on'` |
| 숨김 판 e2e(`hidden`) | `useHiddenBubbleEdition(page)`. 키 `'off'` |
| 판정 단위 테스트(`bubble-flag.test.ts`) | 순수 함수 `bubbleEditionEnabled({ enabled, demoBuild, deviceKey })`의 표(상수 true·false × 빌드 × 키 없음·`on`·`off`·다른 값)와, `bubbleEnabled()`이 운영 빌드·저장소 없음·막힌 저장소에서 상수를 따르는 것 |

**12-22 스위치 절차.** 말풍선을 숨기고 내기로 하면 `bubble-flag.ts`의 `AZIT_BUBBLE_ENABLED`를 `false`로 바꾸는 한 줄만 고친다. 이 폴더의 테스트는 판을 스스로 정하므로(보통 판 `'on'`, 숨김 판 `'off'`) 고치지 않아도 CI를 그대로 통과한다. `ci.yml`·테스트 목록도 고치지 않는다. 확인(`web/`): `npx vitest run tests/acceptance/azit-bubble`, `PW_PORT=4188 npx playwright test tests/acceptance/azit-bubble --project=chromium-390`. 다시 켤 때는 `true`로 되돌린다. 숨김 판에서 다른 폴더(azit-tab·azit-visit·azit-layout)는 키가 없어 상수(숨김 판)로 돈다. 그 폴더들은 두 판에서 같은 결과를 기대한다(아래).

## 숨김 판으로 기존 테스트 돌리기

상수가 `true`인 동안 다른 폴더를 숨김 판으로 돌려 보는 로컬 확인이다.

| 쓰는 곳 | 방법 |
|---|---|
| 테스트 하나 | `import { useHiddenBubbleEdition } from '../azit-bubble/hidden-edition'` → 페이지를 열기 전에 `await useHiddenBubbleEdition(page)`(또는 `context`) |
| 다른 폴더 전체(파일을 고치지 않음) | `web/`에서 `PW_PORT=4189 npx playwright test -c tests/acceptance/azit-bubble/hidden.config.ts tests/acceptance/azit-tab tests/acceptance/azit-visit tests/acceptance/azit-layout --project=chromium-390` |

- `hidden.config.ts`는 `web/playwright.config.ts`를 그대로 쓰고 모든 프로젝트의 `storageState`에 키 하나(`dev:azit-bubble=off`, 출처 `http://localhost:${PW_PORT}`)만 더한다.
- 한계: 테스트가 `browser.newContext()`로 만든 새 컨텍스트, `localStorage.clear()`를 부르는 테스트에는 키가 없다.
- 기대: 숨김 판에서 azit-tab·azit-visit·azit-layout이 보통 판과 같은 결과다(숨김 판은 "12/25 아지트 탭 화면" 그대로).
- CI: `hidden.config.ts`는 CI에서 돌지 않는다(CI는 기본 `playwright.config.ts`만 쓰고, 이 파일은 `*.e2e.ts`가 아니라 테스트로 잡히지 않는다). 이 폴더의 `hidden.e2e.ts`는 키를 스스로 적어 기본 설정으로 CI에서 돈다. 기존 폴더를 숨김 판으로 돌리는 것은 로컬 확인용이다. CI에서도 돌리려면 PM이 `ci.yml`에 `-c` 한 단계를 더해야 한다.

## 테스트 방식

- 가짜 API는 새로 만들지 않는다. 내 아지트 `../azit-tab/fake-api.ts`(지금 = 서울 2026-12-20 낮), 남의 아지트 `../azit-visit/fake-api.ts`(나 = 털실, O = 가람, 지금 = 2026-12-26 낮), 계정 삭제 `../flow-04/fake-api.ts`를 쓴다. `world.ts`가 덮개로 계약대로 응답 끝에 `bubbles`를 더하고(닉네임 짓기 전이면 `[]`), `PUT /me/azit/bubbles`를 계약 검사 순서(401 → 409 `nickname_required` → 400 `invalid_body` → 400 `invalid_bubble` → 200 `{"bubbles": 정리한 목록}`)로 흉내 낸다. 글 규칙(정리·코드 포인트·금지 글자·욕설 "시발"·"rape")은 `copy.ts`의 근사다.
- "보이는 말풍선 글": `world.ts` `shownTexts`. 글이 정확히 그 글인 가장 안쪽 요소가 8×8 이상, 화면 안, 조상까지 곱한 opacity 0.5 이상, 가운데 점 `elementFromPoint`가 맞힐 때 보인다고 본다. 화면 읽기용 숨은 글(1px)은 보이지 않는 것으로 친다. 글은 공백을 한 칸으로 줄여 비교한다.
- 도는 것: `installApi`가 깐 가짜 시계를 첫 글이 보인 직후 `page.clock.pauseAt`으로 멈추고, `runFor`로 처음 4.4초, 그다음 4초씩 넘기며 보이는 글을 본다(`expectRotation`). "바뀌지 않는다"는 시계를 넘긴 뒤 실제 0.9초 동안 같은 글인지 본다(`expectStays`, 페이드 0.3초 여유). 하드코딩한 대기로 도는 것을 재지 않는다.
- 불러오는 중: 가짜 응답을 문(gate)으로 붙잡아 두고 본 뒤 연다.
- 남의 방 누르기: 보이는 말풍선 글 상자의 가운데를 `page.mouse.click`으로 누른다(그림은 `aria-hidden`이라 역할로 찾지 않는다).
- 화면 읽기 글(`readableText`): `aria-hidden`·`display: none`·`visibility: hidden` 밖의 글 마디를 문서 차례로 잇는다.
- 성질 테스트(fast-check, `principles.e2e.ts` 4회): 아무 2–3개 목록이든 남의 방에서 목록 순서대로 돌고 끝에서 첫 글로 돌아간다.

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 내 아지트 | 방 / 내 아이콘 | `img` "내 아지트 방" / `img` "내 아이콘"(기존) | azit-tab-copy 9절 |
| 내 아지트 | 아지트 말풍선 | 연필 배지가 붙은 `button` 하나, 이름 `^말풍선 고치기[숫자 없음]{첫 말풍선 글}[숫자 없음]$`(copy 5절 "말풍선 고치기. 지금 {첫 글}"), 높이 48 이상. 보이는 글은 주인 아이콘 머리 위(말풍선 가운데 y < 아이콘 위쪽 1/4, 가로로 겹침), 방 그림 안 | flows "보이는 곳", 시안 |
| 내 아지트 | 안내 말풍선 | `button` 하나, 이름 정확히 "말풍선 쓰기", 높이 48 이상. 보이는 글 ① "시즌에 답을 남기면 기념품이 도착해요" ② "눌러서 말풍선을 쓸 수 있어요"(대표 2026-12-19 "기념품 안내 먼저 하고 쓰기 안내 하도록") | copy 5·7절 |
| 남의 아지트 | 방 | `img` "{닉네임}의 아지트 방"(기존) | azit-layout |
| 남의 아지트 | 말풍선(목록 하나) | 단추 아님(이름에 "말풍선"이 든 단추 없음, Tab 초점 안 감). 보이는 글이 방 그림 안. 화면 읽기는 그 글 한 번 | 시안 "내 것·남의 것", flows #593 planner 판단 |
| 남의 아지트 | 말풍선(목록 여럿, #593) | `button` 하나, 이름 정확히 "{닉네임}의 말풍선. 지금 {보이는 글}", `aria-description` 정확히 "누르면 다음 말풍선이 보여요"(또는 `aria-describedby` 글). `aria-hidden`·`tabindex=-1` 없음. 클릭·Enter·Space = 다음 글 + 넘김 멈춤. 모든 글을 읽던 숨은 글 없음 | copy 10절, flows "멈춤 (#593)" |
| 내 아지트 | 멈춤 배지(#593) | `button` 이름 정확히 "정지"(⏸) / "재생"(▶)(12-23 #714 R6, 앞 판 "말풍선 멈추기"/"말풍선 이어 보기"), `aria-pressed` 없음, 48×48 이상, 말풍선 단추 밖(단추 안 단추 아님), 보이는 글 가운데보다 왼쪽·위 | copy 9절, flows "멈춤 배지", 시안 안 B |
| 쓰기 시트 | 틀 | `dialog` 이름 정확히 "말풍선 쓰기", `aria-modal="true"`, 글 "말풍선 쓰기"·"아지트에 방문한 사람에게 보여요." | copy 1절 |
| 쓰기 시트 | 칸 | `textbox` 이름 정확히 "첫째 말풍선. 스무 글자까지"(둘째·셋째), 자리표시자 "하고 싶은 말", 글씨 16px 이상 | copy 2절, 시안 |
| 쓰기 시트 | × | `button` 이름 정확히 "첫째 말풍선 지우기". 빈 칸이면 없음. 48×48 이상 | copy 3절 |
| 쓰기 시트 | ≡ | `button` 이름 정확히 "첫째 말풍선 옮기기". 칸이 하나면 없음. ↑↓ 키로 한 칸, 초점은 그 칸의 ≡에. 옮기면 `role=status` "셋째 말풍선을 둘째로 옮겼어요." | copy 3절, 시안 키보드 |
| 쓰기 시트 | 더하기 | `button` 이름 `^(＋)?\s*말풍선 추가$`. 칸이 3개면 없음 | copy 2·6절 |
| 쓰기 시트 | 12/20 | 글 `^\d+/20$`, 칸마다 하나, 칸 순서. 숫자 = 정리한 값의 코드 포인트 수 | flows "화면의 글자 셈" |
| 쓰기 시트 | 순서 안내 | 글 정확히 "≡를 누르거나 끌어서 순서를 바꿔요. 위에 있는 말풍선이 먼저 보여요." 칸이 하나면 없음 | copy 2절, 시안 |
| 쓰기 시트 | 저장·닫기 | `button` "저장"(저장 중이면 이름에 "저장 중", 꺼짐), `button` "닫기". Esc도 닫기 | copy 4절, flows |
| 쓰기 시트 | 오류 줄 | 시트 안 글 정확히 "쓸 수 없는 말이 있어요. 다른 말로 바꿔 주세요."(400 `invalid_bubble`) / "저장하지 못했어요. 잠시 뒤에 다시 해 주세요."(503·끊김·403·400 `invalid_body`) | copy 4절, flows 오류 표 |
| 토스트 | 저장 뒤 | 글 정확히 "말풍선을 저장했어요" / 빈 목록이면 "말풍선을 비웠어요" | copy 4절 |
| 계정 삭제 | 지워지는 것 줄 | `listitem` 글 정확히 "아지트 말풍선", 바로 앞 `listitem`이 "내 답"으로 시작. 번호·카카오 모두. 답이 없어도 있다. 숨김 판이면 없음 | copy 8절, flows 12 |
| 숨김 판 | 스위치 | 운영은 상수 `AZIT_BUBBLE_ENABLED`. 데모 빌드에서 `localStorage['dev:azit-bubble']`이 `'off'`면 숨김, `'on'`이면 보통, 그 밖은 상수 | flows 공통 상태 "판", PM 판단 12-20(#592) |
| 판 판정 | 함수 | `bubble-flag.ts`가 `AZIT_BUBBLE_ENABLED`, `bubbleEnabled()`, 순수 함수 `bubbleEditionEnabled({ enabled, demoBuild, deviceKey }): boolean`을 내보낸다 | #592 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `mock-bubbles.test.ts` | 모의 `GET /me/azit`·`GET /azits/{nickname}` 200의 키 = schema(`bubbles` 늘 있음, 짓기 전 `[]`, 페이지마다 같음), 404 본문 `{"error":"not_found"}`뿐, `PUT` 200 `{"bubbles"}`만·정리·보낸 순서·바로 뒤 GET과 같음·빈 목록·같은 목록 두 번·다른 키 무시, `invalid_body`(여섯 모양)·`invalid_bubble`(아홉 글)에 아무것도 안 바뀜, 경계 통과(20자·이모지·3개·사칭 낱말 안 씀·"시발점"·"grape"), 짓기 전 409가 본문 검사보다 먼저, 로그아웃 401. 키 목록은 `schema.d.ts`와 컴파일 때 맞춘다(`npm run check`) |
| `mine.e2e.ts` | 하나: 아이콘 머리 위·방 안, 단추 이름, 48, 바뀌지 않음. 셋: 4초마다 저장 순서·끝없이(일곱 번), 4초 전 안 바뀜, 기념품 목록 없음이어도 기념품 안내 숨김. 빈 아지트: ①→②→①… 끝없이(처음 보이는 글을 `expectFirstShown`으로 고정), 단추 하나 "말풍선 쓰기", 방 아래 두 버튼 그대로, 어느 안내든 누르면 시트(빈 칸 하나·초점·PUT 없음). 기념품 있음(곧 올 것만·받은 것·둘 다): 쓰기 안내만·돌지 않음. 닉네임 짓기 전: 기념품 안내만·안내 단추 없음·돌지 않음 / 기념품 있으면 아무것도 없음. 불러오는 중·실패(503·끊김): 비움. 누르면 저장된 칸 순서대로. 시트 연 동안 멈춤·닫으면 첫 글부터. 새로고침 → 첫 글. 움직임 줄이기: 첫 말풍선·기념품 안내(①)에서 멈춤 |
| `visit.e2e.ts` | 없음 → 아무것도 없음. 하나: 방 안, 바뀌지 않음, 눌러도 아무 일 없음. 셋: 4초마다 끝없이. 누르면 다음, 그 뒤 저절로 돌지 않음, 끝에서 첫 글. 다시 열면 다시 돎. 시트·연필·안내·멈춤 단추·PUT 없음, 말풍선 단추는 하나(#593). (화면 읽기는 #593으로 `pause.e2e.ts`로 옮김.) 불러오는 중·실패: 비움. 내 말풍선은 남의 방에 없음. 시즌 안 화면에 없음. 움직임 줄이기: 첫 글에서 멈추고 누르면 다음 |
| `sheet.e2e.ts` | 모달·제목·보조 문장, 자리표시자·빈 칸 × 없음, 추가 → 맨 아래 빈 칸·초점, 3개면 추가 없음(문장 없음)·지우면 다시, 지우기 즉시·확인 없음·PUT 없음, 마지막 칸 지우면 빈 칸 하나, ≡는 2개 이상일 때만·순서 안내, 48×48, ↑↓ 키 한 칸·초점 유지·끝에서 아무 일 없음, 옮김 알림, 글자 셈 여섯 예·칸마다, 20자에서 멈춤·알림 없음, 이모지 20개(UTF-16 아님), 붙여 넣기 앞 20자, 16px, 닫기·Esc는 묻지 않고 버림·PUT 없음, 고친 글을 기기에 남기지 않음 |
| `save.e2e.ts` | PUT 하나에 목록 전체·칸 순서·경로에 닉네임 없음, 빈 칸·공백 칸 빠짐, ≡로 바꾼 순서, 저장 뒤 닫힘·토스트·첫 글·안내 없어짐·배지 단추, 응답의 정리한 값으로 그림, 모두 비우기 → `[]`·확인 없음·비웠어요·안내(기념품 안내부터), 바뀐 것 없음 → PUT 없음·토스트 없음, 저장 중(이름·꺼짐·칸 못 고침·PUT 하나), 400 `invalid_bubble` 줄·글 남음, 503·끊김·403·`invalid_body` → 실패 줄·글 남음·자동 재시도 없음·다시 저장, 409 → 시트 닫고 방 다시 부름, 401 → `/` |
| `pause.e2e.ts` | #593 멈춤. 배지 있음(셋·둘·두 안내·쓰기 안내만)/없음(하나·불러오는 중·실패·움직임 줄이기·남의 방·숨김 판·닉네임 짓기 전), 48·단추 밖·왼쪽 위, ⏸ → 그 글에 섬·▶·시트 안 열림·PUT 없음, ▶ → 그 글에서 4초 새로 세고 다음, Enter·Space·초점 남음, `aria-pressed` 없음, 알림 없음, 요청·기기 저장 없음, 흔들림(배지로 멈춤·이어 보기로 다시·배지 자체는 안 흔들림·마우스로는 안 멈춤), 배지 멈춤 중 시트 닫기 세 가지·저장 성공·하나로·다시 여럿·모두 비움, 다시 그리기 셋(새로고침·탭 떠났다 옴·뒤로), 탭 숨김, 두 탭, 잠깐 멈춤(마우스·키보드 초점, 배지 마우스·초점은 아님, 터치로 연 시트 뒤 초점은 아님), Tab 순서, 움직임 줄이기 켜짐·보는 중 바뀜, 혼자 뜬 기념품 안내 안 흔들림(닉네임 짓기 전·숨김 판). 남의 방: 단추 이름·설명·Tab·클릭/Enter/Space·한 바퀴·배지 없음·읽는 글·초점/마우스 잠깐 멈춤·하나면 단추 아님·알림 없음·다시 열면 돎·움직임 줄이기 |
| `principles.e2e.ts` | 내 방·시트·남의 방에 개수·"n개 중"·본 사람 수 없음(시트는 12/20만), 말풍선·안내 자리와 조상에 `aria-live`·`role=status/log/alert/marquee/timer` 없음, fast-check 순서 성질 |
| `hidden.e2e.ts` | 숨김 판: 키가 앱보다 먼저, 내 방 말풍선·배지·안내 없음(서버 목록이 있어도), 빈 아지트는 기념품 안내 혼자·돌지 않음, 시트 없음·PUT 없음, 남의 방 없음, 계정 삭제 줄 없음 |
| `bubble-flag.test.ts` | 판 판정: 데모 빌드 키 없음 → 상수(true·false), `on` → 보통(상수 false여도), `off` → 숨김(상수 true여도), 운영 빌드 → 키 무시, 정확히 `on`·`off`만 이김(대소문자·공백·다른 낱말은 상수, fast-check), `bubbleEnabled()`은 운영 빌드·저장소 없음·막힌 저장소에서 상수를 따르고 던지지 않음 |
| `delete-line.e2e.ts` | "아지트 말풍선" 줄이 "내 답" 줄 바로 다음(번호·카카오), 답·시즌 없어도 있음, 숫자 없음 |

## 테스트하지 않는 것

- 바뀜 모양(페이드 0.3초, 4px), 옅은 금색 바탕·흰 바탕, ⏸·▶ 그림 모양(이름으로만 구분), 연필 배지 그림 모양·크기, 20/20의 진한 숫자.
- 탭이 숨겨진 동안(`visibilityState` hidden) 시간을 세지 않음. Playwright에서 탭 숨김을 믿을 만하게 흉내 내지 못한다. (#593 `pause.e2e.ts`는 `visibilityState`를 덮어써 "숨겼다 보여도 배지 멈춤이 남는다"만 본다.)
- #593: 쓰기 시트가 열린 동안 배지를 누를 수 없음(`aria-modal`), 배지 멈춤 중 다이어리 다시 시도, 남의 방 넘김 멈춤 중 다음 페이지, 끊긴 네트워크(멈춤은 요청이 없어 "요청 없음"으로 대신 본다), 바뀌는 중(0.3초)에 누르면 새 글에 섬.
- #593 흔들림은 보이는 글의 세로 자리를 실제 시간 2.7초 동안 재서 1px 이상이면 흔들림, 0.5px 미만이면 섬으로 본다(`world.ts` `verticalRange`). 흔들림이 CSS 애니메이션이면 가짜 시계와 상관없이 움직인다고 본다.
- ≡ 끌기·길게 누르기·≡ 누르기 두 번(놓을 자리를 무엇으로 누르는지 명세가 정하지 않는다, 아래 모호한 점 4). 키보드 화살표만 본다.
- 두 기기 동시 저장, 남의 방을 연 채 주인이 바꿈, 남의 방 목록 다음 페이지(첫 응답 목록 유지), 기념품 상태가 바뀐 뒤 다음 그리기, 다이어리 실패 뒤 다시 시도.
- 저장 성공 뒤 방 다시 부르기 실패(화면이 다시 부르는지 명세가 막지 않는다).
- 서버 쪽 규칙(로그·쿼리 수·새지 않는 것)은 서버 인수 테스트(#575)가 본다.

## 기존 테스트에 생기는 일(PM에 보고, 이 폴더 밖이라 고치지 않음)

- `../azit-tab/mock-azit-states.test.ts`의 `expect(Object.keys(body).sort()).toEqual(['icon', 'keepsakes', 'nickname'])`는 모의에 `bubbles`를 더하면 실패한다. `bubbles`를 더해야 한다(acceptance-change).
- `../azit-tab/fake-api.ts`·`../azit-visit/fake-api.ts`의 `GET /me/azit`·`GET /azits/{nickname}` 200에는 `bubbles` 키가 없다(계약은 "늘 있다"). 화면이 키가 없을 때 깨지면 그 폴더 테스트가 실패한다. 가짜에 `bubbles: []`를 더하는 것이 계약과 맞다(acceptance-change).

## 모호한 점

1. 명세의 "다이어리" 축(내 아지트의 기념품 셈 응답 `GET /me/diary`)은 #489 뒤 `GET /me/azit`의 `keepsakes`로 바뀌었다(azit-tab README, `room.e2e.ts` "GET /me/diary로 세지 않음"). 그래서 "불러오기 받음 × 다이어리 실패/불러오는 중" 줄은 따로 생기지 않는다고 보고 테스트하지 않았다. 기념품 상태는 `GET /me/azit`의 `keepsakes`로 정한다.
2. `409 nickname_required`: flows 오류 표는 "시트를 닫고 방을 다시 부른다", copy 4절은 시트 안 한 줄 "닉네임을 먼저 정해 주세요."를 둔다. flows를 따랐다(시트 닫힘 + `GET /me/azit` 다시). 문장은 보지 않는다.
3. 내 아지트 말풍선 단추 이름: copy 5절 "말풍선 고치기. 지금 {첫 말풍선 글}"은 "추천"이다(문서 상태 초안). 테스트는 "말풍선 고치기"로 시작하고 첫 글이 들고 숫자가 없는지만 본다.
4. ≡ 누르기 두 번: "다른 줄이 놓을 자리가 되고, 그 줄을 누르면"의 "그 줄"이 칸(입력)인지 ≡인지 정해지지 않았다. 테스트하지 않았다.
5. 남의 방 "숨은 글": 시안은 "다람이 걸어 둔 말. 첫째. 둘째. 셋째"처럼 머리말을 붙인다. 문구가 copy에 없어 머리말은 보지 않고, 말풍선 글이 순서대로 한 번씩 읽히는지만 본다. 숨은 글을 `aria-label`로 두면 `readableText`가 읽지 못해 실패한다(글 마디로 둔다고 봄).
6. 도는 시계: 화면이 4초를 JS 타이머(`setTimeout`·`setInterval`·`requestAnimationFrame`·`Date`·`performance.now`)로 센다고 본다. CSS 애니메이션 지연만으로 글을 바꾸면 가짜 시계가 그것을 움직이지 못해 도는 테스트가 실패한다. 명세 "탭이 숨겨지면 세지 않는다·보이던 글부터 이어서"는 JS 타이머가 맞다.
7. 20자 경계의 공백: 화면 셈은 "정리한 값"인데, 20자를 쓴 뒤 끝 공백(정리하면 사라짐)을 받을지 정해지지 않았다. 테스트하지 않았다.
8. 시트 밖 누르기·아래로 밀기 닫기는 시트 모양(덮개 자리)이 정해지지 않아 Esc와 "닫기"만 본다.

## #593 멈춤(2026-12-20, test-designer)

명세: flows 11 "멈춤 (#593)"(b2c188d), requirements azit "멈춤", copy 9·10절, 시안 "#593 멈춤 방법" 안 B.

바꾼 기존 테스트(acceptance-change):
- `visit.e2e.ts` `visit_room_never_opens_the_write_sheet_and_has_no_pencil_badge_button`: "이름에 말풍선이 든 단추 없음" → "고치기·쓰기·멈춤 단추 없음 + 말풍선 단추 하나". #593 대표 안 B로 남의 방 말풍선(여럿)이 단추가 됐다.
- `visit.e2e.ts` `visit_screen_reader_reads_all_bubbles_once_in_order_from_one_hidden_text` 지움. copy 10절이 "모든 글을 읽던 숨은 글"을 없앴다. `pause.e2e.ts`의 `visit_screen_reader_reads_only_the_shown_text_…`가 대신한다.
- `../azit-tab/room.e2e.ts` `room_has_nothing_to_tap_…`: 쓰기 안내만인 안내 말풍선의 멈춤 배지 하나를 예외로 더했다.

모호한 점(#593):
1. 시안과 flows가 다른 곳은 flows를 따랐다: 남의 방 단추 이름(시안 "모든 글을 이은 글" ↔ flows·copy "지금 {보이는 글}"), 배지 초점·마우스의 잠깐 멈춤(시안 걸림 ↔ flows 안 걸림), ▶ 이름(시안 "다시 돌리기" ↔ copy "이어 보기").
2. 보는 중 움직임 줄이기가 꺼졌을 때 "그 글에서 이어 돈다"의 시간: 4초를 새로 세는지 정하지 않았다. 4.4초 뒤 다음 글만 본다.
3. 배지 자리 "말풍선 왼쪽 위 모서리"는 보이는 글 가운데보다 왼쪽·위인지만 본다(말풍선 몸통 상자를 공개 이름으로 찾을 수 없다).
4. 초점 순서 "방 아래 목록": 기념품 목록 없음이면 방 아래는 버튼 둘이다. 배지 다음 초점이 방 그림 아래에 있는지만 본다.
5. 남의 방 단추 설명은 `aria-description`(flows 원문)을 먼저 보고, 없으면 `aria-describedby` 글을 받는다.
6. WebKit은 기본 설정에서 Tab이 단추를 건너뛰어 Tab 순서·초점 고리 초점 테스트를 Chromium에서만 본다. Enter·Space는 `focus()`로 초점을 준 뒤 모든 브라우저에서 본다.

## #644 말풍선 단추 자리(2026-12-21, test-designer)

명세: flows 11 "말풍선 단추 자리 (12-21 #644)"(f74c819, PR #655), requirements azit "내 아지트 말풍선 단추 자리", ❓Q11-644b·Q11-644c 기본값 A.
대표 12-21 2차: "내 아지트 말풍선 단추는, B-B · 안 B 우하, 아이콘 + 글자로 하되, "말풍선 편집"으로."

바뀐 공개 이름(위 표보다 이 줄이 앞선다):

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 내 아지트 | 말풍선(아지트 말풍선·안내 말풍선) | 단추가 아니다. 이름 "말풍선 쓰기"·"말풍선 고치기…"인 단추가 어디에도 없다(`world.ts` `oldBubbleButton`). 말풍선 글은 단추·링크 안에 있지 않다. Tab 초점이 가지 않는다. 마우스·손가락으로 글을 누르면 쓰기 시트(`clickBubble`, `touchscreen.tap`) | flows "말풍선(내 아지트)" 표, Q11-644c A |
| 내 아지트 | 말풍선 편집 단추 | `button` 이름 정확히 "말풍선 편집", 보이는 글자(`innerText`)에 "말풍선 편집", 안에 이름 있는 그림 없음, 48×48 이상, 방 그림(`img` "내 아지트 방") 안 오른쪽 아래(가운데가 방 오른쪽 절반·아래쪽 절반), 두 단추 중 맨 오른쪽. 판 보통 × 받음 × 닉네임 있음이면 목록 빔·하나·여럿·움직임 줄이기와 상관없이 있다. 불러오는 중·실패·닉네임 짓기 전·숨김 판·남의 방에는 없다 | flows 항목 표 |
| 내 아지트 | 멈춤 단추(옛 멈춤 배지) | `button` 이름 "정지"/"재생", 보이는 글자 "정지"/"재생"(12-23 #714 R6: 대표 "내 아지트 멈춤 단추도 같게"에 "응". 앞 판 "말풍선 멈추기"/"멈추기"), 편집 단추 바로 왼쪽 같은 줄(세로로 겹침), 방 안 아래쪽 절반 | flows 항목 표, "멈춤 단추 글자" |
| 내 아지트 | 초점 | Tab 순서 멈춤 단추 → 편집 단추 → 방 아래. 쓰기 시트를 닫으면(닫기·Esc·저장, 말풍선을 눌러 열었어도) 초점은 편집 단추. 초점이 있던 멈춤 단추가 없어지면(움직임 줄이기 켜짐) 편집 단추로 | flows "키보드와 초점" 1–5 |
| 내 아지트 | 자리 고정·겹침 | 멈춤 단추가 생기거나 없어져도(움직임 줄이기, 하나로 저장) 편집 단추 자리 차이 1px 미만. 두 단추는 내 아이콘·말풍선 글·받은 기념품 그림과 겹치지 않는다(390·375·360×640·1280) | flows "자리 고정"·"겹침"·경계 "390·375·360·1280" |
| 말풍선 | 그림자 | 보이는 글을 품은 요소에서 조상 5단계까지(요소·`::before`·`::after`) 처음 찾은 `box-shadow` 또는 `filter: drop-shadow`의 세로 거리가 2px(±0.25). 내 말풍선·안내 말풍선·남의 방 말풍선 | 12-22 system.md 3절 떠 있는 것 `--shadow` 2px(#691 조각 A, 12-21 #644 1차 "1px"을 덮음) |

새 파일: `buttons.e2e.ts`(자리·모양·이름·보이는 조건·초점·터치·폭 넷), `shadow.e2e.ts`(그림자 2px, 12-22에 1px에서 바꿈).

바꾼 기존 테스트(acceptance-change):
- `mine.e2e.ts`: `my_bubble_is_one_button_named_edit_bubble_with_the_first_text_and_no_count` → `my_bubble_is_text_not_a_button_and_the_room_has_one_edit_button_named_bubble_edit`. `my_bubble_button_is_at_least_48px_tall` 지움(`buttons.e2e.ts` 48×48이 대신). `empty_azit_guide_is_one_button_named_write_bubble_while_either_guide_shows` → `empty_azit_guide_is_text_not_a_button_and_the_edit_button_stays_while_either_guide_shows`. `pressing_the_guide_opens_…` → `mouse_pressing_the_guide_opens_…`(글을 마우스로 누름). `pressing_my_bubble_opens_…` → `mouse_pressing_my_bubble_opens_…`. 움직임 줄이기 안내 누름도 글을 마우스로. 안내 단추 수 확인을 편집 단추 수 또는 옛 단추 없음으로.
- `pause.e2e.ts`: `pause_badge_is_a_separate_48px_button_outside_the_bubble_button_at_its_top_left` → `pause_button_is_a_separate_48px_button_just_left_of_the_edit_button_at_the_room_bottom_right`. `the_guide_bubble_has_only_the_pause_badge_and_no_pencil_badge` → `the_guide_bubble_has_nothing_on_it_and_the_room_shows_the_pause_and_edit_buttons`. `keyboard_focus_order_is_bubble_then_badge_then_below_the_room` → `keyboard_focus_order_is_pause_then_edit_then_below_the_room`. `keyboard_focus_on_my_bubble_holds_the_text_and_moving_focus_to_the_badge_continues` → `my_bubble_takes_no_keyboard_focus_and_focus_on_the_two_buttons_does_not_hold_the_text`. 움직임 줄이기 안내 줄은 편집 단추가 있음을 본다. 시트를 여는 손잡이 `editButton`은 이제 "말풍선 편집" 단추다.
- `sheet.e2e.ts`·`save.e2e.ts`: 빈 아지트에서 시트를 여는 길을 안내 단추 → 말풍선 편집 단추로. `saving_an_empty_list_…`는 안내 단추 대신 편집 단추 있음·옛 단추 없음.
- `principles.e2e.ts`·`hidden.e2e.ts`·`visit.e2e.ts`: 안내 단추 없음 → 옛 말풍선 단추 없음.
- `../azit-tab/room.e2e.ts` `room_has_nothing_to_tap_…`: 예외를 안내 단추 + 멈춤 배지 → 말풍선 편집 단추 + 멈춤 단추로.

모호한 점(#644):
1. 쓰기 시트 제목은 그대로 "말풍선 쓰기"로 본다(`sheet` 손잡이). 17절 C-644d: content-writer가 "말풍선 편집"에 맞추면 `copy.ts` `sheetTitle` 한 줄을 PM이 고친다.
2. "방 바닥 오른쪽 아래 빈 곳"은 방 그림 상자 안, 가운데가 방 오른쪽 절반·아래쪽 절반으로 본다. 멈춤 단추의 가로 자리는 편집 단추 왼쪽만 본다(방 오른쪽 절반이어야 하는지 명세가 정하지 않았다).
3. "다이어리 불러오는 중 × 불러오기 받음"(경계 표)은 #489 뒤 `GET /me/azit` 하나로 정해져 따로 생기지 않는다(위 모호한 점 1과 같다). 시험하지 않았다.
4. "쓰기 시트가 열린 동안 두 단추를 누를 수 없다"(`aria-modal`)는 시험하지 않았다(#593과 같다).

## 12-22 #677: 두 단추를 방 그림 아래로

명세: 이슈 #677 PM 기본값 1(대표 12-22 "멈추기와 말풍선 편집 버튼을 아지트 섹션의 아래로"). 두 단추는 방 그림 바로 아래, 방 밖 한 줄, 오른쪽 맞춤(멈추기 왼쪽, 말풍선 편집 오른쪽, 사이 8px), 방과 시작하기 카드(목록) 사이. 모양·이름·초점(#644)은 그대로.

허용 오차(test-designer 판단, `buttons.e2e.ts` `rowProblems`): 단추 위쪽 ≥ 방 아래쪽 − 1, 방 아래와 틈 ≤ 24, 편집 단추 오른쪽 끝은 방 오른쪽 끝 −24 ~ +1, 두 단추 사이 −1 ~ 16, 세로로 겹침(같은 줄).

바꾼 테스트(acceptance-change):
- `buttons.e2e.ts`: `edit_button_is_the_rightmost_of_the_two_at_the_room_bottom_right_inside_the_room` → `both_buttons_sit_in_one_row_right_below_the_room_outside_it_right_aligned_with_pause_on_the_left`. 폭 넷 `both_buttons_sit_inside_the_room_bottom_right_and_overlap_nothing_{id}` → `both_buttons_sit_in_one_row_right_below_the_room_above_the_list_and_overlap_nothing_{id}`(방 밖이라 아이콘·기념품·말풍선과 겹침 확인은 뺌, 첫 기념품 항목보다 위를 봄).
- `buttons.e2e.ts` 새: `the_button_row_is_between_the_room_and_the_start_cards`, `with_one_bubble_the_edit_button_alone_keeps_the_right_end_below_the_room`.
- `pause.e2e.ts`: `pause_button_is_a_separate_48px_button_just_left_of_the_edit_button_at_the_room_bottom_right` → `pause_button_is_a_separate_48px_button_just_left_of_the_edit_button_below_the_room`(방 아래쪽 절반 → 방 그림 아래).
- 그대로 둔 것: "편집 단추 자리 그대로" 두 시험, 초점 순서(편집 단추 다음은 방 아래), 말풍선 위에 단추 없음.
- 머리 닉네임(PM 기본값 2)은 대표가 시안을 먼저 보기로 해 쓰지 않았다(12-22).
- 12-22 #677 뒤: "편집 단추 자리 그대로" 두 시험은 `settledBoxOf`로 잰다(글꼴 준비 뒤 150ms 사이 두 번 같은 값). 단추 줄이 방 아래 흐름 안이라 위쪽 배치가 끝나기 전에 재면 몇 px 다르다(webkit-390 병렬에서 8.4px 한 번). 멈춘 값끼리 비교라 실제 자리 옮김은 그대로 잡힌다.

## 12-22 #691: 안내 말풍선 한 번 재생·멈춤 단추 조건·쓰기 안내 숨김

명세: flows 11 "안내 말풍선의 한 번 재생 (12-22 #691)", "쓰기 안내 숨김 (12-22 #691)", 멈춤 단추 보이는 조건(목록 여럿만). 대표 원문 "a로 하고"(Q11-691a A), "이어보기/멈추기 버튼은, 내 아지트에서만, 말풍선 편집했고 여러개 있을 때 보이기". 새 시험은 `../azit-691/`.

바꾼 기존 테스트(acceptance-change):
- `mine.e2e.ts`: `empty_azit_guide_alternates_keepsake_guide_then_write_guide_forever` → `empty_azit_guide_plays_once_keepsake_guide_then_write_guide_and_stays_on_the_write_guide`(①→② 한 번 뒤 쓰기 안내에 섬).
- `pause.e2e.ts`: `pause_badge_is_shown_when_the_bubble_moves_{id}` → `pause_badge_is_shown_when_there_are_two_or_more_bubbles_{three-bubbles,two-bubbles}`(안내 말풍선 두 줄을 뺌, `../azit-691/play.e2e.ts` `pause_button_is_absent_…`가 대신). `the_guide_bubble_has_nothing_on_it_and_the_room_shows_the_pause_and_edit_buttons` → `the_guide_bubble_has_nothing_on_it_and_the_room_shows_only_the_edit_button`. 지움: `the_write_guide_bobs_until_the_badge_is_pressed_and_bobs_again_after_resume`, `the_badge_itself_does_not_bob_with_the_guide`, `pausing_the_two_guides_stops_both_the_text_change_and_the_bob`(안내 말풍선에 멈춤 단추가 없다). `while_badge_paused_clearing_all_stands_the_guide_on_its_first_text_without_bob` → `while_badge_paused_clearing_all_hides_the_write_guide_leaves_the_keepsake_guide_standing_and_removes_the_pause_button`(멈춤 경계 12-22 줄, 다시 여럿 저장하면 ▶). `mouse_over_the_guide_holds_the_text_but_not_the_bob`: 흔들림을 재는 시간을 2.7초 → 2초(흔들림은 나타난 뒤 4.8초까지).
- `save.e2e.ts`: `saving_an_empty_list_clears_brings_the_two_guides_back_and_shows_the_cleared_toast` → `saving_an_empty_list_clears_shows_the_cleared_toast_and_leaves_only_the_keepsake_guide_standing`(0개 저장 = 쓰기 안내 숨김).
