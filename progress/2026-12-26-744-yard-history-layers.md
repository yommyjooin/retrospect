# 2026-12-26 — 마당 기록 층 목록 (#744, 단계 A·B)

- **한 일**: 마당(`web/src/routes/i/[code]/+page.svelte`) 위에 쌓인 기록의 깊이를 `page.state.stack`(층 목록) 하나로 모았다. `web/src/lib/features/yard/layers.ts`(순수 함수)와 `layers.test.ts`. 층 하나가 기록 한 칸이고 고치기는 `writer` 위 `edit` 하나 더다. 쌓기는 `pushLayer`·`replaceLayer`가 줄 세워 하나씩 한다(앞 `goto`가 끝난 뒤 `page.state`를 읽으므로 목록을 따로 들고 있지 않다). 모든 층이 `persistState`로 쌓인다.
- **지운 셈식**: `writerDepth`, `backToYard`·`backToSheet`의 깊이 식, `not_found` 처리의 깊이 식, 지우기 뒤 `1 + writerDepth()` 둘, `stackDepth`의 필드 세기, `writer.depth` 칸을 쓰는 곳 셋(`writerState` 인자, `seeExisting`, 불러온 글 맞추기). 모두 `layers.ts` 함수(`popsToYard`, `popsAbove`, `popsBelow`)로 바뀌었다. 남은 `history.back()` 한 칸 되돌리기는 층 하나를 닫는 것이라 그대로다.
- **결정**: PM 답(2026-12-26): 목록은 모든 층에서 새로고침 너머로 남기고, 새로고침 뒤 다시 그리는 것은 명세대로(시트·글쓰기·로그인 시트). 확인 창·넘겨보기·질문 목록·연출은 닫힌 채 그 칸을 한 번 돌아간다(`redrawnLength`, 시작 때 한 번). 옛 기록(`stack` 없음)은 `fromLegacy`가 한 번 읽는다. 한 릴리스 뒤 `fromLegacy`와 `writer.depth` 타입을 지운다(#744).
- **눈에 보이는 바뀜**: #744-1(새로고침 뒤 칸 수 어긋남)이 고쳐진다. 새로고침하면 질문 시트·새 답 글쓰기·로그인 시트도 다시 열린다(명세 03 "글쓰기·로그인 중 새로고침"). 질문 목록(contribute)이 깊이에 들어가 #800-1도 함께 고쳐진다(코드로만 확인).
- **남은 일**: #744 2·3, #800 2·3, #454(단계 C, 인수 시험 필요). 단계 E: 마당 ←의 1500ms 타이머를 신호로, `entry.ts`의 `historyIndex`를 `stack.length + 1`로(마당 앞 기록이 없는 진입에서 맞는지 그때 본다). `unwinding`·`idleWaiters`는 그대로다(되돌리기 끝 신호는 E). 단계 G: 다른 화면.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/yard/layers.ts`, 설계 메모 `progress/2026-12-26-744-yard-history-design.md` 4절 C.
