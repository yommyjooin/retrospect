> 독자: 대표와 에이전트. 상태: 결정(2026-12-05, 대표).

# 도메인과 Cloudflare

웹은 `retro.dogu.im`(Cloudflare Pages), API는 `api.retro.dogu.im`(Cloudflare Worker → Cloud Run)이다. Cloud Run 도메인 매핑은 `asia-northeast3`에서 쓸 수 없다. Cloudflare 무료 플랜은 origin rule의 `Host` 헤더 바꾸기를 주지 않는다(Enterprise 전용). 그래서 Worker가 Cloud Run 기본 주소(`*.run.app`)로 요청을 넘긴다.

1. (대표) Cloudflare 계정에 `dogu.im`을 Free 플랜으로 추가한다. 가져온 기존 DNS 레코드(메일 등)를 확인한다. Cloudflare가 준 네임서버 2개를 적어 둔다.
2. (대표) 후이즈: 로그인 → 도메인 관리 → `dogu.im` → 네임서버 변경 → 1·2차에 Cloudflare 네임서버를 넣고 저장한다. DNSSEC가 켜져 있으면 먼저 끈다. 반영까지 최대 48시간.
3. Pages 프로젝트에 사용자 지정 도메인 `retro.dogu.im`을 단다.
4. Worker `retro-api`를 만들고 Worker 사용자 지정 도메인(Custom Domain)으로 `api.retro.dogu.im`에 단다. 이 방식은 DNS 레코드와 인증서를 Cloudflare가 만든다. Worker는 경로·쿼리·메서드·본문·헤더를 Cloud Run 기본 주소로 넘긴다. `Host`는 `*.run.app` 주소가 된다(그대로 두면 Cloud Run이 받지 않는다). `Origin`은 그대로 넘긴다(CSRF 검사, `docs/architecture/web-client-auth.md` 5-2). 응답은 응답(`Set-Cookie` 포함)을 그대로 돌려준다. 쿠키 이름이 `__Host-`라 `Domain`이 없고, 브라우저는 `api.retro.dogu.im` 쿠키로 저장한다. 가정: Worker 코드와 `Origin`·`X-Forwarded-For` 처리는 #80에서 backend-dev가 정한다.
5. Cloud Run 서비스는 기본 주소를 켜 둔다. 기본 주소로 직접 오는 요청을 막을지(공유 비밀 헤더 검사 등)는 #80에서 정한다.
6. 비용: Worker 무료 플랜은 하루 10만 요청이다. CORS 사전 요청(`OPTIONS`)도 요청으로 센다. 공개일(12/25) 전에 Workers 유료(월 5달러, 월 1,000만 요청 포함)로 올린다(대표 승인 12-05). 올리는 시점은 부하 테스트(`loadtest.md`) 결과로 정한다.
