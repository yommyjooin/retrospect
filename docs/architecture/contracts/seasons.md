# 시즌 계약 (시즌 생성, 내 시즌 조회, 초대 코드로 열기)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `season-create`
- 관련 요구사항: `docs/product/requirements/season-create.md`
- 관련 이슈: #19, #99(초대에 시즌 주인 닉네임), #137(공개 전 공개일 질문 문장 숨기기)
- 기반 계약: `docs/architecture/server-foundation.md` (`Season`, `Question`), `docs/architecture/contracts/auth.md` (Bearer 세션, `create_app`, `clock`)

## 범위

- 다루는 것: 시즌 만들기, 내 시즌 목록·상세, 초대 코드로 시즌 열기(로그인 없이), 초대 코드 형식, 계정당 생성 횟수 제한.
- 주인 없는 시즌(`owner_user_id`가 `NULL`, 계정 삭제로 생김)의 동작: `contracts/accounts-delete.md` "삭제 뒤의 동작".
- 질문 종류(공개 전 질문·공개 뒤 질문)는 `contracts/answers.md` "seasons 계약에 더하는 것"이 이 문서의 질문 규칙에 더해진다(이슈 #18).
- 다루지 않는 것: 시즌 수정·삭제, 초대 코드 재발급, 답 작성·시즌 요약(`contracts/answers.md`), 질문 세트 템플릿, 초대 링크의 웹 주소 형식, IP별 제한.

## 실행 환경

- 환경 변수: `DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET` (auth 계약과 같다).
- `app.main.create_app(*, sms_sender=None, clock=None, invite_code_factory: Callable[[], str] | None = None) -> FastAPI`
  - `sms_sender`, `clock`은 auth 계약과 같다. 이 계약의 모든 시간 규칙(공개일 범위, `created_at`, 생성 횟수 창)은 `clock`으로 판단한다. DB의 `now()`를 쓰지 않는다.
  - `clock`이 시간대 없는(naive) 값을 돌려주면: `POST /seasons`, `GET /seasons`, `GET /seasons/{season_id}` 모두에서 `Authorization` 헤더가 없거나 형식이 맞지 않으면 `401`이다. 형식이 맞다 = 스킴 이름이 대소문자 구분 없이 `Bearer`이고, 공백 하나 이상 뒤에 공백 아닌 글자가 1자 이상 있다(auth 계약 `GET /auth/me`와 같은 규칙). 형식이 맞는 토큰이 있으면 세션 만료 판단에 시각이 필요하므로 토큰이 맞든 틀리든 본문 검사보다 먼저 `503 {"error": "unavailable"}`이다. `GET /invites/{code}`는 형식이 맞는 코드로 시즌을 찾은 뒤 `clock`이 naive이거나 예외를 올리면 `503 {"error": "unavailable"}`이다(#137: 공개 전 공개일 질문 숨기기에 시각이 필요하다). 형식이 틀린 코드의 `404`, 없는 코드·`private` 시즌의 `404`는 `clock`과 상관없이 그대로다.
  - `invite_code_factory`는 정규형 초대 코드(아래 "초대 코드") 하나를 돌려주는 함수다. `None`이면 `app.invite_codes.generate_invite_code`를 쓴다. 테스트에서 코드 충돌을 만들 때 쓴다. 검사(400)와 생성 횟수(429)를 통과한 요청에서만 부른다. 정규형이 아닌 값을 돌려주는 경우는 정하지 않는다(믿는 입력).
- 준비 실패와 DB 오류는 auth 계약과 같다: 시작할 때 DB 엔진이나 `PhoneCrypto`가 준비되지 않으면 아래 엔드포인트는 모두 `503 {"error": "unavailable"}`이고 이 `503`이 400/401/404보다 먼저다. 그다음이 쿠키 출처의 CSRF `403`(auth 계약 "웹 세션")이고, 그 뒤 400/401/404다. 처리 중 DB 오류는 `503`이다.

## 초대 코드 (`app.invite_codes`)

- 글자 집합: Crockford Base32 32글자 `0123456789ABCDEFGHJKMNPQRSTVWXYZ`. `I`, `L`, `O`, `U`는 없다.
- 정규형: 위 글자 8개로 된 대문자 문자열(예: `K7MQXP2R`). DB에는 정규형으로 저장한다.
- 보여주는 형: `XXXX-XXXX`(정규형 앞 4글자, `-`, 뒤 4글자). API 응답의 `invite_code`는 항상 이 형이다.
- 공개 이름은 이 절에 적은 여섯 개(`ALPHABET`, `LENGTH`, `is_normal_form`, `generate_invite_code`, `normalize_invite_code`, `format_invite_code`)뿐이다. 그 밖의 이름은 밑줄로 시작하는 내부용이다.
- `ALPHABET: str` — 정확히 `"0123456789ABCDEFGHJKMNPQRSTVWXYZ"`(32글자, 이 순서). `LENGTH: int` — `8`.
- `is_normal_form(code: str) -> bool`: `code`가 정확히 `LENGTH`글자이고 모든 글자가 `ALPHABET` 안이면 `True`, 아니면 `False`. 정규화하지 않는다(소문자, `-`, `O`가 있으면 `False`). 예외를 올리지 않는다.
- `generate_invite_code() -> str`: 정규형 하나. 글자마다 32글자 중 하나를 암호학적 난수로 고르게 고른다(`secrets`). 부를 때마다 독립이다.
- `normalize_invite_code(raw: str) -> str`: 입력을 정규형으로 바꾼다.
  1. `-`, ASCII 공백(U+0020), 탭(U+0009)을 모두 지운다(위치와 개수 상관없음).
  2. ASCII 소문자를 대문자로 바꾼다.
  3. `O` → `0`, `I` → `1`, `L` → `1`로 바꾼다.
  4. 결과가 글자 집합의 글자로만 된 정확히 8글자가 아니면 `ValueError`. (`U`, 다른 문자, 전각 문자, 7글자·9글자는 `ValueError`.)
  - 정규형을 넣으면 그대로 나온다. 보여주는 형을 넣으면 정규형이 나온다.
- `format_invite_code(code: str) -> str`: 정규형을 보여주는 형으로. 정규형이 아니면 `ValueError`.

## 데이터 (server-foundation `Season`에 추가)

- `Season.invite_code: str` — NOT NULL, UNIQUE, CHECK로 정규형(정확히 8글자, 글자 집합 안)만 허용한다.
- ORM으로 `Season`을 만들 때 `invite_code`를 생략하면 `generate_invite_code()` 값으로 채워진다. `invite_code=None`을 명시하면 채우지 않는다(NOT NULL 위반 → `IntegrityError`).
- 마이그레이션 `0004`는 이미 있는 시즌 행마다 서로 다른 정규형 코드를 채운 뒤 제약을 건다. `downgrade`는 열과 제약을 지운다.
- 한 번 정해진 `invite_code`는 이 계약의 어떤 엔드포인트로도 바뀌지 않는다.

## 공통

- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_title`, `invalid_theme`, `invalid_questions`, `invalid_reveal_at`, `unauthorized`, `forbidden`, `not_found`, `too_many_requests`, `unavailable`.
- 인증("로그인")은 auth 계약의 `Authorization: Bearer <token>` 규칙과 같다. 세션 쿠키, CSRF `403`, CORS, 캐시 금지는 auth 계약 "웹 세션"을 따른다(#80). 실패하면 `401 {"error": "unauthorized"}` + `WWW-Authenticate: Bearer`. 어느 이유인지 구분할 수 없다.
- 시각 필드(`reveal_at`, `created_at`)는 ISO 8601 문자열이고 UTC 오프셋(`Z` 또는 `±HH:MM`)을 포함한다. 같은 시각(instant)이면 오프셋은 달라도 된다. 마이크로초까지 같은 시각이어야 한다.
- 글자 수는 유니코드 코드 포인트 수(파이썬 `len`)로 센다. "앞뒤 공백 제거"는 파이썬 `str.strip()`(인자 없음)이다.
- "U+0000이 들어 있으면 안 된다"는 규칙이 있는 모든 필드(`title`, `theme`, `questions` 항목)에는 짝이 없는 서로게이트(U+D800–U+DFFF, JSON의 `"\ud800"` 같은 이스케이프)도 들어 있으면 안 된다. 어기면 그 필드의 `400` 오류 코드다(`503`이 아니다).

### 시즌 상세 (`SeasonDetail`)

키는 정확히 이것뿐이다:

```
{
  "id": str (UUID),
  "title": str,
  "theme": str | null,
  "object_type": "tree",
  "visibility": "private" | "link" | "public",   // 저장된 값. 이 API로 만든 시즌은 항상 "link"
  "reveal_at": str,
  "created_at": str,
  "invite_code": str ("XXXX-XXXX"),
  "questions": [{"id": str (UUID), "position": int, "text": str, "answer_phase": "before_reveal" | "after_reveal"}, ...]  // position 오름차순
}
```

### 초대 화면 시즌 (`InviteSeason`)

키는 정확히 이것뿐이다. 시즌 id, 시즌 주인의 계정 id·번호·가린 번호·`nickname_key`·사람 아이콘, 열람 범위, 답 본문, 시즌 주인이 아닌 계정의 닉네임은 없다:

```
{
  "invite_code": str ("XXXX-XXXX"),
  "title": str,
  "theme": str | null,
  "object_type": "tree",
  "reveal_at": str,
  "questions": [{"id": str (UUID), "position": int, "text": str | null, "answer_phase": "before_reveal" | "after_reveal"}, ...],  // position 오름차순. text가 null인 때는 아래
  "people_count": int,  // 함께한 사람 수(contracts/answers.md 용어). 0 이상
  "owner_nickname": str | null  // 시즌 주인의 지금 nickname(#99, 12-06 10차). 주인이 없거나(owner_user_id NULL) 주인의 nickname이 NULL이면 null
}
```

- 공개 전 공개일 질문 숨기기(#137, 12-05 대표 결정 F, flows.md C-36): 공개 전(`clock() < reveal_at`)에는 `answer_phase`가 `"after_reveal"`인 질문의 `text`가 `null`이다. 그 질문의 `id`, `position`, `answer_phase`는 그대로 준다. 공개(`clock() >= reveal_at`)부터는 `text`가 저장된 글이다. `"before_reveal"` 질문의 `text`는 공개 전후 모두 저장된 글이다. 보는 사람(로그인 여부, 시즌 주인·참여자 여부)과 상관없이 같다. 시즌 주인은 `SeasonDetail`(`GET /seasons`, `GET /seasons/{season_id}`, `POST /seasons` 응답)로 문장을 받는다. `SeasonDetail`의 `text`는 늘 저장된 글이다.
- `InviteSeason`을 주는 요청(`GET /invites/{code}`, `contracts/answers.md` `GET /invites/{code}/summary`)이 공개 전이면, 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 `"after_reveal"` 질문의 `text` 값이 없다(#137). 같은 글의 `"before_reveal"` 질문이 같은 시즌에 있으면 그 행의 글은 판정에서 뺀다.
- `owner_nickname`은 응답 시점의 `User.nickname` 값 그대로다(저장된 정리 값). 주인이 닉네임을 바꾸면 그 뒤 요청부터 새 값이 나온다.
- 시즌 주인 닉네임은 N1(남의 닉네임은 그 시즌 함께한 사람·시즌 주인에게만)의 유일한 예외다. 초대 말풍선("{주인}님이 회고에 초대했어요")에 쓴다. 로그인 전·함께하지 않은 사람에게도 준다(12-06 10차 대표 결정).

## 인터페이스

### `POST /seasons`

- 인증: 로그인
- 요청: `{"title": str, "theme": str | null (선택), "questions": [str, ...], "reveal_at": str}`. 이 밖의 키(예: `visibility`, `object_type`, `owner_user_id`, `invite_code`, `id`)는 무시한다. 무시한 키는 저장 결과에 영향이 없다.
- 검사 순서: ① 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body` ② `title` ③ `theme` ④ `questions` ⑤ `reveal_at` ⑥ 생성 횟수. 앞 단계에서 걸리면 뒤는 보지 않는다. 인증(401)은 ①보다 먼저다.
- `title`: 문자열이어야 한다. 앞뒤 공백을 제거한 값이 1–40자여야 한다. U+0000이 들어 있으면 안 된다. 어기면 `400 invalid_title`. 저장·응답은 공백을 제거한 값.
- `theme`: 키가 없거나 `null`이면 테마 없음(`null`). 문자열이면 앞뒤 공백을 제거한다. 제거한 값이 빈 문자열이면 `null`로 저장한다. 1–40자면 그 값. 41자 이상, 문자열·`null`이 아닌 타입, U+0000 포함은 `400 invalid_theme`.
- `questions`: 배열이어야 하고 길이 1–10. 항목은 문자열이거나 `contracts/answers.md`의 질문 객체다. 문자열 항목(객체는 `text`)은 앞뒤 공백을 제거한 값이 1–200자이고, U+0000이 없어야 한다. 하나라도 어기면 `400 invalid_questions`. 같은 글의 질문이 여러 개여도 된다. 저장할 때 배열 순서대로 `position` 1, 2, …, n을 준다. 질문 글은 공백을 제거한 값.
- `reveal_at`: `YYYY-MM-DDTHH:MM:SS`, 선택적으로 `.` 뒤 1–6자리 소수 초, 그리고 `Z` 또는 `±HH:MM` 오프셋으로 끝나는 문자열이어야 한다(대문자 `T`, `Z`). 오프셋이 없거나, 날짜만 있거나, 문자열이 아니거나, 있을 수 없는 날짜·시각(윤초 `:60` 포함)이거나, 오프셋의 시가 `00`–`23`, 분이 `00`–`59`가 아니면(예: `+24:00`, `+12:60`, `+12:99`) `400 invalid_reveal_at`. 값은 `clock() < reveal_at <= clock() + 365일`이어야 한다. 아니면 `400 invalid_reveal_at`.
- 생성 횟수: 이 계정이 만든 시즌 중 `created_at`이 `(now - 86400초, now]`에 있는 것이 이미 20개면 `429 {"error": "too_many_requests"}` + `Retry-After`(정수 초, 1 이상: 그중 가장 이른 `created_at` + 86400초까지 남은 초를 올림). 거절된 요청은 세지 않는다.
- 성공: `201 {"season": SeasonDetail}`
  - `owner_user_id`는 세션의 계정. `object_type`은 `"tree"`, `visibility`는 `"link"`, `created_at`은 `clock()`.
  - `invite_code`: `invite_code_factory()`가 준 코드. 이미 있는 시즌의 코드와 같으면 버리고 다시 부른다. 한 요청에서 최대 5번 부른다. 5번 모두 겹치면 `503 {"error": "unavailable"}`이고 아무것도 저장하지 않는다.
  - 시즌과 질문은 한 트랜잭션으로 저장한다. 어떤 이유로든 실패한 요청(400, 401, 429, 503)은 시즌도 질문도 남기지 않는다. 시즌 행을 넣은 뒤 질문 저장이 DB 오류로 실패해도 `503`이고 시즌 행은 남지 않는다.
- 동시성: 같은 계정으로 생성 요청이 동시에 여러 개 와도 24시간 창에서 수락은 20개를 넘지 않는다. 동시 요청의 응답은 `201` 또는 `429`뿐이다(경쟁 때문에 `503`이 나면 안 된다).

### `GET /seasons`

- 인증: 로그인
- 요청 쿼리(#44): `limit`(선택, 기본 `20`, `1`–`50`), `cursor`(선택, 앞 응답의 `next_cursor`). 페이지 나누기 공통 규칙은 `contracts/answers.md` "페이지 나누기"를 따른다.
- 성공: `200 {"seasons": [SeasonDetail, ...], "next_cursor": str | null}` — 세션 계정이 주인인 시즌만. `created_at` 내림차순, 같으면 `id` 문자열 오름차순. 한 번에 최대 `limit`개. 없으면 빈 배열과 `null`.
- 검사 순서: 인증 `401` → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor`.
- 쿼리 수: 페이지 하나에 4개 이하(`contracts/answers.md` "쿼리 수"). 시즌 수와 상관없다.

### `GET /seasons/{season_id}`

- 인증: 로그인
- 성공: 세션 계정이 주인이면 `200 {"season": SeasonDetail}`.
- `season_id`는 파이썬 `uuid.UUID(season_id)`가 받는 형식이면 그 UUID로 찾는다(대문자, 하이픈 없는 형식 포함).
- 오류: `season_id`가 UUID가 아님, 없는 시즌, 남의 시즌 → 모두 `404 {"error": "not_found"}`. 어느 경우인지 구분할 수 없다.

### `GET /invites/{code}`

- 인증: 필요 없음. `Authorization` 헤더가 있어도 무시한다(틀린 토큰이어도 401이 아니다). 헤더·`__Host-session` 쿠키가 있는지는 `events-and-logs.md` `invite_opened`의 `signed_in` 값에만 쓴다(세션 조회 없음).
- `code`는 URL 경로 한 조각. `normalize_invite_code`로 정규형을 만들어 찾는다(예: `/invites/k7mq-xp2r`, `/invites/K7MQXP2R`, `/invites/K7MQ%20XP2R`는 같은 시즌).
- 성공: 정규형이 같은 시즌이 있고 그 `visibility`가 `"link"` 또는 `"public"`이면 `200 {"season": InviteSeason}`.
- 오류: 형식이 틀림(`ValueError`), 없는 코드, `visibility`가 `"private"` → 모두 `404 {"error": "not_found"}`. 어느 경우인지 구분할 수 없다.
- 형식이 틀린 코드는 DB를 거치지 않고 `404`다(준비된 앱에서 DB 오류 중이어도 `404`). 형식이 맞는 코드는 DB 오류면 `503`.
- 공개일 전이든 후든 응답 모양(키)은 같다. 공개 전에는 `"after_reveal"` 질문의 `text`가 `null`이다(`InviteSeason`). 이 엔드포인트는 답 본문을 어떤 경우에도 내려주지 않는다.
- 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 시즌 주인이 아닌 계정의 `nickname`이 없고, 어떤 계정(주인 포함)의 `nickname_key`·`icon_key`도 없고, 한 행에 어떤 계정(주인 포함)의 아이콘 9개 값이 모두 함께 나오지 않는다(#76, 12-06 대표. 주인 `nickname`만 예외, #99 12-06 10차). 주인의 `nickname_key`가 주인의 `nickname`과 글자가 같으면(예: 소문자 영문·한글만인 닉네임) 그 글자는 주인 `nickname`으로 보고 판정에서 뺀다. 이때도 결과 행에 주인 `nickname_key` 열의 값을 싣는 SELECT는 없어야 한다(하위 질의 안에서만 쓰고 결과 행에 나오지 않으면 괜찮다. 판정은 그 열 값만 다른 표지로 바꿔 다시 실행했을 때 결과 행에 표지가 나오는지로 한다).
- `200`이면 `events-and-logs.md`의 `invite_opened` 이벤트 줄이 하나 남는다. 시즌 id는 이벤트 줄에만 있고 응답(`InviteSeason`)에는 그대로 없다.

## 경계와 오류

- 제목: 40자 → 성공, 41자 → `400`. 공백만 → `400`. `"  가  "` → `"가"`로 저장.
- 테마: 40자 → 성공, 41자 → `400`. `""`, `"   "` → `null`.
- 질문: 0개 → `400`, 1개·10개 → 성공, 11개 → `400`. 200자 → 성공, 201자 → `400`. 공백만인 질문 하나 → `400`.
- 공개일: `clock()`과 같음 → `400`. `clock()` + 1마이크로초 → 성공. `clock()` + 365일 → 성공. `clock()` + 365일 + 1마이크로초 → `400`.
- 생성 횟수: 20번째 → 성공, 21번째 → `429`. 첫 시즌의 `created_at`에서 정확히 86400초 지나면 다시 성공.
- 응답 본문 어디에도 시즌 주인의 번호 원문·가린 번호가 나오지 않는다(`SeasonDetail`, `InviteSeason` 모두).
- 공개일 질문 문장(#137): `InviteSeason`에서 `"after_reveal"` 질문의 `text`는 `reveal_at - 1마이크로초`에 `null`, `reveal_at`에 저장된 글. 같은 시즌의 `SeasonDetail`은 두 시각 모두 저장된 글.

## 테스트하지 않는 것

- 초대 코드 대입 공격 방어(IP 제한): 로드맵 7 운영 인프라 몫. 40비트 코드 공간의 한계는 요구사항 문서에 적어 두었다.
- `generate_invite_code`의 난수 품질 자체: 출력이 글자 집합 안이고 호출마다 달라지는지만 확인한다. `secrets` 사용은 코드 리뷰(qa-reviewer)로 확인한다.
