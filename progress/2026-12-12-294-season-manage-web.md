# 2026-12-12 — 시즌 만들기·관리 웹 계약 연결 (#294)

> 독자: PM, qa-reviewer, frontend-dev. 상태: 구현 검수 대기.

- **한 일**. 만들기는 `GET /season-options`의 질문 문장·구역·공개일 질문과 기본 공개 시각을 쓴다. 시즌 이름은 `PATCH`의 `{title}`, 지난 시즌 전환일은 `PUT /seasons/{season_id}/past-season-at`의 `{past_season_at}`으로 보낸다. 함께한 사람은 시즌 요약의 `participants`에서 받고 나 먼저, 나머지는 가나다순으로 보인다. 답이 달린 질문은 글만 잠근다. 열린 공개 전 시즌에서는 구역 변경과 구역 내 순서 변경을 할 수 있다. 순서 변경은 끌기 또는 위로·아래로 버튼으로 하고, `{zone_index}`만 보낸 뒤 서버가 돌려준 순서를 그린다.
- **결정**. 전환일 선택기의 첫날은 서울 시간 기준 공개일 + 1일과 지금 + 1시간 중 늦은 날이다. 저장 때도 두 경계를 모두 확인한다. 질문 고치기 시트는 관리의 기존 버튼 이름 “저장”을 쓴다. 보이는 답을 모두 없애는 보관·지우기 요청의 거절은 이름·수 없이 토스트로 알린다.
- **확인**. 시작 시 브라우저 `flow-04` (chromium-390) 125 통과, 12 실패. 첫 구현 검증에서 관련 브라우저 364 통과, 1 건너뜀. 서버 OpenAPI를 다시 생성했고 생성 파일 차이는 없었다. 인수 테스트 파일은 `8133cf9`와 같다. 추가로 적용한 혼자 시즌 마당의 시즌 요약과 터치 순서 변경을 포함한 최종 로그는 `/tmp/codex-294-after.log`.
- **문서 점검**. `docs/architecture/web-client.md`와 `docs/engineering/frontend.md`의 만드는 화면·관리 화면 설명을 정리했다. 계약 원문은 각 요청의 검증과 오류 코드 기준이다.
- **남은 일**. QA에서 `zone_index` 요청의 키와 같은 구역에서만 옮기는지, 터치 끌기와 위로·아래로 버튼을 확인한다. #296에서는 만들기와 관리의 공개일 질문 한 개 전제를 0–3개에 맞춰 바꾼다. 이 PR의 기존 한도와 질문 수 검사는 #296의 계약을 기다린다.
- **막힌 것**. 구현을 막는 대표 결정 없음.
- **다음 시작점**. `web/src/lib/features/season/ManageSeason.svelte`, `web/src/lib/features/season/CreateSeason.svelte`, `web/tests/acceptance/flow-04/README.md`.
