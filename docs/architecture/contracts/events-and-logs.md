# 행동 이벤트·서버 로그 계약 (구조화 로그, 요청 id, 행동 이벤트)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정 (대표 승인 2026-12-06, #80 7·8번)
- 관련 기능(features.json id): 없음(PM이 더한다. 제안: `server-events`, `server-structured-logs`)
- 관련 요구사항: `docs/product/requirements/measurement-and-errors.md`(확정 12-06, 이 문서에서 "결정 문서". 별도 PR 예정), `docs/architecture/web-client-auth.md` 6-1, 7절, 8절 11·12
- 관련 계약: `auth.md`(CORS, `ORIGIN_SECRET`, 웹 요청), `server-foundation.md`("예외 로그": 이 계약이 줄 형식을 더한다), `seasons.md`(`GET /invites/{code}`), `client-reports.md`(클라이언트 보고 줄)
- 관련 ADR: 0010(운영 로그 서울 버킷 셋, 보관 기간이 지우는 방법)
- 운영 절차: `docs/ops/logging.md`(버킷·싱크·제외 필터·경보, 배포 뒤 확인)
- 계약 승인 때의 대표 선택(12-06): ① 웹 오류는 로그만, Error Reporting 키와 경보는 서버 오류만 ② `invite_opened.signed_in`은 자격 증명이 있는지만 본다 ③ IP 출처는 `X-Forwarded-For` 첫 값(`client-reports.md`) ④ 요청 로그에 Cloud Run 추적 값(`trace_id`)을 넣지 않는다 ⑤ 이미 `_Default`에 쌓인 로그는 지우지 않고 보관 기간이 지나 사라지게 둔다(`docs/ops/logging.md`)

## 범위

- 다루는 것: 서버가 표준 출력에 쓰는 로그 줄의 형식(JSON 한 줄), 줄 종류(`log_kind`), 등급 규칙, 요청 id(`X-Request-Id`), 요청 로그, 서버 오류 로그(예외 스택), 행동 이벤트 10개, 모든 줄에 넣지 않는 값, uvicorn 로그 처리.
- 다루지 않는 것: 클라이언트 보고 엔드포인트(`client-reports.md`), GCP 버킷·싱크·제외 필터·경보(운영 절차 `docs/ops/logging.md`, 계약 밖), 개인정보처리방침 글, 지표 화면, 앱(Capacitor) 플랫폼 값(로드맵 9), 소스맵, Cloud Run 추적 값(`X-Cloud-Trace-Context`, 대표 선택 ④).
- 저장: 이벤트와 로그는 DB에 쓰지 않는다. 표준 출력 한 줄씩이다. Cloud Run이 Cloud Logging으로 보내고, 싱크가 `log_kind`로 버킷을 나눈다(운영 절차).

## 실행 환경

- 환경 변수 `K_REVISION`(Cloud Run이 넣는다): 있고 `[A-Za-z0-9._-]{1,63}`에 맞으면 그 값이 **서버 빌드 id**다. 없거나 맞지 않으면 서버 빌드 id는 `"unknown"`이다. `create_app()`이 불릴 때 한 번 읽는다.
- 새 환경 변수는 없다. 외부 의존 없음. 테스트는 `caplog`로 레코드를 받고 `app.logs.format_record`로 줄을 만든다(아래 "공개 이름").
- 시각: 로그 줄의 `time`은 벽시계(레코드를 만든 시각)다. 주입한 `clock`이 아니다. 이벤트를 남길지 정하는 판단(공개 전·뒤)은 그 엔드포인트가 쓰는 `clock()` 값으로 한다.

## 용어 (이 계약 안에서)

- **줄**: `format_record(record)`가 돌려주는 문자열 하나. 줄바꿈 없는 JSON 객체 하나다.
- **이벤트 줄**: `log_kind`가 `"event"`인 줄.
- **요청 처리 중**: 한 HTTP 요청이 `_OriginGuard`를 통과한 뒤 응답을 끝낼 때까지.
- **경로 틀**: FastAPI가 고른 라우트의 경로 문자열(예: `/invites/{code}`). 실제 주소가 아니다.

## 줄 형식 (모든 앱 로그)

- 앱 프로세스가 쓰는 모든 로그(`app.*`, `uvicorn.*`, 그 밖의 라이브러리 로거)는 표준 출력에 한 레코드당 한 줄, `format_record` 형식으로 나간다.
- 모든 줄에 있는 키:

| 키 | 값 |
|---|---|
| `severity` | `"DEBUG"` · `"INFO"` · `"WARNING"` · `"ERROR"` · `"CRITICAL"` 중 하나(레코드 등급) |
| `message` | 문자열. 아래 종류별 규칙 |
| `log_kind` | 아래 표의 값 중 하나 |
| `logger` | 로거 이름 |
| `time` | RFC 3339 UTC 문자열(`Z`로 끝남) |

- `log_kind` 값 집합(정확히 이것뿐):

| 값 | 무엇 | 보관(운영 절차) |
|---|---|---|
| `event` | 행동 이벤트(아래) | 이벤트 버킷 90일 |
| `page_view`, `web_vital` | 클라이언트 보고(`client-reports.md`) | 이벤트 버킷 90일 |
| `client_error` | 클라이언트 오류 보고(`client-reports.md`) | 오류 버킷 30일 |
| `server_error` | `log_failure`가 남긴 줄 | 오류 버킷 30일 |
| `request` | 요청 로그(아래) | 요청 버킷 14일 |
| `report_drop` | 클라이언트 보고 버린 수(`client-reports.md`) | 요청 버킷 14일 |
| `app` | 위에 들지 않는 모든 줄(시작 경고, uvicorn 시작 줄 등) | 요청 버킷 14일 |

- `request_id` 키: `log_kind`가 `request`, `server_error`, `app`이고 요청 처리 중에 만든 줄에만 있다. 값은 그 요청의 응답 `X-Request-Id`와 같다. `event`, `page_view`, `web_vital`, `client_error`, `report_drop` 줄에는 없다.
- 줄에 있는 키는 이 계약과 `client-reports.md`가 적은 키뿐이다. 레코드에 붙은 다른 속성(`extra`)은 줄에 나오지 않는다.

## 넣지 않는 값 (모든 줄, 모든 등급)

어느 줄(키 이름과 값 모두)에도 아래가 나오지 않는다. 인수 테스트는 표식 값을 넣고 요청을 보낸 뒤, 그 요청 처리 중 생긴 모든 레코드의 `format_record` 결과와 `record.getMessage()`에서 표식을 찾는다.

1. 번호 원문(E.164, 입력 형식 모두), 인증번호, 세션 토큰(Bearer 값·쿠키 값), `X-Origin-Secret` 값.
2. 답 본문, 닉네임, 시즌 제목(`title`), 테마(`theme`), 질문 글.
3. 초대 코드(정규형, 보여주는 형, 요청 경로에 넣은 형 그대로 모두).
4. IP 주소 원문(`X-Forwarded-For` 값, 연결 주소), `User-Agent` 원문.
5. 계정 id(`user.id`), 세션 id, 답 id, 질문 id.
6. 요청 경로 원문, 쿼리 문자열. 경로는 경로 틀만.
7. 예외 메시지(`str(exc)`), 예외 노트(`__notes__`), 연결된 예외(`__cause__`, `__context__`)의 메시지.
8. 카카오 값(`contracts/auth.md` "공통": 인가 코드, state, 카카오 토큰, 카카오 회원번호, `kakao_hash`, `KAKAO_CLIENT_SECRET`)과 `KAKAO_REST_API_KEY` 값(#30).
- 예외: 시즌 id는 **이벤트 줄**의 `season_id` 값으로만 나온다. 다른 줄에는 없다(결정 문서 2-2 a).

## 등급 규칙

- 로거 이름(명확화 12-06): 요청 로그는 `app.requests`, 행동 이벤트는 `app.events`, 서버 오류는 지금처럼 `app.api.common`(`log_failure`).

- 요청 로그: 응답 상태가 `500` 이상이면 `WARNING`, 그 밖(`2xx`·`3xx`·`4xx`)은 `INFO`. `4xx`는 `ERROR`가 아니다.
- `log_failure`: 지금 규칙 그대로(server-foundation "예외 로그"): DB 오류(`SQLAlchemyError`·`OSError`)는 `WARNING`, 그 밖(프로그래밍 오류, naive 시계)은 `ERROR`, 문자 발송 실패는 `WARNING`.
- 이벤트 줄, `page_view`, `web_vital`: `INFO`. `client_error`: `ERROR`(`client-reports.md`).
- uvicorn WebSocket 줄: 로거 `uvicorn.error`의 메시지가 정확히 `ASGI callable returned without completing handshake.`인 레코드는 핸들러에 닿기 전에 등급이 `DEBUG`가 된다(`levelno == logging.DEBUG`, `levelname == "DEBUG"`). 그래서 표준 출력에 나가지 않는다(아래 "표준 출력 등급"). 같은 로거의 다른 메시지와 다른 로거의 같은 메시지는 바꾸지 않는다. (결정 12-06, uvicorn 0.54 `websockets_sansio_impl.py`·`wsproto_impl.py`의 글 그대로.)
- uvicorn WebSocket 접속 줄: 로거 `uvicorn.error`의 레코드 중 서식(`record.msg`)이 `%s - "WebSocket %s"`로 시작하는 것(`404`·`403`·`[accepted]` 모두)은 어느 핸들러에도 닿지 않는다(버린다). 이유: 접속 주소와 실제 경로·쿼리(초대 코드)가 들어간다. 그 밖의 `uvicorn.error` 메시지는 위 handshake 줄 말고는 바꾸지 않는다. WebSocket 연결 요청이 요청 로그 줄을 남기는지는 정하지 않는다. (QA 반려 뒤 대표 승인 12-06.)
- 표준 출력 등급: `INFO` 이상만 나간다. `DEBUG`는 나가지 않는다.
- `uvicorn.access` 로거는 아무것도 내보내지 않는다(어느 핸들러에도 닿지 않는다). 이유: 요청 줄에 실제 경로(초대 코드)가 들어간다. 요청 로그(아래)가 대신한다.

## 요청 id (`X-Request-Id`)

- 앱이 보내는 모든 HTTP 응답에 헤더 `X-Request-Id`가 정확히 하나 있다. `/health`, 사전 요청, `ORIGIN_SECRET` `404`, 없는 경로 `404`, `405`, 전역 `503`, `client-reports.md`의 `204` 모두 포함.
- 값: 정확히 `^[0-9a-f]{32}$`(소문자 16진수 32자). 무작위 122비트 이상에서 만든다(예: `uuid4().hex`). 응답마다 다르다.
- 요청에 `X-Request-Id`가 있어도 쓰지 않는다. 응답 값은 새로 만든 값이다(요청 값과 같지 않다).
- CORS: 허용 출처 요청의 응답(사전 요청 아님)의 `Access-Control-Expose-Headers`에 `X-Request-Id`가 들어 있다(auth.md "CORS").
- WebSocket 거절(`ORIGIN_SECRET`)에는 정하지 않는다.

## 요청 로그 (`log_kind: "request"`)

- 요청 처리 중인 HTTP 요청 하나가 끝나면 줄 하나를 남긴다. 정확히 한 번이다.
- 남기지 않는 요청: `/health`(Cloud Run 프로브), 사전 요청(`OPTIONS` + `Access-Control-Request-Method`), `ORIGIN_SECRET` 검사로 막은 요청(`404`). 이유: 양이 많고 우리 요청이 아니다. 막힌 요청 수는 Cloud Run 기본 지표(상태별 요청 수)로 본다(운영 절차).
- 키:

| 키 | 값 |
|---|---|
| `message` | `"request"` |
| `request_id` | 응답 `X-Request-Id` 값 |
| `method` | 요청 메서드(대문자) |
| `route` | 경로 틀. API 엔드포인트에 맞을 때만 값이 있다. 없는 경로 `404`와 FastAPI 문서 경로(`/docs`, `/redoc`, `/openapi.json`)는 `null`. `405`의 값은 정하지 않는다(명확화 12-06) |
| `status` | 응답 상태 코드(정수) |
| `duration_ms` | 0 이상 정수. 요청을 받아 응답을 끝낼 때까지(단조 시계) |
| `platform` | 웹 요청(auth.md "웹 요청")이면 `"web"`, 아니면 `"other"` |
| `server_build` | 서버 빌드 id |

- 키는 위 표의 여덟 개(와 "줄 형식"의 공통 키)뿐이다. `trace_id` 등 Cloud Run 추적 값은 없다. 요청에 `X-Cloud-Trace-Context`가 있어도 줄에 나오지 않는다(대표 선택 ④: Cloud Run 기본 요청 로그를 받지 않으므로 이을 상대가 없다).
- 응답을 시작하지 못하고 끝난 요청(클라이언트가 끊음 등)의 줄은 정하지 않는다.

## 서버 오류 로그 (`log_kind: "server_error"`)

- `app.api.common.log_failure(what, exc)`가 남기는 레코드는 `server_error` 줄이 된다. 언제 부르는지는 지금 그대로다(server-foundation "예외 로그").
- 키:

| 키 | 값 |
|---|---|
| `message` | `ERROR`면 아래 `stack`과 같은 글. `WARNING`이면 `"<what> request failed (<예외 종류 이름>)"`(지금 메시지 그대로) |
| `failure` | `what` |
| `exception` | `type(exc).__qualname__`. 모듈 이름은 넣지 않는다 |
| `stack` | 아래 "스택" |
| `request_id` | 요청 처리 중이면 그 요청 id. 아니면 키가 없다 |
| `server_build` | 서버 빌드 id |
| `@type` | `ERROR`일 때만, 정확히 `"type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent"`(Error Reporting이 묶게) |
| `serviceContext` | `ERROR`일 때만, `{"service": "retrospect-api", "version": <서버 빌드 id>}` |

- Error Reporting 키(`@type`, `serviceContext`)는 `ERROR` 등급 `server_error` 줄에만 있다. 다른 어느 줄(`client_error` 포함)에도 없다(대표 선택 ①: 웹 오류는 로그로만 남기고 Error Reporting·경보는 서버 오류만).

- **스택**: `traceback.format_exception`이 만드는 Python 트레이스백 모양이다. 첫 줄은 `Traceback (most recent call last):`, 프레임 줄(`  File "...", line N, in 함수` + 소스 한 줄)이 이어지고, 마지막 줄은 예외 종류 이름 하나(`type(exc).__qualname__`)다. 메시지(`: ...`)가 없다.
  - `exc` 하나의 프레임만 쓴다. 연결된 예외(`__cause__`, `__context__`)와 노트(`__notes__`)는 넣지 않는다.
  - 프레임이 없는 예외(올리지 않고 만든 예외)는 첫 줄과 마지막 줄만이다.
  - 소스 줄 말고 지역 변수 값은 넣지 않는다.
- 레코드 자체의 `exc_info`, `stack_info`는 여전히 없다(`record.exc_info is None`). 스택은 줄의 `stack` 키로만 나간다. 이유: 다른 핸들러(테스트 `caplog.text` 등)가 예외 메시지가 든 트레이스백을 만들지 않게.

## 행동 이벤트 (`log_kind: "event"`)

### 공통

- 이벤트는 아래 표의 엔드포인트가 표의 상태로 응답할 때 그 응답에서 **정확히 한 번** 남는다. 그 밖의 응답(같은 엔드포인트의 `4xx`, `5xx`, `ORIGIN_SECRET` `404`, CSRF `403`, `429`, 준비 안 됨 `503` 포함)에서는 남지 않는다.
- DB를 바꾸는 엔드포인트는 트랜잭션이 커밋된 뒤에만 남긴다. 커밋이 실패해 `503`이면 남지 않는다.
- 이벤트를 위해 DB에 쓰지 않는다. 각 엔드포인트의 쿼리 수 상한(다른 계약)은 그대로다.
- 모든 이벤트 줄의 키:

| 키 | 값 |
|---|---|
| `message` | 이벤트 이름(아래 `event`와 같음) |
| `event` | 이벤트 이름 |
| `platform` | 웹 요청이면 `"web"`, 아니면 `"other"` |
| `server_build` | 서버 빌드 id |

- 이벤트 줄에는 위 공통 키와 그 이벤트 행의 키만 있다. `request_id`, `route`, `status`도 없다.
- 사람을 묶는 값은 없다(결정 1절 A): 계정 id, 세션 id, 가명 id, 기기 id, 해시 어느 것도 넣지 않는다.

### 이벤트 목록 (정확히 이 10개)

| `event` | 남기는 응답 | 더하는 키와 값 |
|---|---|---|
| `invite_opened` | `GET /invites/{code}` `200` | `season_id`(시즌 UUID 문자열), `season_phase`(`"before_reveal"` 또는 `"after_reveal"`), `signed_in`(bool) |
| `otp_requested` | `POST /auth/otp/request` `202` | 없음 |
| `login_succeeded` | `POST /auth/otp/verify` `200`, `POST /auth/kakao/login` `200`(#30) | `is_new_user`(bool, 응답 본문 값과 같음), `method`(`"phone"` 또는 `"kakao"`, 응답 `user.login_method`와 같음, #30) |
| `nickname_set` | `POST /me/profile` `201`, `PUT /me/nickname` `200`(#487: 실제로 바뀐 요청만. 같은 글자 다시 보냄의 `200`은 남기지 않는다) | `first_time`(bool) |
| `season_created` | `POST /seasons` `201` | `season_id` |
| `answer_written` | `POST /invites/{code}/answers` `201` | `season_id`, `question_phase`(그 질문의 `answer_phase`: `"before_reveal"` 또는 `"after_reveal"`) |
| `answer_edited` | `PATCH /answers/{answer_id}` `200`(본문 고치기, 나만 보기, 다시 남기기, 저장 모두. #76 3덩어리) | `season_id`(그 답의 질문이 속한 시즌) |
| `answer_deleted` | `DELETE /answers/{answer_id}` `204` | `season_id`(지운 답의 질문이 속한 시즌) |
| `reveal_seen` | `POST /invites/{code}/reveal-seen` `201`(처음 기록, #76 3덩어리) | `season_id`. 이미 기록이 있어 처음 시각을 지킨 `200`에서는 남지 않는다 |
| `account_deleted` | `POST /me/delete` `204`, `POST /me/delete/kakao` `204`(#30) | 없음 |

- 값 규칙
  - `season_id`: 그 시즌의 UUID 문자열(소문자, 하이픈 있는 36자). 응답·DB의 시즌 id와 같다.
  - `season_phase`: 그 요청의 `clock()`이 시즌 `reveal_at`보다 앞이면 `"before_reveal"`, 같거나 뒤면 `"after_reveal"`(answers.md "공개 = `clock() >= reveal_at`"). `GET /invites/{code}`는 같은 `clock()` 값으로 공개 전 공개일 질문 문장을 가린다(#137, seasons.md `InviteSeason`). `clock()`이 naive 값이거나 예외를 올리면 응답은 seasons.md대로 `503 {"error": "unavailable"}`이고 `invite_opened` 줄은 남지 않는다(`200`이 아니므로).
  - `signed_in`(대표 선택 ②): 요청에 `Authorization` 헤더가 있거나(값·형식과 상관없이) 요청 쿠키에 `__Host-session`이 있으면(값이 비어도) `true`, 둘 다 없으면 `false`. 세션이 맞는지 확인하지 않는다: 세션 조회 쿼리가 없고(쿼리 수는 seasons.md 그대로), 틀린 토큰·만료된 쿠키도 `true`다. 인증에는 쓰지 않는다(`GET /invites/{code}`는 지금처럼 로그인이 필요 없고 틀린 토큰이어도 `200`이다).
  - `first_time`: `POST /me/profile` `201`(처음 짓기)이면 `true`, `PUT /me/nickname` `200`(바꾸기)이면 `false`. 같은 값으로 다시 저장한 `PUT` `200`도 이벤트가 남고 `first_time: false`다. (12-07 대표 승인, #76 2a의 `profile_required`에 맞춤)
  - `is_new_user`: 그 응답 본문의 `is_new_user`와 같다(웹 요청도 본문에 있다).
- 같은 계정이 같은 엔드포인트를 두 번 성공하면 이벤트도 두 번이다(사람 단위로 줄이지 않는다).

## 금지 (만들지 않는 지표, 결정 2-4)

- 이 계약의 이벤트와 로그로 아래를 만들지 않는다. 지표·대시보드·로그 기반 측정항목·쿼리 저장 모두.
  1. 사람 단위 수: 사람마다 답 수, 방문 일수, 연속 방문, "모든 질문에 답한 사람 비율".
  2. 시즌 순위: 답이 많은 시즌, 사람이 많은 시즌.
  3. 공개 전 시즌별 답 수(`answer_written`을 `season_id`로 묶어 공개 전에 세는 것 포함).
- 운영 규칙: 이벤트 줄을 DB의 답·계정 행과 시각·시즌으로 맞춰 사람을 찾지 않는다(결정 2-2 a, 6-1).
- 이 절은 인수 테스트로 확인하지 않는다(아래 "테스트하지 않는 것").

## 공개 이름

새 모듈 `app.logs`:

- `configure_logging() -> None`: 위 "줄 형식", "등급 규칙"을 건다. 루트 로거에 표준 출력 핸들러(형식 `format_record`, 등급 `INFO`)를 하나 더하고, `uvicorn`·`uvicorn.error` 로거의 핸들러를 그 핸들러로 바꾸고, `uvicorn.access`를 끄고, `uvicorn.error`에 WebSocket 줄 등급 필터를 건다. 여러 번 불러도 핸들러·필터는 하나다. 다른 핸들러(테스트의 `caplog` 등)는 지우지 않는다. `create_app()`이 처음에 부른다.
- `format_record(record: logging.LogRecord) -> str`: 레코드 하나의 줄. 예외를 올리지 않는다(형식을 만들 수 없는 값은 문자열 `"<unformattable>"`).
- `log_event(request: starlette.requests.Request, event: str, **fields: str | bool) -> None`: 이벤트 줄 하나를 남긴다. API 모듈끼리 쓰려고 공개한다. 동작은 이 계약의 HTTP 규칙으로만 정하고 따로 테스트하지 않는다(auth.md `app.features.auth.web_session`과 같은 방식). 표에 없는 `event`나 키는 프로그래밍 오류다(`ValueError`).

바뀌는 공개 이름:

- `app.api.common.log_failure(what, exc)`: 줄 형식이 위 "서버 오류 로그"가 된다. 레코드의 메시지·등급·`exc_info` 없음은 그대로다(`server-foundation.md` "예외 로그").

## 성능과 동시성

- 이벤트·로그는 DB를 쓰지 않는다. 쿼리 수 상한은 각 계약 그대로다. `answer_edited`·`answer_deleted`의 `season_id`는 이미 실행하는 문장에서 함께 읽는다(새 문장을 더하지 않는다).
- 로그 쓰기는 응답을 막지 않을 만큼 짧다(표준 출력 한 줄). 공개일 부하 테스트(`docs/ops/loadtest.md`)에서 응답 시간 차이를 한 번 잰다.
- 동시에 같은 계정·같은 질문으로 답 작성이 여러 번 오면 `201`이 하나이므로 `answer_written`도 하나다.

## 경계와 오류

- `GET /invites/{code}`: 형식이 틀린 코드·없는 코드·`private` 시즌의 `404`, DB 오류 `503`에서는 `invite_opened`가 없다. `Authorization: Bearer 틀린값`이 있는 `200`은 `signed_in: true`. 값이 빈 `__Host-session` 쿠키만 있는 `200`도 `true`. 둘 다 없는 `200`은 `false`.
- `invite_opened`의 `season_phase`: `clock() == reveal_at - 1마이크로초` → `"before_reveal"`, `clock() == reveal_at` → `"after_reveal"`.
- `POST /auth/otp/request`: 문자 발송 실패 `503`(수락으로 세지만)에는 `otp_requested`가 없다. `429`, `400`, CSRF `403`에도 없다.
- `POST /auth/otp/verify`: `400 invalid_code`에는 이벤트가 없다(실패 이벤트는 만들지 않는다, 결정 2-3).
- `PUT /me/nickname`: `409 nickname_taken`에는 없다.
- `POST /invites/{code}/answers`: `409`(`already_answered`, `season_full`, `question_not_open` …), `403 not_participant`에는 없다.
- `PATCH`·`DELETE /answers/{id}`: `400`, `404`, `409`(`last_visible_answer`, `solo_season`, `season_deleted`, #176)에는 없다.
- `POST /invites/{code}/reveal-seen`: `200`(이미 기록됨), `409 not_revealed`, `403 not_participant`, `404`에는 없다. 같은 계정·시즌으로 동시에 와도 `201`이 하나이므로 `reveal_seen`도 하나다.
- `POST /me/delete`: `400 invalid_code`, `401`에는 없다.
- 넣지 않는 값 경계: 시즌 제목·질문 글이 시즌 id와 같은 글자여도 이벤트 줄의 `season_id` 키 값으로만 나온다(테스트는 서로 다른 표식을 쓴다).
- 예외 메시지에 표식(번호, 답 본문)을 넣은 예외로 `503`이 되어도(예: 주입한 `invite_code_factory`가 `RuntimeError("<표식>")`), 줄에 표식이 없고 `stack` 마지막 줄은 `RuntimeError`다.

## 테스트하지 않는 것

- GCP에서 줄이 버킷으로 나뉘는지, Error Reporting이 서버 오류를 묶는지(그리고 `client_error`는 묶지 않는지), 경보: `docs/ops/logging.md` "배포 뒤 확인"으로 한 번 확인한다.
- 표준 출력에 실제로 쓰이는지(핸들러 스트림): 단위 테스트(`server/tests/unit/`)와 배포 뒤 Logs Explorer로 본다. 인수 테스트는 `format_record`로 만든 줄을 본다.
- `duration_ms` 값의 정확성, `time` 값: 형식만 본다.
- "금지(만들지 않는 지표)"와 "DB와 맞춰 보지 않는다": 운영 규칙이다. 대표가 GCP 권한을 가진 사람을 정하고, 로그 기반 측정항목 목록을 분기마다 한 번 본다.
- 보관 기간과 지우기(90/30/14일): GCP 버킷 설정이다. 계정 삭제는 이벤트를 지우지 않는다. 사람 값이 없고 기간이 지나면 사라진다(결정 3절).
