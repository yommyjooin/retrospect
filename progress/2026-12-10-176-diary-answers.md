# 2026-12-10 — #176 다이어리 답: main 합치기, 결정 9, 검수 (#176)

> 12-09 노트 `progress/2026-12-09-176-diary-answers.md`를 이어 마무리한 기록. 12-09 노트의 0012는 이제 0013이다.

- **한 일** (브랜치 `feat/176-diary-answers`)
  - origin/main(#182 시즌 설정 등) 합침 60dab15. 마이그레이션 `0012_deleted_seasons_restrict_answers` → `0013`(down `0012_season_question_set`). #182의 `_open_to`·`_locked_season`(answers·seasons 둘)에 `deleted_at IS NULL`. `PUT /seasons/{id}/reveal-at`·`/visibility`도 지운 시즌 404.
  - 12-10 대표 결정 9 계약 e766956·10526bb: `hide_problem`의 `is_owner` → `is_solo_season`. 링크·주인 없는 시즌은 시즌 주인도 마지막 보이는 답 규칙, 혼자 시즌은 누구에게도 없음(요청 때 `visibility`).
  - 인수 테스트(test-designer) 2bd307a(결정 9, 새 함수 22개), 8c0f67e·de35a67(지운 시즌의 PUT 둘 404, 공개 전후). 구현(backend-dev) c85c459·cd4de8f.
  - seasons 계약 2c04569: PUT 검사 2단계에 지운 시즌(공개 전후 같음, `season_revealed`보다 먼저).
  - db-reviewer 3c 승인. 고친 것: 0013 잠금 순서 주석 43ef95f, deploy.md f6930a5(PATCH·DELETE의 `find_my_answer`와 마이그레이션 LOCK이 교착할 수 있음, 다시 실행).
  - QA 1차 반려 2건 고침: 위 지운 시즌 PUT 테스트, web API 타입 다시 생성 f9fd406. 권고: ADR 0011 경로 목록 5bb5349, flows·diary.md 결정 9·0013 반영 95a0494(planner).
- **검사 숫자**
  - 전체 `pytest -n 4` 6729 passed(cd4de8f, PM·QA 각각). 그 뒤 인수 테스트 21개 더함.
  - mutmut(backend-dev) rules·update_answer·delete_answer 108/108 killed. QA 확대 범위 329 killed / 10 survived(동등 뮤턴트 5, 범위 밖 기존 줄 4, `_locked_season` 지운 시즌 거르기 1 → 테스트 더해 해결).
  - 마이그레이션 왕복, `alembic heads` = 0013 하나, `alembic check` 차이 없음.
- **결정과 이유**
  - 결정 9는 대표 결정이라 계약에 바로 넣음. "주인 없는 시즌"은 결정 원문에 없어 계약 표대로 링크 시즌과 같게.
  - planner 판단(대표 확인 전): Q0-170e(질문 보관·지우기 막힘) 셈에 링크 시즌은 주인 자기 답도 센다, 혼자 시즌은 세지 않는다. 서버 계약은 아직 없음.
- **남은 일**
  1. 대표 확인: C-176a(지운 시즌에는 마지막 보이는 답 규칙 없음), 지운 시즌 답의 PATCH(계약은 받음, diary.md 분기표 2는 "읽기, 지우기"만), Q0-170e 셈의 주인 자기 답.
  2. 공용 파일 제안(PM): glossary "보이는 답", "지운 시즌", "마지막 보이는 답"(결정 9 범위), features.json 새 항목, AGENTS.md answers 줄.
  3. 웹: 새 오류 코드 `last_visible_answer`, `solo_season` 화면 처리(frontend-dev, 후속).
  4. flows 12-10 결정 2의 13·14·16·21·22 반영은 #212.
  5. 머지 순서상 #189·#183이 먼저 들어가면 0013 번호를 다음으로 바꾼다(#207 표).
- **막힌 것**: 없음.
- **다음 시작점**: PR 본문, `server/migrations/versions/0013_deleted_seasons_restrict_answers.py`, `server/app/features/answers/rules.py`.
