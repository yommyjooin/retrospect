# Retrospect API 서버

Python 3.12 + FastAPI + SQLAlchemy 2 (async) + PostgreSQL 16. 모듈 계약은
[`docs/architecture/server-foundation.md`](../docs/architecture/server-foundation.md), 구조는
[`docs/architecture/overview.md`](../docs/architecture/overview.md).

코드는 코어(`app/core/` + `config.py`, `db/`, `security/`, `sms.py`, `invite_codes.py`)와 기능
(`app/features/{auth,seasons,answers,comments,accounts,azits,notices}/`, 각각 `api.py`·`service.py`·`__init__.py`) 두 층이다.
코어는 기능을 import하지 않고, 기능은 다른 기능의 패키지(`__init__.py`가 내보낸 이름)만 쓴다. 방향은
azits → accounts → notices → comments → answers → seasons → auth. 규칙: [`docs/engineering/backend.md`](../docs/engineering/backend.md) 0절.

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

`WEB_ORIGINS`에 웹 출처를 쉼표로 넣는다(로컬 `http://localhost:5173`, 운영 `https://retrospect.dogu.im`).
`create_app()`이 불릴 때 한 번 읽는다. 항목은 `https://<호스트>[:<포트>]`, `http://localhost[:<포트>]`,
`http://127.0.0.1[:<포트>]`만 받는다(전부 소문자, 경로·끝 `/`·`*` 없음). 하나라도 틀리면 목록 전체를 비우고
WARNING 한 줄을 남긴다(값은 남기지 않는다). 코드에 출처를 박지 않는다.

- 허용 출처의 요청: 응답에 `Access-Control-Allow-Origin: <그 출처>`, `Access-Control-Allow-Credentials: true`,
  `Access-Control-Expose-Headers: Retry-After, X-Request-Id`. 사전 요청(`OPTIONS` + `Access-Control-Request-Method`)은
  메서드 `GET, POST, PUT, PATCH, DELETE`, 헤더 `Authorization, Content-Type, X-Client, X-Account`이면 200(`Max-Age: 600`),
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

### API 문서 주소 (`API_DOCS`, 계약: `contracts/auth.md` "API 문서 주소", #670)

`/docs`, `/docs/oauth2-redirect`, `/redoc`, `/openapi.json`은 기본으로 닫혀 404다(`{"error":"not_found"}`).
로컬에서 문서를 보려면 서버를 띄울 때 `API_DOCS=on`을 준다(정확히 소문자 `on`만. 앞뒤 공백·탭·줄바꿈은 지운다).
`create_app()`이 불릴 때 한 번 읽는다. **운영에는 넣지 않는다.** `app.openapi()`는 이 값과 관계없이 같은
문서를 돌려주므로 웹 타입 생성(`npm run api:types`)에는 필요 없다.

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

### 클라이언트 보고 (`POST /client-reports`, 계약: `contracts/client-reports.md`, #80)

- 웹이 화면 보기·Web Vitals·클라이언트 오류를 보낸다. 인증·쿠키·CSRF를 보지 않고 DB 없이(준비 안 됨이어도)
  동작한다. 응답은 언제나 `204`(본문 없음)이고 무엇을 버렸는지 알려 주지 않는다.
- 받은 항목마다 `page_view`·`web_vital`·`client_error` 줄 하나(로거 `app.client_reports`). 오류 메시지·스택은
  서버에서 다시 거른다. IP·User-Agent 원문은 어느 줄에도 없다.
- 상한: 본문 16384바이트, 항목 20개, 같은 IP 키(`X-Forwarded-For` 첫 값)에서 60초에 30번. 횟수 창과 버린 수는
  앱마다 메모리이고, 버린 수는 분이 바뀔 때·앱이 끝날 때 `report_drop` 줄로 남는다.
- 웹 라우트를 더하면 `app/features/client_reports/api.py`의 `WEB_ROUTES`도 같은 PR에서 바꾼다
  (`tests/unit/test_client_reports_internals.py`가 `web/src/routes`와 같은지 본다).

```bash
curl -i -X POST localhost:8080/client-reports -H 'Content-Type: text/plain;charset=UTF-8' \
  -d '{"platform":"web","build":"a1b2c3d","signed_in":false,"items":[{"type":"page_view","route":"/"}]}'  # 204
```

### 문자 인증번호 로그인 (계약: `docs/architecture/contracts/auth.md`)

기본 앱의 문자 발송기는 `SMS_SENDER`로 고른다(#47). 로컬에서는 `SMS_SENDER=console`을 넣는다.
그러면 `ConsoleSender`를 써서 문자를 실제로 보내지 않는다(로그에는 글자 수만).
`SMS_SENDER`가 없거나 모르는 값이면 발송기 없음이다. 시작할 때 WARNING 한 줄을 남기고,
`POST /auth/otp/request`와 `POST /me/delete/otp`는 `503 {"error":"unavailable"}`이다. 다른
엔드포인트는 그대로 동작한다. 켜진 로그인 방법은 `GET /auth/methods`(`{"phone":bool,"kakao":bool}`, 인증 없음, DB 없음, #649)로 볼 수 있다. 운영에서는 `console`을 쓰지 않고 `SMS_SENDER=solapi`를 쓴다(#64).
`solapi`이면 `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`(영문자·숫자 1~128자), `SOLAPI_SENDER_NUMBER`(사전등록한
발신번호, 하이픈 허용)를 함께 읽는다. 셋이 맞으면 시작할 때 INFO `SMS sender: solapi`, 하나라도 없거나 틀리면
발송기 없음과 WARNING 한 줄(변수 이름만)이다. 기본 uvicorn 설정에서는 `app` INFO가 보이지 않으므로, 시작 로그에
`SMS sender SOLAPI is not ready ...`나 `SMS_SENDER is missing or unknown ...` WARNING이 없으면 발송기가 준비된
것이다. 실제 동작 확인은 첫 실제 발송(대표 승인, `docs/ops/deploy.md` 10단계 6번)으로 한다. 솔라피 값은 운영 Secret Manager에만 두고 로컬 `.env`·저장소·
로그·채팅에 넣지 않는다. 로컬·테스트는 `console`이나 가짜 솔라피(`tests/acceptance/support_solapi.py`)를 쓴다.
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
로그인이 필요한 `POST`·`PUT`·`PATCH`·`DELETE`는 헤더 `X-Account: <계정 id>`가 있고 세션 계정과 다르면
`409 {"error":"account_changed"}`다(#755, 없으면 그대로. 세션 `401` 바로 뒤라 DB·문자·카카오에 아무것도 남기지 않는다).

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

시즌 만들기와 내 시즌 조회(`GET /seasons`: 내가 주인이거나 답한 시즌, #257)는 로그인(Bearer)이 필요하고, 초대 코드로 열기는 로그인이 필요 없다.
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

질문 항목은 문자열 또는 `{"text": "...", "answer_phase": "after_reveal"}` 같은 객체다. 문자열과 종류를 생략한
객체는 공개 전 질문이다. 만들 때 공개 전 질문 1–30개, 공개일 질문 0–3개를 받는다(#296).
만들기, 질문 더하기, 질문 글 고치기는 앞뒤 공백을 지운 1–200자(유니코드 코드 포인트)를 받는다.

시즌 설정(#172, 마이그레이션 `0012` 이상): 만들 때 `"visibility": "link" | "private"`(없으면 `link`, `private`는
혼자 시즌이라 초대 열기가 404이고 주인만 `/invites/{code}/*`로 연다)와 `"question_set"`(기록, 없으면 `custom`)을
고른다. 응답에는 `question_set`과 `contribute_closes_at`(보태기 마감: 시즌 주인이 정한 시각과 공개일 중 이른 것, 안 정했으면 공개일, #737)·계산 시각 `past_season_at`(공개일 + 전환 간격, 기본 14일, #330)이 있다. 질문 항목에는 `zone`(`past`·`present`·`future`, 공개일 질문은 `null`, #295)이 있다.

```bash
curl localhost:8080/season-options        # 200 질문 세트 문장·구역·기본 공개 시각(로그인·DB 없이)
curl -X PUT localhost:8080/seasons/$SEASON_ID/reveal-at -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"reveal_at":"2026-12-26T19:00:00+09:00"}'
                                         # 200, 공개 뒤 409 season_revealed, 지금+1시간~365일 밖은 400
curl -X PUT localhost:8080/seasons/$SEASON_ID/contribute-closes-at -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"contribute_closes_at":"2026-12-25T19:00:00+09:00"}'
                                         # 200(null이면 공개 때까지), 지금 < 시각 <= 공개일 밖은 400 invalid_contribute_closes_at, 공개 뒤 409 season_revealed
curl -X PUT localhost:8080/seasons/$SEASON_ID/past-season-at -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"past_season_at":"2027-01-20T19:00:00+09:00"}'
                                         # 200(공개일 + 1~90일, 지금 + 1시간 이후), 지난 시즌이면 409 season_past, 밖은 400 invalid_past_season_at
curl -X PUT localhost:8080/seasons/$SEASON_ID/visibility -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"visibility":"private"}'
                                         # 200, 남의 답이 있으면 409 others_answered
```

시즌 관리(#280, 계약 `seasons.md` "시즌 관리"): 시즌 주인만. 시즌 행을 `FOR UPDATE`로 잠근 뒤 `clock()`을 읽는다.

```bash
curl -X PATCH localhost:8080/seasons/$SEASON_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"title":"새 이름"}'      # 200, 지난 시즌 409 season_past
curl -X POST localhost:8080/seasons/$SEASON_ID/questions -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"새 질문"}'       # 201, 같은 글 409 duplicate_question
curl -X PATCH localhost:8080/seasons/$SEASON_ID/questions/$QID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"archived":true}'        # 200, 마지막 보이는 답이면 409 question_holds_last_visible_answer
curl -X DELETE localhost:8080/seasons/$SEASON_ID/questions/$QID -H "Authorization: Bearer $TOKEN"   # 200
curl -X POST localhost:8080/seasons/$SEASON_ID/close -H "Authorization: Bearer $TOKEN"     # 200, 닫으면 새 답 409 season_closed
curl -X POST localhost:8080/seasons/$SEASON_ID/reopen -H "Authorization: Bearer $TOKEN"    # 200, 공개 뒤 409 season_revealed
curl -X DELETE localhost:8080/seasons/$SEASON_ID -H "Authorization: Bearer $TOKEN"         # 204, 남의 답이 있으면 409 others_answered
curl -X PATCH localhost:8080/seasons/$SEASON_ID/questions/$QID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"zone":"future"}'        # 200, 구역 바꾸기(#295): 새 구역 맨 끝으로. 답이 달려도 됨, {"text","zone"}는 409 question_locked
curl -X PATCH localhost:8080/seasons/$SEASON_ID/questions/$QID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"zone_index":1}'         # 200, 구역 안 순서 바꾸기(#295), 범위 밖·정수 아님 400 invalid_zone_index
```

질문 세트 데이터(`GET /season-options`, #295): `app/content/question_sets.json` 한 파일이다. 세트를 바꿀 때는 이
파일만 고친다(원본 문서는 `docs/content/questions/`, 바꾸면 계약 표와 같은 PR에서). 서버는 `app.features.seasons.api`를
읽을 때 한 번 읽고 검사한다: 세트 key와 순서, 질문 30개 이하(#768), 질문 글 규칙, 구역 값과 순서(지난날 → 오늘 → 다가올 날),
`available`과 `reveal_question`의 짝, `default_reveal_time` 형식, `time_zone` 이름. 틀리면 `ValueError`로 서버가 뜨지
않는다(오류 문구에는 세트 key와 순번만 담는다). DB 표로 옮기는 것은 #335다.

### 닉네임, 답, 트리 (계약: `docs/architecture/contracts/answers.md`)

모두 로그인(Bearer)이 필요하다. 답을 걸기 전에 닉네임을 정한다(RFC 8266 방식으로 정리하고, 전각·대소문자·
띄어쓰기를 무시해 서비스 전체에서 겹치지 않는다. 보이지 않는 글자·미할당 글자·막는 이름은 받지 않는다. 계약
"닉네임 규칙", "막는 이름").
처음에는 `POST /me/profile`로 닉네임과 사람 아이콘을 함께 짓고(후보는 `POST /me/icon-candidates`), `PUT /me/nickname`은
바꾸기만 한다(변경권 1장, 떠난 이름은 30일 잡아 둔다, 되돌리기라는 따로 길은 없다). 겹치면 화면이
`POST /me/nickname-suggestions`로 제안을 받는다. 마이그레이션 `0010` 이상이 필요하다(얼굴 바꾸기는 `0018` 이상).

막는 이름과 제안 낱말 목록은 `app/nickname_words.toml` 하나다(배열 6개: `impersonation_exact`,
`impersonation_contains`, `profanity`, `profanity_allow`, `modifiers`, `nouns`). 바꾸기는 PR로만 한다. 앱은
시작할 때(`create_app`) 이 파일을 읽고, 파일이 없거나 배열이 빠졌거나 문자열 배열이 아니거나 계약의 "반드시 있는
낱말"이 빠졌으면 예외로 시작하지 않는다(오류 문구에는 배열 이름만). 이미지(`Dockerfile`)는 `app/`을 통째로
복사하므로 따로 할 일은 없다. 목록을 바꾼 뒤에는 `uv run pytest tests/acceptance/test_nickname_blocked.py`로
꾸밈말·명사 조합이 막히지 않는지 확인한다. 유니코드 기준이 파이썬 `unicodedata`라 파이썬은 3.12(`.python-version`,
Unicode 15.0.0)로 고정한다. venv가 다른 버전이면 `uv venv --python 3.12`로 다시 만든다.

```bash
curl -X PUT localhost:8080/me/nickname -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"nickname":"지니"}'                              # 200 {"nickname":"지니","nickname_changeable":bool}, 겹치면 409 nickname_taken, 짓기 전이면 409 profile_required,
                                                     # 변경권 0장이면 409 nickname_change_unavailable(같은 글자 다시 보냄은 200)
curl localhost:8080/me/nickname -H "Authorization: Bearer $TOKEN"            # 200 {"nickname": ... | null}
curl -X PUT localhost:8080/me/icon -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"icon":{...}}'                                # 200 {"icon":Icon,"icon_changeable":bool}(얼굴 바꾸기 #487, 변경권 1장, 떠난 아이콘은 30일 잡아 둠),
                                                     # 변경권 0이면 409 icon_change_unavailable, 남이 쓰거나 잡아 둔 얼굴이면 409 icon_taken
curl -X POST localhost:8080/me/icon-candidates -H "Authorization: Bearer $TOKEN"  # 200 {"candidates":[Icon x 8]}, 1분 10·1시간 100 넘으면 429
curl -X POST localhost:8080/me/profile -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"nickname":"지니","icon":{"skin":0,"hair_style":1,"hair_color":2,"headwear":0,"headwear_color":0,"accessory":1,"accessory_color":3,"outfit_color":4,"scarf_color":5}}'
                                                     # 201 처음 짓기, 같은 것을 다시 보내면 200, 겹치면 409
curl localhost:8080/me/profile -H "Authorization: Bearer $TOKEN"             # 200 {"nickname", "icon", "nickname_changeable", "icon_changeable"} (nickname·icon은 null 가능)
curl -X POST localhost:8080/me/nickname-suggestions -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"nickname":"지니"}'                              # 200 {"suggestions":[str x 0-3]}, 1분 10·1시간 100 넘으면 429
curl -X POST localhost:8080/invites/K7MQ-XP2R/answers -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"question_id":"<질문 id>","body":"고마웠던 순간"}'
                                         # 201 {"answer": {"id":..., "body":..., "is_mine": true, ...}}
curl localhost:8080/invites/K7MQ-XP2R/summary -H "Authorization: Bearer $TOKEN"
                                         # 200 {"season": {...}, "viewer": {"is_owner", "is_participant", "reveal_seen", "can_contribute", "contribute_closes_at"}, "summary": {...} | null}
curl "localhost:8080/invites/K7MQ-XP2R/answers?limit=50" -H "Authorization: Bearer $TOKEN"
                                         # 200 {"answers": [...], "next_cursor": ... | null}
curl -X PATCH localhost:8080/answers/$ANSWER_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"body":"고친 답"}'   # 200, 공개 전후 모두
curl -X PATCH localhost:8080/answers/$ANSWER_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"is_private":true}'  # 200 나만 보기, false면 다시 남기기
curl -X DELETE localhost:8080/answers/$ANSWER_ID -H "Authorization: Bearer $TOKEN"  # 204
curl -X POST localhost:8080/invites/K7MQ-XP2R/reveal-seen -H "Authorization: Bearer $TOKEN"
                                         # 201 {"reveal_seen_at": ...} 처음, 200 이미 기록, 공개 전 409 not_revealed
curl -X POST localhost:8080/invites/K7MQ-XP2R/questions -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"올해 가장 고마웠던 것은?","zone":"present"}'
                                         # 201 {"question_id": ...} 참여자(주인 아님)만, 공개 3일 전까지(#737)
curl -X PATCH localhost:8080/invites/K7MQ-XP2R/questions/$QUESTION_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"고친 질문"}'   # 204, 내가 보탠 질문이고 답이 없을 때
curl -X DELETE localhost:8080/invites/K7MQ-XP2R/questions/$QUESTION_ID -H "Authorization: Bearer $TOKEN"  # 204
```

공개 전 질문은 공개 전후 언제나, 공개 뒤 질문은 공개일부터 받는다(공개 뒤 질문은 참여자와 시즌 주인만).
한 계정은 질문 하나에 답 하나, 시즌 하나에 답 1000개까지(나만 보는 답도 센다). 답 목록은 참여자와 시즌
주인에게만 답을 보여 주고, 공개 전에는 내 답만, 공개 뒤에는 내 답과 남의 남긴 답(남의 나만 보는 답은 없음)을
준다. 판정은 `app/features/answers/rules.py`(계약 "판정 규칙").

### 한마디 (계약: `docs/architecture/contracts/comments.md`, #481)

```
curl localhost:8080/answers/$ANSWER_ID/comments -H "Authorization: Bearer $TOKEN"
                                         # 200 {"items": [CommentItem, ...]}(최신순), 공개 전 409 not_revealed, 볼 수 있는 계정이 아니면 403 not_participant
curl -X POST localhost:8080/answers/$ANSWER_ID/comments -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"body":"좋았어요"}'  # 201 CommentItem, 한 계정이 60초에 10개까지(11번째 429 too_many_requests, Retry-After), 한 답에 쓰는 개수 상한은 없다
curl -X DELETE localhost:8080/comments/$COMMENT_ID -H "Authorization: Bearer $TOKEN"  # 204, 내가 쓴 한마디만(아니면 404)
curl -X PATCH localhost:8080/comments/$COMMENT_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"is_hidden":true}'  # 200, 내 답에 달린 남의 한마디 숨기기·다시 보이기
```

공개 뒤에, 그 시즌의 볼 수 있는 계정(참여자·시즌 주인)이 남의 답(남의 나만 보는 답 제외)과 자기 답에 쓴다(12-17). 목록은 최신순이다. 답 주인이 자기 답에 쓴 한마디는 숨길 수 없다(`PATCH` 404). 한마디 행은
답이나 쓴 계정이 지워지면 함께 지워진다. 마이그레이션 `0019`를 내릴 때 한마디가 있으면 실패한다.

### 아지트 말풍선 (계약: `docs/architecture/contracts/azits.md` "아지트 말풍선", #552)

```
curl -X PUT localhost:8080/me/azit/bubbles -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"bubbles":["안녕","반가워"]}'
                                         # 200 {"bubbles": [...]}(정리한 값), 목록 전체를 바꾼다. []는 모두 비움
```

글은 3개까지, 각 1-20자이고 닉네임 글자 규칙과 욕설 목록(`app/nickname_words.toml`의 `profanity`)을 따른다(사칭 낱말은 안 막는다). 거절: `409 nickname_required`(닉네임 전) → `400 invalid_body`(모양, 4개 이상) → `400 invalid_bubble`. 읽기는 `GET /me/azit`·`GET /azits/{nickname}`의 `bubbles`. 마이그레이션 `0021`을 내리면 모든 말풍선 글을 잃는다.

### 다이어리 (계약: `docs/architecture/contracts/diary.md`, #281)

```
GET /me/diary?limit=20&cursor=...   # 로그인. 200 {"seasons": [...], "next_cursor": ...}
```

내 답이 있는 시즌(나만 보는 답, 혼자 시즌, 지운 시즌 포함)을 묶음으로 준다. `limit`은 시즌 묶음의 수(1~50,
기본 20)다. 다른 사람의 답은 오지 않는다. 지운 시즌 묶음은 맨 아래다. 커서는 이 엔드포인트가 준 것만
받는다(`400 invalid_cursor`). 묶음마다 `invite_code`(`XXXX-XXXX`, 지운 시즌이면 `null`, #544)가 있다.

### 카카오 로그인 (계약: `docs/architecture/contracts/auth.md` "카카오 로그인", #30)

카카오는 `KAKAO_REST_API_KEY`(카카오 앱 REST API 키), `KAKAO_CLIENT_SECRET`(그 키의 클라이언트 시크릿,
둘 다 영문자·숫자 1~128자), `KAKAO_REDIRECT_URI`(카카오가 돌려보낼 웹 주소, 카카오 앱에 같은 값을 등록,
`https://<호스트>/<경로>` 또는 `http://localhost[:포트]/<경로>`, 쿼리·조각 없음)를 시작할 때 읽는다(마이그레이션
`0012` 이상). 셋 다 맞으면 INFO `Kakao login: on`, 셋 다 없으면 카카오 꺼짐(기록 없음, 로컬·테스트 기본),
일부만 맞으면 꺼짐과 WARNING 한 줄(`Kakao login is off (<변수 이름> missing or invalid) ...`, 값 없음)이다.
꺼짐이면 `/auth/kakao/start`, `/auth/kakao/login`, `/me/delete/kakao`는 `503 {"error":"unavailable"}`이다.
카카오 값은 운영 Secret Manager에만 둔다(`docs/ops/deploy.md`). 카카오 앱 설정은 대표가 한다.

카카오 엔드포인트는 웹 요청만 받는다(`X-Client: web` + 허용 `Origin`, Bearer여도). 흐름: `start`로
`authorize_url`과 `__Host-kakao_state` 쿠키(10분)를 받고 → 카카오 화면 → 돌아온 주소의 `code`·`state`를
`login`(또는 계정 삭제는 `/me/delete/kakao`)으로 보낸다. 실제 카카오 확인은 카카오 앱 설정 뒤 로컬 끝까지
테스트로 한다. 테스트는 `create_app(kakao_client=<가짜>)`를 쓴다(`tests/acceptance/support_kakao.py`).

```bash
curl -i -X POST localhost:8080/auth/kakao/start "${W[@]}" -d '{"purpose":"login"}'
                    # 200 {"authorize_url": ...} + Set-Cookie: __Host-kakao_state=...; Max-Age=600
curl -i -X POST localhost:8080/auth/kakao/login "${W[@]}" -H "Cookie: __Host-kakao_state=$STATE_COOKIE" \
  -d '{"code":"<카카오가 준 code>","state":"<카카오가 준 state>"}'
                    # 200 {"expires_at":..., "user": {"id":..., "phone": null, "login_method": "kakao"}, ...}
```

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

카카오 계정은 `/me/delete/otp`·`/me/delete`가 `409 wrong_login_method`이고, 대신 `start`(`purpose:
"account_delete"`) → 카카오 → `POST /me/delete/kakao`(`{"code","state"}`)로 지운다. 다른 카카오 계정이면
`400 kakao_mismatch`. 지운 뒤 그때 받은 토큰으로 카카오 연결 끊기를 한 번 부른다(실패해도 204).

삭제는 한 트랜잭션이다: 내 답, 남의 답이 없는 내 시즌(질문·답 포함), 세션, 이 번호의 인증번호·번호 상태,
계정 행을 지우고, 남의 답이 있는 내 시즌은 주인만 비운다(주인 없는 시즌: 초대 코드로는 열리고 `/seasons`에는
그 시즌에 답한 계정에게만 `JoinedSeasonItem`으로 나온다). DB 오류면 전부 롤백되고 503이며 인증번호는 쓰이지 않은 채로 남는다.

### 공개일 예약 작업 (계약: `docs/architecture/contracts/reveal-job.md`, #173)

공개 시각이 지난 시즌마다 얼굴 장식 명단(공개 전 참여자)을 한 번 고정한다. 마이그레이션 `0014` 이상이
필요하다. 앱과 같은 `DATABASE_URL`·`DB_*`를 읽고 시스템 시각으로 한 번 돈다. 여러 번·겹쳐 돌려도 안전하다
(이미 고정한 시즌은 건드리지 않는다). 문자는 보내지 않는다.

```bash
DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect uv run python -m app.jobs.reveal
# 마지막 줄: {"job": "reveal", "seasons_fixed": 2, "roster_rows": 5}   종료 코드 0
# 그 앞에 넘긴 시즌 수 로그 줄이 있을 수 있다. DATABASE_URL 없음·DB 오류는 종료 코드 1(예외 종류만 로그)
```

한 시즌의 잠금은 1.5초까지만 기다리고, 계정 삭제 등과 부딪히면 몇 번 다시 해 본 뒤 다음 실행으로 넘긴다.
고정된 시즌은 `clock()`과 상관없이 공개로 본다(공개 뒤 질문, 답 목록, 연출 본 기록, 두 `PUT` 409, #137 숨기기). 공개 전 질문의 답 작성·수정·삭제는 고정 뒤에도 받지만 명단과 `roster_fixed_at`은 바뀌지 않는다. 마이그레이션 0014는 `lock_timeout` 2초.

### 정리 예약 작업 (계약: `docs/architecture/contracts/cleanup-job.md`, #284)

만료 1일 뒤의 세션(`auth_sessions`)과 발급 2일 뒤의 인증번호(`otps`) 행을 지운다. 마이그레이션은 더 필요 없다.
앱과 같은 `DATABASE_URL`·`DB_*`를 읽고 시스템 시각으로 한 번 돈다. 여러 번·겹쳐 돌려도 안전하다. 문자는 보내지 않는다.

```bash
DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect uv run python -m app.jobs.cleanup
# 마지막 줄: {"job": "cleanup", "sessions_deleted": 12, "otps_deleted": 40}   종료 코드 0
# DATABASE_URL 없음·DB 오류는 종료 코드 1(예외 종류만 로그)
```

1000행씩 한 트랜잭션으로 지우고 남이 쥔 행은 기다리지 않고 건너뛴다(다음 실행이 지운다). 문장 하나는 1.5초까지만 걸린다.

### OpenAPI (`app.openapi()`, #86)

웹은 이 문서로 타입을 만든다(`docs/engineering/frontend.md`). HTTP 주소 `/openapi.json`은 `API_DOCS=on`일 때만 열린다(#670). 엔드포인트마다 요청 본문, 쿼리, 성공 상태 코드
(200·201·202·204)와 응답 모델, 오류 상태 코드가 있다. 오류 응답은 모두 `Error`(`{"error": str}`)를 가리키고,
그 엔드포인트가 내는 오류 코드는 응답 설명에 적는다. 예외는 `/health/db`의 503(`DatabaseHealth`).

- 문서 모델은 라우터 모듈(`app/features/<기능>/api.py`) 안의 `_` 이름(`create_model("AnswerItem", ...)`)이다.
  공통 문서 도우미(`request_body`, `page_params`, 오류 응답 문서)는 `app/core/openapi.py`에 있다. 엔드포인트는 모든 분기에서
  `Response`를 직접 돌려주므로 `response_model`은 응답을 바꾸지 않는다. 응답을 만드는 코드와 문서 모델을 함께 고친다.
- 본문·쿼리는 직접 읽고(검사 순서와 오류 코드가 계약대로) `openapi_extra`로 문서에만 적는다. 그래서 FastAPI의
  422는 나지 않고, `app.main._Api.openapi`가 자동 422를 지운다.
- `tests/unit/test_openapi.py`가 엔드포인트별 상태 코드 스냅샷과 실제 응답이 문서 모델에 맞는지 본다.
  상태 코드나 응답 키를 바꾸면 이 테스트도 같이 고친다.

```bash
uv run python -c "import json; from app.main import app; print(json.dumps(app.openapi(), ensure_ascii=False, indent=2))" > openapi.json
```

## 검사와 테스트

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run lint-imports              # 코어·기능 폴더 경계 (pyproject.toml [tool.importlinter])

export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test
uv run pytest                     # 인수 + 단위 (실제 DB, mock 없음)
uv run pytest tests/acceptance    # 인수 테스트만 (수정 금지: docs/engineering/testing.md)

# 마이그레이션 왕복
DATABASE_URL=$TEST_DATABASE_URL uv run alembic upgrade head
DATABASE_URL=$TEST_DATABASE_URL uv run alembic downgrade base
```

pytest는 테스트 DB에 마이그레이션을 올렸다가 끝에 `downgrade base`로 내린다. 개발 DB를 쓰지 않는다.

### 병렬 실행과 나눠 돌리기 (#148)

```bash
uv run pytest -n 2                # pytest-xdist 워커 2개. 워커마다 DB를 따로 쓴다 (serial 표시 테스트는 건너뜀)
uv run pytest -m serial           # 건너뛴 무거운 테스트. -n 없이 따로 돈다 (CI 직렬 러너와 같다)
uv run pytest --splits 5 --group 1 --splitting-algorithm least_duration -n 2   # 5묶음 중 1번 (CI 샤드)
```

- `-n`을 주면 `tests/conftest.py`가 워커마다 `<TEST_DATABASE_URL의 DB 이름>_gw0`, `_gw1`… DB를
  지우고 새로 만든다. 접속 계정은 `postgres` DB에 붙어 `CREATE DATABASE`를 할 수 있어야 한다. `-n` 없이
  돌리면 지금처럼 `TEST_DATABASE_URL` DB 하나만 쓴다.
- 묶음 나누기(pytest-split)는 `.test_durations`(테스트별 걸린 시간, 레포에 커밋)를 보고 시간이 비슷하게
  나눈다. 파일에 없는 테스트는 평균 시간으로 친다. 테스트가 많이 늘거나 묶음 시간이 크게 어긋나면 전체를 한 번
  돌려 다시 저장하고 커밋한다: `uv run pytest -n 2 --store-durations` (`-n`과 같이 써도 전체가 저장된다).
- `serial` 표시 테스트(무거운 DB를 만드는 파일, #235)는 `-n`에서 워커가 건너뛰고 `-ra` 요약에 사유가 나온다.
  CI는 병렬 러너에 `-m "not serial"`, 직렬 러너에 `-m serial`을 준다. 로컬 전체 검증은 `uv run pytest -n 6`과
  `uv run pytest -m serial` 두 번이다. 새 무거운 파일은 `pytestmark = pytest.mark.serial`을 단다.
- 커버리지는 `-n`과 같이 써도 `.coverage` 하나로 합쳐진다(`--cov=app`).
- 로컬에서 오래 걸리면 테스트용 Postgres의 내구성 설정을 끈다(테스트 DB 전용, 운영 DB에 하지 않는다):
  `ALTER SYSTEM SET fsync=off; ALTER SYSTEM SET synchronous_commit=off; ALTER SYSTEM SET full_page_writes=off; SELECT pg_reload_conf();`
  되돌리기는 `ALTER SYSTEM RESET ALL; SELECT pg_reload_conf();`.

### 바뀐 코드에 걸린 테스트만 돌리기 (로컬 전용, #154)

```bash
uv run pytest --testmon tests/unit     # 첫 실행은 전체를 돌며 기록한다. 다음부터는 바뀐 코드를 지나간 테스트만
uv run pytest --testmon -n 2           # -n과 같이 써도 된다. 고르기는 본 프로세스가 하고 워커는 받은 목록만 돈다
```

- pytest-testmon은 `--testmon`을 줄 때만 켜진다(`addopts`에 넣지 않는다). CI는 지금처럼 전체를 돈다.
- 기록은 `server/.testmondata`(SQLite)에 남는다. `.gitignore`에 있어 커밋되지 않는다. 기록이 꼬였다 싶으면 지우고
  다시 돌린다. 파일 이름은 환경 변수 `TESTMON_DATAFILE`로 바꿀 수 있다.
- 바뀐 것이 없으면 맨 위에 `testmon: changed files: 0, ...`이 찍히고 `no tests ran`으로 끝난다.
- **놓칠 수 있는 것**: testmon은 테스트가 실행될 때 지나간 Python 코드로 고른다. 별도 프로세스로 띄운
  alembic(마이그레이션 왕복 테스트), `.toml`·`.txt` 같은 데이터 파일, 환경 변수 변경은 보지 못한다.
  그래서 **커밋·PR 전에는 `--testmon` 없이 전체를 돌린다**(`uv run pytest -n 2`).
- 고르기가 꺼지는 경우: `-k`, `-m`, `--lf`, `파일.py::테스트` 처럼 직접 고르면 testmon은 고르지 않고 지정한
  것을 모두 돈다(헤더에 `selection automatically deactivated because ...`). 디버거 아래에서는 기록이 꺼진다.
- **pytest-cov와 같이 쓰지 않는다**: 이 레포는 분기 커버리지(`[tool.coverage.run] branch = true`)를 켜 두어서,
  `--testmon --cov=app`은 고를 테스트가 있을 때 `TestmonException: testmon doesn't support simultaneous run with
  pytest-cov when branch coverage is on`으로 멈춘다. 커버리지는 전체 실행에서 본다.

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

- 공개일 전에는 남의 답 행 자체가 SQL 조회에서 빠진다(WHERE `answers.user_id = 보는 계정`, `app/features/answers/service.py` `list_answer_page`). 시즌·초대 코드 조회의 `app/features/seasons/service.py`는 답 본문을 읽지 않고(`GET /seasons`가 내가 답한 시즌을 찾으려고 `answers.user_id`만 쓴다, #257. 시즌 관리·목록의 `has_answers`·`others_answered`는 `EXISTS`만 쓴다, #280), 초대 코드 조회는 함께한 사람 수(answers의 `people_count`, `app.main`이 주입)만 센다. 시즌 요약은 답 본문을 읽지 않고, 답 목록은 참여자·시즌 주인이 아니면 보는 계정의 답 행만 읽는다(#176, `rules.answer_list_scope`, `app/features/answers/service.py`). 참여자는 공개 전이면 답이 하나라도 있는 계정, 공개면 보이는 답(보이는 질문에 달린 나만 보는 답이 아닌 답, #280)이 하나라도 있는 계정이다(`rules.is_participant`). 지운 시즌(`seasons.deleted_at`)은 초대 코드 경로와 `GET /seasons`, `GET /seasons/{id}`에서 404·목록 밖이다.
- 번호 원문, 인증번호, 세션 토큰, 답 본문은 로그·예외 메시지에 넣지 않는다. 번호는 `mask_phone`으로만. 닉네임·초대 코드·IP·id·실제 경로·예외 메시지도 로그 줄에 넣지 않는다(`contracts/events-and-logs.md` "넣지 않는 값").
- 인증번호는 MAC(`PhoneCrypto.otp_tag`), 세션 토큰은 SHA-256으로만 저장한다 (`app/features/auth/service.py`). 인증번호마다 목적(`login`/`account_delete`)이 있고, 가장 최근 인증번호의 목적이 맞을 때만 받는다.
- 잠금 순서: 계정 행(로그인 요청은 `FOR KEY SHARE`, 닉네임 바꾸기·계정 삭제는 `FOR UPDATE`) → advisory lock(번호, 시즌 생성, 닉네임, 시즌 답. 실행과 네임스페이스는 `app/core/locks.py`) → 데이터 행 (`app/features/auth/api.py` `logged_in`, `app/features/accounts/service.py`). 로그인 확인(`POST /auth/otp/verify`)은 세션이 없어 번호의 계정 행을 `phone_hash`로 찾아 `FOR KEY SHARE`로 먼저 잡고 번호 잠금을 잡는다(`app/features/auth/service.py`). 그래서 같은 번호의 로그인 확인과 계정 삭제가 동시에 와도 교착이 없다(#39).
- 번호 암호화·해시는 `load_phone_crypto(Settings())`로 얻은 `PhoneCrypto`로만 (`app/security/keys.py`). 키셋 내용은 로그·예외에 넣지 않는다.
- 솔라피 발송기(`SolapiSender`, #64): 시도 하나는 5초, 연결을 맺지 못했을 때만 한 번 더 보낸다. 실패는 `SmsSendError(reason)`과 `app.sms` WARNING 한 줄(reason, 상태 코드, 안전한 오류 이름만). 실제 발송 설정(계정, 발신번호, 충전, 키)은 비용이 들어 대표가 한다.
