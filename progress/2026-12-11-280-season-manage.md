# 2026-12-11 — 시즌 관리 서버 (#280)

## PM 정리 (QA 반려 1회 뒤)

- **한 일**: 계약(`seasons.md` "시즌 관리 (#280)", `answers.md` "닫힌 시즌·보관한 질문 (#280)", 커밋 2608b13·c62d96c·4f3ef71·9330061) → 인수 테스트(test-designer, ff97fde·a166dd5·f7399a6·7ea232a, season_manage 364개) → 설계 메모와 db-reviewer 3a(고칠 것 3개 반영) → 구현(backend-dev, 2672046..d71fab3) → db-reviewer 3c 승인 → QA.
- **QA 반려 1회(12-11)**: (1) 보이는 답 0 검사의 시즌 범위 조건을 빼도 테스트가 통과했다 → test-designer가 `test_visible_answers_in_another_season_do_not_keep_x_visible_in_this_one`을 더했다(7ea232a). (2) 웹 API 스냅샷(`web/src/lib/api/openapi.json`, `schema.d.ts`)을 다시 만들지 않아 CI "API 타입 최신 확인"이 실패한다 → 브리핑이 `web/`을 막아 이 PR에서는 고치지 않았다. 대표 결정 대기(PR 본문). (3) 이 노트가 옛 상태였다 → 이 절로 고쳤다.
- **결정**:
  - 범위 밖으로 둔 것: 질문 구역·순서(#295), POST /seasons 30개·100자(C-31, #296), 지난 시즌 전환 시각 바꾸기(Q9-1), 함께한 사람 목록, 웹 생성 타입(#294).
  - PM이 정한 계약 값: 질문 글 1–100자(12-04 Q5-1), 질문 행 상한 `position` ≤ 200(db-reviewer 3a), 닫기·다시 열기는 이미 그 상태면 `200`, 닫기는 남의 답이 없어도 받는다, 오류 이름(`invalid_question_text`, `duplicate_question`, `reveal_question`, `question_holds_last_visible_answer` 등), PUT reveal-at·visibility 쿼리 상한 5·6(응답을 잠금 뒤 읽기).
  - 계약 변경 등급: 동작 변경. 모든 규칙은 flows의 대표 결정(Q0-170e, Q10-9, Q5-x, Q10-10)에서 나왔다. 대표 승인은 PR 머지.
- **쿼리 수(실측, 인증 2개 포함)**: 이름·더하기·글 고치기·닫기·다시 열기·다시 보이기·시즌 지우기 5, 보관·질문 지우기 6(상한 8). PUT reveal-at 5/5, visibility 5/6, GET /seasons 4/4, POST answers 8/9, summary 5/8, answers 목록 5/6.
- **EXPLAIN(db-reviewer 3c, 시즌 2.3만·질문 23만·답 104만)**: 모든 새 문장이 `uq_questions_season_id_position`·`uq_answers_question_id_user_id`를 쓴다. Seq Scan 없음. 보이는 답 0 검사 0.64ms(답 1000개 시즌), `others_answered` InitPlan 한 번. 마이그레이션 0016은 잠금 약 32ms, 테이블을 다시 쓰지 않는다. 새 인덱스 없음.
- **남은 일**: 웹 스냅샷 결정(위 (2)). `features.json`에 `season-manage` 제안(PM 공용 파일). db-reviewer 선택 권고: `list_answer_page` 공개 뒤 경로의 `question_ok`를 잠금 뒤 문장으로(읽기 전용, 경쟁 때 400 대신 빈 200).
- **막힌 것**: 없음(대표 결정 대기 하나).
- **다음 시작점**: PR 본문 "대표 결정" → 웹 스냅샷이 정해지면 QA 재검수(반려 사유 1·3 확인) → ready.

## backend-dev 구현 (2026-12-11)

- **한 일**: 마이그레이션 `0016`(`questions.state`, `questions.position` CHECK 1–200, `seasons.closed_at`), 시즌 관리 일곱 엔드포인트(`app/features/seasons/`), `SeasonDetail`·`InviteSeason` 새 키, answers의 보이는 답 정의(보이는 질문의 나만 보는 답이 아닌 답)·질문 필터·`season_closed`·`create_answer`/`record_reveal_seen`의 잠금 뒤 읽기, 단위 테스트(`test_openapi`, `test_seasons_internals`, `test_season_settings_internals`, `test_answer_rules_sql_internals`, `test_paging_internals`, `test_answering_internals`)와 문서(`overview.md`, `server-foundation.md`, `server/README.md`).
- **결정**: 관리 잠금은 시즌 행 `FOR UPDATE`(답 쪽 `KEY SHARE`와 충돌하는 가장 약한 잠금)이고 시즌 행만 읽는다. 질문·플래그(`has_answers`, `others_answered`)는 잠근 뒤 별도 문장으로 읽는다(PUT 두 개도 같다, 상한 5·6). `create_answer`도 잠금 문장과 검사 문장을 나눈다(보관한 질문에 답이 201로 들어가는 경쟁을 막는다). 보이는 답 0 검사는 계정별 `GROUP BY` + `bool_or` 한 문장. `_in_season`에는 상태 필터를 넣지 않고(`season_full`, 공개 전 참여자는 모든 행) 보이는 답 쪽에만 `_visible_in_season`을 쓴다. 0016 CHECK는 `NOT VALID` + `VALIDATE`, `lock_timeout` 2초. ADR 없음(되돌릴 수 있는 열 추가).
- **다음 시작점**: `server/app/features/seasons/service.py`(`_open`, `_holds_last_visible_answer`).
