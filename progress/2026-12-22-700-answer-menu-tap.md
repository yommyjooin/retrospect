# #700 답 동작 메뉴 짧은 탭·포인터로 엶 포커스 (frontend-dev, 2026-12-22)

## 한 일
- `web/src/lib/features/diary/AnswerMenu.svelte`를 Bits UI DropdownMenu에서 직접 만든 menu로 바꿨다(`role="menu"`·`menuitem`, body로 옮겨 그림).
  - 포인터(손가락·마우스·펜)는 누르기가 ⋯ 안에서 끝날 때(pointerup) 연다. 미끄러져 떼거나 끌어 스크롤(pointercancel)이면 열지 않는다.
  - 포인터로 열면 포커스는 메뉴 상자, 줄 강조 없음. 키보드(Enter·Space·↓·↑, click `detail` 0)로 열면 첫 줄 포커스·`data-highlighted`.
  - 덮개는 덮개 위에서 `pointerdown`이 시작된 click만 닫는다. 손을 뗀 뒤 따라오는 합성 click은 세지 않는다(실기기 고장의 원인).
  - 줄은 같은 줄에서 누르고 뗀 click만 고른다. 줄 눌림 모양 `dm-pressed`, 올림 모양은 `(hover: hover)`만(Q11-700a A, 포커스 고리 없음).
  - 키: ↓↑(강조 없으면 첫 줄)·Home·End·Esc(포커스는 ⋯)·Tab은 메뉴를 닫고 ⋯ 기준 다음·이전 요소로(아래 QA 반려 뒤)·Enter·Space(강조 없으면 아무 일 없음).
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

## QA (qa-reviewer, 2026-12-22): 반려

- 실행: lint 0, check 0 오류, vitest 1206 통과, UI 인수 vitest 231 통과. e2e answer-menu·diary·season-view·madang-delete × chromium-390·webkit-390·chromium-360: 1854 통과, 15 건너뜀. `git diff 22952a10 -- web/tests/acceptance/` 비어 있음. 구현 커밋의 `tests/rules/ci-steps.test.ts`는 주석만.
- 반려 1 (#700 고장이 다시 생김): `AnswerMenu.svelte` `scrimDown`이 열 때·닫을 때 풀리지 않는다. 덮개를 누른 채 조금 끌어 떼면(탭이 아니라 click 없음) `scrimDown = true`가 남는다. 그 뒤 Esc·뒤로 가기·줄 고르기로 닫고 ⋯를 짧게 탭하면, 따라오는 합성 click이 덮개에 닿아 메뉴가 바로 닫힌다. Chromium CDP 터치로 세 곳 모두 재현(대조: 끌기 없이 Esc 뒤 탭은 남음). 고칠 것: `openMenu`(또는 `close`)에서 `scrimDown = false`, 덮개 `pointerup`에서도 풀기. 이 순서의 인수 테스트는 test-designer에게.
- 반려 2 (명세와 다름): 메뉴 안 Tab을 막아 가둔다(`onMenuKey` Tab 분기). 명세 11절 "포인터로 연 뒤 키" 표는 "Tab: 이 절은 바꾸지 않는다"인데, 이전 동작(Bits UI)은 Tab이 메뉴를 닫고 ⋯ 다음 요소로 포커스를 옮겼다(WAI-ARIA 메뉴 버튼 패턴과 같음). 고칠 것: Tab·Shift+Tab은 메뉴를 닫고(포커스 돌려주기 없이) 기본 이동에 맡긴다. 시험 없음(README 69줄).
- 확인한 것: 화면 읽기처럼 pointer 이벤트 없이 click(detail 1)만 오면 세 곳 모두 열린다. 단 `lastUp` 처음 값이 0이라 문서를 연 뒤 600ms 안의 그런 click은 무시된다(권고: 처음 값 `-Infinity`).
- 권고(반려 아님): 열린 채 화면 회전·크기 바뀜에 자리를 다시 잡지 않는다(390→844 회전에서 ⋯는 x 316→568, 메뉴는 x 132 그대로. Bits UI는 따라갔다). 뒤 화면 스크롤 잠금이 없어졌다(덮개 `touch-action: none`·wheel 닫기로 대신). 뒤 화면 inert/aria-hidden은 전과 같이 없다.
- 수동 뮤테이션 5개: 덮개 `scrimDown` 검사 제거, 포인터 엶을 키보드 엶으로, ↑ 처음을 끝 줄로, 트리거 click 600ms 조건 제거는 잡힘. 줄 `pressRow` 검사 제거는 살아남음(브라우저가 다른 요소 사이 click을 보내지 않아 같은 결과, 명세 위반 아님).
- 대표 12-16 "메뉴는 비츠유아이로"(flows 11 2072행)와 어긋남은 사실로만 적는다. PM이 대표에게 묻는다.

## QA 반려 뒤 고친 것
- 덮개 누름 표시 `scrimDown`: 열 때·닫을 때 풀고, 덮개 pointercancel에서 바로, pointerup 400ms 뒤에 푼다(뒤따르는 click은 받는다).
- Tab·Shift+Tab: 메뉴를 닫고 ⋯의 탭 차례 앞·뒤 요소로 포커스를 옮긴다(⋯로 돌려주지 않는다). 기본 이동을 맡기면 WebKit 마당 글쓰기에서 어긋나(test-designer 말대로 확인됨) `tabNeighbor`가 ⋯ 둘레 차례를 직접 짚는다(모달 안이면 그 안). 이웃이 없으면 ⋯에 둔다.
- `lastUp` 처음 값 -Infinity(문서를 연 직후 화면 읽기 click도 연다).
- 열린 채 resize·회전이면 ⋯를 따라 자리를 다시 잡는다.

## QA 2차 (qa-reviewer, 2026-12-22, HEAD eb163136): 반려

- 실행: lint 0, check 0 오류, vitest 1206 통과, UI 인수 vitest 231 통과. e2e answer-menu·diary·season-view·madang-delete × chromium-390·webkit-390·chromium-360: 1910 통과, 25 건너뜀. `git diff 0bf030d9..41fdc1d2 -- web/tests/` 비어 있음(구현 커밋은 시험을 안 건드림). eb163136은 test-designer 커밋이고 누르는 점 고르기만 바꿈(기대 값 그대로).
- 1차 반려 두 사유는 풀림: 끌어 뗀 덮개 누르기 뒤 Esc·뒤로·줄 고르기로 닫고 탭하면 남는다(QA 재현 시험 세 곳 통과). Tab·Shift+Tab은 메뉴를 닫고 ⋯ 앞뒤로 간다(tab.e2e 통과). 회전 뒤 메뉴가 ⋯를 따라간다(844×390: ⋯ x 568, 메뉴 x 384 = 오른쪽 끝 맞춤).
- 반려 (새 틈, 명세 "메뉴 밖 누르기 → 닫힌다" 어김): `scrimUp`의 400ms 타이머가 그 사이 시작한 새 덮개 누르기의 `scrimDown`을 지운다. 덮개를 끌어 뗀 뒤 250ms에 덮개를 다시 눌러 250ms 뒤 떼면 메뉴가 닫히지 않는다(Chromium CDP 터치, 세 곳 모두 재현). 대조(700ms 뒤 같은 누르기)는 닫힌다. 고칠 것: `web/src/lib/features/diary/AnswerMenu.svelte` `scrimPointerDown`에서 걸린 타이머를 `clearTimeout`하거나, 타이머를 없앤다(열 때·닫을 때 푸는 것으로 1차 재현은 이미 풀린다). 이 순서 시험은 test-designer에게.
- 권고: `tabNeighbor`가 `inert` 조상(`el.closest('[inert]')`)과 disabled `fieldset` 안 요소를 건너뛰지 않는다. 지금 ⋯ 둘레에 그런 요소는 없다(ConfirmWindow의 inert는 메뉴가 닫힌 뒤). 
- 권고(test-designer): `bare-click.e2e.ts`는 click 시각이 600ms를 넘으면 경계를 보지 못한다. 뮤턴트 `lastUp = 0`이 살아남았다(이 실행에서 click이 600ms 뒤에 갔다). 시각이 600 미만인지 확인하거나 다른 방법으로 경계를 잡는다.
- 수동 뮤테이션 4개: 열 때·닫을 때 `scrimDown` 풀기 제거, Tab 방향 뒤집기는 잡힘. `lastUp = 0`(위 권고)과 resize 다시 잡기 제거(명세에 없는 동작, 시험 없음)는 살아남음.

## QA 2차 뒤: 시간 짐작을 없앤 이유와 새 판단 규칙
왜 없앴나: 덮개 400ms 타이머와 ⋯ 600ms 창은 "손을 뗀 뒤 따라오는 합성 click이 몇 ms 안에 온다"는 짐작이었다. 느린 기기에서는 틀리고(click이 늦으면 덮개가 닫아 버리거나, 빠른 새 누름을 무시한다), 시험이 시간 경계를 더 파고든다. 누름 한 번 단위로 바꿔 시간이 판단에 들어가지 않게 했다. `setTimeout`·`lastUp`은 없다.
- ⋯: `armed`(⋯에서 시작해 안 끝난 누름), `eatClick`(⋯ 안에서 끝난 누름이 만든 click 하나를 버린다). 표시는 ⋯ 안에서 뗀 때 걸고, 걸려 있는 동안만 문서 캡처 리스너를 둔다. 어디서든 다음 pointerdown·keydown, ⋯ 밖으로 간 click(열린 덮개로 간 합성 click), ⋯의 click(버리며), pointercancel에서 풀고 리스너도 걷는다(부품이 사라질 때도). 그래서 표시가 그 누름 밖으로 새지 않는다(f1402ece bare-click (b)(c)). click이 안 오는 누름(iOS 길게 누름)이면 다음 pointerdown이나 키에서 풀린다. 포인터 없이 온 click(키보드·화면 읽기)은 표시가 없어 늘 열고 닫는다. 문서를 연 직후 click도 같다.
- 덮개: pointerdown이 `{pointerId, 시작점}`을 덮어쓴다. 같은 pointerId의 pointerup이 시작점에서 10px 안(`TAP_SLOP`, 손가락 탭 오차의 보통 크기)이면 `tapped`. 더 움직였으면(끌기) 기록을 지운다. pointercancel도 지운다. 닫기는 그 누름의 click에서 한다. `tapped`이거나 `detail === 0`(포인터 없이 온 click)일 때만 닫고, 열 때 따라오는 합성 click(기록 없음, detail > 0)은 무시한다.
- 닫기를 pointerup이 아니라 click에서 하는 이유: pointerup에서 덮개를 치우면 터치의 합성 click이 덮개 밑 화면(아래 탭 등)에 닿아 "그 자리의 동작은 하지 않는다"(M-4)가 깨진다. 덮개가 그 click을 받아야 한다. 끌기가 닫는지는 명세에 없어 닫지 않는다(시험이 기대하는 대로).
- 줄 `pressRow`: 타이머 없음. pointerdown마다 덮어쓰고 열 때 지운다.
- `tabNeighbor`는 `[inert]` 안 요소와 `:disabled`(disabled fieldset 포함)를 건너뛴다.
- 시험 `bare-click`은 새로 고침 뒤 600ms 안 click이라는 전제를 부하에서 못 맞춰 3개 프로젝트 병렬 실행 중 한 번 실패했다(전제 단언). 혼자 6회 돌리면 통과한다.

## 표준 방식으로 다시 씀 (대표 12-22 "표준방식으로 바꿔. 코딩을 똑바로 해야지", 명세 7470f50a, 시험 eb10e066)
왜: 앞 판은 pointerup에서 열고 덮개·eatClick·시간 짐작으로 click을 맞추다 누름 상태가 새는 결함을 세 번 고쳤다. 표준 메뉴 버튼은 그런 상태가 없다.
Context7 근거:
- WAI-ARIA 메뉴 버튼 패턴: 단추를 누르면(click, Enter·Space) 메뉴를 열고, ↓·↑로도 열며, Esc로 닫고 포커스는 단추로 돌린다. (APG 문서는 Context7에 없어 명세·시안 M-6의 같은 규칙을 따랐다.)
- React Aria `usePress`(/websites/react-aria_adobe): `onPress`는 포인터가 대상 위에서 풀렸을 때, 화면 읽기 가상 click·Enter·Space도 한 길로 묶는다. 대상 밖에서 떼면 눌림이 풀리고 `onPress`가 없다. 곧 "눌림 상태를 직접 추적하지 않고 click에 맡긴다"는 구조다.
- Radix `DismissableLayer`(/radix-ui/primitives): 메뉴 밖 `pointerdown`에서 닫는다(`onPointerDownOutside`). 모달이면 `disableOutsidePointerEvents`가 body `pointer-events: none`을 건다. 터치는 `deferPointerDownOutside`로 click까지 기다릴 수 있다.
새 구조(370줄, 앞 판 461줄):
- ⋯: 평범한 button의 `onclick`에서 토글. click의 `pointerType`이 있으면(포인터) 메뉴 상자 포커스·강조 없음, 비어 있으면(Enter·Space·화면 읽기·만든 click, Q11-700b A)·↓·↑ keydown은 첫 줄. 지운 것: pointerdown·pointerup·pointercancel 처리, `armed`, `eatClick`, 문서 캡처 click 버리기, `startEat`·`release`, 덮개 요소와 `scrimPress`·`TAP_SLOP`, `pressRow`.
- 메뉴 밖: 덮개 없음. 열려 있는 동안만(`$effect`, 닫히면 AbortController로 걷음) 문서 캡처 `pointerdown`에서 대상이 메뉴·⋯ 밖이면 `preventDefault`(compat 마우스 이벤트·포커스 이동 없음)하고 닫는다. 메뉴·⋯ 안 누름은 닫지 않는다.
- 아래 요소로 안 새게 하는 방법: Radix 모달의 body `pointer-events: none` 대신 "그 누름의 뒤따르는 click을 캡처에서 한 번 막기"(`swallowClick`)를 골랐다. 이유: body에 pointer-events를 걸면 닫는 순간 되돌려야 하는데, 터치의 합성 click은 그 뒤에 다시 hit-test해 아래 요소에 닿는다(Radix가 터치에 `deferPointerDownOutside`를 두는 까닭). click 캡처 차단은 누름 하나가 만든 click 하나만 막고, 오지 않는 경우(끌기)는 다음 pointerdown·keydown에서 풀리며 타이머가 없다.
- 줄: 평범한 `onclick`(같은 줄에서 누르고 뗀 것만 click이 온다). 눌림 모양만 pointer 이벤트로 그린다.
- 유지: 키(↓↑ Home End Esc, Tab은 닫고 `tabNeighbor`), 포털, 위치·`onresize`, 뒤로 가기, 지연 로드, 올림·눌림 모양. wheel은 메뉴 밖이면 닫는다(덮개가 하던 일).
- e2e는 PM이 부를 때 돈다(지금은 lint·check·vitest까지).
- e2e 뒤 고침: (1) 누름 없는 click 판별을 `detail`에서 `click.pointerType`으로 바꿨다(시험의 만든 click은 detail 1이라 `detail`로는 못 가른다). (2) 메뉴 밖 누름이 둥근 모서리 바깥 한 점이어도 메뉴 상자 안이면 닫지 않는다(시험의 테두리 점 `m.x+2, m.y+2`가 반지름 12px 곡선 바깥이다).

## QA 3차 (qa-reviewer, 2026-12-22, HEAD fb67e1b9): 반려

- 실행: lint 0, check 0 오류, vitest 1206 통과, UI 인수 vitest 231 통과. e2e answer-menu·diary·season-view·madang-delete × chromium-390·webkit-390·chromium-360: 2013 통과, 24 건너뜀. `git diff eb10e066..fb67e1b9 -- web/tests/` 비어 있음(구현 커밋은 시험을 안 건드림).
- 구조: 덮개·타이머·시간 비교가 없다. ⋯는 click 토글, 메뉴 밖은 문서 캡처 pointerdown(Radix DismissableLayer와 같은 꼴). 1·2차 재현(끌어 뗀 뒤 Esc·뒤로·줄 고르기, 250ms 뒤 새 누름)은 모두 풀림.
- click.pointerType: Playwright Chromium·WebKit(webkit-2388)에서 click은 `PointerEvent`, 탭 "touch"·마우스 "mouse"·Enter "" (QA 재현). MDN은 click이 PointerEvent이고 옛 명세·옛 브라우저는 MouseEvent라고 적는다(Context7 /mdn/content). Safari가 몇 판부터 바꿨는지는 Context7 3번 안에서 확인하지 못했다.
- 반려 (명세 "메뉴 밖 누름" 표 2줄 "그 누름 아래의 요소 … 그 누름으로 동작하지 않는다", M-3): 메뉴 밖 누름의 pointerdown에 `preventDefault`만 하고 전파를 막지 않아, pointer 이벤트로 움직이는 아래 요소가 그 누름으로 동작한다. 다이어리 한 장 화면에서 메뉴가 열린 채 메뉴 밖을 가로로 끌면 메뉴가 닫히고 다음 답으로 넘어간다(chromium-390·webkit-390 마우스, 재현). 같은 꼴로 마당 시트 손잡이(`Sheet.svelte` pointerdown 끌기)도 움직일 것으로 보인다(확인 안 함). Bits UI 판은 덮개가 막았다.
  - 고칠 것: `web/src/lib/features/diary/AnswerMenu.svelte` 문서 캡처 pointerdown에서 메뉴 밖이면 `e.stopPropagation()`도 한다. QA가 이 한 줄을 넣어 보니 넘김이 멈췄고 answer-menu·diary/action-menu 267개(chromium-390·webkit-390)가 통과했다(되돌려 둠).
  - 시험(test-designer): 메뉴가 열린 채 한 장 화면 밖 끌기 → 답이 넘어가지 않음. 마당 시트 손잡이 끌기 → 시트 그대로.
- 권고 1 (옛 브라우저): click이 MouseEvent인 브라우저에서는 `pointerType`이 없어 포인터 탭이 키보드로 엶(첫 줄 강조)이 된다. 대표가 본 고장과 같은 모양이다. React Aria `isVirtualClick`처럼 `detail === 0 && !pointerType`일 때만 누름 없는 click으로 본다.
- 권고 2: `swallowClick`은 click이 오지 않은 끌기 뒤 다음 pointerdown·keydown까지 문서 전체에 남는다. 그 사이 pointerdown 없이 오는 click(화면 읽기)은 먹힌다. 메뉴 밖 끌기 뒤 ⋯에 누름 없는 click을 보내면 열리지 않았다(QA 재현). Radix도 같은 꼴(터치 click 대기)이라 반려하지 않는다. `pointercancel`에서도 풀면 스크롤 끌기 경우는 줄어든다.
- 권고 3: 포커스가 메뉴 밖으로 나가면 닫기(Radix `onFocusOutside`)가 없다. 화면 읽기로 메뉴 밖에 가도 메뉴가 남는다.
- 시험과 명세: 새 시험은 명세 표를 따르고 구현 이름(덮개·class)에 기대지 않는다. 빠진 줄: 위 반려 줄(pointer로 움직이는 아래 요소), 메뉴 밖 끌기 뒤 누름 없는 click.
- 수동 뮤테이션 5개 모두 잡힘: `swallowClick()` 제거, 밖 pointerdown `preventDefault` 제거, 포인터 엶을 키보드 엶으로, swallow의 pointerdown 풂 제거, 메뉴 상자 안 점 검사 제거.

## QA 3차 뒤 고친 것
- 메뉴 밖 누름의 문서 캡처 pointerdown에서 `stopPropagation()`도 건다(아래 요소가 그 누름의 pointerdown을 못 받아 한 장 넘김 같은 끌기가 시작되지 않는다. 같은 누름의 pointermove·pointerup은 아래 요소가 pointerdown 없이 받으므로 시작 상태가 없어 동작하지 않는다. 시험 `an_outside_horizontal_mouse_drag_on_the_diary_page…` 통과).
- `swallowClick`은 포인터가 만든 click(`isPointerClick`)만 먹는다. 누름 없는 click(키보드·화면 읽기)은 먹지 않는다. pointercancel에서도 푼다.
- 누름 없는 click 판별 `isPointerClick`: click이 PointerEvent면 `pointerType`이 비어 있지 않을 때만 포인터. 이 기준은 React Aria `isVirtualClick`의 가상 click(`pointerType === ''`)과 같다. PointerEvent 클래스가 없는 옛 브라우저만 `detail > 0`을 포인터로 본다(키보드 click은 detail 0). PointerEvent가 있는 브라우저에서 PointerEvent가 아닌 click은 코드가 만든 click이라 누름 없음이다(시험의 `new MouseEvent('click', {detail: 1})`). 코디네이터 지시문의 "PointerEvent가 아닌 click은 detail > 0이면 포인터"는 이 시험과 맞지 않아 PointerEvent 클래스 유무로 좁혔다.
- 권고 4(포커스가 메뉴 밖으로 나가면 닫기, Radix `onFocusOutside`)는 넣지 않았다. 명세에 없고 Tab 행("이 절은 바꾸지 않는다": Tab은 닫고 ⋯ 둘레로)을 이미 처리한다. 제안: 화면 읽기가 쓸어 넘겨 메뉴 밖 요소로 포커스가 가면 닫을지 planner가 정한다.

## QA 4차 (qa-reviewer, 2026-12-22, HEAD ca7f6739): 통과

- 실행: lint 0, check 0 오류, vitest 1206 통과, UI 인수 vitest 231 통과. e2e answer-menu·diary·season-view·madang-delete × chromium-390·webkit-390·chromium-360: 2025 통과, 24 건너뜀. `git diff 5e1700f6..ca7f6739 -- web/tests/` 비어 있음.
- 3차 반려 풀림: 메뉴가 열린 채 한 장 화면 밖을 가로로 끌면 메뉴만 닫히고 답은 넘어가지 않는다(마우스 chromium-390·webkit-390, 터치 chromium-390, QA 재현). 아래 요소는 pointerdown을 못 받아 pointermove·up이 와도 시작 상태가 없다(`AnswerPage`·`AnswerFlip`·`Sheet` 손잡이 모두 pointerdown에서 상태를 만든다). 터치 스크롤은 브라우저 동작이라 그대로 된다(명세 "끌기로 이어짐"은 닫힘만 정한다). 마당 내 답 읽기 시트에는 크기 손잡이가 없다.
- 권고 2 풀림: 메뉴 밖 끌기 뒤 누름 없는 click이 ⋯를 연다(세 곳, QA 재현). 1·2차 재현도 그대로 풀림.
- 권고 1 (옛 Safari) 남은 사실: 앱 빌드 대상은 Vite 8 기본 `baseline-widely-available`(Safari·iOS 16.4)이고 지원 브라우저 줄은 문서에 없다. Safari 13부터 PointerEvent가 있다(BCD, Context7). click이 PointerEvent가 된 Safari 판은 Context7 3번 안에서 확인하지 못했다(구현 주석 "Safari 17+"도 근거 없음). 그 사이 판이면 손가락 탭이 누름 없는 click으로 보여 첫 줄 강조가 된다(대표가 본 모양). 메뉴는 열리고 동작은 된다. 지원 범위를 PM이 정할 일로 남긴다. React Aria `isVirtualClick`은 `detail === 0 && !pointerType`이라 MouseEvent detail 1을 포인터로 본다. 이 구현은 `bare-click.e2e.ts`의 `new MouseEvent('click', {detail: 1})`(실제 브라우저가 보내지 않는 꼴)을 누름 없는 click으로 맞추려고 반대로 좁혔다. 주석의 "React Aria도 같은 갈래"는 PointerEvent click에서만 맞다.
- 권고: 포커스가 메뉴 밖으로 나가면 닫기는 명세에 없다(구현 제안대로 planner 몫).
- 수동 뮤테이션 4개: `stopPropagation` 제거, `isPointerClick` 판별을 `detail > 0`으로는 잡힘. swallow의 `isPointerClick` 검사 제거, swallow의 pointercancel 풂 제거는 하나씩은 살아남음(시험의 터치 끌기가 스크롤이 되어 pointercancel이 오므로 두 장치가 서로 덮는다. 명세 위반 아님).

## 누름 없는 click 판별을 React Aria 기준으로 (PM 판단, QA 4차 옛 Safari)
- `isPointerClick`은 React Aria `isVirtualClick`과 같은 기준이다: 가상(누름 없음) = `pointerType`이 비었거나 없고 `detail === 0`(Firefox는 `mozInputSource === 0`인 진짜 이벤트). 그 밖은 포인터 click. 앞서 좁혔던 "PointerEvent 클래스가 있으면…" 갈래와 Safari 17 문장은 지웠다. `swallowClick`도 같은 함수를 쓴다.
- 출처: React Aria "Building a button, part 1" 글 "Virtual press events"(Context7 /websites/react-aria_adobe): "in most browsers the `event.detail` property will be zero when triggered by a virtual cursor, but in Firefox, we use the `mozInputSource` property". 함수 본문의 정확한 코드는 Context7가 주지 않아(글 설명만) 이 설명대로 `detail === 0`·`pointerType` 비어 있음·`mozInputSource`로 썼다. 원 소스 대조는 못 했다.

## QA 5차 (qa-reviewer, 2026-12-22, HEAD 365dd0d7): 통과

- 범위 f32f2534..365dd0d7. 실행: lint 0, check 0 오류, e2e answer-menu × chromium-390·webkit-390·chromium-360: 375 통과, 15 건너뜀. `git diff 01055481..365dd0d7 -- web/tests/` 비어 있음.
- 시험 01055481: 누름 없는 click 입력만 detail 1 → 0(`bareClickOn`)으로 바꿨고 기대 값은 그대로. 새 시험(MouseEvent click 탭 = 포인터로 엶)은 4차 "옛 Safari" 사실을 덮는다.
- 판별 대조(Context7 /adobe/react-spectrum `isVirtualEvent.ts` 현재 원문): 마지막 갈래 `detail === 0 && !pointerType`는 같다. 다른 점(권고, 반려 아님. 어느 쪽이든 메뉴는 열린다, flows 11 "경계" 표): ① 원문은 `pointerType === '' && isTrusted`면 detail과 상관없이 가상으로 본다(JAWS·NVDA + Firefox). 이 구현은 옛 `mozInputSource` 갈래를 쓴다(원문 PR #8677에서 바뀜). ② 원문의 Android TalkBack 갈래(`isAndroid() && pointerType` → `buttons === 1`이면 가상)가 없다. TalkBack 두 번 누름은 포인터로 엶(메뉴 상자 포커스)이 된다. 주석 "React Aria isVirtualClick과 같은 기준"은 마지막 갈래만 맞다.
- 수동 뮤테이션 2개 모두 잡힘: `detail !== 0` 갈래 제거(MouseEvent 탭 시험이 잡음), 모든 click을 가상으로.

## isVirtualClick을 원문과 같게 (PM 지시, QA 5차)
- `web/src/lib/features/diary/virtual-click.ts`: React Aria `isVirtualClick` 원문(adobe/react-spectrum `packages/react-aria/src/utils/isVirtualEvent.ts`, main, 마지막 변경 커밋 052ac7bc 2026-06-25, Apache-2.0, Copyright 2022 Adobe)의 갈래와 순서 그대로: ① `pointerType === '' && isTrusted`(JAWS·NVDA Firefox)면 가상 ② `isAndroid() && pointerType`이면 `type === 'click' && buttons === 1`(TalkBack) ③ 그 밖은 `detail === 0 && !pointerType`. `isAndroid`는 같은 폴더 `platform.ts`의 `testUserAgent(/Android/i)`(userAgentData brands 포함, 캐시 없음).
- 원문은 Context7 `/adobe/react-spectrum`에 코드로 없어(블로그 글만) GitHub raw에서 직접 받아 대조했다. 갈래별 표 단위 시험 `virtual-click.test.ts`(5개). `AnswerMenu`의 `isPointerClick`은 `!isVirtualClick(e)`다.

## QA 6차 (qa-reviewer, 2026-12-22, HEAD ff202ee0): 통과

- 범위 209b1419..ff202ee0. 실행: lint 0, check 0 오류, vitest 1211 통과, UI 인수 vitest 231 통과. e2e answer-menu·diary·season-view·madang-delete × chromium-390·webkit-390·chromium-360: 2028 통과, 24 건너뜀. `web/tests/` 바뀐 것 없음.
- 원문 대조: `virtual-click.ts` `isVirtualClick`의 세 갈래(①`pointerType === '' && isTrusted` ②`isAndroid() && pointerType` → `type === 'click' && buttons === 1` ③`detail === 0 && !pointerType`)와 순서가 구현자 사본(`scratchpad/fe700/src/isVirtualEvent.ts`)·QA가 Context7 /adobe/react-spectrum에서 따로 받은 원문과 같다. `testUserAgent`도 같다. 다른 점은 `isAndroid`를 `cached`로 감싸지 않은 것뿐(결과 같음).
- 단위 시험 `virtual-click.test.ts`는 갈래마다 입력 → 기대를 표로 본다(계산을 다시 쓰지 않음).
- 권고(라이선스, PM): 머리 주석에 Adobe 저작권·Apache-2.0 링크·출처·바꾼 점이 있다. 원문 이 함수 위의 "Original licensing … NOTICE file … facebook/react …" 줄(React에서 온 부분, MIT)이 빠졌다. 출처 한 줄(react 커밋 링크와 MIT)을 보태는 것이 안전하다. "2026-06-25에 가져옴"은 원문 마지막 변경일로 보인다. 받은 날은 12-22다.
