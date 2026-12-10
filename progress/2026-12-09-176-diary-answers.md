# 2026-12-09 — #176 공개 후 보이는 답, 마지막 보이는 답, 혼자 시즌 나만 보기, 지운 시즌 (#176) — 진행 중 핸드오프

> 사용량 한도로 세션이 멈춰 넘긴다. 다른 계정·에이전트가 이 파일과 이슈 #176 댓글만 보고 이어서 할 수 있게 썼다.

- **한 일** (브랜치 `feat/176-diary-answers`, origin/main 607aa41에서 땀, push함)
  - 계약 eb1236e, b1abeff(`contracts/answers.md`, `seasons.md`, `accounts-delete.md`, `events-and-logs.md`). 대표 12-09 채팅 결정: ❓Q0-169g·h·i·k는 추천대로, 시즌 지우기는 "지운 시즌 표시까지", 초안 요약은 이슈에 올리고 바로 진행. #170 13번(Q0-169f)은 12-09 A(PR #186 `mobile-a4.md`). 요약은 이슈 #176 댓글 "PM(12-09): 계약 초안".
  - 인수 테스트(test-designer) 67c6040, 6c46175, aeffda3. 새 파일: `test_answers_visible_participant.py`, `test_answers_last_visible.py`, `test_answers_last_visible_race.py`, `test_answers_solo_season.py`, `test_seasons_deleted.py`, `test_season_deleted_migration.py`, `support_visible.py`. `test_answers_rules.py` 등은 새 계약에 맞춰 고침.
  - 설계 메모(backend-dev)와 db-reviewer 3a(방향 승인 + 고칠 것 3: 0012가 세 표 ACCESS EXCLUSIVE임을 적기, `LOCK TABLE seasons, questions, answers` 먼저, FK는 plain ADD RESTRICT). 원문은 이슈 #176 댓글 "핸드오프 자료".
  - 구현(backend-dev) 546a08a(0012), c63b84b(본체), ecda339(단위 테스트), 43a1685(문서·ADR 0011 초안), 44c0874(client-reports 단위 테스트가 mutmut 복사본에서 경로를 못 찾던 것 고침, #176 밖).
- **결정과 이유**
  - 참여자: 공개 전은 답 하나 이상, 공개 후는 보이는 답 하나 이상(Q0-169f). 비참여자도 답 목록에서 자기 답은 받는다(`answer_list_scope`에서 `"none"` 없앰).
  - 마지막 보이는 답 잠금은 계정 행 `FOR UPDATE`(계정 단위, b1abeff). 닉네임 바꾸기·계정 삭제와 첫 잠금이 같아 교착 없음(db-reviewer 실측).
  - C-176a(PM 판단, 대표 확인 필요): 지운 시즌에는 마지막 보이는 답 규칙을 적용하지 않음.
  - 생성 횟수 24시간 20개에 지운 시즌도 셈.
- **남은 일** (순서대로)
  1. 구현 마무리 확인: 마지막 전체 실행 `pytest -n 4`는 6324 passed, 3 failed였다. 실패는 `test_icon_candidates.py` 하나(예전부터 병렬에서 가끔 남)와 `test_client_reports_internals.py`의 16KB 속도 테스트 둘(부하 때 시간 초과)이다. 셋만 다시 돌리면 141 passed. 이어받으면 전체를 한 번 더 돌려 확인한다.
  2. mutmut: `app.features.answers.rules*`, `update_answer`, `delete_answer`. stats 단계에서 끊겨 결과가 없다(44c0874가 그 원인 하나를 고침). 다시 돌린다.
  3. 0012 마이그레이션 왕복·`alembic check`(별도 DB)는 backend-dev가 하다가 끊겼다. 다시 확인한다.
  4. 구현 쪽 인수 테스트 수정 없음 확인: `git diff aeffda3 -- server/tests/acceptance/`는 비어 있어야 한다(12-09 확인함).
  5. db-reviewer 3c(구현 뒤 검토) → qa-reviewer → 초안 PR(`Refs #176`) → ready → 대표에게 "머지 승인 대기". 머지는 대표가 "머지해"라고 한 뒤에 한다(origin/main 합쳐 충돌 확인, CI 통과 확인, squash). auto-merge는 쓰지 않는다.
  6. web 생성 API 타입 재생성(frontend-dev, `cd web && npm run api:types`): 새 오류 코드 `last_visible_answer`, `solo_season`.
  7. PR 본문 제안(공용 파일, 고치지 않음): glossary("보이는 답", "지운 시즌", "마지막 보이는 답"), features.json 문장, AGENTS.md answers 줄, planner(`docs/design/flows.md` 18절·Q0-169g–k 정함 표시, `docs/product/requirements/diary.md`), 계정 삭제 미리 보기에 지운 시즌을 보여줄지(계약 없음, test-designer 모호점 1).
- **막힌 것**: 사용량 한도. 코드상 막힌 것은 없다.
- **다음 시작점**
  - 환경: `git fetch origin feat/176-diary-answers && git checkout feat/176-diary-answers`. 로컬 PostgreSQL 16을 `trust`로 띄우고 `createdb retrospect_test`를 만든다. `cd server && uv sync && export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test`.
  - 파일: `server/migrations/versions/0012_*.py`, `server/app/features/answers/rules.py`·`service.py`, `server/app/features/seasons/service.py`, `docs/decisions/0011-*.md`.
  - 같이 볼 열린 PR: #182(시즌 설정, 0012 번호와 `visibility` 잠금이 겹칠 수 있음. 늦게 머지되는 쪽이 맞춘다, #182 댓글), #183(공개일 예약 작업).
