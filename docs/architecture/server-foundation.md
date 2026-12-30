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
  - `SMS_SENDER` — 선택. 기본 앱이 쓸 문자 발송기 이름(#47). 받는 값은 `console`(`ConsoleSender`, 실제로 보내지 않음, 로컬·개발 전용)과 `solapi`(`SolapiSender`, 운영, #64) 둘이다. 앞뒤의 ASCII 공백류(U+0020, 탭 U+0009, 줄바꿈 U+000A·U+000D)를 지우고 ASCII 대소문자를 구분하지 않는다(그 밖의 글자는 변환하지 않는다. 예: 전각 `ｃｏｎｓｏｌｅ`, 앞뒤 U+00A0는 모르는 값). 없거나, 비었거나, 모르는 값이면 "발송기 없음"이다.
  - `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_SENDER_NUMBER` — `SMS_SENDER`가 `solapi`일 때만 읽는다(#64). 운영에서는 Secret Manager로 넣는다. 각 값의 앞뒤 ASCII 공백류(위와 같은 네 글자)를 지운 뒤 판단한다.
    - `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`: ASCII 영문자·숫자(`A`–`Z`, `a`–`z`, `0`–`9`)만으로 된 1–128자.
    - `SOLAPI_SENDER_NUMBER`(솔라피에 사전등록한 발신번호): 앞뒤 공백류를 지운 **다음** 하이픈 `-`을 모두 지우고, 남은 값이 ASCII 숫자만으로 된 8–12자여야 한다(예: `"-\t01012345678"`은 하이픈을 지우면 탭이 남으므로 틀림). 보낼 때는 하이픈을 지운 값을 쓴다.
    - 셋 중 하나라도 없거나 규칙에 맞지 않으면 발송기 없음이다. 시작할 때 `WARNING` 한 줄을 남긴다. 줄에는 문제 있는(없거나 틀린) 변수의 **이름이 모두** 있고, 문제없는 `SOLAPI_*` 변수의 이름은 없으며, 어느 변수의 값도 없다.
  - DB 연결 풀·시간 제한(#45). 모두 선택이다. 값의 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운 뒤 판단한다. 없거나, 비었거나, 공백류뿐이면 기본값이다. 남은 값은 ASCII 숫자 `0`–`9`만으로 된 10진수여야 한다(부호 `+`·`-`, `_`, 소수점, 지수 `e`, 단위는 정수가 아니다). 정수가 아니거나 범위 밖이면 "DB 준비 안 됨"이다(아래 `app.main`). 표의 이름만 읽는다(접두어 없는 `POOL_SIZE` 등은 읽지 않는다).

    | 환경 변수 | 뜻 | 기본값 | 범위 |
    |---|---|---|---|
    | `DB_POOL_SIZE` | 인스턴스 하나가 늘 들고 있는 연결 수 | `5` | 1–50 |
    | `DB_MAX_OVERFLOW` | 풀이 찼을 때 더 여는 연결 수 | `10` | 0–50 |
    | `DB_POOL_TIMEOUT_MS` | 빈 연결을 기다리는 최대 시간(밀리초) | `5000` | 100–60000 |
    | `DB_LOCK_TIMEOUT_MS` | 한 문장이 잠금을 기다리는 최대 시간(PostgreSQL `lock_timeout`) | `3000` | 100–60000 |
    | `DB_STATEMENT_TIMEOUT_MS` | 한 문장의 최대 실행 시간(PostgreSQL `statement_timeout`) | `10000` | 100–300000 |

    기본값은 임시다. 운영 값은 로드맵 7 부하 테스트와 함께 정한다. 운영에서는 Cloud Run 최대 인스턴스 × (`DB_POOL_SIZE` + `DB_MAX_OVERFLOW`)가 Cloud SQL 최대 연결 수보다 작아야 한다.
  - `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`, `KAKAO_REDIRECT_URI` — 선택. 카카오 로그인(#30). 운영에서는 Secret Manager로 넣는다(`KAKAO_REDIRECT_URI`는 비밀이 아니어도 같은 곳에 둔다). 각 값의 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운 뒤 판단한다. 셋 다 없을 때와 일부만 맞을 때의 처리는 `contracts/auth.md` "실행 환경"(카카오 꺼짐).
    - `KAKAO_REST_API_KEY`(카카오 앱의 REST API 키), `KAKAO_CLIENT_SECRET`(같은 키의 클라이언트 시크릿): ASCII 영문자·숫자만으로 된 1–128자. 카카오 앱에서 클라이언트 시크릿을 켠다(운영 설정, 대표).
    - `KAKAO_REDIRECT_URI`: 카카오가 돌려보낼 웹 주소. 카카오 앱에 같은 값을 등록한다. `https://<호스트>[:<포트>]/<경로>` 또는 `http://localhost[:<포트>]/<경로>`, `http://127.0.0.1[:<포트>]/<경로>`. 호스트는 `a`–`z`, `0`–`9`, `-`, `.`만. 경로는 `/`로 시작하고 ASCII `0x21`–`0x7E` 중 `?`, `#`이 아닌 글자 1–200자. 쿼리·조각(`?`, `#`)은 없다. 운영 값 예: `https://retrospect.dogu.im/auth/kakao`(웹 라우트 `/auth/kakao`, #30 frontend-dev). 로그인과 계정 삭제 다시 확인이 같은 주소를 쓴다.
  - `WEB_ORIGINS` — 선택. 웹 허용 출처 목록(쉼표로 나눔, 예: `https://retrospect.dogu.im`, 로컬 `http://localhost:5173`). CORS 자격 증명 허용과 CSRF 검사에 쓴다. 형식과 틀린 값의 처리는 `contracts/auth.md` "웹 세션" "허용 출처"(#80). 코드에 출처를 박지 않는다.
  - `ORIGIN_SECRET` — 선택. Cloud Run 기본 주소 직접 접근 막기용 비밀값(운영은 Secret Manager). 규칙은 `contracts/auth.md` "기본 주소 직접 접근 막기"(#80 Worker).
  - `API_DOCS` — 선택. 정확히 `on`일 때만 `/docs`·`/redoc`·`/openapi.json`을 연다(로컬 개발). 운영에는 넣지 않는다. 규칙은 `contracts/auth.md` "API 문서 주소"(#670).
  - `K_REVISION` — 선택. Cloud Run이 넣는 리비전 이름. 로그 줄의 `server_build`·`serviceContext.version`에 쓴다(`contracts/events-and-logs.md` "실행 환경"). 없거나 형식이 다르면 `"unknown"`.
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

### 요청 본문 크기 상한 (#573)

- 상한은 **131072바이트**(128 KiB)다. 본문 바이트 수는 전송 인코딩을 푼 뒤의 바이트 수다(`chunked`의 크기 줄과 끝 줄은 세지 않는다).
- 적용 범위: 모든 HTTP 요청이다. 메서드와 경로를 가리지 않는다(`GET /health`, 사전 요청이 아닌 `OPTIONS`, 없는 경로, `POST`가 아닌 `/client-reports` 요청 포함). 예외는 둘이다.
  - `POST /client-reports`: 이 상한을 쓰지 않는다. 자기 상한(16384바이트, 언제나 `204`)을 따른다(`contracts/client-reports.md`).
  - 아래 "막는 순서"에서 상한보다 먼저 응답한 요청(기본 주소 직접 접근의 `404`, CORS 사전 요청): 본문을 보지 않는다.
- 거절 응답: `413 {"error": "body_too_large"}`. 헤더는 다른 응답과 같다(`X-Request-Id`, CORS, `Cache-Control: no-store`, `contracts/auth.md`). 요청 로그 줄이 하나 남는다(`status` 413, 다른 키는 `contracts/events-and-logs.md` 규칙 그대로). 그 밖의 헤더(`WWW-Authenticate`, 세션 쿠키 `Set-Cookie` 등)는 넣지 않는다.
- `Content-Length` 헤더가 정확히 하나이고, 그 값이 앞뒤의 공백(0x20)과 탭(0x09)을 지운 뒤 ASCII 숫자(`0`–`9`)만이고, 그 수가 131072보다 크면: 본문을 한 바이트도 읽지 않고 `413`.
- 그 밖의 경우(예: `Content-Length` 없이 `Transfer-Encoding: chunked`, `Content-Length`가 131072 이하): 서버는 엔드포인트 처리 전에 본문을 끝까지 읽는다. 엔드포인트가 본문을 쓰지 않아도(예: 인증 실패로 `401`) 같다. 131073번째 바이트가 들어오면 더 읽지 않고 `413`.
- 131072바이트 이하의 본문에는 이 상한이 응답을 바꾸지 않는다. 엔드포인트는 보낸 바이트를 그대로(같은 순서, 같은 내용) 받는다. 응답은 상한이 없을 때와 같다.
- 막는 순서(바깥 → 안쪽): 기본 주소 직접 접근 막기(`404`) → CORS 사전 요청 응답 → **본문 크기 상한** → 엔드포인트(준비 확인 `503`, 카카오 꺼짐 `503`, CSRF `403`, 인증 `401`, 횟수 제한 `429`, 본문 검사 `400` 등 모든 검사). 그래서 상한을 넘은 본문은 세션이 없거나 틀려도, CSRF가 틀려도, DB·키셋이 준비되지 않아도 `413`이다. 이때 DB 접근, 세션 조회, 행동 이벤트 기록이 일어나지 않는다.
- 근거(가장 큰 정상 본문): `POST /seasons`(공개 전 질문 30개 + 공개일 질문 3개, 질문마다 200자, 이름 40자, 주제 40자, `contracts/seasons.md`). 글자는 코드 포인트로 센다. JSON 문자열 안에서 코드 포인트 하나는 최대 12바이트다(BMP 밖 글자를 `\uXXXX\uXXXX`로 이스케이프할 때). 질문 33 × 200 × 12 = 79200바이트, 이름·주제 960바이트, 키·따옴표·질문 객체 틀 약 2000바이트로 합계 약 82200바이트다. 브라우저 `JSON.stringify`는 제어 문자만 이스케이프하므로(글자당 최대 6바이트) 약 42000바이트다. 답 본문 최대(`contracts/answers.md` 2000자)는 2000 × 12 + 틀 약 100 = 약 24100바이트다. 상한 131072는 가장 큰 정상 본문의 약 1.6배다.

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
  - `kakao_hash(kakao_user_id: int) -> str` (#30, ADR 0011) — 카카오 회원번호 조회 해시. MAC 키셋의 primary 키로 `b"retrospect:users.kakao_hash:" + str(kakao_user_id)`(10진수, 앞 0 없음, ASCII)에 MAC을 계산한 결과(prefix 5바이트 + 태그 32바이트)의 소문자 hex 74자. 같은 입력·키셋 → 같은 값, 다른 키셋 → 다른 값, 다른 회원번호 → 다른 값. 결과에 회원번호의 10진수 표기가 들어 있지 않다. 같은 숫자의 번호 해시와 입력 도메인이 다르다. `kakao_user_id`가 1 미만이거나 2^63−1을 넘거나 `int`가 아니면(bool 포함) `ValueError`.
  - `otp_matches(tag: bytes, e164: str, code: str) -> bool` — `tag`가 이 번호·인증번호의 `otp_tag`면 `True`. 키셋 안의 어느 키로 만든 태그든 확인한다(primary가 바뀌어도 옛 primary로 만든 태그가 `True`). 다른 키셋, 다른 번호, 다른 인증번호, 변조된 태그, 길이가 다른 바이트는 예외 없이 `False`.
- 키 교체
  - AEAD: 새 키를 키셋에 추가해 primary로 바꾸면, 새 암호화는 새 키로 하고 옛 키로 만든 토큰도 계속 복호화된다(prefix가 다르다).
  - MAC: 해시는 primary 키로만 계산한다. MAC 키를 바꿀 때는 모든 행의 `phone_enc`를 복호화해 `phone_hash`를 다시 계산하는 배치를 돌린다(ADR 0006). 인증 상태 테이블의 `phone_hash`도 같이 바꾸거나 비운다(ADR 0007). `kakao_hash`는 원문이 없어 배치로 다시 계산할 수 없다. 교체 절차는 ADR 0011(교체 전에 구현한다, 예정).
- 전역 오류 처리(#47): 어느 엔드포인트든 처리 중 잡히지 않은 예외가 나오면 응답은 `503 {"error": "unavailable"}`이다. `500`이나 평문 본문이 나가지 않는다. 응답 본문·헤더에 예외 메시지가 없다. 그 예외는 앱 밖(ASGI 서버)으로 다시 올라가지 않는다. 그래서 서버(uvicorn 등)가 트레이스백을 따로 남기지 않는다.
- 예외 로그(#47, #80): 예외 때문에 `503`이 되는 모든 경우(엔드포인트가 스스로 잡아 `503`으로 바꾸는 트랜잭션 실패 포함)에 `app` 로거 아래로 기록 한 줄을 남긴다. 요청 로그 줄(`app.requests`, `5xx`면 `WARNING`, `contracts/events-and-logs.md`)은 이 한 줄에 세지 않는다(명확화 12-06). 레코드 메시지에는 예외 종류 이름만 있고, 예외 메시지·`exc_info`·`stack_info`·SQL·파라미터가 없다. 등급은 예외 종류로 나눈다. 표준 출력 줄(`contracts/events-and-logs.md` "서버 오류 로그", `log_kind: "server_error"`)에는 메시지 줄을 뺀 스택(프레임과 예외 종류 이름)이 `stack` 키로 들어간다. 예외 메시지·노트·연결된 예외는 줄에도 없다(2026-12-06 대표 승인).
  - DB 오류 = `sqlalchemy.exc.SQLAlchemyError` 또는 `OSError`(그 하위 `TimeoutError`, `ConnectionError` 포함)의 인스턴스 → `WARNING`. 드라이버 예외를 그대로(SQLAlchemy가 감싸지 않은 채) 받은 경우는 그 밖의 예외다.
  - 그 밖의 예외(프로그래밍 오류) → `ERROR`.
  - 예외: 문자 발송 실패(`SmsSender.send`가 올린 예외)는 종류와 상관없이 `WARNING`이다(외부 서비스 실패).
  - `clock()`이 시간대 없는(naive) 값을 돌려줘서 `503`이 되는 경우는 프로그래밍 오류로 보고 `ERROR`다(주입한 시계의 버그).
  - `GET /health/db` 실패도 이 규칙을 따른다(응답은 그대로 `503 {"database": "unavailable"}`).
  - 시작할 때의 준비 실패(DB 엔진·키셋·`SMS_SENDER`)와 예외가 아닌 이유로 내는 `503`(초대 코드 소진, 번호 없는 계정 등)은 이 규칙 밖이고 `WARNING`이다.
- `app.api.common.log_failure(what: str, exc: BaseException) -> None` (#47, 공개 이름. #46부터 정의는 `app.core.http`에 있고 이 경로는 같은 함수를 다시 내보낸다): 위 규칙대로 기록 한 줄을 남긴다. 로거 `app.api.common`, 등급은 `exc` 종류로(DB 오류 `WARNING`, 그 밖 `ERROR`), 레코드 메시지에는 `what`과 `type(exc).__name__`만 있고 예외 메시지·`exc_info`·`stack_info`가 없다. `app.logs.format_record`로 만든 줄은 `contracts/events-and-logs.md` "서버 오류 로그" 형식이다(`failure`, `exception`, `stack`, 요청 처리 중이면 `request_id`, `ERROR`면 Error Reporting 키). 예외를 올리지 않는다. `what`은 코드에 박힌 짧은 이름(요청 내용·개인정보를 넣지 않는다).
- `python -m app.security.keys generate` — 평문 키셋 한 쌍을 `{"phone_aead_keyset": "...", "phone_mac_keyset": "..."}` JSON으로 stdout에 출력. DB나 키셋 환경 변수가 하나도 없어도 동작한다.
- 테스트에서 키 교체 키셋은 tink가 공개한 `tink.proto` 모듈과 `tink.proto_keyset_format`으로 만들어도 된다(tink-py에 공개 키셋 편집 API가 없으므로).

## `app.sms`

- `SmsSender` (typing.Protocol): `async def send(self, to_e164: str, text: str) -> None`
- `ConsoleSender()` — 개발·테스트 전용. 인자 없이 생성. 실제로 보내지 않는다. 기본 앱은 `SMS_SENDER=console`일 때만 이것을 쓴다(#47). `sent: list[tuple[str, str]]`에 `(to_e164, text)`를 쌓는다.
  - 기록(#618): `send`는 `app.sms` 로거에 줄을 남길 수 있다. 그 줄과 stdout/stderr에는 번호의 어떤 부분도 없다: E.164, 국내 형식, `mask_phone` 결과, 끝 4자리를 포함해 `to_e164`의 숫자 4자 이상 연속 부분이 없다. 본문(`text`)과 그 안의 인증번호도 없다. `SMS_SENDER=console`이 운영에 잘못 설정되어도 같은 규칙이다(설정 검사로 막지 않는다. 기록 규칙 하나로 막는다).
  - 로컬에서 인증번호를 눈으로 받는 방법은 바뀌지 않는다: `ConsoleSender`는 원래 인증번호를 기록하지 않았다. `server/README.md`처럼 `create_app(sms_sender=...)`에 직접 만든 발송기를 넘기거나 `sent`를 읽는다.
- `SmsSendError(Exception)` (#64) — 발송 실패. 속성 `reason: str`은 아래 표의 값 중 하나이고 `str(err) == err.reason`이다. `__cause__`와 `__context__`는 `None`이다(HTTP 라이브러리 예외를 연결하지 않는다).

  | `reason` | 언제 |
  |---|---|
  | `invalid_recipient` | `to_e164`가 `+82` 뒤에 ASCII 숫자 9–10자가 아님. HTTP 요청을 보내지 않는다 |
  | `connect` | 두 번 모두 연결을 맺지 못함(아래 재시도) |
  | `timeout` | 연결은 맺었지만 시간 제한 안에 응답을 다 받지 못함 |
  | `http_status` | 응답 상태가 200이 아님 |
  | `bad_response` | 상태 200인데 본문이 JSON 객체가 아님 |
  | `rejected` | 상태 200, JSON 객체인데 `failedMessageList`가 비어 있지 않은 배열이거나 배열·`null`이 아닌 값 |
  | `transport` | 그 밖에 `transport`나 HTTP 라이브러리가 올린 모든 예외(`httpx.PoolTimeout`, `httpx.ProxyError`, 응답 없이 끊김, httpx 예외가 아닌 예외 포함). 다시 시도하지 않는다 |

- `SolapiSender(api_key: str, api_secret: str, sender_number: str, *, base_url: str = "https://api.solapi.com", timeout_seconds: float = 5.0, transport: httpx.AsyncBaseTransport | None = None)` (#64, ADR 0005) — 운영 발송기. `SmsSender`를 만족한다.
  - 생성자는 세 값을 위 환경 변수와 같은 규칙(앞뒤 공백류 지움, 글자·길이, 발신번호 하이픈 지움)으로 검사하고, 어긋나면 `ValueError`. 메시지에 값이 없다. 생성할 때 네트워크에 접속하지 않는다.
  - `base_url`과 `transport`는 테스트용이다(가짜 솔라피 서버, `httpx.MockTransport`). 기본 앱은 둘 다 기본값으로 만든다. `transport`를 주면 모든 요청이 그것을 지난다.
  - `send(to_e164, text)`는 한 번 시도마다 HTTP 요청을 정확히 하나 보낸다: `POST {base_url}/messages/v4/send-many/detail`(`base_url` 끝의 `/`는 모두 지운 뒤 붙인다. `base_url`의 경로 접두어는 그대로 둔다), 헤더 `Content-Type`의 미디어 타입 `application/json`(`charset` 매개변수는 있어도 된다), 본문 JSON `{"messages": [{"to": <국내 번호>, "from": <발신번호>, "text": <text>, "type": "SMS"}]}`. 그 밖의 키는 넣지 않는다. 국내 번호는 `to_e164`의 `+82`를 `0`으로 바꾼 숫자열이다(`"+821012345678"` → `"01012345678"`). `text`는 바꾸지 않고 그대로 보낸다.
  - 인증 헤더(솔라피 API Key 인증): `Authorization: HMAC-SHA256 apiKey=<api_key>, date=<date>, salt=<salt>, signature=<signature>`. `date`는 보내는 순간의 UTC 시각을 초 단위로 쓴 `YYYY-MM-DDTHH:MM:SSZ`. `salt`는 시도마다 새로 뽑은 무작위 32자 소문자 hex. `signature`는 `api_secret`(UTF-8)을 키로 `date + salt`(UTF-8)에 HMAC-SHA256을 계산한 소문자 hex 64자. 시크릿 자체는 요청 어디에도(헤더, 본문, URL) 들어가지 않는다.
  - 성공: 응답 상태 200이고, 본문이 JSON 객체이고, `failedMessageList`가 없거나 `null`이거나 빈 배열이면 `None`을 돌려준다. 나머지는 모두 `SmsSendError`(위 표).
  - 시간 제한: 한 번의 시도(연결, 보내기, 응답 받기 전부)는 `timeout_seconds`(기본 5초) 안에 끝난다. 넘으면 그 시도는 실패다.
  - 재시도(2026-12-06 대표 결정): 첫 시도가 **연결을 맺지 못해서** 실패했을 때만 한 번 더 시도한다. "연결을 맺지 못함"은 그 시도에서 `httpx.ConnectError` 또는 `httpx.ConnectTimeout`이 올라온 경우다(연결 거부, 이름 풀이 실패 포함). 시도 전체 시간 제한(`timeout_seconds`)이 끝나서 끊긴 시도는 어느 단계에서 끊겼든 `timeout`이고 다시 시도하지 않는다. 두 번째 시도는 새 `date`·`salt`·`signature`를 쓴다. 시도는 최대 두 번이다. 응답을 받았거나(상태와 무관), 연결 뒤 시간 초과, 그 밖의 오류는 다시 시도하지 않는다. 그래서 솔라피에 닿았을 수 있는 요청은 다시 보내지 않는다(같은 문자가 두 번 가지 않게).
  - 기록: 실패하면 `app.sms` 로거에 `WARNING` 한 줄을 남긴다. 줄에는 `reason`, 상태 코드(`http_status`일 때), 솔라피 오류 이름만 있다. 오류 이름은 `http_status`이면 응답 본문 JSON 객체의 `errorCode`, `rejected`이면 `failedMessageList[0].statusCode`이고, 그 값이 문자열이며 ASCII 영문자·숫자·`_`만의 1–64자일 때만 남긴다(숫자 값, 그 밖의 값, 다른 reason이면 남기지 않는다). 성공하면 남기지 않거나, 남긴다면 번호의 어떤 부분도(`mask_phone` 결과, 끝 4자리 포함) 쓰지 않는다(#618).
  - 어느 경우에도 로그, 예외(메시지·`repr`·`args`·속성), stdout/stderr에 다음이 없다: 번호(E.164와 국내 형식 모두, 마스킹한 것과 끝 4자리도 포함, #618), `text`와 그 안의 인증번호, `api_secret`, `api_key`, `signature`, 응답 본문(위 오류 이름 제외). `repr(SolapiSender)`에도 `api_secret`, `api_key`가 없다.
  - 문자 본문은 호출하는 쪽이 정한다(`contracts/auth.md`, `contracts/accounts-delete.md`). 2026-12-06 대표 결정: 지금 문구를 그대로 쓴다. 둘 다 단문(SMS) 90바이트 안이다. `type`을 `SMS`로 고정하므로 더 긴 본문은 장문으로 바뀌지 않고 솔라피가 거절한다(`rejected`).

## `app.kakao` (#30)

카카오 로그인 HTTP 호출을 맡는 기반 모듈이다(`app.sms`와 같은 층, 기능을 import하지 않는다). 엔드포인트 규칙은 `contracts/auth.md` "카카오 로그인", `contracts/accounts-delete.md` `POST /me/delete/kakao`.

- `KakaoLogin` — frozen dataclass: `user_id: int`(카카오 회원번호), `access_token: str`. `repr`과 `str`에 `user_id`, `access_token`이 나오지 않는다.
- `KakaoClient` (typing.Protocol):
  - `def authorize_url(self, state: str) -> str`
  - `async def login(self, code: str) -> KakaoLogin` — 인가 코드로 토큰을 받고 회원번호를 얻는다.
  - `async def unlink(self, access_token: str) -> None` — 연결 끊기.
- `KakaoCodeRejected(Exception)` — 카카오가 인가 코드를 받지 않았다(만료, 이미 씀, 없음, `redirect_uri` 불일치). 인자 없음. `__cause__`, `__context__`는 `None`이다.
- `KakaoError(Exception)` — 그 밖의 실패. 속성 `reason: str`이고 `str(err) == err.reason`이다. `__cause__`, `__context__`는 `None`이다. `reason`은 `SmsSendError`와 같은 이름을 쓴다: `connect`, `timeout`, `http_status`, `bad_response`, `transport`.
- `KakaoApi(rest_api_key: str, client_secret: str, redirect_uri: str, *, auth_base_url: str = "https://kauth.kakao.com", api_base_url: str = "https://kapi.kakao.com", timeout_seconds: float = 5.0, transport: httpx.AsyncBaseTransport | None = None)` — 운영 구현. `KakaoClient`를 만족한다.
  - 생성자는 세 값을 아래 "실행 환경" `KAKAO_*` 규칙으로 검사하고 어긋나면 `ValueError`다. 메시지에 값이 없다. 생성할 때 네트워크에 접속하지 않는다. `repr`에 `rest_api_key`, `client_secret`이 없다.
  - `auth_base_url`, `api_base_url`, `transport`는 테스트용이다. 기본 앱은 기본값으로 만든다. 두 base URL은 끝의 `/`를 모두 지운 뒤 경로를 붙인다.
  - `authorize_url(state)`: `{auth_base_url}/oauth/authorize?response_type=code&client_id=<rest_api_key>&redirect_uri=<redirect_uri>&state=<state>`. 쿼리 순서는 이대로이고, 값은 `urllib.parse.urlencode` 규칙으로 인코딩한다. 다른 쿼리(`prompt`, `scope` 등)는 없다. 네트워크에 접속하지 않는다.
  - `login(code)`: HTTP 요청을 이 순서로 보낸다.
    1. `POST {auth_base_url}/oauth/token`, 헤더 `Content-Type: application/x-www-form-urlencoded;charset=utf-8`, 본문 `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code`, `client_secret`. 그 밖의 키는 없다.
       - 상태 `200`이고 본문이 JSON 객체이고 `access_token`이 비어 있지 않은 문자열이면 2로 간다. 응답의 다른 값(`refresh_token`, `id_token` 등)은 읽지 않고 버린다.
       - 상태가 `200`이 아니고 본문이 JSON 객체이고 `error`가 `"invalid_grant"`이면 `KakaoCodeRejected`(가정: 카카오 오류 JSON의 키 이름, `contracts/auth.md` "근거").
       - 상태가 `200`이 아니면 그 밖은 `KakaoError("http_status")`. 상태 `200`인데 모양이 다르면 `KakaoError("bad_response")`.
    2. `GET {api_base_url}/v2/user/me`, 헤더 `Authorization: Bearer <access_token>`. 쿼리(`property_keys` 등)는 없다.
       - 상태 `200`이고 본문이 JSON 객체이고 `id`가 정수(bool 아님)이고 1 이상 2^63−1 이하이면 `KakaoLogin(id, access_token)`을 돌려준다. 다른 키는 읽지 않는다.
       - 상태가 `200`이 아니면 `KakaoError("http_status")`, 모양이 다르면 `KakaoError("bad_response")`.
  - `unlink(access_token)`: `POST {api_base_url}/v1/user/unlink`, 헤더 `Authorization: Bearer <access_token>`, `Content-Type: application/x-www-form-urlencoded;charset=utf-8`, 본문 없음. 상태 `200`이면 `None`. 그 밖은 `KakaoError("http_status")`. 어드민 키 방식은 쓰지 않는다(어드민 키를 서버에 두지 않는다, ADR 0011).
  - 명확화(#30 모호점 2, 12-09 PM): 연결을 맺은 뒤의 `httpx.ReadTimeout`·`httpx.WriteTimeout`은 `timeout`이다(다시 시도하지 않음). `httpx.PoolTimeout`은 `SolapiSender`처럼 `transport`다.
  - 시간 제한과 재시도는 `SolapiSender`와 같다: 요청 하나의 시도는 `timeout_seconds` 안에 끝난다(넘으면 `timeout`). 첫 시도가 연결을 맺지 못했을 때(`httpx.ConnectError`, `httpx.ConnectTimeout`)만 한 번 더 시도하고, 두 번 모두 못 맺으면 `connect`. 그 밖의 `transport`·httpx 예외는 `transport`이고 다시 시도하지 않는다. 그래서 카카오에 닿았을 수 있는 인가 코드는 다시 보내지 않는다.
  - 기록: 실패하면 `app.kakao` 로거에 `WARNING` 한 줄을 남긴다. 줄에는 어느 호출인지(`token`, `user_me`, `unlink`), `reason`, 상태 코드(`http_status`일 때), 카카오 오류 이름만 있다. 오류 이름은 응답 JSON 객체의 `error` 값이 ASCII 영문자·숫자·`_`만의 1–64자일 때만 남긴다. `KakaoCodeRejected`도 같은 줄을 남긴다(`invalid_grant`).
  - 어느 경우에도 로그, 예외(메시지·`repr`·`args`·속성), stdout/stderr에 다음이 없다: 인가 코드, state, 토큰(액세스·리프레시·ID), 회원번호, `rest_api_key`, `client_secret`, 응답 본문(위 오류 이름 제외). 프록시 환경 변수는 무시한다(`SolapiSender`와 같다).

## `app.db`

- `app.db.base.Base` — SQLAlchemy `DeclarativeBase`.
- `app.db.session.create_engine(url: str, settings: DatabaseSettings | None = None) -> AsyncEngine`, `create_sessionmaker(engine) -> async_sessionmaker[AsyncSession]`
  - `settings`가 `None`이면 `DatabaseSettings()`의 기본값(환경 변수를 읽지 않은 값)을 쓴다.
  - 풀: 크기 `pool_size`, 추가 `max_overflow`, 대기 `pool_timeout_ms`.
  - 이 엔진이 여는 모든 연결은 세션 설정 `lock_timeout = <lock_timeout_ms>ms`, `statement_timeout = <statement_timeout_ms>ms`를 갖는다(연결에서 `SHOW lock_timeout`이 그 값, 예: `3s`, `250ms`).
  - 엔진을 만들 때 DB에 접속하지 않는다.
- `app.db.models`: `User`, `Season`, `Question`, `Answer`, `IconCandidateRequest`(#76 2a: `id`, `user_id` FK User ON DELETE CASCADE, `requested_at`). id는 UUID. 시각은 timezone-aware(`timestamptz`). `Season.roster_fixed_at`(#173, 얼굴 장식 명단을 고정한 시각)과 `ornament_rosters` 표는 `contracts/reveal-job.md`.
  - `User`: `id`, `phone_enc: bytes | None`, `phone_hash: str | None` (UNIQUE), `kakao_hash: str | None` (UNIQUE `uq_users_kakao_hash`, #30에서 `kakao_id`의 이름을 바꿈, 값은 `PhoneCrypto.kakao_hash`, CHECK `ck_users_one_login_method`: `phone_hash`와 둘 다 있지 않다 — `contracts/auth.md` "카카오 로그인" "데이터"), `nickname: str | None`, `nickname_key: str | None` (UNIQUE) (`contracts/answers.md` "데이터"), `created_at`, 사람 아이콘 9개 `icon_skin` … `icon_scarf_color: int | None`과 `icon_key: str | None`(DB 생성 열, UNIQUE, 앱은 쓰지 않음)(#76 2a, `contracts/answers.md` "데이터")
  - `Season`: `id`, `owner_user_id` (FK User, `NULL` 허용 = 주인 없는 시즌, ON DELETE SET NULL — `contracts/accounts-delete.md`), `title` (NOT NULL), `theme`, `object_type` (기본값 `"tree"`), `reveal_at` (NOT NULL), `visibility` (`private` | `link` | `public`, 기본값 `link`, CHECK 제약), `invite_code` (NOT NULL, UNIQUE, 정규형만 CHECK, 생략하면 ORM이 채움 — `docs/architecture/contracts/seasons.md` "데이터"), `created_at`, `question_set` (#172, NOT NULL, 네 값 CHECK, 기본값 `custom` — 같은 "데이터"), `deleted_at` (시간대 있는 시각, NULL 허용 = 지운 시즌이 아님, #176 — seasons 계약 "지운 시즌"), `closed_at` (시간대 있는 시각, NULL 허용 = 열린 시즌, #280 — seasons 계약 "시즌 관리")
  - `Question`: `id`, `season_id` (FK Season, ON DELETE CASCADE), `text` (NOT NULL), `position` (정수, 시즌 안에서 UNIQUE), `answer_phase` (`before_reveal` | `after_reveal`, 기본값 `before_reveal`, CHECK — `contracts/answers.md`), `state` (`visible` | `archived` | `deleted`, NOT NULL, 기본값 `visible`, CHECK, #280), `position`은 CHECK 1–200
  - `Answer`: `id`, `question_id` (FK Question, ON DELETE RESTRICT — #176 `contracts/answers.md` "데이터". 답이 있는 질문·시즌 행은 지울 수 없다), `author_nickname` (NOT NULL, 1–20자), `user_id` (FK User, **NOT NULL**, #70), `body` (NOT NULL, 1–2000자), `created_at`, `is_private: bool`(NOT NULL, ORM 기본값과 DB `server_default` 모두 `false`, 나만 보는 답, #76 3덩어리 `contracts/answers.md` "데이터"). `(question_id, user_id)`는 UNIQUE 제약 `uq_answers_question_id_user_id`(부분 인덱스가 아닌 제약, #70). 게스트 답(`guest_token`)은 #70에서 열까지 지웠다(2026-11-18 대표 결정: 답 작성은 로그인 필수).
  - `RevealSeen`(#76 3덩어리, 표 `reveal_seen`, 연출 본 기록): `season_id`(FK Season, ON DELETE CASCADE), `user_id`(FK User, ON DELETE CASCADE, 인덱스), `seen_at`(NOT NULL). 기본 키 `(season_id, user_id)`(`contracts/answers.md` "데이터").
- `id`와 `created_at`은 생략하면 자동으로 채워진다 (UUID, 현재 시각 timezone-aware). `object_type`/`visibility` 기본값은 ORM 기본값과 DB `server_default` 둘 다 둔다.
- 길이 규칙(닉네임 1–20자, 본문 1–2000자, 빈 문자열 금지)은 `CHECK (char_length(...) BETWEEN ...)` 제약으로 둔다. varchar 길이 제한(`String(20)`)으로 구현하지 않는다.
- DB 제약 위반(UNIQUE, FK, NOT NULL, CHECK)은 모두 `sqlalchemy.exc.IntegrityError`로 드러난다.

## `app.core` (#46)

코어는 기능(`app.features.*`)을 모르는 공통 부품이다. 코어는 `app.features`, `app.api`, `app.services`를 import하지 않는다. 계약이 경로를 정한 기존 모듈(`app.config`, `app.db`, `app.security`, `app.sms`, `app.invite_codes`)도 코어로 본다. 아래 이름의 동작은 옮기기 전 코드와 같고, 옮겨 온 단위 테스트가 확인한다.

### `app.core.locks`

- 네임스페이스 상수(int4): `RETR = 0x52455452`(인증: 번호), `RETS = 0x52455453`(시즌 만들기: 계정), `RETN = 0x5245544E`(닉네임), `RETA = 0x52455441`(답 쓰기: 시즌), `RETI = 0x52455449`(처음 짓기·얼굴 바꾸기: 얻는 아이콘 비교 키 번호, #76 2a, #487). 새 네임스페이스는 여기에만 추가한다.
- `async def advisory_xact_lock(session: AsyncSession, namespace: int, key: int) -> None`: `pg_advisory_xact_lock(namespace, key)`를 실행한다. 잠금은 트랜잭션 끝까지 간다. `server/app`에서 `pg_advisory_xact_lock`을 부르는 곳은 이 함수와 아래 `advisory_xact_locks`뿐이다(둘 다 이 모듈).
- `async def advisory_xact_locks(session: AsyncSession, *locks: tuple[int, int]) -> None`: `(namespace, key)` 잠금 여럿을 SELECT 한 문장의 대상 목록에 두고 잡는다. PostgreSQL이 대상 목록을 왼쪽부터 평가하므로 `locks` 순서대로 잡힌다(#76 2a 처음 짓기의 RETN → RETI).
- `def hashed_lock_key(data: bytes) -> int`: `data`의 SHA-256 앞 4바이트를 big-endian signed int4로 읽은 값.

### `app.core.nickname` (#501)

- 닉네임 글자 규칙의 순수 함수(DB·세션·시계 없음, 예외를 올리지 않음). 정의는 `contracts/azits.md` "공개 이름". 옮기기 전(`app.features.accounts.service`)과 동작이 같다.
- `def clean_nickname(value: str) -> str`: NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 지움 → 연속 U+0020 하나로.
- `def nickname_key_of(nickname: str) -> str`: 비교 키. `app.features.accounts.nickname_key_of`는 같은 객체를 다시 내보낸다.
- `def nickname_lookup_key(raw: str) -> str | None`: `clean_nickname(raw)`가 길이 1–20, 금지 글자 없음, 보이는 글자 하나 이상, 빈 키 아님을 만족하면 그 비교 키, 아니면 None. 막는 이름은 보지 않는다.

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
- `request_body(model, **refs: str) -> dict`: `openapi_extra`에 넣을 필수 JSON 요청 본문 문서. `refs`(속성 → 스키마 이름)의 속성은 `{"allOf": [{"$ref": "#/components/schemas/<이름>"}]}`로 바꾼다(#76 2a `ProfileRequest.icon` → `Icon`).
- `page_params(default: int, maximum: int) -> list[dict]`: `limit`·`cursor` 쿼리 문서.
- 오류 응답 문서 `UNAUTHORIZED_DOC`(401), `NOT_FOUND_DOC`(404), `TOO_MANY_DOC`(429), `UNAVAILABLE_DOC`(503).

## 기능 폴더 (#46, ADR 0008)

- 기능 코드는 `app/features/{auth,seasons,answers,comments,accounts,azits,notices}/`에 있다. 각 폴더는 `api.py`(라우터), `service.py`(규칙·쿼리·잠금), `__init__.py`(공개 이름)다. auth에는 내부 모듈 `web_session.py`(웹 세션 쿠키·인증 출처·CSRF, #80)가 더 있다. answers에는 판정 규칙 모듈 `rules.py`(순수 함수 6개, `contracts/answers.md` "판정 규칙", #76 3덩어리)가 더 있다. 같은 기능 안에서만 import한다. 예외는 `answers.rules` 하나로, 한마디(comments, #481)도 공개·볼 수 있는 계정 판정을 부른다(인수 테스트는 계약 경로 `app.features.answers.rules`로 직접 부른다). comments에는 판정 규칙 모듈 `rules.py`(순수 함수 2개, `contracts/comments.md` "판정")가 있다. 닉네임, 사람 아이콘의 처음 짓기·후보(`/me/profile`, `/me/icon-candidates`), 계정 삭제는 `accounts`다. 아이콘 모양 `Icon`과 문서 모델 `IconDoc`은 답·참여자에 실리므로 `answers`에 두고 `accounts`가 가져다 쓴다(방향 accounts → answers).
- 기능 밖에서는 `app.features.<기능>`(패키지)만 import한다. 내부 모듈(`app.features.<기능>.api`, `.service`)은 같은 기능 안에서만 import한다. `import-linter`(`uv run lint-imports`)가 검사한다.
- 기능 사이 방향은 한쪽이다: `azits` → `accounts` → `notices` → `comments` → `answers` → `seasons` → `auth`. 거꾸로 쓰는 값(로그인 없는 `GET /invites/{code}`의 `people_count`)은 `app.main`이 주입한다.
- 라우트 처리 함수 이름은 밑줄 규칙의 예외다. OpenAPI `operationId`가 이 이름에서 나오고 웹 타입(`web/src/lib/api/openapi.json`)이 그것을 쓴다. `app.main`의 라우터 등록 순서도 바꾸지 않는다.
- 기능별 공개 이름(`__init__.py`가 내보내는 것, 이 밖의 이름은 기능 밖에서 쓰지 않는다):
  - `app.features.auth`: `router`, `AuthDeps`, `logged_in`, `request_otp`, `check_code`, `Accepted`, `Issued`, `Rejected`, `OTP_TTL`, `RESEND_INTERVAL`, `clear_session_cookie`(웹 세션 쿠키 지우기, contracts/auth.md "웹 세션", #80). #30에서 더함(12-09 PM 확정, 설계 메모 3a): `kakao_state_ok(request, state, purpose) -> bool`(state 쿠키 규칙), `clear_kakao_state_cookie(response) -> None`(state 쿠키 지우기), `KAKAO_PURPOSE_ACCOUNT_DELETE`(`"account_delete"`), `AuthDeps.kakao: KakaoClient | None`(필드 추가, 카카오 꺼짐이면 `None`). accounts의 `POST /me/delete/kakao`가 쓴다. 같은 작업에서 더함(12-09 PM 확정): `logged_in`의 키워드 인자 `csrf`(기본은 지금 동작: 쿠키 출처만 CSRF 검사. `"always"`면 Bearer여도 401 판정보다 먼저 검사)와 `account_lock`(기본은 지금 동작. `"none"`이면 계정 행을 잠그지 않는다), `call_kakao_login(kakao, code) -> KakaoLogin | JSONResponse`(실패면 보낼 응답을 돌려준다: 인가 코드 형식 검사와 `KakaoCodeRejected` → `400 invalid_code`, 그 밖 → `503` + WARNING 한 줄, `contracts/auth.md` "카카오 호출 실패의 응답"을 한 벌로), `LoggedIn`·`CurrentUser`의 `login_method: Literal["phone", "kakao"]`, `LoggedIn.phone: str | None`. 이 이름들은 기능 사이 내부 이음새이고 동작은 HTTP 인수 테스트가 본다(새 인수 테스트 없음)
  - `app.features.seasons`: `seasons_router`, `invites_router`, `SeasonDeps`, `invite_season`, `find_by_invite_code`, `find_invite_with_owner_nickname`(#99, `contracts/answers.md` "공개 이름". 둘 다 #172에서 `viewer_id` 키워드 인자), `view_of`(`view_of(session, season, now)`: `InviteSeason`을 만든다. `now`로 공개 전 공개일 질문 문장을 가린다, #137), `SeasonView`(#172 `question_set`), `AFTER_REVEAL`, `is_revealed`(#172, 정의는 `app.features.seasons.rules`. answers가 공개 판단에 쓴다). 모듈 `app.features.seasons.rules`(#172, 순수 함수 `is_revealed`, `reveal_at_change_ok`, `contribute_closes_at`, `past_season_at`(#330 `interval` 인자), #280: `is_past_season`(#330 `interval` 인자), `question_text_key`)는 기능 안에서만 import한다(다른 기능은 패키지가 내보낸 `is_revealed`). 기능 안 진입점 `service.change_reveal_at`, `service.change_visibility`, `service.change_past_season_at`(#330), `service.Refused`(contracts/seasons.md "공개 이름 (#172)"), #280: `service.rename_season`, `service.add_question`, `service.change_question`, `service.delete_question`, `service.close_season`, `service.reopen_season`, `service.delete_season`(같은 기능의 `api.py`만 쓴다)
  - `app.features.answers`: `invite_answers_router`, `answers_router`, `AnswerDeps`, `AnswerView`, `Icon`(사람 아이콘 9개 값, frozen dataclass), `IconDoc`(OpenAPI 문서 모델 `Icon`, 응답에 영향 없음), `people_count(session, season, *, now)`(#176에서 `now` 추가), `can_view_season_clause`(#501: 볼 수 있는 계정의 SQL 조건), `season_lock_key`, `lock_season_key`
  - `app.features.accounts`: `nickname_router`(`/me/nickname`, `/me/profile`, `/me/icon-candidates`, `/me/nickname-suggestions`), `delete_router`, `AccountDeps`(#30: 필드 `kakao: KakaoClient | None`를 `sms_sender`와 같은 모양으로 더함, 12-09 PM 확정), `nickname_key_of`(정의는 `app.core.nickname`, 같은 객체를 다시 내보낸다. 부하 테스트 `loadtest/seed.py`도 쓴다), `suggestion_words`(#76 2b: `create_app`이 시작할 때 불러 막는 이름 목록 `app/nickname_words.toml`을 미리 읽는다. 틀리면 예외로 끝나 앱이 시작하지 않는다)
  - `app.features.azits`(#501, 계약 `contracts/azits.md`): `azits_router`(`GET /me/azit`, `GET /azits/{nickname}`, `PUT /me/azit/bubbles` #552), `list_keepsakes(session, user_id, *, now, include_upcoming)`. 요청 상태는 answers의 `AnswerDeps`를 쓴다(새 의존 객체 없음).
  - `app.features.notices`(#872, 계약 `contracts/notifications.md`): `notices_router`(`GET /me/notices`, `GET /me/notices/dot`, `POST /me/notices/{opened,dismiss,restore,clear}`, `POST /answers/{answer_id}/comments/seen`). 모델 `CommentSeen`·`NoticeAnswerDismissal`·`NoticeSeasonDismissal`과 `User.notices_opened_at`·`notices_cleared_through`는 `app.db.models`에 있다. 요청 상태는 answers의 `AnswerDeps`를 쓴다.
- `app.jobs`(#173): 기능 위의 층. 예약 작업(`python -m app.jobs.reveal`, `python -m app.jobs.cleanup` #284 `contracts/cleanup-job.md`). import 규칙은 `contracts/reveal-job.md` "코드 자리".
- `app.api`와 `app.services`에는 계약 경로를 위한 다시 내보내기만 남는다: `app.api.common`(`log_failure`, `read_page`, `encode_cursor`), `app.services.answers`(`AnswerView`). 새 코드는 이 경로를 import하지 않는다.

## `app.services.answers`

- #46부터 다시 내보내기다. 정의는 `app.features.answers`에 있다.
- `AnswerView` — dataclass: `id: UUID`, `question_id: UUID`, `author_nickname: str`, `author_icon: app.features.answers.Icon`(#76 2a), `created_at: datetime`, `body: str | None`, `is_mine: bool`, `is_private: bool`(#76 3덩어리)
- 목록 조회 함수(`list_answers`, `count_answers`, `Viewer`)는 #69에서 지웠다. 답 목록 규칙은 `contracts/answers.md` `GET /invites/{code}/answers`가 정한다.

## 마이그레이션 0008 (#70)

- 올리기: `answers`에 `user_id IS NULL`이거나 `guest_token IS NOT NULL`인 행이 하나라도 있으면 아무것도 바꾸지 않고 실패한다(오류 메시지에 조건별 행 수만, 내용 없음). 아무 값도 지우지 않는다. 그런 행은 사람이 확인하고 정리한 뒤 다시 올린다.
- 그다음 한 트랜잭션에서: CHECK `has_author_identity`·`guest_token_not_empty`, 인덱스 `ix_answers_guest_token`, 열 `guest_token`을 지운다. `user_id`를 NOT NULL로. 부분 UNIQUE 인덱스 `uq_answers_question_id_user_id`를 같은 이름의 UNIQUE 제약 `(question_id, user_id)`로 바꾸고, 접두가 겹치는 `ix_answers_question_id`를 지운다. 시즌 인덱스 `ix_seasons_owner_user_id`를 `ix_seasons_owner_user_id_created_at_id (owner_user_id, created_at DESC, id)`로 바꾼다.
- 내리기: 위를 되돌린다. `guest_token` 열은 NULL로 다시 생긴다(올릴 때 값이 없었으므로 잃는 것 없음).
- 결과 스키마에서 `alembic check`가 비어 있다(모델과 같다).

## `app.services.accounts`

- #70에서 지웠다(게스트 병합 `claim_guest`).
