# 2026-12-26 — 시간 제한 설정 시험의 흔들림 (#781)

- **한 일**: `server/tests/acceptance/test_db_engine.py`의 `test_any_in_range_timeouts_are_the_session_settings_of_engine_connections`를 고쳤다. 서버 코드는 바꾸지 않았다.
  - 원인: CI에서 끊긴 문장은 시험의 읽는 쿼리가 아니라 SQLAlchemy가 엔진의 첫 연결에서 스스로 보내는 `show standard_conforming_strings`였다. 고른 `statement_timeout` 194ms가 그 문장에도 걸린다.
  - 고침: 엔진이 접속 때 보내는 `server_settings`를 SQLAlchemy `do_connect` 훅에서 받고, 두 제한만 뺀 채 접속한다. 받은 값을 PostgreSQL이 해석하게 해(`set_config`) 기대 값과 견준다. 값의 범위(100ms부터)는 그대로다.
  - 같은 방법으로 `test_engine_connections_carry_range_edge_timeouts[min-statement_timeout_ms]`(100ms)도 고쳤다. 서버 백엔드를 0.23초씩 멈춘 흉내에서 실제로 실패했다.
  - `test_engine_statement_timeout_cancels_a_longer_statement`: 드라이버가 `BEGIN`을 첫 `execute` 안에서 보내서, `BEGIN`이 끊겨도 "제한이 걸렸다"로 읽을 수 있었다. 먼저 트랜잭션을 열고, 제한을 200ms에서 1000ms로 올리고, 걸린 시간의 아래 한계(0.9초)를 더했다.
- **결정**:
  - 재시도, 범위 좁히기, 고정 기다림을 쓰지 않았다.
  - 이 시험은 이제 세션의 `SHOW`를 직접 읽지 않는다. 제한이 걸린 세션에서는 어떤 문장도 그 제한을 피할 수 없다(PostgreSQL 16). 실제 세션의 `SHOW`는 같은 파일의 예시 시험들이 본다.
  - 시험이 asyncpg `server_settings`(`docs/architecture/overview.md` "DB")에 기댄다. PgBouncer 때문에 방법을 바꾸면 이 시험도 바꾼다.
  - 실제 세션에서 100ms를 읽는 예가 없어진 것은 받아들인다(PM 12-26). 다른 예 값(250ms, 1500ms, 최댓값 등)이 실제 세션을 본다.
- **남은 일**: 없음. 가지 이름의 774는 잘못 적은 번호다(그대로 둔다).
- **막힌 것**: 없음.
- **다음 시작점**: `server/tests/acceptance/test_db_engine.py`의 `hold_back_timeouts`.

## QA

- 통과(ea2ae9dc, qa-reviewer). 21개 통과, 뮤테이션으로 값·길이 바뀐 구현을 잡음. 참고: 실제 세션에서 도는 가장 작은 statement_timeout은 900ms다.
