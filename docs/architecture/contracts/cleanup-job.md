# 정리 예약 작업 계약 (만료 세션·지난 인증번호 지우기)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정 (보관 기간 A안, 대표 승인 2026-12-12, PR #344)
- 관련 기능(features.json id): 없음(운영 작업. 이 계약으로 `passes`는 바뀌지 않는다)
- 관련 이슈: #284
- 근거: `docs/ops/deploy.md` "출시 전에 아직 남은 것" 4, `docs/engineering/backend.md` 9절 "만료된 세션·인증번호 행 정리 작업"
- 기반 계약: `docs/architecture/server-foundation.md`(`app.db`, `app.core.clock`, `app.logs`), `contracts/auth.md`(세션 30일 절대 만료, 인증번호 180초, 요청 횟수 창 3600초·86400초), `contracts/accounts-delete.md`(인증번호 목적), 모양 본보기 `contracts/reveal-job.md`

## 범위

- 다루는 것: 보관 기간이 지난 로그인 세션 행(`auth_sessions`)과 인증번호 행(`otps`)을 지우는 작업, 그 실행 진입점(`python -m app.jobs.cleanup`), 멱등성, API와 동시에 돌 때의 안전.
- 다루지 않는 것: 번호 상태(`auth_phone_states`), 후보 요청 기록(`icon_candidate_requests`), 잡아 둔 이름(`nickname_holds`), 닉네임 제안 요청 기록(`nickname_suggestion_requests`). 이 표들은 후속 이슈에서 다룬다. Cloud Run Jobs·Cloud Scheduler 설정은 배포 절차서 몫이다(대표 승인).

## 용어 (이 계약 안에서)

- **정리 기준 시각**: 작업이 실행 시작에 한 번 읽은 `now = clock()`.
- **지울 세션**: `expires_at <= now - 1일`인 `auth_sessions` 행.
- **지울 인증번호**: `issued_at <= now - 2일`인 `otps` 행. 목적(`login`·`account_delete`), 사용 여부(`used_at`), 틀린 시도 수와 상관없다.
- `1일` = `timedelta(days=1)` = 86400초, `2일` = `timedelta(days=2)` = 172800초. 마이크로초까지 정확히 비교한다.

## 보관 기간 (A안, 대표 승인 2026-12-12, #284)

- 세션 행은 만료(`expires_at`) 뒤 1일 더 둔다. 인증번호 행은 발급(`issued_at`) 뒤 2일 둔다.
- 이유: API는 만료된 세션을 이미 `401`로 보고(auth 계약 "세션 만료"), 인증번호 행은 86400초 창 밖이면 어떤 규칙에도 쓰지 않는다(auth 계약 "번호당 횟수"). 그래서 기준 시각에 바로 지워도 API 응답은 같다. 1일 여유는 작업과 API 서버의 시계가 어긋나도 API가 아직 쓰는 행을 지우지 않기 위해서다.
- 지우는 행의 개인정보: `otps.phone_hash`(번호의 MAC. 번호 원문·암호문이 아니다). `auth_sessions`에는 번호가 없다(`user_id`, 토큰의 SHA-256).
- 대표가 다른 기간을 정하면 이 절과 "용어"의 두 값, 그리고 그 경계 테스트만 바꾼다.

## 인터페이스

### `app.jobs.cleanup`

- `@dataclass(frozen=True) class CleanupRunResult`: `sessions_deleted: int`(이번 실행에서 지운 `auth_sessions` 행 수), `otps_deleted: int`(이번 실행에서 지운 `otps` 행 수).
- `async def run_cleanup(sessionmaker: async_sessionmaker[AsyncSession], clock: Clock, *, batch_size: int = 1000) -> CleanupRunResult`
  - `now = clock()`을 실행 시작에 한 번 읽는다. naive(`tzinfo is None` 또는 `utcoffset()`이 `None`)면 `ValueError`이고 아무것도 지우지 않는다.
  - `batch_size`는 한 트랜잭션에서 지우는 행 수의 상한이다. 1 이상의 `int`가 아니면(`bool`도 아니다) `ValueError`이고 아무것도 지우지 않는다.
  - 지울 세션과 지울 인증번호를 모두 지운다. 한 트랜잭션은 한 표에서 `batch_size`개보다 많은 행을 지우지 않고, 지운 뒤 커밋한다. 한 실행은 지울 행이 남지 않을 때까지 돈다(아래 "다른 트랜잭션이 잠근 행"은 예외).
  - 결과(지운 행 집합, `CleanupRunResult`)는 `batch_size`와 상관없이 같다.
  - 지울 세션도 지울 인증번호도 아닌 행은 지우지 않고 바꾸지 않는다. 남는 행의 모든 열은 실행 전과 같다.
- 경계:
  - 세션 `expires_at == now - 1일` → 지운다. `expires_at == now - 1일 + 1마이크로초` → 남는다.
  - 아직 만료되지 않은 세션(`expires_at > now`, 예: `expires_at == now + 1마이크로초`)은 남는다. 만료됐지만 1일이 안 된 세션(`expires_at == now`)도 남는다.
  - 인증번호 `issued_at == now - 2일` → 지운다. `issued_at == now - 2일 + 1마이크로초` → 남는다.
  - 미래 시각의 행(`expires_at > now`, `issued_at > now`)은 남는다.
  - 지울 행이 없으면 `CleanupRunResult(0, 0)`이고 DB는 그대로다.
- 다른 트랜잭션이 잠근 행: 작업은 다른 트랜잭션이 잠근 행을 기다리지 않는다. 그 행은 이번 실행에서 건너뛰고(세지 않는다) 다음 실행으로 넘긴다. 판정: 다른 연결이 지울 세션 한 행을 `FOR UPDATE`로 계속 쥐고 있어도 `run_cleanup`은 예외 없이 끝나고, 그 행은 남고, 다른 지울 행은 모두 지워진다. 그 연결이 끝난 뒤 다시 실행하면 그 행도 지워진다.
- 실패: 한 트랜잭션이 DB 오류로 실패하면 그 트랜잭션의 행은 지워지지 않고 실행이 멈추고(다른 표도 이어서 지우지 않는다) 예외를 올린다. 이미 커밋한 트랜잭션의 삭제는 그대로 남는다. 다시 실행하면 나머지를 지운다.
- 멱등: 같은 `clock` 값으로 다시 실행하면 `CleanupRunResult(0, 0)`이고 DB는 그대로다. 나중 값으로 실행하면 그사이 기준을 넘은 행만 지운다.
- 동시성:
  - `run_cleanup`이 동시에 여러 번 돌아도(Cloud Scheduler 재시도, 겹친 실행) 예외가 나지 않고, 모든 실행이 끝난 뒤 지울 행은 남지 않는다(한 실행이 돌아온 직후에는 다른 실행이 쥔 행이 남아 있을 수 있다). 동시에 돈 실행들의 `sessions_deleted` 합은 지운 세션 수와 같고, `otps_deleted` 합도 그렇다(한 행을 두 번 세지 않는다).
  - 작업과 동시에 도는 API 요청(`GET /auth/me`, `POST /auth/logout`, `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /me/delete/otp`, `POST /me/delete`, 그 밖에 세션으로 인증하는 요청)은 작업 때문에 `503`이 되지 않는다. 응답은 작업이 없을 때의 응답과 같다(아래 "API 응답이 바뀌지 않는다").
  - 대기 상한(db-reviewer 12-12): 작업은 한 트랜잭션에서 행을 쥐는 시간을 1.5초 아래로 둔다(`SET LOCAL lock_timeout` 1초, `statement_timeout` 1.5초, DELETE 바로 뒤 커밋). 그래서 작업이 쥔 행을 기다리는 API 요청도 앱 `lock_timeout`(3초) 안에 끝난다. 측정 근거는 PR "설계" 칸(구현 뒤 db-reviewer: 세션 20만·인증번호 40만 행에서 DELETE 한 번 최대 약 0.04초). 시간 상한 자체는 테스트하지 않는다.
  - 계정 삭제와 동시에 돌아도 작업은 예외 없이 끝난다. 계정 삭제가 먼저 지운 행은 작업이 세지 않는다.

### `python -m app.jobs.cleanup`

- 환경 변수 `DATABASE_URL`(앱과 같다)로 엔진을 만들고 시스템 시각(`datetime.now(UTC)`)으로 `run_cleanup`을 한 번 돌린다.
- 성공하면 종료 코드 `0`이고 표준 출력의 마지막 줄이 JSON `{"job": "cleanup", "sessions_deleted": int, "otps_deleted": int}`다(키는 정확히 이 셋). 그 앞에 `app.logs`의 JSON 한 줄 로그가 있을 수 있다.
- `DATABASE_URL`이 없거나 DB에 닿지 못하거나 `run_cleanup`이 예외를 올리면 종료 코드 `1`이다. 이때 표준 출력에 `app.logs` 형식의 `ERROR` 한 줄을 남기고(표준 출력의 모든 줄은 JSON이다, 표준 오류에 traceback이 없다), 그 줄에는 예외 종류 이름만 있다. 접속 문자열(비밀번호 포함)과 예외 메시지는 남기지 않는다. 표준 출력에 결과 JSON 줄은 없다.

## 기록 (로그)

- 행동 이벤트(`events-and-logs.md` "이벤트 목록")를 더하지 않는다. 이 작업은 사람의 행동이 아니다.
- 성공 결과는 위 표준 출력 JSON 한 줄이다(Cloud Run Jobs 로그에서 개수를 본다).
- 실패는 위 `ERROR` 한 줄이다.
- 출력·로그 어디에도 계정 id, 번호(원문, `phone_hash`), 토큰·`token_hash`, `code_tag`, 인증번호, 세션 id, 접속 문자열이 나오지 않는다(개수와 예외 종류만).

## API 응답이 바뀌지 않는다

작업이 지우는 행은 API가 이미 쓰지 않는 행이다. 판정: 같은 DB 상태와 같은 요청·`clock`에 대해, API 서버의 `clock()`이 작업의 `now`보다 1일 미만으로 앞서거나 뒤처질 때, 작업 실행 전후의 다음 응답이 같다.

- `GET /auth/me`, `POST /auth/logout`(그 토큰): 남은 세션은 그대로 `200`·`204`, 지운 세션의 토큰은 실행 전에도 뒤에도 `401`.
- `POST /auth/otp/request`, `POST /me/delete/otp`: 다시 받기 간격과 시간당·하루 횟수 판단(`202`·`429`, `Retry-After`)이 같다.
- `POST /auth/otp/verify`, `POST /me/delete`: 유효한 인증번호 판단(`200`·`204`·`400 invalid_code`)이 같다. 지운 인증번호는 이미 180초가 지나 유효하지 않았다.

## 코드 자리 (`app.jobs`)

- `reveal-job.md` "코드 자리"와 같다. `app.jobs.cleanup`은 `app.core`, 기반 모듈(`app.config`, `app.db`, `app.logs`. `app.security`는 쓰지 않는다), 같은 `app.jobs` 안의 모듈, 기능 패키지의 공개 이름만 import한다. 기능의 `service`·`api` 모듈과 `app.sms`를 import하지 않는다. `server/pyproject.toml`의 `[tool.importlinter]` 기존 두 계약이 이를 확인한다(`uv run lint-imports`).
- 시스템 시각은 진입점에서만 읽고 `run_cleanup`에는 `clock`으로 넘긴다.
- 기능 폴더(`app.features.*`)는 바꾸지 않는다.

## 절대 일어나면 안 되는 것

- 아직 만료되지 않은 세션(`expires_at > now`)을 지운다. 로그인한 사람이 갑자기 로그아웃된다.
- `issued_at > now - 2일`인 인증번호를 지운다.
- `auth_sessions`·`otps` 말고 다른 표의 행을 지우거나 바꾼다(`users`, `auth_phone_states` 포함). 남는 `auth_sessions`·`otps` 행을 바꾼다.
- 문자를 보낸다.

## 테스트하지 않는 것

- Cloud Run Jobs·Cloud Scheduler 실행 주기(하루 한 번)와 재시도: `docs/ops/deploy.md`에 적고 대표 승인 뒤 운영에서 확인한다. 이 계약은 겹친 실행과 늦은 실행이 안전한 것만 보장한다.
- "API 응답이 바뀌지 않는다"의 시계 어긋남 1일 전체: 경계 테스트(위 "경계")와 실행 전후 API 응답 몇 개로 확인한다.
- 큰 표에서의 실행 시간: db-reviewer가 `EXPLAIN (ANALYZE, BUFFERS)`로 본다.
