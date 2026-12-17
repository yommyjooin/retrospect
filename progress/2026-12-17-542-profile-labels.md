# #542 #541 #543 프로필 수정·라벨 규칙·다이어리 칩·아지트 시안

> 독자: 에이전트와 PM. 상태: QA 대기 (#542·#541 구현 끝, #543 시안만).

## 한 일

- 시안(designer, 3차까지): `design/current/profile-edit-542.*`, `diary-chip-541.*`, `azit-layout-543.*`. 비교 페이지(artifact): https://claude.ai/artifact/UbALFeyR7SpjYU1yRcoKct. PNG는 artifact에만 있다.
- 대표 결정 원문은 이슈 #542·#541·#543 댓글에 있다. 요약:
  - #542: 안 A. 얼굴 배지는 ⇄(8×8 격자, 원 36 그대로). 닉네임 버튼은 칸 글자를 고쳤을 때만 보인다. 더보기 "닉네임" 라벨은 칸 머리 규칙.
  - #541: 칩 안 B. 글자 가운데 맞춤(위아래 차이 4.5px → 0.5px).
  - #543: (가). 방 크기 고정, 시즌 여러 개면 목록만 스크롤, 작은 카드. 시즌 안은 꽉 찬 띠 + 기념품 그림. 내 아지트 기념품 가림 3안(대표 선택 대기).
- 규칙: `docs/design/system.md` 9-8(칸 머리·보조 문장·버튼 글자, 상태 칩).
- 명세: `docs/design/flows/12-more.md`(planner, 커밋 033d8b0), `docs/content/face-change-copy.md` 한 줄.
- 인수 테스트(test-designer, b015982): `web/tests/acceptance/face-change/`. 처음 16개 실패 → 구현 뒤 151개 통과. 변형 6개 모두 잡힘.
- 구현(frontend-dev, 6028e64·c6a985d·82db983):
  - `ProfileEdit.svelte`: 얼굴 그림 + ⇄ 배지 단추 하나, 닉네임 버튼 `{#if}`, 칸 머리·제안 칩 글자.
  - `SwapGlyph.svelte`(새), `ui/chip.css` `.status-chip`(새), `ui/Field.svelte` `reserveError`.
  - `MoreScreen`·`CreateSeason`·`DateTimeRows` 라벨 색, `AnswerCard`·`Cover`·`ManageSeason` 칩.
- 검사(frontend-dev 보고): lint 0, check 0/0, 단위 923 통과, face-change e2e 151 통과, diary·closed-season·more-icon e2e 293 통과(82db983 앞에서). acceptance diff 비어 있음.
- 후속 이슈: #551(닉네임 비교 — 정리하면 같은 이름), #552(아지트 주인 말풍선, 대표 질문 진행 중).

## 결정과 이유

- 닉네임 비교는 지금 구현(`trim()`)을 바꾸지 않았다. 명세 본문은 "글자 그대로"다. #551에서 함께 정한다.
- 닉네임 칸 오류 자리를 예약하지 않는다(`reserveError={false}`). 시안 간격(12px)을 따른다. 오류가 생기면 아래가 밀린다. 오류는 시트 확인 뒤에 나타나서 받아들였다.
- `diary/SeasonPage.svelte` `.dtag`, `azit/AzitRoom.svelte` 라벨 색은 고치지 않았다. 열린 PR #535가 그 파일을 고친다.

## 남은 일

1. qa-reviewer 검수. 결과를 이 파일에 보탠다.
2. PR 초안. `acceptance-change` 라벨 필요(인수 테스트 바뀜).
3. #535 머지 뒤: `SeasonPage.svelte` `.dtag`를 `.status-chip`으로, `AzitRoom.svelte` 라벨 색 `--on-bg`.
4. #543: 대표가 가림 안을 고른 뒤 #489·#511 머지 뒤 구현 이슈.
5. `12-more.md` 109줄 "불러오는 중 버튼은 꺼져 있다": 실제는 영역을 그리지 않는다(#487 이전부터). planner 몫.

## 막힌 것

- 없다. #543 가림 안·#552 쓰는 곳은 대표 답 대기.

## 다음 시작점

`web/src/lib/features/account/ProfileEdit.svelte`, `web/src/lib/ui/chip.css`, 이슈 #542 댓글.
