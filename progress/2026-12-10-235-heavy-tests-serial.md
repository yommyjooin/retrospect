# 2026-12-10 — Heavy icon-candidate tests: serial marker and setup timeout (#235)

- **한 일**:
  - 시간 초과 문장을 찾았다: 테스트 데이터 `COPY users`(38만 행, `fill_used_keys`). 앱의 `_CANDIDATE_SQL`이 아니다.
  - 앱 엔진의 `statement_timeout`(10초)이 COPY 트랜잭션에 걸렸다. 그 트랜잭션만 `SET LOCAL statement_timeout = 0`으로 풀었다. 앱 기본값은 그대로다.
  - `serial` 표시를 `pyproject.toml`에 등록하고 `test_icon_candidates.py`에 달았다. `tests/conftest.py`가 xdist 워커에서 `serial` 테스트를 건너뛴다(사유 출력).
  - CI는 `SERIAL_TESTS` 목록 대신 `-m serial`(직렬)과 `-m "not serial"`(병렬)로 바꿨다.
  - `docs/engineering/testing.md`, `workflow.md`, `server/README.md`, `backend.md` 4.1(측정 기록)을 고쳤다.
- **결정**: 표시를 둔다. COPY 수정만으로 `-n 6` 3번 중 2번 통과, 1번은 COPY 직후 첫 `_CANDIDATE_SQL`이 10초를 넘어 503이었다(통계·힌트 비트 없음 + 부하). 그래서 COPY 뒤 `VACUUM (ANALYZE) users`(시간 제한 없음)도 넣고 표시도 둔다.
- **다른 간헐 실패**: `test_nickname_race_same_new_nickname`(lock 대기 단언)이 3번째 실행에서 1건 실패했다. #235와 무관, 별도 이슈 후보.
- **남은 일**: PR에서 `acceptance-change` 라벨이 필요하다(`test_icon_candidates.py` 변경). `.test_durations` 갱신은 필요 없다.
- **막힌 것**: 없음.
- **다음 시작점**: `server/tests/conftest.py`의 `pytest_collection_modifyitems`.
