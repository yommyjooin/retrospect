> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 (SvelteKit SPA + Capacitor)

- 이슈 #35, 2026-12-05 frontend-dev. `web/` 코드는 아직 없다. 이 문서는 첫 코드 전에 구조를 정하는 설계안이다.
- 문서 목록
  - 이 문서: 빌드·라우팅, 폴더, 상태, 인증, 플랫폼 어댑터, 앱 심사.
  - [`web-client-ui.md`](web-client-ui.md): 디자인 토큰, 글꼴, 색 테마, 키보드, 문구, 접근성.
  - [`web-client-scene.md`](web-client-scene.md): 장면 엔진, 정수 배율 그리기, 사람 아이콘.
  - [`web-client-parts.md`](web-client-parts.md): 시트 두 높이와 끌기, 쓰던 글, 입력 마스크, 남은 시간.
  - [`web-client-rules.md`](web-client-rules.md): 원칙을 테스트로, 기준 문서 부딪침, 승인되면 바꿀 문장, 대표 결정이 필요한 것, 용어집 제안.
- 결정 기록: [ADR 0009](../decisions/0009-web-client-spa-capacitor.md)(상태: 제안).
- 표기: "결정"은 대표나 ADR이 정한 것이다. "추천"은 이 문서의 제안이다. "가정"은 확인하지 못한 사실이다. "예정"은 계획이다.
- 근거 문서
  - 구조: `docs/engineering/frontend.md`, ADR 0004(호스팅), 0007(세션 토큰), 0008(기능별 폴더), `overview.md` "플랫폼 로드맵".
  - 계약: `contracts/auth.md`, `seasons.md`, `answers.md`, `accounts-delete.md`.
  - 화면: `docs/design/mobile-a4.md` "대표 결정" 절들(결정 원본), `docs/design/system.md`, `docs/design/flows.md`(v2), `design/current/flow-01-entry.md`, `proto-yard.md`, `a4-base.css`.
- flows.md v2는 12-05 결정을 아직 반영하지 않았다. 둘이 다르면 이 문서는 mobile-a4.md를 따른다. 차이는 `web-client-rules.md` 3-4에 있다.
- 화면 이름(마당, 질문 시트, 종이 글쓰기 등)은 flows.md 0-10을 따른다. 용어집에 없는 말은 `web-client-rules.md` 6절에 모았다.

## 1. 빌드·배포·라우팅

### 1-1. 빌드 (결정: overview.md 로드맵 3, 추천 세부)

- 결정: 웹은 SvelteKit `adapter-static` SPA로 빌드한다. 서버 기능(`+page.server.ts`, `+server.ts`, `hooks.server.ts`)을 쓰지 않는다.
- 결정: 같은 빌드 결과(`web/build/`)를 Cloudflare 웹 배포와 Capacitor 8 앱에 쓴다.
- 추천 설정:
  1. `src/routes/+layout.ts`에 `export const ssr = false`를 둔다.
  2. `prerender`를 켜지 않는다(모든 화면이 fallback 한 장으로 열린다).
  3. `adapter-static({ fallback: 'index.html' })`로 둔다. 이유: Capacitor는 `webDir`의 `index.html`을 연다. Cloudflare도 없는 경로에 `index.html`을 준다(1-3).
- 확인한 사실: SvelteKit 문서는 SPA에 `ssr = false`와 `fallback`을 쓰라고 한다. `index.html`이라는 이름은 prerender와 부딪칠 수 있다고 경고한다. 우리는 prerender를 쓰지 않으므로 부딪치지 않는다(https://svelte.dev/docs/kit/single-page-apps, 2026-12-05 확인).
- 확인한 사실: SPA는 첫 화면에 네트워크 왕복이 하나 더 든다. 초대 링크 첫 화면은 "불러오는 중"(flows 1-A)으로 받는다.
- 앱은 빌드 결과를 앱 안에 묶는다. 추천: `capacitor.config`의 `server.url`(원격 주소 열기)을 쓰지 않는다. 이유: 원격 웹을 여는 앱은 App Store 4.2(6절)에서 약하다.

### 1-2. 경로 (추천)

| 경로 | 화면 | 로그인 |
|---|---|---|
| `/` | 로그인 전: "코드로 들어가기" 칸 + "새 시즌 만들기"(12-05 Q0-5). 로그인 뒤: 시즌 목록(flows 14절) | 필요 없음 |
| `/i/{code}` | 마당. 초대 링크가 여는 주소 | 필요 없음 |
| `/i/{code}/write/{questionId}` | 종이 글쓰기(전체 화면) | 필요 없음(걸 때 로그인, 3-3) |
| `/i/{code}/manage` | 시즌 관리(시즌 주인만) | 필요 |
| `/seasons/new` | 시즌 만들기 4단계 | 필요(12-04: 로그인한 사람만 만든다) |
| `/me`, `/sky`, `/more` | 아지트, 하늘, 더보기 | 필요 |
| `/more/delete` | 계정 삭제(6-3) | 필요 |

- 추천: 초대 링크 주소는 `https://<웹 도메인>/i/XXXX-XXXX`다. 용어집 "초대 링크"는 "주소 형식은 웹이 정한다"고 한다. seasons 계약도 웹 주소 형식을 다루지 않는다.
- 이유: 짧다. 경로 첫 조각이 고정이라 유니버설 링크(1-4)의 경로 규칙 `/i/*` 하나로 앱에 넘긴다.
- 초대 링크는 사람들에게 퍼진 뒤 바꿀 수 없다. 그래서 첫 링크를 내보내기 전에 정한다(`web-client-rules.md` D-3).
- 화면은 경로의 코드를 seasons 계약 `normalize_invite_code`와 같은 규칙으로 고친 뒤 `replaceState`로 `XXXX-XXXX` 모양으로 바꾼다.
- 시트(질문 시트, 읽기 시트, 로그인 시트)는 경로가 아니다. 추천: SvelteKit shallow routing(`pushState`)으로 기록을 하나 쌓는다. 그래서 뒤로 가기(안드로이드 뒤로 버튼 포함)가 시트를 닫는다.
- 모르는 경로는 "링크를 열 수 없음" 화면(flows 1-A)이다. 응답 상태는 200이다(SPA 한계).

### 1-3. Cloudflare 배포 (결정: ADR 0004 Cloudflare, 추천 세부)

- 확인한 사실: Cloudflare Pages는 정적 파일도 `404.html`도 없으면 루트 `index.html`을 준다(https://developers.cloudflare.com/pages/configuration/serving-pages/).
- 확인한 사실: Workers 정적 자산은 `[assets] not_found_handling = "single-page-application"`이면 없는 경로에 `/index.html`을 200으로 준다(https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/).
- 추천: 빌드 결과에 `404.html`을 두지 않는다. Pages와 Workers 중 어느 쪽인지는 `docs/ops/deploy.md`에서 정한다(예정). 비용은 그 문서에서 따진다.
- 추천: `static/_headers`로 두 가지를 정한다.
  1. 캐시: `/_app/immutable/*`는 1년 캐시. `index.html`은 `no-cache`(새 배포가 바로 보이게).
  2. 보안 헤더: CSP(4-4), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`.
- 가정: `_headers`가 Pages와 Workers 정적 자산 둘 다에서 같은 형식으로 동작한다. 배포 문서를 쓸 때 확인한다.

### 1-4. 딥링크·유니버설 링크와 웹 fallback (예정: 스토어 앱)

- 결정: 앱이 있으면 초대 링크가 앱으로 열리고, 없으면 웹으로 열린다(11-18, overview.md).
- 방식: 웹 주소 하나를 앱과 웹이 같이 쓴다. 앱이 없으면 같은 주소가 그대로 웹 마당이다. 따로 만드는 fallback 화면은 없다.
- 확인한 사실(Capacitor 딥링크 안내, https://capacitorjs.com/docs/guides/deep-links):
  - iOS: `https://<도메인>/.well-known/apple-app-site-association`(확장자 없음), Xcode Associated Domains `applinks:<도메인>`.
  - Android: `/.well-known/assetlinks.json`.
  - 앱은 `App.addListener('appUrlOpen', …)`으로 열린 주소를 받는다.
- 추천: 두 파일을 `web/static/.well-known/`에 두고 같은 배포로 올린다. 앱에 넘길 경로는 `/i/*`만이다.
- 가정: Cloudflare가 확장자 없는 `apple-app-site-association`을 `application/json`으로 주게 하려면 `_headers`가 필요하다. 앱 작업 때 확인한다.
- 가정: 카카오톡 안 브라우저에서 누른 링크는 앱으로 넘어가지 않을 수 있다. 그때도 웹 마당이 열리므로 흐름은 막히지 않는다.
- 앱 안의 처리: `lib/platform`의 딥링크 어댑터(5절)가 주소의 경로만 꺼내 `goto('/i/…')`를 부른다. 다른 도메인·다른 경로는 무시한다.

## 2. 폴더 구조와 의존 방향

### 2-1. 구조 (frontend.md 1절 + 추가 둘)

```
web/src/
  routes/              # URL별 페이지. 불러오기와 조립만
  lib/
    features/          # frontend.md 1절 그대로: auth, season, answer, account
      <기능>/index.ts  # 다른 기능이 쓰는 이름만 내보낸다
      <기능>/messages.ts
    ui/                # 디자인 시스템 부품, 토큰, 액션(키보드 등). 기능을 모른다
    scene/             # (추가) 장면 엔진: 픽셀 그림, 자리 계산, 그리기, 이미지로 굽기
    platform/          # (추가) 플랫폼 어댑터: 웹/앱 차이를 한곳에
    api/               # OpenAPI 생성 타입(schema.d.ts), fetch 클라이언트, 응답 → 화면 모델 변환
  app.html
web/static/            # _headers, .well-known/, 글꼴 파일
web/tests/acceptance/  # test-designer가 쓴다(frontend.md 4절)
```

- 장면 엔진은 마당(공개 전·공개 후), 공개일 연출, 단체 사진, 지난 시즌, 아지트 방, 닉네임 짓기 장면, 공유 이미지가 함께 쓴다. 그래서 한 기능 폴더에 두지 않는다. 세부는 `web-client-scene.md`.
- 플랫폼 어댑터는 모든 기능이 쓰는 기기 기능이다. 그래서 `lib/platform/` 한 곳에 둔다(5절).
- 기능 폴더 이름은 frontend.md 1절 넷을 그대로 쓴다. 공개일 연출·다이어리·아지트가 생기면 새 기능 폴더를 더한다(예정). 이름은 그때 용어집 이름으로 정한다.

### 2-2. 의존 방향 (추천)

화살표는 "import 해도 된다"이다. 표에 없는 방향은 금지다.

| 폴더 | import 해도 되는 것 |
|---|---|
| `routes/` | `features/*/index.ts`, `ui`, `scene`(그리기 부품만), `api`(타입만) |
| `features/<기능>/` | 같은 기능 안, 다른 기능의 `index.ts`, `ui`, `scene`, `api`, `platform` |
| `ui/` | `ui` 안만 |
| `scene/` | `scene` 안, `ui/tokens`(색 이름만) |
| `api/` | `api` 안만 |
| `platform/` | `platform` 안, `@capacitor/*` 플러그인 |

- `ui`는 기능도, API도, 플랫폼도 모른다. 키보드 액션은 웹 표준 `visualViewport`만 쓰므로 `ui`에 둔다(`web-client-ui.md` 2절).
- `scene`은 API를 모른다. 기능이 응답을 장면 입력(사람 자리, 장식, 색 테마)으로 바꿔 넘긴다. 그래서 장면 엔진은 남의 답 본문을 받을 길이 없다.
- `api`는 토큰을 직접 읽지 않는다. 앱이 시작할 때 `routes/+layout.ts`가 `platform`의 토큰 읽기 함수를 `api` 클라이언트에 넘긴다.

### 2-3. 경계를 lint로 막기 (추천, 도구 이름은 첫 PR에서 Context7로 확인)

1. ESLint `import/no-restricted-paths`(eslint-plugin-import)의 zone으로 2-2 표를 그대로 적는다.
2. `no-restricted-imports`로 `@capacitor/*`를 `lib/platform/` 밖에서 막는다.
3. `no-restricted-globals`·`no-restricted-properties`로 아래를 정해진 폴더 밖에서 막는다.
   - `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `navigator.vibrate`, `navigator.share` → `lib/platform/`만.
   - `fetch` → `lib/api/`만.
4. eslint-plugin-svelte `svelte/no-at-html-tags`를 켠다. 이유: `{@html}`은 XSS 길이고, 웹은 토큰을 JS 저장소에 둔다(4-2).
5. 기능끼리는 `index.ts`만: `no-restricted-imports` 패턴 `$lib/features/*/!(index)`를 막는다.
6. CI가 `npm run lint`를 돈다. 규칙을 끄는 주석은 이유를 같은 줄에 쓴다(workflow.md "린팅과 타입"과 같은 규칙).

## 3. 상태와 데이터

### 3-1. 세 가지 상태

| 상태 | 예 | 둘 곳 | 지속 |
|---|---|---|---|
| 화면 상태 | 시트 열림, 넘겨보기 위치, 닉네임 칸 값 | 컴포넌트의 Svelte `$state`. 시트 열림은 shallow routing의 `page.state` | 화면을 떠나면 사라진다 |
| 서버 데이터 | 시즌, 시즌 요약, 답 목록, 내 닉네임 | `lib/api`의 메모리 캐시(주소별). 바꾸는 요청이 성공하면 관련 주소를 비운다 | 메모리만. 새로고침하면 다시 받는다 |
| 기기 저장 | 세션 토큰, 쓰던 글, 첫 진입 안내 봄 표시 | `lib/platform` 저장 어댑터(5절) | 아래 3-2 |

- 추천: 서버 데이터 캐시 라이브러리(TanStack Query 등)를 처음에는 쓰지 않는다. 이유: 엔드포인트가 열 개 안팎이다. 다시 볼 조건: 같은 데이터를 세 화면 넘게 따로 고치기 시작하면.
- 공개 전에는 답 목록(`GET /invites/{code}/answers`)에서 `is_mine: true` 행만 쓴다. 남의 행은 세지도 그리지도 않는다. 이유: #76에서 서버가 남의 행을 숨기기 전까지의 방어다(flows C-3, 12-04 Q2-5).
- 금지: 서버 데이터(남의 닉네임, 남의 답 본문, 시즌 요약)를 기기 저장소에 쓰지 않는다. 공개 뒤의 본문도 쓰지 않는다. 이유: 열람 자격(함께한 사람, 12-05 A)이 바뀌어도 기기에 남는다. 2-3의 lint와 `web-client-rules.md` 1절의 테스트로 막는다.

### 3-2. 쓰던 글 (12-04 Q3-3 결정, 단위·지우기·기간은 추천: flows ❓Q3-9가 열려 있어 `web-client-rules.md` D-8)

- 결정: 쓰던 글은 기기에 저장된다. 로그인하러 다녀와도 남는다.
- 키: `draft:{초대 코드}:{questionId}`. 시즌 × 질문마다 하나다. 값 모양은 `web-client-parts.md` 2-2.
- 저장 때: 글이 바뀌고 0.5초 뒤. 닫을 때 묻지 않는다.
- 지울 때(추천):
  1. 걸기(또는 고쳐 걸기)가 성공하면 그 키를 지운다.
  2. 로그아웃하거나 계정 삭제(204)가 끝나면 이 기기의 `draft:*`를 모두 지운다.
  3. 앱이 시작할 때 `updatedAt`이 30일 넘은 키를 지운다(flows Q3-9 추천 "30일", 근거 없음).
- 저장 시점·끊기는 경우·다른 계정 로그인 처리는 `web-client-parts.md` 2절.
- 둘 곳: 웹 `localStorage`, 앱 Capacitor Preferences. 쓰던 글은 비밀값이 아니지만 개인 글이다. 공용 기기에 남는 위험을 받아들일지는 대표 결정 D-8이다. 추천은 받아들인다.
- 가정: iOS 웹뷰의 `localStorage`는 저장 공간이 모자라면 지워질 수 있다. 그래서 앱은 Preferences를 쓴다.

### 3-3. 로그인 전에 쓴 답을 로그인 뒤 거는 흐름 (12-04 B안, 12-05 Q4-7·Q3-8)

결정: 쓰는 건 로그인 전에도 된다. 로그인은 걸 때 한다. 단계별 저장 상태 표는 `web-client-parts.md` 2-4.

1. 처음 온 사람이 종이 글쓰기에서 쓴다. 3-2 규칙으로 기기에 저장된다.
2. "걸기"를 누른다. 토큰이 없으면 로그인 시트가 글쓰기 위에 열린다(shallow routing).
3. 번호 → 인증번호(`POST /auth/otp/verify`) → 토큰을 저장한다(4절).
4. `GET /me/nickname`이 `null`이면 닉네임 짓기 화면을 연다. 버튼은 "이 이름으로 걸기"다(12-05 Q4-7).
5. 시즌 요약에서 그 질문의 `has_mine`을 본다. `summary`가 `null`(아직 볼 수 있는 계정이 아님)이면 내 답이 없다고 본다. `true`면 두 답을 보여 주고 고르게 한다(12-05 Q3-8). 고르지 않은 답의 처리는 #76 계약을 따른다(예정).
6. `POST /invites/{code}/answers`에 기기의 글을 보낸다.
7. 성공(201): 쓰던 글을 지운다. 마당으로 돌아가 "걸었어요" 토스트를 띄운다.
8. 실패: 글은 그대로 둔다. 닉네임을 다시 묻지 않는다. 글쓰기에 "걸지 못했어요. 다시 걸어 주세요" 띠를 띄운다(12-05 Q4-7).

- "걸려던 것"(초대 코드, 질문)은 메모리에 둔다. 문자 인증은 화면을 떠나지 않기 때문이다.
- 예정: 카카오 로그인은 다른 화면으로 다녀온다. 그때는 "걸려던 것"을 `sessionStorage`에 두고 돌아온 뒤 6단계부터 잇는다.

### 3-4. 서버 시각과 공개일

- 공개 전·공개 판단은 서버가 한다(계약 answers). 화면은 응답 모양으로 그린다.
- 화면의 남은 시간(인증번호 3:00, 다시 받기)은 서버가 준 길이를 `performance.now()`로 센다. 벽시계를 쓰지 않는다(`web-client-parts.md` 4절).
- 마당을 연 채로 공개 시각이 지나면 다음 진입 때 공개일 연출을 보인다(12-04 Q6-3). 화면이 스스로 다시 불러오지 않는다.

## 4. 인증: 토큰 보관, Bearer, CORS

### 4-1. 부딪침: "SvelteKit 서버가 httpOnly 쿠키에 둔다"

- `docs/engineering/frontend.md` 2절: "세션 토큰은 SvelteKit 서버(`hooks.server.ts`)가 httpOnly 쿠키에 두고 … 브라우저 JS가 토큰을 읽지 않는다."
- `docs/product/requirements/auth.md` 37행 "세션 전달": "웹은 SvelteKit 서버가 토큰을 자기 httpOnly 쿠키에 둔다."
- 결정(overview.md 로드맵 3): 웹은 adapter-static SPA(서버 기능 없음)다. 그래서 `hooks.server.ts`가 없다. 위 두 문장은 이 결정과 함께 지킬 수 없다.
- 계약 auth는 세션을 `Authorization: Bearer`로만 받는다. 토큰은 `POST /auth/otp/verify` 응답 본문 `token`으로 온다. 쿠키를 주는 엔드포인트는 없다.
- 토큰은 발급 + 30일에 끝난다(절대 만료, 연장 없음, 계약 auth). 새로 받는 길은 문자 인증뿐이다. 문자는 보낼 때마다 돈이 든다(ADR 0005).
- 이 부딪침은 대표 결정이다(`web-client-rules.md` D-1). 아래는 선택지와 추천이다.

### 4-2. 웹 토큰 보관 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| W1 `localStorage` | 30일 유지. 탭·새로고침·카카오톡 안 브라우저를 다시 열어도 로그인 그대로. 서버 변경 없음 | XSS가 일어나면 스크립트가 토큰을 읽어 밖으로 보낼 수 있다. 훔친 토큰은 그 사람이 로그아웃하기 전까지 최대 30일 쓰인다 |
| W2 `sessionStorage` | 탭을 닫으면 사라진다 | XSS에는 W1과 같이 약하다. 카카오톡에서 링크를 다시 열 때마다 새 탭이라 다시 문자 인증 → 문자 비용과 "가볍게" 원칙에 어긋난다 |
| W3 메모리만 | XSS가 저장소를 훑어도 없다 | 새로고침하면 로그아웃. 쓸 수 없다 |
| W4 웹 도메인 앞 작은 프록시(Cloudflare Worker 등)가 httpOnly 쿠키를 들고 API에 Bearer를 붙인다 | JS가 토큰을 못 읽는다(frontend.md 2절 취지 그대로). 같은 도메인이라 CORS가 없다 | "서버 기능 없음" 결정을 사실상 되돌린다. 모든 API 요청이 한 번 더 거친다(공개일 부하). 호출 수만큼 비용이 들 수 있다. CSRF 방어를 따로 둔다. 앱은 이 길을 쓰지 않아 인증 경로가 둘이 된다 |
| W5 API가 직접 httpOnly 쿠키를 준다(웹 `example.kr`, API `api.example.kr`처럼 같은 사이트) | JS가 토큰을 못 읽는다. 프록시 없음 | 계약 auth 변경(쿠키 발급, CSRF). 웹과 API가 같은 등록 도메인 아래여야 한다. 지금 웹은 Cloudflare, API는 Cloud Run 기본 주소라 도메인 설정이 먼저다. overview.md "쿠키에만 의존하지 않는다"와 함께 두 경로를 유지한다 |

- 추천: 12/25는 W1 + XSS 줄이기. 이유: 서버 기능 없음(결정)과 30일 로그인(계약)을 함께 지키는 길은 W1뿐이다. W4·W5는 비용이나 계약 변경이 든다.
- W1의 XSS 줄이기(모두 코드로 확인한다, `web-client-rules.md` 1절):
  1. CSP: `script-src 'self'`(+ SvelteKit 시작 스크립트 해시), `connect-src 'self' <API 주소>`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`.
  2. 가정: SvelteKit `kit.csp`(mode `hash`)가 fallback `index.html`의 시작 스크립트 해시를 넣는다. 첫 빌드에서 확인한다. 안 되면 `_headers`에 해시를 손으로 넣는 빌드 단계를 둔다.
  3. 제3자 스크립트(분석, 광고, 위젯)를 넣지 않는다. 넣으려면 대표 결정이다.
  4. `{@html}` 금지(2-3 lint). 사용자가 쓴 글(답, 닉네임, 한마디)은 글자로만 그린다.
  5. 토큰은 `lib/platform/token` 한 곳만 읽고 쓴다. 로그·오류 화면·오류 보고에 넣지 않는다.
  6. 로그아웃은 `POST /auth/logout`(서버에서 무효) 뒤 기기에서 지운다.
- 다시 볼 조건: 웹 도메인과 API 도메인이 같은 사이트로 정해지면 W5를 다시 본다.
- 민감한 값 규칙(계약 auth "응답·로그에 나오지 않는다"를 클라이언트로 넓힘): 번호 원문, 인증번호, 세션 토큰, 답 본문을 아래 어디에도 넣지 않는다.
  1. 콘솔(`console.*`, 개발 빌드 포함).
  2. URL(경로·쿼리·해시). 번호·인증번호 검사는 요청 본문으로만 보낸다.
  3. 오류 화면과 오류 보고(D-9 도구를 쓰게 되면 보내기 전에 걸러낸다).
  4. 기기 저장소. 예외는 하나다: 쓰던 글의 내 본문(`Draft.body`, 3-2). 저장 어댑터의 `Token` 타입은 `{ token, expires_at }`뿐이고 `user.phone`(가린 번호)도 넣지 않는다.

### 4-3. 앱 토큰 보관 선택지 (예정: 스토어 앱)

| 선택지 | 장점 | 단점 |
|---|---|---|
| A1 Capacitor Preferences | 공식 플러그인 | iOS `UserDefaults`, Android `SharedPreferences`에 그대로 둔다. 암호화가 아니다(https://capacitorjs.com/docs/apis/preferences) |
| A2 Keychain/Keystore 플러그인(예: `@aparajita/capacitor-secure-storage` 8.0.0) | iOS Keychain, Android Keystore 키로 AES-GCM 암호화 | 커뮤니티 플러그인이다. 웹 구현은 암호화 없는 `localStorage`라 웹에서 쓰지 않는다 |
| A3 웹뷰 `localStorage` | 웹과 코드 하나 | A1보다 약하다. 가정: 저장 공간이 모자라면 지워질 수 있다 |

- 추천: A2. 토큰 어댑터만 웹(W1)과 앱(A2)으로 나눈다(5절).
- 확인한 사실: 위 플러그인 README는 iOS Keychain, Android Keystore + AES-GCM, 웹은 디버그용 `localStorage`라고 적는다(unpkg `@aparajita/capacitor-secure-storage@8.0.0`, 2026-12-05 확인).
- 가정: 이 플러그인이 Swift Package Manager로 설치된다. README에는 SPM 데모만 있다. 앱 작업 첫날 확인한다. 안 되면 다른 Keychain 플러그인을 고른다.

### 4-4. 요청 규칙

- `lib/api` 클라이언트가 모든 요청을 보낸다. 토큰이 있으면 `Authorization: Bearer <token>`을 붙인다.
- `fetch`에 `credentials: 'omit'`을 준다. 웹도 앱도 쿠키를 쓰지 않는다(overview.md "쿠키에만 의존하지 않는다").
- `401 unauthorized`를 받으면 기기의 토큰을 지운다. 그 화면에서 할 일이 로그인이 필요한 일이면 로그인 시트를 연다. 쓰던 글은 그대로다.
- 토큰과 함께 `expires_at`도 저장한다. 앱이 시작할 때 지났으면 요청 없이 지운다.
- `fetch`에 `cache: 'no-store'`를 준다. 이유: 서버 응답에 `Cache-Control`이 없어 브라우저 HTTP 캐시(디스크)에 답 본문이 남을 수 있다.
- 계정 삭제(`POST /me/delete` 204)가 끝나면 이 기기의 토큰과 `draft:*`를 모두 지운다.

### 4-5. CORS (부딪침: 서버에 아직 없음)

- 결정(ADR 0004): 웹(Cloudflare)과 API(Cloud Run)는 도메인이 다르다. ADR 0004 "결과"는 CORS와 토큰 정책을 아키텍처 문서에 적으라고 한다. 이 절이 그 자리다.
- 사실: 서버(`server/app`)에 CORS 설정이 없다. `docs/ops/deploy.md` "출시 전에 아직 남은 것" 5번이 "웹 도메인이 정해지면 CORS"다.
- 웹이 API에 요청하려면 서버가 아래를 해야 한다(backend-dev 몫, 계약 변경 여부는 PM이 정함):

| 항목 | 값 | 이유 |
|---|---|---|
| 허용 출처 | 운영 웹 주소, `capacitor://localhost`(iOS 앱), `https://localhost`(Android 앱), 개발 주소는 개발 설정에서만 | Capacitor 8 기본값: `iosScheme` `capacitor`, `androidScheme` `https`, `hostname` `localhost`(https://capacitorjs.com/docs/config) |
| 허용 메서드 | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | 계약의 엔드포인트 |
| 허용 요청 헤더 | `Authorization`, `Content-Type` | Bearer와 JSON 때문에 사전 요청(preflight)이 생긴다 |
| 노출 응답 헤더 | `Retry-After` | CORS 기본 공개 헤더가 아니다. 노출하지 않으면 웹 JS가 429 길이를 못 읽는다(`web-client-ui.md` 3-3) |
| 자격 증명 | 허용하지 않음(`Access-Control-Allow-Credentials` 없음) | 쿠키를 쓰지 않는다 |
| 캐시(CORS 밖, 같은 이슈) | 인증이 필요한 모든 응답에 `Cache-Control: no-store` | 브라우저·중간 캐시에 답 본문·닉네임이 남지 않게. 클라이언트의 `cache: 'no-store'`와 함께 둔다 |
| 사전 요청 캐시 | `Access-Control-Max-Age` 큰 값(예: 600초 이상) | 공개일에 사전 요청이 요청 수를 늘린다. 가정: 브라우저마다 상한이 다르다 |

- 추천: 웹 주소가 정해지면 backend-dev 이슈를 연다(CORS + `Cache-Control`). 정해지기 전에는 개발 주소만 허용한다.

## 5. 플랫폼 어댑터 (`lib/platform/`)

화면 코드는 플랫폼을 모른다. 웹과 앱이 다른 것은 이 폴더의 어댑터 하나로만 부른다.

| 어댑터 | 웹 | 앱(Capacitor 8) | 첫 출시 |
|---|---|---|---|
| `haptics.tick()` | `navigator.vibrate`가 있으면(Android Chrome) 짧게, 없으면(iOS Safari) 아무것도 안 함 | `@capacitor/haptics` | 웹만. 진동 끄기 설정과 움직임 줄이기를 따른다(11-18) |
| `push` | 없음(알림은 미룸, 12-04 Q6-2·Q13-1) | `@capacitor/push-notifications`(APNs/FCM) | 아니오 [이후] |
| `share({ text, url, files? })` | `navigator.share`, 없으면 주소 복사 + 토스트 | `@capacitor/share` | 예(초대 링크 다시 보내기, 12-04 Q10-6) |
| `saveImage(blob, name)` | 파일을 줄 수 있으면 `navigator.share({ files })`, 아니면 내려받기 | 가정: 커뮤니티 사진첩 플러그인(예: `@capacitor-community/media`) 또는 Filesystem + 공유. 앱 작업 때 고른다 | 단체 사진 [1/8 전], 공유 이미지 [12/25 넘김 2] |
| `token` | `localStorage`(4-2 W1, 대표 결정 대기) | Keychain/Keystore 플러그인(4-3 A2) | 예 |
| `storage`(비밀 아닌 값: 쓰던 글, 안내 봄 표시) | `localStorage` | `@capacitor/preferences` | 예 |
| `deepLinks.onOpen(cb)` | 없음(주소가 곧 경로) | `@capacitor/app` `appUrlOpen` | 아니오 |
| `backButton.onPress(cb)` | 없음(브라우저 뒤로 = 기록) | `@capacitor/app` `backButton` → 열린 시트를 닫거나 `history.back()` | 아니오 |
| `info` | `{ native: false }` | `{ native: true, os }` | 예 |

- 고르는 법: 시작할 때 `Capacitor.isNativePlatform()`으로 한 번 고른다. 앱 구현은 동적 `import()`로 불러 웹 묶음에 플러그인 코드가 들어가지 않게 한다(추천).
- 가정: 위 공식 플러그인(`@capacitor/haptics`, `share`, `preferences`, `app`, `push-notifications`, `keyboard`)에 Capacitor 8용 판이 있다. 앱 작업 첫날 버전을 확인한다.
- 확인한 사실(Capacitor 8): 새 iOS 프로젝트는 Swift Package Manager가 기본이다. iOS 최소 15.0, Android minSdk 24·targetSdk 36, Node 22 이상이다(https://ionic.io/blog/announcing-capacitor-8, https://capawesome.io/blog/how-to-upgrade-your-capacitor-app-to-capacitor-8/).
- 각 어댑터는 같은 TypeScript 인터페이스를 웹·앱 두 구현이 만족한다. 화면 테스트(Vitest)는 가짜 구현을 넣는다.

## 6. 앱 심사 대비 (예정: 스토어 앱)

지침 번호와 글은 2026-12-05 https://developer.apple.com/app-store/review/guidelines/ 에서 다시 확인했다. 4.8·5.1.1(v) 해석은 `requirements/login-methods.md`(11-18 확인)를 따른다.

### 6-1. 4.2 최소 기능("repackaged website"를 넘어야 한다)

- 구조로 받는 것:
  1. 앱은 웹 묶음을 앱 안에 담는다(1-1, `server.url` 없음). 연결이 없어도 화면 틀은 뜬다.
  2. 앱에서만 되는 기능은 모두 플랫폼 어댑터 뒤에 있다: 공개일 연출의 진동(11-18), 푸시, 유니버설·앱 링크, 사진첩 저장, 공유 시트(overview.md 로드맵 3).
  3. 장면 엔진이 단체 사진·공유 이미지를 기기에서 그림으로 굽는다(`web-client-scene.md`). 앱은 그것을 사진첩에 바로 넣는다.
- 가정: 이 기능들로 4.2를 통과한다. 심사 결과는 알 수 없다.

### 6-2. 4.8 로그인 서비스

- 결정(11-18): 카카오 로그인을 넣으면 Apple 로그인도 함께 넣는다.
- 구조로 받는 것: `features/auth`가 로그인 수단을 목록으로 다룬다. 로그인 시트는 `platform.info`와 설정으로 받은 수단만 그린다. 수단을 더할 때 화면 흐름(3-3)은 바뀌지 않는다.
- 사실: 카카오·Apple 로그인 계약이 아직 없다. 3-3의 "걸려던 것" 보관(`sessionStorage`)은 다른 화면으로 다녀오는 로그인에 필요하다.

### 6-3. 5.1.1(v) 앱 안 계정 삭제

- 사실: 계약 `accounts-delete.md`(미리 보기 → 삭제 인증번호 → 삭제)가 main에 있다.
- 결정(12-04 Q12-3): 12/25 웹에는 "내 데이터 지우기" 화면을 넣지 않고 문의로 받는다. 스토어 앱 전에는 넣는다.
- 구조로 받는 것: 삭제 화면은 `features/account`의 `/more/delete` 한 곳이다. 같은 경로를 앱 안과 웹에서 연다. Google Play가 요구하는 "앱 밖 웹 링크"(login-methods.md)도 이 주소다.
- 부딪침(앱 전 예정): 삭제 확인은 문자 인증번호다(계약). Apple 로그인만 쓰는 계정은 번호가 없어 지금 계약으로는 지울 수 없다. Apple 로그인 계약 때 다시 본다.
