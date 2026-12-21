> 독자: 사람(대표)과 designer, frontend-dev. 상태: 초안 (대표 선택 대기). 2026-12-21 designer, 이슈 #650.

# #650 앱 아이콘 3안

비교 페이지: `index.html`(같은 폴더의 SVG를 쓴다). 다시 만들기: `python3 gen.py && python3 build_page.py`. PNG는 레포에 넣지 않는다.

참고: `docs/design/references.md` 맨 아래 "12-21 앱 아이콘(#650)". Apple HIG(단순한 모양, 글자 피하기, 모서리는 시스템이 입힘), web.dev(마스크 가능 아이콘 안전 영역), Android 적응형 아이콘(66dp 안전 영역).

## 안

| 안 | 한 줄 생각 | 바탕 | 16px |
|---|---|---|---|
| A 엽서 | 적어 남기고 정해진 날 받는 서비스를 엽서와 우표로 | night #16224A | 흰 카드 + 주황 점. 엽서는 32px부터 읽힘 |
| B 카세트 | 레트로(복고)를 가장 직접 말함, 남기고 다시 듣기 | fir #1E4D36 | 뭉침(얼굴·화면처럼 보임). 작은 크기에 맞지 않음 |
| C 도장 R | 글자 R에 어긋난 주황 그림자 | gold #F5C842 | 가장 또렷함. 이름이 바뀌면 버림 |

추천: A. 이유는 `index.html` 맨 아래. 크기: 중간.

## 고른 안을 넣을 파일 (frontend-dev, `web/static/`)

SVG 원본은 이 폴더의 `<안>-*.svg`. 고른 안의 SVG를 아래 이름으로 쓴다. PNG는 SVG를 `shape-rendering: crispEdges` 그대로 해당 크기로 내보낸다(칸이 정수 px라 번지지 않는다).

| 파일 | 크기 | 형식 | 원본 | 용도 |
|---|---|---|---|---|
| `favicon.svg` | 16 기준 벡터 | SVG | `<안>-favicon.svg` | 브라우저 탭. 모서리 한 칸 깎음 |
| `favicon-32.png` | 32 | PNG | `<안>-favicon-32.svg` | 탭 대체, `/favicon.ico` 대신 |
| `apple-touch-icon.png` | 180 | PNG, 불투명 | `<안>-180.svg` | iPhone 홈 화면. 모서리 둥글림은 iOS가 함 |
| `icon-192.png` | 192 | PNG | `<안>-192.svg` | manifest, purpose any |
| `icon-512.png` | 512 | PNG | `<안>-512.svg` | manifest, purpose any |
| `icon-maskable-512.png` | 512 | PNG, 불투명 | `<안>-maskable-512.svg` | manifest, purpose maskable. 그림이 가운데 지름 80% 원 안에 있다 |
| `icon-1024.png` | 1024 | PNG, 불투명 | `<안>-1024.svg` | 스토어(로드맵 9). 웹에는 넣지 않는다 |

- `app.html`: `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`, `<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/manifest.webmanifest">`, `<meta name="theme-color" content="#16224A">`(A 기준, 고른 바탕색으로).
- `manifest.webmanifest`: `name`, `short_name`("Retrospect(가칭)"이 아니라 확정 이름), `start_url`, `display: standalone`, `background_color`·`theme_color`는 바탕색, `icons` 3개(192 any, 512 any, 512 maskable). `any`와 `maskable`을 한 항목에 합치지 않는다(web.dev).
- 180px는 칸 11px(176px) + 가장자리 2px이다. 192·512·1024는 칸 12·32·64px다.
- 이 파일 목록 말고 `.ico`는 쓰지 않는다(가정: 현재 브라우저는 SVG와 PNG 링크로 충분. 실기기 12/24 확인에서 본다).

## 안 고르기 전 확인한 것과 한계

- 홈 화면 미리보기는 브라우저로 그린 모양이다. iOS 마스크 곡선(연속 곡률)과 Android 제조사 마스크는 근사다. 12/24 실기기에서 확인한다(#642).
- iOS 18 어두운·색조 아이콘 변형은 만들지 않았다. 웹 홈 화면 추가는 한 장만 받는다(가정).
- 안 A·B의 ink 테두리는 어두운 바탕 위에서 거의 안 보인다. A를 고르면 바탕 밝기를 한 번 더 다듬는다.
- 레트로 두 뜻(회고·복고)은 엽서·카세트·도장이 담는다. 시즌 그림(트리)은 쓰지 않았다.
