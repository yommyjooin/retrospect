> 독자: 에이전트(designer, frontend-dev, PM). 상태: 초안. 앱에 넣을 최종 형식은 #738에서 정한다. 주인: designer.

# 오브제 공방: 그림 데이터

시즌 오브제와 아지트 방 물건의 픽셀 그림을 JSON으로 둔다. 새 그림을 그리기 전에 아래 "목록"을 읽는다. 목록에 있는 물건은 다시 그리지 않는다.

- 시즌 오브제(`season-object`): 시즌의 겉모습. 기념품 그림을 함께 가진다. 기념품은 시즌에 함께해서 받는다.
- 방 물건(`room-item`): 아지트 방을 꾸미는 물건. 기념품이 아니다. 포인트로 얻는다(#715).
- 방 바탕(`room-skin`): 벽지, 바닥, 커튼. 방 물건처럼 갈아 끼우는 아이템이다(대표 12-26 "스킨도 아이템으로").
- 마당 배경(`yard-backdrop`): 시즌 오브제 뒤에 깔리는 하늘과 땅. 고르는 물건이 아니다. 오브제를 정하면 배경이 따라온다(대표 12-26 "오브제를 마당에 넣을 때 마당의 배경도 바뀌어야함").
- 희귀 등급, 가격, 확률, 잠금 값을 이 파일에 넣지 않는다. #715에서 정한다. 점검 도구는 바깥과 안쪽의 모르는 값을 모두 오류로 잡는다.

## 파일

- 위치: `design/objects/<kind>/<id>.json`. 파일 이름은 `id`와 같다.
- `shared.json`: 시즌 색 3벌, 무늬 3종. 색과 무늬의 출처는 `design/current/a4-objects.html`이다.

## 공통 값

| 값 | 뜻 |
|---|---|
| `id` | 영어 소문자와 `-`. 모든 폴더에서 하나뿐이다 |
| `names` | 이름 후보. 첫째가 추천이다. 대표가 정한다 |
| `kind` | `season-object`, `room-item`, `room-skin`, `yard-backdrop` |
| `size` | `[폭, 높이]` 칸 수 |
| `colors` | 글자 → 색. `#RRGGBB` 대문자. 시즌 오브제는 `@acc` 같은 시즌 색 자리도 쓴다. `@pattern` 칸에는 고른 무늬를 `acc`와 `pat` 색으로 칠한다 |
| `rows` | 픽셀 줄. 한 글자가 한 칸이다. `.`은 빈 칸이다 |
| `anchor` | 기준점 `[x, y]`. 바닥 물건은 바닥에 닿는 넓이의 가운데, 벽 물건은 그림의 가운데, 창밖 풍경은 유리의 가운데다 |

1칸 테두리는 `rows`에 이미 있다. 테두리 색은 방 물건이 `#2B1A3A`, 시즌 오브제가 `#1B1530`이다. 창밖 풍경에는 테두리가 없다. 빛은 왼쪽 위에서 온다.

## 방 물건 값

| 값 | 뜻 |
|---|---|
| `category` | 종류: `furniture` 가구, `wall` 벽 장식, `light` 조명, `floor` 바닥, `window` 창밖 풍경, `small` 작은 소품, `animal` 동물 친구 |
| `place` | 놓는 곳: `floor` 바닥, `wall` 벽, `table` 탁자 위, `window` 창 |
| `slot` | 선택. 기본 가구가 있던 자리: `shelf` 책장, `table` 낮은 상, `seat` 방석(아바타 자리), `rug` 러그. 기본으로 놓이는 자리일 뿐이다. 러그는 꼭 적는다 |
| `footprint` | 선택. 바닥에 두는 물건이 바닥에서 차지하는 넓이(방 바닥 칸) `[i, j]`. 탁자 위 물건에는 적지 않는다 |
| `turn` | 선택. 돌리는 법: `back` 네 방향, `flip` 좌우만. 없으면 돌리지 않는다 |
| `back` | `turn`이 `back`일 때 꼭 있다. 뒷모습 그림. `size`, `anchor`, `rows`를 가진다. 색은 `colors`를 함께 쓴다 |
| `faces` | `turn`이 `back`일 때 꼭 있다. `rows`의 앞이 보는 쪽: `left` 왼쪽 아래, `right` 오른쪽 아래 |
| `swap` | 선택. 좌우로 뒤집을 때 서로 바꾸는 색 글자의 짝. 뒤집어도 왼쪽 면이 밝게 남는다 |
| `glow` | 선택. 불빛 가운데 `at`, 반지름 `radius`(칸), 색 `color` |
| `styles` | 선택. 색과 무늬만 다른 같은 물건의 목록. 아래 "스타일" |

- 390 폭 방에서 칸 하나는 2px이다. 방 바닥 한 칸은 그림에서 가로 30칸, 세로 15칸 마름모다.
- 벽 물건은 오른쪽 벽 기울기로 그린다. 왼쪽 벽에는 좌우를 뒤집어 건다.
- `category`가 `floor`면 다른 물건보다 먼저 그린다.
- 창밖 풍경은 26×27칸을 오른쪽 벽 기울기로 눕힌 그림이다. 크기는 26×39칸, 기준점은 `[13, 20]`이다(점검 도구가 잡는다). 테두리가 없다. 유리 안에만 보이게 자르고, 창살을 그 위에 그린다.

- `slot`이 `table`이면 윗면 높이가 8칸, `seat`이면 앉는 높이가 4칸쯤이다. 탁자 위 물건과 아바타의 자리가 바뀌지 않는다.
- 기본 러그, 상, 방석, 책장은 모두 치울 수 있고, 빈 자리는 다른 물건으로 꾸밀 수 있다(대표 12-26). 그래서 `slot`이 있는 물건도 다른 자리에 놓을 수 있고, `slot`이 없는 물건도 가운데에 놓을 수 있다. 치운 상태와 놓은 자리는 그림 데이터가 아니라 앱이 가진다(#738).
- 치운 방과 자유롭게 꾸민 방은 미리보기의 `--scene`으로 본다.

### 스타일

같은 물건을 색과 무늬만 바꿔 여러 가지로 둔다(대표 12-27 "같은 물건이라도 색이 다르거나 스타일이 다르게 다양화해줘"). 처음 그림이 기본이고, `styles`에는 그 밖의 것만 적는다.

```json
"styles": [
  { "id": "cherry", "name": "벚꽃", "colors": { "A": "#F5A3B8", "B": "#EB6E9D" } },
  { "id": "cherry-dots", "name": "벚꽃 물방울", "colors": { "A": "#F5A3B8" }, "print": { "kind": "dots", "colors": { "A": "#FBD0DC" } } }
]
```

- `colors`: 바뀌는 색 글자만 적는다. 앞모습, 뒷모습, 뒤집기에 똑같이 쓴다. 그림, 크기, 기준점은 바뀌지 않는다.
- `print`: 선택. 무늬. 그 자리의 글자가 `print.colors`에 있고 무늬 칸이면 `print.colors`의 색으로 칠한다. `x`, `y`는 뒤집기 전 그림의 칸이다.
  - `dots`: `(x%6<2 && y%6<2) || ((x+3)%6<2 && (y+3)%6<2)`
  - `stripe`: `x%6<2`
  - `check`: `(x%6<2) != (y%6<2)`
- 천과 칠의 `id`는 물건끼리 같다: `cherry` 벚꽃, `sky` 하늘, `mint` 민트, `lemon` 레몬, `lilac` 라일락, `cream` 크림, `berry` 딸기, `forest` 숲, `night` 밤하늘, `peach` 살구. 나무는 `white-wood`, `dark-wood`다. 같은 `id`로 모으면 방 하나의 색이 맞는다.
- 동물은 털 색을 쓴다: `snow`, `ink`, `ash`, `choco`, `butter`, `ginger`와 상상 속의 색 `blue`, `pink`, `violet`, `yellow`, `green`, `orange`.
- 물, 불, 잎, 음식, 화면처럼 제 색이 뜻인 곳은 바꾸지 않는다. 물건 전체가 그런 것(음식, 소방차, 액자 그림)에는 스타일이 없다. 맛이 여럿인 단 과자(`macaron`, `lollipop`, `cupcakes`)는 예외다.
- `swap` 짝은 두 글자를 함께 바꾼다. 한쪽만 바꾸면 돌릴 때 색이 옆면으로 옮겨 간다(점검 도구가 잡는다). 테두리 색은 바꾸지 않는다.
- 스타일이 있는 물건의 첫 이름에는 색을 적지 않는다.
- 스타일은 등급이 아니다. 스타일마다 값이나 확률을 다르게 두지 않는다. 정하는 곳은 #715다.
- 스타일을 입힌 방은 미리보기의 `--scene "이름:sofa/cherry@2,1"`로 본다.

### 돌리기

대표 결정(12-26 "둘다추천대로"): 앞뒤가 있는 가구만 네 방향으로 돌린다.

| 방향 | 그림 |
|---|---|
| 0 | `rows` |
| 1 | `rows`를 좌우로 뒤집고 `swap`의 색을 바꾼다 |
| 2 | `back`의 `rows` |
| 3 | `back`의 `rows`를 좌우로 뒤집고 `swap`의 색을 바꾼다 |

- 방향 값이 1 커지면 90도 돈다. 3 다음은 0이다. `flip` 물건은 0과 1만 있다.
- 도는 쪽은 `faces`마다 반대다. 앞이 보는 쪽이 `left`는 왼쪽 아래 → 오른쪽 아래 → 오른쪽 위 → 왼쪽 위로, `right`는 오른쪽 아래 → 왼쪽 아래 → 왼쪽 위 → 오른쪽 위로 바뀐다. 모두 같은 쪽으로 돌리려면 `right`에서는 1씩 뺀다.
- `swap`이 없는 물건은 뒤집으면 밝은 면도 함께 뒤집힌다. 작은 물건, `lamp-arc`, `easel`, `play-tent`, 그리고 오른쪽 면을 밝게 그린 `dresser-mint`, `fireplace`, `shelf-wood`가 아닌 책장이 그렇다.
- 뒤집은 그림의 기준점 x는 폭에서 기준점 x를 뺀 값이다. `glow`의 `at`도 같다.
- 방향 1과 3에서는 `footprint`의 두 수를 바꾼다.
- 방향 2와 3에서는 `glow`를 그리지 않는다. 불이 앞을 본다(`fireplace`).
- 러그, 벽 물건, 창밖 풍경, 방 바탕은 돌리지 않는다. 벽 물건은 왼쪽 벽에 걸 때만 뒤집는다.
- 앞뒤가 있는 새 가구는 뒷모습을 함께 그린다.
- 미리보기의 `--scene`에서 `sofa@3,4.9~2`처럼 방향을 적는다.

### 크기

방 안에서 서로 크기가 맞아야 한다(대표 12-26 "어떤 건 작게 어떤건 크게 어떤건 중간"). 새 물건은 미리보기의 `--sizes`로 의자 옆에 세워 보고 정한다.

| 크기 | 칸(폭×높이) | 보기 |
|---|---|---|
| 작게 | 26×28까지 | 토끼, 강아지, 곰 인형, 탁자 위 물건. 탁자 위 물건은 22×24칸까지다 |
| 중간 | 50×55까지 | 의자(26×43), 안락의자, 큰 화분, 앵무새 횃대, 고양이 방석 |
| 크게 | 80×66까지 | 책장, 침대, 놀이 텐트, 스탠드 |

동물은 무리마다 폭의 상한을 둔다(대표 12-27 "꿀벌의 크기가 너무 큼"). 실제 비율대로 줄이지는 않는다. 상한보다 작은 것은 괜찮다.

| 무리 | 폭 |
|---|---|
| 벌레(`bee`, `ladybug`) | 22칸까지. 강아지(23칸)보다 작다 |
| 손에 올리는 것(`pufferfish`, `hermit-crab`, `crab`) | 31칸까지 |
| 안을 수 있는 것(`rooster`, `skunk`, `beaver`, `pelican`) | 43칸까지 |
| 사람만 한 것과 더 큰 것(`leopard`, `elephant`, `moose`) | 70칸까지 |

점검 도구는 탁자 위 22×24칸, 바닥 80×66칸, 러그 120×60칸을 넘는 물건을 잡는다.

## 방 바탕 값

| 값 | 뜻 |
|---|---|
| `part` | `wallpaper` 벽지, `flooring` 바닥, `curtain` 커튼 |

- 벽지: 정면에서 본 한 폭이다. 높이는 63칸이고 옆으로 되풀이한다. 방 구석에서 시작해 두 벽으로 펴고, 오른쪽 벽은 8% 어둡게 칠한다. 허리 판벽도 이 그림에 있다. 무늬와 판벽 홈의 간격은 폭을 나누는 수로 해서 이음매가 보이지 않게 한다.
- 바닥: 위에서 본 한 폭이다. 방 바닥 한 칸이 15칸이고, 바닥 전체는 90×90칸이다. 크기는 90을 나누는 수다.
- 벽지와 바닥에는 빈 칸과 `anchor`가 없다.
- 커튼: 봉과 양쪽 천을 오른쪽 벽 기울기로 눕힌 그림이다. `anchor`는 창의 가운데다.

## 시즌 오브제 값

| 값 | 뜻 |
|---|---|
| `method` | 오브제의 모양을 가르는 말: `hang` 걸기, `stick` 꽂기, `put` 담기. 사람이 놓이는 곳은 이 값과 상관없다 |
| `axis` | 구역을 나누는 방향: `v` 세로, `h` 가로 |
| `zones` | `past` 지난날, `now` 오늘, `next` 다가올 날. `rect`는 `[x0, y0, x1, y1)`. 나누는 방향으로 16칸 이상이다 |
| `states` | `empty` 처음, `before` 공개 전, `after` 공개 후. `rows` 위에 덮는 덧그림 목록이다. 덧그림의 `.`은 그대로, `_`는 지우기다 |
| `backdrop` | 이 오브제의 마당 배경 `id` |
| `keepsake` | 기념품 그림. `size`, `anchor`, `rows`를 가진다. 390 폭 방에서 칸 하나는 2px이다 |

- 그림은 64×72칸이다. 바닥 기준점은 `[32, 67]`이다.
- 오브제 위에는 사람도 얼굴도 얹지 않는다. 사람은 공개 전과 후 모두 오브제 앞 바닥에 선다(대표 12-26 "배경이랑 얼굴이랑 확실하게 구분되는 형태로", "앞에 세워놓고 오브제 누르거나 다른 거 눌러서 전체 볼 수 있는 방향이 좋을듯"). 앞 결정 "얼굴을 오브제에 단다"를 덮는다.
- 열 명까지 선다. 5명까지는 한 줄(발 y 132), 6명부터는 두 줄(발 y 123, 139)이다. 가로 간격은 390 폭에서 74.4px이다. y는 배경 그림의 값이다.
- 열 명을 넘을 때 누가 서는지와 내 표시는 아직 정하지 않았다. #738에서 정한다. 추천은 나와 섞은 아홉 명이다.
- 사람 둘레에 반 칸 폭의 밝은 선(`#FFF9EE`)을 두른다.
- 공개 후에는 인원과 상관없이 "함께한 N명" 팻말을 사람 아래(y 142)에 둔다. 공개 전에는 팻말이 없다. 사람 수는 공개 후에만 보인다.
- 누르는 곳은 앱에 이미 있는 길을 쓴다(`docs/design/flows/07-after-reveal.md` "누르는 곳 → 결과"). 오브제 → 읽기 시트 [질문], 팻말 → 읽기 시트 [함께한 사람], 사람 → 이름표, 한 번 더 누르면 그 사람의 답. 공개 전에 오브제를 누르면 질문 시트가 열린다.
- 화면은 배경의 y 150이 아래 끝이 되게 놓는다. 390×768에서는 칸 하나가 6px, 390×664에서는 5px이다. 그 밖의 높이는 #738에서 정한다.
- 화면은 빈 자리, 남은 자리의 개수, 진행 막대를 그리지 않는다. 선반이나 유리병처럼 담는 오브제는 공개 후 그림에 담긴 물건을 그린다.

## 마당 배경 값

| 값 | 뜻 |
|---|---|
| `after` | 공개 후에 바뀌는 색. 글자 → `#RRGGBB`. 공개 후에도 `rows`는 그대로다 |

- 크기는 130×160칸, 기준점은 `[65, 104]`이다. 오브제의 바닥 기준점을 여기에 놓는다. 앱 마당(130×96칸)의 y는 이 그림의 y에서 24를 뺀 값이다.
- 빈 칸이 없다. 화면이 이 그림보다 길면 첫 줄과 마지막 줄의 색으로 잇는다.
- 390 폭에서는 가운데 65칸(x 32~97)만 보인다. 중요한 그림은 이 안에 둔다.
- 위 34줄에는 마당 머리의 흰 글씨가 놓인다. 줄마다 가장 넓은 색은 흰 글씨와 대비가 4.5 이상이다. 구름, 달처럼 작은 그림은 이 값을 넘길 수 있다. 앱의 글씨에는 어두운 그림자가 있다.
- 배경에는 진한 테두리를 그리지 않는다. 오브제가 앞에 보인다.
- 사람이 서는 바닥(y 107부터 아래 전부)은 줄마다 한 색이다. 꽃, 낙엽, 돌 틈의 세로줄을 두지 않는다. 점검 도구가 본다. 이 경계에 걸치는 물건은 자르지 않고 통째로 빼거나 위로 옮긴다. 오브제의 그림자만 y 106에서 끝난다.
- 시즌 이름 자리(x 30~63, y 5~32)에 달, 구름, 별을 두지 않는다. 산과 창틀은 지나갈 수 있다. 이 자리에서 옮긴 것은 x 68부터 둔다. 이 규칙은 눈으로 본다.
- 트리의 마당은 지금 앱의 눈밭 그대로다. 이 폴더에 없다.

## 점검과 미리보기

```
python design/tools/objects_check.py              # 오류 0이어야 한다
python design/tools/objects_check.py --self-test  # 일부러 틀린 파일을 잡는지
python design/tools/objects_preview.py -o /tmp/objects.html
python design/tools/objects_preview.py -o /tmp/blind.html --blind  # 이름 없이(알아보기 검사)
```

알아보기 검사는 그림을 본 적 없는 검수자에게 맡긴다. 맡기는 글에 정답, 이름, 지난 검수에서 어떻게 읽혔는지를 적지 않는다. 정답은 답을 받은 뒤 PM이나 designer가 맞춰 본다.

미리보기 HTML과 PNG는 커밋하지 않는다. 대표에게는 비공개 artifact로 보인다.

## 목록

한 줄에 하나씩 적는다. 새 묶음은 그 묶음의 절에 적는다.

이미 다른 곳에 있는 것: 트리(앱), 선물 상자(방 그림 `room-art.ts`).

### 묶음 1 (2026-12-26)

- `cake` 생일 케이크 — 꽂기. 공개 후 초에 불이 켜진다
- `jar` 체크 뚜껑 유리병 — 담기. 공개 후 뚜껑 천이 열린다
- `clothesline` 빨랫줄 — 걸기. 공개 전 새 한 마리, 공개 후 두 마리
- `chair-red` 빨간 방석 의자 — 가구
- `floor-lamp` 노란 갓 스탠드 — 조명
- `leaf-plant` 넓은 잎 화분 — 작은 소품
- `radio-cream` 크림색 라디오 — 작은 소품, 탁자 위
- `picture-lake` 호수 액자 — 벽 장식
- `rug-stripe` 술 달린 줄무늬 러그 — 바닥
- `book-stack` 읽던 책 더미 — 작은 소품
- `blanket-rack` 담요 걸이 — 가구
- `wall-clock` 둥근 벽시계 — 벽 장식
- `cat-cushion` 낮잠 고양이 방석 — 동물 친구

### 묶음 2 (2026-12-26)

- `flowerpot` 봄 화분 — 꽂기. 공개 후 꽃봉오리가 핀다
- `mailbox` 빨간 우체통 — 담기. 공개 후 안에 불이 켜지고 옆 깃발이 올라간다
- `window-sea` 여름 바다 창 — 창밖 풍경
- `window-cherry` 벚꽃 창 — 창밖 풍경
- `puppy` 앉은 강아지 — 동물 친구
- `goldfish-bowl` 금붕어 어항 — 동물 친구, 탁자 위
- `flag-garland` 알록달록 깃발 줄 — 벽 장식
- `guitar` 통기타 — 작은 소품
- `lantern` 캠핑 랜턴 — 조명, 탁자 위
- `armchair` 민트 안락의자 — 가구
- `record-player` 뚜껑 열린 턴테이블 — 작은 소품, 탁자 위
- `teddy` 리본 곰 인형 — 작은 소품

### 묶음 3 (2026-12-26)

- `cherry-tree` 벚나무 — 걸기. 공개 후 꽃이 환해지고 꽃잎이 날린다
- `sandcastle` 여름 모래성 — 꽂기. 공개 후 꼭대기에 깃발이 서고 물이 들어온다
- `harvest-shelf` 가을걷이 선반 — 담기. 공개 후 안에 불이 켜지고 단풍잎이 날린다
- `window-maple` 단풍 창 — 창밖 풍경
- `window-city` 도시 야경 창 — 창밖 풍경
- `bunny` 당근 든 토끼 — 동물 친구
- `rug-flower` 분홍 꽃 러그 — 바닥
- `moon-lamp` 초승달 조명 — 조명, 탁자 위
- `world-map` 세계 지도 — 벽 장식
- `play-tent` 줄무늬 텐트 — 가구
- `typewriter` 민트 타자기 — 작은 소품, 탁자 위
- `globe` 지구본 — 작은 소품, 탁자 위
- `cactus` 꽃 핀 선인장 — 작은 소품

### 묶음 4 (2026-12-26)

- `snowman` 목도리 눈사람 — 꽂기. 공개 후 모자를 쓰고 팔을 든다
- `hot-air-balloon` 열기구 — 걸기. 공개 후 불이 켜지고 구름이 뜬다
- `window-rain` 비 오는 창 — 창밖 풍경
- `bed` 별무늬 이불 침대 — 가구
- `parrot` 횃대 위 앵무새 — 동물 친구
- `string-lights` 알전구 줄 — 조명, 벽
- `cassette-player` 분홍 카세트 — 작은 소품, 탁자 위
- `teapot` 파란 찻주전자 — 작은 소품, 탁자 위
- `snow-globe` 작은 집 스노볼 — 작은 소품, 탁자 위
- `telescope` 별 보는 망원경 — 작은 소품
- `rug-heart` 하트 러그 — 바닥
- `star-poster` 별자리 포스터 — 벽 장식

### 묶음 5 (2026-12-26): 방 바탕과 기본 가구 자리

- `wallpaper-star` 별밤 벽지 — 벽지
- `wallpaper-mint` 민트 줄무늬 벽지 — 벽지
- `wallpaper-flower` 분홍 꽃 벽지 — 벽지
- `flooring-check` 민트 타일 바닥 — 바닥
- `flooring-grass` 풀밭 바닥 — 바닥
- `curtain-sky` 하늘색 땡땡이 커튼 — 커튼
- `shelf-white` 하얀 책장 — 책장 자리
- `table-round` 체크 식탁보 둥근 상 — 상 자리
- `cushion-cloud` 구름 방석 — 방석 자리
- `cushion-strawberry` 딸기 방석 — 방석 자리

### 묶음 6 (2026-12-26)

- `train` 칙칙폭폭 기차 — 담기. 가로로 세 칸. 공개 후 창에 불이 켜지고 연기가 난다
- `lighthouse` 바닷가 등대 — 걸기. 공개 후 불빛이 양쪽으로 나간다
- `wallpaper-brick` 붉은 벽돌 벽지 — 벽지
- `flooring-oak` 밝은 나무 바닥 — 바닥
- `window-aurora` 오로라 창 — 창밖 풍경
- `table-log` 통나무 상 — 상 자리
- `cushion-donut` 도넛 방석 — 방석 자리
- `dresser-mint` 민트 서랍장 — 가구
- `hedgehog` 꼬마 고슴도치 — 동물 친구
- `mushroom-lamp` 버섯 조명 — 조명, 탁자 위
- `wall-shelf` 작은 벽 선반 — 벽 장식
- `umbrella-stand` 우산꽂이 — 작은 소품

### 묶음 7 (2026-12-26)

- `sailboat` 돛단배 — 걸기. 공개 후 해가 뜨고 깃발이 오른다
- `suitcase` 여행 가방 — 담기. 가로로 세 칸. 공개 후 가방이 열린다
- `wallpaper-tartan` 초록 격자 벽지 — 벽지
- `curtain-forest` 숲색 점무늬 커튼 — 커튼
- `window-village` 눈 오는 마을 창 — 창밖 풍경
- `rug-star` 별 러그 — 바닥
- `fireplace` 벽돌 벽난로 — 가구, 불빛
- `piano` 갈색 피아노 — 가구
- `penguin` 목도리 펭귄 — 동물 친구
- `camera-film` 필름 카메라 — 작은 소품, 탁자 위
- `picnic-basket` 소풍 바구니 — 작은 소품
- `mirror-round` 금테 거울 — 벽 장식

### 묶음 8 (2026-12-26)

- `clock-tower` 광장 시계탑 — 걸기. 공개 후 열두 시가 되고 폭죽이 터진다
- `bell` 리본 종 — 걸기. 공개 후 종이 울린다
- `wallpaper-cloud` 구름 벽지 — 벽지
- `flooring-carpet` 분홍 카펫 바닥 — 바닥
- `window-meadow` 꽃밭 창 — 창밖 풍경
- `shelf-toys` 장난감 책장 — 책장 자리
- `beanbag` 파란 빈백 — 가구
- `turtle` 느긋한 거북이 — 동물 친구
- `desk-fan` 민트 선풍기 — 작은 소품, 탁자 위
- `calendar` 벽걸이 달력 — 벽 장식
- `skateboard` 파란 스케이트보드 — 작은 소품
- `basketball` 농구공 — 작은 소품

### 묶음 9 (2026-12-26)

- `igloo` 눈 이글루 — 꽂기. 공개 후 안에 모닥불이 켜지고 깃발이 선다
- `popup-book` 성이 솟는 팝업 책 — 담기. 공개 후 책 위로 성이 솟는다
- `wallpaper-forest` 숲속 벽지 — 벽지
- `flooring-stone` 둥근 돌바닥 — 바닥
- `window-skyline` 낮 도시 창 — 창밖 풍경
- `table-blanket` 이불 덮은 상 — 상 자리
- `cushion-moon` 초승달 방석 — 방석 자리
- `terrarium` 유리병 정원 — 작은 소품, 탁자 위
- `owl` 꾸벅 부엉이 — 동물 친구, 탁자 위
- `laundry-basket` 빨래 바구니 — 작은 소품
- `balloons` 풍선 세 개 — 작은 소품
- `wall-lamp` 갓 달린 벽등 — 조명, 벽

### 묶음 10 (2026-12-26)

- `carousel` 빙글빙글 회전목마 — 걸기. 공개 후 전구가 켜지고 목마가 오르내린다
- `kite` 바람 부는 날의 연 — 걸기. 공개 후 구름 사이로 날고 꼬리가 바람에 날린다
- `wallpaper-lemon` 레몬 벽지 — 벽지
- `flooring-tile` 파란 무늬 타일 바닥 — 바닥
- `window-mountain` 눈 덮인 산 창 — 창밖 풍경
- `shelf-plants` 화분 선반 — 책장 자리
- `cushion-watermelon` 수박 방석 — 방석 자리
- `rocking-chair` 초록 방석 흔들의자 — 가구
- `fox` 잠든 여우 — 동물 친구
- `candle` 작은 촛불 — 조명, 탁자 위
- `easel` 그림 이젤 — 작은 소품
- `gumball` 알록달록 껌볼 기계 — 작은 소품

### 묶음 11 (2026-12-26)

- `teacup` 김이 나는 찻잔 — 담기. 공개 후 김과 하트가 오른다
- `umbrella` 비 갠 날의 우산 — 걸기. 공개 후 반짝인다. 무지개는 마당 배경 `after-rain`에 뜬다
- `wallpaper-wave` 파도 무늬 벽지 — 벽지
- `flooring-herringbone` 빗살 나무 바닥 — 바닥
- `curtain-gingham` 분홍 체크 커튼 — 커튼
- `window-sunset` 노을 바다 창 — 창밖 풍경
- `table-drum` 빨간 북 상 — 상 자리
- `coat-rack` 외투 걸린 옷걸이 — 가구
- `duck` 아장아장 아기 오리 — 동물 친구
- `cuckoo-clock` 뻐꾸기시계 — 벽 장식
- `sewing-machine` 민트 재봉틀 — 작은 소품, 탁자 위
- `tulip-vase` 튤립 꽃병 — 작은 소품, 탁자 위

### 묶음 12 (2026-12-26)

- `rocket` 별로 떠나는 로켓 — 걸기. 공개 후 창에 불이 켜지고 불꽃을 뿜는다
- `whale` 물 뿜는 고래 — 걸기. 공개 후 물을 뿜는다
- `wallpaper-space` 우주 벽지 — 벽지
- `flooring-tatami` 초록 돗자리 바닥 — 바닥
- `window-meteor` 별똥별 창 — 창밖 풍경
- `shelf-house` 인형 집 책장 — 책장 자리
- `cushion-star` 별 방석 — 방석 자리
- `sunflower` 해바라기 화분 — 작은 소품
- `frog` 웃는 개구리 — 동물 친구
- `xylophone` 무지개 실로폰 — 작은 소품
- `lava-lamp` 분홍 라바 램프 — 조명, 탁자 위
- `photo-string` 집게로 건 사진 줄 — 벽 장식

### 묶음 13 (2026-12-26)

- `memory-chest` 추억 상자 — 담기. 닫혀 있을 때도 뚜껑이 조금 들려 있다(잠긴 모양이 아니다). 공개 후 활짝 열리고 편지와 별이 보인다
- `pumpkin-house` 가을 호박 집 — 걸기. 공개 후 창과 문 앞 등불에 불이 켜지고 단풍잎이 날린다
- `wallpaper-cherry` 체리 벽지 — 벽지
- `flooring-terrazzo` 알록달록 조각돌 바닥 — 바닥
- `curtain-night` 별밤 커튼 — 커튼
- `window-jungle` 폭포 정글 창 — 창밖 풍경
- `stool-mushroom` 버섯 의자 — 가구
- `fawn` 아기 사슴 — 동물 친구
- `toaster` 빵 굽는 토스터 — 작은 소품, 탁자 위
- `watering-can` 파란 물뿌리개 — 작은 소품
- `hanging-plant` 벽에 거는 화분 — 벽 장식
- `pennant` 별 삼각 깃발 — 벽 장식

### 묶음 14 (2026-12-26)

- `backpack` 새 학기 책가방 — 담기. 공개 후 덮개가 열리고 공책과 연필이 보인다
- `submarine` 바다 여행 잠수함 — 걸기. 공개 후 창에 불이 켜지고 물방울과 물고기가 보인다
- `wallpaper-dot` 알록달록 물방울 벽지 — 벽지
- `flooring-brick` 붉은 벽돌길 바닥 — 바닥
- `window-field` 가을 들판 창 — 창밖 풍경
- `table-cookie` 초코칩 쿠키 상 — 상 자리
- `cushion-flower` 분홍 꽃 방석 — 방석 자리
- `fridge` 민트 냉장고 — 가구
- `hamster` 해바라기씨 든 햄스터 — 동물 친구
- `tv-retro` 다리 달린 옛날 텔레비전 — 작은 소품
- `pancakes` 버터 올린 팬케이크 — 작은 소품, 탁자 위
- `dream-catcher` 깃털 드림캐처 — 벽 장식

### 묶음 15 (2026-12-26): 가운데를 채우는 큰 물건과 기본 물건

- `birdhouse` 새 소식 새집 — 걸기. 공개 후 새들이 찾아오고 노래한다
- `cable-car` 눈 구경 케이블카 — 걸기. 공개 후 창에 불이 켜지고 탄 사람이 보인다
- `campfire` 타닥타닥 모닥불 — 조명, 바닥
- `pond` 잉어 노는 연못 — 러그 자리
- `rug-round` 파란 동그라미 큰 러그 — 러그 자리
- `toy-railway` 칙칙폭폭 장난감 기찻길 — 작은 소품
- `sofa` 민트 소파 — 가구
- `bathtub` 거품 욕조 — 가구
- `ball-pit` 알록달록 볼풀 — 가구
- `aquarium` 열대어 수조 — 가구
- `bonsai` 작은 소나무 분재 — 작은 소품, 탁자 위
- `wreath` 리본 단 리스 — 벽 장식

새 방에 처음 놓여 있는 것(대표 12-26 "그것들 모두 물품 리스트 중 하나일 뿐이야"). `room-art.ts`의 그림을 보고 칸 그림으로 다시 그렸다. 구도와 자리는 같고 색, 그림자, 책 배열, 커튼 주름은 조금 다르다:

- `rug-check` 빨간 체크 러그 — 러그 자리
- `shelf-wood` 나무 책장 — 책장 자리
- `cushion-gold` 노란 방석 — 방석 자리
- `table-wood` 낮은 나무 상 — 상 자리
- `mug` 김 나는 머그 — 작은 소품, 탁자 위
- `wallpaper-cream` 크림색 벽지와 초록 판벽 — 벽지
- `flooring-wood` 갈색 나무 바닥 — 바닥
- `curtain-red` 빨간 커튼 — 커튼

### 묶음 16 (2026-12-26): 마당 배경과 얼굴 자리

시즌 오브제 30개 모두에 `backdrop`을 넣었다. 괄호는 이 배경을 쓰는 오브제다. 뒤 묶음의 오브제는 그 묶음의 절에 적는다. 이때 넣은 얼굴 자리(`seats`)는 묶음 23에서 없앴다.

- `after-rain` 비 갠 뒤 — 공개 후 비가 그치고 무지개가 뜬다 (`umbrella`)
- `autumn-field` 가을 들녘 — 공개 후 달과 노을이 밝아진다 (`harvest-shelf`, `pumpkin-house`)
- `beach` 노을 지는 바닷가 — 공개 후 물결이 노을빛으로 반짝인다 (`lighthouse`, `sandcastle`)
- `desk` 창가 책상 — 공개 후 달이 밝아지고 방이 환해진다 (`jar`, `memory-chest`, `popup-book`, `teacup`)
- `festival` 축제 밤 — 공개 후 불꽃이 터진다 (`cake`, `carousel`)
- `harbor` 나루터 — 공개 후 물결이 반짝인다 (`sailboat`, `whale`)
- `moon` 달 위 — 공개 후 하늘이 밝은 보랏빛이 된다 (`rocket`)
- `snow-mountain` 눈 덮인 산 — 공개 후 하늘이 밝아진다 (`bell`, `cable-car`, `igloo`, `snowman`)
- `spring-field` 꽃 핀 들판 — 공개 후 땅에 가까운 하늘이 따뜻한 색이 된다 (`birdhouse`, `cherry-tree`, `flowerpot`)
- `town` 작은 마을 — 공개 후 창에 불이 켜진다 (`backpack`, `clock-tower`, `mailbox`, `suitcase`, `train`)
- `undersea` 바닷속 산호밭 — 공개 후 햇살과 물방울이 밝아진다 (`submarine`)
- `windy-hill` 바람 부는 언덕 — 공개 후 땅에 가까운 하늘이 따뜻한 색이 된다 (`clothesline`, `hot-air-balloon`, `kite`)

### 묶음 17 (2026-12-26): 돌리기

새 물건은 없다. 있던 물건에 돌리는 법을 넣었다.

- 네 방향 18개(뒷모습을 새로 그림): `aquarium`, `armchair`, `bed`, `chair-red`, `dresser-mint`, `easel`, `fireplace`, `fridge`, `piano`, `play-tent`, `rocking-chair`, `shelf-house`, `shelf-plants`, `shelf-toys`, `shelf-white`, `shelf-wood`, `sofa`, `tv-retro`
- 좌우만 41개: `bathtub`, `beanbag`, `blanket-rack`, `book-stack`, `bunny`, `camera-film`, `cassette-player`, `cat-cushion`, `coat-rack`, `cushion-moon`, `desk-fan`, `duck`, `fawn`, `floor-lamp`, `fox`, `frog`, `globe`, `goldfish-bowl`, `guitar`, `hamster`, `hedgehog`, `moon-lamp`, `mug`, `owl`, `parrot`, `penguin`, `picnic-basket`, `puppy`, `radio-cream`, `record-player`, `sewing-machine`, `skateboard`, `teapot`, `teddy`, `telescope`, `toaster`, `toy-railway`, `turtle`, `typewriter`, `watering-can`, `xylophone`
- 돌리지 않는 바닥·탁자 물건 33개: `ball-pit`, `balloons`, `basketball`, `bonsai`, `cactus`, `campfire`, `candle`, `cushion-cloud`, `cushion-donut`, `cushion-flower`, `cushion-gold`, `cushion-star`, `cushion-strawberry`, `cushion-watermelon`, `gumball`, `lantern`, `laundry-basket`, `lava-lamp`, `leaf-plant`, `mushroom-lamp`, `pancakes`, `snow-globe`, `stool-mushroom`, `sunflower`, `table-blanket`, `table-cookie`, `table-drum`, `table-log`, `table-round`, `table-wood`, `terrarium`, `tulip-vase`, `umbrella-stand`
- 앞모습도 다시 그린 것: `tv-retro`, `easel`. 정면 그림이던 것을 방 기울기에 맞췄다

### 묶음 18 (2026-12-26)

- `ferris-wheel` 반짝이는 관람차 — 걸기. 가로로 세 칸. 공개 후 바퀴가 환해지고 칸 창에 불이 켜진다 (배경 `festival`)
- `gingerbread-house` 달콤한 과자 집 — 꽂기. 공개 후 창에 불이 켜지고 굴뚝에서 하트가 나온다 (배경 `snow-mountain`)
- `tree-house` 나무 위의 집 — 걸기. 공개 후 창에 불이 켜지고, 전구 줄이 걸리고, 부엉이가 온다
- `firefly-forest` 반딧불 숲 — 마당 배경. 공개 후 하늘이 조금 밝아지고 반딧불이 켜진다 (`tree-house`)
- `wardrobe` 문 열린 옷장 — 가구, 네 방향
- `writing-desk` 스탠드 놓인 책상 — 가구, 네 방향
- `oven` 빵 굽는 오븐 — 가구, 네 방향
- `garden-bench` 하얀 정원 벤치 — 가구, 네 방향
- `sheep` 뭉게뭉게 양 — 동물 친구, 좌우만
- `squirrel` 도토리 든 다람쥐 — 동물 친구, 좌우만
- `popcorn-cart` 팝콘 수레 — 작은 소품, 좌우만
- `matryoshka` 언니 동생 마트료시카 — 작은 소품, 탁자 위
- `wallpaper-snowflake` 눈꽃 벽지 — 벽지
- `flooring-leaves` 낙엽 깔린 바닥 — 바닥
- 고친 것: `piano`. 뒤에서도 알아보게 위에 악보를 세웠다. 마당 배경에서 시즌 이름의 글자와 겹치던 밝은 점을 지웠다

### 묶음 19 (2026-12-26)

- `rabbit-mortar` 달토끼 떡방아 — 꽂기. 가로로 세 칸. 공개 후 떡이 부풀고 절굿공이가 둘이 된다 (배경 `moon`)
- `pearl-clam` 진주 품은 조개 — 담기. 공개 후 조개가 열리고 진주가 보인다 (배경 `undersea`)
- `rain-boots` 비 갠 날 장화 — 담기. 가로로 세 칸. 공개 후 장화에 꽃이 피고 달팽이가 온다 (배경 `after-rain`)
- `vanity` 둥근 거울 화장대 — 가구, 네 방향
- `arcade` 동네 오락기 — 가구, 네 방향
- `washing-machine` 빙글빙글 세탁기 — 가구, 네 방향
- `koala` 잎사귀 든 코알라 — 동물 친구, 좌우만
- `seal` 공 올린 물개 — 동물 친구, 좌우만
- `sled` 선물 실은 눈썰매 — 작은 소품, 좌우만
- `cupcakes` 딸기 올린 컵케이크 — 작은 소품, 탁자 위
- `music-box` 춤추는 오르골 — 작은 소품, 탁자 위
- `wallpaper-bubble` 보글보글 거품 벽지 — 벽지
- `flooring-cloud` 구름 위 바닥 — 바닥
- 고친 것: 배경 `undersea`의 빛줄기와 `after-rain`의 왼쪽 구름. 시즌 이름과 겹치지 않게 했다

### 묶음 20 (2026-12-26)

- `camping-tent` 숲속 캠핑 텐트 — 걸기. 가로로 세 칸. 공개 후 문이 열리고 안에 랜턴이 켜진다 (배경 `firefly-forest`)
- `message-bottle` 바다에서 온 유리병 편지 — 담기. 공개 후 편지가 펼쳐지고 병 안에 돛단배가 뜬다 (배경 `beach`)
- `scarecrow` 가을 들판 허수아비 — 꽂기. 공개 후 까마귀 두 마리가 앉고 모자에 꽃이 핀다 (배경 `autumn-field`)
- `kitchen-sink` 설거지 끝난 싱크대 — 가구, 네 방향
- `dog-house` 빨간 지붕 강아지 집 — 가구, 네 방향
- `wood-stove` 주전자 올린 난로 — 조명, 네 방향
- `panda` 대나무 든 판다 — 동물 친구, 좌우만
- `cat-tower` 고양이 올라간 캣타워 — 동물 친구, 좌우만
- `cork-board` 쪽지 붙인 코르크판 — 벽 장식
- `wallpaper-rainbow` 꼬마 무지개 벽지 — 벽지
- `flooring-sand` 모래사장 바닥 — 바닥
- 고친 것: `rabbit-mortar`(공개 후)와 `pearl-clam`(기념품)

### 묶음 21 (2026-12-26)

- `windmill` 꽃 언덕 풍차 — 걸기. 세로로 세 칸. 공개 후 날개가 돌아가 있고 문과 창에 불이 켜지고 튤립이 핀다 (배경 `spring-field`)
- `camper-van` 여행 떠나는 캠핑카 — 담기. 가로로 세 칸. 공개 후 지붕과 차양과 문이 열린다 (배경 `beach`)
- `bungeoppang-cart` 겨울 골목 붕어빵 수레 — 담기. 공개 후 붕어빵이 구워져 나오고 등이 켜진다 (배경 `town`)
- `bunk-bed` 비밀 이야기 이층 침대 — 가구, 네 방향
- `vending-machine` 시원한 음료 자판기 — 가구, 네 방향
- `computer-desk` 밤샘 컴퓨터 책상 — 가구, 네 방향
- `capybara` 귤 얹은 카피바라 — 동물 친구, 좌우만
- `raccoon` 군고구마 든 너구리 — 동물 친구, 좌우만
- `gimbap` 소풍 날 김밥 한 줄 — 작은 소품, 탁자 위
- `hourglass` 천천히 흐르는 모래시계 — 작은 소품, 탁자 위
- `photo-strip` 둘이 찍은 네 컷 사진 — 벽 장식
- `wallpaper-strawberry` 딸기밭 벽지 — 벽지
- `flooring-snow` 눈꽃 내린 눈밭 바닥 — 바닥
- 뺀 것: `lunch-box`(묶음 20). 작은 그림에서 알아보지 못했다
- 고친 것: `pearl-clam`(기념품), 배경 `spring-field`(시즌 이름 위의 꽃잎)

### 묶음 22 (2026-12-26)

- `observatory` 별 보는 천문대 — 걸기. 세로로 세 칸. 공개 후 지붕이 열리고 망원경이 나온다. 창과 문에 불이 켜진다 (배경 `firefly-forest`)
- `bingsu` 한여름 팥빙수 — 꽂기. 공개 후 아이스크림과 과일이 올라가고 숟가락이 꽂힌다 (배경 `windy-hill`)
- `persimmon-eaves` 곶감 말리는 처마 — 걸기. 가로로 세 칸. 공개 후 감이 곶감 색으로 익고 문에 불이 켜지고 양쪽에 등이 걸린다 (배경 `autumn-field`)
- `photo-booth` 깜짝 즉석 사진 부스 — 가구, 네 방향
- `shoe-rack` 현관 앞 신발장 — 가구, 네 방향
- `treasure-trunk` 옛날 물건 담은 나무 궤 — 가구, 네 방향
- `cat-loaf` 식빵 굽는 고양이 — 동물 친구, 좌우만
- `alpaca` 목도리 두른 알파카 — 동물 친구, 좌우만
- `puzzle-cube` 아직 못 맞춘 큐브 — 작은 소품, 탁자 위
- `pressed-flowers` 책갈피에 말린 꽃 액자 — 벽 장식
- `wallpaper-paw` 고양이 발자국 벽지 — 벽지
- `flooring-galaxy` 별이 깔린 밤하늘 바닥 — 바닥
- 고친 것: `gimbap`, `photo-strip`, `flooring-snow`(묶음 21), `pearl-clam`(기념품)

### 묶음 23 (2026-12-26): 사람은 오브제 앞에 선다

새 그림은 없다. 시즌 오브제 45개와 마당 배경 13개를 새 규칙에 맞췄다.

- 시즌 오브제에서 `seats`를, `shared.json`에서 얼굴 틀을 없앴다.
- 마당 배경 13개에서 사람이 서는 바닥의 무늬를 폭 전체에서 비웠다. 꽃, 호박, 종이, 웅덩이, 부두 말뚝처럼 바닥에 있던 물건도 뺐다. 시즌 이름 자리의 달, 구름, 지구는 오른쪽으로 옮기고 별과 꽃잎은 지웠다. `after-rain`의 무지개는 15줄 내려 다시 그렸다. `undersea`의 왼쪽 빛줄기 둘, 물고기 둘, 위쪽 물방울 셋과 `festival`의 맨 위 깃발 줄, 왼쪽 불꽃 둘은 뺐다.
- 얼굴이 빠져 비어 보이는 네 오브제의 공개 후 그림을 채웠다: `jar` 종이별, `mailbox` 편지와 소포, `harvest-shelf` 잼과 과일, `clothesline` 깃발.

### 묶음 24 (2026-12-26)

- `fountain` 물 솟는 공원 분수 — 꽂기. 세로로 세 칸. 공개 후 물이 높이 솟아 두 층으로 떨어진다 (배경 `spring-field`)
- `greenhouse` 꽃 피는 유리 온실 — 담기. 가로로 세 칸. 공개 후 불이 켜지고 문이 열리고 꽃이 핀다 (배경 `after-rain`)
- `biplane` 바람 타는 쌍엽 비행기 — 담기. 가로로 세 칸. 공개 후 조종사가 타고 프로펠러가 돈다 (배경 `windy-hill`)
- `claw-machine` 한 번만 더 인형 뽑기 기계 — 가구, 네 방향
- `ping-pong-table` 한 판 더 탁구대 — 가구, 네 방향
- `slide` 거실 한가운데 미끄럼틀 — 가구, 네 방향
- `piglet` 꼬리 말린 아기 돼지 — 동물 친구, 좌우만
- `chick` 삐약삐약 병아리 — 동물 친구, 좌우만
- `pudding` 캐러멜 올린 말랑 푸딩 — 작은 소품, 탁자 위
- `alarm-clock` 오 분만 더 자명종 — 작은 소품, 탁자 위
- `dartboard` 가운데 맞힌 다트판 — 벽 장식
- `wallpaper-music` 흥얼흥얼 음표 벽지 — 벽지
- `flooring-block` 장난감 블록 바닥 — 바닥

### 묶음 25 (2026-12-26)

- `ufo` 별에서 온 비행접시 — 걸기. 세로로 세 칸. 공개 후 다리를 접고 빛을 비춘다. 외계인 친구가 보인다 (배경 `moon`)
- `octopus` 인사하는 바다 문어 — 꽂기. 세로로 세 칸. 공개 후 편지와 불가사리를 들고 왕관을 쓴다 (배경 `undersea`)
- `jukebox` 신청곡 받는 주크박스 — 담기. 세로로 세 칸. 공개 후 불이 켜지고 판이 돌고 음표가 나온다 (배경 `festival`)
- `ice-cream-freezer` 골라 먹는 아이스크림 냉동고 — 가구, 네 방향
- `swing-bench` 흔들흔들 그네 의자 — 가구, 네 방향
- `school-desk` 창가 자리 교실 책걸상 — 가구, 네 방향
- `dinosaur` 꼬마 초록 공룡 — 동물 친구, 좌우만
- `elephant` 코 흔드는 아기 코끼리 — 동물 친구, 좌우만
- `burger` 두 손으로 잡는 햄버거 — 작은 소품, 탁자 위
- `cream-soda` 체리 올린 크림 소다 — 작은 소품, 탁자 위
- `neon-heart` 밤에 켜는 하트 네온 — 벽 장식
- `wallpaper-heart` 콩닥콩닥 하트 벽지 — 벽지
- `flooring-lily` 연잎 뜬 연못 바닥 — 바닥

### 묶음 26 (2026-12-26)

- `ink-quill` 이야기 쓰는 깃펜과 잉크병 — 담기. 세로로 세 칸. 공개 후 말아 둔 종이가 펼쳐지고 글과 하트가 보인다 (배경 `desk`)
- `wishing-well` 별 길어 올리는 소원 우물 — 담기. 세로로 세 칸. 공개 후 별이 담긴 두레박이 올라오고 꽃이 핀다 (배경 `firefly-forest`)
- `snail-house` 비 오는 날 달팽이 집 — 담기. 가로로 세 칸. 공개 후 달팽이가 눈을 쭉 뻗고 문이 열리고 창에 불이 켜진다 (배경 `after-rain`)
- `grandfather-clock` 열두 번 치는 괘종시계 — 가구, 네 방향
- `mini-car` 부릉부릉 꼬마 자동차 — 가구, 네 방향
- `crib` 새근새근 아기 침대 — 가구, 네 방향
- `flamingo` 한 발로 선 플라밍고 — 동물 친구, 좌우만
- `polar-bear` 목도리 한 북극곰 — 동물 친구, 좌우만
- `macaron` 한 입 크기 분홍 마카롱 — 작은 소품, 탁자 위
- `robot` 태엽 감은 꼬마 로봇 — 작은 소품, 탁자 위
- `rainbow-frame` 비 온 뒤 무지개 액자 — 벽 장식
- `wallpaper-balloon` 두둥실 풍선 벽지 — 벽지
- `flooring-puzzle` 딱 맞춘 퍼즐 조각 바닥 — 바닥
- 고친 것(묶음 25): `octopus`(편지 자리), `jukebox`(판과 음표 자리), `elephant`(꼬리), `school-desk`(다리 테두리)

### 묶음 27 (2026-12-26)

- `magic-hat` 깜짝 마술 모자 — 담기. 세로로 세 칸. 공개 전에는 천 아래로 귀 모양이 솟아 있고, 공개 후 토끼와 카드가 나온다 (배경 `festival`)
- `beehive` 꿀이 흐르는 꿀벌 집 — 담기. 세로로 세 칸. 공개 후 문에 불이 켜지고 꿀이 흐르고 벌이 모인다 (배경 `spring-field`)
- `compass` 길을 찾는 나침반 — 담기. 세로로 세 칸. 공개 후 뚜껑이 열리고 바늘이 보인다 (배경 `harbor`)
- `hammock` 낮잠 자는 줄무늬 해먹 — 가구, 네 방향
- `water-dispenser` 꼴꼴 물통 얹은 정수기 — 가구, 네 방향
- `lemonade-stand` 새콤달콤 레모네이드 가게 — 가구, 네 방향
- `giraffe` 목이 긴 아기 기린 — 동물 친구, 좌우만
- `otter` 조개 안고 누운 수달 — 동물 친구, 좌우만
- `onigiri` 김 두른 삼각 주먹밥 — 작은 소품, 탁자 위
- `chocolate-bar` 은박 벗긴 판 초콜릿 — 작은 소품, 탁자 위
- `key-rack` 열쇠 세 개 걸이판 — 벽 장식
- `wallpaper-fish` 뻐끔뻐끔 물고기 벽지 — 벽지
- `flooring-piano` 밟고 싶은 피아노 건반 바닥 — 바닥
- 고친 것(묶음 26): `macaron`(두 껍질의 높이와 색), `ink-quill`(공개 전의 말아 둔 종이)

### 묶음 28 (2026-12-26)

- `puppet-theater` 막이 오르는 인형 극장 — 담기. 세로로 세 칸. 공개 후 막이 열리고 곰과 토끼 인형이 나온다 (배경 `town`)
- `nest-egg` 곧 깨어날 둥지 속 알 — 담기. 세로로 세 칸. 공개 후 알이 깨지고 아기 새가 나온다 (배경 `windy-hill`)
- `silk-lantern` 길 밝히는 청사초롱 — 담기. 세로로 세 칸. 공개 후 불이 켜진다 (배경 `snow-mountain`)
- `treadmill` 제자리 달리기 러닝머신 — 가구, 네 방향
- `sandbox` 두꺼비집 짓는 모래 놀이터 — 가구, 네 방향
- `wooden-platform` 수박 놓인 여름 평상 — 가구, 네 방향
- `lion` 갈기 풍성한 사자 — 동물 친구, 좌우만
- `cow` 방울 단 얼룩 젖소 — 동물 친구, 좌우만
- `ramen` 달걀 올린 라면 한 그릇 — 작은 소품, 탁자 위
- `butter-toast` 버터 녹는 두툼한 식빵 — 작은 소품, 탁자 위
- `chalkboard` 분필 그림 그린 칠판 — 벽 장식
- `wallpaper-duck` 둥둥 아기 오리 벽지 — 벽지
- `flooring-hopscotch` 깡충깡충 사방치기 바닥 — 바닥
- 고친 것(묶음 27): `lemonade-stand`(상판을 나무색으로, 앞면 레몬을 간판 안에), `hammock`(매다는 줄과 도톰한 베개)

### 묶음 29 (2026-12-26)

- `garden-door` 비밀 정원의 문 — 담기. 세로로 세 칸. 공개 후 문이 열리고 안의 정원이 보인다 (배경 `autumn-field`)
- `lotus` 물 위에 피는 연꽃 — 꽂기. 세로로 세 칸. 공개 후 꽃봉오리가 활짝 핀다 (배경 `after-rain`)
- `volcano` 별을 뿜는 화산섬 — 담기. 세로로 세 칸. 공개 후 리본과 별이 솟는다 (배경 `beach`)
- `kiddie-pool` 오리 동동 물놀이장 — 가구, 네 방향
- `tea-cart` 차와 케이크 실은 다과 수레 — 가구, 네 방향
- `foosball-table` 손잡이 돌리는 축구 게임대 — 가구, 네 방향
- `crocodile` 배 깔고 엎드린 악어 — 동물 친구, 좌우만
- `crab` 집게 번쩍 든 꽃게 — 동물 친구, 돌리지 않음
- `milk-carton` 얼룩무늬 우유 한 갑 — 작은 소품, 탁자 위
- `fruit-basket` 과일 가득한 바구니 — 작은 소품, 탁자 위
- `record-frame` 좋아하는 노래 레코드 액자 — 벽 장식
- `wallpaper-pineapple` 새콤한 파인애플 벽지 — 벽지
- `flooring-honeycomb` 꿀 담은 벌집무늬 바닥 — 바닥

### 묶음 30 (2026-12-26)

- `peacock` 꼬리를 활짝 펴는 공작 — 꽂기. 세로로 세 칸. 공개 후 접은 꼬리가 부채처럼 펴진다 (배경 `spring-field`)
- `dandelion` 소원 불어 보내는 민들레 — 꽂기. 세로로 세 칸. 공개 후 노란 꽃이 홀씨가 되어 날아간다 (배경 `windy-hill`)
- `magic-lamp` 별 구름 피어나는 요술 램프 — 담기. 세로로 세 칸. 공개 후 별 구름이 피어난다 (배경 `desk`)
- `trampoline` 방방 뛰는 트램펄린 — 가구, 네 방향
- `drum-kit` 신나게 두드리는 드럼 세트 — 가구, 네 방향
- `bbq-grill` 지글지글 바비큐 그릴 — 가구, 네 방향
- `camel` 혹이 둘 달린 낙타 — 동물 친구, 좌우만
- `pony` 갈기 고운 조랑말 — 동물 친구, 좌우만
- `pizza` 치즈 가득한 피자 한 조각 — 작은 소품, 탁자 위
- `hotdog` 겨자 뿌린 핫도그 — 작은 소품, 탁자 위
- `butterfly-frame` 파란 나비 액자 — 벽 장식
- `wallpaper-watermelon` 시원한 수박 조각 벽지 — 벽지
- `flooring-ripple` 찰랑찰랑 물결 바닥 — 바닥

### 묶음 31 (2026-12-26)

- `chrysalis` 나비가 되는 번데기 — 걸기. 세로로 세 칸. 공개 후 번데기에서 나비가 나온다 (배경 `firefly-forest`)
- `geode` 보석이 숨은 원석 — 담기. 세로로 세 칸. 공개 후 돌이 갈라져 속의 결정이 보인다 (배경 `moon`)
- `star-pinata` 사탕 쏟아지는 별 박 — 걸기. 세로로 세 칸. 공개 후 별에 구멍이 나고 사탕이 쏟아진다 (배경 `spring-field`)
- `seesaw` 쿵덕쿵덕 시소 — 가구, 네 방향
- `rowboat` 노 젓는 나룻배 — 가구, 네 방향
- `sun-lounger` 햇볕 쬐는 선베드 — 가구, 네 방향
- `zebra` 줄무늬 또렷한 얼룩말 — 동물 친구, 좌우만
- `ladybug` 점 일곱 개 무당벌레 — 동물 친구, 좌우만
- `egg-pan` 톡 터질 듯한 달걀 프라이팬 — 작은 소품, 탁자 위
- `cheese` 구멍 송송 치즈 조각 — 작은 소품, 탁자 위
- `surfboard` 벽에 건 여름 서핑보드 — 벽 장식
- `wallpaper-cactus` 꼬마 선인장 벽지 — 벽지
- `flooring-pebble` 동글동글 조약돌 바닥 — 바닥

### 묶음 32 (2026-12-26)

- `castle` 다리가 내려오는 언덕 위 성 — 꽂기. 세로로 세 칸. 공개 후 성문이 열려 다리가 내려오고 창에 불이 켜진다 (배경 `windy-hill`)
- `beanstalk` 하늘까지 자라는 콩나무 — 걸기. 세로로 세 칸. 공개 후 새싹이 자라 구름 위의 작은 집에 닿는다 (배경 `after-rain`)
- `stained-glass` 빛이 드는 색유리 창 — 꽂기. 세로로 세 칸. 공개 후 어둡던 유리에 색과 빛이 든다 (배경 `town`)
- `pool-table` 딱 소리 나는 당구대 — 가구, 네 방향
- `phone-booth` 동전 넣는 빨간 공중전화 — 가구, 네 방향
- `chess-table` 한 수 고민하는 체스 탁자 — 가구, 네 방향
- `tiger` 줄무늬 꼬리 세운 호랑이 — 동물 친구, 좌우만
- `swan` 목이 우아한 하얀 백조 — 동물 친구, 좌우만
- `croissant` 겹겹이 바삭한 크루아상 — 작은 소품, 탁자 위
- `microphone` 한 곡 부르는 마이크 — 작은 소품, 탁자 위
- `life-ring` 바다를 지키는 구명튜브 — 벽 장식
- `wallpaper-ribbon` 살랑살랑 리본 벽지 — 벽지
- `flooring-daisy` 데이지 꽃 흩뿌린 바닥 — 바닥

### 묶음 33 (2026-12-26)

- `street-lamp` 꽃바구니 걸린 밤길 가로등 — 걸기. 세로로 세 칸. 공개 후 등이 켜지고 바구니의 꽃이 핀다 (배경 `firefly-forest`)
- `treasure-map` 돌돌 말린 보물섬 지도 — 걸기. 세로로 세 칸. 공개 후 말린 지도가 펼쳐져 섬과 길이 보인다 (배경 `beach`)
- `paper-crane` 소원 접은 종이학 — 꽂기. 세로로 세 칸. 공개 후 접은 자국만 있던 종이가 학이 되고 작은 학들이 난다 (배경 `windy-hill`)
- `pinball` 딸깍딸깍 핀볼 기계 — 가구, 네 방향
- `flower-cart` 봄을 싣고 온 꽃수레 — 가구, 네 방향
- `folding-screen` 매화 그린 네 폭 병풍 — 가구, 네 방향
- `rooster` 아침을 깨우는 수탉 — 동물 친구, 좌우만
- `hippo` 입 큰 순둥이 하마 — 동물 친구, 좌우만
- `soft-serve` 빙글빙글 소프트아이스크림 — 작은 소품, 탁자 위
- `dice` 데구루루 주사위 두 개 — 작은 소품, 탁자 위
- `traffic-light` 멈춤도 괜찮은 신호등 — 벽 장식
- `wallpaper-tulip` 나란히 핀 튤립 벽지 — 벽지
- `flooring-clover` 행운 찾는 네잎클로버 바닥 — 바닥

### 묶음 34 (2026-12-26)

- `pinwheel` 바람을 기다리는 바람개비 — 꽂기. 세로로 세 칸. 공개 후 하얀 날개에 색이 들고 작은 바람개비 둘이 돋는다 (배경 `spring-field`)
- `jack-in-box` 뿅 튀어나오는 깜짝 상자 — 담기. 세로로 세 칸. 공개 후 뚜껑이 열리고 고깔 쓴 꼬마 곰이 용수철을 타고 나온다 (배경 `festival`)
- `harp` 별빛을 켜는 하프 — 걸기. 세로로 세 칸. 공개 후 줄에 색이 들고 기둥에 꽃이 피고 음표가 난다 (배경 `moon`)
- `speaker-stack` 둥둥 울리는 대형 스피커 — 가구, 네 방향
- `skate-ramp` 쌩쌩 미끄러지는 스케이트 램프 — 가구, 네 방향
- `veggie-bed` 당근 쑥쑥 자라는 텃밭 상자 — 가구, 네 방향
- `dolphin` 물 위로 뛰어오른 돌고래 — 동물 친구, 좌우만
- `goat` 뿔 멋진 수염 염소 — 동물 친구, 좌우만
- `sunglasses` 햇살 가리는 빨간 선글라스 — 작은 소품, 탁자 위
- `bubble-tea` 쫀득한 구슬 가득 버블티 — 작은 소품, 탁자 위
- `wind-chime` 바람 불면 노래하는 풍경 — 벽 장식
- `wallpaper-mushroom` 오종종 꼬마 버섯 벽지 — 벽지
- `flooring-waffle` 노릇노릇 와플 바닥 — 바닥

### 묶음 35 (2026-12-26)

- `lucky-pouch` 복을 가득 담은 복주머니 — 담기. 세로로 세 칸. 공개 후 묶은 입구가 벌어지고 꽃 세 송이가 나온다 (배경 `town`)
- `mirror-ball` 반짝반짝 도는 미러볼 — 걸기. 세로로 세 칸. 공개 후 회색 조각에 색이 들고 빛 조각이 흩어진다 (배경 `festival`)
- `onggi-jars` 햇볕에 익어 가는 장독대 — 담기. 세로로 세 칸. 공개 후 큰 항아리의 뚜껑이 열려 꽃이 피고 나비와 새가 온다 (배경 `spring-field`)
- `locker` 비밀 하나씩 넣는 사물함 — 가구, 네 방향
- `bumper-car` 쿵쿵 부딪혀도 웃는 범퍼카 — 가구, 네 방향
- `vaulting-box` 폴짝 뛰어넘는 뜀틀 — 가구, 네 방향
- `kangaroo` 아기 품은 캥거루 — 동물 친구, 좌우만
- `toucan` 부리 큰 왕부리새 — 동물 친구, 좌우만
- `taco` 바삭하게 꽉 채운 타코 — 작은 소품, 탁자 위
- `maracas` 찰찰 흔드는 마라카스 — 작은 소품, 탁자 위
- `folding-fan` 매화 가지 접이 부채 — 벽 장식
- `wallpaper-butterfly` 나풀나풀 나비 벽지 — 벽지
- `flooring-rainbow` 한 줄씩 밟는 무지개 바닥 — 바닥

### 묶음 36 (2026-12-26)

- `stone-cairn` 소원 하나씩 쌓는 돌탑 — 담기. 세로로 세 칸. 공개 후 옆에 놓인 돌까지 쌓여 탑이 높아지고 꽃이 핀다 (배경 `windy-hill`)
- `cotton-candy` 몽글몽글 솜사탕 기계 — 꽂기. 세로로 세 칸. 공개 후 막 감기던 작은 솜사탕이 세 가지 색으로 크게 피어난다 (배경 `beach`)
- `watermill` 쉬지 않아도 되는 물레방아 — 걸기. 세로로 세 칸. 공개 후 물이 흐르고 창에 불이 켜지고 굴뚝에서 연기가 난다 (배경 `after-rain`)
- `bakery-case` 갓 구운 냄새 나는 빵 진열장 — 가구, 네 방향
- `tractor` 덜컹덜컹 꼬마 트랙터 — 가구, 네 방향
- `bus-stop` 천천히 와도 되는 버스 정류장 — 가구, 네 방향
- `chameleon` 꼬리 돌돌 만 카멜레온 — 동물 친구, 좌우만
- `ostrich` 성큼성큼 긴 다리 타조 — 동물 친구, 좌우만
- `tteokbokki` 매콤 달콤 떡볶이 한 그릇 — 작은 소품, 탁자 위
- `nutcracker` 또각또각 호두까기 인형 — 작은 소품, 탁자 위
- `ski-pair` 눈 오는 날의 스키 한 쌍 — 벽 장식
- `wallpaper-acorn` 데굴데굴 도토리 벽지 — 벽지
- `flooring-chalk` 마음껏 그린 분필 낙서 바닥 — 바닥

### 묶음 37 (2026-12-26)

- `sky-island` 둥실 떠 있는 하늘 섬 — 담기. 세로로 세 칸. 공개 후 작은 새싹이 큰 나무로 자라고 폭포가 흐른다 (배경 `spring-field`)
- `grape-arbor` 주렁주렁 포도 시렁 — 걸기. 세로로 세 칸. 공개 후 풋포도가 보라색으로 익고 바구니가 찬다 (배경 `autumn-field`)
- `mushroom-house` 비 갠 뒤 돋아난 버섯 집 — 꽂기. 세로로 세 칸. 공개 후 문이 열려 불빛이 새어 나오고 처마에 등이 걸리고 옆의 꼬마 버섯이 자란다 (배경 `firefly-forest`)
- `melon-hut` 바람 솔솔 수박밭 원두막 — 가구, 네 방향
- `bowling-lane` 데굴데굴 우리 집 볼링장 — 가구, 네 방향
- `fire-truck` 언제든 달려올 꼬마 소방차 — 가구, 네 방향
- `mole` 쏙 고개 내민 두더지 — 동물 친구, 좌우만
- `beaver` 뚝딱뚝딱 집 짓는 비버 — 동물 친구, 좌우만
- `pencil-cup` 뾰족뾰족 색연필꽂이 — 작은 소품, 탁자 위
- `binoculars` 멀리까지 보이는 쌍안경 — 작은 소품, 탁자 위
- `straw-hat` 햇볕 냄새 나는 밀짚모자 — 벽 장식
- `wallpaper-carrot` 아삭아삭 당근 벽지 — 벽지
- `flooring-paint` 알록달록 물감 튄 바닥 — 바닥

### 묶음 38 (2026-12-26)

- `stone-bridge` 달빛 건너는 아치 돌다리 — 걸기. 세로로 세 칸. 공개 후 양쪽 등에 불이 켜지고 물 위에 연꽃이 뜬다 (배경 `autumn-field`)
- `sotdae` 좋은 소식 기다리는 솟대 — 꽂기. 세로로 세 칸. 공개 후 나무 새 셋에 색이 들고 장대마다 색 띠가 날린다 (배경 `snow-mountain`)
- `knit-sweater` 한 코씩 떠 내려간 스웨터 — 걸기. 세로로 세 칸. 공개 후 가슴까지 뜬 스웨터가 아래 무늬까지 이어진다 (배경 `desk`)
- `mini-stage` 오늘은 내가 주인공 꼬마 무대 — 가구, 네 방향
- `dish-cabinet` 달그락달그락 민트 그릇장 — 가구, 네 방향
- `toy-wagon` 장난감 싣고 가는 파란 손수레 — 가구, 네 방향
- `meerkat` 두리번두리번 미어캣 — 동물 친구, 좌우만
- `walrus` 뒹굴뒹굴 엄니 긴 바다코끼리 — 동물 친구, 좌우만
- `strawberry-jam` 보글보글 졸인 딸기잼 — 작은 소품, 탁자 위
- `paint-palette` 무슨 색을 고를까 팔레트 — 작은 소품, 탁자 위
- `tennis-racket` 통통 튀는 테니스 라켓 — 벽 장식
- `wallpaper-umbrella` 토독토독 우산 벽지 — 벽지
- `flooring-mosaic` 조각조각 모자이크 바닥 — 바닥

### 묶음 39 (2026-12-26)

- `moon-swing` 별밤에 흔들흔들 초승달 그네 — 걸기. 세로로 세 칸. 공개 후 달이 노랗게 빛나고 양쪽 줄에 꽃이 핀다 (배경 `snow-mountain`)
- `coral-reef` 알록달록 깨어나는 산호초 — 담기. 세로로 세 칸. 바위 앞에 바다거북이 있다. 공개 후 산호에 색이 들고 물고기 셋이 온다 (배경 `undersea`)
- `waterfall` 무지개 걸리는 숲속 폭포 — 담기. 세로로 세 칸. 공개 후 물줄기가 넓어지고 무지개가 뜬다 (배경 `spring-field`)
- `theater-seats` 불이 꺼지면 시작 영화관 의자 — 가구, 네 방향
- `ticket-booth` 한 장 주세요 꼬마 매표소 — 가구, 네 방향. 값은 적지 않는다
- `recycle-bins` 가지런히 나누는 분리수거함 — 가구, 네 방향. 캔, 병, 종이
- `rhino` 쿵쿵 걷는 코뿔소 — 동물 친구, 좌우만
- `pelican` 부리 가득 담는 펠리컨 — 동물 친구, 좌우만
- `sushi` 한입에 쏙 연어 초밥 — 작은 소품, 탁자 위
- `magnifier` 작은 것도 크게 돋보기 — 작은 소품, 탁자 위
- `thermometer` 오늘은 몇 도 나무 온도계 — 벽 장식
- `wallpaper-apple` 아삭아삭 사과 벽지 — 벽지
- `flooring-argyle` 마름모 줄지은 아가일 바닥 — 바닥

### 묶음 40 (2026-12-26)

- `sunrise` 새해 첫 바다 위로 해돋이 — 꽂기. 세로로 세 칸. 공개 전에는 해가 물에 반쯤 잠겨 있고, 공개 후 둥실 떠올라 빛난다 (배경 `harbor`)
- `accordion` 활짝 펼쳐 부르는 아코디언 — 담기. 가로로 세 칸. 공개 전에는 접혀 있고, 공개 후 주름이 펼쳐지고 음표 셋이 뜬다 (배경 `festival`)
- `paper-boat` 비 그친 물웅덩이 종이배 — 꽂기. 세로로 세 칸. 공개 후 비가 그치고 돛에 색 띠가 생기고 깃발이 달린다 (배경 `after-rain`)
- `fruit-stand` 오늘 들어온 과일 진열대 — 가구, 네 방향. 사과, 귤, 수박. 값은 적지 않는다
- `throne` 오늘은 내가 임금님 황금 의자 — 가구, 네 방향
- `record-bin` 한 장씩 넘겨 보는 음반 상자 — 가구, 네 방향
- `gorilla` 듬직하게 앉은 고릴라 — 동물 친구, 좌우만
- `skunk` 살랑살랑 꼬리 큰 스컹크 — 동물 친구, 좌우만
- `honey-jar` 듬뿍 떠먹는 꿀단지 — 작은 소품, 탁자 위
- `gamepad` 한 판만 더 게임 패드 — 작은 소품, 탁자 위
- `violin` 벽에 걸어 둔 바이올린 — 벽 장식
- `wallpaper-sailboat` 둥실둥실 돛단배 벽지 — 벽지
- `flooring-bamboo` 나란히 엮은 대나무 바닥 — 바닥

### 묶음 41 (2026-12-26)

- `rainbow` 구름에서 구름까지 일곱 빛 무지개 — 담기. 가로로 세 칸. 공개 전에는 색이 흐리고, 공개 후 또렷해진다 (배경 `windy-hill`)
- `bouquet` 한 아름 안겨 주는 꽃다발 — 꽂기. 세로로 세 칸. 공개 전에는 봉오리이고, 공개 후 꽃 여덟 송이가 핀다 (배경 `spring-field`)
- `palm-island` 파도 소리 듣는 야자수 섬 — 걸기. 세로로 세 칸. 공개 후 잎 끝에 등 셋이 켜지고 모래에 돗자리가 깔린다 (배경 `beach`)
- `moving-boxes` 새 방으로 가는 이사 상자 — 가구, 네 방향
- `lifeguard-chair` 멀리까지 살펴보는 구조대 의자 — 가구, 네 방향
- `gas-pump` 가득 채우고 떠나는 민트 주유기 — 가구, 네 방향. 값은 적지 않는다
- `hermit-crab` 새집이 마음에 드는 소라게 — 동물 친구, 좌우만
- `anteater` 킁킁 코가 긴 개미핥기 — 동물 친구, 좌우만
- `corn` 알알이 여문 옥수수 — 작은 소품, 탁자 위
- `tissue-box` 톡 뽑아 쓰는 티슈 상자 — 작은 소품, 탁자 위
- `anchor` 항구에서 온 묵직한 닻 — 벽 장식
- `wallpaper-icecream` 달콤하게 녹는 아이스크림 벽지 — 벽지
- `flooring-road` 부릉부릉 장난감 찻길 바닥 — 바닥

### 묶음 42 (2026-12-26)

- `hanok` 달밤에 불 밝힌 기와집 — 담기. 세로로 세 칸. 공개 후 창과 문에 불이 켜지고 처마 밑 양쪽에 등이 걸리고 댓돌에 신발이 놓인다 (배경 `autumn-field`)
- `jellyfish` 둥실둥실 불 켜는 해파리 — 걸기. 세로로 세 칸. 공개 후 색이 들고 갓에 불빛이 켜지고 물방울이 뜬다 (배경 `undersea`)
- `swan-boat` 둘이 발 맞춰 가는 오리배 — 담기. 가로로 세 칸. 공개 후 하얗게 밝아지고 깃발과 등 다섯이 달린다 (배경 `harbor`)
- `soccer-goal` 마지막 한 골 축구 골대 — 가구, 네 방향
- `coffee-machine` 갓 내린 향기 커피 머신 — 가구, 네 방향
- `school-bus` 안전띠 매고 출발 노란 버스 — 가구, 네 방향
- `red-panda` 폭신한 꼬리 줄무늬 레서판다 — 동물 친구, 좌우만
- `platypus` 첨벙첨벙 부리 넓은 오리너구리 — 동물 친구, 좌우만
- `lollipop` 빙글빙글 막대 사탕 — 작은 소품, 탁자 위
- `desk-bell` 딩동 누르면 달려가요 벨 — 작은 소품, 탁자 위
- `horseshoe` 좋은 일 담아 두는 말발굽 — 벽 장식
- `wallpaper-house` 옹기종기 꼬마 집 벽지 — 벽지
- `flooring-heart` 한 칸에 하나씩 하트 바닥 — 바닥. 방에 깔면 바로 선 하트로 보인다

### 묶음 43 (2026-12-26)

- `clapperboard` 다음 장면 시작 딱 슬레이트 — 담기. 세로로 세 칸. 공개 후 딱딱이가 벌어지고 판에 별, 하트, 음표가 그려진다 (배경 `desk`)
- `stocking` 선물이 가득 담긴 양말 — 걸기. 세로로 세 칸. 공개 후 지팡이 사탕과 선물이 꽂힌다 (배경 `snow-mountain`)
- `chestnut-burr` 톡 벌어진 가을 밤송이 — 담기. 세로로 세 칸. 공개 전에는 닫혀 있고, 공개 후 벌어져 알밤 셋이 보인다 (배경 `autumn-field`)
- `wood-pile` 겨울 나려고 쌓아 둔 장작더미 — 가구, 네 방향
- `workbench` 뚝딱뚝딱 만드는 작업대 — 가구, 네 방향
- `toilet` 혼자만의 생각 자리 변기 — 가구, 네 방향
- `sloth` 오늘도 천천히 나무늘보 — 동물 친구, 좌우만
- `lobster` 집게 번쩍 바닷가재 — 동물 친구, 좌우만
- `banana` 껍질째 노란 바나나 — 작은 소품, 탁자 위
- `avocado` 반으로 쏙 가른 아보카도 — 작은 소품, 탁자 위
- `ship-wheel` 바람 따라 돌리는 배 키 — 벽 장식
- `wallpaper-pencil` 사각사각 연필 벽지 — 벽지. 아래는 줄 공책이다
- `flooring-peppermint` 알싸하게 동글동글 박하사탕 바닥 — 바닥

### 묶음 44 (2026-12-27)

- `magic-pot` 보글보글 끓는 마법 솥 — 담기. 세로로 세 칸. 공개 후 장작에 불이 붙고 솥이 끓어 방울이 오른다 (배경 `firefly-forest`)
- `palanquin` 꽃잎 날리는 꽃가마 — 담기. 세로로 세 칸. 공개 후 창이 열려 꽃이 보이고 꽃잎이 날린다 (배경 `spring-field`)
- `pocket-watch` 뚜껑이 딸깍 회중시계 — 담기. 세로로 세 칸. 공개 후 뚜껑이 열리고 시계판이 보인다 (배경 `moon`)
- `mini-golf` 통 하고 치는 미니 골프 — 가구, 네 방향
- `diner-booth` 마주 앉아 먹는 식당 자리 — 가구, 네 방향
- `pottery-wheel` 빙글빙글 빚는 도자기 물레 — 가구, 네 방향
- `armadillo` 갑옷 입은 아르마딜로 — 동물 친구, 좌우만
- `lemur` 꼬리가 줄무늬 여우원숭이 — 동물 친구, 좌우만
- `pretzel` 소금 톡톡 매듭 프레첼 — 작은 소품, 탁자 위
- `headphones` 혼자 듣고 싶은 날 헤드폰 — 작은 소품, 탁자 위
- `jogakbo` 자투리 천을 이은 조각보 — 벽 장식
- `wallpaper-key` 찰칵 열리는 열쇠 벽지 — 벽지
- `flooring-maze` 헤매도 괜찮은 미로 바닥 — 바닥

### 묶음 45 (2026-12-27)

- `circus-tent` 오늘 밤 막을 여는 서커스 천막 — 담기. 세로로 세 칸. 공개 후 천막에 색이 들고 막이 열린다 (배경 `festival`)
- `viking-ride` 하나 둘 셋 만세 바이킹 — 담기. 세로로 세 칸. 공개 후 배가 기운다 (배경 `town`)
- `birdcage` 새가 노래하는 새장 — 담기. 세로로 세 칸. 공개 후 문이 열리고 새가 밖으로 난다 (배경 `windy-hill`)
- `step-shelf` 한 칸씩 올라가는 계단 책장 — 가구, 네 방향. 앞과 뒤가 다 트였다
- `stone-lantern` 마당에 불 밝힌 석등 — 조명, 네 방향. 네 면의 모양이 같다
- `juice-bar` 알록달록 한 잔 주스 바 — 가구, 네 방향. 뒤는 잔을 넣은 선반이다
- `badger` 줄무늬 얼굴 오소리 — 동물 친구, 좌우만
- `donkey` 귀가 쫑긋 당나귀 — 동물 친구, 좌우만
- `spinning-top` 쓰러져도 다시 돌리는 팽이 — 작은 소품, 탁자 위
- `pineapple` 잎이 삐죽한 파인애플 — 작은 소품, 탁자 위
- `crossed-oars` 물가에서 가져온 노 두 개 — 벽 장식
- `wallpaper-teacup` 김이 모락모락 찻잔 벽지 — 벽지
- `flooring-court` 통통 튀는 농구 코트 바닥 — 바닥. 방 전체에 코트 하나가 깔린다

### 묶음 46 (2026-12-27)

- `clover` 행운이 찾아온 네잎클로버 — 꽂기. 세로로 세 칸. 공개 후 잎이 크게 펴지고 무당벌레가 앉는다 (배경 `after-rain`)
- `perfume` 오늘의 냄새를 담은 향수병 — 담기. 세로로 세 칸. 공개 후 병에 색이 들고 향이 뿜어 나온다 (배경 `desk`)
- `steamboat` 칙칙 물살을 가르는 증기선 — 담기. 세로로 세 칸. 공개 후 창에 불이 켜지고 굴뚝에서 김이 난다 (배경 `harbor`)
- `picnic-table` 도시락 펼치는 나들이 탁자 — 가구, 네 방향
- `dance-machine` 발로 콩콩 춤 게임기 — 가구, 네 방향. 화면에 점수를 그리지 않는다
- `gazebo` 바람 드는 초록 지붕 정자 — 가구, 네 방향
- `moose` 뿔이 넓적한 말코손바닥사슴 — 동물 친구, 좌우만
- `kiwi-bird` 부리가 길쭉 키위새 — 동물 친구, 좌우만
- `light-bulb` 반짝 떠오른 전구 — 작은 소품, 탁자 위
- `cherries` 꼭지째 붙은 체리 두 알 — 작은 소품, 탁자 위
- `ice-skates` 끈으로 묶어 걸어 둔 스케이트 — 벽 장식
- `wallpaper-sock` 짝짝이도 좋은 양말 벽지 — 벽지
- `flooring-lanes` 첨벙 헤엄치는 수영장 바닥 — 바닥. 줄이 곧게 이어진다

### 묶음 47 (2026-12-27)

- `gramophone` 나팔 가득 노래가 피는 축음기 — 담기. 세로로 세 칸. 공개 후 나팔에 색이 들고 꽃과 음표가 나온다 (배경 `desk`)
- `pea-pod` 옹기종기 붙어 앉은 완두콩 — 꽂기. 세로로 세 칸. 공개 전에는 조금 벌어져 있고, 공개 후 조금 더 벌어지고 색이 든다 (배경 `spring-field`)
- `parachute` 살포시 내려온 낙하산 — 걸기. 세로로 세 칸. 공개 후 천에 색이 들고 상자가 열린다 (배경 `windy-hill`)
- `car-bed` 꿈나라로 달리는 자동차 침대 — 가구, 네 방향
- `punching-bag` 속이 풀릴 때까지 샌드백 — 가구, 네 방향
- `parasol-table` 그늘 아래 쉬는 파라솔 탁자 — 가구, 네 방향
- `narwhal` 긴 뿔을 자랑하는 외뿔고래 — 동물 친구, 좌우만
- `bison` 어깨가 듬직한 들소 — 동물 친구, 좌우만
- `dumbbell` 오늘은 한 번만 드는 아령 — 작은 소품, 탁자 위
- `bell-pepper` 아삭아삭 노란 파프리카 — 작은 소품, 탁자 위
- `trumpet` 빠라밤 아침을 여는 나팔 — 벽 장식. 관이 끊기지 않게 정면으로 그렸다
- `wallpaper-car` 부릉부릉 자동차 벽지 — 벽지. 아래는 찻길이다
- `flooring-rail` 덜컹덜컹 기찻길 바닥 — 바닥. 줄이 곧게 이어진다

### 묶음 48 (2026-12-27)

- `crystal-ball` 별 하나가 떠오르는 수정구슬 — 담기. 세로로 세 칸. 공개 후 구슬 안에 색 안개와 별이 보인다 (배경 `firefly-forest`)
- `candelabra` 세 불빛이 나란한 촛대 — 담기. 가로로 세 칸. 공개 후 초에 색이 들고 불이 켜진다 (배경 `desk`)
- `big-drum` 둥둥 마음을 울리는 큰북 — 담기. 세로로 세 칸. 공개 후 색이 들고 받침에 꽃이 핀다 (배경 `festival`)
- `canopy-bed` 꿈을 폭 감싸는 캐노피 침대 — 가구, 네 방향
- `swing-set` 둘이서 나란히 타는 그네 — 가구, 네 방향
- `air-hockey` 미끄러지듯 톡 치는 에어하키 — 가구, 네 방향. 점수판이 없다
- `puffin` 알록달록 부리를 뽐내는 퍼핀 — 동물 친구, 좌우만
- `leopard` 점무늬가 고운 표범 — 동물 친구, 좌우만
- `megaphone` 여기 좀 보세요 확성기 — 작은 소품, 탁자 위
- `broccoli` 작은 나무 같은 브로콜리 — 작은 소품, 탁자 위
- `arrow-sign` 어디로든 가 보라는 화살표 표지판 — 벽 장식. 화살표가 끊기지 않게 정면으로 그렸다
- `wallpaper-whale` 푸우 물 뿜는 고래 벽지 — 벽지. 아래는 바다다
- `flooring-chocolate` 한 조각 떼고 싶은 초콜릿 바닥 — 바닥. 줄이 곧게 이어진다

### 묶음 49 (2026-12-27)

이 묶음부터 시즌 오브제를 공개 전에도 제 색으로 그린다. 공개는 색이 아니라 모양의 변화로 보인다(대표 12-27 "오브제가 시즌 오픈 전에는 회색이고 이후에 환해지는건 모든 오브제가 다 그런거야? 아니면 다른 형태로 오픈되는 것도 있어?").

- `pomegranate` 알알이 여문 마음 석류 — 담기. 세로로 세 칸. 공개 전에는 금만 가 있고, 공개 후 벌어져 알이 보인다 (배경 `autumn-field`)
- `weather-vane` 바람이 오는 쪽을 보는 풍향계 — 꽂기. 세로로 세 칸. 공개 후 수탉과 화살표가 반대쪽으로 돌고, 수탉이 날개를 펴고, 지붕에 꽃이 핀다 (배경 `windy-hill`)
- `envelope` 두근두근 뜯어보는 편지 봉투 — 담기. 가로로 세 칸. 공개 후 덮개가 열리고 편지가 올라온다 (배경 `town`)
- `barber-chair` 푹 기대어 앉는 이발소 의자 — 가구, 네 방향
- `dollhouse` 작은 방이 네 개 인형의 집 — 가구, 네 방향. 앞은 방이 보이고 뒤는 문과 창이 있다
- `bee` 윙윙 부지런한 꿀벌 — 동물 친구, 좌우만
- `wolf` 아우우 달을 부르는 늑대 — 동물 친구, 좌우만
- `pear` 물 많고 달콤한 서양배 — 작은 소품, 탁자 위
- `carrot` 방금 뽑은 통통한 당근 — 작은 소품, 탁자 위
- `wall-phone` 따르릉 벽에 걸린 전화기 — 벽 장식
- `wallpaper-candy` 하나씩 까먹는 사탕 벽지 — 벽지. 아래는 분홍 줄무늬다
- `flooring-denim` 오래 입은 청바지 바닥 — 바닥. 줄이 곧게 이어진다

### 묶음 50 (2026-12-27, 마지막 묶음)

- `time-capsule` 그날의 내가 묻어 둔 타임캡슐 — 담기. 세로로 세 칸. 공개 후 뚜껑이 열리고 사진과 별과 편지가 보인다 (배경 `spring-field`)
- `hanging-scroll` 스르륵 펼쳐지는 그림 족자 — 걸기. 가로로 세 칸. 공개 전에는 말려 있고, 공개 후 펼쳐져 산과 해가 보인다 (배경 `snow-mountain`)
- `soap-bubbles` 후 불면 떠오르는 비눗방울 — 담기. 세로로 세 칸. 공개 후 고리에 막이 생기고 방울이 떠오른다 (배경 `after-rain`)
- `loom` 달칵달칵 무늬를 짜는 베틀 — 가구, 네 방향
- `hay-bales` 폭신하게 쌓아 올린 건초 더미 — 가구, 네 방향
- `rocking-horse` 끄덕끄덕 흔들리는 흔들말 — 가구, 네 방향
- `shark` 씩 웃는 순한 상어 — 동물 친구, 좌우만
- `pufferfish` 잔뜩 부푼 동글이 복어 — 동물 친구, 좌우만
- `magnet` 찰싹 달라붙는 말굽 자석 — 작은 소품, 탁자 위
- `popsicle` 세 가지 맛 막대 아이스크림 — 작은 소품, 탁자 위
- `stamp-frame` 멀리서 온 커다란 우표 액자 — 벽 장식
- `wallpaper-button` 알록달록 단추 벽지 — 벽지. 아래는 나무 널이다
- `flooring-crayon` 나란히 누운 크레용 바닥 — 바닥. 줄이 곧게 이어진다

### 고침 (2026-12-27, 대표 "공개 전 회색에 가까운 것들에 색을 좀 넣어야할 것 같아")

- 공개 전 색: 26개는 처음부터 제 색, 7개(`rainbow`, `stained-glass`, `candelabra`, `mirror-ball`, `crystal-ball`, `moon-swing`, `geode`)는 어스름한 색에서 환해진다. 공개 후 그림은 바꾸지 않았다.
- 새 오브제는 공개 전을 회색으로 그리지 않는다. 여는 방식의 묶음은 `docs/design/yard-effects.md`에 있다.
- 크기: 동물 22종을 줄이고 `elephant`를 키웠다.

### 스타일 더하기 (2026-12-27)

- 물건 184개에 스타일 549개: 가구 105, 러그 6, 조명 7, 소품 36, 동물 30.
- 소파, 침대, 서랍장, 러그처럼 방의 색을 정하는 물건은 `cherry`, `sky`, `mint`, `lemon`, `lilac`, `cream` 가운데서 고른다. 원래 색과 비슷한 것은 뺀다. 물건마다 가진 스타일은 JSON의 `styles`를 본다. `rug-check`는 체크가 보이지 않아 `cream`도 뺐다.
- 방에 채운 크기: 침실 8개와 거실 9개는 여유가 있다. 바닥 넓이가 4칸을 넘는 가구는 네 개만 놓아도 방이 찬다.

### 모양이 다른 소파, 침대, 조명 (2026-12-27)

대표 12-27 "그려"(모양이 다른 소파, 침대, 조명도 그릴까요에 대한 답). 새 물건 10개와 그 스타일 43개다. 합쳐서 물건 194개, 스타일 592개다.

| id | 이름 | 바닥 |
|---|---|---|
| `sofa-round` | 폭 안기는 둥근 소파 | 1.9×1.9 |
| `sofa-corner` | 다 같이 앉는 ㄱ자 소파(발받침까지 한 물건) | 2.05×2.05 |
| `sofa-low` | 바닥에 붙은 낮은 소파 | 2×1.25 |
| `bed-low` | 바닥 가까이 눕는 낮은 침대 | 1.5×2.3 |
| `bed-round` | 빙 둘러 눕는 둥근 침대 | 2.05×2.05 |
| `bed-drawer` | 서랍 달린 아담한 침대 | 1.25×2.25 |
| `lamp-arc` | 머리 위로 휜 긴 스탠드 | 0.6×0.6 |
| `lamp-paper` | 은은한 종이 등 | 0.6×0.6 |
| `lamp-tripod` | 세 다리로 선 나무 스탠드 | 0.75×0.75 |
| `lamp-desk` | 고개 숙인 책상 스탠드 | 탁자 위 |

### 큰 가구의 크기 (2026-12-27)

바닥이 4칸을 넘던 가구 17개를 하나씩 보고 나눴다. 대표 12-27: 10개를 작게 다시 그리는 것에 "응".

- **큰 채로 둔 7개**: `trampoline`, `rowboat`, `pool-table`, `kiddie-pool`, `wooden-platform`, `skate-ramp`, `ping-pong-table`. 방의 주인공이 된다.
- **작게 다시 그린 10개**: 다른 물건과 함께 놓는다. id, 이름, 스타일은 그대로다.

| id | 전 | 지금 |
|---|---|---|
| `bed` | 3.1×1.9 | 2.4×1.5 |
| `picnic-table` | 2.4×2.4 | 1.8×1.8 |
| `veggie-bed` | 3×1.75 | 2.1×1.35 |
| `drum-kit` | 2.6×1.8 | 2×1.45 |
| `tractor` | 2.7×1.7 | 2×1.3 |
| `sandbox` | 2.4×1.85 | 1.85×1.6 |
| `bumper-car` | 2.6×1.7 | 1.95×1.35 |
| `foosball-table` | 2.7×1.55 | 2×1.35 |
| `flower-cart` | 2.9×1.4 | 2.2×1.1 |
| `chess-table` | 3.1×1.3 | 2.4×1.15 |

새 가구는 바닥 4칸 안으로 그린다. 방의 주인공이 되는 것과 `sofa-corner`, `bed-round`(4.2칸)만 넘는다.
