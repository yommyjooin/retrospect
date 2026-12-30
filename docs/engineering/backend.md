# 백엔드 규칙: DB, 쿼리, 마이그레이션, 코드 구조

> 독자: 에이전트(backend-dev, qa-reviewer, PM). 상태: 확정 (2026-11-19).
> 지금 코드(`server/app/`)가 쓰는 방식을 규칙으로 적었다. 규칙을 바꾸려면 이 문서를 먼저 고친다.

## 0. 폴더 구조 (ADR 0008)

```
server/app/
  config.py, sms.py, invite_codes.py, db/, security/   # 기반 모듈(코어). 경로는 server-foundation.md가 정한다
  core/                # 기능을 모르는 공통 부품 (server-foundation "`app.core`")
    locks.py           # advisory lock: 네임스페이스, advisory_xact_lock, hashed_lock_key
    clock.py, limits.py, text.py   # 시계, Limited, 입력 글자 검사
    nickname.py        # 닉네임 글자 규칙: 정리, 비교 키, 조회 키 (#501)
    http.py            # 오류 응답, 트랜잭션, 본문 읽기, log_failure, 페이지 나누기
    openapi.py         # 문서 도우미
  api/common.py, services/answers.py   # 계약 경로용 다시 내보내기만. 새 코드는 import하지 않는다
  features/
    auth/              # contracts/auth.md (+ web_session.py: 웹 세션 쿠키·인증 출처·CSRF, #80)
    seasons/           # contracts/seasons.md
    answers/           # contracts/answers.md
    accounts/          # 닉네임, 계정 삭제
    notices/           # 알림 모아보기 (contracts/notifications.md, #872)
    azits/             # 아지트 조회·기념품 셈 (contracts/azits.md, #501)
      __init__.py      # 이 기능의 공개 이름만 내보낸다
      api.py           # 라우터
      service.py       # 쿼리, 잠금, 규칙 적용
      rules.py         # (있으면) 보고 쓸 수 있나 같은 판정. DB 없는 순수 함수
  main.py              # create_app: 기능 라우터 등록
```

- 코어(`app/core/`와 기반 모듈)는 기능을 import하지 않는다. 두 기능 이상이 쓰는 부품은 코어에 둔다(한 기능 안에 두고 다른 기능이 빌려 쓰지 않는다).
- 기능끼리는 상대 기능의 `__init__.py`가 내보낸 이름만 쓴다. 내부 모듈(`api.py`, `service.py`)은 같은 기능 안에서만 import한다. 다른 기능의 API 파일을 직접 import하지 않는다.
- 기능 사이 방향은 한쪽이다: azits → accounts → notices → comments → answers → seasons → auth. 거꾸로 필요한 값은 `app.main`이 주입한다(예: `SeasonDeps.people_count`).
- 위 규칙은 CI의 `import-linter`(`uv run lint-imports`, 설정은 `server/pyproject.toml` `[tool.importlinter]`)가 검사한다.
- 판정 규칙(누가, 언제, 무엇을 보고 쓸 수 있나)은 `rules.py`의 순수 함수로 둔다. 인자는 이미 읽은 값과 `now`뿐이다. DB, 세션, 시계 호출, HTTP 객체를 쓰지 않는다. `service.py`는 데이터를 읽어 이 함수에 묻고, 같은 판정을 다른 곳에서 다시 쓰지 않는다. 테스트는 DB 없이 경우의 수를 표로 돌린다(ADR 0008 12-07 보충, #76의 남은 덩어리부터. 이미 머지된 코드는 그 판정을 고칠 때 옮긴다).
  - 판정을 쿼리 안으로 옮겨야 할 때(본문을 가져와 파이썬에서 거르면 안 되는 목록 WHERE, 한 스냅샷에서 닉네임 행을 고르는 식)는 그 식을 함수 하나(`_` 이름)에 두고 "규칙의 사본"이라고 주석에 적고, `tests/unit/`에서 DB로 모든 경우가 규칙 함수와 같은지 묶는다(#76 3덩어리: answers `_scope_where` = `can_read_answer`, `_can_view_sql` = `can_view_season`. #176: `_participation_row` = `is_participant`).
  - `rules.py`는 같은 기능 안에서만 import하고(`import-linter` protected), 뮤테이션 대상이다(`[tool.mutmut] only_mutate`).
- 테이블 정의는 `app/db/models.py` 한 곳에 둔다(마이그레이션과 기반 계약이 쓰는 경로).
- 같은 일을 하는 코드는 한 벌만 둔다(잠금, 오류 응답, 본문 읽기, OpenAPI 도우미). #46에서 옮겼다.

## 1. 계층

| 계층 | 위치 | 하는 일 | 하지 않는 일 |
|---|---|---|---|
| API | `app/features/<기능>/api.py` | 요청 검사, 인증 헤더, 응답 모양, 오류 코드 | SQL 작성, 업무 규칙 판단 |
| 서비스 | `app/features/<기능>/service.py` | 업무 규칙 적용(판정은 `rules.py`에 묻는다), 쿼리, 잠금 | HTTP 객체(`Request`, `JSONResponse`) 사용 |
| 규칙 | `app/features/<기능>/rules.py` | 보고 쓸 수 있나 판정(순수 함수) | DB·세션 접근, 시계 호출, 쿼리 |
| 코어 | `app/core/` | 기능을 모르는 공통 부품(잠금 실행, 시계, 글자 검사, HTTP 도우미) | 기능 import, 업무 규칙 판단 |
| 모델 | `app/db/models.py` | 테이블, 제약, 인덱스 | 업무 로직 |
| 보안 | `app/security/` | 암호화, 해시, 토큰 | DB 접근 |

- 요청 하나는 트랜잭션 하나다. API는 `app.core.http.in_transaction`(로그인이 필요하면 `app.features.auth.logged_in`)으로 연다. 서비스 함수는 받은 `AsyncSession` 안에서만 일하고 `commit()`을 부르지 않는다.
- 시각은 주입된 `clock`만 쓴다. `datetime.now()`와 DB `now()`로 규칙을 판단하지 않는다.
- 외부 호출(문자 발송 등)은 DB 트랜잭션이 끝난 뒤에 한다. 트랜잭션 안에서 네트워크를 기다리지 않는다.

## 2. 공개 이름

- 공개 이름 = 그 모듈 **밖**(다른 서비스 모듈, API 계층)에서 쓰는 함수·상수·클래스. 모듈 안과 그 모듈의 단위 테스트에서만 쓰는 이름은 `_`로 시작한다.
- 기반 모듈(`server-foundation.md`, `app.invite_codes` 등 계약 문서에 "공개 이름" 절이 있는 모듈)은 그 목록에 있는 이름만 공개한다.
- 기능 서비스 모듈(`app/features/<기능>/service.py`)은 API가 부르는 진입점과, 다른 기능이 가져다 쓰는 이름을 기능 계약의 "공개 이름" 절에 적는다. 다른 기능이 쓰는 이름은 그 기능의 `__init__.py`에서 내보낸다.
- 라우트 처리 함수 이름은 밑줄 규칙의 예외다. OpenAPI `operationId`가 함수 이름에서 나오고 웹 타입이 그것을 쓴다.
- 새 공개 이름이 필요하면 **만들기 전에 멈추고 PM에게 보고한다.** PM이 계약에 올리고 test-designer가 테스트를 붙인 뒤에 만든다. (인증 #7, 시즌 #19에서 같은 이유로 QA가 반려했다.)
- 2026-11-19 이전 코드는 이 규칙 전에 만들어졌다. 정리는 별도 이슈에서 한다. QA는 새로 추가·변경된 이름만 판정한다.

## 3. DB 설계

- 규칙은 DB 제약으로도 막는다: NOT NULL, CHECK, UNIQUE, FK. 앱 검사만 믿지 않는다.
  - 예외(#76 2b): 시각에 따라 달라지는 유일성(지금 닉네임 키 ↔ 아직 안 풀린 잡아 둔 키)은 제약으로 둘 수 없다. 키별 advisory lock(RETN) + 한 문장 확인으로 지키고, 인수 테스트에 불변식 검사 쿼리를 둔다(계약 `answers.md` 공개 이름 절).
- 외래 키 열에는 인덱스를 둔다. 자주 거르는 열 조합에는 복합 인덱스를 둔다(예: `ix_otps_phone_hash_id`).
- 제약과 인덱스에는 이름을 붙인다. 마이그레이션에서 이름으로 지우고 고치기 위해서다.
- ORM `relationship()`을 쓰지 않는다. 필요한 열을 `select()`로 직접 가져온다. 쓰게 되면 `lazy="raise"`로 둔다.
- 개인정보 원문을 저장하지 않는다: 번호는 `phone_enc`/`phone_hash`, 인증번호·토큰은 해시만(ADR 0006, 0007).
- 시각 열은 모두 `timestamptz`다.

## 4. 쿼리

- 반복문 안에서 쿼리를 보내지 않는다(N+1). 목록은 `IN`이나 조인으로 한 번에 가져온다.
- 목록 API는 쿼리 수 상한을 계약이나 브리핑에 숫자로 적는다. 테스트로 센다(SQLAlchemy `before_cursor_execute` 이벤트).
- `SELECT *`처럼 필요 없는 열을 가져오지 않는다. 특히 답 본문은 보여줄 수 있을 때만 가져온다.
- 개인정보 원문을 쿼리 파라미터로 넘기지 않는다. 해시·암호문만 넘긴다(SQL 로그에 남기 때문이다).
- 새 쿼리나 바뀐 쿼리는 테스트 DB에서 `EXPLAIN`을 돌려 보고에 붙인다. 큰 테이블 전체 읽기(Seq Scan)가 나오면 이유를 적는다.
- 목록이 커질 수 있으면 페이지를 나눈다. 상한 없는 목록 API를 만들지 않는다.

### 4.1 측정 기록: `POST /me/icon-candidates`의 `_CANDIDATE_SQL` (#235)

2026-12-10, 로컬 Postgres 18.3, 부하가 있는 호스트(CI는 16). `EXPLAIN (ANALYZE, BUFFERS)` 원본: 작업 폴더 `explain/`(레포에 없음).

| 가지 | 언제 타나 | 계획 | 시간 |
|---|---|---|---|
| 1 (표본 512개) | 표본의 빈 키가 8개 이상 | `uq_users_icon_key` Index Only Scan x512 | 0.1–0.3 ms |
| 2 (`every_key`) | 쓰인 키 약 98.5% 이상 | `users` 380,160행 Seq Scan + Hash Anti Join, 임시 파일 약 9.6 MB (`work_mem` 4MB) | 0.5–1.1 s |

- `work_mem` 16MB면 가지 2가 약 30% 빨라진다. 인덱스 계획을 강제하면 더 느리다(Merge Anti Join 7 s). 그대로 둔다.
- 앱 요청 경로에서는 10초 제한을 넘은 적이 없다(60회 중 0회). 시간 초과는 테스트 데이터 COPY(38만 행)에서만 났다.

## 5. 동시성

- 같은 자원에 대한 "읽고 → 판단하고 → 쓰기"는 잠근다. 지금 방식은 트랜잭션 안의 `pg_advisory_xact_lock(네임스페이스, 키)`다.
  - 잠금 실행은 `app.core.locks.advisory_xact_lock`(여러 잠금을 한 문장으로 잡을 때는 `advisory_xact_locks`)으로만 한다(`pg_advisory_xact_lock`을 직접 쓰지 않는다).
  - 네임스페이스는 기능마다 고정 4글자이고 `app/core/locks.py`에 상수로 모여 있다: 인증 `RETR`, 시즌 생성 `RETS`, 닉네임 `RETN`, 답 쓰기 `RETA`, 한마디 `RETC`(계정의 60초 창 요청 수 판정 직렬화. 키는 계정 id의 해시), 사람 아이콘 `RETI`(처음 짓기와 얼굴 바꾸기 #487. 얻는 비교 키 번호만 잡는다. 떠나는 키는 한 커밋에서 `users`에서 `icon_holds`로 옮겨 가므로 잠그지 않는다. 둘째 키는 비교 키 번호 0–380,159라 겹치지 않는다. `RETN`과 함께 잡을 때는 같은 문장에서 `RETN` 뒤에 잡는다). `RETI` 앞에서 읽는 `icon_change_tickets`는 같은 계정의 요청이 계정 행 `FOR UPDATE`로 줄 서 있을 때만 안전하다. 장수를 늘리는 새 경로는 계정 행을 잠그거나 `SET x = x + n`처럼 원자적으로 쓴다. 새로 쓰면 그 파일과 이 목록에 추가한다.
  - 키는 UUID 앞 4바이트가 아니라 해시에서 만든다(`hashed_lock_key`, UUIDv7은 앞부분이 시각이라 겹친다).
  - 잠금 대기에는 상한이 있어야 한다(`lock_timeout`). 시간 초과는 `503 unavailable`.
  - 한 트랜잭션에서 잠금은 하나만 잡는다. 둘이 필요하면 항상 같은 순서로 잡고 이유를 적는다.
- 잠근 뒤 다시 읽어 판단해야 하는 값(예: 남은 개수)은 잠금 문장과 **다른 문장**으로 읽는다. READ COMMITTED에서 행 잠금을 기다린 문장은 잠근 행만 다시 확인하고 부분 질의는 옛 스냅샷 그대로다. 잠금 다음 문장은 새 스냅샷이라 앞 요청의 커밋을 본다(#176 `find_my_answer`, db-reviewer 3a).
- 격리 수준은 기본값(READ COMMITTED)이다. 이 수준에 기대는 규칙이 있으면 코드 주석과 계약에 적는다.
- 중복 생성은 UNIQUE 제약 + `ON CONFLICT`로 한 번 더 막는다.
- 같은 요청이 두 번 와도 결과가 한 번만 생겨야 하는 쓰기(답 걸기 등)는 계약에 멱등 규칙을 둔다.

## 6. 마이그레이션

- 마이그레이션 하나는 바뀐 기능 하나다. `upgrade`와 `downgrade`를 둘 다 쓰고 왕복을 확인한다.
- `alembic check`가 "차이 없음"이어야 한다(모델과 마이그레이션 일치).
- 데이터가 쌓인 뒤를 생각한다. 테이블을 오래 잠그는 변경은 단계를 나눈다.
  - 새 NOT NULL 열: 기본값 있는 열 추가 → 기존 행 채우기 → 제약 추가.
  - 큰 테이블 인덱스: 운영 뒤에는 `CREATE INDEX CONCURRENTLY`(트랜잭션 밖).
  - 열·테이블 삭제: 코드에서 먼저 안 쓰게 하고, 다음 릴리즈에서 지운다.
- 데이터를 지우는 마이그레이션은 대표 승인 사항이다(`AGENTS.md`).
- CHECK 추가는 `NOT VALID`로 넣고 `VALIDATE CONSTRAINT`를 따로 돌린다.
- 운영에서는 downgrade를 쓰지 않는다. 되돌릴 때는 앞으로 고치는 마이그레이션을 새로 만든다. downgrade가 데이터를 잃는 마이그레이션(예: 0004 초대 코드, 0005 닉네임·답 단계)은 파일 맨 위 주석에 적는다.

## 7. 오류와 로그

- 오류 응답은 `{"error": "<코드>"}` 하나의 키다(`app/core/http.py`). 예외 메시지를 응답에 넣지 않는다.
- 로그에는 번호, 인증번호, 토큰, 답 본문, 초대 코드 원문을 남기지 않는다. 예외는 종류 이름만 남긴다.
- DB 오류는 `503 unavailable`로 바꾼다. 500이 밖으로 새지 않는다. 전역 예외 처리기로 마지막을 막는다.
- DB 오류와 프로그래밍 오류는 로그 등급을 나눈다. 둘 다 503으로 덮어 버그가 묻히지 않게 한다.
- 로그는 JSON 한 줄이고 `log_kind`로 버킷이 나뉜다. 넣지 않는 값과 등급 규칙은 계약 `contracts/events-and-logs.md`, 운영은 `docs/ops/logging.md`(#80). 스택은 예외 메시지 줄을 뺀다. uvicorn 접근 로그는 끈다(경로에 초대 코드가 남는다).

## 7.1 OpenAPI (#86)

- 웹은 서버 OpenAPI 문서(`app.openapi()`, `web/scripts/gen-api-types.mjs`)로 타입을 만든다. 운영에서는 `/openapi.json` 주소가 닫힌다(#670, `API_DOCS`). 엔드포인트를 추가하거나 바꾸면 `response_model`(성공 모델), `status_code`(성공 코드), `responses=`(내는 오류 상태 코드와 그 오류 코드 목록), 요청 본문·쿼리(`openapi_extra`)를 같이 적는다.
- 문서 모델은 응답 dict와 키가 같아야 한다. `extra="forbid"`, 모든 필드 required, 기본값·예시를 두지 않는다(공개 전 남의 답 본문이 예시로 새지 않게).
- 엔드포인트는 `Response`를 직접 돌려준다. `response_model`로 응답을 거르거나 만들지 않는다(바이트가 바뀐다).
- 오류 응답은 `Error` 스키마를 가리킨다(`app.main._Api.openapi`가 단다). `tests/unit/test_openapi.py`의 스냅샷을 같이 고친다.

## 7.5 DB 검토 (db-reviewer)

- DB를 바꾸는 작업(`migrations/`, `app/db/models.py`, 서비스의 새·바뀐 SQL)은 만든 사람과 다른 `db-reviewer`가 두 번 본다: 설계 메모 단계(인덱스·제약·잠금·마이그레이션 방식)와 구현 뒤 QA 전(현실적인 데이터에서 `EXPLAIN`, 마이그레이션 잠금). 순서는 `/feature` 3a·3c.
- db-reviewer는 파일을 고치지 않는다. 권고를 따르지 않으면 이유를 PR "설계" 칸에 적는다.
- 기계로 막을 수 있는 것은 CI로 옮긴다(사람 판단은 기계가 못 보는 것에): 쿼리 수 상한 테스트(있음), 핵심 쿼리 실행 계획 검사, 마이그레이션 린터. 진행 상황은 이슈로 관리한다.

## 8. 안티패턴 (보이면 고친다, QA는 반려한다)

| 안티패턴 | 대신 |
|---|---|
| 반복문 안 쿼리 (N+1) | `IN`·조인으로 한 번에 |
| 앱에서만 검사하고 DB 제약 없음 | CHECK·UNIQUE·FK 같이 |
| 트랜잭션 안에서 외부 호출 | 커밋 뒤 호출 |
| 확인 후 쓰기(check-then-act)를 잠금 없이 | advisory lock 또는 UNIQUE + `ON CONFLICT` |
| 계약에 없는 공개 이름 | `_` 접두어, 필요하면 멈추고 PM에게 |
| 벽시계 사용 (`datetime.now()`) | 주입된 `clock` |
| 상한 없는 목록 | 페이지 나누기 |
| 답 본문을 미리 가져와 나중에 거르기 | 보여줄 수 있을 때만 쿼리 |
| 테스트 환경 감지 분기 | 없음. 의존성 주입으로 바꾼다 |
| 예외 메시지·원문을 로그나 응답에 | 종류 이름과 오류 코드만 |

## 9. 출시 전 점검 (로드맵 7과 함께)

- DB 연결 풀: Cloud Run 최대 인스턴스 × (`DB_POOL_SIZE` + `DB_MAX_OVERFLOW`)가 Cloud SQL 최대 연결 수보다 작게. 풀·`lock_timeout`·`statement_timeout`은 설정으로 뺐다(#45, `DatabaseSettings`). 남은 일: 부하 테스트로 운영 값을 정한다.
- 공개일 부하: 공개 시각에 동시 200명이 같은 시즌을 여는 부하 테스트를 한 번 돌린다.
- 시간대: 공개일 입력·표시는 한국 시간, 저장은 UTC(계약에 명시).
- 요청 크기 상한, IP별 제한(초대 코드 조회, 인증 요청).
- 요청 ID와 오류 모아 보기(개인정보 없이). → 계약 `events-and-logs.md`·`client-reports.md`(#80, 구현 중).
- 문자 발송기는 설정으로 명시한다. 운영에서 `ConsoleSender`가 기본으로 쓰이지 않는다.
- Cloud SQL 로그: `log_error_verbosity=terse`, 쿼리 파라미터 기록 끄기(제약 위반 로그에 답 본문이 남지 않게).
- 만료된 세션·인증번호 행 정리 작업: 구현됨(#284, `app/jobs/cleanup.py`, 계약 `contracts/cleanup-job.md`). 운영 Job·Scheduler 설정은 대표 승인 대기(`docs/ops/deploy.md` 7-1절).
- 후보 요청 기록(`icon_candidate_requests`) 정리 작업. 그 계정이 다시 수락될 때만 1시간 지난 행을 지우므로, 그 뒤 요청이 없는 계정의 행(계정당 최대 100행)은 남는다.
- 풀린 잡아 둔 이름(`nickname_holds`, `release_at <= now()`)과 닉네임 제안 요청 기록(`nickname_suggestion_requests`) 정리 작업. 정확성에는 필요 없지만(PUT이 넘겨받음) 지난 이름 키를 오래 두지 않기 위해(#76 2b). RETN은 잡지 않는다. PUT의 잡아 둔 행 문장과 교착하지 않게 1000행씩 키 순서로 잠근다: `DELETE FROM nickname_holds WHERE nickname_key IN (SELECT nickname_key FROM nickname_holds WHERE release_at <= now() ORDER BY nickname_key LIMIT 1000 FOR UPDATE SKIP LOCKED)`(db-reviewer 3c).
- 풀린 잡아 둔 아이콘(`icon_holds`, `release_at <= now()`) 정리 작업(#487). 정확성에는 필요 없다(`PUT /me/icon`이 넘겨받는다). 닉네임 정리와 같은 방식이다: RETI를 잡지 않고, 1000행씩 키 순서로 `FOR UPDATE SKIP LOCKED`.
- 자동 백업과 복구 연습 한 번.
