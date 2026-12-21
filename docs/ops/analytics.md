# 방문 분석: Cloudflare Web Analytics (#671)

> 독자: 대표(대시보드 할 일)와 에이전트. 상태: 초안 (2026-12-22). 운영에서 아직 켜지 않았다. 배포 체크리스트 카드 19와 맞춘다.

결정(대표 12-22): 방문 분석 도구는 Cloudflare Web Analytics(CWA)다. 쿠키가 없고 무료다. 행동 숫자(초대 열기 → 답)는 `funnel.md`의 서버 이벤트가 맡는다. CWA는 방문·기기·유입 경로를 본다.

## 방식: 수동 스니펫 + `/i/`에서는 싣지 않음

고른 것은 (나)다. 웹 코드가 비콘을 싣는다(`web/src/lib/platform/analytics.ts`, 앱 시작 때 `hooks.client.ts`의 `init`이 부른다).

근거는 공식 문서(`developers.cloudflare.com/web-analytics/`)와 비콘 파일(`beacon.min.js` 2026.10.1)을 읽은 것이다.

1. (가)는 되지 않는다. 규칙(Rules)으로 경로를 빼는 기능은 Free 플랜에서 규칙 0개다(문서 "Limits"). `dogu.im`은 Free다.
2. (가)가 되더라도 부족하다. 규칙은 HTML을 내려줄 때 비콘을 넣을지 정한다. SPA 안의 화면 이동에는 걸리지 않는다.
3. 비콘은 SPA 이동을 따로 보고한다(문서 "Web Analytics for SPAs"). 이동마다 그때 주소(`location`)와 앞 주소(`referrer`)를 보낸다. 비콘은 쿼리와 해시를 지우지만 경로는 남긴다(`beacon.min.js`).
4. `"spa": false`(문서에 있는 옵션)는 이동 보고만 끈다. 비콘 코드(2026.10.1)를 읽으면 `spa: false`여도 두 보고가 남는다. 하나는 불러오기가 끝난 뒤의 load 보고이고, 다른 하나는 탭을 숨길 때(`visibilitychange`)의 보고다. 둘 다 보내는 순간의 `window.location.pathname`을 쓴다. `/`에서 비콘을 싣고 `/i/ABCD-EFGH`로 클라이언트 이동한 뒤 탭을 숨기면 `/i/ABCD-EFGH`가 나간다. 공식 문서는 이것을 적지 않았다. 코드에서 읽은 것이다.
5. 그래서 세 가지를 함께 한다(`web/src/lib/platform/analytics.ts`).
   - `/i/` 문서(앞 문서가 `/i/`인 경우 포함)에서는 비콘을 싣지 않는다.
   - `spa: false`로 이동 보고를 끈다.
   - 비콘을 실은 문서(싣는 즉시부터)는 `/i/`로 클라이언트 이동하지 않는다. 루트 레이아웃의 `beforeNavigate`가 이동을 취소하고 `location.assign`으로 문서를 새로 연다. 새 문서는 `/i/`라 비콘이 없다. 앞 문서의 마지막 보고는 앞 주소로 나간다. 링크, `goto`, 뒤로 가기 모두 이 훅을 지난다. 대소문자는 가리지 않는다(`/I/CODE`).
6. 값: 시즌 목록에서 마당으로 갈 때처럼 `/i/`로 가는 이동은 문서를 새로 연다(전체 불러오기 한 번). 그리고 초대 링크로 처음 연 방문은 CWA에 잡히지 않는다. 그 숫자는 `invite_opened` 서버 이벤트(`funnel.md`)로 본다. CWA가 보는 것은 `/i/` 밖 문서의 방문이다.
7. 시험: `web/tests/acceptance/analytics/invite-leak.e2e.ts`가 실제 비콘처럼 load와 탭 숨김 때 `location.pathname`을 보내는 가짜 비콘으로 `/` → 클라이언트 이동 `/i/CODE` → 탭 숨김을 돌려 `/i/`가 담긴 요청이 없음을 본다. 막는 훅을 빼면 이 시험이 실패한다. 데모 빌드(올리지 않음)는 시험용 전역 `__cwaToken`이 있을 때만 비콘을 싣는다.
8. 아직 확인하지 않은 것(가정): 실제 비콘의 보고 시점과 내용은 코드를 읽어 안 것이다. 첫 배포 때 아래 "켠 뒤 확인" 3번으로 본다.

## 웹 쪽이 한 것

- 빌드 환경 변수 `VITE_CWA_TOKEN`에 사이트 토큰이 있을 때만 비콘을 싣는다. 값은 저장소에 두지 않는다. 토큰은 비콘이 브라우저로 내려보내는 공개 값이지만 비밀처럼 다룬다(저장소·로그에 쓰지 않는다).
- 개발 서버, 모의 API, 데모 빌드, 앱(Capacitor) 웹뷰에서는 싣지 않는다.
- CSP(`web/csp.config.js`)에 둘만 더했다. 다른 지시어는 넓히지 않았다.
  - `script-src`: `https://static.cloudflareinsights.com/beacon.min.js`(파일 하나)
  - `connect-src`: `https://cloudflareinsights.com`(수동 스니펫이 보내는 곳)
- `Referrer-Policy: same-origin`은 그대로다.

## 대표가 Cloudflare 대시보드에서 할 일

배포 체크리스트 카드 19에 맞춘다. 순서를 지킨다. 4번 전에 웹을 올리면 비콘이 없는 채로 도는 것뿐이고 해는 없다.

1. Cloudflare 대시보드 → 계정의 Web Analytics → Add a site. 호스트 이름에 `retrospect.dogu.im`을 쓴다.
2. 자동 주입을 끈다. 사이트의 Manage site에서 설정을 **Enable with JS Snippet installation**(수동)으로 둔다. 자동 주입이 켜져 있으면 `/i/` 화면에도 비콘이 들어간다. 한 페이지에 비콘이 둘 도는 것도 막는다(문서: 페이지당 스니펫 하나).
3. Pages 프로젝트 `retrospect-web` → Settings에 Web Analytics 켜기가 있으면 끈다. (이 칸은 Pages가 자동 주입을 켜는 칸이다. 화면에 없으면 건너뛴다.)
4. Manage site의 JS 스니펫에서 `token` 값만 복사한다. 이 값은 채팅·이슈·저장소에 붙이지 않는다.
5. 웹을 올릴 때 빌드 명령에 토큰을 준다(`deploy.md` 11-1의 빌드 줄):
   ```bash
   VITE_API_BASE_URL=https://api.retrospect.dogu.im VITE_CWA_TOKEN=<복사한 token> npm run build
   ```
   그 뒤 `wrangler pages deploy` 줄은 그대로다. 변수가 없으면 비콘 없이 빌드된다.
6. 대시보드에 Rules가 보여도 만들지 않는다. Free 플랜은 0개다. 만든 규칙이 있으면 `/i/` 제외 규칙으로 믿지 않는다.

## 켠 뒤 확인

1. `curl -sI https://retrospect.dogu.im/ | grep -i content-security-policy` 줄에 `static.cloudflareinsights.com/beacon.min.js`와 `cloudflareinsights.com`이 있다.
2. 브라우저(시크릿 창)로 `https://retrospect.dogu.im/`를 연다. 개발자 도구 Network에서 `beacon.min.js`가 200이고 `cdn-cgi/rum`이 `cloudflareinsights.com`으로 나간다. 화면을 떠나거나 탭을 숨기면 한 번 더 나간다. 응답 204가 아니고 CORS 오류가 나면 아래 "문제" 1번.
3. 초대 링크(`/i/<코드>`)로 처음 연 창과, `/`에서 열고 내 시즌으로 들어간 창에서 Network를 본다. 첫째는 `beacon.min.js` 요청이 없다. 둘째는 `cdn-cgi/rum` 요청 본문(Payload)의 `location`이 `/`이고 `/i/`가 없다. 탭을 닫기 직전 보고(`visibilitychange`)도 본다. `/i/`가 보이면 바로 에이전트에게 알린다. 그때까지 `VITE_CWA_TOKEN` 없이 다시 올려 끈다.
4. 몇 분 뒤 Web Analytics 대시보드에 방문이 보인다.

## 문제

1. `cdn-cgi/rum`이 CORS 오류. 공식 FAQ는 비콘 요청에 `Referer` 헤더가 필요하다고 한다(곧 `Origin`만 필요하게 바뀐다고 함). 우리는 `Referrer-Policy: same-origin`이라 다른 출처(`cloudflareinsights.com`)로 `Referer`가 가지 않는다. 오류가 나면 에이전트에게 알린다. 헤더를 임의로 바꾸지 않는다. 바꾸면 초대 코드가 `Referer`로 나가는지 먼저 본다(후보: `strict-origin-when-cross-origin`, 다른 출처에는 출처만 간다).
2. 광고 차단기는 비콘을 막는다(공식 FAQ). 숫자는 실제보다 적다.
3. 비콘이 안 싣는 곳: 앱 웹뷰, `/i/` 화면, 개발·데모 빌드.

## 처리방침에 쓸 사실 (PM이 한 줄 더한다)

출처는 공식 문서다. `web-analytics/about`, `web-analytics/data-metrics/data-origin-and-collection`, `speed/observatory/rum-beacon`.

- 수집 항목: 성능 값(페이지 불러오는 시간, Core Web Vitals), 처음 불러온 주소(쿼리·해시 제외), 앞 주소, 브라우저·운영체제·기기 종류, 국가(IP에서 추정). 번호·닉네임·답은 수집하지 않는다.
- 쿠키·기기 저장: 없다. 비콘은 쿠키, localStorage, sessionStorage, IndexedDB를 쓰지 않는다. 방문자를 사이트 사이로 추적하지 않는다고 적혀 있다.
- IP: 요청은 IP를 받지만 가까운 Cloudflare 데이터센터에서 버리고 핵심 데이터베이스와 로그에 저장하지 않는다.
- 처리자: Cloudflare, Inc.(미국). 우리가 이미 웹 호스팅(Pages)과 API 중계(Worker)에 쓰는 회사다.
- 국외 이전: 있다. 처리는 요청이 닿는 가장 가까운 Cloudflare 데이터센터에서 하고, 방문자 나라가 아닌 곳일 수 있다(문서: "may be processed in a different country or region"). 한국 방문자의 처리 위치를 문서가 정해 주지 않는다. 처리방침의 국외 이전 항목에 Cloudflare 한 줄을 넣는다.
- 초대 코드: 수집하지 않는다(위 "방식" 4–5).
- EU: Free 사용자는 EEA·영국·스위스 방문자를 기본으로 빼는 설정이 있다는 문서가 있다. 우리 서비스는 한국 대상이라 이 설정은 건드리지 않는다. 한국 방문자에는 영향이 없다.
