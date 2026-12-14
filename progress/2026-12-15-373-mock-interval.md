# 2026-12-15 — owner.test 간격 1ms 흔들림 (#373)

- **한 일**: 모의 `POST /seasons`가 요청의 reveal_at을 `revealIn = reveal - Date.now()`로 줄였다가 `owned()`에서 `Date.now() + revealIn`으로 다시 더했다. 두 `Date.now()` 사이에 1ms가 넘어가면 저장한 reveal_at이 요청과 1ms 달랐다. 그래서 `reveal + 30일`로 정한 past_season_at과의 간격이 30일보다 1ms 짧았다. `owned()`에 절대 시각 `revealAt`을 받게 하고 만들기 핸들러가 요청 시각을 그대로 넘긴다(`web/src/mocks/seasons.ts`).
- **결정**: 테스트 기대값은 그대로(±1ms 허용 안 함). 서버 계약대로 요청한 시각을 그대로 저장한다.
- **확인**: owner.test.ts 60번 반복 0 실패, lint·check(0 오류 0 경고)·vitest 778 통과.
- **남은 일**: QA.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/mocks/seasons.ts` `owned()`.
