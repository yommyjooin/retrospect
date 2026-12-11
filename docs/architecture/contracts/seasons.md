# 시즌 계약 (시즌 생성, 내 시즌 조회, 초대 코드로 열기, 시즌 설정)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `season-create`
- 관련 요구사항: `docs/product/requirements/season-create.md`
- 관련 이슈: #19, #99(초대에 시즌 주인 닉네임), #257(시즌 목록에 답한 시즌), #137(공개 전 공개일 질문 문장 숨기기), #172(시즌 설정 보강: 누가, 질문 세트, 기본 공개 시각, 공개일 바꾸기, 로드맵 21)
- 기반 계약: `docs/architecture/server-foundation.md` (`Season`, `Question`), `docs/architecture/contracts/auth.md` (Bearer 세션, `create_app`, `clock`)

## 범위

- 다루는 것: 시즌 만들기, 내 시즌 목록·상세, 초대 코드로 시즌 열기(로그인 없이), 초대 코드 형식, 계정당 생성 횟수 제한, 시즌 만들기 선택지(질문 세트, 기본 공개 시각), 열람 범위("누가") 바꾸기, 공개일 바꾸기(#172).
- 주인 없는 시즌(`owner_user_id`가 `NULL`, 계정 삭제로 생김)의 동작: `contracts/accounts-delete.md` "삭제 뒤의 동작".
- 질문 종류(공개 전 질문·공개 뒤 질문)는 `contracts/answers.md` "seasons 계약에 더하는 것"이 이 문서의 질문 규칙에 더해진다(이슈 #18).
- 다루지 않는 것: 시즌 이름·공개일 질문 고치기, 시즌 닫기·지우기, 지난 시즌 전환 시각 바꾸기(flows.md ❓Q9-1, 공개일을 바꿀 때 주인이 바꾼 전환일은 ❓Q6-10, 1/8 전), 색 테마(운영 설정, 사용자 칸 없음, 12-06 11차), n일 챌린지 질문(로드맵 22), 초대 코드 재발급, 답 작성·시즌 요약(`contracts/answers.md`), 초대 링크의 웹 주소 형식, IP별 제한.

## 실행 환경

- 환경 변수: `DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET` (auth 계약과 같다).
- `app.main.create_app(*, sms_sender=None, clock=None, invite_code_factory: Callable[[], str] | None = None) -> FastAPI`
  - `sms_sender`, `clock`은 auth 계약과 같다. 이 계약의 모든 시간 규칙(공개일 범위, `created_at`, 생성 횟수 창)은 `clock`으로 판단한다. DB의 `now()`를 쓰지 않는다.
  - `clock`이 시간대 없는(naive) 값을 돌려주면: `POST /seasons`, `GET /seasons`, `GET /seasons/{season_id}`, `PUT /seasons/{season_id}/reveal-at`, `PUT /seasons/{season_id}/visibility` 모두에서 `Authorization` 헤더가 없거나 형식이 맞지 않으면 `401`이다. 형식이 맞다 = 스킴 이름이 대소문자 구분 없이 `Bearer`이고, 공백 하나 이상 뒤에 공백 아닌 글자가 1자 이상 있다(auth 계약 `GET /auth/me`와 같은 규칙). 형식이 맞는 토큰이 있으면 세션 만료 판단에 시각이 필요하므로 토큰이 맞든 틀리든 본문 검사보다 먼저 `503 {"error": "unavailable"}`이다. `GET /invites/{code}`는 형식이 맞는 코드로 시즌을 찾은 뒤 `clock`이 naive이거나 예외를 올리면 `503 {"error": "unavailable"}`이다(#137: 공개 전 공개일 질문 숨기기에 시각이 필요하다). 형식이 틀린 코드의 `404`, 없는 코드·`private` 시즌의 `404`는 `clock`과 상관없이 그대로다.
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
- `Season.question_set: str` (#172) — NOT NULL, CHECK로 `"year_end"`, `"n_day_challenge"`, `"relationship"`, `"custom"` 중 하나. ORM 기본값과 DB `server_default`는 `"custom"`. ORM으로 `Season`을 만들 때 `question_set`을 생략하면 `"custom"`이고, `question_set=None`을 명시하면 채우지 않는다(NOT NULL 위반 → `IntegrityError`, `invite_code`와 같다). `"n_day_challenge"`는 지금 API로는 생기지 않지만 로드맵 22를 위해 CHECK에 둔다. 마이그레이션 `0012`(리비전 id `"0012"`, `down_revision` `"0011"`. #76 3덩어리의 `0011`이 먼저 들어가 번호를 하나 미뤘다)은 이미 있는 행을 `"custom"`으로 채운다. `downgrade`는 열과 제약만 지운다(`0011` 상태로 돌아가고 다른 행·열은 그대로).
- `question_set`을 저장하는 까닭: 시즌 관리·다이어리에서 이 시즌이 어느 세트로 시작했는지 보이고, n일 챌린지(로드맵 22, 하루에 한 질문씩 열림)가 시즌마다 세트를 알아야 하며, 질문 세트별 사용을 셀 수 있다. 지금 이 값을 읽는 화면 규칙은 없다.
- 질문 보태기 마감·지난 시즌 전환 시각은 저장하지 않는다(`SeasonDetail`에서 `reveal_at`으로 계산).

### 지운 시즌 (#176, C-169b, 12-05·12-07 #169 대표 결정 "시즌을 지워도 각자의 다이어리에는 자기 답이 남는다")

- `Season.deleted_at: datetime | None` — 시간대 있는 시각, 처음에는 `NULL`. `NULL`이 아니면 **지운 시즌**이다. 마이그레이션은 `contracts/answers.md`의 `0015`.
- 지운 시즌의 시즌 행·이름·질문 행·질문 글·그 시즌의 답 행은 남는다(답이 있는 질문·시즌 행은 DB가 지우지 못하게 한다, answers 계약 "데이터"). 다이어리(다음 작업)가 지운 시즌 묶음을 그리는 바탕이다.
- 지운 시즌은 아래 어느 경로에서도 열리지 않는다(시즌 주인 포함, 어느 경우인지 구분할 수 없는 `404 not_found`): `GET /seasons/{season_id}`, `PUT /seasons/{season_id}/reveal-at`, `PUT /seasons/{season_id}/visibility`, `GET /invites/{code}`, answers 계약의 `/invites/{code}/*`. `GET /seasons` 목록에 나오지 않는다(`next_cursor`도 지운 시즌을 세지 않는다).
- 지운 시즌의 `invite_code`는 그대로 남고 다른 시즌에 다시 쓰지 않는다(UNIQUE 그대로).
- `deleted_at`을 채우는 엔드포인트(시즌 지우기)는 이 계약에 아직 없다(flows 10절, ❓Q10-12 A). 그때 무엇을 함께 지우는지(남이 보탠 질문 등, Q10-9)는 그 계약이 정한다. 한 번 채운 `deleted_at`은 이 계약의 어떤 엔드포인트로도 `NULL`이 되지 않는다.
- 계정 삭제(`contracts/accounts-delete.md`)의 "지울 시즌" 판정은 `deleted_at`과 상관없다.

## 공통

- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_title`, `invalid_theme`, `invalid_questions`, `invalid_reveal_at`, `invalid_visibility`, `invalid_question_set`, `season_revealed`, `others_answered`, `unauthorized`, `forbidden`, `not_found`, `too_many_requests`, `unavailable`.
- 인증("로그인")은 auth 계약의 `Authorization: Bearer <token>` 규칙과 같다. 세션 쿠키, CSRF `403`, CORS, 캐시 금지는 auth 계약 "웹 세션"을 따른다(#80). 실패하면 `401 {"error": "unauthorized"}` + `WWW-Authenticate: Bearer`. 어느 이유인지 구분할 수 없다.
- 시각 필드(`reveal_at`, `created_at`, `contribute_closes_at`, `past_season_at`)는 ISO 8601 문자열이고 UTC 오프셋(`Z` 또는 `±HH:MM`)을 포함한다. 같은 시각(instant)이면 오프셋은 달라도 된다. 마이크로초까지 같은 시각이어야 한다.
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
  "visibility": "private" | "link" | "public",   // 저장된 값. 이 API로는 "private" 또는 "link"만 생긴다(#172)
  "question_set": "year_end" | "n_day_challenge" | "relationship" | "custom",  // 시즌을 만들 때 고른 질문 세트(#172). 기록일 뿐 질문을 바꾸지 않는다. 이 API로는 n_day_challenge가 생기지 않는다
  "reveal_at": str,
  "contribute_closes_at": str,  // 질문 보태기 마감 = reveal_at - 72시간(#172). 저장하지 않고 reveal_at에서 계산한다
  "past_season_at": str,        // 지난 시즌 전환 시각 = reveal_at + 14일(#172). 저장하지 않고 reveal_at에서 계산한다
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
- `SeasonDetail`의 `contribute_closes_at`, `past_season_at`은 응답 시점의 `reveal_at`에서 계산한다. 공개일을 바꾸면(`PUT /seasons/{season_id}/reveal-at`) 두 값도 함께 바뀐다(12-05 Q6-7). 주인이 지난 시즌 전환 시각을 따로 정하는 기능이 생기면 `past_season_at`의 규칙은 그 계약에서 바꾼다(flows.md ❓Q6-10). 시즌 주인이 바꾸는 기능이 없는 지금은 늘 `reveal_at + 14일`이다.
- `owner_nickname`은 응답 시점의 `User.nickname` 값 그대로다(저장된 정리 값). 주인이 닉네임을 바꾸면 그 뒤 요청부터 새 값이 나온다.
- 시즌 주인 닉네임은 N1(남의 닉네임은 그 시즌 함께한 사람·시즌 주인에게만)의 유일한 예외다. 초대 말풍선("{주인}님이 회고에 초대했어요")에 쓴다. 로그인 전·함께하지 않은 사람에게도 준다(12-06 10차 대표 결정).

## 인터페이스

### `POST /seasons`

- 인증: 로그인
- 요청: `{"title": str, "theme": str | null (선택), "questions": [str, ...], "reveal_at": str, "visibility": "link" | "private" (선택), "question_set": "year_end" | "relationship" | "custom" (선택)}`. 이 밖의 키(예: `object_type`, `owner_user_id`, `invite_code`, `id`, `contribute_closes_at`, `past_season_at`)는 무시한다. 무시한 키는 저장 결과에 영향이 없다.
- 검사 순서: ① 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body` ② `title` ③ `theme` ④ `questions` ⑤ `reveal_at` ⑥ `visibility` ⑦ `question_set` ⑧ 생성 횟수. 앞 단계에서 걸리면 뒤는 보지 않는다. 인증(401)은 ①보다 먼저다.
- `title`: 문자열이어야 한다. 앞뒤 공백을 제거한 값이 1–40자여야 한다. U+0000이 들어 있으면 안 된다. 어기면 `400 invalid_title`. 저장·응답은 공백을 제거한 값.
- `theme`: 키가 없거나 `null`이면 테마 없음(`null`). 문자열이면 앞뒤 공백을 제거한다. 제거한 값이 빈 문자열이면 `null`로 저장한다. 1–40자면 그 값. 41자 이상, 문자열·`null`이 아닌 타입, U+0000 포함은 `400 invalid_theme`.
- `questions`: 배열이어야 하고 길이 1–10. 항목은 문자열이거나 `contracts/answers.md`의 질문 객체다. 문자열 항목(객체는 `text`)은 앞뒤 공백을 제거한 값이 1–200자이고, U+0000이 없어야 한다. 하나라도 어기면 `400 invalid_questions`. 같은 글의 질문이 여러 개여도 된다. 저장할 때 배열 순서대로 `position` 1, 2, …, n을 준다. 질문 글은 공백을 제거한 값.
- `reveal_at`: `YYYY-MM-DDTHH:MM:SS`, 선택적으로 `.` 뒤 1–6자리 소수 초, 그리고 `Z` 또는 `±HH:MM` 오프셋으로 끝나는 문자열이어야 한다(대문자 `T`, `Z`). 오프셋이 없거나, 날짜만 있거나, 문자열이 아니거나, 있을 수 없는 날짜·시각(윤초 `:60` 포함)이거나, 오프셋의 시가 `00`–`23`, 분이 `00`–`59`가 아니면(예: `+24:00`, `+12:60`, `+12:99`) `400 invalid_reveal_at`. 값은 `clock() < reveal_at <= clock() + 365일`이어야 한다. 아니면 `400 invalid_reveal_at`.
- `visibility`(#172, 시즌 만들기 4단계 "누가", 12-06 11차 고를 것 3): 키가 없거나 `null`이면 `"link"`. `"link"`(링크 시즌) 또는 `"private"`(혼자 시즌)이면 그 값. 그 밖의 값(`"public"`, 다른 문자열, 대소문자가 다른 값, 문자열이 아닌 타입)은 `400 invalid_visibility`. `"public"`은 둘러보기가 없어 쓰지 않는다(flows.md Q10-3).
- `question_set`(#172, 시즌 만들기 1단계 "무엇을 돌아볼까요?", 12-06 12차·13차): 키가 없거나 `null`이면 `"custom"`. `"year_end"`, `"relationship"`, `"custom"`이면 그 값. 그 밖의 값(`"n_day_challenge"` 포함, 다른 문자열, 문자열이 아닌 타입)은 `400 invalid_question_set`. `n_day_challenge`는 12/25에 "준비 중"이라 고를 수 없다(로드맵 22). 저장한 `question_set`은 기록이다: `questions`와 비교하거나 질문을 채우지 않는다(시즌 주인은 2단계에서 질문을 고친다).
- 생성 횟수: 이 계정이 만든 시즌(지운 시즌 포함, #176) 중 `created_at`이 `(now - 86400초, now]`에 있는 것이 이미 20개면 `429 {"error": "too_many_requests"}` + `Retry-After`(정수 초, 1 이상: 그중 가장 이른 `created_at` + 86400초까지 남은 초를 올림). 거절된 요청은 세지 않는다.
- 성공: `201 {"season": SeasonDetail}`
  - `owner_user_id`는 세션의 계정. `object_type`은 `"tree"`, `visibility`·`question_set`은 위 규칙의 값, `created_at`은 `clock()`.
  - `invite_code`: `invite_code_factory()`가 준 코드. 이미 있는 시즌의 코드와 같으면 버리고 다시 부른다. 한 요청에서 최대 5번 부른다. 5번 모두 겹치면 `503 {"error": "unavailable"}`이고 아무것도 저장하지 않는다.
  - 시즌과 질문은 한 트랜잭션으로 저장한다. 어떤 이유로든 실패한 요청(400, 401, 429, 503)은 시즌도 질문도 남기지 않는다. 시즌 행을 넣은 뒤 질문 저장이 DB 오류로 실패해도 `503`이고 시즌 행은 남지 않는다.
- 동시성: 같은 계정으로 생성 요청이 동시에 여러 개 와도 24시간 창에서 수락은 20개를 넘지 않는다. 동시 요청의 응답은 `201` 또는 `429`뿐이다(경쟁 때문에 `503`이 나면 안 된다).

### `GET /seasons`

- 인증: 로그인
- 요청 쿼리(#44): `limit`(선택, 기본 `20`, `1`–`50`), `cursor`(선택, 앞 응답의 `next_cursor`). 페이지 나누기 공통 규칙은 `contracts/answers.md` "페이지 나누기"를 따른다.
- 성공: `200 {"seasons": [OwnedSeasonItem | JoinedSeasonItem, ...], "next_cursor": str | null}`. 키는 이 둘뿐이다. 한 번에 최대 `limit`개. 없으면 빈 배열과 `null`.
- 목록에 드는 시즌(#257, 12-10 대표 #234 Q14-234f A, flows 14절): 지운 시즌(`deleted_at`이 있음)이 아니고 다음 둘 중 하나에 맞는 시즌.
  - 내가 주인인 시즌: `owner_user_id`가 세션 계정이다. 답이 없어도, 닉네임이 없어도, 혼자 시즌이어도 든다(지금과 같다).
  - 내가 답한 시즌: 세션 계정의 답(`Answer.user_id`가 세션 계정)이 그 시즌에 하나 이상 있다. 나만 보기 답도 센다. 공개 전후로 같다. 주인 없는 시즌(`owner_user_id`가 `NULL`)도 든다.
  - 이 둘이 아닌 시즌은 들지 않는다. 링크만 열어 본 시즌(답이 없는 `GET /invites/{code}`, 시즌 요약, 답 목록, 연출 본 기록 `reveal_seen`, `invite_opened` 기록, 거절된 답 작성), 남의 시즌, 답을 모두 지운 시즌은 없다.
  - 한 시즌은 목록 전체에서 한 번만 나온다(주인이면서 답한 시즌도 한 항목, `OwnedSeasonItem`).
- 정렬: 시즌의 `created_at` 내림차순, 같으면 시즌 `id` 문자열 오름차순(지금과 같다). 주인 시즌과 답한 시즌을 섞어 이 순서 하나로 준다. 커서는 이 위치를 담는다(`contracts/answers.md` "페이지 나누기" 그대로). 화면의 "공개일 가까운 순"은 웹이 받은 항목으로 정한다. 답한 시즌도 내 첫 답의 시각이 아니라 시즌의 `created_at`으로 놓는다. `next_cursor`는 위치만 담는 불투명한 값이라 `JoinedSeasonItem` 시즌의 위치(그 시즌 `id`를 포함할 수 있다)에서 만들어질 수 있다. 시즌 `id`만으로는 주인 아닌 계정이 그 시즌을 열 수 없다(`GET /seasons/{season_id}`는 주인만).
- `OwnedSeasonItem`(세션 계정이 주인인 시즌): `SeasonDetail`의 키 모두 + `"is_owner": true` + `"stage"`. 키는 정확히 이것뿐이다. `SeasonDetail` 키의 값은 `GET /seasons/{season_id}`와 같다(질문 `text`는 저장된 글).
- `JoinedSeasonItem`(세션 계정이 주인이 아니고 답한 시즌): 키는 정확히 이것뿐이다.

  ```
  {
    "invite_code": str ("XXXX-XXXX"),
    "title": str,
    "object_type": "tree",
    "reveal_at": str,
    "stage": "before_reveal" | "revealed" | "past",
    "is_owner": false
  }
  ```

  - 없는 것: 시즌 `id`, `theme`, `visibility`, `question_set`, `created_at`, `contribute_closes_at`, `past_season_at`, 질문(문장·개수·id 모두), 사람 수, 답 수, 시즌 주인·다른 계정의 id·닉네임·아이콘·번호, 답 본문. 공개 전후로 키가 같다.
- `stage`(시즌 단계, 두 항목 모두): 응답 시점 `clock()`으로 정한다. 공개 판단은 `is_revealed(reveal_at, clock(), roster_fixed_at=...)`(`contracts/reveal-job.md`, 고정된 시즌은 공개).
  - 공개가 아니면 `"before_reveal"`.
  - 공개이고 `clock() < reveal_at + 14일`이면 `"revealed"`.
  - 공개이고 `clock() >= reveal_at + 14일`(= `past_season_at`, 지난 시즌)이면 `"past"`.
  - 닫힌 시즌을 나타내는 값은 아직 없다. 시즌 닫기 계약이 생기면 그 계약이 이 항목에 더한다.
- `is_owner`: 응답 시점에 세션 계정이 그 시즌의 `owner_user_id`인가. `OwnedSeasonItem`이면 `true`, `JoinedSeasonItem`이면 `false`. 클라이언트는 이 값으로 두 모양을 가른다.
- 이 절은 위 "공개 전 공개일 질문 숨기기"의 "시즌 주인은 `SeasonDetail`(`GET /seasons`, …)로 문장을 받는다"를 좁힌다: `GET /seasons`에서 질문 문장은 `OwnedSeasonItem`에만 있다. `JoinedSeasonItem`에는 질문 자체가 없다.
- 검사 순서: 인증 `401` → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor`.
- 쿼리 수: 페이지 하나에 4개 이하(`contracts/answers.md` "쿼리 수"). 시즌 수, 답 수, 주인 시즌과 답한 시즌의 비율과 상관없다.

### `GET /seasons/{season_id}`

- 인증: 로그인
- 성공: 세션 계정이 주인이면 `200 {"season": SeasonDetail}`.
- `season_id`는 파이썬 `uuid.UUID(season_id)`가 받는 형식이면 그 UUID로 찾는다(대문자, 하이픈 없는 형식 포함).
- 오류: `season_id`가 UUID가 아님, 없는 시즌, 남의 시즌 → 모두 `404 {"error": "not_found"}`. 어느 경우인지 구분할 수 없다.

### `GET /invites/{code}`

- 인증: 필요 없음. `Authorization` 헤더가 있어도 무시한다(틀린 토큰이어도 401이 아니다). 헤더·`__Host-session` 쿠키가 있는지는 `events-and-logs.md` `invite_opened`의 `signed_in` 값에만 쓴다(세션 조회 없음).
- `code`는 URL 경로 한 조각. `normalize_invite_code`로 정규형을 만들어 찾는다(예: `/invites/k7mq-xp2r`, `/invites/K7MQXP2R`, `/invites/K7MQ%20XP2R`는 같은 시즌).
- 성공: 정규형이 같은 시즌이 있고 그 `visibility`가 `"link"` 또는 `"public"`이면 `200 {"season": InviteSeason}`.
- 혼자 시즌(`"private"`)은 이 엔드포인트에서 시즌 주인에게도 `404`다(이 엔드포인트는 보는 사람을 모른다). 혼자 시즌의 주인은 `contracts/answers.md`의 `/invites/{code}/summary`·`/invites/{code}/answers`(로그인)로 시즌을 연다. 그 규칙은 아래 "혼자 시즌의 초대 코드 경로".
- 오류: 형식이 틀림(`ValueError`), 없는 코드, `visibility`가 `"private"` → 모두 `404 {"error": "not_found"}`. 어느 경우인지 구분할 수 없다.
- 형식이 틀린 코드는 DB를 거치지 않고 `404`다(준비된 앱에서 DB 오류 중이어도 `404`). 형식이 맞는 코드는 DB 오류면 `503`.
- 공개일 전이든 후든 응답 모양(키)은 같다. 공개 전에는 `"after_reveal"` 질문의 `text`가 `null`이다(`InviteSeason`). 이 엔드포인트는 답 본문을 어떤 경우에도 내려주지 않는다.
- 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 시즌 주인이 아닌 계정의 `nickname`이 없고, 어떤 계정(주인 포함)의 `nickname_key`·`icon_key`도 없고, 한 행에 어떤 계정(주인 포함)의 아이콘 9개 값이 모두 함께 나오지 않는다(#76, 12-06 대표. 주인 `nickname`만 예외, #99 12-06 10차). 주인의 `nickname_key`가 주인의 `nickname`과 글자가 같으면(예: 소문자 영문·한글만인 닉네임) 그 글자는 주인 `nickname`으로 보고 판정에서 뺀다. 이때도 결과 행에 주인 `nickname_key` 열의 값을 싣는 SELECT는 없어야 한다(하위 질의 안에서만 쓰고 결과 행에 나오지 않으면 괜찮다. 판정은 그 열 값만 다른 표지로 바꿔 다시 실행했을 때 결과 행에 표지가 나오는지로 한다).
- `200`이면 `events-and-logs.md`의 `invite_opened` 이벤트 줄이 하나 남는다. 시즌 id는 이벤트 줄에만 있고 응답(`InviteSeason`)에는 그대로 없다.

### `GET /season-options` (#172)

시즌 만들기 화면이 쓰는 선택지. 질문 세트의 질문 문장과 기본 공개 시각을 서버가 준다(웹과 나중의 앱이 같은 값을 쓰고, 문장을 바꿀 때 앱을 다시 내지 않으려고. flows.md 7절 "공개일 질문 기본 문장"·15절이 "계약에서 정한다"고 남긴 것).

- 인증: 필요 없음. `Authorization` 헤더·세션 쿠키가 있어도 무시한다(틀린 토큰이어도 `401`이 아니다). DB를 쓰지 않는다. `clock`을 쓰지 않는다. DB 엔진이나 `PhoneCrypto`가 준비되지 않았어도 `200`이다("실행 환경"의 준비 실패 `503`에서 뺀다).
- 성공: `200`, 본문은 정확히 아래 모양. 키는 정확히 이것뿐이다.

```
{
  "question_sets": [
    {"key": "year_end" | "n_day_challenge" | "relationship" | "custom",
     "available": bool,
     "questions": [str, ...],          // 1단계에서 이 세트를 고르면 2단계에 미리 채우는 공개 전 질문, 순서대로
     "reveal_question": str | null}    // 3단계 공개일 질문에 미리 채우는 문장
  ],
  "default_reveal_time": "19:00",      // 공개일 단계에서 처음 골라진 시각(HH:MM, 24시간)
  "time_zone": "Asia/Seoul"            // default_reveal_time과 화면 날짜·시각의 시간대(IANA 이름)
}
```

- `question_sets`의 순서와 값은 정확히 아래 표다(순서는 1단계 카드 순서, 12-06 12차). 카드 이름·설명 글("곁에 있는 사람" 등)은 화면 문구라 주지 않는다.

| 순서 | `key` | `available` | `questions` | `reveal_question` |
|---|---|---|---|---|
| 1 | `year_end` | `true` | "올해 나를 신나게 한 작은 물건이나 장소는?", "올해의 나에게 이름을 붙인다면?", "올해 나에게 주는 상은?", "작년의 나라면 안 했을 일, 올해 해 본 것은?", "요즘 하루 중 기다려지는 작은 낙은?", "내년 크리스마스, 어디서 무엇을 먹고 있을까?" | "지금 이 답들을 읽는 기분은?" |
| 2 | `n_day_challenge` | `false` | (빈 배열) | `null` |
| 3 | `relationship` | `true` | "누군가와 함께라서 더 맛있던 음식은?", "최근 누군가의 이야기에서 배운 것은?", "누군가에게 고마웠던 작은 일은?", "요즘 누군가와 자주 나누는 이야기는?", "사람들이 나를 떠올릴 때 같이 떠오를 물건은?", "곁에 있는 사람과 같이 가 보고 싶은 곳은?" | "이 답들을 읽고 새로 알게 된 것은?" |
| 4 | `custom` | `true` | (빈 배열) | "지금 이 답들을 읽는 기분은?" |

  - 문장의 원본은 content-writer의 `docs/content/questions/christmas-2026.md`(연말 회고), `relationship.md`(관계 회고) "기본 질문 세트" 표다. 원본이 바뀌면 PM이 이 표를 같은 PR에서 고친다(계약 명확화). 도움말은 질문 데이터에 칸이 없어 주지 않는다.
  - 모든 문장은 `POST /seasons`의 질문 규칙(1–200자, 금지 글자 없음, 앞뒤 공백 없음)을 지킨다. `questions`는 10개 이하다.
- 웹은 이 값으로 `POST /seasons`의 `questions`를 채운다: `questions`의 문장은 문자열 항목, `reveal_question`은 `{"text": ..., "answer_phase": "after_reveal"}` 항목(`contracts/answers.md` "seasons 계약에 더하는 것"). 서버는 보낸 질문이 세트와 같은지 보지 않는다.
- `default_reveal_time`·`time_zone`은 화면의 처음 값일 뿐이다. `POST /seasons`의 `reveal_at`은 지금처럼 필수이고 오프셋이 있는 시각이다(12-04 Q6-1: 기본 저녁 7시 Asia/Seoul).
- 쿼리 수: 0.

### `PUT /seasons/{season_id}/reveal-at` (#172, 공개일 바꾸기)

flows.md 6절 "공개일 바꾸기"(12-04 Q6-5, 12-05 Q6-7·Q10-10).

- 인증: 로그인. 세션 쿠키 CSRF `403`, CORS, 캐시 금지는 auth 계약 "웹 세션". naive `clock`의 `503` 순서는 `POST /seasons`와 같다.
- 요청: `{"reveal_at": str}`. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. `season_id`가 UUID가 아님, 없는 시즌, 세션 계정이 주인이 아닌 시즌, 주인 없는 시즌, 지운 시즌(#176, 공개 전후 같음. 3단계 `season_revealed`보다 먼저) → `404 not_found`(어느 경우인지 구분할 수 없다)
  3. 공개(`clock() >= ` 지금 저장된 `reveal_at`) → `409 season_revealed` 고정된 시즌(`roster_fixed_at` 있음)도 `409 season_revealed`(#173).
  4. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  5. `reveal_at`: 형식은 `POST /seasons`와 같다. 값은 `clock() + 1시간 <= reveal_at <= clock() + 365일`. 아니면 `400 invalid_reveal_at`.
- 성공: `200 {"season": SeasonDetail}`. `reveal_at`만 바뀐다(저장은 받은 시각 그대로, 응답의 오프셋은 달라도 된다). `contribute_closes_at`, `past_season_at`은 새 `reveal_at`에서 다시 계산된 값이다. `id`, `title`, `theme`, `visibility`, `question_set`, `created_at`, `invite_code`, 질문은 그대로다.
- 지금과 같은 값을 보내도 위 규칙대로다(범위 안이면 `200`, 바뀌는 것 없음).
- 이 요청은 시즌 행을 잠근 뒤 `clock()`을 한 번 읽고, 그 값으로 3·5를 판단한다(인증의 세션 만료 판단이 그 전에 `clock()`을 따로 읽는 것은 상관없다. 3·5에는 잠근 뒤의 값만 쓴다). `PUT /seasons/{season_id}/visibility`의 3도 같다. 답 작성(`contracts/answers.md` `POST /invites/{code}/answers`)도 같은 시즌의 잠금 아래에서 `reveal_at`을 읽고 공개 전·공개를 판단한다. 그래서 바꾸기와 답 작성은 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
- 실패한 요청은 아무것도 바꾸지 않는다.
- 쿼리 수: 성공 요청 하나에 4개 이하(답 계약 "쿼리 수"의 셈). 인증(세션 조회·계정)에 드는 문장을 포함한다. 그래서 시즌 잠금과 시즌·질문 읽기를 한 문장으로 해야 한다.
- 공개일 변경 알림은 문자를 보내지 않는다(12-04 Q2-3). 마당 말풍선은 화면이 `reveal_at`을 비교해 정한다.
- 동시성: 같은 시즌에 바꾸기 요청이 동시에 여러 개 와도 응답은 `200`·`400`·`409`뿐이고(`503`이 아니다), 끝난 뒤 저장된 `reveal_at`은 `200`을 받은 요청 중 하나의 값이다. 판정: 바꾸기가 `200`이면, 그와 동시에 온 요청들이 모두 새 `reveal_at` 전에 끝난 뒤(새 값은 지금 + 1시간 이후라 늘 그렇다. 새 공개일이 지난 뒤의 공개 전 질문 답은 #181대로 받는다) 그 시즌에 공개 뒤 질문(`after_reveal`)의 답 행이 없고, 공개 전 질문의 답 행은 모두 `created_at < reveal_at`(저장된 새 값)이다. 공개된 시즌이 다시 공개 전으로 돌아가는 일은 없다.

### `PUT /seasons/{season_id}/visibility` (#172, 시즌 관리 "누가" 줄)

flows.md 10-B "누가" 줄(12-06 13차 조건, 14차 때).

- 인증: `PUT /seasons/{season_id}/reveal-at`과 같다.
- 요청: `{"visibility": "link" | "private"}`. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. `404 not_found`(`reveal-at`과 같은 규칙)
  3. 공개(`clock() >= reveal_at`) → `409 season_revealed`(12-06 14차: 공개일이 지난 시즌은 바꿀 수 없다) 고정된 시즌도 같다(#173).
  4. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  5. `visibility`가 `"link"`, `"private"`가 아니면(키 없음, `null`, `"public"` 포함) `400 invalid_visibility`
  6. `"private"`로 바꾸는데 그 시즌에 시즌 주인이 아닌 계정의 답 행이 하나라도 있으면 `409 others_answered`(12-06 13차: 나 말고 아무도 답을 남기지 않았을 때만). 지금 저장된 값이 이미 `"private"`이면 이 검사를 하지 않는다. 셈은 답 행 수다(나만 보는 답이 생겨도 행이면 센다). flows.md ❓Q10-9("남겼다"에 드는 것)가 정해지면 이 셈을 그 결정에 맞춘다.
- 성공: `200 {"season": SeasonDetail}`. `visibility`만 바뀐다. `invite_code`는 그대로다.
- `"private"`가 된 뒤: `GET /invites/{code}`는 `404`. `contracts/answers.md`의 `/invites/{code}/*`는 아래 "혼자 시즌의 초대 코드 경로"대로 주인 말고는 `404`. `"link"`로 되돌리면 같은 코드가 다시 열린다.
- 실패한 요청은 아무것도 바꾸지 않는다.
- 쿼리 수: 성공 요청 하나에 5개 이하(답 계약 "쿼리 수"의 셈).
- 동시성: `"private"`로 바꾸기와 다른 계정의 `POST /invites/{code}/answers`가 동시에 와도, 둘 다 끝난 뒤 시즌이 `"private"`이면 그 시즌에 주인이 아닌 계정의 답 행이 없다. 바꾸기의 응답은 `200` 또는 `409 others_answered`, 답 작성의 응답은 `201` 또는 `404 not_found`(또는 답 작성 계약의 다른 `4xx`)이고, 경쟁 때문에 `503`이 나지 않는다.

### 혼자 시즌의 초대 코드 경로 (#172)

동작 변경(#172, 대표 승인은 이 계약 PR의 머지). flows.md 10절 "만든 뒤 × 혼자 시즌: 마당만"·0-3에서 따름: 혼자 시즌의 주인이 마당을 열고 답을 남길 길이 이것뿐이다. flows.md 15절의 "혼자 시즌의 초대 코드·링크는 `404`(지금 계약 그대로)"는 로그인 전·주인 아닌 계정과 `GET /invites/{code}`에 그대로 맞는다.

- `contracts/answers.md`의 `GET /invites/{code}/summary`, `GET /invites/{code}/answers`, `POST /invites/{code}/answers`, `POST /invites/{code}/reveal-seen`(#76 3덩어리)은 시즌이 `"private"`이면 보는 계정이 그 시즌 주인일 때만 `"link"` 시즌과 같게 동작한다. 그 밖의 계정은 지금처럼 `404 not_found`다(형식이 틀린 코드·없는 코드와 구분할 수 없다). 검사 순서의 자리는 지금 `404`가 나는 자리 그대로다.
- 혼자 시즌의 주인이 답을 남기면 그 시즌의 참여자다(답 계약의 용어 그대로). 혼자 시즌에는 주인 말고 참여자가 생기지 않는다.

## 공개 이름 (#172)

`server-foundation.md` "기능 폴더"의 `app.features.seasons` 목록에 더한다(이 밖의 새 이름은 밑줄로 시작한다).

- `async def find_by_invite_code(session, code, *, viewer_id: uuid.UUID | None = None) -> Season | None`, `async def find_invite_with_owner_nickname(session, code, *, viewer_id: uuid.UUID | None = None) -> tuple[Season, str | None] | None`: 시그니처만 바뀐다(반환은 지금 그대로). `code`는 정규형이나 보여주는 형(`normalize_invite_code`가 받는 것)이고, 형식이 틀리면 DB를 거치지 않고 `None`. `viewer_id`가 그 시즌 주인이면 `private` 시즌도 찾는다("혼자 시즌의 초대 코드 경로"). `None`이면 지금처럼 `link`·`public`만.
- `change_reveal_at`, `change_visibility`: 두 `PUT`의 서비스 진입점(같은 기능의 `api.py`만 쓴다). 거절은 `Refused(code)`(`409`·`404` 오류 코드)로 돌려준다.
- `SeasonView.question_set`.
- `app.features.seasons.rules`(ADR 0008 12-07 보충, 순수 함수): `is_revealed(reveal_at, now, *, roster_fixed_at) -> bool`(#173: `roster_fixed_at`이 있으면 `True`, 없으면 `now >= reveal_at`), `reveal_at_change_ok(new, now) -> bool`(`now + 1시간 <= new <= now + 365일`), `contribute_closes_at(reveal_at)`, `past_season_at(reveal_at)`. 인자와 반환은 모두 시간대가 있는 `datetime`이고, 비교는 시각(instant)으로 한다. `is_revealed`는 `app.features.seasons` 패키지도 내보낸다(다른 기능은 패키지에서 import한다. `rules` 모듈은 seasons 안에서만, import-linter가 확인).

## 경계와 오류

- 제목: 40자 → 성공, 41자 → `400`. 공백만 → `400`. `"  가  "` → `"가"`로 저장.
- 테마: 40자 → 성공, 41자 → `400`. `""`, `"   "` → `null`.
- 질문: 0개 → `400`, 1개·10개 → 성공, 11개 → `400`. 200자 → 성공, 201자 → `400`. 공백만인 질문 하나 → `400`.
- 공개일: `clock()`과 같음 → `400`. `clock()` + 1마이크로초 → 성공. `clock()` + 365일 → 성공. `clock()` + 365일 + 1마이크로초 → `400`.
- 생성 횟수: 20번째 → 성공, 21번째 → `429`. 첫 시즌의 `created_at`에서 정확히 86400초 지나면 다시 성공.
- 응답 본문 어디에도 시즌 주인의 번호 원문·가린 번호가 나오지 않는다(`SeasonDetail`, `InviteSeason` 모두).
- 공개일 질문 문장(#137): `InviteSeason`에서 `"after_reveal"` 질문의 `text`는 `reveal_at - 1마이크로초`에 `null`, `reveal_at`에 저장된 글. 같은 시즌의 `SeasonDetail`은 두 시각 모두 저장된 글.
- 닫힌 시즌이 생기면(flows.md 10-C) 두 `PUT`에 닫힌 시즌 규칙(공개일 바꾸기 `409`)을 그 계약에서 더한다.
- 공개일 바꾸기(#172): 새 값 `clock() + 1시간` → 성공, `clock() + 1시간 - 1마이크로초` → `400`. `clock() + 365일` → 성공, `+ 1마이크로초` → `400`. 지금 `reveal_at - 1마이크로초`에 바꾸기 → 범위 안이면 성공, 지금 `reveal_at`에 → `409 season_revealed`.
- `contribute_closes_at`은 정확히 `reveal_at` − 259,200초, `past_season_at`은 정확히 `reveal_at` + 1,209,600초다(마이크로초까지 같은 시각). 만든 직후와 공개일을 바꾼 뒤 모두 같다.
- "누가" 바꾸기(#172): 주인 답만 있는 링크 시즌 → `"private"` 성공. 다른 계정 답이 하나 있으면 `409`. 그 답을 지운 뒤에는 성공. `reveal_at - 1마이크로초`에 성공, `reveal_at`에 `409 season_revealed`.
- 시즌 만들기(#172): `visibility` 없음 → `"link"`, `"private"` → 혼자 시즌(초대 열기 `404`), `"public"` → `400 invalid_visibility`. `question_set` 없음 → `"custom"`, `"n_day_challenge"` → `400 invalid_question_set`.

## 테스트하지 않는 것

- 초대 코드 대입 공격 방어(IP 제한): 로드맵 7 운영 인프라 몫. 40비트 코드 공간의 한계는 요구사항 문서에 적어 두었다.
- `generate_invite_code`의 난수 품질 자체: 출력이 글자 집합 안이고 호출마다 달라지는지만 확인한다. `secrets` 사용은 코드 리뷰(qa-reviewer)로 확인한다.
