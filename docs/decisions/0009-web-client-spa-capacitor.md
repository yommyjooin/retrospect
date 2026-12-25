# 0009. 웹 클라이언트: adapter-static SPA + Capacitor 한 코드, 토큰 보관, 장면 엔진 분리

- 상태: 결정
- 날짜: 2026-12-05
- 결정한 사람: 대표 (frontend-dev 제안, `web-client-rules.md` 5절 D-1·D-2·D-4)

## 맥락

`web/` 코드를 시작하기 전에 구조를 정해야 한다(이슈 #35). 세 가지가 되돌리기 어렵다.

1. 빌드 방식. overview.md "플랫폼 로드맵" 3은 웹 코드를 adapter-static SPA(서버 기능 없음)로 빌드하고 Capacitor(8.x)로 감싼다고 적었다. ADR로 남긴 적은 없다.
2. 세션 토큰 보관. `docs/engineering/frontend.md` 2절과 `docs/product/requirements/auth.md` 37행은 "SvelteKit 서버가 httpOnly 쿠키에 둔다, 브라우저 JS가 토큰을 읽지 않는다"고 한다. SPA에는 SvelteKit 서버가 없다. 계약 auth는 토큰을 응답 본문으로 주고 `Authorization: Bearer`로만 받는다. 토큰은 30일 절대 만료다.
3. 픽셀 장면. 마당·공개일 연출·단체 사진·지난 시즌·아지트 방·닉네임 짓기가 같은 그림 규칙(정수 배율, 자리 계산)을 쓴다. frontend.md 1절에는 이것을 둘 자리가 없다.

설계 전문: `docs/architecture/web-client.md`(문서 목록이 머리에 있다), `web-client-auth.md`, `web-client-ui.md`, `web-client-scene.md`, `web-client-parts.md`, `web-client-rules.md`.

## 선택지

1. 빌드
   - A. adapter-static SPA 하나를 웹(Cloudflare)과 Capacitor 앱이 함께 쓴다 — 코드 하나, 서버 비용 없음, 앱 안에 묶어 오프라인에서도 뜬다 / 첫 화면 왕복이 하나 더, SEO 약함(우리에게 필요 없음).
   - B. 웹은 SSR(adapter-cloudflare), 앱은 따로 정적 빌드 — 웹에서 httpOnly 쿠키를 쓸 수 있다 / 빌드 둘, 서버 코드가 웹에 생긴다, Cloudflare 실행 비용 가능.
2. 웹 토큰 보관
   - W1 `localStorage` — 30일 유지, 서버 변경 없음 / XSS면 토큰이 털릴 수 있다.
   - W2 `sessionStorage` — 탭을 닫으면 끝 / 카카오톡에서 열 때마다 문자 인증(비용), XSS에는 W1과 같다.
   - W4 웹 앞 프록시 + httpOnly 쿠키 — JS가 못 읽는다 / 서버 기능 없음을 되돌린다, 요청마다 한 번 더, 비용 가능.
   - W5 API가 같은 사이트 쿠키 발급 — JS가 못 읽는다 / 계약 auth 변경, 도메인 정리가 먼저.
3. 앱 토큰 보관
   - A1 Capacitor Preferences — 공식 / 암호화 아님(UserDefaults, SharedPreferences).
   - A2 Keychain/Keystore 플러그인 — 암호화 / 커뮤니티 플러그인.
4. 장면
   - S1 `ui/` 안에 둔다(frontend.md 1절 그대로) — 폴더 변경 없음 / 디자인 부품과 자리 계산·움직임·이미지 굽기가 섞인다.
   - S2 `lib/scene/` 장면 엔진으로 나눈다(canvas 2D + 누르는 곳은 DOM 버튼) — 여러 화면이 한 규칙을 쓴다, 자리 계산을 숫자로 검사, 단체 사진을 바로 굽는다 / 폴더 하나 늘어남.

## 결정 (대표 2026-12-05)

- 빌드: 1-A. `ssr = false`, `fallback: 'index.html'`, prerender 없음. 결정(overview.md)을 ADR로 남긴다.
- 웹 토큰: W5. 결정(대표 2026-12-05, D-1). API가 `HttpOnly`·`Secure`·`SameSite`(Lax 이상) 쿠키로 세션을 준다. 브라우저 JS는 토큰을 읽지 않는다. 웹의 토큰 어댑터는 아무것도 하지 않는다(no-op).
  - 근거(대표): RFC 10017(BCP 212, 2026-08)은 개인정보를 다루는 앱에 서버 쪽 쿠키 세션(BFF 계열)을 권한다. 같은 도메인 앱은 서버 쪽 쿠키 세션 상태를 쓰라고 한다. `localStorage`는 그 출처의 악성 스크립트가 읽는다. OWASP HTML5 Security Cheat Sheet는 세션 식별자를 `localStorage`에 두지 말라고 한다.
  - 조건: 웹과 API가 같은 사이트다(웹 `retrospect.dogu.im` + API `api.retrospect.dogu.im`, D-3 결정 12-05).
  - 처음 제안(W1 `localStorage`)은 버렸다. 제안 이유였던 "서버 기능 없음"은 W5에서도 지켜진다. 쿠키는 웹이 아니라 API가 준다.
- 앱 토큰: A2. 결정(대표 2026-12-05, D-2). 앱은 `Authorization: Bearer`로 보낸다. 서버는 쿠키와 Bearer를 둘 다 받는다.
- 웹과 앱의 차이는 `lib/platform/` 플랫폼 어댑터 한 곳에 둔다. 결정(대표 2026-12-05, D-4: frontend.md 1절에 반영). 화면 코드는 플랫폼을 모른다.
- 장면: S2. 결정(대표 2026-12-05, D-4: frontend.md 1절에 반영). 장면 엔진은 API를 모르고 답 본문 칸이 없는 입력만 받는다.

## 결과

- frontend.md 1·2·3·4절은 2026-12-05에 고쳤다(D-4, D-1). 요구사항 auth 37행도 같은 날 W5로 고쳤다(`web-client-rules.md` 4절 표).
- 서버 몫(`web-client-auth.md` 8절): 계약 auth 변경(쿠키 발급, 쿠키·Bearer 둘 다 받기, 로그아웃·계정 삭제 때 쿠키 지우기), CSRF(`SameSite` + `Origin` 허용 목록 검사), CORS(웹 출처에 `Access-Control-Allow-Credentials: true`, 와일드카드 금지, `Retry-After` 노출). 계약 변경은 `/feature` 순서와 대표 승인을 거친다.
- 감수할 것: XSS가 생기면 토큰은 훔치지 못해도 페이지가 열린 동안 그 사람으로 요청을 보낸다. 웹에는 제3자 스크립트가 없다(측정·오류 보고 모두 우리 API, D-6·D-9). 그래서 CSP와 `{@html}` 금지를 그대로 두고 CI에서 검사한다(`web-client-rules.md` 1-2).
- 웹과 API를 같은 사이트 주소에 두는 일(도메인 정하기, API 도메인 연결)이 서버 쿠키 발급보다 먼저다.
- 오류 수집(D-9): 12/25부터 클라이언트·서버 모두, 도구는 우리 API → GCP Cloud Logging·Error Reporting(대표 12-05).
- 측정(D-6): 웹 → 우리 API → GCP, 서버 이벤트. 제3자 측정 스크립트 없음(대표 12-05, 초대 링크가 능력 URL이라서).
- 도메인(D-3): 웹 `retrospect.dogu.im`, API `api.retrospect.dogu.im`(대표 12-05. 12-21 #658에서 retro.dogu.im을 바꿈, API는 #665, 웹은 12-22 #668에서 retrospect.dogu.im).
- API 연결: Cloudflare Worker → Cloud Run 기본 주소(대표 12-05, 서울 리전은 도메인 매핑이 없다). 공개일 전 Workers 유료 월 5달러 승인.
- 다시 볼 조건
  - API를 웹과 다른 사이트에 두게 되면 웹 세션(W5)을 다시 본다.
  - 오류 수집 도구(D-9)가 제3자 스크립트면 CSP와 XSS 줄이기를 다시 본다.
  - 측정 도구(D-6)를 제3자로 바꾸면 CSP와 `Referrer-Policy`, 초대 코드 경로 노출을 다시 본다.
  - 공개일 연출이 중간급 Android에서 초당 30프레임 아래면 장면 렌더 방식(WebGL 등)을 다시 본다.

## 12-22 개정 (#671): 방문 분석 비콘

위 "결과"의 D-6 줄("제3자 측정 스크립트 없음")과 "감수할 것"의 "웹에는 제3자 스크립트가 없다"에 예외 하나를 더한다. 본문은 12-05 결정 기록으로 남긴다.

- 결정(대표 12-22, "응"): 방문 분석 도구는 Cloudflare Web Analytics다. 웹은 수동 스니펫으로 비콘을 싣는다. 자동 주입은 쓰지 않는다.
- 우리 API → GCP 측정(화면 보기·Web Vitals)과 서버 이벤트는 그대로 둔다.
- 조건(초대 코드가 비콘 요청으로 나가지 않게 한다):
  1. 웹은 `/i/` 문서에서 비콘을 싣지 않는다. 앞 주소(referrer)가 `/i/`인 문서에서도 싣지 않는다.
  2. 비콘 설정은 `spa: false`다. 비콘은 화면 이동을 보고하지 않는다.
  3. 비콘을 실은 문서는 `/i/`로 클라이언트 이동하지 않는다. 웹은 문서를 새로 연다(`beforeNavigate`).
- 이유(3): 비콘은 `spa: false`여도 load와 탭 숨김 때 그 순간의 경로를 보낸다(비콘 코드 2026.10.1).
- CSP 예외: `script-src`에 비콘 파일 한 개, `connect-src`에 `https://cloudflareinsights.com` 하나. `Referrer-Policy: same-origin`은 그대로다.
- 구현 `web/src/lib/platform/analytics.ts`. 운영 절차와 가정 `docs/ops/analytics.md`.
- 개정 12-26 (#787, PM 결정): 조건 1·3을 허용 목록으로 바꾼다. 비콘은 로그인하지 않은 것이 확인되고 웹 첫 주소 화면이 보인 `/`와 `/privacy`에서만 싣고, 그 밖은 모두 막는다(닉네임·시즌 id가 든 경로도 `/i/` 말고 더 있었다). 목록 밖 경로에 있었던 문서에서는 싣지 않고, 비콘 문서는 목록 밖으로 문서를 새로 열며, 떠날 때의 보고는 목록 밖 주소면 막는다. 위 1·3의 `/i/`는 이 개정으로 "목록 밖"으로 읽는다. 자세한 것은 `docs/ops/analytics.md`.
- 다시 볼 조건: 첫 배포 뒤 `cdn-cgi/rum` 요청에 `/i/`가 보이면 비콘을 끈다(`VITE_CWA_TOKEN` 없이 다시 올림). CORS 오류로 `Referrer-Policy`를 바꿔야 하면 초대 코드 노출을 다시 본다.
