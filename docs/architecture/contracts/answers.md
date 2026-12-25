# 답 계약 (계정 닉네임, 답 작성·수정·삭제, 시즌 요약, 답 목록)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `account-nickname`, `person-icon`, `icon-change`(#487), `guest-answer`, `reveal-hidden`, `tree-view`, `after-reveal-question`
- 관련 요구사항: `docs/product/requirements/guest-answer.md`, `docs/product/requirements/person-icon-nickname.md`, `docs/product/requirements/diary.md`(#176)
- 관련 이슈: #28, #18, #32(닉네임 규칙을 RFC 8266 방식으로), #76(3덩어리: 공개 후 쓰기, 나만 보기, 연출 본 기록), #176(12-07 #169 결정: 공개 후 보이는 답, 혼자 시즌 나만 보기, 지운 시즌), #280(닫힌 시즌·보관한 질문이 답에 주는 효과), #487(얼굴 바꾸기, 변경권, 잡아 둔 아이콘)
- 기반 계약: `docs/architecture/server-foundation.md` (`User`, `Question`, `Answer`, `AnswerView`), `contracts/auth.md` (Bearer 세션, `create_app`, `clock`), `contracts/seasons.md` (초대 코드, `InviteSeason`, 질문 종류)

## 범위

- 다루는 것: 계정 닉네임 정하기·보기, 얼굴 바꾸기(#487), 초대 코드로 답 작성, 내 답 수정·삭제, 나만 보기·다시 남기기, 시즌 요약, 공개 전 질문·공개 뒤 질문의 답 받는 기간, 시즌당 답 개수 제한, 공개일 연출 본 기록, 마지막 보이는 답 지키기(공개 전후, 12-15 #420)·혼자 시즌의 나만 보기 거절·지운 시즌(#176).
- 다루지 않는 것: 답장, 시즌 주인의 답 관리, IP별 제한, 한마디(`contracts/comments.md`, #481), 공개 시각 얼굴 장식 명단(flows C-63), 같은 질문에 계정의 답 둘(두 답 고르기, flows C-47. 이 계약에서는 질문 하나에 계정의 답 하나 그대로), 새 답 반짝임 시각(flows Q2-6), 시즌 닫기·시즌 지우기·질문 보관·지우기 엔드포인트(seasons 계약 "시즌 관리", #280. 이 계약은 그 상태가 답에 주는 효과만 정한다: 아래 "닫힌 시즌·보관한 질문"), 다이어리(내 답 전부 조회, `contracts/diary.md` #281), 아지트 조회(`contracts/azits.md` #501. 이 계약은 답 목록의 `author_nickname` 거르기만 정한다).

## 실행 환경

- `create_app`, `clock`, 준비 실패 `503`, 처리 중 DB 오류 `503`은 seasons 계약과 같다. 이 계약의 모든 시간 규칙(공개 전·공개, `created_at`)은 `clock()`으로 판단한다. DB의 `now()`를 쓰지 않는다.
- 공개 전 = `clock() < reveal_at`. 공개 = `clock() >= reveal_at`. 공개일과 정확히 같은 시각은 공개다. 고정된 시즌(`roster_fixed_at` 있음)은 `clock()`과 상관없이 공개로 본다(#173, `contracts/reveal-job.md`).

## 용어 (이 계약 안에서)

- **보는 계정**: 요청의 세션 계정.
- **참여자**: 시즌 S의 **보이는 답**(`Answer.user_id`가 그 계정)이 하나 이상 있는 계정. 요청을 처리하기 시작한 시점의 DB 상태로 판단한다. 공개 전·공개 시각·공개 후 모두 같은 정의다. `clock()`과 명단 고정(`roster_fixed_at`)을 보지 않는다(12-15 #420 대표 결정 A. 전의 "공개 전에는 답 행 하나"는 덮였다).
  - **나만 보는 답만 있는 계정**: 시즌 주인이 아니고, 시즌 S에 답이 있지만 보이는 답이 0개인 계정. 참여자가 아니다(공개 전후). 12-15 뒤에는 API로 새로 생기지 않는다: 답 작성은 늘 `is_private = false`이고, 마지막 보이는 답의 나만 보기·지우기는 `409`다(아래 `hide_problem`). 그래서 배포 전 데이터에만 있다. 그 계정이 나만 보는 답 하나를 다시 남기면(`PATCH` `is_private: false`, `200`) 그다음 요청부터 참여자다.
- **보이는 답**: 보이는 질문(seasons 계약 "시즌 관리" 용어, `Question.state = "visible"`)에 달린, 나만 보는 답이 아닌 답(`is_private = false`). 보관한 질문·지운 질문에 달린 답은 보이는 답이 아니다(Q0-169j, #280). 질문 종류(공개 전 질문·공개 뒤 질문)와 상관없이 센다(❓Q0-169i 추천, 12-09 대표 "추천대로"). **마지막 보이는 답**: 그 계정의 그 시즌 보이는 답이 하나뿐일 때 그 답. 공개 전후 같다(12-15 #420).
- **혼자 시즌**: `Season.visibility`가 `"private"`인 시즌(seasons 계약 #172). **링크 시즌**: `"link"`.
- **지운 시즌**: `Season.deleted_at`이 `NULL`이 아닌 시즌(#176, C-169b, seasons 계약 "지운 시즌").
- **나만 보는 답**: `Answer.is_private`가 `true`인 답. 쓴 계정에게만 보인다(시즌 주인에게도 보이지 않는다). **남긴 답**: `is_private`가 `false`인 답(#76 3덩어리, 12-04·12-05 결정).
- **나만 보기**: 내 답의 `is_private`를 `true`로 바꾸기. **다시 남기기**: `false`로 바꾸기. **저장**: 나만 보는 채로 본문만 고치기(12-06 Q3-11).
- **볼 수 있는 답**: 보는 계정에게 그 답의 행(본문 포함)을 내려줄 수 있는 답. 아래 "판정 규칙"의 `can_read_answer`가 정한다.
- **볼 수 있는 계정**: 시즌 S의 참여자이거나 시즌 주인(`Season.owner_user_id`)인 계정. 주인 없는 시즌(`contracts/accounts-delete.md`)에서는 참여자뿐이다.
- **함께한 사람**: 시즌 S의 참여자, 그리고 `nickname`이 `NULL`이 아닌 시즌 주인. 주인 없는 시즌에서는 참여자뿐이다. 요청을 처리하기 시작한 시점의 DB 상태로 판단한다. 보이는 답이 0개인 계정은 (시즌 주인이 아니면) 공개 전후 모두 함께한 사람이 아니다(위 "참여자", 12-15 #420). 시즌 주인은 답이 0개여도 함께한 사람이다.

## 데이터 (server-foundation에 추가)

- `User.nickname: str | None` — 1–20자 CHECK(`char_length`), 처음에는 `NULL`.
- `User.nickname_key: str | None` — UNIQUE. `nickname`과 `nickname_key`는 둘 다 `NULL`이거나 둘 다 `NULL`이 아니다(DB CHECK). `nickname_key_of(nickname)`(아래 "닉네임 규칙"). `nickname`이 `NULL`이면 `NULL`. 두 열은 함께 바뀐다.
- 마이그레이션 `0006`: 이미 있는 행의 `nickname_key`를 새 규칙으로 다시 계산한다. 다시 계산한 키가 겹치거나, 이미 있는 `nickname`이 새 규칙의 정리 결과와 다르거나, 그 값을 `PUT /me/nickname`으로 보냈을 때 `400 invalid_nickname`이 될 값이면(금지 글자, 보이는 글자 없음, 길이, 빈 키) 업그레이드가 실패한다(지금 운영 데이터 없음). 실패하면 0006이 바꾼 것은 하나도 남지 않는다(행의 `nickname`·`nickname_key`는 0005 상태 그대로). 실패 메시지와 로그에는 닉네임·키의 글자가 나오지 않는다(계정 id와 이유만). 0006은 이 계약의 규칙을 리비전 안에 고정해 두고 앱 코드를 import하지 않는다(나중에 규칙이 바뀌어도 0006의 동작은 같다). `downgrade`는 0005 규칙(ASCII `A`–`Z`만 소문자)으로 키를 되돌린다.
- `User`의 사람 아이콘(#76 2a, 12-06 대표): 9개 정수 열 `icon_skin`, `icon_hair_style`, `icon_hair_color`, `icon_headwear`, `icon_headwear_color`, `icon_accessory`, `icon_accessory_color`, `icon_outfit_color`, `icon_scarf_color`(각각 아래 "사람 아이콘"의 범위 CHECK)와 `User.icon_key: str | None`(UNIQUE). 9개 열과 `icon_key`는 모두 `NULL`이거나 모두 `NULL`이 아니다. `nickname`이 `NULL`이면 아이콘도 `NULL`이고, `nickname`이 있으면 아이콘도 있다(DB CHECK). `icon_key`는 늘 `icon_key_of(그 계정의 9개 값)`이고 이것을 DB가 보장한다(생성 열 또는 CHECK. 앱이 따로 계산해 넣지 않는다).
- 마이그레이션 `0009`(리비전 id `"0009"`, `down_revision` `"0008"`, 2a): 이미 `nickname`이 있는 계정마다 아직 아무도 안 쓰는 `icon_key`의 아이콘을 하나씩 넣는다(지금 운영 데이터 없음). `downgrade`는 추가한 열·제약만 지운다.
- ~~(#76 2b, 12-06 대표 승인) `User.nickname_changed_at: datetime | None` — 마지막 **센 바꾸기**(아래 `PUT /me/nickname`)의 시각. 처음 짓기(`POST /me/profile`)는 세지 않으므로 그 뒤에도 `NULL`이다. `nickname`이 `NULL`이면 `nickname_changed_at`도 `NULL`이다(DB CHECK).~~ (#487 12-17: 열을 지운다. 30일 제한이 없어졌다)
- (#487, 12-17 대표 결정) `User.nickname_change_tickets: int` — 이 계정의 닉네임 **변경권** 장수. NOT NULL, ORM 기본값과 DB `server_default` 모두 `1`, CHECK `nickname_change_tickets >= 0`. `PUT /me/nickname`이 실제로 바꿀 때만 1 줄인다. 처음 짓기, 제안 요청, 실패한 요청은 바꾸지 않는다. 이 계약의 어느 엔드포인트도 늘리지 않는다. 얼굴 변경권(`icon_change_tickets`)과 따로 센다.
- (#76 2b) **잡아 둔 이름** 표 `nickname_holds`: `user_id`(FK `users.id` `ON DELETE CASCADE`), `nickname_key`(UNIQUE), `release_at`. 바꾸기로 떠난 이름의 비교 키다. `clock() < release_at`인 행만 잡아 둔 이름이다(`clock() >= release_at`이면 풀린 것으로 본다. 풀린 행을 언제 지울지는 정하지 않는다).
- (#76 2b) 마이그레이션 `0010`(리비전 id `"0010"`, `down_revision` `"0009"`): 이미 있는 행의 `nickname_key`를 새 규칙(U+0020도 뺌)으로 다시 계산하고, 위 열과 표, 닉네임 제안 요청 기록 표를 만든다. 다시 계산한 키가 둘 이상의 계정에서 같으면 업그레이드가 실패한다(12-06 N10, 지금 운영 데이터 없음). 실패하면 0010이 바꾼 것은 하나도 남지 않는다. 실패 메시지와 로그에는 닉네임·키의 글자가 나오지 않는다(계정 id와 이유만). 0010은 규칙을 리비전 안에 고정하고 앱 코드를 import하지 않는다. `downgrade`는 키를 0009 규칙(0006 규칙, 띄어쓰기를 빼지 않음)으로 다시 계산하고 더한 열·표를 지운다.
- (#487, 12-16 대표 결정) `User.icon_change_tickets: int` — 이 계정의 **변경권**(얼굴 바꾸기) 장수. NOT NULL, ORM 기본값과 DB `server_default` 모두 `1`, CHECK `icon_change_tickets >= 0`. `PUT /me/icon`이 실제로 아이콘을 바꿀 때만 1 줄인다. 처음 짓기(`POST /me/profile`), 후보 요청, 실패한 요청은 바꾸지 않는다. 이 계약의 어느 엔드포인트도 늘리지 않는다(이벤트로 늘리는 길은 이 계약 밖, 예정). 닉네임 변경권(`nickname_change_tickets`)과 따로 센다.
- (#487) **잡아 둔 아이콘** 표 `icon_holds`: `icon_key`(빈 문자열이 아닌 문자열, UNIQUE. 기본 키로 둔다. `nickname_holds`와 같다), `user_id`(FK `users.id` `ON DELETE CASCADE`), `release_at`(시간대 있는 시각, NOT NULL). 얼굴 바꾸기로 떠난 아이콘의 비교 키다. 9개 부위 값은 두지 않는다. `clock() < release_at`인 행만 잡아 둔 아이콘이다(`clock() >= release_at`이면 풀린 것으로 본다. 풀린 행을 언제 지울지는 정하지 않는다). 계정을 지우면 그 계정의 행도 함께 지워진다. 그래서 그 비교 키는 바로 다른 계정이 쓸 수 있다(accounts-delete 계약 "삭제한 계정의 아이콘은 바로 다른 계정이 정할 수 있다"와 같은 규칙).
- (#487) 한 비교 키는 지금 아이콘(`users.icon_key`)과 잡아 둔 아이콘(풀리지 않은 `icon_holds` 행)을 통틀어 많아야 한 계정의 것이다. 어떤 요청이 끝난 뒤에도 이 규칙이 지켜진다.
- (#487) 마이그레이션(`"0018"`, #487이 먼저 머지됨. #481 한마디는 이 뒤 `"0019"`·`"0020"`): `users.icon_change_tickets`·`users.nickname_change_tickets`(이미 있는 계정은 모두 `1`. 12-17 대표: 운영 데이터가 없어 이미 바꾼 계정이 없다)와 `icon_holds` 표를 만들고, `users.nickname_changed_at`과 그 CHECK를 지운다. `downgrade`는 더한 열·표를 지우고 `nickname_changed_at`을 `NULL`로 다시 만들고 그 CHECK(`nickname`이 `NULL`이면 `nickname_changed_at`도 `NULL`)도 다시 만든다(값은 되살리지 않는다). 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`(`0014`와 같은 규칙).
- `Question.answer_phase: str` — `"before_reveal"` | `"after_reveal"`. NOT NULL, ORM 기본값과 DB `server_default` 모두 `"before_reveal"`, CHECK 제약.
- `Answer`: `user_id` NOT NULL, `(question_id, user_id)`에 UNIQUE 제약(#70). 한 계정은 질문 하나에 답 하나(나만 보는 답 포함).
- (#176, C-169b) 답이 있는 질문 행은 지울 수 없다: FK `answers.question_id → questions.id`는 `ON DELETE RESTRICT`다(전에는 `CASCADE`). 그래서 답이 있는 질문의 시즌 행도 지울 수 없다(`questions.season_id`의 `CASCADE`가 막힌다). 이 계약과 계정 삭제 계약의 어느 경로도 답 행이 남은 질문·시즌 행을 지우지 않는다(계정 삭제는 내 답을 먼저 지우고, 남의 답이 남은 시즌은 지우지 않는다).
- (#176) 마이그레이션 `0015`(리비전 id `"0015"`, `down_revision` `"0014"`, #173의 `0014_ornament_rosters` 다음. 머지 순서대로 번호를 미뤘다): 위 FK를 `RESTRICT`로 바꾸고 `seasons.deleted_at`(seasons 계약)을 더한다. 기존 행은 `deleted_at = NULL`. `downgrade`는 FK를 `CASCADE`로 되돌리고 `deleted_at`을 지운다. 지운 시즌이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(지운 시즌이 다시 열리지 않게).
- (#76 3덩어리) `Answer.is_private: bool` — NOT NULL, ORM 기본값과 DB `server_default` 모두 `false`. 답 작성은 늘 `false`로 만든다(처음부터 나만 보는 답으로 쓰는 길은 없다, flows ❓Q3-6 추천).
- (#76 3덩어리) `Answer.created_at`은 처음 남긴 시각이다. 본문 고치기, 나만 보기, 다시 남기기, 저장 어느 것도 바꾸지 않는다(flows C-63, Q7-11).
- (#76 3덩어리) **연출 본 기록** 표 `reveal_seen`: `season_id`(FK `seasons.id` `ON DELETE CASCADE`), `user_id`(FK `users.id` `ON DELETE CASCADE`), `seen_at`(시간대 있는 시각, NOT NULL). 기본 키 `(season_id, user_id)`. 행은 `POST /invites/{code}/reveal-seen`만 만들고, 이 계약의 어느 엔드포인트도 고치거나 지우지 않는다(답을 모두 지워도 남는다). 계정·시즌이 지워지면 함께 지워진다.
- (#76 3덩어리) 마이그레이션 `0011`(리비전 id `"0011"`, `down_revision` `"0010"`): `answers.is_private`(기존 답은 `false`)와 `reveal_seen` 표를 만든다. `downgrade`는 더한 열·표만 지운다. 나만 보는 답(`is_private = true`)이 하나라도 있으면 `downgrade`는 실패하고 아무것도 바꾸지 않는다(나만 보는 답이 남에게 보이는 답으로 바뀌지 않게. 실패 메시지와 로그에 본문이 나오지 않는다).
- 마이그레이션 `0005`: 위 열·제약을 추가한다. 기존 질문은 `"before_reveal"`. 기존 답 중 같은 `(question_id, user_id)`가 둘 이상이면 업그레이드가 실패한다(정리하지 않는다, 지금 운영 데이터 없음). `downgrade`는 추가한 것만 지운다.
- 이 계약의 엔드포인트로 만든 답은 `user_id`가 보는 계정, `author_nickname`이 그 계정의 지금 `nickname`이다.
- 같은 계정의 모든 답의 `author_nickname`은 그 계정의 `nickname`과 같게 유지한다(닉네임을 바꾸면 같은 트랜잭션에서 모두 바꾼다). 이 계약 밖에서 넣은 행은 정하지 않는다.
- 동시성: 같은 계정의 답 작성(`POST /invites/{code}/answers`)과 닉네임 바꾸기(`PUT /me/nickname`)가 동시에 일어나도, 모두 끝난 뒤 그 계정의 모든 답의 `author_nickname`은 그 계정의 `nickname`과 같다. 두 요청의 응답은 각자의 규칙대로(`201`/`409`, `200`/`409`)이고 `503`이 아니다.

## 닉네임 규칙 (RFC 8266 Nickname 프로필을 따른다)

- 정리(`PUT /me/nickname`의 입력 → 저장 값), 순서대로:
  1. 유니코드 NFKC로 정규화한다(전각 영문·숫자가 반각이 된다: `Ｇｉｎｉ` → `Gini`).
  2. 일반 범주 `Zs`(공백 문자)인 글자를 모두 U+0020으로 바꾼다.
  3. 앞뒤 U+0020을 지운다.
  4. 연속한 U+0020을 하나로 줄인다(`지  니` → `지 니`).
- 금지 글자(정리한 값에 하나라도 있으면 `400 invalid_nickname`):
  - U+0000과 짝 없는 서로게이트(공통 규칙)
  - 일반 범주 `Cc`(제어 문자: 탭, 줄바꿈 포함), `Cf`(서식 문자: 폭 0 공백 U+200B, 양방향 제어 U+202A–U+202E·U+2066–U+2069 등), `Co`(사용자 정의 영역), `Zl`, `Zp`. 단 U+200D(ZWJ, 이모지 조합에 쓰임)는 허용한다.
  - 한글 채움 문자 U+115F, U+1160, U+3164, U+FFA0(화면에 비어 보인다).
  - Default_Ignorable_Code_Point(RFC 8264 FreeformClass가 금지, 화면에 안 보이는 글자). 이 계약의 고정 목록: U+00AD, U+034F, U+061C, U+115F–U+1160, U+17B4–U+17B5, U+180B–U+180F, U+200B–U+200F, U+202A–U+202E, U+2060–U+206F, U+3164, U+FE00–U+FE0F, U+FEFF, U+FFA0, U+FFF0–U+FFF8, U+1BCA0–U+1BCA3, U+1D173–U+1D17A, U+E0000–U+E0FFF. 단 아래 "키에서 지우는 글자" 3개는 허용한다.
  - Noncharacter: U+FDD0–U+FDEF, 그리고 모든 평면의 마지막 두 글자(U+xxFFFE, U+xxFFFF).
  - 미할당 글자(일반 범주 `Cn`). 기준은 서버가 쓰는 파이썬 `unicodedata`(파이썬 3.12 = Unicode 15.0.0, 레포가 3.12로 고정한다). 유니코드 버전이 오르면 키가 달라질 수 있는 글자를 받지 않기 위해서다.
  - U+2800(점자 빈칸, 화면에 비어 보인다).
- 키에서 지우는 글자: U+200D(ZWJ), U+FE0E, U+FE0F(이모지 모양 선택자. 폰 키보드가 `❤️`처럼 이모지 뒤에 붙여 보낸다). 저장 값에는 남고, 비교 키에서는 지운다.
- 보이는 글자: 정리한 값에 일반 범주가 `L*`, `N*`, `P*`, `S*`인 글자가 하나 이상 있어야 한다. 없으면(예: 결합 부호 U+0301만) `400 invalid_nickname`.
- 길이: 정리한 값이 1–20자(코드 포인트). 빈 값은 `400 invalid_nickname`.
- 비교 키가 빈 문자열이면(예: U+200D만) `400 invalid_nickname`. 보이는 글자가 없는 닉네임을 막는다.
- 비교 키 `nickname_key_of(nickname)`: 정리한 값에 파이썬 `str.lower()`를 적용하고 "키에서 지우는 글자"와 U+0020을 모두 지운 값(#76 2b, 12-06 8차). 다른 계정의 키나 다른 계정이 잡아 둔 키와 같으면 겹침이다. 저장 값과 응답의 띄어쓰기는 쓴 그대로다.
- 결과 예: `Gini` = `gini` = `GINI` = `Ｇｉｎｉ`(겹침). `Ä` = `ä`(겹침). `Gini` + U+200B, `Gi` + U+202E + `ni`, U+3164만 → `400`. `Gini` + U+200D, `Gini` + U+FE0F → 저장은 되지만 키가 `gini`라 `Gini`와 겹친다. `❤️`(U+2764 U+FE0F)는 저장되고 키는 `❤`. `Gini` + U+034F, `Gini` + U+FE00, `Gini` + U+FDD0, `Gini` + U+0378(미할당), U+2800만, U+0301만 → `400`. `지 니`와 `지니`, `포근한 털실`과 `포근한털실`은 같은 닉네임이다(띄어쓰기는 비교에서 뺀다, RFC 8266과 다름. 저장은 각자 쓴 모양). 탭이 든 `지\t니` → `400`.
- 닮은 글자(러시아 문자 `а`와 영문 `a` 등, Unicode UTS #39)는 이 계약에서 같게 보지 않는다(로드맵에 후속).

## 막는 이름 (#76 2b, 12-06 대표 N8)

- 목록은 서버 설정 파일 `server/app/nickname_words.toml` 하나다. 바꾸기는 PR. 문자열 배열 6개: `impersonation_exact`, `impersonation_contains`, `profanity`, `profanity_allow`, `modifiers`(꾸밈말), `nouns`(명사). 각 낱말은 그 낱말의 `nickname_key_of` 값으로 맞춘다.
- 정리한 닉네임의 비교 키를 K라 할 때, 다음 중 하나면 **막는 이름**이다:
  1. K가 `impersonation_exact`의 한 낱말과 같다.
  2. K가 `impersonation_contains`의 한 낱말을 품는다(부분 문자열).
  3. `profanity`의 한 낱말이 K에 나타나는 자리(시작·끝 위치) 중, `profanity_allow`의 어떤 낱말이 K에 나타나는 자리에 완전히 덮이지 않는 것이 하나라도 있다. 예: `시발점` → 막지 않음(`시발`이 `시발점`에 덮임), `시발점시발` → 막음.
- 막는 이름은 `400 invalid_nickname`이다(금지 글자와 같은 오류, 어느 이유인지 구분하지 않는다). `POST /me/profile`, `PUT /me/nickname`, `POST /me/nickname-suggestions`의 입력과 제안에 적용한다. 이미 저장된 닉네임은 그대로 둔다(12-06 N16).
- 목록에 반드시 있는 것: `impersonation_exact`에 `나`, `impersonation_contains`에 `운영자`, `관리자`, `Retrospect`, `탈퇴한 사용자`, `profanity`에 `시발`, `rape`, `profanity_allow`에 `시발점`, `grape`(`rape`가 `grape`의 끝에 맞닿은 쌍, 12-07 대표). 나머지 낱말은 정하지 않는다(content-writer 첫 판, 대표 확인).
- `modifiers`와 `nouns`의 낱말은 그 자체로 닉네임 규칙을 통과하고 막는 이름이 아니다. 모든 `modifiers` + U+0020 + 모든 `nouns` 조합도 막는 이름이 아니고 20자 이하다.
- 응답과 로그에 목록이나 걸린 낱말이 나오지 않는다.
- 파일을 읽지 못하거나, 배열 6개 중 하나라도 없거나 문자열 배열이 아니거나, 위 "반드시 있는 것"이 빠졌으면 `create_app`이 예외로 끝난다(앱이 시작하지 않는다, 12-06 대표).

## 사람 아이콘 (#76 2a, 12-06 대표, 부위 표 `design/current/person-icon-parts.md`)

- `Icon`: 키가 정확히 아래 9개인 JSON 객체. 값은 JSON 정수(`true`/`false`, 소수 표기 `1.0`, 문자열은 안 됨)이고 `0 ≤ 값 < 개수`다. 키가 빠지거나 더 있거나 값이 어긋나면 그 필드의 `400 invalid_icon`.

| 키 | 개수 |
|---|---|
| `skin` | 5 |
| `hair_style` | 4 |
| `hair_color` | 8 |
| `headwear` | 5 (0 = 없음) |
| `headwear_color` | 8 |
| `accessory` | 2 (0 = 없음) |
| `accessory_color` | 8 |
| `outfit_color` | 8 |
| `scarf_color` | 8 |

- 비교 키 `icon_key_of(icon) -> str`: `"{skin}.{hair_style}.{hair_color}.{headwear}.{hc}.{accessory}.{ac}.{outfit_color}"`. `hc`는 `headwear`가 0이면 `-`, 아니면 `headwear_color`. `ac`는 `accessory`가 0이면 `-`, 아니면 `accessory_color`. `scarf_color`는 들지 않는다. 두 아이콘의 비교 키가 같으면 같은 아이콘이다(380,160가지).
- 서비스 전체에서 같은 `icon_key`는 하나의 계정만 가진다(DB UNIQUE). "없음"인 부위의 색 값은 비교 키에 들지 않지만 받은 값 그대로 저장하고 돌려준다.
- 응답의 `Icon`은 저장한 9개 값 그대로다. 응답에 `icon_key`는 나오지 않는다.

## 공통

- 모든 엔드포인트는 로그인이 필요하다. `401`, `WWW-Authenticate: Bearer`, Bearer 헤더 형식, naive `clock`의 `503` 순서는 seasons 계약 "실행 환경"과 같다. 세션 쿠키 인증, CSRF `403`(준비 안 됨 `503` 바로 뒤), CORS, 캐시 금지는 auth 계약 "웹 세션"을 따른다(#80).
- 인증은 경로의 다른 검사(초대 코드 형식, `answer_id` 형식, 존재 여부)보다 먼저다. 순서: 준비 안 됨 `503` → 쿠키 출처의 CSRF `403`(auth 계약 "웹 세션") → 헤더 없음·형식 틀림 `401` → naive `clock` `503` → 세션 조회(DB) 실패는 `503`, 모르는·만료된 토큰은 `401` → 그 뒤 엔드포인트별 검사. 따라서 형식이 맞는 토큰이 있으면 형식이 틀린 초대 코드나 UUID가 아닌 `answer_id`도 naive `clock`이면 `503`, 세션 조회 중 DB 오류면 `503`이다. "DB를 거치지 않고 `404`"는 초대 코드로 시즌을 찾는 SELECT를 하지 않는다는 뜻이다.
- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_nickname`, `nickname_taken`, `nickname_change_unavailable`, `nickname_required`, `invalid_icon`, `icon_taken`, `icon_change_unavailable`, `profile_exists`, `profile_required`, `too_many_requests`, `invalid_question`, `invalid_answer_body`, `question_not_open`, `not_participant`, `not_revealed`, `already_answered`, `season_full`, `last_visible_answer`, `solo_season`, `season_deleted`, `season_past`, `season_closed`, `question_archived`, `question_deleted`, `unauthorized`, `forbidden`, `not_found`, `unavailable`. (#76 3덩어리에서 `question_closed`, `answer_locked`는 없어졌다. 이 계약의 어느 응답에도 나오지 않는다.)
- 글자 수는 유니코드 코드 포인트 수(파이썬 `len`). "앞뒤 공백 제거"는 파이썬 `str.strip()`(인자 없음).
- 금지 글자: U+0000과 짝 없는 서로게이트(U+D800–U+DFFF). 닉네임과 답 본문에 들어 있으면 그 필드의 `400`이다.
- 시각 필드는 seasons 계약과 같은 ISO 8601 + UTC 오프셋 문자열.
- UUID 경로·필드는 파이썬 `uuid.UUID(value)`가 받는 형식이면 그 UUID로 본다.

### 답 (`AnswerItem`)

`author_icon`은 쓴 계정의 지금 아이콘이다(#76 2a). 답이 있는 계정은 닉네임과 아이콘이 있다. `is_private`는 그 답의 `Answer.is_private`다(#76 3덩어리). 남의 나만 보는 답은 응답에 나오지 않으므로 `is_mine`이 `false`인 항목은 늘 `is_private: false`다.

키는 정확히 이것뿐이다. 계정 id, 번호는 없다:

```
{
  "id": str (UUID),
  "question_id": str (UUID),
  "author_nickname": str,
  "author_icon": Icon,
  "created_at": str,
  "body": str | null,
  "is_mine": bool,
  "is_private": bool
}
```

## 판정 규칙 (`app.features.answers.rules`, #76 3덩어리, #176)

"이 사람이 지금 이 답을 볼 수 있나, 이 질문에 쓸 수 있나"는 아래 순수 함수만 정한다(ADR 0008 12-07 보충, `backend.md` 0절). 인자는 키워드 인자이고 이미 읽은 값과 `now`뿐이다. DB·세션·시계·HTTP 객체를 쓰지 않고, 예외를 올리지 않는다(시간대 없는 시각은 부르는 쪽이 먼저 `503`으로 거른다). 엔드포인트는 데이터를 읽어 이 함수에 묻고, 같은 판정을 따로 다시 쓰지 않는다. 함수마다 DB 없는 테스트로 아래 표를 확인한다.

- `is_revealed(*, reveal_at: datetime, now: datetime) -> bool`: `now >= reveal_at`. seasons 계약의 `is_revealed`(#172, `app.features.seasons`가 내보냄)와 같은 판정이고 그것을 부른다(공개 판단의 정의는 하나).
- (#176, 12-15 #420) `is_participant(*, has_visible_answer: bool) -> bool`: 참여자인가(위 "용어"). `has_visible_answer`를 그대로 돌려준다. `has_visible_answer`는 그 시즌에 그 계정의 보이는 답이 하나라도 있나다. 공개 여부를 받지 않는다(12-15 #420에서 `has_answer`·`revealed` 인자가 빠졌다).
- `can_view_season(*, is_owner: bool, is_participant: bool) -> bool`: 볼 수 있는 계정인가. `is_owner or is_participant`. (주인 없는 시즌은 `is_owner`가 늘 `false`.)
- `can_read_answer(*, is_mine: bool, is_private: bool, can_view: bool, revealed: bool) -> bool`: 답 하나를 보는 계정에게 내려줄 수 있나(행 전체: `id`, 닉네임, `created_at`, 본문). `is_mine`이면 `true`. 아니면 `can_view and revealed and not is_private`. 공개 전에는 남의 답을 내려주지 않는다는 판정은 이 함수 한 곳에서만 한다.
- `answer_list_scope(*, can_view: bool, revealed: bool) -> Literal["mine", "mine_and_shared"]`: 답 목록이 어떤 답을 주나. 공개면서 `can_view`면 `"mine_and_shared"`(보는 계정의 답 모두 + 남의 남긴 답), 그 밖은 `"mine"`(보는 계정의 답만, 나만 보는 답 포함). 어느 답이든 이 범위에 드는 것과 `can_read_answer`가 `true`인 것은 같다(같은 `can_view`·`revealed`에서). (#176에서 `"none"`이 없어졌다: 나만 보는 답만 있는 계정은 공개 전후 볼 수 있는 계정이 아니지만 내 답은 받는다(12-15 #420). 답이 없는 계정에게 `"mine"`은 빈 목록이다.)
- `write_problem(*, answer_phase: str, revealed: bool, can_view: bool) -> str | None`: 답 작성(`POST /invites/{code}/answers` 7·8단계)의 거절 코드. 공개 뒤 질문이고 공개 전이면 `"question_not_open"`, 공개 뒤 질문이고 `can_view`가 `false`면 `"not_participant"`(앞 것이 먼저), 그 밖은 `None`. 공개 전 질문은 언제나 `None`(공개 후에도 받는다).
- `reveal_seen_problem(*, revealed: bool, can_view: bool) -> str | None`: 연출 본 기록의 거절 코드. 공개 전이면 `"not_revealed"`, `can_view`가 `false`면 `"not_participant"`(앞 것이 먼저), 그 밖은 `None`.
- (#176) `private_change_problem(*, is_solo_season: bool, current_is_private: bool, requested_is_private: bool) -> str | None`: 나만 보기·다시 남기기(`PATCH`의 `is_private`)의 혼자 시즌 거절 코드. 혼자 시즌이고 `requested_is_private != current_is_private`이면 `"solo_season"`, 그 밖은 `None`(12-07 #169 "혼자 시즌에는 나만 보기가 없다", ❓Q0-169g 추천: 상태를 바꾸는 요청만 거절하고 이미 나만 보는 답은 그대로 둔다).
- (#176, 12-15 #420) `hide_problem(*, is_solo_season: bool, is_deleted_season: bool, answer_is_visible: bool, other_visible_count: int) -> str | None`: 답 하나를 보이지 않게 만드는 요청(`PATCH`로 보이는 답을 나만 보기로, `DELETE`)의 거절 코드. 넷이 모두 맞으면 `"last_visible_answer"`: 혼자 시즌이 아니고(12-10 대표 결정 9), 지운 시즌이 아니고(C-176a), 그 답이 보이는 답이고, 그 계정의 그 시즌 다른 보이는 답이 0개(`other_visible_count == 0`). 그 밖은 `None`. 공개 여부(`reveal_at`, `clock()`)와 명단 고정(`roster_fixed_at`)은 보지 않는다(12-15 #420 Q0-420a B: 공개 전에도 거절한다). 인자 이름·순서는 구현이 고른다. 공개 여부를 인자로 받지 않는 것과 위 네 조건이 계약이다. 시즌 주인인지는 묻지 않는다: 링크 시즌에서는 시즌 주인도 이 규칙에 든다(12-10 대표 결정 9, ❓Q0-169k 12-09 추천을 덮음). `is_solo_season`은 요청 때 시즌의 `visibility`가 `"private"`인가다(`private_change_problem`과 같은 값. `"link"`·`"public"`은 `false`).
  - (12-15 #420) 결과는 공개 전(`reveal_at - 1µs`), 공개 시각, 공개 후, 명단 고정 전후 모두 같다. 12-10 대표 결정의 "공개 시각 전이면 마지막 보이는 답도 지우거나 나만 보기로 바꿀 수 있다"는 덮였다. 그래서 고정된 시즌 × 공개 시각 전 × 마지막 보이는 답의 나만 보기·`DELETE`는 `409 last_visible_answer`다.

표 (`can_read_answer`, 남의 답. 내 답은 늘 `true`):

| 보는 사람 | 공개 전 (`now = reveal_at - 1µs`) | 공개 시각 (`now = reveal_at`) | 공개 후 |
|---|---|---|---|
| 시즌 주인(답 없어도) × 남긴 답 | 안 됨 | 됨 | 됨 |
| 참여자(보이는 답이 하나 이상) × 남긴 답 | 안 됨 | 됨 | 됨 |
| 나만 보는 답만 있는 계정(참여자 아님, 12-15 #420) × 남긴 답 | 안 됨 | 안 됨 | 안 됨(하나를 다시 남기면 그다음 요청부터 됨) |
| 함께하지 않은 사람(로그인함) × 남긴 답 | 안 됨 | 안 됨 | 안 됨 |
| 로그인 안 함 | 이 계약의 엔드포인트는 모두 `401` | 같음 | 같음 |
| 누구든 × 남의 나만 보는 답 | 안 됨 | 안 됨 | 안 됨 |

표 (`write_problem`):

| 질문 × 보는 사람 | 공개 전 | 공개 시각·공개 후 |
|---|---|---|
| 공개 전 질문 × 누구든(로그인·닉네임 있음) | `None` | `None` |
| 공개 뒤 질문 × 볼 수 있는 계정 | `"question_not_open"` | `None` |
| 공개 뒤 질문 × 함께하지 않은 사람 | `"question_not_open"` | `"not_participant"` |

표 (`hide_problem`, 지운 시즌 아님·보이는 답. 공개 전(`reveal_at - 1µs`)·공개 시각·공개 후 같다. 12-10 대표 결정 9, 12-15 #420):

| 시즌 × 쓴 계정 | 다른 보이는 답 0개 | 1개 이상 |
|---|---|---|
| 링크 시즌 × 시즌 주인 | `"last_visible_answer"` | `None` |
| 링크 시즌 × 시즌 주인이 아닌 계정 | `"last_visible_answer"` | `None` |
| 주인 없는 시즌 × 누구든 | `"last_visible_answer"` | `None` |
| 혼자 시즌 × 누구든(시즌 주인 포함) | `None` | `None` |

지운 시즌, 그 답이 보이는 답이 아니면(나만 보는 답, 보관한 질문·지운 질문의 답) 누구든 `None`. 공개 전이라는 것만으로는 `None`이 되지 않는다(12-15 #420).

## 인터페이스

### `GET /me/nickname`

- 성공: `200 {"nickname": str | null}` — 보는 계정의 지금 닉네임. 정한 적 없으면 `null`.

### `GET /me/profile` (#76 2a)

- 성공: `200 {"nickname": str | null, "icon": Icon | null, "nickname_changeable": bool, "icon_changeable": bool}` — 보는 계정의 지금 값. `nickname`·`icon`은 둘 다 있거나 둘 다 `null`이다.
- (#487, 12-17) `nickname_changeable`: 닉네임이 있고 `nickname_change_tickets >= 1`이면 `true`. 닉네임이 없거나 변경권이 0장이면 `false`. 전의 `nickname_changeable_at`(30일 시각)은 응답에서 없어졌다.
- (#487) `icon_changeable`: 닉네임이 있고 `icon_change_tickets >= 1`이면 `true`. 닉네임이 없거나 변경권이 0장이면 `false`. 변경권 장수는 응답에 나오지 않는다.

### `POST /me/icon-candidates` (#76 2a)

- 요청 본문은 보지 않는다.
- 성공: `200 {"candidates": [Icon, ...]}` — 정확히 8개(안 쓰인 비교 키가 8개보다 적으면 남은 것 모두, 0개면 빈 배열). 닉네임을 이미 지은 계정도 부를 수 있다. 8개의 `icon_key`는 서로 다르고, 응답을 만들 때 어떤 계정의 `icon_key`와도 같지 않고, 어떤 계정(보는 계정 포함)의 잡아 둔 아이콘과도 같지 않다(#487). 서버는 후보를 잡아 두지 않는다(같은 후보가 다른 계정에게도 갈 수 있다). 후보는 안 쓰인 비교 키 중에서 무작위로 고른다(분포는 테스트하지 않는다). `headwear`·`accessory`가 0인 후보의 색 값도 범위 안이다.
- 요청 제한: 이 계정의 수락된 요청이 `(now - 60초, now]`에 이미 10번이면, 또는 `(now - 3600초, now]`에 이미 100번이면 `429 {"error": "too_many_requests"}` + `Retry-After`(auth 계약의 `Retry-After` 규칙과 같다: 가장 늦게 풀리는 제한까지 남은 초를 올림, 1 이상). "수락된 요청"은 `200`으로 끝난 요청이다. 거절된 요청(`429`, `401`, `503`)은 세지 않는다. 계정 단위이고 다른 계정에 영향이 없다. 시각은 `clock()`.
- 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 아이콘 값·`icon_key`·닉네임, 다른 계정의 `icon_holds` 행 값이 없다(안 쓰였는지는 후보의 비교 키를 조건으로 넣어 확인한다).
- 동시성: 같은 계정이 동시에 많이 요청해도 제한을 넘는 수락은 없다. 응답은 `200` 또는 `429`뿐이다.

### `POST /me/profile` (#76 2a, 처음 짓기)

- 요청: `{"nickname": str, "icon": Icon}`. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다: ① `400 invalid_body` ② `nickname`(`PUT /me/nickname`과 같은 규칙, 막는 이름 포함) `400 invalid_nickname` ③ `icon` `400 invalid_icon` ④ 이미 닉네임이 있는 계정이면: 저장된 `nickname_key`와 요청 닉네임의 키가 같고 저장된 아이콘 9개 값이 요청과 모두 같으면 `200 {"nickname", "icon"}`(저장된 값, 바뀌는 것 없음), 아니면 `409 profile_exists` ⑤ 다른 계정의 `nickname_key`이거나 다른 계정이 잡아 둔 이름(#76 2b)이면 `409 nickname_taken` ⑥ 다른 계정의 `icon_key`와 같거나 다른 계정이 잡아 둔 아이콘이면(#487) `409 icon_taken`.
- 성공: `201 {"nickname": str, "icon": Icon}`. `nickname`·`nickname_key`·아이콘 9개 값·`icon_key`를 한 트랜잭션으로 저장한다. 실패한 요청은 아무것도 바꾸지 않는다.
- 서버가 준 후보인지는 따지지 않는다(범위 안이고 아무도 안 쓰면 받는다, 12-06 N3).
- 동시성: 서로 다른 계정이 같은 `icon_key`(또는 같은 `nickname_key`)로 동시에 요청하면 정확히 하나만 `201`이고 나머지는 `409 icon_taken`(또는 `409 nickname_taken`)이다. 같은 계정이 동시에 여러 번 요청하면 저장은 한 번이고, 먼저 저장한 요청이 `201`, 나머지는 ④의 규칙대로 `200` 또는 `409 profile_exists`다. 어느 경우도 `503`이 아니다.

### `PUT /me/icon` (#487, 얼굴 바꾸기)

- 요청: `{"icon": Icon}`. 다른 키는 무시한다. 닉네임은 바꾸지 않는다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다. 걸린 요청은 아무것도 바꾸지 않는다:
  1. 보는 계정의 `nickname`이 `NULL`이면 본문 검사보다 먼저 `409 profile_required`(`PUT /me/nickname`과 같다).
  2. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`.
  3. `icon`이 "사람 아이콘"의 `Icon`이 아니면 `400 invalid_icon`.
  4. `icon_key_of(icon)`이 보는 계정의 지금 `icon_key`와 같으면 `200`. 저장된 9개 값을 돌려주고 아무것도 바꾸지 않는다(변경권 그대로, 잡아 두는 것 없음). `scarf_color`처럼 비교 키에 들지 않는 값만 달라도 저장하지 않는다. 이 단계는 변경권 검사보다 먼저다. 그래서 응답을 못 받고 다시 보낸 요청은 변경권이 0장이어도 `200`이다.
  5. `icon_change_tickets`가 0이면 `409 icon_change_unavailable`.
  6. 다른 계정의 `icon_key`이거나 다른 계정이 잡아 둔 아이콘이면 `409 icon_taken`. 보는 계정 자신이 잡아 둔 아이콘은 여기서 걸리지 않는다.
- 성공(4 말고): `200`. 한 트랜잭션으로 다음을 모두 한다:
  - 9개 아이콘 열을 요청 값으로 바꾼다(`icon_key`는 DB가 다시 계산한다).
  - `icon_change_tickets`를 1 줄인다.
  - 떠나는 비교 키(바꾸기 전 `icon_key`)를 보는 계정의 잡아 둔 아이콘으로 둔다. `release_at = clock() + 30일`(정확히 30 × 86400초). 이미 보는 계정이 잡아 둔 키면 `release_at`만 새로 한다.
  - 새 비교 키가 보는 계정 자신이 잡아 둔 아이콘이었으면 그 행을 지운다.
  - 답 행은 바꾸지 않는다. `author_icon`은 쓴 계정의 지금 아이콘이므로 다음 요청부터 모든 답·함께한 사람·시즌 요약에 새 아이콘이 나온다(지난 시즌 포함).
- 응답 본문(4·성공 모두): `{"icon": Icon, "icon_changeable": bool}`. `icon`은 요청 뒤 저장된 9개 값, `icon_changeable`은 요청 뒤 상태로 `GET /me/profile`과 같은 규칙이다.
- 서버가 준 후보인지는 따지지 않는다(`POST /me/profile`과 같다, 12-06 N3).
- 요청 제한은 없다(변경권이 한도다). 후보 요청(`POST /me/icon-candidates`)의 요청 제한과 기록에 들지 않는다.
- 경계: 계정 A가 아이콘 K를 떠난 시각이 `t`이면, 다른 계정 B의 `PUT /me/icon`·`POST /me/profile`이 K로 `t + 30일 - 1마이크로초`에 `409 icon_taken`, `t + 30일`에 성공(`200`·`201`). `POST /me/icon-candidates`는 `t + 30일 - 1마이크로초`까지 K를 후보로 주지 않는다.
- 예: A의 아이콘이 K1, 변경권 1장이다. `PUT /me/icon` K2 → `200 {"icon": K2, "icon_changeable": false}`, K1은 A가 잡아 둔 아이콘. 다시 K2 → `200`(바뀌는 것 없음). K3 → `409 icon_change_unavailable`. B가 K1으로 `POST /me/profile` → `409 icon_taken`.
- 숨김: 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 아이콘 값·닉네임·`icon_key`, 다른 계정의 `icon_holds` 행 값이 없다(쓰이는지는 요청의 비교 키를 조건으로 넣은 `EXISTS`의 참·거짓으로만 확인한다). 응답은 겹친 상대가 지금 쓰는 계정인지 잡아 둔 계정인지 알리지 않는다(둘 다 `icon_taken`).
- 동시성: 같은 계정이 서로 다른 아이콘으로 동시에 여러 번 요청하면 응답은 `200` 또는 `409`뿐이다(`503`이 아니다). 변경권 1장으로 실제로 바뀌는 `200`은 많아야 하나다. 끝난 뒤 `icon_change_tickets`는 0 이상이고, 처음 장수에서 실제로 바뀐 `200`의 수를 뺀 값이다. 끝난 뒤 그 계정의 아이콘은 실제로 바뀐 `200`의 값이거나(바뀐 것이 없으면) 처음 값이다.
- 동시성: 응답을 못 받고 같은 아이콘을 다시 보낸 요청이 첫 요청과 겹쳐도 응답은 `200` 또는 `409 icon_change_unavailable`이다(`503`이 아니다). 변경권은 한 번만 줄어든다.
- 동시성: 서로 다른 계정이 같은 비교 키로 동시에 `PUT /me/icon` 또는 `POST /me/profile`을 보내면 많아야 하나만 성공하고 나머지는 `409 icon_taken`이다(`503`이 아니다). 한 계정이 K를 떠나는 `PUT /me/icon`과 다른 계정의 K로 저장하는 요청이 동시에 와도 그 다른 계정은 `409 icon_taken`이다(K는 지금 아이콘이거나 잡아 둔 아이콘이다).

### `PUT /me/nickname`

- (#76 2a) 닉네임 바꾸기 전용이다. 보는 계정의 `nickname`이 `NULL`이면 본문 검사보다 먼저 `409 profile_required`이고 바뀌는 것은 없다(처음 짓기는 `POST /me/profile`). 아이콘은 바꾸지 않는다.

- 요청: `{"nickname": str}`. 다른 키는 무시한다.
- 검사 순서(#487, 12-17 대표 결정. 전의 #76 2b 순서 — 모양만 바꾸기는 세지 않음, 되돌리기, 30일 제한 — 를 덮는다). 앞 단계에서 걸리면 뒤는 보지 않는다. 걸린 요청은 아무것도 바꾸지 않는다:
  1. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`.
  2. `nickname`: 문자열이어야 한다. "닉네임 규칙"으로 정리한 값이 1–20자이고 금지 글자가 없고 막는 이름이 아니어야 한다. 아니면 `400 invalid_nickname`. 저장·응답은 정리한 값.
  3. 정리한 값이 보는 계정의 지금 `nickname`과 글자까지 같으면 `200`. 바뀌는 것이 없다(변경권 그대로, 잡아 두는 것 없음). 이 단계는 변경권 검사보다 먼저다. 그래서 응답을 못 받고 다시 보낸 요청은 변경권이 0장이어도 `200`이다.
  4. `nickname_change_tickets`가 0이면 `409 nickname_change_unavailable`.
  5. 다른 계정의 `nickname_key`와 같거나 다른 계정이 잡아 둔 이름이면 `409 nickname_taken`. 보는 계정 자신이 잡아 둔 이름은 여기서 걸리지 않는다.
- 성공(3 말고): `200`. 한 트랜잭션으로 다음을 모두 한다:
  - `User.nickname`, `User.nickname_key`, 그 계정의 모든 답의 `author_nickname`을 바꾼다.
  - `nickname_change_tickets`를 1 줄인다. 비교 키가 같은 바꾸기(대소문자·띄어쓰기만, 예: `gini` → `Gini`, `지니` → `지 니`)도 1장을 쓴다(12-16 확정).
  - 비교 키가 바뀌면 떠나는 비교 키를 보는 계정의 잡아 둔 이름으로 둔다. `release_at = clock() + 30일`(정확히 30 × 86400초). 이미 보는 계정이 잡아 둔 키면 `release_at`만 새로 한다. 비교 키가 같으면 아무것도 잡아 두지 않는다.
  - 새 비교 키가 보는 계정 자신이 잡아 둔 이름이었으면 그 행을 지운다(되돌리기가 아니라 보통 바꾸기다. 변경권을 쓴다).
- 응답 본문(3·성공 모두): `{"nickname": str, "nickname_changeable": bool}`. `nickname`은 요청 뒤 저장된 값, `nickname_changeable`은 요청 뒤 상태로 `GET /me/profile`과 같은 규칙이다.
- 처음 짓기(`POST /me/profile`)는 변경권을 쓰지 않는다. 그래서 지은 바로 뒤에도 바꾸기를 한 번 할 수 있다(12-06 대표, 12-16 확정).
- 경계: 잡아 둔 이름은 `release_at - 1마이크로초`에 다른 계정이 쓰면 `409 nickname_taken`, `release_at`에 성공.
- 예: A가 `지니`, 변경권 1장이다. `보리`로 바꾼다 → `200 {"nickname": "보리", "nickname_changeable": false}`, `지니`는 A가 잡아 둔 이름. 다시 `보리` → `200`(바뀌는 것 없음). `지니` → `409 nickname_change_unavailable`(되돌리기 없음). B가 `지니`로 `POST /me/profile` → `409 nickname_taken`.
- 동시성: 서로 다른 계정이 같은 키의 닉네임(누구의 지금 키·잡아 둔 키든)을 동시에 요청하면 많아야 하나만 `200`(또는 `POST /me/profile`의 `201`)이고 나머지는 `409 nickname_taken`이다(`503`이 아니다). 모두 끝난 뒤 한 비교 키는 지금 키와 잡아 둔 키를 통틀어 많아야 한 계정의 것이다.
- 동시성: 같은 계정이 서로 다른 닉네임으로 동시에 여러 번 요청하면 응답은 `200` 또는 `409`뿐이다(`503`이 아니다). 변경권 1장으로 실제로 바뀌는 `200`은 많아야 하나다. 끝난 뒤 `nickname_change_tickets`는 처음 장수에서 실제로 바뀐 `200`의 수를 뺀 값이다. 끝난 뒤 그 계정의 `nickname`은 실제로 바뀐 `200`의 값이거나(바뀐 것이 없으면) 처음 값이고, 그 계정의 모든 답의 `author_nickname`이 그 값과 같다.
- 동시성: 응답을 못 받고 같은 닉네임을 다시 보낸 요청이 첫 요청과 겹쳐도 응답은 `200` 또는 `409 nickname_change_unavailable`이다(`503`이 아니다). 변경권은 한 번만 줄어든다.

### `POST /me/nickname-suggestions` (#76 2b, 12-06 대표 N9)

닉네임이 겹친 뒤 화면이 따로 부르는 제안 요청이다. 닉네임이 URL에 남지 않게 본문으로 받는다.

- 요청: `{"nickname": str}`. 다른 키는 무시한다. 보는 계정의 닉네임이 있어도 없어도 부를 수 있다.
- 검사 순서: ① `400 invalid_body` ② `nickname`(`PUT /me/nickname` 2단계와 같은 규칙, 막는 이름 포함) `400 invalid_nickname` ③ 요청 제한 `429` ④ 성공.
- 성공: `200 {"suggestions": [str, ...]}` — 0–3개. 서버가 찾을 수 있으면 3개다(분포·찾는 횟수는 테스트하지 않는다). 각 제안은 정확히 다음 모양 중 하나다. B = 요청 닉네임의 정리 값에서 U+0020을 모두 뺀 값, M ∈ `modifiers`, N ∈ `nouns`(둘 다 무작위, 12-06 10차):
  - `M + " " + B` — 이 모양이 아래 조건을 만족하지 못할 때만 다음 모양을 쓴다.
  - `M + " " + N`
  - 응답 순서: `M + " " + B` 모양을 먼저 채우고, 3개가 안 되면 `M + " " + N` 모양으로 채운다. `M + " " + N` 모양 뒤에 `M + " " + B` 모양이 오지 않는다.
- 각 제안은: 정리해도 바뀌지 않는 값이다. 닉네임 규칙과 막는 이름을 통과한다(1–20자). 숫자 꼬리표가 없다(위 두 모양뿐). 제안끼리 비교 키가 다르고, 요청 닉네임의 비교 키와 다르다. 응답을 만들 때 다른 계정의 `nickname_key`도, 다른 계정이 잡아 둔 키도 아니다(보는 계정이 바로 `POST /me/profile`·`PUT /me/nickname`으로 보내면 `409 nickname_taken`이 되지 않는 이름). 서버는 제안을 잡아 두지 않는다.
- 요청 제한: `POST /me/icon-candidates`와 같은 규칙과 숫자(이 계정의 수락된 요청이 `(now - 60초, now]`에 10번 또는 `(now - 3600초, now]`에 100번이면 `429 too_many_requests` + `Retry-After`). 아이콘 후보 요청과 **따로 센다**. 수락(`200`)만 센다. 기록 표는 계정 FK `ON DELETE CASCADE`이고, 요청을 수락할 때 그 계정의 1시간 지난 행을 지운다.
- 응답과 이 요청의 SELECT 결과 행 어디에도 다른 계정의 `nickname`이 없고, `nickname_key`는 이 요청이 만든 후보의 키와 같은 값만 나올 수 있다(쓰이는지는 후보의 키를 조건으로 넣어 확인한다).
- 동시성: 같은 계정이 동시에 많이 요청해도 제한을 넘는 수락은 없다. 응답은 `200` 또는 `429`뿐이다.

### `GET /invites/{code}/summary`

(#69에서 `/tree`에서 이름을 바꿨다. `GET /invites/{code}/tree`는 없다: 404.)

시즌 화면(트리 등 오브제) 그림에 필요한 요약만 준다. 답 본문과 답 목록은 없다(#44, 답은 `GET /invites/{code}/answers`).

- `code` 정규화, 형식이 틀린 코드(DB를 거치지 않고 `404`), 없는 코드, `private` 시즌 → `404 {"error": "not_found"}`는 seasons 계약 `GET /invites/{code}`와 같다. 인증(401)은 `404`보다 먼저다. 단 `private` 시즌(혼자 시즌)의 주인에게는 `404`가 아니다(#172, seasons 계약 "혼자 시즌의 초대 코드 경로"). 지운 시즌은 누구에게나(시즌 주인 포함) `404`다(#176, seasons 계약 "지운 시즌"). `GET /invites/{code}/answers`, `POST /invites/{code}/answers`, `POST /invites/{code}/reveal-seen`도 같다.
- 성공: `200`

```
{
  "season": InviteSeason,           // seasons 계약과 같은 값
  "viewer": {"is_owner": bool, "is_participant": bool, "reveal_seen": bool},
  "summary": SeasonSummary | null
}
```

- (#76 3덩어리) `viewer.reveal_seen`: 이 시즌과 보는 계정의 `reveal_seen` 행이 있으면 `true`. 지금 볼 수 있는 계정인지와 상관없이 행만 본다(답을 모두 지운 뒤에도 `true`). `viewer`의 키는 정확히 이 셋이다. (#737) 키 `can_contribute`, `contribute_closes_at`을 더한다: 아래 "질문 보태기 (#737)".

- `summary`는 볼 수 있는 계정이 아니면 `null`이다(공개 전후 모두). 그런 계정은 `season.people_count`(함께한 사람 수)만 받는다(눈길 위 실루엣, 12-05 대표 결정 Q0-7).
- `SeasonSummary` — 키는 정확히 이것뿐이다:

```
{
  "questions": [{"question_id": str (UUID), "has_mine": bool}, ...],
  "participants": [{"nickname": str, "icon": Icon, "is_me": bool}, ...]
}
```

  - `questions`: 그 시즌의 모든 질문, `position` 오름차순(`InviteSeason.questions`와 같은 순서). `has_mine`은 보는 계정의 답이 그 질문에 있으면 `true`(나만 보는 답도 든다). 질문별 답 수는 공개 전후 모두 주지 않는다(12-04 대표 결정 Q2-5). (#737) 항목에 키 셋을 더한다: 아래 "질문 보태기 (#737)".
  - `participants`: 그 시즌의 함께한 사람 모두(보는 계정 포함). 답이 없는 시즌 주인도 `nickname`이 있으면 든다. 보이는 답이 없는 계정(시즌 주인 말고)은 공개 전후 모두 들지 않는다(12-15 #420)(누가 나만 보는 답을 가졌는지는 어디에도 나오지 않는다). 순서는 `nickname_key`의 코드 포인트 오름차순(파이썬 문자열 비교. 한글 음절끼리는 가나다순과 같다). `nickname_key`는 계정마다 다르므로 순서는 하나로 정해진다. `nickname`·`icon`은 그 계정의 지금 값. `is_me`는 보는 계정이면 `true`.
  - 시즌당 답이 최대 1000개라 `participants`는 최대 1001개다(참여자 1000 + 시즌 주인). 페이지를 나누지 않는다.
  - `len(participants)`는 `season.people_count`와 같다.
- 새지 않는 것(판정 기준): 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 답 본문과 본문에서 파생된 값(길이, 해시, 일부분)이 없다. 보는 계정의 답 본문도 마찬가지다.
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않고(시즌 주인의 닉네임 `season.owner_nickname`만 예외, seasons 계약 `InviteSeason`, #99), 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 다른 계정의 `nickname`(시즌 주인의 `nickname`은 예외, 주인 `nickname_key`가 주인 `nickname`과 글자가 같을 때의 판정은 seasons 계약 `GET /invites/{code}`와 같다)·`nickname_key`·`icon_key`가 없고, 한 행에 다른 계정의 아이콘 9개 값이 모두 함께 나오지 않는다(아이콘 값은 작은 정수라 하나만으로는 판정하지 않는다).
- 쿼리 수: 8개 이하("쿼리 수", #76 3덩어리에서 7 → 8). 답·참여자·질문 수와 상관없다. 시즌의 `reveal_at`은 한 번만 읽는다(이 요청의 SELECT를 다시 실행했을 때 결과 행에 그 값이 나오는 문장이 하나).

### `GET /invites/{code}/answers`

시즌의 답을 페이지로 나눠 준다(#44). 예전 트리 조회(`/tree`)의 `answers` 규칙을 그대로 옮겼다.

- 인증(401), `code`(404)는 시즌 요약과 같다.
- 요청 쿼리: `question_id`(선택, 이 시즌의 질문 하나만), `author_nickname`(선택, #501, 한 사람의 답만), `limit`(선택, 기본 `50`, `1`–`100`), `cursor`(선택).
- 검사 순서: `401` → `404` → `limit` `400 invalid_limit` → `cursor` `400 invalid_cursor` → `question_id`가 UUID가 아니거나(빈 값 포함), 같은 이름이 여러 번이거나, 이 시즌의 질문이 아니면 `400 invalid_question` → (#501) `author_nickname`이 여러 번 오거나 조회 키(`app.core.nickname.nickname_lookup_key`, `contracts/azits.md` "공개 이름")가 `None`이면(빈 값 포함) `400 invalid_nickname`. 이 검사들은 볼 수 있는 계정인지와 상관없이 먼저 한다.
- 성공: `200 {"answers": [AnswerItem, ...], "next_cursor": str | null}`
  - 주는 답은 `answer_list_scope`(위 "판정 규칙")가 정한 범위의 답이다(`question_id`가 있으면 그 질문의 답만). `created_at` 오름차순, 같으면 `id` 문자열 오름차순. 한 번에 최대 `limit`개. `next_cursor`도 그 범위의 답만으로 정한다(남은 것이 범위 밖의 답뿐이면 `null`).
  - 볼 수 있는 계정이 아니면 보는 계정의 답만 준다(`"mine"`, #176). 답이 없는 계정에게는 `{"answers": [], "next_cursor": null}`이다(공개 전후 모두). 나만 보는 답만 있는 계정은 공개 전후 자기 답(나만 보는 답)만 받는다(Q0-169f "내 답은 그대로", 12-15 #420).
  - 공개 전: 보는 계정의 답만 준다(나만 보는 답 포함). 다른 계정의 답 행(`id`, `question_id`, `author_nickname`, `created_at`)은 주지 않는다. 보는 계정이 시즌 주인이어도 같다(12-04 대표 결정 Q2-5).
  - 공개(#76 3덩어리): 보는 계정의 답 모두(나만 보는 답 포함)와 다른 계정의 남긴 답. 다른 계정의 나만 보는 답은 행째 주지 않는다(보는 계정이 시즌 주인이어도). 주는 답은 모두 `body`가 있다.
  - 고정된 시즌(#173, `contracts/reveal-job.md`)은 공개다(`answer_list_scope`의 `revealed`가 참). 목록은 잠금 없이 읽은 `roster_fixed_at`도 쓸 수 있다(공개 전으로 잘못 보는 쪽은 덜 보여 줄 뿐이다).
  - 공개 전·공개 판단(#172, seasons 계약 `PUT /seasons/{season_id}/reveal-at`): 잠금 없이 읽은 `reveal_at`으로 공개 전이면 그대로 공개 전이다(바꾼 공개일은 늘 지금 + 1시간 이후라 이 판단이 뒤집히지 않는다). 공개로 보이면 그 시즌의 공개일 바꾸기와 같은 잠금 아래에서 `reveal_at`·열람 범위·주인을 다시 읽어 다시 판단한다(공개 전으로 돌아갔으면 공개 전, `private`이고 주인이 아니면 `404`). 공개 직전 목록 요청이 잠금을 잡지 않아 공개일 바꾸기를 막지 않는다(db-reviewer 12-07: 늘 잠그면 공개일 부하에서 바꾸기가 `statement_timeout`에 걸린다). 판정: 공개 직전에 받아들여진 공개일 바꾸기가 커밋되기를 기다리는 동안 들어온 목록 요청은 새 `reveal_at`으로 판단한다(바꾼 값이 아직 공개 전이면 남의 답 본문을 주지 않는다).
  - `is_mine`은 `Answer.user_id`가 보는 계정이면 `true`.
  - (#501) `author_nickname` 거르기: 범위(`answer_list_scope`)를 먼저 정하고, 그 범위 **안에서** `nickname_key`가 조회 키와 같은 계정의 답만 남긴다. 판정: 같은 DB 상태·같은 `clock()`·같은 다른 쿼리에서 거른 응답의 답 목록(끝까지 이어 받은 것)은, 거르지 않은 응답의 답 목록 중 `nickname_key_of(author_nickname)`이 조회 키와 같은 답만 같은 순서로 남긴 것과 같다.
  - (#501) 조회 키와 같은 계정이 없거나 그 계정의 답이 범위에 없으면 `200 {"answers": [], "next_cursor": null}`이다(`404`가 아니다). 그래서 응답으로 모르는 닉네임과 답이 없는 사람을 구별할 수 없다.
  - (#501) 거르기는 아지트 공개 설정(`contracts/azits.md`)을 보지 않는다. 그 시즌 마당에서 이미 읽을 수 있는 답만 나온다.
  - (#501) `next_cursor`와 `limit`은 거른 뒤의 답으로 정한다. 거른 범위에 남은 답이 없으면 `next_cursor`는 `null`이다.
- 새지 않는 것(판정 기준): 아래 세 경우, 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 해당 답 본문과 본문에서 파생된 값(길이, 해시, 일부분)이 없다.
  1. 공개 전 요청(보는 계정이 시즌 주인이거나 참여자여도): 보는 계정이 아닌 사람의 답 본문.
  2. 볼 수 있는 계정이 아닌 요청(공개 뒤여도): 보는 계정이 아닌 사람의 답 본문.
  3. 어느 요청이든(#76 3덩어리): 보는 계정이 아닌 사람의 나만 보는 답 본문.
- 공개 전 요청의 응답에는 다른 계정의 답 `id`, 닉네임, `created_at`이 나오지 않는다(`next_cursor` 포함). 어느 요청의 응답에도 다른 계정의 나만 보는 답의 `id`, `created_at`이 나오지 않는다(`next_cursor` 포함).
- 볼 수 있는 계정이 아니면 응답에 다른 계정의 닉네임이 나오지 않고, 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 다른 계정의 `nickname`·`nickname_key`·`icon_key`가 없고, 한 행에 다른 계정의 아이콘 9개 값이 모두 함께 나오지 않는다(아이콘 값은 작은 정수라 하나만으로는 판정하지 않는다).
- 쿼리 수: 6개 이하("쿼리 수"). 답 수와 상관없다. `author_nickname`이 있어도 같다(#501).
- (#501) 새지 않는 것(위 세 경우)과 공개 전 응답 규칙은 `author_nickname`이 있어도 같다. `author_nickname`에 어느 닉네임을 넣어도 범위 밖의 답(공개 전 남의 답, 남의 나만 보는 답, 볼 수 있는 계정이 아닌 요청의 남의 답)은 응답과 SQL 결과 행에 나오지 않는다.

### 페이지 나누기 (공통, #44)

`GET /seasons`(seasons 계약)와 `GET /invites/{code}/answers`에 같다.

- `limit`: 쿼리 문자열이 ASCII 숫자만으로 된 10진 정수이고 범위 안이어야 한다. 앞자리 0은 괜찮다(`05` = 5). 없으면 기본값. 빈 문자열, 부호(`+`, `-`), 공백, 소수점, 범위 밖 → `400 invalid_limit`. 같은 이름이 여러 번 오면 `400 invalid_limit`.
- `cursor`: 불투명한 문자열이다. 클라이언트는 받은 `next_cursor`를 그대로 돌려보낼 뿐 해석하지 않는다. 서버가 위치로 해석할 수 없는 값(깨진 값, 빈 문자열, 길이 1–200 밖, 같은 이름이 여러 번)이면 `400 invalid_cursor`. 커서는 서명하지 않는다: 손으로 고쳤더라도 위치로 해석되면 그 위치 다음부터 준다(위치만 담으므로 남의 항목이 나오지 않는다). 다른 엔드포인트가 준 커서도 해석되면 같은 규칙이다.
- `next_cursor`: 이번 페이지 뒤에 정렬 순서상 남은 항목이 있으면 문자열, 없으면 `null`. 마지막 페이지가 정확히 `limit`개로 끝나면 `null`이어야 한다(빈 다음 페이지를 만들지 않는다).
- 커서는 "정렬 순서에서 이 항목 다음"이라는 위치만 담는다. 계정·시즌·필터를 담지 않는다. 다른 계정·다른 시즌·다른 `question_id`·다른 `author_nickname`(#501)과 함께 보낸 커서는 그 요청의 목록에서 같은 위치 다음부터 준다(남의 항목이 나오지 않는다).
- 이어 받는 사이에 항목이 생기거나 지워져도: 이미 받은 항목이 다시 오지 않는다. 첫 요청부터 끝까지 있었던 항목은 빠지지 않는다. 지워진 항목은 그 뒤 페이지에 나오지 않는다.
- 커서에 들어 있는 항목이 그사이 지워져도 커서는 유효하다(같은 위치 다음부터).
- 응답 본문·`next_cursor`에 계정 id, 번호, 답 본문이 들어가지 않는다.

### 쿼리 수 (#44)

- 셈: 요청 하나를 처리하는 동안 `sqlalchemy.engine.Engine` 클래스에 건 `before_cursor_execute` 이벤트가 불린 횟수.
- 상한은 그 엔드포인트가 성공(2xx)하는 요청에 적용한다. 데이터 수(시즌·질문·답·참여자 수)와 상관없다.
- 상한: `GET /seasons` 4, `GET /invites/{code}/summary` 8(#76 3덩어리에서 7 → 8, `viewer.reveal_seen`), `GET /invites/{code}/answers` 6, `POST /invites/{code}/answers` 9, `POST /invites/{code}/reveal-seen` 7, `POST /me/icon-candidates` 5, `POST /me/profile` 7, `GET /me/profile` 3, `PUT /me/nickname` 8(답 수와 상관없음), `POST /me/nickname-suggestions` 5, `GET /me/diary` 4(`contracts/diary.md`), `GET /me/azit` 3·`GET /azits/{nickname}` 5(`contracts/azits.md`, #501). 혼자 시즌 주인의 `/invites/{code}/*` 요청도 같은 상한이다(#172).

### `POST /invites/{code}/answers`

- 요청: `{"question_id": str, "body": str}`. 다른 키(예: `user_id`, `author_nickname`, `guest_token`, `created_at`)는 무시하고 저장 결과에 영향이 없다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. 초대 코드 `404 not_found` (시즌 요약과 같은 규칙)
  3. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  4. 보는 계정의 `nickname`이 `NULL`이면 `409 nickname_required`
  5. `question_id`가 문자열 UUID가 아니거나 이 시즌의 질문이 아니면 `400 invalid_question`
  6. `body`: 문자열이어야 하고, 앞뒤 공백을 제거한 값이 1–2000자, 금지 글자 없음. 아니면 `400 invalid_answer_body`. 저장은 공백을 제거한 값.
  7. 답 받는 기간(`write_problem`): 공개 뒤 질문인데 공개 전이면 `409 question_not_open`. 공개 전 질문은 공개 후에도 지난 시즌 전까지 받는다(#293은 6a가 먼저 거절한다. #76 3덩어리, 12-02·12-05 D. 전에는 `409 question_closed`). 고정된 시즌(#173)은 공개로 보고, 이 판단은 시즌 잠금 아래에서 한다. 그래서 고정된 시즌의 공개 뒤 질문은 `clock() < reveal_at`이어도 받고, 공개 전 질문도 받는다(12-10 대표 결정 A: 명단 고정 뒤의 쓰기는 명단을 바꾸지 않는다, `contracts/reveal-job.md`).
  8. 공개 뒤 질문인데 보는 계정이 볼 수 있는 계정이 아니면 `403 not_participant`(`write_problem`).
  9. 보는 계정이 이 질문에 이미 답이 있으면 `409 already_answered`(나만 보는 답이어도. 화면은 다시 남기기·고치기로 연다).
  10. 이 시즌의 답이 이미 1000개면 `409 season_full`(나만 보는 답도 센다).
- 성공: `201 {"answer": AnswerItem}` — `body`는 저장한 값, `is_mine: true`, `is_private: false`, `created_at`은 `clock()`, `author_nickname`은 보는 계정의 `nickname`.
- (#76 3덩어리) 공개 후에 함께하지 않은 사람이 공개 전 질문에 답을 만들면 그 요청이 끝난 다음 요청부터 참여자다(본문을 읽고, 공개 뒤 질문에 답하고, 연출 본 기록을 남길 수 있다). 공개 후에 만든 답도 공개 전에 만든 답과 같게 볼 수 있는 계정에게 바로 보인다.
- 실패한 요청은 답을 남기지 않는다.
- 동시성
  - 같은 계정이 같은 질문에 동시에 여러 번 요청하면 정확히 하나만 `201`, 나머지는 `409 already_answered`.
  - 답 받는 기간(7)의 공개 전·공개 판단은 그 시즌의 공개일 바꾸기와 같은 잠금 아래에서 읽은 `reveal_at`으로 한다(#172, seasons 계약 `PUT /seasons/{season_id}/reveal-at` 동시성).
  - 한 시즌에 동시에 많은 요청이 와도 그 시즌의 답은 1000개를 넘지 않는다. 경쟁 때문에 생기는 응답은 `201` 또는 `409`뿐이다(`503`이 아니다).

### `PATCH /answers/{answer_id}`

고쳐 남기기, 나만 보기, 다시 남기기, 저장을 모두 이 요청으로 한다(#76 3덩어리).

- 요청: `{"body"?: str, "is_private"?: bool}`. 둘 중 하나 이상. 다른 키는 무시한다.
  - 고쳐 남기기(남긴 답): `{"body"}`. 나만 보기: `{"is_private": true}`(고친 글을 함께 저장하려면 `body`도). 다시 남기기: `{"is_private": false}`(고친 글로 다시 남기려면 `body`도). 저장(나만 보는 답): `{"body"}`.
- 검사 순서(⑤⑥⑦은 #176, ⑤a·⑤b는 #280·#353. 표는 아래 "닫힌 시즌·보관한 질문"의 "`PATCH` 검사 순서 표"): ① `401` ② `answer_id`가 UUID가 아님, 없는 답, 보는 계정의 답이 아님 → `404 not_found`(어느 경우인지 구분할 수 없다) ③ `400 invalid_body`: 본문이 JSON 객체가 아니거나 깨졌음, `body`·`is_private` 키가 둘 다 없음, 또는 `is_private` 키가 있는데 JSON `true`/`false`가 아님(`0`, `1`, `"true"`, `null` 등) ④ `body` 키가 있으면 규칙은 작성과 같다 → `400 invalid_answer_body` ⑤ 그 답의 시즌이 지운 시즌이면 → `409 season_deleted`(12-10 대표 결정, `body`·`is_private` 어느 키든 같다. 거절하고 아무것도 바꾸지 않는다) ⑤a 그 답의 질문이 지운 질문이면 `409 question_deleted`, 보관한 질문이면서 `body` 키가 있거나 `is_private: false`이면 `409 question_archived` ⑤b 그 답의 시즌이 닫힌 시즌이면서 `is_private: false`이거나 `body` 키가 있으면 `409 season_closed` ⑥ `is_private` 키가 있으면 `private_change_problem`(혼자 시즌이고 지금 값과 다름) → `409 solo_season` ⑦ `is_private: true`이고 그 답이 지금 보이는 답이면 `hide_problem` → `409 last_visible_answer`. 거절된 요청은 `body`도 바꾸지 않는다.
- 공개 전·공개 시각·공개 후, 공개 전 질문·공개 뒤 질문 어느 경우든 받는다(12-04 Q2-2·Q3-4, 12-05 D. 전에는 공개 뒤 질문의 답이거나 공개면 `409 answer_locked`). ⑤–⑦(⑤a·⑤a-2·⑤b 포함)에 걸리는 것만 거절한다. 고쳐 남기기(`body`만)와 다시 남기기(링크 시즌)는 마지막 보이는 답이어도 받는다(diary.md "마지막 보이는 답"). 지난 시즌의 고쳐 남기기는 ⑤a-2가 거절한다(#293). 고정된 시즌(#173)의 답도 받는다. 처리는 그 답의 시즌 행 잠금(`FOR KEY SHARE`) 아래에서 해, 공개일 예약 작업의 명단 고정과 서로의 앞이나 뒤에 일어난 것처럼 끝난다.
- 지운 시즌(#176)의 답은 고치지 못한다(12-10 대표 결정: "이미 지나간 회고 내용을 고칠 이유가 없다"). `PATCH`는 `body`·`is_private` 어느 것이든 `409 season_deleted`다. 읽기와 지우기(`DELETE`)만 받는다. 지운 시즌에는 `hide_problem`이 들지 않는다(C-176a, 12-10 대표 확정: 이 규칙이 지키는 읽기 자격이 지운 시즌에는 없다. 막으면 지울 길이 계정 삭제뿐이다).
- 성공: `200 {"answer": AnswerItem}`(바뀐 뒤 값). 한 트랜잭션으로: `body` 키가 있으면 본문을 그 값(앞뒤 공백 제거)으로, `is_private` 키가 있으면 `Answer.is_private`를 그 값으로 바꾼다. 이미 같은 값이어도 `200`이다. `id`, `question_id`, `created_at`, `author_nickname`은 그대로다. 실패한 요청은 아무것도 바꾸지 않는다.
- 바뀐 값은 그다음 요청부터 모든 엔드포인트에 보인다: 공개 후 남긴 답을 고치면 볼 수 있는 계정이 바로 새 본문을 읽고, 나만 보기로 바꾸면 그 답은 쓴 계정 말고 누구의 답 목록에도 나오지 않고, 다시 남기면 다시 나온다(`created_at` 그대로라 목록 순서도 그대로).
- `hide_problem` 때문에 혼자 시즌·지운 시즌이 아닌 시즌에서 나만 보기는 참여자 여부·함께한 사람을 바꾸지 못한다(보이는 답이 늘 하나 남는다. 공개 전후, 12-15 #420). 예: 보이는 답이 둘인 계정이 공개 전에 하나를 나만 보기로 바꾸면 `200`이고 그다음 요청에도 참여자다. 남은 하나의 나만 보기는 `409 last_visible_answer`다. `has_mine`은 나만 보기로 바뀌지 않는다. 시즌 주인은 답과 상관없이 볼 수 있는 계정이다.
- 고치기 전 본문은 어디에도 남지 않는다(다른 테이블·열에 복사하지 않는다).
- 동시성(#176, ❓Q0-169h 추천 A): 같은 계정의 같은 시즌 답들에 대한 `PATCH`·`DELETE`가 동시에 와도(같은 답이든 다른 답이든), 모두 끝난 뒤 그 계정(혼자 시즌 아님, 지운 시즌 아님. 시즌 주인도 같다)의 그 시즌 보이는 답이 처음에 1개 이상이었다면 0개가 되지 않는다. 공개 전·공개 후 같다(12-15 #420). 보이는 답을 0개로 만들었을 요청은 `409 last_visible_answer`이고 아무것도 바꾸지 않는다. 어느 요청도 `503`이 아니다(서버가 그 계정을 잠근다. 계정 × 시즌보다 넓어도 된다).
- 동시성: 같은 답에 동시에 여러 요청이 와도 응답은 `200`(또는 위 `400`·`404`·`409`)뿐이고 `503`이 아니다. 모두 끝난 뒤 그 답의 `body`·`is_private`는 `200`을 받은 요청들을 어떤 차례로 하나씩 적용한 결과와 같다(나중에 적용한 것이 남는다).

### `DELETE /answers/{answer_id}`

- 검사 순서: ① `401` ② `404 not_found`(PATCH와 같은 규칙) ③ 그 답이 보이는 답이면 `hide_problem` → `409 last_visible_answer`(#176, 12-07 #169. 지우지 않는다).
- 그 밖에는 공개 전후, 질문 종류, 나만 보는 답인지, 지운 시즌인지와 상관없이 받는다(#76 3덩어리, flows Q6-8·12-06 7차 "다이어리 답 지우기". 전에는 공개면 `409 answer_locked`). 나만 보는 답은 언제든 지운다(보이는 답 수가 줄지 않는다). 동시성은 `PATCH`의 계정 × 시즌 규칙과 같다. 고정된 시즌(#173)도 같다. PATCH와 같은 시즌 잠금 아래에서 지운다(명단 고정 뒤에 지운 답은 명단을 바꾸지 않는다, `contracts/reveal-job.md`).
- 계정 삭제(`contracts/accounts-delete.md`)는 이 규칙과 상관없이 내 답을 모두 지운다.
- 성공: `204`. 그 답 행이 지워진다. 본문은 어디에도 남지 않는다. 보이는 답을 지우는 요청은 그 답이 마지막 보이는 답이면 위 ③으로 `409`다(공개 전후, 12-15 #420). 그래서 그 시즌 답을 모두 지우는 일은 보이는 답이 0개인 계정(나만 보는 답만 있는 계정)과 혼자 시즌·지운 시즌에서만 일어난다. 그런 계정은 지운 다음 요청에도 참여자가 아니다(아래 "경계와 오류"). 연출 본 기록은 남는다.

### `POST /invites/{code}/reveal-seen` (#76 3덩어리, 연출 본 기록)

공개일 연출을 연 순간 웹이 보낸다. 연출은 계정마다 한 번이고(12-04 Q6-3), 연출을 연 순간 본 것으로 친다(12-06 12차). 연출 다시 보기는 이 요청을 보내지 않고 기록을 바꾸지 않는다.

- 요청 본문은 보지 않는다.
- 검사 순서: 인증(`401`, "공통"), `code`(`404`, 시즌 요약과 같은 규칙: 혼자 시즌은 그 주인에게만 찾아진다, #172) → `reveal_seen_problem`: 공개 전이면 `409 not_revealed`(고정된 시즌은 공개, #173), 볼 수 있는 계정이 아니면 `403 not_participant`.
- 성공:
  - 이 시즌과 보는 계정의 `reveal_seen` 행이 없으면 `seen_at = clock()`으로 만들고 `201 {"reveal_seen_at": str}`(그 값).
  - 이미 있으면 바꾸지 않고 `200 {"reveal_seen_at": str}`(처음 기록한 값).
- 응답 키는 정확히 `reveal_seen_at` 하나다. 다른 계정의 정보는 없다.
- 실패한 요청은 기록을 남기지 않는다.
- 동시성: 같은 계정·같은 시즌으로 동시에 여러 번 와도 `201`은 정확히 하나이고, 나머지는 `200`이며 모두 같은 `reveal_seen_at`을 준다. `503`이 아니다.
- 행동 이벤트 `reveal_seen`은 `201`에만 남는다(`contracts/events-and-logs.md`).

## 공개 이름 (#44에서 추가·변경한 것)

2026-11-19 이전 이름은 정리하지 않는다(`docs/engineering/backend.md` 2절). 이 절은 #44가 새로 만들거나 바꾸는 이름만 적는다.

#46부터 정의 위치가 바뀌었다(`server-foundation.md` "기능 폴더"). `app.api.common`의 두 이름은 같은 경로로 다시 내보낸다. 서비스 진입점은 `app.features.answers.service`, `app.features.seasons.service`에 있고 같은 기능의 `api.py`만 쓴다.

- `app.api.common.read_page(params: starlette.datastructures.QueryParams, *, default: int, maximum: int) -> tuple[int, tuple[datetime, uuid.UUID] | None] | str`
  - "페이지 나누기"의 `limit`·`cursor` 규칙대로 읽는다. 성공이면 `(limit, after)`(`after`는 커서 위치, 없으면 `None`). 실패면 문자열 `"invalid_limit"` 또는 `"invalid_cursor"`(`limit`을 먼저 본다). 예외를 올리지 않고 DB에 접근하지 않는다.
- `app.api.common.encode_cursor(created_at: datetime, item_id: uuid.UUID) -> str`
  - 길이 1–200의 커서. `read_page`에 그 커서를 주면 `after == (created_at, item_id)`이다(시간대 있는 `created_at`, 같은 순간).
- `app.features.answers.service.list_answer_page(...)`: `GET /invites/{code}/answers`의 서비스 진입점. `app.features.seasons.service.list_seasons(..., *, limit, after, now)`: `GET /seasons`의 서비스 진입점(시그니처 변경). `app.features.answers.service.read_summary`(#69, 예전 `read_tree`)와 그 결과 타입 `SummaryResult`(같은 모듈)(API가 응답을 만들 때 타입 검사를 받도록 공개, 필드는 구현이 정한다). 이 셋의 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- 답이 있는 계정은 `nickname`이 있다(답 작성에 닉네임이 필요하고 닉네임을 지우는 API가 없다). 그래서 `participants[].nickname`은 `null`이 아니다.
- `app.features.answers.people_count(session, season, *, now: datetime) -> int`(#76, #46에서 경로 변경, #176에서 `now` 추가): 함께한 사람 수(12-15 #420: 참여자 정의는 공개 전후 하나다. `now`는 이 수에 영향을 주지 않는다). 로그인 없는 `GET /invites/{code}`와 시즌 요약이 같은 정의를 쓰도록 한 곳에 둔다. `GET /invites/{code}`(seasons 기능)에는 `app.main`이 이 함수를 주입한다. 동작은 HTTP 규칙(`people_count`)으로만 정하고 따로 테스트하지 않는다.
- (#76 2a, 12-06 대표 승인, #46에서 경로 변경) 사람 아이콘 모듈: `Icon`(9개 정수 필드, 키 이름은 "사람 아이콘"과 같다)은 `app.features.answers.Icon`(답·참여자에 실리므로 answers 기능). `parse_icon(raw) -> Icon | None`, `get_profile(...)`, `create_profile(...)`, `icon_candidates(...)`는 `app.features.accounts.service`(닉네임과 같은 accounts 기능, 같은 기능의 `api.py`만 쓴다). 모델 `app.db.models.IconCandidateRequest`. `AnswerView.author_icon: Icon`. 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#76 2a) 마이그레이션 `0009`는 후보 요청 기록 표 `icon_candidate_requests`(계정 FK `ON DELETE CASCADE`, 요청 시각)도 만든다. 수락한 요청마다 한 행을 남기고, 요청을 수락할 때 그 계정의 1시간 지난 행을 지운다(다시 요청하지 않는 계정의 행은 정리 작업이 지운다, `backend.md` 9절). 계정을 지우면 함께 지워진다(accounts-delete의 "남는 것" 규칙에 들어간다).
- (#99, 12-06) `app.features.seasons.find_invite_with_owner_nickname(session, code: str) -> tuple[Season, str | None] | None`(정의 `app.features.seasons.service`, #46 구조로 옮김): `GET /invites/{code}`와 시즌 요약이 시즌과 주인의 지금 `nickname`(`owner_nickname`)을 한 문장으로 읽는 진입점. `app.features.seasons.invite_season(view, people_count, owner_nickname)`(시그니처 변경). `find_by_invite_code`는 그대로이고 답 목록·답 작성이 쓴다(주인 닉네임을 읽지 않는다). 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#76 2a) API 밖에서 DB에 직접 쓰고 아직 커밋하지 않은 값과 `nickname_key`·`icon_key`가 같으면 `503`이다. 이미 커밋된 값과 같으면 `409 nickname_taken`·`409 icon_taken`이다(API끼리는 잠금으로 늘 `409`).
- (#76 2b) 잡아 둔 이름(`nickname_holds`)도 같다: 커밋된 다른 계정의 잡아 둔 키와 같으면 `409 nickname_taken`. 커밋하지 않은 직접 쓰기로 생긴 잡아 둔 키는 이 계약이 보장하지 않는다(API끼리의 유일성만 보장한다).
- (#76 2b) 지금 키(`users.nickname_key` UNIQUE)와 잡아 둔 키 사이의 유일성은 `clock()`에 따라 달라져 DB 제약으로 둘 수 없다. API가 잠금으로 지킨다(`backend.md` 3절 예외). 판정: API 요청만 있었다면 어느 때나 "다른 계정의 `nickname_key`와 같고 `clock() < release_at`인 잡아 둔 행"이 0개다.
- (#76 2b, 12-06 대표 승인, #46에서 경로 변경) 새 공개 이름: `app.db.models.NicknameHold`, `app.db.models.NicknameSuggestionRequest`, `app.features.accounts.service.NicknameChangeTooSoon`, `app.features.accounts.service.ProfileRequired`, `app.features.accounts.suggestion_words()`(정의는 `app.features.accounts.service`, `app.main`이 쓰므로 기능 패키지가 내보낸다), `app.features.accounts.service.nickname_suggestions(session, user_id, nickname, now)`. 시그니처·동작만 바뀌는 것(모두 `app.features.accounts.service`): `set_nickname`, `parse_nickname`, `_nickname_problem`(#46에서 밑줄, 막는 이름 포함), `get_profile`, `create_profile`. 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.

- (#76 3덩어리) 새 공개 이름: 모듈 `app.features.answers.rules`와 그 함수 6개(위 "판정 규칙", 시그니처·동작을 테스트한다). 모델 `app.db.models.RevealSeen`, `Answer.is_private` 열. `AnswerView.is_private: bool`. 서비스 진입점(동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다): `app.features.answers.service.update_answer`(PATCH, 시그니처 변경), `app.features.answers.service.record_reveal_seen`. `read_summary`·`list_answer_page`·`create_answer`·`delete_answer`는 판정을 `rules`에 묻도록 바뀐다(이름 그대로).
- (#176) 새 공개 이름: `rules.is_participant`, `rules.private_change_problem`, `rules.hide_problem`(위 "판정 규칙", 시그니처·동작을 테스트한다. 12-15 #420에서 `is_participant`·`hide_problem`의 인자가 바뀌었다. `answer_list_scope`의 반환 값에서 `"none"`이 빠졌다). 모델 열 `Season.deleted_at`(seasons 계약). 서비스 진입점(동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다): `update_answer`·`delete_answer`(시그니처에 `now` 추가, 거절 결과를 돌려줌), `find_my_answer`가 돌려주는 값(시즌 사실·같은 시즌의 다른 보이는 답 수 추가).

- (#501) 새 공개 이름: `app.features.answers.can_view_season_clause`, `app.core.nickname`의 세 함수(`contracts/azits.md` "공개 이름"). `nickname_key_of`의 정의가 `app.core.nickname`으로 옮겨 가고 `app.features.accounts.nickname_key_of`는 같은 객체를 다시 내보낸다. `list_answer_page`의 시그니처에 거르기 값이 더해진다(동작은 HTTP 규칙으로만 정한다).

- (#353) 새 공개 이름: 오류 코드 `question_archived`, `question_deleted`(`PATCH /answers/{answer_id}` ⑤a). 새 함수·모듈은 없다. 서비스 진입점 `find_my_answer`가 돌려주는 값에 질문 상태(`question_state`)가 더해진다. 동작은 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#487) 새 공개 이름: `app.db.models.IconHold`(`icon_holds` 표), 열 `User.icon_change_tickets`, 오류 코드 `icon_change_unavailable`, 서비스 진입점 `app.features.accounts.service.change_icon(...)`(`PUT /me/icon`). 시그니처·동작이 바뀌는 것: `get_profile`(`icon_changeable`), `icon_candidates`·`create_profile`(잡아 둔 아이콘을 뺀다·막는다). 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.
- (#487, 12-17) 닉네임 변경권: 새 공개 이름은 열 `User.nickname_change_tickets`, 오류 코드 `nickname_change_unavailable`. 없어지는 공개 이름은 `app.features.accounts.service.NicknameChangeTooSoon`, 열 `User.nickname_changed_at`, 오류 코드 `nickname_change_too_soon`, `GET /me/profile`의 `nickname_changeable_at`. 시그니처·동작이 바뀌는 것: `set_nickname`(반환 값에 바뀌었는지·`nickname_changeable`), `get_profile`(`nickname_changeable`). 거절 예외는 `_`로 시작하는 이름이다. 동작은 위 HTTP 규칙으로만 정하고 따로 테스트하지 않는다.

## 닫힌 시즌·보관한 질문 (#280)

seasons 계약 "시즌 관리"(#280)가 만든 상태가 이 계약의 엔드포인트에 주는 효과다. 용어(보이는 질문, 보관한 질문, 지운 질문, 닫힌 시즌)는 seasons 계약과 같다.

- 시즌 요약(`GET /invites/{code}/summary`): `season.questions`(`InviteSeason`)와 `summary.questions`는 보이는 질문만 준다. 참여자·함께한 사람·`people_count`는 위 "용어"의 보이는 답 정의로 판단한다(보관한 질문에만 보이는 답이 있는 계정은 공개 전후 모두 참여자가 아니다, 12-15 #420).
- 답 목록(`GET /invites/{code}/answers`): 보이는 질문에 달린 답만 준다(보는 계정의 답도 같다). `question_id`가 보관한 질문·지운 질문이면 `400 invalid_question`(이 시즌의 질문이 아닌 경우와 같다). 보관한 질문·지운 질문에 달린 답의 본문은 이 요청의 어느 SELECT 결과 행에도 없다(보는 계정의 답 포함).
- 답 작성(`POST /invites/{code}/answers`):
  - 5단계: `question_id`가 보관한 질문·지운 질문이면 `400 invalid_question`.
  - 6단계 다음(6a): 지난 시즌이면 `409 season_past`(#293, 아래 "지난 시즌 (#293)"). 아니고 닫힌 시즌이면 `409 season_closed`. 이 판단은 시즌 잠금 아래에서 읽은 `closed_at`으로 한다.
- `PATCH /answers/{answer_id}`(#353이 바꿈. 전에는 닫힌 시즌에서 `body` 키가 있으면 언제나 `409 season_closed`였고, 질문 상태로 거절하지 않았다. #426이 ⑤b를 다시 바꿈: 닫힌 시즌에서 `body` 키가 있으면 다시 언제나 `409 season_closed`):
  - ⑤a 질문 상태(Q-322b 정함 12-14 대표, 원문 "추천대로"): 그 답의 질문이 지운 질문이면 `409 question_deleted`다. 요청 키(`body`, `is_private: true`, `is_private: false`)와 상관없다. 지운 질문의 답은 지우기(`DELETE`)만 된다.
  - ⑤a 질문 상태: 그 답의 질문이 보관한 질문이고, `body` 키가 있거나 `is_private: false`이면 `409 question_archived`다. 보관한 질문의 답은 나만 보기(`{"is_private": true}`만)와 지우기만 된다. 이미 나만 보는 답에 `{"is_private": true}`만 보내면 `200`이다(바뀌는 것 없음).
  - ⑤b 닫힌 시즌(Q-426a 정함 12-15 대표, 원문 "닫힌 시즌에서는 남이 읽는 글이던, 나만 읽는 글이던 고칠 수 없는 것으로 진행하자. 그런데 댓글은 달 수 있음", "응. 근데 다른 사람들과 함께하는 시즌일 경우  최소 하나는 다른 사람들에게 보여야해", #426): 그 답의 시즌이 닫힌 시즌이면 다음 둘 중 하나에 맞는 요청은 `409 season_closed`다. (1) `is_private: false`(다시 남기기). (2) `body` 키가 있음. 그 답의 지금 `is_private`, 요청의 `is_private` 값과 상관없다(고쳐 남기기, 나만 보는 답의 저장, 고친 글과 함께 나만 보기 모두).
  - ⑤b 닫힌 시즌에서 받는 것: 어느 답에든 `{"is_private": true}`(나만 보기)만. 함께 시즌에서 보이는 답의 나만 보기는 ⑦(`hide_problem`, 마지막 보이는 답)에 걸릴 수 있다(대표 12-15 "최소 하나는 다른 사람들에게 보여야해", 지금 규칙과 같음). 거절된 요청은 아무것도 바꾸지 않는다.
  - ⑤b의 앞 판(#353, Q-322c 12-14 "c 됨"): 닫힌 시즌의 나만 보는 답 저장과 `{"body", "is_private": true}`를 받았다. #426(12-15 대표)이 뒤집었다.
  - 질문 상태(⑤a), 닫힌 시즌(⑤b), 그 답의 지금 `is_private`는 그 답의 시즌 행 잠금(`FOR KEY SHARE`)을 얻은 뒤에 읽는다. 시즌 주인의 질문 보관·다시 보이기·지우기와 시즌 닫기·다시 열기는 이 잠금과 순서가 선다(seasons 계약). 그래서 `PATCH`는 그 요청들의 앞이나 뒤에 일어난 것처럼 판정된다.
  - 거절된 요청은 아무것도 바꾸지 않는다(`body`, `is_private` 모두 그대로).

#### `PATCH` 검사 순서 표 (#353)

앞 단계에서 걸리면 뒤 단계는 보지 않는다. "지금 `is_private`"는 요청 전 그 답의 값이다.

| 단계 | 조건 | 응답 |
|---|---|---|
| ① | 인증 실패 (위 "공통") | `401` (또는 `403`·`503`, "공통" 순서) |
| ② | `answer_id`가 UUID가 아님, 없는 답, 보는 계정의 답이 아님 | `404 not_found` |
| ③ | 본문이 JSON 객체가 아님, `body`·`is_private` 둘 다 없음, `is_private`가 JSON 불린이 아님 | `400 invalid_body` |
| ④ | `body` 키가 있고 작성 규칙에 맞지 않음 | `400 invalid_answer_body` |
| ⑤ | 지운 시즌 | `409 season_deleted` |
| ⑤a | 지운 질문 | `409 question_deleted` |
| ⑤a | 보관한 질문이고, `body` 키가 있거나 `is_private: false` | `409 question_archived` |
| ⑤a-2 | 지난 시즌이고 `body` 키가 있음(#293) | `409 season_past` |
| ⑤b | 닫힌 시즌이고, `is_private: false`이거나 `body` 키가 있음 | `409 season_closed` |
| ⑥ | `is_private` 키가 있고 `private_change_problem` | `409 solo_season` |
| ⑦ | `is_private: true`이고 지금 보이는 답이고 `hide_problem` | `409 last_visible_answer` |
| — | 그 밖 | `200 {"answer": AnswerItem}` |

- 겹치는 경우의 응답(인수 테스트가 쓴다): 지운 시즌 × 지운 질문 → `season_deleted`. 닫힌 시즌 × 지운 질문 → `question_deleted`. 닫힌 시즌 × 보관한 질문 × 나만 보는 답의 `{"body"}` → `question_archived`. 혼자 시즌 × 보관한 질문 × 나만 보는 답의 `{"is_private": false}` → `question_archived`. 잘못된 `body`(④) × 지운 질문 → `400 invalid_answer_body`. 남의 답 × 지운 질문 → `404 not_found`.
- `DELETE /answers/{answer_id}`는 #353으로 바뀌지 않는다. 질문 상태와 닫힌 시즌과 상관없이 받는다(아래 줄).
- `DELETE /answers/{answer_id}`: 닫힌 시즌에서도 받는다.
- `hide_problem`의 `answer_is_visible`과 `other_visible_count`는 위 보이는 답 정의로 센다. 그래서 보관한 질문의 답은 공개 후에도 언제든 나만 보기·지우기 된다. 지운 질문의 답은 공개 후에도 언제든 지우기 된다(Q0-169j, `PATCH`는 위 ⑤a).
- 시즌당 답 1000개(`season_full`)는 질문 상태와 상관없이 모든 답 행을 센다.
- 동시성: 시즌 주인의 질문 보관·지우기(seasons 계약)와 이 계약의 `PATCH`·`DELETE`는 같은 시즌 잠금으로 순서를 세운다(seasons 계약 "보이는 답 0 검사"의 판정).

## 지난 시즌 (#293)

근거: flows 9절(12-03 "답 남기기가 닫힌다"), 대표 결정 12-26(원문 "1. 고칠수없음 2. ㅇㅇ"). 변경 등급: 동작 변경(승인됨). 전에는 지난 시즌에도 새 답과 본문 고치기를 받았다.

- 지난 시즌: `clock() >= past_season_at`. `past_season_at` = `reveal_at` + `past_season_interval`(seasons 계약과 같은 함수). `POST`·`PATCH`는 시즌 행 잠금 아래에서 읽은 두 값과, 그 요청을 처리하기 시작한 시점의 `clock()`(다른 판정과 같은 값)으로 판단한다. 그래서 시즌 주인이 간격을 바꾼 요청이 먼저 끝나면 바뀐 간격으로 판정한다. 잠금을 기다리는 동안 전환일이 지나도 요청을 시작한 시각이 전이면 받는다. `created_at`, 7단계, 지난 시즌 판정은 모두 이 한 값을 쓴다. 잠근 뒤에 시계를 다시 읽지 않는다.
- `POST /invites/{code}/answers`: 6a에서 `409 season_past`. 닫힌 시즌이면서 지난 시즌이면 `season_past`다. 시즌 주인, 혼자 시즌, 나만 보는 답(`is_private: true`), 공개 뒤 질문도 같다. 답 행과 행동 이벤트가 생기지 않는다. 1–6단계의 오류가 먼저다.
- `PATCH /answers/{answer_id}`: ⑤a 다음 ⑤a-2. 지난 시즌이고 `body` 키가 있으면 `409 season_past`다. `is_private` 값, 그 답의 지금 `is_private`와 상관없다. 거절되면 `body`·`is_private` 모두 그대로다.
  - `body`가 없는 `{"is_private": true}`와 `{"is_private": false}`는 ⑤a-2에 걸리지 않는다. 뒤 단계는 그대로다: 닫힌 시즌의 `is_private: false`는 `409 season_closed`, 마지막 보이는 답의 나만 보기는 `409 last_visible_answer`.
- 지난 시즌에도 그대로인 것: `DELETE /answers/{answer_id}`, `GET /invites/{code}/summary`, `GET /invites/{code}/answers`, `POST /invites/{code}/reveal-seen`, 한마디(`contracts/comments.md`), 다이어리.
- 겹침(인수 테스트가 쓴다): 지난 시즌 × 지운 시즌 → `PATCH`는 `season_deleted`, `POST`는 2단계대로 `404 not_found`(지운 시즌의 초대 코드는 `404`다). 지난 시즌 × 지운 질문 → `question_deleted`. 지난 시즌 × 보관한 질문 × `{"body"}` → `question_archived`. 지난 시즌 × 닫힌 시즌 × `{"body"}` → `season_past`.
- 경계: `past_season_at` − 1µs에 `POST` `201`, `PATCH {"body"}` `200`. `past_season_at`에 둘 다 `409 season_past`. 간격 30일인 시즌은 공개일 + 14일에도 받는다.
- 쿼리 수 상한은 바뀌지 않는다. 새 쿼리를 더하지 않는다(시즌 행을 읽는 SELECT에 열만 더한다).

## 질문 보태기 (#737, 12-24 PM 확정)

seasons 계약 "질문 보태기 (#737)"의 화면이 쓰는 보는 계정별 값. 규칙 원본: flows 5절, `docs/product/requirements/participant-questions.md`(12-24 Q-737-1·2 정함). 변경 등급: 동작 변경(응답 키).

- `viewer`에 `"can_contribute": bool`과 `"contribute_closes_at": str | null`을 더한다. `viewer`의 키는 정확히 ~~넷~~ 다섯이다(`is_owner`, `is_participant`, `reveal_seen`, `can_contribute`, `contribute_closes_at`. 12-24 대표 #737 "시즌 만드는 사람이 정하도록").
  - `contribute_closes_at`: `can_contribute`가 `true`이면 그 시즌의 보태기 마감(seasons 계약, `SeasonDetail.contribute_closes_at`과 같은 시각), `false`이면 `null`. 두 값은 같은 `clock()`과 같은 시즌 값으로 정한다.
  - 화면은 이 값으로 "…까지" 한 줄을 만든다. 이 값이 같은 응답의 `season.reveal_at`과 같은 시각이면 "공개될 때까지" 꼴이다. 기기에서 마감을 계산하지 않는다.
  - `true`의 조건(모두): 보는 계정이 시즌 주인이 아니다. 보는 계정이 참여자다. 공개 전이다(`is_revealed`가 `False`). 열린 시즌이다. `clock() < contribute_closes_at`(seasons 계약 "보태기 마감").
  - 보이는 공개 전 질문 30개는 이 값에 들지 않는다. 화면이 `season.questions`로 센다(30개 문장을 보이려면 버튼 자리를 알아야 한다).
  - 잠금 없이 읽은 값으로 정해도 된다. 실제 보태기는 seasons 계약의 검사가 다시 판단한다.
- `SeasonSummary.questions` 항목에 키 셋을 더한다. 항목의 키는 정확히 다섯이다:

```
{"question_id": str (UUID), "has_mine": bool, "added_by_nickname": str | null, "added_by_me": bool, "locked": bool | null}
```

  - `added_by_nickname`: 보탠 질문이면 보탠 사람의 지금 `nickname`. 보탠 질문이 아니거나 `added_by_user_id`가 `NULL`이면 `null`. `summary`는 볼 수 있는 계정에게만 나오므로(위 `GET /invites/{code}/summary`) 이 값도 볼 수 있는 계정(참여자·시즌 주인)만 받는다(flows 5절 "함께한 사람·시즌 주인에게만", 12-06 N1).
  - `added_by_me`: 보탠 사람이 보는 계정이면 `true`.
  - `locked`: `added_by_me`가 `true`이면 그 질문의 답 있음(답 행 하나 이상, 나만 보는 답 포함, 누구의 답이든). `added_by_me`가 `false`이면 늘 `null`(12-24 Q-737-2 A: 보탠 사람은 자기 보탠 질문의 답 있음·없음만 안다). 개수·누가 답했는지는 어디에도 없다.
- 새지 않는 것(판정 기준):
  1. 이 요청에서 실행된 모든 SELECT를 같은 파라미터로 다시 실행했을 때, 결과 행에 보는 계정이 보탠 사람이 아닌 질문의 답 있음 값(답 행 수, 답 행의 존재를 나타내는 값)이 나오지 않는다. 판정: 공개 전, 보는 계정이 보탠 사람이 아닌 질문 Q에 다른 계정 X(보는 계정이 아님, 이미 다른 질문에 보이는 답이 있는 참여자)의 답 하나를 더한 DB와 더하지 않은 DB에서, 이 요청의 응답과 SELECT 결과 행이 같다(보는 계정이 시즌 주인이면 이 판정에서 뺀다: 주인은 `SeasonDetail.has_answers`로 이미 안다. 공개 뒤 답 목록이 주는 값은 이 판정 밖이다).
  2. 볼 수 있는 계정이 아니면 `summary`가 `null`이고, 결과 행에 보탠 사람의 `nickname`·`nickname_key`가 없다(위 "볼 수 있는 계정이 아니면" 규칙 그대로).
- 쿼리 수 상한 8(`GET /invites/{code}/summary`)은 그대로다. 새 칸 다섯(`can_contribute`, `contribute_closes_at`, `added_by_nickname`, `added_by_me`, `locked`)을 더해도 늘지 않는다(12-24 대표 "느린쿼리나 성능 떨어지지 않게").
  - `added_by_nickname`·`added_by_me`는 `summary.questions`를 만드는 질문 문장에서 함께 읽는다. 질문마다 따로 읽지 않는다.
  - `locked`는 보는 계정의 보탠 질문들의 답 존재 여부를 문장 하나로 읽는다(`EXISTS` 또는 `question_id`로 묶은 집계). 개수를 만들지 않는다. 기존 질문 문장에 합쳐도 된다.
  - `can_contribute`·`contribute_closes_at`은 이미 읽는 시즌 행의 값(`is_owner`, `is_participant`, `reveal_at`, `contribute_deadline`, `closed_at`, `roster_fixed_at`, `clock()`)으로 계산한다. 새 문장이 없다.
  - N+1 없음(판정): seasons 계약 "질문 보태기 (#737)" "성능"의 시즌 S1·S2에서, 같은 종류의 보는 계정(참여자, 시즌 주인, 볼 수 있는 계정이 아닌 계정)의 이 요청 쿼리 수가 같다. 보는 계정의 보탠 질문이 0개여도 29개여도 같다.
  - 인덱스는 seasons 계약 같은 절의 "검토 필요" 목록(db-reviewer).
- 경계: 링크 시즌, 주인 O, 참여자 A·B. A가 질문 Q를 보탬. 공개 전에 B가 Q에 답함 → A의 요약에서 Q는 `added_by_me: true`, `locked: true`, `added_by_nickname` = A의 닉네임. B의 요약에서 Q는 `added_by_me: false`, `locked: null`, `added_by_nickname` = A의 닉네임. 로그인 없는 `GET /invites/{code}`에는 Q의 보탠 사람이 없다. A가 계정을 지운 뒤 Q(B의 답 있음)는 `added_by_nickname: null`, `added_by_me: false`.
- 경계(`can_contribute`): A는 `contribute_closes_at − 1µs`에 `true`, `contribute_closes_at`에 `false`. O는 늘 `false`. 답이 없는 로그인 계정은 `false`(`summary`는 `null`). 닫힌 시즌에서 `false`, 다시 열면(공개 전, 마감 전) `true`.
- 경계(`viewer.contribute_closes_at`): 마감을 정하지 않은 시즌에서 A는 `season.reveal_at`과 같은 시각을 받는다. 마감 D를 정한 시즌에서 A는 D − 1µs에 D, D에 `null`을 받는다. 주인이 마감을 D'로 미루면 다음 요청부터 `can_contribute: true`, D'다. O, 답이 없는 로그인 계정, 닫힌 시즌, 공개 후는 `null`이다. `GET /invites/{code}`에는 이 값이 없다.

## seasons 계약에 더하는 것 (질문 종류)

- `POST /seasons`의 `questions` 항목은 문자열 또는 객체 `{"text": str, "answer_phase": "before_reveal" | "after_reveal"}`이다.
  - 문자열 항목은 `answer_phase`가 `"before_reveal"`인 질문이다.
  - 객체의 `answer_phase` 키가 없으면 `"before_reveal"`. 다른 키는 무시한다. `text`는 문자열 항목과 같은 규칙.
  - 객체인데 `text`가 규칙에 맞지 않거나, `answer_phase`가 두 값 중 하나가 아니거나, 항목이 문자열·객체가 아니면 `400 invalid_questions`.
  - 질문 수와 길이는 seasons 계약의 `POST /seasons`를 따른다(#296).
- `InviteSeason`의 `questions` 항목은 정확히 `{"id", "position", "text", "answer_phase", "zone"}`다(#295 `zone`). `SeasonDetail`의 `questions` 항목은 여기에 `archived`, `has_answers`를 더한 일곱 키다(seasons 계약 "시즌 관리", #280, "질문 구역과 순서", #295).
- 객체 항목의 `zone` 키와 질문 순서 규칙은 seasons 계약 "질문 구역과 순서 (#295)"가 정한다. 위 "다른 키는 무시한다"에서 `zone`은 뺀다.
- 공개 전에는 `InviteSeason`(초대 열기, 시즌 요약의 `season`)에서 `"after_reveal"` 질문의 `text`가 `null`이다(#137, seasons 계약 `InviteSeason`). 시즌 요약의 `summary.questions`에는 문장이 없으므로 그대로다.

## 경계와 오류

- 닉네임: 정리한 값 20자 → 성공, 21자 → `400`. `포근한털실`이 있으면 다른 계정의 `포근한 털실`, `포 근 한 털 실`은 `409`(#76 2b). 공백만 → `400`. NFD로 보낸 `"지니"`는 NFKC `"지니"`로 저장되고, 다른 계정의 `"지니"`와 겹친다(`409`). `Gini`가 있으면 다른 계정의 `gini`, `Ｇｉｎｉ`는 `409`. 나머지 예는 "닉네임 규칙".
- 답 본문: 2000자 → 성공, 2001자 → `400`.
- 공개일 경계: 공개 전 질문은 `reveal_at - 1마이크로초`, `reveal_at`, `reveal_at + 365일` 모두 `201`(#76 3덩어리). 공개 뒤 질문은 `reveal_at - 1마이크로초`에 `409 question_not_open`, `reveal_at`에 `201`.
- 수정·삭제·나만 보기·다시 남기기: `reveal_at - 1마이크로초`, `reveal_at`, 그 뒤 모두 성공(#76 3덩어리). 공개 뒤 질문의 답도 같다.
- 공개 뒤 질문 마감 없음: `reveal_at + 365일`에도 `201`.
- 연출 본 기록: `reveal_at - 1마이크로초`에 `409 not_revealed`, `reveal_at`에 `201`.
- 공개 후 처음 남기기(#76 3덩어리, 12-05 A): 함께하지 않은 사람 X는 공개 후 답 목록이 빈 배열, 시즌 요약 `summary`가 `null`, 공개 뒤 질문 `403 not_participant`, 연출 본 기록 `403 not_participant`. X가 공개 전 질문에 답을 하나 만들면(`201`) 그다음 요청부터 남의 남긴 답 본문을 읽고, `summary`를 받고, 공개 뒤 질문에 답하고, 연출 본 기록이 `201`이다.
- 나만 보기(#76 3덩어리): 참여자 A가 답을 나만 보기로 바꾸면 그다음 요청부터 다른 계정(시즌 주인 포함)의 답 목록에 그 답이 없다. A에게 보이는 답이 남아 있으면 A는 여전히 참여자다(남의 답을 계속 읽는다, flows 7절 경계). A의 마지막 보이는 답은 공개 전에도 나만 보기로 바꿀 수 없다(`409 last_visible_answer`, 12-15 #420). 나만 보는 답만 있는 계정(DB에 직접 넣은 행)은 공개 전후 `participants`에 없고 `people_count`에 세지 않는다. 다시 남기면 그 답이 같은 `created_at` 자리에 다시 나온다.
- 시즌 답: 1000번째 → `201`, 1001번째 → `409 season_full`. 하나를 지우면 다시 `201`.
- 공개 후 읽기(12-05 대표 결정 Q7-12): 공개 뒤 답 본문은 볼 수 있는 계정만 읽는다(나만 보는 답은 쓴 계정만). 볼 수 있는 계정인지는 요청마다 그때 DB 상태로 판단한다(보이는 답이 생기면 그다음 요청부터 읽고, 보이는 답이 0개가 되면 그다음 요청부터 못 읽는다. 링크 시즌·주인 없는 시즌에서 보이는 답이 0개가 되는 길은 API에 없다, 12-15 #420). 볼 수 있는 계정이 아닌 사람은 공개 후에 공개 전 질문에 답을 만들어 참여자가 된다(#76 3덩어리, 위 "공개 후 처음 남기기").
- 함께한 사람: 답 없는 시즌 주인(닉네임 있음)은 `participants`에 들고 `people_count`에 센다. 닉네임이 없는 시즌 주인은 들지 않는다. 보이는 답이 0개인 계정(시즌 주인 말고)은 빠진다.
- 참여자: 보이는 답이 있는 계정은 공개 후 공개 뒤 질문에 답할 수 있다(#176). 시즌 주인은 답이 없어도 답할 수 있다. 답이 0개인 계정은 참여자가 아니다(공개 뒤 트리 `summary`가 `null`, 답 목록은 내 답만이라 빈 배열). 혼자 시즌·지운 시즌이 아니면 시즌 주인을 포함해 누구도 마지막 보이는 답을 지울 수 없다(공개 전후, #176, 12-10 대표 결정 9, 12-15 #420). 나만 보는 답만 있는 계정이 그 답을 모두 지우면 답이 0개인 계정과 같다.
- 응답 본문 어디에도 계정 id, 번호 원문, 가린 번호가 나오지 않는다.
- (12-15 #420, 전의 #176 "공개 전 모두 지우기"를 덮음) 공개 전 모두 지우기: 링크 시즌 참여자 A의 보이는 답이 하나뿐이면 공개 전에도 그 답의 `DELETE`는 `409 last_visible_answer`이고 아무것도 바뀌지 않는다. 나만 보는 답만 있는 계정 B(DB에 직접 넣은 행)가 공개 전에 그 답을 모두 지우면(`204`) 그다음 요청에도 `summary`가 `null`이고 `participants`·`people_count`에 없다. B가 공개 후에 공개 전 질문에 하나를 남기면 그다음 요청부터 참여자다.
- (#176, 12-15 #420) 마지막 보이는 답(12-07 #169): 링크 시즌 참여자 A의 보이는 답이 하나뿐이면 공개 전후 그 답의 `{"is_private": true}`(본문과 함께여도)와 `DELETE`는 `409 last_visible_answer`이고 아무것도 바뀌지 않는다. `{"body"}`(고쳐 남기기)는 `200`. 같은 요청이 `reveal_at - 1µs`에도 `409 last_visible_answer`다(12-15 #420). A에게 보이는 답이 둘이면 하나는 바뀌고 남은 하나가 마지막 보이는 답이 된다. A의 나만 보는 답은 공개 전후 지운다(`204`). 공개 뒤 질문의 답도 보이는 답으로 센다(❓Q0-169i).
- (#176) 시즌 주인(12-10 대표 결정 9, ❓Q0-169k 12-09 추천을 덮음): 링크 시즌 주인 O의 보이는 답이 하나뿐이면 공개 전후 그 답의 `{"is_private": true}`와 `DELETE`는 `409 last_visible_answer`이고 아무것도 바뀌지 않는다(시즌 주인이 아닌 참여자와 같다). O에게 보이는 답이 둘이면 하나는 바뀐다. O에게 답이 없거나 나만 보는 답만 있으면 걸리지 않는다(O는 답과 상관없이 볼 수 있는 계정이다). 혼자 시즌 주인의 마지막 보이는 답 `DELETE`는 공개 전후 `204`(규칙이 들지 않는다. 나만 보기는 `409 solo_season`). 링크 시즌을 혼자 시즌으로 바꾸면 그다음 요청부터 규칙이 들지 않고, 다시 링크 시즌으로 바꾸면 그다음 요청부터 든다(요청 때 `visibility`로 판단. `PUT /seasons/{id}/visibility`는 공개 전에만 받으므로 API로는 공개 전에 바꾼 값이 공개 후 판단에 쓰인다). 주인 없는 시즌도 같은 `visibility`로 판단한다. DB에 혼자 시즌의 주인 아닌 계정 답이 있어도(API로는 생기지 않음) 규칙은 들지 않는다. 주인 없는 시즌에서는 모든 참여자에게 규칙이 든다.
- (12-15 #420, 전의 #176 Q0-169f "공개 전 모두 나만 보기"를 덮음) 나만 보는 답만 있는 계정 A(배포 전 데이터. 테스트는 행을 DB에 직접 넣는다): A는 공개 전후 참여자가 아니다(`summary` `null`, 답 목록은 A의 답만, 공개 뒤 질문 `403 not_participant`, 연출 본 기록 `403 not_participant`, `participants`·`people_count`에서 빠짐). A가 하나를 다시 남기면(`200`) 그다음 요청부터 참여자다. 같은 시즌의 `people_count`는 `reveal_at - 1µs`와 `reveal_at`에 같다. API로 A를 만들려는 요청(공개 전에 마지막 보이는 답을 나만 보기)은 `409 last_visible_answer`다.
- (#176) 혼자 시즌(12-07 #169, ❓Q0-169g): 혼자 시즌 주인의 `PATCH`에서 `is_private`가 지금 값과 다르면 `409 solo_season`(본문도 그대로). 같은 값이거나 `is_private` 키가 없으면 지금과 같다. 링크 시즌에서 나만 보는 답을 둔 채 혼자 시즌으로 바꾸면 그 답은 그대로 나만 보는 답이고, 혼자 시즌에서 다시 남기기는 `409 solo_season`이다. 공개 전후 같다.
- (#176) 지운 시즌(C-169b): 지운 시즌의 초대 코드는 `/invites/{code}/*` 모두에서 누구에게나 `404`다. 그 시즌의 답 행은 그대로 남고(`id`, 본문, `is_private`, `created_at`), 쓴 계정의 `DELETE`는 `hide_problem` 없이 받고(C-176a), `PATCH`는 `409 season_deleted`로 거절한다(12-10 대표 결정). 답이 있는 질문·시즌 행을 SQL로 지우면 DB가 거절한다(FK `RESTRICT`).

- (#426) 닫힌 시즌에서 본문 고치기 없음(Q-426a): 링크 시즌 S의 참여자 A. A의 답 X는 `is_private`가 `true`, 답 Y는 `false`다. 주인이 S를 닫는다. X에 `{"body"}`, `{"body", "is_private": true}`, `{"is_private": false}`, `{"body", "is_private": false}` → 모두 `409 season_closed`(X 본문·`is_private` 그대로). Y에 `{"body"}`, `{"body", "is_private": true}` → `409 season_closed`(Y 그대로, ⑦보다 먼저). Y에 `{"is_private": true}` → ⑦에 걸리지 않으면 `200`(본문 그대로), 걸리면 `409 last_visible_answer`(Y 그대로). X에 `{"is_private": true}` → `200`(바뀌는 것 없음). 주인이 S를 다시 열면 그다음 요청부터 X의 `{"body"}`, Y의 `{"body"}`가 `200`이다. 공개 전·공개 후 같다.
- (#353) 보관한 질문의 답(Q-322b): 질문 Q를 주인이 보관한다. Q에 달린 A의 답에 `{"body"}`, `{"is_private": false}`, `{"body", "is_private": true}` → `409 question_archived`(답 그대로). `{"is_private": true}`만 → `200`(이미 나만 보는 답이어도 `200`). 주인이 Q를 다시 보이면 그다음 요청부터 `{"body"}`가 `200`이다. 다시 보관하면 다시 `409 question_archived`다.
- (#353) 지운 질문의 답(Q-322b): 질문 Q를 주인이 지운다. Q에 달린 A의 답에 `{"body"}`, `{"is_private": true}`, `{"is_private": false}` → `409 question_deleted`(답 그대로). 그 답의 `DELETE` → `204`. 거절 뒤 다이어리(`GET /me/diary`)의 그 답 항목은 거절 전과 같다.

## 테스트하지 않는 것

- IP별 요청 제한(로드맵 7).
- 웹이 닉네임을 언제 묻는지(로드맵 6).
