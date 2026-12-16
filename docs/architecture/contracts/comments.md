# 한마디 계약 (쓰기·보기·지우기·숨기기)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 초안 (#481). 12-17 동작 변경(대표): 자기 답에 쓰기, 최신순
- 관련 기능(features.json id): `hanmadi`
- 관련 이슈: #481 (12-16 대표 원문 "지금 댓글 다는 기능 없어? 넣어야하는데.", 결정 "12/25 전에 최소한으로 하고 추가로 아지트도 12/25 전에 진행 시작하면 좋겠음.")
- 근거 명세: `docs/design/flows/07-after-reveal.md` "한마디" 절과 "최소 범위 [12/25] (#481)" 소절
- 기반 계약: `contracts/answers.md` (볼 수 있는 계정, 보이는 답, 나만 보는 답, 판정 규칙, `Icon`, 공통 인증 순서), `contracts/seasons.md` (지운 시즌, 혼자 시즌, 시즌 잠금), `contracts/accounts-delete.md`
- 열린 질문: ❓Q7-481a(숨기기·다시 보이기를 12/25에 넣나, 기본값 A 넣음), ❓Q7-481b(상한, 기본값 B 계정 × 답 20개). 이 계약은 두 기본값으로 쓴다. 대표가 다르게 정하면 이 계약을 바꾼다(동작 변경).

## 범위

- 다루는 것: 답에 한마디 쓰기(남의 답과 내 답, 12-17 대표), 한 답의 한마디 보기, 내가 쓴 한마디 지우기, 내 답에 달린 남의 한마디 숨기기·다시 보이기, 한마디 상한, 답·계정이 지워질 때 한마디가 함께 지워지는 것.
- 다루지 않는 것: 신고, 알림(새 한마디 점, 문자, 푸시), 고치기(계획 없음), 반응·반응 수, 아지트 한마디 모음, 다이어리의 한마디 표시(#480 뒤), 시즌 주인이 남의 한마디를 지우기, 행동 이벤트·로그 이름(`events-and-logs.md`에 아직 없다).

## 실행 환경

- `create_app`, `clock`, 준비 실패 `503`, 처리 중 DB 오류 `503`은 answers 계약과 같다. 시간 규칙은 `clock()`으로 판단한다.
- 공개 = `clock() >= reveal_at`, 또는 고정된 시즌(`roster_fixed_at` 있음, `contracts/reveal-job.md`). 공개 전 = 그 밖.

## 용어 (이 계약 안에서)

- **한마디**(`Comment`): 한 계정이 답 하나에 쓴 짧은 글 하나. 남의 답에도, 자기 답에도 쓴다(12-17 대표).
- 대표 결정(12-17, PR #495 댓글, 원문): "나중에 받은 한마디에 답장하는 것도 있을 예정? 지금은 내 답에 내가 한마디 달 수는 있게 해줘. 그리고 최신순으로 정렬-인스타처럼" / "답장기능은 1/8 이후". 이 계약의 동작 변경: `409 own_answer`를 없앴고, 목록 순서를 최신순으로 바꿨다. 한마디에 다는 답장은 다루지 않는다(1/8 이후).
- **쓴 계정**: `Comment.user_id`.
- **답 주인**: 그 한마디가 달린 답의 `Answer.user_id`.
- **숨긴 한마디**: `Comment.is_hidden`이 `true`인 한마디. 답 주인만 바꾼다.
- **그 답의 시즌**: 답 → 질문 → 시즌.
- 보는 계정, 볼 수 있는 계정, 보이는 질문, 나만 보는 답, 지운 시즌, 혼자 시즌은 answers 계약 "용어"와 같다. 볼 수 있는 계정은 그 답의 시즌으로 판단한다.

## 데이터

- 새 표 `comments`:
  - `id` UUID 기본 키.
  - `answer_id` FK `answers.id` `ON DELETE CASCADE`, NOT NULL.
  - `user_id` FK `users.id` `ON DELETE CASCADE`, NOT NULL.
  - `body` text NOT NULL, CHECK `char_length(body)` 1–200.
  - `is_hidden` bool NOT NULL, 기본값(ORM·DB `server_default`) `false`.
  - `created_at` 시간대 있는 시각 NOT NULL. 쓴 시각(`clock()`). 어느 요청도 바꾸지 않는다.
- 인덱스·잠금 방식은 db-reviewer 권고를 따른다(설계 메모).
- 마이그레이션 `0018`(리비전 id `"0018"`, `down_revision` `"0017"`): 표를 만든다. `downgrade`는 표를 지운다. 한마디 행이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(남이 쓴 글을 조용히 지우지 않는다. 실패 메시지와 로그에 본문이 나오지 않는다).
- 답 행이 지워지면 그 답의 한마디도 지워진다(FK). 다이어리 답 지우기(answers `DELETE /answers/{answer_id}`)와 계정 삭제(내 답을 지운다)가 여기에 든다. 계정 행이 지워지면 그 계정이 쓴 한마디도 지워진다. 지운 한마디의 흔적(행, 개수, "지운 한마디" 표시)은 어디에도 남지 않는다(flows 7절 한마디 경계, 12-06 6차·7차, Q11-169e).

## 공통

- 모든 엔드포인트는 로그인이 필요하다. 인증 순서(준비 안 됨 `503` → CSRF `403` → `401` → naive `clock` `503` → 세션 조회)는 answers 계약 "공통"과 같다. 인증은 경로의 다른 검사보다 먼저다.
- 요청·응답 본문은 JSON. 오류 본문은 늘 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_comment_body`, `not_found`, `not_participant`, `not_revealed`, `nickname_required`, `solo_season`, `comment_limit`, `unauthorized`, `forbidden`, `unavailable`.
- 글자 수, 앞뒤 공백 제거, 금지 글자는 answers 계약 "공통"과 같다.
- UUID 경로는 answers 계약과 같은 규칙으로 읽는다. UUID가 아니면 DB를 보지 않고 `404 not_found`다.

### 한마디 (`CommentItem`)

키는 정확히 이것뿐이다. 계정 id, 번호, 답 주인 정보, 개수는 없다:

```
{
  "id": str (UUID),
  "answer_id": str (UUID),
  "author_nickname": str,
  "author_icon": Icon,
  "created_at": str,
  "body": str,
  "is_mine": bool,
  "is_hidden": bool | null
}
```

- `author_nickname`·`author_icon`은 쓴 계정의 지금 닉네임·아이콘이다(닉네임을 바꾸면 새 이름으로 나온다).
- `is_mine`: 쓴 계정이 보는 계정이면 `true`.
- `is_hidden`: 보는 계정이 답 주인이면 그 한마디의 `is_hidden`(`true`/`false`). 그 밖의 계정(답 주인이 아닌 쓴 계정 포함)에게는 늘 `null`이다. 답 주인이 아닌 쓴 계정은 자기 한마디가 숨겨졌는지 알 수 없다. 답 주인이 자기 답에 쓴 한마디는 답 주인에게 늘 `is_hidden: false`다(아래 `PATCH`가 숨기지 않는다).

### 판정 (`app.features.comments.rules`)

순수 함수로 둔다(answers 계약 "판정 규칙"과 같은 틀: 키워드 인자, 이미 읽은 값, DB·시계·HTTP 없음, 예외 없음). 이름과 인자 순서는 구현이 고른다. 아래 결과가 계약이다.

- **답을 열 수 있나**(보기·쓰기 공통, 볼 수 있는 계정이고 공개된 뒤): 그 답이 보는 계정의 답이면 열 수 있다(나만 보는 답 포함). 남의 답이면 나만 보는 답이 아닐 때만. 어느 쪽이든 그 답의 질문이 보이는 질문이어야 한다.
- **한마디를 내려주나**(보기): 그 답을 열 수 있을 때, 숨기지 않은 한마디는 내려준다. 숨긴 한마디는 보는 계정이 답 주인이거나 쓴 계정일 때만 내려준다.
- 공개 전에는 어떤 한마디도 내려주지 않는다는 판정, 볼 수 있는 계정이 아니면 내려주지 않는다는 판정은 answers 계약의 `is_revealed`·`can_view_season`을 부른다(정의를 다시 쓰지 않는다).

## 인터페이스

### `GET /answers/{answer_id}/comments`

한 답의 한마디 목록.

- 검사 순서. 앞에서 걸리면 뒤는 보지 않는다:
  1. 인증 (위 "공통").
  2. `answer_id`가 UUID가 아님, 없는 답, 그 답의 시즌이 지운 시즌 → `404 not_found`(어느 경우인지 구분할 수 없다).
  3. 보는 계정이 그 답의 시즌의 볼 수 있는 계정이 아님 → `403 not_participant`. 나만 보는 답만 있는 계정, 로그인한 함께하지 않은 사람이 여기 든다.
  4. 공개 전 → `409 not_revealed`. 답 주인에게도 같다.
  5. 그 답을 열 수 없음(남의 나만 보는 답, 보관한 질문·지운 질문의 답) → `404 not_found`. 2와 같은 응답이라 나만 보는 답이 있다는 것을 알리지 않는다.
- 성공 `200`: `{"items": [CommentItem, ...]}`. 키는 `items` 하나뿐이다.
  - 위 "한마디를 내려주나"에 맞는 한마디만. 순서는 최신순: `created_at` 내림차순, 같으면 `id` 내림차순(UUID 문자열 순서)(12-17 대표 "최신순으로 정렬-인스타처럼". 전에는 오름차순).
  - 페이지를 나누지 않는다. 한 답의 한마디는 많아야 20 × (그 시즌 볼 수 있는 계정 수)다(아래 상한).
  - 개수 필드는 없다.
- 쿼리 수: 한마디 수와 상관없이 일정하다(인증 쿼리를 빼고 많아야 4개). "인증 쿼리"는 같은 세션으로 UUID가 아닌 `answer_id`에 보낸 요청(DB를 보지 않는 `404`)의 쿼리 수다.
- 혼자 시즌 단계가 없다. 혼자 시즌에는 주인 말고 참여자가 없고(seasons 계약 `PUT /seasons/{season_id}/visibility` 6단계, 공개 뒤에는 바꿀 수 없음), 주인은 자기 답만 있으므로 `200`(빈 목록)을 받는다. 쓴 계정의 닉네임·아이콘을 한마디마다 따로 읽지 않는다.
- 절대 일어나면 안 되는 것: 공개 전에 한마디 본문이 나감. 볼 수 있는 계정이 아닌 계정에게 한마디 본문이 나감. 답 주인·쓴 계정이 아닌 계정에게 숨긴 한마디가 나감. 쓴 계정에게 `is_hidden`이 `null`이 아닌 값으로 나감. 남의 나만 보는 답, 보관·지운 질문의 답, 지운 시즌의 답의 한마디가 나감.

### `POST /answers/{answer_id}/comments`

답에 한마디 쓰기. 남의 답과 보는 계정 자신의 답 모두(12-17 대표).

- 요청: `{"body": str}`. 다른 키는 무시한다.
- 검사 순서. 앞에서 걸리면 뒤는 보지 않고 아무것도 저장하지 않는다:
  1. 인증 (위 "공통").
  2. `404 not_found`: `GET`의 2와 같다.
  3. `403 not_participant`: `GET`의 3과 같다.
  4. `409 not_revealed`: 공개 전.
  5. `409 solo_season`: 그 답의 시즌이 혼자 시즌.
  6. (없앰, 12-17 대표. 전에는 보는 계정 자신의 답이면 `409 own_answer`였다. 이 코드는 어느 응답에도 나오지 않는다.)
  7. `404 not_found`: 남의 나만 보는 답, 보관한 질문·지운 질문의 답(보는 계정 자신의 답도 같다)(2와 같은 응답). 보는 계정 자신의 나만 보는 답(보이는 질문)에는 쓸 수 있다. 그 답이 나만 보는 답인 동안 그 한마디는 답 주인 말고는 아무도 받지 않는다("한마디를 내려주나"). 답 주인이 그 답을 다시 남기면 다른 한마디와 같이 볼 수 있는 계정에게 나간다(숨기지 않은 한마디, 다시 남기기의 한마디 규칙과 같다).
  8. `409 nickname_required`: 보는 계정의 `nickname`이 `NULL`(닉네임 없는 시즌 주인).
  9. `400 invalid_body`: 본문이 JSON 객체가 아니거나 깨졌음, `body` 키가 없음.
  10. `400 invalid_comment_body`: `body`가 문자열이 아님, 앞뒤 공백을 뺀 값이 0자이거나 200자를 넘음, 금지 글자가 있음.
  11. `409 comment_limit`: 보는 계정이 그 답에 쓴 한마디(숨긴 것 포함, 지운 것은 행이 없어 세지 않음)가 이미 20개.
- 막지 않는 것: 닫힌 시즌, 지난 시즌(전환 시각이 지남), 그 답이 마지막 보이는 답, 링크 시즌·주인 없는 시즌, 공개 뒤 질문의 답.
- 성공 `201`: 만든 `CommentItem`(`is_mine: true`. `is_hidden`은 남의 답이면 `null`, 자기 답이면 `false`). 저장하는 `body`는 앞뒤 공백을 뺀 값, `created_at`은 `clock()`, `is_hidden`은 `false`.
- 잠금과 동시성:
  - 5–7의 판정(시즌의 열람 범위, 답의 `is_private`, 질문 상태)과 공개 판정은 그 답의 시즌 행 잠금(answers 계약 `PATCH`와 같은 잠금) 아래에서 읽는다. 그래서 같은 때의 나만 보기, 질문 보관·지우기, 시즌 지우기, 답 지우기의 앞이나 뒤에 일어난 것처럼 판정된다. 예: 나만 보기 `200`이 먼저 끝났으면 한마디는 `404`이고 행이 없다.
  - 같은 계정이 같은 답에 동시에 여러 번 보내도 그 계정의 그 답 한마디는 20개를 넘지 않는다. 경쟁 때문에 생기는 응답은 `201` 또는 `409 comment_limit`뿐이다(`503`이 아니다).
  - 같은 글을 두 번 보내면 둘 다 저장된다(요청 키 없음, flows "네트워크가 끊긴 뒤" 줄).

### `DELETE /comments/{comment_id}`

내가 쓴 한마디 지우기.

- 검사 순서: ① 인증 ② `comment_id`가 UUID가 아님, 없는 한마디, 보는 계정이 쓴 한마디가 아님 → `404 not_found`(어느 경우인지 구분할 수 없다).
- 그 밖에는 답·질문·시즌의 상태(공개 전후, 나만 보는 답, 보관·지운 질문, 닫힌·지운 시즌, 숨긴 한마디)와 상관없이 받는다.
- 성공 `204`, 본문 없음. 그 한마디 행이 지워진다. 본문은 어디에도 남지 않는다.
- 같은 한마디를 두 번 지우면 두 번째는 `404 not_found`다.
- 답 주인도 남이 쓴 한마디를 지우지 못한다(`404`). 답 주인은 숨기기(`PATCH`)만 한다(12-17 뒤에도 같다).

### `PATCH /comments/{comment_id}`

내 답에 달린 남의 한마디 숨기기·다시 보이기(❓Q7-481a 기본값 A).

- 요청: `{"is_hidden": bool}`. 다른 키는 무시한다.
- 검사 순서: ① 인증 ② `comment_id`가 UUID가 아님, 없는 한마디, 보는 계정이 그 한마디가 달린 답의 주인이 아님, 또는 그 한마디를 답 주인 자신이 썼음 → `404 not_found`(쓴 계정이 보내도 `404`다. 자기 한마디는 숨기지 않고 지운다, 12-17 뒤 PM 판단) ③ `400 invalid_body`: 본문이 JSON 객체가 아니거나 깨졌음, `is_hidden` 키가 없음, 값이 JSON `true`/`false`가 아님.
- 그 밖에는 답·질문·시즌 상태와 상관없이 받는다.
- 성공 `200`: 바뀐 뒤의 `CommentItem`(답 주인 시점, `is_hidden`은 `true`/`false`). 이미 같은 값이면 바뀌는 것 없이 `200`이다.
- 숨김은 그 한마디의 `created_at`, `body`를 바꾸지 않는다. 답을 나만 보기로 바꿨다가 다시 남겨도 `is_hidden`은 그대로다.

## 공개 이름

- `app.features.comments` 기능 폴더(`server-foundation.md` "기능 폴더"). 라우터는 `create_app`에 붙인다.
- `app.features.comments.rules` (위 "판정"):
  - `can_open_answer(*, is_mine: bool, is_private: bool, question_visible: bool) -> bool`: `question_visible and (is_mine or not is_private)`.
  - `comment_served(*, can_open: bool, is_hidden: bool, viewer_is_answer_owner: bool, viewer_is_author: bool) -> bool`: `can_open and (not is_hidden or viewer_is_answer_owner or viewer_is_author)`.
  - 함수마다 DB 없는 테스트로 모든 인자 조합을 확인한다.
- `app.features.comments.service`: `list_comments`, `create_comment`, `delete_comment`, `set_comment_hidden`. 라우터 `comments_router`. 모델 `app.db.models.Comment`.
- `app.features.answers`가 새로 내보내는 것: `locked_season_of_answer(session, answer_id, viewer_id)` — 그 답의 시즌 행을 answers `PATCH`와 같은 잠금(`FOR KEY SHARE`)으로 읽고(시즌 열만), 잠근 **뒤 다음 문장에서** 보는 계정의 참여 여부를 읽는다. 같은 문장에서 읽으면 잠금을 기다린 동안 바뀐 참여 여부를 옛 값으로 본다(db-reviewer #481 재현: 질문 보관과 겹친 POST가 `403` 대신 `201`). `POST`는 이 함수 한 벌을 쓴다. `GET`은 시즌을 잠그지 않으므로 같은 뜻의 참여 판정 SQL을 따로 두고, 단위 테스트가 두 판정이 같은지 대조한다.
- `app.core.locks.RETC`: 같은 계정 × 같은 답의 한마디 상한을 직렬화하는 advisory 잠금 네임스페이스(키는 계정 id와 답 id).
- import-linter 층: `accounts → comments → answers → seasons → auth`.
- 그 밖의 이름은 `_`로 시작한다.

## 성능과 동시성

- `GET` 쿼리 수는 위와 같다(인증 빼고 4개 이하, 한마디 수와 무관).
- `GET`은 시즌 행을 잠그지 않는다. 한마디는 잠금 아래에서 공개로 판정된 `POST`만 만들고, 공개 뒤에는 공개일을 바꿀 수 없어(seasons 계약 `season_revealed`) 한마디가 있는 시즌은 다시 공개 전이 되지 않는다(db-reviewer #481 권고: 공개 순간 공개일 작업의 `FOR UPDATE`를 굶기지 않기 위해).
- 마이그레이션 0018은 `lock_timeout` 2초 뒤 `users, answers`를 앱과 같은 순서로 먼저 잠근다(upgrade `SHARE ROW EXCLUSIVE`, downgrade `ACCESS EXCLUSIVE`, comments 포함). downgrade의 행 확인은 `EXISTS`로 한다.
- `POST`의 상한 판정은 같은 계정 × 같은 답의 동시 요청 사이에서 순서가 선다(위 "잠금과 동시성").
- 새 쿼리는 `EXPLAIN`을 설계 메모·PR에 붙인다.

## 경계와 오류

- 글 길이: 앞뒤 공백을 뺀 값 200자 → `201`, 201자 → `400 invalid_comment_body`. 앞뒤 공백을 붙여 200자를 넘어도 뺀 값이 200자 이하면 `201`. 공백만 → `400`. 빈 문자열 → `400`.
- 공개 경계: `reveal_at - 1마이크로초`에 `GET`·`POST` 모두 `409 not_revealed`, `reveal_at`에 `GET` `200`, `POST` `201`. 고정된 시즌은 `clock() < reveal_at`이어도 공개다.
- 상한: 20번째 `201`, 21번째 `409 comment_limit`. 하나를 지우면 다시 `201`. 숨긴 한마디도 센다. 자기 답에 쓴 한마디도 같은 상한(계정 × 답 20개)에 든다. 다른 계정의 한마디는 세지 않는다. 다른 답의 한마디는 세지 않는다.
- 함께하지 않은 사람이 그 시즌에 답을 하나 남기면(`201`) 그다음 요청부터 `GET`·`POST`가 된다. 나만 보는 답만 있는 계정이 하나를 다시 남기면 같다.
- 답 주인이 그 답을 나만 보기로 바꾸면 다른 계정의 `GET`·`POST`는 `404`다. 답 주인의 `GET`은 그 답의 한마디를 모두 받는다. 다시 남기면 다른 계정의 `GET`이 다시 숨기지 않은 한마디를 받는다.
- 시즌 주인이 질문을 보관하면 그 답의 `GET`은 누구에게나 `404`다(답 주인 포함). `POST`도 누구에게나 `404`다(답 주인 포함, 7단계). 다시 보이게 하면 다시 받고, 숨긴 것은 숨긴 채다.
- 시즌 주인이 계정을 지워 주인 없는 시즌이 되면, 주인이 쓴 한마디는 없고 참여자는 그대로 쓴다.
- 한마디를 쓴 계정이 계정을 지우면 그 한마디는 누구의 `GET`에도 없다. 답 주인이 계정을 지우거나 다이어리에서 답을 지우면 그 답의 한마디 행이 남지 않는다.
- 오류 메시지·로그에 한마디 본문, 번호가 나오지 않는다. 범위는 앱이 내는 모든 로거다. `sqlalchemy.engine` 로거를 DEBUG로 낮췄을 때의 SQL 매개변수 반향은 뺀다(운영 로그 수준에서는 나오지 않는다).

## 테스트하지 않는 것

- 쿼리 계획(`EXPLAIN`)은 인수 테스트가 아니라 db-reviewer가 본다.
- 화면 문구(지우기 확인 시트, 상한 안내)는 web 인수 테스트와 content-writer가 정한다.
