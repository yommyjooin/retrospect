# #640 로그인 시트 키보드: iOS 카카오톡에서 화면이 시트 아래 빈 곳으로 밀림

> 쓴 날: 2026-12-21. 쓴 사람: frontend-dev. 상태: 초안 PR, 검수 전. 실기기 확인은 대표.

## 한 일
- 원인 가설(근거 코드): `Sheet.svelte`는 열 때 `animation: slide-in`(translateY 100% → 0, 220ms)이고 같은 틱에 닫기 버튼 `focus()`를 한다. `LoginSheet.svelte`도 번호 단계로 열 때 한 틱 뒤 번호 칸 `focus()`를 한다(둘 다 올라오는 중). iOS는 포커스한 칸을 보이려고 화면(visualViewport)을 민다. 올라오는 중의 칸은 화면 밖 아래에 있어 크게 아래로 밀고, 끝난 뒤에도 그 자리에 남는다. 대표 스크린샷(제목·칸이 위로 사라지고 빈 시트만 보임)과 맞는다.
- 두 번째 결함: 키보드가 있을 때 시트 위끝이 `min(56px, kb*1000)`(레이아웃 좌표)이라 iOS가 보이는 영역을 `offsetTop`만큼 밀면 시트 머리가 화면 위로 잘린다.
- 고침: 시트·로그인 시트의 프로그램 포커스를 `focus({ preventScroll: true })`로. `viewport.ts`가 `--vv-top`(키보드가 있을 때 `visualViewport.offsetTop`)을 적고 `Sheet`의 위끝에 더한다. 번호·인증번호 단계 모두(`focusInput` 한 함수).
- 시험: `web/tests/e2e/login-sheet-keyboard.e2e.ts`(가짜 visualViewport로 키보드 300px + 팬 200px, 시트가 보이는 영역 안, 키보드 닫으면 제자리 / 모든 시트 포커스가 preventScroll).
- 문서: `docs/architecture/web-client-ui.md` 4-1·4-2, `web-client-parts.md` 키보드 줄.

## 12-21 대표 실기기 뒤 추가
- 키보드는 고쳐진 것으로 보임(Safari). 남은 것: 시트가 키보드 위끝에서 끝나 반투명 막대 뒤로 첫 화면이 비침 → `Sheet` `::after`(높이 `--kb`, 시트 바탕색)로 화면 아래끝까지 잇는다. 내용 자리는 그대로. `Sheet`는 한 부품이라 글쓰기 아래 시트 등도 같다.
- 키보드가 있는 동안(`html[data-kb]`) 시트 top 전환을 끈다: `--vv-top`이 바뀔 때 220ms 전환이 따라오기를 늦춰 틈이 보일 수 있고, bottom은 전환이 없어 서로 어긋난다. 잃는 것: 키보드 열린 채 손잡이로 높이를 바꾸는 움직임(드문 경우).

## 결정과 이유
- Playwright WebKit은 실제 iOS 키보드·화면 밀기를 흉내 낼 수 없어 원인 재현은 못 했다. 코드 근거와 가짜 visualViewport 시험만 있다.
- 다른 시트(글쓰기 등): `Sheet`의 열 때 포커스도 preventScroll이 된다. 포커스 자체는 같다(스크롤만 안 함). 키보드가 있을 때 위끝 식에 `--vv-top`이 더해지지만 팬이 없으면 0이라 같다.

## 남은 일
- 실기기: iPhone 카카오톡·Safari, 번호 화면과 인증번호 화면에서 칸 탭 → 제목·칸·버튼이 보이는지, 키보드 닫으면 시트가 제자리인지.
- 실기기에서도 안 되면 다음 후보: 칸을 누르는 순간(focusin) `scrollIntoView({block:'nearest'})` 보정, 또는 시트 `.body`의 스크롤 위치 확인.

## 다음 시작점
`web/src/lib/ui/sheet/Sheet.svelte`, `web/src/lib/ui/viewport.ts`, `web/src/lib/features/auth/LoginSheet.svelte`
