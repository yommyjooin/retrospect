> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #193), 2026-12-09. 상태: 구현 전(모두 실패한다).

# 인수 테스트: 클라이언트 보고 (`POST /client-reports`: 화면 보기, Web Vitals, 클라이언트 오류)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: 계약 `docs/architecture/contracts/client-reports.md`(요청 본문·종류 이름, 상한, `Content-Type`, 경로 틀, 거르기), `docs/architecture/web-client-auth.md` 2-6·4·5-2 4·6·7절, `docs/architecture/web-client-rules.md` 1-2("측정 요청", "오류 보고"), `docs/architecture/web-client.md` 1-2(경로)·1-3(CSP·`Referrer-Policy`), `contracts/events-and-logs.md` "요청 id". 계약과 `web-client-auth.md`가 다르면 계약을 따랐다(아래 "정한 것").

## 실행

| 명령(`web/`)                                                                 | 하는 일                                                                    |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `npm run test:e2e -- tests/acceptance/client-reports`                        | 이 폴더의 e2e 전부(데모 경로를 켠 빌드 `build-demo/`를 `preview`로 띄운다) |
| `npm run test:e2e -- tests/acceptance/client-reports --project chromium-390` | 한 프로젝트만                                                              |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=<chrome 경로>`. 다른 작업 폴더와 같이 돌리면 `PW_PORT=<포트>`.
- `playwright.config.ts`의 `testMatch`(`acceptance/**/*.e2e.ts`)가 이 폴더를 줍는다. 설정 파일은 고치지 않았다.
- CI: `web-e2e` 작업의 `playwright test --list` 검사 목록에 이 폴더 e2e 다섯 파일이 있어야 한다: `transport`, `page-view`, `errors`, `api-errors`, `web-vitals`(PM·frontend-dev).
- Vitest는 없다. 거르기·자르기 함수 이름을 강요하지 않으려고 보고 요청으로 본다.

## 테스트 방식

- 서버를 띄우지 않는다. `fake-api.ts`가 `context.route`로 API 주소(`VITE_API_BASE_URL`, 없으면 `https://api.retro.dogu.im`)의 모든 요청을 받는다. MSW에 기대지 않는다(운영과 같은 빌드).
- 가짜 API의 모양:
  - `POST /client-reports`: 본문(UTF-8 원문, 바이트 수, JSON), 요청 헤더(`allHeaders`, 쿠키 포함)를 `api.reports`에 모으고 언제나 `204`, 본문 없음. 사전 요청(OPTIONS)은 `api.reportPreflights`로 센다.
  - 그 밖: `GET /auth/me`(로그인 전 `401`), `GET /invites/{code}`(코드 `7K3M-Q9TD` 하나만 `200`, 나머지 `404`), 로그인 뒤 `GET /invites/{code}/summary`·`/answers`·`GET /me/profile`·`GET /seasons`. 모르는 경로는 `404`. `api.on('GET /invites/{code}', …)`로 덮는다(`status`, `body`, `abort`로 끊김).
  - 모든 응답에 새 `X-Request-Id`(소문자 16진수 32자)를 주고 `Access-Control-Expose-Headers`에 넣는다. 준 값은 `api.requestIds`.
  - 페이지보다 먼저 `fetch`를 감싸 `/client-reports`로 가는 요청의 `method`·`credentials`·`keepalive`를 적고, `navigator.sendBeacon` 호출을 적는다.
- 화면을 떠나는 순간(`helpers.ts` `hide`): `document.visibilityState`를 `hidden`으로 바꾸고 `visibilitychange`(bubbles)와 `pagehide`를 보낸다. 실제로 다른 주소로 가면 Playwright가 그 순간의 keepalive 요청을 가로채지 못해서(12-09 확인) 쓰지 않는다. 보고는 `hide` 전이든 뒤든 나가도 된다. 테스트는 `hide` 뒤에 모은 것을 본다.
- 오류를 일으킬 데모 경로가 없어 `page.evaluate`로 `setTimeout` 안에서 `throw`(→ `onerror`)하거나 `Promise.reject`(→ `unhandledrejection`)를 만든다. SvelteKit `handleError`(`handle_error`)는 보지 않는다.
- 모든 보고 요청에 `expectContractShape`: `POST`, 주소가 정확히 `<API>/client-reports`, 본문 16384바이트 이하, 최상위 키는 `platform`·`build`·`signed_in`·`items`만, `platform` `"web"`, `build`는 "build 모양" 둘 중 하나(`^[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,7}$` 또는 `^(?=[0-9]*[a-f])[0-9a-f]{7}$`, #209), `signed_in`은 있으면 bool, `items` 1–20개, 항목 키는 종류별 계약 키만, `route`는 경로 틀 모양(조각이 글자 그대로거나 `[이름]`) 또는 `"unknown"`, `web_vital`은 이름 다섯 중 하나·유한 수 0–3600000, `error`는 `source` 넷 중 하나·`message` 500글자·`stack` 4096글자 이하(코드 포인트)·`api`면 `api_route`(서버 경로 틀 모양)·`status` 0–599 정수·`request_id`는 있으면 32자 16진수.
- 표식(`expectNoMarkers`): 보고 원문 어디에도(대소문자 무시) 실제 초대 코드(`7K3M-Q9TD`, `7K3MQ9TD`), 쿼리·해시 글, 번호·인증번호·`Bearer` 값·긴 토큰, 응답 본문 글, 세션 쿠키 값이 없다.
- 쿠키 테스트는 API 출처에 `__Host-session` 쿠키를 넣고, 세션 API 요청에는 실리는지(대조군) 보고 요청에는 없는지 본다.

## 정한 것(명세가 열어 둔 것)

| 무엇           | 정한 값                                                                               | 근거                                                        |
| -------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 최상위 키      | 계약의 넷만. `web-client-auth.md` 7-1 2의 "시각"은 보내지 않는다                      | 계약 "요청 본문"(시각 키 없음, 모르는 키는 서버가 버림)     |
| `Content-Type` | `text/plain`으로 시작, 사전 요청 없음                                                 | `web-client-auth.md` 5-2 4(결정), 계약 "Content-Type"(권장) |
| `signed_in`    | 없어도 된다. 있으면 로그인 전 `false`, 뒤 `true`                                      | 계약(선택 키)                                               |
| `request_id`   | 없어도 된다. 있으면 그 실패 응답의 `X-Request-Id`                                     | 계약(선택), 7-1 1 "경로 모양과 상태만"                      |
| 스택 상한      | 4096 **글자**(코드 포인트). 바이트로 자르면 더 짧아도 통과(1000글자 넘게만 남으면)    | 계약 "상한"(글자), 7-1 3은 "4KB"                            |
| 화면 보기      | 시트 열기(shallow 기록)와 `replaceState`는 새 화면이 아니다. SPA 이동은 화면마다 하나 | 6절 "한 화면에 한 번"                                       |
| 4xx·401        | 오류로 보내지 않는다                                                                  | 7-1 1(5xx·네트워크 실패)                                    |
| 같은 오류      | 같은 함수에서 같은 메시지로 던진 것(메시지·스택 같음)                                 | 7-1 5                                                       |
