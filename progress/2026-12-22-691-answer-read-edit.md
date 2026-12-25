# 2026-12-22 — 내 답 글 칸을 눌러 고치기·저장 알약·나가기 확인 (#691 조각 B)

- **한 일**:
  - `features/answer/PaperWriter.svelte`: 머리 [고치기] 없앰. 내 답 읽기에서 글 칸을 눌러 고친다. 읽기 전용 입력칸이 `editing`(바뀐 글 없음의 고치기)이면 쓸 수 있고, 머리는 ⋯, 글이 바뀌면 알약 "저장"(새 답만 "남기기"), 보내는 중 "저장 중"(`aria-busy`, 새 답이 아닌 모양은 입력칸이 글을 받지 않음), 실패 띠 "저장하지 못했어요. 다시 해 주세요."(새 답은 앞 문장 그대로). 연필(장식, `aria-hidden`), 글 칸 접근 설명 "눌러서 고칠 수 있어요", 초점 고리·커서·고른 글 색 `--focus`.
  - `routes/i/[code]/+page.svelte`: `onBody` → 글이 처음 바뀌면 `startEdit(typed)`로 `view`를 `'edit'`로 바꾸고 기록 하나를 쌓는다. 기준 글로 되돌리면 `backToRead(1)`. 바뀐 글 없음에서 ×·Esc·뒤로는 글쓰기가 닫힌다. 불러온 고치기는 글이 같아도 늘 바뀐 글 있음(`editDirty`).
  - `ReplaceSheet` `variant`(저장/나만 보는 답/다시 남기기 길), `Sheet size="fit"`(내용 높이, 최대 화면 높이 − 56)을 나가기·임시 저장 지우기·바꿔 남기기·나만 보기 확인 시트와 로그인 시트 4-1에 적용. 문구 `discardTitle` "고친 글을 저장하지 않고 나갈까요?" 등.
  - `AnswerMenu` `fit`(답 화면 ⋯ 메뉴: 폭 내용 맞춤 128–min(240, 폭−40), 줄 48). 토큰 `--focus`를 `tokens.css`와 `design/current/a4-base.css`에 함께 넣음(`tokens-match` 시험이 두 파일 일치를 요구).
  - 문서: `frontend.md`·`web-client.md`·`web-client-ui.md`의 해당 줄.
- **결정**:
  - 누름/고르기 구분은 표준 이벤트로 한다. 타이머 없음. `pointerdown`에서 "포인터 포커스"와 "고른 글 있음"을 적고 `click`에서 판단, Tab 같은 포인터 아닌 포커스는 곧 고치기(`focus` 이벤트). 포커스 나가면(바뀐 글 없음) 읽기로 돌아감(`blur`).
  - 입력칸을 열 때 이미 포커스를 받은 읽기 전용 칸이라 입력기가 안 열릴 수 있어 `blur()` 뒤 `focus()`를 한다(`reopening` 깃발로 읽기 복귀를 막음, 커서 자리 복원). 실제 폰 키보드는 이 환경에서 확인하지 못했다.
  - 바뀐 글 없음의 고치기는 기록 칸을 만들지 않는다(명세). 바뀐 글이 생기는 순간 기록 하나를 쌓는다(예전 [고치기]가 하던 일을 이 순간으로 옮김). 기록을 쌓는 중(`pushing`)에 되돌리면 쌓기가 끝난 뒤 돌아간다.
  - 줄 48 통일(2차): 모든 ⋯ 메뉴 줄이 48이다(system.md 6-0, flows 11). 폭은 답 화면 `fit`만 내용 맞춤이고 다이어리 목록은 232 그대로.
  - 시험 고침 셋(test-designer, cc55c572): `diary/actions` ⋯ 확인을 글쓰기 안으로 좁힘, `nonGetCalls`에서 `/client-reports` 제외, `diary/action-menu` 줄 48±1.
  - 저장 중 포커스는 코드가 옮기지 않는다(PM 판단).
  - 나만 보기 확인 시트에서 보내기가 실패하면 시트에 머물고 버튼 위에 `diaryMessages.privateFailed` 한 문장(03 "빈 상태, 로딩, 오류", 시트 높이 시험). 이전에는 시트를 닫고 글쓰기 띠였다. 바꿔 남기기 시트 뒤 실패는 그대로 띠.
  - 스크린리더 알림 "고치는 중"(문구 28)은 글 칸에 들어왔을 때(`aria-live="polite"`, 알약이 생기는 것은 알리지 않음)로 둔다.
  - 고른 글 바탕은 새 토큰 `--focus-soft`(`--focus` 22%)다. 상대 색 문법은 `color(srgb …)`로 읽혀 시험 정규식(`rgba(...)`)과 맞지 않았다.
- **남은 일**: 실기기(iOS Safari·Android Chrome)에서 글 칸을 눌렀을 때 키보드가 열리고, 길게 눌러 고르기·끌어 스크롤에서 안 열리는지 확인. `refocus` 효과의 `setTimeout 60·200`(WebKit 포커스 되돌림 대기)은 이 작업 전부터 있던 시점 추측이라 그대로 두었다.
- **막힌 것**: 시험이 틀렸다고 보이는 것 둘(고치지 않음): `diary/actions.e2e.ts` `edit_opens_the_paper_writer_…save_pill_from_the_start…`의 "⋯ 없음" 확인이 `page` 전체를 찾아 글쓰기 뒤(inert)의 다이어리 답 카드 ⋯ 셋을 센다(`writer(page)` 안으로 좁혀야 함). `my-answer/tap-to-edit.e2e.ts` `restoring_the_base_text_removes_the_edit_copy_…`(WebKit만)의 `nonGetCalls(api)`가 reload 때 나가는 방문 분석 묶음(`web_vital`·`page_view` POST)을 센다. 이 시험이 아니라 분석 POST를 거르는 것이 맞다.
- **다음 시작점**: `web/src/lib/features/answer/PaperWriter.svelte`(`onpointerdown`·`onclick`·`onfocus`·`onblur`), `web/src/routes/i/[code]/+page.svelte`(`onBody`·`startEdit`·`closeWriter`).

## QA (12-22, qa-reviewer, HEAD 8a369c33)

- **판정: 통과.**
- 인수 테스트: `git diff cc55c572 -- web/tests/acceptance/` 빈 출력. 구현 커밋 2990bf20·8a369c33은 `web/tests/`를 건드리지 않았다. 시험을 바꾼 커밋은 test-designer 넷(d9c5f796·b2146ecd·0af57835·cc55c572)뿐이다. 큰 줄 수 차이는 공백뿐이다(`git diff -w` 기준 origin/main 대비 작은 차이).
- cc55c572 세 곳은 시험을 약하게 하지 않는다: `diary/actions` ⋯ 없음 확인을 글쓰기 dialog 안으로 좁힘(대상은 그대로), `nonGetCalls`는 `/client-reports`만 뺌(답·시즌·계정 쓰기 요청은 그대로 셈), `diary/action-menu` 줄은 `>= 51`에서 `48 ± 1`로 더 엄격해짐.
- 위 "막힌 것"의 시험 두 곳은 cc55c572에서 test-designer가 고쳤다(지금은 막힌 것이 아니다).
- 실행: `npm run lint` 0, `npm run check` 0 오류 0 경고, `vitest run` 1221 통과. e2e: my-answer + diary 전체 chromium-390·360 970 통과 4 건너뜀. WebKit 목록의 my-answer(read-mode, tap-to-edit) webkit-390 49 통과 1 건너뜀. 그 밖에 바뀐 인수 테스트 17 파일 + `e2e/login-sheet-keyboard`, `acceptance/ui/sheet`, `acceptance/flow-01` chromium-390 738 통과 1 건너뜀.
- 수동 뮤턴트 7개 중 6개 죽음(고른 글 있던 누름, 기준 글로 되돌림 → 읽기, Tab 고치기, 저장 중 입력 막음, blur → 읽기, 접근 설명). 살아남음: "고치는 중" `aria-live` 알림(문구 28)을 없애도 시험이 통과한다.
- 누름/고르기 구분은 `pointerdown`·`click`·`focus`·`blur`와 입력칸 선택 범위로만 한다. 새 타이머는 없다. `refocus`의 `setTimeout 60·200`은 그대로이고 쓰는 곳도 그대로다.
- 권고(반려 아님):
  1. test-designer: 문구 28 "고치는 중" 알림 시험(글 칸에 들어오면 `role=status`/`aria-live` 영역에 "고치는 중").
  2. 문구 22는 `role=status`인데 띠는 `role="alert"`다(새 답 띠와 같은 지금 동작). content-writer·frontend-dev가 하나로 맞춘다.
  3. planner: `docs/design/flows/11-azit-diary.md` "답 동작"의 "줄 높이 52px"가 `system.md` 6-0의 48과 다르다.
  4. `design/current/a4-base.css`는 designer 폴더다. `tokens-match` 시험 때문에 함께 고쳤다. designer 확인을 받는다.
  5. 내 답 읽기에서 확인 시트가 닫힌 뒤 200ms 안에 글 칸을 누르면 `refocus` 타이머가 포커스를 닫기 ×로 가져가 고치기가 풀릴 수 있다(구조상 판단, 실기기 미확인). 기준 글로 되돌린 직후 다시 치는 빠른 입력에서 `pushing`과 `history.go(-1)`의 순서도 실기기로 본다.
