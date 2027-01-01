> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 부품: 시트, 쓰던 글, 입력 마스크, 남은 시간

- 이슈 #35, 2026-12-05 frontend-dev. 적용 #87(부품 구현, 2026-12-05): 각 절 끝 "적용(#87)". 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".
- 각 절은 같은 순서로 쓴다: 폴더와 이름 → 데이터 모양 → 동작 → 테스트.

## 1. 시트: 두 높이와 끌기

### 1-1. 폴더와 이름

- `lib/ui/sheet/Sheet.svelte`: 시트 틀(손잡이, 머리, 가림막, 포커스, `inert`, 한 시트 안 단계 `step`: 값이 바뀌면 새 제목에 초점, #644). 기능을 모른다.
- `lib/ui/sheet/settle.ts`: 놓았을 때 어디로 갈지 고르는 순수 함수.
- `Sheet`의 `foot`(선택, #459): 스크롤 영역 밖 맨 아래 바닥 영역(위 점선, 아래 여백 `max(16px, safe-area)`). 주 버튼을 스크롤 안에 두지 않을 때 쓴다(`system.md` 6절). 지금은 읽기 시트의 로그인 버튼.
- `lib/ui/day.ts`: 화면 날짜 글자 `dayLabel`(0-16). 기능을 모른다.
- 적용: 공개 전 질문 시트, 공개 후 읽기 시트, 지난 시즌 읽기 시트(`sizable`). 단체 사진 시트 등은 한 높이다(proto-yard.md "질문 시트 두 높이").

### 1-2. 데이터 모양

```ts
type SheetSize = 'base' | 'full';
type SheetState = { id: string; size: SheetSize };       // shallow routing의 page.state.sheet
type SettleInput = { start: SheetSize; topPx: number; baseTopPx: number;
                     hostHeightPx: number; velocityPxPerMs: number; movedPx: number };
type SettleResult = SheetSize | 'closed' | 'tap';
```

### 1-3. 동작 (결정: 12-04 기준 선택지, 값은 proto-yard.md)

| 항목 | 규칙 |
|---|---|
| 기본 높이 | 공개 전 위끝 `max(56px, 100% − 620px)`, 공개 후 위끝 `15%` |
| 전체 화면 | 위끝 0(상태 표시줄·안전 영역 바로 아래). 위 모서리는 20px 그대로 |
| 손잡이 | 버튼, 누르는 영역 96×48px, `touch-action: none`. 이름 "크게 보기" / "원래 크기로" |
| 누르기(Enter·Space 포함) | 기본 ↔ 전체 화면 |
| 끌기 | pointer 이벤트 + `setPointerCapture`. 위끝이 손가락을 따른다(0 위로 넘지 않음). 기본보다 아래로 끌면 가림막이 그만큼 옅어진다 |
| 놓기 | 6px 안 움직임 = 누름. 0.5px/ms 넘게 튕기면 한 단계(아래로: 전체 → 기본, 기본 → 닫힘 / 위로: 전체). 90ms 멈췄다 놓으면 튕김이 아니다. 천천히 놓으면 기본 위끝 아래로 (시트가 놓이는 곳 높이 − 기본 위끝)의 25% 넘게 내려갔을 때 닫힘, 아니면 가까운 높이(기본 위끝의 절반보다 위면 전체 화면) |
| 목록 스크롤과 끌기 | 첫 버전은 손잡이로만 끈다. 목록을 밀어 시트를 키우지 않는다(proto-yard.md [디자이너], 과제 6 결과로 다시 본다). 넣게 되면: 목록 `scrollTop`이 0이고 아래로 끌 때만 시트가 받는다 |
| 키보드 | 시트 최대 높이 = 보이는 높이 − 56px. 시트 아래 끝은 `var(--kb)` 위, 바탕은 키보드 뒤 화면 아래끝까지(`web-client-ui.md` 2-2) |
| 뒤로 가기 | 시트를 열 때 `pushState`로 기록 하나. 높이 바꾸기는 `replaceState`(기록을 늘리지 않음). 그래서 뒤로 한 번이면 닫힌다. Esc·가림막·닫기도 `history.back()`으로 닫는다. 마당(`/i/[code]`)은 시트·글쓰기 같은 층을 `page.state.stack` 목록으로 쌓아 깊이를 한 곳에서 센다(#744, `features/yard/layers.ts`) |
| 시트를 연 채 새로고침 | 마당(`/i/[code]`)만 다르다(#744): 모든 층이 `persistState`로 쌓여 질문 시트·글쓰기·로그인 시트는 다시 열린다(로그인 시트의 단계는 기록이 아니라 지금 로그인 상태에서 나온다). 다른 화면의 시트는 전과 같다(#434): 기록 항목은 남지만 `page.state`는 사라진다(SvelteKit shallow routing). 그래서 시트는 닫힌 채 열리고, 뒤로 가기 한 번이 아무 일 없이 지나간다. 처리(결정 아님, 추천): 12/25는 뒤로 가기 한 번이 헛도는 것을 받아들인다. 시트 열림을 주소나 우리 키로 남기지 않는다(SvelteKit 내부 `history.state` 키에 기대지 않기 위해서다). `replaceState`로 덮어도 기록 항목 수는 줄지 않으므로 쓰지 않는다. 가정: 이 동작은 SvelteKit 판마다 다를 수 있어 첫 PR에서 확인한다 |
| 움직임 줄이기 | 옮겨 가는 움직임 없이 바로 그 높이에 놓는다. 끄는 동안 손가락은 그대로 따른다 |
| 접근성 | `role="dialog"`, `aria-modal="true"`, 제목으로 이름. 뒤 화면 `inert`. 열면 포커스는 닫기 버튼(`data-autofocus`), 닫으면 연 버튼. Tab 순서: 손잡이 → 닫기 → [질문 \| 함께한 사람] → 목록 |

### 1-4. 테스트

1. Vitest `settle` 표: 6px 누름 → `tap`, 위로 0.6px/ms → `full`, 기본에서 아래로 0.6px/ms → `closed`, 전체에서 아래로 0.6px/ms → `base`, 천천히 기본 아래 26% → `closed`, 24% → `base`, 기본 위끝 절반보다 위에서 놓음 → `full`.
2. Playwright(터치 흉내): 손잡이를 빠르게 위로 끌면 위끝 0, 손잡이 누르기로 오간다, 뒤로 가기·Esc로 닫힌다, `reducedMotion: 'reduce'`에서 전환 애니메이션이 없다.

### 1-5. 적용(#87)

- 파일: `web/src/lib/ui/sheet/settle.ts`(`settle`, 타입 `SheetSize`·`SheetState`·`SettleInput`·`SettleResult`), `web/src/lib/ui/sheet/Sheet.svelte`.
- `Sheet` props: `title`, `size`(`$bindable`, 기본 `'base'`), `sizable`, `tall`(공개 후 기본 높이 15%), `onclose`, `closeDisabled`(닫기 버튼을 끈다, 보내는 중 #283. Esc·가림막은 부르는 쪽 `onclose`가 무시한다), `step`(선택, 한 시트 안의 단계 이름. 처음 값 뒤에 바뀌면 초점이 제목 `h2`로 간다, 얼굴 시트 고르기 → 확인 #644), `focusTitle`(열 때 포커스를 닫기 버튼 대신 제목 `h2`에 둔다, 프로필 수정 확인 시트 #487), `lead`(제목 위 왼쪽 48px 줄에 그릴 snippet. 로그인 시트 인증번호 단계의 머리 ← 하나, #290. 없으면 줄이 없다), `children`.
- 결정(PM, test-designer 해석 채택, 2026-12-05):
  1. 시트가 놓이는 곳은 뷰포트 전체다(`position: fixed`). `hostHeightPx` = `window.innerHeight`.
  2. `velocityPxPerMs`는 화면 아래쪽(+y)이 양수다. `movedPx`는 누른 곳에서 움직인 거리의 절댓값이다.
  3. 6px은 누름에 든다(`movedPx <= 6`이면 `tap`). 0.5px/ms는 튕김이 아니다(넘어야 튕김). 25% 정확히는 닫히지 않는다(넘어야 닫힘).
  4. "90ms 멈췄다 놓으면 튕김이 아님"은 `Sheet`가 속도를 셀 때 맞춘다: 놓은 순간부터 90ms 안의 pointer 기록으로만 속도를 잰다. 그 안에 움직임이 없으면 속도 0.
  5. `Sheet`는 닫기(Esc·가림막·닫기 버튼·아래로 끌어 닫힘)를 `onclose`로 알리기만 한다. `pushState`·`replaceState`·`history.back()`은 쓰는 쪽(기능 화면, 데모 페이지)이 한다.
  6. 열면 닫기 버튼에 포커스(`focusTitle`이면 제목에), 사라지면 열 때 포커스가 있던 요소로 돌려준다. 열린 동안 시트 바깥은 `inert`다: 시트 뿌리에서 `body`까지 올라가며 형제 요소에 `inert`를 달고, 사라질 때 뗀다. 예외: `data-live-zone`이 달린 형제(`Toast`·`ActionToast`의 알림 자리)는 막지 않는다. 시트가 떠 있는 동안 뜨는 토스트가 읽히고 눌려야 한다(#644. `lib/ui/inert.ts` `inertBehind`의 `keep`과 같은 뜻이나 규칙이 둘이다, 합치기는 남은 일). (모달 `<dialog>`를 쓰지 않은 이유: `role="dialog"` 요소가 시트 판 자체여야 위끝을 잴 수 있고, 가림막을 따로 둔다).
  7. 키보드가 있으면(`--kb` > 0) 56px 제한이 먼저다: 위끝 = max(높이별 위끝, 56px + `--vv-top`). CSS `max(위끝, min(56px + var(--vv-top, 0px), var(--kb) × 1000))`로(`--vv-top`은 iOS가 보이는 영역을 민 만큼, #640) `--kb`가 0이면 0, 0보다 크면 `56px + --vv-top`이 된다. 아래 끝은 `var(--kb, 0px)`. 시트 바탕은 `::after`(높이 `var(--kb)`)로 키보드 뒤 화면 아래끝까지 이어진다(반투명 입력 도구 막대 뒤로 아래 화면이 비치지 않게, #640). 키보드가 있는 동안(`html[data-kb]`) 위끝 전환은 끈다(`--vv-top`을 따라가기가 늦지 않게).
- 기본 위끝은 CSS(`max(56px, calc(100dvh − 620px))`, `tall`은 `15dvh`)가 정한다. 끌기 계산은 같은 식을 JS(`innerHeight`)로 한 번 더 쓴다(`Sheet.svelte` `baseTopPx`). 두 식을 함께 고친다.
- 손잡이 누르기는 `click`(Enter·Space 포함)으로만 높이를 바꾼다. 끌기로 끝난(누름이 아닌) 놓기 뒤에 따라오는 `click`은 무시한다.
- 움직임: 높이 바꾸기는 `top` 전환 220ms, 열 때 아래에서 올라오는 애니메이션 220ms. 움직임 줄이기는 전역 CSS(`global.css`)가 둘 다 끈다. 끄는 동안은 전환이 없다.
- 시트 안 누르는 것(`button`, `a[href]`, `[role=button]`)은 최소 48×48px을 `Sheet`가 준다.
- 데모 페이지 `/demo/sheet`(e2e용, `web/src/routes/demo/sheet/`): 열 때 `pushState('', { sheet: { id, size: 'base' } })`, 높이가 바뀌면 `replaceState`, `onclose`는 `history.back()`. 데모 경로는 `VITE_DEMO_ROUTES=1`일 때만 열린다(`docs/engineering/frontend.md` 5절).
- 확인한 사실(1-3 "시트를 연 채 새로고침"의 가정): SvelteKit 3.5.0 `pushState`·`replaceState`는 `App.PageState`(`web/src/app.d.ts`의 `sheet?`)를 받는다. 새로고침 뒤 `page.state` 동작은 화면이 생기면 e2e로 본다(이번에는 확인하지 않았다).
- 적용(#89): 질문 시트(`features/answer/QuestionSheet.svelte`)와 로그인 시트(`features/auth/LoginSheet.svelte`)가 `Sheet`를 쓴다. `App.PageState`에 `writer?`(글쓰기 질문), `login?`(로그인 시트 시작 단계)을 더했다(`web-client.md` 1-2 적용 5). 확인한 사실(e2e): 시트를 연 채 새로고침하면 시트는 닫힌 채 열린다(마당 `/i/[code]`만 예외: #744, 위 1-3 "시트를 연 채 새로고침").
- 결정(#89, 인수 테스트 `flow-01/write.e2e.ts`의 줄 순서 검사): 질문 시트가 아래에서 올라오는 220ms 동안 질문 줄 목록을 `visibility: hidden`으로 둔다(`getAnimations()`가 끝나면 보인다. 움직임 줄이기면 바로). 이유: 움직이는 동안 줄의 자리를 재면 순서가 뒤바뀌어 보이고, 움직이는 줄을 누르지 않게 한다.
- 질문 시트 제목은 [함께한 사람] 칸에서도 "질문에 답하기" 그대로다(proto는 칸 따라 바뀐다). 이유: 시트의 접근 가능한 이름이 칸마다 바뀌지 않게(인수 테스트가 같은 이름으로 시트를 찾는다). designer 확인 필요.

## 2. 쓰던 글 (기기 저장)

### 2-1. 폴더와 이름

- `lib/features/answer/draft.ts`: 저장·불러오기·지우기. 저장소는 `platform.storage`(웹 `localStorage`, 앱 Preferences, `web-client.md` 5절).
- `platform.lifecycle.onHide(cb)`: 인터페이스는 `lib/platform/types.ts`의 `LifecycleAdapter`, 웹 구현은 `lib/platform/web/index.ts`의 `lifecycle`(`visibilitychange`(hidden)·`pagehide`). 앱 구현(`@capacitor/app` `appStateChange`, `isActive: false`)은 `lib/platform/app.ts`에 둔다(예정). 따로 `lifecycle.ts` 파일은 두지 않는다(#85 검수 권고로 구현과 맞춤).

### 2-2. 데이터 모양

```ts
// 키: draft:{초대 코드}:{questionId}
type Draft = { v: 1; body: string; updatedAt: string; ownerUserId: string | null; baseAnswerId: string | null };
```

- `ownerUserId`: 쓸 때 로그인해 있었으면 그 계정 id, 아니면 `null`. 세션이 끝난 뒤(401) 이어 쓴 글은 앞 주인을 잇는다(메모리의 앞 값, 새로고침 뒤에는 불러온 글의 주인). 이어 갈 앞 글이나 지금 글이 비었으면(공백뿐) 잇지 않는다: 새로 쓰는 글이다(#757, PM 12-25).
- `baseAnswerId`: 고쳐 남기기(이미 남긴 답을 고침)이면 그 답 id.

### 2-3. 저장 시점

1. 글이 바뀌고 0.5초 뒤(디바운스).
2. `lifecycle.onHide`가 오면 기다리지 않고 바로(탭 닫기, 새로고침, 다른 앱으로 감, 앱 백그라운드).
3. 남기기를 눌러 로그인 시트를 열기 직전에 바로.
- 저장에 실패하면(저장 공간 없음) 메모리의 글로 계속한다. 화면에 알리지 않는다(추천). 가정: 이때 새로고침하면 글을 잃는다.

### 2-4. 남길 때 로그인을 다녀와도 남는 순서 (결정 12-04 B안·Q3-3, 12-05 Q4-7·Q3-8)

| 단계 | 화면 | 쓰던 글 | 메모리의 "남기려던 것" |
|---|---|---|---|
| 1 | 종이 글쓰기에서 쓴다 | 2-3대로 저장, `ownerUserId: null` | — |
| 2 | "남기기" → 로그인 전 → 로그인 시트 | 바로 저장(2-3 3) | `{ code, questionId }` |
| 3 | 번호 → `POST /auth/otp/request` | 그대로 | 그대로 |
| 4 | 인증번호 → `POST /auth/otp/verify` 성공 → 세션 받음(웹: 서버가 쿠키를 줌, 앱: 토큰 저장) | 그대로 | 그대로 |
| 5 | `GET /me/profile`의 닉네임이 `null` → 닉네임 짓기(얼굴은 서버 후보 `POST /me/icon-candidates`) → `POST /me/profile {nickname, icon}`(#76 2a, `web-client-scene.md` 3-4) | 그대로 | 그대로 |
| 6 | 시즌 요약 `has_mine`이 `true`면 두 답 고르기(12-05 Q3-8). `summary`가 `null`이면 내 답 없음으로 본다 | 그대로 | 그대로 |
| 7 | `POST /invites/{code}/answers` 성공(201) | 지운다 | 지운다 |
| 7' | 실패 | 그대로. 글쓰기로 돌아가 띠 "남기지 못했어요. 다시 남겨 주세요." | 지운다 |

- 로그인 시트를 닫거나 번호·인증번호에서 뒤로 가거나 닉네임 짓기에서 나가도 글쓰기로 돌아오면 글이 그대로다(flow-01-entry.md "흐름과 탭 수").

### 2-5. 끊기는 경우

| 경우 | 처리 |
|---|---|
| 3–5단계에서 탭을 닫음·새로고침 | 글은 남는다. "남기려던 것"은 메모리라 사라진다. 다음에 같은 질문 글쓰기를 열면 글이 채워진다. 세션을 이미 받았으면 로그인한 사람으로 다시 남기면 된다 |
| 앱이 백그라운드에서 종료됨 | `appStateChange`에서 이미 저장했다. 다시 열면 같은 처리 |
| 로그아웃 | 이 기기의 `draft:*`와 `iconDraft`를 모두 지운다(결정 12-05 D-8, D-7) |
| 계정 삭제(`POST /me/delete` 204) | 이 기기의 `draft:*`와 `iconDraft`를 모두 지운다. 앱은 토큰도 지운다. 웹 쿠키는 서버가 지운다(`web-client-auth.md` 2-3) |
| 다른 계정으로 로그인(앞 계정 세션이 만료되어 로그아웃 없이 바뀜) | 로그인 성공 때 `ownerUserId`가 `null`도 아니고 새 계정 id와도 다른 글을 지운다. `null`인 글은 새 계정이 이어 쓴다(로그인 전에 쓴 글을 거는 흐름이 이것이다) |
| 30일 지난 글 | 앱이 시작할 때 지운다 |

### 2-6. 테스트

1. Vitest(가짜 저장소·가짜 시계): 디바운스 0.5초, `onHide`에 바로 저장, 201에 지움, 실패에 남김, 로그아웃에 모두 지움, 다른 계정 로그인 때 남의 글만 지움, 30일 지난 글 지움.
2. Playwright: 처음 온 사람이 글을 쓰고 남기기 → 번호 → 인증번호 화면에서 새로고침 → 같은 질문 글쓰기를 열면 글이 그대로다. 로그인 끝까지 가면 남겨지고 저장소에 `draft:` 키가 없다.

### 2-7. 적용(#87)

- `web/src/lib/features/answer/draft.ts`: `createDraftStore({ storage, lifecycle })`(`platform.storage`·`platform.lifecycle`을 넘긴다). 돌려주는 것: `edit({ code, questionId, body, ownerUserId, baseAnswerId })`, `flush()`, `load({ code, questionId })`, `discard(...)`, `clearAll()`, `onLogin(userId)`, `droppedByLogin({ code, questionId }, { fromStorage? })`, `purgeExpired()`, `dispose()`. `onLogin`은 다른 계정의 글(빈 글 제외)을 지우고 그 자리를 메모리에 적는다. `droppedByLogin`은 그 자리가 방금 지워졌는지 메모리에서 바로 답한다(던지지 않음). 새 답 남기기의 401 뒤 다른 계정이 로그인하면 이 값으로 보내지 않고 글쓰기를 닫는다(#757). 카카오로 돌아온 새 문서만 `fromStorage: true`로 기기 저장을 읽은 결과를 기다린다.
- 디바운스는 키(질문)마다 따로다. `updatedAt`은 글이 바뀐 시각(`edit` 때)이다.
- `load`는 이 탭 메모리의 글(저장 전·저장 실패 글 포함)을 먼저 본다.
- `discard`·`clearAll`은 기다리던 저장도 취소한다(지운 글이 0.5초 뒤 되살아나지 않는다).
- 30일: `updatedAt`이 지금보다 30일 넘게 앞서면 지운다. `updatedAt`을 읽을 수 없는 글도 지운다.
- 화면 연결(시작 때 `purgeExpired`, 로그인 때 `onLogin`, 로그아웃·계정 삭제 때 `clearAll`)은 그 화면 이슈에서 한다.
- 적용(#89): `features/answer/drafts.ts`의 `drafts()`가 저장소 하나를 앱 전체에 준다. `routes/+layout.ts`가 시작 때 부르고, 그때 `purgeExpired`를 돈다. `features/auth`의 로그인 알림(`onLogin`: 인증번호 확인 성공, 시작 때 `GET /auth/me`가 다른 계정을 알려 줌)에 `onLogin(userId)`, 로그아웃 알림(`onLogout`: `logout()`, 다른 탭의 `logout` 방송)에 `clearAll()`을 건다. 로그아웃 화면(더보기 `/more`, #338)과 계정 삭제 화면(#171)도 같은 알림을 쓴다. `logout()`은 204·401이면 지우고(`'done'`), 끊김·5xx이면 지우지 않는다.
- 적용(#89): 종이 글쓰기(`features/answer/PaperWriter.svelte`)가 칠 때마다 `edit`한다(`ownerUserId`는 그때 로그인한 계정, 아니면 `null`. 위 "이어 쓴 글" 규칙으로 앞 주인을 이을 수 있다). 남기기를 누르면 화면이 `flush()`한 뒤 남긴다(2-3 3을 로그인한 사람에게도 넓혔다: 끊겨 실패해도 글이 기기에 남는다). 글쓰기를 열 때 채우는 글: 쓰던 글 > 내 답 > 빈 칸. 성공(201·200)하면 `discard`.

## 3. 번호·코드·인증번호 입력 마스크

### 3-1. 폴더와 이름

- 순수 함수(기능 폴더): `lib/features/auth/phone.ts`(`formatPhone`, `phoneToSend`, `isMobilePhone`), `lib/features/auth/otp.ts`(`otpDigits`), `lib/features/season/inviteCode.ts`(`inviteCodeValue`, `invitePastePiece`. 12-05 마스크 `formatInviteCode`, `inviteCodeToSend`는 `tests/acceptance/ui/`만 쓴다, #192). 모두 문자열만 받고 돌려준다.
- 부품: `lib/ui/MaskedInput.svelte`. `format(raw) → 화면 값`을 속성으로 받는다. 기능을 모른다.
- 커서: `lib/ui/caret.ts`의 `caretAfter(nextValue, countBefore, isCounted)`. 고치기 전 커서 앞의 "세는 글자"(숫자 또는 코드 글자) 수를 세어 고친 값에서 같은 수 뒤에 둔다.

### 3-2. 규칙 (flow-01-entry.md "입력 칸 규칙", system.md 8-2·9-3)

| 칸 | 속성 | 화면 값 | 서버로 보낼 값 |
|---|---|---|---|
| 휴대폰 번호 | `type=tel inputmode=numeric autocomplete=tel enterkeyhint=go`, maxlength 없음. `autocomplete`는 나중 문서 flow-01의 `tel`을 따른다(system.md 8-2는 `tel-national`, `web-client-rules.md` 3-4) | 숫자만 남겨 `-`: 11자리 3-4-4, `010`이 아닌 10자리 3-3-4. 넷째 숫자부터 `-`. `+82`·`82`로 시작하는 11자리 이상이면 `82` → `0`(0이 겹치면 하나). 11자리를 넘으면 버린다 | 숫자만(`01012345678`). 계약 `normalize_phone`이 받는 형식 |
| 초대 코드 | `type=text inputmode=text autocapitalize=characters autocomplete=off autocorrect=off spellcheck=false enterkeyhint=go`, maxlength 없음. 부품은 `MaskedInput`이 아니라 `lib/ui/BoxedInput.svelte`(4칸 + 고정 "-" + 4칸, 실제 입력 하나, #192) | ASCII 글자·숫자만 남김, 대문자, `O`→`0`, `I`·`L`→`1`, 8글자로 자름. 값에 `-` 없음("-"는 칸이 그린 글자, 12-06 12차). 붙여넣은 글에 `/i/`가 있으면 그 뒤 조각만. 글자 집합 밖(`U` 등)은 그대로 둔다 | `XXXX-XXXX`(`normalizeInviteCode`, 계약 `normalize_invite_code`가 다시 정규화) |
| 인증번호 | `<input>` 하나, `type=text inputmode=numeric enterkeyhint=done autocomplete=one-time-code pattern=[0-9]* maxlength=6`(system.md 8-2 + flow-01) | 숫자만, 6자리. 6칸 그림은 위에 그린다 | 숫자 6자리. 6자리가 차면 저절로 확인 |

- 지우기: 저절로 넣은 `-` 바로 뒤에서 지우면 `-` 대신 그 앞 글자를 지운다(`beforeinput`의 `deleteContentBackward`를 가로챈다).
- 붙여넣기: `insertFromPaste`도 같은 `format`을 거친다. 공백·하이픈·괄호·`+82`가 섞여도 된다.
- 한글 IME: `compositionstart`부터 `compositionend`까지는 고치지 않는다. 끝나면 한 번 `format`한다. 초대 코드 칸에서 한글 자모는 이때 버려진다. 이유: 조합 중에 값을 바꾸면 iOS·Android 키보드에서 글자가 겹치거나 사라진다(가정: 기기별 확인 필요).
- 화면 검사: 번호는 `01[016789]` + 7–8자리가 아니면 `invalid_phone` 문구를 칸 아래에 보인다. 이 검사는 서버보다 넓다. 그래도 안전하다: 화면을 통과한 값을 서버가 `400 invalid_phone`으로 거절하면 같은 문구가 같은 자리에 보인다.

### 3-3. 테스트 (Vitest 표)

| 칸 | 입력 | 화면 값 | 보낼 값 |
|---|---|---|---|
| 번호 | `01012345678` | `010-1234-5678` | `01012345678` |
| 번호 | `0101` | `010-1` | — |
| 번호 | `0101234` | `010-1234` | — |
| 번호 | `01012345` | `010-1234-5` | — |
| 번호 | `+82 10 1234 5678` | `010-1234-5678` | `01012345678` |
| 번호 | `82 010 1234 5678` | `010-1234-5678` | `01012345678` |
| 번호 | `(010) 1234-5678` | `010-1234-5678` | `01012345678` |
| 번호 | `0111234567` | `011-123-4567` | `0111234567` |
| 번호 | `010123456789` | `010-1234-5678` | `01012345678` |
| 코드 | `k7mq xp2r` | `K7MQ-XP2R` | `K7MQ-XP2R` |
| 코드 | `7k3m-q9td` | `7K3M-Q9TD` | `7K3M-Q9TD` |
| 코드 | `oil1` | `0111` | — |
| 코드 | `7K3MQ` | `7K3M-Q` | — |
| 코드 | `7K3MQ9TDXX` | `7K3M-Q9TD` | `7K3M-Q9TD` |
| 코드 | `7ㅋK3` | `7K3` | — |
| 인증번호 | `123 456` | `123456` | `123456` |
| 인증번호 | `1234567` | `123456` | `123456` |

- 커서 예 1: `010-1234-5678`에서 커서가 `010-12` 뒤(숫자 5개 뒤)일 때 `9`를 넣으면 숫자가 12자리라 마지막 `8`을 버린다. 화면 값 `010-1293-4567`, 커서는 숫자 6개 뒤(`010-129` 뒤).
- 커서 예 2: `010-1234`에서 커서가 `-` 바로 뒤일 때 지우기를 누르면 `-` 대신 셋째 숫자 `0`이 지워진다. 화면 값 `011-234`, 커서는 숫자 2개 뒤(`01` 뒤).
- Playwright: 실제 칸에 붙여넣기·지우기를 하고 위 표와 같은 화면 값인지 본다(Chromium, WebKit).

### 3-4. 적용(#87)

- 파일: `web/src/lib/features/auth/phone.ts`, `otp.ts`, `web/src/lib/features/season/inviteCode.ts`, `web/src/lib/ui/caret.ts`(`caretAfter`, `countBefore`), `web/src/lib/ui/MaskedInput.svelte`.
- `MaskedInput` props: `format`, `isCounted`(세는 글자인지), `value`(`$bindable`). 나머지 속성은 `<input>`으로 넘긴다. `placeholder`는 타입에서 빼고 실행 중에도 버린다.
- `Field`에 `format`·`isCounted`를 주면 안의 칸이 `MaskedInput`이 된다(라벨·오류 자리는 같다).
- `Field`에 `invalid`를 주면 칸만 `aria-invalid`가 되고 칸 아래 오류 자리는 그리지 않는다. 오류 문장을 칸 밖 꼬리표로 그리는 화면이 쓴다(계정 삭제 인증번호 단계 `features/account/ErrTag.svelte`, #233). 주지 않으면 출력이 같다. `describedby`(꼬리표 id)를 주면 `error`가 없을 때 칸의 `aria-describedby`가 그 꼬리표를 가리킨다.
- 결정(PM, test-designer 해석 채택): `isMobilePhone`은 숫자만 받는다(`phoneToSend`의 결과를 넘긴다). `-`가 든 화면 값은 `false`다.
- 번호 3-3-4는 `010`이 아닌 10자리일 때만이다. `010` 10자리는 3-4-3(`010-1234-567`), 다른 번호 4–9자리는 3-4-나머지다(칠 때 10자리가 되면 3-3-4로 바뀐다).
- 인증번호 칸 부품(6칸 그림)은 인증번호 화면 이슈에서 만든다. 이번에는 순수 함수 `otpDigits`만.

## 4. 남은 시간

### 4-1. 폴더와 이름

- `lib/ui/time/deadline.ts`: `startDeadline(durationSec)` → `{ remainingSec(), expired(), onExpire(cb) }`. 기능을 모른다.
- `lib/ui/time/Countdown.svelte`: `m:ss` 글자. 클래스 `.num`(본문체 700 + `tabular-nums`, system.md 1-5 규칙 6).

### 4-2. 기준

- 길이는 서버가 준다: `expires_in`(180), `resend_after`(60), `Retry-After`(429). 화면은 그 값을 숫자로 고정해 두지 않는다.
- 시작점은 응답을 받은 순간의 `performance.now()`다(단조 시계). 기기 벽시계(`Date.now()`)를 쓰지 않는다. 이유: 사용자가 기기 시각을 바꾸면 벽시계가 튄다.
- 남은 초 = `ceil(길이 − (지금 performance.now() − 시작) / 1000)`, 0 아래면 0.
- 1초마다 다시 그린다. 화면이 다시 보이면(`visibilitychange` visible, 앱 `appStateChange` 활성) 바로 다시 계산한다.
- 가정: iOS에서 앱·탭이 멈춘 동안 `performance.now()`가 멈출 수 있다. 그러면 남은 시간이 실제보다 길게 보인다. 판단은 서버가 하므로(만료된 인증번호는 `400 invalid_code`) 화면이 틀려도 안전한 쪽이다. 실기기에서 확인한다.

### 4-3. 0이 되면

| 남은 시간 | 0이 되면 | 출처 |
|---|---|---|
| 인증번호 3:00 | 칸 아래 오류 "인증번호를 다시 받아 주세요."(`role="alert"`, 한 번)와 같은 때 "인증번호 다시 받기" 버튼이 나타난다(켜진 채). 그 전에는 버튼이 DOM에 없다(꺼진 모양도, 탭 순서도 없음). 서버의 `resend_after` 60초는 화면이 쓰지 않는다(대표 12-11 #290 (b)). "확인" 버튼은 두지 않는다 | `flows/04-login.md` "다시 받기와 머리 ←", 12-11 #290 |
| 429 짧은 기다림(1–60초) | 받기 버튼이 켜진다. 같은 번호일 때만 기다렸다(번호를 바꾸면 바로 켜진다). 다시 받기가 보인 뒤의 429는 버튼이 꺼진 채 보이고 기다림이 끝나면 켜진다 | flow-01-entry.md 429 표, Q4-290c 12-15 A |
| 429 긴 기다림(1시간·하루·잠금) | 시간을 보이지 않는다. 길이가 지나면 버튼을 조용히 켠다(추천) | 12-05 "시각 표시 없음" |

- 스크린리더: 남은 초를 실시간 알림으로 읽지 않는다. 0이 되어 생기는 오류 한 문장만 읽힌다(flow-01-entry.md).
- 진행 막대를 두지 않는다. 카운트다운은 시간 안내라 둔다(flow-01-entry.md "원칙 점검").

### 4-4. 공개일까지 남은 시간

- 사실: 결정된 화면에 공개일 카운트다운은 없다. 마당 칩은 "12월 25일 공개 예정"이다(12-02). 그래서 긴 카운트다운 부품은 만들지 않는다.
- 공개 시각 판단은 서버 응답으로 한다. 마당을 연 채로 공개 시각이 지나도 다음 진입 때 연출을 보인다(12-04 Q6-3). 그래서 화면이 서버 시각을 정확히 알 필요가 없다.
- 나중에 서버 시각이 필요해지면(예: 공개 직후 자동 새로고침): 응답 `Date` 헤더와 받은 순간의 `Date.now()` 차이를 쓴다. 가정: `Date`는 CORS 기본 공개 헤더가 아니라 서버가 노출해야 한다. 1초 단위라 오차가 1초 남짓이다.

### 4-5. 테스트

1. Vitest(가짜 `performance.now`): 180초 시작 → `3:00`, 0.5초 뒤 `3:00`, 179.5초 뒤 `0:01`, 180초 뒤 `0:00`과 `onExpire` 한 번. 벽시계를 1시간 앞당겨도 값이 같다.
2. Vitest: 숨김 → 200초 뒤 보임 → 바로 만료, `onExpire` 한 번.
3. Playwright: 인증번호 화면에서 남은 시간 글자의 폭이 초가 바뀌어도 같다(`tabular-nums`). `aria-live` 영역 안에 남은 시간이 없다.

### 4-6. 적용(#87)

- `web/src/lib/ui/time/deadline.ts`: `startDeadline(durationSec)` → `{ remainingSec(), remainingMs(), expired(), onExpire(cb), stop() }`. `remainingMs`·`stop`은 4-1에 더한 것이다(다시 그릴 때 맞추기, 화면을 떠날 때 멈추기).
- `performance.now()`는 부를 때마다 전역에서 읽는다. 끝 시각에 맞춘 `setTimeout` 하나와 `document`의 `visibilitychange`(visible) 때 다시 계산한다. `onExpire`는 한 번만 부르고, 이미 끝났으면 바로 부른다.
- `web/src/lib/ui/time/Countdown.svelte`: props `deadline`. 초가 바뀌는 경계(남은 ms를 1000으로 나눈 나머지)에 맞춰 다시 그린다. `.num`은 `--t-body-strong`(700 16px) + `tabular-nums`.
- 429 기다림: `web/src/lib/features/auth/wait.ts`의 `waitKind(endpoint, retryAfterSeconds)`(`web-client-ui.md` 3-3). 문구 자리는 `web/src/lib/ui/messages.ts`의 `waitMessages`(임시, content-writer가 확정).

## 5. 보내는 중의 닫기와 20초 (#454)

- 폴더: `web/src/lib/api/time-limit.ts` `withTimeLimit(run)`(20초, `setTimeout` + `AbortController`, `AbortSignal.timeout`을 쓰지 않는다. 넘기면 `{ ok: false, status: 0, error: 'timeout' }`). `features/answer/hang.ts`의 `sendAnswer`와 `features/diary/api.ts`의 `patchDiaryAnswer`·`deleteDiaryAnswer`가 쓴다. `isUnsure(error)`(`network`·`timeout`)이면 "…했는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요." 문장.
- "보내는 중"은 새 값이 아니라 보내는 요청의 목록에서 키마다 파생한다(`features/answer/sending.svelte.ts` `SendLedger`, 앱에 하나인 `answerSends`: 요청 하나가 `begin(키, 종류, 낸 화면)`으로 항목 하나를 만들고 자기 항목만 `leave`(서버로 나감)·`arrived`·`end`한다. 키는 `answerKey`: 답이 있으면 답 id, 새 답이면 질문 id. 마당과 다이어리가 같은 목록을 쓰므로 화면을 떠났다 돌아와도, 다른 화면에서 같은 답을 눌러도 막힌다. 늦게 누른 요청이 앞 요청의 막음을 덮거나 풀지 않는다). 항목은 낸 때의 로그인 표를 들고 있고, 지금 계정의 항목만 화면을 막는다(다른 계정의 항목은 막지 않는다. 로그인 전에 누른 항목은 `rebind()`로 로그인 뒤 표가 된다). 응답이 올 때 표가 다르면 앞 계정의 응답이라 아무것도 하지 않는다(`sameLogin()`). 성공한 요청은 `succeeded()`로 알리고, 떠났다 돌아온 화면은 그 답의 열린 글쓰기를 닫고 목록을 맞춘다(`answerSends.done`). 서버가 거절한 요청은 `refused(error)`로 알린다. 다른 화면은 시즌 모양(닫힘·지난 시즌)을 맞추고, `not_found`면 바뀐 글이 없는 그 답의 글쓰기를 닫는다. 서버로 나갔는데 성공하지 않은 키(`unsettled`)의 고치던 글은 마당에서 다시 열 때 지우지 않는다(PM 판단 12-30, 이 문서 안에서만). 성공한 글의 기기 저장분은 지우는 순간 기기에 있는 글이 보낸 글과 같을 때만 지운다(`DraftStore.discardSent`): 탭마다 메모리가 따로라 다른 탭이 그사이 쓴 글은 남기고 이 탭의 옛 메모리를 잊는다. 이 탭에서 아직 기기에 적지 못한 새 글이 있으면 지우지 않는다. 보낸 답이 지워지고 같은 질문에 새 답이 생겼으면, 새 답의 저장분은 보낸 글과 같아도 지우지 않는다(다른 답이다, PM 판단 12-30 #454). 읽기와 지우기 사이를 탭끼리 잠그지는 않는다.
- 응답 뒤에 화면 상태(글쓰기·바뀐 기준·띠·시트·기록)를 바꾸는 곳은 두 가지를 지난다. 이 요청의 답인가: 마당 `writerIs(키)`, 다이어리 `writerFor(답 id)`. 화면이 살아 있나: 마당의 기록 이동(`goBack`·`backToYard`·`pushLayer`·`replaceLayer`)은 떠난 화면이면 아무것도 하지 않는다. 시즌 상태(지난 시즌·닫힘)와 마당 값 다시 받기는 답과 상관없이 마당 전체에 적용한다.
- 마당의 성공은 화면이 열린 채여도 `succeeded()`로 알린다. 다이어리 저장소(`diary.outdate`)가 들어, 받아 둔 시즌을 다음에 열 때 다시 받는다.
- 늦게 온 토스트는 다 보인 뒤에 기다리는 목록에서 내린다: `NoticeToast`는 글이 사라질 때(`hideNotice`), 제 토스트가 있는 마당·다이어리는 글을 빌려(`lendNotice`) 제 토스트가 사라질 때(`finishNotice`). 다 보기 전에 화면을 옮기면 글이 남아 옮겨 간 화면이 이어 보이고, 다 보인 글은 다시 나오지 않는다. 곧 옮겨 갈 화면에서 보일 글(로그아웃·계정 삭제·시즌 닫기·지우기)은 `showNotice(글, { next: true })`로 담아 떠나는 화면이 띄우지 않게 한다. `NoticeToast`가 없는 화면에서는 늦은 토스트가 뜨지 않으므로 `routes`의 화면(로그인·카카오 돌아옴·시험용 `demo`·`dev` 제외)에는 모두 둔다(제 토스트가 있는 마당·다이어리·내 아지트는 `lendNotice()` 또는 `MyAzit`의 토스트). 마당의 제 토스트(`notice()`)도 앞 토스트(‘다시 시도하기’ 포함)가 보이는 동안 온 글은 덮지 않고 같은 목록에 담는다.
- 막는 곳: 종이 글쓰기 ×·Esc `PaperWriter.closeUnlessSending`, 확인 창·시트 `ConfirmWindow`의 `onclose`와 `Sheet closeDisabled`, 로그인 시트 `LoginSheet.onclose`·`backToPhone`(이어 보내는 중), ⋯ 메뉴 `AnswerMenu.disabled`. `aria-disabled`라 포커스를 잃지 않는다. 흐림은 `--dim`(.4, system.md 5-3).
- 뒤로 가기는 맨 위 층만 닫고 요청은 끊지 않는다. 결과는 그 답·질문의 글쓰기·창이 아직 열려 있으면 그 자리, 아니면 토스트다. 떠난 화면은 이동하지 않는다(401은 `markLoggedOut` 뒤 토스트). 늦은 토스트는 `ui/notice`의 `showNotice` 하나로 온 차례로 담고, 자리 있는 화면(`NoticeToast`나 `lendNotice`로 받는 화면)이 앞 토스트가 사라진 뒤 하나씩 보인다. 담을 때의 로그인 표가 지금과 다르면 버린다(`discardStaleNotices`). 기기에 저장하지 않는다.

