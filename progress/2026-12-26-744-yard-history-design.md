# #744 #800 #454 마당 기록 깊이: 설계 메모 (구현 없음)

작성: frontend-dev, 2026-12-26. 대상: `web/src/routes/i/[code]/+page.svelte`(이하 `+page`). "확인"은 코드를 읽어 안 것, "재현"은 이슈에 재현이라고 적힌 것, "추측"은 읽지 않았거나 돌려 보지 않은 것이다.

## 1. 지금 깊이를 세는 곳

| 줄 | 함수 | 세는 층 | 빠진 층 | 결과 |
|---|---|---|---|---|
| 556 | `stackDepth` | sheet flip writer login confirm reveal (각 1) | contribute. 고치기는 1로 셈 | 확인: 질문 목록을 연 채 다른 탭 로그아웃이면 `yardIdle`이 깊이를 낮게 읽는다. `unwinding`이 안 풀릴 수 있다(#800-1, 코드로만 봄) |
| 1365 | `writerDepth` | `writer.depth ?? (edit ? 2 : 1)` | 이 이름 밖의 층 | 닫기 `closeWriter`(1361), 지우기 뒤(1239, 1258)가 쓴다. `depth` 칸을 읽는 곳은 여기 하나뿐 |
| 1672 | `backToYard` | sheet flip writer(edit이면 2) login confirm reveal | contribute. `writer.depth` | 확인: 새로고침이 고치기 기록을 읽기로 바꾸면 칸이 모자라 읽기가 남는다(#744-1, 재현). contribute가 남으면 시트 하나가 남고 `unwinding`이 참인 채 둔다(#800-1) |
| 1690 | `backToSheet` | writer(edit이면 2) login confirm | `writer.depth` | #744-1과 같다(재현). 시트로 돌아가야 하는데 읽기에 남는다 |
| 2018 | `not_found` 처리 | writer(edit이면 2) login confirm | `writer.depth`, contribute | #744-1(재현). 지워진 답의 읽기가 남는다 |
| 1239, 1258, 1361 | 지우기·닫기의 `history.go` | `1 + writerDepth()` 또는 `writerDepth()` | login confirm | 확인: 위 층과 다른 식이다. confirm이 열린 채 부르면 모자란다(추측: 지금은 확인 창이 닫힌 뒤에만 불러서 안 드러난다) |
| 1338 | `backToRead(pops)` | 호출한 쪽이 2 또는 1을 넣음 | 모두 | 확인: 깊이를 인자로 받는 또 하나의 식 |
| 1595, 1984, 1997, 2005, 2034, 2058 | `history.back()` 여러 곳 | "한 칸"이라고 믿음 | 믿음이 틀리면 | 추측: 위 층 위에 login과 confirm이 함께 있으면 한 칸이 모자란다 |
| 228 | `yardCovered` | sheet writer flip login confirm contribute | reveal | 확인: 깊이가 아니라 가림. 층 목록이 하나 더 있다는 뜻이다 |
| 530 (둘러보기 효과) | 열린 층 검사 | sheet flip writer login confirm reveal | contribute | 확인: 층 목록이 또 하나. contribute 위에서 둘러보기가 시작될 수 있다(추측) |
| 1917 (#293 `shown==='ended'` 효과) | 모든 층이 비었나 | sheet writer flip confirm reveal | contribute | 확인: 이 효과가 `backToYard`를 부른다. contribute만 열려 있으면 부르지 않는다(#800-1과 같은 뿌리) |
| 678 | `leaveYard`의 `setTimeout(1500)` | 없음(시간) | | 확인: 타이머가 있다. `leaving`(두 번 눌러도 한 번)을 1.5초 뒤 푼다. `leaveToOrigin`(`entry.ts` 83)이 `history.go`를 부르고 신호를 안 기다린다 |
| `entry.ts` 21 | `historyIndex` | `history.state['sveltekit:metadata'].historyIndex` | | 확인: SvelteKit 비공개 기록 정보를 읽는다(#500의 금지에 걸린다). 마당 ←가 들어온 곳으로 돌아가는 칸 수를 여기서 얻는다 |
| 다른 화면 | `SeasonPage.svelte` 76·207, `more/profile` 53, `CreateSeason` 189, `ManageSeason` 120 | `answerPage ? -2 : -1`, `sheet ? -2 : -1`, `delta` | | 확인: 같은 모양이다. 층이 둘뿐이라 아직 어긋나지 않았다 |

원인 한 줄: 층마다 "기록 한 칸"을 쌓는 곳(`pushState`, `keepState`)과 센 곳이 따로라서, 층을 하나 더하면 센 곳을 모두 고쳐야 한다. 한 번에 두 칸 쌓는 경우(고치기, 시트 위 contribute)가 달라서 층 수와 칸 수가 같지 않다.

## 2. 고칠 모양

세 줄 요약:
1. 쌓은 층의 목록 `page.state.stack: ('sheet'|'contribute'|'flip'|'writer'|'edit'|'login'|'confirm'|'reveal')[]` 하나를 둔다. 칸 수 = `stack.length`이고 층 하나가 칸 하나다(고치기는 `writer` 뒤 `edit`로 두 칸). 깊이·돌아갈 칸 수는 이 목록에서만 나온다.
2. 쌓기는 한 함수 `pushLayer(name, patch)`만 한다. 지금의 `keepState`(`goto(..., {shallow, state, persistState:true})`)에 `stack: [...page.state.stack, name]`을 붙인 것이다. 바꿔 넣기(`replace`)는 목록을 그대로 둔다. 되돌리기는 `unwindTo(name | null)` 하나(`history.go(-(len - index - 1))`)다. `backToYard`·`backToSheet`·`closeWriter`·`backToRead`가 이것을 부른다.
3. 새 부품 없이 SvelteKit이 주는 것만 쓴다: `goto(url, {shallow, state, persistState})`, `page.state`, `afterNavigate`(`shallow`, `type==='popstate'`, `delta`). 목록과 두 함수는 `features/yard/layers.ts`의 순수 함수 몇 개(목록 더하기, 돌아갈 칸 수)로 두고 단위 시험을 붙인다. 비공개 `sveltekit:metadata`는 읽지 않는다.

확인된 SvelteKit 사실(Context7 `/sveltejs/kit`): 3에서는 `pushState`·`replaceState`가 쓰지 않기로 되어 있고 `goto(..., {shallow:true, state, persistState:true})`가 대신한다. `persistState: true`는 새로고침 뒤 `page.state`를 다시 적용한다. 앞뒤로 가면 그 기록의 `page.state`가 돌아온다. 얕은 이동도 `afterNavigate`를 부르고 `shallow`로 가를 수 있다. `popstate`에는 `delta`가 있다.

핵심 제약(확인): `pushState`로 쌓은 기록은 새로고침 때 상태를 잃는다(`+page` 986 주석). 그러면 목록은 비는데 브라우저 기록 칸은 남아 깊이가 어긋난다. 목록이 맞으려면 모든 층을 `persistState: true`로 쌓아야 한다. 부작용: 새로고침하면 시트·확인·로그인 같은 층이 다시 열린다(지금은 마당만 보인다). 추측: 글쓰기는 이미 그렇게 열려서 어색하지 않을 것이다. 이것은 대표·planner가 정할 일이다(6절 결정 1).

`entry.ts`의 `historyIndex`는 목록으로 바꾼다: 들어온 곳까지 칸 수 = `stack.length + 1`. 비공개 정보를 읽지 않게 되고, 마당 ←의 1500ms 타이머도 신호로 바꿀 수 있다(3절).

옛 기록 호환: 배포 전에 쌓인 기록에는 `stack`이 없다. `stack`이 없으면 옛 식 한 곳(`legacyDepth`)으로 센다. 한 릴리스 뒤 지운다(추측: 쓰는 사람이 거의 없다).

## 3. 되돌리기가 끝난 신호

타이머를 쓰지 않는다. 신호는 `page.state.stack`의 변화다.
- `unwindTo`는 목표 길이를 적어 둔다(`target`). `afterNavigate`(popstate)가 오고 `page.state.stack.length === target`이면 끝난 것이다. `unwinding`은 이 비교에서 파생한다(지금은 손으로 켜고 끄는 변수 `unwinding`·`idleWaiters`·`lastDepth`·`yardOpens`가 따로 있다). `yardIdle`은 "목표에 닿았나"를 기다린다.
- 중간에서 멈추면(사람이 다른 층을 열었거나 닫음) 목표와 다른 길이가 오고, 그때 기다리는 쪽은 거짓으로 끝난다. 지금 `idleWaiters`가 하는 일과 같다.
- 마당 ←(`leaveYard`): `go()`가 범위 밖이면 아무 일도 없다(신호가 없다). 지금은 `entry`가 있을 때만 부르니 범위 안이다. 그래서 `leaving`은 "페이지가 떠나지면 컴포넌트가 사라진다"로 풀리고, 1500ms 타이머는 지운다. 떠나지 못한 채 남는 경우는 `afterNavigate`(비 shallow, popstate)로 푼다. 추측: 이 부분은 e2e로 확인해야 한다.
- 다른 한 가지 신호: `beforeNavigate`의 `delta`로 "지금 되돌리는 중"을 알 수 있다. 쓰지 않는다. 목록만으로 충분하다.

## 4. 단계 (한 PR 하나)

모두 `web/` 안. 동작이 안 바뀌는 단계를 앞에 둔다.

| 단계 | 내용 | 동작 | 지키는 시험 | 새 시험 |
|---|---|---|---|---|
| A | `layers.ts` 순수 함수(목록 더하기, 돌아갈 칸 수, 옛 기록 `legacyDepth`)와 단위 시험. 아직 `+page`를 안 바꾼다 | 없음 | `vitest run` | `layers.test.ts`: 층 조합마다 칸 수, `depth` 칸, contribute, 옛 기록 |
| B | `keepState`를 `pushLayer`로 바꾸고 `stack`을 모든 쌓기에 붙인다(`pushState` 호출 모두). 세는 곳 전부(`stackDepth`·`writerDepth`·`backToYard`·`backToSheet`·`not_found`·지우기 `go`)를 목록에서 읽게 한다. `writer.depth` 칸은 지운다 | 눈에 보이는 동작은 그대로. 부수로 #744-1이 고쳐진다(칸 수를 한 곳에서 세므로). #800-1의 contribute는 C로 둔다 | `history-entries/`, `feedback-737/writer-history-regressions`, `leave-other-account/`, `invite-card/`, `before-reveal-motion/`, `past-season-yard-293`, `past-season-tab-293`, `login-change/`, `writer-esc/`, `contribute-737/` | #744-1 두 경우(고치다 새로고침 뒤 새 답·나만 보기) |
| C | 동작이 바뀌는 것: #744 1~3, #800 1~3 (contribute를 목록에 포함, 다른 탭 로그인 `onLogin` 처리, `ondone`을 `pending` 기준으로, 초점) | 바뀜 | 위와 같음 | 이슈마다 인수 시험(test-designer) |
| D | 모든 층을 `persistState: true`로(새로고침 뒤 층이 열림) | 바뀜(결정 1) | `yard-tour/`, `azit-bubble/`, `invite-card/`(reload 쓰는 곳) | 새로고침 뒤 시트·확인 |
| E | `leaveYard`의 1500ms 타이머를 신호로, `historyIndex` 제거 | 거의 안 바뀜 | `diary/`, `azit-visit/`, `entry.test.ts` | 마당 ← 두 번 누름(e2e) |
| F | #454: 보내는 동안 닫기 ×·Esc를 막는다(`closeWriter`가 `busy`면 돌려보내고, × 흐리게는 `PaperWriter`) | 바뀜 | `check-pending-actions/`, `writer-esc/` | 보내는 중 ×·Esc 시험(planner 03절 반영 뒤) |
| G | 다른 화면(다이어리 `SeasonPage`, 더보기 프로필, 시즌 만들기·관리)을 같은 함수로 | 안 바뀜 | `diary/`, `flow-04/`, `more-icon/` | 없음 |

단계 B는 가장 큰 것이다. 순서는 A, B, C를 나눠 내는 것이 낫다. 의존: C는 B 뒤, D는 B 뒤, E는 B 뒤, F는 따로(B와 같은 줄 `closeWriter`를 만지니 B 뒤).

#454의 현재 상태(확인): `closeWriter`(1357)에는 `busy` 검사가 없다. `PaperWriter`는 `busy`에서 알약을 눌린 채 두고 입력칸을 잠그지만(#691·#742), 닫기 ×를 막는지는 이 메모를 쓰며 읽지 않았다(추측: 막지 않는다).

## 5. 다른 화면

같은 문제가 있나: 지금은 어긋남이 없다. 확인한 것: 다이어리 `SeasonPage`(`answerPage ? -2 : -1`), 더보기 프로필(`sheet ? -2 : -1`), 시즌 만들기·관리(`delta`), `AnswerList`(`back()` 한 칸), 남의 아지트(`fromApp`). 층이 하나나 둘이라 식이 맞다. 층이 늘면 같은 어긋남이 생긴다(추측).

이번에 함께 하나: 하지 않는다(단계 G로 뒤). 이유: 층이 둘뿐인 곳에 함수를 넣으면 시험할 것만 늘고 고치는 버그가 없다. #744·#800이 마당 안의 층 일곱 개 때문이다. 단 `answerPage`·`sheet`도 `stack`으로 쌓게 하면 `PageState`가 한 모양이 되어 G가 쉬워진다.

## 6. 위험

- 되돌리는 중 다시 누름(확인): 지금 `unwinding`·`closingWriter`·`leaving`이 각자 막는다. 목록으로 바꾸면 `target`이 있을 때 `unwindTo`가 무시하는 것 하나로 합친다. 두 번 되돌리면 마당 앞 화면으로 나간다(`backToYard` 1682 주석).
- 카카오에서 돌아온 문서(확인): 문서를 다시 불러오므로 모듈 값 `entry`·`unwinding`이 비고, `page.state`는 `persistState`로만 남는다. `stack`이 없는 기록으로 들어오면(옛 기록·`pushState` 기록) 깊이를 모른다. 이때는 기록 칸이 남아도 목록이 비어 마당으로 읽는다. #430 `revealAfterLeave` 길을 e2e(`history-entries/kakao-leave-unfinished`)가 지킨다.
- 새로고침 뒤 남은 `page.state`(확인): 위 제약. D를 하지 않으면 `pushState` 층 칸이 새로고침 뒤 남고 목록이 어긋난다(이것이 지금 `depth` 칸 땜질의 까닭). SvelteKit 문서: 새로고침은 `page.shallow.url`이 있으면 그 주소로 바로 열고 서버는 `page.state`를 모른다(SSR에서 빈 객체). 우리는 SPA라 영향이 작을 것이다(추측).
- bfcache(추측, 안 돌려 봄): 문서가 bfcache로 돌아오면 모듈 값이 그대로이고 `page.state`는 기록 것이다. `unwinding`이 참인 채 얼려 있다 돌아오면 안 풀린다. `target`을 모듈 값이 아니라 `page.state`와 견주면 이 경우가 풀린다. `pageshow`의 `persisted`로 한 번 비우는 것을 단계 E에 넣을지는 e2e로 본다.
- 로그인 시트가 위에 있을 때 카드가 되는 경우(#293, 확인): `backToYard`는 login이 열려 있으면 기다린다. `unwindTo`로 바꿔도 이 조건을 그대로 둔다.
- 한 틱 늦게 바뀌는 `page.state`(확인, 989 주석): 여러 층을 연달아 쌓을 때 `await`로 하나씩 쌓는다. `pushLayer`는 `page.state.stack`이 아니라 마지막으로 쌓은 목록을 들고 있어야 한다(추측: 안 그러면 두 번 연속 쌓을 때 한 층이 빠진다). 단위 시험으로 지킨다.

## 정해야 할 것

1. 모든 층을 `persistState`로 쌓아 새로고침 뒤 시트·확인·로그인이 다시 열려도 되나(단계 D). 추천: 된다. 안 되면 `stack`을 칸 수 세는 데 쓸 수 없고 `depth` 칸 땜질이 남는다.
2. B를 "동작 안 바꿈"으로 둘지, #744-1·#800-1 고침과 한 PR로 낼지. 추천: 나눈다(B는 시험이 모두 그대로 통과해야 한다).
3. #454의 × 흐리게와 문구를 planner·content-writer가 03절에 먼저 반영하는가(단계 F의 앞 조건).
4. 옛 기록 `legacyDepth`를 한 릴리스 둘지 바로 지울지. 추천: 한 릴리스.
