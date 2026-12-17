# #542 #541 #543 프로필 수정·라벨 규칙·다이어리 칩·아지트 시안

> 독자: 에이전트와 PM. 상태: QA 통과(2차, 5a6b8e9). PR 초안. #543·#552는 시안만.

## 한 일

- 시안(designer, 3차까지): `design/current/profile-edit-542.*`, `diary-chip-541.*`, `azit-layout-543.*`. 비교 페이지(artifact): https://claude.ai/artifact/UbALFeyR7SpjYU1yRcoKct. PNG는 artifact에만 있다.
- 대표 결정 원문은 이슈 #542·#541·#543 댓글에 있다. 요약:
  - #542: 안 A. 얼굴 배지는 ⇄(9×9 격자, 원 36 그대로. 8×8을 그려 보였으나 대표가 "배지는 9*9로 진행"). 닉네임 버튼은 칸 글자를 고쳤을 때만 보인다. 더보기 "닉네임" 라벨은 칸 머리 규칙.
  - #541: 칩 안 B. 글자 가운데 맞춤(실제 다이어리 화면 위아래 차이 0~0.81px, QA 측정).
  - #543: (가). 방 크기 고정, 시즌 여러 개면 목록만 스크롤, 작은 카드. 시즌 안은 꽉 찬 띠 + 기념품 그림. 내 아지트 기념품은 2차 흐림을 blur 4px로(가림 3안은 고르지 않음, 대표 12-17).
- 규칙: `docs/design/system.md` 9-8(칸 머리·보조 문장·버튼 글자, 상태 칩).
- 명세: `docs/design/flows/12-more.md`(planner, 커밋 033d8b0), `docs/content/face-change-copy.md`(닉네임 버튼, 얼굴 단추 스크린리더 다섯 줄).
- 인수 테스트(test-designer, b015982): `web/tests/acceptance/face-change/`. 처음 16개 실패 → 구현 뒤 151개 통과. 변형 6개 모두 잡힘.
- 구현(frontend-dev, 6028e64·c6a985d·82db983, PM 56524a4 배지 9×9 되돌림):
  - `ProfileEdit.svelte`: 얼굴 그림 + ⇄ 배지 단추 하나, 닉네임 버튼 `{#if}`, 칸 머리·제안 칩 글자.
  - `SwapGlyph.svelte`(새), `ui/chip.css` `.status-chip`(새), `ui/Field.svelte` `reserveError`.
  - `MoreScreen`·`CreateSeason`·`DateTimeRows` 라벨 색, `AnswerCard`·`Cover`·`ManageSeason` 칩.
- 검사(qa-reviewer, 56524a4): lint 0, check 0/0(1763 파일), 단위 923 통과, e2e chromium-390 face-change·diary·closed-season·more-icon 444 통과. acceptance diff 비어 있음.
- 후속 이슈: #551(닉네임 비교 — 정리하면 같은 이름), #552(아지트 주인 말풍선, 대표 질문 진행 중).

## 결정과 이유

- 닉네임 비교는 지금 구현(`trim()`)을 바꾸지 않았다. 명세 본문은 "글자 그대로"다. #551에서 함께 정한다.
- 닉네임 칸 오류 자리를 예약하지 않는다(`reserveError={false}`). 시안 간격(12px)을 따른다. 오류가 생기면 아래가 밀린다. 오류는 시트 확인 뒤에 나타나서 받아들였다.
- `diary/SeasonPage.svelte` `.dtag`, `azit/AzitRoom.svelte` 라벨 색은 고치지 않았다. 열린 PR #535가 그 파일을 고친다.

## 남은 일

1. PM: ready로 바꾸고 CI 한 번. 머지는 대표 승인 뒤.
2. PR 초안(열림). `acceptance-change` 라벨 필요(인수 테스트 바뀜).
3. #535 머지 뒤: `SeasonPage.svelte` `.dtag`를 `.status-chip`으로, `AzitRoom.svelte` 라벨 색 `--on-bg`.
4. #543: #489·#511 머지 뒤 구현 이슈(시안 확정).
5. `12-more.md` 잠긴 얼굴 이름 하나로 맞추기(planner).
6. `12-more.md` 109줄 "불러오는 중 버튼은 꺼져 있다": 실제는 영역을 그리지 않는다(#487 이전부터). planner 몫.

## QA 1차 (qa-reviewer, 56524a4): 반려

- 사유 1: 이 노트가 배지를 8×8로 적었다. 커밋 목록에 56524a4가 없었다. → 고침.
- 사유 2: `docs/content/face-change-copy.md` 스크린리더 표가 얼굴 단추(보이는 글자 없음, `aria-label`)와 어긋났다. → 35·119·126·129줄 고침.
- 코드 결함 없음. 뮤테이션 7개 중 4개 잡힘. 살아남은 3개(얼굴 단추 보내는 중 꺼짐, Field 기본 오류 자리, 상태 칩 클래스)는 테스트 공백이다. 후속 이슈로 넘긴다.
- 사소한 것: 칩 가운데 맞춤은 칩이 정수 y에 놓이면 위아래 차이 1.5~1.75px까지 흔들린다(지금 화면은 0~0.81px). 닉네임 칸 `reserveError={false}`(오류가 생기면 아래가 밀림)는 PM이 받아들였다.

## QA 2차 (qa-reviewer, 5a6b8e9): 통과

- 반려 두 건 고쳐짐 확인. web/ 변경 없음이라 1차 검사 숫자가 유효하다.
- 남은 차이(이전부터): `12-more.md` 스크린리더 표의 잠긴 얼굴 이름 "지금 얼굴: …" vs 구현·copy "내 사람 아이콘: …". planner 몫.

## 막힌 것

- 없다. #552 말풍선 화면은 대표 결정 끝(12-17, 원문은 #552 댓글): 한 줄 안내 말풍선, 연필 원 배지, 칸 안 ×·칸 밖 ≡·칸 아래 12/20(칸 배치 A), "＋ 말풍선 추가", "아지트에 방문한 사람에게 보여요.", 20자 알림 없음. 시안 `design/current/azit-bubble-552.*`, 문구 `docs/content/azit-bubble-copy.md`. 다음은 planner 명세(데이터·API·12/25 범위·비속어 거르기).

## 다음 시작점

`web/src/lib/features/account/ProfileEdit.svelte`, `web/src/lib/ui/chip.css`, 이슈 #542 댓글.
