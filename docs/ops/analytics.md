# 방문 분석: Cloudflare Web Analytics (#671)

> 독자: 대표(대시보드 할 일)와 에이전트. 상태: 2026-12-26 개정(#787). 0.10.0부터 켜져 있다. 배포 체크리스트 카드 19와 맞춘다.

결정(대표 12-22): 방문 분석 도구는 Cloudflare Web Analytics(CWA)다. 쿠키가 없고 무료다. 행동 숫자(초대 열기 → 답)는 `funnel.md`의 서버 이벤트가 맡는다. CWA는 방문·기기·유입 경로를 본다.

## 방식: 수동 스니펫 + 허용 목록(로그인 전 `/`, `/privacy`)

고른 것은 (나)다. 웹 코드가 비콘을 싣는다(`web/src/lib/platform/analytics.ts`, 앱 시작 때 `hooks.client.ts`의 `init`이 `startAnalytics`를 부른다).

근거는 공식 문서(`developers.cloudflare.com/web-analytics/`)와 비콘 파일(`beacon.min.js` 2026.10.1)을 읽은 것이다.

1. (가)는 되지 않는다. 규칙(Rules)으로 경로를 빼는 기능은 Free 플랜에서 규칙 0개다(문서 "Limits"). `dogu.im`은 Free다.
2. (가)가 되더라도 부족하다. 규칙은 HTML을 내려줄 때 비콘을 넣을지 정한다. SPA 안의 화면 이동에는 걸리지 않는다.
3. 비콘은 SPA 이동을 따로 보고한다(문서 "Web Analytics for SPAs"). 이동마다 그때 주소(`location`)와 앞 주소(`referrer`)를 보낸다. 비콘은 쿼리와 해시를 지우지만 경로는 남긴다(`beacon.min.js`).
4. `"spa": false`(문서에 있는 옵션)는 이동 보고만 끈다. 비콘 코드(2026.10.1)를 읽으면 `spa: false`여도 두 보고가 남는다. 하나는 불러오기가 끝난 뒤의 load 보고이고, 다른 하나는 탭을 숨길 때(`visibilitychange`)의 보고다(공식 FAQ도 같다). 둘 다 보내는 순간의 `window.location.pathname`을 쓴다. 보고 경로를 정하거나 떠날 때 보고를 끄는 공식 설정은 없다.
5. 막은 곳이 `/i/` 하나였을 때(#671)는 `/azit/<닉네임>` 같은 닉네임·시즌 id가 든 경로가 비콘으로 나갈 수 있었다(#787). 그래서 허용 목록으로 바꿨다(PM 결정 12-26). 비콘을 싣는 곳은 둘뿐이다.
   - `/`: 로그인하지 않은 것이 확인되고(`GET /auth/me` 401) 웹 첫 주소 화면(로그인 화면)이 그려진 뒤. 세션 확인 중이거나 확인이 실패한 때는 로그인 버튼이 보여도 싣지 않는다. 웹 첫 주소 화면이 신호를 준다(`signalFirstAddressShown`).
   - `/privacy`: 경로 규칙만 넣었다. 라우트는 #120이 더한다.
   목록 밖은 모두 막는다. 새 라우트는 목록에 없으니 저절로 막힌다. 목록에 줄을 더하는 것은 "이 주소를 밖으로 보내도 된다"는 결정이다(`web/tests/acceptance/analytics/routes.ts`).
6. 목록 안 문서라도 이 탭이 목록 밖 경로에 있었던 적이 있으면 이 탭에서는 싣지 않는다(탭 표시). 탭 표시는 `sessionStorage` 키 `analytics:tab-left-list`, 값 `1` 하나이고 주소는 적지 않는다. 문서가 목록 밖에서 시작할 때와 목록 밖으로 가기 전(앱 안 이동의 이동 전·후)에 남긴다. 탭을 닫으면 사라진다. 표시를 읽거나 쓰지 못하면(저장소 차단) 싣지 않는다. 토큰이 없는 빌드는 표시를 읽지도 쓰지도 않는다.
   - 이유: 비콘을 실을 때 이 탭의 앞 기록이 모두 목록 안이면 같은 문서 기록에 목록 밖 주소가 있을 수 없다. 그래서 뒤로·앞으로가 `popstate`로 목록 밖 주소를 가리켜 비콘이 그 주소를 보고하는 길이 없다. 새로고침, 같은 주소 다시 열기(`location.assign`·`replace`·링크·주소창), 뒤로·앞으로, 탭 복제(`sessionStorage`가 복사됨), 카카오 왕복을 한 규칙이 덮는다. QA가 실제 비콘으로 재현한 길(앱 안에서 `/i/코드` → `/`, 새로 열거나 새로고침하고 비콘 파일이 오기 전에 뒤로)이 이것이다. 탐색 종류(`navigate`·`reload`)만 보는 규칙은 같은 주소를 새로 열면 `navigate`라서 부족했다.
   - 앞 문서가 우리 출처의 목록 밖이면(`referrer`) 싣지 않는다. 이것은 남긴다: 링크를 새 탭(`noopener`, 탭 표시 없음)으로 열면 이 탭은 처음이라 표시가 없지만 비콘이 `referrer`를 보낸다. 다른 사이트에서 온 방문은 유입 경로라 막지 않는다.
   - 깨려고 해 본 것: 세션 복원(탭을 닫았다 다시 열기)은 브라우저가 `sessionStorage`를 되살리지 않으면서 기록만 되살리면 표시 없이 목록 밖 기록이 남을 수 있다(직접 확인하지 못함). 새 창·새 탭은 `noopener`이면 기록이 비어 있어 안전하고, `window.open`(opener 있음)은 `sessionStorage`가 복사된다. bfcache로 되살아난 문서는 메모리 그대로라 새로 싣는 일이 없다. 탭 표시가 생기기 전 빌드로 열어 둔 탭은 표시가 없다(배포 직후 한 번).
7. 비콘을 실은 문서는 목록 밖으로 클라이언트 이동하지 않는다. 비콘을 요청한 때부터 실은 것으로 친다(파일이 오기 전도).
   - 링크·`goto`: 루트 레이아웃의 `beforeNavigate`가 이동을 취소하고 `location.assign`으로 문서를 새로 연다.
   - 로그인을 마치고 시즌 탭으로 가는 이동: 웹 첫 주소 화면이 `location.replace`로 문서를 새로 연다(기록을 바꿔 넣으므로 브라우저 뒤로는 `/` 앞 페이지). "로그인했어요" 토스트는 새 문서로 갈 때(`willOpenNewDocument`) 첫 주소 화면에서 띄우지 않고 이 탭의 `sessionStorage`에 열 주소와 함께 맡겨 새 문서가 한 번만 띄운다. 새 문서로 가지 않으면(비콘 없음) 지금 그대로 첫 주소 화면에서 띄운다. 새 문서 열기가 실패하면 토스트는 없고, 맡긴 값은 다음 문서가 쓰든 안 쓰든 지운다.
   - 뒤로·앞으로(둘째 방어. 첫 방어는 위 6의 탭 표시): 주소가 앱 코드보다 먼저 바뀌고, 이동 중에 시작한 이동에는 SvelteKit(3.5.0)이 `beforeNavigate`를 부르지 않는다. 그래서 `popstate` 캡처 리스너가 목록 밖 주소이면 `window.stop()`으로 이 문서의 불러오기를 멈추고(아직 오지 않은 비콘 파일이 새 문서가 오기 전에 와서 목록 밖 주소를 보고하는 것을 막는다. 뮤턴트로 확인: 이것을 빼면 Chromium에서 샌다. `script` 요소를 떼는 것으로도 실제 비콘은 막히지만 `stop()`으로 충분해 두지 않는다) `location.reload()`로 그 주소의 문서를 새로 연다(기록은 그대로).
   - 문서를 떠날 때 `visibilitychange`에서 비콘이 새 주소를 보고하지 못하게, 비콘보다 먼저 건 `window` 캡처 리스너가 목록 밖 주소이면 그 이벤트를 막는다(막기 전에 클라이언트 보고를 먼저 보낸다).
8. 값: 시즌 목록에서 마당으로 갈 때처럼 목록 밖으로 가는 이동은 비콘 문서에서만 문서를 새로 연다. 로그인하지 않은 사람의 `/`에서 일어난다. 로그인한 사람은 비콘이 없어 앱 안 이동 그대로다. CWA는 유입 경로·기기를 본다. 초대 링크로 처음 연 방문과 화면별 사용은 CWA에 잡히지 않는다. 그 숫자는 서버의 `invite_opened` 이벤트와 화면 보기 기록(`funnel.md`)으로 본다.
9. 시험: `web/tests/acceptance/analytics/`가 실제 비콘처럼 load와 탭 숨김 때 `location.pathname`과 앞 문서를 적는 가짜 비콘으로 모든 라우트와 이동(링크, `goto`, 뒤로·앞으로, 이동 중의 뒤로, 로그인)을 돌린다. 가짜 비콘은 `data-cf-beacon`을 읽지 않는다(실제 비콘은 그 값이 없으면 끝난다). 그래서 가짜가 더 쉽게 샌다. 데모 빌드(올리지 않음)는 시험용 전역 `__cwaToken`이 있을 때만 비콘을 싣는다.
10. 확인한 것: 실제 비콘(`beacon.min.js`)의 떠날 때 보고는 `document`의 `visibilitychange` 리스너 하나이고, 우리 `window` 캡처 리스너가 먼저 돈다. 아직 확인하지 않은 것: 첫 배포 때 아래 "켠 뒤 확인" 3번으로 운영 빌드에서 본다.

## 웹 쪽이 한 것

- 빌드 환경 변수 `VITE_CWA_TOKEN`에 사이트 토큰이 있을 때만 비콘을 싣는다. 값은 저장소에 두지 않는다. 토큰은 비콘이 브라우저로 내려보내는 공개 값이지만 비밀처럼 다룬다(저장소·로그에 쓰지 않는다).
- 개발 서버, 모의 API, 데모 빌드, 앱(Capacitor) 웹뷰에서는 싣지 않는다.
- 싣는 곳은 허용 목록 둘(로그인 전 `/`, `/privacy`)뿐이다(위 "방식").
- CSP(`web/csp.config.js`)에 둘만 더했다. 다른 지시어는 넓히지 않았다.
  - `script-src`: `https://static.cloudflareinsights.com/beacon.min.js`(파일 하나)
  - `connect-src`: `https://cloudflareinsights.com`(수동 스니펫이 보내는 곳)
- `Referrer-Policy: same-origin`은 그대로다.

## 대표가 Cloudflare 대시보드에서 할 일

배포 체크리스트 카드 19에 맞춘다. 순서를 지킨다. 4번 전에 웹을 올리면 비콘이 없는 채로 도는 것뿐이고 해는 없다.

1. Cloudflare 대시보드 → 계정의 Web Analytics → Add a site. 호스트 이름에 `retrospect.dogu.im`을 쓴다.
2. 자동 주입을 끈다. 사이트의 Manage site에서 설정을 **Enable with JS Snippet installation**(수동)으로 둔다. 자동 주입이 켜져 있으면 허용 목록 밖 화면에도 비콘이 들어간다. 한 페이지에 비콘이 둘 도는 것도 막는다(문서: 페이지당 스니펫 하나).
3. Pages 프로젝트 `retrospect-web` → Settings에 Web Analytics 켜기가 있으면 끈다. (이 칸은 Pages가 자동 주입을 켜는 칸이다. 화면에 없으면 건너뛴다.)
4. Manage site의 JS 스니펫에서 `token` 값만 복사한다. 이 값은 채팅·이슈·저장소에 붙이지 않는다.
5. 웹을 올릴 때 빌드 명령에 토큰을 준다(`deploy.md` 11-1의 빌드 줄):
   ```bash
   VITE_API_BASE_URL=https://api.retrospect.dogu.im VITE_CWA_TOKEN=<복사한 token> npm run build
   ```
   그 뒤 `wrangler pages deploy` 줄은 그대로다. 변수가 없으면 비콘 없이 빌드된다.
6. 대시보드에 Rules가 보여도 만들지 않는다. Free 플랜은 0개다. 만든 규칙이 있으면 경로 제외 규칙으로 믿지 않는다.

## 켠 뒤 확인

1. `curl -sI https://retrospect.dogu.im/ | grep -i content-security-policy` 줄에 `static.cloudflareinsights.com/beacon.min.js`와 `cloudflareinsights.com`이 있다.
2. 브라우저(시크릿 창)로 `https://retrospect.dogu.im/`를 연다. 개발자 도구 Network에서 `beacon.min.js`가 200이고 `cdn-cgi/rum`이 `cloudflareinsights.com`으로 나간다. 화면을 떠나거나 탭을 숨기면 한 번 더 나간다. 응답 204가 아니고 CORS 오류가 나면 아래 "문제" 1번.
3. 세 창에서 Network를 본다. (가) 초대 링크(`/i/<코드>`)로 처음 연 창: `beacon.min.js` 요청이 없다. (나) 로그인한 채 `/`를 연 창과 거기서 아지트·다이어리로 옮겨 다닌 창: 요청이 없다. (다) 시크릿 창에서 `/`를 열어 로그인 화면이 보인 창: 요청이 있고 `cdn-cgi/rum` 본문(Payload)의 `location`이 `/`다. 그 창에서 로그인을 끝까지 하면 시즌 탭이 새 문서로 열리고 토스트가 한 번 보인다. 뒤로 가기·탭 숨기기·창 닫기 때 나가는 보고도 본다. `/`와 `/privacy` 밖의 `location`(`/i/`, `/azit/`, `/seasons` 등)이 하나라도 보이면 바로 에이전트에게 알린다. 그때까지 `VITE_CWA_TOKEN` 없이 다시 올려 끈다.
4. 몇 분 뒤 Web Analytics 대시보드에 방문이 보인다.

## 문제

1. `cdn-cgi/rum`이 CORS 오류. 공식 FAQ는 비콘 요청에 `Referer` 헤더가 필요하다고 한다(곧 `Origin`만 필요하게 바뀐다고 함). 우리는 `Referrer-Policy: same-origin`이라 다른 출처(`cloudflareinsights.com`)로 `Referer`가 가지 않는다. 오류가 나면 에이전트에게 알린다. 헤더를 임의로 바꾸지 않는다. 바꾸면 초대 코드가 `Referer`로 나가는지 먼저 본다(후보: `strict-origin-when-cross-origin`, 다른 출처에는 출처만 간다).
2. 광고 차단기는 비콘을 막는다(공식 FAQ). 숫자는 실제보다 적다.
3. 비콘이 안 싣는 곳: 앱 웹뷰, 허용 목록 밖의 모든 화면, 로그인한 사람, 개발·데모 빌드.

## 처리방침에 쓸 사실 (PM이 한 줄 더한다)

출처는 공식 문서다. `web-analytics/about`, `web-analytics/data-metrics/data-origin-and-collection`, `speed/observatory/rum-beacon`.

- 수집 항목: 성능 값(페이지 불러오는 시간, Core Web Vitals), 처음 불러온 주소(쿼리·해시 제외), 앞 주소, 브라우저·운영체제·기기 종류, 국가(IP에서 추정). 번호·닉네임·답은 수집하지 않는다.
- 쿠키·기기 저장: 없다. 비콘은 쿠키, localStorage, sessionStorage, IndexedDB를 쓰지 않는다. Cloudflare 문서에는 방문자를 사이트 사이로 추적하지 않는다고 적혀 있다.
- 탭 표시(우리 쪽, 비콘이 아니다): 웹 코드가 이 탭의 `sessionStorage`에 키 `analytics:tab-left-list`, 값 `1`을 남긴다. 이 탭이 방문 분석을 싣지 않는 화면에 있었다는 표시이고 주소·번호·닉네임을 적지 않는다. 탭을 닫으면 사라지고 서버로 보내지 않는다. 방문 분석 토큰이 있는 빌드에서만 읽고 쓴다.
- 우리 쪽의 다른 `sessionStorage` 키 둘(서버로 보내지 않는다): `analytics:carried-notice`는 로그인 뒤 알림 글과 열 경로이고, 바로 다음 문서가 지운다. `analytics:tab-probe`는 저장할 수 있는지 시험하는 값이고, 쓰자마자 지운다.
- IP: 요청은 IP를 받지만 가까운 Cloudflare 데이터센터에서 버리고 핵심 데이터베이스와 로그에 저장하지 않는다.
- 처리자: Cloudflare, Inc.(미국). 우리가 이미 웹 호스팅(Pages)과 API 중계(Worker)에 쓰는 회사다.
- 국외 이전: 있다. 처리는 요청이 닿는 가장 가까운 Cloudflare 데이터센터에서 하고, 방문자 나라가 아닌 곳일 수 있다(문서: "may be processed in a different country or region"). 한국 방문자의 처리 위치를 문서가 정해 주지 않는다. 처리방침의 국외 이전 항목에 Cloudflare 한 줄을 넣는다.
- 비콘이 보내는 값에는 Core Web Vitals를 낸 요소의 선택자(태그·id·클래스)와 LCP 그림 주소가 있다(비콘 코드 2026.10.1). 우리 화면은 이 값에 닉네임·초대 코드가 들어가지 않는 로그인 전 첫 주소와 `/privacy`에서만 비콘이 돈다.
- 초대 코드·닉네임·시즌 id: 수집하지 않는다(위 "방식" 5–7). 경로는 로그인 전 웹 첫 주소(`/`)와 `/privacy`만 나간다.
- EU: Free 사용자는 EEA·영국·스위스 방문자를 기본으로 빼는 설정이 있다는 문서가 있다. 우리 서비스는 한국 대상이라 이 설정은 건드리지 않는다. 한국 방문자에는 영향이 없다.
