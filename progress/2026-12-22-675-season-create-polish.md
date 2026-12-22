# 2026-12-22 — 시즌 만들기 다듬기 구현 (#675)

- **한 일** (frontend-dev, 브랜치 `feat/675-season-create-polish`):
  - 1절 3단계: 공개일 질문 줄 그림자 없음, 칩을 머리글 옆(`.rqh`)에, 작은 보조 버튼 "+ 질문 더하기"(`btn line sm`, 3단계·2단계·관리 같은 모양).
  - 2절 고른 카드: 세트 카드·누가 카드(`WhoCards`, 만들기 4단계·관리 시트)가 바탕 `--cta-soft` + 눌림 + 체크 원, 바깥 줄 없음, 포커스 고리는 4px 띄움. `tokens.css`의 두 테마에 `--cta-soft`(남색 #FFE9D2, 초록 #FFF4CF)를 넣고 코드의 대체값을 걷었다. 토큰 맞춤 시험 때문에 `design/current/a4-base.css`에도 같은 두 줄을 더했다(designer 몫 파일).
  - 3절 요약: 종이 카드 `dl`, 이름이 위·값이 아래, "공개일"·"누가"·"외 N개", 시즌 이름 `--t-title`.
  - 4절 시즌 이름: `NameField`(미리 채우기 `defaultTitle`, 서울 연도, 손댄 이름 `titleTouched`, 칸 안 ×, 31자부터 `n/40`, 코드 포인트 40자 멈춤은 `beforeinput`에서 막고 붙여넣기는 남은 자리만 넣음, 포인터로 누를 때만 커서를 끝으로). 관리 이름 시트도 같은 칸(Q10-675c 기본값).
  - 5절 편집 모드: `ReorderList`가 `editing`일 때 [−][글][≡]. 만들기는 `removeQuestion`(확인 없이 + 되돌리기 토스트, `insertAtZoneIndex`로 제자리), 관리는 `pressMinus`(마지막 질문이면 안내 시트, 답이 달렸으면 `archiveByMinus` + 되돌리기, 아니면 지우기 확인 시트). 포커스는 `rowAfterRemoval` 규칙.
  - `owner.ts` `manage()`가 404를 `refused`로 돌려준다(다른 기기에서 지운 질문 → "지금은 바꿀 수 없어요" 한 줄, 인수 시험).
  - CI WebKit 목록과 `ci-steps.test.ts` 기대에 `create-polish/edit-create.e2e.ts`를 더했다(PM 지시, test 규칙 파일).
- **결정**: 되돌리기 토스트는 `ActionToast` 5초(flows 12 "되돌리기 토스트"). 토스트가 떠 있는 동안 화면 아래 여백을 더해 맨 아래 단추가 토스트 뒤에 갇히지 않게 했다. 평소 모드 고치기 시트의 "이 질문 빼기"도 같은 토스트(PM 판단 2). 키보드 Tab으로 칸에 들어올 때 글이 선택되는 브라우저 기본은 건드리지 않았다.
- **남은 일**: 문구(편집·완료·"{글} 빼기"·"외 N개"·"시즌 이름 지우기")는 content-writer 확정 전 가안. `docs/design/references.md` O-3과 시안 2차 5절의 "≡ 늘 보임", `17-conflicts.md` C-675a 상태는 designer·planner가 고친다.
- **막힌 것**: 없음.
- **다음 시작점**: QA(`qa-reviewer`) 검수. 인수 시험은 `web/tests/acceptance/create-polish/`(고치지 않음).
- **QA (qa-reviewer, 2026-12-22)**: 반려.
  - 통과한 것: lint, check(0 오류·0 경고), vitest 1209, UI 인수 231, e2e `create-polish` + `flow-04` chromium-390·webkit-390·chromium-360 925 통과·8 건너뜀. `git diff bdfb3720 -- web/tests/acceptance/` 빔. 수동 뮤턴트 8개 중 7개를 시험이 잡음(연도 기기 시간, 손댄 이름 덮어쓰기, "외 N개" 셈, 평소 모드 ≡, 404 처리, 되돌리기 30개, 31자 경계).
  - 반려 사유 1: 시즌 이름 칸에 Tab으로 들어오면 글 전체가 선택된다(chromium·webkit 모두 selection 0–10). flows 10 "시즌 이름 칸" 칸 동작 첫 줄 "칸을 누름(포커스가 들어옴) → 커서가 글 끝, 글을 선택하지 않는다"와 다르다. 명세를 따르지 않기로 한 판단을 묻지 않고 정했다. 고칠 것: `web/src/lib/features/season/NameField.svelte`에서 키보드로 포커스가 들어와도 커서를 끝에 둔다. 또는 PM·planner가 명세를 "포인터로 누름"으로 좁힌다.
  - 반려 사유 2: 뮤턴트 "누를 때 커서를 끝으로 옮기는 코드 지우기"(`NameField.svelte` `toEnd`)가 살아남았다. `season-name.e2e.ts` `pressing_the_field_puts_the_caret_at_the_end_without_selecting`이 칸 가운데(글 끝보다 오른쪽)를 눌러서 브라우저 기본 동작으로도 통과한다. 고칠 것(test-designer): 글 안쪽(예: x=20)을 누르는 경우와 Tab으로 들어오는 경우를 시험에 더한다.
  - 문서(PM이 주인에게): `docs/design/flows/17-conflicts.md` C-675b·C-675d는 이 PR로 풀렸는데 "남음"이다(planner). `docs/design/system.md` 5-2 표 `--cta-soft` "지금" 칸과 12절 "남은 것"의 `--cta-soft`는 이제 a4-base에 있다(designer).
  - 권고: `owner.ts` `manage()`의 404 → `refused`는 관리 화면의 모든 요청(이름, 공개일, 닫기, 다시 열기, 지우기 등)에 걸린다. 다른 기기에서 지운 시즌이면 "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요."가 보인다(전에는 서버 오류 줄). 계약과 어긋나지 않고 더 맞는 문장이지만 `docs/architecture/web-client.md` 관리 줄에 한 줄로 적어 두면 좋다.
  - `features.json`: `season-create`는 `passes: true` 그대로. #675 항목은 없다.

## QA 반려 처리 (dc2dce1f)

- 이름 칸 커서: Tab 키로 들어올 때도 커서를 글 끝에 두고 글을 고르지 않는다. `NameField`가 window keydown(Tab)을 한 틱 동안 기억해 키보드 포커스와 코드 포커스(Playwright `fill()`)를 가른다. 포인터 누름은 기존대로 click에서 끝으로 보낸다. 시험(53c97678)은 고치지 않았다.
- `web-client.md` 관리 줄에 404 한 줄을 더했다.

## QA 2차 (qa-reviewer, 2026-12-22, 범위 dc2dce1f..4df6bf4b)

- 판정: 통과. 1차 반려 사유 둘이 풀렸다.
- 실행: lint 0, check 0 오류·0 경고, e2e `create-polish` + `flow-04` chromium-390·webkit-390·chromium-360 931 통과·8 건너뜀. 구현 커밋 4df6bf4b는 `web/tests/acceptance/`를 고치지 않았다(시험은 test-designer 53c97678).
- 따로 확인한 것(버린 사본에서 시험, chromium·webkit): 다른 칸에서 Shift+Tab으로 들어옴 → [10,10,10]. 이 칸에서 Tab으로 나감 → 포커스가 다음 요소로 가고 칸에는 영향 없음. 한글 조합 중 Tab → 조합 글이 확정되고, 다시 들어오면 커서가 끝. `fill()` 같은 코드 포커스는 그대로. Tab 직후 화면을 떠나 칸이 사라져도 페이지 오류 없음. `<svelte:window>` 리스너는 Svelte가 정리하고, 남는 `setTimeout` 0은 `document.activeElement === el`을 확인하므로 해가 없다.
- 뮤턴트: Tab 분기 지움 → 잡힘. 다음 틱 재이동 지움 → chromium에서는 살아남고 webkit-390에서는 잡힘(WebKit은 focus 뒤에 글을 고른다). 즉시 toEnd 지움 → 두 엔진 모두 살아남음(다음 틱이 대신하므로 결과는 같다. 문제 아님).
- 권고: CI의 WebKit 목록에 `create-polish/season-name.e2e.ts`가 없어서, 다음 틱 재이동이 깨져도 CI가 잡지 못한다. `.github/workflows/ci.yml` WebKit 목록과 `web/tests/rules/ci-steps.test.ts`에 더하기를 권한다(PM 판단).
- 지난 문서 항목(17-conflicts C-675b·C-675d, system.md `--cta-soft` 상태)은 아직 남아 있다(planner·designer 몫).
- `features.json`: `season-create`는 `passes: true` 그대로.
