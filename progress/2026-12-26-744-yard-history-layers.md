# 2026-12-26 — 마당 기록 층 목록 (#744, 단계 A·B)

- **한 일**: 마당(`web/src/routes/i/[code]/+page.svelte`) 위에 쌓인 기록의 깊이를 `page.state.stack`(층 목록) 하나로 모았다. `web/src/lib/features/yard/layers.ts`(순수 함수)와 `layers.test.ts`. 층 하나가 기록 한 칸이고 고치기는 `writer` 위 `edit` 하나 더다. 쌓기는 `pushLayer`·`replaceLayer`가 줄 세워 하나씩 한다(앞 `goto`가 끝난 뒤 `page.state`를 읽으므로 목록을 따로 들고 있지 않다). 모든 층이 `persistState`로 쌓인다.
- **지운 셈식**: `writerDepth`, `backToYard`·`backToSheet`의 깊이 식, `not_found` 처리의 깊이 식, 지우기 뒤 `1 + writerDepth()` 둘, `stackDepth`의 필드 세기, `writer.depth` 칸을 쓰는 곳 셋(`writerState` 인자, `seeExisting`, 불러온 글 맞추기). 모두 `layers.ts` 함수(`popsToYard`, `popsAbove`, `popsBelow`)로 바뀌었다. 남은 `history.back()` 한 칸 되돌리기는 층 하나를 닫는 것이라 그대로다.
- **결정**: PM 답(2026-12-26): 목록은 모든 층에서 새로고침 너머로 남기고, 새로고침 뒤 다시 그리는 것은 명세대로(시트·글쓰기·로그인 시트). 확인 창·넘겨보기·질문 목록·연출은 닫힌 채 그 칸을 한 번 돌아간다(`redrawnLength`, 시작 때 한 번). 옛 기록(`stack` 없음)은 `fromLegacy`가 한 번 읽는다. 한 릴리스 뒤 `fromLegacy`와 `writer.depth` 타입을 지운다(#744).
- **눈에 보이는 바뀜**: #744-1(새로고침 뒤 칸 수 어긋남)이 고쳐진다. 새로고침하면 질문 시트·새 답 글쓰기·로그인 시트도 다시 열린다(명세 03 "글쓰기·로그인 중 새로고침"). 질문 목록(contribute)이 깊이에 들어가 #800-1도 함께 고쳐진다(코드로만 확인).
- **남은 일**: #744 2·3, #800 2·3, #454(단계 C, 인수 시험 필요). 단계 E: 마당 ←의 1500ms 타이머를 신호로, `entry.ts`의 `historyIndex`를 `stack.length + 1`로(마당 앞 기록이 없는 진입에서 맞는지 그때 본다). `unwinding`·`idleWaiters`는 그대로다(되돌리기 끝 신호는 E). 단계 G: 다른 화면.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/yard/layers.ts`, 설계 메모 `progress/2026-12-26-744-yard-history-design.md` 4절 C.

## 반려 뒤 고침 (qa-744, 같은 날)

QA가 6f520694를 반려했다. 목록 구조는 받아들여졌고 새로고침 뒤 다시 여는 것에서 문제가 나왔다.

- **B1 (심각)**: 로그인 전 새 답 → 남기기 → 로그인 시트 → 새로고침 → 로그인하면 글이 기기에서도 지워졌다. 까닭: `settleAfterReload`가 새 답(`writer.mine` 없음)에서 서버 답을 못 찾아 같은 사람인데 `leaveOtherAccount`로 갔다. 고침: 새 답이면 로그인 시트만 닫고 글쓰기·글·기기 저장분을 그대로 둔다(저절로 보내지 않는다). 다른 계정의 글인지는 `orphan` 판정 하나만 가른다(`afterLogin`이 먼저 본다). 판정을 더 만들지 않았다. 내 답이 있는 고치기는 전과 같다.
- **B3**: 되살아난 로그인 시트의 단계는 기록의 `login.start`가 아니라 지금 로그인 상태에서 나온다(로그인 안 됨 → 처음, 로그인·닉네임 없음 → 닉네임, 로그인·닉네임 있음 → 시트 없이 그 칸을 돌아감). 세션을 확인하는 동안(`unknown`)은 그리지 않는다. 이 문서가 연 시트(`openLogin` 등)는 해당 없다(`loginOpenedHere`).
- **B4**: `web-client-parts.md` 1-3 "시트를 연 채 새로고침"과 적용(#89) 줄: 마당의 시트만 다시 열리고 다른 화면은 전과 같다(#434).
- **뮤테이션 (가)** `startChecked`의 `mine` 검사를 지웠다. 근거: 마당을 다 받기 전(`view !== 'yard'`)에는 사람이 층을 열 수 없어서, 이 효과가 도는 때의 목록은 새로고침으로 되살아난 것뿐이다. **(나)** `backToSheet`의 "시트 없음" 갈래는 두었다(아래 표: 고치기 다시 쌓기가 시트 없이 글쓰기를 세울 수 있다). **(다)** 되살아난 층 가운데 다시 그리지 않는 것(확인 창·넘겨보기·질문 목록·연출)은 되돌리기 전에도 그리지 않는다: 문서 시작 때 목록과 `redrawnLength`로 `staleLayers`를 정하고(그림), 목록이 `revivedKeep`까지 짧아지면(신호는 기록의 변화) 푼다.
- **"나가기" 뒤 새로고침에 글쓰기가 닫히고 칸이 남음**: 같은 뿌리였다(도착한 읽기 기록을 `persistState: false`로 바꿔 넣어 목록이 사라졌다). 그 장치를 지웠다. 이제 새로고침하면 내 답 읽기가 다시 열린다(03 518줄이 정한 대로).
- **바뀜**: 넘겨보기 → 아지트 → 뒤로가 시트로 온다(층 목록이 시트까지 남기 때문, `11-azit-diary.md` 645줄이 허용). 눈에 띄는 바뀜으로 적어 둔다.
- **who-and-stop 실패**: 시험 결함으로 확인됨(td-293이 고친다). 바탕(HEAD)에서도 같게 난다.

## 다시 보기 뒤 한 통씩 넘겨 읽기 (td-293 시험 196c070c)

- `readMixed`가 연출 기록을 읽기 시트 기록으로 "바꿔 끼워" 같은 시트가 두 칸이 되었다(바탕에도 있던 일). 시트 ×가 두 번 걸렸다. 연출 칸을 넘겨보기로 한 번에 바꿔 끼우도록 바꿨다(`replaceLayer(…, 'flip')`, 기록 이동도 기다림도 없다). 처음엔 돌아간 뒤 쌓고 `requestAnimationFrame`으로 상태를 기다렸으나 대표 규칙(짐작하는 기다림 없음)에 따라 바꿨다. 목록은 `[sheet, flip]`이다.

## 글쓰기를 여는 곳과 시트 칸 (확인)

| 여는 곳 | 시트 칸이 아래에 늘 있나 |
|---|---|
| 질문 시트 `onpick` (`openWriter`) | 있다: 시트가 열려 있어야 누른다 |
| 읽기 시트 `onpick`·`onedit`·`onwrite` (`openWriter`·`openMine`) | 있다: 읽기 시트도 `sheet` 층 |
| 넘겨보기 "질문 보고 쓰기" (`writeFromFlip`) | 시트로 바꿔 끼우거나 시트로 돌아간 뒤 연다 |
| 카카오 복귀 (`resumeKakao`) | `openSheet()`를 먼저 줄 세운 뒤 `openWriter` (`pushLayer`가 줄을 지킨다) |
| 지난 시즌 마당 | 같은 읽기·질문 시트 |
| 새로고침으로 되살아난 기록 | 시트와 글쓰기가 함께 되살아난다(`fromLegacy` 옛 기록도 시트 칸을 함께 적었다) |
| 다이어리·남의 아지트 `SeasonPage` | 이 마당 코드가 아니다(자기 `writer` 기록) |
| 고치기 다시 쌓기 `reenterEdit` | **없을 수 있다**: 브라우저 뒤로를 여러 번 눌러 마당까지 갔다가 바뀐 글이 있는 고치기가 글쓰기를 다시 쌓으면 시트 없이 글쓰기가 선다 |

마지막 줄 때문에 `backToSheet`의 "시트 없음 갈래"(글쓰기 층만 닫기)를 되돌렸다. 이 갈래를 지운 근거("시트 없는 글쓰기가 없다")는 틀렸다.

닉네임 단계를 새로고침 뒤 마쳐도 저절로 보내지 않는다: `pending`이 없으므로 `afterLogin`이 `settleAfterReload`로 가고, 새 답이면 시트만 닫는다(시험 `reload-at-login`). 다시 보기 → 한 통씩은 위 절에서 고쳤다.

연출 칸을 넘겨보기로 바꿔 끼울 때 읽기 시트가 넘겨보기와 같은 때 새로 그려지면 `Sheet`가 옆 요소인 넘겨보기를 inert로 막아 ←를 누를 수 없었다(연출 동안 시트는 그려지지 않았다). 그래서 이 길에서만 넘겨보기가 닫힐 때까지 시트를 그리지 않는다(`flipReplacedReveal`). 닫히면 시트가 그려진다.

## QA 2차 (통과 뒤 마저 고친 것)

- R1: 로그인 시트를 연 채 새로고침했는데 세션 확인이 실패로 끝나면(`auth.checkFailed`) 되살아난 로그인 칸을 한 번 돌아간다(이 문서가 연 시트는 해당 없음). 확인이 도는 동안은 기다린다.
- R2: 낡은 설명(`forgetOnArrival`, `readMixed`의 옛 문장)과 노트의 뒤집힌 문장을 최종 모양으로 고쳤다.
- R3: `flipReplacedReveal`을 목록·기록에서 풀리게 했다. 시트를 숨기는 값은 `flipReplacedReveal && page.state.flip !== undefined`이고, 넘겨보기가 한 번 열렸다 닫히면 꺼지며, 보통 쌓기에서도 끈다. 넘겨보기가 뜨지 못하면 시트는 숨지 않는다.

## QA 3차 (마지막 차이): 통과

- 2efe9c3b..2d105b81. R1·R3 풀림, 뮤턴트 셋 모두 잡힘, 막는 것 없음(chromium-390, webkit-390).
- 알아 둘 것: `delete_window_is_not_drawn_even_once_after_a_reload`는 `staleLayers`를 지키지 않는다. 지우기 창은 메모리 값 `answerDeleteAsked`가 있어야 그려진다.
- 확인하지 못한 것: 읽기 시트의 로그인 링크로 연 시트에서 새로고침한 뒤 503(코드로만 봄), 진짜 카카오 왕복, bfcache.

## CI에서 나온 것 (앱 밖)

- 크로미움 e2e 7/7이 20분 제한에 걸려 취소됨(51894549947, 실패 0) → 샤드 10개. 느려지는 까닭은 #813.
- main의 WebKit 실패(51893612328, `yard-tour/before` `tabbing_out_…`)는 시험 결함: 사라진 요소에 `locator.evaluate`를 하면 다시 나타나기를 시험 시간 끝까지 기다린다. `tabOutOf`와 `visibleNotices` 둘을 기다리지 않는 물음으로 바꿈(29be4bb0).
