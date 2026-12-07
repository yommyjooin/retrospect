# 시스템 구조

## 구성

- `web/` (예정) — SvelteKit 웹 클라이언트. 화면만 담당하고 데이터는 전부 API로. Cloudflare에 배포. → ADR 0004
- `server/` — Python 3.12 + FastAPI. 기반 모듈 구현됨(계약: [`server-foundation.md`](server-foundation.md)). API 엔드포인트는 `/health`, `/health/db`, 문자 인증번호 로그인·세션 `/auth/*`(계약: [`contracts/auth.md`](contracts/auth.md)), 시즌 만들기·내 시즌 조회 `/seasons*`와 초대 코드로 열기 `/invites/{code}`(계약: [`contracts/seasons.md`](contracts/seasons.md)), 계정 닉네임 `/me/nickname`, 처음 짓기·프로필 `/me/profile`, 사람 아이콘 후보 `/me/icon-candidates`, 닉네임 제안 `/me/nickname-suggestions`, 시즌 요약 `/invites/{code}/summary`, 답 목록·답 작성 `/invites/{code}/answers`, 내 답 수정·삭제 `/answers/{answer_id}`(계약: [`contracts/answers.md`](contracts/answers.md)), 계정 삭제 `/me/delete/preview`, `/me/delete/otp`, `/me/delete`(계약: [`contracts/accounts-delete.md`](contracts/accounts-delete.md)). 웹과 나중의 스토어 앱이 같은 API를 쓴다. 요청·응답·오류 모양은 서버 OpenAPI(`/openapi.json`, #86)에 있고 웹이 그것으로 타입을 만든다. Cloud Run 서울에 배포. → ADR 0002, 0004
  - DB 접근: SQLAlchemy 2.0 async + asyncpg, 마이그레이션 Alembic
  - 인증: 휴대폰 문자 OTP + Bearer 세션 토큰, 웹은 같은 토큰을 HttpOnly 세션 쿠키로(구현됨, 아래 "인증"), 카카오 OAuth(예정, iOS 출시 시 Apple 로그인 요건 확인)
  - 예약 작업: 같은 코드베이스의 CLI(`python -m app.jobs.reveal`)를 Cloud Run Jobs + Cloud Scheduler로 실행. 멱등.
  - 문자: `SmsSender` 인터페이스 뒤에 솔라피 구현 `SolapiSender`(#64). 기본 앱의 발송기는 환경 변수 `SMS_SENDER`로 명시한다(#47). 받는 값은 `console`(`ConsoleSender`, 로컬·개발 전용)과 `solapi`(`SolapiSender`, 운영, `SOLAPI_API_KEY`·`SOLAPI_API_SECRET`·`SOLAPI_SENDER_NUMBER` 필요)다. 솔라피 시도는 한 번에 5초, 연결을 맺지 못했을 때만 한 번 더 보낸다(같은 문자가 두 번 가지 않게). 실패는 `SmsSendError(reason)`이고 엔드포인트는 503이다. 없거나 모르는 값, 또는 `SOLAPI_*`가 없거나 틀리면 발송기 없음이고, 문자를 보내는 `POST /auth/otp/request`, `POST /me/delete/otp`는 모든 검사보다 먼저 503이다. → ADR 0005
  - 오류: 잡히지 않은 예외는 전역 미들웨어(`app/main.py` `_CatchAll`, 순수 ASGI)가 `503 {"error": "unavailable"}`으로 바꾸고, ASGI 서버로 다시 올리지 않는다. 예외 때문에 503이 되는 곳은 모두 `log_failure`(정의 `app.core.http`, 계약 경로 `app.api.common`, 로거 이름 `app.api.common`)로 한 줄을 남긴다. 등급은 DB 오류(`SQLAlchemyError`/`OSError`) `WARNING`, 그 밖 `ERROR`이고, 문자 발송 실패는 언제나 `WARNING`이다(server-foundation "예외 로그", #47)
    - `app/config.py` — 환경 변수(`DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, 선택 `KMS_KEK_URI`) 검증. 키셋은 `SecretStr`. `KMS_KEK_URI`는 앞뒤 공백을 떼고, 빈 값·공백뿐이면 없음(None). `DatabaseSettings`는 선택 `DB_POOL_SIZE`·`DB_MAX_OVERFLOW`·`DB_POOL_TIMEOUT_MS`·`DB_LOCK_TIMEOUT_MS`·`DB_STATEMENT_TIMEOUT_MS`(ASCII 10진수, 범위 검사, 인자는 int만)
    - `app/config.py` — 환경 변수(`DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, 선택 `KMS_KEK_URI`) 검증. 키셋은 `SecretStr`. `KMS_KEK_URI`는 앞뒤 공백을 떼고, 빈 값·공백뿐이면 없음(None). `DatabaseSettings`는 선택 `DB_POOL_SIZE`·`DB_MAX_OVERFLOW`·`DB_POOL_TIMEOUT_MS`·`DB_LOCK_TIMEOUT_MS`·`DB_STATEMENT_TIMEOUT_MS`(ASCII 10진수, 범위 검사, 인자는 int만)
    - `app/main.py` — `create_app(sms_sender=, clock=, invite_code_factory=)`과 기본 앱 `app`, 헬스체크, 전역 예외 미들웨어. lifespan에서 DB 엔진(`create_engine(DATABASE_URL, DatabaseSettings())`)과 `load_phone_crypto(Settings())`를 준비하고(접속은 요청 시점에), 하나라도 실패하면 `/auth/*`, `/seasons*`, `/invites/*`, `/me/*`, `/answers/*`는 503. `sms_sender`를 주지 않았으면 같은 lifespan에서(시작할 때마다) `SMS_SENDER`를 읽는다(`solapi`이면 `SOLAPI_*`도 읽고, 맞으면 INFO `SMS sender: solapi`, 틀리면 변수 이름만 담은 WARNING 한 줄). DB 설정이 틀리면 변수 이름만 담은 WARNING 한 줄. `create_app()`이 불릴 때 `WEB_ORIGINS`를 한 번 읽어 `app.state.web_origins`에 두고, 같은 집합으로 CORS·캐시 금지 미들웨어(`_WebHeaders`, 순수 ASGI, `_CatchAll` 바깥)를 건다(#80). OpenAPI에는 로그인이 필요한 상태 변경 엔드포인트마다 CSRF `403 forbidden`을 단다
    - 구조(#46, ADR 0008, server-foundation "`app.core`"·"기능 폴더"): 코어(`app/core/` + 기존 기반 모듈)와 기능(`app/features/<기능>/`) 두 층. 기능 폴더는 `api.py`(요청 검사·응답 모양·오류 코드), `service.py`(규칙·쿼리·잠금), `__init__.py`(기능 밖에서 쓰는 이름만 내보냄). 기능 사이 방향은 accounts → answers → seasons → auth이고, 경계는 CI의 `import-linter`(`server/pyproject.toml` `[tool.importlinter]`)가 검사한다
    - `app/core/locks.py` — advisory lock 한 곳: 네임스페이스 `RETR`(인증 번호)·`RETS`(시즌 만들기)·`RETN`(닉네임)·`RETA`(답 쓰기)·`RETI`(처음 짓기의 아이콘 비교 키), `advisory_xact_lock`·`advisory_xact_locks`(여러 잠금을 한 문장에서 왼쪽부터. `pg_advisory_xact_lock`을 부르는 유일한 곳), `hashed_lock_key`(SHA-256 앞 4바이트)
    - `app/core/clock.py`, `app/core/limits.py`, `app/core/text.py` — 시계(`Clock`, `require_aware`, `seconds_until`), 제한 결과 `Limited`, 입력 글자 검사(`has_forbidden_chars`, `clean_text`, `parse_uuid`)
    - `app/core/http.py` — 기능을 모르는 HTTP 도우미: 오류 응답(`{"error": 코드}`, 401·404·429·503), 시계 검사, 트랜잭션 경계(`in_transaction`), 본문 읽기, 예외 로그 `log_failure`, 목록 쿼리 `limit`·`cursor` 읽기(`read_page`)와 커서 만들기(`encode_cursor`), 응답 시각 `iso`
    - `app/core/openapi.py` — 문서에만 쓰는 OpenAPI 도우미(`CLOSED`, `request_body`, `page_params`, 오류 응답 문서)
    - `app/features/auth/` — `/auth/*` 라우터(요청 검사: 본문·`phone`·`code`·token68 Bearer 헤더·세션 쿠키, 웹 `/otp/*` CSRF, 웹 로그인의 쿠키 발급, 로그아웃의 쿠키 지우기, 트랜잭션 경계, 문자 발송, 오류 응답), 로그인이 필요한 엔드포인트(`/seasons*`, `/me/*`, `/invites/{code}/*`, `/answers/*`)의 세션 확인 `logged_in`(인증 출처·CSRF는 `web_session.session_gate`, 쿠키 출처 401은 쿠키 지우기. Bearer 형식은 auth 라우터보다 넓은 문법: 공백 아닌 글자면 형식이 맞다. 시계 검사, 세션 조회와 처리를 한 트랜잭션으로, 세션 계정 행 잠금: 기본 `FOR KEY SHARE`, 닉네임 바꾸기·처음 짓기·후보 요청·닉네임 제안·계정 삭제는 `FOR UPDATE`. 삭제와 겹친 같은 계정의 요청은 기다리거나 401). service: 인증번호 요청·확인(목적별: `check_code`), 횟수·시간 제한, 연속 실패 잠금, 세션 조회·종료. `web_session`(#80, auth 내부): 웹 요청 판단(`is_web_request`), CSRF(`csrf_ok`, `app.state.web_origins`), 인증 출처 관문(`session_gate` → `Credential`), 쿠키 발급·지우기 헤더(`set_session_cookie`, `clear_session_cookie`). 기능 밖에는 `clear_session_cookie`만 내보낸다(accounts의 계정 삭제 204)
    - `app/features/seasons/` — `/seasons`, `/seasons/{season_id}`, `/invites/{code}` 라우터(`SeasonDetail`·`InviteSeason` 응답 모양). service: 생성 요청 검사(제목·테마·질문(문자열 또는 질문 객체, 질문 종류)·공개일), 계정당 24시간 20개 제한, 초대 코드 충돌 재시도, 내 시즌 목록(keyset 페이지)·상세, 초대 코드로 열기. `GET /invites/{code}`의 함께한 사람 수는 `app.main`이 `SeasonDeps.people_count`(answers의 `people_count`)로 넣는다
    - `app/features/answers/` — `/invites/{code}/summary`, `/invites/{code}/answers`, `/answers/{answer_id}` 라우터(오류 코드 → 상태 코드, `AnswerItem` 응답 모양). service: 답 보기 모양 `AnswerView`(쓴 계정의 지금 아이콘 `author_icon` 포함)와 아이콘 모양 `Icon`(문서 모델 `IconDoc`도 여기서 내보내 accounts와 함께 쓴다), 답 작성(검사 4~10단계, 시즌 잠금, 1000개 제한), 내 답 찾기·수정·삭제(공개 뒤 잠김), 시즌 요약(`read_summary`)·답 목록(참여자·시즌 주인 판단, 볼 수 없는 계정은 함께한 사람 닉네임·답 행을 읽지 않음, 공개 전에는 내 답 행만, 요약은 본문을 읽지 않음), 함께한 사람 수(`people_count`)
    - `app/features/accounts/` — `/me/nickname`, `/me/profile`, `/me/icon-candidates`, `/me/nickname-suggestions`, `/me/delete/preview`, `/me/delete/otp`, `/me/delete` 라우터(삭제 검사 순서: 본문 → `code` 형식 → 잠금 → 인증번호, 삭제용 문자 본문 “계정 삭제”, 커밋 뒤 문자 발송, 삭제 204의 쿠키 지우기). service: 닉네임 규칙(RFC 8266 Nickname 프로필: NFKC, `Zs`를 띄어쓰기 한 칸으로, 앞뒤 공백 제거, 금지 글자, 보이는 글자 1개 이상, 1~20자), 비교 키 `nickname_key_of`(띄어쓰기도 뺌, #76 2b), 막는 이름(`app/nickname_words.toml`, `create_app`이 `suggestion_words()`로 먼저 읽어 틀리면 시작 안 함), 바꾸기 `set_nickname`(같은 키 → 되돌리기 → 30일 → 겹침, 떠나는 이름 잡아 두기, 그 계정 답의 `author_nickname`도 함께. 마이그레이션 0006·0010은 이 규칙의 고정 사본을 따로 가진다(앱 코드를 import하지 않음)), 사람 아이콘(#76 2a): `parse_icon`, 처음 짓기 `create_profile`(계정 행 → 닉네임 키 잠금 RETN → 아이콘 키 잠금 RETI 뒤 확인·쓰기), `get_profile`(`nickname_changeable_at` 계산 포함), 후보 `icon_candidates`(요청 제한, 안 쓰인 비교 키만 SQL이 돌려줌), 닉네임 제안 `nickname_suggestions`(#76 2b), 비교 키 식의 파이썬 사본 `_icon_key_of`(DB 생성 열과 단위 테스트로 대조), 계정 삭제 미리 보기(내 답 개수, 지울 시즌·남길 시즌), 계정 번호를 풀어 삭제용 인증번호 발급, 삭제 1–6을 한 트랜잭션에서(잠금 순서: 계정 행 → 번호 → 내 시즌들의 답 잠금 키 오름차순 → 행)
    - `app/api/common.py`, `app/services/answers.py` — 계약 경로용 다시 내보내기만(`log_failure`·`read_page`·`encode_cursor`, `AnswerView`). 새 코드는 import하지 않는다
    - `app/invite_codes.py` — 초대 코드 생성(`secrets`)·정규화·보여주는 형
    - `app/security/tokens.py` — 인증번호 생성·형식 검사, 세션 토큰 생성과 SHA-256
    - `app/security/phone.py` — 번호 정규화(한국 휴대폰만), 마스킹
    - `app/security/keys.py` — Tink 키셋 로딩(`load_phone_crypto`), `PhoneCrypto`(번호 암호화·조회 해시·인증번호 MAC), 로컬 키셋 생성 CLI. KMS 접근 코드는 이 파일에만 → ADR 0006
    - `app/sms.py` — `SmsSender` 프로토콜, `ConsoleSender`, `SmsSendError`, `SolapiSender`(httpx, 시도마다 새 클라이언트, 프록시 환경 변수 무시)
    - `app/db/` — `base.py`(제약 이름 규칙), `session.py`(엔진·세션), `models.py`
    - `migrations/` — Alembic(async, `DATABASE_URL`만 읽음). 컨테이너 시작 시 자동 실행하지 않음
  - 배포 이미지: `server/Dockerfile` (uv, 비루트, `PORT` 기본 8080)
  - 배포 주의(#45): advisory lock 키 계산(네임스페이스·해시)을 바꾸는 배포는 옛 인스턴스와 새 인스턴스가 함께 도는 동안 같은 자원에 다른 키를 잡아 상호 배제가 잠깐 깨진다. 이런 배포는 트래픽을 한 번에 전환한다.
  - 마이그레이션(alembic, `migrations/env.py`)은 자체 엔진을 써서 `DB_LOCK_TIMEOUT_MS`·`DB_STATEMENT_TIMEOUT_MS`가 걸리지 않는다. 운영 마이그레이션의 별도 `lock_timeout`은 로드맵 7 후보.
- DB: PostgreSQL 16, Cloud SQL 서울. 앱은 `DATABASE_URL`과 풀·시간 제한 설정(`DB_*`)만 안다. → ADR 0003
  - 엔진 풀은 `DB_POOL_SIZE` + `DB_MAX_OVERFLOW`, 빈 연결 대기 `DB_POOL_TIMEOUT_MS`. 모든 연결은 asyncpg `server_settings`로 `lock_timeout`·`statement_timeout`을 갖는다(PgBouncer transaction 모드를 쓰게 되면 역할 설정이나 `SET LOCAL`로 바꿔야 한다). 세 시간 초과는 모두 `503 unavailable`이고 트랜잭션은 롤백된다.
- 특정 BaaS에 의존하지 않는다. 서버·DB 코드는 클라우드 전용 API를 쓰지 않는다. 키셋 복호화용 KMS는 Tink의 KMS 클라이언트로만 쓰고 URI prefix로 교체할 수 있다(ADR 0006).

## 데이터 모델

마이그레이션 `server/migrations/versions/`: `0001_initial_schema.py`(테이블 4개), `0002_forbid_empty_guest_token.py`(빈 `guest_token` 금지 CHECK), `0003_auth_otps_and_sessions.py`(인증 테이블 3개), `0004_season_invite_code.py`(`seasons.invite_code`, 기존 행마다 서로 다른 코드를 채운 뒤 제약), `0005_nicknames_and_answer_phase.py`(`users.nickname`·`nickname_key`, `questions.answer_phase`, `answers` `(question_id, user_id)` 부분 UNIQUE. 기존 답에 같은 쌍이 둘 이상이면 업그레이드가 실패한다), `0006_nickname_rfc8266_keys.py`(0005의 키 CHECK를 지우고 기존 `nickname_key`를 리비전 안에 고정한 새 규칙으로 파이썬에서 다시 계산, `nickname`·`nickname_key` NULL 짝 CHECK 추가. 정리 결과와 다른 닉네임, `PUT /me/nickname`이 400을 낼 값(길이·금지 글자·보이는 글자 없음·빈 키), 겹치는 키가 있으면 업그레이드 전체가 실패하고 아무것도 남지 않는다. 오류 문구에는 계정 id와 이유만. `downgrade`는 NULL 짝 CHECK를 지우고 ASCII 키와 0005 CHECK를 되살린다), `0007_account_delete.py`(`seasons.owner_user_id` NULL 허용 + FK `ON DELETE SET NULL`, `otps.purpose` 추가. 기존 인증번호는 `login`. `downgrade`는 주인 없는 시즌이 있으면 실패하고 아무것도 바꾸지 않는다. 오류 문구에는 개수만), `0008_drop_guest_answers.py`(#70. `seasons`, `answers`를 잠근 뒤 `user_id`가 NULL이거나 `guest_token`이 있는 답이 있으면 아무것도 바꾸지 않고 실패한다. 오류 문구에는 조건별 행 수만. 통과하면 `guest_token` 열과 CHECK 2개·인덱스를 지우고, `user_id` NOT NULL, 부분 UNIQUE 인덱스를 같은 이름의 UNIQUE 제약으로, `ix_answers_question_id` 삭제, 시즌 인덱스를 `(owner_user_id, created_at DESC, id)`로 바꾼다. `downgrade`는 잃는 값이 없고 `guest_token`은 NULL로 다시 생긴다. 배포 순서: 올릴 때 0008 먼저 → 새 코드, 되돌릴 때 코드 먼저 → `downgrade`), `0009_person_icons.py`(#76 2a. `users`를 잠그고 아이콘 9개 열을 더해 기존 닉네임 계정마다 서로 다른 비교 키의 아이콘을 SQL로 채운다(`id` 순 n번째 → 키 번호 `n*16807 mod 380160`). 그다음 ALTER 한 문장으로 `icon_key` 생성 열·UNIQUE·CHECK 11개. `icon_candidate_requests` 표. `downgrade`는 아이콘 값과 요청 기록을 잃는다. 배포 순서: 0009 먼저 → 새 코드), `0010_nickname_holds.py`(#76 2b. `users`를 잠그고 기존 `nickname_key`를 띄어쓰기를 뺀 규칙으로 파이썬에서 다시 계산(바뀐 행만 UPDATE), 겹치면 계정 id만 담아 실패하고 아무것도 남지 않는다. `nickname_changed_at` 열과 CHECK, `nickname_holds`·`nickname_suggestion_requests` 표. `downgrade`도 `users`를 먼저 잠그고 키를 0006 규칙으로 되돌린다. 잡아 둔 이름·바꾼 시각·제안 기록을 잃는다. 배포 순서: 0010 먼저 → 새 코드). 제약 세부는 계약 문서.
id는 `otps`(bigint identity, 발급 순서)를 빼고 모두 UUID, 시각은 모두 `timestamptz`, 문자열은 모두 `text`(길이 규칙은 `char_length` CHECK).

- **users**: id, phone_enc(bytea, Tink AEAD AES-256-GCM 암호문), phone_hash(text, Tink MAC HMAC-SHA256 출력의 hex 74자, UNIQUE), kakao_id(UNIQUE), nickname(nullable, 1–20자 CHECK), nickname_key(nullable, UNIQUE, `nickname_key_of(nickname)` = 정리한 닉네임의 파이썬 `str.lower()`에서 U+200D·U+FE0E·U+FE0F와 U+0020을 지운 값(#76 2b). CHECK: `nickname`과 둘 다 NULL이거나 둘 다 아니다. DB `lower()`는 정렬 규칙에 따라 달라질 수 있어 CHECK로 묶지 않고 앱에서만 계산한다), created_at, 사람 아이콘(#76 2a): `icon_skin`·`icon_hair_style`·`icon_hair_color`·`icon_headwear`·`icon_headwear_color`·`icon_accessory`·`icon_accessory_color`·`icon_outfit_color`·`icon_scarf_color`(integer, 부위마다 범위 CHECK, 9개가 함께 NULL이거나 함께 값 `ck_users_icon_all_or_none`, 닉네임과 함께 `ck_users_icon_with_nickname`), `icon_key`(text, `GENERATED ALWAYS AS (...) STORED` 생성 열 = 비교 키 8자리, UNIQUE `uq_users_icon_key`. 앱은 쓰지 않는다), `nickname_changed_at`(timestamptz, nullable, 마지막 센 바꾸기 시각. 처음 짓기는 세지 않음. CHECK `ck_users_nickname_changed_at_requires_nickname`: 닉네임이 없으면 NULL, #76 2b)
- **icon_candidate_requests**(#76 2a): id(bigint identity), user_id(FK users ON DELETE CASCADE), requested_at(timestamptz). 인덱스 `(user_id, requested_at)`. 수락된 후보 요청마다 한 행, 1시간 지난 행은 수락할 때 지운다
- **nickname_holds**(#76 2b, 잡아 둔 이름): nickname_key(text, PK `pk_nickname_holds`, 빈 문자열 금지 CHECK), user_id(FK users ON DELETE CASCADE, 인덱스 `ix_nickname_holds_user_id`), release_at(timestamptz). `clock() < release_at`인 행만 잡아 둔 이름. 풀린 행은 그 키를 얻거나 떠나는 `PUT /me/nickname`이 지우거나 넘겨받는다. 지금 키와 잡아 둔 키 사이 유일성은 DB 제약이 아니라 RETN 잠금 + 한 문장 확인으로 지킨다(backend.md 3절 예외)
- **nickname_suggestion_requests**(#76 2b): icon_candidate_requests와 같은 모양. 인덱스 `(user_id, requested_at)`. 닉네임 제안 요청 제한을 아이콘 후보와 따로 센다
- **seasons**: id, owner_user_id(FK users, nullable, ON DELETE SET NULL. NULL = 주인 없는 시즌, 계정 삭제로만 생긴다), title, theme, object_type(기본 `tree`), reveal_at, visibility(`private`/`link`/`public`, 기본 `link`, CHECK), invite_code(정규형 8글자 Crockford Base32, NOT NULL, UNIQUE, 정규형만 CHECK. ORM으로 만들 때 키를 생략하면 `init` 이벤트가 `generate_invite_code()`로 채우고, `None`을 명시하면 채우지 않는다), created_at. 인덱스 `ix_seasons_owner_user_id_created_at_id` `(owner_user_id, created_at DESC, id)`(내 시즌 목록 keyset, 주인별 조회, FK SET NULL)
- **questions**: id, season_id(FK seasons, ON DELETE CASCADE), text, position(시즌 안에서 UNIQUE), answer_phase(`before_reveal`/`after_reveal`, 기본 `before_reveal`, CHECK)
- **answers**: id, question_id(FK questions, ON DELETE CASCADE), author_nickname(1–20자), user_id(FK users, NOT NULL, 인덱스 `ix_answers_user_id`), body(1–2000자), created_at. UNIQUE 제약 `uq_answers_question_id_user_id` `(question_id, user_id)`(한 계정은 질문 하나에 답 하나. 접두 `question_id`를 FK CASCADE·질문별 조회가 써서 `question_id` 단독 인덱스는 없다). 게스트 답(`guest_token`)은 0008에서 지웠다(2026-11-18 대표 결정: 답 작성은 로그인 필수)
- **otps** (인증번호, 수락된 요청 하나당 한 행): id(bigint identity), phone_hash, code_tag(bytea, 인증번호의 Tink MAC), issued_at, wrong_attempts(0–5, CHECK), used_at(nullable), purpose(`login`/`account_delete`, 기본 `login`, CHECK. 이 인증번호를 받아 주는 곳). 인덱스 (phone_hash, id). 번호의 "가장 최근 발급"은 id가 가장 큰 행. 하루 창을 지난 행은 그 번호의 다음 수락 때 지운다
- **auth_phone_states** (번호별 연속 실패 잠금): phone_hash(PK), consecutive_failures(≥0, CHECK), locked_until(nullable). 인증번호를 받은 적 없는 번호도 실패하면 행이 생긴다
- **auth_sessions** (세션): id(UUID), user_id(FK users, ON DELETE CASCADE), token_hash(bytea, 세션 토큰의 SHA-256, UNIQUE), created_at, expires_at(발급 + 30일). 로그아웃하면 행을 지운다

번호 암호화와 조회 해시는 Tink 키셋으로 한다(ADR 0006). 키셋은 원본 키 대신 JSON 키셋으로 받고, 운영에서는 Cloud KMS 키(KEK, `KMS_KEK_URI`)로 암호화된 키셋을 시작 시 한 번 푼다(키셋 복호화 AAD는 용도별 고정). 로컬·테스트는 `python -m app.security.keys generate`로 만든 평문 키셋. 키셋의 모든 키(DISABLED·DESTROYED 포함)가 허용 형식이어야 하며, 예외로 키 재료가 없는 DESTROYED 키는 형식을 따지지 않는다.

- `phone_enc`: Tink 출력 형식 `0x01 || 키 id(4) || nonce(12) || 암호문 || tag(16)`. AAD는 `retrospect:users.phone_enc:` + `user_id` 16바이트라 다른 행에 복사하면 복호화되지 않는다. AEAD 키 교체는 새 키를 primary로 추가하면 되고 옛 암호문은 키 id로 계속 풀린다.
- `phone_hash`: primary MAC 키의 Tink 출력(prefix 5바이트 + 태그 32바이트)의 hex. MAC 키 교체 시 모든 행을 다시 계산하는 배치가 필요하다.
- 키셋 안의 모든 키(비활성·파기 상태 포함)는 키 재료 SYMMETRIC, 출력 prefix TINK여야 하고, AEAD는 AES-256-GCM, MAC은 HMAC-SHA256(태그 32바이트, 키 32바이트 이상)이어야 한다. 아니면 시작 시 거부. 세부는 `server-foundation.md`.

## 인증 (문자 인증번호 + 세션)

계약은 [`contracts/auth.md`](contracts/auth.md), 결정 이유는 ADR 0007(제안).

- `POST /auth/otp/request` → 202, `POST /auth/otp/verify` → 200 + 세션 토큰, `GET /auth/me`, `POST /auth/logout`(Bearer 또는 세션 쿠키).
- 웹 세션(#80, `app/features/auth/web_session.py`): `X-Client: web` 로그인은 토큰을 본문 대신 `__Host-session` 쿠키(HttpOnly, Secure, SameSite=Strict, Path=/, Max-Age 30일, Domain 없음)로 준다. 쿠키 값과 Bearer 토큰은 같은 `sessions` 행(`token_hash`)이다. 인증 출처: `Authorization` 헤더가 있으면 Bearer(쿠키는 보지 않음), 없고 쿠키가 있으면 쿠키. 쿠키 출처의 401, 로그아웃 204, 계정 삭제 204는 쿠키 지우기(빈 값, `Max-Age=0`, `expires` 없음)를 준다. 쿠키 헤더는 직접 만든다(Starlette `set_cookie`는 `SameSite=strict`·벽시계 `expires`).
- CSRF: 쿠키 출처의 `POST`/`PUT`/`PATCH`/`DELETE`와 웹 `/auth/otp/*`는 `Origin`이 `WEB_ORIGINS` 중 하나와 정확히 같고 `X-Client: web`이어야 한다. 아니면 403이고 DB·문자·횟수에 아무것도 남기지 않는다. 순서: 준비 안 됨 503 → CSRF 403 → 400·401·시계 503·세션 조회. DB에 가기 전에 끝나 쿼리 수는 그대로다. Bearer 요청은 검사하지 않는다(브라우저가 자동으로 붙이지 않는다).
- 상태는 모두 DB. 한 번호에 대한 요청·확인은 트랜잭션 안에서 `pg_advisory_xact_lock(네임스페이스, phone_hash에서 뽑은 int4)`로 줄 세운다. 그래서 서버 여러 대가 동시에 받아도 다시 받기 간격·횟수 제한을 넘는 수락, 같은 인증번호의 중복 성공, 같은 번호의 계정 중복이 없다. 확인은 번호 잠금 전에 그 번호의 계정 행을 `FOR KEY SHARE`로 잡는다(잠금 순서 계정 행 → 번호 잠금, 계정 삭제와 같다).
- 다시 받기 간격과 시간당·하루 횟수는 `otps.issued_at`으로 센다(수락된 요청 = 발급된 인증번호). 창은 `(now - 창, now]`. 429의 `Retry-After`는 걸린 제한 중 가장 늦게 풀리는 시각까지 남은 초(올림).
- 시간 판단은 모두 앱의 `clock()`. DB `now()`를 쓰지 않는다.
- 인증번호는 `PhoneCrypto.otp_tag`(번호 MAC 키셋, 입력 `retrospect:otps.code_tag:` + E.164 + `:` + 인증번호)로만 저장한다. 키 없이 DB만으로는 6자리 대입으로 풀 수 없다. 확인은 Tink `verify_mac`(상수 시간, 키셋의 모든 키).
- 세션 토큰은 `secrets.token_urlsafe(32)`(256비트), DB에는 SHA-256만. 절대 만료 30일, 비활동 연장 없음.
- 문자는 트랜잭션 커밋 뒤에 보낸다. DB 오류가 난 요청은 보내지 않는다. 발송이 실패하면 503이고 그 요청은 수락으로 센 채 남는다(다시 받기 간격이 걸린다).
- 인증번호마다 목적(`login`/`account_delete`)이 있다. 확인은 가장 최근 인증번호의 목적이 맞을 때만 받고, 다른 목적의 인증번호를 보내면 틀린 시도 수는 늘리지 않고 번호의 연속 실패 수에만 센다. 간격·횟수·잠금은 두 목적을 함께 센다.
- 쿼리 파라미터에는 `phone_hash`, `code_tag`, `token_hash`, 암호문만 넘긴다. SQL 로그를 DEBUG로 켜도 번호 원문·인증번호·토큰이 나오지 않는다.

## 시즌 (만들기, 내 시즌, 초대 코드)

계약은 [`contracts/seasons.md`](contracts/seasons.md).

- `POST /seasons` → 201(로그인), `GET /seasons`(페이지, 기본 20·최대 50, 아래 "목록 페이지 나누기"), `GET /seasons/{season_id}`(주인만, 아니면 404), `GET /invites/{code}`(로그인 없음).
- `/seasons*` 순서: 준비 안 됨 503 → Bearer 형식 401 → 시계가 naive면 503 → 세션 조회 401 → 본문 400 → 생성 횟수 429 → 저장. 세션 조회와 저장은 한 트랜잭션이다.
- 생성 횟수는 `seasons.created_at`(= 앱 `clock()`)으로 센다. 창 `(now - 86400초, now]`에 20개면 429, `Retry-After`는 창 안 가장 이른 `created_at` + 86400초까지 남은 초(올림). 한 계정의 생성은 `pg_advisory_xact_lock(시즌 네임스페이스, 계정 id의 SHA-256 앞 4바이트)`로 줄 세운다(id 앞 4바이트는 UUIDv7에서 시각이라 쓰지 않는다). 그래서 서버 여러 대가 동시에 받아도 수락이 20개를 넘지 않고, 경쟁 때문에 503이 나지 않는다.
- 초대 코드는 `INSERT ... ON CONFLICT (invite_code) DO NOTHING`으로 넣는다. 겹치면 코드를 다시 골라 한 요청에서 5번까지 시도하고, 모두 겹치면 503이고 아무것도 남지 않는다.
- 초대 코드로 열기는 코드를 먼저 정규화한다. 형식이 틀리면 DB를 거치지 않고 404. 응답(`InviteSeason`)에는 시즌 id, 주인 정보, 열람 범위, 답 본문, 닉네임, 답 수가 없고 `people_count`(함께한 사람 수, 아래 "답")만 있다. 문장 셋: 시즌, 질문, 함께한 사람 수(answers의 `people_count`, `count`만 SELECT).
- `SeasonDetail`(`POST /seasons`, `GET /seasons*`)에는 답 수가 없다(#76). 시즌 서비스는 `answers`를 읽지 않는다.

## 답 (닉네임, 작성·수정·삭제, 시즌 요약)

계약은 [`contracts/answers.md`](contracts/answers.md), 요구사항은 `docs/product/requirements/guest-answer.md`.

- `GET`/`PUT /me/nickname`(PUT은 바꾸기 전용, 닉네임 없는 계정은 본문보다 먼저 409 `profile_required`), `GET /me/profile`, `POST /me/profile`(처음 짓기 201, 같은 것을 다시 보내면 200), `POST /me/icon-candidates`, `POST /me/nickname-suggestions`(#76 2b), `GET /invites/{code}/summary`(시즌 요약, #69에서 `/tree`에서 이름을 바꿈. `/tree`는 404), `GET /invites/{code}/answers`(답 목록 페이지, 기본 50·최대 100, `question_id`로 거르기), `POST /invites/{code}/answers` → 201, `PATCH /answers/{answer_id}` → 200, `DELETE /answers/{answer_id}` → 204. 모두 로그인이 필요하다.
- 순서: 준비 안 됨 503 → Bearer 형식 401 → 시계가 naive면 503 → 세션 조회(DB 오류 503, 모르는·만료된 토큰 401) → 엔드포인트별 검사. 형식이 틀린 초대 코드는 세션 조회 뒤 시즌을 찾는 SELECT 없이 404, UUID가 아닌 `answer_id`는 404.
- 닉네임은 계정에 하나, 서비스 전체에서 `nickname_key`로 겹치지 않는다. 규칙은 RFC 8266 방식(계약 "닉네임 규칙"): 입력을 NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 제거 → 연속 U+0020을 하나로 정리하고, 정리한 값에 금지 글자(`Cc`·`Cf`·`Co`·서로게이트·미할당 `Cn`·`Zl`·`Zp`, Default_Ignorable 고정 목록, noncharacter, U+2800. U+200D·U+FE0E·U+FE0F는 허용)가 있거나, 보이는 글자(`L*`·`N*`·`P*`·`S*`)가 없거나, 1–20자가 아니거나, 키가 빈 문자열이면 `400`. 유니코드 기준은 파이썬 3.12 `unicodedata`(15.0.0, `.python-version`). 전각·대소문자·U+200D·U+FE0E·U+FE0F·띄어쓰기 차이는 겹침(#76 2b, 저장은 쓴 모양), 막는 이름(`app/nickname_words.toml`의 사칭 같음·들어 있음, 욕설 중 허용 낱말에 덮이지 않는 자리)도 `400`, 닮은 글자(UTS #39)는 아직 같게 보지 않는다(로드맵 14). 바꾸기는 새 키마다 `pg_advisory_xact_lock(닉네임 네임스페이스, nickname_key의 SHA-256 앞 4바이트)`로 줄 세운다(#45). 키를 쓰는 트랜잭션은 그 키의 잠금을 쥔 하나뿐이고, 다른 계정이 커밋 전에 떠나는 중인 키는 옛 값이 보여 409다. 그래서 같은 키를 동시에 요청하거나 두 계정이 닉네임을 맞바꾸려 해도 UNIQUE 위반·교착 없이 200/409만 나오고, 서로 다른 키끼리는 줄을 서지 않는다. 바꾸면 같은 트랜잭션에서 그 계정의 모든 답 `author_nickname`도 바꾼다.
- 바꾸기 규칙(#76 2b, `PUT /me/nickname`): RETN 뒤 한 문장으로 내 값(닉네임 유무, 같은 키, 지금 키, `nickname_changed_at`)과 참·거짓(내가 잡아 둔 키인지, 다른 계정의 지금 키나 안 풀린 잡아 둔 키인지)을 읽고 같은 키(모양만) → 되돌리기(내 잡아 둔 키, 30일 무관) → 센 바꾸기 30일(`409 nickname_change_too_soon`) → 겹침(`409 nickname_taken`) 순서로 판단한다. 되돌리기·센 바꾸기는 떠나는 키를 내 잡아 둔 이름(`release_at = clock() + 30일`)으로 한 문장(`DELETE … ; INSERT … ON CONFLICT DO UPDATE WHERE 내 행 또는 풀린 행`)에 둔다. 떠나는 키는 잠그지 않는다(한 커밋 안에서 지금 키 → 잡아 둔 키로 옮겨 가서 다른 요청은 어느 스냅샷에서든 쓰임을 본다). 잠금 순서: 계정 행 → RETN → 내 users → 내 answers → nickname_holds(교착 방지, 서비스 모듈 설명). 쿼리: 센 바꾸기·되돌리기 7, 같은 키 6, 거절 4, 본문 400은 3(상한 8). 처음 짓기도 남의 안 풀린 잡아 둔 키를 겹침으로 본다(쿼리 5, 상한 7). `GET /me/profile`은 `nickname_changeable_at`(`nickname_changed_at + 30일`이 지금보다 뒤일 때만)을 준다.
- 닉네임 제안(#76 2b, `POST /me/nickname-suggestions`): 본문 검사(막는 이름 포함) → 계정 행 `FOR UPDATE` → 요청 제한(`nickname_suggestion_requests`, 아이콘 후보와 같은 1분 10·1시간 100) → 후보 `M + " " + B`(꾸밈말 전부, 무작위 순서) 뒤 `M + " " + N` 무작위 64쌍을 파이썬에서 거른 뒤(정리 불변·규칙·막는 이름·키 중복) 키 배열을 한 문장(`unnest … WITH ORDINALITY`, `NOT EXISTS` 둘, `LIMIT 3`)으로 보내 쓰이지 않는 것만 순서대로 받는다 → 기록 INSERT. 쿼리 5. 제안은 잡아 두지 않는다.
- 사람 아이콘(#76 2a): 9개 정수 값, 비교 키 `icon_key`(DB 생성 열, 서비스 전체 UNIQUE). 처음 짓기(`POST /me/profile`, accounts 기능)는 계정 행 `FOR UPDATE` → `pg_advisory_xact_lock(RETN, 닉네임 키)`와 `pg_advisory_xact_lock(RETI, 비교 키 번호)`를 한 문장(`app.core.locks.advisory_xact_locks`, 왼쪽부터 평가, 두 잠금을 함께 잡는 곳은 여기뿐) → 내 값과 `nickname_taken`·`icon_taken` 참·거짓을 한 문장으로 읽고 계약 ④~⑥ 순서로 판단 → UPDATE. 키를 쓰는 곳은 모두 그 키의 잠금을 쥐므로 API끼리는 UNIQUE 위반 없이 409다(API 밖에서 직접 쓰고 아직 커밋하지 않은 값과 부딪치면 503, 커밋된 값이면 409). 쿼리 5개. 후보(`POST /me/icon-candidates`)는 계정 행 `FOR UPDATE`로 같은 계정 요청을 줄 세우고, `icon_candidate_requests`의 수락 기록으로 1분 10번·1시간 100번을 센다(429 + `Retry-After`). 비교 키 번호 512개를 `secrets`로 뽑아 SQL 한 문장이 그중 안 쓰인 키만 돌려준다(`NOT EXISTS`, 쓰인 키를 읽지 않음). 8개가 안 되면 같은 문장의 둘째 가지(`every_key AS MATERIALIZED`, 평소에는 One-Time Filter로 실행 안 됨)가 키 공간 전체에서 고른다. 없음인 부위의 색과 목도리 색은 무작위. 쿼리 5개.
- 답 작성은 먼저 `pg_advisory_xact_lock(답 네임스페이스, 시즌 id의 SHA-256 앞 4바이트)`로 시즌을 잠그고, 계정 행을 `FOR SHARE`로 읽어 닉네임을 얻는다(닉네임 바꾸기와 겹치면 한쪽이 기다린다). 그다음 시즌이 남아 있나·질문 종류·참여자·이미 답함·시즌 답 수를 SELECT 한 문장(스냅샷 하나, 잠금 뒤 시작)으로 읽고 계약 순서대로 판단한다. 삽입은 `ON CONFLICT (question_id, user_id) WHERE user_id IS NOT NULL DO NOTHING`. 그래서 동시 요청에도 201/409만 나오고 1000개를 넘지 않는다.
- 공개 전 질문은 `clock() < reveal_at`에만, 공개 뒤 질문은 `clock() >= reveal_at`부터 마감 없이 받는다. 공개 뒤 질문은 참여자(그 시즌에 `user_id` 답이 있는 계정)나 시즌 주인만 답한다.
- 수정·삭제는 내 답 행만 `FOR UPDATE`로 찾는다(본문 열 없이). 공개 뒤 질문의 답이거나 시즌이 공개면 잠긴다(409). 옛 본문은 다른 곳에 옮기지 않는다.
- 함께한 사람(#76): 시즌의 참여자, 그리고 `nickname`이 있는 시즌 주인(주인 없는 시즌은 참여자만). 정의는 `app/features/answers/service.py`의 `_together` 한 곳: 계정 id 집합(시즌 답의 `user_id` UNION 시즌 주인)을 먼저 만들고 `users` PK로 찾는다(`id IN (...) OR id = 주인`은 `users` 전체를 읽을 수 있어 쓰지 않는다). `InviteSeason.people_count`는 그 수다.
- 시즌 요약(`GET /invites/{code}/summary`, 서비스 `app.features.answers.service.read_summary`): 문장 둘. (1) 질문(질문만 읽는다, 질문별 답 수 없음). (2) 보는 계정·함께한 사람에 관한 사실을 한 문장(CTE `sa` → `mine`, `viewable`, `people`, 태그 행 `UNION ALL`): 내가 답한 질문(`has_mine`, 참여 여부), 볼 수 있는 계정이면 함께한 사람 행(닉네임, `nickname_key`, 아이콘 9개 값, 나인지), 아니면 함께한 사람 수 한 행(닉네임 없음). 격리 수준은 READ COMMITTED 그대로이고, 한 문장이라 `has_mine`·`is_participant`·`participants`·`people_count`가 서로 어긋나지 않는다(REPEATABLE READ는 `FOR KEY SHARE`와 충돌하거나 직렬화 오류 503이 나서 쓰지 않는다). `participants` 순서는 SQL이 아니라 파이썬에서 `nickname_key` 문자열 비교로 정한다(DB 콜레이션과 상관없음). 볼 수 있는 계정이 아니면 `summary: null`이고 SELECT 결과 행에 닉네임·아이콘이 없다. 어떤 SELECT에도 답 본문이나 본문에서 나온 값이 없다. 시즌 `reveal_at`은 초대 코드로 찾은 행에서 한 번만 읽는다.
- 답 목록(`GET /invites/{code}/answers`): 검사 순서 401 → 404 → `invalid_limit` → `invalid_cursor` → `invalid_question`(볼 수 있는 계정인지보다 먼저). 질문 확인과 참여 여부는 한 문장. 볼 수 있는 계정이 아니면 답 행을 읽지 않고 빈 페이지다. 볼 수 있으면 페이지 한 문장: 공개 전에는 WHERE에 `answers.user_id = 나`를 걸어 남의 답 행(id, 닉네임, 시각, 본문)이 SELECT 결과에 없고, `limit + 1`도 그 안에서 세므로 `next_cursor`도 내 답만으로 정해진다(#76). 공개 뒤에는 모든 답과 본문. 페이지(`limit + 1`행)를 서브쿼리로 먼저 자른 뒤 `users`를 PK로 조인해 쓴 계정의 지금 아이콘(`author_icon`)을 붙인다. 순서는 `created_at`, 같으면 `id`(PostgreSQL UUID 순서 = 소문자 문자열 순서).

## 목록 페이지 나누기 (#44)

계약은 `contracts/answers.md` "페이지 나누기", "쿼리 수".

- `GET /seasons`(`created_at` 내림차순, `id` 오름차순)와 `GET /invites/{code}/answers`(`created_at`, `id` 오름차순)는 keyset 페이지다. `limit + 1`개를 읽어 더 있으면 `limit`번째 항목의 위치로 `next_cursor`를 만든다. OFFSET을 쓰지 않으므로 이어 받는 사이에 항목이 생기거나 지워져도 받은 항목이 다시 오거나 남은 항목을 건너뛰지 않는다. 시즌 목록은 방향이 섞여 `created_at <= c AND (created_at < c OR id > cid)`, 답 목록은 행 값 비교 `(created_at, id) > (c, cid)`.
- 쿼리 문자열은 `request.query_params.getlist`로 읽는다(같은 이름 여러 번 검출, 빈 값 유지). `limit`은 ASCII 숫자만(앞자리 0 허용) 범위 안.
- 커서는 서명하지 않고 위치만 담는다: epoch부터의 마이크로초(부호 있는 8바이트) + 항목 UUID 16바이트를 base64url로 적은 32글자. 계정·시즌·필터·엔드포인트를 담지 않아 두 엔드포인트가 같은 형식이고, 어떤 커서든 "그 요청의 목록에서 그 위치 다음"이다. 위치의 항목이 지워져도 된다.
- 시계: 위치는 앱 `clock()`으로 정한 `created_at`이다. 앱 인스턴스끼리 시계가 어긋나 이미 지나간 커서보다 이른 `created_at`으로 새 답이 생기면, 이어 받던 사람의 남은 페이지에는 그 답이 나오지 않는다(계약은 처음부터 있던 항목만 빠지지 않으면 된다).
- 쿼리 수(인증 2개 포함, 성공 요청): `GET /seasons` 4(시즌이 없으면 3), 시즌 요약 5(볼 수 없는 계정도 5), 답 목록 5(볼 수 없는 계정 4), 답 작성 7. 상한은 4/7/6/9. `GET /invites/{code}`는 로그인이 없어 3(시즌, 질문, 함께한 사람 수).
- 시즌 목록과 초대 코드 조회의 질문은 `_question_rows`(`app/features/seasons/service.py`)로 읽는다: `questions WHERE season_id IN (시즌들)`만 읽고 answers를 읽지 않는다(시즌 응답에 답 수가 없다). 초대 코드 조회는 따로 함께한 사람 수(answers의 `people_count`)만 센다.
- 시즌 요약은 질문 한 문장과 `_viewer_facts` 한 문장이다. `_viewer_facts`는 CTE(`sa` 시즌 답의 `question_id`·`user_id`, `mine`, `people`)에 태그(`kind`) 단 행 `UNION ALL`(`mine`, `person`, `count`)이다. 격리 수준은 READ COMMITTED 그대로이고, 한 문장이 스냅샷 하나를 보므로 참여 여부와 함께한 사람이 어긋나지 않는다. REPEATABLE READ는 읽기 전용이면 계정 행 `FOR KEY SHARE`와 충돌하고 읽기·쓰기면 직렬화 오류 503이 나서 쓰지 않는다.
- 함께한 사람은 `_together`(`app/features/answers/service.py`)로 찾는다: 계정 id 집합(답한 계정 UNION 시즌 주인)을 먼저 배열로 만들어 `users.id = ANY(array(...))`로 `users` PK만 찾는다. 조인이나 `id IN (...) OR id = 주인`으로 쓰면 `users`가 10만 행쯤일 때 플래너가 Hash Join이나 `users` 전체 읽기를 고른다(#76 db-reviewer).
- 인덱스: 시즌당 답 1000개·질문 10개와 계정당 하루 시즌 20개 상한이 작아 기존 인덱스(`seasons(owner_user_id)`, `answers(question_id)`, `answers(user_id)`)로 충분하다. 운영 규모가 커지면 복합 인덱스 `seasons(owner_user_id, created_at DESC, id)`, `answers(question_id, created_at, id)`를 더한다.

## 계정 삭제

계약은 [`contracts/accounts-delete.md`](contracts/accounts-delete.md), 요구사항은 `docs/product/requirements/account-delete.md`.

- `GET /me/delete/preview` → 200, `POST /me/delete/otp` → 202(계정 번호로 `account_delete` 인증번호 문자), `POST /me/delete` → 204. 모두 로그인이 필요하다.
- 삭제는 한 트랜잭션이다: 인증번호 확인·사용, 내 답 삭제, 지울 시즌(남의 답 없음) 삭제, 남길 시즌(남의 답 있음, `user_id` NULL 답 포함) `owner_user_id` NULL, 세션 삭제, 이 번호의 `otps`·`auth_phone_states` 삭제, 계정 행 삭제. 실패하면 전부 롤백되고 503(인증번호는 쓰이지 않은 채로 남는다).
- 동시성: 계정 행 `FOR UPDATE` → 번호 advisory lock → 내 시즌들의 답 advisory lock(키 오름차순) 순서로 잡은 뒤 지울/남길 시즌을 판단한다. 같은 계정의 다른 로그인 요청은 계정 행을 `FOR KEY SHARE` 이상으로 잡으므로 삭제 뒤에는 401이다. 같은 번호의 로그인 확인(`POST /auth/otp/verify`)도 번호 잠금 전에 `phone_hash`로 찾은 계정 행을 `FOR KEY SHARE`로 잡는다. 그래서 삭제와 겹쳐도 교착(503) 없이 한쪽이 기다리고, 삭제가 먼저 커밋되면 확인은 계정 없는 번호의 새 시도(`400`, 연속 실패 수 1)다(#39). 답 작성은 검사 전에 시즌 답 잠금을 잡고 시즌이 사라졌으면 404, 남은 시즌에 201을 받은 답은 삭제 판단에 들어가 시즌이 남는다.
- 주인 없는 시즌은 `/seasons*`에 나오지 않고(404), 초대 코드로는 그대로 열린다. 시즌 요약의 `is_owner`는 누구에게나 false, 공개 뒤 본문과 공개 뒤 질문은 참여자만.

## 보안 원칙

- 공개일(`reveal_at`) 전에는 API가 다른 사람의 답 본문을 내려주지 않는다. 공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만 내려주고, 그 밖의 계정 요청에서는 답 행을 읽지 않는다. 서비스 계층에서 본문 컬럼을 SELECT 하지 않고, 내 답 본문은 소유 조건을 건 별도 조회로만 가져온다. 판정 기준: 공개 전 조회에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행해도 결과 행에 남의 답 본문이나 본문에서 파생된 값(길이, 해시, 일부분)이 없다(내 답이 있는 계정 포함).
- 번호는 암호화 저장, 다른 참여자에게는 닉네임만 노출. 번호 원문·인증번호·세션 토큰·답 본문·접속 문자열·키셋은 로그와 오류 응답에 넣지 않는다(설정 검증 오류는 `str`/`repr`/`errors()` 어디에도 입력값을 싣지 않고, 키셋 로딩 오류는 원인 예외를 연결하지 않음).
- 인증을 쿠키에만 의존하지 않는다 (앱 웹뷰 대비). 웹은 HttpOnly 세션 쿠키를 쓰고 스크립트가 토큰을 보지 못한다. 쿠키로 상태를 바꾸는 요청은 `Origin` 허용 목록 + `X-Client: web` CSRF 검사를 받는다(위 "인증").
- CORS(#80, 계약 `contracts/auth.md` "웹 세션"): 허용 출처는 환경 변수 `WEB_ORIGINS`뿐이다(코드에 박지 않는다, 틀린 항목이 있으면 목록 전체가 빈다). 허용 출처에만 `Access-Control-Allow-Origin`(그 값, `*` 없음)과 `Allow-Credentials`를 준다. Starlette `CORSMiddleware`는 허용되지 않은 출처에도 `Allow-Credentials`를 붙여 쓰지 않는다. CORS는 인증이 아니다(허용되지 않은 출처의 요청도 그대로 처리하고, 쿠키 상태 변경은 CSRF가 막는다).
- 캐시 금지: `/health`, `/health/db`와 사전 요청을 뺀 모든 응답(오류·404·전역 503 포함)에 `Cache-Control: no-store`.
- 기본 주소 직접 접근 막기(#80 Worker, 계약 `contracts/auth.md` "기본 주소 직접 접근 막기"): `create_app()`이 `ORIGIN_SECRET`을 한 번 읽어 값이 있으면 가장 바깥 미들웨어 `_OriginGuard`를 건다. `/health`만 빼고 `X-Origin-Secret`이 비밀값과 바이트 그대로 같지 않은(`hmac.compare_digest`) 요청은 CORS·CSRF·준비 확인보다 먼저 `404 {"error": "not_found"}`(`no-store`, CORS 헤더·쿠키 없음, DB·문자 없음). 값이 없으면 검사하지 않고(로컬·테스트), 형식이 틀리면 모두 막는다(WARNING 한 줄, 값 없음).

## 플랫폼 로드맵

1. 웹 (MVP) — 초대 링크를 누르면 설치 없이 바로 열린다. 스토어 앱이 나온 뒤에도 남긴다: 앱이 있으면 앱으로, 없으면 웹으로 열린다(2026-11-18 대표).
2. ~~PWA~~ — 하지 않는다(2026-11-18 대표).
3. 스토어 앱 — Capacitor(8.x)로 같은 SvelteKit 코드를 감싸 출시. 웹 코드는 adapter-static SPA(서버 기능 없음)로 빌드한다. App Store 4.2(웹 감싸기 거절)를 피하려고 앱에서만 되는 기능을 넣는다: FCM/APNs 푸시, 진동, 유니버설·앱 링크, 사진첩 저장. iOS 의존성은 Swift Package Manager(CocoaPods trunk는 2026-12-02 읽기 전용).
   - 카카오 로그인을 넣으면 Apple 로그인도 함께 넣는다(App Store 4.8, 2026-11-18 대표).
   - 앱 안에서 계정 삭제를 시작할 수 있어야 한다(App Store 5.1.1(v)).
   - Google Play 계정 종류(개인: 12명·14일 비공개 테스트 / 조직: D-U-N-S 필요)는 대표 결정 대기.

지금부터 지킬 것: API를 화면과 분리, 초대 링크는 고정된 도메인 경로로.
