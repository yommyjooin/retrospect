# 다이어리 계약 (내 답 전부 조회)

> 독자: 에이전트. 상태: 확정(#281).
> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 관련 기능(features.json id): `diary`(PM 제안)
- 관련 요구사항: `docs/product/requirements/diary.md`
- 관련 이슈: #281, #176(지운 시즌, 마지막 보이는 답)
- 기반 계약: `contracts/answers.md`(용어, 판정 규칙, `PATCH`·`DELETE /answers/{answer_id}`, 페이지 나누기, 쿼리 수 셈), `contracts/seasons.md`(지운 시즌, 열람 범위), `contracts/auth.md`(Bearer 세션, 웹 세션)

## 범위

- 다루는 것: 보는 계정의 답 전부를 시즌 묶음으로 주는 `GET /me/diary`. 나만 보는 답, 혼자 시즌의 답, 지운 시즌의 답이 든다.
- 고치기·나만 보기·다시 남기기·지우기는 새 엔드포인트가 없다. 다이어리 화면은 answers 계약의 `PATCH /answers/{answer_id}`, `DELETE /answers/{answer_id}`를 쓴다. 그 규칙(`409 last_visible_answer`, `409 solo_season`, `409 season_deleted`)은 바뀌지 않는다.
- 다루지 않는 것(예정):
  - 나만 보는 제목(Q9-2). 저장할 곳이 아직 없다. 후속 이슈.
  - 지난 시즌 묶음, 다이어리에서 새 답 쓰기, 답하지 않은 질문 보이기. [1/8 전], 후속 이슈.
  - 질문 상태 "보관한 질문"·"지운 질문"(flows C-5). 질문 보관·지우기 계약이 생기면 그 계약이 `question_state`의 값을 더한다. 이 계약에서는 늘 `"visible"`이다.
  - 닫힌 시즌 표시. 시즌 닫기 계약이 생기면 그 계약이 묶음에 필드를 더한다.
  - 내 답에 달린 한마디 [넘김 5].

## 실행 환경

- `create_app`, `clock`, 준비 실패 `503`, 처리 중 DB 오류 `503`은 answers 계약과 같다. 시간 판단은 `clock()`으로 한다. DB의 `now()`를 쓰지 않는다.
- 새 환경 변수가 없다. 새 테이블·열·마이그레이션이 없다.

## 인터페이스

### `GET /me/diary`

- 인증: 로그인. 인증 순서(`503` → `401` → naive `clock` `503` → 세션 조회)는 answers 계약 "공통"과 같다. `GET`이라 CSRF 검사(auth 계약 "웹 세션")가 들지 않는다. 그래서 `403`이 없다(QA 12-11).
- 요청 쿼리: `limit`(선택, 기본 `20`, `1`–`50`), `cursor`(선택). `limit`은 시즌 묶음의 수다. 답의 수가 아니다.
- 검사 순서: `401` → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor`. 규칙은 answers 계약 "페이지 나누기"와 같다. 다른 쿼리 이름은 무시한다.
- 성공: `200 {"seasons": [DiarySeason, ...], "next_cursor": str | null}`.

#### 어떤 시즌이 묶음이 되나

- 묶음은 보는 계정의 답(`Answer.user_id`가 보는 계정)이 하나 이상 있는 시즌이다. 나만 보는 답 하나만 있어도 묶음이 된다.
- 지운 시즌(`Season.deleted_at`이 `NULL`이 아님)도 같다. 묶음이 되고 `is_deleted: true`다.
- 혼자 시즌, 주인 없는 시즌, 고정된 시즌(#173)도 같다.
- 보는 계정이 주인이지만 보는 계정의 답이 없는 시즌은 묶음이 아니다.
- 보는 계정이 그 시즌의 참여자인지(공개 후 보이는 답이 있는지)는 따지지 않는다. 공개 전에 모든 답을 나만 보기로 바꾼 채 공개 시각을 넘긴 계정도 그 시즌 묶음을 받는다(Q0-169f).
- 답을 모두 지운 시즌은 그다음 요청부터 묶음이 아니다.
- 판단은 요청을 처리하기 시작한 시점의 DB 상태로 한다.

#### `DiarySeason`

키는 정확히 이것뿐이다:

```
{
  "id": str (UUID),          // Season.id
  "title": str,              // Season.title (시즌 이름)
  "reveal_at": str,          // Season.reveal_at
  "revealed": bool,          // clock() >= reveal_at
  "is_solo": bool,           // Season.visibility == "private" (요청 때 값)
  "is_deleted": bool,        // Season.deleted_at IS NOT NULL
  "answers": [DiaryAnswer, ...]
}
```

- `revealed`는 공개 시각만 본다. 명단이 고정됐어도(`roster_fixed_at` 있음) `clock() < reveal_at`이면 `false`다. answers 계약 `hide_problem`의 `revealed`와 같은 값이다.
- `answers`는 그 시즌의 보는 계정의 답 전부다(나만 보는 답 포함). 빈 배열이 아니다.
- 묶음에 시즌 주인 닉네임, 초대 코드, 함께한 사람의 수·닉네임·아이콘, `deleted_at` 시각, `roster_fixed_at`이 없다.

#### `DiaryAnswer`

키는 정확히 이것뿐이다:

```
{
  "id": str (UUID),           // Answer.id
  "question_id": str (UUID),
  "question_text": str,       // Question.text
  "answer_phase": "before_reveal" | "after_reveal",
  "question_state": "visible",
  "body": str,
  "created_at": str,          // Answer.created_at (처음 남긴 시각)
  "is_private": bool
}
```

- `body`는 저장된 본문 그대로다. 공개 전·후, 나만 보는 답, 지운 시즌 모두 `body`가 있다(`null`이 아니다).
- `question_text`는 공개 뒤 질문이어도 그 질문의 글이다. 보는 계정의 답이 있는 질문만 나오기 때문이다(공개 뒤 질문의 답은 공개 뒤에만 생긴다).

#### 순서

- 묶음: 지운 시즌이 아닌 묶음을 먼저, 지운 시즌 묶음을 맨 아래에 둔다(시안 `design/current/diary-more.md` 3-5). 각 무리 안에서 `reveal_at` 내림차순, 같으면 `id` 문자열 오름차순.
- 묶음 안의 답: 먼저 공개 전 질문(`answer_phase = "before_reveal"`)의 답을 질문 `position` 오름차순으로 둔다. 다음에 공개 뒤 질문의 답을 `position` 오름차순으로 둔다. `position`이 같으면 답 `id` 문자열 오름차순.

#### 페이지 나누기

- answers 계약 "페이지 나누기"의 규칙을 따른다. 항목은 시즌 묶음이다. 한 묶음은 두 페이지로 나뉘지 않는다.
- `next_cursor`: 이번 페이지 뒤에 묶음이 남아 있으면 문자열, 없으면 `null`. 마지막 페이지가 정확히 `limit`개로 끝나면 `null`이다.
- 커서는 위치(지운 시즌인지, `reveal_at`, 시즌 `id`)만 담는다. 커서 모양은 이 엔드포인트가 정한다(불투명한 문자열, 길이 1–200). 다른 엔드포인트(`GET /seasons`, `GET /invites/{code}/answers`)가 준 커서는 `400 invalid_cursor`다. answers 계약 "다른 엔드포인트가 준 커서도 해석되면" 문장의 예외다. 계정을 담지 않는다. 다른 계정이 받은 커서를 보내도 그 요청의 목록에서 같은 위치 다음부터 준다.
- 이어 받는 사이에 그 시즌의 내 답이 모두 지워지면 그 묶음은 뒤 페이지에 나오지 않는다. 이미 받은 묶음은 다시 오지 않는다. 첫 요청부터 끝까지 묶음이었던 시즌은 빠지지 않는다.
- 예외(db-reviewer 12-11): 정렬 키의 지운 시즌 여부·`reveal_at`은 바뀌는 값이다. 이어 받는 사이에 공개일이 바뀌거나(`PUT /seasons/{id}/reveal-at`) 지워진 시즌은 뒤 페이지에서 빠지거나 한 번 더 온다. 위 두 문장은 이어 받는 동안 그 두 값이 바뀌지 않은 시즌에만 든다. 화면은 시즌 `id`로 겹친 묶음을 없앤다.
- 응답 본문·`next_cursor`에 계정 id, 번호가 없다.

#### 절대 일어나면 안 되는 것

- 응답에 다른 계정의 답이 없다. 공개 전·후, 보는 계정이 시즌 주인이어도 같다.
- 새지 않는 것(판정 기준): 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때, 결과 행 어디에도 다른 계정의 답 본문과 본문에서 파생된 값(길이, 해시, 일부분)이 없다. 다른 계정의 답 `id`도 없다.
- 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 `nickname`·`nickname_key`·`icon_key`, 번호(암호문·해시 포함)가 없다.
- 응답에 보는 계정의 계정 id, 번호가 없다.
- 다른 계정의 다이어리를 주는 길이 없다. 이 엔드포인트는 경로·쿼리로 계정을 받지 않는다.

#### 부수 효과

- 없다. 읽기만 한다. 행동 이벤트를 남기지 않는다(`contracts/events-and-logs.md`에 더하지 않는다).

## 화면이 셀 수 있는 것 (서버가 따로 주지 않는다)

- 마지막 보이는 답: `revealed`가 `true`, `is_solo`가 `false`, `is_deleted`가 `false`인 묶음에서 `is_private`가 `false`인 답이 하나뿐이면 그 답이다. 이 계약의 응답만으로 answers 계약 `hide_problem`과 같은 값을 얻는다(요청 때 DB 상태 기준). 서버의 거절이 최종 판단이다.
- 고치기 없음: `is_deleted`가 `true`인 묶음의 답(`PATCH`는 `409 season_deleted`).
- 나만 보기·다시 남기기 없음: `is_solo`가 `true`인 묶음의 답(`PATCH`의 `is_private` 바꾸기는 `409 solo_season`).

## 공개 이름

- `app.features.answers.service.read_diary(...)`(또는 같은 기능 안의 다른 이름. 구현이 정하고 설계 메모에 적는다): `GET /me/diary`의 서비스 진입점. 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- `app.features.answers.diary_router`: `/me/diary`를 담는 라우터(정의 `app.features.answers.api`). `app.main`이 더한다. 동작은 HTTP 규칙으로만 정한다.
- 판정 규칙은 `app.features.answers.rules`의 기존 함수(`is_revealed`)를 쓴다. 새 판정 함수가 필요하면 설계 메모에 올리고 이 계약에 더한 뒤 테스트를 맡긴다.

## 성능과 동시성

- 쿼리 수: 성공 요청에 4개 이하. 묶음·답 수와 상관없다. 셈은 answers 계약 "쿼리 수"와 같다.
- 한 응답의 답은 최대 `limit` × 200개다. 보관하거나 지운 질문의 답도 포함한다. 시즌의 질문 행은 최대 200개이고 계정마다 한 질문에 답을 1개 둘 수 있다(answers·seasons 계약).
- 잠금을 잡지 않는다. 같은 계정의 `PATCH`·`DELETE`와 동시에 와도 응답은 `200`이다. 응답은 요청 중 어느 한 시점의 상태다(한 문장으로 읽거나 같은 스냅숏에서 읽는다).

## 경계와 오류

- 답이 하나도 없는 계정: `200 {"seasons": [], "next_cursor": null}`.
- `limit` 경계: `1`, `50` → 성공. `0`, `51`, 빈 값, `-1`, `1.0` → `400 invalid_limit`.
- 공개 경계: `clock() = reveal_at - 1µs`면 `revealed: false`, `clock() = reveal_at`이면 `true`.
- 지운 시즌: 시즌 주인이 시즌을 지운 뒤에도 그 시즌의 보는 계정의 답이 그대로 나온다(`is_deleted: true`, 본문·`is_private`·`created_at` 그대로). 지운 시즌의 다른 계정의 답은 나오지 않는다.
- 혼자 ↔ 링크 바꾸기: `is_solo`는 요청 때 `visibility`다. 링크 시즌에서 나만 보기로 둔 답은 혼자 시즌으로 바뀐 뒤에도 `is_private: true`로 나온다(Q0-169g).
- 나만 보기·다시 남기기·고치기(`PATCH`) 뒤 다음 요청에서 바뀐 값이 나온다. `created_at`과 순서는 그대로다.
- 지우기(`DELETE`) 뒤 다음 요청에서 그 답이 없다. 그 시즌에 남은 답이 없으면 묶음도 없다.
- 계정 삭제 뒤 같은 번호로 새 계정을 만들면 그 계정의 다이어리는 빈 목록이다(accounts-delete 계약).
- 오류 본문은 `{"error": "<코드>"}` 하나의 키다. 이 엔드포인트의 오류 코드: `invalid_limit`, `invalid_cursor`, `unauthorized`, `unavailable`.

## 테스트하지 않는 것

- 응답 크기·속도. 쿼리 수 상한과 `limit`으로 대신한다.
- 화면 동작(분기표, 토스트, 확인 시트). 웹 인수 테스트(`web/tests/`)가 맡는다.
