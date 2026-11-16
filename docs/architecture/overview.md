# 시스템 구조

## 구성

- `web/` (예정) — SvelteKit 웹 클라이언트. 화면만 담당하고 데이터는 전부 API로. Cloudflare에 배포. → ADR 0004
- `server/` — Python 3.12 + FastAPI. 기반 모듈 구현됨(계약: [`server-foundation.md`](server-foundation.md)), API 엔드포인트는 `/health`, `/health/db`만. 웹과 나중의 스토어 앱이 같은 API를 쓴다. Cloud Run 서울에 배포. → ADR 0002, 0004
  - DB 접근: SQLAlchemy 2.0 async + asyncpg, 마이그레이션 Alembic
  - 인증: 휴대폰 문자 OTP, 카카오 OAuth (iOS 출시 시 Apple 로그인 요건 확인)
  - 예약 작업: 같은 코드베이스의 CLI(`python -m app.jobs.reveal`)를 Cloud Run Jobs + Cloud Scheduler로 실행. 멱등.
  - 문자: `SmsSender` 인터페이스 뒤에 솔라피 구현(예정). 로컬은 `ConsoleSender`. → ADR 0005
  - 모듈 구조
    - `app/config.py` — 환경 변수(`DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, 선택 `KMS_KEK_URI`) 검증. 키셋은 `SecretStr`
    - `app/main.py` — FastAPI 앱, 헬스체크. DB 엔진은 lifespan에서 만들고 접속은 요청 시점에
    - `app/security/phone.py` — 번호 정규화(한국 휴대폰만), HMAC 해시, AES-256-GCM 암호화, 마스킹
    - `app/sms.py` — `SmsSender` 프로토콜, `ConsoleSender`
    - `app/db/` — `base.py`(제약 이름 규칙), `session.py`(엔진·세션), `models.py`
    - `app/services/answers.py` — 답 목록(공개일 규칙), `app/services/accounts.py` — 게스트 병합
    - `migrations/` — Alembic(async, `DATABASE_URL`만 읽음). 컨테이너 시작 시 자동 실행하지 않음
  - 배포 이미지: `server/Dockerfile` (uv, 비루트, `PORT` 기본 8080)
- DB: PostgreSQL 16, Cloud SQL 서울. 앱은 `DATABASE_URL`만 안다. → ADR 0003
- 특정 BaaS에 의존하지 않는다. 서버·DB 코드는 클라우드 전용 API를 쓰지 않는다.

## 데이터 모델

마이그레이션 `server/migrations/versions/`: `0001_initial_schema.py`(테이블 4개), `0002_forbid_empty_guest_token.py`(빈 `guest_token` 금지 CHECK). 제약 세부는 계약 문서.
id는 모두 UUID, 시각은 모두 `timestamptz`, 문자열은 모두 `text`(길이 규칙은 `char_length` CHECK).

- **users**: id, phone_enc(bytea, AES-GCM 암호문), phone_hash(HMAC-SHA256 hex, UNIQUE), kakao_id(UNIQUE), created_at
- **seasons**: id, owner_user_id(FK users, NOT NULL), title, theme, object_type(기본 `tree`), reveal_at, visibility(`private`/`link`/`public`, 기본 `link`, CHECK), created_at
- **questions**: id, season_id(FK seasons, ON DELETE CASCADE), text, position(시즌 안에서 UNIQUE)
- **answers**: id, question_id(FK questions, ON DELETE CASCADE), author_nickname(1–20자), user_id(FK users, nullable), guest_token(nullable), body(1–2000자), created_at. CHECK: user_id 또는 guest_token 중 하나 이상, guest_token은 NULL이거나 1자 이상(빈 문자열 금지)

게스트 답은 `guest_token`으로 추적하다가 인증 시 `claim_guest`가 `user_id`로 묶는다(UPDATE 한 문장, 멱등).

번호 암호문 형식(v1): `0x01 || nonce(12) || 암호문 || tag(16)`. 첫 바이트는 형식 버전으로 키·형식 교체에 대비한다.

## 보안 원칙

- 공개일(`reveal_at`) 전에는 API가 다른 사람의 답 본문을 내려주지 않는다. 서비스 계층에서 본문 컬럼을 SELECT 하지 않고, 내 답 본문은 소유 조건을 건 별도 조회로만 가져온다. 판정 기준: 공개 전 조회에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행해도 결과 행에 남의 답 본문이나 본문에서 파생된 값(길이, 해시, 일부분)이 없다(내 답이 있는 viewer 포함). `Viewer(guest_token="")`는 게스트 토큰이 없는 것으로 본다.
- 번호는 암호화 저장, 다른 참여자에게는 닉네임만 노출. 번호 원문·인증번호·답 본문·접속 문자열·키는 로그와 오류 응답에 넣지 않는다(설정 검증 오류는 `str`/`repr`/`errors()` 어디에도 입력값을 싣지 않음).
- 인증을 쿠키에만 의존하지 않는다 (앱 웹뷰 대비).

## 플랫폼 로드맵

1. 웹 (MVP) — 초대 링크를 누르면 설치 없이 바로 열린다.
2. PWA — 홈 화면 추가, 웹 푸시 실험.
3. 스토어 앱 — Capacitor 등으로 같은 웹 코드를 감싸 출시. FCM/APNs 푸시, 유니버설 링크.

지금부터 지킬 것: API를 화면과 분리, 초대 링크는 고정된 도메인 경로로.
