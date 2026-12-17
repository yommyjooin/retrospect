# #542 #541 #543 프로필 수정·라벨 규칙·다이어리 칩·아지트 시안

> 독자: 에이전트와 PM. 상태: 진행 중 (대표 선택 대기).

## 한 일

- designer가 시안 세 개를 만들었다. check.py 결과: 세 파일 모두 fir·night에서 0건.
  - `design/current/profile-edit-542.html`·`.md`: 프로필 수정 3안(A 연필 배지 + 입력칸, B 두 줄 목록, C 큰 그림 + 글자 링크). 상태 4개 × 390·1280.
  - `design/current/diary-chip-541.html`·`.md`: 상태 칩 2안(A 가는 윤곽, B 옅은 면 + 윤곽). 둘 다 13/400, 높이 22.
  - `design/current/azit-layout-543.html`·`.md`: 아지트 3방향(가 카드, 나 책장, 다 방 띠).
- `docs/design/system.md`에 9-8 "칸 머리·보조 문장·버튼 글자" 소절을 넣었다. 어긋난 화면 목록이 함께 있다.
- `docs/design/references.md`에 레퍼런스 8개를 보탰다.
- 비교 페이지(artifact): https://claude.ai/artifact/UbALFeyR7SpjYU1yRcoKct. PNG는 artifact에만 있다.
- 이슈 #542·#541·#543에 같은 질문 5개를 남겼다. 라벨 `needs-owner`.

## 결정과 이유

- 세 프로필 안 모두 닉네임 버튼을 "글자를 고쳤을 때만 보임"으로 제안했다. 같은 모양 큰 버튼 두 개가 대표 불만의 원인이다. 대표 확인 필요(질문 2).
- 라벨 규칙은 새 토큰을 만들지 않았다. 기존 `--t-label`·`--t-body`·`--t-button`·`--t-button-s`를 역할 하나에 하나씩 붙였다.
- #543은 시안만 냈다. web/은 고치지 않았다(#489·#511 머지 뒤 구현).

## 남은 일

1. 대표 답을 이슈에 원문으로 옮긴다.
2. #542: 고른 안을 frontend-dev가 구현한다. 닉네임 버튼 숨김은 동작 변경이라 test-designer가 먼저 인수 테스트를 고친다.
3. #541: 고른 칩 규칙 한 줄을 system.md에 넣는다(초안은 `diary-chip-541.md`). frontend-dev가 `AnswerCard.svelte`·`Cover.svelte`·`ManageSeason.svelte`의 칩 CSS를 맞춘다. `SeasonPage.svelte`는 열린 PR #535가 고친다. 겹치면 PM에게.
4. 라벨 규칙에 어긋난 web/ 화면 7곳(system.md 9-8 표)을 구현 PR에서 고칠지 PM이 정한다.
5. qa-reviewer 검수, PR 초안.

## 막힌 것

- 대표 선택 대기.

## 다음 시작점

`design/current/profile-edit-542.md`, `design/current/diary-chip-541.md`, 이슈 #542 댓글.
