# 2026-12-15 — 닫힌 시즌 나만 보는 답 저장, 보관·지운 질문 답 고치기 거절 (#353)

- **한 일**:
  - 계약(PR #380, 브랜치 `docs/353-answers-closed-private`): `contracts/answers.md` `PATCH`에 ⑤a(`question_deleted`, `question_archived`)를 더했다. ⑤b(옛 ⑤a, `season_closed`)는 좁혔다. "`PATCH` 검사 순서 표 (#353)"를 더했다. diary·seasons 계약도 맞췄다. planner가 flows 00·03·05·10과 `requirements/diary.md`의 Q-322b·c를 정함으로 바꿨다.
  - 인수 테스트(PR #381, `test/353-acceptance`): test-designer가 새 파일 3개를 썼다(`test_answers_patch_closed_private.py`, `test_answers_patch_question_state.py`, `test_answers_patch_order_property.py`). 기존 `test_season_manage_close.py` 3개를 고쳤다(`acceptance-change` 필요). 변형 4개를 모두 잡는다.
  - 구현(`feat/353-answers-closed-private`): `service.update_answer`에 ⑤a·⑤b 분기를 넣었다. `MyAnswer.question_state`를 더했다. `api._STATUS`와 OpenAPI 409 설명을 고쳤다. `overview.md`를 고쳤다. `web/src/lib/api/openapi.json`·`schema.d.ts`를 다시 만들었다.
- **결정**:
  - 대표(12-14, 원문 "a 추천대로 b 추천대로 c 됨"): Q-322b 거절, Q-322c 저장 받기.
  - PM 판단: 검사 순서는 ⑤ 지운 시즌 → ⑤a 질문 상태 → ⑤b 닫힌 시즌 → ⑥ → ⑦이다. 질문 상태는 다시 열어도 풀리지 않는 사유라 닫힘보다 앞에 둔다.
  - PM 판단: ⑤b는 요청 뒤 남이 읽는 글이 바뀌는 요청만 막는다. 보이는 답의 `{"body", "is_private": true}`(Q3-12)는 받는다. 이유: 이 요청은 나만 보기 다음에 저장을 보낸 것과 결과가 같고, 두 요청은 이미 받는다. planner가 찾은 흐름 충돌을 이 판단으로 풀었다.
  - 오류 코드를 두 개로 나눴다(`question_archived`, `question_deleted`). 새 SQL, 새 잠금, 마이그레이션은 없다.
  - db-reviewer는 설계 메모를 승인했다. 읽는 값은 시즌 `FOR KEY SHARE` 뒤 별도 문장에서 읽어 커밋된 값이다. 교착할 경로가 없다. 인덱스는 필요 없다.
- **QA**: qa-reviewer 통과(12-15). 인수 테스트 전체 `8040 passed, 13 skipped`. 손으로 만든 뮤턴트 6개 모두 잡힘. 닫기 → 다시 열기 → 다시 닫기, 보관 → 다시 보이기 → 다시 보관을 손으로 돌려 확인. 권고 3개: 경합 테스트 후속 이슈, diary 계약 Q-322c 칸 옛 문장(고침), overview 문장(고침).
- **남은 일**: 대표 머지 승인 뒤 #380 → #381 → 구현 PR을 연달아 머지한다. 화면 표시는 세션 H(#360) 또는 새 이슈에서 한다. 후속 #377(`loadtest/seed.py` 아이콘 열 실패).
- **막힌 것**: 없음.
- **다음 시작점**: `server/app/features/answers/service.py` `update_answer`(⑤a·⑤b). 테스트 실행: `TEST_DATABASE_URL=postgresql+asyncpg://yejinjang@localhost:5432/retro353impl_test uv run pytest -n 2 tests/acceptance/test_answers_patch_*.py tests/acceptance/test_season_manage_close.py`.
