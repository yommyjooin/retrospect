# #871 우체통 첫 조각의 구현 값 (fe-letter용)

첫 조각에 있는 것: 놓인 우체통, 깃발, 말풍선 "새 질문이 있어요", 튕김, 누르면 전체 화면 편지지(`PaperWriter`).
없는 것: 새가 날아오는 도착 움직임, 봉투가 열리는 움직임(뒤 조각).
어느 모습인지와 누른 뒤의 흐름은 `docs/design/flows/reading-together-871.md` 10-9를 따른다. 이 표는 모양과 자리만 정한다.

## 1. 모습 넷

| 모습 | 깃발 | 편지 | 말풍선 | 튕김 | 접근 이름 |
|---|---|---|---|---|---|
| 없음 | 그리지 않음 | | | | |
| 빈 우체통(답 목록을 모름) | 내림 | 없음 | 없음 | 없음 | "공개일 질문" |
| 깃발 우체통 `new` | 올림 | 없음 | 있음 | 큰 튕김 | "새 질문이 있어요. 공개일 질문 열어보기" |
| 편지 우체통 `answered` | 내림 | 보임 | 없음 | 작은 튕김 | "공개일 질문. 내 답 보기" |

모습이 바뀌어도 같은 `<button>`이 남는다.

## 2. 칸 그림

- 칸 한 변은 장면의 `geom.cell`이다(`sceneGeom`, 390×844에서 6, 360×600에서 5). 따로 px로 정하지 않는다.
- 전체 상자는 15×16칸이다. 캔버스 하나에 그린다. `aria-hidden`.

색

| 글자 | 값 | 쓰임 |
|---|---|---|
| K | `#141414` | 윤곽, 입구 (`--ink`) |
| R | `#D7263D` | 몸통 |
| D | `#8E1A2A` | 몸통 아래 그늘 |
| W | `#FFFFFF` | 눈 |
| Y | `#F5C842` | 깃발 (`--gold`) |
| P | `#6B4126` | 기둥 |
| p | `#FFFDF6` | 편지 (`--paper`) |
| S | `#C0C4E8` | 눈 그림자 |

`.`은 빈 칸이다.

```ts
// 몸통: x 0, y 0. 15번 줄(마지막)은 땅 그림자라 튕길 때 움직이지 않는다
const BOX = [
  '...WWWWW...', // 0
  '.WWWWWWWWW.', // 1
  '.KWWWWWWWK.', // 2
  'KRRRRRRRRRK', // 3
  'KRRRRRRRRRK', // 4
  'KRKKKKKKKRK', // 5 입구
  'KRRRRRRRRRK', // 6
  'KRRRRRRRRRK', // 7
  'KRRRRRRRRRK', // 8
  'KDDDDDDDDDK', // 9
  '.KKKKKKKKK.', // 10
  '....KPK....', // 11
  '....KPK....', // 12
  '....KPK....', // 13
  '..WWKPKWW..', // 14
  '.SSSSSSSSS.'  // 15 그림자
];
// 깃발 올림: x 11, y 1
const FLAG_UP = ['KKKK','KYYK','KYYK','KKKK','K...','K...','K...'];
// 깃발 내림: x 11, y 7
const FLAG_DOWN = ['K..','K..','YY.','YY.','KK.'];
// 편지(answered): x 2, y 1. 몸통 위에 덮어 그린다. 아랫줄이 입구(5번 줄) 바로 위다
const LETTER = ['KKKKKKK','KpppppK','KppRppK','KpppppK'];
```

## 3. 자리

`g = sceneGeom(...)`, `c = g.cell`, `mode = crowdMode(...)`(지금 마당이 쓰는 값), `safe = env(safe-area-inset-bottom)`.

```
col = floor((g.width - g.left) / c) - 16          // 오른쪽 끝에서 16칸
row = mode === 'stand' ? 96 : 88                  // 눈길에 사람이 서는 모양은 96
low = mode === 'stand' ? 95 : 84                  // 이보다 위로는 올리지 않는다(사람, 선물)
x   = g.left + col * c                            // 상자 왼쪽 위 (CSS px, 장면 상자 기준)
y   = max(g.top + low * c, min(g.top + row * c, g.height - safe - 16*c - 4))
```

`g.left`와 `g.top`은 이미 기기 픽셀에 맞춰져 있다. 장면 높이는 지금 그대로다(낮추지 않는다).
`mode`가 `stand`인지는 사람 수로 따로 정하지 않는다. 320×568에서는 22명도 `stand`다.

값(safe 0, 34에서 같다)

| 화면 | c | 마당 | x, y |
|---|---|---|---|
| 390×844 | 6 | 8, 22명 / 40명 | 291, 626 / 291, 674 |
| 390×667 | 5 | 8, 22명 / 40명 | 310, 505 / 310, 545 |
| 360×600 | 5 | 8, 22명 / 40명 | 280, 475 / 280, 515(safe 34면 510) |
| 320×568 | 4 | 8명 / 22, 40명 | 256, 420 / 256, 452 |

누르는 요소(얼굴 장식, 눈길 사람, 팻말, 트리, 머리, 칩)의 실제 사각형과 견줘 390×667, 320×568에서 겹치지 않는다(safe 0, 34). 390×844, 360×600은 화면에 얹어 눈으로 봤다.
토끼와 눈싸움은 우체통과 말풍선 자리를 금지 구역으로 둔다(흐름 명세 10-9).

## 4. 누르는 자리

- `<button>` 하나: `left x, top y, width 15*c, height 16*c`. c가 4여도 60×64라 48 이상이다. 배경과 테두리 없음.
- 초점 고리: `outline: 3px solid var(--focus); outline-offset: 2px`. 남색 배경에서는 마당의 `--focus` 규칙을 따른다.
- 말풍선도 같은 단추의 일이다(눌러서 같은 동작, 누르는 높이 48). 단추 안에 넣거나, 따로 두면 `aria-hidden`, `tabindex="-1"`.
- 누르는 동안(`pointerdown`부터 뗄 때까지) 7절의 "눌림" 모양을 그린다. 여는 것은 `click`에서 바로 한다(지연 없음).

## 5. 말풍선 (`new`에서만)

| 값 | |
|---|---|
| 글 | "새 질문이 있어요" (한 줄. "열어보기" 글은 두지 않는다) |
| 글꼴 | `--t-label` (700 14px, 줄 1.4) |
| 색 | 글 `--ink`, 바탕 `--paper` |
| 테두리 | `2px solid var(--ink)`, `border-radius: var(--r)`(12) |
| 그림자 | `var(--shadow)` |
| 안쪽 여백 | 6px 10px (보이는 높이 약 36). 12px이면 320 폭에서 글씨 200%일 때 말이 두 줄이 되어 사람을 덮는다 |
| 가로 자리 | 오른쪽 끝 = `x - 8`. 왼쪽 한계 12 |
| 세로 자리 | 위 = `y + 7*c`. 아래가 모자라면 올린다(아래 `safe + 6`까지) |
| 꼬리 | 10px 정사각을 45도. 오른쪽 가운데, 위와 오른쪽 테두리 2px |

자리는 재지 않고 CSS로 잡는다. 글씨를 200%로 키워도 말을 빼거나 자르지 않는다.

```css
/* 감싸는 칸: 누름을 받지 않는다 */
.wrap { position: absolute; left: 12px; right: calc(100% - var(--x) + 8px); top: 0;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 6px);
  display: flex; flex-direction: column; align-items: flex-end; pointer-events: none; }
.wrap::before { content: ''; flex: 0 1 var(--tag-top); }   /* --tag-top = y + 7c. 모자라면 줄어든다 */
.tag { flex: none; max-width: 100%; word-break: keep-all; pointer-events: auto; }  /* 좁으면 두 줄 */
```

- 200%에서 320 폭은 안쪽 여백 10px이면 한 줄이다(233px, 남는 폭 3px). 글꼴이 더 넓은 기기에서는 두 줄이 될 수 있고, safe 34까지 있으면 눈길 사람에 겹친다. 그런 화면의 기기는 없다(추정).
- 첫 안내 말풍선(둘러보기)이 떠 있는 동안은 숨긴다. 깃발은 그대로고 접근 이름도 그대로다.
- 이름표와 얼굴 말풍선이 열리면 그것이 위다.
- 말풍선은 튕기지 않는다(글이 흔들리지 않게).

## 6. 겹침 순서

장면 캔버스 < 살아 있는 마당(`LivingYard`) < 우체통과 말풍선(`z-index: 3`, 팻말·정지 단추와 같음) < 사람 말풍선·머리 < 둘러보기 말풍선 < 시트·글쓰기.

## 7. 튕김 (CSS `steps`)

칸 단위로만 움직인다. 사이를 부드럽게 잇지 않는다. 15번 줄(그림자)은 늘 고정이다.
"눌림"은 7번 줄과 12번 줄을 빼고 2칸 내려 그린 것이다(바닥 자리는 그대로).

**그림.** 다섯 장을 가로로 한 번만 그린다. 순서는 쉼, 눌림, 위 1칸, 위 2칸, 위 3칸. 한 장은 15×19칸이고 위 3칸이 뜀 여유다(그림자 줄은 18번 줄).
보이는 창은 `left x, top y - 3c, width 15c, height 19c, overflow: hidden`이다. 안의 캔버스는 폭 `75c`이고 `translateX`로 장을 고른다.

```css
.strip { width: 500%; }
/* 0%=쉼, -20%=눌림, -40%=위1, -60%=위2, -80%=위3 */
.new      { animation: hop-new 12s steps(1, end) 1s infinite; }
.answered { animation: hop-answered 24s steps(1, end) 12s infinite; }
@keyframes hop-new {
  0%      { transform: translateX(-20%); }   /* 눌림 120ms */
  1%      { transform: translateX(-60%); }   /* 위 2칸 80 */
  1.667%  { transform: translateX(-80%); }   /* 위 3칸 120 */
  2.667%  { transform: translateX(-60%); }   /* 위 2칸 80 */
  3.333%  { transform: translateX(-20%); }   /* 눌림 120 */
  4.333%  { transform: translateX(0); }      /* 바닥 80 */
  5%      { transform: translateX(-40%); }   /* 위 1칸 100 */
  5.833%, 100% { transform: translateX(0); }
}
@keyframes hop-answered {
  0%      { transform: translateX(-40%); }   /* 위 1칸 120ms */
  0.5%, 100% { transform: translateX(0); }
}
.held    { animation-play-state: paused; }   /* 정지, 시트나 편지지가 덮음, 탭이 숨음: 이어 센다 */
@media (prefers-reduced-motion: reduce) { .new, .answered { animation: none; } }
```

- 빈 우체통은 튕기지 않는다.
- 안내 말풍선이 떠 있으면 `new`를 붙이지 않는다. 말이 보이는 때에 붙이면 1초 뒤에 뛴다.
- 남긴 바로 뒤에는 `answered`를 붙인 때부터 12초를 센다.
- 뛰는 중에 `held`가 되면 그 장에 멈춘다. 뛰는 시간이 1초보다 짧아 따로 다루지 않는다.
- 누르는 동안에는 눌림 모양(`translateX(-20%)`)을 그리고 튕김 시계는 멈춘다. `animation: none`으로 튕김을 끄지 않는다. 끄면 시계가 처음부터 다시 센다. 편지지를 닫으면 남은 시간을 이어 센다(규칙 10-10의 23번, PM 2027-01-02).

## 8. 편지지

누르면 새 화면을 만들지 않고 앱의 `PaperWriter`를 연다(`question.phase === 'after_reveal'`이면 "공개일 질문" 표시가 이미 나온다). 아래에서 올라오는 반쪽 편지지(3d239405 시안)는 쓰지 않는다.
