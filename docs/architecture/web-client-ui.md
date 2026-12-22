> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 화면 쪽 (토큰, 글꼴, 색 테마, 키보드, 문구, 장면 엔진, 접근성)

- 이슈 #35, 2026-12-05 frontend-dev. 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".
- 기준: `docs/design/system.md`(1절 글자·9절 문구 정책은 12-05 확정, 나머지 절은 초안), `design/current/a4-base.css`, `design/current/flow-01-entry.md`, `design/current/proto-yard.md`.

## 1. 디자인 토큰

### 1-1. 옮기는 방법

| 선택지 | 장점 | 단점 |
|---|---|---|
| T1 `a4-base.css`의 토큰 부분을 `web/src/lib/ui/tokens.css`에 CSS 변수 그대로 옮긴다 + 맞춤 테스트 | 이름·값이 시안과 같다(system.md 1-6 "같은 이름의 토큰으로 만든다"). 빌드 단계 없음 | 두 파일이 따로 있다. 테스트로 맞춘다 |
| T2 TS 토큰 파일 → CSS 생성(style-dictionary 등) | 장면 엔진(canvas)이 TS에서 바로 색을 읽는다 | 생성 도구가 하나 는다. designer가 고치는 원본이 CSS라 원본이 둘이 된다 |
| T3 `design/current/a4-base.css`를 웹이 직접 import | 파일 하나 | `design/`은 designer의 시안 폴더다. 시안 전용 클래스(`.phone` 390×844, `.status`, `.kb`)까지 딸려 온다 |

- 추천: T1.
- 옮기는 것: `:root`의 색·모양·글꼴·크기·줄 간격·역할(`--t-*`)·높이 토큰, `.theme-fir`·`.theme-night`의 색 테마 토큰, 면 글자색(`--tx*`)과 `"Title Fill"` `@font-face`.
- 옮기지 않는 것: `.phone`의 폭·높이, `.status`, `.kb`, `.toolbar` 같은 시안 그림 전용 규칙.
- 면 글자색: 시안의 `.phone`(색 테마 바탕 위)과 `.paper`·`.card`·`.sheet`(종이 위) 규칙을 웹에서는 `.surface-theme`, `.surface-paper` 두 클래스로 옮긴다(추천 이름). 값은 system.md 1-4 그대로다.
- 맞춤 테스트(Vitest): 두 파일에서 같은 이름의 사용자 정의 속성을 읽어 값을 비교한다. 다르면 실패한다. designer가 `a4-base.css`를 고치면 frontend-dev가 같은 PR이나 다음 PR에서 `tokens.css`를 맞춘다.
- 적용(#84): `web/src/lib/ui/tokens.css`. 시안 `.phone` → `.surface-theme`, `.paper`(·`.card`·`.sheet`) → `.surface-paper`. 맞춤 테스트는 `web/tests/rules/tokens-match.test.ts`다. 값은 공백과 16진 대소문자만 무시하고 비교한다. `tokens.css`에 시안에 없는 선택자를 두지 않는다.
- 장면 엔진은 색 테마의 색을 그릴 때 `getComputedStyle(장면 요소).getPropertyValue('--bg')`로 읽는다. 픽셀 그림 고유 색(나무, 눈, 하늘 #0C1230)은 `lib/scene/palette.ts`에 둔다.
- 화면 코드는 `font-size`를 따로 적지 않고 역할 토큰(`font: var(--t-body)`)을 쓴다(flow-01-entry.md "토큰과 부품").

### 1-2. 글꼴 로딩

| 글꼴 | 쓰는 곳(system.md 1-1) | 굵기 | 추천 |
|---|---|---|---|
| Gothic A1 | 모든 글 | 400, 700 | 한글 전체가 필요하다(사용자가 쓴 글). `unicode-range`로 나눈 woff2 조각 |
| Gothic A1 800(`"Title Fill"`) | 간판체에 없는 글자 | 800 한 벌 | `@font-face { font-family: "Title Fill"; src: url(...) }`. 시안의 `local()`을 `url()`로 바꾼다(system.md 1-6) |
| Black Han Sans(간판체) | 화면 제목, 장면 제목(시즌 이름 포함) | 하나 | 시즌 이름은 시즌 주인이 짓는다. 그래서 글자를 고정할 수 없다. `unicode-range` 조각 |
| Galmuri14 | 짧은 도장 글자(우리가 정한 글, 12자 이하) | 400 | 쓰는 글자가 정해져 있다. 그 글자와 숫자만 담은 작은 하위 집합 |

| 선택지 | 장점 | 단점 |
|---|---|---|
| F1 직접 올리기(`web/static/fonts/`, 같은 출처) | CSP `font-src 'self'`. 제3자 요청 없음. 앱은 오프라인에서도 글꼴이 있다 | 하위 집합 만드는 빌드 단계가 하나 는다 |
| F2 Google Fonts CSS | 조각 나누기가 이미 되어 있다 | 제3자 요청(접속 IP가 나간다). CSP에 외부 출처를 연다. 앱이 오프라인이면 글꼴이 없다. Galmuri는 Google Fonts에 없다(가정) |

- 결정(#84): F1. 모든 글꼴 파일을 웹과 같은 출처에서 준다. 외부 글꼴 CDN을 쓰지 않는다.
- 적용(#84, `web/src/lib/ui/fonts.css`):
  1. Gothic A1 400·700, Black Han Sans: npm `@fontsource/gothic-a1`·`@fontsource/black-han-sans`(5.3.0)의 CSS를 import한다. 이 패키지는 `unicode-range`로 나눈 woff2 조각과 `font-display: swap`을 이미 갖고 있다. Vite가 조각을 `_app/immutable/assets/`로 묶는다. 그래서 `pyftsubset` 단계가 없다.
  2. `"Title Fill"`: `web/scripts/gen-title-fill.mjs`가 Gothic A1 800 조각 CSS의 글꼴 이름을 바꾸고 굵기 서술자를 뺀 `fonts/title-fill.css`를 만든다. 테스트(`web/tests/rules/fonts.test.ts`)가 파일이 최신인지 본다.
  3. Galmuri14: `web/scripts/subset-galmuri.sh`가 `pyftsubset`으로 ASCII + `scripts/galmuri-chars.txt`의 글자만 남긴 `static/fonts/galmuri14-stamp.woff`(약 9KB)를 만든다. 결과 파일을 커밋한다. 픽셀 글꼴 문구의 글자가 빠지면 `web/tests/rules/pixel-font-chars.test.ts`가 실패한다(#312). 새 픽셀 글꼴 자리를 CSS에 더하면 그 테스트 목록에도 더한다. 도장 글자를 더하는 화면 작업은 글자 목록을 고치고 스크립트를 다시 돌린다. woff2가 아니라 woff다. 이유: 이 환경에 brotli가 없다.
- 확인한 사실(#84): 세 글꼴 모두 SIL OFL 1.1이다(각 패키지 `LICENSE`, `package.json` `license`). Reserved Font Name은 없다. Galmuri 하위 집합 옆에 라이선스(`static/fonts/Galmuri-OFL.txt`)를 둔다.
- `font-display`: 본문은 `swap`. 간판체도 `swap`. 글꼴이 늦게 와도 글이 먼저 보인다.
- 장면을 이미지로 구울 때(`web-client-scene.md` 1-3 `bake.ts`)는 `document.fonts.load()`가 끝난 뒤 그린다. 이유: 캔버스는 글꼴이 오기 전 대체 글꼴로 굳어 버린다.

### 1-3. 색 테마 전환

- 결정: 색 테마는 시즌 주인이 시즌마다 고른다. 첫 시즌은 남색 고정이다(12-04 Q0-2). 기본은 남색이다(11-18).
- 단위: 시즌 화면(마당, 글쓰기 헤더, 공개일 연출, 지난 시즌)의 맨 바깥 요소에 `theme-night` 또는 `theme-fir` 클래스를 단다. `routes/i/[code]/+layout.svelte`가 정한다.
- 시즌 밖 화면(첫 주소, 아지트, 하늘, 더보기, 아래 탭): 남색. 적용(#84): `web/src/app.html`의 `<html class="theme-night surface-theme">`이 기본이다. 결정(12-03): 아래 탭 바는 어디서나 색 테마의 색이다.
- 사실: 계약에 색 테마 칸이 없다. `Season.theme`는 용어집에서 "주제 글"이다(flows 부딪침 C-10). 그래서 웹은 `Season.theme`를 색 테마로 읽지 않는다. 색 테마 칸이 계약에 생길 때까지 모든 시즌은 남색이다.
- 강조색은 색 테마를 따른다(12-04): 남색 = 주황, 초록 = 노랑. `--cta`가 색 테마 클래스에서 바뀌므로 부품 코드는 분기하지 않는다.

## 2. 키보드와 뷰포트

### 2-1. 브라우저·앱 차이 (확인한 사실과 가정)

| 환경 | 키보드가 올라오면 | 출처 |
|---|---|---|
| iOS Safari | 보이는 영역(visual viewport)만 줄어든다. 레이아웃은 그대로라 `position: fixed` 아래 버튼이 키보드에 가린다. `interactive-widget`를 지원하지 않는다 | Chrome 블로그 viewport-resize-behavior, caniuse `interactive-widget=resizes-content`(Safari iOS 미지원, 2026-12 확인) |
| Android Chrome(108부터) | 기본은 보이는 영역만 줄어든다. viewport `interactive-widget=resizes-content`를 주면 레이아웃도 줄어든다 | 같은 Chrome 블로그. caniuse: Chrome Android 지원 |
| Capacitor iOS 웹뷰 | Keyboard 플러그인 `resize` 기본값 `native`: 웹뷰 전체가 줄어든다(iOS 전용 설정) | https://capacitorjs.com/docs/apis/keyboard |
| Capacitor Android 웹뷰 | 가정: 웹뷰가 줄어든다. 화면 전체(edge-to-edge) 모드에서 안 줄어드는 버그가 있어 `resizeOnFullScreen`이 있다. Capacitor 8은 edge-to-edge를 기본으로 다룬다 | 같은 Keyboard 문서, Capacitor 8 발표 |

### 2-2. 한 가지 계산으로 모두 받기 (추천)

1. `app.html` viewport: `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`(system.md 8-4).
2. 화면 높이는 `100dvh`를 쓴다.
3. `lib/ui/viewport.ts`의 액션이 `visualViewport`의 `resize`·`scroll`을 듣는다.
4. 키보드 높이 `--kb` = max(0, `window.innerHeight` − (`visualViewport.height` + `visualViewport.offsetTop`))를 `<html>`에 적는다.
4-1. 키보드가 있을 때 `visualViewport.offsetTop`(iOS가 보이는 영역을 아래로 민 만큼)을 `--vv-top`으로 `<html>`에 적는다(없으면 0px, #640). 시트 위끝이 밀린 화면 밖으로 나가지 않게 쓴다.
4-2. 프로그램 포커스(시트를 열 때 닫기 버튼, 로그인 시트의 번호·인증번호 칸)는 `focus({ preventScroll: true })`다. 올라오는 중인 시트에 일반 `focus()`를 하면 iOS가 칸을 화면 밖 아래로 보고 화면을 밀어, 키보드를 연 뒤 시트 아래 빈 곳이 보였다(#640).
5. 레이아웃이 함께 줄어드는 환경(Android Chrome, Capacitor)에서는 `--kb`가 0이 된다. iOS Safari에서만 키보드 높이가 된다. 그래서 코드 길이 하나다.
- 가정: iOS Safari에서 입력칸에 포커스하면 페이지가 스크롤되어 `offsetTop`이 생긴다. 4단계 식이 그것을 뺀다. 실제 기기로 확인한다(아이폰 1대 이상).
- 키보드 높이를 숫자로 고정하지 않는다. 시안의 336px는 그림 값이다(flow-01-entry.md "키보드가 열렸을 때").
- 적용(#87): `web/src/lib/ui/viewport.ts`의 `watchKeyboard()`(액션이 아니라 함수다. 멈추는 함수를 돌려준다). 시작할 때 한 번 적고 `visualViewport`의 `resize`·`scroll`, `window`의 `resize`에 다시 적는다. `<html>`에 `--kb: NNpx`를 적고, 키보드가 있을 때(`--kb` > 0)만 `data-kb` 속성을 단다. CSS는 `var(--kb, 0px)`로 읽는다. 앱 시작 때 한 번 부르는 자리는 첫 화면 이슈에서 정한다.
- 적용(#89): `routes/+layout.svelte`의 `$effect`가 `watchKeyboard()`를 한 번 부른다.

### 2-3. 부품과 액션 (추천 이름)

| 부품·액션 | 하는 일 | 근거 |
|---|---|---|
| `BottomAction`(주 버튼 줄) | 아래 고정. `bottom: calc(var(--kb) + 12px)`, 키보드가 없으면 `env(safe-area-inset-bottom)`을 더한다 | system.md 8-4 "아래 고정 강조 버튼이 키보드 위 12px" |
| `FormScroll`(폼 스크롤 영역) | 제목부터 칸·오류·제안까지 한 스크롤 영역. 키보드가 열리면 라벨부터 제안 끝까지 들어가면 라벨 위 8px을 맨 위로, 안 들어가면 칸 위 8px을 맨 위로. 닫혀 있으면 오류·제안 끝이 보이게만 | flow-01-entry.md "스크롤 규칙"(`fitNick`) |
| `Sheet` | 최대 높이 = 보이는 높이 − 56px. 안의 입력은 키보드 위로 | system.md 6절, 8-4 |
| `TabBar` | `--kb` > 0이면 숨긴다 | system.md 8-4 |
| `use:autofocus` | 종이 글쓰기, 번호 칸, 인증번호 칸에만. 닉네임 칸에는 주지 않는다 | flow-01-entry.md 356행(system.md 8-4는 번호 칸을 넣지 않는다, `web-client-rules.md` 3-4) |
| `PaperWriter`(종이 글쓰기) | 헤더 오른쪽은 모양이 정한다: 새 답 "남기기", 고칠 때(바뀐 글 있음·다이어리) "저장", 내 답 읽기·바뀐 글 없는 고치기 ⋯(#691). 닫힌 시즌은 입력칸이 읽기 전용이고 고쳐지지 않는다(#426). 아래 줄("…로 남겨요")은 키보드 바로 위. 열면 포커스는 글쓰기 안(열린 시즌은 입력칸, 닫힌 시즌은 "닫기" 버튼)이고 뒤 화면(마당·질문 시트·다이어리·아래 탭 막대)은 inert이고, 토스트 영역(`.toast-zone`)은 inert 밖이라 알림이 읽힌다(#437, `ui/inert.ts` `inertBehind`의 `keep`). Tab·Shift+Tab은 글쓰기 안에서만 돈다(inert만으로는 Tab이 문서 밖 브라우저 UI로 나가 돌아오지 않아 키 가로채기를 남겼다, #426 #437). Esc는 머리 닫기 ×와 같다(#448): 글쓰기가 `preventDefault`·`stopPropagation`으로 받아 뒤 시트(`Sheet`의 창 수준 Esc)가 같은 Esc로 닫히지 않게 한다. 한글 조합 중(`isComposing`)이거나 위에 시트가 열려 포커스가 글쓰기 밖이면 받지 않는다(`hang.ts` `writerEscCloses`). 보내는 중 Esc는 닫기 ×와 같이 닫는다(❓Q3-448a 결정 전) | system.md 8-4 |

- 적용(#89): `PaperWriter`는 `features/answer/PaperWriter.svelte`다(화면 전체 종이, 머리의 "남기기", 아래 줄은 `--kb` 위). 저절로 포커스는 `use:autofocus` 액션 대신 그 화면이 마운트 때 `focus()`한다: 글쓰기 입력칸, 번호 칸, 인증번호 칸. 닉네임 칸은 주지 않는다. 토스트는 `lib/ui/Toast.svelte`(`role="status"` 자리는 늘 있고 글이 있을 때만 보인다, 2초). 글자 버튼이 붙는 토스트는 `lib/ui/ActionToast.svelte`(#283 되돌리기·다시 시도하기: 같은 자리·모양에 버튼 하나, 보이는 시간 `duration`, 버튼에 포커스나 포인터가 있는 동안 멈춤). `FormScroll`(닉네임 짓기 스크롤 규칙 `fitNick`)은 아직 없다: 닉네임 짓기는 로그인 시트 안 한 스크롤 영역이다(남은 것).
- 적용(#87): `BottomAction`은 `bottom: calc(max(var(--kb), env(safe-area-inset-bottom)) + 12px)`다. 키보드가 있으면 안전 영역은 키보드 뒤라 `--kb`가 더 크다. `TabBar`(props `items: { href, label }[]`, `current`, 선택 `onsame`: 지금 탭을 다시 누를 때 불린다, #543 아지트 탭은 목록 영역을 맨 위로)는 `html[data-kb]`에서 `display: none`이다. 지금 탭은 `aria-current="page"`와 밑줄(색만으로 알리지 않음). `href`는 앱 경로이고 `TabBar`가 SvelteKit `resolve()`로 기본 경로를 붙인다(lint `svelte/no-navigation-without-resolve`). 경로가 경로 표에 있는지는 쓰는 쪽이 맞춘다. `FormScroll`, `use:autofocus`, `PaperWriter`는 그 화면 이슈에서 만든다.
- 입력칸 글자는 16px 이상이다(system.md 1-5 규칙 7). 이유: 아이폰은 16px 미만 칸에 포커스하면 화면을 확대한다.
- 입력 속성(`type`, `inputmode`, `enterkeyhint`, `autocomplete`)은 system.md 8-2와 flow-01-entry.md "입력 칸 규칙"을 따른다. 둘이 다른 곳(번호 `autocomplete`, 저절로 포커스 범위)은 나중 문서인 flow-01을 따른다. 차이 목록은 `web-client-rules.md` 3-4. 번호·초대 코드·인증번호 마스크(커서, 붙여넣기, 한글 IME, 보낼 값)는 `web-client-parts.md` 3절.

### 2-4. 시트와 뒤로 가기

- 두 높이, 손잡이 끌기·누르기, 뒤로 가기로 닫기, 키보드와 높이, 움직임 줄이기는 `web-client-parts.md` 1절.

## 3. 문구 (system.md 9절 확정 정책을 코드로)

### 3-1. 자리와 개수

- 입력 부품 `Field`는 `label`과 `error` 두 글 자리만 받는다. `placeholder` 속성을 받지 않는다(9-3 자리표시자 없음).
- 예외(#481, flows 0-13 표 "한마디 입력 줄"): 넘겨보기 아래 한마디 입력칸(`features/answer/CommentBar.svelte`)만 자리표시 "{닉네임}님에게 한마디"를 둔다. 이 한 곳에만 lint 주석(`eslint-disable no-restricted-syntax`)으로 연다.
- 칸 아래는 오류 자리다. 오류가 없으면 비어 있다. 오류 글은 `aria-describedby`로 칸에 잇고 칸에 `aria-invalid="true"`를 단다(system.md 8-1).
- 화면 머리 부품 `ScreenHead`는 `title`과 `line`(0개 또는 1개)만 받는다(9-1 "제목, 한 줄, 오류").
- 적용(#87): `web/src/lib/ui/Field.svelte`(props `label`, `error`, `value`, 나머지 input 속성. `placeholder`는 props 타입에 없고 실행 중에도 버린다). id는 `$props.id()`로 만들어 한 화면의 칸끼리 겹치지 않는다. 오류 자리는 `ui/InlineNote.svelte`(`<p role="alert">`, 기다림은 `kind="wait"`의 `role="status"`)이며 늘 있고 오류가 없으면 비어 있다. 모양(#243, 대표 2026-12-10): 상자 없이 글 `--t-error` + 왼쪽 7x7 칸(칸 2px) 경고 아이콘, 기다림은 400 `--tx` + 모래시계. 글색은 `--tx-err`(종이 위 `--err`, 테마 바탕 위 `--err-on-bg` #FFB4AB). `--err-on-bg`는 `web/src/lib/ui/tokens.css`와 `design/current/a4-base.css`에 같은 값으로 있다(`tokens-match` 검사). 면별 `--tx-err` 연결만 `global.css`에 둔다. 로그인 시트의 `.errtag` 상자와 `BoxedInput`의 오류·기다림도 같은 부품을 쓴다. 계정 삭제 확인 `503`(`KakaoDeleteConfirm`)은 그대로다. 오류가 있을 때만 `aria-invalid="true"`와 `aria-describedby`를 단다. 바탕은 종이(`.surface-paper`) 위를 기준으로 대비를 맞춘다(PM 결정: test-designer 해석 채택). `web/src/lib/ui/ScreenHead.svelte`(props `title`, `line?`. 제목은 `<h1>` `--t-screen`, 한 줄은 `--t-body` `--tx-sub`).
- 예외(결정 12-05, mobile-a4.md 221행): 종이 글쓰기의 흐린 안내 "떠오르는 대로 한 줄이면 충분해요"는 둔다. system.md 9-6과 flow-01-entry.md "PM 확인 4"는 아직 미정으로 적혀 있다(문서 차이, `web-client-rules.md` 3-4). `PaperWriter`만 이 글을 그린다. 입력칸 `placeholder`가 아니라 빈 종이 위 글로 그린다(대비 4.5:1을 지킬 수 있게).

### 3-2. 오류 코드 → 문구

- 결정(frontend.md 2절): 문구는 `features/<기능>/messages.ts`에 모은다. 문구 자체는 content-writer가 쓴다.
- 기능과 상관없는 문구(연결 끊김, `unavailable`, 모르는 오류)는 `lib/ui/messages.ts`에 둔다(추천).
- 적용(#87): `web/src/lib/ui/messages.ts`에 자리(키)와 임시 문구만 둔다: `commonMessages`(`offlineTitle`, `offlineLine`, `retry`, `unavailable`, `unknown`), `waitMessages`(`short`, `hour`, `day`, `locked`). 임시 문구는 flow-01-entry.md 339·342행을 그대로 옮겼다. `unavailable`·`unknown`은 문서에 문구가 없어 "임시"로 표시했다. 문구 확정은 content-writer 몫이다.
- 같은 오류 코드도 엔드포인트마다 뜻이 다르다(예: `invalid_code`는 로그인 확인과 계정 삭제 확인). 그래서 표의 키는 "엔드포인트 + 코드"다.
- 타입: 생성된 OpenAPI 타입에는 오류 코드 목록이 없다(가정: 서버가 오류 본문 스키마를 문자열로만 낸다). 그래서 `lib/api/errors.ts`에 계약 문서의 오류 코드를 엔드포인트별 문자열 유니언으로 적는다. 각 `messages.ts`는 `satisfies Record<그 엔드포인트의 코드, string>`으로 빠진 코드가 없게 한다.
- 모르는 코드가 오면 `lib/ui/messages.ts`의 일반 문구를 보인다. 응답 본문을 화면에 그대로 보이지 않는다.
- 적용(#89): 문구는 `features/auth/messages.ts`(로그인·닉네임), `features/season/messages.ts`(링크 오류·첫 주소), `features/yard/messages.ts`(마당, #168에서 옮김), `features/answer/messages.ts`(질문 시트·글쓰기·토스트)에 임시 문구로 모았다(flow-01-entry.md "문구" 표의 자리 문구). 오류 키는 "엔드포인트 + 코드" 문자열이다. `lib/api/errors.ts`의 코드 유니언과 `satisfies` 검사는 아직 없다(남은 것). 요청 결과는 `lib/api/result.ts`의 `send()`가 `{ ok, status, error, retryAfter }`로 바꾼다(끊김은 `status: 0`, `error: 'network'`). 연결 끊김은 `commonMessages.offlineTitle`, 그 밖의 실패는 `commonMessages.unavailable`을 칸 아래에 보인다.

### 3-3. 429 `Retry-After`로 문구 고르기 (12-05 결정: 계약을 바꾸지 않고 길이로 짐작)

`features/auth/wait.ts`의 순수 함수 `waitKind(endpoint, retryAfterSeconds)`가 flow-01-entry.md "429를 화면에 나누는 규칙" 표를 그대로 옮긴다.

| 엔드포인트 | `Retry-After` | 결과 |
|---|---|---|
| `POST /auth/otp/request`, `POST /me/delete/otp` | 1–60 | `short`: 버튼을 끄고 그 초부터 센다 |
| 같음 | 61–3600 | `hour` |
| 같음 | 3601 이상 | `day` |
| `POST /auth/otp/verify`, `POST /me/delete` | 아무 값 | `locked` |

- 웹은 `Retry-After`를 읽으려면 서버 CORS가 그 헤더를 노출해야 한다(`web-client-auth.md` 5-1).
- 헤더를 못 읽으면(없음, 숫자 아님): 추천은 `short` 60초다. 이유: 다시 받기 간격과 같아 가장 흔한 경우다. 틀리면 다음 요청이 다시 429를 받아 바로잡힌다.
- 기다림은 빨간 오류가 아니라 기다림 꼬리표(`role="status"`, 먹 글)다. 남은 초를 스크린리더 실시간 알림으로 읽지 않는다(flow-01-entry.md).
- 시각("오후 5시 41분부터")은 쓰지 않는다(12-05).
- 적용(#87): `web/src/lib/features/auth/wait.ts`. `endpoint`는 `'POST /auth/otp/request'` 같은 "메서드 경로" 문자열(타입 `WaitEndpoint`)이다. 헤더가 없거나 숫자가 아니면(`null`, `NaN`) 받기 요청은 `short`, 확인 요청은 `locked`다. 고르기는 이 함수, 문구는 `lib/ui/messages.ts`의 `waitMessages`다.

## 4. 장면 엔진

- 장면 엔진(`lib/scene/`), 정수 배율 그리기, 사람 아이콘은 [`web-client-scene.md`](web-client-scene.md)로 옮겼다(2026-12-05).

## 5. 접근성

- 기준: 터치 48×48px 이상, 글자 13px 이상(13px은 메타·탭 라벨만), 대비 WCAG AA(바탕색 위 글씨 포함). 출처와 frontend.md 44px와의 차이는 `web-client-rules.md` 3-2.
- 캔버스는 `aria-hidden="true"`. 장면의 뜻은 DOM 버튼 이름(`aria-label="트리: 질문 보기"`, `"기다리는 사람"`)과 장면 옆 글로 전한다(proto-yard.md, flow-01-entry.md).
- 색만으로 뜻을 전하지 않는다(frontend.md 3절). 나만 보는 답 구분도 글자로 한다(12-05).
- 오류는 `role="alert"`, 토스트·기다림 꼬리표는 `role="status"`(system.md 10절, flow-01-entry.md).
- 글자 간격: 사용자가 줄 간격 1.5·자간 0.12em으로 바꿔도 잘리지 않게 고정 폭 상자에 여러 줄 글을 넣지 않는다(system.md 1-5 규칙 4, WCAG 1.4.12).
- 움직임 줄이기: 전역 CSS(`a4-base.css` 마지막 줄과 같은 규칙) + 장면 엔진의 `matchMedia` 검사 둘 다 둔다. CSS 규칙은 canvas 그리기를 멈추지 못하기 때문이다.
  - 예외(#714): 늦게 나타나기 `.wait-late`(전역, `ScreenDots`·`Loading`·아지트 불러오는 줄)의 `wait-show`는 움직임 줄이기에서도 지연 뒤 visibility를 바꾸므로 `!important`로 켠다(움직임이 아니라 나타나는 때만 센다).
- 예외(#691): 불러오기 점 `PixelDots`는 움직임 줄이기에서도 점 하나씩 밝아지는 밝기(opacity) 애니메이션만 `!important`로 켠다(위치는 안 움직임, system.md 7-1).
- 검사 방법은 `web-client-rules.md` 1절.
