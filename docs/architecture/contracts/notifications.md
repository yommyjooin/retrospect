# 알림 모아보기 계약 (목록, 알림 점, "봤다", 지우기)

> 독자: 에이전트. 상태: 동작 확정 (#872 첫 묶음, PM 2026-12-28). 지우기(12-28 대표)도 확정했다. "데이터와 마이그레이션"과 "성능과 동시성"은 db-reviewer 확인 전이다.
> 인수 테스트와 구현은 이 문서를 함께 따른다. 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 관련 기능(features.json id): `notice-list`(제안, PM이 더한다), `hanmadi`
- 관련 요구사항: `docs/product/requirements/notifications.md` 1·3·5·6절, 수용 기준 1–24, 62–63, 67–72(71·72는 화면만), 73–82(지우기, 서버), 83–96(지우기, 화면)
- 기반 계약: `contracts/answers.md`(용어, 판정 규칙, `Icon`, 공통 인증 순서), `contracts/comments.md`, `contracts/seasons.md`(지운 시즌, 초대 코드), `contracts/auth.md`(세션, CSRF, `X-Account`), `contracts/accounts-delete.md`, `contracts/reveal-job.md`(고정된 시즌)
- 설계 메모: `progress/2026-12-28-872-server-memo.md`

## 범위

- 다룬다: 알림 줄 목록(공개됨, 한마디), "알림" 단추의 점, 모아보기를 연 시각, 답마다 한마디 "봤다" 시각, 줄 하나 지우기와 되돌리기, 모두 지우기.
- 다루지 않는다: 휴대폰 알림(둘째 묶음), 공개일 바뀜 줄(둘째 묶음), 한마디 모음 화면(같은 "봤다"를 쓴다), 행동 이벤트.
- 줄을 저장하지 않는다. 요청 때 시즌·답·한마디에서 만든다. 저장하는 것은 "지웠다"는 기록뿐이다.

## 실행 환경

- `create_app`, `clock`, 준비 실패 `503`, DB 오류 `503`은 answers 계약과 같다. 새 환경 변수가 없다.
- 시각 판단은 `clock()`으로만 한다. DB `now()`를 쓰지 않는다.

## 용어

- **계정**: 세션의 계정. 이 계약은 경로·쿼리·본문으로 다른 계정을 받지 않는다.
- **공개된 시즌**: `clock() >= reveal_at` 또는 고정된 시즌(`roster_fixed_at` 있음).
- **볼 수 있는 시즌**: 계정이 그 시즌의 주인이거나 참여자다(answers 계약 `can_view_season`).
- **남의 한마디**: 내 답에 달렸고, 쓴 계정이 내가 아니고, 숨기지 않은 한마디.
- **마지막 연 시각**: `users.notices_opened_at`. 처음 값은 `NULL`이다.
- **본 시각**: `comment_seen.seen_at`(계정 × 내 답). 행이 없으면 본 적이 없다.
- **줄의 대상**: 공개됨 줄은 시즌(`season_id`), 한마디 줄은 내 답(`answer_id`).
- **지운 기록**: 계정 × 줄의 대상마다 하나. `through`(시각)를 가진다.
- **모두 지운 시각**: `users.notices_cleared_through`. 처음 값은 `NULL`이다.

## 줄의 규칙

두 종류 모두 지운 시즌의 줄은 없다. 혼자 시즌, 주인 없는 시즌, 닫힌 시즌, 지난 시즌에도 같은 규칙을 쓴다.

### 공개됨 줄 (`kind: "revealed"`)

아래를 모두 지키는 시즌마다 줄 하나다.

1. 공개된 시즌이다.
2. 계정이 시즌 주인이거나, 그 시즌에 `created_at < reveal_at`인 **보이는 답**(나만 보는 답이 아니고 질문 상태가 `visible`)이 하나 이상 있다.
3. `at`(= `reveal_at`)이 `clock() - 90일`보다 뒤다.

`is_new`: 그 계정과 시즌의 `reveal_seen` 행이 없으면 `true`.

### 한마디 줄 (`kind: "comment"`)

아래를 모두 지키는 내 답마다 줄 하나다.

1. 그 답의 질문 상태가 `visible`이다. 내 나만 보는 답도 든다.
2. 그 시즌이 공개된 시즌이고 볼 수 있는 시즌이다(comments 계약 `GET`이 `200`을 주는 답과 같다).
3. 남의 한마디가 하나 이상 있고, 그 가운데 마지막 것의 `created_at`이 `clock() - 90일`보다 뒤다.

- **마지막 한마디**: 남의 한마디 가운데 `created_at`이 가장 늦은 것. 같으면 `id` 문자열이 가장 큰 것(comments 계약의 목록 순서와 같다).
- `at`: 마지막 한마디의 `created_at`.
- `author_nickname`, `author_icon`: 마지막 한마디를 쓴 계정의 지금 닉네임·아이콘.
- `has_other_authors`: 남의 한마디를 쓴 계정이 둘 이상이면 `true`. 90일 밖의 한마디도 센다.
- `is_new`: 본 시각이 없거나 `at > seen_at`이면 `true`.

### 지운 줄

지우기는 내 목록의 줄만 없앤다. 답, 한마디, 본 시각(`comment_seen`), 연출 본 기록, 연 시각은 바뀌지 않는다. 다른 계정의 응답은 바뀌지 않는다.

위 두 절의 조건을 지켜도 아래이면 줄이 없다.

| 줄 | 없는 조건 |
|---|---|
| 두 종류 | 모두 지운 시각이 있고 `at <= notices_cleared_through` |
| 공개됨 | 그 시즌의 지운 기록이 있다. `through`와 견주지 않는다. 되돌리기 전에는 돌아오지 않는다 |
| 한마디 | 그 답의 지운 기록이 있고 `at <= through` |

- 그래서 한마디 줄은 `through`보다 늦은 남의 한마디가 마지막 한마디일 때 다시 생긴다. 숨기기·지우기로 더 옛 한마디가 마지막이 되면 돌아오지 않는다.
- `through`보다 늦게 쓰였고 지운 때에 숨겨 둔 한마디를 다시 보이면 줄이 생긴다.
- 다시 생긴 줄의 `is_new`는 본 시각으로만 정한다. 키와 값은 지운 적 없는 줄과 같다.
- 지운 줄은 100줄을 세기 전에 뺀다. 그래서 한 줄을 지우면 101번째 줄이 들어올 수 있다.
- `has_new`도 지운 줄을 세지 않는다.

## 인터페이스

### 공통

- 일곱 엔드포인트 모두 로그인이 필요하다. 인증 순서는 answers 계약 "공통"과 같다.
- `POST` 다섯은 CSRF(auth 계약 "CSRF")와 "요청한 계정 확인"(`X-Account`, `409 account_changed`)을 따른다.
- 오류 본문은 `{"error": "<코드>"}` 하나의 키다. 코드: `invalid_body`, `not_found`, `unauthorized`, `forbidden`, `account_changed`, `unavailable`.
- `GET`은 아무것도 바꾸지 않는다.

### `GET /me/notices`

- 요청 값이 없다. 쿼리 문자열은 무시한다.
- 성공 `200`: `{"items": [Notice, ...], "generated_at": str}`. 키는 이 둘뿐이다.
- `generated_at`: 요청을 처리하기 시작한 `clock()` 값(UTC ISO 8601, 마이크로초 포함. 마이크로초가 0이면 소수 자리를 생략할 수 있다).
- `items` 순서: `at` 내림차순. 같으면 `revealed`가 `comment`보다 먼저다. 그것도 같으면 `season_id`(공개됨) 또는 `answer_id`(한마디) 문자열 오름차순.
- `items`는 많아야 100개다. 두 종류를 합쳐 순서를 매긴 뒤 앞의 100개다. 이어 받기는 없다. 줄이 없으면 `[]`다.

`Notice`의 키는 종류마다 정확히 아래뿐이다.

| 키 | `revealed` | `comment` | 값 |
|---|---|---|---|
| `kind` | 있음 | 있음 | `"revealed"` \| `"comment"` |
| `at` | 있음 | 있음 | 줄의 시각 |
| `is_new` | 있음 | 있음 | 줄의 점 |
| `season_id` | 있음 | 있음 | UUID |
| `season_title` | 있음 | 있음 | 지금 시즌 이름 |
| `invite_code` | 있음 | 없음 | 보여주는 형 `XXXX-XXXX` |
| `answer_id` | 없음 | 있음 | 내 답 UUID |
| `question_text` | 없음 | 있음 | 지금 질문 글 전체(줄이지 않는다) |
| `author_nickname` | 없음 | 있음 | |
| `author_icon` | 없음 | 있음 | `Icon` |
| `has_other_authors` | 없음 | 있음 | bool |

- 화면은 모르는 `kind`의 줄을 버린다. 둘째 묶음이 종류를 더해도 옛 화면이 깨지지 않게 한다.

### `GET /me/notices/dot`

- 성공 `200`: `{"has_new": bool}`. 키는 이것뿐이다.
- `true`의 조건: `is_new`가 `true`이고 `at`이 마지막 연 시각보다 뒤인 줄이 하나 이상 있다. 마지막 연 시각이 `NULL`이면 `is_new`인 줄이 하나라도 있으면 `true`다.
- 100줄 상한은 보지 않는다. 100줄 밖에만 점이 있는 드문 경우에도 `true`일 수 있다. 모아보기를 열면 꺼진다.

### `POST /me/notices/opened`

모아보기를 열었다고 남긴다. 화면은 목록을 받은 뒤에 그 목록의 `generated_at`을 보낸다.

- 요청: `{"opened_at": str}`. 시간대가 있는 ISO 8601. 다른 키는 무시한다.
- 검사 순서: ① 인증 ② 본문이 JSON 객체가 아님, `opened_at`이 없음·문자열이 아님·해석할 수 없음·시간대 없음 → `400 invalid_body`.
- 성공 `204`. 새 값 = 지금 값과 `min(opened_at, clock())` 가운데 늦은 것. 값은 뒤로 가지 않는다. 미래 값은 `clock()`으로 자른다.
- 다른 것은 바꾸지 않는다. 줄의 `is_new`는 이 요청으로 바뀌지 않는다.

### `POST /me/notices/dismiss`

줄 하나를 지운다.

- 요청: `{"kind": "revealed" | "comment", "id": str, "at": str}`. `id`는 줄의 대상(`season_id` 또는 `answer_id`). `at`은 화면에 보인 그 줄의 `at` 글자 그대로(시간대 있는 ISO 8601). 다른 키는 무시한다.
- 검사 순서: ① 인증 ② 본문이 JSON 객체가 아님, `kind`가 두 값이 아님, `id`가 문자열이 아님, `at`이 시간대 있는 ISO 8601 문자열이 아님 → `400 invalid_body`.
- 성공 `204`. 본문이 맞으면 **늘** `204`다. `id`가 UUID가 아니거나 대상이 없거나 남의 것이어도 같다. 어느 경우인지 응답으로 알 수 없다.
- 기록하는 때: `comment`는 `id`가 내 답일 때. `revealed`는 `id`가 지운 시즌이 아닌 **공개된** 시즌이고 내가 그 시즌의 주인이거나 그 시즌에 내 답이 있을 때. 그 밖에는 아무것도 쓰지 않는다. 공개 전 시즌에는 기록이 남지 않는다.
- 기록: `through = min(at, clock())`. 이미 있으면 늦은 값을 남긴다.
- 화면이 본 뒤에 온 한마디는 `created_at > at`이라 줄이 남는다(다음 목록에 있다).

### `POST /me/notices/restore`

한 줄 지우기를 되돌린다.

- 요청: `{"kind": "revealed" | "comment", "id": str}`. 다른 키는 무시한다.
- 검사 순서: ① 인증 ② 본문이 JSON 객체가 아님, `kind`가 두 값이 아님, `id`가 문자열이 아님 → `400 invalid_body`.
- 성공 `204`. 내 그 대상의 지운 기록을 없앤다. 기록이 없어도, `id`가 무엇이어도 `204`다.
- 모두 지우기는 되돌리지 않는다. 모두 지운 뒤에 보내도 `204`이고, `at <= notices_cleared_through`인 줄은 돌아오지 않는다.
- 같은 대상을 두 번 지운 뒤 되돌리면 두 기록이 함께 없어진다. 앞 지우기의 상태로 돌아가지 않는다.
- 화면은 `dismiss`의 응답을 받은 뒤에 `restore`를 보낸다.

### `POST /me/notices/clear`

모두 지운다. 확인 창은 화면의 일이다.

- 요청: `{"through": str}`. 화면에 보인 목록의 `generated_at` 글자 그대로. 다른 키는 무시한다.
- 검사 순서: ① 인증 ② 본문이 JSON 객체가 아님, `through`가 시간대 있는 ISO 8601 문자열이 아님 → `400 invalid_body`.
- 성공 `204`. 모두 지운 시각 = 지금 값과 `min(through, clock())` 가운데 늦은 것.
- `at <= through`인 줄이 모두 없어진다. 100줄 밖의 줄도 같다. `through`보다 뒤에 생긴 줄은 남는다.
- 줄이 하나도 없어도 `204`다.

### `POST /answers/{answer_id}/comments/seen`

그 답의 한마디 목록이 화면에 보였다고 남긴다.

- 요청: `{"comment_id": str}`. 화면에 보인 목록의 첫(가장 새) 한마디 id. 다른 키는 무시한다. 내가 쓴 한마디 id도 된다.
- 검사 순서. 앞에서 걸리면 아무것도 쓰지 않는다.
  1. 인증.
  2. `answer_id`가 UUID가 아님 → `404 not_found`.
  3. 본문이 JSON 객체가 아님, `comment_id`가 없음·문자열이 아님 → `400 invalid_body`.
  4. `404 not_found`: 답이 없음, 내 답이 아님, `comment_id`가 UUID가 아님, 그 답의 한마디가 아님(지운 것 포함). 어느 경우인지 구분할 수 없다.
- 성공 `204`. 본 시각 = 지금 값과 그 한마디의 `created_at` 가운데 늦은 것. 화면의 시각은 받지 않는다.
- 공개 여부, 질문 상태, 시즌 상태, 숨김은 보지 않는다(내 기록만 바뀐다).
- 화면이 부르는 때: 내 답의 한마디 목록이 화면에 보일 때(한 장 화면, 마당의 내 답 한마디). 다이어리 카드의 미리보기에서는 부르지 않는다. 목록이 비면 부르지 않는다. 실패해도 아무 문장도 보이지 않는다.
- `GET /answers/{answer_id}/comments`는 바뀌지 않는다. 본 시각을 바꾸지 않는다.

## 데이터와 마이그레이션 `0024`–`0026`

- `users.notices_opened_at`: `timestamptz NULL`, 기본값 없음.
- 새 표 `comment_seen`: `user_id`(FK `users.id` `ON DELETE CASCADE`), `answer_id`(FK `answers.id` `ON DELETE CASCADE`), `seen_at`(`timestamptz NOT NULL`). 기본 키 `(user_id, answer_id)`, 인덱스 `ix_comment_seen_answer_id`.
- 리비전은 셋이다. `0024`: `users`의 열 둘. `0025`: `comment_seen`과 백필. `0026`: 지운 기록 표 둘. `alembic upgrade`는 리비전마다 커밋한다.
- `0025`의 `upgrade`는 그때 한마디가 있는 답마다 행 하나를 넣는다: `user_id` = 답 주인, `seen_at` = 그 답의 마지막 `comments.created_at`. 그래서 출시 전에 온 한마디는 줄이 있고 점이 없다(기준 23).
- `users.notices_cleared_through`: `timestamptz NULL`, 기본값 없음.
- 새 표 `notice_answer_dismissals`: `user_id`(FK `users.id` CASCADE), `answer_id`(FK `answers.id` CASCADE), `through`(`timestamptz NOT NULL`). 기본 키 `(user_id, answer_id)`, `answer_id` 인덱스.
- 새 표 `notice_season_dismissals`: `user_id`(FK `users.id` CASCADE), `season_id`(FK `seasons.id` CASCADE), `kind`(text NOT NULL, CHECK `kind IN ('revealed')`), `through`(`timestamptz NOT NULL`). 기본 키 `(user_id, season_id, kind)`, `season_id` 인덱스.
- `downgrade`는 표와 열을 지운다. 본 시각, 연 시각, 지운 기록을 잃는다(지운 줄이 다시 보인다). 파일 맨 위에 적는다.
- 답이나 계정이 지워지면 `comment_seen`과 `notice_answer_dismissals` 행도 지워진다. 시즌 행이나 계정이 지워지면 `notice_season_dismissals` 행도 지워진다. 계정 행이 지워지면 `notices_opened_at`과 `notices_cleared_through`도 지워진다.

## 절대 일어나면 안 되는 것

1. 응답과 이 요청의 SELECT 결과 행에 답 본문, 한마디 본문, 그 파생값(길이, 해시, 일부분)이 있다.
2. 응답에 한마디 수, 사람 수, 안 본 줄 수, 안 본 한마디 수가 있다.
3. 다른 계정의 줄, 본 시각, 연 시각, 지운 기록, 모두 지운 시각을 읽거나 바꾸는 길이 있다.
4. 공개 전 시즌에서 남이 답을 남기거나 고치거나 지웠을 때 목록이나 `has_new`가 바뀐다.
5. 숨긴 한마디·지운 한마디·지운 계정이 줄, `author_*`, `has_other_authors`, `is_new`, `has_new`에 든다.
6. 쓴 계정이 답 주인이 봤는지 알 수 있다(어느 응답에도 `seen_at`이 없다).
7. 로그에 계정 id, 닉네임, 본문, 초대 코드가 남는다.
8. `dismiss`·`restore`·`clear`의 응답(상태, 본문)이 대상의 있고 없음, 주인, 공개 여부에 따라 다르다.
9. 지우기가 다른 계정의 목록·점, 답, 한마디, 본 시각을 바꾼다.

## 경계 (인수 테스트가 쓴다)

- 공개: `reveal_at - 1마이크로초`에는 공개됨 줄이 없다. `reveal_at`에는 있다.
- 90일: `clock() - at`이 90일보다 1마이크로초 작으면 있다. 정확히 90일이면 없다. 90일은 2,160시간이다. DB 시간대와 서머타임에 따라 달라지지 않는다.
- 100줄: 줄 101개면 `at`이 가장 이른 것이 빠진다.
- 공개 뒤 처음 답을 남긴 참여자(`created_at >= reveal_at`)는 그 시즌의 공개됨 줄이 없다. 시즌 주인은 답이 없어도 있다.
- 공개 전 답이 나만 보는 답뿐이거나 보관·지운 질문에만 있는 계정(주인 아님)은 공개됨 줄이 없다.
- 내가 내 답에 쓴 한마디만 있으면 한마디 줄이 없다. 남의 한마디 뒤에 내가 쓰면 `at`, `author_*`, `is_new`는 그대로다.
- 마지막 한마디를 숨기면 줄은 그 앞 한마디의 시각·얼굴이 된다. 모두 숨기면 줄이 없다. 다시 보이면 돌아온다. `is_new`는 본 시각으로만 정한다.
- 본 뒤(`204`)에 온 남의 한마디는 그 줄을 다시 `is_new: true`로 만든다.
- 옛 한마디 id로 `seen`을 다시 불러도 본 시각은 뒤로 가지 않는다.
- 보관한 질문, 지운 질문, 지운 시즌의 답은 한마디 줄이 없다. 다시 보이면 줄이 돌아온다.
- 링크 시즌에서 내 답을 나만 보기로 바꿔도 줄이 남는다. 다만 그 시즌을 볼 수 없게 된 계정(보이는 답이 0개이고 주인이 아님)은 줄이 없다.
- `opened` `204` 뒤에 생긴 새 줄은 `has_new: true`다. 그 전 줄만 있으면 `is_new`여도 `false`다.
- 마지막 연 시각이 `NULL`이고 줄이 없으면 `false`다.

### 지우기의 경계

- 한마디 줄을 지운다 → 목록에 없고 `has_new`에 세지 않는다. 그 답의 한마디 `GET`은 그대로다.
- 지운 뒤 새 남의 한마디가 온다 → 줄이 다시 생긴다. 내가 쓴 한마디로는 생기지 않는다.
- 지운 뒤 마지막 한마디를 숨기거나 지운다 → 줄이 돌아오지 않는다.
- 목록을 받음 → 새 남의 한마디가 옴 → 옛 `at`으로 `dismiss` → `204`, 다음 목록에 줄이 있다.
- 공개됨 줄을 지운 뒤 그 시즌의 어떤 일이 생겨도 줄이 없다. `restore`하면 있다. `is_new`는 지우기 전과 같은 규칙이다.
- `clear`(목록의 `generated_at` = G) → `at <= G`인 줄이 없다. `at > G`인 줄은 있다. 101번째 뒤의 줄도 올라오지 않는다.
- `clear` 뒤의 `restore` → `204`, `at <= G`인 줄은 없다.
- `clear`의 `through`가 지금 값보다 옛것이면 바뀌지 않는다. 미래 값은 `clock()`으로 자른다.
- `dismiss`·`restore`·`clear`를 두 번 보내면 두 번 다 `204`이고 결과는 한 번과 같다. 두 기기에서 `dismiss`와 `restore`를 보내면 나중에 처리한 것이 남는다.
- 남의 `answer_id`, 없는 id, 공개 전 `season_id`로 `dismiss` → `204`, 기록 행이 없다. 그 시즌이 공개되면 주인·참여자의 줄이 그대로 생긴다.

## 공개 이름

- `app.features.notices` 기능 폴더(`server-foundation.md` "기능 폴더"). `__init__.py`는 `notices_router`를 내보낸다. `create_app`이 붙인다.
- `app.features.notices.service`: `list_notices`, `has_new_notice`, `mark_opened`, `mark_comments_seen`, `dismiss_row`, `restore_row`, `clear_rows`. 같은 기능의 `api.py`만 쓴다.
- `app.db.models.CommentSeen`(`comment_seen`), `NoticeAnswerDismissal`, `NoticeSeasonDismissal`, `User.notices_opened_at`, `User.notices_cleared_through`.
- import-linter 층: `azits → accounts → notices → comments → answers → seasons → auth`. 내부 모듈 보호 규칙을 다른 기능과 같게 더한다.
- 그 밖의 이름은 `_`로 시작한다.

## 성능과 동시성

- 쿼리 수(세션 조회 등 인증 쿼리를 뺀다): 목록 3 이하, 점 1, `opened` 1, `seen` 1, `dismiss` 1, `restore` 1, `clear` 1. 줄·답·한마디 수와 상관없다. "인증 쿼리"는 comments 계약과 같은 방식으로 센다.
- 목록·점·`opened`·`clear`는 계정 행을 잠그지 않는다(`logged_in(account_lock="none")`). 문장이 하나 줄고 `UPDATE`가 스스로 행을 잠근다.
- `seen`·`dismiss`·`restore`는 기본 계정 잠금(`FOR KEY SHARE`)을 쓴다. `seen`과 `dismiss`에서 이 잠금이 없으면 답을 지우는 요청과 겹칠 때 FK 위반이 나서 `503`이 된다. 있으면 `dismiss`는 `204`, `seen`은 `404`다.
- `opened`, `seen`, `dismiss`, `clear`는 한 문장이고 늦은 값을 고른다(`greatest`). `restore`는 한 문장 `DELETE`다. 같은 요청 두 번, 두 기기가 동시에 보내도 `204`이고 `503`이 아니다.
- 다섯 `POST` 모두 계정 행이 없으면(계정 삭제를 기다렸다가 처리된 때 포함) `401`이다. 본문이 맞으면 늘 `204`라는 규칙보다 먼저다. 쿠키 요청이면 이 `401`도 쿠키 지우기를 준다(`auth.md` "세션 쿠키").
- 요청의 시각(`opened_at`, `at`, `through`)은 소수 0–6자리와 오프셋 `Z` 또는 `±HH:MM`을 꼭 받는다. 그 밖의 표기(소수 7자리, `+0900`, 소문자 `z`)를 받는지는 정하지 않는다. 화면은 받은 글자 그대로 보내므로 만나지 않는다.
- 달력의 끝이라 UTC로 옮길 수 없는 시각은 `400`이나 `204`이고 `5xx`가 아니다.
- `dismiss`·`restore`의 `id`는 하이픈 있는 UUID면 대소문자를 가리지 않고 같은 대상이다. 하이픈 없는 표기로 기록하는지는 정하지 않는다(응답은 `204`).
- 받아들이는 틈: 한마디의 `created_at`은 그 `POST`가 시작할 때 읽은 시각이고 커밋은 그 뒤다. 그래서 늦게 커밋된 한마디의 시각이 이미 만든 목록이나 이미 본 한마디보다 앞설 수 있다. 틈은 보통 수 밀리초다. `POST`가 DB 연결을 기다리면 최대 5초(`DB_POOL_TIMEOUT_MS` 기본값), 잠금을 기다리면 잠금마다 최대 3초(`DB_LOCK_TIMEOUT_MS` 기본값)까지 늘 수 있다. 이 틈의 한마디에는 아래가 생길 수 있다. 한마디 자체는 남는다.
  - `opened`: 단추의 점이 켜지지 않는다.
  - `seen`: 보이지 않은 한마디가 본 것이 되어 줄의 점과 단추의 점이 켜지지 않는다.
  - `clear`, `dismiss`: 보기 전에 줄이 지워진다.

## PM 판단 (2026-12-28, 뒤집을 수 있음)

- 출시 전에 공개된 시즌도 연출을 본 기록이 없으면 공개됨 줄이 `is_new: true`이고 단추의 점이 켜진다. 출시 전이라 점을 끄는 것은 한마디뿐이다(기준 23).
- `has_other_authors`는 90일 밖의 한마디도 센다.
- 점은 100줄 상한을 보지 않는다.
- 볼 수 없게 된 시즌의 한마디 줄은 없다. 나만 보기로 바꿔도 줄이 남는 규칙보다 먼저다. 눌러도 `403`인 줄을 보이지 않기 위해서다.
- 공개됨 줄은 "공개 전에 남긴 보이는 답"으로 정한다. 나만 보는 답이나 보관한 질문의 답만 있으면 줄이 없다.
- 마당에서 내 답의 한마디를 볼 때도 본 것이다.
- 지운 때에 숨겨 둔, `through`보다 늦은 한마디를 다시 보이면 줄이 생긴다.
- 지움 → 새 한마디 → 다시 지움 → 되돌리기 → 그 새 한마디 삭제의 순서면 첫 지우기 전의 옛 줄이 돌아온다. 드문 순서라 받아들인다.
- 한 줄 지우기나 모두 지우기와 겹쳐 늦게 커밋된 한마디는 보기 전에 지워질 수 있다("성능과 동시성"의 받아들이는 틈). 줄만 없고 한마디는 그대로다.
- 한 줄을 지우면 101번째 줄이 올라올 수 있다.

## 배포 순서

1. 마이그레이션 `0024`–`0026`(공개 시각을 피한다), 2. 서버, 3. 웹. 옛 웹은 새 엔드포인트를 부르지 않는다. 서버가 옛 판이면 새 웹의 점 요청은 `404`이고 점이 없다.

## 테스트하지 않는 것

- 실행 계획(`EXPLAIN`)과 응답 속도: db-reviewer가 본다.
- 점 모양, 문구, 화면 읽기 이름, 밀기와 지우기 단추, 모두 지우기 확인 창, 화면이 `seen`·`opened`·지우기를 부르는 때: 웹 인수 테스트.

## 다른 문서·파일에서 바뀌는 것 (구현 PR)

| 파일 | 바뀌는 것 | 주인 |
|---|---|---|
| `docs/architecture/overview.md` | 데이터 모델에 `comment_seen`, 지운 기록 표 둘, `users`의 열 둘. API에 일곱 엔드포인트. 기능 폴더 `notices`. 마이그레이션 `0024`–`0026` | backend-dev |
| `docs/ops/deploy.md` 7절 | 한 줄: `0024`–`0026`의 잠금. 공개 시각을 피해 올리고 잠금 실패면 다시 돌린다 | backend-dev |
| `docs/architecture/server-foundation.md` "기능 폴더" | `notices` 폴더, 방향, 공개 이름, 모델 | backend-dev |
| `docs/engineering/backend.md` 0절 | 폴더 목록과 방향에 `notices` | backend-dev |
| `docs/architecture/contracts/comments.md` 16행 | "알림(새 한마디 점…)" 다루지 않음 → 알림은 이 계약을 본다 | backend-dev |
| `docs/architecture/contracts/accounts-delete.md` 삭제 목록 | `comment_seen`과 지운 기록 행, `users`의 열 둘이 함께 지워진다 | backend-dev |
| `server/pyproject.toml` | import-linter 층과 보호 규칙 | backend-dev |
| `server/tests/acceptance/support_x_account.py` | `POST` 다섯을 대상에 더한다. 없으면 `test_every_write_endpoint_of_the_app_is_a_target_or_a_named_exception`이 실패한다 | test-designer |
| `server/tests/unit/test_openapi.py` 스냅샷 | 새 경로 | backend-dev |
| `web/src/lib/api/` 생성 타입, 가짜 API, `WEB_ROUTES` | 새 경로와 화면 | frontend-dev |
| `docs/domain/glossary.md`, `AGENTS.md` 서버 줄, `features.json` | 알림 모아보기·알림 줄·알림 점, `notice-list` | PM |
