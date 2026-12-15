# 2026-12-15 — WebKit 시트 포커스 복귀, 인수 테스트 '정말 보임' 검사 (#304 #309)

- **한 일**:
  - #309 (test-designer, `92e1b71`): 공용 도우미 `web/tests/acceptance/visible.ts`(`expectReallyVisible`, `reallyVisibleProblem`)를 만들었다. 이 도우미는 크기, 뷰포트, 조상 overflow 잘림(보이는 넓이 50% 이상), opacity, 글 줄마다 세 점의 `elementFromPoint`를 본다. 도우미 자체 검사는 `visible.e2e.ts`다. 이 검사를 시즌 탭 빈 상태 말풍선(`flow-14/states.e2e.ts`)과 마당 팻말 "함께한 N명"(`flow-03-reveal/crowd.e2e.ts`)에만 붙였다.
  - 변형 확인(폐기용 사본, 커밋하지 않음): 변형은 말풍선·팻말마다 둘이다. 부모 높이를 0으로 하고 overflow hidden을 주는 것, 흰 div로 덮는 것이다. 네 변형에서 새 검사는 모두 실패했다. 기존 `toBeVisible` 테스트는 모두 통과했다.
  - #304 테스트: `ui/sheet.e2e.ts`에 포인터로 열고 닫는 묶음 11개를 더했다. 여는 방법은 click과 tap이다. 닫는 방법은 Esc, 닫기 버튼, 가림막이다. 다시 여는 경우도 있다. Playwright 1.65.2의 WebKit도 버튼을 click·tap해도 포커스를 옮기지 않는다(activeElement가 BODY다). 그래서 이 테스트는 Safari 버그를 재현한다. 고치기 전 webkit-390에서는 12개가 실패했다.
  - #304 구현 (frontend-dev, `bac106b`): `Sheet.svelte`에 문서 `pointerdown` 캡처 리스너를 두었다. 이 리스너는 마지막으로 누른 포커스 가능한 요소를 기록한다. 시트가 열릴 때 activeElement가 body이면 이 기록을 연 요소로 쓴다. 키 입력이나 다음 pointerdown이 일어나면 기록을 비우거나 바꾼다. DOM에서 빠진 요소는 열 때 `isConnected`로 거른다. 시트를 쓰는 화면은 고치지 않았다.
  - QA 1차 통과 뒤 보강: QA 권고에 따라 dialog 안 버튼으로 연 시트를 보강했다. 예: 글쓰기 "남기기"로 연 로그인 시트, 읽기 시트 위에 겹친 로그인 시트. 이 시트들은 WebKit에서 포커스가 돌아가지 않았다. 테스트 `ui/sheet-in-dialog-focus.e2e.ts` 14개는 `0ec8468`이고, webkit에서 실패했다. 구현 `1cf5fd0`은 `[role=dialog]` 제외 조건을 없앴다. 연 요소는 시트가 열리는 순간 정해지므로 이렇게 해도 된다. 그 뒤 6개 파일 220 passed다. `visible.ts` 한계 주석과 `testing.md` 7절을 더했다.
  - CI (PM, `ddd9ea7` 외): job "web e2e (WebKit 390)"(`web-e2e-webkit`)을 더했다. 이 job은 sheet, visible, flow-14/states, crowd, diary/actions 파일만 webkit-390에서 돌린다. 설명은 `docs/engineering/workflow.md`에 있다.
  - 로컬: 위 5개 파일을 webkit-390과 chromium-390에서 돌렸다(`192 passed`). lint, check, test도 통과했다.
- **결정**: PM 판단(대표 결정 아님) 셋과 test-designer 판단 하나:
  - CI에 webkit job을 더한다. 대상은 고른 파일만이다. 필수 검사로 둘지는 대표가 정한다.
  - `ui/README` "정한 약속"의 포커스 문장을 "연 버튼(누른 요소)"으로 바꾼다. #304의 뜻이다.
  - (test-designer) 검사 기준값: 넓이 50%, opacity 0.2, 세 점.
  - CI webkit job은 macos-latest에서 돈다. 버림 PR #413으로 확인했다. ubuntu WebKit은 고치기 전 코드에서도 96 passed였다(버튼 클릭에 포커스를 준다). macOS는 13 failed였다(#304 재현). 공개 레포라 macOS 러너도 무료다.
- **남은 일**: QA(qa-reviewer). 초안 PR. `acceptance-change` 라벨(대표). 후속 이슈: '정말 보임' 검사를 더 쓸 곳이다(흐름 02 첫 진입 안내, 가린 사람 말풍선, 이름표, 공개일 연출 끝 제목, 시즌 탭 카드 머리글).
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/ui/sheet/Sheet.svelte`, `web/tests/acceptance/visible.ts`, `.github/workflows/ci.yml`의 `web-e2e-webkit`.
