# retro-api Worker

> 독자: 대표와 에이전트. 상태: #80, 코드와 테스트만. 배포 전.

`api.retrospective.dogu.im`으로 온 요청을 Cloud Run 기본 주소(`*.run.app`)로 넘기는 Cloudflare Worker다. 왜 Worker인지는 `docs/ops/domain.md`. 서버 쪽 비밀 검사 규칙은 `docs/architecture/contracts/auth.md` "기본 주소 직접 접근 막기".

## 하는 일

- 메서드·경로·쿼리·본문·헤더를 `UPSTREAM_URL`로 넘긴다. `Host`는 넘기지 않아 run.app 주소가 된다. `Origin`·`Cookie`·`X-Client`·`Authorization`·`Content-Type`은 그대로다.
- 클라이언트가 보낸 `X-Origin-Secret`은 버리고 Worker 비밀 `ORIGIN_SECRET`을 붙인다.
- 응답(상태, 본문, 헤더, 여러 개의 `Set-Cookie`)은 그대로 돌려준다. 리다이렉트는 따라가지 않는다(`redirect: "manual"`).
- 로그는 Worker 실패 두 가지에만 한 줄 남긴다: `{"event":"upstream_unavailable","reason":"config"|"fetch"}`. 주소·IP·헤더·쿠키·비밀·오류 원문은 넣지 않는다. 성공 요청에는 남기지 않는다. `wrangler.toml`에서 요청 기록(`invocation_logs`)을 끈다. 보는 법은 `docs/ops/logging.md` "Worker 로그".
- Worker 스스로 만드는 응답은 `503 {"error": "unavailable"}`(`Cache-Control: no-store`) 하나다. 서버의 전역 503과 같은 모양이다.
  - `ORIGIN_SECRET`이 없거나, 앞뒤 공백류(공백·탭·LF·CR)를 지운 값이 서버 형식(ASCII 영문·숫자·`-`·`_` 32자 이상)이 아니면: 요청을 넘기지 않는다. 틀린 비밀로 넘기면 서버가 모두 404를 주므로 설정 실수가 "없는 경로"처럼 보인다. 503으로 바로 드러나게 한다.
  - `UPSTREAM_URL`이 경로·쿼리·계정 정보 없는 `https://` 출처가 아니면: 넘기지 않는다(끝의 `/` 하나는 괜찮다).
  - upstream 연결이 실패하면(예외): 오류 내용은 싣지 않는다.
  - 이 503에는 CORS 헤더가 없다. 브라우저에서는 네트워크 오류로 보인다.

### `X-Forwarded-For` 결정

클라이언트가 보낸 `X-Forwarded-For`는 버린다. Cloudflare가 정한 `CF-Connecting-IP`가 있으면 그 값 하나로 덮어쓰고, 없으면 지운다.

- 이유: 지금 서버는 IP를 쓰지 않는다(IP 제한은 범위 밖). 그래도 클라이언트가 지어낸 값이 서버까지 가면 나중에 IP를 쓰기 시작할 때 그 값을 믿는 실수가 생긴다. Cloudflare가 직접 본 연결 주소만 넘긴다.
- 한계: Worker 바깥(Cloudflare 하위 요청, Google 프런트엔드)이 값을 덧붙일 수 있다. 서버가 IP를 쓰게 되면 그때 Cloud Run에 실제로 도착하는 헤더를 확인하고 어느 자리를 믿을지 정한다.
- `CF-Connecting-IP`, `CF-Ray` 같은 Cloudflare 헤더는 손대지 않고 넘긴다.

## 파일

- `src/index.js` — Worker(ES 모듈). 빌드 도구 없이 wrangler가 그대로 올린다. 테스트용으로 `handle(request, env, fetchImpl)`을 내보낸다.
- `wrangler.toml` — 이름 `retro-api`, `workers_dev = false`, `UPSTREAM_URL` 자리표시자. 도메인은 이 파일에 없고 배포 명령의 `--domain`으로 넣는다.
- `test/` — Node 내장 테스트. 의존성 없음. `test/index.js`가 `*.test.js`를 불러온다(Node 22는 디렉터리 인자를 재귀로 찾지 않는다). 새 테스트 파일은 거기에 한 줄 더한다.
- `package.json` — `"type": "module"`과 `test` 스크립트뿐이다. 의존성 없음.

## 테스트

레포 루트에서:

```sh
node --test infra/worker/test/
```

가짜 `fetch` 주입으로 헤더·본문·응답 전달을 보고, 로컬 http 서버로 실제 스트림 본문·`redirect: "manual"`·여러 `Set-Cookie`를 본다.

## 배포 절차

돌리는 곳과 로그인 방법(대표 Mac 추천, Cloud Shell이면 API 토큰)은 `docs/ops/deploy.md` 11단계 서두를 따른다. 이 절차의 번호는 11-2단계와 같은 순서다.

`docs/ops/domain.md` 1-2단계(`dogu.im`을 Cloudflare로)가 먼저 끝나 있어야 한다. 배포와 비밀 넣기는 대표 승인을 받은 뒤에 한다. 이 순서는 `docs/ops/deploy.md` 8절 `ORIGIN_SECRET` 항목과 같다. 처음 배포에서는 Worker의 `UPSTREAM_URL`에 넣을 Cloud Run 주소가 먼저 있어야 하므로 이 순서로 한다.

1. Cloud Run을 `ORIGIN_SECRET` 없이 배포한다(`docs/ops/deploy.md` 8절, 이때는 검사가 꺼져 있다). 출력된 기본 주소(`https://retrospect-api-….a.run.app`)를 적어 둔다.
2. 비밀값을 만들어 Secret Manager `origin-secret`에 넣는다. 값은 서버 형식(영문·숫자·`-`·`_`, 32자 이상)이어야 하므로 URL-safe base64에서 `=`를 뺀다(64자).

   ```sh
   openssl rand -base64 48 | tr '+/' '-_' | tr -d '='
   ```

   값은 파일·이슈·채팅·커밋에 남기지 않는다. 터미널에서 바로 Secret Manager(`gcloud secrets create origin-secret --replication-policy=user-managed --locations=asia-northeast3 --data-file=-`, 서울에만 둔다)와 3번에 넣는다. 만든 뒤 Cloud Run 실행 계정에 읽기 권한을 준다(`docs/ops/deploy.md` 6단계 2번 "비밀 권한").
3. Worker에 같은 값을 넣는다. `infra/worker/`에서 아래 명령을 실행한다.

   ```sh
   npx wrangler secret put ORIGIN_SECRET   # 프롬프트에 같은 값을 붙여 넣는다
   ```

4. `wrangler.toml`의 `UPSTREAM_URL`을 1번에서 적은 주소로 바꾸고(경로 없이) 커밋한다. 비밀이 아니므로 vars에 둔다.
5. `infra/worker/`에서 `npx wrangler deploy --domain api.retrospective.dogu.im`을 실행한다. 도메인은 `wrangler.toml`에 없고 이 플래그가 사용자 지정 도메인(Custom Domain)을 만든다. 다시 올릴 때도 같은 플래그를 넣는다. 플래그를 빠뜨려도 붙은 도메인은 그대로 남는다(wrangler는 도메인 값이 있을 때만 도메인을 고친다).
6. Cloud Run에 비밀을 건다. 아래 명령을 실행하면 새 리비전이 뜬다.

   ```sh
   gcloud run services update retrospect-api --region=asia-northeast3 \
     --update-secrets=ORIGIN_SECRET=origin-secret:latest
   ```

7. 확인은 아래 "배포 뒤 확인"을 따른다.

순서 메모: Worker(3–5)가 먼저이고 Cloud Run 비밀(6)이 나중이다. 6을 먼저 하면 5가 끝날 때까지 Worker를 거친 요청도 404가 된다. 3–5를 먼저 하면 서버가 아직 검사하지 않으므로 요청이 그대로 통한다. 그래서 이 순서로 하면 서비스가 끊기지 않는다. `docs/ops/deploy.md` 8절의 처음 배포 명령(`--set-secrets`)은 다시 돌리지 않는다. 값을 통째로 바꿔 `ORIGIN_SECRET`이 사라진다. 이미지는 배포 워크플로가 바꾸고, 설정을 바꿀 때는 `--update-secrets`를 쓴다(`docs/ops/deploy.md` 8절 "나중에 켜기").

## 배포 뒤 확인

`/health`는 서버가 비밀 검사를 하지 않으므로(Cloud Run 프로브용) 직접 접근 확인에 쓰지 않는다. `/health/db`를 쓴다.

```sh
# Worker 경유: 200 {"database": "ok"} 류
curl -si https://api.retrospective.dogu.im/health/db

# run.app 직접: 404 {"error": "not_found"} (비밀 없음)
curl -si https://retrospect-api-xxxx.a.run.app/health/db

# 클라이언트가 지어낸 비밀도 Worker가 덮어쓴다: 200
curl -si -H 'X-Origin-Secret: wrong' https://api.retrospective.dogu.im/health/db

# 사전 요청(CORS)이 Worker를 지나 서버의 허용 출처 규칙대로 오는지
curl -si -X OPTIONS https://api.retrospective.dogu.im/me \
  -H 'Origin: https://retrospective.dogu.im' -H 'Access-Control-Request-Method: GET'
```

Worker 쪽 503이면 `ORIGIN_SECRET`(없음·형식)이나 `UPSTREAM_URL`(형식)을 본다. 경유 요청이 404면 두 곳의 비밀값이 다르다.

## 비용

Workers 무료 플랜은 하루 10만 요청이고 `OPTIONS`도 센다. 유료 전환 시점은 `docs/ops/domain.md` 6.
