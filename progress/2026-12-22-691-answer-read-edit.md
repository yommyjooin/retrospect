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
  - 답 화면 ⋯ 메뉴만 줄 48. 다이어리 목록 ⋯(`diary/action-menu.e2e.ts`는 줄 ≥ 51을 요구)는 232 고정·줄 52 그대로(system.md 6-0은 "전 52"라고 적어 시험과 어긋남, 보고에 적음).
  - 저장 중 포커스는 코드가 옮기지 않는다(PM 판단).
  - 나만 보기 확인 시트에서 보내기가 실패하면 시트에 머물고 버튼 위에 `diaryMessages.privateFailed` 한 문장(03 "빈 상태, 로딩, 오류", 시트 높이 시험). 이전에는 시트를 닫고 글쓰기 띠였다. 바꿔 남기기 시트 뒤 실패는 그대로 띠.
  - 스크린리더 알림 "고치는 중"(문구 28)은 글 칸에 들어왔을 때(`aria-live="polite"`, 알약이 생기는 것은 알리지 않음)로 둔다.
  - 고른 글 바탕은 새 토큰 `--focus-soft`(`--focus` 22%)다. 상대 색 문법은 `color(srgb …)`로 읽혀 시험 정규식(`rgba(...)`)과 맞지 않았다.
- **남은 일**: 실기기(iOS Safari·Android Chrome)에서 글 칸을 눌렀을 때 키보드가 열리고, 길게 눌러 고르기·끌어 스크롤에서 안 열리는지 확인. `refocus` 효과의 `setTimeout 60·200`(WebKit 포커스 되돌림 대기)은 이 작업 전부터 있던 시점 추측이라 그대로 두었다.
- **막힌 것**: 시험이 틀렸다고 보이는 것 둘(고치지 않음): `diary/actions.e2e.ts` `edit_opens_the_paper_writer_…save_pill_from_the_start…`의 "⋯ 없음" 확인이 `page` 전체를 찾아 글쓰기 뒤(inert)의 다이어리 답 카드 ⋯ 셋을 센다(`writer(page)` 안으로 좁혀야 함). `my-answer/tap-to-edit.e2e.ts` `restoring_the_base_text_removes_the_edit_copy_…`(WebKit만)의 `nonGetCalls(api)`가 reload 때 나가는 방문 분석 묶음(`web_vital`·`page_view` POST)을 센다. 이 시험이 아니라 분석 POST를 거르는 것이 맞다.
- **다음 시작점**: `web/src/lib/features/answer/PaperWriter.svelte`(`onpointerdown`·`onclick`·`onfocus`·`onblur`), `web/src/routes/i/[code]/+page.svelte`(`onBody`·`startEdit`·`closeWriter`).
