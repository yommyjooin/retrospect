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

- **공개 전 참여자**: 시즌 S에서, `created_at < S.reveal_at`인 답 행이 작업이 그 시즌을 고정하는 순간에 하나 이상 있는 계정. 답 본문은 보지 않는다(행의 `user_id`, `created_at`만).
- **얼굴 장식 명단**: 시즌 S의 공개 전 참여자 집합을 고정해 둔 것.

## 데이터

- 표 `ornament_rosters`: `season_id`(FK `seasons.id` `ON DELETE CASCADE`), `user_id`(FK `users.id` `ON DELETE CASCADE`), `first_answered_at`(`timestamptz`, NOT NULL: 그 계정의 그 시즌 답 중 `created_at < reveal_at`인 것의 가장 이른 `created_at`). 기본 키 `(season_id, user_id)`.
- `Season.roster_fixed_at: datetime | None` — 그 시즌의 명단을 고정한 작업의 `clock()` 값. 처음에는 `NULL`. 한 번 정해지면 이 계약의 어떤 동작으로도 바뀌지 않는다.
- 계정 삭제는 `ornament_rosters`의 그 계정 행을 지운다(FK CASCADE). 계정을 지운 사람은 명단에서 빠진다(flows.md 10-D "단체 사진·얼굴 장식의 주인: 빠진다", 12-05 Q6-8). 시즌이 지워지면 그 시즌의 행도 지워진다.
- 마이그레이션 `0012`(리비전 id `"0012"`, `down_revision` `"0011"`, #172 다음): 위 표와 열을 만든다. 이미 있는 시즌의 `roster_fixed_at`은 `NULL`이다(다음 작업 실행이 고정한다). `downgrade`는 더한 표·열만 지운다.

## 인터페이스

### `app.jobs.reveal`

- `@dataclass(frozen=True) class RevealRunResult`: `seasons_fixed: int`(이번 실행에서 `roster_fixed_at`을 정한 시즌 수), `roster_rows: int`(이번 실행에서 넣은 `ornament_rosters` 행 수).
- `async def run_reveal(sessionmaker: async_sessionmaker[AsyncSession], clock: Clock, *, batch_size: int = 100) -> RevealRunResult`
  - `now = clock()`을 실행 시작에 한 번 읽는다. naive면 `ValueError`이고 아무것도 바꾸지 않는다.
  - 대상 시즌: `reveal_at <= now`이고 `roster_fixed_at`이 `NULL`인 모든 시즌(주인 없는 시즌, 열람 범위 `private` 포함). `reveal_at > now`인 시즌은 건드리지 않는다.
  - 시즌마다 한 트랜잭션: 그 시즌의 공개 전 참여자마다 `ornament_rosters` 행 하나(`first_answered_at` 위 정의)를 넣고 `roster_fixed_at = now`로 정한다. 공개 전 참여자가 0명이어도 `roster_fixed_at`은 정한다.
  - `batch_size`는 한 번에 가져오는 대상 시즌 수다(1 이상, 아니면 `ValueError`). 결과는 `batch_size`와 상관없이 같다. 한 실행은 대상 시즌이 남지 않을 때까지 돈다.
  - 공개 전 참여자는 그 시즌을 고정하는 트랜잭션의 DB 상태로 판단한다. 그래서 공개 시각 뒤, 고정 전에 계정·답이 지워졌으면 그 계정은 명단에 없다. 공개 시각 뒤에 생긴 답(`created_at >= reveal_at`)은 명단에 넣지 않는다.
  - 한 시즌의 트랜잭션이 DB 오류로 실패하면 그 시즌은 아무것도 바뀌지 않고(`roster_fixed_at` `NULL` 그대로), 예외를 올린다. 이미 끝난 시즌은 그대로 남는다.
- 멱등: 같은 `clock` 값이든 나중 값이든 다시 실행하면 이미 고정한 시즌은 건드리지 않는다(`ornament_rosters` 행, `roster_fixed_at` 그대로). 두 번째 실행의 `seasons_fixed`는 그사이 새로 공개 시각이 지난 시즌 수다.
- 동시성: `run_reveal`이 동시에 여러 번 돌아도(Cloud Scheduler 재시도, 겹친 실행) 시즌마다 `roster_fixed_at`은 한 번만 정해지고 명단 행이 겹치거나 빠지지 않는다. 동시에 돈 실행들의 `seasons_fixed` 합은 대상 시즌 수와 같다. 동시 실행 때문에 예외가 나지 않는다.
- 답 작성·수정·삭제, 계정 삭제가 같은 시즌에 동시에 와도 각 요청은 자기 계약대로 끝난다. 끝난 뒤 명단은 "공개 전 참여자" 정의를 그 시즌의 고정 트랜잭션 시점에 적용한 것과 같다.

### `python -m app.jobs.reveal`

- 환경 변수 `DATABASE_URL`(앱과 같다)로 엔진을 만들고 시스템 시각(`datetime.now(UTC)`)으로 `run_reveal`을 한 번 돌린다.
- 성공하면 종료 코드 `0`이고 표준 출력에 JSON 한 줄 `{"job": "reveal", "seasons_fixed": int, "roster_rows": int}`를 쓴다.
- `DATABASE_URL`이 없거나 DB에 닿지 못하거나 `run_reveal`이 예외를 올리면 종료 코드 `1`이다. 출력·로그에는 예외 종류만 남기고 접속 문자열(비밀번호 포함)은 남기지 않는다.
- 출력·로그 어디에도 계정 id, 번호, 닉네임, 답 본문, 시즌 id가 나오지 않는다(개수만).

## 절대 일어나면 안 되는 것

- 작업이 답 본문(`answers.body`)을 읽는다: 작업이 실행한 모든 SELECT를 같은 파라미터로 다시 실행했을 때 결과 행 어디에도 답 본문과 그 파생값(길이, 해시, 일부분)이 없다.
- 작업이 문자를 보낸다(12-04 Q6-2).
- 작업이 시즌·질문·답·계정 행을 바꾸거나 지운다(`seasons.roster_fixed_at` 말고).

## 경계와 오류

- `reveal_at == now` → 대상. `reveal_at == now + 1마이크로초` → 대상 아님.
- 답 `created_at == reveal_at - 1마이크로초` → 명단에 듦. `created_at == reveal_at` → 들지 않음.
- 공개 전에 답을 남겼다가 공개 전에 모두 지운 계정 → 들지 않음(12-05 Q6-8).
- 공개 뒤 질문에만 답한 계정, 답 없는 시즌 주인 → 들지 않음(0-5 "공개 후 참여", "답 없음").
- 공개 전 참여자 0명인 시즌 → 행 0개, `roster_fixed_at` 정해짐.

## 테스트하지 않는 것

- Cloud Run Jobs·Cloud Scheduler 실행 주기와 재시도: 배포 절차서(`docs/ops/deploy.md`)에 적고 대표 승인 뒤 운영에서 확인한다. 이 계약은 겹친 실행과 늦은 실행이 안전한 것만 보장한다.
- 명단을 화면이 읽는 길: C-63(#76).
