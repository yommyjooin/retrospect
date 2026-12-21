# 방문 분석: Cloudflare Web Analytics (#671)

> 독자: 대표(대시보드 할 일)와 에이전트. 상태: 초안 (2026-12-22). 운영에서 아직 켜지 않았다. 배포 체크리스트 카드 19와 맞춘다.

결정(대표 12-22): 방문 분석 도구는 Cloudflare Web Analytics(CWA)다. 쿠키가 없고 무료다. 행동 숫자(초대 열기 → 답)는 `funnel.md`의 서버 이벤트가 맡는다. CWA는 방문·기기·유입 경로를 본다.

## 방식: 수동 스니펫 + `/i/`에서는 싣지 않음

고른 것은 (나)다. 웹 코드가 비콘을 싣는다(`web/src/lib/platform/analytics.ts`, 앱 시작 때 `hooks.client.ts`의 `init`이 부른다).

근거는 공식 문서(`developers.cloudflare.com/web-analytics/`)와 비콘 파일(`beacon.min.js` 2026.10.1)을 읽은 것이다.

1. (가)는 되지 않는다. 규칙(Rules)으로 경로를 빼는 기능은 Free 플랜에서 규칙 0개다(문서 "Limits"). `dogu.im`은 Free다.
2. (가)가 되더라도 부족하다. 규칙은 HTML을 내려줄 때 비콘을 넣을지 정한다. SPA 안의 화면 이동에는 걸리지 않는다.
3. 비콘은 SPA 이동을 따로 보낸다(문서 "Web Analytics for SPAs": Soft Navigations API, Navigation API, `pushState` 패치 중 되는 것). 이동마다 그때 주소(`location`)와 앞 주소(`referrer`)를 보낸다. 그러면 `/seasons`에서 `/i/ABCD-EFGH`로 이동할 때 초대 코드가 나간다. 비콘은 쿼리와 해시를 지우지만 경로는 남긴다(`beacon.min.js`).
4. 그래서 수동 스니펫에 `"spa": false`를 준다(문서에 있는 옵션). 이동 보고가 꺼지고 처음 불러온 주소만 남는다. 그 위에 코드가 `/i/`에서는 비콘을 싣지 않는다. 앞 화면(`document.referrer`)이 `/i/`이어도 싣지 않는다.
5. 결과: 초대 코드가 CWA로 나가는 길이 없다. 값은 이것이다. 초대 링크로 처음 연 방문은 CWA에 잡히지 않는다. 그 숫자는 `invite_opened` 서버 이벤트(`funnel.md`)로 본다. CWA가 보는 것은 `/` 같은 `/i/` 밖 주소로 불러온 방문이다.
6. 가정(첫 배포 때 확인): `spa: false`일 때 마지막 성능 보고에 처음 불러온 주소가 실린다. 비콘 코드에서는 그렇게 읽힌다. 공식 문서에는 적혀 있지 않다. 확인 방법은 아래 "켠 뒤 확인" 3번이다.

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
