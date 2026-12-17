# 2026-12-17 — 남의 아지트 시즌 안 화면의 한마디 (#511)

- **한 일**:
  - `web/src/lib/features/azit/SeasonView.svelte`: 방 주인의 답(`article`)마다 `CardComments`(isMine=false) 하나. article 안에 답 본문, `CommentThread`, `CommentBar`(nickname = 방 주인) 순서. 화면이 ready가 된 뒤 답마다 한 번 불러온다. 토스트(`Toast`)와 지우기 시트는 화면에 하나.
  - `features/answer/CommentDeleteSheet.svelte`: AnswerFlip의 지우기 확인 시트를 부품으로 옮겼다. AnswerFlip과 SeasonView가 같이 쓴다. 문구는 `answer/messages.ts` 그대로.
  - `features/answer/index.ts`: `CardComments`, `CommentThread`, `CommentBar`, `CommentDeleteSheet`를 내보낸다.
  - `CommentBar`에 `inline` prop(카드 안이면 좌우 여백 24를 없앤다). 넘겨보기의 모양은 그대로.
  - SeasonView 머리 주석을 지금 동작으로 고쳤다.
- **결정**:
  - 부품을 두 벌 만들지 않았다. `features/azit/`에는 한마디 목록·입력·상태 코드가 없다.
  - 한마디 GET이 403·404·409면 지금 `CardComments`처럼 그 답 아래 실패 한 줄 + "다시 시도하기"가 된다. 바꾸지 않았다(테스트 README 모호점 5는 planner 확인 대기).
  - 숨기기는 없다. `isMine=false`라 `CommentThread`가 숨기기 버튼을 그리지 않는다.
- **남은 일**:
  - AGENTS.md web 줄과 CI 목록(`ci.yml` web-e2e·webkit-390, `ci-steps.test.ts`)은 PM이 고쳤다(297d623, 이 커밋).
  - 로컬 webkit-390은 `/azit/*`·넘겨보기 모두 클릭이 "`<html>` intercepts pointer events"로 실패한다. main CI(fea953d)의 webkit-390 `hanmadi`는 통과했으므로 로컬 환경 문제로 본다(가정). PR CI의 webkit-390 결과로 확인한다.
  - 답장(1/8 뒤).
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/azit/SeasonView.svelte`. 한마디 규칙을 바꿀 때는 `features/answer/comments.svelte.ts`에서 바꾼다(넘겨보기와 같이 바뀐다).
