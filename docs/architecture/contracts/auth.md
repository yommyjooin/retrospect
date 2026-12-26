# 인증 계약 (문자 인증번호 + 세션)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `auth-otp`, `auth-otp-limits`, `session`, `kakao-login`, `auth-methods`
- 관련 요구사항: `docs/product/requirements/auth.md`, `docs/product/requirements/login-methods.md`(카카오)
- 관련 ADR: 0005(문자), 0006(번호 암호화), 0011(카카오 회원번호 저장, 승인 12-09)
- 기반 계약: `docs/architecture/server-foundation.md` (`normalize_phone`, `mask_phone`, `PhoneCrypto`, `SmsSender`, `ConsoleSender`, `app.kakao`)
- 화면 흐름: `docs/design/flows.md` 4절 "카카오 로그인 [12/25]", 12절 "카카오 계정의 다시 확인 [12/25]"
- #30 변경(2026-12-09, 동작 변경 등급, 대표 승인 12-09): 아래 "카카오 로그인" 절, `user.login_method`, `user.phone` null, `__Host-kakao_state` 쿠키. 회원번호 저장은 ADR 0011(승인).

## 범위

- 다루는 것: 로그인 방법 켜짐 알림(`GET /auth/methods`, #649), 인증번호 요청, 인증번호 확인(로그인·계정 생성), 세션 토큰 발급·조회·로그아웃, 횟수·시간 제한, 웹 세션 쿠키·CSRF·CORS·캐시 금지(#80, 아래 "웹 세션"), 웹의 카카오 로그인(#30, 아래 "카카오 로그인").
- 다루지 않는 것: 스토어 앱의 카카오 로그인(SDK, 로드맵 9), 계정 합치기(번호 계정과 카카오 계정은 따로다, 2026-12-09 #30 A), 카카오 동의항목(닉네임·프로필 사진·이메일·전화번호는 받지 않는다), 카카오 연결 해제 웹훅, IP별 제한(인증 엔드포인트), 실제 문자 발송 구현, 앱 출처의 CORS(로드맵 9).
- 카카오 계정의 계정 삭제 다시 확인(`POST /me/delete/kakao`): `contracts/accounts-delete.md`. 시작 엔드포인트(`POST /auth/kakao/start`)와 state 규칙은 이 계약이 정한다. 행동 이벤트·로그·요청 id는 `contracts/events-and-logs.md`, 클라이언트 보고(IP별 제한 포함)는 `contracts/client-reports.md`(#80, 2026-12-06 대표 승인).
- 인증번호 목적(`"login"` | `"account_delete"`)과 삭제 확인용 인증번호: `contracts/accounts-delete.md` "인증번호 목적". `POST /auth/otp/verify`는 가장 최근 인증번호가 `"login"`일 때만 유효하다고 본다.

## 실행 환경

- 환경 변수: `DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, `WEB_ORIGINS`, `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`, `KAKAO_REDIRECT_URI` (server-foundation과 같다).
- `app.main.create_app(*, sms_sender: SmsSender | None = None, clock: Callable[[], datetime] | None = None, kakao_client: KakaoClient | None = None) -> FastAPI` (`invite_code_factory`는 seasons 계약)
  - `sms_sender`를 주면 그것을 쓰고 환경 변수 `SMS_SENDER`는 보지 않는다.
  - `sms_sender`가 `None`이면 시작할 때(lifespan, 시작할 때마다) `SMS_SENDER`(server-foundation)를 한 번 읽는다. `console`이면 `ConsoleSender()`를 쓴다. `solapi`이고 `SOLAPI_*` 세 값이 규칙에 맞으면 `SolapiSender(<키>, <시크릿>, <발신번호>)`(나머지 인자는 기본값)를 쓰고, 시작할 때 `app` 로거 아래로 `INFO` 한 줄 `SMS sender: solapi`를 남긴다(값은 남기지 않는다, #64). 그 밖(없음, 빈 값, 모르는 값, `solapi`인데 세 값 중 하나라도 없거나 틀림)이면 발송기 없음이다(#47). 이때 `WARNING` 한 줄을 남기고 값의 내용은 남기지 않는다.
  - 발송기가 `SmsSendError`를 포함해 어떤 예외를 올려도, 문자를 보내는 엔드포인트의 응답은 지금처럼 `503 {"error": "unavailable"}`이다(발급한 인증번호와 횟수는 그대로 남는다, 이 계약의 기존 규칙). 이때 `app` 로거 아래 `WARNING`은 발송기의 줄과 엔드포인트의 줄, 두 줄이어도 된다.
  - 발송기 없음이면 문자를 보내는 엔드포인트(`POST /auth/otp/request`, accounts 계약 `POST /me/delete/otp`)는 `503 {"error": "unavailable"}`이다. 이 `503`은 준비 실패와 같아서 그 엔드포인트의 모든 검사(400, 401, 429 다시 받기 간격·횟수·잠금)보다 먼저이고, DB에 아무것도 쓰지 않는다(인증번호 발급·횟수에 들어가지 않는다). 문자를 보내지 않는 엔드포인트(`/auth/otp/verify`, `/auth/me`, `/auth/logout`, 시즌·답·미리 보기·계정 삭제 확인 등)는 발송기와 상관없이 그대로 동작한다.
  - `kakao_client`(#30)를 주면 그것을 쓰고 `KAKAO_*` 환경 변수는 보지 않는다. 인수 테스트는 `app.kakao.KakaoClient`를 만족하는 가짜를 넘긴다(아래 "카카오 로그인" "테스트 이음새").
  - `kakao_client`가 `None`이면 시작할 때(lifespan, 시작할 때마다) `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`, `KAKAO_REDIRECT_URI`를 한 번 읽는다. 각 값의 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운다. 형식은 server-foundation "실행 환경".
    - 셋 다 규칙에 맞으면 `KakaoApi(<키>, <시크릿>, <돌아올 주소>)`(나머지 인자는 기본값)를 쓰고, `app` 로거 아래 `INFO` 한 줄 `Kakao login: on`을 남긴다(값은 남기지 않는다).
    - 셋 다 없으면(없음, 빈 값, 공백류뿐) **카카오 꺼짐**이다. `WARNING` 이상의 기록을 남기지 않는다(로컬·테스트. 지금 `SMS_SENDER` 경고 수를 세는 인수 테스트가 그대로 통과한다).
    - 하나라도 값이 있는데 셋 중 하나라도 없거나 틀리면 카카오 꺼짐이다. `WARNING` 한 줄을 남긴다. 줄에는 문제 있는 변수의 이름이 모두 있고, 문제없는 `KAKAO_*` 변수의 이름과 어느 값도 없다.
  - 카카오 꺼짐이면 카카오 엔드포인트(`POST /auth/kakao/start`, `POST /auth/kakao/login`, accounts 계약 `POST /me/delete/kakao`)는 `503 {"error": "unavailable"}`이다. 이 `503`은 준비 실패와 같다: 그 엔드포인트의 모든 검사(CSRF `403`, `400`, `401`)보다 먼저이고, DB에 아무것도 쓰지 않고, 카카오를 부르지 않는다. 다른 엔드포인트는 카카오와 상관없이 그대로 동작한다.
  - `clock`은 시간대가 있는(aware) 현재 시각을 돌려주는 함수다. 시간대가 없는(naive: `tzinfo is None` 또는 `utcoffset()`이 `None`) 값을 돌려주면, 요청 검사(400)와 인증 헤더 검사(401)를 통과해 시간 규칙을 판단해야 하는 요청은 `503 {"error": "unavailable"}`이다. 그 전에 400/401로 끝나는 요청은 그대로 400/401이다. `None`이면 UTC 현재 시각. 이 계약의 모든 시간 규칙(만료, 간격, 잠금, 세션 만료)은 이 `clock`으로 판단한다. DB의 `now()`를 쓰지 않는다.
  - 이 계약의 제한·인증번호·세션 상태는 앱 메모리에 두지 않고 모두 DB에 있다. 같은 DB를 쓰는 다른 `create_app()` 인스턴스에서도 같은 제한이 적용된다(서버 여러 대, 재시작 대비). (예외: `client-reports.md`의 IP별 횟수는 인스턴스 메모리다. 이 계약의 제한이 아니다.)
- `app.main.app`은 `create_app()`으로 만든 기본 앱이다. 기존 `/health`, `/health/db` 동작은 그대로다.
- 시작할 때(lifespan) DB 엔진과 `load_phone_crypto(Settings())`를 준비한다. 둘 중 하나라도 준비되지 않으면 아래 `/auth/*` 엔드포인트(카카오 엔드포인트 포함)는 모두 `503 {"error": "unavailable"}`. 이때도 앱은 뜨고 `/health`는 200이다.
- 엔진은 있지만 요청 처리 중 DB에 접속할 수 없거나 DB 오류가 나면 그 요청은 `503 {"error": "unavailable"}`. 문자를 보내지 않는다.
- 시작할 때 준비에 실패한 앱에서는 `503`이 요청 검사(400)와 인증 검사(401)보다 먼저다. 준비된 앱에서 처리 중 DB 오류로 내는 `503`은 DB를 거치는 요청에만 해당한다. DB를 거치기 전에 400/401로 끝나는 요청은 그대로 400/401이다.

## 공통

- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_phone`, `invalid_code`, `invalid_state`, `invalid_body`, `too_many_requests`, `unauthorized`, `forbidden`, `unavailable`. (`invalid_state`, `invalid_body`는 카카오 엔드포인트만 쓴다.)
- 요청 검사 순서(`/auth/otp/*`): ① 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_phone` ② `phone` 문제면 `400 invalid_phone` ③ (verify만) `code` 문제면 `400 invalid_code`. 앞 단계에서 걸리면 뒤는 보지 않는다. `phone`과 `code`가 둘 다 틀리면 `invalid_phone`이다.
- `429` 응답은 `Retry-After` 헤더(정수 초, 1 이상)를 가진다. 값은 그 제한이 풀리는 시각까지 남은 초를 올림한 값이다. 제한이 여러 개 동시에 걸리면 그중 가장 늦게 풀리는 시각을 기준으로 한다(모든 제한이 풀려야 수락되므로).
- 응답 본문·헤더·로그(모든 로거, 모든 레벨)에 다음이 나오지 않는다: 번호 원문(E.164, 입력 형식 모두), 인증번호, 세션 토큰. 예외는 둘: 웹 요청이 아닌 `/auth/otp/verify` 성공 응답의 `token` 필드, 웹 요청인 `/auth/otp/verify` 성공 응답의 세션 쿠키 `Set-Cookie`(아래 "웹 세션"). 둘 다 그때 발급한 세션 토큰이다. 로그에는 어느 경우에도 없다(요청 쿠키 값 포함). 번호가 필요하면 `mask_phone` 결과만 쓴다.
- DB 어느 테이블의 어느 열에도 인증번호 원문과 세션 토큰 원문이 저장되지 않는다(둘 다 해시로만 저장). 번호 원문도 저장되지 않는다(`users.phone_enc` 암호문과 `phone_hash`만).
- 카카오 값(#30, 아래 "카카오 로그인"에서 정의하는 **카카오 값**: 인가 코드, state, 카카오 액세스·리프레시·ID 토큰, 카카오 회원번호(10진수 표기), `users.kakao_hash` 값, `KAKAO_CLIENT_SECRET` 값)은 다음 규칙을 따른다.
  - 로그(모든 로거, 모든 레벨)에 나오지 않는다. `KAKAO_REST_API_KEY` 값도 로그에 나오지 않는다.
    - 명확화(#30 test-designer 모호점 1·3, 12-09 PM): 예외 하나. `users.kakao_hash` 값은 `sqlalchemy.*` 로거의 DEBUG 기록(쿼리 파라미터)에는 나올 수 있다. 앱은 그 로거를 DEBUG로 켜지 않는다(운영 기본 WARNING). 그 밖의 카카오 값은 이 예외도 없다. state 쿠키 값(`__Host-kakao_state`, 요청·응답 모두)도 로그에 나오지 않는다(요청 쿠키 값을 남기지 않는다는 위 규칙과 같다).
  - 응답 본문·헤더에 나오지 않는다. 예외는 둘: `POST /auth/kakao/start` 성공 응답의 `authorize_url` 안 `state`와 `client_id`(REST API 키), 그리고 같은 응답의 state 쿠키 `Set-Cookie`(아래 "state 쿠키").
  - DB 어느 테이블의 어느 열에도 저장되지 않는다. 예외는 `users.kakao_hash` 하나다(ADR 0011).
  - 서버는 카카오 토큰을 요청이 끝난 뒤 들고 있지 않는다(DB, 앱 메모리, 파일 모두). (11-18 로그인, Apple 5.1.1(v))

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
  - 번호당 횟수: 이 번호로 수락된 요청이 지금 시각 기준 직전 3600초 안에 이미 10번 있으면 `429`. 직전 86400초 안에 이미 20번 있으면 `429`. (창은 `[now - 창, now)`가 아니라 `(now - 창, now]`로 센다: 정확히 창 길이만큼 지난 요청은 세지 않는다.)
  - 번호 잠금 중(아래 "연속 실패 잠금")이면 `429`.
  - `429`이면 문자를 보내지 않고, 이전 인증번호도 무효로 만들지 않는다. 거절된 요청은 횟수에 세지 않는다.
  - 문자 발송 실패: `sms_sender.send`가 예외를 올리면 `503 {"error": "unavailable"}`. 이 요청은 **수락으로 센다**: 새 인증번호는 발급된 것으로 보고(이전 인증번호는 무효), 다시 받기 간격과 시간당·하루 횟수에 들어간다. 그래서 60초 안의 다음 요청은 `429`다. 발송 실패를 핑계로 문자를 무제한 보내게 하지 않기 위해서다. 응답과 로그에 번호 원문, 인증번호, 문자 본문, 예외 메시지를 넣지 않는다(예외 종류 이름은 로그에 남겨도 된다).
- 같은 응답: 이 번호로 계정이 있든 없든 성공 응답(상태 코드, 본문)이 같다.

### `POST /auth/otp/verify`

- 인증: 필요 없음
- 요청: `{"phone": str, "code": str}`
- 성공: `200 {"token": str, "expires_at": str, "user": {"id": str, "phone": str, "login_method": "phone"}, "is_new_user": bool}`
  - 이 번호의 **유효한** 인증번호와 `code`가 같으면 성공. 유효하다 = 가장 최근에 발급됐고, 발급 시각부터 180초 **미만**이 지났고, 아직 성공에 쓰이지 않았고, 틀린 시도가 5번 미만이다.
  - 그 인증번호는 즉시 무효가 된다(같은 `code`로 다시 확인하면 `400 invalid_code`).
  - 이 번호의 연속 실패 수를 0으로 되돌린다.
  - `phone_hash`가 같은 계정이 없으면 계정을 만든다(`phone_enc`, `phone_hash` 저장) → `is_new_user: true`. 있으면 그 계정 → `false`. 같은 번호는 항상 같은 계정이다.
  - `token`: 새 세션 토큰. URL-safe 문자열, 32바이트 이상 암호학적 난수에서 만든다(무작위성 256비트 이상). 매번 다르다.
  - `expires_at`: 발급 시각 + 30일. ISO 8601, UTC 오프셋 포함. 초 미만 자리는 있어도 없어도 된다(있으면 정확해야 하고, 없으면 내림한 값이다). 실제 만료 판단은 발급 시각 + 30일 정확한 값으로 한다.
  - `user.id`: 계정 UUID 문자열. `user.phone`: `mask_phone(e164)`. `user.login_method`: 언제나 `"phone"`(#30, 아래 "계정 모양").
  - 웹 요청(아래 "웹 세션")이면 본문은 `200 {"expires_at": str, "user": {...}, "is_new_user": bool}`이다. **`token` 키가 없다.** 대신 응답에 세션 쿠키 `Set-Cookie`가 하나 있다(값 = 그때 발급한 세션 토큰). 그 밖은 위와 같다. 웹 요청이 아니면 `Set-Cookie`가 없다.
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

- 인증: `Authorization: Bearer <token>`. 스킴 이름은 대소문자를 가리지 않는다(`bearer`, `BEARER`도 된다, RFC 7235). 스킴과 토큰 사이는 공백 하나 이상. 또는 세션 쿠키(아래 "웹 세션" 인증 출처 규칙).
- 성공: `200 {"user": {"id": str, "phone": str | null, "login_method": "phone" | "kakao"}}`. 규칙은 아래 "계정 모양"(#30).
- 오류: 헤더도 쿠키도 없음, 헤더 형식이 다름, 모르는 토큰, 만료된 토큰, 로그아웃한 토큰 → `401 {"error": "unauthorized"}` + `WWW-Authenticate` 헤더(값은 정확히 `Bearer`). 어느 경우인지 응답으로 구분할 수 없다.
- 세션 만료: `clock()`이 `expires_at` 이상이면 만료. 쓰는 동안 만료 시각이 늘어나지 않는다(비활동 만료 없음, 절대 만료만).

### `POST /auth/logout`

- 인증: `/auth/me`와 같다(Bearer 또는 세션 쿠키).
- 성공: `204` (본문 없음). 그 토큰은 즉시 무효가 된다. 같은 계정의 다른 세션은 그대로다. 응답에 쿠키 지우기 `Set-Cookie`(아래 "웹 세션")가 있다. Bearer로 보낸 요청에도 있다.
- 오류: `/auth/me`와 같은 `401`. 쿠키로 보낸 상태 바꾸는 요청이라 CSRF 검사(`403`)를 받는다.

### `GET /auth/methods` (#649, 2026-12-21 대표 승인)

- 목적: 웹이 켜진 로그인 방법의 버튼만 보이게 한다(대표 12-21 "응"). 값은 서버 설정에서 나온다. 웹 빌드 설정으로 정하지 않는다.
- 인증 없음. 세션 쿠키·`Authorization`이 있어도, 틀려도, 만료됐어도 결과가 같다(`401`이 없다). `GET`이라 CSRF 검사가 없다. 웹 요청의 CORS·`Cache-Control: no-store`는 아래 "웹 세션"을 따른다.
- 성공: 언제나 `200 {"phone": bool, "kakao": bool}`. 키는 정확히 이 둘이다. (`ORIGIN_SECRET` 검사의 `404`는 아래 "기본 주소 직접 접근 막기" 그대로다. #649 모호점 7, PM 12-21)
  - `phone`은 `POST /auth/otp/request`가 준비 실패 `503`을 주지 않는 상태일 때만 `true`다. 즉 발송기가 있고(위 "실행 환경": `sms_sender`를 주었거나 `SMS_SENDER`에서 발송기를 만듦), 시작할 때 DB 엔진과 번호 암호화 준비가 끝났을 때다. 그 밖은 `false`다.
  - `kakao`는 카카오 엔드포인트가 준비 실패 `503`을 주지 않는 상태일 때만 `true`다. 즉 카카오 켜짐(`kakao_client`를 주었거나 `KAKAO_*` 세 값이 맞음)이고, 시작할 때 DB 엔진과 번호 암호화 준비가 끝났을 때다. 그 밖은 `false`다.
  - 값은 시작할 때(lifespan) 정해지고 앱이 도는 동안 바뀌지 않는다. 요청 처리 중 DB 오류, 문자 발송 실패, 카카오 `5xx`는 이 값을 바꾸지 않는다(그것은 각 엔드포인트의 `503`이다).
- 이 엔드포인트는 DB에 접속하지 않고, 문자를 보내지 않고, 카카오를 부르지 않는다. DB에 접속할 수 없어도 위 규칙대로 `200`이다.
- 이 요청의 응답과 이 요청을 처리하며 남기는 로그에 설정 값(`SMS_SENDER`, `SOLAPI_*`, `KAKAO_*`의 값)과 꺼진 이유가 나오지 않는다. 시작할 때의 기록은 위 "실행 환경"을 따른다(변수 이름은 남을 수 있고 값은 남지 않는다). 행동 이벤트를 남기지 않는다. (#649 모호점 8, PM 12-21)
- 운영 규칙(계약 밖, `docs/ops/deploy.md`): 카카오는 한 번 켜면 끄지 않는다. 끄면 카카오 계정은 다시 들어올 수 없다(계정 합치기 없음).

### 계정 모양 (`user`, #30)

- `user`가 실리는 응답(`POST /auth/otp/verify`, `POST /auth/kakao/login`, `GET /auth/me`)의 `user`는 키가 정확히 `id`, `phone`, `login_method` 셋이다.
- **로그인 방법**: 계정마다 하나다. `users.kakao_hash`가 있으면 `"kakao"`(**카카오 계정**), 없으면 `"phone"`(**번호 계정**)이다. 한 계정이 둘 다 가지지 않는다(아래 "데이터" CHECK).
- 번호 계정의 `phone`은 `mask_phone(e164)`이다. 카카오 계정의 `phone`은 `null`이다.
- `phone_hash`와 `kakao_hash`가 둘 다 없는 계정의 응답은 정하지 않는다. API로는 생기지 않는다(직접 DB에 쓴 행만).
- 응답 어디에도 카카오 회원번호와 `kakao_hash`가 없다.

## 카카오 로그인 (#30, 웹)

흐름: 웹이 `POST /auth/kakao/start`로 카카오 주소를 받는다 → 그 주소로 전체 페이지 이동 → 카카오가 `KAKAO_REDIRECT_URI`(웹 주소)로 돌려보낸다 → 웹이 받은 `code`와 `state`를 `POST /auth/kakao/login`으로 보낸다 → 서버가 카카오에 확인해 회원번호를 얻고 계정을 찾거나 만든다 → 세션 쿠키. 화면은 flows 4절.

### 근거: Kakao Developers 문서 (backend-dev 2026-12-08 확인)

출처 A = https://developers.kakao.com/docs/ko/kakaologin/rest-api, B = https://developers.kakao.com/docs/ko/kakaologin/trouble-shooting, C = https://developers.kakao.com/docs/ko/kakaologin/common, D = https://developers.kakao.com/docs/ko/kakaologin/utilize, E = https://developers.kakao.com/docs/ko/kakaologin/android. Context7(`/websites/developers_kakao_ko`)로 읽었다. 카카오가 문서를 바꾸면 이 표부터 다시 확인한다.

| 사실 | 확인 | 출처 |
|---|---|---|
| 인가 코드 요청은 `GET https://kauth.kakao.com/oauth/authorize?response_type=code&client_id=${REST_API_KEY}&redirect_uri=${REDIRECT_URI}`다 | 확인 | A "인가 코드 요청" |
| 결과는 `302`로 `redirect_uri`에 `GET`으로 온다. 쿼리는 `code`, `error`, `error_description`, `state`(요청 때 준 값과 같은 값)다 | 확인 | A "인가 코드 요청 > 응답" |
| 요청 쿼리 이름 `state` | 응답 표의 설명("요청 시 전달한 `state` 값과 동일한 값")으로 확인. 요청 파라미터 표는 이번에 읽지 못했다 | A |
| 사용자가 취소하면 `error=access_denied&error_description=User%20denied%20access`로 돌아온다 | 확인 | A "로그인 취소" |
| 토큰 받기는 `POST https://kauth.kakao.com/oauth/token`, `Content-Type: application/x-www-form-urlencoded;charset=utf-8`, 본문 `grant_type=authorization_code`, `client_id`, `redirect_uri`(인가 요청과 같은 값), `code`, `client_secret`(앱에서 켜면 필수)이다 | 확인 | A "POST /oauth/token" |
| 토큰 응답에 `access_token`, `refresh_token`, `expires_in`, `refresh_token_expires_in`, `token_type`, `scope`가 있다(OpenID Connect를 켜면 `id_token`도) | 확인 | A |
| 같은 인가 코드를 두 번 쓰거나, 만료됐거나, 없는 코드면 `KOE320` `invalid_grant`다(인가 코드는 한 번만 쓰이고 만료가 있다) | 확인 | B "액세스 토큰" |
| `redirect_uri`가 인가 요청과 다르면 `KOE303` `invalid_grant`, `client_secret`이 빠지거나 틀리면 `KOE010` `invalid_client`, 토큰 요청 수 제한을 넘으면 `KOE237` `invalid_request`다 | 확인 | B |
| 토큰 오류 응답의 HTTP 상태 코드와 JSON 키 이름(`error`, `error_code`) | 미확인. 이 계약은 "`2xx`가 아니고 JSON 객체의 `error`가 `invalid_grant`"로만 코드 거절을 판단한다(가정) | — |
| 인가 코드의 유효 시간(초·분) | 미확인. 만료가 있다는 것만 확인 | B |
| 사용자 정보는 `GET/POST https://kapi.kakao.com/v2/user/me`, `Authorization: Bearer ${ACCESS_TOKEN}`이다 | 확인 | A "GET/POST /v2/user/me" |
| `/v2/user/me` 응답의 회원번호 키 이름 `id` | 미확인(응답 표를 이번에 읽지 못했다. 지식 기준) | — |
| 회원번호는 `Long`(64비트 정수)이다 | 확인: 연결 끊기의 `target_id`(Long), 응답 `id`(Long) | A "POST /v1/user/unlink" |
| 연결 끊기는 `POST https://kapi.kakao.com/v1/user/unlink`다. 액세스 토큰(`Authorization: Bearer`) 또는 서비스 앱 어드민 키(`Authorization: KakaoAK ${SERVICE_APP_ADMIN_KEY}` + `target_id_type=user_id` + `target_id`)로 부른다. 성공은 `200 {"id": <회원번호>}`다. 동의를 철회하고 토큰을 폐기한다 | 확인 | A, C |
| "서비스는 **반드시 탈퇴 과정에 연결 해제 요청을 포함**해 앱과 사용자의 연결을 끊어야 합니다" | 확인(flows Q12-30b의 답: 필수) | C "회원 탈퇴 > 서비스의 탈퇴 절차" |
| 위 문서의 그림 순서는 연결 해제 → 결과 받음 → 회원 탈퇴다. 이 순서가 필수인지 | 미확인. 문장은 "포함"만 요구한다(해석) | C |
| 연결 해제 웹훅이 있다 | 확인. 12/25에는 쓰지 않는다 | D |
| 로그인 화면 다시 띄우기: Android SDK의 `Prompt.LOGIN` | 확인. REST 인가 요청의 `prompt=login`은 미확인 | E |
| 회원번호가 앱마다 다른지, 연결을 끊고 다시 연결하면 같은 회원번호인지 | 미확인 | — |
| 동의항목 없이(회원번호만) 로그인할 수 있다 | `requirements/login-methods.md`(11-18 확인). 이번에 다시 읽지 않았다 | — |

### 테스트 이음새

- 서버는 카카오를 `app.kakao.KakaoClient`(server-foundation "`app.kakao`")로만 부른다. 인수 테스트는 `create_app(kakao_client=<가짜>)`로 넘긴다. 가짜가 정하는 것:
  - `authorize_url(state)`: 돌려줄 주소. 서버는 받은 `state`를 기록할 수 있다.
  - `login(code)`: `KakaoLogin(user_id=<회원번호>, access_token=<토큰>)`을 돌려주거나, `KakaoCodeRejected` 또는 `KakaoError`(또는 그 밖의 예외)를 올린다.
  - `unlink(access_token)`: 부른 인자를 기록하거나 예외를 올린다(accounts-delete 계약).
- 테스트는 가짜가 받은 인자(`state`, `code`, 토큰)와 부른 횟수로 "카카오를 부르지 않는다" 문장을 확인한다.
- 회원번호 저장 값은 `PhoneCrypto.kakao_hash(<회원번호>)`(server-foundation)로 계산해 대조한다.
- 실제 카카오 HTTP 호출(`KakaoApi`)은 `httpx.MockTransport`로 server-foundation 문장을 확인한다(솔라피와 같다).

### 데이터

- `users.kakao_id`를 `users.kakao_hash`로 이름을 바꾼다(`text`, nullable, UNIQUE `uq_users_kakao_hash`). 값은 `PhoneCrypto.kakao_hash(회원번호)`, 소문자 hex 74자다(ADR 0011). 회원번호 원문과 암호문은 어디에도 두지 않는다.
- CHECK `ck_users_one_login_method`: `num_nonnulls(phone_hash, kakao_hash) <= 1`. 한 계정에 로그인 방법은 많아야 하나다.
- 한 회원번호에 계정은 많아야 하나다(UNIQUE). 번호 계정에 `kakao_hash`를 채우는 엔드포인트는 없다(계정 합치기 없음).
- 마이그레이션 `0013`(리비전 id `"0013"`, `down_revision` `"0012"`. #181이 먼저 `0011`을, #182(#172)가 먼저 `0012`를 써서 다음 번호로 바꿨다. 병렬 PR이 또 먼저 쓰면 다음 번호로):
  - 올리기: `kakao_id`가 NULL이 아닌 행이 있으면 아무것도 바꾸지 않고 실패한다(오류 문구에는 행 수만). 그 값은 앱이 쓴 적 없는 값이라 해시인지 알 수 없다.
  - 그다음 열 이름 바꾸기, UNIQUE 제약 이름 바꾸기(`uq_users_kakao_id` → `uq_users_kakao_hash`), CHECK `ck_users_one_login_method` 추가.
  - 내리기: CHECK를 지우고 이름을 되돌린다. 잃는 값은 없다(`kakao_hash` 값이 `kakao_id`에 남는다).
  - 결과 스키마에서 `alembic check`가 비어 있다.

### state 쿠키

- 이름은 정확히 `__Host-kakao_state`이다.
- 발급(`POST /auth/kakao/start` 성공): `Set-Cookie` 한 개. 속성은 `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age=600`이다. `Domain`은 없다.
- 값은 정하지 않는다(서버만 읽는다). 값에는 그때 만든 state와 목적(`login` 또는 `account_delete`)이 묶여 있다.
- **state 쿠키 지우기**: 같은 이름, 빈 값, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age=0`, `Domain` 없음.
- **state가 맞다**는 다음이 모두 참인 것이다.
  1. 요청 쿠키에 `__Host-kakao_state`가 하나 있고 비어 있지 않다.
  2. 본문의 `state`가 문자열이고, 그 쿠키를 발급한 `start` 응답의 state와 정확히 같다(값에 따라 시간이 달라지지 않는 비교).
  3. 그 `start`의 `purpose`가 이 엔드포인트의 목적과 같다(`POST /auth/kakao/login`은 `login`, `POST /me/delete/kakao`는 `account_delete`).
- 카카오 엔드포인트(`POST /auth/kakao/login`, `POST /me/delete/kakao`)는 준비 안 됨 `503`과 CSRF `403`을 뺀 모든 응답에 state 쿠키 지우기를 준다(성공, `400`, `401`, `409`, `503` 모두). 그래서 브라우저에서 state는 한 번만 쓰인다.
- 서버는 발급한 state를 기록하지 않는다(DB·메모리 없음). 지운 쿠키 값을 요청에 다시 붙이면 state는 맞는 것으로 본다. 그 요청의 인가 코드가 이미 쓰였으면 카카오가 거절한다(`400 invalid_code`). `Max-Age=600`은 브라우저가 지키고 서버는 발급 시각을 확인하지 않는다.
- 이유(로그인 CSRF 막기): 서버가 state를 만들고 HttpOnly `__Host-` 쿠키로 그 브라우저에 묶는다. 남이 만든 돌아온 주소(남의 `code`와 `state`)를 열게 해도 그 브라우저의 쿠키와 맞지 않아 `400`이다. 서명 키·DB 행이 필요 없다. 웹 탭 저장소에 둔 state 비교만으로는 서버가 확인할 수 없고 인수 테스트로 확인할 수 없다.
- 한 브라우저에 state 쿠키는 하나다. `start`를 다시 부르면 앞의 state는 맞지 않게 된다(두 탭에서 동시에 시작하면 먼저 시작한 탭은 `400 invalid_state`).

### 공통 (카카오 엔드포인트)

- 카카오 엔드포인트는 웹 요청만 받는다. 인증 출처와 상관없이 모든 요청이 CSRF 검사(아래 "웹 세션" "CSRF")를 받는다. 웹 요청이 아니면 `403 forbidden`이다. 스토어 앱의 카카오 로그인은 로드맵 9에서 따로 정한다.
- 서버는 DB 트랜잭션 안에서 카카오를 부르지 않는다. 카카오 호출이 끝난 뒤 트랜잭션을 연다.
- 카카오 호출 실패의 응답:
  - `login(code)`이 `KakaoCodeRejected`를 올리면 `400 invalid_code`(만료, 이미 씀, 없는 코드, `redirect_uri` 불일치).
  - `KakaoError`나 그 밖의 예외를 올리면 `503 unavailable`(시간 초과, 연결 실패, 카카오 `5xx`, 응답 모양이 다름, 설정 오류). 이 `503`은 `app` 로거 아래 `WARNING` 한 줄이다(외부 서비스 실패, 문자 발송 실패와 같다). 줄에는 예외 종류 이름과 `KakaoError.reason`만 있다.
  - `KakaoCodeRejected`일 때 엔드포인트는 `app` 로거에 `WARNING`을 남기지 않는다(사람이 오래 머문 코드·다시 보낸 코드는 장애가 아니다. 인증번호 틀림과 같다). `app.kakao` 로거의 한 줄(`server-foundation.md` `KakaoApi` "기록")은 그대로다. 명확화(#30 모호점 4, 12-09 PM).
  - 두 경우 모두 DB에 아무것도 쓰지 않는다.
- 레이트 리밋: 카카오 엔드포인트에는 `429`가 없다. 이유: 인가 코드는 카카오가 사람의 로그인 뒤에만 주고 한 번만 쓰인다(대입할 수 없다). 계정을 만들려면 카카오 계정이 하나씩 있어야 한다. 카카오가 토큰 요청 수를 제한한다(`KOE237`). IP별 제한은 이 계약 밖이다(범위).

### `POST /auth/kakao/start`

- 인증: 필요 없음. 세션이 있어도 보지 않는다.
- 요청: `{"purpose": "login" | "account_delete"}`. 다른 키는 무시한다.
- 검사 순서: 준비 안 됨·카카오 꺼짐 `503` → CSRF `403` → 본문이 JSON 객체가 아니거나 `purpose`가 두 값 중 하나가 아니면 `400 invalid_body`.
- 성공: `200 {"authorize_url": str}`와 state 쿠키 발급 `Set-Cookie`.
  - 서버가 state를 새로 만든다: `secrets.token_urlsafe(32)`(43자, URL-safe, 무작위성 256비트). 매번 다르다.
  - `authorize_url`은 `kakao_client.authorize_url(state)`의 값 그대로다. `KakaoApi`가 만드는 주소는 server-foundation "`app.kakao`".
  - 카카오 로그인 화면을 다시 띄우라는 값(`prompt` 등)을 붙이지 않는다. flows Q12-30a 추천 A(강제하지 않음)를 따랐다(❓ 대표 답 전, 막음 낮음). REST `prompt=login`은 미확인이다.
- DB를 읽거나 쓰지 않는다. 카카오에 HTTP 요청을 보내지 않는다(주소만 만든다).

### `POST /auth/kakao/login`

- 인증: 필요 없음. 요청에 세션 쿠키나 `Authorization`이 있어도 보지 않는다. 성공하면 새 세션을 주고, 요청에 있던 세션은 그대로 둔다.
- 요청: `{"code": str, "state": str}`. 다른 키는 무시한다.
- 검사 순서. 앞에서 걸리면 뒤는 보지 않는다:
  1. 준비 안 됨·카카오 꺼짐 `503`
  2. CSRF `403`
  3. 본문이 JSON 객체가 아니면 `400 invalid_state`
  4. state가 맞지 않으면(위 "state 쿠키") `400 invalid_state`
  5. `code`가 문자열이 아니거나, 길이가 1–512자가 아니거나, ASCII `0x21`–`0x7E` 밖의 글자가 있으면 `400 invalid_code`
  6. `clock()`이 naive면 `503`
  7. `kakao_client.login(code)`를 정확히 한 번 부른다. 실패는 위 "공통 (카카오 엔드포인트)".
  8. 트랜잭션: 회원번호로 계정을 찾거나 만들고 세션을 만든다. DB 오류면 `503`(인가 코드는 이미 쓰였다. 웹은 처음부터 다시 한다).
- 3–5에서 끝나면 카카오를 부르지 않는다.
- 성공: `200 {"expires_at": str, "user": {"id": str, "phone": null, "login_method": "kakao"}, "is_new_user": bool}`. **`token` 키가 없다.**
  - 응답에 `Set-Cookie`가 둘 있다: 세션 쿠키 발급(아래 "웹 세션" "세션 쿠키", `POST /auth/otp/verify` 웹 요청과 같은 속성·`Max-Age=2592000`)과 state 쿠키 지우기.
  - `kakao_hash(회원번호)`가 같은 계정이 없으면 계정을 만든다(`kakao_hash`만 저장, `phone_enc`·`phone_hash`·닉네임은 NULL) → `is_new_user: true`. 있으면 그 계정 → `false`. 같은 회원번호는 항상 같은 계정이다.
  - 세션은 `POST /auth/otp/verify`와 같다: 새 세션 토큰, `expires_at` = 발급 시각 + 30일, 절대 만료. 이 세션은 `GET /auth/me`, `POST /auth/logout`과 로그인이 필요한 모든 엔드포인트에서 번호 계정의 세션과 같게 동작한다.
  - 번호 계정이 있는 사람이 카카오로 로그인해도 번호 계정을 찾지 않는다(새 카카오 계정). 반대도 같다.
- 쿼리: 트랜잭션 안 SQL 문장 수는 있는 계정이면 2, 새 계정이면 3, 동시에 같은 회원번호의 새 계정이 생긴 경우 4를 넘지 않는다.
- 이벤트: `200`이면 커밋 뒤 `events-and-logs.md`의 `login_succeeded` 줄이 하나 남는다(`method: "kakao"`).

### 경계와 오류 (카카오)

- 같은 회원번호로 `POST /auth/kakao/login`이 동시에 여러 개 오면(각자 다른 `code`·state) 모두 `200`이다(`503`이 아니다). 그 회원번호의 계정은 하나이고, 정확히 하나만 `is_new_user: true`다.
- 첫 요청의 응답 뒤 쿠키 없이 같은 `code`·state를 다시 보내면 `400 invalid_state`이고 카카오를 부르지 않는다. 같은 쿠키 값을 다시 붙여 보내면 카카오를 부르고, 카카오가 코드를 거절하면(`KakaoCodeRejected`) `400 invalid_code`다.
- `start(purpose="account_delete")`로 받은 state로 `login`을 보내면 `400 invalid_state`이고 카카오를 부르지 않는다. 반대도 같다(accounts-delete 계약).
- state 쿠키 없이, 또는 다른 `start`의 state로 보내면 `400 invalid_state`이고 카카오를 부르지 않는다.
- 웹 요청이 아니거나 `Origin`이 허용 출처가 아니면 `403`이고, 카카오를 부르지 않고, state 쿠키를 지우지 않는다.
- 카카오가 준 회원번호가 1 미만이거나 2^63−1을 넘으면 `KakaoApi`가 `KakaoError("bad_response")`를 올린다 → `503`.
- 계정을 지운 뒤 같은 회원번호로 로그인하면 새 계정이다(`is_new_user: true`, 다른 `user.id`).

## 웹 세션 (쿠키, CSRF, CORS, 캐시 — #80, 2026-12-06 대표 승인)

설계: `docs/architecture/web-client-auth.md` 2·5절. 웹은 API와 같은 사이트(`retrospect.dogu.im` / `api.retrospect.dogu.im`)다.

### 웹 요청

- 요청에 `X-Client` 헤더가 있고 값이 정확히 `web`이면(대소문자 구분, 앞뒤 공백 없음) **웹 요청**이다. 그 밖의 값이나 헤더가 없으면 웹 요청이 아니다.

### 세션 쿠키

- 이름은 정확히 `__Host-session`이다.
- 발급(`POST /auth/otp/verify` 웹 요청 성공, `POST /auth/kakao/login` 성공): 세션 쿠키 `Set-Cookie` 한 개(카카오 로그인은 state 쿠키 지우기가 하나 더 있다). 속성은 `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age=2592000`(발급 시각부터 `expires_at`까지의 초, 30일)이다. `Domain` 속성은 없다. 값은 세션 토큰 그대로다.
- 지우기: 같은 이름, 빈 값, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age=0`, `Domain` 없음. 이것을 "쿠키 지우기"라고 부른다.
- 쿠키 지우기를 주는 때: `POST /auth/logout` `204`, accounts-delete `POST /me/delete` `204`·`POST /me/delete/kakao` `204`(어느 쪽이든 인증 출처와 상관없이), 그리고 인증 출처가 쿠키인 요청이 `401`일 때. `403`과 그 밖의 응답에는 세션 쿠키 `Set-Cookie`가 없다(state 쿠키는 위 "state 쿠키").

### 인증 출처 (로그인이 필요한 모든 엔드포인트: 이 계약, seasons, answers, accounts-delete)

1. `Authorization` 헤더가 있으면 출처는 **Bearer**다. 지금까지의 규칙 그대로이고 쿠키는 보지 않는다(헤더 형식이 틀리면 쿠키가 맞아도 `401`).
2. `Authorization` 헤더가 없고 요청 쿠키에 `__Host-session`이 있으면 출처는 **쿠키**다. 그 값을 세션 토큰으로 본다. 값이 비었거나 모르는·만료된·로그아웃한 토큰이면 `401`(Bearer와 같은 본문과 `WWW-Authenticate: Bearer`, 그리고 쿠키 지우기).
3. 둘 다 없으면 지금처럼 `401`(쿠키 지우기 없음).
- 쿠키 출처에서도 인증 순서(준비 안 됨 `503` → 헤더·쿠키 `401` → naive 시계 `503` → 세션 조회)는 Bearer와 같다. 단 아래 CSRF `403`이 준비 안 됨 `503` 바로 뒤에 온다.
- 로그인이 필요 없는 엔드포인트(`GET /invites/{code}` 등)는 쿠키를 인증에 쓰지 않는다. 예외: `GET /invites/{code}`는 `events-and-logs.md` `invite_opened`의 `signed_in` 값을 위해 `Authorization` 헤더나 `__Host-session` 쿠키가 **있는지만** 본다(세션 조회 없음, 응답에 영향 없음, 대표 선택 12-06).
- 요청에 `__Host-session` 쿠키가 둘 이상인 경우는 정하지 않는다.
- 구현용 이름 `app.features.auth.web_session`(인증 출처 판단, CSRF 검사, 쿠키 발급·지우기 헬퍼, #46 구조)은 auth 기능 안에서 쓰고, 기능 밖(accounts의 계정 삭제)은 `app.features.auth`가 내보내는 `clear_session_cookie`만 쓴다. 동작은 이 절의 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.

### CSRF

- 다음 요청은 **CSRF 검사**를 받는다.
  1. 인증 출처가 쿠키이고 메서드가 `POST`, `PUT`, `PATCH`, `DELETE`인 요청(로그인이 필요한 모든 엔드포인트).
  2. 웹 요청인 `POST /auth/otp/request`, `POST /auth/otp/verify`.
  3. 카카오 엔드포인트의 모든 요청(`POST /auth/kakao/start`, `POST /auth/kakao/login`, `POST /me/delete/kakao`. 웹 요청이 아니어도, Bearer 출처여도, #30).
- 통과 조건: `Origin` 헤더 값이 허용 출처(아래 "허용 출처") 중 하나와 정확히 같고(대소문자 구분), 웹 요청이다. `Origin`이 없거나 `null`이거나 목록에 없거나, `X-Client: web`이 없으면 `403 {"error": "forbidden"}`.
- `403`이면 DB에 아무것도 쓰지 않고 문자를 보내지 않고 카카오를 부르지 않는다. 인증번호 요청·시도 횟수, 연속 실패 수에도 들어가지 않는다. 세션도 그대로다.
- 순서: 준비 안 됨 `503`(발송기 없음 `503` 포함) → CSRF `403` → 그 뒤 그 엔드포인트의 지금 순서(`400`, `401`, naive 시계 `503`, 세션 조회, `429` …).
- Bearer 출처 요청과 웹 요청이 아닌 `/auth/otp/*`는 CSRF 검사를 받지 않는다(지금과 같다). 카카오 엔드포인트는 예외다(위 3).
- `GET` 요청은 어느 엔드포인트에서도 상태를 바꾸지 않는다.

### 요청한 계정 확인 (`X-Account`, #755, 2026-12-26 대표 승인)

이유: 쿠키는 탭끼리 함께 쓴다. A의 화면이 계정이 B로 바뀐 것을 모르면, A가 누른 요청이 B의 쿠키로 나간다(재현: `web/tests/acceptance/unnoticed-account-switch/`). 웹의 확인과 요청 사이에는 늘 틈이 있어서 서버가 한 요청 안에서 견준다.

- 헤더 `X-Account`의 값은 요청을 만든 화면이 아는 계정 id다(`GET /auth/me`의 `user.id`와 같은 글자).
- 대상: 로그인이 필요한 엔드포인트의 `POST`, `PUT`, `PATCH`, `DELETE`. 인증 출처(쿠키, Bearer)와 상관없다. `/auth/*`와 `GET`은 이 헤더를 보지 않는다.
- 헤더가 없으면 지금과 같다(옛 웹이 그대로 동작한다).
- 헤더가 있고 세션의 계정 id와 정확히 같으면 지금과 같다.
- 헤더가 있고 다르면(빈 값, id 꼴이 아닌 값 포함) `409 {"error": "account_changed"}`다. 앱은 HTTP 서버가 넘긴 값을 다듬지 않고 비교한다(대문자, 앱까지 온 앞뒤 공백은 다른 값. HTTP 서버가 앞뒤 공백을 먼저 지울 수 있다). 헤더가 둘 이상이면 값이 맞아도 `409`다(명확화, 12-26 PM).
- `409 account_changed`이면 DB에 아무것도 쓰지 않는다. 문자를 보내지 않고 카카오를 부르지 않는다. 횟수·변경권도 줄지 않는다. 세션은 그대로고, 응답에 세션 쿠키 `Set-Cookie`가 없다. `POST /me/delete/kakao`는 이 `409`에도 state 쿠키를 지운다(위 "state 쿠키" 그대로. 명확화, 12-26 PM).
- 순서: CSRF `403`과 본문 `400`은 지금 자리 그대로다(지금 `401`보다 앞인 `400`은 `400`, 뒤인 `400`은 `409`가 먼저다). 세션 `401` 바로 뒤, 그 엔드포인트의 나머지 판정(`404`, `409`, `429` …)보다 먼저다. 그래서 세션이 없거나 만료됐으면 `401`이다.
- `X-Account` 값과 계정 id는 이 거절의 응답 본문과 로그에 나오지 않는다.
- 사전 요청의 `Access-Control-Allow-Headers`에 `X-Account`가 들어간다.
- 배포 순서: 서버가 먼저, 웹이 나중이다. 웹이 이 헤더를 보내기 시작한 뒤 서버를 이 기능 앞 판으로 되돌리면 사전 요청이 막혀 웹의 쓰기가 모두 실패한다. 되돌릴 때는 웹을 먼저 되돌린다.

### 허용 출처 (`WEB_ORIGINS`, server-foundation "실행 환경")

- `create_app()`이 불릴 때 환경 변수 `WEB_ORIGINS`를 한 번 읽는다. 쉼표(`,`)로 나누고 각 항목의 앞뒤 ASCII 공백류(U+0020, 탭 U+0009, U+000A, U+000D — `SMS_SENDER`와 같다)를 지운다.
- 항목마다 아래 중 하나와 정확히 맞아야 한다(전부 소문자):
  - `https://<호스트>` 또는 `https://<호스트>:<포트>`. 호스트는 `a`–`z`, `0`–`9`, `-`, `.`만.
  - `http://localhost`, `http://127.0.0.1`(각각 `:<포트>`를 붙여도 된다). 포트는 ASCII 숫자 1–5자리.
- 하나라도 맞지 않는 항목(빈 항목, `*`, 경로·끝 `/`, 대문자, 다른 스킴 포함)이 있으면 **목록 전체를 빈 목록으로 본다**. 이때 `WARNING` 한 줄을 남기고 값은 남기지 않는다. 앱은 뜬다.
- 없거나, 비었거나, 공백류뿐이면 빈 목록이다(경고 없음). 빈 목록이면 CSRF 검사를 받는 요청은 모두 `403`이다.

### CORS

- 요청의 `Origin`이 허용 출처면, 응답에 `Access-Control-Allow-Origin: <그 Origin 값>`, `Access-Control-Allow-Credentials: true`가 있다. 사전 요청이 아닌 응답의 `Access-Control-Expose-Headers`에는 `Retry-After`와 `X-Request-Id`가 들어 있다(`events-and-logs.md` "요청 id").
- 사전 요청(`OPTIONS` + `Access-Control-Request-Method`)이고 `Origin`이 허용 출처이며 요청한 메서드·헤더가 아래 목록 안이면: 상태 `200`, `Access-Control-Allow-Methods`에 `GET`, `POST`, `PUT`, `PATCH`, `DELETE`가, `Access-Control-Allow-Headers`에 `Authorization`, `Content-Type`, `X-Client`가 모두 들어 있다(대소문자 구분 없이 비교). `Access-Control-Max-Age`는 `600`.
- `Origin`이 허용 출처가 아니면(사전 요청 포함) 응답에 `Access-Control-Allow-Origin`, `Access-Control-Allow-Credentials` 헤더가 없다. 사전 요청이 아닌 요청은 CORS와 상관없이 그 엔드포인트 규칙대로 처리한다(CORS는 인증이 아니다. 상태를 바꾸는 쿠키 요청은 CSRF가 막는다).
- `Access-Control-Allow-Origin` 값이 `*`인 응답은 없다.
- 정하지 않는 것: 허용 출처가 목록 밖의 메서드·헤더를 묻는 사전 요청, `Origin` 없는 `OPTIONS`의 상태 코드와 헤더(브라우저가 막는다). `Vary`에 `Origin`이 더 있는 것(`Origin` 없는 요청의 응답 포함)은 허용한다.
- `Origin` 헤더가 있는 요청의 응답(사전 요청 포함)은 `Vary` 헤더 값에 `Origin`이 들어 있다.

### 기본 주소 직접 접근 막기 (`ORIGIN_SECRET`, #80 Worker, 2026-12-06 대표 승인)

API는 Cloudflare Worker(`api.retrospect.dogu.im`, `docs/ops/domain.md`)를 거쳐서만 받는다. Worker는 요청에 헤더 `X-Origin-Secret`을 붙인다.

- `create_app()`이 불릴 때 환경 변수 `ORIGIN_SECRET`을 한 번 읽는다. 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운다.
  - 없거나, 비었거나, 공백류뿐이면 **검사하지 않는다**(로컬·테스트).
  - 남은 값이 ASCII 영문·숫자·`-`·`_`만으로 된 32자 이상이면 그 값이 **비밀값**이다.
  - 그 밖(31자 이하, 다른 글자)이면 **막는 쪽**이다: 아래 검사에서 어떤 헤더 값도 맞지 않는 것으로 본다. 이때 `WARNING` 한 줄을 남기고 값은 남기지 않는다. 앱은 뜬다.
- 검사하는 경우, `/health`를 뺀 모든 요청(사전 요청, `/health/db`, 없는 경로 포함)은 HTTP 서버(uvicorn)가 앱에 넘긴 헤더 `X-Origin-Secret` 값이 비밀값과 정확히 같아야 한다. 앱은 앞뒤 공백을 지우지 않고 비교한다. HTTP 서버가 값의 앞뒤 공백을 먼저 지울 수 있는데(HTTP 규칙), 이것은 우회가 아니다: 통과하려면 비밀값 자체를 알아야 한다. 없거나 다르면 `404 {"error": "not_found"}`이다.
  - 이 `404`는 모든 검사(준비 안 됨·발송기 없음 `503`, CSRF `403`, `400`, `401` …)보다 먼저다. 요청을 처리하지 않는다: DB에 쓰지 않고 문자를 보내지 않는다.
  - 이 `404` 응답에는 `Access-Control-Allow-Origin`, `Access-Control-Allow-Credentials`, 세션 쿠키 `Set-Cookie`가 없다. `X-Request-Id`는 있다(`events-and-logs.md`). 요청 로그 줄은 남지 않는다.
  - 비교는 값에 따라 시간이 달라지지 않는 방식(`hmac.compare_digest`)으로 한다(테스트하지 않음).
- `/health`는 언제나 검사하지 않는다(Cloud Run 프로브는 헤더 없이 컨테이너로 바로 온다).
- WebSocket 연결 요청(`Upgrade: websocket`)도 같은 검사를 받는다. 비밀이 맞지 않으면 연결을 열지 않고 HTTP `404`로 거절한다(본문은 정하지 않는다). `/health` 면제는 HTTP 요청에만 적용한다. 우리 API에는 WebSocket 엔드포인트가 없다(2026-12-06 대표 결정).
- 헤더 `X-Origin-Secret` 값과 `ORIGIN_SECRET` 값은 응답 본문·헤더와 로그(모든 로거, 모든 레벨) 어디에도 나오지 않는다.

### API 문서 주소 (`API_DOCS`, #670, 2026-12-22 대표 승인)

운영에서 API 문서 주소를 열지 않는다.

- 대상 경로는 넷이다: `/docs`, `/docs/oauth2-redirect`, `/redoc`, `/openapi.json`.
- `create_app()`이 불릴 때 환경 변수 `API_DOCS`를 한 번 읽는다. 앞뒤 ASCII 공백류(U+0020, 탭, U+000A, U+000D)를 지운 값이 정확히 `on`(소문자)일 때만 네 경로를 연다(로컬 개발).
- 그 밖(없음, 빈 값, `ON`, `true`, `1` 등 다른 값)이면 네 경로는 **닫힌다**: 모든 메서드에 `404`, 본문 `{"error": "not_found"}`("기본 주소 직접 접근 막기"의 `404`와 같은 본문). 헤더는 다른 없는 경로의 `404`와 같다(`Cache-Control: no-store`, `X-Request-Id`, 허용한 출처면 CORS 헤더, 아니면 없음). 다른 없는 경로의 본문은 이 절에서 바꾸지 않는다.
- 열었을 때는 네 경로 모두 `GET`이 `200`이다. 다른 메서드의 결과는 정하지 않는다.
- "기본 주소 직접 접근 막기"의 `ORIGIN_SECRET` 검사는 그대로 먼저다. 네 경로를 열었어도 비밀이 맞지 않으면 그 `404`다.
- `app.openapi()` 함수는 `API_DOCS`와 관계없이 같은 문서를 돌려준다. 웹 타입 생성(`web/scripts/gen-api-types.mjs`)은 HTTP가 아니라 이 함수를 쓴다.
- 운영(Cloud Run)에는 `API_DOCS`를 넣지 않는다(`docs/ops/deploy.md`).

### 캐시 금지

- `/health`, `/health/db`와 사전 요청을 뺀 모든 응답(성공, `4xx`, `5xx`, 없는 경로의 `404` 포함)에 `Cache-Control: no-store`가 있다.

## 경계와 오류

- 인증번호 만료: 발급 후 179초 → 유효, 180초 → 만료.
- 다시 받기: 59초 → `429`, 60초 → 수락.
- 시간당 10번: 10번째 수락 직후 11번째는 `429`. 첫 요청에서 정확히 3600초 지나면 다시 수락(다른 제한에 걸리지 않으면).
- 하루 20번: 같은 규칙으로 86400초 창.
- 인증번호당 틀림: 4번 틀린 뒤 맞는 `code` → 성공. 5번 틀린 뒤 맞는 `code` → `400 invalid_code`.
- 연속 실패: 9번 실패 뒤 맞는 `code` → 성공(그리고 0으로). 10번째 실패 → 그 응답은 `400 invalid_code`이고, 다음 요청부터 `429`.
- 세션: 발급 후 30일 − 1초 → 유효, 정확히 30일 → `401`.
- 동시성: 같은 번호·같은 맞는 `code`로 확인 요청이 동시에 여러 개 오면 정확히 하나만 `200`이다. 그 결과 그 번호의 계정은 하나다.
- 동시성: 같은 번호로 인증번호 요청이 동시에 여러 개 오면 다시 받기 간격과 횟수 제한을 넘는 수락은 없다(문자 발송 수 = 수락 수).
- 웹 세션: 웹 로그인으로 받은 쿠키 값과 Bearer 토큰은 같은 세션 저장소를 쓴다. 쿠키 값을 `Authorization: Bearer`로 보내도 같은 세션이다. 쿠키로 로그아웃하면 그 값은 Bearer로도 `401`이다.
- 웹 세션: 쿠키 세션도 발급 후 30일 − 1초 → 유효, 정확히 30일 → `401` + 쿠키 지우기.
- 카카오 세션: 카카오 로그인 쿠키 값을 `Authorization: Bearer`로 보내도 같은 세션이다. 로그아웃·30일 만료 규칙은 번호 계정과 같다. 카카오 계정의 `GET /auth/me`는 `{"user": {"id": <그 계정>, "phone": null, "login_method": "kakao"}}`다.
- CSRF: 허용 출처 `Origin` + `X-Client: web` → 통과. 둘 중 하나만 → `403`. `Origin`이 허용 출처와 대소문자만 다름, 끝에 `/`, 포트만 다름 → `403`.

## 테스트하지 않는 것

- 실제 문자 발송(솔라피): 대표 승인 후 별도 작업. 테스트는 `SmsSender`를 흉내 낸 객체로 확인한다.
- KMS KEK 운영 경로: server-foundation과 같다.
- 인증 엔드포인트의 IP 제한·봇 차단: 운영 인프라 몫. (클라이언트 보고의 IP별 횟수는 `client-reports.md`가 정하고 테스트한다.)
- 브라우저가 쿠키·CORS를 실제로 다루는 동작(`SameSite`, `__Host-` 강제, 사전 요청 캐시): 인수 테스트는 HTTP 헤더만 확인한다. 브라우저 확인은 로컬 끝까지 테스트(#80 PR 본문)로 한다.
- 실제 카카오 서버(인가 화면, 토큰, 사용자 정보, 연결 끊기): 인수 테스트는 `KakaoClient` 가짜와 `KakaoApi` + `httpx.MockTransport`로 확인한다. 실제 카카오는 카카오 앱 설정(대표) 뒤 로컬 끝까지 테스트로 한 번 확인한다(`http://localhost` 돌아올 주소). 위 "근거"의 미확인 항목(오류 상태 코드, `id` 키, 인가 코드 유효 시간)도 이때 확인한다.
- 카카오에서 돌아온 뒤 브라우저가 `SameSite=Strict` state 쿠키를 `api.retrospect.dogu.im` 요청에 붙이는지: 로컬 끝까지 테스트와 운영 첫 배포 뒤 한 번 확인한다(가정: 카카오에서 돌아온 페이지의 같은 사이트 fetch에는 붙는다).
