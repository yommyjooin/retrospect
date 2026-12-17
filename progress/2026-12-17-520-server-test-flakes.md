# 2026-12-17 — 서버 인수 테스트 흔들림: 1001명 닉네임 겹침, dump_database 순서 (#510 서버 항목, #520)

- **한 일**:
  - 범위: 이 작업은 서버 두 건만 한다. 결정: PM 세션이 12-17 범위를 줄였다. 다이어리 e2e 시간 초과(#510 web 항목)는 PR #521(fix/514-diary-property-runs)이 맡는다. 이 브랜치는 `web/`을 고치지 않는다.
  - 원인 1: `test_summary.py::test_a_full_season_lists_all_1001_people_on_one_response`가 `token_hex(4)` 1000개를 만든다. 한 테스트 안에서 생일 충돌이 난다(한 번에 약 1.2e-4). 근거: PR #505 CI run 49853055320 attempt 1 server 3/3, `Key (nickname_key)=(6d51371e참) already exists`. 워커마다 DB가 따로이고(`tests/conftest.py`) `auth_db`가 테스트 전후로 표를 비우므로, 다른 테스트와 겹친 것이 아니다.
  - 원인 2: `support.py` `dump_database`가 표 순서·행 순서를 정하지 않고 모은다. 값은 같아도 튜플의 물리 위치가 바뀌면 비교가 실패한다(#520, run 49946920641).
  - 고침(test-designer, 5438174):
    - 1001명 테스트: `SystemRandom().sample(range(16**8), 1000)`으로 서로 다른 8자리 hex를 만든다. 모양은 예전과 같다(`{:08x}참`). 미리 보는 단언 두 개: key 1000개가 서로 다름, 넣는 순서 ≠ 정렬 순서.
    - `dump_database`: 표·bytea 열을 이름 순으로 읽는다. 행 텍스트 줄과 bytea 목록을 정렬해 돌려준다. 돌려주는 모양과 호출하는 곳의 단언은 그대로다.
    - `support.distinct_hex(n)`: 프로세스 안에서 겹치지 않는 무작위 hex를 만든다. 확률이 1e-6을 넘는 세 곳에 쓴다: `test_answers_list.py:481`(약 1.7e-4), `test_seasons_list_joined.py` `nick()`(약 2.6e-5), `support_settings.make_world`(약 1.7e-6). 안 고친 곳과 이유는 PR 본문 "같은 모양 조사".
  - 검증: 두 테스트를 50회 돌려 50/50 통과(`-v`로 두 테스트가 실제로 도는 것 확인). 바뀐 도우미를 쓰는 모듈 38개는 `-n 2`로 1938개 통과했다. ruff·format·mypy 통과.
  - 변형: 요약을 정렬하지 않는 구현은 1001명 테스트에서 5/5 실패한다. `UPDATE users SET nickname = nickname`(물리 위치만 옮김)은 예전 도우미에서 #520 실패를 재현하고, 고친 도우미에서는 같다고 본다. 행 하나 바꿈·지움, bytea 한 바이트 바꿈, 같은 값으로 바꿈(개수는 같음)은 여전히 다르다고 본다.
- **결정**: 정렬은 개수를 지키는 비교(multiset)라 단언을 약하게 하지 않는다. 행의 물리 순서는 계약이 아니다.
- **남은 일**: QA(qa-reviewer). PR 본문에 `acceptance-change` 라벨이 필요하다고 적는다.
- **막힌 것**: 없음. 참고: 이 머신에는 `postgres` 계정이 없어서 `postgresql+asyncpg://yejinjang@localhost:5432/retrospect_test_t520`을 썼다.
- **다음 시작점**: QA 결과를 이 파일에 보탠다 → 초안 PR(Closes #520, #510은 서버 항목만. 다이어리 항목은 #521).

## QA 1차 (12-17): 통과
- 반증 시도 세 가지 모두 깨지지 않았다.
  - 1001명 테스트: 넣는 순서·id·created_at 순서가 key 순서와 같아질 확률은 1/1000!이다.
  - dump: 정렬 단위는 행 문자열이다. 줄바꿈이 든 값을 쪼개지 않고, `표이름:` 접두어로 다른 표로 옮겨 간 행도 다르다고 본다.
  - distinct_hex: 모양이 같고, hypothesis 재현에 주는 영향이 없다.
- 뮤테이션: 정렬 없음·reverse는 3/3 잡힘. 원문 nickname 키는 mixed_script 테스트가 잡음. `key.upper()`는 살아남음. 예전부터 있던 빈틈이다(후속 #536).
- dump 탐침 6개 결과가 맞다. 물리 위치만 옮기면 같다고 보고, 예전 도우미에서는 #520을 재현한다.
- 50회 50/50. 전체 pytest -n 2: 9484 통과, serial 13 통과. ruff·format·mypy 통과.
- **다음 시작점**: 초안 PR. 대표·PM이 ready로 바꾸고 CI → 머지 승인.
