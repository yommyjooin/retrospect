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

## QA 1차 (12-20, qa-reviewer, HEAD b1af376): 반려
- 앱 코드(Q11-590a 설명, #614 오류 글색)는 명세와 맞음. lint·check·vitest 1108·e2e 729/6 skip 통과.
- 사유: 높이 규칙 표 중 긴 미리보기·미리보기 바뀜·실패 줄 사라짐(내려 본 채)에 시험이 없어 뮤턴트 셋(M6 긴 미리보기 줄 넘김, M8 내 한마디 미리보기 띠 60px, M9 실패 줄 사라질 때 자리 안 맞춤)이 살아남음 → test-designer가 height.e2e에 더함. 403/404 띠 높이, 한 장에서 미리보기 바뀐 뒤 돌아온 자리도.
- 함께: season-view README·has-comments 머리의 "구현 전" 문장 정리, 429 기다림 줄 axe 시험(#614 완료 기준).
- 권고: AnswerFlip의 surface-theme은 넘겨보기에 원래 문제가 없었고 일관성으로 맞춘 것이다(마당 html이 이미 surface-theme).

## QA 2차 (12-20, qa-reviewer, HEAD 884d826): 반려
- 1차 사유(M6·M8·M9, 403/404 띠, 돌아온 자리, 429 axe, "구현 전" 문장)는 모두 풀림. 대상 세 파일 × 세 프로젝트 225/225, height repeat-each=3 243/243, lint·check 0.
- 사유: 새 뮤턴트 M12(`.pv`의 `overflow: hidden`만 지움)가 살아남음. 긴 미리보기 시험이 계산된 `text-overflow`만 보고 실제로 잘리는지는 보지 않음 → test-designer가 overflow가 잘리는지 단언을 더함.
- M10(사라질 때 맨 위에서도 보정)은 동등 뮤턴트. 권고: 돌아온 자리 시험의 측정 전 `waitForTimeout(300)`을 안정 poll로.

## QA 3차 (12-20, qa-reviewer, HEAD 924a2d1): 통과
- 2차 사유(M12)가 풀림. 긴 미리보기 시험이 미리보기 블록의 `overflow-x`(hidden·clip)와 보이는 글 끝 ≤ 꺾쇠·카드 끝을 본다. 앱 코드는 바뀌지 않음.
- 뮤턴트 M12·M6, 새 M13(`.pv` `flex: none`), 새 M14(`.pv` `margin-right: -48px`)가 모두 잡힘(각 12/12 실패).
- height.e2e.ts 세 프로젝트 repeat-each=3 243/243 통과. eslint 0, svelte-check 0.
- 돌아온 자리 시험의 측정 전 기다림을 스크롤 안정 poll로 바꿈(2차 권고).

## 다음 시작점
- PR(초안 → ready → CI). ci.yml을 고쳐 머지는 대표.
- 후속: #615(예외 뒤 불러오는 중에 남음), #619(360 다이어리 공개일 줄 한 줄 단언·띠 높이).
