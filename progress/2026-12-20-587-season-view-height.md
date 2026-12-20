# 2026-12-20 — 시즌 안 화면 높이 규칙 · 한마디 있음 설명 · 쓰기 오류 대비 (#587 #590 #614)

- **한 일**:
  - #587: 높이 측정 결과는 성공 0px, 5xx 실패 줄 +83px로 명세대로다. 이 건으로 앱 코드는 바꾸지 않았다. 참고: #587 이슈 측정 댓글의 "띠 34px"는 › 원의 높이다. 띠는 `min-height: 52px`다.
  - #590 Q11-590a(12-20 대표 "b"): `AnswerListCard.svelte`에서 미리보기할 한마디가 있을 때만 질문 단추에 `aria-describedby`를 붙이고, 숨은 글(`sr-only`) "한마디 있음"(`messages.cardHasComments`)을 가리킨다. 띠는 그대로 `aria-hidden`, 카드 `aria-label`·`aria-live` 변경 없음.
  - #614: 한 장 화면(`AnswerPage`)과 넘겨보기(`AnswerFlip`)의 뿌리 `.flip`에 `surface-theme`을 줘 오류 글색이 `--tx-err`=`--err-on-bg`(#FFB4AB)가 되게 했다. 새 값은 만들지 않았다. 이 PR에 넣었다.
- **결정**:
  - 오류 글색은 기존 토큰 `--err-on-bg`를 쓴다. `.flip`은 종이 면(`surface-paper`) 화면 안에 놓여 `--tx-err`가 어두운 바탕에서 `--err`로 잡혀 있었다.
  - 설명 글은 `messages.ts`에 둔다.
- **남은 일**: 후속 #615. 전체 e2e는 CI에서 돈다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/answer/AnswerListCard.svelte`, `web/tests/acceptance/season-view/has-comments.e2e.ts`. qa-reviewer 검수.
