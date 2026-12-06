# 서버 기반 모듈 계약 (server-foundation)

> 이 문서는 인수 테스트와 구현이 함께 따르는 **계약**이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꾸려면 대표 승인과 함께 이 문서를 먼저 고친다.

## 실행 환경

- 작업 디렉터리 `server/`, 패키지 이름 `app`.
- 환경 변수
  - `DATABASE_URL` — 예: `postgresql+asyncpg://user:pw@host:5432/db`
  - `PHONE_AEAD_KEYSET` — 번호 암호화용 Tink AEAD 키셋(JSON). 키 타입은 AES-256-GCM.
  - `PHONE_MAC_KEYSET` — 번호 조회 해시용 Tink MAC 키셋(JSON). 키 타입은 HMAC-SHA256 256비트 태그.
  - `KMS_KEK_URI` — 선택. 있으면 위 두 키셋은 이 KMS 키(KEK)로 암호화된 키셋이다(운영). 없으면 평문 키셋이다(로컬·테스트). 예: `gcp-kms://projects/.../cryptoKeys/...`
  - `SMS_SENDER` — 선택. 기본 앱이 쓸 문자 발송기 이름(#47). 지금 받는 값은 `console` 하나다(`ConsoleSender`, 실제로 보내지 않음, 로컬·개발 전용). 앞뒤의 ASCII 공백류(U+0020, 탭 U+0009, 줄바꿈 U+000A·U+000D)를 지우고 ASCII 대소문자를 구분하지 않는다(그 밖의 글자는 변환하지 않는다. 예: 전각 `ｃｏｎｓｏｌｅ`, 앞뒤 U+00A0는 모르는 값). 없거나, 비었거나, 모르는 값이면 "발송기 없음"이다. 운영 발송기(솔라피) 값은 대표 승인 뒤 이 목록에 추가한다.
  - DB 연결 풀·시간 제한(#45). 모두 선택이다. 값의 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운 뒤 판단한다. 없거나, 비었거나, 공백류뿐이면 기본값이다. 남은 값은 ASCII 숫자 `0`–`9`만으로 된 10진수여야 한다(부호 `+`·`-`, `_`, 소수점, 지수 `e`, 단위는 정수가 아니다). 정수가 아니거나 범위 밖이면 "DB 준비 안 됨"이다(아래 `app.main`). 표의 이름만 읽는다(접두어 없는 `POOL_SIZE` 등은 읽지 않는다).

    | 환경 변수 | 뜻 | 기본값 | 범위 |
    |---|---|---|---|
    | `DB_POOL_SIZE` | 인스턴스 하나가 늘 들고 있는 연결 수 | `5` | 1–50 |
    | `DB_MAX_OVERFLOW` | 풀이 찼을 때 더 여는 연결 수 | `10` | 0–50 |
    | `DB_POOL_TIMEOUT_MS` | 빈 연결을 기다리는 최대 시간(밀리초) | `5000` | 100–60000 |
    | `DB_LOCK_TIMEOUT_MS` | 한 문장이 잠금을 기다리는 최대 시간(PostgreSQL `lock_timeout`) | `3000` | 100–60000 |
    | `DB_STATEMENT_TIMEOUT_MS` | 한 문장의 최대 실행 시간(PostgreSQL `statement_timeout`) | `10000` | 100–300000 |

    기본값은 임시다. 운영 값은 로드맵 7 부하 테스트와 함께 정한다. 운영에서는 Cloud Run 최대 인스턴스 × (`DB_POOL_SIZE` + `DB_MAX_OVERFLOW`)가 Cloud SQL 최대 연결 수보다 작아야 한다.
  - 테스트는 `TEST_DATABASE_URL`을 쓴다.
- 키셋 생성: `python -m app.security.keys generate` 가 평문 AEAD·MAC 키셋 한 쌍을 JSON으로 출력한다(로컬·테스트용). 운영 키셋 생성과 KMS 암호화는 ADR 0006의 절차를 따른다.
- 마이그레이션: `server/`에서 `alembic upgrade head`, `alembic downgrade base` 가 `DATABASE_URL` 기준으로 동작한다.

## `app.config`

- `Settings` (pydantic-settings). 필드: `database_url: str`, `phone_aead_keyset: pydantic.SecretStr`, `phone_mac_keyset: pydantic.SecretStr`, `kms_kek_uri: str | None = None`.
- `phone_aead_keyset` 또는 `phone_mac_keyset`이 없거나, 비어 있거나, 공백뿐이면 `Settings()` 생성 시 `pydantic.ValidationError`. 키셋 내용의 유효성은 `load_phone_crypto`가 검사한다.
- 검증 오류의 `str`, `repr`, `errors()` 어디에도 키셋 내용이 들어가지 않는다. 검증 오류의 `__cause__`와 `__context__`는 `None`이다(원래 오류는 입력 전체를 담고 있으므로 연결하지 않는다). `Settings`의 `repr`에도 키셋 내용이 나오지 않는다.
- `DatabaseSettings` (pydantic-settings, #45). 필드: `pool_size: int = 5`, `max_overflow: int = 10`, `pool_timeout_ms: int = 5000`, `lock_timeout_ms: int = 3000`, `statement_timeout_ms: int = 10000`. 환경 변수는 위 표의 이름(대소문자 구분 없음). 범위는 위 표와 같고, 밖이면 `pydantic.ValidationError`. 키셋·`DATABASE_URL`이 없어도 만들 수 있다. 환경 변수 해석(공백류·정수 형식)은 위 "실행 환경"과 같다. 인자로 직접 넘긴 값은 파이썬 `int`(bool 제외)만 받는다.
- `kms_kek_uri`가 빈 문자열이거나 공백뿐이면 `None`(없음)으로 본다. 값이 있으면 앞뒤 공백을 제거한다.

## `app.main`

- `app: FastAPI`
- `GET /health` → `200`, `{"status": "ok"}`. DB 없이도 응답.
- `GET /health/db` → DB 연결되면 `200`, `{"database": "ok"}`. 연결 실패 시 `503`, `{"database": "unavailable"}`. 응답에 접속 문자열이나 예외 메시지를 넣지 않는다.
- 앱은 시작할 때(lifespan) 환경 변수 `DATABASE_URL`과 `DatabaseSettings()`를 읽어 `create_engine(url, settings)`로 엔진을 만든다(#45). `DatabaseSettings()`가 실패하면(정수 아님, 범위 밖) 엔진이 없는 것과 같다: `/health/db`는 `503`, DB를 쓰는 엔드포인트는 모두 `503 unavailable`이고 `/health`는 200. 이때 틀린 값이 몇 개든 `WARNING` 한 줄을 남기고 값의 내용은 남기지 않는다(어느 변수가 틀렸는지 이름은 남겨도 된다).
- 요청 처리 중 잠금 대기 시간 초과(`lock_timeout`), 문장 시간 초과(`statement_timeout`), 빈 연결 대기 시간 초과(`pool_timeout`)는 DB 오류다. 응답은 `503 {"error": "unavailable"}`이고 그 트랜잭션은 아무것도 남기지 않는다(롤백).
- 계약의 동시성 문장이 "`503`이 아니다"라고 할 때, 그 뜻은 잠금 순환(교착)으로 `503`이 나지 않는다는 것이다. 교착은 어떤 오류(교착 감지든 `lock_timeout`이든)로 끊기든 예외가 아니다. 예외는 앞선 트랜잭션이 순환 없이 위 시간 제한보다 오래 잠금을 쥐었거나 오래 걸린 경우뿐이고, 그때는 이 규칙대로 `503`이다.
- 앱은 프로세스 환경 변수 `DATABASE_URL`을 읽어 DB에 연결한다. DB가 없어도 앱 시작(lifespan)은 실패하지 않는다. 연결은 요청 시점에 시도한다.

## `app.security.phone`

- `normalize_phone(raw: str) -> str` — 한국 번호를 E.164로. `"010-1234-5678"`, `"01012345678"`, `"+82 10 1234 5678"` → `"+821012345678"`. 휴대폰 번호가 아니거나 유효하지 않으면 `ValueError`.
- 휴대폰이 아닌 번호(유선 02/031 등, 070 인터넷 전화, 1588 대표번호)도 `ValueError`. 한국 번호만 다룬다.
- `mask_phone(e164: str) -> str` — 로그용. 앞 5자 + `****` + 끝 4자리. `"+821012345678"` → `"+8210****5678"`.

## `app.security.keys` (ADR 0006)

- `load_phone_crypto(settings: Settings, kek: tink.aead.Aead | None = None) -> PhoneCrypto`
  - `settings.kms_kek_uri`가 없으면 두 키셋을 평문 JSON 키셋으로 읽는다.
  - `settings.kms_kek_uri`가 있으면 두 키셋을 `kek`로 암호화된 키셋으로 읽는다. 키셋 복호화 AAD는 AEAD 키셋이 `b"retrospect:keyset:phone-aead"`, MAC 키셋이 `b"retrospect:keyset:phone-mac"`. `kek`가 `None`이면 `kms_kek_uri`로 Tink의 KMS 클라이언트에서 KEK를 얻는다(운영 경로, 테스트하지 않음). 테스트는 로컬 Tink AEAD를 `kek`로 넘겨 이 경로를 확인한다.
  - 키셋 JSON이 깨졌거나, 키 타입이 다르거나(AEAD 자리에 MAC 키셋 등), 암호화 키셋인데 KEK나 AAD가 맞지 않으면 `ValueError`.
  - 키셋 안의 **모든** 키(상태가 ENABLED든 DISABLED든 DESTROYED든)가 허용 형식이어야 한다. 공통: 키 재료 타입 SYMMETRIC, 출력 prefix 타입 TINK. AEAD: AES-256-GCM(키 32바이트). MAC: HMAC-SHA256, 태그 32바이트, 키 32바이트 이상. AES-128-GCM, RAW/LEGACY/CRUNCHY prefix, REMOTE 등 SYMMETRIC이 아닌 키 재료, 짧은 태그, 16바이트 HMAC 키 등은 `ValueError`.
  - 예외: DESTROYED 상태이면서 키 재료(keyData의 value)가 없는 키는 쓸 수 없으므로 형식 검사 없이 허용한다. 키 재료가 남아 있는 DESTROYED 키는 위 규칙을 따른다.
  - `kms_kek_uri`가 빈 값(없음으로 봄)인데 `kek`를 넘기면, 없는데 넘긴 경우와 같이 `ValueError`.
  - `decrypt`가 올리는 `ValueError`도 `__cause__`와 `__context__`가 `None`이다.
  - `kms_kek_uri`가 없는데 `kek`를 넘기면 설정 오류로 보고 `ValueError`.
  - `ValueError`의 메시지에 키셋 내용이 들어가지 않고, 원인 예외를 연결하지 않는다: `__cause__`와 `__context__`가 모두 `None`이다. (`raise ... from None`만으로는 `__context__`가 남으므로, 원래 예외를 처리한 `except` 블록 밖에서 새 `ValueError`를 올린다.)
- `PhoneCrypto` — 번호 암호화와 조회 해시를 맡는다. 키 바이트를 밖으로 노출하지 않는다.
  - `encrypt(e164: str, user_id: UUID) -> bytes` — 키셋의 primary 키로 AEAD 암호화. AAD는 `b"retrospect:users.phone_enc:" + user_id.bytes`. 호출마다 결과가 다르다. 결과에 번호 원문(UTF-8 바이트)이 들어 있지 않다. 결과 앞 5바이트는 Tink 출력 prefix(버전 1바이트 + 키 id 4바이트)다.
  - `decrypt(token: bytes, user_id: UUID) -> str` — 왕복 복원. 다른 `user_id`(다른 행에 복사한 암호문), 다른 키셋, 변조된 토큰이면 `ValueError`.
  - `hash(e164: str) -> str` — MAC 키셋의 primary 키로 E.164의 UTF-8 바이트에 MAC을 계산한 결과(prefix 5바이트 + 태그 32바이트)의 소문자 hex 74자. 같은 입력·키셋 → 같은 값, 다른 키셋 → 다른 값, 다른 번호 → 다른 값. 결과에 번호 원문이 들어 있지 않다.
  - `otp_tag(e164: str, code: str) -> bytes` — 인증번호 저장용 MAC. MAC 키셋의 primary 키로 `b"retrospect:otps.code_tag:" + e164(UTF-8) + b":" + code(UTF-8)`에 MAC을 계산한 결과(prefix 5바이트 + 태그 32바이트, 37바이트). 같은 입력·키셋 → 같은 값. 번호나 인증번호가 다르면 다른 값. 결과에 번호 원문과 인증번호가 들어 있지 않다. 같은 번호의 `hash(e164)`와 다르다(입력 도메인 분리).
  - `otp_tag`, `otp_matches`의 `e164`와 `code`는 UTF-8로 인코딩할 수 있는 문자열이어야 한다(짝 없는 서로게이트가 든 문자열은 전제 조건 위반이며 동작을 정하지 않는다).
  - `otp_matches(tag: bytes, e164: str, code: str) -> bool` — `tag`가 이 번호·인증번호의 `otp_tag`면 `True`. 키셋 안의 어느 키로 만든 태그든 확인한다(primary가 바뀌어도 옛 primary로 만든 태그가 `True`). 다른 키셋, 다른 번호, 다른 인증번호, 변조된 태그, 길이가 다른 바이트는 예외 없이 `False`.
- 키 교체
  - AEAD: 새 키를 키셋에 추가해 primary로 바꾸면, 새 암호화는 새 키로 하고 옛 키로 만든 토큰도 계속 복호화된다(prefix가 다르다).
  - MAC: 해시는 primary 키로만 계산한다. MAC 키를 바꿀 때는 모든 행의 `phone_enc`를 복호화해 `phone_hash`를 다시 계산하는 배치를 돌린다(ADR 0006). 인증 상태 테이블의 `phone_hash`도 같이 바꾸거나 비운다(ADR 0007).
- 전역 오류 처리(#47): 어느 엔드포인트든 처리 중 잡히지 않은 예외가 나오면 응답은 `503 {"error": "unavailable"}`이다. `500`이나 평문 본문이 나가지 않는다. 응답 본문·헤더에 예외 메시지가 없다. 그 예외는 앱 밖(ASGI 서버)으로 다시 올라가지 않는다. 그래서 서버(uvicorn 등)가 트레이스백을 따로 남기지 않는다.
- 예외 로그(#47): 예외 때문에 `503`이 되는 모든 경우(엔드포인트가 스스로 잡아 `503`으로 바꾸는 트랜잭션 실패 포함)에 `app` 로거 아래로 기록 한 줄을 남긴다. 메시지에는 예외 종류 이름만 있고, 예외 메시지·트레이스백(`exc_info`)·SQL·파라미터가 없다. 등급은 예외 종류로 나눈다.
  - DB 오류 = `sqlalchemy.exc.SQLAlchemyError` 또는 `OSError`(그 하위 `TimeoutError`, `ConnectionError` 포함)의 인스턴스 → `WARNING`. 드라이버 예외를 그대로(SQLAlchemy가 감싸지 않은 채) 받은 경우는 그 밖의 예외다.
  - 그 밖의 예외(프로그래밍 오류) → `ERROR`.
  - 예외: 문자 발송 실패(`SmsSender.send`가 올린 예외)는 종류와 상관없이 `WARNING`이다(외부 서비스 실패).
  - `clock()`이 시간대 없는(naive) 값을 돌려줘서 `503`이 되는 경우는 프로그래밍 오류로 보고 `ERROR`다(주입한 시계의 버그).
  - `GET /health/db` 실패도 이 규칙을 따른다(응답은 그대로 `503 {"database": "unavailable"}`).
  - 시작할 때의 준비 실패(DB 엔진·키셋·`SMS_SENDER`)와 예외가 아닌 이유로 내는 `503`(초대 코드 소진, 번호 없는 계정 등)은 이 규칙 밖이고 `WARNING`이다.
- `app.api.common.log_failure(what: str, exc: BaseException) -> None` (#47, 공개 이름. #46부터 정의는 `app.core.http`에 있고 이 경로는 같은 함수를 다시 내보낸다): 위 규칙대로 기록 한 줄을 남긴다. 로거 `app.api.common`, 등급은 `exc` 종류로(DB 오류 `WARNING`, 그 밖 `ERROR`), 메시지에는 `what`과 `type(exc).__name__`만 있고 예외 메시지·`exc_info`·`stack_info`가 없다. 예외를 올리지 않는다. `what`은 코드에 박힌 짧은 이름(요청 내용·개인정보를 넣지 않는다).
- `python -m app.security.keys generate` — 평문 키셋 한 쌍을 `{"phone_aead_keyset": "...", "phone_mac_keyset": "..."}` JSON으로 stdout에 출력. DB나 키셋 환경 변수가 하나도 없어도 동작한다.
- 테스트에서 키 교체 키셋은 tink가 공개한 `tink.proto` 모듈과 `tink.proto_keyset_format`으로 만들어도 된다(tink-py에 공개 키셋 편집 API가 없으므로).

## `app.sms`

- `SmsSender` (typing.Protocol): `async def send(self, to_e164: str, text: str) -> None`
- `ConsoleSender()` — 개발·테스트 전용. 인자 없이 생성. 실제로 보내지 않는다. 기본 앱은 `SMS_SENDER=console`일 때만 이것을 쓴다(#47). `sent: list[tuple[str, str]]`에 `(to_e164, text)`를 쌓는다. 로그나 stdout/stderr에 무언가 남긴다면 번호는 `mask_phone`으로만, 본문은 절대 남기지 않는다.

## `app.db`

- `app.db.base.Base` — SQLAlchemy `DeclarativeBase`.
- `app.db.session.create_engine(url: str, settings: DatabaseSettings | None = None) -> AsyncEngine`, `create_sessionmaker(engine) -> async_sessionmaker[AsyncSession]`
  - `settings`가 `None`이면 `DatabaseSettings()`의 기본값(환경 변수를 읽지 않은 값)을 쓴다.
  - 풀: 크기 `pool_size`, 추가 `max_overflow`, 대기 `pool_timeout_ms`.
  - 이 엔진이 여는 모든 연결은 세션 설정 `lock_timeout = <lock_timeout_ms>ms`, `statement_timeout = <statement_timeout_ms>ms`를 갖는다(연결에서 `SHOW lock_timeout`이 그 값, 예: `3s`, `250ms`).
  - 엔진을 만들 때 DB에 접속하지 않는다.
- `app.db.models`: `User`, `Season`, `Question`, `Answer`. id는 UUID. 시각은 timezone-aware(`timestamptz`).
  - `User`: `id`, `phone_enc: bytes | None`, `phone_hash: str | None` (UNIQUE), `kakao_id: str | None` (UNIQUE), `nickname: str | None`, `nickname_key: str | None` (UNIQUE) (`contracts/answers.md` "데이터"), `created_at`
  - `Season`: `id`, `owner_user_id` (FK User, `NULL` 허용 = 주인 없는 시즌, ON DELETE SET NULL — `contracts/accounts-delete.md`), `title` (NOT NULL), `theme`, `object_type` (기본값 `"tree"`), `reveal_at` (NOT NULL), `visibility` (`private` | `link` | `public`, 기본값 `link`, CHECK 제약), `invite_code` (NOT NULL, UNIQUE, 정규형만 CHECK, 생략하면 ORM이 채움 — `docs/architecture/contracts/seasons.md` "데이터"), `created_at`
  - `Question`: `id`, `season_id` (FK Season, ON DELETE CASCADE), `text` (NOT NULL), `position` (정수, 시즌 안에서 UNIQUE), `answer_phase` (`before_reveal` | `after_reveal`, 기본값 `before_reveal`, CHECK — `contracts/answers.md`)
  - `Answer`: `id`, `question_id` (FK Question, ON DELETE CASCADE), `author_nickname` (NOT NULL, 1–20자), `user_id` (FK User, **NOT NULL**, #70), `body` (NOT NULL, 1–2000자), `created_at`. `(question_id, user_id)`는 UNIQUE 제약 `uq_answers_question_id_user_id`(부분 인덱스가 아닌 제약, #70). 게스트 답(`guest_token`)은 #70에서 열까지 지웠다(2026-11-18 대표 결정: 답 작성은 로그인 필수).
- `id`와 `created_at`은 생략하면 자동으로 채워진다 (UUID, 현재 시각 timezone-aware). `object_type`/`visibility` 기본값은 ORM 기본값과 DB `server_default` 둘 다 둔다.
- 길이 규칙(닉네임 1–20자, 본문 1–2000자, 빈 문자열 금지)은 `CHECK (char_length(...) BETWEEN ...)` 제약으로 둔다. varchar 길이 제한(`String(20)`)으로 구현하지 않는다.
- DB 제약 위반(UNIQUE, FK, NOT NULL, CHECK)은 모두 `sqlalchemy.exc.IntegrityError`로 드러난다.

## `app.core` (#46)

코어는 기능(`app.features.*`)을 모르는 공통 부품이다. 코어는 `app.features`, `app.api`, `app.services`를 import하지 않는다. 계약이 경로를 정한 기존 모듈(`app.config`, `app.db`, `app.security`, `app.sms`, `app.invite_codes`)도 코어로 본다. 아래 이름의 동작은 옮기기 전 코드와 같고, 옮겨 온 단위 테스트가 확인한다.

### `app.core.locks`

- 네임스페이스 상수(int4): `RETR = 0x52455452`(인증: 번호), `RETS = 0x52455453`(시즌 만들기: 계정), `RETN = 0x5245544E`(닉네임), `RETA = 0x52455441`(답 쓰기: 시즌). 새 네임스페이스는 여기에만 추가한다.
- `async def advisory_xact_lock(session: AsyncSession, namespace: int, key: int) -> None`: `pg_advisory_xact_lock(namespace, key)`를 실행한다. 잠금은 트랜잭션 끝까지 간다. `server/app`에서 `pg_advisory_xact_lock`을 부르는 곳은 이 함수 하나다.
- `def hashed_lock_key(data: bytes) -> int`: `data`의 SHA-256 앞 4바이트를 big-endian signed int4로 읽은 값.

### `app.core.clock`

- `Clock = Callable[[], datetime]`
- `def require_aware(now: datetime) -> datetime`: 시간대가 있으면 그대로, 없으면(naive) `ValueError`.
- `def seconds_until(release: datetime, now: datetime) -> int`: 남은 시간을 초로 올림한 값. 최소 1.

### `app.core.limits`

- `Limited` — frozen dataclass: `retry_after: int`(초, `Retry-After` 헤더 값).

### `app.core.text`

- `def has_forbidden_chars(value: str) -> bool`: U+0000 또는 짝 없는 서로게이트가 있으면 True.
- `def clean_text(raw: object, max_len: int) -> str | None`: 문자열이고 금지 글자가 없고, 앞뒤 공백을 지운 값이 1자 이상 `max_len`자 이하면 그 값. 아니면 None.
- `def parse_uuid(raw: object) -> uuid.UUID | None`: `uuid.UUID(raw)`가 받는 문자열이면 그 UUID. 아니면 None.

### `app.core.http`

- `Deps` (Protocol): `sessionmaker: async_sessionmaker[AsyncSession]`, `clock: Clock`.
- `Unavailable` (Exception): 응답 503으로 바뀌는 실패.
- `log_failure(what, exc)`: 위 "예외 로그". 로거 이름은 `app.api.common`이다(정의가 옮겨 가도 바꾸지 않는다).
- `error(status, code, headers=None)`, `unavailable()`, `unauthorized()`(헤더 `WWW-Authenticate: Bearer`), `not_found()`, `too_many_requests(retry_after: int)`(헤더 `Retry-After`) → `JSONResponse` `{"error": <코드>}`.
- `current_time(clock: Clock, what: str) -> datetime`: `require_aware(clock())`. 실패하면 `log_failure(what, 예외)` 뒤 `Unavailable`.
- `in_transaction(deps, work, what)`: `work(session)`을 한 트랜잭션에서 실행하고 커밋한다. 어떤 실패든 `log_failure(what, 예외)` 뒤 `Unavailable`(원래 예외를 연결하지 않는다).
- `json_object(request) -> dict | None`: 본문이 JSON 객체면 그 dict, 아니면 None.
- `read_page`, `encode_cursor`: `contracts/answers.md` "페이지 나누기".
- `iso(value: datetime) -> str`: `value.astimezone(UTC).isoformat()`.

### `app.core.openapi`

문서에만 쓰는 도우미다. 응답 바이트와 검사 순서에 영향을 주지 않는다.

- `CLOSED = ConfigDict(extra="forbid")`
- `request_body(model) -> dict`: `openapi_extra`에 넣을 필수 JSON 요청 본문 문서.
- `page_params(default: int, maximum: int) -> list[dict]`: `limit`·`cursor` 쿼리 문서.
- 오류 응답 문서 `UNAUTHORIZED_DOC`(401), `NOT_FOUND_DOC`(404), `TOO_MANY_DOC`(429), `UNAVAILABLE_DOC`(503).

## 기능 폴더 (#46, ADR 0008)

- 기능 코드는 `app/features/{auth,seasons,answers,accounts}/`에 있다. 각 폴더는 `api.py`(라우터), `service.py`(규칙·쿼리·잠금), `__init__.py`(공개 이름)다. 닉네임과 계정 삭제는 `accounts`다.
- 기능 밖에서는 `app.features.<기능>`(패키지)만 import한다. 내부 모듈(`app.features.<기능>.api`, `.service`)은 같은 기능 안에서만 import한다. `import-linter`(`uv run lint-imports`)가 검사한다.
- 기능 사이 방향은 한쪽이다: `accounts` → `answers` → `seasons` → `auth`. 거꾸로 쓰는 값(로그인 없는 `GET /invites/{code}`의 `people_count`)은 `app.main`이 주입한다.
- 라우트 처리 함수 이름은 밑줄 규칙의 예외다. OpenAPI `operationId`가 이 이름에서 나오고 웹 타입(`web/src/lib/api/openapi.json`)이 그것을 쓴다. `app.main`의 라우터 등록 순서도 바꾸지 않는다.
- 기능별 공개 이름(`__init__.py`가 내보내는 것, 이 밖의 이름은 기능 밖에서 쓰지 않는다):
  - `app.features.auth`: `router`, `AuthDeps`, `logged_in`, `request_otp`, `check_code`, `Accepted`, `Issued`, `Rejected`, `OTP_TTL`, `RESEND_INTERVAL`
  - `app.features.seasons`: `seasons_router`, `invites_router`, `SeasonDeps`, `invite_season`, `find_by_invite_code`, `view_of`, `SeasonView`, `AFTER_REVEAL`
  - `app.features.answers`: `invite_answers_router`, `answers_router`, `AnswerDeps`, `AnswerView`, `people_count`, `season_lock_key`, `lock_season_key`
  - `app.features.accounts`: `nickname_router`, `delete_router`, `AccountDeps`, `nickname_key_of`(부하 테스트 `loadtest/seed.py`도 쓴다)
- `app.api`와 `app.services`에는 계약 경로를 위한 다시 내보내기만 남는다: `app.api.common`(`log_failure`, `read_page`, `encode_cursor`), `app.services.answers`(`AnswerView`). 새 코드는 이 경로를 import하지 않는다.

## `app.services.answers`

- #46부터 다시 내보내기다. 정의는 `app.features.answers`에 있다.
- `AnswerView` — dataclass: `id: UUID`, `question_id: UUID`, `author_nickname: str`, `created_at: datetime`, `body: str | None`, `is_mine: bool`
- 목록 조회 함수(`list_answers`, `count_answers`, `Viewer`)는 #69에서 지웠다. 답 목록 규칙은 `contracts/answers.md` `GET /invites/{code}/answers`가 정한다.

## 마이그레이션 0008 (#70)

- 올리기: `answers`에 `user_id IS NULL`이거나 `guest_token IS NOT NULL`인 행이 하나라도 있으면 아무것도 바꾸지 않고 실패한다(오류 메시지에 조건별 행 수만, 내용 없음). 아무 값도 지우지 않는다. 그런 행은 사람이 확인하고 정리한 뒤 다시 올린다.
- 그다음 한 트랜잭션에서: CHECK `has_author_identity`·`guest_token_not_empty`, 인덱스 `ix_answers_guest_token`, 열 `guest_token`을 지운다. `user_id`를 NOT NULL로. 부분 UNIQUE 인덱스 `uq_answers_question_id_user_id`를 같은 이름의 UNIQUE 제약 `(question_id, user_id)`로 바꾸고, 접두가 겹치는 `ix_answers_question_id`를 지운다. 시즌 인덱스 `ix_seasons_owner_user_id`를 `ix_seasons_owner_user_id_created_at_id (owner_user_id, created_at DESC, id)`로 바꾼다.
- 내리기: 위를 되돌린다. `guest_token` 열은 NULL로 다시 생긴다(올릴 때 값이 없었으므로 잃는 것 없음).
- 결과 스키마에서 `alembic check`가 비어 있다(모델과 같다).

## `app.services.accounts`

- #70에서 지웠다(게스트 병합 `claim_guest`).
