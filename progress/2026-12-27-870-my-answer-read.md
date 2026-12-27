# 2026-12-27 — 공개 뒤 내 답 카드는 내 답 읽기로 연다 (#870)

- **한 일**: 읽기 시트 [질문]의 내 답 카드가 고치기 상태가 아니라 내 답 읽기를 연다. 이름은 "내 답, 읽기"·"나만 보는 답, 읽기". 닫은 뒤 그 줄은 펼친 채이고 초점은 누른 카드다. `startEditing`·`editing`·`myCardEdit`를 지우고 `onedit`를 `onmine`으로 바꿨다(`web/src/routes/i/[code]/+page.svelte`, `web/src/lib/features/answer/`).
- **결정**: 읽기 시트는 글쓰기가 열린 동안 그리지 않으므로, 남긴 뒤에 쓰던 되돌리기(`restoreQ`)를 내 답 카드에도 쓰고 답 id(`restoreAnswer`)를 더했다. 시트를 계속 그려 두는 구조 변경은 하지 않았다. 되돌리기가 공개일 질문에서 "현재" 구역을 펴던 것도 고쳤다.
- **남은 일**: `docs/engineering/frontend.md` 1절의 `features/answer` 설명에 옛 서술(`onedit`, `startEditing`, 고치기 상태)이 남아 있다(이번 작업 범위 밖). 글쓰기를 닫으면 누른 줄 말고 다른 펼친 줄은 다시 접힌다(이전과 같다).
- **막힌 것**: 없음.
- **다음 시작점**: QA 검수.
