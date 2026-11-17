> 독자: 에이전트(frontend-dev)와 사람(대표). 상태: 초안 (대표 선택 대기).

# 디자인 토큰 초안 (시안 A 기준)

- 기준: `brand.md` 시안 A "소인 찍힌 엽서". 대표가 다른 시안을 고르면 값만 바꾸고 이름은 유지한다.
- frontend-dev는 토큰을 CSS 변수(`--color-paper`)로 만든다. 토큰 이름의 점(`.`)은 CSS 변수에서 하이픈(`-`)으로 바꾼다.
- 화면 명세(`screens/*.md`)와 목업(`mockups/*.html`)은 이 이름만 쓴다.
- 참고: 시즌 값 토큰을 따로 두는 구조는 `references.md` R18(틀 고정 + 값 교체)에서 가져왔다.

## 이름 자리

| 토큰 | 값 | 설명 |
|---|---|---|
| `brand.name` | `Retrospect(가칭)` | 서비스 이름. 이 토큰 하나만 바꾼다. 화면에 이름을 직접 쓰지 않는다. |
| `brand.revealName` | `도착하는 날` (임시) | 공개일 화면 이름. 용어집 ✳ 미정. |
| `brand.tagline` | (비움) | 태그라인. `naming.md` 후보에서 대표가 고른다. |

## 색 — 기본

| 토큰 | hex | 쓰는 곳 |
|---|---|---|
| `color.paper` | `#F7F0E4` | 화면 바탕 |
| `color.paperDeep` | `#EDE3D1` | 카드, 시트, 입력칸 바탕 |
| `color.ink` | `#2A2320` | 본문, 제목 |
| `color.inkSoft` | `#5C5049` | 보조 문구, 도움말, 자리표시 글씨 |
| `color.line` | `#8A7B6B` | 입력칸 테두리, 구분선 (글씨에 쓰지 않는다) |
| `color.postmark` | `#A83E2C` | 주 버튼 바탕, 소인, 포커스 링 |
| `color.onPostmark` | `#F7F0E4` | 주 버튼 글씨 |
| `color.stamp` | `#2E5B4B` | 보조 버튼 테두리·글씨, 링크 |
| `color.onStamp` | `#F7F0E4` | 우표 초록 위 글씨 |
| `color.focus` | `#A83E2C` | 포커스 링(2px, 바깥 간격 2px) |
| `color.notice` | `#2E5B4B` | 부드러운 알림(3분 지남, 저장됨). 오류에도 빨강을 쓰지 않는다. |

대비비는 `brand.md` 표에 있다. 모두 AA다.

## 색 — 공개일 장면 (선택: 섞어 쓰기)

| 토큰 | hex | 대비비 |
|---|---|---|
| `color.reveal.bg` | `#1C1916` | — |
| `color.reveal.surface` | `#2A2521` | — |
| `color.reveal.text` | `#F1E7D8` | bg 대비 14.30 |
| `color.reveal.textSoft` | `#BFB2A0` | bg 대비 8.41 |
| `color.reveal.glow` | `#E9A55B` | bg 대비 8.33. 버튼 글씨는 `color.reveal.bg` |

## 색 — 시즌 값 (오브제 틀이 쓴다)

시즌은 아래 팔레트 중 하나를 고른다. 각 팔레트는 같은 다섯 이름을 가진다. 규칙은 `object-frame.md`.

| 토큰 | 크리스마스 숲 `xmas` | 겨울밤 `winterNight` | 자두꽃 `plum` |
|---|---|---|---|
| `season.<p>.body` (실루엣) | `#24513A` | `#24304F` | `#6B3B57` |
| `season.<p>.bodyText` (실루엣 위 글씨) | `#F7F0E4` (8.01) | `#F7F0E4` (11.51) | `#F7F0E4` (7.76) |
| `season.<p>.accent` (무늬·띠) | `#9E2F2A` | `#E2B04A` | `#F2C9C4` |
| `season.<p>.shine` (장식 고리·별) | `#E8C36A` (body 대비 5.38) | `#E2B04A` (6.55) | `#F2C9C4` (5.83) |
| `season.<p>.ribbon` (제목 띠 바탕) | `#9E2F2A` (글씨 `#F7F0E4` 6.41) | `#E2B04A` (글씨 `#24304F` 6.55) | `#F2C9C4` (글씨 `#6B3B57` 5.83) |

## 간격 (4px 단위)

| 토큰 | 값 |
|---|---|
| `space.1` | 4px |
| `space.2` | 8px |
| `space.3` | 12px |
| `space.4` | 16px (화면 좌우 여백) |
| `space.5` | 24px |
| `space.6` | 32px |
| `space.7` | 48px |

## 크기

| 토큰 | 값 | 규칙 |
|---|---|---|
| `size.touch` | 44px | 누를 수 있는 모든 요소의 최소 높이·폭 |
| `size.button` | 52px | 주 버튼 높이 |
| `size.screen` | 390px | 목업 기준 폭. 최소 지원 폭은 320px |
| `size.ornament` | 40px | 답 카드(장식) 기본 크기. 누르는 영역은 `size.touch` |

## 글꼴

| 토큰 | 값 |
|---|---|
| `font.sans` | `"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif` |
| `font.serif` | `"Gowun Batang", "Noto Serif KR", "Nanum Myeongjo", serif` |
| `font.numeric` | `font.sans` + `font-variant-numeric: tabular-nums` |

| 토큰 | 크기 / 줄 높이 / 굵기 | 쓰는 곳 |
|---|---|---|
| `text.display` | 28px / 1.3 / 700, `font.serif` | 시즌 제목, 공개일 장면 제목 |
| `text.question` | 22px / 1.45 / 700, `font.serif` | 질문 |
| `text.answer` | 18px / 1.7 / 400, `font.serif` | 답 본문, 쓰기 칸 |
| `text.body` | 16px / 1.6 / 400, `font.sans` | 안내 문구 |
| `text.label` | 15px / 1.4 / 600, `font.sans` | 버튼, 입력칸 이름 |
| `text.caption` | 13px / 1.5 / 400, `font.sans` | 도움말, 개수, 닉네임 |

- 본문 최소 16px. 13px은 보조 정보에만 쓴다.
- 확대(200%)에서 글씨가 잘리지 않는다. 고정 높이 상자에 글씨를 넣지 않는다.

## 반경

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `radius.s` | 4px | 입력칸, 작은 꼬리표 |
| `radius.m` | 10px | 카드, 시트 위 모서리 |
| `radius.l` | 20px | 휴대폰 시트, 큰 엽서 |
| `radius.pill` | 999px | 칩 버튼 |

## 그림자

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `shadow.paper` | `0 1px 2px rgba(42,35,32,.12), 0 4px 12px rgba(42,35,32,.08)` | 엽서·카드 |
| `shadow.lift` | `0 6px 20px rgba(42,35,32,.18)` | 시트, 뽑힌 질문 |
| `shadow.ornament` | `0 2px 3px rgba(0,0,0,.25)` | 트리 위 답 카드 |

## 움직임

| 토큰 | 값 | 규칙 |
|---|---|---|
| `motion.sway` | 4s ease-in-out 무한, ±3° | 공개 전 답 카드 흔들림 |
| `motion.draw` | 420ms cubic-bezier(.2,.8,.2,1) | 질문 뽑기(봉투에서 올라옴) |
| `motion.open` | 600ms ease-out | 공개일에 봉투 열기 |

- `prefers-reduced-motion: reduce`이면 모든 움직임을 끈다. 상태 변화는 바로 보여 준다.

## 질감 (CSS로만)

| 토큰 | 만드는 법 |
|---|---|
| `texture.paperGrain` | `radial-gradient` 점무늬 2겹, 불투명도 4% 이하 |
| `texture.perforation` | 우표 톱니: `radial-gradient` 마스크, 반지름 4px, 간격 10px |
| `texture.postmark` | 인라인 SVG: 원 2겹 + 물결선 3줄, 회전 -8°, `color.postmark` 불투명도 0.85 |
