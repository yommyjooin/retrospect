> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 세션, CORS·CSRF, 측정, 오류 수집, 서버 몫

- 이슈 #35, 2026-12-05 frontend-dev. 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다. 이 문서는 `web-client.md` 4절을 옮겨 왔다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".
- 대표 결정 원본: `web-client-rules.md` 5절 D-1(웹 세션), D-2(앱 토큰), D-5(연출 봄), D-6(측정), D-9(오류 수집).

## 1. 웹 세션 결정 (결정 12-05 D-1: W5)

### 1-1. 부딪쳤던 것

- `docs/product/requirements/auth.md` 37행 "세션 전달": "웹은 SvelteKit 서버가 토큰을 자기 httpOnly 쿠키에 둔다." 이 문장은 W5로 고쳤다(적용 12-05, PM이 planner 초안을 커밋).
- 결정(overview.md 로드맵 3): 웹은 adapter-static SPA다. `hooks.server.ts`가 없다. 그래서 위 문장대로 할 수 없었다.
- 지금 계약 auth는 토큰을 `POST /auth/otp/verify` 응답 본문으로 주고 `Authorization: Bearer`로만 받는다. 토큰은 발급 + 30일에 끝난다(절대 만료).
- 선택지 W1–W5의 장단점은 ADR 0009 "선택지"에 있다.

### 1-2. 결정

- 결정(대표 12-05, D-1): W5. 웹 세션은 API가 주는 쿠키다. 쿠키는 `HttpOnly`, `Secure`, `SameSite=Strict`다(대표 12-06, #80 계약 `contracts/auth.md` "웹 세션").
- 결정: 브라우저 JS는 세션 토큰을 읽지 않는다. 웹은 토큰을 저장하지 않는다.
- 결정: 앱(Capacitor)은 `Authorization: Bearer` + Keychain/Keystore다(D-2, 3절).
- 결정: 서버는 쿠키와 Bearer를 둘 다 받는다(8절 서버 몫).
- 결정(조건): 웹과 API는 같은 사이트다. 웹은 `retrospect.dogu.im`, API는 `api.retrospect.dogu.im`이다(대표 12-05, D-3. 주소는 12-21 #658, #665, 12-22 #668에서 바꿈). `dogu.im`은 대표가 가진 도메인이고 다른 서비스가 없다(같은 사이트에 남의 코드가 없음).
- 근거(대표·PM이 준 것):
  1. RFC 10017(BCP 212, 2026-08). 개인정보를 다루는 앱에 서버 쪽 쿠키 세션(BFF 계열)을 권한다. 같은 도메인 앱은 서버 쪽 쿠키 세션 상태를 쓰라고 한다.
  2. `localStorage`는 그 출처의 악성 스크립트가 읽는다. OWASP HTML5 Security Cheat Sheet는 세션 식별자를 `localStorage`에 두지 말라고 한다.
- 가정: frontend-dev는 이 작업에서 RFC 10017 원문을 열지 못했다(네트워크 막힘). 인용 문장은 PM 브리핑을 옮긴 것이다.
- 다시 볼 조건: API를 웹과 다른 사이트(다른 등록 도메인, Cloud Run 기본 주소 등)에 두게 되면 이 결정을 다시 본다. 이유: 다른 사이트 쿠키는 브라우저가 막는다(Safari 등).

## 2. 웹 세션 규칙

### 2-1. 쿠키 (서버가 정한다, 웹이 기대는 값)

| 속성 | 값 | 이유 |
|---|---|---|
| `HttpOnly` | 켬 | JS가 읽지 못한다 |
| `Secure` | 켬 | HTTPS로만 보낸다 |
| `SameSite` | `Strict`(결정 12-06) | CSRF 줄이기(5절). 웹과 API가 같은 사이트라 `fetch`에는 실린다 |
| 만료 | 세션 `expires_at`과 같다. 최대 30일. 늘어나지 않는다 | 계약 auth 절대 만료 |
| `Domain` | 추천: 두지 않는다(API 호스트 전용) | 웹 정적 출처(Cloudflare)로는 쿠키가 가지 않는다 |
| `Path`, 이름 | 추천: `Path=/`, 이름 앞에 `__Host-` | `__Host-`는 `Secure`·`Path=/`·`Domain` 없음을 브라우저가 강제한다 |

### 2-2. 로그인 상태

- 웹은 로그인 여부를 메모리에만 둔다. 기기 저장소에 쓰지 않는다. 예외는 `hasLoggedIn` 하나다(#120, 대표 12-30): 이 브라우저에서 로그인한 적이 있다는 참 값만 두고 계정, 이름, 시각을 넣지 않는다. 첫 주소에서 세션 확인을 기다릴지 고르는 데만 쓰고, 로그인됐다는 근거로 쓰지 않는다. 적고 지우는 때는 `docs/design/flows/landing-120.md`.
- 앱이 시작할 때 웹은 `GET /auth/me`를 보낸다. 200이면 로그인, 401이면 로그인 전이다.
- 로그인(`POST /auth/otp/verify` 200)에 성공하면 메모리 상태를 켠다. 서버가 같은 응답으로 쿠키를 준다.
- 추천: 웹 로그인 응답 본문에 `token`이 없다(8절 서버 몫 1). 웹은 본문에 `token`이 와도 읽거나 저장하지 않는다.
- 적용(#89): `features/auth/state.svelte.ts`. `routes/+layout.ts`가 시작 때 `checkSession()`(`GET /auth/me`, 200이면 이어서 `GET /me/profile`)을 부르고 화면을 막지 않는다. 마당은 시즌 요청과 함께 이 확인을 기다린다. 상태는 `auth.status`(`unknown`·`out`·`in`), `auth.userId`, `auth.nickname`, `auth.icon`(메모리)뿐이다(#118). 인증번호 확인 200이면 `markLoggedIn(user.id)`가 닉네임을 다시 읽고 다른 탭에 `login`을 알린다. 요청이 401이면 `markLoggedOut()`(쓰던 글은 남는다). 다른 탭의 `login`은 `GET /auth/me`를 다시, `logout`은 상태를 끄고 쓰던 글을 지운다. 인수 테스트(`tests/acceptance/flow-01/login-hang.e2e.ts` "web session is a cookie")가 토큰이 기기 저장소·요청 헤더·주소에 없음, 모든 API `fetch`의 `credentials: 'include'`·`cache: 'no-store'`를 본다.

- 세션 세대(#485): `sessionEpoch()`(`state.svelte.ts`)는 새 세션이 생길 때만 1씩 오른다(`markLoggedIn`, `GET /auth/me`가 다른 user id로 로그인을 확인할 때). 로그아웃·401(`setOut`)에서는 오르지 않는다. 한마디(`features/answer` `CardComments`)가 요청을 보낼 때의 값을 기억했다가 401이 올 때 다르면 옛 세션의 늦은 401로 보고 무시한다(새 로그인을 끊지 않는다). 받아 둔 목록(시즌 탭·다이어리·내 아지트, `lib/api/list-cache.ts`)도 이 세대로 믿을 만한지 가른다: 로그아웃·401·새 세션에 비우고, 보낼 때의 세대와 다른 응답은 두지 않는다(`web-client.md` 3-1).

- 늦은 세션 확인 (#583, 2026-12-19 PM 명확화). 로그인 상태를 바꾸는 일은 일어난 순서대로 적용한다. 나중에 일어난 일이 이긴다.
  1. 상태를 바꾸는 일: 로그아웃(`markLoggedOut`: 요청의 401, 로그아웃 204, 계정 삭제 204, 다른 탭의 `logout`), 로그인(`markLoggedIn`), 세션 확인(`checkSession`·`recheckSession`의 `GET /auth/me` → `GET /me/profile`), 닉네임·아이콘 다시 읽기(`refreshProfile`).
  2. 세션 확인이나 다시 읽기를 보낸 뒤 그 응답이 오기 전에 로그아웃·로그인·새 세션 확인이 있었으면, 그 응답은 상태(`auth.status`, `userId`, 닉네임, 아이콘, 변경권, 로그인 방법)를 바꾸지 않는다. 로그인 알림(`emitLogin`, 다른 탭 `login`)도 보내지 않는다.
  3. 절대 일어나지 않는다: 로그아웃 뒤 새로고침 없이, 로그아웃 전에 보낸 `GET /auth/me` 200이나 `GET /me/profile` 200이 `auth.status`를 `in`으로 되돌리거나 닉네임을 다시 채움. 401을 받은 화면은 웹 첫 주소(`/`)로 가고(#561, flows 01-entry 12절 분기표) 그 뒤에 `/seasons`로 다시 가지 않는다.
  4. 절대 일어나지 않는다: 로그인 성공 뒤, 로그인 전에 보낸 세션 확인의 401이 상태를 `out`으로 바꿈.
  5. 로그아웃 뒤에 새로 보낸 세션 확인(다른 탭의 `login` 알림 등)은 그대로 적용한다. 그 응답이 200이면 다시 로그인 상태가 된다.
  6. 로그인(`markLoggedIn`)의 프로필 읽기가 새 세션 확인 때문에 버려지면(로그아웃 때문이 아님), 로그인은 그 새 확인이 끝날 때까지 기다린 뒤 끝난다. 그 확인 뒤 `auth.status`가 `in`이면 로그인이 성공한 것이다. 로그인 시트·카카오 로그인은 실패 문구를 보이지 않는다. 이 탭은 다른 탭에 `login`을 알린다. 새 확인이 이 로그인과 같은 계정을 확인하면 로그인 알림(`emitLogin`)은 꼭 한 번 간다(쓰던 글 주인 바꾸기, 다이어리 다시 읽기). 다른 계정을 확인하면 그 계정의 알림 한 번만 간다. 로그아웃 때문에 버려지면 로그인은 상태를 바꾸지 않고 끝난다(#583 QA R1, 2026-12-19 PM 명확화).
  7. 6의 기다림은 20초까지다(#600, 2026-12-19 PM, `frontend.md` "서버 오류·20초 시간 초과"와 같은 값). 기다림은 로그인이 새 확인을 기다리기 시작할 때부터 잰다. 확인이 다시 밀려 다른 확인을 기다려도 20초를 새로 시작하지 않는다. 20초 안에 `auth.status`가 `in`이 되지 않으면 로그인은 실패로 끝난다. 로그인 시트는 그 단계의 칸 아래에 그 밖 오류 한 줄 "잠시 뒤에 다시 시도해 주세요."(12-06 8차 28, `commonMessages.serverLine`, 지금 로그인이 끝나지 않을 때와 같은 문장)을 보이고, 카카오 로그인은 `'failed'`로 끝난다. 이 로그인은 로그인 알림(`emitLogin`, 다른 탭 `login`)을 보내지 않는다. 그 뒤에 늦게 끝난 그 확인은 5와 같이 그대로 적용한다(200이면 로그인 상태가 된다).
  8. 세션 확인·다시 읽기가 받은 401은 로그아웃(`markLoggedOut`)과 같다(#599, 2026-12-19 PM). 그 401 전에 보낸 다른 세션 확인·다시 읽기·로그인 프로필 읽기의 늦은 응답은 2와 같이 상태를 바꾸지 않는다. 그 401 자체가 2에 따라 버려진 응답이면 아무것도 바꾸지 않는다.
  9. 닉네임·얼굴을 바꾼 응답도 같다(#599). `POST /me/profile`(처음 짓기, `markProfile`), `PUT /me/nickname`(`markNickname`·`markNicknameChangeable`), `PUT /me/icon`(`markIcon`·`markIconChangeable`)을 보낸 뒤 그 응답이 오기 전에 로그아웃·로그인이 있었으면, 그 응답은 메모리의 닉네임·아이콘·변경권을 바꾸지 않는다. 새 세션 확인만 있었으면(로그아웃·로그인 없음) 이 문장은 정하지 않는다(새 확인이 프로필을 다시 읽어 결과가 같다). 화면의 그 밖 동작(토스트, 영역 잠김, 이동)은 이 문장이 정하지 않는다.
  10. 절대 일어나지 않는다: 로그아웃 뒤 다른 계정으로 로그인한 탭의 메모리에, 앞 계정이 보낸 요청의 늦은 응답으로 앞 계정의 닉네임·아이콘이 들어감.
  11. 로그인이 필요한 화면은 로그아웃을 바로 따라간다(#598, 2026-12-19 PM 기본값). 로그인이 필요한 화면의 목록은 flows 01-entry 12절 분기표의 줄 "다른 탭에서 로그아웃·계정 삭제"가 정한다(시즌 탭, 다이어리 두 화면, 더보기와 그 아래, 아지트 탭과 남의 아지트, 시즌 만들기·관리). 다른 탭의 `logout`·계정 삭제 알림으로 이 탭의 상태가 `out`이 되면 그 화면은 진행 중인 세션 확인을 기다리지 않고 바로 웹 첫 주소로 바꿔 넣는다(replace, 토스트 없음, 같은 줄). 시즌 만들기도 만들기용 로그인 시트를 열지 않는다(Q1-598a A, PM 기본값 12-19). 화면이 세션 확인을 기다리는 중("불러오는 중")이어도, 확인이 끝난 뒤여도 같다. 그 뒤 늦게 온 확인 응답은 2에 따라 버린다. 요청의 401은 이 문장이 정하지 않는다: 2-3 "`401 unauthorized`" 줄과 각 화면의 flows(#561, 시즌 만들기 중 401은 만들기용 로그인 시트, flows 01-entry 12절)를 따른다. 초대 마당(`/i/[code]`)처럼 로그인 없이 보는 화면은 이 문장의 대상이 아니다. 그 화면은 주소를 바꾸지 않는다. 그 화면의 모습은 13이 정한다.
  12. 세션 확인의 끝은 셋으로 나눈다(#609, 2026-12-20 PM, 이슈 #609 댓글 "범위를 넓힌다"). 세션 확인은 `checkSession`·`recheckSession`의 `GET /auth/me` → `GET /me/profile`이다.
     - 401: 로그아웃이다(8). `auth.status`는 `out`이 된다.
     - 세션 확인 실패: 응답 없음(네트워크 끊김), `5xx`, 20초(`SESSION_CHECK_TIMEOUT_MS`) 안에 끝나지 않음. 로그인했는지 모른다(flows 00-common-states 0-10 "세션 확인 실패"). `auth.status`를 `out`으로 바꾸지 않는다. 세대를 올리지 않고, 쓰던 글을 지우지 않고, 로그아웃 알림을 보내지 않는다. 화면은 "확인 중"과 "확인 실패"를 가를 수 있어야 한다(웹 첫 주소는 실패를 받으면 20초를 기다리지 않고 바로 웹 첫 주소 화면을 그린다). 20초 뒤에 늦게 온 그 확인의 응답은 그 사이에 로그아웃·로그인·새 확인이 없었으면 2·5와 같이 적용한다.
     - 중단: 페이지를 떠나거나(문서가 내려감) 화면이 요청을 취소해 응답 없이 끝남. 상태를 바꾸지 않고 세대도 올리지 않는다. 세션 확인 실패로도 보지 않는다. 화면은 그 결과로 움직이지 않는다. 문서가 살아 있는 채 브라우저가 요청을 멈춘 경우(`window.stop()` 등)처럼 웹이 중단과 끊김을 가를 수 없으면 확인 실패로 본다. 어느 쪽이든 로그인이 필요한 화면은 웹 첫 주소로 가지 않는다(#609 test-designer 모호점 1, PM 12-20 명확화).
     - 20초 뒤 늦은 응답의 화면: 웹 첫 주소는 상태를 따른다(`in`이면 1-C 분기표 "로그인한 사람" 줄대로 시즌 탭). 오류 상태를 보이는 다른 화면은 상태가 `in`이 되어도 "다시 시도하기"를 누를 때까지 그 오류 상태를 둔다. 상태가 `out`(401)이 되면 웹 첫 주소로 간다(PM 12-20 명확화, 모호점 5).
     - 20초 시계는 `page.clock`으로 움직일 수 있는 `setTimeout` 계열로 잰다(`AbortSignal.timeout`을 쓰지 않는다. 인수 테스트가 시계를 흘려 확인한다).
     - 화면(flows 01-entry 1-C "세션 확인 실패와 다른 탭 로그아웃" 절): 웹 첫 주소는 1-C 분기표 "세션 확인 실패" 줄(웹 첫 주소 화면)을 그린다. 로그인이 필요한 화면(11의 목록)은 웹 첫 주소로 가지 않고 그 화면의 오류 상태(한 줄 + "다시 시도하기" 등, 같은 절의 표)를 보인다. 시즌 만들기는 만들기용 로그인 시트를 열지 않는다. 초대 마당은 로그인 전 모습을 보인다(Q1-609a A). "다시 시도하기"는 세션 확인부터 다시 한다: 로그인함 → 그 화면을 불러온다, 401 → 웹 첫 주소, 다시 실패 → 같은 오류 상태.
     - 확인 실패 상태에서 로그인이 필요한 동작(웹 첫 주소 "로그인", 마당 "남기기"·"질문 보태기", 공개 후 읽기 시트 "이미 답을 남겼다면 로그인")은 로그인 시트를 열기 전에 세션을 다시 확인한다. 로그인함 → 시트 없이 그 일, 401 → 로그인 시트, 다시 실패 → 그 동작의 끊김 규칙(같은 절 "세션 확인 실패 × 로그인이 필요한 동작" 표).
     - 세션 확인 중(`unknown`, 실패 아님)에 같은 동작을 누르면 로그인 시트를 열기 전에 도는 확인이 끝나기를 기다린다(도는 확인이 없으면 새로 확인한다. 도는 확인이 있으면 `GET /auth/me`를 더 보내지 않는다). 로그인함 → 시트 없이 그 일, 401 → 로그인 시트, 실패 → 그 동작의 끊김 규칙(다시 확인을 더 보내지 않는다). 기다림에 새 20초 시계를 걸지 않는다(flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작", #626, planner 12-21).
     - 로그인이 필요한 화면이 같은 라우트에서 주소 인자만 바뀌어 다시 쓰일 때(`/i/A/manage`→`/i/B/manage`, `/diary/A`→`/diary/B`, `/azit/x/A`→`/azit/x/B`)도 새로 연 화면으로 본다. 새 인자로 다시 불러오고 앞 인자의 내용을 남기지 않는다. 앞 주소의 늦은 결과(확인·불러오기·401)는 새 주소에서 이동·그리기를 하지 않고, 401은 지금 주소 기준으로 따른다. 인자가 그대로면 다시 부르지 않는다(#625, PM 12-21).
     - 절대 일어나지 않는다: 끊김·`5xx`·20초 시간 초과나 중단 때문에 로그인이 필요한 화면이 웹 첫 주소로 감. 중단 때문에 상태가 바뀜.
  13. 로그인 없이 보는 화면은 로그아웃을 따라 모습을 바꾼다(#607, 2026-12-20 PM). 초대 마당(`/i/[code]`)에서 `auth.status`가 `out`이 되면(다른 탭의 `logout`·계정 삭제 알림, 요청의 401) 주소를 바꾸지 않고 같은 주소에서 로그인 전 모습으로 다시 그린다: flows 01-entry 1-A 분기표 "처음 온 사람" 줄과 같은 모습(머리 ← 없음, "관리" 없음, "{닉네임}(나)" 없음, 눈길·[함께한 사람]에 나를 주인으로 그리지 않음). 열린 시트·넘겨보기·한 장은 모두 닫는다(Q1-607a A, PM 기본값). 토스트 없음. 다만 로그아웃이 이 마당의 동작이 보낸 요청의 401이면 그 동작의 규칙이 먼저다(2-3 "401" 줄, flows 03-answer 3절). 한마디(넘겨보기 카드·한 장)의 401은 flows 07-after-reveal의 한마디 `401` 줄대로 웹 첫 주소로 replace하고, 마당은 그 이동을 기록 되돌리기로 덮지 않는다(QA 2차, PM 12-20). 남기기 등 글쓰기 동작의 401은: 글쓰기는 닫지 않고(쓰던 글은 남는다) 그 동작의 로그인 시트를 연다. 글쓰기가 열려 있으면 그 아래 시트(글쓰기를 연 시트)도 그대로 둔다(기록이 꼬이지 않게, PM 12-20 #609 구현 보고). 글쓰기가 없으면 그 밖의 열린 시트·넘겨보기는 닫는다(PM 12-20 명확화, 모호점 2). 질문을 보태거나 고치는 칸에 쓰던 글이 있으면 글쓰기처럼 열어 두고, 목록도 닫지 않는다(PM 12-30). 마당에서 닉네임 저장이 401이면 로그인 시트는 처음 단계로 남는다(PM 12-29). 겹치는 경우(PM 12-30): ① 한마디 쓰기·지우기·숨기기를 누르고 넘겨보기나 읽기 시트를 닫았으면 그 화면을 떠난 것이다. 그 뒤 처음 온 401은 웹 첫 주소로 보내지 않고 마당의 로그인 전 모습이 된다. ② 답 글쓰기가 열려 있거나 남기기가 도는 중이면 어느 요청의 401이든 글쓰기와 쓰던 글이 남고 화면을 옮기지 않는다. ③ 질문 칸에 쓰던 글이 있으면 다른 탭의 로그아웃을 안 때도 요청의 401과 같다. ④ 그때 "다시 로그인해 주세요."는 그 칸의 실패 문장 자리(role=alert)에 선다. 로그인이 풀린 것을 아는 동안 "추가하기"·"저장"은 요청을 보내지 않고 글과 문장이 남으며 문장을 다시 알린다. ⑤ 로그인 시트가 떠 있고 글쓰기가 없으면 그 아래 읽기 시트·넘겨보기는 닫히고, 로그인 시트를 닫으면 마당의 로그인 전 모습이다. ⑥ ③으로 목록과 글이 남은 뒤 다른 탭에서 로그인하면, 다른 계정이면 글을 지우고 목록을 닫는다. 같은 계정이면 글을 두고 "다시 로그인해 주세요."만 지우며 다시 보낼 수 있다. 계정이 확인되기 전에는 보내지 않는다. 답 글쓰기 × 다른 탭의 로그아웃은 14 그대로다(② 는 요청의 401만). 글쓰기가 남아도 그 아래 넘겨보기·읽기 시트의 남의 답 본문과 한마디는 화면(DOM)에 남지 않는다. 예외: 혼자 시즌의 마당은 로그인 전 모습이 없다. 같은 주소에서 링크 오류 화면(1-4)이 된다. 글쓰기 동작의 401이면 글쓰기가 열린 동안은 글쓰기와 로그인 시트를 두고, 로그인하지 않고 글쓰기를 닫으면 링크 오류 화면이 된다(Q1-754a A, PM 결정 12-25 #754, flows `login-change-754.md` "일어난 일" 8·10). 절대 일어나지 않는다: 로그아웃 뒤 새로고침 없이 그 마당에 앞 계정의 닉네임이 "(나)"로 남음.
  14. 다른 탭 로그아웃은 이 탭의 쓰던 글도 지운다(#605, Q3-598b A, PM 기본값 12-19, 대표가 뒤집을 수 있음). 다른 탭의 `logout`·계정 삭제 알림을 받으면 이 탭은 기기의 쓰던 글(`draft:*`)을 모두 지우고(2-3 로그아웃 줄과 같음), 열린 글쓰기는 닫는다(flows 03-answer 3절). 그 뒤 이 탭은 그 글을 기기에 다시 저장하지 않는다. 절대 일어나지 않는다: 다른 탭 로그아웃 뒤 이 탭의 입력·저장 타이머 때문에 앞 계정 id가 붙은 `draft:*`가 다시 생김.
  15. 떠난 화면의 늦은 401은 그 화면 몫의 이동을 하지 않는다(#612, 2026-12-20 PM). 화면이 보낸 요청(세션 확인이 아닌 요청도)의 401이 그 화면을 떠난 뒤에 오면, 상태는 로그아웃(`markLoggedOut`)이 되지만 떠난 화면이 하려던 이동(주소 바꾸기, 시트 열기·닫기)은 하지 않는다. 지금 화면은 자기 규칙대로 따른다: 로그인이 필요한 화면이면 웹 첫 주소로 replace(11과 같음, 토스트 없음), 웹 첫 주소면 열린 로그인 시트를 닫지 않는다, 초대 마당이면 13. flows 12-more 계정 삭제 "그만두기·←로 떠난 뒤 늦게 온 응답" 줄(더보기로 떠난 뒤 401이면 웹 첫 주소)과 같은 결과다. 그 요청을 보낸 뒤 새 세션이 생겼으면(`sessionEpoch()`가 다름: 로그아웃 뒤 다른 계정·같은 계정으로 다시 로그인) 그 401은 옛 세션 것이므로 상태도 바꾸지 않는다(위 "세션 세대", 10과 같은 이유. #609 QA 권고 1, PM 12-20).
  - 고른 방법: 앱 상태(`state.svelte.ts`)에 상태 세대를 둔다. 위 1의 로그아웃·로그인·새 세션 확인이 세대를 올리고, 세션 확인과 다시 읽기는 응답을 받을 때마다 보낼 때의 세대와 비교한다. `sessionEpoch()`(새 세션에만 오름)과 다른 값이다.
  - 적용(#583): `state.svelte.ts`의 비공개 `stateGen`. `markLoggedOut`·`markLoggedIn`·`check`(시작)가 올리고, `check`는 `GET /auth/me` 응답 뒤, `readProfile`(`refreshProfile`·`markLoggedIn`·`check` 안)은 응답 뒤에 보낼 때의 값과 비교한다. 다르면 상태와 `emitLogin`을 바꾸지 않는다. 새 공개 이름은 없다. 계약 6: `markLoggedIn`은 프로필 읽기가 버려지면 로그아웃 세대(`logoutGen`, `markLoggedOut`만 올림)를 본다. 같으면(새 확인 때문) 그 확인(`checking`)이 끝날 때까지 기다린 뒤, `auth.status`가 `in`이면 같은 계정일 때 `emitLogin`을 한 번 보내고 다른 탭에 `login`을 알린다. 다른 계정이면 그 확인이 이미 `emitLogin`을 보냈다. 로그아웃 때문이면 상태를 바꾸지 않고 끝난다. 웹 첫 주소(`routes/+page.svelte`)는 다른 탭 로그인 알림의 시트 닫기와 로그인 끝(`done`)의 시트 닫기를 `sheetClosing`으로 한 번만 하게 한다.
  - 적용(#598 #599 #600): `state.svelte.ts`. 7: `markLoggedIn`의 새 확인 기다림에 `SESSION_CHECK_TIMEOUT_MS`(20초) 시계를 한 번만 건다. 넘기면 알림 없이 끝나고(`auth.status`가 `in`이 아니라 시트·카카오가 실패로 본다), 그 확인이 늦게 `in`을 만들 때 `emitLogin`을 한 번 보낸다. 8: 확인·`readProfile`의 401은 `markLoggedOut`을 부른다. 9·10: 새 공개 이름 `authGeneration()`(로그아웃·로그인에서만 오름, 새 확인은 올리지 않음). `saveProfile`·`changeIcon`·`changeNickname`이 보내기 전의 값을 결과 `sentAt`에 싣고, `markProfile`·`markIcon`·`markNickname`이 마지막 인자 `sentAt`이 지금 값과 다르면 아무것도 바꾸지 않는다. 11: `auth.tabLogouts`(다른 탭 `logout` 알림을 따라갈 때만 오름)를 `routes/+layout.svelte`가 보고, 지금 주소가 로그인이 필요한 화면(`/seasons`·`/diary`·`/more`·`/azit` 아래, `/i/{코드}/manage`)이면 `/`로 replace한다. 이 탭의 로그아웃·계정 삭제와 요청의 401은 이 길이 아니다. 세션 확인을 기다린 뒤 이동하는 화면 11개(`/seasons`, `/seasons/new`, `/diary`, `/diary/[seasonId]`, `/more`, `/more/profile`, `/more/delete`, `/azit`, `/azit/[nickname]`, `/azit/[nickname]/[code]`, `/i/[code]/manage`)는 `routes/session-here.ts`의 `stayingHere()`(새 공개 이름: 부를 때의 주소를 잡고, 나중에 "아직 이 주소인가"를 돌려주는 함수를 준다. 화면이 `const here = stayingHere(); await checkSession(); if (!here()) return;`로 쓴다. 주소는 `untrack`으로 읽고, 기다림은 도우미 안이 아니라 화면이 한다)가 false이면 아무것도 하지 않는다. 늦은 확인 결과로 이동하거나 웹 첫 주소의 시트·마당을 닫지 않는다 (QA 2차 R2). `loadEditProfile`(`GET /me/profile`)도 보내기 전 `authGeneration()`을 `markIcon`·`markNickname`·`markNicknameChangeable`에 넘긴다. `check()`가 다른 계정을 확인하면 `identityGen`도 올린다. 7의 20초 시계는 `finally`에서 지운다.
  - 적용(#605 #607 #609 #612): `state.svelte.ts`. 세션 확인(`check`)의 끝을 셋으로 나눈다. 401은 `markLoggedOut`, 끊김·5xx·20초는 새 공개 이름 `auth.checkFailed`(`status`는 `unknown` 그대로, 세대·쓰던 글·알림 그대로)를 올린다. 화면은 `unknown && !checkFailed`를 "확인 중", `unknown && checkFailed`를 "확인 실패"로 가른다. 중단(`AbortError`, `pagehide` 뒤의 끊김, `pageshow`에서 풀림)은 아무것도 하지 않는다. `/auth/me` 뒤 `/me/profile`이 끊김·5xx여도 확인 실패다. 20초 시계는 `check()` 안의 `setTimeout`이다. 20초가 되면 실패로 올리고 화면의 기다림(`checkSession`·`recheckSession`이 돌려주는 약속)만 놓는다. 확인 자체는 계속 돌아 늦은 응답은 세대가 같으면 적용한다. `markLoggedIn`의 기다림(7)과 다른 탭 로그인 알림의 다시 확인은 확인 자체를 기다린다. 새 공개 이름: `settleSession()`(화면이 열릴 때. 앞 확인이 실패였으면 새로 확인한다. 예외는 하나: 앱이 시작할 때 아무 화면도 기다리지 않고 보낸 첫 확인(`checkSession`)의 실패를 아직 어떤 화면도 받지 않았으면, 늦게 붙은 첫 화면은 그 실패를 그대로 받아 오류 상태를 보인다(새 확인으로 덮지 않는다, CI 경쟁). 화면이 기다린 확인과 `recheckSession`이나 다른 탭 로그인 알림(`watchSessionChanges`가 `check(true)`를 직접 부름)이 시작한 확인(다시 시도하기, 시트 전 다시 확인, 다른 탭 로그인)의 실패는 늘 받은 것으로 본다. 같은 확인의 실패가 두 번 와도(20초 시간 초과 뒤 늦은 끊김) 받은 것을 되돌리지 않는다. 구현: 확인마다 시작한 쪽 표시 `{ screen, failed }`, 첫 실패 때 `failureSeen = screen`. QA 4·5차), `routes/session-gate.svelte.ts`의 `SessionGate`(로그인이 필요한 화면 11개의 `ready`·`failed`·`run(retry)`. 옵션 `initialReady`: 이미 로그인 상태면 처음부터 그린다(다이어리 시즌 안·남의 아지트 시즌 안, #544 돌아올 때 스크롤 자리). 오류 상태에서 늦은 401이면 "/", 다른 탭 로그인이면 그 화면을 불러옴). 오류 상태는 `SeasonTab`·`MyAzit`·`AzitRoom`·`DeleteAccount`의 `blocked` 속성과 `Offline`(다이어리·더보기·시즌 만들기·아지트 시즌 안·시즌 관리)이다. `/more/profile`은 확인 실패면 `/more`로 replace하고 더보기가 오류 상태를 그린다. 웹 첫 주소(`routes/+page.svelte`)는 자체 20초 타이머 없이 `checkFailed`를 보고 바로 웹 첫 주소 화면을 그리며, "로그인"은 `Landing`의 `beforeLogin`으로 시트 전에 다시 확인한다. 마당(`routes/i/[code]/+page.svelte`)은 "남기기"(`act`)·읽기 시트 로그인(`pressReadLogin`)에서 `checkFailed`면 다시 확인하고, `in`→`out`이면 `showLoggedOutLook`으로 같은 주소에서 로그인 전 모습(13)을 그린다. 마당 동작의 요청 중(`actionInFlight`)이면 데이터만 비우고 글쓰기·시트는 그대로 둔다. 다른 탭 로그아웃이면 글쓰기도 닫는다(14, 쓰던 글은 기존 `onLogout → clearAll`). 화면의 `unauthorized()`는 `markLoggedOut()` 뒤 `stayingHere()`가 true일 때만 이동한다(15). `SeasonTab`·`MyAzit`은 낡은 요청의 401도 `onunauthorized`로 알린다. 마당 "질문 보태기"는 웹에 아직 없다. 인수 테스트 `tests/acceptance/auth-check-failure/`.
  - 적용(#609 QA 1차): 마당 `act()`·`pressReadLogin()`은 `checkFailed`일 때 다시 확인하고, 다시 확인도 실패(`status`가 `unknown` 그대로)하면 로그인 시트를 열지 않는다. `act()`는 남기기 실패 띠(`failedBand`, 글 그대로), `pressReadLogin()`은 `ActionToast`(끊김 문구 + "다시 시도하기")를 보인다. 15 끝 문장: `lib/api/result.ts`의 `send`는 요청을 보내기 전에 `sessionEpoch()`를 잡고(`lib/api/session-epoch.ts`, 새 공개 이름 `setSessionEpochReader`, `features/auth/session.ts`의 `startSession`이 건다), 401이 왔을 때 값이 바뀌었으면(새 세션) 그 401을 401로 주지 않고 `{ ok: false, status: 0, error: 'stale_session' }`으로 돌려준다. 그래서 `send`를 쓰는 모든 요청에서 새 세션 뒤 옛 요청의 401은 상태를 바꾸지 않는다. 한마디(`features/answer/comments.svelte.ts`)는 `stale_session`을 받으면 아무것도 하지 않는다(위 "세션 세대" #485의 "무시"를 지킴, QA 2차 PM (나)). 다른 화면은 이 응답을 끊김으로 보고 끊김 줄·토스트를 보일 수 있다(새 로그인은 끊지 않는다, 드묾). 클라이언트 오류 보고는 보내지 않는다.
  - 적용(#623 #625 #626): 세션 확인 중 눌림은 `state.svelte.ts`의 `awaitRunningCheck()`(도는 확인 `running`을 새 요청 없이 기다림, 없으면 `recheckSession()`)와 `isCheckRunning()`을 쓴다. 끝은 `'in' | 'out' | 'failed'`다(확인의 `lost` 표시가 상태가 `unknown`이 아니어도 실패를 알린다). 마당은 `act()`와 `pressReadLogin()`에서 `unknown` 확인 중, 또는 로그인 전 모습에서 다른 탭 로그인의 다시 확인이 도는 중이면 먼저 기다리고, 실패를 다른 갈래보다 먼저 적용한다(띠·토스트). 기다리는 동안 `actionInFlight`로 확인의 401이 열린 시트를 닫지 않게 하고, 다른 탭 로그아웃·글쓰기 닫음이면 아무것도 하지 않는다. 시즌 관리 `/i/[code]/manage`의 401(확인·요청)은 `unauthorized()`가 `/`로 replace한다. `SessionGate`를 쓰는 라우트(관리, `diary/[seasonId]`, `azit/[nickname]`, `azit/[nickname]/[code]`)는 인자를 `$derived`로 읽고 효과가 그 값으로 다시 돌아 `stayingHere()`를 새로 잡고 `gate.run()`(관리는 `load`)을 다시 부른다. 값이 그대로면 효과가 다시 돌지 않는다.
  - 적용(#609 QA 2차): 한마디 401의 웹 첫 주소 이동(`followRequestLogout()`) 중에는(`features/auth`의 `leavingForFirstAddress()`) 마당의 `showLoggedOutLook`이 데이터만 비우고 `backToYard()`(기록 되돌리기)를 하지 않는다. 한마디(`comments.svelte.ts`)의 `fetch`·`send`·`confirmDelete`·`setHidden`은 `error === 'stale_session'`이면 아무것도 하지 않는다. 시험 `tests/acceptance/hanmadi/stale-session.e2e.ts`(회귀 막기).
  - 적용(#755 QA 8차): 요청을 낸 컴포넌트는 401 뒤에 갈 곳을 정하지 않는다(나중에 부를 콜백도 남기지 않는다). 로그인을 끈 뒤 `features/auth/after-logout.ts`의 `followRequestLogout()`이 응답이 온 때 떠 있는 화면을 따른다: 마당이 건 규칙(`setYardLogout`), 로그인이 필요한 화면(`needsLogin`, 레이아웃의 다른 탭 로그아웃과 같은 목록)이면 웹 첫 주소, 그 밖은 그대로. 떠난 마당의 쓰기가 로그아웃으로 끝나면 `YardData.write`가 결과를 버린다. 목록 GET의 401은 `send()`가 끄지 않으므로 한마디 부품이 먼저 `markLoggedOut`을 부른다.
  - 적용(#755 QA 9차): 쓰기를 보낸 화면이 응답 전에 떠났으면(다른 주소로 옮김. 돌아와도 떠난 것) "보낸 쪽이 옮긴다"(`auth.outByAction`)를 켜지 않는다. `send()`가 보낼 때의 화면을 적고(`setScreenMark`, 레이아웃의 `noteScreenChange`), 떠났으면 지금 화면이 정한다: 마당은 로그아웃을 보고 로그인 전 모습(열린 시트·넘겨보기는 기록까지 돌아간다), 로그인이 필요한 화면은 웹 첫 주소(`followLeftLogout()`). 계정 확인을 기다린 쓰기도 같다.
  - 적용(#754, flows `login-change-754.md`): `features/auth`의 `loginTicket()`(로그인 + 계정 id + 세션 세대, 아니면 `'anon'`)이 이 규칙의 표다. 로그인 알림은 `onLogin((userId, from) => …)`로 길(`this-tab`·`other-tab`·`check`)을 싣는다. 초대 마당의 계정 값(요약·내 답·남의 답)은 `features/yard/yard-data.svelte.ts`의 `YardData`가 받을 때의 표를 붙여 들고, 표가 지금과 다르면 로그인 전 모습으로 읽힌다(그래서 앞 계정 값을 비우는 코드가 없다). 늦은 응답은 `YardData`의 `commit`이 한 곳에서 버린다. 쓰기(남기기·고치기·나만 보기·지우기)는 `YardData.write`가 보낼 때와 응답 때의 표를 견준다: 다르면 화면·토스트·연출 없이 끝나고, 같은 계정이면 한 번 다시 받는다. 로그인이 바뀌면 효과 하나가 마당 값을 다시 받고(연출은 열지 않는다), 혼자 시즌은 마당만 다시 정한다(`reResolveMine`). 글쓰기의 글·열린 답의 주인이 지금 계정이 아니면(`onDraftsLogin`이 저장소 정리 뒤에 알린다) 글쓰기를 닫고 보내지 않는다. 보내기 직전에도 한 번 견준다(`DraftStore.ownerOfDraft`). 로그인 알림 `onLogin((userId, from, extra?) => …)`: 확인이 알게 된 길(`check`·`other-tab`)에서 이 탭이 로그인한 줄 알던 계정(확인 응답 직전 `status`가 `in`이고 `userId`가 있음)과 다른 계정이면 `extra.replaced`를 싣는다(앞 계정은 요약 응답이 아니라 `userId`를 바꾸기 직전 값이다). 마당은 14로 다룬다(알게 된 길과 상관없이 `showLoggedOutLook`과 같은 길): 글쓰기·시트·넘겨보기·보던 연출을 모두 닫고 새 계정의 요약으로 다시 받으며 연출을 새로 열지 않는다(다음 진입). 쓰기의 401로 세션을 잃은 줄 알던 탭(`lostSession`)은 이미 로그인 전 모습(15)이라 닫을 것이 없다. 연출은 사람이 마당 위에 연 기록이 아니라 이 화면이 되돌리는 기록(`unwinding`)이 비는 때만 열린다. 남기기가 성공하면 글쓰기를 바로 닫고 보내는 중(`busy`)을 푼다. 공개 뒤 연출을 봤는지 모르는 새 답은 마당으로 돌아간 뒤 요약을 받고, 마당이 그대로 비어 있을 때만 연출을 연다(사람이 다른 것을 열었으면 "남겼어요"만, 다음 진입에 연다). 로그인 효과의 요약이 끊김이면 "다시 시도" 토스트, 404면 링크 오류 화면이다(`YardData.lastSummary`).
  - 고르지 않은 방법: (가) `/auth/kakao`가 세션 확인을 기다린 뒤 삭제 요청을 보냄. 그 화면만 고친다. 다른 화면의 401(#561)에는 같은 경쟁이 남는다. (나) `AbortController`로 진행 중인 확인을 취소함. 응답을 받은 뒤의 `await`(확인과 프로필 읽기 사이)는 막지 못해 세대 비교가 다시 필요하다.

### 2-3. 끝나는 경우

| 경우 | 서버 | 웹 |
|---|---|---|
| 로그아웃(`POST /auth/logout`) | 세션을 무효로 하고 쿠키를 지운다 | 메모리 상태를 끈다. 쓰던 글(`draft:*`)과 `iconDraft`를 지운다(D-8) |
| 계정 삭제(`POST /me/delete` 204) | 세션을 무효로 하고 쿠키를 지운다 | 위와 같다 |
| `401 unauthorized` | 선택: 쿠키를 지우는 `Set-Cookie`를 함께 준다 | 메모리 상태를 끈다. 쓰던 글은 남는다. 그 화면의 일이 로그인이 필요하면 로그인 시트를 연다. 요청을 보낸 화면을 이미 떠났으면 그 화면 몫의 이동은 하지 않는다(2-2 15) |
| 세션 확인 실패(끊김·`5xx`·20초) | — | 끝나는 경우가 아니다. 상태를 `out`으로 바꾸지 않고 쓰던 글을 지우지 않는다. 화면은 2-2 12 |
| 30일 만료 | 쿠키와 세션이 함께 끝난다 | 다음 요청의 401로 안다 |

### 2-4. 탭 여러 개

- 사실: 쿠키는 같은 브라우저의 모든 탭이 나눠 쓴다.
- 추천: 로그인·로그아웃을 `BroadcastChannel`로 다른 탭에 알린다. 다른 탭은 `GET /auth/me`를 다시 보낸다.
- 알림을 못 받은 탭은 다음 요청의 401로 로그인 전이 된다. 쓰던 글은 남는다.
- 다른 계정으로 바뀐 것을 알면 쓰던 글 규칙(`web-client-parts.md` 2-5 "다른 계정으로 로그인")을 따른다.
- 알림을 못 받은 탭이 저장을 눌러도 다른 사람의 답·한마디·닉네임·시즌·삭제가 되지 않는다(#755). 로그인이 필요한 쓰기(`POST`·`PUT`·`PATCH`·`DELETE`, `/auth/*` 밖)는 **화면·시트를 연 계정**에 묶는다. 요청 헤더 `X-Account`에 그 계정 id를 싣고(계약 `contracts/auth.md` "요청한 계정 확인"), 서버가 세션 계정과 다르면 `409 account_changed`로 거절한다. 서버 앞에서 클라이언트도 먼저 막는다.
  - 묶음은 `AccountBinding`(`lib/api/account.ts`)이다. 규칙은 하나다: **비어 있으면 로그인이 확인된 때 한 번 채워지고, 채워진 뒤에는 바뀌지 않는다**(로그인 전에 쓰던 글을 로그인하고 남기는 길, #754·#757). 화면·시트는 열 때 `bindAccount()`로 지금 아는 계정에 묶는다. 계정을 모르면(세션 확인 중) 비어 있다가 첫 쓰기 때 확인이 끝난 계정으로 채워진다. 로그인 시트는 인증번호 확인이 끝난 계정으로 묶는다. 머무는 화면은 계정이 바뀌면 새로 만들어져 새로 묶이고(`SessionGate` `onSwitch: 'stay'`: 위 시트를 닫고 문이 잠깐 닫혔다 열린다), 마당은 로그인 알림마다 `followAccount`로 새로 묶는다. 그 위의 시트는 계정이 바뀔 때 닫힌다. 카카오 계정 삭제는 카카오로 떠나기 전 계정 id를 탭 저장소(`kakaoReturn.account`, 계정 삭제 때만)에 두고 돌아와 그 값으로 묶어 보내기 직전에 지운다(없으면 보내지 않는다).
  - 쓰기 `send()`는 `account: AccountBinding`을 꼭 받는다(타입이 강제한다: 빠뜨리면 컴파일이 안 된다). 예외는 이름으로 둘뿐이다: `GET`과 `/auth/*`(로그인 전·로그인 자체의 요청, `AccountlessPath`). 읽기 함수로 계정을 채우는 길은 없다. `send()`는 묶인 계정과 지금 계정(`setAccountSource`: 로그인이 확인된 때만 `auth.userId`)을 견준다. 같으면 보낸다. **다르면 요청을 보내지 않고** 거절 처리(아래)로 끝낸다. 지금 계정을 모르면(`userId` 없음: 세션 확인 중·확인 실패) 요청을 보내지 않고 세션 확인을 한 번 거친다: 계정을 알면 그 계정으로 견주고, 로그아웃이 확인된 때만 `401`(`{status:401, error:'account_changed'}`, 그 화면의 401 줄), 확인이 실패하면 `{status:503}`(보통의 서버 오류 줄, 쓰던 글은 그대로)이다. 서버의 401은 묶음을 바꾸지 않는다. 로그아웃은 `send()` 한 곳이 알린다: `X-Account`를 싣는 요청(로그인이 필요한 쓰기)의 401이 보낼 때의 세션 세대와 같으면 `features/auth`의 처리기(`setUnauthorizedHandler`)가 `markLoggedOut()`을 부른다. 화면은 그 화면의 일(시트, 이동)만 하고, 결과의 `endedSession`으로 자기 요청 때문에 로그인 표가 바뀐 것을 안다. **로그인이 꺼진 뒤 화면을 옮기는 쪽은 한 곳에서 정한다**: 끈 것이 사람이 누른 쓰기면(그 요청의 401, 또는 그 요청이 기다리는 계정 확인. `auth.outByAction`) 그 쓰기를 보낸 쪽이 옮기고, 마당의 로그아웃 모습은 데이터만 바꾼다. 아니면(다른 탭 로그아웃, 읽기의 401. 도는 쓰기가 있어도 같다) 마당이 열린 층을 닫는다. 한마디의 401도 그 요청이 로그인을 끈 때만 웹 첫 주소로 간다. 다른 요청이나 다른 탭이 먼저 껐으면 그 401은 버린다. `/auth/*`, `POST /client-reports`, 사람이 누르지 않은 쓰기(연출 본 기록)는 알리지 않는다. 읽기(`GET`)의 401은 읽은 화면이 다룬다. 상태가 로그인 전이면 지금 계정이 없어 위 규칙으로 보내지 않고, 상태가 아직 같은 계정이면 보낸다(다른 계정의 쿠키면 서버가 거절한다). 결과를 버리는 쓰기의 401이 뒤의 누름을 막지 않는다. 사람이 누르지 않은 쓰기(연출 본 기록)는 `quietRefusal`로 어긋나면 알림 없이 버린다. 같은 일을 또 적지 않게 `markLoggedOut()`은 이미 로그인 전이면 아무것도 하지 않는다(상태 세대가 올라 도는 확인의 응답이 버려지지 않게).
  - 묶음이 어긋났거나 거절(409)을 받으면 `send()`가 `features/auth`의 처리기(`setAccountChangedHandler`)를 부른다. 도는 세션 확인이 있으면 기다리고 없으면 한 번 보낸다. 거절이 여럿이어도 확인·이동·토스트는 한 번이다(처리 하나를 함께 기다린다). 결과는 `send()`가 이미 있는 갈래로 바꿔 돌려준다: 다른 계정 `{status:0, error:'stale_session'}`(옛 세션의 늦은 응답과 같은 조용한 갈래, 토스트 W-755a는 처리기가 `showNotice`로 한 번), 같은 계정·확인 실패 `{status:503, error:'account_changed'}`(그 화면의 서버 오류 줄, 토스트 없음), 401 `{status:401}`(그 화면의 401 줄). 다시 보내는 코드는 없다.
  - 마당 밖 화면은 `SessionGate`가 계정이 바뀐 것을 안 순간 문을 닫는다(`ready`가 같은 읽기에서 거짓): 앞 계정의 화면이 새 계정의 자료로 다시 그려지지 않는다. 화면 위에 쌓인 시트·글쓰기 기록 칸을 `page.state`가 비워질 때까지 하나씩 돌아간 뒤(칸 하나가 끝나면 `page.state`가 바뀌어 효과가 다시 돈다) 시즌 탭으로 replace한다. 뒤로 가기에 앞 계정의 화면이 남지 않는다. 나가는 동안 "나갈까요?" 확인(`beforeNavigate`)은 막지 않고(`leavingForAccount`), W-755a는 도착한 화면이 띄운다. 저장이 없는 보기 화면(시즌 탭·다이어리 목록·더보기)은 `onSwitch: 'stay'`로 머문다: 위에 쌓인 시트 기록 칸을 같은 방식으로 돌아가 닫고, 문이 잠깐 닫혔다 열려 화면이 지금 계정으로 새로 만들어진다(그 화면의 묶음도 새로 묶인다). 불러오는 사이 계정이 바뀌면 받은 자료는 앞 계정의 것이라 그리지 않는다: 문의 `onIn`이 끝났을 때 시작 때와 다른 계정이 확인되어 있으면 문을 열지 않고 시즌 탭으로 나가거나(머무는 화면은 다시 연다), 화면이 `accountMoved`로 직접 거른다(시즌 관리). 계정이 바뀌어 나가는 중에는 그 화면에서 연 시트를 그리지 않는다.
- 글쓰기를 열 때 기기의 비지 않은 글의 주인이 이 탭이 아는 계정과 다르면, 글을 보이지도 지우지도 않고 세션을 먼저 확인한다(마당 `verifyDeviceText`, 결과별 동작은 `docs/design/flows/login-change-754.md` "글쓰기를 열 때 기기의 글"). 내 답 고치기의 남은 글은 확인 뒤에도 Q3-479c A(`flows/03-answer.md`: 내 답 읽기를 열면 지움)를 따른다.

### 2-5. XSS 줄이기 (그대로 유지)

- 이유: 쿠키라 XSS가 토큰을 훔치지는 못한다. 그래도 페이지가 열린 동안 스크립트가 그 사람으로 요청을 보낸다. 웹의 제3자 스크립트는 방문 분석 비콘 하나뿐이다(12-22 #671, 목록 경로 `/`·`/privacy`에서만, 6절).
- 모두 코드로 확인한다(`web-client-rules.md` 1-2).
  1. CSP: `script-src 'self'`(+ SvelteKit 시작 스크립트 해시), `connect-src 'self' <API 주소>`(빌드 환경 변수 `VITE_API_BASE_URL`에서 만든다, #658), `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`.
  2. 확인한 사실(#84, SvelteKit 3.5.0): `csp.mode: 'hash'`이면 fallback `index.html`에 시작 스크립트 해시가 든 `<meta http-equiv="content-security-policy">`가 생긴다. meta는 `frame-ancestors`를 무시한다. 그래서 빌드 단계(`web/scripts/finalize-headers.mjs`)가 같은 해시를 `build/_headers`의 CSP 줄에 넣는다. 지시어 원본은 `web/csp.config.js` 한 곳이다. 앱(Capacitor)은 `_headers`가 없어 meta CSP만 쓴다.
  3. 적용(#84) 지시어: `default-src 'self'`, `script-src 'self'` + 해시, `style-src 'self' 'unsafe-inline'`(Svelte·Vite가 넣는 스타일, 스크립트 아님), `img-src 'self' data: blob:`(장면 굽기), `font-src 'self'`, `connect-src 'self' <API 주소>`(`VITE_API_BASE_URL`, #658), `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`(헤더만). 빌드는 글꼴을 `data:` URL로 넣지 않는다(`font-src 'self'`). 개발 서버만 `connect-src`에 `ws:`와 로컬 API 주소를 더한다.
  4. 제3자 스크립트를 싣지 않는다(측정·오류 보고 모두 우리 API, 6·7절). 예외(12-22 #671): 방문 분석 비콘(Cloudflare Web Analytics) 하나. 웹은 허용 목록(`/`의 로그인 화면, `/privacy`) 밖의 문서에 비콘을 싣지 않는다(6절, #787). CSP 예외는 `script-src` 비콘 파일 한 개와 `connect-src` `https://cloudflareinsights.com` 하나다. 광고·위젯도 넣지 않는다.
  5. `{@html}` 금지(`web-client.md` 2-3 lint). 사용자가 쓴 글(답, 닉네임, 한마디)은 글자로만 그린다.

### 2-6. 민감한 값 규칙

계약 auth "응답·로그에 나오지 않는다"를 클라이언트로 넓힌다. 번호 원문, 인증번호, 세션 토큰, 답 본문을 아래 어디에도 넣지 않는다.

1. 콘솔(`console.*`, 개발 빌드 포함).
2. URL(경로·쿼리·해시). 번호·인증번호는 요청 본문으로만 보낸다.
3. 오류 화면과 오류 보고(7절). 보내기 전에 걸러낸다.
4. 기기 저장소. 예외는 쓰던 글의 내 본문(`Draft.body`) 하나다. `hasLoggedIn`(2-2)은 민감한 값을 담지 않는 참 값이라 둘 수 있다. 앱의 `Token` 저장값은 `{ token, expires_at }`뿐이다. `user.phone`(가린 번호)도 넣지 않는다.
5. 측정·오류 보고로 보내는 주소. 실제 주소 대신 경로 틀을 보낸다: `/i/7K3M-Q9TD/write/<id>` → `/i/[code]/write/[questionId]`. 쿼리·해시는 보내지 않는다.

### 2-7. 로그인 방법 켜짐 (#649, 2026-12-21 대표 승인)

서버 계약 `contracts/auth.md` "`GET /auth/methods`". 웹은 켜진 로그인 방법의 버튼만 보인다.

1. 웹은 문서 하나(페이지를 새로 열 때까지)에서 `GET /auth/methods`를 한 번 보낸다. 앱이 시작할 때 세션 확인과 함께 보내고(로그인했든 아니든, 어느 주소로 열었든), 결과를 문서가 살아 있는 동안 쓴다. 결과를 기기에 저장하지 않는다.
2. 로그인 방법을 보이는 곳은 둘이다: 웹 첫 주소의 로그인 화면(`Landing`: "휴대폰 번호로 로그인", 카카오 버튼)과 로그인 시트의 처음 단계(`LoginSheet`, flows 04-login 4-1: "휴대폰 번호로 로그인", 카카오 버튼, 두 계정 안내 한 줄).
   - `phone: false`면 번호로 로그인하는 버튼(웹 첫 주소와 시트 처음 단계의 "휴대폰 번호로 로그인")을 그리지 않는다. (#649 모호점 1, PM 12-21)
   - `kakao: false`면 카카오 버튼을 그리지 않는다.
   - 두 계정 안내 한 줄(C-30a)은 둘 다 켜졌을 때만 그린다.
   - 둘 다 `false`면 버튼 대신 한 줄 "지금은 로그인할 수 없어요."를 그린다(대표 12-21). 웹 첫 주소와 시트 처음 단계가 같다. 다른 동작(다시 시도하기 등)은 없다.
3. ~~결과를 받기 전에는 로그인 방법 버튼, 두 계정 안내 한 줄, 둘 다 꺼짐 문장을 그리지 않는다(켰다가 숨기는 깜박임 없음, #649 모호점 4). 그 자리는 비워 두고 화면의 다른 부분은 그대로 그린다.~~ 결과를 받기 전에는 카카오 버튼만 그린다. 바로 누를 수 있다(대표 12-30 #120). 번호 버튼, 두 계정 안내 한 줄, 둘 다 꺼짐 문장은 결과 뒤에 그린다. 화면의 다른 부분은 그대로 그린다. 결과는 20초(`SESSION_CHECK_TIMEOUT_MS`와 같은 값)까지 기다린다. 화면 규칙은 flows `landing-120.md`다.
   - 웹 첫 주소와 시트 처음 단계가 같다. 여는 쪽이 카카오 동작을 주지 않은 시트에는 카카오 버튼이 없다. 세션 확인 중의 웹 첫 주소는 로그인 표시 `hasLoggedIn`이 있으면 점 셋만, 없으면 화면을 바로 그린다(#120, flows `landing-120.md`).
   - 카카오 버튼을 누르면 결과를 기다리지 않고 `POST /auth/kakao/start`를 보낸다. `start`가 끝나기 전에 온 결과(20초 포함)는 로그인 버튼 자리를 바꾸지 않는다. `start`가 실패하면 그때 결과를 그린다(planner 12-30).
   - 번호 버튼과 두 계정 안내는 카카오 버튼 위에 생긴다. 카카오 버튼의 자리는 바뀌지 않는다(planner 12-30. 스크롤이 생기는 화면은 예외).
4. 결과를 받지 못하면(응답 없음, `200`이 아닌 모든 응답, 20초 시간 초과, 본문 모양이 다름) 둘 다 켜짐으로 보고 둘 다 그린다(#649 전과 같은 모습). 기다리는 동안 보인 카카오 버튼은 그대로 두고 번호 버튼과 두 계정 안내를 더한다. 그 뒤 각 버튼의 실패는 지금 규칙(서버 `503` → 그 버튼의 실패 문장)을 따른다. 같은 문서에서 다시 묻지 않는다.
   - 본문 모양: JSON 객체이고 `phone`과 `kakao`가 둘 다 JSON 불리언(`true`/`false`)이어야 한다. 다른 키가 더 있으면 무시한다(모양이 다름이 아니다). 문자열·숫자·`null`·키 없음은 모양이 다름이다. (#649 모호점 2·3, PM 12-21)
5. 20초가 지나면 그 문서에서는 둘 다 켜짐으로 정한다. 그 뒤 온 결과는 쓰지 않는다. 이미 연 시트나 시작한 로그인은 결과가 와도 닫거나 멈추지 않는다. (#649 모호점 5, PM 12-21)
6. 계정 삭제의 다시 확인(번호 인증번호 또는 카카오)은 이 결과를 보지 않는다. 그 계정의 로그인 방법을 따른다(`contracts/accounts-delete.md`).
7. 모의 API(MSW)의 기본값은 `{"phone": true, "kakao": true}`다. 시험은 이 값을 바꿀 수 있어야 한다.
8. 절대 일어나지 않는다: 꺼진 방법의 버튼이 결과를 받은 뒤 보임. 둘 다 켜졌는데 결과를 받은 뒤 버튼이 하나만 보임. ~~결과를 기다리는 동안 버튼이 보였다가 사라짐.~~ 결과를 받기 전에 번호 버튼이 보임. 보이던 카카오 버튼이 `kakao: false` 말고 다른 까닭으로 사라짐. (12-30 #120)
   - 앞 두 문장의 예외: 카카오로 떠나는 중에는 3에 따라 결과를 나중에 그린다.
   - 결과가 `kakao: false`면 기다리는 동안 보인 카카오 버튼을 없앤다(planner 12-30). 이유: 남겨 두면 누를 때마다 `503`이다. 운영에서는 카카오를 끄지 않아(`docs/ops/deploy.md`) 설정이 잘못됐을 때만 생긴다.

적용(#649): `features/auth/auth-methods.svelte.ts`(`loadAuthMethods`는 `routes/+layout.ts`가 세션 확인과 함께 부름, `authMethods` 상태), `Landing`·`LoginSheet`가 읽는다. 12-30 #120의 3·4·8은 아직 웹에 없다(지금 웹은 `authMethods.known` 전에 아무 버튼도 그리지 않는다). 무엇을 그릴지는 두 화면이 따로 정하지 않고 `auth-methods.svelte.ts` 한 곳에서 정한다. 응답 타입은 생성 타입 `AuthMethodsWire`(`wire.ts`, 서버 스키마 `Methods`)다.

## 3. 앱 토큰 보관 (결정 12-05 D-2, 스토어 앱 예정)

| 선택지 | 장점 | 단점 |
|---|---|---|
| A1 Capacitor Preferences | 공식 플러그인 | iOS `UserDefaults`, Android `SharedPreferences`에 그대로 둔다. 암호화가 아니다(https://capacitorjs.com/docs/apis/preferences) |
| A2 Keychain/Keystore 플러그인(예: `@aparajita/capacitor-secure-storage` 8.0.0) | iOS Keychain, Android Keystore 키로 AES-GCM 암호화 | 커뮤니티 플러그인이다. 웹 구현은 암호화 없는 `localStorage`라 웹에서 쓰지 않는다 |
| A3 웹뷰 `localStorage` | 웹과 코드 하나 | A1보다 약하다. 가정: 저장 공간이 모자라면 지워질 수 있다 |

- 결정(대표 12-05, D-2): A2. 웹은 토큰을 다루지 않는다(no-op). 앱만 토큰 어댑터를 쓴다(`web-client.md` 5절).
- 확인한 사실: 위 플러그인 README는 iOS Keychain, Android Keystore + AES-GCM, 웹은 디버그용 `localStorage`라고 적는다(unpkg `@aparajita/capacitor-secure-storage@8.0.0`, 2026-12-05 확인).
- 가정: 이 플러그인이 Swift Package Manager로 설치된다. 앱 작업 첫날 확인한다. 안 되면 다른 Keychain 플러그인을 고른다.
- 앱은 토큰과 `expires_at`을 함께 저장한다. 앱이 시작할 때 지났으면 요청 없이 지운다. 로그아웃·계정 삭제·401 때도 지운다.

## 4. 요청 규칙

- `lib/api` 클라이언트가 모든 요청을 보낸다. 플랫폼마다 아래가 다르다. 앱이 시작할 때 `features/auth`의 `startSession()`이 `platform.session`의 값을 `api` 클라이언트에 넘긴다(`web-client.md` 2-2). `routes/+layout.ts`는 `startSession()`만 부른다.

| | 웹 | 앱 |
|---|---|---|
| `fetch` `credentials` | `'include'` | `'omit'` |
| `Authorization` | 붙이지 않는다 | `Bearer <token>` |
| 사용자 정의 헤더(5-2) | 붙인다 | 붙이지 않는다 |

- 모든 `fetch`에 `cache: 'no-store'`를 준다. 이유: 브라우저 HTTP 캐시(디스크)에 답 본문이 남지 않게.
- 오류 수집·측정 요청(6·7절)은 웹에서도 `credentials: 'omit'`이다. 이유: 오류 보고와 측정을 계정에 잇지 않는다.

## 5. CORS·CSRF

### 5-1. CORS (서버 구현됨, #80)

- 결정(ADR 0004): 웹(Cloudflare)과 API(Cloud Run)는 출처가 다르다. 같은 사이트여도 출처가 다르므로 CORS가 필요하다.
- 사실(#80): 서버가 CORS·CSRF·캐시 금지를 한다. 허용 출처는 환경 변수 `WEB_ORIGINS`다(운영 `https://retrospect.dogu.im`, `docs/ops/deploy.md` 8절). 정확한 규칙은 `contracts/auth.md` "웹 세션"이 기준이고 이 표는 설계 배경이다.
- 예정: 앱 출처(`capacitor://localhost` 등)는 앱 작업(로드맵 9) 때 계약에 더한다. 지금 `WEB_ORIGINS` 형식은 `https://`와 로컬 `http://`만 받는다(다른 스킴을 넣으면 목록 전체가 빈다).
- 결정(#80): 사용자 정의 헤더는 `X-Client: web`이다. 웹은 값을 정확히 `web`으로 보낸다(앞뒤 공백·대소문자가 다르면 `403`).

| 항목 | 값 | 이유 |
|---|---|---|
| 허용 출처 | 운영 웹 주소, `capacitor://localhost`(iOS 앱), `https://localhost`(Android 앱). 개발 주소는 개발 설정에서만. 와일드카드(`*`) 금지 | Capacitor 8 기본값(https://capacitorjs.com/docs/config) |
| 자격 증명 | 웹 출처에 `Access-Control-Allow-Credentials: true`. 추천: 앱 출처에는 주지 않는다 | 웹은 쿠키, 앱은 Bearer |
| `Vary` | `Origin` | 출처마다 응답 헤더가 다르다 |
| 허용 메서드 | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | 계약의 엔드포인트 |
| 허용 요청 헤더 | `Authorization`, `Content-Type`, 사용자 정의 헤더(5-2) | 사전 요청(preflight)이 생긴다 |
| 노출 응답 헤더 | `Retry-After` | 노출하지 않으면 웹 JS가 429 길이를 못 읽는다(`web-client-ui.md` 3-3) |
| 사전 요청 캐시 | `Access-Control-Max-Age` 600초 이상 | 공개일에 사전 요청이 요청 수를 늘린다. 가정: 브라우저마다 상한이 다르다 |
| 캐시(CORS 밖) | 인증이 필요한 모든 응답에 `Cache-Control: no-store` | 브라우저·중간 캐시에 답 본문·닉네임이 남지 않게 |

### 5-2. CSRF

1. 쿠키는 `SameSite=Strict`다(2-1).
2. 서버는 쿠키로 인증한 상태 바꾸는 요청(`POST`, `PUT`, `PATCH`, `DELETE`)의 `Origin`을 허용 목록(운영 웹 주소, 개발 설정의 개발 주소)과 맞춘다. 없거나 다르면 거절한다.
3. 서버는 `GET`으로 상태를 바꾸지 않는다. 이유: 같은 사이트의 다른 출처(하위 도메인 등)에서 연 `GET`에는 `Strict`여도 쿠키가 실린다.
4. 결정(#80 구현): 웹은 세션 API 요청(`lib/api` 클라이언트)마다 사용자 정의 헤더 `X-Client: web`을 붙인다. 오류·측정 보고(`POST /client-reports`, 적용 #193 `lib/api/report.ts`)는 빼고 `credentials: 'omit'`·`text/plain`으로 보내 사전 요청을 피한다. 처음 문장: 웹은 모든 요청에 사용자 정의 헤더 하나를 붙인다(이름은 서버 계약, 예: `X-Client: web`). 이유 둘: 다른 사이트의 폼은 이 헤더를 붙이지 못한다. 서버가 이 헤더로 웹 로그인을 알아 쿠키를 주고 본문 `token`을 뺀다(2-2).

## 6. 측정 (결정 12-05 D-6, 도구 바뀜: 우리 API → GCP)

- 결정(대표 12-05): 웹에 제3자 측정 스크립트를 싣지 않는다. 화면 보기와 웹 속도(Web Vitals)는 웹이 우리 API로 보내고, 서버가 오류 보고(7절)와 같은 길로 GCP Cloud Logging에 남긴다.
- 이유: 초대 링크는 주소 자체가 들어오는 열쇠다(능력 URL). W3C "Good Practices for Capability URLs"는 그런 페이지에 믿을 수 없는 제3자 스크립트를 두지 말라고 한다. 시즌 화면이 모두 `/i/{code}` 아래다. Cloudflare Web Analytics는 쿼리는 남기지 않지만 경로를 보내고 가리는 설정이 없다(PM 확인 12-05).
- 결정(대표 12-22, #671): 방문 분석용으로 Cloudflare Web Analytics 비콘 하나를 더한다. 위 "싣지 않는다"의 예외는 이것 하나다. 조건(12-26 #787로 `/i/`만 막던 것을 허용 목록으로 바꿈): 비콘은 로그인하지 않은 것이 확인되고(401) 웹 첫 주소 화면이 보인 `/`와 `/privacy`에서만 싣는다. 그 밖은 모두 막는다. 목록 밖 경로에 있었던 문서(처음 연 경로, 앱 안 이동, 우리 출처의 앞 주소)에서도 싣지 않는다. `spa: false`로 이동 보고를 끈다. 비콘을 실은 문서는 목록 밖으로 클라이언트 이동하지 않고 문서를 새로 연다(링크·`goto`는 `beforeNavigate`, 뒤로·앞으로는 `popstate`). 떠날 때의 보고는 비콘보다 먼저 건 `visibilitychange` 캡처 리스너가 목록 밖 주소일 때 막는다. 비콘은 `spa: false`여도 탭을 숨길 때 그 순간의 경로를 보내기 때문이다(비콘 코드 2026.10.1). 그래서 초대 코드가 비콘 요청으로 나가지 않는다. 구현 `lib/platform/analytics.ts`, 운영 절차 `docs/ops/analytics.md`. 우리 API로 보내는 화면 보기·Web Vitals는 그대로 둔다.
- 결정: 행동 지표(초대 링크 열기 → 답 걸기 등)는 서버 이벤트로 센다(6-1).
- 결정: 보호 규칙.
  1. 보내는 주소는 경로 틀(route id)이다. 예: `/i/[code]/write/[questionId]`. 실제 코드·id·쿼리·해시는 보내지 않는다(2-6 5).
  2. 웹 전체에 `Referrer-Policy: same-origin`을 둔다(`web-client.md` 1-3). 외부 링크로 나갈 때 초대 코드가 붙은 주소가 넘어가지 않는다.
  3. CSP에 측정용 외부 출처를 더하지 않는다. `connect-src`는 `'self'`와 API 주소뿐이다. 예외(12-22, #671): `script-src`에 `https://static.cloudflareinsights.com/beacon.min.js` 한 개, `connect-src`에 `https://cloudflareinsights.com` 하나.
  4. 보내는 요청을 검사한다(`web-client-rules.md` 1-2 "측정 요청").
- 추천: Web Vitals는 `web-vitals` 패키지로 잰다(가정: 판·크기는 첫 PR에서 확인). 화면 보기는 SvelteKit `afterNavigate`에서 경로 틀을 보낸다. 한 화면에 한 번, 화면을 떠날 때 `fetch(url, { method: 'POST', keepalive: true, credentials: 'omit' })`로 묶어 보낸다. `navigator.sendBeacon`은 쓰지 않는다. 이유: Beacon 명세는 credentials 모드를 `include`로 고정해서, 같은 사이트인 API로 세션 쿠키가 실린다. 오류 보고(7-1)도 같다.
- 추천: 받는 엔드포인트는 오류 보고와 하나로 묶는다(서버 몫 8절 12). 크기·횟수 제한, 서버에서 다시 거름.
- 가정: GCP 무료 사용량 안이다. 볼 지표(화면별 보기 수, LCP·INP·CLS 분포)는 로그 기반 지표로 만든다. 첫 배포 때 확인한다. 유료가 되면 대표 승인이다.
- 감수할 것: 화면 보기·Web Vitals 지표 화면은 GCP에서 따로 만든다. Cloudflare 무료 대시보드는 방문 분석(12-22 #671)만 본다.
- 적용(#193): 화면 보기는 루트 레이아웃 `afterNavigate` → `features/auth` `screenViewed` → `lib/api/report.ts`. 경로 틀(라우트 id, 모르는 경로는 `"unknown"`)만 보내고, 같은 화면(같은 주소)은 한 번이다. 시트(shallow 기록)와 `replaceState`는 `afterNavigate`가 돌지 않아 새 화면이 아니다. Web Vitals는 `web-vitals` 6.2.3(`onTTFB`·`onFCP`·`onLCP`·`onCLS`·`onINP`, 값만)을 `hooks.client.ts`가 켠다. TTFB·FCP·LCP는 첫 화면의 경로 틀, CLS·INP는 지금 화면의 경로 틀이다. 보내기는 `visibilitychange` hidden·`pagehide` 때 `fetch(<API>/client-reports, { method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' })`, 본문 `text/plain;charset=UTF-8`(사전 요청 없음), 요청마다 항목 20개·16384바이트 이하로 나눈다. 한 번 떠날 때 60000바이트까지 보내고 남은 것은 다음에 보낸다(브라우저 keepalive 합계 64KiB 아래). 항목이 20개 모이면 떠나기 전에도 보낸다. 본문 최상위 키는 계약의 넷(`platform` `"web"`, `build` 커밋 해시 7글자(`vite.config.ts`가 `kit.version.name`으로 정함, 계약 "build 모양"), `signed_in`은 로그인 상태를 알 때만, `items`)이고 시각은 보내지 않는다(계약 기준). 인수 테스트 `web/tests/acceptance/client-reports/`.

### 6-1. 서버 행동 이벤트 (확정 12-06 → 계약 `contracts/events-and-logs.md`)

- 이벤트는 서버가 이미 받는 요청의 성공 응답에서 남긴다. 웹은 이벤트용 요청을 따로 보내지 않는다.
- 목록·필드·금지 필드·만들지 않는 지표는 계약 `contracts/events-and-logs.md`가 기준이다. 결정 배경은 `docs/product/requirements/measurement-and-errors.md`(대표 결정 12-06: 사람 묶는 값 없음, 시즌 단위 이벤트에 시즌 id, `answer_hung` → `answer_written`, `answer_deleted` 더함).
- "연출 다시 보기"는 서버에 요청이 없어 세지 않는다.

## 7. 오류 수집 (결정 12-05 D-9: 수집함, 도구 E1 = 우리 API → GCP Cloud Logging·Error Reporting)

- 결정: 오류를 클라이언트(웹·앱)와 서버 모두에서 모은다. 12/25부터다.
- 도구는 E1이다(대표 12-05, "우선 GCP"). 선택지와 이유는 `web-client-rules.md` D-9.
- 어느 도구든 지킬 조건:
  1. 2-6 민감한 값 규칙대로 보내기 전에 걸러낸다. 요청 본문, URL 쿼리·해시, 기기 저장소, 화면 글, 쿠키를 모으지 않는다.
  2. `web-client-rules.md` 1-2 "오류 보고" 검사를 통과한다.

### 7-1. 웹이 하는 것 (추천, 도구와 상관없음)

1. 잡는 것: `window.onerror`, `unhandledrejection`, SvelteKit `handleError`(`hooks.client.ts`), `lib/api`가 받은 5xx·네트워크 실패(경로 모양과 상태만).
2. 보내는 값: 종류, 메시지, 스택, 경로 틀(`/i/[code]/…`, 2-6 5), 빌드 id, 플랫폼(웹·iOS·Android), 시각. 받는 곳은 `POST /client-reports`(계약 `contracts/client-reports.md`, 형식·상한·`text/plain` 권장은 계약이 기준). 서버도 한 번 더 거른다.
   - 결정(12-06): 웹 오류는 로그(30일)로만 남긴다. Error Reporting과 경보는 서버 오류만.
3. 거르기(`lib/api/report.ts`): 숫자 4개 이상 이어짐 → `<n>`, 초대 코드 모양 → `<code>`, `Bearer` 뒤 값과 20자 넘는 토큰 모양 글자 → `<t>`. 메시지 500자, 스택 4KB에서 자른다.
4. 우리 코드는 오류 메시지에 사용자가 쓴 글을 넣지 않는다. 이유: 답 본문은 모양으로 걸러낼 수 없다.
5. 같은 오류는 페이지마다 한 번, 페이지마다 10개까지 보낸다.
6. 로그인 전에도 보낸다. `credentials: 'omit'`(4절).
- 적용(#193): 잡기는 `hooks.client.ts`(window `error`의 `ErrorEvent`, `unhandledrejection`, `handleError`는 `kind: 'unknown'`만. 404 같은 `framework`·`error()`로 낸 `app` 오류는 보내지 않는다)와 `lib/api` `send`(5xx는 `api_route` 서버 경로 틀·`status`·응답 `X-Request-Id`, 끊김은 `status: 0`. 취소(`AbortError`)와 4xx는 보내지 않는다. 메시지·스택·요청 본문·쿼리·응답 본문 없음). 거르기·자르기는 `lib/api/report.ts` 한 곳이고 계약 "거르기" 1–6과 같은 순서다("우리 출처"는 `location.origin`, `/_app/` 빌드 파일 주소만 남김). 메시지 500글자·스택 4096글자(코드 포인트, 계약 기준, 위 3의 "4KB" 대신). 같은 오류는 종류·거른 메시지·거른 스택이 같은 것이다(API는 경로 틀·상태). 10개 상한은 모든 오류 종류를 합쳐 센다.

### 7-2. 범위 (가정)

- 소스맵: 빌드가 만들고 배포하지 않는다. 사람이 스택을 볼 때 바꾼다. 방법은 E1(GCP) 구현 때 backend-dev와 정한다.
- 앱(Capacitor) 네이티브 충돌은 JS 오류 수집 밖이다. 앱 작업 때 다시 본다.

## 8. 서버 몫 (backend-dev, PM이 이슈로 옮긴다)

- 상태(12-06): 1–8은 #80 첫 덩어리로 구현됨(계약 `contracts/auth.md` "웹 세션"). 단 5는 "401 쿠키 지우기 함, `WWW-Authenticate: Bearer` 그대로", 11·12는 #80 다음 덩어리, 9는 #80 Worker PR.

계약 변경은 `/feature` 순서를 따른다(계약 → 인수 테스트 → 구현 → 검수). 웹은 그때까지 모의 API로 만든다.

| # | 무엇 | 계약·승인 | 결정 |
|---|---|---|---|
| 1 | `POST /auth/otp/verify`가 웹 요청에 세션 쿠키를 준다(2-1 속성). 웹 요청을 아는 방법(5-2 4 추천)을 정한다. 추천: 웹 응답 본문에서 `token`을 뺀다 | 계약 auth 변경, `/feature`, 대표 승인 | D-1 |
| 2 | 인증이 필요한 모든 엔드포인트가 쿠키와 Bearer를 둘 다 받는다. 둘 다 오면 무엇을 먼저 볼지 정한다(추천: Bearer) | 계약 auth 변경 | D-1 |
| 3 | `POST /auth/logout`이 세션 무효 + 쿠키 지우기(같은 이름, `Secure`·`Path=/` 포함, `Max-Age=0`. `__Host-` 쿠키는 `Secure`가 없으면 지우기도 거절된다) | 계약 auth 변경 | D-1 |
| 4 | 계정 삭제 204 응답이 쿠키를 지운다 | 계약 accounts-delete 변경 | D-1 |
| 5 | 선택: 401 응답이 쿠키를 지운다. 쿠키 401에도 `WWW-Authenticate: Bearer`를 그대로 줄지 정한다 | 계약 auth | D-1 |
| 6 | CSRF: 쿠키 인증 + 상태 바꾸는 요청의 `Origin` 허용 목록 검사, `GET`은 상태를 바꾸지 않음, 사용자 정의 헤더(선택) | 계약 auth 공통 | D-1 |
| 7 | CORS(5-1 표): 웹 출처에 자격 증명 허용, 와일드카드 금지, `Vary: Origin`, `Retry-After` 노출, 사전 요청 캐시 | 계약 변경 여부는 PM | D-1 |
| 8 | 인증이 필요한 모든 응답에 `Cache-Control: no-store` | 계약 변경 여부는 PM | — |
| 9 | API를 `api.retrospect.dogu.im`에 연결한다. 사실(PM 12-05, Cloud Run 문서): Cloud Run 도메인 매핑은 `asia-northeast3`(서울)에서 쓸 수 없다. 결정(대표 12-05): `dogu.im` DNS를 Cloudflare로 옮기고 Cloudflare Worker가 Cloud Run 기본 주소로 넘긴다(무료 플랜은 `Host` 바꾸기가 없어서). 공개일 전 Workers 유료(월 5달러) 승인. 절차 `docs/ops/domain.md` | Worker 코드는 backend-dev(#80) | D-1 조건 |
| 10 | 연출 봄: 시즌 × 계정 "연출 본 시각" 저장. 기록 엔드포인트(두 번 와도 처음 시각을 지킨다), 공개 후 마당 응답에 그 값. 로그인한 사람만 | #76에 더함, 데이터 모델 추가(db-reviewer) | D-5 |
| 11 | 행동 이벤트(6-1): 목록 확정, 사람을 묶는 값(계정 id 대신: 묶지 않음·키를 건 가명 id 등), 보관 기간, 저장 곳 | 개인정보 영향이면 대표 승인 | D-6 |
| 12 | 오류 수집·측정: 서버 자체 오류를 구조화 로그로 남긴다. 클라이언트 오류 보고와 측정(화면 보기·Web Vitals, 6절)을 받는 엔드포인트를 만든다(D-6, D-9 E1: 로그인 없이 받음, 크기·횟수 제한, 서버에서 다시 거름) | 도구 E1 결정(대표 12-05), 비용이면 대표 승인 | D-9 |
| 13 | 사람 아이콘 저장(닉네임과 같은 요청, 판별 범위 검사) | #76 15항목 | D-7 |
