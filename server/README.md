# Retrospect API 서버

Python 3.12 + FastAPI + SQLAlchemy 2 (async) + PostgreSQL 16. 모듈 계약은
[`docs/architecture/server-foundation.md`](../docs/architecture/server-foundation.md), 구조는
[`docs/architecture/overview.md`](../docs/architecture/overview.md).

## 준비

```bash
cd server
uv sync                      # 의존성 설치 (CI는 uv sync --locked)
cp .env.example .env         # 값 채우기 (아래 키셋 생성)
```

번호 암호화·조회 해시용 Tink 키셋(ADR 0006)을 로컬용으로 만든다. DB나 다른 환경 변수 없이 동작한다.

```bash
uv run python -m app.security.keys generate
# {"phone_aead_keyset": "{...}", "phone_mac_keyset": "{...}"}
```

두 값을 `.env`의 `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`에 작은따옴표로 감싸 넣는다. `KMS_KEK_URI`는
로컬에서 비워 둔다(평문 키셋). 운영은 KMS로 암호화한 키셋과 `KMS_KEK_URI`를 쓰며, 그 설정은 대표가 진행한다.
GCP KMS 경로는 `tink[gcpkms]` extra를 쓴다(의존성에 포함). Cloud Run에서는 서비스 계정의 기본 자격 증명(ADC)으로 KMS에 접속한다. 운영 설정은 [`docs/ops/deploy.md`](../docs/ops/deploy.md).

PostgreSQL 16이 필요하다. Docker라면:

```bash
docker run -d --name retrospect-pg -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16
createdb -h localhost -U postgres retrospect
createdb -h localhost -U postgres retrospect_test
```

## 로컬 실행

앱은 `.env` 파일을 직접 읽지 않는다. 환경 변수로 넣는다.

```bash
set -a; source .env; set +a
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8080 --no-access-log
curl localhost:8080/health      # {"status":"ok"}
curl localhost:8080/health/db   # {"database":"ok"} 또는 503 {"database":"unavailable"}
```

### DB 연결 풀·시간 제한 (선택, 계약: `docs/architecture/server-foundation.md` "실행 환경")

| 환경 변수 | 기본값 | 범위 |
|---|---|---|
| `DB_POOL_SIZE` | `5` | 1–50 |
| `DB_MAX_OVERFLOW` | `10` | 0–50 |
| `DB_POOL_TIMEOUT_MS` | `5000` | 100–60000 |
| `DB_LOCK_TIMEOUT_MS` | `3000` | 100–60000 |
| `DB_STATEMENT_TIMEOUT_MS` | `10000` | 100–300000 |

마이그레이션(`alembic`)에는 위 시간 제한이 걸리지 않는다(`migrations/env.py`가 자체 엔진을 쓴다).

값은 앞뒤 공백을 지운 ASCII 10진수만 받는다. 없거나 비었으면 기본값이다. 하나라도 틀리면(정수 아님,
범위 밖) 앱은 뜨지만 DB를 쓰는 엔드포인트와 `/health/db`가 모두 503이고, 시작 로그에 틀린 변수 이름이
담긴 WARNING이 한 줄 남는다(값은 남기지 않는다). 요청 중 잠금 대기·문장·빈 연결 대기 시간이 넘으면
`503 {"error":"unavailable"}`이고 그 요청은 아무것도 남기지 않는다.

### 웹 허용 출처, CORS, 캐시 금지 (계약: `contracts/auth.md` "웹 세션", #80)

`WEB_ORIGINS`에 웹 출처를 쉼표로 넣는다(로컬 `http://localhost:5173`, 운영 `https://retro.dogu.im`).
`create_app()`이 불릴 때 한 번 읽는다. 항목은 `https://<호스트>[:<포트>]`, `http://localhost[:<포트>]`,
`http://127.0.0.1[:<포트>]`만 받는다(전부 소문자, 경로·끝 `/`·`*` 없음). 하나라도 틀리면 목록 전체를 비우고
WARNING 한 줄을 남긴다(값은 남기지 않는다). 코드에 출처를 박지 않는다.

- 허용 출처의 요청: 응답에 `Access-Control-Allow-Origin: <그 출처>`, `Access-Control-Allow-Credentials: true`,
  `Access-Control-Expose-Headers: Retry-After, X-Request-Id`. 사전 요청(`OPTIONS` + `Access-Control-Request-Method`)은
  메서드 `GET, POST, PUT, PATCH, DELETE`, 헤더 `Authorization, Content-Type, X-Client`이면 200(`Max-Age: 600`),
  아니면 400. 허용되지 않은 출처에는 CORS 헤더가 없다(요청 자체는 그대로 처리한다).
- `/health`, `/health/db`와 사전 요청을 뺀 모든 응답에 `Cache-Control: no-store`.

### 기본 주소 직접 접근 막기 (`ORIGIN_SECRET`, 계약: `contracts/auth.md` "기본 주소 직접 접근 막기", #80)

운영에서 API는 Cloudflare Worker(`infra/worker/`)를 거쳐서만 받는다. Worker가 붙이는 `X-Origin-Secret`
헤더 값과 같은 값을 `ORIGIN_SECRET`(Secret Manager)에 둔다. `create_app()`이 불릴 때 한 번 읽고 앞뒤
공백·탭·줄바꿈만 지운다.

- **로컬·테스트는 비워 둔다**(없음·빈 값이면 검사하지 않는다).
- ASCII 영문·숫자·`-`·`_` 32자 이상이면 비밀값이다. `/health`를 뺀 모든 요청은 헤더 값이 정확히 같아야
  하고(앞뒤 공백도 그대로), 아니면 다른 어떤 검사보다 먼저 `404 {"error":"not_found"}`다.
- 그 밖의 값이면 앱은 뜨지만 `/health`를 뺀 모든 요청이 404다(WARNING 한 줄, 값은 남기지 않는다).
- WebSocket 연결 요청(`Upgrade: websocket`)도 같은 검사다(`/health`도 면제 없음). 틀리면 연결을 열지 않고
  HTTP `404`로 거절한다(uvicorn 기본 `--ws auto` = websockets-sansio에서 확인).

### 로그와 요청 id (계약: `contracts/events-and-logs.md`, 운영: `docs/ops/logging.md`, #80)

- 앱의 모든 로그는 표준 출력에 JSON 한 줄이다(`severity`, `message`, `log_kind`, `logger`, `time` …).
  INFO 이상만 나간다. `app` 로거만 INFO로 두고 루트 등급은 그대로다(라이브러리 INFO 줄을 내보내지 않게).
  `sqlalchemy` 로거를 INFO 이하로 바꾸지 않는다(SQL·파라미터가 남는다).
- 모든 HTTP 응답에 `X-Request-Id`(소문자 16진수 32자)가 있다. 요청 로그 줄(`log_kind: "request"`)과
  그 요청 중의 오류 줄(`server_error`)에 같은 값이 `request_id`로 들어간다. 오류를 받은 사용자가
  이 값을 알려 주면 Logs Explorer에서 `jsonPayload.request_id="<값>"`으로 찾는다.
- 요청 로그 줄의 경로는 경로 틀(`/invites/{code}`)이다. 실제 경로·쿼리·IP·User-Agent는 남기지 않는다.
- `K_REVISION`(Cloud Run이 넣음)이 서버 빌드 id(`server_build`)다. 로컬에서는 `"unknown"`.
- uvicorn 접근 로그는 끈다(`--no-access-log`, 앱도 `uvicorn.access`를 막는다). 로컬에서도 같다.
- uvicorn의 WebSocket 접속 줄(`uvicorn.error`, 서식 `%s - "WebSocket %s" …`)은 버린다(접속 주소와 실제
  경로·쿼리가 들어간다). 핸드셰이크 줄은 DEBUG로 낮춰 나가지 않는다. 그 밖의 uvicorn 줄은 JSON으로 나간다.

```bash
curl -i -X OPTIONS localhost:8080/seasons -H 'Origin: http://localhost:5173' \
  -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: content-type, x-client'  # 200
```

### 문자 인증번호 로그인 (계약: `docs/architecture/contracts/auth.md`)

기본 앱의 문자 발송기는 `SMS_SENDER`로 고른다(#47). 로컬에서는 `SMS_SENDER=console`을 넣는다.
그러면 `ConsoleSender`를 써서 문자를 실제로 보내지 않는다(로그에는 마스킹한 번호와 글자 수만).
`SMS_SENDER`가 없거나 모르는 값이면 발송기 없음이다. 시작할 때 WARNING 한 줄을 남기고,
`POST /auth/otp/request`와 `POST /me/delete/otp`는 `503 {"error":"unavailable"}`이다. 다른
엔드포인트는 그대로 동작한다. 운영에서는 `console`을 쓰지 않는다(솔라피 값은 대표 승인 뒤 추가).
인증번호를 눈으로 받으려면 `create_app(sms_sender=...)`에 직접 만든 `SmsSender`를 넘긴다. 키셋이나
`DATABASE_URL`이 준비되지 않으면 `/auth/*`는 모두 `503 {"error":"unavailable"}`이고 `/health`는 200이다.

```bash
curl -X POST localhost:8080/auth/otp/request -H 'Content-Type: application/json' \
  -d '{"phone":"010-1234-5678"}'                      # 202 {"expires_in":180,"resend_after":60}
curl -X POST localhost:8080/auth/otp/verify -H 'Content-Type: application/json' \
  -d '{"phone":"010-1234-5678","code":"<6자리>"}'      # 200 {"token":..., "expires_at":..., ...}
curl localhost:8080/auth/me -H "Authorization: Bearer $TOKEN"
curl -X POST localhost:8080/auth/logout -H "Authorization: Bearer $TOKEN"   # 204
```

웹(`X-Client: web`)으로 로그인하면 본문에 `token`이 없고 `__Host-session` 세션 쿠키(HttpOnly, Secure,
SameSite=Strict, Path=/, Max-Age 30일)를 받는다. `Authorization` 헤더가 없으면 이 쿠키로 인증한다(헤더가
있으면 헤더가 이긴다). 쿠키로 보내는 `POST`/`PUT`/`PATCH`/`DELETE`와 웹 `/auth/otp/*`는 `Origin`이
`WEB_ORIGINS` 중 하나와 정확히 같고 `X-Client: web`이어야 한다. 아니면 `403 {"error":"forbidden"}`.
로그아웃·계정 삭제 204와 쿠키로 보낸 요청의 401은 쿠키 지우기(`Max-Age=0`)를 준다. `__Host-` 쿠키는
`Secure`라 브라우저는 `http://`로 다시 보내지 않는다. curl로는 쿠키를 헤더로 직접 넣는다.

```bash
W=(-H 'X-Client: web' -H 'Origin: http://localhost:5173' -H 'Content-Type: application/json')
curl -i -X POST localhost:8080/auth/otp/request "${W[@]}" -d '{"phone":"010-1234-5678"}'   # 202
curl -i -X POST localhost:8080/auth/otp/verify "${W[@]}" \
  -d '{"phone":"010-1234-5678","code":"<6자리>"}'   # 200 + Set-Cookie: __Host-session=<토큰>; ...
curl localhost:8080/auth/me -H "Cookie: __Host-session=$COOKIE"                 # 200 (GET은 CSRF 검사 없음)
curl -i -X POST localhost:8080/auth/logout "${W[@]}" -H "Cookie: __Host-session=$COOKIE"   # 204 + 쿠키 지우기
curl -i -X POST localhost:8080/auth/logout -H "Cookie: __Host-session=$COOKIE"  # 403 forbidden (Origin·X-Client 없음)
```

요청 제한은 번호당 60초 간격, 1시간 10번, 24시간 20번이다(로그인과 계정 삭제 인증번호를 함께 센다).
제한·잠금·세션 상태는 모두 DB에 있다(앱 재시작, 서버 여러 대에서도 같다). 마이그레이션 `0003` 이상이 필요하다.

### 시즌과 초대 코드 (계약: `docs/architecture/contracts/seasons.md`)

시즌 만들기와 내 시즌 조회는 로그인(Bearer)이 필요하고, 초대 코드로 열기는 로그인이 필요 없다.
공개일은 지금보다 뒤이고 365일 안이어야 하며 시간대(`Z` 또는 `±HH:MM`)가 있어야 한다. 마이그레이션 `0004` 이상이 필요하다.

```bash
curl -X POST localhost:8080/seasons -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"2026 크리스마스 회고","theme":"올해의 나","questions":["올해 가장 고마웠던 순간은?"],"reveal_at":"2026-12-25T00:00:00+09:00"}'
                                         # 201 {"season": {"id":..., "invite_code":"K7MQ-XP2R", ...}}
curl localhost:8080/seasons -H "Authorization: Bearer $TOKEN"              # 200 {"seasons": [...]}
curl localhost:8080/seasons/$SEASON_ID -H "Authorization: Bearer $TOKEN"   # 200, 남의 시즌·없는 시즌은 404
curl localhost:8080/invites/k7mq-xp2r    # 200 {"season": {...}} (대소문자·하이픈·공백 무관, 답 본문 없음)
```

한 계정은 24시간에 시즌 20개까지 만든다(넘으면 429 + `Retry-After`). 테스트에서 초대 코드를 정하려면
`create_app(invite_code_factory=...)`에 정규형 코드를 돌려주는 함수를 넘긴다.

질문 항목은 문자열(공개 전 질문) 또는 `{"text": "...", "answer_phase": "after_reveal"}` 객체다. 공개 전 질문이
하나는 있어야 한다.

### 닉네임, 답, 트리 (계약: `docs/architecture/contracts/answers.md`)

모두 로그인(Bearer)이 필요하다. 답을 걸기 전에 닉네임을 정한다(RFC 8266 방식으로 정리하고, 전각·대소문자를
무시해 서비스 전체에서 겹치지 않는다. 보이지 않는 글자·미할당 글자는 받지 않는다. 계약 "닉네임 규칙").
마이그레이션 `0008` 이상이 필요하다. 유니코드 기준이 파이썬 `unicodedata`라 파이썬은 3.12(`.python-version`,
Unicode 15.0.0)로 고정한다. venv가 다른 버전이면 `uv venv --python 3.12`로 다시 만든다.

```bash
curl -X PUT localhost:8080/me/nickname -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"nickname":"지니"}'                              # 200 {"nickname":"지니"}, 겹치면 409 nickname_taken
curl localhost:8080/me/nickname -H "Authorization: Bearer $TOKEN"            # 200 {"nickname": ... | null}
curl -X POST localhost:8080/invites/K7MQ-XP2R/answers -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"question_id":"<질문 id>","body":"고마웠던 순간"}'
                                         # 201 {"answer": {"id":..., "body":..., "is_mine": true, ...}}
curl localhost:8080/invites/K7MQ-XP2R/summary -H "Authorization: Bearer $TOKEN"
                                         # 200 {"season": {...}, "viewer": {...}, "summary": {...} | null}
curl "localhost:8080/invites/K7MQ-XP2R/answers?limit=50" -H "Authorization: Bearer $TOKEN"
                                         # 200 {"answers": [...], "next_cursor": ... | null}
curl -X PATCH localhost:8080/answers/$ANSWER_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"body":"고친 답"}'   # 200, 공개 뒤엔 409 answer_locked
curl -X DELETE localhost:8080/answers/$ANSWER_ID -H "Authorization: Bearer $TOKEN"  # 204
```

공개 전 질문은 공개일 전까지, 공개 뒤 질문은 공개일부터 받는다(공개 뒤 질문은 참여자와 시즌 주인만).
한 계정은 질문 하나에 답 하나, 시즌 하나에 답 1000개까지. 트리는 참여자와 시즌 주인에게만 답을 보여 주고,
공개 전에는 내 답 본문만 있다.

### 계정 삭제 (계약: `docs/architecture/contracts/accounts-delete.md`)

모두 로그인(Bearer)이 필요하다. 마이그레이션 `0007` 이상이 필요하다. 삭제용 인증번호는 계정에 저장된 번호로
간다(문자 본문에 "계정 삭제"). 다시 받기 간격·횟수·잠금은 로그인 인증번호와 함께 센다.

```bash
curl localhost:8080/me/delete/preview -H "Authorization: Bearer $TOKEN"
                                         # 200 {"answer_count": 3, "seasons_to_delete": [...], "seasons_to_keep": [...]}
curl -X POST localhost:8080/me/delete/otp -H "Authorization: Bearer $TOKEN"   # 202 {"expires_in":180,"resend_after":60}
curl -X POST localhost:8080/me/delete -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"code":"123456"}'                  # 204, 틀리면 400 invalid_code
```

삭제는 한 트랜잭션이다: 내 답, 남의 답이 없는 내 시즌(질문·답 포함), 세션, 이 번호의 인증번호·번호 상태,
계정 행을 지우고, 남의 답이 있는 내 시즌은 주인만 비운다(주인 없는 시즌: 초대 코드로는 열리고 `/seasons`에는
나오지 않는다). DB 오류면 전부 롤백되고 503이며 인증번호는 쓰이지 않은 채로 남는다.

## 검사와 테스트

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy

export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test
uv run pytest                     # 인수 + 단위 (실제 DB, mock 없음)
uv run pytest tests/acceptance    # 인수 테스트만 (수정 금지: docs/engineering/testing.md)

# 마이그레이션 왕복
DATABASE_URL=$TEST_DATABASE_URL uv run alembic upgrade head
DATABASE_URL=$TEST_DATABASE_URL uv run alembic downgrade base
```

pytest는 테스트 DB에 마이그레이션을 올렸다가 끝에 `downgrade base`로 내린다. 개발 DB를 쓰지 않는다.

## 마이그레이션 만들기

```bash
DATABASE_URL=$TEST_DATABASE_URL uv run alembic upgrade head
DATABASE_URL=$TEST_DATABASE_URL uv run alembic revision --autogenerate --rev-id 0009 -m "설명"
```

생성된 파일은 꼭 읽고 고친다. `downgrade()`도 반드시 동작해야 한다.

## 컨테이너

```bash
docker build -t retrospect-server .
docker run --rm -p 8080:8080 --env-file .env retrospect-server
```

비루트 사용자로 `uvicorn app.main:app --port ${PORT:-8080} --no-access-log`을 실행한다(접근 로그 줄에는
초대 코드가 든 실제 경로가 남으므로 끈다). 이미지 시작 시
마이그레이션은 돌리지 않는다(운영은 Cloud Run Job, [`docs/ops/deploy.md`](../docs/ops/deploy.md)).
`HEALTHCHECK`는 `/health`를 본다. CI `image` job이 빌드·비루트·`/health`를 확인한다.

## 공개일 부하 테스트

`loadtest/`: 로컬 DB에 시즌 하나와 참여자 200명을 넣고, 공개 시각에 모두가 같은 시즌을 동시에 연다.
방법과 결과는 [`docs/ops/loadtest.md`](../docs/ops/loadtest.md).

## 규칙 (요약)

- 공개일 전에는 남의 답 행 자체가 SQL 조회에서 빠진다(WHERE `answers.user_id = 보는 계정`, `app/services/answering.py` `list_answer_page`). 시즌·초대 코드 조회의 `app/services/seasons.py`는 답을 읽지 않고, 초대 코드 조회는 함께한 사람 수(`answering.people_count`)만 센다. 시즌 요약은 답 본문을 읽지 않고, 답 목록은 참여자·시즌 주인이 아니면 답 행을 읽지 않는다 (`app/services/answering.py`).
- 번호 원문, 인증번호, 세션 토큰, 답 본문은 로그·예외 메시지에 넣지 않는다. 번호는 `mask_phone`으로만. 닉네임·초대 코드·IP·id·실제 경로·예외 메시지도 로그 줄에 넣지 않는다(`contracts/events-and-logs.md` "넣지 않는 값").
- 인증번호는 MAC(`PhoneCrypto.otp_tag`), 세션 토큰은 SHA-256으로만 저장한다 (`app/services/auth.py`). 인증번호마다 목적(`login`/`account_delete`)이 있고, 가장 최근 인증번호의 목적이 맞을 때만 받는다.
- 잠금 순서: 계정 행(로그인 요청은 `FOR KEY SHARE`, 닉네임 바꾸기·계정 삭제는 `FOR UPDATE`) → advisory lock(번호, 시즌 생성, 닉네임, 시즌 답) → 데이터 행 (`app/api/common.py`, `app/services/account_delete.py`). 로그인 확인(`POST /auth/otp/verify`)은 세션이 없어 번호의 계정 행을 `phone_hash`로 찾아 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡는다(`app/services/auth.py`). 그래서 같은 번호의 로그인 확인과 계정 삭제가 동시에 와도 교착이 없다(#39).
- 번호 암호화·해시는 `load_phone_crypto(Settings())`로 얻은 `PhoneCrypto`로만 (`app/security/keys.py`). 키셋 내용은 로그·예외에 넣지 않는다.
- 실제 문자 발송 구현(솔라피)은 비용이 드는 설정이라 대표 승인 후 추가한다.
