# 2026-12-26 — 시트가 멈췄다고 보는 방법을 브라우저 신호로 (main CI 실패, 0.17.0)

- **한 일**: main CI run 51843059730에서 `feedback-714b/reveal-bubble.e2e.ts` 두 시험이 "시트 위쪽에 누를 빈 자리가 없다"로 실패했다. 시험의 결함이다. 옛 `settledBox`는 두 프레임의 자리가 0.5px 안이면 멈춘 것으로 봤다. 부하에서 시트가 올라오는 중(150/220ms)에 두 프레임 차이가 0.11px였고, 점을 고를 때는 시트가 140px 더 올라와 모든 점이 시트 안이었다. 새 도우미 `web/tests/acceptance/when-still.ts`의 `whenStill`이 끝이 있는 움직임이 모두 끝나기를(`getAnimations()`·`finished`) 기다리고, 같은 evaluate 안에서 잰다. `outsidePoint`(feedback-714b, yard-loading이 함께 씀), `settledPanel`(feedback-730), `stableBox`(diary)를 옮겼다. 쓰는 곳이 없던 `settledRects`(read-sheet-login)는 지웠다.
- **결정**: 이미 애니메이션의 끝을 기다리는 도우미(`my-answer` `settled`, `read-sheet-login` `settledBox`, `measure-b` `settleAnimations`, `date-time-touch` `settledRow`)와, 움직임이 아니라 배치를 기다리는 것(`azit-bubble` `settledBoxOf`, `azit-layout` `settled`)은 그대로 두었다.
- **남은 일**: 위 도우미들을 `whenStill`로 모으는 것은 급하지 않다(P2 제안).
- **막힌 것**: 없음.
- **다음 시작점**: 움직이는 부품의 자리를 재는 새 시험은 `web/tests/acceptance/when-still.ts`를 쓴다.
