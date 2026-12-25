# 다이어리 계약 (내 답 전부 조회)

> 독자: 에이전트. 상태: 확정(#281). #322 고침(12-14 대표 승인, `acceptance-change`). #544 고침(12-17 대표 결정, `acceptance-change`).
> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 관련 기능(features.json id): `diary`(PM 제안)
- 관련 요구사항: `docs/product/requirements/diary.md`
- 관련 이슈: #281, #176(지운 시즌, 마지막 보이는 답), #280(질문 상태, 닫힌 시즌), #322(이 계약에 질문 상태와 닫힌 시즌을 더함), #544(묶음에 초대 코드를 더함)
- 기반 계약: `contracts/answers.md`(용어, 판정 규칙, "닫힌 시즌·보관한 질문 (#280)", `PATCH`·`DELETE /answers/{answer_id}`, 페이지 나누기, 쿼리 수 셈), `contracts/seasons.md`(지운 시즌, 열람 범위, "시즌 관리 (#280)"의 용어: 보이는 질문·보관한 질문·지운 질문·닫힌 시즌), `contracts/auth.md`(Bearer 세션, 웹 세션)

## 범위

- 다루는 것: 보는 계정의 답 전부를 시즌 묶음으로 주는 `GET /me/diary`. 나만 보는 답, 혼자 시즌의 답, 지운 시즌의 답, 닫힌 시즌의 답, 보관한 질문·지운 질문의 답이 든다.
- (#322) 답마다 질문 상태(`question_state`)를 주고, 묶음마다 닫힌 시즌인지(`is_closed`)를 준다. 아래 "질문 상태와 닫힌 시즌 (#322)".
- (#544) 묶음마다 그 시즌 마당으로 가는 초대 코드(`invite_code`)를 준다. 아래 "초대 코드 (#544)".
- 고치기·나만 보기·다시 남기기·지우기는 새 엔드포인트가 없다. 다이어리 화면은 answers 계약의 `PATCH /answers/{answer_id}`, `DELETE /answers/{answer_id}`를 쓴다. 그 규칙(`409 last_visible_answer`, `409 solo_season`, `409 season_deleted`)은 바뀌지 않는다.
- 다루지 않는 것(예정):
  - 나만 보는 제목(Q9-2). 저장할 곳이 아직 없다. 후속 이슈.
  - 지난 시즌 묶음, 다이어리에서 새 답 쓰기, 답하지 않은 질문 보이기. [1/8 전], 후속 이슈.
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
- 보는 계정이 그 시즌의 참여자인지(보이는 답이 있는지)는 따지지 않는다. 나만 보는 답만 있는 계정(answers 계약 용어)도 공개 전후 그 시즌 묶음을 받는다(12-15 #420).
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
  "stage": str,              // "before_reveal" | "revealed" | "past" (#293)
  "is_solo": bool,           // Season.visibility == "private" (요청 때 값)
  "is_deleted": bool,        // Season.deleted_at IS NOT NULL
  "is_closed": bool,         // Season.closed_at IS NOT NULL (#322)
  "invite_code": str | null, // 보여주는 형 "XXXX-XXXX". 지운 시즌이면 null (#544)
  "answers": [DiaryAnswer, ...]
}
```

- `revealed`는 공개 시각만 본다. 명단이 고정됐어도(`roster_fixed_at` 있음) `clock() < reveal_at`이면 `false`다. (12-15 #420) 마지막 보이는 답 판정(아래)에는 `revealed`를 쓰지 않는다.
- (#293) `stage`는 `GET /seasons`의 `stage`(seasons 계약)와 같은 규칙·같은 함수로 정한다. 닫힌 시즌과 지운 시즌도 같게 계산한다. 명단이 고정된 시즌은 `revealed`가 `false`여도 `stage`가 `"revealed"`일 수 있다. 화면은 `"past"`인 묶음의 답에 "고치기"를 두지 않는다(`PATCH`의 `409 season_past`).
- `answers`는 그 시즌의 보는 계정의 답 전부다(나만 보는 답 포함). 빈 배열이 아니다.
- 묶음에 시즌 주인 닉네임, 함께한 사람의 수·닉네임·아이콘, `deleted_at` 시각, `closed_at` 시각, `roster_fixed_at`이 없다. ~~초대 코드도 없다.~~ (#544) 초대 코드는 아래 "초대 코드 (#544)" 규칙으로 준다.

#### `DiaryAnswer`

키는 정확히 이것뿐이다:

```
{
  "id": str (UUID),           // Answer.id
  "question_id": str (UUID),
  "question_text": str,       // Question.text
  "answer_phase": "before_reveal" | "after_reveal",
  "question_state": "visible" | "archived" | "deleted",  // Question.state (#322)
  "body": str,
  "created_at": str,          // Answer.created_at (처음 남긴 시각)
  "is_private": bool
}
```

- `body`는 저장된 본문 그대로다. 공개 전·후, 나만 보는 답, 지운 시즌 모두 `body`가 있다(`null`이 아니다).
- `question_text`는 공개 뒤 질문이어도 그 질문의 글이다. 보는 계정의 답이 있는 질문만 나오기 때문이다(공개 뒤 질문의 답은 공개 뒤에만 생긴다).

#### 질문 상태와 닫힌 시즌 (#322)

규칙 원본: flows 5절 "보관·지우기를 했을 때 보이는 것" 표(12-04), flows 11절 다이어리(12-04 표시, 12-05 닫힌 시즌의 답, Q11-169a 정함 12-09 #170), 14절 "닫힌 시즌 카드"(12-04, 추천), 요구사항 `diary.md` 서버 표. 용어는 seasons 계약 "시즌 관리 (#280)"와 같다.

- `question_state`는 요청을 처리하기 시작한 시점의 `Question.state`다. 보이는 질문은 `"visible"`, 보관한 질문은 `"archived"`, 지운 질문은 `"deleted"`다(flows 5절 표: 다이어리 표시 "시즌에서 보관된 질문"·"시즌에서 지워진 질문", 12-04).
- 보관한 질문·지운 질문에 달린 보는 계정의 답도 `answers`에 든다(flows 5절 표 "답한 본인(다이어리): 답 + 표시", 12-04. seasons 계약 "지운 질문의 행·글은 남는다").
- 보관한 질문·지운 질문의 답도 `question_text`는 저장된 질문 글이다(지운 질문: Q11-169a A 정함 12-09 #170 "그 질문에 답한 본인 다이어리에만 글을 보인다". 보관한 질문: flows 5절 표 "답 + 표시", 12-04).
- 보관한 질문을 시즌 주인이 다시 보이게 하면 그다음 요청부터 그 답의 `question_state`는 `"visible"`이다(seasons 계약 "다시 보이기"). 지운 질문은 되돌리지 않는다(Q5-5).
- 질문 상태는 `body`, `is_private`, `created_at`, `answer_phase`를 바꾸지 않는다. 질문 상태는 묶음이 되는지와 순서도 바꾸지 않는다(위 "어떤 시즌이 묶음이 되나"·"순서"는 답 행과 `position`만 본다. 흐름에 질문 상태별 순서가 없다).
- `is_closed`는 요청을 처리하기 시작한 시점에 `Season.closed_at`이 `NULL`이 아니면 `true`다(seasons 계약 용어 "닫힌 시즌"). 다시 열면 그다음 요청부터 `false`다. 근거: flows 11절 "닫힌 시즌의 답: 그대로 있다"(12-05), 요구사항 `diary.md` 분기표 "닫힌 시즌: 묶음 머리에 '닫힘' 한 단어"(추천, 14절 시즌 카드와 같게)와 서버 표 "닫힌 시즌인지".
- 결정(Q-322a 정함 12-14 대표, 원문 "추천대로"): 지운 시즌이면서 닫힌 시즌인 묶음은 `is_deleted: true`, `is_closed: true`다. 서버는 두 값을 따로 준다. 화면은 "지운 시즌" 표시만 보인다.
- 닫힌 시즌은 묶음이 되는지, 순서, 답의 값을 바꾸지 않는다(flows 11절 "닫힌 시즌의 답: 그대로 있다", 12-05).

#### 초대 코드 (#544)

근거: 대표 결정(12-17, 원문 "다이어리에서 마당으로 가는 링크 추가해줘."). 이 결정이 Q11-480d(12-16, 원문 "5번은 마당으로 가는길 없는걸로.")를 바꿨다. flows 11 "다이어리". 설계 메모 `progress/design-544-diary-to-madang.md`(PM이 ㉠을 고름: 화면이 `GET /seasons`에서 찾는 길은 `JoinedSeasonItem`에 `id`가 없고, 나만 보는 답만 있는 시즌이 목록에 없어 길이 사라진다).

- `is_deleted`가 `false`인 묶음의 `invite_code`는 그 시즌 `Season.invite_code`의 보여주는 형(`XXXX-XXXX`, seasons 계약 "초대 코드")이다. 시즌 탭(`GET /seasons`)과 `GET /seasons/{season_id}`가 그 시즌에 주는 값과 같다.
- `is_deleted`가 `true`인 묶음의 `invite_code`는 `null`이다. 지운 시즌은 모든 초대 코드 경로(`GET /invites/{code}`, `/invites/{code}/*`)에서 누구에게나 `404`다(seasons 계약 "지운 시즌").
- 그 밖의 묶음에서 `invite_code`는 `null`이 아니다. 닫힌 시즌, 혼자 시즌, 주인 없는 시즌, 고정된 시즌, 공개 전·후·지난 시즌, 나만 보는 답만 있는 시즌, 보관한 질문·지운 질문에만 답이 있는 시즌도 문자열이다.
- 값은 요청을 처리하기 시작한 시점의 `deleted_at`으로 정한다. 시즌을 지우면 그다음 요청부터 `null`이다. 한 번 `null`이 된 묶음은 다시 문자열이 되지 않는다(`deleted_at`은 `NULL`로 돌아가지 않는다).
- 혼자 시즌 묶음을 받는 계정은 늘 그 시즌 주인이다. 이것은 다른 계약이 보장하는 사실이다: 주인이 아닌 계정의 답 행이 있으면 `"private"`로 바꾸기가 `409 others_answered`다(seasons 계약 `PUT /seasons/{season_id}/visibility` 6번, 동시성 문장 포함). 혼자 시즌에 주인이 아닌 계정은 답을 쓸 수 없다(`404`). 그래서 이 엔드포인트는 혼자 시즌에 따로 `null`을 주지 않는다. 혼자 시즌 주인은 로그인 경로(`/invites/{code}/summary`, seasons 계약 "혼자 시즌의 초대 코드 경로")로 마당을 연다.
- 새지 않는 것: 이 엔드포인트가 주는 초대 코드는 보는 계정의 답이 있는 시즌의 코드뿐이다. 판정 기준은 위 "절대 일어나면 안 되는 것"과 같다: 응답과 이 요청의 SELECT 결과 행 어디에도 보는 계정의 답이 없는 시즌의 초대 코드(정규형·보여주는 형)가 없다. 응답의 `invite_code`는 보여주는 형만 쓴다. 응답에 정규형은 없다(seasons 계약 "API 응답의 `invite_code`는 항상 이 형이다"). 답을 남기려면 그 코드가 필요했다(`POST /invites/{code}/answers`). 혼자 시즌은 주인이 `SeasonDetail`로 이미 받는다.
- 이 변경은 다른 응답에 초대 코드를 더하지 않는다. 남의 아지트(`GET /azits/{nickname}`)의 키와 "새지 않는 것"은 그대로다(azits 계약). 남의 다이어리를 주는 길은 여전히 없다.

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
- (#322) 응답과 이 요청의 SELECT 결과 행 어디에도 보는 계정이 답하지 않은 보관한 질문·지운 질문의 글(`Question.text`)과 그 `id`가 없다. 시즌 주인이 보는 계정이어도 같다(flows 5절 "보관한 질문과 그 답은 다른 사람의 응답에 넣지 않는다", Q11-169a "그 질문에 답한 본인 다이어리에만").

#### 부수 효과

- 없다. 읽기만 한다. 행동 이벤트를 남기지 않는다(`contracts/events-and-logs.md`에 더하지 않는다).

## 화면이 셀 수 있는 것 (서버가 따로 주지 않는다)

- 보이는 답(#322): `question_state`가 `"visible"`이고 `is_private`가 `false`인 답이다(answers 계약 용어 "보이는 답", Q0-169j 정함 12-09 #170 목록).
- 마지막 보이는 답: `is_solo`가 `false`, `is_deleted`가 `false`인 묶음에서 보이는 답이 하나뿐이면 그 답이다. `revealed` 값과 상관없다(12-15 #420. 전에는 `revealed`가 `true`일 때만. #322: 전에는 `is_private`만 셌다). `is_closed`는 이 판정에 들지 않는다(answers 계약 `hide_problem`에 닫힌 시즌 인자가 없다. 요구사항 `diary.md` "닫힌 시즌 × 공개 후: 같게 막는다"). 이 계약의 응답만으로 answers 계약 `hide_problem`과 같은 값을 얻는다(요청 때 DB 상태 기준). 서버의 거절이 최종 판단이다.
- 보관한 질문·지운 질문의 답은 보이는 답이 아니다. 그래서 그 답의 나만 보기·지우기는 마지막 보이는 답 규칙에 걸리지 않는다(answers 계약 "닫힌 시즌·보관한 질문 (#280)", Q0-169j).
- 본문 고치기·다시 남기기 없음(#322, #353, #426): `is_closed`가 `true`인 묶음에서 `body` 키가 있는 `PATCH`(어느 답이든, `is_private` 값과 상관없이)와 모든 답의 `is_private: false`는 `409 season_closed`다(answers 계약 ⑤b). 나만 보기(`is_private: true`만)와 지우기는 닫힌 시즌에서도 된다(Q11-169d 정함 12-09 #170, 12-05 Q10-10).
  - 나만 보는 답의 "저장"도 닫힌 시즌에서는 `409 season_closed`다(Q-426a 정함 12-15 대표, 원문 "닫힌 시즌에서는 남이 읽는 글이던, 나만 읽는 글이던 고칠 수 없는 것으로 진행하자. 그런데 댓글은 달 수 있음", "응. 근데 다른 사람들과 함께하는 시즌일 경우  최소 하나는 다른 사람들에게 보여야해"). 앞 판(#353, Q-322c 12-14 "c 됨")은 받았다.
- 보관한 질문·지운 질문의 답(#322, Q-322b 정함 12-14 대표, 원문 "추천대로", #353): `question_state`가 `"archived"`인 답은 나만 보기(`is_private: true`만)·지우기만 된다. `body`나 `is_private: false`는 `409 question_archived`다. `question_state`가 `"deleted"`인 답은 지우기만 된다. `PATCH`는 `409 question_deleted`다(answers 계약 ⑤a). 이 계약의 응답은 바뀌지 않는다.
- 고치기 없음: `is_deleted`가 `true`인 묶음의 답(`PATCH`는 `409 season_deleted`).
- 나만 보기·다시 남기기 없음: `is_solo`가 `true`인 묶음의 답(`PATCH`의 `is_private` 바꾸기는 `409 solo_season`).

## 공개 이름

- `app.features.answers.service.read_diary(...)`(또는 같은 기능 안의 다른 이름. 구현이 정하고 설계 메모에 적는다): `GET /me/diary`의 서비스 진입점. 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- `app.features.answers.diary_router`: `/me/diary`를 담는 라우터(정의 `app.features.answers.api`). `app.main`이 더한다. 동작은 HTTP 규칙으로만 정한다.
- 판정 규칙은 `app.features.answers.rules`의 기존 함수(`is_revealed`)를 쓴다. 새 판정 함수가 필요하면 설계 메모에 올리고 이 계약에 더한 뒤 테스트를 맡긴다.

## 성능과 동시성

- 쿼리 수: 성공 요청에 4개 이하. 묶음·답 수와 상관없다. `question_state`·`is_closed`를 더해도 같다(#322). `invite_code`를 더해도 같다(#544). 셈은 answers 계약 "쿼리 수"와 같다.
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

### 초대 코드의 경계 (#544, 인수 테스트가 쓴다)

준비: 링크 시즌 S(주인 O), 참여자 A·B. A·B·O가 S에 답한다.

- 형식: A의 다이어리에서 S 묶음의 `invite_code`는 `XXXX-XXXX` 모양이다. 정규형으로 바꾸면 S의 `Season.invite_code`와 같다. O의 `GET /seasons/{S}`의 `invite_code`, B의 `GET /seasons` S 항목의 `invite_code`와 같다.
- 마당이 열림: 그 값으로 부른 `GET /invites/{code}`가 `200`이고 시즌이 S다.
- 닫힌 시즌: O가 S를 닫는다. A의 다이어리에서 S 묶음의 `invite_code`는 닫기 전과 같다. `GET /invites/{code}`는 `200`이다.
- 지운 시즌: 다른 링크 시즌 T(주인 O). 공개 전에 O와 C가 답하고, C가 답을 모두 지우고, O가 T를 지운다. O의 다이어리에서 T 묶음은 `is_deleted: true`, `invite_code: null`이다. 지우기 바로 앞 요청에서는 문자열이었다.
- 혼자 시즌: O가 혼자 시즌 P를 만들고 답한다. O의 다이어리에서 P 묶음의 `invite_code`는 P의 코드다. O가 그 값으로 부른 `GET /invites/{code}/summary`는 `200`이다.
- 시즌 탭에 없는 시즌: A가 링크 시즌 U에 나만 보는 답만 둔다(배포 전 데이터처럼 DB로 만든다). A의 `GET /seasons`에 U가 없다. A의 다이어리에서 U 묶음의 `invite_code`는 U의 코드다.
- 남에게 새지 않음: D는 S에 답하지 않은 계정이다. D의 다이어리 응답과 그 요청의 SELECT 결과 행 어디에도 S의 초대 코드(정규형·보여주는 형)가 없다. D가 A의 아지트를 보는 `GET /azits/{A}` 응답과 SELECT 결과 행에도 S의 초대 코드가 없다(D와 A의 함께한 시즌이 아니다).
- 키: 지운 시즌 묶음에도 `invite_code` 키는 있다(값 `null`). 키가 빠지지 않는다.

### 질문 상태와 닫힌 시즌의 경계 (#322, 인수 테스트가 쓴다)

준비: 링크 시즌 S, 시즌 주인 O, 참여자 A·B. 공개 전 질문 Q1·Q2·Q3(모두 보이는 질문). A는 Q1·Q2에 답한다(둘 다 `is_private: false`). B는 Q1에만 답한다. O는 Q3에만 답한다.

- 보관: O가 Q2를 보관한다. A의 다이어리: Q2 답의 `question_state`는 `"archived"`, `question_text`는 Q2의 저장된 글, `body`·`is_private`·`created_at`은 그대로다. Q1 답은 `"visible"`이다.
- 남에게 새지 않음(보관): 같은 때 B의 다이어리와 O의 다이어리, 그 요청들의 SELECT 결과 행 어디에도 Q2의 글과 Q2의 `id`가 없다. 시즌 주인 O에게도 같다(O는 Q2에 답하지 않았다).
- 다시 보이기: O가 Q2를 다시 보이게 하면 A의 다음 다이어리 요청에서 Q2 답은 `"visible"`이다.
- 지우기: O가 Q2를 지운다. A의 다이어리: Q2 답의 `question_state`는 `"deleted"`, `question_text`는 Q2의 저장된 글이다. B·O의 다이어리와 그 SELECT 결과 행에는 Q2의 글·`id`가 없다.
- 지운 질문만 남은 묶음: 공개 전에 A가 Q1 답을 지우고, Q2 답을 나만 보기로 바꾼다. O가 Q2를 지운다(A의 보이는 답이 이미 0개라 보이는 답 0 검사에 걸리지 않는다, seasons 계약 Q0-170e). A의 다이어리에 S 묶음이 있고, 답은 Q2 답 하나(`"deleted"`, `is_private: true`)다.
- 공개 전 남의 본문: 공개 전(`clock() = reveal_at - 1µs`) A의 다이어리에는 B·O의 답 본문과 답 `id`가 없다. 질문 상태와 상관없이 같다.
- 마지막 보이는 답: 공개 후(`clock() = reveal_at`) Q2가 보관된 상태. A의 다이어리에서 보이는 답은 Q1 답 하나다(Q2 답은 `is_private: false`지만 `"archived"`). A의 Q1 답 `{"is_private": true}`·`DELETE` → `409 last_visible_answer`. A의 Q2 답 `{"is_private": true}` → `200`, `DELETE` → `204`.
- 공개 뒤 질문: S에 공개 뒤 질문 R1이 있고, 공개 후 A가 R1에 답한다. R1은 보관·지우기가 되지 않으므로(seasons 계약 `409 reveal_question`) R1 답은 늘 `"visible"`이다.
- 닫힌 시즌: O가 S를 닫는다. A·B·O의 다이어리에서 S 묶음은 `is_closed: true`다. 답의 `body`·`is_private`·`question_state`·순서는 닫기 전과 같다. 공개 전에 O가 다시 열면 다음 요청에서 `is_closed: false`다.
- 닫힌 시즌 경계: 닫기 `200` 직후 요청에서 `true`, 다시 열기 `200` 직후 요청에서 `false`다.
- 닫힌 시즌 × 마지막 보이는 답(공개 전후, 12-15 #420): 닫힌 S에서 A의 보이는 답이 하나면 공개 전(`reveal_at - 1µs`)에도 공개 후에도 그 답의 `{"is_private": true}`·`DELETE` → `409 last_visible_answer`(닫히지 않은 시즌과 같다).
- (12-15 #420) 공개 전 마지막 보이는 답: 링크 시즌 S, `clock() = reveal_at - 1µs`, A의 보이는 답이 하나뿐인 묶음(`revealed: false`). 그 답의 `{"is_private": true}`·`DELETE` → `409 last_visible_answer`. `{"body"}` → `200`. 혼자 시즌 묶음의 하나뿐인 답 `DELETE` → `204`.
- 지운 시즌 × 닫힌 시즌(Q-322a 정함 12-14 대표): O가 주인인 링크 시즌 T. 공개 전에 O와 다른 계정 C가 T에 답한다. O가 T를 닫는다. C가 자기 답을 모두 지운다. O가 T를 지운다(남의 답 행이 없어 지우기가 된다, flows 10-C, seasons 계약 `DELETE /seasons/{season_id}`). O의 다이어리에서 T 묶음은 `is_deleted: true`, `is_closed: true`이고 맨 아래 무리에 있다.
- 키: `DiarySeason`의 키는 정확히 열 개(`id`, `title`, `reveal_at`, `revealed`, `stage`, `is_solo`, `is_deleted`, `is_closed`, `invite_code`, `answers`)다(#544에서 여덟 → 아홉, #293에서 아홉 → 열). `DiaryAnswer`의 키는 그대로 여덟 개다. `question_state`가 위 세 값 밖의 값이면 계약 위반이다.
- 오류 본문은 `{"error": "<코드>"}` 하나의 키다. 이 엔드포인트의 오류 코드: `invalid_limit`, `invalid_cursor`, `unauthorized`, `unavailable`.

## 대표 확인 (#322)

흐름에 답이 없어 추천으로 올렸다. 세 줄 모두 12-14 대표가 정했다(원문 "a 추천대로 b 추천대로 c 됨"). Q-322b·c의 answers 계약 변경은 #353이 한다.

| 번호 | 질문 | 선택지 | 추천 | 근거 |
|---|---|---|---|---|
| Q-322a (정함 12-14 대표: A, 원문 "추천대로") | 지운 시즌이면서 닫힌 시즌인 묶음(닫은 뒤 남의 답이 모두 지워져 주인이 지운 시즌. seasons 계약 시즌 지우기는 닫힌 시즌도 받는다)의 표시 | A 서버는 `is_deleted`·`is_closed`를 따로 준다. 화면은 "지운 시즌" 묶음 표시만 보인다 / B 서버가 지운 시즌이면 `is_closed: false`로 준다 / C 화면이 두 표시를 함께 보인다 | A | flows 11절은 지운 시즌을 따로 묶는다("지운 시즌" 묶음, Q10-12 12-09 #170). 지운 시즌에서는 답 고치기가 이미 막힌다(`409 season_deleted`, 12-10 대표). 그래서 "닫힘"이 더하는 뜻이 없다. 서버가 사실을 그대로 주면 화면 결정이 바뀌어도 계약이 그대로다. 화면 표시는 planner·designer 몫 |
| Q-322b (정함 12-14 대표: B, 원문 "추천대로". 계약 변경 #353) | 보관한 질문·지운 질문의 답에 `PATCH`(`body`, `is_private: false`)가 오면 | A 받는다(지금 answers 계약. 질문 상태 검사가 없다) / B `409`로 거절한다. 보관한 질문의 답: 나만 보기·지우기만. 지운 질문의 답: 지우기만 | B (answers 계약 ⑤a에 반영, #353) | 요구사항 `diary.md` 분기표 "보관한 질문의 답: 고치기·다시 남기기는 서버가 거절", "지운 질문의 답: 지우기만"(추천). flows 3절 분기표 "보관·지운 질문의 답: 다시 남기기 서버 거절"(추천). 이 계약은 answers 계약의 `PATCH`를 바꾸지 않는다. B면 answers 계약에 오류 코드를 더하고, 이 계약 "화면이 셀 수 있는 것"에 한 줄을 더한다 |
| Q-322c (정함 12-14 대표: B, 원문 "c 됨". 계약 변경 #353) | 닫힌 시즌에서 나만 보는 답의 "저장"(`PATCH` `body`, `is_private: true` 그대로) | A 막는다(#353 전 answers 계약 ⑤a "고쳐 남기기·저장·다시 남기기가 막힌다") / B 받는다 | B (answers 계약 ⑤b에 반영, #353). **12-15 대표가 A로 뒤집음(Q-426a, #426)** | flows 3절 "나만 보는 답의 '저장': 닫힌 시즌에서도 됨"(추천)과 요구사항 `diary.md` "나만 보는 답 '저장' 됨"이 answers 계약 ⑤a와 다르다. 12-14 대표가 B로 정했다. answers 계약 ⑤b(#353)를 고쳐 흐름에 맞췄다 |

## 테스트하지 않는 것

- 응답 크기·속도. 쿼리 수 상한과 `limit`으로 대신한다.
- 화면 동작(분기표, 토스트, 확인 시트). 웹 인수 테스트(`web/tests/`)가 맡는다.
