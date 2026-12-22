> 독자: 대표(고르기), PM, frontend-dev. 상태: 시안(대표 확인 전). 2026-12-22 designer.

# 마당 불러오는 중 점 (12-22)

## 정함 (대표 12-22)

대표 답: "기본" → 움직임 줄이기도 추천안(점은 제자리, 한 개씩 차례로 밝아짐)으로 정했다. 멈춘 점 대안은 쓰지 않는다. 튀는 값은 시안 그대로.

- 시안: [`loading.html`](loading.html). 실제로 움직인다. 위 단추로 "움직임 줄이기" 두 모양을 미리 본다.
- 대표 원문: "마당을 불러오고 있어요에서 글자 위에 로딩 애니메이션 넣어줘. ... 이 픽셀로 있고 차례로 튕기는 모양."
- 참고: 레퍼런스 1(CSS 튀는 점 `translateY` + 점마다 `animation-delay`, `steps` 계단 끊기)과 `docs/design/references.md` 12-22 절. 모양은 새로 그렸다.

## 정한 값 (토큰)

| 토큰 | 값 | 이유 |
|---|---|---|
| `--dot-size` | 8px 사각 | 픽셀 한 칸 느낌. 장식이라 13px 규칙 밖 |
| `--dot-gap` | 8px | 점 한 개 너비 |
| `--dot-color` | `var(--gold)` #F5C842 | 마당 바탕(#0C1230) 대비 11.6:1. 마당 바탕이 항상 남색 밤하늘이라 테마와 상관없이 같다 |
| `--dot-rise` | 12px(4px 세 칸) | `step-end`로 4px씩 끊어 올라가 픽셀처럼 |
| `--dot-period` | 1.4s | 튀는 0.6s + 쉬는 0.5s 이상 |
| `--dot-stagger` | .18s | 두 번째 .18s, 세 번째 .36s 늦게 |

배치: 점 줄(높이 20px) 아래 16px 띄워 글 "마당을 불러오고 있어요"(`--t-title`, `--on-bg`). 점과 글은 지금처럼 1초 지연 뒤 같이 나타난다. 합쳐 세로 가운데.

## 움직임 줄이기(`prefers-reduced-motion: reduce`)

추천: **점은 제자리, 한 개씩 차례로 밝아짐**(밝기 100% ↔ 50%, .7s마다 다음 점, 계단 전환). 위치가 안 움직이고 깜빡임은 초당 1회 미만이다. 대안: 완전히 멈춘 점 세 개(단추 "멈춘 점"). 대표가 "움직임이 전혀 없어야 한다"면 멈춘 점.

## 스크린리더

점 줄 `aria-hidden="true"`. 글은 `role="status"`(지금은 역할이 없어 읽히지 않을 수 있다). 바깥 `main`의 `aria-busy="true"`는 그대로. `label`이 없을 때의 `sr-only` 한 줄도 그대로.

## 같은 글이 다른 화면에도 있는가 (web/src 읽기 전용 조사)

| 자리 | 글 | 지금 모양 | 제안 |
|---|---|---|---|
| `ui/Loading.svelte` ← `routes/i/[code]` | "마당을 불러오고 있어요"(`season/messages.ts` `loading`) | 전체 화면, 바탕 SKY, 1초 뒤 글 | 점 부품을 여기에 넣는다. `label`이 있을 때만 |
| `routes/azit/[nickname]`, `[nickname]/[code]` | `<Loading label="">` | 빈 글(1초 뒤에도 안 뜸) | 점도 안 띄운다(글 없음 = 점 없음) |
| `routes/+page.svelte`, `azit/+page.svelte` | `<Loading>` 글 없음 | 바탕만 + sr-only | 그대로 |
| `AzitRoom`, `MyAzit`, `SeasonView`, `DiaryList`, `SeasonPage` | "불러오는 중…"(`azit`·`diary` messages) | 화면 안 한 줄, 0.4초 뒤 | 같은 점을 작은 모양(`--dot-size` 6px, 색 `currentColor`)으로 쓸 수 있다. 이번 범위는 아님, 대표가 원하면 다음 |
| `account/messages.ts` "지울 것을 확인하고 있어요" | 계정 삭제 확인 | 한 줄 | 이번 범위 아님 |

권장: 부품 `PixelDots`(장식, `aria-hidden`)를 `lib/ui/`에 두고 `Loading.svelte`가 쓴다. 글자 줄 로딩에는 나중에 같은 부품의 작은 모양.

## 원칙 점검
점수·진행 표시 없음(끝이 없는 반복이라 "몇 %"가 아니다). 공개 전 내용 없음. 대비·글자 13px 이상 통과(`check.py` 0건, 390 남색·360 초록).
