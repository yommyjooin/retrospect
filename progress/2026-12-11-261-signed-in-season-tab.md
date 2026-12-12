# #261 로그인한 `/`와 로그인 끝을 시즌 탭으로 (2026-12-11, frontend-dev)

## 한 일
- `routes/+page.svelte`: 로그인한 사람이면 `/seasons`로 replace(바탕만 그림). 임시 화면(코드 화면 + "새 시즌 만들기")과 `newSeason()` 삭제. 로그인 끝은 시트 기록을 닫고 `/seasons` replace + 토스트.
- `routes/seasons/+page.svelte`: `NoticeToast`, 세션이 끝나면 토스트 없이 `/` replace(상태 `{}`), 링크 오류 코드 화면의 ←는 replaceState.
- `LinkError`: 로그인한 사람은 `/seasons`에 `{code: 'link-error'}`. `CodeEntry`의 `oncreate` 삭제.
- 그만두기(`/seasons/new`, `/more/delete`)와 시즌 지우기 뒤 이동을 `/seasons`로.
- 문서: `docs/architecture/web-client.md`(`/` 행, 적용(#261)), `docs/engineering/frontend.md`.

## 결정과 이유
- 카카오 다른 브라우저 새 계정의 닉네임 짓기는 `/` 위에 연다(가장 단순, 테스트는 열리는 것만 봄).
- `page_view`에 `/`를 따로 보내지 않는다(replace로 바로 `/seasons`).

## 남은 일 / 막힌 것
- 없음. 검수는 qa-reviewer.

## 다음 시작점
- `web/src/routes/+page.svelte`, `web/src/routes/seasons/+page.svelte`
