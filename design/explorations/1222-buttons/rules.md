> 독자: 대표(고르기), PM, frontend-dev. 상태: 정함(12-22 대표). 2026-12-22 designer. 시안: [`rules.html`](rules.html)(그림자 D, 버튼 크기 E), [`answer-screen.html`](answer-screen.html)(A·B), [`sheet-height.html`](sheet-height.html)(C). 설명은 [`answer-screen.md`](answer-screen.md), [`sheet-height.md`](sheet-height.md).

# 12-22 버튼·그림자 규칙 (대표 실기기 피드백 D·E)

## 정함 (12-22 대표)

원문: "6,9. 제안대로. 근데 (⋯ 메뉴 시안 그림) 이거 크기는 화면 꽉 채우게 말고.." (그림자 없음/2px 두 단계·카드 평평, 크기 제안대로 = 도구 알약 36/48, 시트 단추 쌍 48+48, 큰 강조 52, 메뉴 줄 48.) ⋯ 메뉴는 폭을 내용에 맞추고(최소 128, 최대 240) ⋯ 단추 아래 오른쪽에 붙는다. 6절의 "고를 것"은 이 정함으로 닫혔다. 반영한 곳: `docs/design/system.md` 3·5-1·6절, 레퍼런스 5절은 `docs/design/references.md`로 옮김.

참고: 아래 "참고" 절. 원리만 가져왔고 남의 화면·이미지·글꼴은 레포에 넣지 않았다. 코드는 읽기만 했다(`web/src/lib/ui/global.css`·`tokens.css`·`button.css`, `lib/ui/*.svelte`, `lib/features/**`).

## 0. 먼저 한 줄

- 그림자: 지금 여섯 가지 두께(1·2·3·4·5·8px)를 **둘**로 줄인다. **없음** 아니면 **2px**.
- 2px는 두 곳에만: (a) 위로 떠서 나타나는 것(⋯ 메뉴, 확인창, 팝오버, 토스트, 말풍선) (b) 장면·테마 바탕 위의 강조 단추 하나. 나머지는 모두 없음(2px 먹 테두리만).
- 크기: 보이는 크기와 누르는 영역을 따로 정한다. 알약·도구 단추는 **보이는 36 / 누르는 48**. 시트·창 안 단추 쌍은 **48 / 48**. 누르는 영역은 줄이지 않는다.

## 1. 보이는 크기와 누르는 영역 (대표용 설명)

- **누르는 영역**은 손가락이 닿아서 눌림으로 받아 주는 칸이다. 눈에 안 보여도 된다. 이 칸은 작으면 안 된다: 손가락 끝이 크고 사람은 보는 것만큼 정확히 못 누르기 때문이다.
- **보이는 크기**는 눈에 그려진 단추 모양이다. 누르는 영역보다 작아도 된다. 바깥에 투명한 단추(48px)를 두고 안에 작은 알약(36px)을 그리면 된다.
- 규칙들이 말하는 것은 누르는 영역이다. Apple HIG는 "단추는 히트 영역이 44×44pt 이상"이라고 쓴다. WCAG 2.2는 필수가 24px(2.5.8), 권고가 44px(2.5.5)이고, W3C는 크기를 "눌림을 받는 영역"으로 잰다고 설명한다(보이는 그림이 아니다). Android Compose는 눌리는 칸을 48dp로 저절로 넓혀 주어 보이는 단추가 더 작아도 된다(검색 요약).
- 우리가 다 큼직한 이유: 규칙 "누르는 영역 48 이상"을 "보이는 단추 48 이상"으로 옮겨 구현했다. 헤더 알약(고치기·남기기)만 36/48로 그렸고(12-11), 도구 알약·작은 보조 단추·시트 안 단추·메뉴 줄은 보이는 모양 = 누르는 영역이었다. 56·52 큰 단추가 왜 그 값인지 적어 둔 근거 메모는 찾지 못했다(system.md 1-3·5-1에는 값만 있다).
- 카카오맵은 직접 열어 보지 못했다. 시간표·노선정보 알약이 작은 이유는 같은 방식일 것이라 짐작할 뿐 확인한 것은 아니다.

### 보이는 크기를 줄일 때 조심할 것 (지금 방식이 나은 점)

- 큰 면은 맞추기 쉽다. "가볍게" 원칙에는 큰 주 단추가 어울린다. 그래서 **화면 아래 큰 강조 단추는 52로만 낮춘다**(56 유지도 괜찮다).
- 투명한 칸은 눈에 안 보인다. 알약 둘이 위아래로 가까우면 누르는 칸이 겹친다. 알약 사이 보이는 틈은 12 이상(48 − 36), 가로로 나란한 알약은 누르는 칸이 가로로 넓어지지 않게(좌우 3만)한다.
- 알약을 줄이면 글자도 14로 줄어든다(13 이상 규칙은 지킨다). 작은 글자는 읽기 어려운 사람에게 부담이다. 그래서 36/14는 "도구 알약"(멈추기·말풍선 편집·불러와 고치기·다시 받기·다른 얼굴)에만 쓰고 시트 안 단추·메뉴 줄은 글자 16을 지킨다.
- 이번에 줄이는 것이 눈으로 큰 차이는 아니다: 48 → 36(−12). 대표 느낌에 비해 작다면 36 대신 32(말풍선 안 버튼 값, system.md 5-1)까지 갈 수 있다. 32는 누르는 영역 48을 위아래 8씩 투명하게 둔다.

## 2. 그림자 규칙 (제안)

| 단계 | 값 | 어디에 | 눌림 |
|---|---|---|---|
| S0 없음 | `none` + 2px 먹 테두리 | 종이·시트·카드 위 모든 단추, **모든 카드**(눌러서 여는 것 포함. 12-19 #568 "평평한 카드"와 같다), 입력칸, 칩, 세그먼트, 프로필 얼굴·배지, 넘기기 단추 | 2px 내려앉음 |
| S1 2px | `0 2px 0 var(--ink)` | (a) 위로 떠서 나타나는 것: ⋯ 메뉴, 확인창, 달력·시각 팝오버, 토스트, 말풍선, 넘겨보기 종이 한 장 (b) 장면·테마 바탕 위 강조 단추 한 개 | 단추: 2px 내려앉고 그림자 0 |
| (끌 때) | `0 8px 0 rgb(20 20 20 / .35)` | 순서 바꾸려고 끌어올린 줄만. 놓인 모양이 아니라 움직이는 동안의 모양이라 단계에 안 센다 | — |

- 토큰: `--shadow`를 `0 2px 0 var(--ink)`로 바꾸고 `--shadow-press`는 `none`(눌림은 `translateY(2px)`). `--btn-press-y`는 두 면 모두 2px. `--shadow-m`·`--shadow-s`(시안 base에만 있음)는 쓰지 않는다.
- 3px 단계를 따로 두고 싶으면(장면 단추만 3px) 단계가 0 / 2 / 3 셋이 된다. 시안 rules.html 첫 장면의 비교 화면(4·3·2·0)에서 어두운 장면 위에서는 3px와 2px 차이가 작았다. 그래서 둘을 추천한다.
- 지키는 원칙: 12-11 "종이 위 단추는 그림자 없음, 장면·테마 위만 굵은 그림자"(굵기만 4 → 2로 줄임), 12-19 "평평한 카드", #675 "종이 위 눌러서 여는 상자는 모두 평평(R2)". #675 결정 문서는 레포에서 찾지 못했다. 대표 말씀과 이번 브리핑에 적힌 것을 기준으로 삼았다.

### 새로 드러난 어긋남 (구현이 이미 12-11과 다름)

- `lib/features/azit/BubbleSheet.svelte` `.save`: 시트(종이) 위인데 `box-shadow: var(--shadow)` 고정 4px. 12-11 규칙은 종이 위 그림자 없음.
- `lib/features/season/LinkError.svelte` `.btn`: 종이 화면 위인데 4px 고정.
- 카드가 종이 화면에서도 4px: `MoreScreen`(`.card`), `DeleteAccount`(`.card`), `Landing`(`.post`). 12-19는 목록 카드를 평평하게 정했으나(#568) 다른 화면 카드는 그대로다.
- `global.css`의 `.surface-theme`·`.on-scene`·`.surface-paper` 규칙은 `button.btn.primary`에만 걸린다. 화면 안에서 `.btn`을 직접 꾸미면 면 규칙을 건너뛴다.

## 3. 지금 값 전수 (읽기 전용 조사)

경로는 `web/src/lib/` 아래. "바탕"은 그 부품이 놓이는 면: 종이(`surface-paper`) / 테마(남색·초록 바탕) / 장면(그림 위).

### 3-1. 그림자

| 부품 | 위치 | 바탕 | 지금 | 제안 |
|---|---|---|---|---|
| 강조 단추 `button.btn.primary` | `ui/button.css` + `ui/global.css` `--btn-shadow` | 테마·장면 / 종이 | 테마·장면 4px(눌림 1px, 3px 내려앉음) / 종이 없음(2px 내려앉음) | 테마·장면 2px(눌림 0, 2px 내려앉음) / 종이 없음 |
| 위 규칙을 건너뛴 강조 단추 | `azit/BubbleSheet` `.save`, `season/LinkError` `.btn`, `season/SeasonTab` `.primary`(테마, 규칙대로지만 고정값) | 종이 둘, 테마 하나 | 4px 고정 | 종이 둘은 없음, 테마는 2px |
| 보조 단추 `.btn.line`·`.sm` | `ui/button.css` | 종이 | 없음 | 없음 |
| 헤더 알약 | `answer/PaperWriter` `.pill` | 종이 | 없음 | 없음 |
| 도구 알약 | `azit/MyAzit` `.tool` | 테마 | 1px | 없음 |
| 임시 저장 [불러와 고치기] | `answer/PaperWriter` `.tload` | 종이 | 없음 | 없음 |
| 넘기기 둥근 단추 | `answer/AnswerFlip` `.rbtn`, `AnswerPage` `.rbtn` | 테마 | 3px | 없음 |
| 질문 만들기 단추 | `season/CreateSeason` `.qbtn` | 종이 | 3px | 없음 |
| 질문 시트 칩·탭 고른 것 | `answer/QuestionSheet`, `ReadSheet` `.chip`·`.tabs button.on` | 종이 | 1px | 없음 (고른 것은 면색 + 700 글자) |
| 세그먼트·구역 고르기 | `season/ZonePicker` | 종이 | 고른 것 1px | 없음 |
| 카드 (아지트 시즌 카드, 기념품 `.item`, 메인 `.card.main`) | `azit/AzitRoom` `.card`, `azit/MyAzit` `.item`·`.card.main` | 테마 | 4px | 없음 (눌러서 여는 카드도 없음) |
| 카드 (시즌 탭) | `season/SeasonTab` `.card` | 종이(면 클래스 `surface-paper`) | 4px | 없음 |
| 카드 (더보기, 계정 삭제, 처음 화면 편지) | `account/MoreScreen` `.card`, `account/DeleteAccount` `.card`, `auth/Landing` `.post` | 종이 | 4px | 없음 |
| 카드 (질문 세트 타일, 누구와) | `season/CreateSeason` `.tset`, `season/WhoCards` `.card` | 종이 | 4px, 고른 것 1px | 없음 (고른 것은 면색 + 굵은 테두리가 아니라 `--cta-soft` 면 + 700 글자) |
| 질문 카드 | `answer/ReadSheet` `.rqcard`, `season/CreateSeason` `.rqcard`, `season/ManageSeason` `.qcard` | 종이 | 3px | 없음 |
| 프로필 얼굴·연필 배지 | `account/MoreScreen`·`ProfileEdit` `.bigav`·`.badge` | 종이 | 4px / 2px | 없음 / 없음 |
| 닉네임 표 | `season/OwnerHead`, `yard/RevealedYard` `.ntag` | 장면 | 3px | 없음 (장면 위 작은 표) |
| 팻말 | `yard/RevealedYard` `.sign` | 장면 | 3px | 2px (장면 위 글 상자) |
| ⋯ 메뉴 | `diary/AnswerMenu` `.dm-content` | 종이 | 4px | 2px |
| 확인창 | `ui/ConfirmWindow` `.cw` | 종이 | 4px | 2px |
| 달력·시각 팝오버 | `season/CalendarPopover`, `TimeListPopover` `.pop` | 종이 | 3px | 2px |
| 토스트 | `ui/Toast`, `ui/ActionToast`, `season/CodeEntry` `.toast` | 종이 | 3px | 2px |
| 말풍선 | `yard/Yard`·`RevealedYard`·`Tour`·`season/SeasonTab` `.bubble`·`.tbub`, `azit/SpeechBubble` | 장면·종이 | 3px (SpeechBubble 1px) | 2px (한 가지로) |
| 넘겨보기 종이 한 장 | `answer/AnswerFlip`·`AnswerPage` `.leaf` | 테마 | 5px | 2px |
| 입력칸 (인증번호 칸 등) | `ui/BoxedInput` `.box` | 종이 | 3px, 포커스 고리 3px `--cta`(그림자 아님) | 없음, 포커스 고리는 그대로 |
| 시즌 머리 내린 뒤 줄 | `azit/SeasonHead` `.bar.scrolled` | 테마 | 2px (선 대신) | 그대로(선으로 센다) |
| 끌어올린 줄 | `azit/BubbleSheet`·`season/ReorderList` `.row.lifting` | 종이 | 8px 반투명 | 그대로(단계 밖) |
| 장면 안 그림 (장식 구슬·반짝이) | `yard/OrnamentBall`, `RevealedYard` `.ball`, `RevealStage` `.light` | 장면 | 2px·빛 번짐 | 그림이라 규칙 밖 |

### 3-2. 크기

| 부품 | 위치 | 지금 보이는 | 지금 누르는 | 제안 보이는 | 제안 누르는 | 테두리 |
|---|---|---|---|---|---|---|
| 화면 아래 강조 (큰) | `--btn-h` 56 | 56 | 56 | **52** | 52 (전폭이라 보이는 = 누르는) | 2px 먹 |
| 시트·창 안 강조 | `answer/DeleteTempSheet` `.btn.primary` | 56 | 56 | **48** | 48 | 2px |
| 보조 `.btn.line` (홀로) | `ui/button.css` | 52 | 52 | **48** | 48 | 2px |
| 시트·창 안 보조 | `DeleteTempSheet`, `ConfirmWindow` `.btn` | 52 | 52 | **48** | 48 | 2px |
| 작은 보조 `.btn.line.sm` (다시 받기·다른 얼굴) | `ui/button.css` | 48 | 48 | **36**, 글자 14 | 48 | 2px |
| 도구 알약 (멈추기·말풍선 편집) | `azit/MyAzit` `.tool` | 48 | 48 | **36**, 글자 14 | 48 | 2px |
| 임시 저장 [불러와 고치기] | `answer/PaperWriter` `.tload` | 48 (r12) | 48 | **36** 알약, 글자 14 | 48 | 2px |
| 헤더 알약 (고치기·남기기·저장) | `answer/PaperWriter` `.pill` | 36 | 48 | 그대로 (글자 16) | 48 | 2px |
| 글자 링크 (`.tlink`) | `ui/button.css` | 글자 | 48 | 그대로 | 48 | 없음, 밑줄 |
| ⋯ 메뉴 줄 | `diary/AnswerMenu` `.dm-item` | 52 (상자 폭 232) | 52 | **48** (상자 폭 내용에 맞춤, 최소 152) | 48 | 줄 사이 1px `--hair` |
| 넘기기 둥근 단추 | `answer/AnswerFlip` `.rbtn` | 52 원 | 52 | **44** 원 | 48 | 2px |
| 말풍선 안 단추 | system.md 5-1 | 32 | 48 | 그대로 | 48 | 없음 |
| 아이콘 단추 `.ibtn` | `ui/BackButton` 등 | 아이콘 24 | 48 | 그대로 | 48 | 없음 |
| 카카오로 로그인 | 카카오 가이드 | 52 | 52 | 그대로(가이드가 정한 값) | 52 | 없음 |
| 시트 "닫기" 글자 | `ui/sheet/Sheet` `.close` | 글자 | 48 | 그대로 | 48 | 없음 |
| 상태 칩(닫힘 등) | `ui/chip.css` | 22 | 누르지 않음 | 그대로 | — | 1px |

- "작은 보조" 36은 CSS로 `button`(높이 48, 투명) 안에 `span`(높이 36)을 두는 방식이다. 지금 `PaperWriter .pill`·`말풍선 안 단추`와 같다. 새 공용 부품 하나(예: `SmallPill.svelte` 또는 `button.css`의 `.btn.pill`)로 묶어 화면마다 따로 짜지 않는다(system.md 5-1 "말풍선 안 버튼"의 구현 방식 그대로).
- 시트·창 안에서 두 단추의 높이를 같게 하는 이유: Apple HIG "같은 선택지는 크기로 구분하지 말고 스타일로 구분"(같은 크기 → 한 묶음의 선택지로 읽힘). 지금은 56 + 52라 높이가 다르다. 주 단추의 강조는 강조색 면 + 글자로 낸다.
- 이 표의 "지금" 값은 CSS에서 읽은 숫자다. 실제 렌더 높이를 모두 재지는 않았다.

## 4. 시안으로 확인한 것

- [`rules.html`](rules.html): D 그림자(지금 여섯 가지 두께 표본, 도착 장면 지금/제안, 단추 4·3·2·0 비교, 종이 위 부품 모음 지금/제안), E 크기(아지트 아래 도구 알약 지금/제안/누르는 영역 점선, 같은 알약 하나 겹쳐 보기). 390 폭.
- 점검: `python design/tools/check.py design/explorations/1222-buttons/*.html --shots /tmp/shots1222` 세 파일 모두 두 테마에서 콘솔 0, 48px 미만 0, 13px 미만 0, 대비 미달 0.
- 어두운 장면 위에서는 4px·3px·2px 차이가 작았고, 0px도 단추로 읽혔다(2px 먹 테두리가 있어서). 그림자는 "눌러도 되는 것"이라는 힌트일 뿐 필수는 아니다. 그래도 12-11 결정(장면 위 강조 단추는 그림자)을 이어서 2px를 추천한다.

## 5. 참고 (레퍼런스. 12-22에 `docs/design/references.md`로 옮김)

찾은 날 2026-12-22. 직접 연 것은 "연"으로, 검색 요약만 본 것은 "요약"으로 적었다.

- **Apple HIG Buttons** (연) — https://developer.apple.com/design/human-interface-guidelines/buttons — 가져올 점: 단추 히트 영역은 44×44pt 이상(보이는 모양과 별개), 같은 선택지는 같은 크기로 두고 스타일로 구분, 단추에는 항상 눌림 상태. 피할 점: 강조 단추를 한 화면 한둘로 제한한다는 말을 "강조색 단추를 늘려도 된다"로 읽는 것. 파괴 동작에 primary 역할을 주지 말라(우리 지우기 시트와 같음, 이미 지킴).
- **Apple HIG Sheets, Action sheets** (연) — https://developer.apple.com/design/human-interface-guidelines/sheets , https://developer.apple.com/design/human-interface-guidelines/action-sheets — 가져올 점: 시트는 정해진 높이(detent)에서 쉰다. 의도한 동작에서 나온 선택지는 액션 시트(단추만 쌓고 스크롤하지 않음). 피할 점: 짧은 확인에 큰 시트를 쓰는 것(개수 경쟁과는 무관, 우리 "가볍게" 원칙과 부딪침).
- **Material 1 Bottom sheets** (연) — https://m1.material.io/components/bottom-sheets.html — 가져올 점: "시트 높이는 담긴 내용이 정한다", 처음 높이는 16:9 키라인을 넘지 않는다. 피할 점: 큰 화면에서는 시트 대신 간단한 대화상자가 낫다는 말을 우리 모바일 우선 화면에 그대로 옮기는 것.
- **Material 현행 Sheets: bottom** (요약) — https://material.io/components/sheets-bottom — 가져올 점: 모달 시트 처음 위치는 화면의 50%까지, 항목이 적으면 처음부터 다 보이게, 키 큰 시트를 처음부터 전체 화면으로 열지 않는다. 피할 점: 없음. 요약만 봤고 원문은 직접 읽지 못했다.
- **WCAG 2.2 Understanding 2.5.8 Target Size (Minimum)** (연) — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html — 가져올 점: 대상 크기는 포인터를 받는 영역으로 잰다. 최소는 24 CSS px, 44는 권고(2.5.5). 피할 점: 24를 "충분하다"로 읽는 것(우리는 48을 지킨다).
- **Android Compose minimumInteractiveComponentSize** (요약) — https://developer.android.com/reference/kotlin/androidx/compose/material3/minimumInteractiveComponentSize.modifier — 가져올 점: 눌리는 칸 48dp는 입력 단계에서 저절로 넓어지고 보이는 단추는 더 작아도 된다. 피할 점: Material 3 단추가 40dp라는 값은 공식 문서에서 확인하지 못했다(제3자 요약뿐). 그 숫자를 우리 값 근거로 쓰지 않았다.
- **Material 3 Elevation** (요약, 본문 못 읽음) — https://m3.material.io/styles/elevation/overview — 가져올 점: 단계를 소수로 두고 이름을 붙인다(6단계 0~5). 피할 점: 6단계. 우리는 2단계만 둔다. 단계별 부품 배정은 확인하지 못했다.
- **카카오맵** — 열어 보지 못했다(대표 설명만). 시간표·노선정보 알약, 바로가기 작은 테두리 단추의 실제 높이·누르는 영역은 모른다.
- 질감·색: a4 그대로. 남의 이미지 파일은 넣지 않았다.

## 6. 대표가 고를 것 (요약)

1. 그림자를 **없음 / 2px 둘**로 줄일까요, **없음 / 2 / 3px 셋**으로 할까요? (추천: 둘)
2. 눌러서 여는 카드를 테마 바탕(남색) 위에서도 **평평하게** 할까요? 지금은 종이 위에서만 R2였고 남색 위 카드는 4px다. (추천: 평평. 종이색 면이 남색 위에서 충분히 떠 보인다. 시안 D-1 제안 화면)
3. 도구 알약 **36**(추천)과 **32** 중 어느 쪽? 큰 강조 단추는 **52**(추천) 또는 56 유지?
4. 메뉴 줄 높이: **48**(추천, 누르는 영역을 줄이지 않음) 또는 44(Apple 기준, 우리 48 규칙에서 한 번 벗어남)?
5. ⋯ 메뉴 자체의 그림자를 아예 없앨까요(평평 + 테두리)? 지금 제안은 2px. 종이 위 글 위에 떠서 나오므로 경계가 필요하다고 봤다.

## 7. frontend-dev에게 (제안만, 이 폴더에서는 고치지 않았다)

- `web/src/lib/ui/tokens.css`: `--shadow: 0 2px 0 var(--ink)`, `--shadow-press: none`. `global.css`의 `--btn-press-y`를 두 면 모두 2px.
- 위 3-1 표에서 "없음"으로 바꾸는 곳은 `box-shadow` 줄만 지우고 눌림이 있으면 2px 내려앉음으로 맞춘다.
- `SmallPill` 같은 공용 알약 하나(바깥 button 48, 안 span 36)를 만들어 `.tool`·`.tload`·`.btn.line.sm` 자리에 쓴다. `button.css`가 이 모양을 한 번만 적는다.
- 인수 테스트·e2e가 높이·그림자를 재는지는 확인하지 못했다(`web/` 안 테스트 파일은 읽지 않았다). 값이 바뀌면 그 테스트가 바뀐다.
- system.md는 PM/대표 확인 뒤 3절(그림자 표), 5-1(단추 표), 6절(시트 높이)을 고친다. 이 폴더의 표가 그 초안이다.
