# 도메인과 Cloudflare

> 독자: 대표와 에이전트. 상태: 결정(2026-12-05, 대표).

웹은 `retrospective.dogu.im`(Cloudflare Pages), API는 `api.retrospective.dogu.im`(Cloudflare Worker → Cloud Run)이다. Cloud Run 도메인 매핑은 `asia-northeast3`에서 쓸 수 없다. Cloudflare 무료 플랜은 origin rule의 `Host` 헤더 바꾸기를 주지 않는다(Enterprise 전용). 그래서 Worker가 Cloud Run 기본 주소(`*.run.app`)로 요청을 넘긴다.

1. (대표) Cloudflare 계정에 `dogu.im`을 Free 플랜으로 추가한다. 가져온 기존 DNS 레코드(메일 등)를 확인한다. Cloudflare가 준 네임서버 2개를 적어 둔다.
2. (대표) 후이즈: 로그인 → 도메인 관리 → `dogu.im` → 네임서버 변경 → 1·2차에 Cloudflare 네임서버를 넣고 저장한다. DNSSEC가 켜져 있으면 먼저 끈다. 반영까지 최대 48시간.
3. Pages 프로젝트에 사용자 지정 도메인 `retrospective.dogu.im`을 단다.
4. Worker `retro-api`를 만들고 Worker 사용자 지정 도메인(Custom Domain)으로 `api.retrospective.dogu.im`에 단다. 이 방식은 DNS 레코드와 인증서를 Cloudflare가 만든다. Worker는 경로·쿼리·메서드·본문·헤더를 Cloud Run 기본 주소로 넘긴다. `Host`는 `*.run.app` 주소가 된다(그대로 두면 Cloud Run이 받지 않는다). `Origin`은 그대로 넘긴다(CSRF 검사, `docs/architecture/web-client-auth.md` 5-2). 응답(`Set-Cookie` 포함)은 그대로 돌려준다. 쿠키 이름이 `__Host-`라 `Domain`이 없고, 브라우저는 `api.retrospective.dogu.im` 쿠키로 저장한다. Worker 코드는 `infra/worker/`(절차 `infra/worker/README.md`, #80). 클라이언트가 보낸 `X-Forwarded-For`는 버리고 `CF-Connecting-IP`로 덮어쓴다. `*.workers.dev` 주소는 끈다(`workers_dev = false`).
5. Cloud Run 서비스는 기본 주소를 켜 둔다. 기본 주소로 직접 오는 요청은 공유 비밀 `X-Origin-Secret`으로 막는다(`contracts/auth.md` "기본 주소 직접 접근 막기", 서버 환경 변수 `ORIGIN_SECRET`). Worker가 같은 비밀을 붙인다(`wrangler secret put ORIGIN_SECRET`). Worker 비밀이 없거나 형식이 틀리면 Worker는 요청을 넘기지 않고 `503 {"error": "unavailable"}`이다. 확인은 `/health`가 아니라 `/health/db`로 한다(`/health`는 프로브용이라 검사하지 않는다).
6. 비용: Worker 무료 플랜은 하루 10만 요청이다. CORS 사전 요청(`OPTIONS`)도 요청으로 센다. 공개일(12/25) 전에 Workers 유료(월 5달러, 월 1,000만 요청 포함)로 올린다(대표 승인 12-05). 올리는 시점은 부하 테스트(`loadtest.md`) 결과로 정한다.
