# 공개일 예약 작업 계약 (얼굴 장식 명단 고정)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정
- 관련 기능(features.json id): `reveal-notify`(문자 단계는 미룸, flows.md C-21. 이 계약으로 `passes`는 바뀌지 않는다)
- 관련 이슈: #173(로드맵 8)
- 근거: `docs/design/flows.md` 0-5절 "얼굴 장식 자격", 6절 "예약 작업이 하는 일", (12-04) Q7-5 "공개 시각의 명단", (12-04) Q6-2 "공개 알림 문자는 보내지 않는다", (12-05) Q6-8
- 기반 계약: `docs/architecture/server-foundation.md` (`app.db`, `app.core.clock`), `contracts/answers.md`(답, 공개 = `clock() >= reveal_at`), `contracts/accounts-delete.md`

## 범위

- 다루는 것: 공개 시각이 지난 시즌마다 얼굴 장식 명단(공개 전 참여자)을 한 번 고정해 저장하는 작업, 그 실행 진입점(`python -m app.jobs.reveal`), 멱등성.
- 다루지 않는 것: 공개 자체(시각 비교라 작업과 상관없이 일어난다, answers 계약), 공개 알림 문자(12-04 Q6-2 미룸), 명단을 API로 주는 필드(flows.md C-63, #76), 장식 자리 순서, 연출 본 기록(C-64), Cloud Run Jobs·Cloud Scheduler 설정(배포 절차서 몫, 대표 승인).

## 용어 (이 계약 안에서)

- **공개 전 참여자**: 시즌 S에서, `created_at < S.reveal_at`이고 보이는 답(`is_private = false`이고 그 답의 질문 상태가 `visible`, `contracts/answers.md` 용어)인 답 행이 작업이 그 시즌을 고정하는 순간에 하나 이상 있는 계정. 시즌 주인도 같은 셈이다(12-15 #420 대표 결정 A "얼굴 장식도 이 기준"). 답 본문은 보지 않는다(행의 `user_id`, `created_at`, `is_private`, 질문 상태만).
- **고정된 시즌**: `roster_fixed_at`이 `NULL`이 아닌 시즌. 고정은 되돌릴 수 없는 공개 표시다. 고정된 시즌은 `clock()`과 상관없이 공개로 본다(아래 "다른 계약에 더하는 것").
- **얼굴 장식 명단**: 시즌 S의 공개 전 참여자 집합을 고정해 둔 것.

## 데이터

- 표 `ornament_rosters`: `season_id`(FK `seasons.id` `ON DELETE CASCADE`), `user_id`(FK `users.id` `ON DELETE CASCADE`), `first_answered_at`(`timestamptz`, NOT NULL: 고정하는 순간 남아 있는 그 계정의 그 시즌 보이는 답 중 `created_at < reveal_at`인 것의 가장 이른 `created_at`(12-15 #420: 더 이른 나만 보는 답·보관한 질문의 답은 보지 않는다). 지웠다가 다시 쓴 사람은 처음 남긴 시각이 아니라 남아 있는 답의 시각이다. flows.md C-63의 "처음 남긴 시각"과 다르다). 기본 키 `(season_id, user_id)`.
- `Season.roster_fixed_at: datetime | None` — 그 시즌의 명단을 고정한 작업의 `clock()` 값. 처음에는 `NULL`. 한 번 정해지면 이 계약의 어떤 동작으로도 바뀌지 않는다.
- 계정 삭제는 `ornament_rosters`의 그 계정 행을 지운다(FK CASCADE). 계정을 지운 사람은 명단에서 빠진다(flows.md 10-D "단체 사진·얼굴 장식의 주인: 빠진다", 12-05 Q6-8). 시즌이 지워지면 그 시즌의 행도 지워진다.
- 마이그레이션 `0014`(리비전 id `"0014"`, `down_revision` `"0013"`, #30의 `0013` 다음. 머지 순서대로 번호를 미뤘다): 위 표와 열을 만든다. 이미 있는 시즌의 `roster_fixed_at`은 `NULL`이다(다음 작업 실행이 고정한다). `downgrade`는 더한 표·열만 지운다. 올리기·내리기 모두 첫머리에 `SET LOCAL lock_timeout = '2s'`(`0012`와 같은 규칙, 앱 `lock_timeout` 3초보다 짧게: 마이그레이션 뒤에 줄 선 `seasons` 읽기가 3초를 넘기지 않게). 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다.

## 인터페이스

### `app.jobs.reveal`

- `@dataclass(frozen=True) class RevealRunResult`: `seasons_fixed: int`(이번 실행에서 `roster_fixed_at`을 정한 시즌 수), `roster_rows: int`(이번 실행에서 넣은 `ornament_rosters` 행 수).
- `async def run_reveal(sessionmaker: async_sessionmaker[AsyncSession], clock: Clock, *, batch_size: int = 100) -> RevealRunResult`
  - `now = clock()`을 실행 시작에 한 번 읽는다. naive면 `ValueError`이고 아무것도 바꾸지 않는다.
  - 대상 시즌: `reveal_at <= now`이고 `roster_fixed_at`이 `NULL`인 모든 시즌(주인 없는 시즌, 열람 범위 `private` 포함). `reveal_at > now`인 시즌은 건드리지 않는다.
  - 시즌마다 한 트랜잭션. 답 작성·답 수정·답 지우기·공개일 바꾸기·"누가" 바꾸기와 같은 시즌 잠금을 잡은 뒤 그 시즌이 아직 고정되지 않았는지 다시 본다(이미 고정됐으면 건드리지 않는다). 그 시즌의 공개 전 참여자마다 `ornament_rosters` 행 하나(`first_answered_at` 위 정의)를 넣고 `roster_fixed_at = now`로 정한다. 공개 전 참여자가 0명이어도 `roster_fixed_at`은 정한다.
  - `batch_size`는 한 번에 가져오는 대상 시즌 수다(1 이상, 아니면 `ValueError`). 결과는 `batch_size`와 상관없이 같다. 한 실행은 대상 시즌이 남지 않을 때까지 돈다.
  - 공개 전 참여자는 그 시즌을 고정하는 트랜잭션의 DB 상태로 판단한다. 그래서 공개 시각 뒤, 고정 전에 계정·답이 지워졌으면 그 계정은 명단에 없다. 공개 시각 뒤에 생긴 답(`created_at >= reveal_at`)은 명단에 넣지 않는다.
  - 한 시즌의 트랜잭션이 DB 오류로 실패하면 그 시즌은 아무것도 바뀌지 않고(`roster_fixed_at` `NULL` 그대로), 예외를 올린다. 이미 끝난 시즌은 그대로 남는다.
- 멱등: 같은 `clock` 값이든 나중 값이든 다시 실행하면 이미 고정한 시즌은 건드리지 않는다(`ornament_rosters` 행, `roster_fixed_at` 그대로). 두 번째 실행의 `seasons_fixed`는 그사이 새로 공개 시각이 지난 시즌 수다.
- 동시성: `run_reveal`이 동시에 여러 번 돌아도(Cloud Scheduler 재시도, 겹친 실행) 시즌마다 `roster_fixed_at`은 한 번만 정해지고 명단 행이 겹치거나 빠지지 않는다. 동시에 돈 실행들의 `seasons_fixed` 합은 대상 시즌 수와 같다. 동시 실행 때문에 예외가 나지 않는다.
- 답 작성·수정·삭제는 명단을 고정한 뒤에도 받는다(12-10 대표 결정 A, #173). 명단은 고정한 시점의 DB 상태의 함수이고(`roster_fixed_at`과 함께 한 번 정해진다), 고정 뒤의 쓰기는 명단 행과 `roster_fixed_at`을 바꾸지 않는다. 모든 쓰기는 같은 시즌 잠금 아래에서 하므로 각 쓰기는 고정의 앞이나 뒤 중 하나에 일어난 것처럼 끝난다. 어느 쓰기도 `503`이 아니다(판정, 모두 끝난 뒤):
  - `POST /invites/{code}/answers`가 `201`이고 그 `201`이 고정보다 먼저 끝났으며, 고정 전에 `204`로 지워지지 않았고 `created_at < reveal_at`이면, 그 계정은 명단에 있다.
  - 고정하는 순간 `created_at < reveal_at`인 보이는 답이 0개인 계정은 명단에 없다. 예: 공개 전에 그 시즌의 자기 답을 모두 고정보다 먼저 `204`로 지운 계정(혼자 시즌, 또는 나만 보는 답만 있는 계정).
  - (12-15 #420) 고정보다 먼저 끝난 다시 남기기(`PATCH` `is_private: false`, `200`)로 `created_at < reveal_at`인 보이는 답이 생긴 계정은 명단에 있다. 고정 뒤에 끝난 다시 남기기는 명단을 바꾸지 않는다(아래 줄).
  - 고정 뒤에 끝난 `201`·`204`·`PATCH`는 `ornament_rosters` 행과 `roster_fixed_at`을 바꾸지 않는다. 고정 뒤에 남긴 답은 `created_at < reveal_at`이어도(작업과 API 서버의 시계 어긋남) 그 계정이 명단에 없을 수 있고, 고정 뒤에 지운 답의 계정은 명단에 남는다. 이 틈은 받아들인다(12-10 대표 결정 A).
  - 관찰 방법: 명단은 고정 시점 DB 상태의 함수다. 고정이 끝난 뒤 시점에 어떤 계정이 명단에 있는지는 그 뒤의 쓰기와 상관없이 같다(쓰기 전후의 `ornament_rosters`·`roster_fixed_at`이 같다).
- 시즌 잠금 대기 상한(db-reviewer 12-07): 작업은 한 시즌의 잠금을 1.5초보다 오래 기다리지 않는다(다른 경로의 `lock_timeout` 3초보다 짧게 — 작업 뒤에 줄 선 공개일 바꾸기·계정 삭제가 `503`이 되지 않게). 기다리다 시간이 다 된 시즌은 그 실행 안에서 다시 시도하거나 `roster_fixed_at` `NULL`로 남겨 다음 실행으로 넘긴다(`seasons_fixed`에 세지 않는다). 이 때문에 실행 전체가 예외로 끝나지 않는다. 판정: 다른 연결이 그 시즌 행을 `FOR UPDATE`로 계속 쥐고 있어도 `run_reveal`은 예외 없이 끝나고, 그 시즌은 고정되지 않으며, 다른 대상 시즌은 고정된다.
- 계정 삭제·시즌 삭제와 동시에 돌 때(판정): `run_reveal`은 예외 없이 끝난다. 계정·시즌 삭제와 겹쳐 실패한 시즌(잠금 충돌, FK 위반 포함)은 그 실행 안에서 다시 시도하거나 `roster_fixed_at` `NULL`로 남겨 다음 실행으로 넘긴다(넘긴 시즌은 `seasons_fixed`에 세지 않는다). 계정 삭제의 응답은 `503`이 아니다(`contracts/accounts-delete.md`). 끝난 뒤 지워진 계정·시즌의 `ornament_rosters` 행은 없다. 잠금 순서와 재시도 방법은 구현 설계(db-reviewer)가 정한다.

### `python -m app.jobs.reveal`

- 환경 변수 `DATABASE_URL`(앱과 같다)로 엔진을 만들고 시스템 시각(`datetime.now(UTC)`)으로 `run_reveal`을 한 번 돌린다.
- 성공하면 종료 코드 `0`이고 표준 출력의 마지막 줄이 JSON `{"job": "reveal", "seasons_fixed": int, "roster_rows": int}`다. 그 앞에 `app.logs`의 JSON 한 줄 로그(예: 다음 실행으로 넘긴 시즌 수)가 있을 수 있다. 어느 줄에도 아래 금지 값이 없다.
- `DATABASE_URL`이 없거나 DB에 닿지 못하거나 `run_reveal`이 예외를 올리면 종료 코드 `1`이다. 출력·로그에는 예외 종류만 남기고 접속 문자열(비밀번호 포함)은 남기지 않는다.
- 출력·로그 어디에도 계정 id, 번호, 닉네임, 답 본문, 시즌 id가 나오지 않는다(개수만).

## 다른 계약에 더하는 것 (#173)

- 공개 이름: `app.features.seasons.rules.is_revealed(reveal_at, now, *, roster_fixed_at)` — `roster_fixed_at`은 필수 키워드 인자(`datetime | None`). `roster_fixed_at`이 있으면 `True`, 없으면 `now >= reveal_at`. `app.db.models.OrnamentRoster`(`ornament_rosters` 표의 ORM 클래스).

고정된 시즌(`roster_fixed_at` 있음)은 `clock() < reveal_at`이어도 공개로 본다. 판단은 시즌 잠금 아래에서 한다(작업과 API 서버의 시계가 조금 달라도 명단과 답이 어긋나지 않게). 공개로 보는 곳: 공개 뒤 질문 받기, 답 목록, 연출 본 기록(`reveal-seen`), 두 `PUT`(`409 season_revealed`), 공개일 질문 문장 숨기기(#137), `invite_opened`의 `season_phase`.

- `contracts/answers.md` `POST /invites/{code}/answers` 7: 고정된 시즌은 공개로 본다(공개 뒤 질문을 받는다). 공개 전 질문의 답 작성도 고정된 시즌에서 받는다(시즌 잠금 아래, 명단은 바뀌지 않는다). `question_closed`는 없다(#181).
- `contracts/answers.md` `PATCH`·`DELETE /answers/{answer_id}`: 같은 시즌 잠금 아래에서 처리하고, 고정된 시즌의 답도 받는다(`answer_locked`는 없다, #181). 고정 뒤의 고치기·지우기는 명단을 바꾸지 않는다.
- `contracts/answers.md` `GET /invites/{code}/answers`: 고정된 시즌은 공개로 본다. (`/summary`는 공개 전후 출력이 같다.)
- `contracts/seasons.md` `PUT /seasons/{season_id}/reveal-at`·`visibility` 3: 고정된 시즌은 `409 season_revealed`.
- 공개 전 질문의 답 작성, 답 `PATCH`·`DELETE`는 고정된 시즌에서도 받는다(시즌 잠금 아래, 위 세 줄과 같다).
- 등급: 동작 변경(answers·seasons의 출력이 시계 차이만큼의 틈에서 바뀐다). 대표 승인은 이 PR의 머지, 인수 테스트는 `acceptance-change` 라벨. 12-10 대표 결정 A(쓰기는 고정 뒤에도 받음)를 기준으로 한다.
- 정상 운영에서는 작업이 `reveal_at` 뒤에 돌므로 이 규칙이 응답을 바꾸는 일은 시계 차이 정도의 짧은 틈뿐이다.

## 코드 자리 (`app.jobs`)

- `app.jobs`는 기능(`app.features.*`) 위의 층이다. `app.core`, 기반 모듈(`app.config`, `app.db`, `app.security`, `app.logs`), 기능 패키지의 공개 이름(`__init__.py`가 내보내는 것)만 import한다. 기능의 `service`·`api` 모듈을 직접 import하지 않는다. `app.sms`는 import하지 않는다(문자를 보내지 않는다).
- `app.core`, `app.features.*`, `app.main`, `app.api`는 `app.jobs`를 import하지 않는다.
- `server/pyproject.toml`의 `[tool.importlinter]`에 이 두 규칙을 계약으로 더한다(`uv run lint-imports`가 확인).
- 시스템 시각(`datetime.now(UTC)`)은 진입점(`python -m app.jobs.reveal`)에서만 읽고 `run_reveal`에는 `clock`으로 넘긴다.

## 절대 일어나면 안 되는 것

- 작업이 답 본문(`answers.body`)을 읽는다: 작업이 실행한 SQL 문장 어디에도 `answers.body` 열이 나오지 않고, 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 답 본문과 그 파생값(길이, 해시, 일부분)이 없다.
- 작업이 문자를 보낸다(12-04 Q6-2).
- 작업이 시즌·질문·답·계정 행을 바꾸거나 지운다(`seasons.roster_fixed_at` 말고).

## 경계와 오류

- `reveal_at == now` → 대상. `reveal_at == now + 1마이크로초` → 대상 아님.
- 보이는 답 `created_at == reveal_at - 1마이크로초` → 명단에 듦. `created_at == reveal_at` → 들지 않음.
- (12-15 #420) 공개 전 답이 모두 나만 보는 답인 계정(DB에 직접 넣은 행) → 들지 않음. 시즌 주인도 같다.
- (12-15 #420) 공개 전 답이 보관한 질문·지운 질문에만 있는 계정 → 들지 않음.
- (12-15 #420) 이른 나만 보는 답 + 늦은 보이는 답(둘 다 `created_at < reveal_at`) → 명단에 들고 `first_answered_at`은 보이는 답의 `created_at`.
- 공개 전에 답을 남겼다가 공개 전에 모두 지운 계정 → 들지 않음(12-05 Q6-8).
- 공개 뒤 질문에만 답한 계정, 답 없는 시즌 주인 → 들지 않음(0-5 "공개 후 참여", "답 없음").
- 공개 전 참여자 0명인 시즌 → 행 0개, `roster_fixed_at` 정해짐.
- 명단 행을 지우는 길은 계정 삭제·시즌 삭제(FK CASCADE)뿐이다. 나중에 공개 뒤 답 지우기가 생기면(flows.md 0-5 "공개 시각 뒤에 모두 지운 경우도 빠진다") 그 계약에서 명단 행을 함께 지운다(C-63).

## 테스트하지 않는 것

- Cloud Run Jobs·Cloud Scheduler 실행 주기와 재시도: 배포 절차서(`docs/ops/deploy.md`)에 적고 대표 승인 뒤 운영에서 확인한다. 이 계약은 겹친 실행과 늦은 실행이 안전한 것만 보장한다.
- 명단을 화면이 읽는 길: C-63(#76).
