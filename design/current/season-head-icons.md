> 독자: 대표(고르기), PM, frontend-dev(구현), qa-reviewer. 상태: 시안 (대표 고르기 대기, 추천 A). 2026-12-09 designer, 이슈 #198. 2026-12-09 designer: QA 1차 뒤 머지 전 PR #187(#184)·#189(#30)와 대조(12절), 01 화면 시안 머리 그림자를 번짐으로.

# 시즌 머리 아이콘 한 벌

기본 마당 머리(`Yard.svelte`)와 시즌 주인 머리(`OwnerHead.svelte`)가 같은 자리에 다른 아이콘을 쓴다. 한 벌로 정한다. 견본: [`season-head-icons.html`](season-head-icons.html). 위쪽 단추로 fir·night를 바꿔 본다.

- 참고(`docs/design/references.md` "시즌 머리 아이콘" 절):
  - pixelarticons — 격자 좌표만, 정수 배수 크기만 → A의 "1칸 = 3px".
  - HackerNoon Pixel Icon Library — 24 상자 안 그림 영역과 여백을 세트 전체에 같게 → 24 상자 안 21(7칸).
  - Lucide 디자인 원칙 — 선 두께·끝·이음을 세트에 하나로 → B의 선 3·각진 끝·각진 이음.
  - Material Design 1 시스템 아이콘 — 48 누름 영역 안 24 아이콘, 정수 좌표, 각진 끝 → 두 안 모두.
- 남의 아이콘 모양은 쓰지 않았다. A의 ←·×는 흐름 시안 `ICO.back`·`ICO.close` 그대로, A의 공유는 지금 웹 `Yard.svelte`의 공유 그림(7칸)을 칸 원점만 옮긴 것이다. B는 지금 웹 선 아이콘(`OwnerHead`·`CreateSeason`)의 경로에 선 규칙만 맞췄다.

## 1. 조사: 같은 자리에 지금 무엇이 있나

| 자리 | 어디 | 모양 | 크기·격자 | 그림자 |
|---|---|---|---|---|
| 기본 마당 머리 ←·공유 | 웹 `web/src/lib/features/yard/Yard.svelte` 255–270행 | 픽셀 7칸 그림(1칸 선) | `viewBox="0 0 9 9"` 22px → 칸 2.44px | `drop-shadow(2px 2px 0 var(--ink))`(331행) |
| 시즌 주인 머리 ←·공유 | 웹 `web/src/lib/features/season/OwnerHead.svelte` 49–84행 | 선 | 24 격자, ← 선 3 · 공유 선 2.5 둥근 이음 | `drop-shadow(1px 1px 0 var(--ink))`(110행) |
| 일반 헤더 ←, 그만두기 × | 웹 `ManageSeason.svelte` 371·425행, `CreateSeason.svelte` 217·223행, `DeleteAccount.svelte` 234행 | 선 | 24 격자, 선 3, 끝 모양 없음(butt) | 없음 |
| 시트 닫기 | 웹 `web/src/lib/ui/sheet/Sheet.svelte` 214행 | 글자 "닫기" | — | — |
| 아래 탭 | 웹 `web/src/lib/ui/TabBar.svelte` | 글자만 | — | — |
| 마당 머리 ←·공유 | 시안 흐름 01·02·03·04 `.yhead`(`ico("back")`, `ico("share")`) | 픽셀 `ICO` | `ico()` 22px에 `viewBox -1 -1 (w+2) (h+2)` → ← 7칸은 칸 2.44px, 공유 9칸은 칸 2px | `drop-shadow(0 1px 0 #0C1230) drop-shadow(0 0 3px #0C1230)` |
| 일반 헤더·시트·글쓰기 머리 ←·× | 시안 흐름 01–04 `.gh`·`.fh`·`.sx`·`.sh-top`·`.edbar` | 픽셀 `ICO.back`·`ICO.close` | 22px(칸 2.44px), 로그인·닉네임 화면만 24px(칸 2.67px) | 없음 |
| 아래 탭 | 시안 흐름 02·03 `.tabs` | 픽셀 `ICO` 아지트·트리·하늘·더보기 | 24px(칸 2.18–2.4px) | 없음 |
| 넘겨보기 ←·→ | 시안 흐름 03 `.fnav .rbtn` | 픽셀 `ICO.back`·`ICO.next` | 22px | 버튼 그림자 |
| 그 밖의 a4 시안 | a4-participant `#i-close` 등 선 2.4–2.8, a4-home 스프라이트, a4-sky 글자 "‹" | 섞임 | — | — |

- 줄 번호는 `origin/main` 607aa41 기준이다. 머지 전 PR #187·#189는 이 표의 웹 파일과 시안 머리·아이콘을 바꾸지 않는다(12절). 다만 #187이 머지되면 시안 `ico()` 줄이 flow-01 486 → 490행, flow-04 636 → 638행으로 밀린다.
- 기준 문서: `docs/design/system.md` 4절 표 "닫기·뒤로 아이콘 → 픽셀 `ICO` 한 벌(7절)", 7절 "UI 아이콘(뒤로, 닫기, 탭, 구역 표시)은 픽셀", "아이콘 상자 24px 안에 7칸 × 3px = 21px를 가운데 둔다".
- 정리: 시안은 모두 픽셀이지만 칸 크기가 정수가 아니다(2.44px). 웹은 마당 기본 머리만 픽셀이고 나머지 다섯 곳은 선이다. 시즌 머리에 쓰이는 아이콘은 ←와 공유 둘뿐이다("관리"는 글자 버튼).

## 2. 화면 목록

| 번호 | 화면 | 무엇을 보나 |
|---|---|---|
| 01 | 지금 | 웹 기본 머리(픽셀 9칸 상자, 그림자 2px) / 웹 시즌 주인 머리(선, 그림자 1px) / 시안 흐름 02·04 머리(ICO, 공유 9칸, 시안과 같은 번짐 그림자). 아래 종이 면: 웹 일반 헤더(선 ←), 웹 시트 닫기(글자). 아래 탭: 시안 픽셀 탭 |
| 02 | **A 픽셀 한 벌 (추천)** | 기본 머리 · 시즌 주인(링크) · 시즌 주인(혼자, 공유 없음). 종이 면: 일반 헤더 ←, 시트 머리 ×. 탭: 시안 픽셀 탭 |
| 03 | B 선 한 벌 | 02와 같은 자리를 선으로. 탭도 선으로 새로 그림(견주기용, 구현 대상 아님) |
| 04 | 격자 견본 | A: 7×7칸 확대(칸 12px 격자) + 제 크기 21px. B: 24 격자 확대 + 제 크기 24px |
| 05 | 그림자 두 가지(❓D-198b) | 밝은 장면 위에서 그림자 가(딱딱한 2px) / 나(번짐) / 선(B)에 가 |

스크린샷: `/tmp/shots-198/season-head-icons/{fir,night}/01–05.png`(레포 밖).

## 3. 상태별 화면

시즌 머리는 데이터를 기다리지 않는다(마당이 열린 뒤 그려짐). 아이콘에 관한 상태만 적는다. 버튼이 있고 없음은 지금 규칙 그대로다(흐름 01·02·04 시안, flows 10).

| 상태 | 머리 | 아이콘 |
|---|---|---|
| 로그인 전(흐름 01 `.yhead.nob`) | 시즌 이름만 | 없음 |
| 로그인한 함께한 사람 | ← · 이름 · 공유 | ← · 공유 |
| 시즌 주인, 링크 시즌(D-1–D-3) | ← · 이름 · 공유 · 관리 | ← · 공유 |
| 시즌 주인, 혼자 시즌(D-4) | ← · 이름 · 관리 | ← |
| 키보드 포커스 | 그대로 | 버튼 안쪽 3px 점선 `#FFF1A8`, 바깥 −3px(흐름 02 `.yhead .ibtn:focus-visible`). 아이콘 모양은 바뀌지 않는다 |
| 누름 | 그대로 | 따로 없음(지금과 같음) |

## 4. 문구

새 문구 없음. 스크린리더 이름은 지금 정해진 것을 쓴다.

| 버튼 | aria-label | 출처 |
|---|---|---|
| ← | 시즌 목록으로 | 흐름 02·04 시안, 웹 `yard/messages.ts` 20행 |
| 공유 | 초대 링크 보내기 | 12-06 8차(흐름 02 문구 38) |

- 어긋남(제안만): 웹 `season/owner-messages.ts` 90행 `headMessages.back`은 "뒤로"다. 같은 자리 기본 머리와 시안(D-1)은 "시즌 목록으로". 아이콘을 맞출 때 함께 맞추면 좋다.

## 5. 원본 — A 픽셀 한 벌 (추천)

규칙
- 격자 7×7칸, 1칸 = 3px → 그림 21×21px. 선 굵기 1칸(3px). 대각선은 1칸 계단.
- `shape-rendering="crispEdges"`, `fill="currentColor"`, 안티에일리어싱 없음.
- 48×48 버튼(`.ibtn`) 가운데에 21px로 둔다(24px 아이콘 자리 안 가운데, system.md 7절). 버튼은 `display:grid; place-items:center`.
- 색: 장면 위 머리 `#FFFFFF`(흐름 02 `.yhead .ibtn`), 종이 위 `var(--ink)`. 버튼의 `color`가 정하고 아이콘은 `currentColor`.
- 그림자(❓D-198b 추천 가): 장면 위 머리 아이콘만 `filter: drop-shadow(2px 2px 0 var(--ink))`. 종이 위에는 그림자 없음.

```html
<!-- ← 뒤로 -->
<svg width="21" height="21" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="M0 3h7v1H0zM3 0h1v1H3zM2 1h1v1H2zM1 2h1v1H1zM1 4h1v1H1zM2 5h1v1H2zM3 6h1v1H3z" fill="currentColor"/></svg>

<!-- 공유(초대) -->
<svg width="21" height="21" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="M3 0h1v5H3zM2 1h1v1H2zM4 1h1v1H4zM1 2h1v1H1zM5 2h1v1H5zM0 4h1v2H0zM6 4h1v2H6zM0 6h7v1H0z" fill="currentColor"/></svg>

<!-- × 닫기 (머리 밖: 시트·종이 화면·그만두기) -->
<svg width="21" height="21" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="M0 0h1v1H0zM6 0h1v1H6zM1 1h1v1H1zM5 1h1v1H5zM2 2h1v1H2zM4 2h1v1H4zM3 3h1v1H3zM2 4h1v1H2zM4 4h1v1H4zM1 5h1v1H1zM5 5h1v1H5zM0 6h1v1H0zM6 6h1v1H6z" fill="currentColor"/></svg>
```

칸 그림(`K` = 칠함, 위에서 아래로):

```
뒤로        공유        닫기
...K...    ...K...    K.....K
..K....    ..KKK..    .K...K.
.K.....    .K.K.K.    ..K.K..
KKKKKKK    ...K...    ...K...
.K.....    K..K..K    ..K.K..
..K....    K.....K    .K...K.
...K...    KKKKKKK    K.....K
```

- 공유는 흐름 02의 9칸 `ICO.share`를 7칸으로 줄였다(C-198b). 9칸은 3px 칸이면 27px로 24 자리를 넘고, 2px 칸이면 옆 ←(3px)와 칸 크기가 달라진다. 뜻("받침에서 위로 나가는 화살", 흐름 02 디자이너 판단)은 같다.
- 버튼 가운데 21px는 반 픽셀(13.5px)에 놓이지만 모든 칸 가장자리가 같은 쪽으로 붙어 칸 크기는 고르게 남는다(견본 04, 스크린샷 확인).

## 6. 원본 — B 선 한 벌 (고르지 않을 때)

규칙: 24 격자, `viewBox="0 0 24 24"`, 24px, `stroke-width="3"`, `stroke-linecap="square"`, `stroke-linejoin="miter"`, `fill="none"`, `stroke="currentColor"`. 그림자는 A와 같은 규칙.

```html
<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter"/></svg>
<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v11M7 9l5-5 5 5M5 14v6h14v-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter"/></svg>
<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter"/></svg>
```

## 7. 토큰 이름

새 토큰 없음. 쓰는 것: `--ink`(종이 위 아이콘 색·그림자), `--on-bg`/`#FFFFFF`(장면 위 아이콘), `--t-button-s`("관리"), `--t-scene`(시즌 이름). 크기 48(누름)·24(아이콘 자리)·21(픽셀 그림)은 system.md 4·7절 값이다.

## 8. 원칙 점검

| 원칙 | 결과 |
|---|---|
| 점수·연속 기록·랭킹·달성 표시 | 없음. 공유 아이콘에 숫자(초대한 수·들어온 수)를 붙이지 않는다(흐름 02 원칙 점검 그대로) |
| 공개 전 남의 답 내용·개수 | 없음. 견본에 답이 없다 |
| 누르는 영역 48px | 모든 아이콘 버튼 48×48. `check.py` 0건 |
| 글자 13px 이상, 대비 | `check.py` 0건. 아이콘 대비: 흰색 + 먹 그림자라 밝은 장면에서도 테두리가 남는다(05) |
| 스크린리더 | SVG는 `aria-hidden="true"`, 이름은 버튼 `aria-label`(4절) |
| 싸이월드 요소 | 없음(바인더·인덱스 탭·미니미 없음) |
| `references.md` 0절 "매끈한 벡터" | A는 해당 없음. B는 각진 끝·각진 이음으로 줄였지만 매끈한 벡터 쪽이다 |

## 9. 대표가 고를 것

| 번호 | 질문 | 선택지 | 추천 | 이유 |
|---|---|---|---|---|
| ❓D-198a | 시즌 머리 아이콘 한 벌 | **A 픽셀**(7칸 × 3px) / B 선(24 격자, 선 3) | **A** | ① system.md 4·7절이 이미 "UI 아이콘은 픽셀 `ICO` 한 벌"로 정했다. ② 흐름 01–04 시안의 모든 머리·시트·탭·구역 표시가 픽셀이라 A면 시안과 웹이 같아진다. ③ 마당 장면·사람·공개일 칩(픽셀 글꼴)과 손맛이 이어진다. B는 웹을 덜 고치지만(Yard 한 곳) 시안 전체와 system.md를 바꿔야 하고, 탭·구역 표시 픽셀 아이콘과 다시 두 벌이 된다 |
| ❓D-198b | 장면 위 머리 아이콘 그림자 | **가** `drop-shadow(2px 2px 0 var(--ink))` / 나 `drop-shadow(0 1px 0 #0C1230) drop-shadow(0 0 3px #0C1230)` | **가** | 시즌 이름의 딱딱한 그림자(`2px 2px 0`)와 같아 머리 한 줄이 한 모양이 된다. 번짐(나)은 픽셀 가장자리를 흐린다. 밝은 장면(05)에서도 가로 충분히 읽힌다. 웹 Yard가 이미 가다 |

- C(면에 따라 나눔: 장면 위는 픽셀, 종이 위는 선)는 그리지 않았다. 시즌 머리 두 곳은 모두 장면 위라 C에서도 A와 같고, 시스템 전체로는 다시 두 벌이 된다.

## 10. 어긋난 곳 (C 번호)

| 번호 | 어긋남 | 제안 |
|---|---|---|
| C-198a | system.md 4·7절 "UI 아이콘 픽셀 한 벌" ↔ 웹의 선 아이콘 다섯 곳(`OwnerHead` ←·공유, `ManageSeason` ← 두 곳, `CreateSeason` ←·×, `DeleteAccount` ←) | A로 정하면 모두 5절 원본으로. 시즌 머리 두 곳이 먼저(이 이슈), 나머지는 같은 PR이나 다음 이슈(PM 판단) |
| C-198b | system.md 7절 "24 상자 안 7칸 × 3px" ↔ 시안 `ico()` 22px(칸 2.44px), 흐름 02 `ICO.share` 9칸(칸 2px) | 웹은 5절 원본을 쓴다. 시안 파일의 `ico()`는 흐름 시안을 다시 그릴 때 고친다(이번엔 다른 시안 파일을 고치지 않음) |
| C-198c | 머리 ← 이름: `OwnerHead` "뒤로" ↔ 기본 머리·시안 "시즌 목록으로" | "시즌 목록으로"로 맞춤(4절) |

## 11. 범위 밖 (보고만)

- 아래 탭 아이콘: 시안은 픽셀 아이콘 + 글자, 웹 `TabBar`는 글자만. 시안 탭 아이콘도 칸이 정수가 아니다(2.18–2.4px). 따로 다룬다.
- 시트 닫기: 시안은 픽셀 ×, 웹 `Sheet.svelte`는 글자 "닫기". A로 정하면 5절 ×를 쓸 수 있다(system.md 6절 "닫기 ×").

## 12. 머지 전 PR #187·#189와 맞춘 것 / 그쪽에 제안 (2026-12-09 대조)

대조: `git diff origin/main...origin/docs/184-design-sync-c60`(#187, 바탕 f4f9001), `git diff origin/main...origin/feat/30-kakao-login`(#189, 바탕 02cd1d2 — #171보다 앞이라 `OwnerHead`·`ManageSeason`·`CreateSeason`·`DeleteAccount`가 그 브랜치 체크아웃에는 없다). 두 PR 모두 이 시안이 다루는 웹 파일(`Yard.svelte`, `OwnerHead.svelte`, `ManageSeason.svelte`, `CreateSeason.svelte`, `DeleteAccount.svelte`, `ui/sheet`, `ui/TabBar`)을 바꾸지 않는다. 그래서 1절·10절과 보고의 줄 번호는 그대로다.

| PR | 바꾼 것 중 아이콘·머리와 닿는 곳 | 맞춘 것 | 그쪽에 제안 |
|---|---|---|---|
| #187 (#184) | flow-01·flow-04 시안: 인증번호 화면 아래 "확인" 버튼 뺌, "다시 확인" 보조 버튼, 주인 없는 시즌 초대 말풍선, 계정 삭제 인증번호 E-1·E-2. `ICO`·`ico()`·`.yhead`·그림자는 바꾸지 않음. system.md는 8-2·8-4·9-5만 | 없음(겹침 없음). 이 시안은 흐름 시안 파일·system.md를 고치지 않는다 | E-1·E-2는 `loginTop()`의 `ico("back",24)`(9단위 상자 24px → 칸 2.67px)를 쓴다. A로 정해지면 흐름 시안을 다시 그릴 때 `ico()`를 5절 규칙(7칸 × 3px, 21px)으로 바꾸는 일에 함께 든다(C-198b). #187 머지를 막을 일은 아니다 |
| #189 (#30) | 웹: `LoginSheet.svelte` 카카오 버튼에 카카오 심볼 SVG(423행, `viewBox 0 0 18 18`), `KakaoDeleteConfirm.svelte`(버튼만, 아이콘·머리 없음), `routes/auth/kakao`(머리 없음), `routes/i/[code]/+page.svelte`(LoginSheet 속성만). 새 ←·×·공유 아이콘이나 머리는 없음 | 카카오 심볼은 이 아이콘 한 벌에서 뺀다(카카오 공식 심볼 규칙을 따름, 픽셀로 다시 그리지 않음). 로그인 시트 닫기는 `Sheet.svelte`의 글자 "닫기" 그대로라 11절과 같다 | ① #189는 #171 앞에서 갈라졌다. 다시 맞출 때 `DeleteAccount.svelte`에 카카오 확인을 끼우면 234행 ← 줄이 밀릴 수 있다 → frontend-dev는 아이콘을 바꿀 때 #189 머지 뒤 줄을 다시 확인한다. ② A로 정하고 `Sheet.svelte` 닫기를 ×로 바꾸면 로그인 시트(카카오 포함)도 함께 바뀐다(공용 부품이라 따로 할 일 없음) |
