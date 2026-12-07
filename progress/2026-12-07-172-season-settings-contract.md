# 2026-12-07 — 시즌 설정 보강 계약 (#172 1/2)

- **한 일**: `contracts/seasons.md`에 로드맵 21 계약: 시즌 만들기 `visibility`(link/private)·`question_set`, `SeasonDetail`의 `question_set`·`contribute_closes_at`(reveal_at−72시간)·`past_season_at`(reveal_at+14일), `GET /season-options`(질문 세트 문장, 기본 19:00 Asia/Seoul), `PUT /seasons/{id}/reveal-at`(공개 전에만, 지금+1시간–365일), `PUT /seasons/{id}/visibility`(공개 전에만, 링크→혼자는 남의 답 행 0개일 때만), 혼자 시즌 주인의 `/invites/{code}/*`. `answers.md`에 짝 문장 둘.
- **결정**: 질문 세트 문장은 서버가 준다(웹·앱이 같은 값, 문장을 바꿀 때 앱을 다시 내지 않음). 원본은 `docs/content/questions/`, 바뀌면 계약 표를 같은 PR에서 고친다. 보태기 마감·전환 시각은 저장하지 않고 계산(공개일을 바꾸면 저절로 다시 계산). 공개일 바꾸기와 답 작성은 같은 시즌 잠금 아래에서 공개를 판단한다(QA 반려 1). 혼자 시즌 주인 경로 열기는 동작 변경 — 대표 승인은 이 PR 머지.
- **남은 일**: #172 2/2 구현 — test-designer(새 문장마다, 뒤집히는 기존 테스트 3개) → backend-dev 설계 메모(마이그레이션 0011 `question_set`, 잠금) → db-reviewer → qa-reviewer.
- **막힌 것**: 없음.
- **다음 시작점**: `docs/architecture/contracts/seasons.md` "`GET /season-options`" 절부터. 브랜치는 이 PR 머지 뒤 main에서.
