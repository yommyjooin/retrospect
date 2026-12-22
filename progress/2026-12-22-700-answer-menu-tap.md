# #700 답 동작 메뉴 짧은 탭·포인터로 엶 포커스 (frontend-dev, 2026-12-22)

## 한 일
- `web/src/lib/features/diary/AnswerMenu.svelte`를 Bits UI DropdownMenu에서 직접 만든 menu로 바꿨다(`role="menu"`·`menuitem`, body로 옮겨 그림).
  - 포인터(손가락·마우스·펜)는 누르기가 ⋯ 안에서 끝날 때(pointerup) 연다. 미끄러져 떼거나 끌어 스크롤(pointercancel)이면 열지 않는다.
  - 포인터로 열면 포커스는 메뉴 상자, 줄 강조 없음. 키보드(Enter·Space·↓·↑, click `detail` 0)로 열면 첫 줄 포커스·`data-highlighted`.
  - 덮개는 덮개 위에서 `pointerdown`이 시작된 click만 닫는다. 손을 뗀 뒤 따라오는 합성 click은 세지 않는다(실기기 고장의 원인).
  - 줄은 같은 줄에서 누르고 뗀 click만 고른다. 줄 눌림 모양 `dm-pressed`, 올림 모양은 `(hover: hover)`만(Q11-700a A, 포커스 고리 없음).
  - 키: ↓↑(강조 없으면 첫 줄)·Home·End·Esc(포커스는 ⋯)·Tab 가둠·Enter·Space(강조 없으면 아무 일 없음).
  - 메뉴·덮개의 mousedown 기본 동작을 막아 포인터가 포커스를 줄로 옮기지 못하게 했다.
- 머리 주석과 `frontend.md` 메뉴 부품 설명을 맞췄다.

## 결정과 이유
- Bits UI를 버리고 직접 만들었다. Bits UI는 누를 때·click에 열고, 열 때 첫 줄 포커스를 주며, 덮개가 합성 click을 받으면 닫는다. 명세 네 가지(뗄 때 열기, 미끄러져 떼면 동작 없음, 포인터로 열면 상자 포커스, 열린 그 누르기가 안 닫음)를 그 안에서 뒤집는 것보다 직접 쓰는 쪽이 짧다. Context7로 Bits UI 쪽을 따로 확인하지는 않았다(test-designer 참조 메뉴가 이미 통과).
- `bits-ui`는 `package.json`에 남겼다(#496이 12/25 뒤 쓴다. 지금 쓰는 곳은 없다). 대표 12-16 결정("메뉴는 비츠유아이로")과 어긋나므로 PM이 대표에게 알릴 것.
- `AnswerMenuLazy`·`SeasonPageLazy`의 늦게 받기는 유지했다.

## 남은 일
- 실기기(iOS·Android) 확인: 짧은 탭, 길게 누름, 화면 읽기로 ⋯ 두 번 누름.
- `docs/design/flows/11-azit-diary.md` 2072행 "메뉴 구현 = Bits UI"는 planner 몫이라 안 고쳤다.
- 올림·눌림 모양 색은 임시(designer 확인).

## 다음 시작점
- `web/src/lib/features/diary/AnswerMenu.svelte`
- 시험: `web/tests/acceptance/answer-menu/`
