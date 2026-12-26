> 독자: 에이전트(designer, frontend-dev, PM). 상태: 초안. 앱에 넣을 최종 형식은 #738에서 정한다. 주인: designer.

# 오브제 공방: 그림 데이터

시즌 오브제와 아지트 방 물건의 픽셀 그림을 JSON으로 둔다. 새 그림을 그리기 전에 아래 "목록"을 읽는다. 목록에 있는 물건은 다시 그리지 않는다.

- 시즌 오브제(`season-object`): 시즌의 겉모습. 기념품 그림을 함께 가진다. 기념품은 시즌에 함께해서 받는다.
- 방 물건(`room-item`): 아지트 방을 꾸미는 물건. 기념품이 아니다. 포인트로 얻는다(#715).
- 희귀 등급, 가격, 확률, 잠금 값을 이 파일에 넣지 않는다. #715에서 정한다. 점검 도구는 모르는 값을 오류로 잡는다.

## 파일

- 위치: `design/objects/<kind>/<id>.json`. 파일 이름은 `id`와 같다.
- `shared.json`: 시즌 색 3벌, 무늬 3종, 방식(걸기·꽂기·담기)별 장식 그림. 값의 출처는 `design/current/a4-objects.html`이다.

## 공통 값

| 값 | 뜻 |
|---|---|
| `id` | 영어 소문자와 `-`. 모든 폴더에서 하나뿐이다 |
| `names` | 이름 후보. 첫째가 추천이다. 대표가 정한다 |
| `kind` | `season-object` 또는 `room-item` |
| `size` | `[폭, 높이]` 칸 수 |
| `colors` | 글자 → 색. `#RRGGBB` 대문자. 시즌 오브제는 `@acc` 같은 시즌 색 자리도 쓴다. `@pattern` 칸에는 고른 무늬를 `acc`와 `pat` 색으로 칠한다 |
| `rows` | 픽셀 줄. 한 글자가 한 칸이다. `.`은 빈 칸이다 |
| `anchor` | 기준점 `[x, y]`. 바닥 물건은 바닥에 닿는 넓이의 가운데, 벽 물건은 그림의 가운데, 창밖 풍경은 유리의 가운데다 |

색 테두리는 `rows`에 이미 있다. 방 물건은 `#2B1A3A`, 시즌 오브제는 `#1B1530`이다. 빛은 왼쪽 위에서 온다.

## 방 물건 값

| 값 | 뜻 |
|---|---|
| `category` | 종류: `furniture` 가구, `wall` 벽 장식, `light` 조명, `floor` 바닥, `window` 창밖 풍경, `small` 작은 소품, `animal` 동물 친구 |
| `place` | 놓는 곳: `floor` 바닥, `wall` 벽, `table` 탁자 위, `window` 창 |
| `footprint` | 선택. 바닥에서 차지하는 넓이(방 바닥 칸) `[i, j]` |
| `glow` | 선택. 불빛 가운데 `at`, 반지름 `radius`(칸), 색 `color` |

- 390 폭 방에서 칸 하나는 2px이다. 방 바닥 한 칸은 그림에서 가로 30칸, 세로 15칸 마름모다.
- 벽 물건은 오른쪽 벽 기울기로 그린다. 왼쪽 벽에는 좌우를 뒤집어 건다.
- `category`가 `floor`면 다른 물건보다 먼저 그린다.
- 창밖 풍경은 26×27칸을 오른쪽 벽 기울기로 눕힌 그림이다. 테두리가 없다. 유리 안에만 보이게 자르고, 창살을 그 위에 그린다.

## 시즌 오브제 값

| 값 | 뜻 |
|---|---|
| `method` | 담는 방식: `hang` 걸기, `stick` 꽂기, `put` 담기 |
| `axis` | 구역을 나누는 방향: `v` 세로, `h` 가로 |
| `zones` | `past` 지난날, `now` 오늘, `next` 다가올 날. `rect`는 `[x0, y0, x1, y1)`. 나누는 방향으로 16칸 이상이다 |
| `states` | `empty` 처음, `before` 공개 전, `after` 공개 후. `rows` 위에 덮는 덧그림 목록이다. 덧그림의 `.`은 그대로, `_`는 지우기다 |
| `attach` | 장식이 붙는 곳. 단계 0(기본), 1(작게), 2(가장 작게). 배열 순서가 놓는 순서다. 단계의 `patches`는 `states`보다 먼저 덮는다 |
| `keepsake` | 기념품 그림. `size`, `anchor`, `rows`를 가진다. 390 폭 방에서 칸 하나는 2px이다 |

- 그림은 64×72칸이다. 바닥 기준점은 `[32, 67]`이다.
- 붙는 점: 걸기는 고리 위 끝이다. 꽂기는 막대 아래 끝의 바로 아래 칸이다. 담기는 쪽지의 왼쪽 아래 칸이다.
- 단계 2는 구역마다 30곳 이상이다. 장식은 테두리까지 구역 안에 있고, 오브제 그림 위에 붙는다.
- 화면은 붙는 곳을 그리지 않는다. 빈 칸, 개수, 진행 막대를 그리지 않는다.

## 점검과 미리보기

```
python design/tools/objects_check.py              # 오류 0이어야 한다
python design/tools/objects_check.py --self-test  # 일부러 틀린 파일을 잡는지
python design/tools/objects_preview.py -o /tmp/objects.html
python design/tools/objects_preview.py -o /tmp/blind.html --blind  # 이름 없이(알아보기 검사)
```

미리보기 HTML과 PNG는 커밋하지 않는다. 대표에게는 비공개 artifact로 보인다.

## 목록

한 줄에 하나씩 적는다. 새 묶음은 그 묶음의 절에 적는다.

이미 다른 곳에 있는 것: 트리(앱), 선물 상자, 빨간 체크 러그, 책장, 노란 방석, 낮은 상, 머그(방 그림 `room-art.ts`).

### 묶음 1 (2026-12-26)

- `cake` 생일 케이크 — 꽂기. 공개 후 초에 불이 켜진다
- `jar` 편지 유리병 — 담기. 공개 후 뚜껑 천이 열린다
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
- `record-player` 턴테이블 — 작은 소품, 탁자 위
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
