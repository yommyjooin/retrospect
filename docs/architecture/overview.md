# 시스템 구조

## 구성

- `web/` (예정) — SvelteKit 웹 클라이언트. 화면만 담당하고 데이터는 전부 API로. Cloudflare에 배포. → ADR 0004
- `server/` — Python 3.12 + FastAPI. 기반 모듈 구현됨(계약: [`server-foundation.md`](server-foundation.md)). API 엔드포인트는 `/health`, `/health/db`, 문자 인증번호 로그인·세션 `/auth/*`(계약: [`contracts/auth.md`](contracts/auth.md)). 웹과 나중의 스토어 앱이 같은 API를 쓴다. Cloud Run 서울에 배포. → ADR 0002, 0004
  - DB 접근: SQLAlchemy 2.0 async + asyncpg, 마이그레이션 Alembic
  - 인증: 휴대폰 문자 OTP + Bearer 세션 토큰(구현됨, 아래 "인증"), 카카오 OAuth(예정, iOS 출시 시 Apple 로그인 요건 확인)
  - 예약 작업: 같은 코드베이스의 CLI(`python -m app.jobs.reveal`)를 Cloud Run Jobs + Cloud Scheduler로 실행. 멱등.
  - 문자: `SmsSender` 인터페이스 뒤에 솔라피 구현(예정). 로컬은 `ConsoleSender`. → ADR 0005
  - 모듈 구조
    - `app/config.py` — 환경 변수(`DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, 선택 `KMS_KEK_URI`) 검증. 키셋은 `SecretStr`. `KMS_KEK_URI`는 앞뒤 공백을 떼고, 빈 값·공백뿐이면 없음(None)
    - `app/main.py` — `create_app(sms_sender=, clock=)`과 기본 앱 `app`, 헬스체크. lifespan에서 DB 엔진과 `load_phone_crypto(Settings())`를 준비하고(접속은 요청 시점에), 하나라도 실패하면 `/auth/*`는 503
    - `app/api/auth.py` — `/auth/*` 라우터. 요청 검사(본문·`phone`·`code`·Bearer 헤더), 트랜잭션 경계, 문자 발송, 오류 응답
    - `app/services/auth.py` — 인증번호 요청·확인, 횟수·시간 제한, 연속 실패 잠금, 세션 조회·종료
    - `app/security/tokens.py` — 인증번호 생성·형식 검사, 세션 토큰 생성과 SHA-256
    - `app/security/phone.py` — 번호 정규화(한국 휴대폰만), 마스킹
    - `app/security/keys.py` — Tink 키셋 로딩(`load_phone_crypto`), `PhoneCrypto`(번호 암호화·조회 해시·인증번호 MAC), 로컬 키셋 생성 CLI. KMS 접근 코드는 이 파일에만 → ADR 0006
    - `app/sms.py` — `SmsSender` 프로토콜, `ConsoleSender`
    - `app/db/` — `base.py`(제약 이름 규칙), `session.py`(엔진·세션), `models.py`
    - `app/services/answers.py` — 답 목록(공개일 규칙), `app/services/accounts.py` — 게스트 병합
    - `migrations/` — Alembic(async, `DATABASE_URL`만 읽음). 컨테이너 시작 시 자동 실행하지 않음
  - 배포 이미지: `server/Dockerfile` (uv, 비루트, `PORT` 기본 8080)
- DB: PostgreSQL 16, Cloud SQL 서울. 앱은 `DATABASE_URL`만 안다. → ADR 0003
- 특정 BaaS에 의존하지 않는다. 서버·DB 코드는 클라우드 전용 API를 쓰지 않는다. 키셋 복호화용 KMS는 Tink의 KMS 클라이언트로만 쓰고 URI prefix로 교체할 수 있다(ADR 0006).

## 데이터 모델

마이그레이션 `server/migrations/versions/`: `0001_initial_schema.py`(테이블 4개), `0002_forbid_empty_guest_token.py`(빈 `guest_token` 금지 CHECK), `0003_auth_otps_and_sessions.py`(인증 테이블 3개). 제약 세부는 계약 문서.
id는 `otps`(bigint identity, 발급 순서)를 빼고 모두 UUID, 시각은 모두 `timestamptz`, 문자열은 모두 `text`(길이 규칙은 `char_length` CHECK).

- **users**: id, phone_enc(bytea, Tink AEAD AES-256-GCM 암호문), phone_hash(text, Tink MAC HMAC-SHA256 출력의 hex 74자, UNIQUE), kakao_id(UNIQUE), created_at
- **seasons**: id, owner_user_id(FK users, NOT NULL), title, theme, object_type(기본 `tree`), reveal_at, visibility(`private`/`link`/`public`, 기본 `link`, CHECK), created_at
- **questions**: id, season_id(FK seasons, ON DELETE CASCADE), text, position(시즌 안에서 UNIQUE)
- **answers**: id, question_id(FK questions, ON DELETE CASCADE), author_nickname(1–20자), user_id(FK users, nullable), guest_token(nullable), body(1–2000자), created_at. CHECK: user_id 또는 guest_token 중 하나 이상, guest_token은 NULL이거나 1자 이상(빈 문자열 금지)
- **otps** (인증번호, 수락된 요청 하나당 한 행): id(bigint identity), phone_hash, code_tag(bytea, 인증번호의 Tink MAC), issued_at, wrong_attempts(0–5, CHECK), used_at(nullable). 인덱스 (phone_hash, id). 번호의 "가장 최근 발급"은 id가 가장 큰 행. 하루 창을 지난 행은 그 번호의 다음 수락 때 지운다
- **auth_phone_states** (번호별 연속 실패 잠금): phone_hash(PK), consecutive_failures(≥0, CHECK), locked_until(nullable). 인증번호를 받은 적 없는 번호도 실패하면 행이 생긴다
- **auth_sessions** (세션): id(UUID), user_id(FK users, ON DELETE CASCADE), token_hash(bytea, 세션 토큰의 SHA-256, UNIQUE), created_at, expires_at(발급 + 30일). 로그아웃하면 행을 지운다

게스트 답은 `guest_token`으로 추적하다가 인증 시 `claim_guest`가 `user_id`로 묶는다(UPDATE 한 문장, 멱등).

번호 암호화와 조회 해시는 Tink 키셋으로 한다(ADR 0006). 키셋은 원본 키 대신 JSON 키셋으로 받고, 운영에서는 Cloud KMS 키(KEK, `KMS_KEK_URI`)로 암호화된 키셋을 시작 시 한 번 푼다(키셋 복호화 AAD는 용도별 고정). 로컬·테스트는 `python -m app.security.keys generate`로 만든 평문 키셋. 키셋의 모든 키(DISABLED·DESTROYED 포함)가 허용 형식이어야 하며, 예외로 키 재료가 없는 DESTROYED 키는 형식을 따지지 않는다.

- `phone_enc`: Tink 출력 형식 `0x01 || 키 id(4) || nonce(12) || 암호문 || tag(16)`. AAD는 `retrospect:users.phone_enc:` + `user_id` 16바이트라 다른 행에 복사하면 복호화되지 않는다. AEAD 키 교체는 새 키를 primary로 추가하면 되고 옛 암호문은 키 id로 계속 풀린다.
- `phone_hash`: primary MAC 키의 Tink 출력(prefix 5바이트 + 태그 32바이트)의 hex. MAC 키 교체 시 모든 행을 다시 계산하는 배치가 필요하다.
- 키셋 안의 모든 키(비활성·파기 상태 포함)는 키 재료 SYMMETRIC, 출력 prefix TINK여야 하고, AEAD는 AES-256-GCM, MAC은 HMAC-SHA256(태그 32바이트, 키 32바이트 이상)이어야 한다. 아니면 시작 시 거부. 세부는 `server-foundation.md`.

## 인증 (문자 인증번호 + 세션)

계약은 [`contracts/auth.md`](contracts/auth.md), 결정 이유는 ADR 0007(제안).

- `POST /auth/otp/request` → 202, `POST /auth/otp/verify` → 200 + 세션 토큰, `GET /auth/me`, `POST /auth/logout`(Bearer).
- 상태는 모두 DB. 한 번호에 대한 요청·확인은 트랜잭션 안에서 `pg_advisory_xact_lock(네임스페이스, phone_hash에서 뽑은 int4)`로 줄 세운다. 그래서 서버 여러 대가 동시에 받아도 다시 받기 간격·횟수 제한을 넘는 수락, 같은 인증번호의 중복 성공, 같은 번호의 계정 중복이 없다.
- 다시 받기 간격과 시간당·하루 횟수는 `otps.issued_at`으로 센다(수락된 요청 = 발급된 인증번호). 창은 `(now - 창, now]`. 429의 `Retry-After`는 걸린 제한 중 가장 늦게 풀리는 시각까지 남은 초(올림).
- 시간 판단은 모두 앱의 `clock()`. DB `now()`를 쓰지 않는다.
- 인증번호는 `PhoneCrypto.otp_tag`(번호 MAC 키셋, 입력 `retrospect:otps.code_tag:` + E.164 + `:` + 인증번호)로만 저장한다. 키 없이 DB만으로는 6자리 대입으로 풀 수 없다. 확인은 Tink `verify_mac`(상수 시간, 키셋의 모든 키).
- 세션 토큰은 `secrets.token_urlsafe(32)`(256비트), DB에는 SHA-256만. 절대 만료 30일, 비활동 연장 없음.
- 문자는 트랜잭션 커밋 뒤에 보낸다. DB 오류가 난 요청은 보내지 않는다. 발송이 실패하면 503이고 그 요청은 수락으로 센 채 남는다(다시 받기 간격이 걸린다).
- 쿼리 파라미터에는 `phone_hash`, `code_tag`, `token_hash`, 암호문만 넘긴다. SQL 로그를 DEBUG로 켜도 번호 원문·인증번호·토큰이 나오지 않는다.

## 보안 원칙

- 공개일(`reveal_at`) 전에는 API가 다른 사람의 답 본문을 내려주지 않는다. 서비스 계층에서 본문 컬럼을 SELECT 하지 않고, 내 답 본문은 소유 조건을 건 별도 조회로만 가져온다. 판정 기준: 공개 전 조회에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행해도 결과 행에 남의 답 본문이나 본문에서 파생된 값(길이, 해시, 일부분)이 없다(내 답이 있는 viewer 포함). `Viewer(guest_token="")`는 게스트 토큰이 없는 것으로 본다.
- 번호는 암호화 저장, 다른 참여자에게는 닉네임만 노출. 번호 원문·인증번호·세션 토큰·답 본문·접속 문자열·키셋은 로그와 오류 응답에 넣지 않는다(설정 검증 오류는 `str`/`repr`/`errors()` 어디에도 입력값을 싣지 않고, 키셋 로딩 오류는 원인 예외를 연결하지 않음).
- 인증을 쿠키에만 의존하지 않는다 (앱 웹뷰 대비).

## 플랫폼 로드맵

1. 웹 (MVP) — 초대 링크를 누르면 설치 없이 바로 열린다. 스토어 앱이 나온 뒤에도 남긴다: 앱이 있으면 앱으로, 없으면 웹으로 열린다(2026-11-18 대표).
2. ~~PWA~~ — 하지 않는다(2026-11-18 대표).
3. 스토어 앱 — Capacitor(8.x)로 같은 SvelteKit 코드를 감싸 출시. 웹 코드는 adapter-static SPA(서버 기능 없음)로 빌드한다. App Store 4.2(웹 감싸기 거절)를 피하려고 앱에서만 되는 기능을 넣는다: FCM/APNs 푸시, 진동, 유니버설·앱 링크, 사진첩 저장. iOS 의존성은 Swift Package Manager(CocoaPods trunk는 2026-12-02 읽기 전용).
   - 카카오 로그인을 넣으면 Apple 로그인도 함께 넣는다(App Store 4.8, 2026-11-18 대표).
   - 앱 안에서 계정 삭제를 시작할 수 있어야 한다(App Store 5.1.1(v)).
   - Google Play 계정 종류(개인: 12명·14일 비공개 테스트 / 조직: D-U-N-S 필요)는 대표 결정 대기.

지금부터 지킬 것: API를 화면과 분리, 초대 링크는 고정된 도메인 경로로.
