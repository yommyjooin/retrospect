# 아지트 계약 (내 아지트·남의 아지트 조회, 기념품 셈)

> 독자: 에이전트. 상태: 확정(#501 단계 A, 12-17). "아지트 말풍선" 절은 초안(#552, 12-18, 대표 답 기다림: ❓Q11-552a 상한 N, 계정 삭제 때 지우기).
> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 관련 기능(features.json id): `azit-visit`(PM 제안)
- 관련 요구사항: `docs/product/requirements/azit.md`, `docs/design/flows/11-azit-diary.md` "12/25 아지트 탭 화면"(기념품 셈), "기념품이 빠지는 지우기", "남의 아지트"
- 관련 이슈: #501, #482, #489(아지트 탭 화면), #490(1/8 기념품 저장), #552(아지트 말풍선)
- 대표 결정(12-17, 원문): "방법 확인해보고 최대한 m2로." / "Q11-482o: 12/25에 기념품 보이게. 서버 계약을 바꾸든, 새로 만들든 확장성 있고 더 좋은 설계로." / "아지트 공개 끄기는 시간 있으면 12/25전에 하고, 아니면 일단 늘 켜짐으로 함." / "2. 빼기, 마지막 답 지울 때 기념품도 사라진다고 알려줘야 함"
- 기반 계약: `contracts/answers.md`(용어: 보이는 답, 참여자, 볼 수 있는 계정, 혼자 시즌, 지운 시즌. 닉네임 규칙. `Icon`. 페이지 나누기. 쿼리 수 셈), `contracts/seasons.md`(공개, `object_type`, 초대 코드 보여주는 형), `contracts/auth.md`(Bearer 세션, 웹 세션)

## 범위

- 다루는 것: 기념품 셈(서버 한 곳), 내 아지트 조회 `GET /me/azit`, 남의 아지트 조회 `GET /azits/{nickname}`, 아지트 말풍선 바꾸기 `PUT /me/azit/bubbles`(#552, 아래 "아지트 말풍선").
- 단계 A(이 문서): 마이그레이션이 없다(#552 아지트 말풍선은 마이그레이션 `0021` 하나를 더한다). 아지트 공개 설정이 없다. 모든 계정의 아지트는 늘 켜짐이다(대표 허락 "아니면 일단 늘 켜짐으로").
- 다루지 않는 것(예정):
  - 단계 B: 아지트 공개 끄기(`users.azit_visible`, `PUT /me/azit`, `GET /me/azit`의 `visible` 키). 후속 이슈. B는 응답에 키를 더하기만 한다. A의 키는 바뀌지 않는다.
  - 1/8 기념품 저장(#490). 저장이 생겨도 이 계약의 응답 모양은 그대로다. 새 키는 끝에 더하기만 한다.
  - 답 본문. 남의 아지트의 답 본문은 answers 계약 `GET /invites/{code}/answers`의 `author_nickname` 거르기로 받는다. 이 계약의 응답에는 답 본문이 없다.
  - 가구(첫 책장). 12/25에는 화면만 그린다(flows 11 "첫 책장"). 서버 값이 없다.

## 실행 환경

- `create_app`, `clock`, 준비 실패 `503`, 처리 중 DB 오류 `503`은 answers 계약과 같다. 시간 판단은 `clock()`으로 한다. DB의 `now()`를 쓰지 않는다.
- 공개 = `clock() >= reveal_at`이거나 고정된 시즌(`roster_fixed_at`이 `NULL`이 아님). 공개 전 = 공개가 아님. answers 계약 "실행 환경"과 같다.
- 새 환경 변수가 없다. 새 테이블·열·마이그레이션은 #552의 `0021`(말풍선 저장) 하나뿐이다.
- 새 행동 이벤트가 없다. 요청 로그의 `route`는 경로 틀(`/azits/{nickname}`)이다. 서버는 로그에 닉네임과 답 본문을 남기지 않는다.

## 용어 (이 계약 안에서)

- **V**: 보는 계정(요청의 세션 계정).
- **O**: 아지트 주인. `GET /me/azit`에서는 V다. `GET /azits/{nickname}`에서는 `nickname_key`가 경로의 조회 키와 같은 계정이다.
- **근거 답**: 계정 X의 보이는 답(answers 계약 용어: 보이는 질문에 달린, `is_private`가 `false`인 답). 시즌이 지운 시즌·닫힌 시즌·혼자 시즌·주인 없는 시즌이어도 근거 답이다.
- **기념품 해**: 시즌 `reveal_at`을 Asia/Seoul 시간대로 바꾼 날짜의 해(정수).
- **받은 기념품**: X의 근거 답이 있는 공개된 시즌의 (`object_type`, 기념품 해) 하나마다 하나.
- **곧 올 기념품**: X의 근거 답이 있는 공개 전 시즌의 (`object_type`, 기념품 해) 하나마다 하나. 같은 (`object_type`, 기념품 해)의 받은 기념품이 있으면 곧 올 기념품은 없다.
- **함께한 시즌**(V와 O): 아래를 모두 만족하는 시즌.
  1. 혼자 시즌이 아니다(`visibility`가 `"private"`가 아님).
  2. 지운 시즌이 아니다.
  3. 공개되었다.
  4. V가 그 시즌의 볼 수 있는 계정이다.
  5. O가 그 시즌의 볼 수 있는 계정이다.
- 판단은 요청을 처리하기 시작한 시점의 DB 상태로 한다. 단 서버는 SQL 문장마다 그 시점의 커밋된 상태를 본다(READ COMMITTED). 방문 판단과 시즌 페이지 사이에 함께한 시즌이 없어지면 응답은 `200`이고 `seasons`는 `[]`일 수 있다(db-reviewer 12-17, 해가 없음).

## 기념품 셈

- 서버의 기념품 셈은 한 함수 `app.features.azits.list_keepsakes`다. `GET /me/azit`과 `GET /azits/{nickname}`은 둘 다 이 함수를 부른다. 같은 셈을 다른 곳에 다시 쓰지 않는다.
- 같은 DB 상태와 같은 `clock()`에서, V가 받는 `GET /azits/{O}`의 `keepsakes`와 O가 받는 `GET /me/azit`의 `keepsakes` 중 `state`가 `"received"`인 항목은 (`object_type`, `year`) 목록이 같고 순서도 같다.
- 셈은 함께하지 않은 시즌의 답도 센다. 셈 결과에는 시즌 이름·시즌 id·초대 코드·답 수·시즌 수가 없다.

### `Keepsake` (남의 아지트)

키는 정확히 이것뿐이다:

```
{
  "object_type": str,      // Season.object_type (지금은 "tree")
  "year": int,             // 기념품 해
  "state": "received",     // 남의 아지트에는 받은 기념품만
  "reveal_at": null
}
```

### `MyKeepsake` (내 아지트)

키는 정확히 이것뿐이다:

```
{
  "object_type": str,
  "year": int,
  "state": "received" | "upcoming",
  "reveal_at": str | null,       // upcoming이면 그 항목의 공개 전 시즌 중 가장 이른 reveal_at. received면 null
  "sole_answer_id": str | null   // received이고 그 기념품의 근거 답이 정확히 하나면 그 답 id. 그 밖은 null
}
```

- `sole_answer_id`의 뜻: 그 답을 지우면(또는 보이는 답이 아니게 되면) 그 받은 기념품이 빠진다. 화면은 지우기 확인 창에 "기념품이 빠지는 지우기" 한 줄을 넣을지 이 값으로 정한다(flows 11 "기념품이 빠지는 지우기"). 근거 답은 같은 (`object_type`, 기념품 해)의 공개된 시즌들에 걸친 V의 보이는 답 모두다. 공개 전 시즌의 답은 받은 기념품의 근거 답이 아니다.
- `upcoming` 항목의 `sole_answer_id`는 늘 `null`이다(아직 받지 않은 것은 빠진다고 알리지 않는다, flows 11).

### 순서

- `upcoming` 항목이 먼저다. `reveal_at` 오름차순, 같으면 `object_type` 오름차순.
- 그다음 `received` 항목이다. `year` 내림차순, 같으면 `object_type` 오름차순.
- (`object_type`, `year`)가 같은 항목은 한 목록에 둘 이상 없다.

## 인터페이스

### 공통

- 세 엔드포인트(#552의 `PUT /me/azit/bubbles` 포함) 모두 로그인이 필요하다. 인증 순서(준비 안 됨 `503` → 헤더 없음·형식 틀림 `401` → naive `clock` `503` → 세션 조회 실패 `503`, 모르는·만료된 토큰 `401`)는 answers 계약 "공통"과 같다. 두 `GET`에는 CSRF 검사가 들지 않는다.
- 오류 본문은 늘 `{"error": "<코드>"}` 하나의 키만 갖는다. 오류 코드: `invalid_limit`, `invalid_cursor`, `unauthorized`, `not_found`, `unavailable`. `PUT /me/azit/bubbles`만: `forbidden`(CSRF), `nickname_required`, `invalid_body`, `invalid_bubble`.
- 응답 본문 어디에도 계정 id, 휴대폰 번호, 시즌 id, 답 본문이 없다. `sole_answer_id`(V 자기 답의 id)만 예외다.
- 시각 필드는 seasons 계약과 같은 ISO 8601 + UTC 오프셋 문자열이다.

### `GET /me/azit`

- 요청: 쿼리 없음. 다른 쿼리 이름은 무시한다.
- 성공: 늘 `200`.

```
{
  "nickname": str | null,     // V의 지금 nickname
  "icon": Icon | null,        // V의 지금 사람 아이콘 (answers 계약 "사람 아이콘")
  "keepsakes": [MyKeepsake, ...],
  "bubbles": [str, ...]       // V의 말풍선 목록(#552, 아래 "아지트 말풍선")
}
```

- 닉네임을 짓기 전이면 `nickname`과 `icon`은 둘 다 `null`이다. `bubbles`는 `[]`다.
- `keepsakes`는 V의 받은 기념품과 곧 올 기념품 모두다. 없으면 `[]`이다.
- 쿼리 수: 4개 이하(answers 계약 "쿼리 수"의 셈, #552에서 3 → 4). 답·시즌·말풍선 수와 상관없다.

### `GET /azits/{nickname}`

- 경로 `nickname`: `/azits/` 뒤의 경로 전체를 URL 디코딩한 문자열이다. `/`가 들어 있어도 된다(#512, 닉네임 규칙은 `/`를 허용한다). 예: `/azits/a/b`와 `/azits/a%2Fb`의 `nickname`은 둘 다 `a/b`다. `/azits/`(빈 값)는 형식 틀림이다.
- 이 경로의 응답은 `/`가 들어 있어도 이 절의 규칙을 따른다. 프레임워크 기본 `404`(`{"detail": ...}`)가 나오지 않는다.
- 요청 로그의 `route`는 늘 `/azits/{nickname}`이다(events-and-logs 계약, `nickname` 값이 로그에 없다).
- **조회 키**: `app.core.nickname.nickname_lookup_key(nickname)`(아래 "공개 이름"). 값이 `None`이면 형식 틀림이다.
- 요청 쿼리: `limit`(선택, 기본 `50`, `1`–`100`), `cursor`(선택). 규칙은 answers 계약 "페이지 나누기"와 같다. `limit`은 함께한 시즌의 수다. 다른 쿼리 이름은 무시한다.
- 검사 순서: 인증(`503`/`401`) → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor` → 형식 틀림 `404` → 아래 "방문 불가" `404` → `200`.
- 형식 틀림이면 서버는 세션 조회 뒤 SQL을 실행하지 않고 `404`를 준다.

#### 방문 불가 (`404`)

아래 경우는 모두 `404 {"error": "not_found"}`다. 상태 코드, 본문, 헤더(`X-Request-Id` 값 말고)가 같다. 어느 경우인지 구별할 수 없다.

1. 형식 틀림.
2. 조회 키와 같은 `nickname_key`의 계정이 없다(지운 계정, 닉네임을 바꾼 뒤의 옛 닉네임 포함).
3. O가 V다(내 닉네임). 화면은 `/azit`로 보낸다.
4. V와 O의 함께한 시즌이 하나도 없다. 판단은 함께한 시즌 전체로 한다. `cursor`와 `limit`은 이 판단에 들지 않는다.

- 형식이 맞는 닉네임의 요청(위 2·3·4와 `200`)은 세션 조회 뒤 실행하는 SQL 문장의 목록(문장 글, 순서 포함. 바인드 값은 뺌)이 같다. 이유: 쿼리 수나 문장으로 닉네임이 있는지가 드러나지 않게.
- 서버는 응답 시간을 같게 맞추지 않는다. 가정: 닉네임은 함께한 사람에게 이미 보이는 이름이다(flows 11 "남의 아지트").

#### 성공 (`200`)

```
{
  "nickname": str,                 // O의 지금 nickname
  "icon": Icon,                    // O의 지금 사람 아이콘
  "keepsakes": [Keepsake, ...],    // O의 받은 기념품. 페이지와 상관없이 늘 전부
  "seasons": [JointSeason, ...],   // 함께한 시즌 한 페이지
  "next_cursor": str | null,
  "bubbles": [str, ...]            // O의 말풍선 목록. 페이지와 상관없이 늘 전부(#552)
}
```

`JointSeason`의 키는 정확히 이것뿐이다:

```
{
  "title": str,          // Season.title
  "reveal_at": str,      // Season.reveal_at
  "invite_code": str     // 보여주는 형 "XXXX-XXXX"
}
```

- `seasons`는 V와 O의 함께한 시즌이다. `reveal_at` 내림차순, 같으면 `Season.id` 내림차순. 한 번에 최대 `limit`개.
- `next_cursor`는 answers 계약 "페이지 나누기" 규칙을 따른다. 커서는 위치만 담는다. 커서가 함께한 시즌 끝을 지나면 `seasons`는 `[]`, `next_cursor`는 `null`이고 상태는 `200`이다(함께한 시즌이 하나 이상이므로).
- `keepsakes`에는 곧 올 기념품이 없다. 모든 항목의 `state`는 `"received"`이고 `reveal_at`은 `null`이다.
- 닉네임은 대소문자·띄어쓰기·전각만 다른 경로도 같은 아지트다(조회 키가 같다). 응답 `nickname`은 O가 저장한 모양 그대로다.
- 쿼리 수: 6개 이하(answers 계약 "쿼리 수"의 셈, #552에서 5 → 6). 함께한 시즌·답·기념품·말풍선 수와 상관없다.

#### 새지 않는 것 (판정 기준)

`GET /azits/{nickname}` 요청 하나(`200`이든 `404`든)에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때, 결과 행 어디에도 아래가 없다:

1. 함께한 시즌이 아닌 시즌의 `title`, `invite_code`.
2. 어느 답의 `body`와 본문에서 파생된 값(길이, 해시, 일부분).
3. O의 근거 답이 있는 공개 전 시즌의 `reveal_at`, `id`, `title`, `invite_code`.
4. 휴대폰 번호 열의 값.
5. (`404`인 요청만) 어느 계정의 말풍선 글(#552. O가 V인 경우, 없는 닉네임인 경우도 포함). `200`이면 O의 말풍선 글은 응답에 그대로 있으므로 이 줄의 대상이 아니다.

응답 본문에도 위 1–4가 없다. `404` 응답 본문에는 5도 없다(본문은 `{"error": "not_found"}`뿐이다).

## 공개 이름 (#501에서 추가·변경한 것)

- `app.core.nickname` (새 모듈, 정의 위치를 `app.features.accounts.service`에서 옮김):
  - `nickname_key_of(nickname: str) -> str`: answers 계약 "닉네임 규칙"의 비교 키. 동작은 그대로다. `app.features.accounts.nickname_key_of`는 같은 객체를 다시 내보낸다.
  - `clean_nickname(value: str) -> str`: answers 계약 "닉네임 규칙"의 정리(NFKC → `Zs`를 U+0020으로 → 앞뒤 U+0020 지움 → 연속 U+0020 하나로). 동작은 지금 `PUT /me/nickname`의 정리 그대로다.
  - `nickname_lookup_key(raw: str) -> str | None`: 조회 키. `clean_nickname(raw)`의 값이 길이 1–20, 금지 글자 없음, 보이는 글자 하나 이상, 비교 키가 빈 문자열 아님(answers 계약 "닉네임 규칙")을 모두 만족하면 그 값의 `nickname_key_of`. 아니면 `None`. 막는 이름(answers 계약 "막는 이름")은 보지 않는다(이미 저장된 닉네임은 막는 이름이어도 그대로라서). 예외를 올리지 않고 DB에 접근하지 않는다. 시그니처와 동작을 DB 없는 테스트로 확인한다.
  - 예: `nickname_lookup_key("Ｇｉｎｉ") == nickname_lookup_key(" gini ") == "gini"`. `nickname_lookup_key("")`, `"a" * 21`, `"Gi​ni"`, `"ㅤ"`, `"́"`, `"‍"` → `None`. `nickname_lookup_key("포근한 털실") == "포근한털실"`.
- `app.features.answers.can_view_season_clause(*, season_id, owner_user_id, user_id) -> ColumnElement[bool]`: "볼 수 있는 계정"의 SQL 조건(answers 계약 `rules.can_view_season`과 `rules.is_participant`의 `has_visible_answer`를 SQL로 쓴 것). 인자는 열 식이나 값이다. answers 기능의 답 목록·시즌 요약도 이 조건(또는 이 조건이 부르는 같은 참여자 조건)을 쓴다. 판정을 두 곳에 다시 쓰지 않는다. 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- 새 기능 패키지 `app.features.azits`: `azits_router`(두 엔드포인트), `list_keepsakes(session, user_id, *, now, include_upcoming) -> list[...]`(위 "기념품 셈"). 서비스 진입점(API만 부른다): `app.features.azits.service.read_my_azit(session, user_id, now)`, `app.features.azits.service.visit_azit(session, key, viewer_id, now, *, limit, after)`와 그 결과 타입(필드는 구현이 정한다). 응답 모양 만들기(항목 dict, 커서)는 `api.py` 안에 둔다. 기능 의존 방향은 `azits -> accounts -> answers -> seasons -> auth`다(`pyproject.toml` import-linter 층). 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- 웹 경로 틀 `WEB_ROUTES`(client-reports 계약)에 `/azit/[nickname]`(방)과 `/azit/[nickname]/[code]`(시즌 안)를 더한다(웹 화면과 같은 PR).

## 아지트 말풍선 (#552, 초안 12-18)

- 요구사항: `requirements/azit.md` "아지트 말풍선", 흐름: `flows/11-azit-diary.md` "아지트 말풍선". 화면 문구는 `docs/content/azit-bubble-copy.md`.
- **말풍선 목록**: 한 계정의 말풍선 글 0개 이상, 순서 있음. 계정마다 하나다. 말풍선에는 id·쓴 시각·바꾼 시각이 없다(응답에도 없다).
- **상한 N**: `3`(가정, ❓Q11-552a 대표 답 기다림). DB 제약도 N을 담는다. 그래서 N을 바꾸려면 마이그레이션이 필요하다. N을 줄이면 이미 저장된 긴 목록을 먼저 잘라야 하고, 이것은 데이터 삭제라 대표 승인이 필요하다.
- 저장: 계정 행의 열 하나(`users.azit_bubbles`, db-reviewer 12-18 권고). 마이그레이션 번호는 `0021`이다. 열 이름은 공개 이름이 아니다. 테스트는 HTTP와 "새지 않는 것"으로만 확인한다.

### 말풍선 글 규칙

글 하나(`raw`, 문자열)는 아래로 판정한다. 규칙을 따로 쓰지 않고 닉네임 규칙(answers 계약 "닉네임 규칙", "막는 이름")을 그대로 쓴다.

1. 정리: `clean_nickname(raw)`(위 "공개 이름"). 저장·응답은 정리한 값이다.
2. 글자 규칙: 정리한 값이 닉네임의 글자 규칙을 모두 만족한다. 길이 1–20(유니코드 코드 포인트), 금지 글자 없음, 보이는 글자 하나 이상, 비교 키가 빈 문자열이 아님. 같은 말: `nickname_lookup_key(raw)`가 `None`이 아니다. 줄바꿈·탭은 금지 글자라 거절된다.
3. 욕설: 정리한 값의 비교 키 K에 "막는 이름" 3번(`profanity`·`profanity_allow`)을 같은 방법으로 쓴다. 걸리면 거절한다.
4. 사칭 낱말(`impersonation_exact`, `impersonation_contains`, "막는 이름" 1·2번)은 쓰지 않는다. 예: `나`, `관리자님 고마워요`, `Retrospect 좋아요`는 통과한다(PM 판단 12-18, ❓Q11-552d B. 이유: 이름용 목록이 평범한 문장을 막는다).
5. 같은 글 둘은 막지 않는다.

예: `"  안녕  "` → `"안녕"`. `"ＡＢ"` → `"AB"`. `"a" * 20` 통과, `"a" * 21` 거절. `"👍🏽"`는 2자. `"안녕\n하세요"` 거절(금지 글자). `""`, `"   "`, `"​"` 거절. `"시발"` 거절, `"시발점"` 통과, `"rape"` 거절, `"grape"` 통과.

### `PUT /me/azit/bubbles`

보는 계정 V의 말풍선 목록 전체를 보낸 목록으로 바꾼다.

- 요청: `{"bubbles": [str, ...]}`. 다른 키는 무시한다. 경로·쿼리·본문 어디에도 닉네임·계정을 넣는 자리가 없다. 바꾸는 목록은 늘 세션 계정의 것이다.
- CSRF: auth 계약 "웹 세션"의 상태를 바꾸는 요청 규칙 그대로다(Bearer 세션에는 들지 않는다).
- 검사 순서. 앞에서 걸리면 뒤는 보지 않고 아무것도 바꾸지 않는다:
  1. 인증(위 "공통"). 웹 세션이면 CSRF `403`(auth 계약).
  2. `409 nickname_required`: V의 `nickname`이 `NULL`(comments 계약과 같은 코드).
  3. `400 invalid_body`: 본문이 JSON 객체가 아니거나 깨졌음, `bubbles` 키가 없음, `bubbles`가 배열이 아님, 배열에 문자열이 아닌 값이 있음, 배열 길이가 N을 넘음.
  4. `400 invalid_bubble`: 배열의 글 하나라도 "말풍선 글 규칙"을 통과하지 않음. 오류 본문은 `{"error": "invalid_bubble"}`뿐이다. 어느 글인지, 어느 규칙인지 알리지 않는다.
- 성공 `200`: `{"bubbles": [str, ...]}`. 키는 `bubbles` 하나뿐이다. 값은 저장한 목록(정리한 값, 보낸 순서)이다.
  - 빈 배열 `[]`은 "모두 비움"이다. `200 {"bubbles": []}`.
  - 정리한 목록이 저장된 목록과 글·순서까지 같아도 `200`이고 같은 응답이다(다시 보낸 요청이 같은 결과).
  - 성공 바로 뒤 `GET /me/azit`의 `bubbles`는 이 응답의 `bubbles`와 같다.
- 한 요청은 한 트랜잭션이다. 실패한 요청(`400`·`409`·`503`)은 저장된 목록을 바꾸지 않는다.
- 같은 계정의 두 요청이 겹치면 결과는 두 요청 중 하나가 보낸 목록 그대로다. 두 목록이 섞이지 않는다(마지막 커밋이 이긴다). 겹친 요청의 응답은 `200`이다(`503`이 아니다).
- 요청 수 제한이 없다(PM 판단 12-18. 이유: 세션 계정 한 줄만 바꾸고, 같은 요청은 같은 결과다).
- 쿼리 수: 3개 이하(answers 계약 "쿼리 수"의 셈, 인증 쿼리 포함 전체). 빈 목록이든 N개든 상한은 같다.
- 서버는 말풍선 글과 거르기에 걸린 낱말을 로그(모든 로거·모든 레벨)·오류 본문·행동 이벤트에 남기지 않는다. 새 행동 이벤트가 없다. 요청 로그의 `route`는 `/me/azit/bubbles`다.

### 읽기 (`GET /me/azit`, `GET /azits/{nickname}`)

- 두 응답 모두 끝에 `bubbles` 키가 늘 있다. 값은 O(내 아지트에서는 V)의 말풍선 목록, 저장된 순서 그대로다. 없으면 `[]`이다.
- `GET /azits/{nickname}` `200`의 `bubbles`는 `cursor`·`limit`과 상관없이 늘 같은 전부다.
- 남의 말풍선은 `GET /azits/{nickname}` `200` 안에서만 나간다. 말풍선만 읽는 엔드포인트가 없다.
- 방문 불가(`404`)는 위 "방문 불가" 규칙 그대로다. O에게 말풍선이 있든 없든 상태 코드·본문·헤더가 같다. 말풍선을 읽는 SQL 문장도 "SQL 문장의 목록이 같다" 규칙 안에 든다. 그리고 위 "새지 않는 것" 5번을 지킨다: `404`인 요청에서 실행된 SELECT의 결과 행에 O의 말풍선 글이 없다.
- 말풍선은 시즌 답이 아니다. 공개 시각과 상관없다.

### 지우기

- 계정 삭제(`contracts/accounts-delete.md` `POST /me/delete`, 카카오 계정 삭제)는 그 계정의 말풍선 목록을 같은 트랜잭션에서 지운다. 말풍선이 계정 행에 있으므로 계정 행을 지우는 단계가 함께 지운다. 새 단계가 없다. 삭제 뒤 DB 어디에도 그 계정의 말풍선 글이 없다. (계정 삭제 화면의 "지워지는 것" 한 줄은 대표 확인 기다림, #552 질문 4. 서버 동작과 상관없다.)
- `GET /me/delete/preview`에 새 키를 더하지 않는다(개수를 보이지 않는다).

### 공개 이름 (#552)

- `app.features.accounts.bubble_problem(raw: str) -> bool`(정의는 `app.features.accounts.service`): 위 "말풍선 글 규칙" 2·3번에 걸리면 `True`. 닉네임 거르기와 같은 낱말 목록·같은 욕설 함수를 쓴다(거르기를 두 벌 두지 않는다). 예외를 올리지 않고 DB에 접근하지 않는다. 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- `app.features.azits.service.replace_bubbles(session, user_id, bubbles: list[str] | None) -> list[str]`(정리한 목록을 돌려준다. `None`은 본문 모양이 틀림이다. 검사 순서에서 `409`가 `400`보다 먼저라 같은 함수가 닉네임부터 본다). 동작은 HTTP 규칙으로만 정한다.

### 경계 (#552)

- V가 O의 아지트를 방문할 수 있고 O의 목록이 `["a", "b"]` → `GET /azits/{O}` `200`의 `bubbles == ["a", "b"]`. O의 `GET /me/azit`도 같다.
- O의 목록이 비었음 → `bubbles == []`.
- V가 O와 함께한 시즌이 없음 → `404`. O의 목록이 `["a"]`일 때와 `[]`일 때, 없는 닉네임일 때의 응답(상태·본문·`X-Request-Id` 말고 헤더)과 SQL 문장 목록이 같다.
- O가 `PUT`한 뒤 V의 다음 `GET /azits/{O}`는 새 목록이다.
- V의 `PUT`은 V의 목록만 바꾼다. O의 목록은 그대로다(V가 어떤 본문을 보내도).
- 글 하나가 21자 → `400 invalid_bubble`, 저장된 목록 그대로. N+1개 → `400 invalid_body`. N개 → `200`.
- 배열에 통과하는 글과 거절되는 글이 섞임 → `400 invalid_bubble`, 아무것도 바뀌지 않음.
- 닉네임으로 `400 invalid_nickname`이 되는 욕설 글은 말풍선에서도 `400 invalid_bubble`이다(같은 목록 파일의 `profanity` 낱말 모두에 대해 성질로 확인).
- O가 닉네임을 바꿈 → 말풍선 목록 그대로. 새 닉네임의 `GET /azits/{새}`에 같은 목록.
- O가 계정을 지움 → 그 계정의 말풍선 글이 DB 어디에도 없다.

## 경계

- 시즌 S(링크, 공개됨)에 V와 O가 둘 다 보이는 답이 있다 → `200`, `seasons`에 S가 있다.
- O가 S의 주인이고 답이 없다. V는 S의 참여자다 → S는 함께한 시즌이다. 반대(V가 답 없는 주인, O가 참여자)도 같다.
- O의 S 답이 모두 나만 보는 답이고 O가 주인이 아니다 → S는 함께한 시즌이 아니다.
- O의 S 답이 모두 보관한 질문·지운 질문에 달렸고 O가 주인이 아니다 → S는 함께한 시즌이 아니다.
- S가 공개 전이다(`clock() = reveal_at - 1µs`) → 함께한 시즌이 아니다. `clock() = reveal_at`이면 함께한 시즌이다. 고정된 시즌은 `clock()`과 상관없이 공개다.
- S가 혼자 시즌이거나 지운 시즌이다 → 함께한 시즌이 아니다. 그런데 O의 기념품 셈에는 든다.
- S가 닫힌 시즌이다 → 다른 조건을 만족하면 함께한 시즌이다. 기념품 셈에도 든다.
- O의 근거 답이 공개 전 시즌 T(2027 트리)에만 있다 → V의 `GET /azits/{O}` `keepsakes`에 2027 항목이 없다. O의 `GET /me/azit`에는 `upcoming` 2027 항목이 있고 `reveal_at`이 T의 `reveal_at`이다.
- O의 근거 답이 2026 트리 시즌 둘(하나는 공개, 하나는 공개 전)에 있다 → O의 `GET /me/azit`에는 `received` 2026 하나만 있다. `upcoming` 2026은 없다.
- 2026 트리 공개 전 시즌 둘의 `reveal_at`이 다르다 → `upcoming` 2026 하나, `reveal_at`은 더 이른 값.
- 기념품 해는 Asia/Seoul로 센다: `reveal_at = 2026-12-31T15:00:00Z`(서울 2027-01-01 00:00)는 2027이다. `2026-12-31T14:59:59.999999Z`는 2026이다.
- `sole_answer_id`: 2026 공개된 시즌 S에 V의 보이는 답이 하나만 있고 다른 2026 트리 공개된 시즌에 V의 보이는 답이 없다 → 그 답 id. 같은 S에 보이는 답이 둘이거나, 다른 2026 공개된 트리 시즌에 보이는 답이 하나 더 있다 → `null`. V의 나만 보는 답과 공개 전 시즌의 답은 세지 않는다.
- 혼자 시즌의 유일한 근거 답을 `DELETE`(`204`)하면 그다음 `GET /me/azit`에서 그 받은 기념품이 없다.
- O가 닉네임을 바꾼다 → 옛 닉네임의 `GET /azits/{옛}`은 `404`, 새 닉네임은 `200`.
- O가 계정을 지운다 → `404`.
- `limit=1`로 함께한 시즌 셋을 끝까지 받으면 세 시즌이 한 번씩, 순서대로 온다. 마지막 응답의 `next_cursor`는 `null`이다.
- V가 S를 떠나면(볼 수 있는 계정이 아니게 되면) 그다음 요청부터 S가 V의 `seasons`에 없다. 다른 함께한 시즌이 없으면 `404`.

## 테스트하지 않는 것

- 응답 시간의 같음(위 "방문 불가").
- 화면이 기념품을 어떻게 그리는지(flows 11, web 인수 테스트).
