# #737 질문 보태기 서버 설계 메모 (backend-dev, 2026-12-24)

계약: `seasons.md` "질문 보태기 (#737)", `answers.md` "질문 보태기 (#737)", `accounts-delete.md` 3a. 코드는 아직 없다. db-reviewer 승인 뒤에 구현한다.
데이터 가정: 시즌 1만, 질문 30만(시즌당 평균 30, 보탠 질문 약 10%), 답 300만, 계정 수만. `loadtest/seed.py`는 시즌 1개용이라 EXPLAIN용 데이터는 `generate_series` 스크립트(레포 밖)로 만든다.

## 1. 테이블, 제약, 인덱스, 마이그레이션 0022

현재 최신은 0021. 새 리비전 `0022_question_contribute`.

| 대상 | 내용 | 이유 |
|---|---|---|
| `questions.added_by_user_id uuid NULL` | FK `users.id` `ON DELETE SET NULL` | 계정 삭제 뒤에도 답 있는 질문은 남는다 |
| CHECK `ck_questions_added_by_before_reveal` | `added_by_user_id IS NULL OR answer_phase = 'before_reveal'` | 규칙은 DB도 막는다 |
| 인덱스 `ix_questions_added_by_user_id` | `(added_by_user_id) WHERE added_by_user_id IS NOT NULL` (부분) | 아래 |

- 인덱스가 쓰이는 곳은 둘이다. (a) 계정 행을 지울 때 FK `SET NULL`이 `UPDATE questions ... WHERE added_by_user_id = $1`을 낸다. 인덱스가 없으면 질문 30만 행 전체 읽기다. (b) 계정 삭제 3a가 그 계정의 보탠 질문을 찾는다.
- 부분 인덱스로 하는 이유: 질문의 90% 이상은 `NULL`이다. 전체 인덱스는 거의 쓸모없는 항목을 담는다. `=` 조건은 `IS NOT NULL`을 함의하므로 FK 문장(바인드 값)도 이 인덱스를 쓸 수 있어야 한다. `plan_cache_mode=force_generic_plan`으로 EXPLAIN해 확인한다. 안 쓰이면 전체 인덱스로 바꾼다. db-reviewer가 정해 달라.
- 시즌별로 보탠 질문을 찾는 쿼리(요약)는 `uq_questions_season_id_position`으로 시즌 질문 200행 이하를 읽는다. 인덱스를 더 두지 않는다.
- 마이그레이션 단계(db-reviewer 12-24 반영, 한 트랜잭션): `SET LOCAL lock_timeout='2s'` → `LOCK TABLE questions IN ACCESS EXCLUSIVE MODE` → `LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`(questions 먼저: 계정 삭제가 questions → users 순이라 교착을 피한다. users는 AE로 잡지 않는다) → `ADD COLUMN`(상수 `NULL`, 표를 다시 쓰지 않음) → FK `NOT VALID` → CHECK `NOT VALID` → `VALIDATE CONSTRAINT` 둘 → `CREATE INDEX`. 운영 데이터가 있다(배포가 12-21·12-22에 돌았다). 30만 행에서 올리기 약 65ms를 쟀으므로 `CONCURRENTLY`는 쓰지 않는다.
- downgrade: 첫머리에서 같은 잠금(같은 순서)을 잡고 `SELECT count(*) FROM questions WHERE added_by_user_id IS NOT NULL`이 0이 아니면 `RuntimeError`(개수만 담음). 아무것도 바꾸지 않는다. 0이면 인덱스, CHECK, FK, 열 순으로 지운다. `--sql` 모드는 0016처럼 거부.
- 배포 순서: 0022 먼저, 새 코드는 나중(옛 코드는 새 열을 모른다).
- 모델은 `app/db/models.py`에 같은 이름으로 쓴다(`alembic check` 차이 없음).

## 2. 엔드포인트별 트랜잭션, 잠금, 쿼리 수

잠금은 시즌 행 `FOR UPDATE` 하나다. 답 작성은 `FOR KEY SHARE`라 `FOR UPDATE`와 충돌한다(앞뒤로 줄 선다). `FOR NO KEY UPDATE`는 `KEY SHARE`와 충돌하지 않아 쓰지 않는다. 시즌 주인 관리 요청도 `FOR UPDATE`다. 한 트랜잭션에서 잠금은 시즌 행 하나라 교착이 없다(답 작성은 RETA → 행 `KEY SHARE`, 보태기는 행만 잡는다. 순환 없음).

잠근 문장과 읽는 문장은 나눈다(backend.md 5절, READ COMMITTED 새 스냅샷).

| 요청 | 문장 | 수 |
|---|---|---|
| `POST /invites/{code}/questions` | ①②인증(세션, 계정 행) ③코드로 시즌을 찾으며 잠금(`WHERE invite_code=… AND _open_to(viewer) AND deleted_at IS NULL FOR UPDATE`. 찾기와 잠금을 한 문장으로 합침) ④참여자 판정 `EXISTS`(보는 계정의 보이는 답) ⑤시즌 질문 행 읽기(id, position, text, state, answer_phase, zone. 200행 이하) ⑥뒤 자리 밀기 `UPDATE … unnest`(필요할 때만) ⑦`INSERT` | 7 (상한 8) |
| `PATCH /invites/{code}/questions/{id}` | ①② ③잠금 ④질문 행 읽기(`added_by_user_id` 포함) ⑤답 있음 `EXISTS(question_id = $1)` ⑥자리 밀기(구역이 바뀔 때만) ⑦`UPDATE` 한 문장(글·구역·자리) | 7 |
| `DELETE /invites/{code}/questions/{id}` | ①② ③잠금 ④질문 행 읽기 ⑤답 있음 ⑥`DELETE` ⑦남은 행 자리 다시 매기기(`unnest` UPDATE) | 7 |
| `GET /invites/{code}/summary` | 지금과 같다(질문 읽기 + `_viewer_facts` 한 문장). 새 키는 `_viewer_facts` UNION에 가지(`kind='qadd'`) 하나를 더해 얻는다. `can_contribute`는 이미 읽은 값(주인 여부, 참여자, `reveal_at`, `closed_at`, `clock()`)으로 계산한다 | 지금 수 그대로 (상한 8) |
| `GET /seasons/{id}`, `GET /seasons` | `_question_rows(flags=True)`의 선택 목록에 `added_by_nickname` 스칼라 하위 질의를 더한다 | 지금 수 그대로 |
| 계정 삭제 | 아래 3절. 최대 4문장 | 계약 상한 5 |

- 순서: 계약 검사 순서를 그대로 지킨다. 본문 검사(JSON, 키 묶음)는 DB 없이 하므로 ③ 앞에서 계산해 두되 오류는 `404`가 이긴 뒤에 낸다. 글 규칙, 욕설 거르기, 비교 키는 메모리 안 계산이라 잠금 전에 미리 계산하고 응답 순서만 지킨다(잠금 시간 최소화).
- 같은 글: 비교 키는 파이썬 함수(`rules.question_text_key`)라 ⑤에서 읽은 보이는 공개 전 질문 글(공개일 질문은 비교하지 않음)에 서버가 적용한다. SQL은 질문 행 읽기 하나뿐이다(질문 200행 x 최대 200자 = 약 40KB가 상한, 보통 2KB 이하).
- 30개 상한과 200행 상한: ⑤의 행으로 파이썬에서 센다(보이는 공개 전 개수, `max(position)`). 잠근 뒤 읽으므로 동시 보태기가 정확히 한 건만 통과한다. 별도 집계 문장은 필요 없다(계약 상한 안).
- 자리 계산은 `add_question`이 쓰는 `_inserted_at_zone_end`, `_numbered`, `_renumber`를 그대로 쓴다. UNIQUE `(season_id, position)`은 `DEFERRABLE INITIALLY IMMEDIATE`라 한 문장 UPDATE가 겹쳐도 된다.
- 참여자 판정: seasons는 answers를 import할 수 없다(방향 `answers → seasons`). 같은 판정(`rules.is_participant`)의 SQL 사본을 seasons에 `_` 이름으로 두고, 단위 테스트가 DB로 `answers.rules.is_participant`와 같은지 묶는다(backend.md 0절 "규칙의 사본").

## 2a. 엔드포인트별 문장 목록 (계약 "성능" 숫자 안)

보태기 세 엔드포인트. 잠금 아래 문장은 "잠금 아래" 칸으로 센다(상한: 참여자 EXISTS 1, 글 읽기 1, 집계 1, 자리 만들기·넣기 2 이하). 잠금 아래에서 바깥 호출은 없다. 글 규칙·욕설 거르기·비교 키는 잠금 전에 메모리에서 계산한다.

| 엔드포인트 | 잠금 전 | 시즌 잠금 | 잠금 아래 | 합계 (상한 8) |
|---|---|---|---|---|
| POST | 세션, 계정 행 (2) | 시즌 찾기+`FOR UPDATE` (1) | 참여자 `EXISTS`, 질문 행 읽기(글+수+최대 `position`을 한 문장으로 합침. 계약의 3문장을 1문장으로), 자리 밀기 `UPDATE`(필요할 때), `INSERT` (최대 4) | 7 |
| PATCH | 2 | 1 | 질문 행 읽기, 답 있음 `EXISTS(question_id=$1)`, `UPDATE`(글·구역·자리, 한 문장), 자리 밀기(구역이 바뀔 때) (최대 4) | 7 |
| DELETE | 2 | 1 | 질문 행 읽기, 답 있음 `EXISTS`, `DELETE`, 남은 행 다시 매기기 (4) | 7 |
| GET summary | 지금 그대로 | 없음 | 없음 | 지금 그대로. 보탠 질문 0개든 29개든 같다 |
| GET `/seasons/{id}`, `/seasons` | 지금 그대로 | | | 지금 그대로. 스칼라 하위 질의라 문장이 늘지 않는다 |
| GET `/invites/{code}` | | | | 바뀌지 않는다(보탠 사람을 읽지 않는다) |

N+1 판정(S1 대 S2): 문장 목록이 질문 수와 상관없는 고정 문장이라 같다. 30개 질문 시즌에서도 `added_by_nickname`은 같은 문장 안 하위 질의다.

## 2b. 인덱스 후보 4개 판단

| 후보 | 판단 | 이유와 확인 |
|---|---|---|
| `questions(added_by_user_id)` 부분 인덱스 | **만든다** | 1절. FK `SET NULL`과 3a 잠금 문장이 쓴다. generic plan EXPLAIN으로 FK 문장이 쓰는지 확인 |
| `answers(question_id)` 존재 판정 | **새 인덱스 없음** | `UNIQUE(question_id, user_id)`가 앞 열 `question_id`로 덮는다. `EXISTS`는 Index Only Scan `LIMIT 1`이다(`has_answers`가 이미 쓰는 길). EXPLAIN으로 확인 |
| 참여자 `EXISTS`용 `answers(user_id, …)` | **새 인덱스 없음(측정 뒤 재검토)** | 지금 `ix_answers_user_id`에서 계정의 답(수십~수천 행)을 읽어 질문을 `pk`로 조인하거나, 시즌 질문 200행 이하에서 `uq_answers(question_id,user_id)`를 찌른다. 둘 다 시즌·계정 하나 범위다. `answers`는 공개일에 쓰기가 몰리는 표라 인덱스를 늘리면 쓰기 비용이 든다. 답 5천 개 계정으로 측정해 느리면(db-reviewer가 정한 시간 기준) `(user_id, question_id) INCLUDE (is_private)`를 다시 논의 |
| `UNIQUE(season_id, position)` | **충분** | 시즌 질문 200행 이하를 이 인덱스로 읽는다. 같은 글 비교(파이썬)와 30개 셈(파이썬)에 다른 인덱스가 없어도 된다 |

EXPLAIN 판정: 문장마다 시즌 하나 범위 밖의 Seq Scan이 없다(`questions`·`answers`·`users` 전체 읽기 없음). 공개일 부하 데이터에서도 한 번 돌린다.

### "답 있음", "내 것", "locked"를 질문 수와 상관없이 한 번에 얻는 모양

SeasonDetail(주인 전용): 질문 행을 읽는 문장 안에서 질문마다 `EXISTS(SELECT 1 FROM answers a WHERE a.question_id = q.id) AS has_answers`(지금과 같다)와 `(SELECT u.nickname FROM users u WHERE u.id = q.added_by_user_id) AS added_by_nickname`. 조인이 아니라 스칼라 하위 질의로 쓴다. 이유: `GET /seasons`는 여러 시즌의 질문을 한 번에 읽어, 플래너가 `users` 전체를 해시 조인할 위험을 없앤다. 하위 질의는 항상 `pk_users` 한 행 조회이고 `NULL` 키는 바로 끝난다.

Summary(볼 수 있는 계정만, `where(viewable)`로 닉네임이 새지 않게 막는다):

```sql
SELECT 'qadd' AS kind, q.id AS question_id,
       CASE WHEN q.added_by_user_id = :viewer
            THEN EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.id) END AS hidden,   -- locked
       (SELECT u.nickname FROM users u WHERE u.id = q.added_by_user_id) AS nickname,
       ..., (q.added_by_user_id = :viewer) AS is_me
FROM questions q
WHERE q.season_id = :sid AND q.added_by_user_id IS NOT NULL AND (<viewable>)
```

- 보탠 질문마다 한 행이다(보탠 질문이 아니거나 `SET NULL`된 질문은 행이 없어 `null`, `false`, `null`이 된다). `CASE`가 보는 계정이 보탠 사람이 아니면 `EXISTS`를 계산하지 않고 `NULL`을 낸다. 그래서 결과 행에도 실행 계획에도 남의 질문의 답 있음 값이 없다(새지 않는 것 판정 1).
- `has_mine`은 지금 `mine` 가지 그대로다. 답 수는 어디에도 만들지 않는다. 답 본문 열은 읽지 않는다.

## 3. 계정 삭제 3a (`app/features/accounts/service.py`의 `_erase_account`)

교착 위험: 삭제 요청 B가 "보탠 시즌 S3 잠금 → 내가 주인인 S2 지우기"를 하고, 다른 삭제 요청 A가 "S2 잠금 → S3 잠금"을 하면 순환한다. 그래서 시즌 행 잠금은 **내가 주인인 시즌과 내가 보탠 시즌을 합쳐** 한 문장으로, id 오름차순으로 잡는다.

잠금 순서: 계정 행(호출자) → RETR → 내가 주인인 시즌 RETA(키순, 지금과 같음) → **시즌 행 `FOR UPDATE`(주인 ∪ 보탠, id 순)** → 데이터 행.

| # | 문장 | 비고 |
|---|---|---|
| 1 | 시즌 행 잠금: `SELECT id FROM seasons WHERE id = ANY(array(SELECT unnest(:owned) UNION SELECT season_id FROM questions WHERE added_by_user_id = :u)) ORDER BY id FOR UPDATE` (`IN (하위 질의)` 모양은 보탠 질문이 많은 계정에서 Seq Scan이 나와 `ANY(array(...))`로 쓴다) | `:owned`는 지금 `_lock_seasons`가 이미 읽은 주인 시즌 id. 새 문장 없이 보탠 시즌 찾기와 잠금을 한 문장에 합침. 성공 1(내 답 지우기) 앞에 둔다 |
| 2 | 성공 1(내 답 지움) 뒤 판정 읽기: `WITH mine AS (보탠 질문 id, season_id, state, answer_phase), vis AS (`season_id = ANY(array(SELECT DISTINCT season_id FROM mine))`인 시즌별 보이는 공개 전 질문 수, GROUP BY) SELECT m.*, EXISTS(답) AS has_answers, v.n FROM mine m LEFT JOIN vis v` | 답 있음은 남의 답만 남아 있다. 개수 없음. 파이썬이 남길 것과 지울 것을 가른다 |
| 3 | `DELETE FROM questions WHERE id = ANY(:ids)` | 지울 것이 없으면 보내지 않음 |
| 4 | 영향받은 시즌 전체를 `row_number() OVER (PARTITION BY season_id ORDER BY position)`로 한 문장에 다시 매김. 바깥 `questions q`에도 `AND q.season_id = ANY(:sids)`를 둔다 | 지울 것이 없으면 보내지 않음 |

3a 단계는 최대 4문장(계약 상한 5)이고 대상 질문 수·시즌 수와 상관없다. 보탠 질문이 없는 계정은 1(잠금)과 2만 보낸다(1은 주인 시즌이 없으면 보내지 않는다). 시즌 행 잠금은 `FOR UPDATE`다.
계정 행을 지울 때 FK가 남은 보탠 질문의 `added_by_user_id`를 `NULL`로 만든다(부분 인덱스 사용 확인 필요).

## 4. 욕설 거르기와 import 경계

- 계약은 "`app.features.accounts`의 함수를 다시 쓴다"고 한다. 그런데 기능 방향은 `accounts → … → seasons`라서 **seasons가 accounts를 import하면 `lint-imports`가 막는다**. 해결 안: accounts에 계약이 이름 지은 `profanity_problem(raw: str) -> bool`을 만들고(`__init__`에서 내보냄), `app.main`이 `SeasonDeps`에 주입한다(`people_count`와 같은 방식). 낱말 목록·판정 코드는 한 벌만 남는다. 다른 안(목록 로더를 `app/core`로 옮기기)은 큰 이동이라 권하지 않는다.
- `profanity_problem`: `clean_nickname`(1–4) 뒤 U+0020으로 나눠 낱말마다 `nickname_key_of` → 기존 `_profanity_hit`. 사칭·금지 글자·길이 규칙은 쓰지 않는다. DB를 보지 않고 걸린 낱말을 기록하지 않는다. 목록 파일은 `_words()`가 이미 시작할 때 읽는다.
- 계정 삭제 3a는 accounts 안에서 끝난다(accounts는 seasons 위라 `Question` 모델만 쓴다. seasons의 새 이름이 필요 없다).

## 5. 새 공개 이름

계약에 있는 것만 만든다: `Question.added_by_user_id`, `contribute_question`, `change_contributed_question`, `delete_contributed_question`(seasons), `profanity_problem`(accounts). 나머지는 모두 `_` 이름이다.
`SeasonDeps.profanity_problem` 필드는 PM이 계약에 올렸다. 오류 코드 `not_contributor`, `contribute_closed`, `question_text_blocked`는 계약에 있다.

## 6. 계약과 부딪친 점 (PM 결정, 계약 커밋 67c61b1e)

1. import 경계: accounts 공개 이름 `profanity_problem(raw: str) -> bool`. `app.main`이 `SeasonDeps.profanity_problem: Callable[[str], bool]`로 넣는다. 참여자 판정은 seasons 안 SQL이고, 단위 테스트가 `answers.rules.is_participant`와 같은지 묶는다. (결정됨)
2. 같은 글 비교는 보이는 공개 전 질문하고만 한다(보태기와 보탠 사람의 고치기 모두). 숨긴 공개일 질문의 글이 새지 않는다. 시즌 주인 경로는 그대로다. (결정됨)
3. 3a: 한 시즌에서 지울 후보가 보이는 공개 전 질문을 모두 차지하면 `position`이 가장 큰 후보 하나를 남긴다. (결정됨)
4. 시즌 지우기 줄(seasons 62줄)은 보탠 질문이 있으면 늘 `others_answered`라는 말에 기댄다. 새 코드를 더하지 않는다.
5. 계약 "보태기의 검사" 상한보다 문장이 적다(글 읽기와 집계를 질문 행 읽기 한 문장으로 합침). 위반이 아니다.

## 7. EXPLAIN을 붙일 쿼리 (테스트 DB, 위 가정 규모, `EXPLAIN (ANALYZE, BUFFERS)`)

1. 시즌 찾기 + `FOR UPDATE` (`uq_seasons_invite_code`).
2. 시즌 질문 행 읽기(contribute·patch·delete용, 200행 시즌과 30행 시즌 둘).
3. 참여자 `EXISTS`: 답 5천 개 계정과 답 3개 계정 둘(`ix_answers_user_id` 시작 vs 질문 `uq_questions_season_id_position` 시작 중 무엇을 고르는지).
4. 답 있음 `EXISTS(question_id = $1)`(`uq_answers_question_id_user_id` Index Only Scan 기대).
5. 자리 밀기·다시 매기기 `UPDATE … unnest`, `INSERT`, `DELETE` 한 행(답 FK `RESTRICT` 확인 포함).
6. `_viewer_facts` UNION 전체(새 `qadd` 가지 포함). 보탠 질문 30개 시즌.
7. `SeasonDetail` 질문 행(스칼라 닉네임 하위 질의 포함). `GET /seasons` 페이지의 `IN` 목록 형태(시즌 100개).
8. 계정 삭제 3a: 보탠 시즌 찾기, 시즌 `ANY(...) ORDER BY id FOR UPDATE`, 보탠 질문 읽기, 마지막 질문 집계, `DELETE … ANY`, `row_number` 다시 매기기. 보탠 질문 300개 계정으로.
9. FK `SET NULL` 문장(`UPDATE questions SET added_by_user_id = NULL WHERE added_by_user_id = $1`)을 `plan_cache_mode=force_generic_plan`으로. 부분 인덱스를 쓰는지.
10. 마이그레이션 0022를 질문 30만 행 DB에서 올리기·내리기: 잠금 시간과 걸린 시간.

## 8. 검사와 테스트 계획

- 단위(`server/tests/unit/`): 참여자 판정 SQL 사본 = `rules.is_participant`, 욕설 거르기(낱말별, 띄어쓰기 회피 허용, 허용 낱말), 자리 계산(구역 끝, 지운 뒤 다시 매김), 3a 판정 표(남기기 1·2, 지우기 3, 둘 다 후보일 때), 쿼리 수(질문 1개 시즌 vs 보탠 29 + 보관 10 + 공개일 3 + 답 1000), 마이그레이션 왕복과 downgrade 거부, 동시성(같은 글 둘, 29개에 둘, 삭제와 답 작성).
- 문서: `docs/architecture/overview.md`(테이블, 엔드포인트), OpenAPI 스냅샷 `tests/unit/test_openapi.py`, `server/README.md` 필요 시. 되돌리기 어려운 선택(보탠 질문 행을 DB에서 지움)은 계약에 이미 대표 승인이 있어 ADR은 쓰지 않는다. PM이 원하면 초안을 쓴다.
- 끝내기 전 검사: `ruff check`, `ruff format --check`, `mypy`, `lint-imports`, `alembic upgrade head` ↔ `downgrade -1` 왕복과 `alembic check`, `pytest`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01HunGVzqBwCaHumecR1a6i5

## 보태기 마감 (12-24 대표 #737 "시즌 만드는 사람이 정하도록") 설계 메모

계약: seasons.md "보태기 마감 정하기 (#737)", answers.md `viewer.contribute_closes_at`. 72시간 고정판을 대체한다.

**열과 마이그레이션 0023** (0022는 고치지 않는다)
- `seasons.contribute_deadline timestamptz NULL`, 기본값 없음. 상수 NULL을 더하는 `ADD COLUMN`이라 표를 다시 쓰지 않는다(메타데이터만 바뀜). 이미 있는 시즌은 모두 `NULL` = "공개 때까지".
- FK·CHECK·인덱스 없음. CHECK는 계약이 금지한다(공개일을 앞당기면 값이 `reveal_at`보다 늦을 수 있다). 인덱스는 필요 없다: 이 열로 시즌을 찾거나 거르는 문장이 없다. 이미 `pk_seasons`·`uq_seasons_invite_code`로 찾은 한 행에서 읽기만 한다.
- 잠금: `seasons`만 ACCESS EXCLUSIVE(`SET LOCAL lock_timeout = '2s'`, 앱의 3초보다 짧게). 문장은 `ADD COLUMN` 하나라 잠금을 쥐는 시간은 밀리초다. 표가 하나라 다른 표와 잠금 순서가 얽히지 않는다. 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다. `CONCURRENTLY`는 필요 없다(인덱스 없음).
- 내리기: `seasons`를 잠그고 `contribute_deadline IS NOT NULL` 시즌을 센다. 하나라도 있으면 실패(개수만 문구에), 아무것도 바꾸지 않는다. 없으면 열을 지운다. `--sql`은 거부(0022와 같다).
- 배포 순서: 0023 먼저 → 새 코드. 옛 코드는 새 열을 모르고 INSERT에서 빠뜨려도 `NULL`이라 계속 돈다.
- 되돌리기: 코드만 되돌려도 안전하다. 열은 남고 옛 코드는 72시간 규칙을 쓴다(정해 둔 값은 그동안 무시). 마이그레이션 내리기는 정한 값이 없을 때만 된다. 기존 데이터는 어느 경로에서도 지우거나 바꾸지 않는다.

**트랜잭션·잠금·경쟁**
- `PUT /seasons/{id}/contribute-closes-at`는 `_open`(시즌 행 `FOR UPDATE` → `clock()` 한 번 → 질문·플래그 읽기) 뒤 `UPDATE seasons SET contribute_deadline`. `reveal-at`·보태기·답 작성과 같은 시즌 행 잠금이라 순서가 선다. 공개일 바꾸기는 `contribute_deadline`을 건드리지 않고(`UPDATE ... SET reveal_at`만), 마감은 읽을 때 `min(deadline, reveal_at)`으로 계산한다. 그래서 두 PUT이 서로의 값을 덮지 않는다(다른 열).
- 보태기·고치기·지우기와 `viewer.can_contribute`는 같은 `contribute_closes_at(reveal_at, contribute_deadline)` 한 함수를 쓴다. 잠근 뒤 읽은 값으로 계산한다.
- 받은 시각 = `reveal_at`이면 `NULL`로 저장한다.

**쿼리와 개수**
- `PUT`: 인증(계약 기준 그대로) + 시즌 `FOR UPDATE` 1 + 질문 읽기 1 + `UPDATE` 1. `reveal-at`과 같다(5 이하). 새 문장 없음.
- `POST /seasons`: `INSERT`에 열 하나가 더해질 뿐. 문장 수 그대로.
- 요약·`GET /seasons`·`GET /seasons/{id}`: 시즌 엔티티·행을 이미 읽으므로 열이 같이 온다. 문장 수 그대로. 답 쪽 요약은 `view_of`에 넘기는 시즌 행 전체를 쓰므로 새 SELECT가 없다.
- EXPLAIN은 새 문장(`UPDATE seasons ... WHERE id = $1`, 시즌 `FOR UPDATE`)만 붙인다. `pk_seasons` Index Scan 기대.

**새 공개 이름**: 계약에 있는 것만. `Season.contribute_deadline`, `change_contribute_closes_at`, `contribute_closes_at(reveal_at, contribute_deadline)`(기존 이름의 인자 바뀜). 나머지는 `_`.
