> 독자: frontend-dev, qa-reviewer, PM. 작성: test-designer(이슈 #87). 이 폴더는 구현이 고치지 않는다(`docs/engineering/testing.md`).

# 인수 테스트: 화면 부품(#87)

명세: `docs/architecture/web-client-parts.md` 1–4절, `web-client-ui.md` 2·3절, `web-client-rules.md` 1절, `design/current/proto-yard.md` "질문 시트 두 높이", `flow-01-entry.md` "입력 칸 규칙"·"인증번호 시간과 429".

## 실행

| 무엇 | 명령(`web/`) | 도구 |
|---|---|---|
| 부품·순수 함수(`*.test.ts`) | `npm run test:acceptance` | Vitest browser mode, 실제 Chromium(`@vitest/browser-playwright`), 390×844 |
| 시트 끌기·뒤로 가기·움직임 줄이기(`sheet.e2e.ts`) | `npm run test:e2e -- tests/acceptance` | Playwright, 빌드한 앱의 데모 페이지 |

- 브라우저를 받지 못하는 곳: `PW_CHROMIUM_PATH=<chrome 경로>`(두 설정 모두 따른다).
- 48px·13px·대비는 jsdom이 잴 수 없어 실제 렌더로 잰다: 부품은 Vitest browser mode에서 `getBoundingClientRect`·`getComputedStyle`·`axe-core`(`color-contrast`, wcag2aa), 시트를 연 화면은 Playwright + axe-core 주입.
- 테스트가 쓰는 전역 CSS: `setup.ts`가 `#lib/ui/global.css`를 불러오고 `<html class="theme-night surface-theme">`을 둔다(app.html과 같다).
- CI(제안, frontend-dev가 붙인다): `web` 작업에 `npx playwright install --with-deps chromium` 뒤 `npm run test:acceptance`. `sheet.e2e.ts`는 `web-e2e` 작업의 `playwright test`가 이미 줍는다(`testMatch`에 `acceptance/**/*.e2e.ts`).
- 구현 전에는 `npm run check`·`npm run lint`가 이 폴더의 없는 모듈 import로 실패한다. 구현이 아래 이름을 만들면 둘 다 통과한다(최소 구현으로 확인함).

## 구현이 맞춰야 할 공개 이름

명세가 정한 경로·이름은 그대로 썼다. 명세에 없어 test-designer가 정한 것은 "정함"으로 표시한다.

| 모듈 | 내보내는 것 | 출처 |
|---|---|---|
| `#lib/ui/sheet/settle.js` | `settle(input: SettleInput): SettleResult`, 타입 `SettleInput`, `SettleResult` | 파일·타입은 parts 1-1·1-2. 함수 이름 `settle`은 정함 |
| `#lib/ui/sheet/Sheet.svelte` | props `title: string`, `size?: 'base' \| 'full'`(`$bindable`), `sizable?: boolean`, `tall?: boolean`(공개 후 기본 높이 15%), `onclose: () => void`, `children: Snippet` | 파일은 parts 1-1. props 이름은 정함 |
| `#lib/features/auth/phone.js` | `formatPhone`, `phoneToSend`, `isMobilePhone` (`string → string`/`boolean`) | parts 3-1 |
| `#lib/features/auth/otp.js` | `otpDigits` | parts 3-1 |
| `#lib/features/season/inviteCode.js` | `formatInviteCode`, `inviteCodeToSend` | parts 3-1 |
| `#lib/ui/caret.js` | `caretAfter(nextValue, countBefore, isCounted: (ch: string) => boolean): number` | parts 3-1 |
| `#lib/ui/MaskedInput.svelte` | props `format: (raw) => string`, `isCounted: (ch) => boolean`, `value?: string`, 나머지 input 속성은 `<input>`으로 넘김 | 파일·`format`은 parts 3-1. `isCounted`·`value` 정함 |
| `#lib/ui/time/deadline.js` | `startDeadline(durationSec) → { remainingSec(), expired(), onExpire(cb) }` | parts 4-1 |
| `#lib/ui/time/Countdown.svelte` | props `deadline`(`startDeadline`의 결과). 글자를 `.num` 요소에 `m:ss`로 | 파일은 parts 4-1. prop 이름 정함 |
| `#lib/features/auth/wait.js` | `waitKind(endpoint, retryAfterSeconds: number \| null): 'short' \| 'hour' \| 'day' \| 'locked'`. `endpoint`는 `'POST /auth/otp/request'` 같은 "메서드 경로" 문자열 | 파일·함수는 ui 3-3. 인자 모양 정함 |
| `#lib/features/answer/draft.js` | `createDraftStore({ storage, lifecycle })` → `edit({ code, questionId, body, ownerUserId, baseAnswerId })`, `flush()`, `load({ code, questionId })`, `discard({ code, questionId })`, `clearAll()`, `onLogin(userId)`, `purgeExpired()` | 파일은 parts 2-1. 이름 모두 정함. `storage`·`lifecycle`은 `#lib/platform`의 `StorageAdapter`·`LifecycleAdapter` |
| `#lib/ui/viewport.js` | `watchKeyboard(): () => void`(멈추는 함수를 돌려줌). `<html>`에 `--kb`를 `NNpx`로 적는다 | 파일은 ui 2-2. 이름 정함 |
| `#lib/ui/BottomAction.svelte` | props `children` | ui 2-3 |
| `#lib/ui/TabBar.svelte` | props `items: { href; label }[]`, `current: string`(지금 탭의 `href`, `aria-current="page"`) | 이름은 ui 2-3. props 정함 |
| `#lib/ui/Field.svelte` | props `label`, `error`, `value`, 나머지 input 속성. props 타입에 `placeholder`가 없다 | ui 3-1 |
| `#lib/ui/ScreenHead.svelte` | props `title`, `line?`. 제목은 `<h1>` | ui 3-1. `h1` 정함 |

### 정한 약속(명세에 없던 것)

- `settle`의 `velocityPxPerMs`는 화면 아래쪽(+y)이 양수다. `movedPx`는 누른 곳에서 움직인 거리(절댓값). "90ms 멈췄다 놓으면 튕김이 아님"은 `Sheet`가 속도를 셀 때 맞춘다(e2e가 본다).
- `Sheet`는 닫기(Esc·가림막·닫기 버튼·아래로 끌어 닫힘)를 `onclose`로 알리기만 한다. `history.back()`·`pushState`·`replaceState`는 쓰는 쪽(데모 페이지, 나중에 기능 화면)이 한다.
- `Sheet`가 사라질 때 연 버튼(시트를 열려고 누른 요소)으로 포커스를 돌려준다. 포인터(click·tap)로 열어도 같다(#304). WebKit은 버튼을 눌러도 포커스를 옮기지 않아 "열릴 때 포커스를 받은 요소"가 body다. 그래서 그것을 기억하는 것만으로는 모자란다. `sheet.e2e.ts` "포인터로 열기" 묶음이 webkit-390에서 본다. 다른 버튼을 누른 뒤 연 버튼에 포커스를 두고 Enter·Space로 열면, 닫을 때 앞서 누른 버튼이 아니라 연 버튼으로 간다(#415, 같은 파일 "키로 연 시트" 묶음). 연 버튼이 다른 dialog(전체 화면 글쓰기, 아래 시트) 안에 있어도 같다. 겹친 시트를 닫으면 아래 시트 안의 연 버튼으로 간다. `sheet-in-dialog-focus.e2e.ts`가 본다(#304 QA 후속). 열린 동안 `Sheet` 밖은 포커스를 받을 수 없다(`inert` 또는 모달 `<dialog>`).
- 닫기 버튼의 이름은 "닫기". 손잡이의 이름은 "크게 보기" / "원래 크기로".
- `Sheet`의 아래 끝은 CSS `var(--kb)` 위, 키보드가 있을 때 높이는 (보이는 높이 − 56px) 이하. 테스트는 `<html>`의 `--kb`만 바꾼다(`watchKeyboard` 없이도 따라야 한다).
- `deadline`은 `performance.now()`를 부를 때마다 전역에서 읽는다. 화면이 다시 보이면(`document`의 `visibilitychange`) 바로 다시 계산해 만료면 `onExpire`를 부른다.
- 쓰던 글 30일: `updatedAt`이 지금보다 30일 넘게 앞서면 지운다(29일 23시간은 남김, 30일 + 1초는 지움). 정확히 30일은 검사하지 않는다.

## 데모 페이지(e2e가 쓴다)

`/demo/sheet`(구현: `web/src/routes/demo/sheet/+page.svelte`):

1. 버튼 "시트 열기". 누르면 `pushState('', { sheet: { id, size: 'base' } })`로 shallow routing 기록을 하나 더하고 `Sheet`를 연다.
2. `Sheet` props: `title="질문에 답하기"`, `sizable`, 공개 전 기본 높이(`tall` 없음). 높이가 바뀌면 `replaceState`. `onclose`는 `history.back()`.
3. 시트 안 내용은 버튼 하나 이상의 목록. 화면에 `placeholder`가 없다.
4. 시트가 놓이는 곳은 화면 전체(뷰포트)다. 기본 위끝 = max(56px, 뷰포트 높이 − 620px).

## 파일

| 파일 | 명세 |
|---|---|
| `sheet-settle.test.ts` | parts 1-3 "놓기", 1-4 1 표 + 경계(6/7px, 0.5/0.51px/ms, 25% 정확히/1px 넘음, 절반 ±1px) + 성질 |
| `sheet.test.ts` | parts 1-3 접근성·두 높이·손잡이·키보드, system.md 6절 |
| `sheet.e2e.ts` | parts 1-4 2(끌기, 뒤로 가기, Esc, 움직임 줄이기) |
| `sheet-in-dialog-focus.e2e.ts` | parts 1-3 접근성(연 버튼으로 포커스). dialog 안의 버튼으로 연 시트: 글쓰기 "남기기" → 로그인 시트, 읽기 시트 링크 → 로그인 시트(겹친 시트). 흐름 01·read-sheet-login의 가짜 API를 쓴다 |
| `masks.test.ts` | parts 3-3 표, 커서 예, 성질 |
| `masked-input.test.ts` | parts 3-2 지우기·붙여넣기·한글 조합, 커서 예(실제 키 입력) |
| `deadline.test.ts` | parts 4-2·4-5 1·2(1µs 전, 0, 음수 없음, 벽시계 ±, 숨김 → 보임) |
| `countdown.test.ts` | parts 4-1·4-3, flow-01 "남은 초를 실시간 알림으로 읽지 않는다" |
| `wait-kind.test.ts` | ui 3-3 표(60/61, 3600/3601, 헤더 없음) |
| `draft.test.ts` | parts 2-2·2-3·2-5·2-6 1 |
| `viewport.test.ts` | ui 2-2·2-3(`--kb`, `BottomAction`, `TabBar`) |
| `field.test.ts` | ui 3-1, system.md 8-1(`Field`, `ScreenHead`) |
| `TwoFields.svelte` | 한 화면의 `Field` 둘(id 겹침 검사용 틀) |
