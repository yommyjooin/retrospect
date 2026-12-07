# 2026-12-07 — 시즌 설정 보강 구현 (#172 2/2)

- **한 일**: 계약(PR #175 브랜치 위에 쌓음) → 인수 테스트(test-designer: 누가·질문 세트·`/season-options`·두 `PUT`·혼자 시즌 주인·동시성·마이그레이션 0011·공개 이름·잠금 아래 판단) → 설계 메모(backend-dev) → db-reviewer 승인(답 목록 잠금 한 건 고침) → 구현(0011 `question_set`, `rules.py`, 두 `PUT`, `/season-options`, 혼자 시즌 주인 경로, 답 작성·목록의 시즌 잠금 아래 공개 판단) → 웹 API 타입.
- **결정**:
  - 질문 세트 문장은 서버(`GET /season-options`)가 준다. 원본은 `docs/content/questions/`.
  - 보태기 마감·지난 시즌 전환은 저장하지 않고 `reveal_at`에서 계산(공개일을 바꾸면 저절로 다시 계산).
  - 공개일 바꾸기·"누가" 바꾸기는 시즌 행 `FOR UPDATE` 뒤 clock을 읽는다. 답 작성은 시즌 행 `FOR KEY SHARE` 아래에서 `reveal_at`을 다시 읽는다(옛 값으로 공개 뒤 질문에 답이 생기던 틈).
  - 답 목록은 잠금 없이 읽어 공개로 보일 때만 `FOR KEY SHARE`로 다시 판단(db-reviewer 실측: 늘 잠그면 공개 직전 목록 부하에서 공개일 바꾸기가 `statement_timeout` 10초로 503).
  - 혼자 시즌 주인은 `/invites/{code}/*` 로그인 경로를 쓴다(동작 변경, 대표 승인 = #175 머지).
  - 찾기 함수는 보여주는 형 코드도 받는다. `is_revealed`는 seasons 패키지로 내보낸다.
- **DB 검토 3c (12-07)**: 승인. 0011 재작성 없음·왕복·`alembic check` 확인, 실제 구현으로 굶주림 재측정(목록 60명에도 공개일 바꾸기 0.1–0.7초, 503 없음), 새 쿼리 모두 인덱스(근거 /tmp/db172c). 권고: 공개일 부하 테스트에서 multixact·WAL 보기, `migrations/env.py` `lock_timeout`(별도 이슈), `_lock_and_read`에 `populate_existing`.
- **QA (12-07)**: 통과. 인수 테스트 불변, 마이그레이션 왕복, 관련 파일 2420 passed, 웹 check·lint·test·API 타입. 손 뮤테이션 9개 중 7개 잡힘. M2(남의 답 EXISTS를 잠금 문장 안으로)는 인수 테스트가 확률적(8번 시도)이나 단위 테스트가 매번 잡음, M9(목록 잠금 경로의 혼자 시즌 404)는 새는 것 없이 빈 목록. 후속: 순서를 고정한 경쟁 테스트, M9·찾기 함수 쿼리 0개·패키지 내보내기 테스트(test-designer), overview.md 0011 줄 위치.
- **남은 일**: 대표 머지 승인(#175 먼저, 그 뒤 base를 main으로). 웹 화면은 웹 B 세션. `docs/ops/deploy.md`에 0011 한 줄(테이블 재작성 없음) 제안. 용어집·features.json·roadmap 제안은 PR 본문.
- **막힌 것**: 없음. mutmut은 CPU 2개로 3449개라 117개에서 멈춤(115 killed, 살아남은 2개는 단위 테스트로 잡음) → QA가 손 뮤테이션.
- **다음 시작점**: `server/app/features/seasons/service.py` `change_reveal_at`, `server/tests/acceptance/test_season_settings_races.py`.
