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
