# #674 질문 다듬기 순서 바꾸기: ▲▼ 대신 ≡ 손잡이 (2026-12-22, frontend-dev)

## 한 일
- `web/src/lib/features/season/ReorderList.svelte` 새 부품: 구역 하나의 순서 목록. 오른쪽 ≡(48×48, 카드 밖), 눌러 들기(`aria-pressed`)·놓을 줄 누르기·같은 ≡/Esc 취소·마우스·손가락 끌기·≡ 400ms 길게 누르기·↑↓ 한 칸(초점 유지)·옮긴 뒤 `role=status`. 항목 둘 미만·`enabled=false`면 ≡ 없음.
- `CreateSeason.svelte`(2단계)와 `ManageSeason.svelte`(질문 다듬기)가 이 부품을 쓴다. ▲▼와 옛 HTML5 끌기·⠿ 제거. 만들기는 `create.ts` `moveToZoneIndex`, 관리는 놓을 때마다 `PATCH {zone_index}` 하나(차례 그대로면 안 보냄, 실패면 저장된 차례 그대로 + 토스트 한 줄).
- 문구 가안(`owner-messages.ts` createMessages `handleName`·`liftedHint`·`moved`): content-writer 확정 필요.
- CI: `.github/workflows/ci.yml` flow-04 목록과 `tests/rules/ci-steps.test.ts`에 `question-drag`.
- 문서: `frontend.md` season 줄, `web-client.md` 3절 `/manage` 항목.

## 결정과 이유
- `BubbleSheet`와 부품을 합치지 않았다. 그쪽은 입력칸·저장·시트 닫기와 얽혀 있어 합치면 #552 회귀 위험이 크다. 같은 동작(들기·끌기·길게 누르기·↑↓)을 질문 목록용으로 따로 썼다. 나중에 합치려면 ReorderList를 BubbleSheet 칸 목록에 쓰는 방향.
- 관리는 낙관적 갱신 없이 서버 응답 차례만 그린다(실패 되돌리기가 저절로 된다). 놓은 뒤 응답까지 줄이 제자리에 있다가 바뀐다.
- 편집 모드(− 단추, #675)는 하지 않았다. `ReorderList`의 `li` 앞쪽에 자리를 더하면 된다.

## 남은 일
- flows 05 47줄·10 18줄("끌기")·10 157줄은 ≡ 손잡이 서술이 없다(planner 몫, ▲▼ 서술은 없었음).
- content-writer: 위 가안 문구 3개.
- 구역에 질문이 하나뿐이면 카드가 손잡이 자리만큼 더 넓다(둘 이상인 구역과 오른쪽 끝이 다름). designer 확인.

## 다음 시작점
`web/src/lib/features/season/ReorderList.svelte`

## QA 1차 반려 (2026-12-22)
- 길게 누르기: suppress를 400ms 타이머가 아니라 pointerup(finish) 때 정한다(`longPressed`). 1.5초 눌러도 뗀 뒤 click이 들기를 풀지 않는다.
- 들린 동안 다른 구역 카드 누르기: window capture click에서 들기만 풀고 그 클릭은 막는다(고치기 시트 안 열림). 이 구역 밖 다른 곳은 들기만 푼다.
- ≡ 저장 중 `disabled` 대신 `aria-disabled` + 처리 무시(초점 유지). 알림 문구에 질문 글을 넣음(가안).
- `frontend.md` 207줄의 위로·아래로 서술을 ≡로.

## QA 결과 (qa-reviewer, 12-22, 2차): 통과

- 1차 반려 두 가지 고침: 1.5초 길게 눌렀다 떼도 들린 채(suppress를 뗄 때 정함), frontend.md 207줄 ≡ 서술.
- 인수 시험 diff 없음(45e6a98e..7a7c663d, 8be87a91 뒤). check, lint, vitest 1158, e2e flow-04 전체 3 프로젝트 570 통과·6 건너뜀.
- 수동 뮤턴트 1차 4개·2차 2개 모두 잡힘. 살아남은 키 locked 검사는 moveTo·run이 다시 막아 동작 같음.
- id로 찾기, 들기 없을 때 클릭 안 막음, 목록마다 window 리스너 정리, 저장 중 aria-disabled 처리 무시 확인.
- 남은 일: 문구 가안 3개(content-writer), flows 05·10 ≡ 서술(planner, #684), 하나뿐인 구역 카드 폭(designer, #675 5절과 함께), 다른 구역 ≡ 누름을 한 번에 들지(권고).
