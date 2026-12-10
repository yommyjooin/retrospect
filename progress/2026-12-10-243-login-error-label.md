# 2026-12-10 — #243 로그인·입력 오류 꼬리표 (frontend-dev)

- **한 일**
  - `web/src/lib/ui/InlineNote.svelte`를 새로 만들었다. 상자 없이 글 + 7x7 픽셀 아이콘(경고, 기다림은 모래시계).
  - `Field`, `BoxedInput`, `LoginSheet`의 오류·기다림 꼬리표가 이 부품을 쓴다.
  - `global.css`에 `--err-on-bg`(#FFB4AB)와 면별 `--tx-err`를 더했다.
- **결정**
  - `--err-on-bg`를 `tokens.css`에 두지 않았다. `tokens-match` 검사가 시안 `design/current/a4-base.css`와 변수 전체를 비교한다. 시안에 없다.
  - `KakaoDeleteConfirm`의 `.errtag`는 그대로 뒀다(`system.md` 9-4 "적용": 먹 글 꼬리표).
- **남은 일**
  - designer: `a4-base.css`에 `--err-on-bg`를 더하면 `global.css`에서 `tokens.css`로 옮길 수 있다.
  - 항목 3(`loading` 문구 "마당을 불러오고 있어요")은 하지 않았다. `web/tests/acceptance/flow-01/entry.e2e.ts:84`가 옛 문구를 고정한다. PM 결정 대기.
- **다음 시작점**: `web/src/lib/ui/InlineNote.svelte`.
