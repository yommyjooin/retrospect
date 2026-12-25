# #293 지난 시즌 서버 (backend-dev)

## 한 일
- `season_stage`(seasons 규칙, 공개 이름)와 `is_past_season`을 `app.features.seasons`가 내보낸다. `GET /seasons`·`InviteSeason`·`DiarySeason`의 `stage`가 한 함수다.
- POST 답 6a: 지난 시즌이면 `409 season_past`(닫힌 시즌보다 먼저). PATCH ⑤a-2: `body` 키가 있고 지난 시즌이면 `season_past`(⑤a 뒤, ⑤b 앞).
- 있는 SELECT에 열만 더했다: 답 작성 시즌 잠금 문장(`past_season_interval`), `find_my_answer`(`past_season_interval`), 다이어리 `page` CTE(`roster_fixed_at`, `past_season_interval`). 새 문장·마이그레이션 없음.

## 결정
- 시계는 요청 시작 `now` 한 값(PM 결정 A). 잠근 뒤 다시 읽지 않는다.

## EXPLAIN (테스트 DB, 빈 표라 비용은 작다. 계획 모양이 같은지만 본다)
- 시즌 잠금 문장: `LockRows -> Index Scan using pk_seasons` (열만 늘었다).
- 다이어리 page: `HashAggregate(questions x answers via ix_answers_user_id) -> Index Scan pk_seasons`, 정렬·LIMIT 뒤 questions·answers(`uq_answers_question_id_user_id`) 조인. 이전과 같다.

## 문서 점검
- 고침: `docs/architecture/overview.md` (다이어리 줄 roster_fixed_at, 답 작성·수정 줄 season_past, InviteSeason stage).
- 안 고침: `server/README.md`(season_closed 예시만 있고 지난 시즌 예시 없음, 엔드포인트·환경 변수 변화 없음).
- 웹 타입은 web/ 몫: `web`에서 OpenAPI 타입 다시 만들기(frontend.md 5절 명령).

## 남은 일 / 웹이 알아야 할 것
- 웹: `stage`를 읽고 지난 시즌 묶음에서 "고치기"·새 답 쓰기를 숨긴다. 다이어리 `REFUSALS`와 마당 오류 처리에 `season_past`를 더한다(지금 웹 0.16.0은 일반 실패로 처리한다).

## QA 뒤 마무리
- `npm run api:types` 결과(`web/src/lib/api/openapi.json`, `schema.d.ts`)를 커밋했다. 이 두 파일만 web/을 썼다.
- `SeasonView.stage` 기본값은 None이다. 안 채우고 응답을 만들면 `ValueError`(단위 시험 있음).
- `npm run check`: 오류 2개, 모두 `web/src/lib/features/diary/model.test.ts` 184·185줄(시험 데이터에 필수 키 `stage`가 없다). web 담당 몫.
