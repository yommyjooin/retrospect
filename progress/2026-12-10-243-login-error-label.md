# 2026-12-10 — #243 로그인·입력 오류 꼬리표 (frontend-dev)

- **한 일**
  - `web/src/lib/ui/InlineNote.svelte`를 새로 만들었다. 상자 없이 글 + 7x7 픽셀 아이콘(경고, 기다림은 모래시계).
  - `Field`, `BoxedInput`, `LoginSheet`의 오류·기다림 꼬리표가 이 부품을 쓴다.
  - `tokens.css`에 `--err-on-bg`(#FFB4AB)를, `global.css`에 면별 `--tx-err`를 더했다.
- **결정**
  - `--err-on-bg`는 `tokens.css`에 있다(`a4-base.css`와 같은 값, 같은 순서: `--err` 바로 뒤). 면별 `--tx-err` 연결만 `global.css`에 둔다.
  - `KakaoDeleteConfirm`의 `.errtag`는 그대로 뒀다(`system.md` 9-4 "적용": 먹 글 꼬리표).
  - 기다림 문구는 "마당을 불러오고 있어요"로 바꿨다(2026-12-10 대표 결정, content-writer 검토 뒤). `design/current` 시안은 designer가 고쳤다.
- **남은 일**
  - designer 확인: 모래시계 아이콘 크기(구현 7x7, 시안 9x11).
  - designer 확인: 경고 아이콘 색(구현은 글색을 따름, 시안은 #D7263D).
- **다음 시작점**: `web/src/lib/ui/InlineNote.svelte`.
