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
db-reviewer 권고 3을 따라 1단계 한 문장에 닉네임·9개 값·`icon_key`·변경권을 함께 읽는다(구현 반영).

1. 내 값 한 문장(RETI 앞, 계정 행이 이미 잠겨 있어 안전). 여기서 끝나는 갈래: 닉네임 없음 `409 profile_required`, 본문 `400 invalid_body`·`invalid_icon`(API가 아닌 서비스가 순서대로 판단), 새 비교 키 = 지금 `icon_key`이면 `200`(저장된 값, 변경권 그대로), 변경권 0이면 `409 icon_change_unavailable`. RETI를 잡지 않는다.
2. `RETI` 잠금(`pg_advisory_xact_lock`, 둘째 키 = 새 비교 키 번호) — 1쿼리.
3. `_TAKEN_SQL` 한 문장(새 스냅샷): 다른 계정의 `users.icon_key = :k` 또는 다른 계정의 `icon_holds`(`release_at > :now`)이면 참. 결과는 참·거짓 하나. 내 잡아 둔 행은 걸리지 않는다.
4. `UPDATE users SET icon_*, icon_change_tickets = icon_change_tickets - 1 WHERE id = :me AND icon_change_tickets >= 1 RETURNING icon_change_tickets` — 같은 계정 동시 요청은 호출자의 계정 행 FOR UPDATE로 이미 줄 서고, `>= 1`이 두 번째 안전장치(DB CHECK가 마지막).
5. 잡아 둔 행 한 문장(`nickname_holds`의 `_HOLD_SQL` 사본, `_HOLD_ICON_SQL`): `WITH gone AS (DELETE ... 새 키의 내 행·풀린 행) INSERT (떠난 키, me, now+30일) ON CONFLICT DO UPDATE WHERE 내 행 또는 풀린 행 RETURNING 1`. 0행이면 예외 → 503(API 밖 직접 쓰기뿐).
6. `icon_changeable` = (RETURNING 값 >= 1). 커밋은 호출자.

장수를 늘리는 나중 경로는 계정 행 잠금이나 원자적 UPDATE를 쓴다(1단계가 장수를 RETI 앞에서 읽기 때문). 주석을 `models.py`와 서비스 머리말에 적었다. 모델 `server_default=text("1")`과 마이그레이션 `DEFAULT 1`은 같은 글자다.

쿼리 수(HTTP 전체: 세션 조회 + 계정 행 잠금 2 포함, 단위 테스트로 고정): 본문 오류·같은 키 200·변경권 0 409 = 3, 남이 쓰는 키 409 = 5(+RETI +확인), 바뀌는 200 = 7(+RETI +확인 +UPDATE +홀드). `GET /me/profile`은 3 그대로.

## 4. `POST /me/icon-candidates`

`_CANDIDATE_SQL`의 두 `NOT EXISTS (SELECT 1 FROM users u WHERE u.icon_key = c.k)`(표본 가지, `every_key` 가지) 뒤에 같은 모양의 `AND NOT EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = c.k AND h.release_at > :now)`를 더한다(`now` 바인드 +1, 쿼리 수 그대로). 인덱스는 `icon_holds` PK(`icon_key`)의 Index Only Scan x512(표본 가지). 둘째 가지는 지금도 `users` Seq Scan이고 `icon_holds`는 작아(계정당 많아야 이사 횟수만큼, 변경권 1장이라 사실상 계정당 1행) Hash Anti Join에 얹힌다. `EXPLAIN`은 구현 뒤 붙인다(4.1절 측정과 같은 형태로 두 가지 모두).
SELECT 결과는 `k` 열뿐이고 `icon_holds`를 읽어 오지 않고 조건으로만 쓴다. 남의 값이 결과 행에 없다 — 계약 규칙을 지킨다.
`create_profile`의 확인 문장도 `icon_taken`에 `OR EXISTS (SELECT 1 FROM icon_holds h WHERE h.icon_key = :k AND h.user_id <> :me AND h.release_at > :now)`를 더한다. 쿼리 수 그대로. `get_profile`은 `icon_change_tickets` 열을 select에 더한다(쿼리 수 그대로, 장수는 응답에 안 나오고 `icon_changeable`만).

## 5. 마이그레이션

- 번호 `0018`, `down_revision = "0017"`. #481이 `0018_comments`를 먼저 머지하면 이 파일을 `0019_icon_change.py`로 바꾸고 `down_revision = "0018"`로 고친다(머지 순서대로 뒤 PR이 민다. 계약 문장과 같다).
- 올리기·내리기 첫머리: `SET LOCAL lock_timeout = '2s'; LOCK TABLE users IN ACCESS EXCLUSIVE MODE`(0014·0017과 같다. db-reviewer 지적 1).
- `ALTER TABLE users ADD COLUMN icon_change_tickets integer NOT NULL DEFAULT 1, ADD CONSTRAINT ck_users_icon_change_tickets_nonneg CHECK (icon_change_tickets >= 0)`: PG 11+에서 상수 기본값은 표를 다시 쓰지 않는다.
- CHECK는 **바로 검증하는 CHECK**로 넣는다(backend.md 6절의 예외, 0010과 같은 이유). 처음 메모의 "NOT VALID → VALIDATE는 SHARE UPDATE EXCLUSIVE" 설명은 틀렸다: `env.py`가 마이그레이션 전체를 한 트랜잭션으로 돌리므로 ACCESS EXCLUSIVE를 쥔 채라 나눠도 잠금 시간이 줄지 않는다. 모든 행이 기본값 1이라 검증은 한 번 읽기다.
- `icon_holds`: 새 빈 표(PK `pk_icon_holds`, CHECK `ck_icon_holds_icon_key_nonempty`, FK `fk_icon_holds_user_id_users` ON DELETE CASCADE)와 일반 `CREATE INDEX ix_icon_holds_user_id`.
- downgrade: 같은 lock_timeout + LOCK TABLE users 뒤 인덱스 → 표 → 제약·열 순서로 지운다. **데이터를 잃는다**(변경권 장수, 잡아 둔 아이콘). 파일 머리에 적었다.
- 배포 순서: 마이그레이션(0018) 먼저 → 새 코드. 파일 머리에 적었다.
- 검사: `alembic check`(모델 일치), upgrade/downgrade 왕복.

## 6. 새 공개 이름

계약에 있는 것만: `IconHold`, `User.icon_change_tickets`, `change_icon`, 오류 코드 `icon_change_unavailable`. 그 밖에 만들지 않는다. 나머지는 `_`(`_CHECK_ICON_SQL`, `_HOLD_ICON_SQL`, `_IconHeld` 등). 라우트 처리 함수 이름과 OpenAPI 응답 모델(`{icon, icon_changeable}`)은 규칙 예외·문서 모델이다. `_Profile`에 `icon_changeable` 추가는 비공개 값 객체다. `RETI`는 이미 있는 상수를 재사용한다(주석의 "처음 짓기" 설명만 "처음 짓기·얼굴 바꾸기"로 고친다). 새 공개 이름 요청 없음.

## 7. 행동 이벤트

더하지 않는다(계약에 없음). 로그에는 아이콘 값·비교 키를 남기지 않는다.

## 문서 (같은 커밋)

`docs/architecture/overview.md`(데이터 모델·API), `server/README.md`(있다면), 서비스 모듈 머리말, `docs/engineering/backend.md` 5절 `RETI` 설명 한 줄(제안만, 이 파일은 내 범위 밖이면 PM에게).

## db-reviewer(설계)

판정 "고칠 것" → 반영 결과:

1. 마이그레이션 첫머리 `SET LOCAL lock_timeout = '2s'; LOCK TABLE users IN ACCESS EXCLUSIVE MODE`, 올리기·내리기 모두. 내리기는 인덱스 → 표 → 제약·열. 번호 0018(#481이 먼저 머지되면 0019), 데이터를 잃는 내리기, 배포 순서(마이그레이션 → 새 코드)를 파일 머리에 적었다. 반영함.
2. "NOT VALID → VALIDATE" 설명 정정(5절). 바로 검증하는 CHECK, backend.md 6절의 예외(0010 머리말과 같다). 반영함.
3. 낮은 권고 전부 따름: 1단계에 9개 값·`icon_key`·장수를 함께 읽어 같은 키 200·변경권 0 409는 RETI 없이 끝낸다. RETI 뒤 확인 문장에는 `taken`만 둔다. 장수를 늘리는 나중 경로는 계정 행 잠금이나 원자적 UPDATE를 쓴다는 주석(`models.py`, 서비스 머리말). 모델 `server_default=text("1")`과 마이그레이션 `DEFAULT 1`은 같은 글자.

## EXPLAIN (구현 뒤)

2026-12-17, 로컬 Postgres, 별도 빈 DB에 `users` 100,000행(표본 가지) 또는 380,160행(둘째 가지, 모든 키가 쓰임) + `icon_holds` 20,000행(풀리지 않음). `EXPLAIN (ANALYZE, BUFFERS)`.

- `_TAKEN_SQL`(PUT 확인 문장): `InitPlan`의 `Index Scan using uq_users_icon_key`(buffers 3) + `Index Scan using pk_icon_holds`(buffers 2). 실행 0.03 ms. Seq Scan 없음.
- `_HOLD_ICON_SQL`(잡아 둔 행): `Index Scan using pk_icon_holds`(DELETE CTE) + `Insert ... ON CONFLICT` 중재자 `pk_icon_holds`. 실행 0.25 ms(FK 트리거 0.09 ms 포함). Seq Scan 없음.
- `_CANDIDATE_SQL` 표본 가지(users 100,000행): 표본 512개 중 8개가 차는 곳까지 `Nested Loop Anti Join` 둘. `Index Scan using pk_icon_holds`(`icon_key = c.k`, 필터 `release_at > now`)와 `Index Only Scan using uq_users_icon_key`가 키마다 한 번씩. 둘째 가지는 `One-Time Filter`로 실행 안 됨. 실행 0.22 ms.
- `_CANDIDATE_SQL` 둘째 가지(380,160행 모두 쓰임, 최악): `users` Seq Scan(380,160행) + `Hash Anti Join`에 `icon_holds` Seq Scan(20,000행, 1.3 ms)이 `Hash Anti Join` 하나로 더해졌다. 임시 파일 약 9.6 MB, 실행 462 ms. backend.md 4.1절 측정(0.5–1.1 s)과 같은 모양이고 `icon_holds`가 더한 것은 약 3 ms. 이유: 쓰인 키가 98.5% 넘을 때만 타는 가지이고 계획이 그대로다. `icon_holds`는 계정당 많아야 이사 횟수만큼(변경권 1장이면 사실상 1행)이라 실제로는 이보다 훨씬 작다.

## 닉네임 변경권 (12-17 대표 결정, 계약 9a0d6cf) — 설계, 코드 전

닉네임 바꾸기도 변경권 1장이다(`PUT /me/nickname`). 30일 제한·되돌리기·"모양만 바꾸기는 세지 않음"이 없어진다. 떠난 이름을 30일 잡아 두는 것(`nickname_holds`)은 그대로다. 코드는 test-designer의 인수 테스트 뒤에 고친다.

### 1. 마이그레이션 0018에 함께
- 올리기(같은 `users` ACCESS EXCLUSIVE 잠금 아래, 한 문장): `ALTER TABLE users DROP CONSTRAINT ck_users_nickname_changed_at_requires_nickname, DROP COLUMN nickname_changed_at, ADD COLUMN nickname_change_tickets integer NOT NULL DEFAULT 1, ADD CONSTRAINT ck_users_nickname_change_tickets_nonneg CHECK (nickname_change_tickets >= 0)`. `icon_change_tickets`와 같은 문장에 둘 수 있다. 기존 계정은 모두 1장(대표: 운영 데이터 없음). `nickname_changed_at`의 값은 사라진다.
- 내리기(같은 잠금, 인덱스 → 표 → 제약·열 순서 그대로, 뒤에): `nickname_changed_at timestamptz` NULL 열과 CHECK `ck_users_nickname_changed_at_requires_nickname`(`nickname IS NOT NULL OR nickname_changed_at IS NULL`)를 다시 만들고 `nickname_change_tickets`를 지운다. 값은 되살리지 않는다(모두 NULL이라 CHECK가 바로 통과). 변경권 장수와 잡아 둔 이름 외에 바꾼 시각도 잃는다. 파일 머리 설명에 더한다.
- 위험: backend.md 6절은 열 삭제를 "코드에서 먼저 안 쓰게 하고 다음 릴리즈"로 한다. 이번엔 한 마이그레이션에서 지운다(운영 배포가 아직 없고 계약이 그렇게 정했다, 0017과 같은 사정). 배포하면 0018 → 새 코드를 잇달아 한다. 그 사이 옛 코드가 `nickname_changed_at`을 읽으면 `GET /me/profile`·`PUT /me/nickname`이 503이다. 파일 머리에 적는다.
- 모델: `User.nickname_changed_at`과 CHECK `nickname_changed_at_requires_nickname`을 지우고 `nickname_change_tickets`(`default=1`, `server_default=text("1")`, CHECK `nickname_change_tickets_nonneg`)를 더한다. `alembic check` 일치.

### 2. `set_nickname` 새 흐름 (계정 행 FOR UPDATE는 호출자)
1. 내 값 한 문장(RETN 앞): `nickname`, `nickname_key`, `nickname_change_tickets`. 여기서 끝나는 갈래: 닉네임 없음 `409 profile_required`, 본문 오류, **정리한 값이 지금 `nickname`과 글자까지 같으면 `200`**(변경권 0장이어도, 아무것도 안 바뀜), 변경권 0이면 `409 nickname_change_unavailable`. RETN을 잡지 않는다.
2. 새 키가 지금 키와 다르면 `RETN`(새 키) → `taken` 확인 한 문장(다른 계정의 지금 키, 다른 계정의 풀리지 않은 잡아 둔 이름. 내 잡아 둔 이름은 걸리지 않음) → `nickname_taken`이면 끝.
   새 키가 지금 키와 같으면(대소문자·띄어쓰기만 바뀜, 변경권은 씀) 새 키를 얻지 않으므로 RETN도 확인 문장도 없다. 지금 키는 이미 내 것이다.
3. 쓰기: `UPDATE users SET nickname, nickname_key, nickname_change_tickets = nickname_change_tickets - 1 WHERE id = :me AND nickname_change_tickets >= 1 RETURNING nickname_change_tickets`(0행이면 `nickname_change_unavailable`, 계정 행 잠금 아래에서는 오지 않는 안전장치), `UPDATE answers SET author_nickname`, 키가 바뀌었을 때만 `nickname_holds` 한 문장(`_HOLD_SQL` 그대로: 새 키의 내 행·풀린 행을 지우고 떠난 키를 `clock() + 30일`로 upsert). 순서와 잠금 순서(계정 행 → RETN → users → answers → nickname_holds)는 그대로다.
4. 응답 `{nickname, nickname_changeable: tickets_after >= 1}`. 같은 글자 200은 저장된 값과 `tickets >= 1`. 행동 이벤트 `nickname_set`은 실제로 바뀐 `200`만(같은 글자 200은 남기지 않음, 계약 events-and-logs). 그래서 서비스가 "바뀌었나"를 결과에 담는다.
- 쿼리 수(HTTP 전체: 세션 + 계정 행 잠금 2 포함. 지금은 센 바꾸기 7, 같은 키 6, 거절 4, 본문 400 3):
  - 같은 글자 200: 3
  - 변경권 0 409 / 닉네임 없음 / 본문·닉네임 400: 3
  - `nickname_taken` 409: 5 (읽기, RETN, 확인)
  - 바뀌는 200, 같은 키(모양만): 5 (읽기, users UPDATE, answers UPDATE)
  - 바뀌는 200, 다른 키: 8 (읽기, RETN, 확인, users, answers, 홀드). 지금 7에서 읽기 문장 하나 늘었다(읽기와 확인을 둘로 나눴다). 계약에 숫자 상한은 없고 인수 테스트의 상한 8 안이다(아래 정정).
  - 정정(db-reviewer): "계약의 PUT 쿼리 상한은 8"은 틀렸다. 계약 `PUT /me/nickname`에 숫자 상한은 없다(8은 다른 엔드포인트). PM 결정: 계약에 상한을 더하지 않고, 인수 `test_nickname_query_counts.py`의 상한 8이 지킨다. 읽기와 확인을 합치지 않는다. 구현 뒤 실제 수는 위 표와 같다(단위 `test_nickname_query_count_internals.py`가 정확한 값으로 고정).

### 3. 없어지는 코드, 공개 이름
- 지우는 것: `NicknameChangeTooSoon`(공개 클래스), `_changeable_at`, `_CHANGE_INTERVAL`(`_HOLD_DAYS`만 남음), `_Profile.changeable_at`, `_CHECK_SQL`의 `same_key`·`my_hold`·`changed_at`(이제 `taken`만), 되돌리기 분기, API의 `nickname_change_too_soon` 코드·`nickname_changeable_at` 응답 필드·OpenAPI 모델 필드, `test_icon_change_internals.py`의 `_HOLD_DAYS == _CHANGE_INTERVAL` 대조.
- 공개 이름 변화(계약 "공개 이름" 줄에 PM이 적을 것): 
  - 없어짐: `NicknameChangeTooSoon`, `User.nickname_changed_at`, 오류 코드 `nickname_change_too_soon`, `GET /me/profile`의 `nickname_changeable_at`.
  - 새로 필요: `User.nickname_change_tickets`(계약에 있음), 오류 코드 `nickname_change_unavailable`(계약에 있음), 서비스의 `NicknameChangeUnavailable`(`NicknameChangeTooSoon`을 대신하는 공개 클래스. 계약 공개 이름 줄에 없으면 `_` 이름으로 바꾸거나 PM이 적는다. 나는 `_NicknameChangeUnavailable`로 가겠다). `set_nickname` 반환형은 `str`에서 `_NicknameChanged`(닉네임, 바뀌었나, changeable)로 바뀐다. 시그니처가 바뀌는 `get_profile`(`nickname_changeable`).
- 웹: `GET /me/profile`의 `nickname_changeable_at` → `nickname_changeable`, 오류 코드, `PUT /me/nickname` 응답 `{nickname, nickname_changeable}`이 바뀌므로 frontend-dev 몫(생성 타입, 가짜 API).
- 문서: `docs/architecture/overview.md`의 바꾸기 규칙 문단과 `nickname_holds`·`users` 설명, `server/README.md`의 `PUT /me/nickname` 예시(`nickname_change_too_soon`)를 같은 커밋에서 고친다. 기존 단위 테스트(`test_nickname_query_count_internals.py`, `test_openapi.py`, `test_answering_internals.py`의 코드 표)도 고친다.

### 4. 동시성
- 같은 계정의 동시 요청: 호출자의 계정 행 FOR UPDATE로 줄 선다. 뒤 요청의 1단계 읽기가 앞 요청의 커밋(장수 0, 새 닉네임)을 본다. 그래서 다른 글자는 `409 nickname_change_unavailable`, 같은 글자 재전송은 새 닉네임과 글자까지 같아 `200`(변경권 그대로)이다. 응답은 `200`·`409`뿐이다. `UPDATE ... WHERE nickname_change_tickets >= 1`이 두 번째 안전장치, DB CHECK가 마지막이다. 장수를 늘리는 나중 경로는 계정 행을 잠그거나 원자적 UPDATE(1단계가 장수를 RETN 앞에서 읽는다).
- 다른 계정이 같은 새 키: 둘 다 새 키의 `RETN`으로 줄 선다. 먼저 커밋한 쪽이 `users.nickname_key`를 가진다. 뒤 요청의 확인 문장(RETN 뒤 새 스냅샷)이 그것을 보고 `409 nickname_taken`이다. 계정 A가 키 K를 떠나는 요청과 B가 K를 얻는 요청: 떠나는 키는 잠그지 않는다(한 커밋에서 users → nickname_holds로 옮겨 가 어느 스냅샷에서도 "쓰임"). 변하지 않는다.
- 모양만 바꾸는 요청(같은 키)은 RETN을 잡지 않는다. 같은 키를 노리는 다른 계정의 요청은 이미 지금 키로 "쓰임"을 본다.
