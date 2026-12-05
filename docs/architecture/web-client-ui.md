> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 화면 쪽 (토큰, 글꼴, 테마, 키보드, 문구, 장면 엔진, 접근성)

- 이슈 #35, 2026-12-05 frontend-dev. 구조 본문은 [`web-client.md`](web-client.md), 테스트·부딪침·대표 결정은 [`web-client-rules.md`](web-client-rules.md)에 있다.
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
- 옮기는 것: `:root`의 색·모양·글꼴·크기·줄 간격·역할(`--t-*`)·높이 토큰, `.theme-fir`·`.theme-night`의 테마 토큰, 면 글자색(`--tx*`)과 `"Title Fill"` `@font-face`.
- 옮기지 않는 것: `.phone`의 폭·높이, `.status`, `.kb`, `.toolbar` 같은 시안 그림 전용 규칙.
- 면 글자색: 시안의 `.phone`(테마 바탕 위)과 `.paper`·`.card`·`.sheet`(종이 위) 규칙을 웹에서는 `.surface-theme`, `.surface-paper` 두 클래스로 옮긴다(추천 이름). 값은 system.md 1-4 그대로다.
- 맞춤 테스트(Vitest): 두 파일에서 같은 이름의 사용자 정의 속성을 읽어 값을 비교한다. 다르면 실패한다. designer가 `a4-base.css`를 고치면 frontend-dev가 같은 PR이나 다음 PR에서 `tokens.css`를 맞춘다.
- 장면 엔진은 테마 색을 그릴 때 `getComputedStyle(장면 요소).getPropertyValue('--bg')`로 읽는다. 픽셀 그림 고유 색(나무, 눈, 하늘 #0C1230)은 `lib/scene/palette.ts`에 둔다.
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

- 추천: F1. 하위 집합은 `pyftsubset`(design/tools와 같은 도구)으로 만든다.
- 가정: 세 글꼴의 라이선스가 웹 글꼴로 올리기를 허락한다(SIL OFL로 알고 있다). 첫 PR에서 각 저장소의 라이선스 파일을 확인한다.
- `font-display`: 본문은 `swap`. 간판체도 `swap`. 글꼴이 늦게 와도 글이 먼저 보인다.
- 장면을 이미지로 구울 때(4-3 `bake.ts`)는 `document.fonts.load()`가 끝난 뒤 그린다. 이유: 캔버스는 글꼴이 오기 전 대체 글꼴로 굳어 버린다.

### 1-3. 테마 전환

- 결정: 색 테마는 시즌 주인이 시즌마다 고른다. 첫 시즌은 남색 고정이다(12-04 Q0-2). 기본은 남색이다(11-18).
- 단위: 시즌 화면(마당, 글쓰기 헤더, 공개일 연출, 지난 시즌)의 맨 바깥 요소에 `theme-night` 또는 `theme-fir` 클래스를 단다. `routes/i/[code]/+layout.svelte`가 정한다.
- 시즌 밖 화면(첫 주소, 아지트, 하늘, 더보기, 아래 탭): 남색. 결정(12-03): 아래 탭 바는 어디서나 테마색이다.
- 사실: 계약에 색 테마 칸이 없다. `Season.theme`는 용어집에서 "주제 글"이다(flows 부딪침 C-10). 그래서 웹은 `Season.theme`를 색 테마로 읽지 않는다. 색 테마 칸이 계약에 생길 때까지 모든 시즌은 남색이다.
- 강조색은 테마를 따른다(12-04): 남색 = 주황, 초록 = 노랑. `--cta`가 테마 클래스에서 바뀌므로 부품 코드는 분기하지 않는다.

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
5. 레이아웃이 함께 줄어드는 환경(Android Chrome, Capacitor)에서는 `--kb`가 0이 된다. iOS Safari에서만 키보드 높이가 된다. 그래서 코드 길이 하나다.
- 가정: iOS Safari에서 입력칸에 포커스하면 페이지가 스크롤되어 `offsetTop`이 생긴다. 4단계 식이 그것을 뺀다. 실제 기기로 확인한다(아이폰 1대 이상).
- 키보드 높이를 숫자로 고정하지 않는다. 시안의 336px는 그림 값이다(flow-01-entry.md "키보드가 열렸을 때").

### 2-3. 부품과 액션 (추천 이름)

| 부품·액션 | 하는 일 | 근거 |
|---|---|---|
| `BottomAction`(주 버튼 줄) | 아래 고정. `bottom: calc(var(--kb) + 12px)`, 키보드가 없으면 `env(safe-area-inset-bottom)`을 더한다 | system.md 8-4 "아래 고정 강조 버튼이 키보드 위 12px" |
| `FormScroll`(폼 스크롤 영역) | 제목부터 칸·오류·제안까지 한 스크롤 영역. 키보드가 열리면 라벨부터 제안 끝까지 들어가면 라벨 위 8px을 맨 위로, 안 들어가면 칸 위 8px을 맨 위로. 닫혀 있으면 오류·제안 끝이 보이게만 | flow-01-entry.md "스크롤 규칙"(`fitNick`) |
| `Sheet` | 최대 높이 = 보이는 높이 − 56px. 안의 입력은 키보드 위로 | system.md 6절, 8-4 |
| `TabBar` | `--kb` > 0이면 숨긴다 | system.md 8-4 |
| `use:autofocus` | 종이 글쓰기, 번호 칸, 인증번호 칸에만. 닉네임 칸에는 주지 않는다 | flow-01-entry.md "저절로 포커스" |
| `PaperWriter`(종이 글쓰기) | "걸기"는 헤더 오른쪽이라 늘 보인다. 아래 줄("…로 걸어요")은 키보드 바로 위 | system.md 8-4 |

- 입력칸 글자는 16px 이상이다(system.md 1-5 규칙 7). 이유: 아이폰은 16px 미만 칸에 포커스하면 화면을 확대한다.
- 입력 속성(`type`, `inputmode`, `enterkeyhint`, `autocomplete`)은 system.md 8-2와 flow-01-entry.md "입력 칸 규칙"을 그대로 따른다. 번호·초대 코드의 `-` 넣기와 커서 규칙은 `features/auth`·`features/season`의 순수 함수로 두고 Vitest로 검사한다.

### 2-4. 시트와 뒤로 가기

- `Sheet`는 `role="dialog"`, `aria-modal="true"`, 제목으로 이름을 단다. 열리면 뒤 화면에 `inert`, 포커스는 제목, 닫히면 연 버튼으로 돌아간다(system.md 6절).
- 닫는 법: 닫기 버튼, 가림막, Esc, 손잡이 끌기, 뒤로 가기. 뒤로 가기는 shallow routing 기록으로 닫는다(`web-client.md` 1-2).
- 결정(12-04): 마당 질문 시트는 끌어올리면 전체 화면이 되고, 손잡이를 눌러도 바뀐다. 손잡이는 48px 버튼이다.

## 3. 문구 (system.md 9절 확정 정책을 코드로)

### 3-1. 자리와 개수

- 입력 부품 `Field`는 `label`과 `error` 두 글 자리만 받는다. `placeholder` 속성을 받지 않는다(9-3 자리표시자 없음).
- 칸 아래는 오류 자리다. 오류가 없으면 비어 있다. 오류 글은 `aria-describedby`로 칸에 잇고 칸에 `aria-invalid="true"`를 단다(system.md 8-1).
- 화면 머리 부품 `ScreenHead`는 `title`과 `line`(0개 또는 1개)만 받는다(9-1 "제목, 한 줄, 오류").
- 예외(결정 12-05, mobile-a4.md 221행): 종이 글쓰기의 흐린 안내 "떠오르는 대로 한 줄이면 충분해요"는 둔다. system.md 9-6과 flow-01-entry.md "PM 확인 4"는 아직 미정으로 적혀 있다(문서 차이, `web-client-rules.md` 3-4). `PaperWriter`만 이 글을 그린다. 입력칸 `placeholder`가 아니라 빈 종이 위 글로 그린다(대비 4.5:1을 지킬 수 있게).

### 3-2. 오류 코드 → 문구

- 결정(frontend.md 2절): 문구는 `features/<기능>/messages.ts`에 모은다. 문구 자체는 content-writer가 쓴다.
- 기능과 상관없는 문구(연결 끊김, `unavailable`, 모르는 오류)는 `lib/ui/messages.ts`에 둔다(추천).
- 같은 오류 코드도 엔드포인트마다 뜻이 다르다(예: `invalid_code`는 로그인 확인과 계정 삭제 확인). 그래서 표의 키는 "엔드포인트 + 코드"다.
- 타입: 생성된 OpenAPI 타입에는 오류 코드 목록이 없다(가정: 서버가 오류 본문 스키마를 문자열로만 낸다). 그래서 `lib/api/errors.ts`에 계약 문서의 오류 코드를 엔드포인트별 문자열 유니언으로 적는다. 각 `messages.ts`는 `satisfies Record<그 엔드포인트의 코드, string>`으로 빠진 코드가 없게 한다.
- 모르는 코드가 오면 `lib/ui/messages.ts`의 일반 문구를 보인다. 응답 본문을 화면에 그대로 보이지 않는다.

### 3-3. 429 `Retry-After`로 문구 고르기 (12-05 결정: 계약을 바꾸지 않고 길이로 짐작)

`features/auth/wait.ts`의 순수 함수 `waitKind(endpoint, retryAfterSeconds)`가 flow-01-entry.md "429를 화면에 나누는 규칙" 표를 그대로 옮긴다.

| 엔드포인트 | `Retry-After` | 결과 |
|---|---|---|
| `POST /auth/otp/request`, `POST /me/delete/otp` | 1–60 | `short`: 버튼을 끄고 그 초부터 센다 |
| 같음 | 61–3600 | `hour` |
| 같음 | 3601 이상 | `day` |
| `POST /auth/otp/verify`, `POST /me/delete` | 아무 값 | `locked` |

- 웹은 `Retry-After`를 읽으려면 서버 CORS가 그 헤더를 노출해야 한다(`web-client.md` 4-5).
- 헤더를 못 읽으면(없음, 숫자 아님): 추천은 `short` 60초다. 이유: 다시 받기 간격과 같아 가장 흔한 경우다. 틀리면 다음 요청이 다시 429를 받아 바로잡힌다.
- 기다림은 빨간 오류가 아니라 기다림 꼬리표(`role="status"`, 먹 글)다. 남은 초를 스크린리더 실시간 알림으로 읽지 않는다(flow-01-entry.md).
- 시각("오후 5시 41분부터")은 쓰지 않는다(12-05).

## 4. 장면 엔진 (`lib/scene/`)

### 4-1. 장면이 쓰이는 곳

| 장면 | 출처 | 출시 |
|---|---|---|
| 마당 공개 전(트리, 눈길 위 사람, 뒷모습) | proto-yard.md, flow-01-entry.md, 12-05 | [12/25] |
| 공개일 연출(불 켜기, 사람이 트리로 걸어가 얼굴 장식이 됨) | mobile-a4.md 11-18 | [12/25] |
| 마당 공개 후(얼굴 장식 트리) | proto-yard.md | [12/25] |
| 닉네임 짓기 장면(트리 앞 눈길의 내 사람 아이콘) | flow-01-entry.md "디자이너가 판단한 것" | [12/25] |
| 지난 시즌(공개 후 마당과 같은 장면), 단체 사진(눈길 위 사람 그림 + 캡션) | 12-03 C, 12-03·12-04 | [1/8 전] |
| 공유 이미지(내 답 한 장) | flows 0-9 | [12/25 넘김 2] |
| 아지트 방(기념품 놓기) | a4-home.md | [12/25 넘김 4] |

- 사람 아이콘(부위 조합, 12-05 Q1-8)은 모든 장면과 목록(함께한 사람, 넘겨보기)이 같이 쓴다. 그래서 장면 엔진 안의 `sprites/person`에 둔다.
- 하늘은 부드러운 그림이다(system.md 7절 "쓰지 않는다"). 장면 엔진 밖, `features`의 SVG 부품으로 둔다(예정).

### 4-2. 렌더 방식

| 선택지 | 장점 | 단점 |
|---|---|---|
| R1 DOM(칸마다 요소) | 접근성·이벤트가 쉽다 | 130×96칸 그림이면 요소가 수천 개. 느리다 |
| R2 SVG(칸마다 사각형) | 선명하다. 요소마다 이름을 달 수 있다 | 사각형 수백~수천 개. a4-home.md가 "SVG 사각형 수백 개" 성능을 걱정했다. 이미지로 구우려면 직렬화 + 글꼴 넣기가 필요하다 |
| R3 canvas 2D + 누르는 곳은 DOM 버튼을 위에 덮기 | 시안(proto-yard, flow-01)이 이미 이 방식이다(캔버스 130×96칸, 정수 배율, 트리·사람은 투명 버튼). 정수 배율로 선명하다. `toBlob()`으로 단체 사진·공유 이미지를 바로 굽는다 | 그림 속 것에 접근성 이름을 줄 수 없다. 그래서 누르는 것은 모두 DOM 버튼으로 덮는다 |
| R4 WebGL·게임 엔진(PixiJS 등) | 움직임이 많을 때 빠르다 | 의존성이 크다. 지금 장면 움직임(불 켜기, 걸어가기, 반짝)에는 넘친다 |

- 추천: R3. 다시 볼 조건: 실제 기기(중간급 Android)에서 공개일 연출이 초당 30프레임 아래로 떨어지면 R4를 본다.

### 4-3. 엔진 안의 나눔 (추천)

```
lib/scene/
  palette.ts      # 픽셀 그림 고유 색
  sprites/        # 칸 그림 데이터: 트리, 별, 눈, 사람 아이콘 부위, 뒷모습(FIG_BACK), 얼굴 장식, 장식
  layout/         # 순수 함수: 배율 S 고르기, 장면 구도(sceneGeom), 사람 자리 10칸, 장식 자리, 말풍선 자리(placeBubble)
  draw/           # canvas 2D에 그리기. imageSmoothingEnabled = false, devicePixelRatio 반영
  motion/         # 연출 시간표(불 켜기, 걸어가기, 반짝). 움직임 줄이기면 마지막 장면만
  Scene.svelte    # canvas 하나 + 누르는 곳(DOM 버튼) + 말풍선·칩 자리
  bake.ts         # 단체 사진·공유 이미지를 Blob으로 굽기
```

- `layout/`은 DOM 없이 돈다. 그래서 자리 규칙(proto-yard.md "배율 S", 10자리 고정, 5배 이하 장식 간격 48px 벌리기)을 Vitest로 숫자 검사한다.
- 입력 타입 `SceneInput`에는 사람마다 `{ seat, icon?, nickname?, isMe, state }`와 테마, 단계만 있다. 답 본문 칸이 없다. 그래서 장면 엔진은 본문을 받을 수 없다(`web-client.md` 2-2).
- 로그인 전·걸기 전에는 `nickname`·`icon`이 없고 뒷모습을 그린다(12-05 Q0-7, 뒷모습 A안). 이 값은 서버 응답이 정한다. 엔진이 가리는 것이 아니다.
- 장면 위 글자(시즌 이름, 공개일 칩, 말풍선)는 DOM으로 그린다. 이유: 글꼴·대비 검사·스크린리더가 DOM에서만 된다. `bake.ts`로 구울 때만 캔버스에 글자를 쓴다.
- 누르는 곳: `layout/`이 돌려준 영역마다 DOM 버튼을 둔다. 48×48px 이상이다. 버튼끼리 겹치면 proto-yard.md "트리 버튼" 규칙으로 깎는다.

### 4-4. 움직임과 진동

- 결정(11-18): 공개일 연출은 탭이 권유이고 5초 무반응이면 저절로 진행한다. 건너뛰기는 늘 있다.
- `prefers-reduced-motion: reduce`이면 연출은 마지막 장면을 바로 그린다. 반짝임은 그리지 않는다(proto-yard.md). 진동도 하지 않는다(11-18).
- 진동은 `platform.haptics.tick()`으로만 부른다. 불빛이 장식에 달릴 때마다 한 번(11-18 "두두두둥"). 웹 iOS에서는 아무 일도 없다.

## 5. 접근성

- 기준: 터치 48×48px 이상, 글자 13px 이상(13px은 메타·탭 라벨만), 대비 WCAG AA(바탕색 위 글씨 포함). 출처와 frontend.md 44px와의 차이는 `web-client-rules.md` 3-2.
- 캔버스는 `aria-hidden="true"`. 장면의 뜻은 DOM 버튼 이름(`aria-label="트리: 질문 보기"`, `"기다리는 사람"`)과 장면 옆 글로 전한다(proto-yard.md, flow-01-entry.md).
- 색만으로 뜻을 전하지 않는다(frontend.md 3절). 나만 보는 답 구분도 글자로 한다(12-05).
- 오류는 `role="alert"`, 토스트·기다림 꼬리표는 `role="status"`(system.md 10절, flow-01-entry.md).
- 글자 간격: 사용자가 줄 간격 1.5·자간 0.12em으로 바꿔도 잘리지 않게 고정 폭 상자에 여러 줄 글을 넣지 않는다(system.md 1-5 규칙 4, WCAG 1.4.12).
- 움직임 줄이기: 전역 CSS(`a4-base.css` 마지막 줄과 같은 규칙) + 장면 엔진의 `matchMedia` 검사 둘 다 둔다. CSS 규칙은 canvas 그리기를 멈추지 못하기 때문이다.
- 검사 방법은 `web-client-rules.md` 1절.
