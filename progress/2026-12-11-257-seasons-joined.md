# 2026-12-11 — GET /seasons에 답한 시즌 (#257)

- **한 일**: `GET /seasons`가 주인 시즌에 더해 세션 계정이 답한 시즌(주인 없는 시즌 포함)을 낸다. 항목은 `OwnedSeasonItem`(`SeasonDetail` + `is_owner: true` + `stage`)과 `JoinedSeasonItem`(`invite_code`·`title`·`object_type`·`reveal_at`·`stage`·`is_owner: false`). 응답 모델은 두 모양의 유니온(OpenAPI `SeasonPage.seasons`). 단위 테스트 추가·고침(`tests/unit/test_paging_internals.py`, `test_seasons_internals.py`). 문서: `overview.md`, `contracts/answers.md` 399행(시그니처 `now`), `server/README.md`.
- **결정**: 시즌 id를 주인 길과 답 길의 UNION으로 모은 뒤 `deleted_at`을 거르고 keyset은 그대로 둔다(`OR EXISTS`는 seasons를 모두 훑는다, db-reviewer 승인). 질문 쿼리는 주인 시즌 id만. `is_owner`는 파이썬에서 `owner_user_id == 세션 계정`. 쿼리 수 4 이하(인증 2 + 시즌 1 + 질문 0~1). 마이그레이션·새 인덱스 없음. `list_seasons`는 `now` 키워드를 받는다(`stage` 계산). 새 공개 이름 없음(`_ListedSeason`, `_stage_of`, `_season_item`은 `_` 이름).
- **남은 일**: `web/src/lib/api/openapi.json`과 웹 타입 갱신, 화면(시즌 탭 등)은 frontend-dev. `docs/architecture/web-client.md` 65·66행(`GET /seasons`에서 코드로 찾기)은 웹 몫이라 안 고쳤다. 답한 시즌의 `invite_code`로 시즌을 찾는 화면은 `is_owner`로 갈라야 한다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/api/openapi.json` 재생성(`docs/engineering/frontend.md` 5절), `server/app/features/seasons/service.py` `list_seasons`.
