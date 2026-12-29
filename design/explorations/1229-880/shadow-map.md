# #880 자리마다 맞는 그림자 (2026-12-30, designer)

시안: `shadow-map.html`(다시 그린 화면. 테두리는 B안 1px). 앞 시안: `shadow.html`, `1229-880.md`의 그림자 절.

## 규칙

**그림 속에 있거나 눌러 내려앉는 것은 턱, 막 없이 글을 잠깐 가리는 것은 뜸, 제자리에 놓였거나 막이 있으면 없음.**

| 이름 | 값 | 눌림 |
|---|---|---|
| 없음 | `none` + 테두리 1px | 2px 내려앉음 |
| 턱 (`--shadow`) | `0 2px 0 var(--ink)` | 2px 내려앉고 그림자 0 |
| 뜸 (새 토큰 `--shadow-float`) | `0 6px 20px rgb(20 20 20 / .22)` | 없음 |

판단 기준(이 순서로 묻는다)
1. 어두운 막이 있나? 있으면 없음.
2. 막 없이 글을 잠깐 가리나(메뉴, 팝오버, 토스트, 끌기)? 뜸.
3. 그림 장면의 것이거나 그림·색 바탕 위의 강조 단추, 손으로 넘기는 낱장인가? 턱.
4. 나머지는 없음.

## 자리별 추천

| 자리 | 지금 | 추천 | 까닭 | 근거 |
|---|---|---|---|---|
| 토스트, 되돌리기 토스트 | 턱 | 뜸 | 종이 위에 잠깐 떠서 글을 가린다 | 내 판단. SEED snackbar는 그림자 없음(반대 사례) |
| ⋯ 메뉴, 달력·시각 팝오버 | 턱 | 뜸 | 막 없이 가린다 | SEED menu·popover `$shadow.s3` |
| 끌어 옮기는 줄 | 6px·8px 턱 | 뜸 | 들린 동안만. 먹 띠는 무겁다 | Things, 루티너리 화면 그림 |
| 확인 창 | 턱 | 없음 | 막이 갈라 준다 | SEED alert-dialog 값 파일에 그림자 없음 |
| 시트 | 없음 | 없음 | 막과 화면 끝 | SEED bottom-sheet, 카카오뱅크 화면 |
| 밤 마당·아지트 방 말풍선 | 턱 | 턱 | 그림의 일부 | 내 판단 |
| 밤 배경 위 강조 단추 | 턱 | 턱 | 눌림 2px와 값이 같다 | Duolingo, Finch 화면 |
| 종이 위 강조 단추, 보조 단추 | 없음 | 없음 | 12-11 대표 결정 | 토스, 카카오뱅크 화면 |
| 카드(질문·시즌·다이어리 표지) | 없음 | 없음 | 제자리. 12-22 대표 | 토스, 당근, 29CM 화면 |
| 잠긴 아지트 안내 카드(`LockedAzit .card`) | 턱 | 없음 | 카드 규칙과 어긋나 있다 | system.md 3절 |
| 넘겨보기 종이 | 턱 | 턱 | 넘기는 낱장의 두께 | 내 판단 |
| 스크롤 뒤 머리 띠 | 턱(2px) | 1px 선 | 그림자가 아니라 구분선 | 내 판단 |
| 아래 탭 | 없음 | 없음 | 화면 끝에 붙음 | 당근·카카오뱅크는 떠 있는 탭이라 번짐. 우리는 붙은 탭 |
| 그림 위 제목·아이콘 | 2px 글자 그림자 | 그대로 | 읽히게 하는 외곽 | 내 판단 |
| 입력칸 초점, 고른 구슬 고리 | 고리 | 그대로 | 그림자로 치지 않음 | - |
| 공개일 빛, 장식 구슬 | 빛·그림 | 그대로 | 그림 | system.md 3절 |

## 레퍼런스

본 방법: **값** = 배포된 값 파일, **글** = 공식 글, **그림** = 앱 스토어 화면 그림(iTunes 조회 API로 받음. 꾸민 그림일 수 있고 실제 앱과 다를 수 있다). Fluent는 대표 말로 뺐다. 업무 도구 디자인 시스템은 근거로 쓰지 않았다. 칸의 "못 봄"은 그 그림에 없었다는 뜻이다.

### 한국 앱

| 앱 | 잘한다고 본 근거 | 토스트 | 메뉴 | 시트 | 카드 | 단추 |
|---|---|---|---|---|---|---|
| [토스](https://apps.apple.com/kr/app/id839333328) (그림) | [월간 디자인 2025 주목 15팀(브랜드 디자인팀)](https://design.co.kr/article/104389/) | 못 봄 | 못 봄 | 못 봄 | 그림자 안 보임 | 그림자 안 보임 |
| [당근](https://apps.apple.com/kr/app/id1018769995) (그림) | 공개 디자인 시스템 SEED | 못 봄 | 못 봄 | 지도 위 시트(옅음) | 없음 | 떠 있는 [글쓰기]만 번짐 |
| [카카오뱅크](https://apps.apple.com/kr/app/id1258016944) (그림) | 약함: 2026 iF 언급 글만 봄, 직접 확인 못 함 | 못 봄 | 못 봄 | 막 위, 그림자 안 보임 | 아주 옅은 번짐 | 그림자 없음 |
| [29CM](https://apps.apple.com/kr/app/id789634744) (그림) | [iF 수상 기록](https://ifdesign.com/en/winner-ranking/project/29cm/149789) | 못 봄 | 못 봄 | 못 봄 | 없음 | 없음 |
| [하루콩](https://apps.apple.com/kr/app/id1553223828) (그림) | 그림 안 "오늘의 앱" 표시(자체 표시) | 못 봄 | 못 봄 | 못 봄 | 옅은 번짐 | 못 봄 |
| [루티너리](https://apps.apple.com/kr/app/id1450486923) (그림) | 그림 안 "2026 에디터 추천"(자체 표시) | 못 봄 | 못 봄 | 못 봄 | 끄는 줄만 큰 번짐 | 그림자 없음 |

[SEED 그림자 값](https://github.com/daangn/seed-design/blob/dev/packages/rootage/shadow.yaml)(값): s1 `0 1px 4px #00000014`, s2 `0 2px 10px #0000001a`, s3 `0 4px 16px #0000001f`. [부품 값](https://github.com/daangn/seed-design/tree/dev/packages/rootage/components): menu·popover·floating-action-button은 s3. dialog·alert-dialog·snackbar·bottom-sheet·menu-sheet·help-bubble·action-button 파일에는 그림자 항목이 없다.

오늘의집은 그림은 봤지만 잘한다는 근거를 확인하지 못해 수에 넣지 않았다. 토스 TDS의 그림자 값은 확인하지 못했다.

### 해외 앱과 비슷한 양식

| 이름 | 방법 | 본 것 | 양식 |
|---|---|---|---|
| [Duolingo](https://apps.apple.com/us/app/id570060128) ([2023 Apple 디자인상](https://apple.com/newsroom/2023/06/apple-announces-winners-of-the-2023-apple-design-awards)) | 그림 | 누르는 칸·단추는 아랫선이 두껍게 딱 떨어짐. 말풍선은 테두리만 | 손그림, 비슷 |
| [Finch](https://apps.apple.com/us/app/id1528595748) | 그림 | 단추 아랫선 딱 떨어짐. 말풍선·카드는 거의 평면. 번짐은 뚜렷이 안 보임 | 손그림, 비슷 |
| [Habitica](https://apps.apple.com/us/app/id994882113) | 그림 | 할 일 카드 아래 얇고 진한 선 | 픽셀, 비슷 |
| [동물의 숲 포켓 캠프](https://apps.apple.com/us/app/id6547834967) | 그림 | 대화 상자는 굵은 색 테두리, 번짐 없음 | 손그림 게임, 비슷 |
| [NES.css](https://github.com/nostalgic-css/NES.css) | 값 | 단추 `inset -4px -4px`, 번짐 없음 | 픽셀 |
| [98.css](https://unpkg.com/98.css@0.1.20/style.css) | 값 | 안쪽 선으로 입체, 번짐 없음 | 옛 화면 |
| [PaperCSS](https://github.com/papercss/papercss/blob/master/src/core/_config.scss) | 값 | 손그림 테두리에 **번짐** `15px 28px 25px -18px` 먹 20% | 손그림·종이 |
| [Things](https://apps.apple.com/us/app/id904237743) | 그림 | 막 위 입력 카드, 끄는 줄, 떠 있는 + 단추에 번짐. 목록은 평면 | 다른 양식 |
| [Airbnb](https://apps.apple.com/us/app/id401626263), [Day One](https://apps.apple.com/us/app/id1044867788) | 그림 | 떠 있는 것에 번짐(꾸민 그림일 수 있음) | 다른 양식 |

Stardew Valley 그림은 작아서 그림자를 판별하지 못했다. 넣지 않았다.

### 원칙 글

- [NN/g Neobrutalism](https://www.nngroup.com/articles/neobrutalism/): 이 양식은 번지는 그림자 대신 한 색의 딱 떨어지는 그림자를 쓴다.
- [Apple HIG 다크 모드](https://developer.apple.com/design/human-interface-guidelines/dark-mode): 어두운 화면의 깊이는 더 밝은 바탕색으로 준다.
- [Material 3 elevation](https://github.com/material-components/material-web/blob/main/docs/components/elevation.md): 높이 단계를 몇 개로 제한한다.
- [web.dev 애니메이션 안내](https://web.dev/articles/animations-guide): 번짐은 그리는 값이 더 든다. 움직임은 `transform`·`opacity`로 한다.

## 알게 된 것

1. 당근 SEED는 막 없이 뜨는 것(메뉴, popover, 떠 있는 단추)에만 번짐을 준다. 대화창, 시트에는 그림자 항목이 없다.
2. 본 한국 앱의 목록 카드와 본문 단추는 대부분 평면이다. 그림자는 떠 있는 것에 몰려 있다.
3. **픽셀·손그림 양식에서 딱 그림자와 번짐을 섞는 예는 확인하지 못했다.** Duolingo·Finch·Habitica는 딱 쪽만 보였고, PaperCSS는 번짐만 쓴다. 섞는 것은 내 판단이다. 근거는 "자리를 갈라 쓰면 된다"까지다.

## 앞 시안과 다른 곳

앞 추천은 이 문서의 표를 정한 뒤에 열었다.

| 항목 | 앞 | 지금 | 까닭 |
|---|---|---|---|
| 딱 그림자 값 | 1px | 2px | 눌림 2px는 정해진 값이다. 그림자가 1px이면 눌렀을 때 1px이 어긋난다. 번짐으로 옮긴 뒤 딱 그림자가 남는 곳이 적다 |
| 메뉴·팝오버·토스트 | 1px 딱 | 번짐 | 대표 12-29 말. 종이 위에서 번짐이 글과 잘 갈라진다. 앞 문서의 "먹 그림과 안 어울린다"는 장면에는 맞아서 장면은 딱을 남겼다 |
| 머리 띠 | 1px 그림자 | 1px 선 | 값은 사실상 같다. 종류에서 빼고 선으로 부른다 |
| 끌어 옮기는 줄 | 그대로 | 번짐 | 종류를 셋으로 맞춘다 |
| 잠긴 아지트 카드 | 다루지 않음 | 없음 | 카드 규칙과 어긋남 |
| 확인 창 | 없음 | 없음 | 같음 |

## 가장 센 반대

점과 먹선의 세계에 번짐이 들어오면 메뉴와 토스트만 다른 앱처럼 보일 수 있다. 비슷한 양식에서 섞는 예를 못 찾았다. 모두 딱 떨어지게 두면 규칙이 가장 단순하다. 다만 흰 종이 위 흰 메뉴는 아랫선 2px만으로 옆·위가 갈리지 않는다(테두리 1px에 기댄다).

## 잰 것과 성능

- 390 화면 픽셀: 종이 위 토스트 바로 아래는 `(219,217,211)`, 종이는 `(255,253,246)`. 번짐이 보인다.
- 밤 바탕 위 토스트 아래는 `(22,32,66)`, 바탕은 `(22,34,74)`. **번짐은 거의 안 보인다.** 밝은 상자라 없어도 갈린다. 바탕별 값은 따로 두지 않는다.
- 밤 바탕 위 턱은 바탕과 차이가 작다. 아랫선이 두꺼워지는 정도로 보인다.
- 성능(재지 않음, 내 판단): 뜸은 한 번에 한두 개이고 작아서 부담이 작다. `box-shadow` 값을 움직이지 않는다. 끄는 줄은 `transform`으로만 움직인다. 느린 기기 확인은 못 했다.
- 점검: 320·390·1280, 글자 200%에서 가로 넘침 0, 콘솔 오류 0, 바깥 요청 0. `design/tools/check.py` 통과.

## 확인 못 한 것

- 토스의 토스트·메뉴·시트 모양과 그림자 값.
- 실제 앱 화면(로그인해서 본 것 없음). 모두 앱 스토어 그림이거나 값 파일이다.
- 카카오뱅크·에어비앤비·Finch의 수상 근거.
- 닌텐도 본체 화면, 다꾸 앱.
- 실제 기기에서의 모양과 성능.

## 확정 (12-30)

대표 원문: "그림자는 추천대로". 위 자리별 표가 그대로 확정이다. `docs/design/system.md` 3-1절에 반영했다(12-30). 선 두께·글자·여백(12-29 대표 "b가 훨씬 낫네")도 함께 반영했다.

## 구현 차례

**앱과 `a4-base.css`는 아직 앞 값이다.** #834, #870, #454가 합쳐진 뒤 frontend-dev가 한다. 줄 번호는 2026-12-30의 `design/ui-density`(origin/main을 합침) 기준이다. 세 PR 뒤에 다시 센다. 경로의 `lib/`는 `web/src/lib/`다.

### 1. 인수 시험 먼저 (test-designer)

아래 "바뀌는 시험"은 앞 값을 잰다. 구현 에이전트는 고치지 않는다. 시험 PR에 `acceptance-change` 라벨이 필요하다.

### 2. 토큰

`design/current/a4-base.css`(designer)와 `lib/ui/tokens.css`(frontend-dev)를 **한 PR에서 같은 값**으로 고친다. `web/tests/rules/tokens-match.test.ts`가 본다.

| 토큰 | 값 | 자리 |
|---|---|---|
| `--bw` (새) | `1px` | 첫 커밋은 `2px`로 만들고 자리를 바꾼 뒤 `1px`로. 화면 변화를 한 커밋에 모은다 |
| `--shadow` | `0 2px 0 var(--ink)` (그대로) | `tokens.css:35`, `a4-base.css:15` |
| `--shadow-float` (새) | `0 6px 20px rgb(20 20 20 / .22)` | 같은 줄 곁 |
| `--fs-screen` (새) | `24px` | `--t-screen`이 쓴다. `--fs-6` 26은 `--t-code` |
| `--t-row`, `--t-label` | 굵기 400 | |
| `--t-input` | `--fs-3` | `--t-read`는 `--fs-4` 그대로 |
| `--input-h` | `52px` | |

`a4-base.css`에는 토큰 말고 직접 쓴 `2px` 테두리(`.card`, `.btn`, `.tile`, `.sheet`, `.tabs`, `.chip`, `.avatar`, `.toolbar`)와 `.card`의 `box-shadow`도 있다. 아바타는 그대로, 나머지 선은 `--bw`, `.card` 그림자는 없앤다.

### 3. 그림자 자리

| 자리 | 파일:줄 | 할 일 |
|---|---|---|
| 토스트 | `lib/ui/Toast.svelte:47`, `lib/features/season/CodeEntry.svelte:166` | `--shadow-float` |
| 되돌리기 토스트 | `lib/ui/ActionToast.svelte:114` | `--shadow-float` |
| ⋯ 메뉴 | `lib/features/diary/AnswerMenu.svelte:351` | `--shadow-float` |
| 달력·시각 | `lib/features/season/CalendarPopover.svelte:163`, `TimeListPopover.svelte:121` | `--shadow-float` |
| 끌어 옮기는 줄 | `lib/features/season/QuestionRows.svelte:864`, `lib/features/azit/BubbleSheet.svelte:420` | `--shadow-float` |
| 확인 창 | `lib/ui/ConfirmWindow.svelte:122` | 지운다 |
| 잠긴 아지트 카드 | `lib/features/azit/LockedAzit.svelte:130` | 지운다 |
| 머리 띠 | `lib/features/azit/SeasonHead.svelte:88` | `0 1px 0 var(--ink)` |

**그대로 두는 곳:** `lib/features/azit/SpeechBubble.svelte:300`, `lib/features/season/SeasonTab.svelte:306`, `lib/features/yard/Yard.svelte:356`·`:417`, `RevealedYard.svelte:538`·`:547`·`:609`, `RevealStage.svelte:575`·`:614`, `Tour.svelte:166`, `OrnamentBall.svelte:35`·`:43`, `lib/features/answer/AnswerFlip.svelte:467`, `AnswerPage.svelte:234`, `ReadSheet.svelte:650`, `lib/ui/BoxedInput.svelte:214`, `lib/ui/button.css`와 `global.css`의 `--btn-shadow`, 글자 그림자(`--title-shadow`, `PixelIcon.svelte:81`, `YardTop.svelte:105`), `Room.svelte:284`.

### 4. 선, 글자, 여백

- 테두리: `2px`·`1.5px`를 직접 쓴 줄이 지금 약 160줄이다. 바꿀 곳과 바꾸지 않을 곳은 `1229-880.md` "2px를 직접 쓴 곳"(그림, 얼굴, 초점, 점선, 소인은 그대로). `set-card-art`의 2px 그림 테두리도 그대로다.
- 토스트를 `--t-note`로: `Toast.svelte:46`, `ActionToast.svelte:113`, `CodeEntry.svelte:165`. 안쪽 8 16.
- 말풍선 안쪽 10 12: `SpeechBubble.svelte:292`(8 14), `SeasonTab.svelte:299`·`Yard.svelte:349`·`RevealedYard.svelte:603`(12 14), `Tour.svelte:160`(12 14 10), `RevealStage.svelte:609`(10 14). `Yard.svelte`의 `.plink`는 바깥 여백·안쪽을 함께 맞춘다(-10 -12 0, 0 12). `RevealedYard .ntag`는 그대로.
- "쓰기"·얼굴 고르기 칩 400. "다음" 단추, 말하는 이 줄, 저장·남기기 알약은 700(B 시안에 "다음"·말하는 이 줄 자리는 없었다).
- 말풍선 글을 `--t-note`로, 600을 없앰, 모서리 `--r`: `SpeechBubble.svelte`, `SeasonTab.svelte:304`, `Yard.svelte`, `RevealedYard.svelte`, `Tour.svelte`의 말풍선.
- 질문 카드 글을 `--t-body`로: `QuestionRows.svelte:820`(카드)과 `:900`(그 카드를 고치는 칸. 둘이 같은 모양이어야 한다).
- 시즌 머리 `h1` 24를 `--t-scene`으로: `SeasonHead.svelte`.
- **`--t-label`이 400이 되므로 700을 직접 줄 곳:** 말풍선 단추 `Tour.svelte:251`·`:259`("다음"만 700, "건너뛰기"는 400), 말하는 이 줄 `InviteBubbleText.svelte:18`, 그 밖에 `--t-label`을 단추에 쓰는 줄(도구 알약)을 `grep -rn -- '--t-label' web/src`로 하나씩 본다.
- 여백: 묶음 위 20, 질문 카드 48·8, 첫 화면 상자 16.

### 5. 확인

390, 320, 200%, 1280. 실제 아이폰 Safari에서 1px 선과 뜸.

### 바뀌는 시험 (고치지 않았다. `web/tests/acceptance/` 기준)

| 파일 | 지금 재는 것 | 바뀌면 |
|---|---|---|
| `button-rules/floating.e2e.ts`, `measure.ts:335,507` | 메뉴·확인 창·토스트·팝오버의 그림자가 `0 2px 0` | 실패. 뜸/없음으로 |
| `button-rules/shadow.e2e.ts:32` | 그림자는 없음 또는 2px 둘뿐 | 뜸이 있는 화면에서 실패 |
| `button-rules/measure.ts:388` | 윗선 1.5px 이상만 단추로 센다 | **1px이면 아무것도 안 재고 통과할 수 있다** |
| `button-rules/size-and-sheet.e2e.ts:59` | 1.5px 미만 선은 뺀다 | 위와 같다 |
| `button-rules/input-height.e2e.ts:63, 129-189` | 선 1.5px 이상, 높이 56 | 칸을 못 찾음. 52 |
| `ui/field.test.ts:191` | 화면 제목 26px | 24 |
| `tab-title/tab-title.e2e.ts:115` | 26이 아님 | 통과하지만 뜻이 없어진다(24를 보게) |
| `account-delete/look.e2e.ts:267, 419, 458, 687` | 2px 테두리 | 실패 |
| `season-view/list-card.e2e.ts:320` | 카드 선 2px | 실패 |
| `azit-layout/mine.e2e.ts:306` | 위아래 선 2px 이상인 칸 | 실패 |
| `azit-layout/season-band.e2e.ts:137, 254` | 머리 아래 2px 선 | 1px |
| `feedback-730/write-pill-2a.e2e.ts:60-61` | "쓰기" 알약 14 / 700 | 400으로 정함. 실패 |
| `invite-after-reveal/bubble-body.e2e.ts:272-273`, `tour-buttons/tour-buttons.e2e.ts:114-128` | 말하는 이 줄·"다음" 700 14 | 위 4절대로 700을 직접 주면 통과 |

그대로 통과할 것: `azit-bubble/shadow.e2e.ts`(말풍선 턱 2px), `flow-04/pixel-icons.e2e.ts`(글자 그림자), `set-card-art`(그림 테두리), `ui/sheet.test.ts:221`(시트 제목 18/700), `feedback-737/people-row-spacing.e2e.ts:214`(사람 줄 56·72는 안 바꿈). 위 목록은 검색으로 찾았고 시험을 돌려 확인하지 않았다.

## 정한 값 (PM 판단 12-30)

1. "쓰기" 알약과 얼굴 고르기 칩은 400. 저장·남기기 알약은 700.
2. 말풍선 안쪽은 10 12 하나(둘러보기 포함). PM이 말한 "시안 값 12 14"는 지금 앱의 값이고, `density.html` B에서 실제로 그려진 값은 10 12였다. "시안 값으로 맞춘다"를 따라 10 12로 적었다.
3. 말풍선 최소 폭 148은 그대로.

## B 시안에서 표와 다르게 그려진 곳

`density.html`은 뒤의 규칙 `.phone{--input-h:56px;--t-bub:16px}`가 B의 값을 덮었다. 그래서 B 화면의 입력칸은 56, 부품 한 장의 말풍선 글은 16으로 그려졌다(Chromium 계산값). "바꾸는 값" 표에는 52와 14가 적혀 있다. 문서는 표의 값(52, 14)을 따른다. 대표가 화면으로 본 것은 이 두 값이 아니다.

## 다른 시안에 미치는 것 (시안은 고치지 않았다)

- #872 알림(`1228-872/`): 선 2px는 1px, 토스트(`.toast`·`.toast2`·`.tst`)는 14/400 + 뜸, 되돌리기(`.undo`)와 막 없이 뜬 권한 묻기(`.ask.float`)는 턱에서 뜸.
- #871 함께 읽기(`1228-871/`): 선 1px, "한마디를 썼어요" 토스트는 14/400 + 뜸, 목록·라벨 400, 낱장은 턱 그대로.
