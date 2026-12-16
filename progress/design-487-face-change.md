# 설계 메모 #487 얼굴 바꾸기 (backend-dev, 코드 전)

계약: `contracts/answers.md` (4fa01cf). 닉네임 바꾸기(`set_nickname`, #76 2b)와 같은 방식을 아이콘에 옮긴다.

## 1. 테이블·열·제약·인덱스

- `users.icon_change_tickets integer NOT NULL DEFAULT 1` (ORM 기본값 1 + `server_default`), CHECK `ck_users_icon_change_tickets_nonneg` (`>= 0`). 기존 계정은 모두 1.
- `icon_holds`: `icon_key text`, `user_id uuid`, `release_at timestamptz NOT NULL`.
  - `icon_key`는 기본 키 `pk_icon_holds`로 둔다(NOT NULL + UNIQUE, `nickname_holds`와 같다). 계약은 "UNIQUE"라고 썼는데 PK는 UNIQUE 인덱스를 포함한다. 테스트가 제약 이름 `uq_icon_holds_icon_key`를 찾으면 어긋나니 PM이 확인해 주기 바란다. 아니면 PK 없이 UNIQUE만 두고 행 id를 따로 둘 수 있다(비추: 키가 곧 식별자).
  - CHECK `ck_icon_holds_icon_key_nonempty` (`icon_key <> ''`).
  - FK `fk_icon_holds_user_id_users` → `users.id` `ON DELETE CASCADE`.
  - `ix_icon_holds_user_id`: 둔다. backend.md 3절(FK 열에는 인덱스)이고, 계정 삭제의 CASCADE가 `user_id`로 행을 찾는다. 후보·확인은 PK 인덱스(`icon_key`)를 쓴다.

## 2. 한 비교 키는 한 계정 — 동시성

nickname_holds와 같은 방식이다(`advisory lock` + 한 문장 확인). 행 잠금이나 제약으로는 못 둔다(시각에 따라 달라지는 유일성, backend.md 3절 예외).

- **얻는** 키만 잠근다: `RETI`(기존 상수, 둘째 키 = `_key_number(icon)`). 얻는 곳은 `change_icon`과 `create_profile` 둘이고 둘 다 잠금을 쥔 채 확인·쓰기를 하고 커밋까지 놓지 않는다.
- **떠나는** 키는 잠그지 않는다. 떠나는 키는 한 커밋에서 `users`에서 `icon_holds`로 옮겨 간다. 그 키를 노리는 확인 문장은 한 스냅샷에서 `users`와 `icon_holds`를 함께 보므로 커밋 전이면 지금 아이콘, 커밋 뒤면 잡아 둔 아이콘으로 늘 "쓰임"이다.
- 잠금 순서: 계정 행 `FOR UPDATE`(호출자) → `RETI`(하나만) → 내 `users` 행 UPDATE → `icon_holds` 행(마지막). 한 트랜잭션에서 잠금은 `RETI` 하나라 `create_profile`의 `RETN → RETI` 순서와 부딪치지 않는다.
- 교착 점검:
  - `PUT /me/icon` ↔ `POST /me/profile`(다른 계정, 같은 키): 둘 다 같은 `RETI` 키로 줄 선다. 다른 키는 서로 안 기다린다.
  - `PUT /me/icon` ↔ 계정 삭제: 삭제는 `RETI`를 잡지 않는다. 내가 남의 풀린 `icon_holds` 행을 지우거나 넘겨받을 때 그 계정이 삭제 중이면, 삭제는 (답을 먼저 지운 뒤) 계정 행 CASCADE로 그 행을 잠근다. 나는 그 계정 행이나 답을 잠그지 않고 행을 맨 끝에서만 잡으므로 한쪽이 기다릴 뿐 순환이 없다. 넘겨받아 `user_id`가 내 것으로 바뀐 행은 CASCADE에 안 걸린다.
  - `PUT /me/icon` ↔ 후보 요청: 후보는 잠금 없이 읽기만 한다(후보는 잡아 두지 않는다). 후보가 준 키를 그 사이 남이 가져가도 `PUT`의 확인이 `409 icon_taken`으로 막는다.
  - 같은 계정의 동시 `PUT`·`POST /me/profile`·후보·삭제는 호출자의 계정 행 `FOR UPDATE`로 줄 선다.
- API 밖 직접 쓰기와 부딪치면 PK/UNIQUE 위반이 나고 503이다(닉네임과 같다).

## 3. `PUT /me/icon` 트랜잭션 (서비스 `change_icon`, 요청 제한 없음)

호출자: 로그인 + 계정 행 `FOR UPDATE`(auth `logged_in`)가 세션 조회 포함 기존 쿼리다. 아래는 서비스 안의 쿼리.

1. (API) 닉네임이 NULL이면 `409 profile_required` — `get_nickname`과 같은 1쿼리, 본문 검사보다 앞(1단계). 안 들어가려면 2에 합칠 수 있으나 본문 검사가 닉네임 검사 뒤라 분리한다.
2. 계약 4~6단계는 API에서 `parse_icon`(2·3단계) 뒤 `change_icon` 호출.
3. `RETI` 잠금 `SELECT pg_advisory_xact_lock(...)` — 1쿼리. 새 비교 키가 지금 키와 같으면(4단계) 잠그지 않고 먼저 읽는다: 먼저 `users` 행을 읽어(계정 행이 이미 잠겨 있어 안전) 같으면 잠금 없이 `200`. 이 읽기가 +1쿼리.
4. `_CHECK_SQL` 한 문장(새 스냅샷): `old_key`, `tickets`, `taken`(남의 `users.icon_key = :k` 또는 남의 `icon_holds`에서 `release_at > :now`), `my_hold`. 결과는 내 값과 참·거짓뿐이다. 1쿼리.
5. `UPDATE users SET icon_* = :..., icon_change_tickets = icon_change_tickets - 1 WHERE id = :me AND icon_change_tickets >= 1 RETURNING icon_change_tickets` — 1쿼리. 같은 계정 동시 요청은 호출자의 계정 행 FOR UPDATE로 이미 줄 서고, `WHERE ... >= 1`이 두 번째 안전장치(DB CHECK가 마지막)다. 0행이면 `icon_change_unavailable`(4에서 이미 0이면 5 전에 거절).
6. 잡아 둔 행 한 문장(`nickname_holds`의 `_HOLD_SQL` 사본): `WITH gone AS (DELETE FROM icon_holds WHERE icon_key = :k AND (user_id = :me OR release_at <= :now)) INSERT INTO icon_holds (icon_key, user_id, release_at) VALUES (:old, :me, :release) ON CONFLICT (icon_key) DO UPDATE SET user_id = EXCLUDED.user_id, release_at = EXCLUDED.release_at WHERE icon_holds.user_id = EXCLUDED.user_id OR icon_holds.release_at <= :now RETURNING 1` — 1쿼리. 0행이면 예외 → 503(API 밖 직접 쓰기뿐).
7. `icon_changeable` = (RETURNING 값 >= 1). 커밋은 호출자.

쿼리 수(서비스): 같은 키 `200`은 읽기 1, 바뀌는 `200`은 잠금 1 + 확인 1 + UPDATE 1 + 홀드 1 = 4(+ API의 닉네임 확인 1). `answers` 행은 건드리지 않는다(`author_icon`은 `users`에서 읽는다는 계약).

## 4. `POST /me/icon-candidates`

`_CANDIDATE_SQL`의 두 `NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = c.k)`(표본 가지, `every_key` 가지) 뒤에 같은 모양의 `AND NOT EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = c.k AND h.release_at > :now)`를 더한다(`now` 바인드 +1, 쿼리 수 그대로). 인덱스는 `icon_holds` PK(`icon_key`)의 Index Only Scan x512(표본 가지). 둘째 가지는 지금도 `users` Seq Scan이고 `icon_holds`는 작아(계정당 많아야 이사 횟수만큼, 변경권 1장이라 사실상 계정당 1행) Hash Anti Join에 얹힌다. `EXPLAIN`은 구현 뒤 붙인다(4.1절 측정과 같은 형태로 두 가지 모두).
SELECT 결과는 `k` 열뿐이고 `icon_holds`를 읽어 오지 않고 조건으로만 쓴다. 남의 값이 결과 행에 없다 — 계약 규칙을 지킨다.
`create_profile`의 확인 문장도 `icon_taken`에 `OR EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = :k AND h.user_id <> :me AND h.release_at > :now)`를 더한다. 쿼리 수 그대로. `get_profile`은 `icon_change_tickets` 열을 select에 더한다(쿼리 수 그대로, 장수는 응답에 안 나오고 `icon_changeable`만).

## 5. 마이그레이션

- 번호 `0018`, `down_revision = "0017"`. #481이 `0018_comments`를 먼저 머지하면 이 파일을 `0019_icon_change.py`로 바꾸고 `down_revision = "0018"`로 고친다(머지 순서대로 뒤 PR이 민다. 계약 문장과 같다).
- `SET LOCAL lock_timeout = '2s'`를 올리기·내리기 첫머리에(0014와 같다).
- `ALTER TABLE users ADD COLUMN icon_change_tickets integer NOT NULL DEFAULT 1`: PG 11+에서 상수 기본값은 카탈로그만 바뀌고 테이블을 다시 쓰지 않는다. 대신 ACCESS EXCLUSIVE를 잠깐 잡으므로 `lock_timeout`이 필요하다.
- CHECK는 backend.md 6절대로 `NOT VALID`로 넣고 `VALIDATE CONSTRAINT`를 따로 돌린다(검증은 SHARE UPDATE EXCLUSIVE).
- `icon_holds` 새 표는 잠금 이슈 없음. 일반 `CREATE INDEX`(새 빈 표).
- downgrade: `icon_holds` 표와 열(CHECK 포함)을 지운다. **데이터를 잃는다**(변경권 장수, 잡아 둔 아이콘). 파일 맨 위 주석에 적는다. 내리면 떠난 아이콘이 바로 다른 계정에 열린다.
- 검사: `alembic check`(모델 일치), upgrade/downgrade 왕복.

## 6. 새 공개 이름

계약에 있는 것만: `IconHold`, `User.icon_change_tickets`, `change_icon`, 오류 코드 `icon_change_unavailable`. 그 밖에 만들지 않는다. 나머지는 `_`(`_CHECK_ICON_SQL`, `_HOLD_ICON_SQL`, `_IconHeld` 등). 라우트 처리 함수 이름과 OpenAPI 응답 모델(`{icon, icon_changeable}`)은 규칙 예외·문서 모델이다. `_Profile`에 `icon_changeable` 추가는 비공개 값 객체다. `RETI`는 이미 있는 상수를 재사용한다(주석의 "처음 짓기" 설명만 "처음 짓기·얼굴 바꾸기"로 고친다). 새 공개 이름 요청 없음.

## 7. 행동 이벤트

더하지 않는다(계약에 없음). 로그에는 아이콘 값·비교 키를 남기지 않는다.

## 문서 (같은 커밋)

`docs/architecture/overview.md`(데이터 모델·API), `server/README.md`(있다면), 서비스 모듈 머리말, `docs/engineering/backend.md` 5절 `RETI` 설명 한 줄(제안만, 이 파일은 내 범위 밖이면 PM에게).
