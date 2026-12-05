# 0009. 웹 클라이언트: adapter-static SPA + Capacitor 한 코드, 토큰 보관, 장면 엔진 분리

- 상태: 제안
- 날짜: 2026-12-05
- 결정한 사람: frontend-dev 제안 (대표 결정 대기)

## 맥락

`web/` 코드를 시작하기 전에 구조를 정해야 한다(이슈 #35). 세 가지가 되돌리기 어렵다.

1. 빌드 방식. overview.md "플랫폼 로드맵" 3은 웹 코드를 adapter-static SPA(서버 기능 없음)로 빌드하고 Capacitor(8.x)로 감싼다고 적었다. ADR로 남긴 적은 없다.
2. 세션 토큰 보관. `docs/engineering/frontend.md` 2절과 `docs/product/requirements/auth.md` 37행은 "SvelteKit 서버가 httpOnly 쿠키에 둔다, 브라우저 JS가 토큰을 읽지 않는다"고 한다. SPA에는 SvelteKit 서버가 없다. 계약 auth는 토큰을 응답 본문으로 주고 `Authorization: Bearer`로만 받는다. 토큰은 30일 절대 만료다.
3. 픽셀 장면. 마당·공개일 연출·단체 사진·지난 시즌·아지트 방·닉네임 짓기가 같은 그림 규칙(정수 배율, 자리 계산)을 쓴다. frontend.md 1절에는 이것을 둘 자리가 없다.

설계 전문: `docs/architecture/web-client.md`(문서 목록이 머리에 있다), `web-client-ui.md`, `web-client-scene.md`, `web-client-parts.md`, `web-client-rules.md`.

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

## 결정 (제안, 일부 결정 2026-12-05)

- 빌드: 1-A. `ssr = false`, `fallback: 'index.html'`, prerender 없음. 결정(overview.md)을 ADR로 남긴다.
- 웹 토큰(제안, D-1 대기): W1 + XSS 줄이기(CSP, `{@html}` 금지, 제3자 스크립트는 측정 하나만(D-6 결정), 토큰은 `lib/platform/token` 한 곳). 가장 큰 이유: 서버 기능 없음과 30일 로그인을 함께 지키는 길이 W1뿐이다.
- 앱 토큰: A2. 결정(대표 2026-12-05, D-2). 토큰은 30일 동안 계정 전체 권한이다.
- 웹과 앱의 차이는 `lib/platform/` 플랫폼 어댑터 한 곳에 둔다. 결정(대표 2026-12-05, D-4: frontend.md 1절에 반영). 화면 코드는 플랫폼을 모른다.
- 장면: S2. 결정(대표 2026-12-05, D-4: frontend.md 1절에 반영). 장면 엔진은 API를 모르고 답 본문 칸이 없는 입력만 받는다.
- 상태가 "제안"인 이유: 웹 토큰(D-1)이 대기다. 빌드 줄은 overview.md 결정을 옮긴 것이다. 앱 토큰·플랫폼 어댑터·장면은 2026-12-05 결정이다. 웹 토큰(W1)은 요구사항 auth의 보안 규칙을 바꾸므로 대표가 정한다(`web-client-rules.md` D-1).

## 결과

- frontend.md 1·3·4절은 2026-12-05에 고쳤다(D-4). 2절 토큰 문장과 요구사항 auth 37행은 D-1 뒤에 고친다(`web-client-rules.md` 4절 표).
- 서버에 CORS가 필요하다: 웹 주소, `capacitor://localhost`, `https://localhost` 허용, `Retry-After` 노출, 자격 증명 없음(`web-client.md` 4-5).
- 감수할 것: XSS가 생기면 토큰을 최대 30일 쓸 수 있다. 그래서 CSP와 lint를 CI에서 검사한다(`web-client-rules.md` 1-2).
- 다시 볼 조건
  - 웹과 API가 같은 등록 도메인 아래로 정해지면 W5를 다시 본다.
  - 측정 도구(D-6)를 고를 때, 그리고 오류 보고 도구(D-9)를 붙일 때 웹 토큰 보관을 다시 본다.
  - 공개일 연출이 중간급 Android에서 초당 30프레임 아래면 장면 렌더 방식(WebGL 등)을 다시 본다.
