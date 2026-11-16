# 인증 계약 (문자 인증번호 + 세션)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `auth-otp`, `auth-otp-limits`, `session`
- 관련 요구사항: `docs/product/requirements/auth.md`
- 관련 ADR: 0005(문자), 0006(번호 암호화)
- 기반 계약: `docs/architecture/server-foundation.md` (`normalize_phone`, `mask_phone`, `PhoneCrypto`, `SmsSender`, `ConsoleSender`)

## 범위

- 다루는 것: 인증번호 요청, 인증번호 확인(로그인·계정 생성), 세션 토큰 발급·조회·로그아웃, 횟수·시간 제한.
- 다루지 않는 것: 카카오 로그인, 게스트 답 계정 연결, IP별 제한, 실제 문자 발송 구현.

## 실행 환경

- 환경 변수: `DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET` (server-foundation과 같다).
- `app.main.create_app(*, sms_sender: SmsSender | None = None, clock: Callable[[], datetime] | None = None) -> FastAPI`
  - `sms_sender`가 `None`이면 `ConsoleSender()`를 쓴다.
  - `clock`은 시간대가 있는(aware) 현재 시각을 돌려주는 함수다. `None`이면 UTC 현재 시각. 이 계약의 모든 시간 규칙(만료, 간격, 잠금, 세션 만료)은 이 `clock`으로 판단한다. DB의 `now()`를 쓰지 않는다.
  - 앱마다 상태를 메모리에 두지 않는다. 제한·인증번호·세션 상태는 모두 DB에 있다. 같은 DB를 쓰는 다른 `create_app()` 인스턴스에서도 같은 제한이 적용된다(서버 여러 대, 재시작 대비).
- `app.main.app`은 `create_app()`으로 만든 기본 앱이다. 기존 `/health`, `/health/db` 동작은 그대로다.
- 시작할 때(lifespan) DB 엔진과 `load_phone_crypto(Settings())`를 준비한다. 둘 중 하나라도 준비되지 않으면 아래 `/auth/*` 엔드포인트는 모두 `503 {"error": "unavailable"}`. 이때도 앱은 뜨고 `/health`는 200이다.
- 엔진은 있지만 요청 처리 중 DB에 접속할 수 없거나 DB 오류가 나면 그 요청은 `503 {"error": "unavailable"}`. 문자를 보내지 않는다.
- `503`은 요청 검사(400)와 인증 검사(401)보다 먼저다.

## 공통

- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_phone`, `invalid_code`, `too_many_requests`, `unauthorized`, `unavailable`.
- 요청 검사 순서: ① 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_phone` ② `phone` 문제면 `400 invalid_phone` ③ (verify만) `code` 문제면 `400 invalid_code`. 앞 단계에서 걸리면 뒤는 보지 않는다. `phone`과 `code`가 둘 다 틀리면 `invalid_phone`이다.
- `429` 응답은 `Retry-After` 헤더(정수 초, 1 이상)를 가진다. 값은 그 제한이 풀리는 시각까지 남은 초를 올림한 값이다. 제한이 여러 개 동시에 걸리면 그중 가장 늦게 풀리는 시각을 기준으로 한다(모든 제한이 풀려야 수락되므로).
- 응답 본문·헤더·로그(모든 로거, 모든 레벨)에 다음이 나오지 않는다: 번호 원문(E.164, 입력 형식 모두), 인증번호, 세션 토큰. 예외는 하나: `/auth/otp/verify` 성공 응답의 `token` 필드에는 그때 발급한 세션 토큰이 들어간다. 번호가 필요하면 `mask_phone` 결과만 쓴다.
- DB 어느 테이블의 어느 열에도 인증번호 원문과 세션 토큰 원문이 저장되지 않는다(둘 다 해시로만 저장). 번호 원문도 저장되지 않는다(`users.phone_enc` 암호문과 `phone_hash`만).

## 인터페이스

### `POST /auth/otp/request`

- 인증: 필요 없음
- 요청: `{"phone": str}`. `normalize_phone`이 받는 형식.
- 성공: `202 {"expires_in": 180, "resend_after": 60}`
  - 새 인증번호를 만든다: `0`–`9` 숫자 6자리 문자열, 암호학적 난수, `000000`–`999999` 전 범위(앞자리 0 가능).
  - 이 번호의 이전 인증번호는 모두 무효가 된다.
  - `sms_sender.send(e164, text)`를 정확히 한 번 부른다. `to_e164`는 정규화된 번호, `text`에는 인증번호 6자리가 그대로 들어간다.
- 오류
  - `normalize_phone`이 `ValueError` → `400 invalid_phone`. 문자를 보내지 않는다. 횟수에 세지 않는다.
  - 다시 받기 간격: 이 번호의 직전 **수락된** 요청 시각에서 60초 미만이면 `429 too_many_requests`. 60초 정각이면 수락한다.
  - 번호당 횟수: 이 번호로 수락된 요청이 지금 시각 기준 직전 3600초 안에 이미 5번 있으면 `429`. 직전 86400초 안에 이미 10번 있으면 `429`. (창은 `[now - 창, now)`가 아니라 `(now - 창, now]`로 센다: 정확히 창 길이만큼 지난 요청은 세지 않는다.)
  - 번호 잠금 중(아래 "연속 실패 잠금")이면 `429`.
  - `429`이면 문자를 보내지 않고, 이전 인증번호도 무효로 만들지 않는다. 거절된 요청은 횟수에 세지 않는다.
- 같은 응답: 이 번호로 계정이 있든 없든 성공 응답(상태 코드, 본문)이 같다.

### `POST /auth/otp/verify`

- 인증: 필요 없음
- 요청: `{"phone": str, "code": str}`
- 성공: `200 {"token": str, "expires_at": str, "user": {"id": str, "phone": str}, "is_new_user": bool}`
  - 이 번호의 **유효한** 인증번호와 `code`가 같으면 성공. 유효하다 = 가장 최근에 발급됐고, 발급 시각부터 180초 **미만**이 지났고, 아직 성공에 쓰이지 않았고, 틀린 시도가 5번 미만이다.
  - 그 인증번호는 즉시 무효가 된다(같은 `code`로 다시 확인하면 `400 invalid_code`).
  - 이 번호의 연속 실패 수를 0으로 되돌린다.
  - `phone_hash`가 같은 계정이 없으면 계정을 만든다(`phone_enc`, `phone_hash` 저장) → `is_new_user: true`. 있으면 그 계정 → `false`. 같은 번호는 항상 같은 계정이다.
  - `token`: 새 세션 토큰. URL-safe 문자열, 32바이트 이상 암호학적 난수에서 만든다(무작위성 256비트 이상). 매번 다르다.
  - `expires_at`: 발급 시각 + 30일. ISO 8601, UTC 오프셋 포함. 초 미만 자리는 있어도 없어도 된다(있으면 정확해야 하고, 없으면 내림한 값이다). 실제 만료 판단은 발급 시각 + 30일 정확한 값으로 한다.
  - `user.id`: 계정 UUID 문자열. `user.phone`: `mask_phone(e164)`.
- 오류
  - `phone`이 `normalize_phone`에서 `ValueError` → `400 invalid_phone`. 시도 횟수에 세지 않는다.
  - `code`가 정확히 ASCII 숫자 6자리가 아니면 → `400 invalid_code`. 시도 횟수에 세지 않는다.
  - 번호 잠금 중 → `429 too_many_requests` (`code`가 맞아도). 시도 횟수에 세지 않는다.
  - 그 밖의 실패 → `400 invalid_code`. 틀린 번호, 만료, 이미 사용, 5번 틀려 무효, 이 번호로 발급된 인증번호가 없음 — 모두 같은 응답이다(어느 경우인지 응답으로 구분할 수 없다).
    - 유효한 인증번호가 있는데 `code`가 다르면 그 인증번호의 틀린 시도 수에 1을 더한다. 5번째에 그 인증번호는 무효가 된다.
    - 형식이 맞는 `code`로 실패한 모든 경우(인증번호가 없거나 만료된 경우 포함)에 이 번호의 연속 실패 수에 1을 더한다. 새 인증번호를 받아도 연속 실패 수는 줄지 않는다.

### 연속 실패 잠금

- 한 번호의 연속 실패 수가 10이 되는 순간 그 번호는 그 시각부터 3600초 동안 잠긴다.
- 잠긴 동안 그 번호의 `/auth/otp/request`, `/auth/otp/verify`는 `429`. `Retry-After`는 잠금이 풀릴 때까지 남은 초.
- 정확히 3600초가 지나면 풀린다. 풀리면 연속 실패 수는 0에서 다시 시작한다.
- 잠금은 번호 단위다. 다른 번호에는 영향이 없다.

### `GET /auth/me`

- 인증: `Authorization: Bearer <token>`. 스킴 이름은 대소문자를 가리지 않는다(`bearer`, `BEARER`도 된다, RFC 7235). 스킴과 토큰 사이는 공백 하나 이상.
- 성공: `200 {"user": {"id": str, "phone": str}}` (`phone`은 `mask_phone` 결과)
- 오류: 헤더가 없음, 형식이 다름, 모르는 토큰, 만료된 토큰, 로그아웃한 토큰 → `401 {"error": "unauthorized"}` + `WWW-Authenticate` 헤더(값은 정확히 `Bearer`). 어느 경우인지 응답으로 구분할 수 없다.
- 세션 만료: `clock()`이 `expires_at` 이상이면 만료. 쓰는 동안 만료 시각이 늘어나지 않는다(비활동 만료 없음, 절대 만료만).

### `POST /auth/logout`

- 인증: `Authorization: Bearer <token>`
- 성공: `204` (본문 없음). 그 토큰은 즉시 무효가 된다. 같은 계정의 다른 세션은 그대로다.
- 오류: `/auth/me`와 같은 `401`.

## 경계와 오류

- 인증번호 만료: 발급 후 179초 → 유효, 180초 → 만료.
- 다시 받기: 59초 → `429`, 60초 → 수락.
- 시간당 5번: 5번째 수락 직후 6번째는 `429`. 첫 요청에서 정확히 3600초 지나면 다시 수락(다른 제한에 걸리지 않으면).
- 하루 10번: 같은 규칙으로 86400초 창.
- 인증번호당 틀림: 4번 틀린 뒤 맞는 `code` → 성공. 5번 틀린 뒤 맞는 `code` → `400 invalid_code`.
- 연속 실패: 9번 실패 뒤 맞는 `code` → 성공(그리고 0으로). 10번째 실패 → 그 응답은 `400 invalid_code`이고, 다음 요청부터 `429`.
- 세션: 발급 후 30일 − 1초 → 유효, 정확히 30일 → `401`.
- 동시성: 같은 번호·같은 맞는 `code`로 확인 요청이 동시에 여러 개 오면 정확히 하나만 `200`이다. 그 결과 그 번호의 계정은 하나다.
- 동시성: 같은 번호로 인증번호 요청이 동시에 여러 개 오면 다시 받기 간격과 횟수 제한을 넘는 수락은 없다(문자 발송 수 = 수락 수).

## 테스트하지 않는 것

- 실제 문자 발송(솔라피): 대표 승인 후 별도 작업. 테스트는 `SmsSender`를 흉내 낸 객체로 확인한다.
- KMS KEK 운영 경로: server-foundation과 같다.
- IP 제한·봇 차단: 운영 인프라 몫.
