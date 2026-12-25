# 시즌 계약 (시즌 생성, 내 시즌 조회, 초대 코드로 열기, 시즌 설정, 시즌 관리)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `season-create`
- 관련 요구사항: `docs/product/requirements/season-create.md`
- 관련 이슈: #19, #99(초대에 시즌 주인 닉네임), #257(시즌 목록에 답한 시즌), #137(공개 전 공개일 질문 문장 숨기기), #172(시즌 설정 보강: 누가, 질문 세트, 기본 공개 시각, 공개일 바꾸기, 로드맵 21), #280(시즌 관리: 이름 고치기, 질문 더하기·고치기·보관·지우기, 닫기·다시 열기, 시즌 지우기), #295(질문 구역과 구역 안 순서 바꾸기), #330(지난 시즌 전환 간격), #322(`JoinedSeasonItem`에 `closed`)
- 기반 계약: `docs/architecture/server-foundation.md` (`Season`, `Question`), `docs/architecture/contracts/auth.md` (Bearer 세션, `create_app`, `clock`)
- (#737, 12-24 PM 확정) 아래 "질문 보태기 (#737)" 절과 그 절이 가리키는 줄. 대표 12-24 "6,7은 추천대로", "서버일단 개발해봐 잘 검증하고 느린쿼리나 성능 떨어지지 않게 설계 하고". 요구사항: `docs/product/requirements/participant-questions.md`.

## 범위

- 다루는 것: 시즌 만들기, 내 시즌 목록·상세, 초대 코드로 시즌 열기(로그인 없이), 초대 코드 형식, 계정당 생성 횟수 제한, 시즌 만들기 선택지(질문 세트, 기본 공개 시각), 열람 범위("누가") 바꾸기, 공개일 바꾸기(#172), 시즌 관리(#280: 시즌 이름 고치기, 질문 더하기·고치기·보관·다시 보이기·지우기, 시즌 닫기·다시 열기, 시즌 지우기), 질문 구역과 구역 안 순서 바꾸기(#295), 지난 시즌 전환 간격 바꾸기(#330).
- 주인 없는 시즌(`owner_user_id`가 `NULL`, 계정 삭제로 생김)의 동작: `contracts/accounts-delete.md` "삭제 뒤의 동작".
- 질문 종류(공개 전 질문·공개 뒤 질문)는 `contracts/answers.md` "seasons 계약에 더하는 것"이 이 문서의 질문 규칙에 더해진다(이슈 #18).
- 다루지 않는 것: ~~참여자의 질문 보태기와 보탠 사람 표시(5절, 다음 작업)~~(#737: 아래 "질문 보태기 (#737)"), 관리 화면의 함께한 사람 목록(answers 계약 `participants`를 쓴다), 테마 고치기, 지난 시즌으로 넘어간 뒤 되돌리기(flows 9절 Q9-1: 되돌리지 않는다), 색 테마(운영 설정, 사용자 칸 없음, 12-06 11차), n일 챌린지 질문(로드맵 22), 초대 코드 재발급, 답 작성·시즌 요약(`contracts/answers.md`), 초대 링크의 웹 주소 형식, IP별 제한.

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
- ~~질문 보태기 마감은 저장하지 않는다(`SeasonDetail`에서 `reveal_at`으로 계산).~~ (12-24 대표 #737) 시즌 주인이 정한 보태기 마감은 `Season.contribute_deadline`에 저장한다(아래 "보태기 마감 정하기 (#737)"). 지난 시즌 전환 시각도 저장하지 않는다. 서버는 `reveal_at`과 전환 간격(`Season.past_season_interval`, 아래 "지난 시즌 전환 간격 (#330)")으로 계산한다.

### 지운 시즌 (#176, C-169b, 12-05·12-07 #169 대표 결정 "시즌을 지워도 각자의 다이어리에는 자기 답이 남는다")

- `Season.deleted_at: datetime | None` — 시간대 있는 시각, 처음에는 `NULL`. `NULL`이 아니면 **지운 시즌**이다. 마이그레이션은 `contracts/answers.md`의 `0015`.
- 지운 시즌의 시즌 행·이름·질문 행·질문 글·그 시즌의 답 행은 남는다(답이 있는 질문·시즌 행은 DB가 지우지 못하게 한다, answers 계약 "데이터"). 다이어리(다음 작업)가 지운 시즌 묶음을 그리는 바탕이다.
- 지운 시즌은 아래 어느 경로에서도 열리지 않는다(시즌 주인 포함, 어느 경우인지 구분할 수 없는 `404 not_found`): `GET /seasons/{season_id}`, `PUT /seasons/{season_id}/reveal-at`, `PUT /seasons/{season_id}/visibility`, `GET /invites/{code}`, answers 계약의 `/invites/{code}/*`. `GET /seasons` 목록에 나오지 않는다(`next_cursor`도 지운 시즌을 세지 않는다).
- 지운 시즌의 `invite_code`는 그대로 남고 다른 시즌에 다시 쓰지 않는다(UNIQUE 그대로).
- `deleted_at`을 채우는 엔드포인트는 `DELETE /seasons/{season_id}`(아래 "시즌 관리", #280)다. ~~남이 보탠 질문은 아직 생기지 않는다(질문 보태기는 다음 작업). 그때 보탠 질문을 함께 지우는 규칙(Q10-9)은 그 계약이 더한다.~~ (#737) 보탠 사람이 있는(`added_by_user_id`가 `NULL`이 아닌) 질문이 있는 시즌은 늘 남의 답 행이 있어 `409 others_answered`다(보탠 사람은 보탤 때 참여자이고, 마지막 보이는 답을 지우거나 숨기지 못한다, answers 계약 `hide_problem`). 그래서 시즌 지우기에 보탠 질문 규칙을 더하지 않는다. 한 번 채운 `deleted_at`은 이 계약의 어떤 엔드포인트로도 `NULL`이 되지 않는다.
- 계정 삭제(`contracts/accounts-delete.md`)의 "지울 시즌" 판정은 `deleted_at`과 상관없다.

## 공통

- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_title`, `invalid_theme`, `invalid_questions`, `invalid_reveal_at`, `invalid_visibility`, `invalid_question_set`, `invalid_question_text`, `season_revealed`, `season_closed`, `season_past`, `others_answered`, `duplicate_question`, `too_many_questions`, `question_locked`, `last_question`, `reveal_question`, `question_holds_last_visible_answer`, `invalid_zone`, `invalid_zone_index`, `invalid_past_season_at`, `unauthorized`, `forbidden`, `not_found`, `too_many_requests`, `unavailable`. (#737) `not_contributor`, `contribute_closed`, `question_text_blocked`, `invalid_contribute_closes_at`.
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
  "contribute_closes_at": str,  // 보태기 마감(#737, 12-24 대표). 시즌 주인이 정한 시각과 reveal_at 중 이른 것. 정하지 않았으면 reveal_at. null이 아니다
  "past_season_at": str,        // 지난 시즌 전환 시각 = reveal_at + 전환 간격(#330, 기본 14일). 저장하지 않고 계산한다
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
- `SeasonDetail`의 `contribute_closes_at`은 응답 시점의 `reveal_at`과 저장된 `contribute_deadline`으로 계산한다(아래 "보태기 마감 정하기 (#737)"). `past_season_at`은 응답 시점의 `reveal_at` + 전환 간격이다(#330, 아래 "지난 시즌 전환 간격 (#330)"). 공개일을 바꾸면(`PUT /seasons/{season_id}/reveal-at`) ~~두 값도 함께 바뀐다(12-05 Q6-7, Q6-10 B)~~ `past_season_at`이 함께 바뀐다(Q6-10 B). `contribute_closes_at`은 새 `reveal_at`으로 다시 계산하지만 저장된 `contribute_deadline`은 그대로다(12-24 대표 #737). 전환 간격은 그대로다.
- `owner_nickname`은 응답 시점의 `User.nickname` 값 그대로다(저장된 정리 값). 주인이 닉네임을 바꾸면 그 뒤 요청부터 새 값이 나온다.
- 시즌 주인 닉네임은 N1(남의 닉네임은 그 시즌 함께한 사람·시즌 주인에게만)의 유일한 예외다. 초대 말풍선("{주인}님이 회고에 초대했어요")에 쓴다. 로그인 전·함께하지 않은 사람에게도 준다(12-06 10차 대표 결정).

## 인터페이스

### `POST /seasons`

- 인증: 로그인
- 요청: `{"title": str, "theme": str | null (선택), "questions": [str | 질문 객체, ...], "reveal_at": str, "visibility": "link" | "private" (선택), "question_set": "year_end" | "relationship" | "custom" (선택), "contribute_closes_at": str | null (선택, #737)}`. 이 밖의 키(예: `object_type`, `owner_user_id`, `invite_code`, `id`, ~~`contribute_closes_at`,~~ `past_season_at`)는 무시한다. 무시한 키는 저장 결과에 영향이 없다.
- 검사 순서: ① 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body` ② `title` ③ `theme` ④ `questions` ⑤ `reveal_at` ⑥ `visibility` ⑦ `question_set` ⑧ `contribute_closes_at`(#737) ⑨ 생성 횟수. 앞 단계에서 걸리면 뒤는 보지 않는다. 인증(401)은 ①보다 먼저다.
- `title`: 문자열이어야 한다. 앞뒤 공백을 제거한 값이 1–40자여야 한다. U+0000이 들어 있으면 안 된다. 어기면 `400 invalid_title`. 저장·응답은 공백을 제거한 값.
- `theme`: 키가 없거나 `null`이면 테마 없음(`null`). 문자열이면 앞뒤 공백을 제거한다. 제거한 값이 빈 문자열이면 `null`로 저장한다. 1–40자면 그 값. 41자 이상, 문자열·`null`이 아닌 타입, U+0000 포함은 `400 invalid_theme`.
- `questions`: 문자열 또는 `contracts/answers.md`의 질문 객체 배열이다. 공개 전 질문을 1–30개 넣는다(#296, C-31, 12-12 대표). 공개일 질문은 0–3개이며 공개 전 질문 한도에 들지 않는다(12-12 대표). 이 한도는 새 시즌을 만드는 요청에 적용한다. 이미 저장된 공개일 질문은 개수에 관계없이 저장 순서대로 읽는다. 각 항목의 글은 앞뒤 공백을 제거한 값이 1–200자(유니코드 코드 포인트)이고 U+0000과 짝 없는 서로게이트가 없어야 한다. 하나라도 어기면 `400 invalid_questions`. 같은 글의 질문이 여러 개여도 된다. 저장할 때 배열 순서대로 `position` 1, 2, …, n을 준다. 질문 글은 공백을 제거한 값. 항목의 구역(`zone`) 규칙은 아래 "질문 구역과 순서 (#295)".
- `reveal_at`: `YYYY-MM-DDTHH:MM:SS`, 선택적으로 `.` 뒤 1–6자리 소수 초, 그리고 `Z` 또는 `±HH:MM` 오프셋으로 끝나는 문자열이어야 한다(대문자 `T`, `Z`). 오프셋이 없거나, 날짜만 있거나, 문자열이 아니거나, 있을 수 없는 날짜·시각(윤초 `:60` 포함)이거나, 오프셋의 시가 `00`–`23`, 분이 `00`–`59`가 아니면(예: `+24:00`, `+12:60`, `+12:99`) `400 invalid_reveal_at`. 값은 `clock() < reveal_at <= clock() + 365일`이어야 한다. 아니면 `400 invalid_reveal_at`.
- `visibility`(#172, 시즌 만들기 4단계 "누가", 12-06 11차 고를 것 3): 키가 없거나 `null`이면 `"link"`. `"link"`(링크 시즌) 또는 `"private"`(혼자 시즌)이면 그 값. 그 밖의 값(`"public"`, 다른 문자열, 대소문자가 다른 값, 문자열이 아닌 타입)은 `400 invalid_visibility`. `"public"`은 둘러보기가 없어 쓰지 않는다(flows.md Q10-3).
- `question_set`(#172, 시즌 만들기 1단계 "무엇을 돌아볼까요?", 12-06 12차·13차): 키가 없거나 `null`이면 `"custom"`. `"year_end"`, `"relationship"`, `"custom"`이면 그 값. 그 밖의 값(`"n_day_challenge"` 포함, 다른 문자열, 문자열이 아닌 타입)은 `400 invalid_question_set`. `n_day_challenge`는 12/25에 "준비 중"이라 고를 수 없다(로드맵 22). 저장한 `question_set`은 기록이다: `questions`와 비교하거나 질문을 채우지 않는다(시즌 주인은 2단계에서 질문을 고친다).
- `contribute_closes_at`(#737): 키가 없거나 `null`이면 정하지 않음(공개 때까지). 문자열이면 형식은 `reveal_at`과 같고, 값은 `clock() < contribute_closes_at <= reveal_at`(이 요청의 값)이어야 한다. 어기면 `400 invalid_contribute_closes_at`. `visibility`와 상관없이 같은 규칙이다. 저장 규칙은 아래 "보태기 마감 정하기 (#737)".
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
  - 내가 함께한 시즌: 세션 계정의 보이는 답(`contracts/answers.md` 용어: 보이는 질문에 달린 `is_private = false` 답)이 그 시즌에 하나 이상 있다. 나만 보는 답만 있는 시즌, 보관한 질문·지운 질문에만 답이 있는 시즌은 들지 않는다. 공개 전후로 같다(12-15 #420. 전에는 나만 보는 답도 셌다). 주인 없는 시즌(`owner_user_id`가 `NULL`)도 든다.
  - 이 둘이 아닌 시즌은 들지 않는다. 링크만 열어 본 시즌(답이 없는 `GET /invites/{code}`, 시즌 요약, 답 목록, 연출 본 기록 `reveal_seen`, `invite_opened` 기록, 거절된 답 작성), 남의 시즌, 답을 모두 지운 시즌, 나만 보는 답만 있는 시즌은 없다.
  - 한 시즌은 목록 전체에서 한 번만 나온다(주인이면서 함께한 시즌도 한 항목, `OwnedSeasonItem`).
- 정렬: 시즌의 `created_at` 내림차순, 같으면 시즌 `id` 문자열 오름차순(지금과 같다). 주인 시즌과 답한 시즌을 섞어 이 순서 하나로 준다. 커서는 이 위치를 담는다(`contracts/answers.md` "페이지 나누기" 그대로). 화면의 "공개일 가까운 순"은 웹이 받은 항목으로 정한다. 답한 시즌도 내 첫 답의 시각이 아니라 시즌의 `created_at`으로 놓는다. `next_cursor`는 위치만 담는 불투명한 값이라 `JoinedSeasonItem` 시즌의 위치(그 시즌 `id`를 포함할 수 있다)에서 만들어질 수 있다. 시즌 `id`만으로는 주인 아닌 계정이 그 시즌을 열 수 없다(`GET /seasons/{season_id}`는 주인만).
- `OwnedSeasonItem`(세션 계정이 주인인 시즌): `SeasonDetail`의 키 모두 + `"is_owner": true` + `"stage"`. 키는 정확히 이것뿐이다. `SeasonDetail` 키의 값은 `GET /seasons/{season_id}`와 같다(질문 `text`는 저장된 글).
- `JoinedSeasonItem`(세션 계정이 주인이 아니고 함께한 시즌): 키는 정확히 이것뿐이다.

  ```
  {
    "invite_code": str ("XXXX-XXXX"),
    "title": str,
    "object_type": "tree",
    "reveal_at": str,
    "stage": "before_reveal" | "revealed" | "past",
    "closed": bool,
    "is_owner": false
  }
  ```

  - 없는 것: 시즌 `id`, `theme`, `visibility`, `question_set`, `created_at`, `contribute_closes_at`, `past_season_at`, 질문(문장·개수·id 모두), 사람 수, 답 수, 시즌 주인·다른 계정의 id·닉네임·아이콘·번호, 답 본문. 공개 전후로 키가 같다.
- `stage`(시즌 단계, 두 항목 모두): 응답 시점 `clock()`으로 정한다. 공개 판단은 `is_revealed(reveal_at, clock(), roster_fixed_at=...)`(`contracts/reveal-job.md`, 고정된 시즌은 공개).
  - 공개가 아니면 `"before_reveal"`.
  - 공개이고 `clock() < past_season_at`이면 `"revealed"`.
  - 공개이고 `clock() >= past_season_at`(지난 시즌)이면 `"past"`. `past_season_at`은 그 시즌의 전환 간격으로 계산한 값이다(#330). `JoinedSeasonItem`에는 `past_season_at` 키가 없어도 같은 값으로 정한다.
  - 닫힌 시즌은 `stage`를 바꾸지 않는다. 닫힌 시즌도 공개일과 지난 시즌 전환이 그대로 온다(flows 10-C "시즌 닫기: 공개일은 그대로 온다", "닫힌 시즌 × 지난 시즌 전환: 그대로 일어난다").
- `closed`(#322, `JoinedSeasonItem`): 응답 시점에 그 시즌이 닫힌 시즌(`Season.closed_at`이 `NULL`이 아님)이면 `true`다. 다시 열면 그다음 요청부터 `false`다. `OwnedSeasonItem`의 `closed`(`SeasonDetail`, #280)와 같은 이름·같은 값이다. 그래서 클라이언트는 두 모양에서 같은 키를 읽는다.
  - 근거: flows 14절 "닫힌 시즌 카드: 참여 중에 남는다. 칩 옆 '닫힘' 표시 여부는 designer(추천: 글자 한 단어)". 카드가 닫힘을 보이려면 이 값이 있어야 한다. Q14-234f A(12-10 #234) "카드에 필요한 것만"에 든다.
  - 새로 드러나는 것이 없다: 같은 값을 `InviteSeason.closed`(#280)가 초대 코드를 가진 누구에게나(로그인 없이) 준다. `JoinedSeasonItem`은 그 시즌의 `invite_code`를 이미 준다.
  - `closed`는 질문·답·사람에 대한 값을 담지 않는다. 위 "없는 것" 목록은 그대로다.
  - 경계(인수 테스트가 쓴다): 링크 시즌 S의 주인 O, 답한 참여자 A. O가 S를 닫는다 → A의 `GET /seasons`에서 S 항목은 `closed: true`, `stage`는 닫기 전과 같다. 공개 전에 O가 다시 연다 → 다음 요청에서 `closed: false`. 닫힌 S도 목록에 남는다(14절 "닫힌 시즌 카드: 참여 중에 남는다"). `JoinedSeasonItem`의 키는 정확히 일곱 개(`invite_code`, `title`, `object_type`, `reveal_at`, `stage`, `closed`, `is_owner`)다.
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
     "questions": [{"text": str, "zone": "past" | "present" | "future"}, ...],  // 1단계에서 이 세트를 고르면 2단계에 미리 채우는 공개 전 질문, 순서대로(#295 객체로 바꿈)
     "reveal_question": str | null}    // 3단계 공개일 질문에 미리 채우는 문장
  ],
  "default_reveal_time": "19:00",      // 공개일 단계에서 처음 골라진 시각(HH:MM, 24시간)
  "time_zone": "Asia/Seoul"            // default_reveal_time과 화면 날짜·시각의 시간대(IANA 이름)
}
```

- `question_sets`의 순서와 값은 정확히 아래 표다(순서는 1단계 카드 순서, 12-06 12차). 카드 이름·설명 글("곁에 있는 사람" 등)은 화면 문구라 주지 않는다.
- `questions` 항목은 정확히 `{"text", "zone"}` 두 키의 객체다(#295, Q-295d 정함 12-12). 문장과 구역이 한 항목에 있어 짝이 어긋나지 않는다. 표의 `questions` 칸은 `text`이고, 구역은 표 아래 "세트 질문의 구역"이다.

| 순서 | `key` | `available` | `questions` | `reveal_question` |
|---|---|---|---|---|
| 1 | `year_end` | `true` | "올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?", "작년의 나라면 안 했을 일, 올해 해 본 것은?", "올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?", "함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?", "우리가 함께했던 시간 중 가장 좋았던 것은?", "요즘 하루 중 기다려지는 일이 있나요?", "1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?", "올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?", "내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?", "내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?", "내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!", "내년 목표는?" | "지금 이 답들을 읽는 기분은?" |
| 2 | `n_day_challenge` | `false` | (빈 배열) | `null` |
| 3 | `relationship` | `true` | "누군가와 함께라서 더 맛있던 음식은?", "최근 누군가의 이야기에서 배운 것은?", "누군가에게 고마웠던 작은 일은?", "요즘 누군가와 자주 나누는 이야기는?", "사람들이 나를 떠올릴 때 같이 떠오를 물건은?", "곁에 있는 사람과 같이 가 보고 싶은 곳은?" | "이 답들을 읽고 새로 알게 된 것은?" |
| 4 | `custom` | `true` | (빈 배열) | "지금 이 답들을 읽는 기분은?" |

  - 문장의 원본은 content-writer의 `docs/content/questions/christmas-2026.md`(연말 회고), `relationship.md`(관계 회고) "기본 질문 세트" 표다. 원본이 바뀌면 PM이 이 표를 같은 PR에서 고친다(계약 명확화). 도움말은 질문 데이터에 칸이 없어 주지 않는다.
  - 모든 문장은 `POST /seasons`의 질문 규칙(1–200자, 금지 글자 없음, 앞뒤 공백 없음)을 지킨다. `questions`는 30개 이하다(#768. `POST /seasons`의 공개 전 질문 상한과 같다).
- 세트 질문의 구역(#295, 원본: 위 두 콘텐츠 표의 구역 칸. 지난날 → `past`, 오늘 → `present`, 다가올 날 → `future`). 원본이 바뀌면 PM이 문장과 같은 PR에서 고친다.
  - `year_end`: 1–5번 `past`, 6–8번 `present`, 9–12번 `future`(12-25 대표, #768).
  - `relationship`: 1–3번 `past`, 4–5번 `present`, 6번 `future`.
  - 각 세트의 `questions`는 구역 순위가 줄지 않는다(그대로 보내면 `POST /seasons`의 구역 순서 검사를 지난다).
  - `reveal_question`은 지금처럼 문자열이고 구역이 없다(정함 12-12 대표, Q-295a A. 콘텐츠 표는 공개일 질문을 "오늘 (공개일)"로 적는다).
- 서버는 세트 데이터(문장·구역)를 코드 밖 데이터 하나에서 읽는다. 세트를 바꿀 때는 그 데이터만 바꾼다(12-12 대표 "데이터만 갈아끼면 되는 형태"). 데이터 위치는 backend-dev가 정하고 `server/README.md`에 적는다.
- 웹은 이 값으로 `POST /seasons`의 `questions`를 채운다: `questions`의 항목은 `{"text", "zone"}` 객체 항목, `reveal_question`은 `{"text": ..., "answer_phase": "after_reveal"}` 항목(`contracts/answers.md` "seasons 계약에 더하는 것"). 서버는 보낸 질문이 세트와 같은지 보지 않는다.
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
  3a. 닫힌 시즌 → `409 season_closed`(#280, flows 10-B: 닫힌 시즌은 공개일 바꾸기 안 됨).
  4. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  5. `reveal_at`: 형식은 `POST /seasons`와 같다. 값은 `clock() + 1시간 <= reveal_at <= clock() + 365일`. 아니면 `400 invalid_reveal_at`.
- 성공: `200 {"season": SeasonDetail}`. `reveal_at`만 바뀐다(저장은 받은 시각 그대로, 응답의 오프셋은 달라도 된다). `contribute_closes_at`은 ~~새 `reveal_at` − 72시간~~ 새 `reveal_at`과 저장된 `contribute_deadline` 중 이른 것(정하지 않았으면 새 `reveal_at`)이고 `contribute_deadline`은 바뀌지 않는다(12-24 대표 #737), `past_season_at`은 새 `reveal_at` + 그 시즌의 전환 간격이다(Q6-10 B, #330. 간격은 바뀌지 않는다). `id`, `title`, `theme`, `visibility`, `question_set`, `created_at`, `invite_code`, 질문은 그대로다.
- 지금과 같은 값을 보내도 위 규칙대로다(범위 안이면 `200`, 바뀌는 것 없음).
- 이 요청은 시즌 행을 잠근 뒤 `clock()`을 한 번 읽고, 그 값으로 3·5를 판단한다(인증의 세션 만료 판단이 그 전에 `clock()`을 따로 읽는 것은 상관없다. 3·5에는 잠근 뒤의 값만 쓴다). `PUT /seasons/{season_id}/visibility`의 3도 같다. 답 작성(`contracts/answers.md` `POST /invites/{code}/answers`)도 같은 시즌의 잠금 아래에서 `reveal_at`을 읽고 공개 전·공개를 판단한다. 그래서 바꾸기와 답 작성은 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
- 실패한 요청은 아무것도 바꾸지 않는다.
- 쿼리 수: 성공 요청 하나에 5개 이하(답 계약 "쿼리 수"의 셈). 인증(세션 조회·계정)에 드는 문장을 포함한다. (#280에서 4 → 5: 응답의 질문·`has_answers`·`others_answered`는 시즌 잠금을 얻은 뒤 시작한 문장으로 읽는다. 잠금을 기다리는 동안 커밋된 질문 관리·답 쓰기가 응답에 보인다. `PUT /seasons/{season_id}/visibility`도 같다.)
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
- 쿼리 수: 성공 요청 하나에 6개 이하(답 계약 "쿼리 수"의 셈. #280에서 5 → 6, 이유는 `reveal-at`과 같다).
- 동시성: `"private"`로 바꾸기와 다른 계정의 `POST /invites/{code}/answers`가 동시에 와도, 둘 다 끝난 뒤 시즌이 `"private"`이면 그 시즌에 주인이 아닌 계정의 답 행이 없다. 바꾸기의 응답은 `200` 또는 `409 others_answered`, 답 작성의 응답은 `201` 또는 `404 not_found`(또는 답 작성 계약의 다른 `4xx`)이고, 경쟁 때문에 `503`이 나지 않는다.

### 혼자 시즌의 초대 코드 경로 (#172)

동작 변경(#172, 대표 승인은 이 계약 PR의 머지). flows.md 10절 "만든 뒤 × 혼자 시즌: 마당만"·0-3에서 따름: 혼자 시즌의 주인이 마당을 열고 답을 남길 길이 이것뿐이다. flows.md 15절의 "혼자 시즌의 초대 코드·링크는 `404`(지금 계약 그대로)"는 로그인 전·주인 아닌 계정과 `GET /invites/{code}`에 그대로 맞는다.

- `contracts/answers.md`의 `GET /invites/{code}/summary`, `GET /invites/{code}/answers`, `POST /invites/{code}/answers`, `POST /invites/{code}/reveal-seen`(#76 3덩어리)은 시즌이 `"private"`이면 보는 계정이 그 시즌 주인일 때만 `"link"` 시즌과 같게 동작한다. 그 밖의 계정은 지금처럼 `404 not_found`다(형식이 틀린 코드·없는 코드와 구분할 수 없다). 검사 순서의 자리는 지금 `404`가 나는 자리 그대로다.
- 혼자 시즌의 주인이 답을 남기면 그 시즌의 참여자다(답 계약의 용어 그대로). 혼자 시즌에는 주인 말고 참여자가 생기지 않는다.

## 시즌 관리 (#280)

시즌 주인이 시즌 이름을 고치고, 질문을 더하고·고치고·보관하고·지우고, 시즌을 닫고·다시 열고, 시즌을 지운다. 규칙 원본: flows 10-B·10-C, 5절(분기표, "주인의 보관·지우기 막힘"), Q0-170e, Q10-9, Q5-5·Q5-11·Q5-12·Q5-13·Q5-14·Q5-17, Q10-10.

### 용어 (이 절과 answers 계약에 같다)

- **보이는 질문**: `Question.state`가 `"visible"`인 질문. **보관한 질문**: `"archived"`. **지운 질문**: `"deleted"`.
- **닫힌 시즌**: `Season.closed_at`이 `NULL`이 아닌 시즌. **열린 시즌**: `NULL`인 시즌.
- **공개 전·공개**: `is_revealed(reveal_at, clock(), roster_fixed_at=...)`가 `False`·`True`(#173 고정된 시즌은 공개).
- **지난 시즌**: `clock() >= past_season_at`(= `reveal_at` + 그 시즌의 전환 간격, #330)인 시즌. 지난 시즌은 늘 공개다(간격은 1일 이상이다).
- **남의 답 행**: 그 시즌의 질문(어느 상태든)에 달린 답 행 중 `Answer.user_id`가 시즌 주인이 아닌 것. 나만 보는 답도 든다(Q10-9).
- **질문 비교 키**(Q5-17): `question_text_key(text)` = `text`에서 파이썬 `str.isspace()`가 참인 글자와 `unicodedata.category(c)`가 `P` 또는 `Z`로 시작하는 글자를 모두 지운 문자열. 대소문자는 바꾸지 않는다. 두 질문 글은 비교 키가 같으면 **같은 글**이다. 비교 키가 빈 문자열인 글(문장부호만)끼리도 같은 글이다.

### 데이터 (마이그레이션 `0016`)

- `Question.state: str` — NOT NULL, CHECK로 `"visible"`, `"archived"`, `"deleted"` 중 하나. ORM 기본값과 DB `server_default`는 `"visible"`. 이미 있는 행은 `"visible"`.
- `Question.position`에 CHECK `1 <= position <= 200`을 더한다(마이그레이션 `0016` 안에서. 이미 있는 행은 10 이하다).
- `Season.closed_at: datetime | None` — 시간대 있는 시각, 처음에는 `NULL`. 닫기가 `clock()`을 넣고 다시 열기가 `NULL`로 되돌린다.
- 마이그레이션 `0016`(리비전 id `"0016"`, `down_revision` `"0015"`)은 두 열과 CHECK를 더한다. `downgrade`는 더한 열·제약만 지운다. `"visible"`이 아닌 질문이 하나라도 있거나 닫힌 시즌이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(보관·지운 질문이 다시 보이면 안 된다).
- 지운 질문의 행·글은 남는다(그 답이 다이어리에 남는다, flows 5절). 질문 행을 DB에서 지우는 엔드포인트는 없다. (#737) 예외 둘: 보탠 사람의 지우기(`DELETE /invites/{code}/questions/{question_id}`)와 보탠 사람의 계정 삭제(`contracts/accounts-delete.md` "보탠 질문")는 답 없는 보탠 질문 행을 지운다.
- 시즌 지우기는 `Season.deleted_at`에 `clock()`을 넣는다(위 "지운 시즌"). 시즌·질문·답 행은 지우지 않는다.

### `SeasonDetail`·`InviteSeason`에 더하는 것

- `SeasonDetail`에 키 둘을 더한다: `"closed": bool`(닫힌 시즌이면 `true`), `"others_answered": bool`(남의 답 행이 하나라도 있으면 `true`. 시즌 지우기가 되는지와 같은 값).
- `SeasonDetail.questions`: 보이는 질문과 보관한 질문을 `position` 오름차순으로 준다. 지운 질문은 주지 않는다. 항목에 키 둘을 더한다: `"archived": bool`(보관한 질문이면 `true`), `"has_answers": bool`(그 질문에 답 행이 하나라도 있으면 `true`. 나만 보는 답도 든다. 개수·쓴 사람은 주지 않는다, flows 5절 "서버").
- (#293) `InviteSeason`에 `"stage": "before_reveal" | "revealed" | "past"`를 더한다. 값은 `GET /seasons`의 `stage`와 같은 규칙·같은 함수로 정한다(닫힌 시즌도 같다). 초대 코드를 가진 누구에게나 같다. `past_season_at` 시각은 주지 않는다. 답 받는 기간을 고친 뒤의 값은 다음 요청부터 바뀐다.
  - 공개 이름(#293, `app.features.seasons`가 내보낸다): `is_past_season(reveal_at, now, *, interval=14일) -> bool`(이미 있는 규칙 함수), `season_stage(reveal_at, now, *, roster_fixed_at, past_season_interval) -> "before_reveal" | "revealed" | "past"`(순수 함수). `GET /seasons`, `InviteSeason`, `DiarySeason`의 `stage`는 모두 이 함수로 정한다.
- `InviteSeason`에 `"closed": bool`을 더한다. `InviteSeason.questions`는 보이는 질문만 준다(보관한 질문·지운 질문은 `id`도 주지 않는다).
- 위 두 모양의 "키는 정확히 이것뿐이다" 규칙은 더한 키를 포함해 그대로다.
- 쿼리 수 상한(`GET /seasons` 4, `/invites/{code}/summary` 8 등)은 그대로다.

### 관리 엔드포인트 공통

아래 일곱 엔드포인트(`PATCH /seasons/{season_id}`, `POST /seasons/{season_id}/questions`, `PATCH /seasons/{season_id}/questions/{question_id}`, `DELETE /seasons/{season_id}/questions/{question_id}`, `POST /seasons/{season_id}/close`, `POST /seasons/{season_id}/reopen`, `DELETE /seasons/{season_id}`)에 같다.

- 인증, 세션 쿠키 CSRF `403`, CORS, 캐시 금지, 준비 실패 `503`, naive `clock`의 `503` 순서는 `PUT /seasons/{season_id}/reveal-at`과 같다.
- 시즌 `404 not_found`: `season_id`가 UUID가 아님, 없는 시즌, 세션 계정이 주인이 아닌 시즌, 주인 없는 시즌, 지운 시즌. 어느 경우인지 구분할 수 없다. 인증 다음, 다른 모든 검사보다 먼저다.
- 질문 `404 not_found`(질문 경로 둘): `question_id`가 UUID가 아님, 없는 질문, 이 시즌의 질문이 아님, 지운 질문. 시즌 `404` 다음이다.
- 잠금: 요청은 시즌 행을 `FOR UPDATE`로 잠근 뒤 `clock()`을 한 번 읽고, 그 값으로 모든 단계(공개 전·공개, 지난 시즌)를 판단한다. 판단에 쓰는 질문·답 상태도 잠근 뒤에 읽는다. 답 작성·고치기·지우기(answers 계약)도 같은 시즌 행 잠금 아래에서 한다. 그래서 관리 요청과 답 요청은 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
- 본문을 받는 엔드포인트에서 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`. 다른 키는 무시한다(예: `PATCH /seasons/{season_id}`의 `past_season_at`, 질문 요청의 `position`). 무시한 키는 저장 결과에 영향이 없다. 질문 요청의 `zone`·`zone_index`는 무시하지 않는다(아래 "질문 구역과 순서 (#295)").
- 실패한 요청은 아무것도 바꾸지 않는다. 경쟁 때문에 `503`이 나지 않는다.
- 성공 응답은 `DELETE /seasons/{season_id}`(`204`)와 질문 더하기(`201`) 말고는 `200 {"season": SeasonDetail}`(바뀐 뒤 값)이다. 질문 더하기도 본문은 `{"season": SeasonDetail}`이다.
- 쿼리 수: 성공 요청 하나에 8개 이하(answers 계약 "쿼리 수"의 셈). 질문·답 수와 상관없다.
- 아래 "검사 순서"는 적힌 차례로 한다. 앞 단계에서 걸리면 뒤는 보지 않는다. 인증·시즌 `404`·질문 `404`는 늘 맨 앞이다.

### `PATCH /seasons/{season_id}` (시즌 이름 고치기)

- 요청: `{"title": str}`.
- 검사 순서: ① 지난 시즌 → `409 season_past`(flows 10-B: 지난 시즌은 안 됨) ② `400 invalid_body` ③ `title`: 키가 없거나 `POST /seasons`의 `title` 규칙을 어기면 `400 invalid_title`.
- 공개 전·공개 후·닫힌 시즌 모두 받는다(Q10-14).
- 성공: `title`만 바뀐다(앞뒤 공백을 제거한 값). 같은 값이어도 `200`.

### `POST /seasons/{season_id}/questions` (질문 더하기)

- 요청: `{"text": str, "zone": "past" | "present" | "future" (선택)}`. 더한 질문은 늘 공개 전 질문(`"before_reveal"`)이다. `answer_phase` 키는 무시한다.
- 검사 순서: ① 공개 → `409 season_revealed`(Q5-7) ② 닫힌 시즌 → `409 season_closed`(5절 분기표) ③ `400 invalid_body` ④ `text` 키가 없거나, 문자열이 아니거나, 앞뒤 공백을 제거한 값이 1–200자(유니코드 코드 포인트)가 아니거나, 금지 글자(U+0000, 짝 없는 서로게이트)가 있으면 `400 invalid_question_text`(#296, C-31·Q5-1, 12-12 대표) ④a `zone` 규칙(아래 "질문 구역과 순서")을 어기면 `400 invalid_zone` ⑤ 보이는 질문(공개 전 질문·공개 뒤 질문 모두) 중 같은 글이 있으면 `409 duplicate_question`(Q5-17. 보관한 질문·지운 질문과는 비교하지 않는다) ⑥ 보이는 공개 전 질문이 이미 30개면 `409 too_many_questions`(Q5-12 B: 보관한 질문·지운 질문·공개 뒤 질문은 세지 않는다) ⑦ 그 시즌의 질문 행(어느 상태든) 중 가장 큰 `position`이 이미 200 이상이면(= 질문 행이 이미 200개, 아래 "position 불변식") `409 too_many_questions`(행 상한, db-reviewer 12-11: 더하기·지우기를 되풀이해 질문 행이 끝없이 쌓이지 않게 한다).
- 보태기 마감(`contribute_closes_at`)이 지나도 공개 전이면 받는다(Q5-11).
- 성공: `201 {"season": SeasonDetail}`. 새 질문: `state` `"visible"`, `answer_phase` `"before_reveal"`, 글은 공백을 제거한 값, `zone`은 요청 값(키가 없거나 `null`이면 `"present"`). 자리는 그 구역의 맨 끝이다(아래 "구역 끝 자리", #295). 그 자리 뒤에 있던 행의 `position`은 1씩 커진다. 그래서 더한 뒤 가장 큰 `position`은 더하기 전 + 1이다.

### `PATCH /seasons/{season_id}/questions/{question_id}` (질문 고치기·보관·다시 보이기)

- 요청: 키 묶음이 정확히 다음 다섯 중 하나다: `{"text"}`, `{"archived"}`, `{"zone"}`(#295), `{"text", "zone"}`(#295, 고치기 시트), `{"zone_index"}`(#295). 그 밖의 묶음(네 키 중 아무것도 없음, `archived`와 다른 키가 함께, `zone_index`와 다른 키가 함께), `archived`가 JSON `true`/`false`가 아님 → `400 invalid_body`. 다른 키(`position` 등)는 묶음을 셀 때 빼고 무시한다. `zone`이 든 묶음과 `{"zone_index"}`의 규칙은 아래 "질문 구역과 순서 (#295)".
- 글 고치기(`text`), 검사 순서: ① `400 invalid_body` ② 공개 → `409 season_revealed` ③ 닫힌 시즌 → `409 season_closed` ④ 보관한 질문이거나 그 질문에 답 행이 하나라도 있으면(나만 보는 답 포함) `409 question_locked`(12-04 Q5-4). (#737) 보탠 질문(`added_by_user_id`가 `NULL`이 아님)도 `409 question_locked`(12-04 Q5-4 "남이 보탠 질문은 누구도 글을 고치지 않는다") ⑤ `text` 규칙은 질문 더하기 ④와 같다 → `400 invalid_question_text` ⑥ 이 질문 말고 보이는 질문 중 같은 글이 있으면 `409 duplicate_question`.
  - 공개 뒤 질문(공개일 질문)의 글도 이 규칙으로 고친다(flows 10-B "공개일 질문 고치기: 공개 전 됨").
  - 성공: 그 질문의 글만 바뀐다. `position`, `answer_phase`, `state`는 그대로다.
- 보관(`archived: true`), 검사 순서: ① `400 invalid_body` ② 이미 보관한 질문이면 `200`(바뀌는 것 없음) ③ 공개 뒤 질문이면 `409 reveal_question`(5절: 공개일 질문은 보관·지우기 표 밖) ④ 마지막 질문이면 `409 last_question` ⑤ 보이는 답 0 검사에 걸리면 `409 question_holds_last_visible_answer`.
  - 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 받는다(flows 10-B, Q5-14, Q10-10).
  - 성공: `state`가 `"archived"`가 된다.
- 다시 보이기(`archived: false`), 검사 순서: ① `400 invalid_body` ② 이미 보이는 질문이면 `200`(바뀌는 것 없음) ③ 지난 시즌 → `409 season_past`(Q5-14: 지난 시즌은 보관·지우기만) ④ 닫힌 시즌 → `409 season_closed`(10-B 닫힌 시즌 칸: 보관·지우기만) ⑤ 그 질문이 공개 전 질문이고 보이는 공개 전 질문이 이미 30개면 `409 too_many_questions`(Q5-5·Q5-12 B).
  - 공개 전·공개 후 모두 받는다(10-B). 같은 글 검사는 하지 않는다.
  - 성공: `state`가 `"visible"`이 된다.

### `DELETE /seasons/{season_id}/questions/{question_id}` (질문 지우기)

- 요청 본문은 보지 않는다.
- 검사 순서: ① 공개 뒤 질문이면 `409 reveal_question` ② 마지막 질문이면 `409 last_question` ③ 보이는 답 0 검사에 걸리면 `409 question_holds_last_visible_answer`.
- 보관한 질문도 지운다. 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 받는다.
- 성공: `200 {"season": SeasonDetail}`. `state`가 `"deleted"`가 된다. 그 질문은 그 뒤 어느 응답의 질문 목록에도 나오지 않고, 이 엔드포인트로 다시 지우면 `404`다. 지운 질문은 되돌리지 않는다(Q5-5).
- 그 질문의 답 행은 그대로 남는다(쓴 사람의 다이어리, flows 5절).

### 마지막 질문 (Q5-13, 12-05)

- 대상 질문이 보이는 공개 전 질문이고, 그 시즌의 보이는 공개 전 질문이 그것 하나뿐이면 **마지막 질문**이다. 보관한 질문을 지우는 요청은 마지막 질문 검사에 걸리지 않는다.

### 보이는 답 0 검사 (Q0-170e)

- 대상 질문을 보관·지운 뒤 보이는 답(answers 계약 "용어": 보이는 질문에 달린 나만 보는 답이 아닌 답)이 1개 이상에서 0개가 되는 계정이 하나라도 있으면 거절한다.
- 같은 말: 대상 질문이 보이는 질문이고, 그 질문에 `is_private = false`인 답이 있는 계정 중, 그 시즌의 다른 보이는 질문에 `is_private = false`인 답이 없는 계정이 하나라도 있으면 거절한다.
- 셈에 드는 계정: 링크 시즌에서는 시즌 주인을 포함해 모든 계정. 혼자 시즌에서는 시즌 주인을 뺀 모든 계정(링크 때 남긴 남의 답은 센다)(12-10 대표 동의, #223).
- 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 같다. 이미 보이는 답이 0인 계정은 검사에 들지 않는다.
- 거절 응답에 누구인지·몇 명인지 싣지 않는다(본문은 `{"error": "question_holds_last_visible_answer"}` 하나).
- 동시성(답 작성): 주인의 질문 A 보관·지우기와 다른 계정 X의 A 답 작성(`POST /invites/{code}/answers`)이 동시에 와도 서로의 앞이나 뒤에 일어난 것처럼 판정한다. 답 작성은 시즌 잠금을 얻은 뒤의 질문 상태로 판단한다. 판정: X에게 그 시즌의 다른 답이 없을 때, 둘 중 정확히 하나만 성공한다(답 작성이 먼저면 보관·지우기가 `409 question_holds_last_visible_answer`, 보관·지우기가 먼저면 답 작성이 `400 invalid_question`). 모두 끝난 뒤 보관한 질문·지운 질문에 X의 답이 있으면, 그 질문의 보관·지우기 요청은 `409`였다.
- 동시성: 시즌 주인의 보관·지우기와 다른 계정의 `PATCH /answers/{answer_id}`(나만 보기)·`DELETE /answers/{answer_id}`가 같은 시즌에 동시에 와도 서로의 앞이나 뒤에 일어난 것처럼 판정한다. 판정: 링크 시즌에서(공개 전후 같다, 12-15 #420) 계정 X의 보이는 답이 질문 A와 B에 하나씩 있을 때, 주인의 A 보관과 X의 B 답 지우기가 동시에 오면 둘 중 정확히 하나는 `409`(`question_holds_last_visible_answer` 또는 `last_visible_answer`)이고, 모두 끝난 뒤 X의 보이는 답은 1개 이상이다.

### `POST /seasons/{season_id}/close` (시즌 닫기)

- 요청 본문은 보지 않는다.
- 검사 순서: ① 지난 시즌 → `409 season_past`(10-B: 지난 시즌은 해당 없음. 이미 닫힌 시즌이어도 같다) ② 이미 닫힌 시즌이면 `200`(바뀌는 것 없음, `closed_at` 그대로).
- 성공: `closed_at`에 `clock()`을 넣는다. 공개 전·공개 후 모두 받는다. 남의 답 행이 없어도 받는다(어느 쪽 버튼을 보일지는 화면이 `others_answered`로 정한다).
- 닫힌 시즌의 효과: 아래 "닫힌 시즌에서 막히는 것".

### `POST /seasons/{season_id}/reopen` (다시 열기)

- 요청 본문은 보지 않는다.
- 검사 순서: ① 열린 시즌이면 `200`(바뀌는 것 없음) ② 공개 → `409 season_revealed`(Q10-10: 공개 전에만).
- 성공: `closed_at`이 `NULL`이 된다.

### `DELETE /seasons/{season_id}` (시즌 지우기)

- 요청 본문은 보지 않는다.
- 검사 순서: ① 남의 답 행이 하나라도 있으면 `409 others_answered`(12-05, Q10-9: 남의 나만 보는 답도 든다. 보관한 질문·지운 질문에 달린 답도 든다. 남이 답을 모두 지웠으면 들지 않는다).
- 공개 전·공개 후·지난 시즌·닫힌 시즌 모두 받는다(10-B).
- 성공: `204`, 본문 없음. `deleted_at`에 `clock()`을 넣는다. 그 뒤 이 시즌은 위 "지운 시즌" 규칙대로 모든 경로에서 `404`다(이 절의 엔드포인트 포함). 시즌 주인의 답 행은 남는다.
- 동시성: 시즌 지우기와 다른 계정의 `POST /invites/{code}/answers`가 동시에 와도, 둘 다 끝난 뒤 시즌이 지운 시즌이면 그 시즌에 남의 답 행이 없다. 지우기의 응답은 `204` 또는 `409 others_answered`, 답 작성의 응답은 `201` 또는 `404 not_found`(또는 답 작성 계약의 다른 `4xx`)이다.

### 닫힌 시즌에서 막히는 것 (12-05 Q10-10, 12-06 2차)

- 이 절: 질문 더하기, 글 고치기, 다시 보이기, 구역 바꾸기·순서 바꾸기(#295) → `409 season_closed`(위 각 검사 순서의 자리).
- `PUT /seasons/{season_id}/reveal-at`, `PUT /seasons/{season_id}/contribute-closes-at`(#737): 3단계(`season_revealed`) 다음에 닫힌 시즌이면 `409 season_closed`.
- answers 계약: 새 답(`POST /invites/{code}/answers`), 고쳐 남기기(`is_private`가 `false`인 답에 `is_private` 키 없이 `PATCH`의 `body`), 다시 남기기(`PATCH`의 `is_private: false`)는 `409 season_closed`. 나만 보는 답의 저장과 고친 글과 함께 나만 보기(`body` 키가 있는 모든 `PATCH`)도 `409 season_closed`(#426, Q-426a 12-15 대표. 앞 판 #353은 저장을 받았다). 나만 보기(`is_private: true`만)는 받는다. 자리는 answers 계약 "닫힌 시즌·보관한 질문(#280)".
- 막히지 않는 것: 읽기(`GET`), 나만 보기(`PATCH` `is_private: true`만), 답 지우기, 시즌 이름 고치기, 보관·지우기, 전환 간격 바꾸기(`PUT /seasons/{season_id}/past-season-at`, #330, flows 10-C "닫힌 시즌에서 되는 것"), `PUT /seasons/{season_id}/visibility`(공개 전 규칙 그대로), 시즌 닫기·지우기, 공개 시각의 공개와 명단 고정(#173).
- 동시성: 닫기가 `200`(닫힘으로 바꿈)을 받으면, 그 뒤에 시즌 잠금을 잡은 답 작성은 `409 season_closed`다. 판정: 닫기와 동시에 온 답 작성들이 모두 끝난 뒤, 그 시즌의 답 행 중 `created_at >= closed_at`인 것이 없다.

### 시즌 관리 경계

- 이름: 지난 시즌 시각(`past_season_at`, 간격을 바꾸지 않은 시즌은 `reveal_at` + 14일) − 1µs에 `200`, 그 시각에 `409 season_past`. 공개 후·닫힌 시즌에도 `200`.
- 질문 더하기: 200자 `201`, 201자 `400 invalid_question_text`. 가장 큰 `position`이 199인 시즌(보이는 공개 전 질문은 30개 미만)에 더하기 → `201`(가장 큰 `position` 200. 공개일 질문이 없고 모두 `"present"`면 새 질문의 `position`이 200, #295 "구역 끝 자리"), 그다음 더하기 → `409 too_many_questions`. `reveal_at` − 1µs에 `201`, `reveal_at`에 `409 season_revealed`. 보이는 공개 전 질문 29개 → `201`, 30개 → `409 too_many_questions`. 보관한 질문이 있어도 보이는 것만 센다. 공개 뒤 질문은 세지 않는다.
- 같은 글: `"올해 가장 큰 일은?"`이 보이면 `" 올해  가장 큰 일은 ? "`, `"올해, 가장 큰 일은!"`은 `409 duplicate_question`. 같은 글의 질문이 보관돼 있으면 `201`. `"Hi"`와 `"hi"`는 다른 글이다.
- 글 고치기: 답 없는 공개 전 질문과 공개일 질문은 200자까지 `200`, 201자는 `400 invalid_question_text`. 시즌을 만들 때 저장한 101–200자 글은 그대로 읽히며, 고칠 수 있는 질문은 그 길이로도 고칠 수 있다. 나만 보는 답 하나가 있어도 `409 question_locked`. 자기 글과 같은 글로 고치면 `200`(자기는 비교에서 뺀다).
- 보관·지우기: 공개 전 질문이 하나 남은 시즌에서 그것을 보관·지우면 `409 last_question`(공개일 질문이 있어도). 공개일 질문을 보관·지우면 `409 reveal_question`.
- 보이는 답 0: 계정 X의 보이는 답이 질문 A에만 있으면 A 보관·지우기 `409`. X가 B에 답을 남긴 뒤에는 `200`. X의 A 답이 나만 보는 답이면 X는 검사에 들지 않는다. 링크 시즌 주인의 보이는 답이 A에만 있으면 `409`. 혼자 시즌 주인의 답이 A에만 있으면 `200`. 링크 때 남긴 남의 답이 혼자 시즌의 A에만 있으면 `409`.
- 다시 보이기: 보이는 공개 전 질문 29개 → `200`, 30개 → `409 too_many_questions`. 지난 시즌 → `409 season_past`.
- 닫기: 지난 시즌 시각 − 1µs에 `200`, 그 시각에 `409 season_past`. 다시 열기: `reveal_at` − 1µs에 `200`, `reveal_at`에 `409 season_revealed`.
- 시즌 지우기: 남의 답이 없으면 `204`. 남의 나만 보는 답 하나 → `409 others_answered`. 남이 답을 남겼다가 지운 뒤 → `204`. 주인 답만 있으면 `204`이고 주인 답 행은 남는다. 지운 뒤 `GET /seasons/{season_id}` → `404`, `GET /invites/{code}` → `404`.
- 닫힌 시즌: 새 답 `409 season_closed`, 고쳐 남기기 `409 season_closed`, 나만 보기 `200`, 답 지우기 `204`. 다시 연 뒤 새 답 `201`.

## 질문 구역과 순서 (#295)

질문마다 구역(지난날·오늘·다가올 날)을 둔다. 시즌 주인은 구역을 바꾸고, 구역 안에서 질문 순서를 바꾼다. 규칙 원본: flows 5절("질문 다듬기 화면: … 구역 머리글로 묶음, 끌기는 구역 안에서만", "고치기 시트에서 구역을 바꾼 질문은 새 구역 맨 끝. 끌어 놓은 순서는 그대로 저장되고 참여자도 그 순서로 본다", "질문 더하기 … 구역 고르기 시트(기본 오늘)", Q5-4, Q5-7, Q5-8), 10-B 질문 다듬기 줄, 18절 용어 "구역". 변경 등급: 동작 변경(응답 키, 요청 키, 오류 코드, 저장 형식이 바뀐다). 승인: 12-12 대표.

### 구역 값

- `zone`은 `"past"`(지난날), `"present"`(오늘), `"future"`(다가올 날) 셋 중 하나다. 대소문자가 다른 값, 다른 문자열, 문자열이 아닌 타입은 구역 값이 아니다.
- **구역 순위**: `"past"` 0, `"present"` 1, `"future"` 2. 화면과 응답의 구역 순서는 이 순위다.
- 공개 전 질문(`"before_reveal"`)의 `zone`은 늘 셋 중 하나다.
- 공개 뒤 질문(`"after_reveal"`, 공개일 질문)의 `zone`은 늘 `null`이다. 공개일 질문은 구역 밖에 둔다(12-12 대표, Q-295a A, #296). 읽기 시트와 다이어리에서 공개 전 질문 다음에 저장 순서대로 보인다.

### 데이터

- `Question.zone: str | None` — CHECK: `answer_phase = 'before_reveal'`이면 `zone IN ('past', 'present', 'future')`, `answer_phase = 'after_reveal'`이면 `zone IS NULL`. 이 CHECK를 어기는 행은 DB가 받지 않는다(`IntegrityError`).
- ORM으로 공개 전 질문을 만들 때 `zone`을 생략하면 `"present"`다. 공개 뒤 질문은 `NULL`이다.
- 마이그레이션(번호는 PM이 구현 브리핑에서 정한다)은 이미 있는 공개 전 질문 행(어느 상태든)을 `"present"`로, 공개 뒤 질문 행을 `NULL`로 채운 뒤 CHECK를 건다(정함 12-12 대표, Q-295b A). `position`은 바꾸지 않는다.
- `downgrade`는 `zone` 열과 CHECK를 지운다. `"present"`가 아닌 공개 전 질문 행이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(주인이 정한 구역을 말없이 잃지 않는다. #280 `0016`과 같은 방식).

### position 불변식

모든 시즌에서, 성공한 어느 요청 뒤에도 다음 셋이 참이다. 실패한 요청은 `position`을 바꾸지 않는다.

1. 그 시즌의 질문 행(어느 상태든, 공개 전·공개 뒤 모두)이 N개면 `position` 값은 정확히 1, 2, …, N이다. (가정: 지금까지의 경로는 이 모양만 만든다. 마이그레이션은 이 성질을 확인하지 않는다.)
2. 그 시즌의 공개 전 질문 행(어느 상태든)을 `position` 오름차순으로 늘어놓으면 구역 순위가 줄지 않는다. 공개 뒤 질문 행의 자리는 이 규칙에 들지 않는다.
3. 질문 자리를 바꾸는 요청(질문 더하기, 구역 바꾸기, 순서 바꾸기)은 대상 질문 말고 다른 행끼리의 `position` 상대 순서를 바꾸지 않는다.

- 응답의 질문 목록(`SeasonDetail.questions`, `InviteSeason.questions`, answers 계약의 `summary.questions`)은 지금처럼 `position` 오름차순이다. 그래서 공개 전 질문은 구역별로 묶여 나온다.
- `UNIQUE(season_id, position)`과 CHECK `1 <= position <= 200`은 그대로다.

### 구역 끝 자리

질문 더하기와 구역 바꾸기가 쓰는 자리다. 구역 `z`의 끝 자리는 다음과 같다.

- 대상 질문을 뺀 그 시즌의 공개 전 질문 행(어느 상태든) 중 구역 순위가 `z` 이하인 행이 있으면: 그중 `position`이 가장 큰 행의 바로 뒤.
- 그런 행이 없으면: 대상 질문을 뺀 공개 전 질문 행 중 `position`이 가장 작은 행의 바로 앞. 공개 전 질문 행이 하나도 없으면 `position` 1.
- "바로 뒤·바로 앞"에 넣은 뒤 서버는 그 시즌의 행 `position`을 불변식 1의 모양으로 다시 매긴다. 공개 뒤 질문 행도 다시 매기는 데 든다.
- 결과(응답으로 확인): `SeasonDetail.questions`에서 `zone`이 `z`인 항목 중 대상 질문이 맨 뒤다.

### `SeasonDetail`·`InviteSeason`에 더하는 것 (#295)

- `SeasonDetail.questions` 항목과 `InviteSeason.questions` 항목에 `"zone": "past" | "present" | "future" | null`을 더한다. 값은 저장된 값이다.
- 공개 전후, 보는 사람(로그인 여부, 시즌 주인·참여자 여부), 닫힌 시즌 여부와 상관없이 같은 값이다.
- 공개 전 공개일 질문 숨기기(#137)는 그대로다. 공개일 질문의 `zone`은 `null`이라 숨길 값이 없다.
- 위 두 모양의 "키는 정확히 이것뿐이다" 규칙은 `zone`을 포함해 그대로다. `SeasonDetail.questions` 항목은 일곱 키, `InviteSeason.questions` 항목은 다섯 키다.
- `JoinedSeasonItem`에는 질문이 없어 그대로다.

### `POST /seasons`의 질문 항목 (#295)

- 문자열 항목: 공개 전 질문이고 `zone`은 `"present"`다(정함 12-12 대표, Q-295b A).
- 객체 항목 `{"text", "answer_phase", "zone"}`: 공개 전 질문이면 `zone` 키가 없거나 `null`일 때 `"present"`, 구역 값이면 그 값이다. 그 밖의 값은 `400 invalid_questions`(검사 ④의 자리. 따로 `invalid_zone`을 쓰지 않는다).
- 공개 뒤 질문 객체의 `zone` 키는 무시한다. 저장값은 `null`이다.
- 공개 전 질문 항목을 배열 순서대로 늘어놓았을 때 구역 순위가 줄어드는 곳이 있으면 `400 invalid_questions`다(예: `"future"` 다음 `"past"`). 서버는 질문을 다시 늘어놓지 않는다. 공개 뒤 질문 항목은 배열 어디에 있어도 이 검사에 들지 않는다.
- `position`은 지금처럼 배열 순서대로 1, 2, …, n이다.
- 예: `["가", {"text": "나", "zone": "past"}]` → `400 invalid_questions`(`"present"` 다음 `"past"`). `[{"text": "가", "zone": "past"}, "나", {"text": "다", "answer_phase": "after_reveal", "zone": "past"}, {"text": "라", "zone": "future"}]` → `201`, 구역 `past`, `present`, `null`, `future`, `position` 1–4.

### `POST /seasons/{season_id}/questions`의 `zone` (#295)

- 위 "질문 더하기" 검사 ④a: `zone` 키가 없거나 `null`이면 `"present"`(5절 "구역 고르기 시트(기본 오늘)"). 구역 값이 아니면 `400 invalid_zone`.
- 자리: 그 구역의 끝 자리("구역 끝 자리"). 보태기 마감·공개 전 규칙은 지금 그대로다.

### `PATCH /seasons/{season_id}/questions/{question_id}`: 구역 바꾸기 (`{"zone"}`, `{"text", "zone"}`)

5절 고치기 시트의 구역 칸이다. 같은 시트의 질문 칸과 같은 때에만 된다(10-B 질문 다듬기 줄: 고치기는 공개 전·열린 시즌만).

- 검사 순서: ① `400 invalid_body`(위 키 묶음 규칙) ② 공개 → `409 season_revealed`(Q5-7) ③ 닫힌 시즌 → `409 season_closed` ④ 공개 뒤 질문(공개일 질문) → `409 reveal_question` ⑤ 보관한 질문이면 `409 question_locked`. `text`가 있는 묶음(`{"text", "zone"}`)은 그 질문에 답 행이 하나라도 있어도(나만 보는 답 포함) `409 question_locked`다(Q5-4 글 잠금). (#737) 보탠 질문에 `text`가 있는 묶음도 `409 question_locked`다. `{"zone"}`만은 받는다(12-12). `{"zone"}`만 보낸 요청은 답이 달린 질문도 받는다(정함 12-12 대표, Q-295c B) ⑥ `text`가 있으면 질문 더하기 ④와 같은 규칙 → `400 invalid_question_text` ⑦ `zone`이 구역 값이 아니면(`null` 포함) `400 invalid_zone` ⑧ `text`가 있으면 이 질문 말고 보이는 질문 중 같은 글 → `409 duplicate_question`.
- 성공 `200 {"season": SeasonDetail}`:
  - 새 `zone`이 지금 값과 다르면: `zone`이 바뀌고, 그 질문은 새 구역의 끝 자리로 간다(5절 "새 구역 맨 끝").
  - 새 `zone`이 지금 값과 같으면: 자리는 그대로다(맨 끝으로 가지 않는다).
  - `text`가 있으면 글도 바뀐다. 한 요청은 글과 구역을 둘 다 바꾸거나 아무것도 바꾸지 않는다.
  - `answer_phase`, `state`는 그대로다.

### `PATCH /seasons/{season_id}/questions/{question_id}`: 순서 바꾸기 (`{"zone_index"}`)

5절 "끌기는 구역 안에서만". 구역은 바뀌지 않는다.

- 용어: **구역 목록** = 대상 질문과 같은 구역의 보이는 공개 전 질문을 `position` 오름차순으로 늘어놓은 목록(대상 포함). 보관한 질문·지운 질문은 들지 않는다. n = 구역 목록의 길이.
- `zone_index`: 대상 질문이 구역 목록에서 놓일 자리(1부터 센다).
- 검사 순서: ① `400 invalid_body` ② 공개 → `409 season_revealed`(10-B 공개 후 칸에 순서 바꾸기가 없다) ③ 닫힌 시즌 → `409 season_closed`(10-B 닫힌 시즌 칸: 보관·지우기만) ④ 공개 뒤 질문 → `409 reveal_question` ⑤ 보관한 질문 → `409 question_locked`(보관한 질문은 구역 목록에 들지 않는다) ⑥ `zone_index`가 JSON 정수가 아니거나(`true`·`false`, `1.0`, 문자열, `null` 포함) 1보다 작거나 n보다 크면 `400 invalid_zone_index`.
- 답이 달린 질문도 순서를 바꾼다(정함 12-12 대표, Q-295c B. 글은 바뀌지 않는다).
- 성공 `200 {"season": SeasonDetail}`:
  - 구역 목록에서 대상 질문이 `zone_index`번째가 된다. 구역 목록의 다른 질문끼리 순서는 그대로다.
  - 자리: 대상을 뺀 구역 목록을 L'이라 한다. `zone_index` ≤ n − 1이면 L'의 `zone_index`번째 질문 행의 바로 앞이다. `zone_index` = n이면 L'의 마지막 질문 행의 바로 뒤다. 그 뒤 불변식 1의 모양으로 다시 매긴다.
  - 지금 자리와 같은 `zone_index`면 아무것도 바뀌지 않는다(`200`).
  - `zone`, 글, `answer_phase`, `state`는 그대로다.
- 보관한 질문은 자기 상대 자리를 지킨다(불변식 3). 다시 보이게 하면 그 자리에서 구역 목록에 다시 든다.

### 질문 구역과 순서의 경계

- 구역 값: `"past"`, `"present"`, `"future"` → 성공. `"Past"`, `"today"`, `""`, `1` → 질문 더하기·구역 바꾸기 `400 invalid_zone`, 시즌 만들기 `400 invalid_questions`. 질문 더하기의 `null`·키 없음 → `"present"`. 구역 바꾸기의 `null` → `400 invalid_zone`.
- 질문 더하기 자리: 구역이 `past` A, `present` B, `future` C(`position` 1–3)이고 공개일 질문 R이 4인 시즌에 `past` 질문 D를 더하면 순서는 A, D, B, C, R(`position` 1–5)이다. `future` 질문 E를 더하면 A, B, C, E, R이다. `past` 질문이 없는 시즌에 `past` 질문을 더하면 첫 공개 전 질문 행의 바로 앞이다.
- 구역 바꾸기: 위 시즌(A, B, C, R)에서 A(`past`)를 `future`로 바꾸면 B, C, A, R이고 A의 `zone`은 `"future"`다. 같은 구역으로 보내면 자리가 그대로다. 답이 하나 있는 질문(나만 보는 답 포함)에 `{"zone"}` → `200`, `{"text", "zone"}` → `409 question_locked`(구역도 바뀌지 않는다). 보관한 질문 → `409 question_locked`. 공개일 질문 → `409 reveal_question`. `reveal_at` − 1µs에 `200`, `reveal_at`에 `409 season_revealed`.
- `{"text", "zone"}`에서 글이 `duplicate_question`에 걸리면 `zone`도 바뀌지 않는다.
- 순서 바꾸기: 구역 목록 [P1, P2, P3]에서 P3에 `zone_index` 1 → [P3, P1, P2]. P1에 3 → [P2, P3, P1]. `0`, `4`, `true`, `1.0`, `"1"` → `400 invalid_zone_index`. 구역에 보이는 질문이 하나면 `1`만 `200`이고 `2`는 `400`. 보관한 질문 → `409 question_locked`. 공개 → `409 season_revealed`. 닫힌 시즌 → `409 season_closed`.
- 보관한 질문의 순서: 같은 구역 [P1, X(보관), P2]에서 P2에 `zone_index` 1 → 응답 순서 P2, P1, X(X는 P1 바로 뒤를 지킨다). 그 뒤 X를 다시 보이게 하면 구역 목록은 [P2, P1, X]다.
- 키 묶음: `{"zone_index": 1, "zone": "past"}`, `{"archived": true, "zone": "past"}`, `{}`, `{"position": 2}` → `400 invalid_body`.
- 불변식: 어느 요청 순서 뒤에도 그 시즌 질문 행의 `position`은 1..N이고, 공개 전 질문 행의 구역 순위는 `position` 순으로 줄지 않는다. 질문 더하기는 `position` 최댓값을 1 키운다. 구역 바꾸기·순서 바꾸기는 최댓값을 바꾸지 않는다(행 상한 200을 쓰지 않는다).

## 질문 보태기 (#737, 12-24 PM 확정)

참여자가 공개 전 질문을 보태고, 보탠 사람이 자기 보탠 질문을 고치고 지운다. 시즌 주인은 보탠 질문의 구역·순서·보관·지우기를 지금 엔드포인트로 한다. 규칙 원본: flows 5절, `docs/product/requirements/participant-questions.md` "정한 것"(12-24 Q-737-1–10). 변경 등급: 동작 변경(새 엔드포인트, 응답 키, 저장 형식, 시즌 주인 글 고치기의 거절 하나). 승인: 12-24 대표(PM 전달).

### 용어

- **보탠 질문**: `Question.added_by_user_id`가 `NULL`이 아닌 질문. **보탠 사람**: 그 계정.
- **보태기 마감**: ~~`contribute_closes_at(reveal_at)` = `reveal_at` − 259,200초~~(12-04 Q5-2, 12-06 8차 Q5-10. 12-24 대표가 덮음) `contribute_closes_at(reveal_at, contribute_deadline)` = `contribute_deadline`이 `NULL`이면 `reveal_at`, 아니면 `min(contribute_deadline, reveal_at)`. `SeasonDetail.contribute_closes_at`과 같은 값이다. 잠근 뒤 읽은 두 값으로 계산한다. 12-24 대표 원문: "질문 추가는 마감일을 우리가 정하는게 아니라, 시즌 만드는 사람이 정하도록 해야지. 그리고 이번에 같이 넣고싶음".
- **참여자**, **볼 수 있는 계정**: answers 계약 "용어" 그대로(보이는 답이 하나 이상인 계정, 12-15 #420).
- **답 있음**: 그 질문에 답 행이 하나 이상 있다(나만 보는 답 포함). `SeasonDetail.questions[].has_answers`와 같은 판정.
- **보탤 수 있는 계정**: 시즌 주인이 아닌 참여자.
- **보태기 열림**: 공개 전 × 열린 시즌 × `clock() < contribute_closes_at`.

### 데이터

- `Question.added_by_user_id: UUID | None` — FK `users.id` `ON DELETE SET NULL`. 처음 `NULL`. `POST /invites/{code}/questions`만 채운다. 이 계약의 어떤 엔드포인트도 바꾸지 않는다(계정 삭제의 `SET NULL`만, `contracts/accounts-delete.md` "보탠 질문").
- CHECK: `added_by_user_id IS NULL OR answer_phase = 'before_reveal'`(보태기는 공개 전 질문만).
- 계정 삭제가 찾을 수 있게 `added_by_user_id`에 인덱스를 둔다(모양은 db-reviewer).
- 마이그레이션(번호는 PM이 구현 브리핑에서 정한다): 열·FK·CHECK·인덱스를 더한다. 이미 있는 행은 `NULL`. `downgrade`는 더한 것을 지운다. 보탠 질문이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(보탠 사람 표시를 말없이 잃지 않는다. `0016`과 같은 방식).

### 보태기 마감 정하기 (#737, 12-24 대표)

데이터:

- `Season.contribute_deadline: datetime | None` — 시간대 있는 시각. `NULL`은 "공개 때까지"다. ORM 기본값은 `None`.
- `reveal_at`과 비교하는 CHECK는 두지 않는다. 공개일을 앞당기면 저장된 값이 `reveal_at`보다 늦을 수 있다.
- 마이그레이션(번호는 PM이 정한다): 열을 더한다. 이미 있는 시즌은 모두 `NULL`이다. `downgrade`는 열을 지운다. `NULL`이 아닌 시즌이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다.
- 저장: 받은 시각이 `reveal_at`과 같은 시각이면 `NULL`로 저장한다. 이유: 뜻이 "공개 때까지"와 같고, 공개일을 미뤄도 그 뜻이 남는다.
- 공개일 바꾸기는 `contribute_deadline`을 바꾸지 않는다. 이유: 시즌 주인이 고른 시각을 말없이 지우지 않는다. 공개일을 앞당겼다가 되돌리면 주인이 고른 시각이 다시 맞다. 계산(`min`)이 공개 뒤 보태기를 막는다.

`PUT /seasons/{season_id}/contribute-closes-at`:

- 인증, CSRF `403`, CORS, 캐시 금지, 준비 실패·naive `clock`의 `503`, 잠금(시즌 행 `FOR UPDATE` 뒤 `clock()` 한 번)은 `PUT /seasons/{season_id}/reveal-at`과 같다.
- 요청: `{"contribute_closes_at": str | null}`. `null`은 "공개 때까지"다. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. `404 not_found`(`reveal-at`과 같은 규칙)
  3. 공개(고정된 시즌 포함) → `409 season_revealed`
  4. 닫힌 시즌 → `409 season_closed`
  5. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  6. `contribute_closes_at`: 키가 없음, 문자열·`null`이 아닌 타입, `POST /seasons`의 `reveal_at` 형식이 아님 → `400 invalid_contribute_closes_at`
  7. 문자열이면 `clock() < contribute_closes_at <= reveal_at`(잠근 뒤 읽은 값)이 아니면 `400 invalid_contribute_closes_at`. 지난 시각과 지금은 거절한다. 이유: 지난 시각은 잘못 고른 값일 때가 많다. "지금 + 1시간" 여유는 두지 않는다(마감은 다시 미룰 수 있다).
- 성공: `200 {"season": SeasonDetail}`. `contribute_closes_at`만 바뀐다. 같은 값을 다시 보내도 위 규칙대로다.
- 마감이 지난 뒤에도 공개 전이면 받는다. 새 마감이 `clock()`보다 늦으므로 보태기가 다시 열린다.
- 혼자 시즌도 같은 규칙으로 받는다. 화면이 보이지 않을 뿐이다. `PUT .../visibility`는 `contribute_deadline`을 바꾸지 않는다.
- 실패한 요청은 아무것도 바꾸지 않는다. 쿼리 수: 성공 요청 하나에 5개 이하(`reveal-at`과 같은 셈).
- 동시성: 두 기기의 요청이 동시에 오면 잠금 순서대로 처리하고 나중 것이 남는다. 응답은 `200`·`400`·`409`뿐이다. `reveal-at`과 동시에 와도 같다. 판정: 모두 끝난 뒤 `SeasonDetail.contribute_closes_at <= reveal_at`이고, 저장된 값은 `200`을 받은 마감 요청 중 하나의 값(또는 처음 값)이다.

시험 문장(R = `reveal_at`, T = `clock()`, D = 정한 마감):

1. `contribute_closes_at` 없이, 또는 `null`로 만든 시즌: `SeasonDetail.contribute_closes_at` = R. 보태기는 R − 1µs에 `201`, R에 `409 season_revealed`.
2. D로 만든 시즌(T < D < R): `contribute_closes_at` = D(마이크로초까지). 보태기·고치기·지우기는 D − 1µs에 `201`/`204`, D에 `409 contribute_closed`.
3. 만들기와 `PUT` 모두: T → `400`, T + 1µs → 성공, R → 성공, R + 1µs → `400`(코드 `invalid_contribute_closes_at`). 숫자, 날짜만, 오프셋 없음 → `400`. `PUT`에서 키 없음 → `400`.
4. 만들기에서 틀린 `question_set`과 틀린 `contribute_closes_at` → `400 invalid_question_set`. 이미 20개를 만든 계정의 틀린 `contribute_closes_at` → `400 invalid_contribute_closes_at`.
5. D가 지난 뒤 `PUT`으로 D' (T < D' < R) → `200`, 보태기 `201`. D가 지난 뒤 `PUT` `null` → `200`, `contribute_closes_at` = R, 보태기 `201`.
6. 공개일을 R'로 앞당김(R' < D) → `contribute_closes_at` = R'. 이어서 R''로 미룸(D < R'') → `contribute_closes_at` = D.
7. 정하지 않은 시즌과 R을 보내 정한 시즌: 공개일을 R'로 미루면 `contribute_closes_at` = R'.
8. `PUT`: R − 1µs에 `null` → `200`, R에 → `409 season_revealed`. 닫힌 시즌 → `409 season_closed`(본문이 틀려도). 남의 시즌·지운 시즌·주인 없는 시즌 → `404`.
9. 시즌 주인의 질문 더하기는 D 뒤에도 R − 1µs까지 `201`이다(Q5-11 그대로).
10. 공개일까지 72시간이 남지 않은 기존 시즌(`contribute_deadline` `NULL`): 보태기 `201`.
11. 혼자 시즌에 D를 정하고 링크 시즌으로 바꿈 → `contribute_closes_at` = D.

### `SeasonDetail`에 더하는 것

- `SeasonDetail.questions` 항목에 `"added_by_nickname": str | null`을 더한다. 값은 보탠 사람의 지금 `nickname`이다. 보탠 질문이 아니거나 `added_by_user_id`가 `NULL`이면 `null`이다. 항목은 여덟 키다(`id`, `position`, `text`, `answer_phase`, `archived`, `has_answers`, `zone`, `added_by_nickname`).
- `SeasonDetail`은 시즌 주인만 받는다. 그래서 주인은 보탠 사람 닉네임을 늘 본다(flows 5절 "함께한 사람·시즌 주인에게만").
- `InviteSeason`은 #737로 바뀌지 않는다(보는 사람과 상관없는 모양). `contribute_closes_at`도 없다. 참여자 화면은 answers 계약 `viewer.contribute_closes_at`으로 받는다(보탤 수 없는 사람에게 줄 까닭이 없다). `GET /invites/{code}`의 "결과 행에 시즌 주인이 아닌 계정의 `nickname`이 없다" 규칙은 보탠 사람 닉네임에도 그대로다.
- 보는 계정별 값(보탠 사람 닉네임, 내 보탠 질문, 잠김, 보탤 수 있나)은 answers 계약 `GET /invites/{code}/summary`가 준다(answers 계약 "질문 보태기 (#737)").

### 보태기 공통

- 세 엔드포인트(`POST /invites/{code}/questions`, `PATCH /invites/{code}/questions/{question_id}`, `DELETE /invites/{code}/questions/{question_id}`)에 같다.
- 인증, 세션 쿠키 CSRF `403`, CORS, 캐시 금지, 준비 실패 `503`, naive `clock`의 `503`은 answers 계약 `POST /invites/{code}/answers`와 같다.
- 초대 코드 `404 not_found`는 answers 계약 시즌 요약과 같은 규칙이다(형식이 틀림, 없는 코드, 지운 시즌, 주인이 아닌 계정의 혼자 시즌). 인증(`401`)이 먼저다.
- 잠금: 요청은 시즌 행을 `FOR UPDATE`로 잠근 뒤 `clock()`을 한 번 읽는다. 참여자 판정, 단계, 질문·답 상태는 잠근 뒤에 읽는다. 답 작성·고치기·지우기(answers 계약)와 시즌 관리 엔드포인트도 같은 잠금이라 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
- 질문 비교 키(같은 글), 구역 값, 구역 끝 자리, `position` 불변식은 위 "시즌 관리"·"질문 구역과 순서" 그대로다.
- **욕설 거르기**(Q-737-4 B): 앞뒤 공백을 지운 질문 글을 answers 계약 "닉네임 규칙"의 정리 1–4로 정리하고 `nickname_key_of`로 비교 키 K를 만든다. 단, 질문 글은 띄어쓰기를 지우지 않는다: 띄어쓰기로 나뉜 낱말마다 K를 만들어 본다(PM 12-24: 질문은 200자라 띄어쓰기를 지우면 낱말 경계를 넘는 잘못 막음이 잦다. 띄어 써서 피하는 것은 받아들인다). K에 "막는 이름" 3번(`profanity`·`profanity_allow`)을 같은 방법으로 쓴다. 걸리면 `400 question_text_blocked`. 1·2번(사칭 낱말)은 쓰지 않는다. 닉네임의 금지 글자·길이 규칙은 쓰지 않는다(질문 글 규칙은 위 `invalid_question_text`). 시즌 주인의 질문 더하기·고치기에는 쓰지 않는다.
- 서버는 질문 글과 걸린 낱말을 로그(모든 로거·모든 레벨)·오류 본문·행동 이벤트에 남기지 않는다. 오류 본문은 `{"error": "<코드>"}` 하나다.
- 실패한 요청은 아무것도 바꾸지 않는다. 경쟁 때문에 `503`이 나지 않는다.
- 쿼리 수: 성공 요청 하나에 8개 이하(answers 계약 "쿼리 수"의 셈, 인증 포함). 질문·답 수와 상관없다.
- 요청 수 제한이 없다(Q-737-5 A). 질문 행 상한(200)과 보이는 공개 전 질문 상한(30)이 시즌을 막는다. 보탠 사람의 지우기는 행을 지우므로 보태기·지우기를 되풀이해도 행 상한에 닿지 않는다.

### 성능 (#737, 12-24 대표 "느린쿼리나 성능 떨어지지 않게")

쿼리 수 셈은 answers 계약 "쿼리 수"(Engine `before_cursor_execute` 횟수, 인증 포함)다. 상한은 성공 요청에 적용한다.

| 엔드포인트 | 상한 | 바뀜 |
|---|---|---|
| `POST /invites/{code}/questions` | 8 | 새것 |
| `PATCH /invites/{code}/questions/{question_id}` | 8 | 새것 |
| `DELETE /invites/{code}/questions/{question_id}` | 8 | 새것(다시 매기기 포함) |
| `GET /seasons/{season_id}` | #737 전과 같은 수 | `added_by_nickname`을 더해도 늘지 않는다 |
| `GET /seasons` | 4 | 그대로 |
| 관리 엔드포인트(`/seasons/{season_id}/questions...` 등) | 8 | 그대로 |
| `PUT .../reveal-at` 5, `PUT .../visibility` 6, `PUT .../past-season-at` 8 | 그대로 | 그대로 |
| `PUT .../contribute-closes-at` | 5 | 새것 |
| `GET /invites/{code}` | #737 전과 같은 수 | 보탠 사람을 읽지 않는다 |
| `GET /invites/{code}/summary` | 8 | 그대로(answers 계약 "질문 보태기 (#737)") |

- N+1 없음(판정): 아래 두 시즌에서 같은 엔드포인트·같은 종류의 보는 계정의 쿼리 수가 같다. 시즌 S1 = 공개 전 질문 1개, 보탠 질문 0개, 답은 보는 계정의 답 1개뿐(참여자가 보는 경우를 만들려고). 시즌 S2 = 보이는 공개 전 질문 30개(그중 보탠 질문 29개, 보탠 사람 29명) + 보관한 질문 10개 + 공개일 질문 3개 + 답 1000개. 두 시즌 모두 상한 이하다.
- `added_by_nickname`은 질문 목록을 읽는 같은 문장에서 함께 읽는다(스칼라 하위 질의로 `users` 기본 키를 찌른다. 왼쪽 조인은 여러 시즌에서 `users` 전체 읽기가 나와 쓰지 않는다, db-reviewer 12-24). 질문마다 따로 읽지 않는다.
- 답 있음(`has_answers`, 보태기의 `question_locked` 판정, answers 계약 `locked`)은 질문별 존재 여부를 문장 하나로 읽는다(`EXISTS` 하위 질의 또는 `question_id`로 묶은 집계 하나). 질문마다 문장을 따로 내지 않는다. 답 수를 만들지 않는다. 답 본문 열을 읽지 않는다.
- 보태기의 검사는 시즌 잠금 아래에서 다음을 넘지 않는다: 참여자 판정 1문장(보이는 답 `EXISTS`), 그 시즌 보이는 공개 전 질문 글 읽기 1문장(같은 글 비교. 질문 행은 200개 이하라 서버가 비교 키를 계산한다), 보이는 공개 전 질문 수와 가장 큰 `position`을 함께 읽는 집계 1문장, 자리 만들기와 넣기 2문장 이하.
- 잠금 아래에서 바깥 호출(문자, 카카오, 다른 HTTP)이 없다. 글 규칙·욕설 거르기·비교 키 계산은 메모리 안 계산이라 잠금 전에 미리 해도 된다. 응답은 위 "검사 순서"대로다(먼저 계산해도 앞 단계 오류가 이긴다).
- 시즌 행 잠금(`FOR UPDATE`)은 요청 트랜잭션 하나 동안만 잡는다. 공개일 부하 때 답 작성과 같은 잠금이므로 보태기 트랜잭션의 문장은 위 개수를 넘지 않는다.
- 30개 상한의 동시성(판정): 보이는 공개 전 질문이 29개인 시즌에 서로 다른 참여자의 보태기 N개(N ≥ 2, 글은 모두 다름)가 동시에 오면 정확히 1개가 `201`, 나머지는 `409 too_many_questions`다. 28개에 3개가 오면 정확히 2개가 `201`이다. 시즌 주인의 질문 더하기·다시 보이기가 섞여도 같다(같은 시즌 잠금). 모두 끝난 뒤 보이는 공개 전 질문은 30개 이하이고 `position`은 1..N이다. 어느 응답도 `503`이 아니고 교착이 없다.
- 인덱스 후보(**검토 필요: db-reviewer가 정한다**. planner는 정하지 않는다):
  - `questions(added_by_user_id)`(`NULL`이 아닌 행만의 부분 인덱스 후보): 계정 삭제가 보탠 질문을 찾는다.
  - `answers(question_id)` 존재 판정: 지금 `UNIQUE(question_id, user_id)`가 앞 열로 덮는지 확인.
  - 참여자 판정(보는 계정의 그 시즌 보이는 답 `EXISTS`): 지금 인덱스로 시즌 하나 범위 안에서 끝나는지 확인(`answers(user_id, …)` 후보).
  - 같은 글 비교·30개 셈: 지금 `UNIQUE(season_id, position)`으로 충분한지 확인.
- 느린 쿼리 판정(**검토 필요: db-reviewer**): 위 문장마다 `EXPLAIN`에 시즌 하나 범위 밖의 순차 스캔이 없다. 공개일 부하 데이터(`docs/ops/loadtest.md`)에서 확인한다. 시간 기준 숫자는 db-reviewer가 정한다.

### `POST /invites/{code}/questions` (질문 보태기)

- 요청: `{"text": str, "zone": "past" | "present" | "future" (선택)}`. 다른 키(`answer_phase`, `added_by_user_id`, `position`, `archived` 등)는 무시하고 저장 결과에 영향이 없다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. 초대 코드 `404 not_found`
  3. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  4. 보는 계정이 시즌 주인이거나 참여자가 아니면 `403 not_contributor`(Q-737-1 B. 혼자 시즌의 주인, 나만 보는 답만 있는 계정, 답이 없는 계정, 보관한 질문·지운 질문에만 답이 있는 계정 모두)
  5. 공개(`is_revealed`, 고정된 시즌 포함. 지난 시즌도 공개다) → `409 season_revealed`
  6. 닫힌 시즌 → `409 season_closed`(Q-737-8 A)
  7. `clock() >= contribute_closes_at` → `409 contribute_closed`(~~Q5-2, Q5-10~~ 12-24 대표 #737). 마감을 정하지 않은 시즌은 5가 먼저라 이 단계에 걸리지 않는다
  8. `text`: 질문 더하기 ④와 같은 규칙 → `400 invalid_question_text`
  9. `zone`: 키가 없거나 `null`이면 `"present"`. 구역 값이 아니면 `400 invalid_zone`
  10. 욕설 거르기 → `400 question_text_blocked`
  11. 보이는 공개 전 질문 중 같은 글 → `409 duplicate_question`(Q5-17). 공개일 질문(`after_reveal`)과는 비교하지 않는다(PM 12-24: 참여자가 보태기를 되풀이해 공개 전에 숨긴 공개일 질문의 글을 알아내지 못하게 한다)
  12. 보이는 공개 전 질문이 이미 30개 → `409 too_many_questions`
  13. 그 시즌 질문 행의 가장 큰 `position`이 이미 200 이상 → `409 too_many_questions`
- 성공: `201 {"question_id": str (UUID)}`. 키는 이것뿐이다. 새 질문: `state` `"visible"`, `answer_phase` `"before_reveal"`, 글은 앞뒤 공백을 지운 값, `zone`, `added_by_user_id` = 보는 계정. 자리는 그 구역의 끝 자리("구역 끝 자리"). 화면은 성공 뒤 `GET /invites/{code}/summary`를 다시 부른다.
- 시즌 주인의 질문 더하기(`POST /seasons/{season_id}/questions`)는 바뀌지 않는다. 주인은 보태기 마감 뒤에도 공개 전이면 더한다(Q5-11).

### `PATCH /invites/{code}/questions/{question_id}` (보탠 사람의 고치기)

- 요청: 키 묶음이 정확히 `{"text"}`, `{"zone"}`, `{"text", "zone"}` 중 하나다. 세 키 중 아무것도 없거나, `archived`·`zone_index` 키가 있으면 `400 invalid_body`. 다른 키는 무시한다.
- 검사 순서:
  1. 인증 `401`
  2. 초대 코드 `404 not_found`
  3. 질문 `404 not_found`: `question_id`가 UUID가 아님, 없는 질문, 이 시즌의 질문이 아님, 보관한 질문, 지운 질문, 보탠 사람이 보는 계정이 아님. 어느 경우인지 구분할 수 없다
  4. `400 invalid_body`(위 키 묶음 규칙, JSON 객체가 아님)
  5. 공개 → `409 season_revealed`
  6. 닫힌 시즌 → `409 season_closed`
  7. `clock() >= contribute_closes_at` → `409 contribute_closed`(Q5-16)
  8. 답 있음 → `409 question_locked`. 키 묶음과 상관없다(`{"zone"}`만이어도, Q-737-7 B)
  9. `text`가 있으면 질문 더하기 ④와 같은 규칙 → `400 invalid_question_text`
  10. `zone` 키가 있으면 값은 `"past"`·`"present"`·`"future"` 중 하나다. 그 밖의 값과 `null`은 `400 invalid_zone`(PM 12-24: 고치기에서 `null`은 "기본 구역"이 아니다. 보태기의 `null` → `"present"`와 다르다)
  11. `text`가 있으면 욕설 거르기 → `400 question_text_blocked`
  12. `text`가 있으면 이 질문 말고 보이는 공개 전 질문 중 같은 글 → `409 duplicate_question`(공개일 질문과는 비교하지 않는다, POST 11과 같은 이유)
- 참여자 판정을 다시 하지 않는다(보탠 사람은 계정 삭제 말고는 참여자에서 빠지지 않는다, flows 5절).
- 성공: `204`(본문 없음). `text`가 있으면 글이 바뀐다. 새 `zone`이 지금 값과 다르면 `zone`이 바뀌고 그 구역의 끝 자리로 간다. 같으면 자리가 그대로다. 한 요청은 둘을 함께 바꾸거나 아무것도 바꾸지 않는다. `answer_phase`, `state`, `added_by_user_id`는 그대로다. 같은 값을 보내도 `204`다.

### `DELETE /invites/{code}/questions/{question_id}` (보탠 사람의 지우기)

- 요청 본문은 보지 않는다.
- 검사 순서: 1–3은 `PATCH`와 같다(질문 `404` 규칙 포함). 4. 공개 → `409 season_revealed` 5. 닫힌 시즌 → `409 season_closed` 6. `clock() >= contribute_closes_at` → `409 contribute_closed`(flows 5절 planner 판단) 7. 답 있음 → `409 question_locked`(12-02) 8. 마지막 질문(위 "마지막 질문" 정의) → `409 last_question`.
- 성공: `204`. 그 질문 행을 DB에서 지운다(답이 없어 FK `RESTRICT`에 걸리지 않는다). 그 뒤 서버는 그 시즌의 행 `position`을 불변식 1의 모양으로 다시 매긴다. 다른 행끼리의 상대 순서는 그대로다(불변식 3). 질문 글은 어느 표에도 남지 않는다.
- 이 엔드포인트로 지운 질문은 `404`다(다시 지우면 `404`).

### 시즌 주인과 보탠 질문

- 글 고치기: `PATCH /seasons/{season_id}/questions/{question_id}`의 `{"text"}`·`{"text", "zone"}`은 보탠 질문이면 `409 question_locked`(위 검사 ④·⑤에 더함).
- 구역 바꾸기(`{"zone"}`), 순서 바꾸기(`{"zone_index"}`), 보관·다시 보이기, 지우기(`DELETE /seasons/...`)는 주인 질문과 같다. 주인의 지우기는 지금처럼 `state` `"deleted"`로 둔다(행이 남는다).
- 보태기를 끄는 설정은 없다(Q-737-6 A).

### 동시성

- 같은 글을 두 계정이 동시에 보태면 정확히 하나만 `201`, 나머지는 `409 duplicate_question`이다.
- 보이는 공개 전 질문 29개에 보태기 둘이 동시에 오면 정확히 하나만 `201`, 나머지는 `409 too_many_questions`다. 모두 끝난 뒤 보이는 공개 전 질문은 30개 이하다.
- 보탠 사람의 고치기와 다른 계정의 답 작성(answers 계약 `POST /invites/{code}/answers`)이 같은 질문에 동시에 오면: 답 작성이 먼저면 고치기는 `409 question_locked`이고 글이 바뀌지 않는다. 고치기가 먼저면 둘 다 성공한다. 판정: 모두 끝난 뒤 그 질문에 답 행이 있으면, 그 답의 `created_at` 뒤에 성공한 고치기가 없다.
- 보탠 사람의 지우기와 답 작성이 동시에 오면 정확히 하나만 성공한다(지우기 `204`이면 답 작성은 `400 invalid_question`, 답 작성 `201`이면 지우기는 `409 question_locked`).
- 보태기와 공개일 바꾸기·보태기 마감 바꾸기·시즌 닫기가 동시에 오면 시즌 잠금으로 순서가 선다. 판정: 보태기가 `201`이면 그 질문을 만든 순간의 `clock()`은 그때 저장된 `reveal_at`과 `contribute_deadline`으로 계산한 보태기 마감보다 이르고, 그 순간 시즌은 열린 시즌이다.
- 보태기와 보는 계정의 계정 삭제가 동시에 오면, 삭제가 먼저 커밋됐을 때 보태기는 `401`이다. 보태기가 먼저면 그 질문은 계정 삭제의 "보탠 질문" 규칙을 따른다.

### 질문 보태기의 경계

- 보태기 마감: `contribute_closes_at − 1µs`에 보태기·고치기·지우기 `201`/`204`, `contribute_closes_at`에 `409 contribute_closed`(마감을 정하지 않은 시즌은 `409 season_revealed`). ~~공개일을 하루 미룬 뒤에는 새 마감 − 1µs에 `201`. 공개일을 앞당겨 마감이 지난 때가 되면 바로 `409 contribute_closed`.~~ 나머지는 위 "보태기 마감 정하기" 시험 문장 1–11(12-24 대표 #737).
- ~~만들 때 `reveal_at`이 `clock() + 72시간`보다 이른 시즌: 보태기는 처음부터 `409 contribute_closed`.~~ 덮임(12-24 대표 #737): 정하지 않으면 공개 때까지 열린다.
- 누가: 링크 시즌 S에 보이는 답이 하나 있는 계정 A → `201`. 답이 없는 로그인 계정 B → `403 not_contributor`. 시즌 주인 O(답이 있어도) → `403 not_contributor`. 나만 보는 답만 있는 계정(DB에 직접 넣은 행) → `403 not_contributor`. 로그인 없음 → `401`. 혼자 시즌의 주인 → `403 not_contributor`. 혼자 시즌의 다른 계정 → `404`.
- 지운 시즌 → `404`(공개 전이어도).
- 글: 200자 `201`, 201자 `400 invalid_question_text`. 공백만 `400 invalid_question_text`. `"시발"`이 든 글 `400 question_text_blocked`, `"시발점"`이 든 글 `201`. `"올해 시 발표회는?"`(낱말 경계를 넘음) `201`. `"rape"` `400`, `"grape"` `201`.
- 같은 글: 보이는 `"올해 가장 큰 일은?"`이 있으면 `" 올해  가장 큰 일은 ? "` 보태기 `409 duplicate_question`. 같은 글이 보관돼 있으면 `201`. 같은 글이 보이는 공개일 질문뿐이면 `201`(새지 않음).
- 구역: `zone` 없음 → `"present"` 끝 자리. `"past"` → `past` 끝 자리(위 "질문 구역과 순서의 경계"의 질문 더하기 자리와 같다). `"today"` → `400 invalid_zone`.
- 30개: 보이는 공개 전 질문 29개 → `201`, 30개 → `409 too_many_questions`. 보관한 질문·공개일 질문은 세지 않는다.
- 고치기: 답 없는 내 보탠 질문 `{"text"}` → `204`. 같은 질문에 다른 계정의 나만 보는 답 하나 → `{"zone"}`도 `409 question_locked`. 남의 보탠 질문·주인 질문 → `404`. 주인이 보관한 내 보탠 질문 → `404`. 자기 글과 같은 글로 → `204`.
- 지우기: 답 없는 내 보탠 질문 → `204`, 그 뒤 `SeasonDetail.questions`·`InviteSeason.questions`에 없고 `position`은 1..N이다. 답 있음 → `409 question_locked`. 시즌 주인이 다른 공개 전 질문을 모두 보관해 내 보탠 질문 하나만 보일 때 → `409 last_question`.
- 시즌 주인: 보탠 질문에 `{"text"}` → `409 question_locked`(답이 없어도). `{"zone"}` → `200`. 보관 → `200`(Q0-170e에 걸리지 않으면).
- `SeasonDetail.questions[].added_by_nickname`: 보탠 질문은 보탠 사람의 지금 닉네임, 보탠 사람이 닉네임을 바꾸면 다음 요청부터 새 값. 주인 질문은 `null`.
- 새지 않는 것: `GET /invites/{code}`에서 실행된 모든 SELECT의 결과 행에 보탠 사람의 `nickname`·`nickname_key`가 없다(위 `GET /invites/{code}` 규칙 그대로).

## 지난 시즌 전환 간격 (#330)

시즌 주인이 지난 시즌으로 넘어가는 시각을 정한다. 규칙 원본: flows 10-B "지난 시즌 전환일" 줄(공개 전·공개 후·닫힌 시즌 됨, 지난 시즌 안 됨), 9절 Q9-1(관리의 한 줄, 공개일 + 1일 ~ 공개일 + 90일, 넘어간 뒤 되돌리지 않음), 6절 Q6-10 B(공개일을 바꾸면 새 공개일 + 주인이 정한 간격, 바꾼 적 없으면 14일), 0절 "지난 시즌"(기본값 +14일을 쓰던 시즌은 +14일 그대로), 10-C "닫힌 시즌에서 되는 것"·"닫힌 시즌 × 지난 시즌 전환". 변경 등급: 동작 변경(새 엔드포인트, 저장 형식, `past_season_at`·`stage` 계산이 바뀐다). 승인: 12-12 대표.

### 데이터

- `Season.past_season_interval: timedelta` — **전환 간격**. NOT NULL. CHECK `1일 <= past_season_interval <= 90일`(1일 = 86,400초. 달력 날짜 계산이 아니다). ORM 기본값과 DB `server_default`는 14일(1,209,600초).
- 마이그레이션(번호는 PM이 정한다)은 이미 있는 시즌 행(지운 시즌·닫힌 시즌·주인 없는 시즌 포함)을 14일로 채운다(근거: 0절 "기본값(+14일)을 쓰던 시즌은 +14일 그대로", Q6-10 "바꾼 적 없으면 14일"). 그래서 마이그레이션 전후로 모든 시즌의 `past_season_at`과 `stage`가 같다.
- `downgrade`는 열과 CHECK를 지운다. 14일이 아닌 시즌이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(지난 시즌 판정이 말없이 바뀌지 않게 한다).
- `past_season_at` = `reveal_at` + `past_season_interval`. 서버는 `past_season_at`을 저장하지 않는다. 지난 시즌·`stage`·`SeasonDetail.past_season_at`은 모두 이 값 하나로 판단한다.
- 전환 간격은 `PUT /seasons/{season_id}/past-season-at`으로만 바뀐다. 공개일 바꾸기는 간격을 바꾸지 않는다. 그래서 공개일을 바꾸면 `past_season_at`은 새 `reveal_at` + 같은 간격이다(Q6-10 B). 새 값도 늘 공개일 + 1–90일 안이다(0절 "따름").

### `PUT /seasons/{season_id}/past-season-at` (전환 시각 바꾸기)

flows 9절 관리의 한 줄 "지난 시즌으로 넘어가는 날"(Q9-1). 화면은 날짜·시각을 기기 선택기로 고른다(10-B "관리의 날짜·시각 줄(공개일·전환일)은 기기 선택기만"). 12-16 #461부터 컴퓨터(`(hover: hover) and (pointer: fine)`)는 달력과 시각 목록으로 고른다. 요청 모양은 같다(flows 10절 "날짜·시각 고르기"). 그래서 요청은 간격이 아니라 시각이다(정함 12-12 대표, Q-330b A: 날짜·시각으로 받는다).

- 인증, 세션 쿠키 CSRF `403`, CORS, 캐시 금지, 준비 실패 `503`, naive `clock`의 `503` 순서는 `PUT /seasons/{season_id}/reveal-at`과 같다. 잠금(시즌 행 `FOR UPDATE` 뒤 `clock()`을 한 번 읽음)은 "관리 엔드포인트 공통"과 같다.
- 요청: `{"past_season_at": str}`. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. `404 not_found`(`reveal-at`과 같은 규칙: UUID 아님, 없는 시즌, 남의 시즌, 주인 없는 시즌, 지운 시즌)
  3. 지난 시즌(`clock() >= ` 지금 저장된 값으로 계산한 `past_season_at`) → `409 season_past`(Q9-1: 넘어간 뒤에는 되돌리지 않는다)
  4. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  5. `past_season_at`: 형식은 `POST /seasons`의 `reveal_at`과 같다(오프셋 필수). 키가 없음, `null`, 형식이 틀림 → `400 invalid_past_season_at`.
  6. 범위: `reveal_at + 1일 <= past_season_at <= reveal_at + 90일`이 아니면 `400 invalid_past_season_at`(Q9-1). `reveal_at`은 잠근 뒤 읽은 저장된 값이다.
  7. `past_season_at < clock() + 1시간`이면 `400 invalid_past_season_at`(정함 12-12 대표, Q-330a A. 공개 뒤에 간격을 줄여 바로 지난 시즌이 되는 일을 막는다. 공개일 바꾸기의 "지금 + 1시간"과 같은 여유).
- 공개 전·공개 후(고정된 시즌 포함)·닫힌 시즌 모두 받는다(10-B, 10-C). 공개 전이면 6단계를 지난 값은 7단계도 늘 지난다(`reveal_at > clock()`이므로 `reveal_at + 1일 > clock() + 1시간`).
- 성공: `200 {"season": SeasonDetail}`. 서버는 `past_season_interval`을 `past_season_at − reveal_at`(마이크로초까지)으로 저장한다. 응답의 `past_season_at`은 보낸 시각과 같은 시각이다(오프셋은 달라도 된다). `reveal_at`, `contribute_closes_at`, `closed`, 질문, 그 밖의 키는 그대로다.
- 지금과 같은 값을 보내도 위 규칙대로다(범위 안이면 `200`, 바뀌는 것 없음).
- 실패한 요청은 아무것도 바꾸지 않는다. 경쟁 때문에 `503`이 나지 않는다.
- 쿼리 수: 성공 요청 하나에 8개 이하("관리 엔드포인트 공통"과 같은 셈).
- 일어나면 안 되는 것: 지난 시즌이 이 요청으로 지난 시즌이 아니게 되는 일(3단계). 이 요청이 `200`을 준 순간 그 시즌이 지난 시즌인 일(7단계). 간격이 1일보다 짧거나 90일보다 긴 시즌(CHECK).
- 동시성: 같은 시즌에 이 요청과 `PUT /seasons/{season_id}/reveal-at`이 동시에 와도 시즌 잠금으로 서로의 앞이나 뒤에 일어난 것처럼 끝난다. 응답은 `200`·`400`·`409`뿐이다. 판정: 끝난 뒤 저장된 값에서 `past_season_at − reveal_at`은 1–90일 안이다. 둘 다 `200`이면 간격은 `past-season-at` 요청이 정한 값(그 요청이 잠근 뒤 본 `reveal_at`과 보낸 시각의 차이)이다.

### 지난 시즌 전환 간격의 경계

- 공개일 R인 시즌: `R + 1일 − 1µs` → `400`, `R + 1일` → `200`, `R + 90일` → `200`, `R + 90일 + 1µs` → `400`. `R`(간격 0) → `400`. `R + 91일` → `400`. `R − 1일` → `400`.
- 간격 30일로 바꾼 뒤 `GET /seasons/{season_id}`의 `past_season_at` = `R + 30일`이다. `GET /seasons`의 `stage`는 `R + 30일 − 1µs`에 `"revealed"`, `R + 30일`에 `"past"`다.
- 공개 전에 간격을 30일로 바꾸고 공개일을 R'로 바꾸면 `past_season_at` = `R' + 30일`이다. 간격을 바꾸지 않은 시즌은 `R' + 14일`이다.
- 공개 뒤 지금이 `R + 20일`이고 간격이 30일인 시즌: `R + 20일 + 1시간`으로 바꾸기 → `200`(간격 20일 + 1시간). `R + 20일 + 1시간 − 1µs` → `400 invalid_past_season_at`(Q-330a). `R + 10일` → `400 invalid_past_season_at`.
- 지난 시즌: `past_season_at − 1µs`에 `200`, `past_season_at`에 `409 season_past`. 지난 시즌에서는 범위 안의 값이어도 `409`다(3단계가 먼저다).
- 닫힌 시즌: 공개 전·공개 후 모두 `200`. 닫힌 시즌도 정한 시각에 지난 시즌이 된다(10-C "닫힌 시즌 × 지난 시즌 전환": 그대로 일어난다).
- 형식: `"2026-12-30"`(날짜만), `"2026-12-30T19:00:00"`(오프셋 없음), `1767088800`(숫자) → `400 invalid_past_season_at`.
- 지난 시즌 경계를 쓰는 다른 요청(이름 고치기, 닫기, 다시 보이기)도 바뀐 간격을 따른다: 간격 20일인 시즌의 이름 고치기는 `R + 20일 − 1µs`에 `200`, `R + 20일`에 `409 season_past`.

## 대표 확인 (#295, #330, 모두 정함 12-12)

flows에 답이 없어 위 계약은 추천으로 썼다. 대표가 정한 줄은 "정함(12-12 대표)", 아직 묻는 줄은 "가정"으로 표시한다. 대표가 다른 것을 고르면 PM이 그 문장과 인수 테스트를 같은 작업에서 고친다.

| 번호 | 질문 | 선택지 | 추천 | 이유 |
|---|---|---|---|---|
| Q-295a (정함 12-12 대표: A, 원문 "응 그렇게하고") | 공개일 질문의 구역 | A `null`(구역 밖, 따로 하나) / B 세 구역 중 하나(예: 다가올 날) | A | 공개일 질문의 수는 5절 Q5-8의 #296 결정을 따른다. 여전히 구역 밖에 두며, 웹은 구역을 보내지 않는다 |
| Q-295b (정함 12-12 대표: A) | 구역이 없는 기존 공개 전 질문과, 구역 없이 온 질문(문자열 항목, `zone` 없는 더하기)의 구역 | A `"present"`(오늘) / B `null`(넷째 묶음 "구역 없음") / C 질문 세트 기본 문장과 같으면 콘텐츠 표의 구역, 아니면 오늘 | A | 5절 "구역 고르기 시트(기본 오늘)"와 같다. B는 화면에 넷째 묶음이 생긴다. C는 규칙이 길고 12/25 전 실제 시즌이 적다 |
| Q-295c (정함 12-12 대표: B, 원문 "그래". 글은 계속 잠근다) | 답이 달린 질문·보관한 질문의 구역 바꾸기와 순서 바꾸기 | A 구역 바꾸기는 글 고치기와 같이 막고(`question_locked`), 순서 바꾸기는 답이 있어도 된다 / B 둘 다 답이 있어도 된다 / C 둘 다 막는다 | A | Q5-4 "답이 달린 질문은 누구도 고치지 않는다(보관·지우기만)"를 글자대로 읽었다. 구역은 고치기 시트의 칸이다. 끌기는 고치기가 아니다 |
| Q-295d (정함 12-12, PM 해석: 서버가 구역을 데이터로 싣는다. 모양은 위 `GET /season-options` 질문 객체) | `GET /season-options`가 세트 질문의 구역을 줄까 | A 준다(후속 계약 변경, 콘텐츠 표의 구역) / B 웹이 자기 표로 채운다 | A | 문장을 서버가 주는 까닭(#172)과 같다. 이 PR 범위 밖이라 후속 이슈로 둔다 |
| Q-330a (정함 12-12 대표: A) | 공개 뒤 전환 시각을 지금보다 이르게(또는 바로) 바꾸기 | A `clock() + 1시간`보다 이르면 거절 / A2 `clock()`보다 이르거나 같으면 거절 / B 받는다(바로 지난 시즌, 되돌릴 수 없음) | A | Q9-1 "넘어간 뒤 되돌리지 않는다"라서 실수로 고른 시각이 되돌릴 수 없는 결과를 만든다. 공개일 바꾸기 하한(Q6-7 "지금 + 1시간")과 같은 모양 |
| Q-330b (정함 12-12 대표: A) | 전환 시각의 단위 | A 시각(분·초까지, 화면은 날짜·시각 선택기) / B 날짜 단위(간격을 정수 일로, 시각은 공개 시각과 같게) | A | 10-B "관리의 날짜·시각 줄(공개일·전환일)은 기기 선택기만" |


## 공개 이름 (#172)

`server-foundation.md` "기능 폴더"의 `app.features.seasons` 목록에 더한다(이 밖의 새 이름은 밑줄로 시작한다).

- `async def find_by_invite_code(session, code, *, viewer_id: uuid.UUID | None = None) -> Season | None`, `async def find_invite_with_owner_nickname(session, code, *, viewer_id: uuid.UUID | None = None) -> tuple[Season, str | None] | None`: 시그니처만 바뀐다(반환은 지금 그대로). `code`는 정규형이나 보여주는 형(`normalize_invite_code`가 받는 것)이고, 형식이 틀리면 DB를 거치지 않고 `None`. `viewer_id`가 그 시즌 주인이면 `private` 시즌도 찾는다("혼자 시즌의 초대 코드 경로"). `None`이면 지금처럼 `link`·`public`만.
- `change_reveal_at`, `change_visibility`: 두 `PUT`의 서비스 진입점(같은 기능의 `api.py`만 쓴다). 거절은 `Refused(code)`(`409`·`404` 오류 코드)로 돌려준다.
- `SeasonView.question_set`.
- (#280) 서비스 진입점 `rename_season`, `add_question`, `change_question`, `delete_question`, `close_season`, `reopen_season`, `delete_season`(같은 기능의 `api.py`만 쓴다). 거절은 `Refused(code)`로 돌려준다. 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#280) `app.features.seasons.rules`에 순수 함수 둘: `is_past_season(reveal_at, now, *, interval=timedelta(days=14)) -> bool`(`now >= past_season_at(reveal_at, interval)`. `interval` 키워드 인자는 #330에서 더한다), `question_text_key(text: str) -> str`(위 "질문 비교 키"). 모델 열 `Question.state`, `Season.closed_at`.
- (#737) 모델 열 `Question.added_by_user_id`. 서비스 진입점 `contribute_question`, `change_contributed_question`, `delete_contributed_question`(같은 기능의 `api.py`만 쓴다). 거절은 `Refused(code)`. 욕설 거르기는 `app.features.accounts`의 새 공개 이름 `profanity_problem(raw: str) -> bool`("막는 이름" 3번에 걸리면 `True`)이다. seasons는 accounts를 import하지 않는다(import 경계): `app.main`이 `SeasonDeps`의 새 필드 `profanity_problem: Callable[[str], bool]`로 넣는다(`people_count`와 같은 방식, PM 12-24). 참여자 판정은 seasons 안에 SQL로 두고, 단위 테스트로 answers의 판정과 같은 결과인지 묶는다. 모델 열 `Season.contribute_deadline`, 서비스 진입점 `change_contribute_closes_at`. 보태기 마감은 seasons의 새 공개 이름 `contribute_closes_at(reveal_at, contribute_deadline)`(`app.features.seasons`가 `is_revealed`와 함께 내보낸다)이다. answers는 이것을 쓰고 사본을 두지 않는다(PM 12-24). 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#295, #330) 모델 열 `Question.zone`, `Season.past_season_interval`. 서비스 진입점 `change_past_season_at`(같은 기능의 `api.py`만 쓴다). 구역 바꾸기·순서 바꾸기는 `change_question`이 받는다. 거절은 `Refused(code)`로 돌려준다. 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- `app.features.seasons.rules`(ADR 0008 12-07 보충, 순수 함수): `is_revealed(reveal_at, now, *, roster_fixed_at) -> bool`(#173: `roster_fixed_at`이 있으면 `True`, 없으면 `now >= reveal_at`), `reveal_at_change_ok(new, now) -> bool`(`now + 1시간 <= new <= now + 365일`), `contribute_closes_at(reveal_at, contribute_deadline) -> datetime`(#737: `contribute_deadline`은 `datetime | None`이고 기본값이 없다. 부르는 곳이 빠뜨리지 못하게 한다), `past_season_at(reveal_at, interval=timedelta(days=14))`(#330: `reveal_at + interval`. `interval`을 주지 않으면 지금과 같다). 인자와 반환은 모두 시간대가 있는 `datetime`이고, 비교는 시각(instant)으로 한다. `is_revealed`는 `app.features.seasons` 패키지도 내보낸다(다른 기능은 패키지에서 import한다. `rules` 모듈은 seasons 안에서만, import-linter가 확인).

## 경계와 오류

- 제목: 40자 → 성공, 41자 → `400`. 공백만 → `400`. `"  가  "` → `"가"`로 저장.
- 테마: 40자 → 성공, 41자 → `400`. `""`, `"   "` → `null`.
- 질문: 공개 전 질문 0개(빈 배열 또는 공개일 질문만)나 31개, 공개일 질문 4개 → `400 invalid_questions`. 공개 전 질문 1개·30개 → `201`. 공개 전 질문 30개에 공개일 질문 1–3개를 더한 요청도 `201`. 각 질문은 200자까지 `201`, 201자 또는 공백만 → `400 invalid_questions`.
- 공개일: `clock()`과 같음 → `400`. `clock()` + 1마이크로초 → 성공. `clock()` + 365일 → 성공. `clock()` + 365일 + 1마이크로초 → `400`.
- 생성 횟수: 20번째 → 성공, 21번째 → `429`. 첫 시즌의 `created_at`에서 정확히 86400초 지나면 다시 성공.
- 응답 본문 어디에도 시즌 주인의 번호 원문·가린 번호가 나오지 않는다(`SeasonDetail`, `InviteSeason` 모두).
- 공개일 질문 문장(#137): `InviteSeason`에서 `"after_reveal"` 질문의 `text`는 `reveal_at - 1마이크로초`에 `null`, `reveal_at`에 저장된 글. 같은 시즌의 `SeasonDetail`은 두 시각 모두 저장된 글.
- 닫힌 시즌(#280): 공개일 바꾸기는 `409 season_closed`(공개 전이어도). "누가" 바꾸기는 열린 시즌과 같다.
- 공개일 바꾸기(#172): 새 값 `clock() + 1시간` → 성공, `clock() + 1시간 - 1마이크로초` → `400`. `clock() + 365일` → 성공, `+ 1마이크로초` → `400`. 지금 `reveal_at - 1마이크로초`에 바꾸기 → 범위 안이면 성공, 지금 `reveal_at`에 → `409 season_revealed`.
- `contribute_closes_at`은 ~~정확히 `reveal_at` − 259,200초다~~ 정하지 않았으면 정확히 `reveal_at`, 정했으면 정한 시각과 `reveal_at` 중 이른 것이다(12-24 대표 #737). `past_season_at`은 정확히 `reveal_at` + 전환 간격이다(마이크로초까지 같은 시각). 만든 직후의 간격은 1,209,600초(14일)다. 만든 직후, 공개일을 바꾼 뒤, 간격을 바꾼 뒤 모두 이 식이 맞다.
- "누가" 바꾸기(#172): 주인 답만 있는 링크 시즌 → `"private"` 성공. 다른 계정 답이 하나 있으면 `409`. 그 답을 지운 뒤에는 성공. `reveal_at - 1마이크로초`에 성공, `reveal_at`에 `409 season_revealed`.
- 시즌 만들기(#172): `visibility` 없음 → `"link"`, `"private"` → 혼자 시즌(초대 열기 `404`), `"public"` → `400 invalid_visibility`. `question_set` 없음 → `"custom"`, `"n_day_challenge"` → `400 invalid_question_set`.

## 테스트하지 않는 것

- 초대 코드 대입 공격 방어(IP 제한): 로드맵 7 운영 인프라 몫. 40비트 코드 공간의 한계는 요구사항 문서에 적어 두었다.
- `generate_invite_code`의 난수 품질 자체: 출력이 글자 집합 안이고 호출마다 달라지는지만 확인한다. `secrets` 사용은 코드 리뷰(qa-reviewer)로 확인한다.
