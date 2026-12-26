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
- **뮤테이션 (가)** `startChecked`의 `mine` 검사를 지웠다. 근거: 마당을 다 받기 전(`view !== 'yard'`)에는 사람이 층을 열 수 없어서, 이 효과가 도는 때의 목록은 새로고침으로 되살아난 것뿐이다. **(나)** `backToSheet`의 "시트 없음" 갈래를 지웠다. 근거: 글쓰기는 시트에서만(카카오 복귀도 `openSheet` 먼저) 열려 시트 없는 글쓰기가 없다. **(다)** 되살아난 층 가운데 다시 그리지 않는 것(확인 창·넘겨보기·질문 목록·연출)은 되돌리기 전에도 그리지 않는다: 문서 시작 때 목록과 `redrawnLength`로 `staleLayers`를 정하고(그림), 목록이 `revivedKeep`까지 짧아지면(신호는 기록의 변화) 푼다.
- **"나가기" 뒤 새로고침에 글쓰기가 닫히고 칸이 남음**: 같은 뿌리였다. `forgetOnArrival`이 도착한 읽기 기록을 `persistState: false`로 바꿔 넣어 목록이 사라졌다. 지웠다. 이제 새로고침하면 내 답 읽기가 다시 열린다(03 518줄이 정한 대로).
- **바뀜**: 넘겨보기 → 아지트 → 뒤로가 시트로 온다(층 목록이 시트까지 남기 때문, `11-azit-diary.md` 645줄이 허용). 눈에 띄는 바뀜으로 적어 둔다.
- **who-and-stop 실패**: 시험 결함으로 확인됨(td-293이 고친다). 바탕(HEAD)에서도 같게 난다.
