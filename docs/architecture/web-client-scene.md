> 독자: 에이전트와 사람. 상태: 초안.

# 웹 클라이언트 구조 — 장면 엔진, 정수 배율, 사람 아이콘

- 이슈 #35, 2026-12-05 frontend-dev. 2026-12-06 #76 2a 반영(3절: 서버가 뽑는 아이콘, 후보 8개, `POST /me/profile`). 문서 목록은 [`web-client.md`](web-client.md) 머리에 있다.
- 표기는 `web-client.md`와 같다: "결정" / "추천" / "가정" / "예정".
- 기준: `design/current/proto-yard.md`("공개일 연출 구도", "배율 S", `sceneGeom`), `design/current/flow-01-entry.md`("마당 아래 공간과 가린 사람", "사람 아이콘"), 12-05 Q1-8·Q0-7.

## 1. 장면 엔진 (`lib/scene/`)

### 1-1. 장면이 쓰이는 곳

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

### 1-2. 렌더 방식

| 선택지 | 장점 | 단점 |
|---|---|---|
| R1 DOM(칸마다 요소) | 접근성·이벤트가 쉽다 | 130×96칸 그림이면 요소가 수천 개. 느리다 |
| R2 SVG(칸마다 사각형) | 선명하다. 요소마다 이름을 달 수 있다 | 사각형 수백~수천 개. a4-home.md가 "SVG 사각형 수백 개" 성능을 걱정했다. 이미지로 구우려면 직렬화 + 글꼴 넣기가 필요하다 |
| R3 canvas 2D + 누르는 곳은 DOM 버튼을 위에 덮기 | 시안(proto-yard, flow-01)이 이미 이 방식이다(캔버스 130×96칸, 정수 배율, 트리·사람은 투명 버튼). 정수 배율로 선명하다. `toBlob()`으로 단체 사진·공유 이미지를 바로 굽는다 | 그림 속 것에 접근성 이름을 줄 수 없다. 그래서 누르는 것은 모두 DOM 버튼으로 덮는다 |
| R4 WebGL·게임 엔진(PixiJS 등) | 움직임이 많을 때 빠르다 | 의존성이 크다. 지금 장면 움직임(불 켜기, 걸어가기, 반짝)에는 넘친다 |

- 추천: R3. 다시 볼 조건: 실제 기기(중간급 Android)에서 공개일 연출이 초당 30프레임 아래로 떨어지면 R4를 본다.

### 1-3. 엔진 안의 나눔 (추천)

```
lib/scene/
  palette.ts      # 픽셀 그림 고유 색
  sprites/        # 칸 그림 데이터: 트리, 별, 눈, 사람 아이콘 부위, 뒷모습(FIG_BACK), 얼굴 장식, 장식
  layout/         # 순수 함수: 배율 S 고르기, 장면 구도(sceneGeom), 사람 자리 10칸, 장식 자리, 말풍선 자리(placeBubble)
  draw/           # canvas 2D에 그리기. imageSmoothingEnabled = false, devicePixelRatio 반영
  motion/         # 연출 시간표(불 켜기, 걸어가기, 반짝), 움직임 시계 `frame-loop.ts`(rAF), 살아 있는 마당 순서표 `living-yard.ts`(순수 함수). 움직임 줄이기면 마지막 장면만
  Scene.svelte    # canvas 하나 + 누르는 곳(DOM 버튼) + 말풍선·칩 자리
  LivingYard.svelte # 살아 있는 마당(#714): 땅 띠·하늘 띠 캔버스 두 장. 기존 장면 캔버스와 따로
  bake.ts         # 단체 사진·공유 이미지를 Blob으로 굽기
```

- `layout/`은 DOM 없이 돈다. 그래서 자리 규칙(proto-yard.md "배율 S", 10자리 고정, 5배 이하 장식 간격 48px 벌리기)을 Vitest로 숫자 검사한다.
- 입력 타입 `SceneInput`에는 사람마다 `{ seat, icon?, nickname?, isMe, state }`와 색 테마, 단계만 있다. 답 본문 칸이 없다. 그래서 장면 엔진은 본문을 받을 수 없다(`web-client.md` 2-2).
- 로그인 전·남기기 전에는 `nickname`·`icon`이 없고 뒷모습을 그린다(12-05 Q0-7, 뒷모습 A안). 이 값은 서버 응답이 정한다. 엔진이 가리는 것이 아니다.
- 장면 위 글자(시즌 이름, 공개일 칩, 말풍선)는 DOM으로 그린다. 이유: 글꼴·대비 검사·스크린리더가 DOM에서만 된다. `bake.ts`로 구울 때만 캔버스에 글자를 쓴다.
- 누르는 곳: `layout/`이 돌려준 영역마다 DOM 버튼을 둔다. 48×48px 이상이다. 버튼끼리 겹치면 proto-yard.md "트리 버튼" 규칙으로 깎는다. 사람 버튼끼리는 4-4 "사람 버튼 자리"를 따른다.

### 1-4. 움직임과 진동

- 결정(11-18): 공개일 연출은 탭이 권유이고 5초 무반응이면 저절로 진행한다. 건너뛰기는 늘 있다.
- `prefers-reduced-motion: reduce`이면 연출은 마지막 장면을 바로 그린다. 반짝임은 그리지 않는다(proto-yard.md). 진동도 하지 않는다(11-18).
- 진동은 `platform.haptics.tick()`으로만 부른다. 불빛이 장식에 달릴 때마다 한 번(11-18 "두두두둥"). 웹 iOS에서는 아무 일도 없다.

## 2. 픽셀 장면을 정수 배율로 그리기

### 2-1. 좌표와 배율

- 논리 격자: 장면 캔버스는 130×96칸이다(proto-yard.md). 모든 자리(트리, 사람, 장식, 말풍선, 누르는 곳)는 칸 단위로 계산한다.
- 배율 S(CSS px / 칸): proto-yard.md 규칙 그대로다. 7, 6, 5 중 ① `62·S ≤ 폭` ② `56 + 88·S + 84 ≤ 높이`를 둘 다 만족하는 가장 큰 값, 없으면 4.
- 결정(#88, PM): 이 절과 2-2의 "높이"는 마당 전체 높이 H다. H = 장면 상자 + 하단 내비 84px. 장면 상자는 하단 내비 아래까지 덮는다. 그래서 `sceneGeom`은 장면 상자 높이를 그대로 H로 받는다(시안 `yardGeom`의 `clientHeight + TABH`와 같은 값). 공개일 연출은 화면 전체가 H다.
- 기기 배율 D(기기 픽셀 / 칸) = `round(S × devicePixelRatio)`. 캔버스는 D로 그린다. 그래서 칸 하나가 늘 정수 기기 픽셀이다.
- CSS 칸 크기 = `D / devicePixelRatio`. DPR이 정수(2, 3)면 S와 같다. DPR이 소수(Android 2.625 등)면 S와 조금 다르다. 소수 CSS px는 괜찮다. 기기 픽셀이 정수이기 때문이다.
- 결정(#88): 캔버스 0열의 x(`left`)와 0행의 y(`top` = T)는 기기 픽셀 경계로 반올림한다(`round(값 × dpr) / dpr`). 그래서 칸 경계가 늘 기기 픽셀 경계다. 오차는 0.5 CSS px 이하다.
- 결정(#88): 캔버스 기기 픽셀 크기 = `round(장면 상자 CSS 크기 × dpr)`(예: 740 × 2.625 = 1942.5 → 1943).
- 캔버스 CSS: `image-rendering: pixelated`. 1:1로 그리므로 원래는 필요 없다. 브라우저가 크기를 다시 맞출 때 흐려지지 않게 둔다. 가정: iOS Safari가 `pixelated`를 지원한다. 첫 PR에서 caniuse로 확인한다.
- 그리기: `ctx.imageSmoothingEnabled = false`. 칸 그림은 `fillRect`(칸 × D)로 그린다. 그림을 미리 굽고 싶으면 `OffscreenCanvas`에 칸 1px로 그린 뒤 D배로 `drawImage`한다(추천: 사람 아이콘처럼 되풀이되는 그림).

### 2-2. 남는 자리

| 자리 | 처리 | 출처 |
|---|---|---|
| 가로 | 캔버스 x=65칸(트리 가운데)을 화면 가운데에 둔다. 넘치는 양옆은 잘린다 | proto-yard.md "가로" |
| 위 | 캔버스 위 남는 곳은 별만 있는 하늘 띠(#0C1230) | proto-yard.md "하늘" |
| 아래 | 같은 배율 앞쪽 눈 바닥(눈길, 발자국, 눈 둔덕, 작은 나무). 아래 탭은 장면 위에 덮는다. 탭이 생겨도 장면을 다시 계산하지 않는다 | flow-01-entry.md "마당 아래 공간"(`addFore`) |
| 세로 자리 | `T = max(56 − 8·S, min(0.45·높이 − 47·S, 높이 − 84 − 96·S))`. 결정(#88): 식의 S 자리에 CSS 칸 크기(D/dpr)를 넣는다. 정수 DPR이면 같은 값이다. 소수 DPR에서도 트리 가운데가 H의 45%에 온다 | proto-yard.md "세로" |
| 넓은 화면(태블릿·데스크톱) | 추천(designer 확인 필요): 앱 기둥 폭을 최대 480px로 두고 가운데에 놓는다. 양옆은 색 테마 바탕색. 그래서 캔버스가 늘 기둥을 덮는다 | 모바일 우선(frontend-dev 정의) |

### 2-3. 크기가 바뀔 때

- `ResizeObserver`가 장면 상자를 본다. 바뀌면 다음 `requestAnimationFrame`에서 S·D·T를 다시 계산하고 다시 그린다.
- 결정(#95): 시작할 때의 첫 구도는 프레임을 기다리지 않고 바로 계산한다(`watchSceneSize`). 이유: 장면이 처음 나타난 화면에 누르는 곳이 함께 있어야 한다. 프레임을 기다리면 첫 화면에서 사람·트리를 눌러도 아무 일이 없었다(인수 e2e가 페이지를 다시 연 바로 뒤 누르는 곳을 누른다).
- 키보드는 장면 크기를 바꾸지 않는다. 장면 상자는 `100dvh` 레이아웃 높이를 쓰고 `visualViewport`를 보지 않는다(`web-client-ui.md` 2절).
- `devicePixelRatio`가 바뀌면(창을 다른 화면으로 옮김) `matchMedia('(resolution: …dppx)')`의 `change`로 다시 계산한다.
- 가로 화면: 디자인이 없다. 추천(designer 확인 필요): 앱은 세로 고정(Info.plist, AndroidManifest). 웹은 같은 규칙으로 그리고 잘림을 받아들인다.

### 2-4. DOM 덮개 맞추기

- `layout/`은 누르는 곳을 칸 단위 사각형으로 돌려준다(`{ id, x, y, w, h, label }`).
- `Scene.svelte`가 CSS px로 바꾼다: `left = 장면 왼쪽 + (x − 보이는 왼쪽 칸) × 칸 크기`, 위도 같다.
- 바꾼 상자가 48×48px보다 작으면 가운데를 두고 48px까지 넓힌다. 겹치면 proto-yard.md "트리 버튼" 규칙으로 깎는다.
- 말풍선·칩·장면 제목도 같은 변환으로 놓는다(`placeBubble`).

### 2-5. 테스트

| 화면(CSS px) | DPR | S | D(기기 px/칸) | 비고 |
|---|---|---|---|---|
| 320×568 | 2 | 4 | 8 | 폭으로는 5지만 높이 조건(580 > 568)으로 4 |
| 360×740 | 3 | 5 | 15 | |
| 360×740 | 2.625 | 5 | 13 | CSS 칸 4.952px |
| 390×844 | 3 | 6 | 18 | proto 기준 화면 |
| 430×932 | 3 | 6 | 18 | 7은 폭 434 이상 |
| 390×844 | 2 | 6 | 12 | |

1. Vitest: `pickScale({ width, height, dpr })`가 위 표를 돌려준다. 높이는 장면 상자 높이다(브라우저 도구 막대를 뺀 값).
2. Vitest: 위 화면마다 누르는 곳 상자가 모두 48×48px 이상이고 장면 상자 안에 있다.
3. Playwright: 360·390·430 폭, DPR 2·3에서 캔버스 `width`가 `CSS 폭 × DPR`과 같고, 트리 버튼 가운데 점의 캔버스 색이 트리 색 목록 안에 있다(덮개가 그림과 맞는지).

## 3. 사람 아이콘 (부위 조합)

결정(12-05 Q1-8, 12-06 대표): 부위 조합 아이콘이다. **서버가 뽑는다**(12-05 D-7 "클라이언트가 뽑는다"를 덮음). 아이콘은 서비스 전체에서 하나만이다(비교 키, 380,160가지). 꾸미기는 아지트와 함께다. 계약은 `contracts/answers.md` "사람 아이콘"·`GET/POST /me/profile`·`POST /me/icon-candidates`(#76 2a), 부위 표는 `design/current/person-icon-parts.md`.

### 3-1. 데이터 모양 (결정, 계약 `Icon`)

```ts
// lib/api/wire.ts IconWire = 생성 타입 components['schemas']['Icon']. 손으로 옮겨 적지 않는다.
type Icon = {
  skin: number;            // 0–4
  hair_style: number;      // 0–3  짧은, 긴, 단발, 양갈래
  hair_color: number;      // 0–7
  headwear: number;        // 0–4  0 없음, 털모자, 귀마개, 베레모, 리본
  headwear_color: number;  // 0–7
  accessory: number;       // 0–1  0 없음, 안경
  accessory_color: number; // 0–7
  outfit_color: number;    // 0–7
  scarf_color: number;     // 0–7
};
```

- 값과 뜻은 계약 "사람 아이콘" 표와 `person-icon-parts.md` 1절 그대로다. 서버는 받은 9개 값을 그대로 저장하고 돌려준다. 응답에 비교 키(`icon_key`)는 없다. 웹은 비교 키를 만들지 않는다(겹침 판단은 서버 몫).
- 서버가 주는 곳: `GET /me/profile`의 `icon`, `POST /me/icon-candidates`의 `candidates[]`, `AnswerItem.author_icon`, 시즌 요약 `participants[].icon`. 화면 모델은 `AnswerView.authorIcon`, `SeasonParticipant.icon`.
- 부위 목록 판 규칙
  1. 목록에는 뒤에만 더한다. 있던 번호의 뜻·색을 바꾸거나 지우지 않는다(12-06 대표).
  2. 그리는 코드는 모르는 키는 무시하고 그린다(뒤에 더한 부위를 옛 화면이 받을 때). 범위 밖 값·빠진 키는 기본 아이콘(모든 값 0)으로 그린다. 오류를 내지 않는다.
  3. 부위 목록(`lib/scene/sprites/person/parts.ts`)은 계약 표와 같아야 한다.

### 3-2. 그림

- 모듈: `lib/scene/sprites/person/`
  - `parts.ts`: 부위 목록과 색.
  - `render.ts`: `renderPerson(icon, size, { scarf })`가 칸 격자(`Grid`, 둘레 테두리 1칸 포함: 20×22, 9×13, 14×14)를 돌려준다. `personSprite(icon, size, { scarf })`는 테두리 전 글자 지도(`map`)와 글자 → 색(`colors`)이다(장면 캔버스가 눈길 사람을 그릴 때 쓴다, `sprites/people.ts`). `size`는 `large`(18×20칸, 닉네임 짓기·아지트), `small`(7×11칸, 눈길 `FIG`), `face`(12×12칸, 목록 `AV`). 작은 그림·얼굴은 머리 실루엣(부위 표 4절)만 더한다. `scarf`는 옷차림 층(기본 두름).
  - `back.ts`: `renderBack(colors)`가 뒷모습 7×11칸(`FIG_BACK`)을 돌려준다.
  - `describe.ts`: `describePerson(icon)`가 스크린리더 이름을 만든다("갈색 긴 머리, 분홍 리본, 파란 옷"). 피부색은 읽지 않는다(flow-01-entry.md).
- 결정적: 같은 `icon`은 늘 같은 격자다. `render.ts`는 무작위·시각·기기 값을 쓰지 않는다.
- 몸 구조(모자 → 머리 → 얼굴 → 목도리 → 옷 → 다리)는 하나다. 부위만 칸 마스크를 갈아 끼우고 색 자리를 채운다.

### 3-3. 후보와 "다른 얼굴" (결정 12-06)

- 웹은 아이콘을 뽑지 않는다. 닉네임 짓기 화면을 열 때 `POST /me/icon-candidates`로 후보를 받는다(서버가 안 쓰인 비교 키에서 무작위로 최대 8개).
- 처음 보이는 얼굴은 후보의 첫째다. "다른 얼굴"은 받은 후보의 다음 것을 보인다. 후보를 다 보면 `POST /me/icon-candidates`를 다시 부른다. 몇 번이든 누를 수 있다(flow-01-entry.md).
- 프로필 수정 화면(`/more/profile`, #487)의 얼굴 영역도 같은 후보 처리(`features/auth/faces.ts` `FacePicker`)를 쓴다. 다른 점: "얼굴 바꾸기"를 눌러 얼굴 시트(#644 C1)를 열 때 후보를 부르고(시트를 닫았다 다시 열면 받은 후보를 `rewind()`로 첫째부터 보인다, 다시 부르지 않는다), 기기 임시 저장(3-4)을 쓰지 않고(`keepOnReturn: false`, 새로고침하면 시트가 닫힌 첫 화면), 처음 후보 실패의 한 줄(49)·429 안내(47·48)는 같다. "다른 얼굴" 뒤 후보 요청 실패는 토스트 "새 얼굴을 받지 못했어요" + 다시 시도하기.
- 후보 요청 제한: 계정당 60초에 10번, 1시간에 100번(넘으면 `429` + `Retry-After`). 8개씩 받으니 손으로 누르는 속도로는 닿지 않는다(추천). 닿으면 지금 보이는 얼굴을 그대로 두고 "다른 얼굴"만 `Retry-After` 동안 쉰다. 안내(대표 12-07 2차, `design/current/flow-01-entry.md` "얼굴 안내" 47·48): 60초 이하는 꺼진 버튼 안 남은 시간(`다른 얼굴 0:42`, 문장 없음), 61초 이상은 버튼 아래 `.faceslot`의 기다림 꼬리표 "새 얼굴은 {N}분쯤 뒤에 다시 받을 수 있어요."(`role="status"`, 버튼 `aria-describedby`, 길이 말은 `wait.ts` `waitLength`). 경계는 `wait.ts` `SHORT_WAIT_MAX_SEC`(60). `Retry-After`가 없으면 `FALLBACK_WAIT_SEC`(60, 짧은 쪽). 남은 횟수는 보이지 않는다.
- 처음 후보가 0개(`candidates: []`)이거나 받지 못했으면(끊김·`5xx`·`429`) 기기 임시 저장(3-4)의 얼굴이 있으면 그것을 보인다. 없으면 얼굴 자리는 비우고(스크린리더 이름 없음) "다른 얼굴" 아래 `.faceslot`에 49 "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요."(`role="alert"`, 까닭을 나누지 않음)를 두고, "이 이름으로 남기기/시작하기"는 꺼 둔다(얼굴이 보이면 켜짐). "다른 얼굴"이 다시 받는다. 자동 재시도 없음. 처음 요청이 `429`면 49 대신 위 기다림(47·48), 쉼이 끝나도 얼굴이 없으면 49. 결정: 대표 12-07 2차(mobile-a4.md, 12-06 12차의 임시 "다시 시도하기"를 덮음). 저장 버튼은 늘 보이고 닉네임이 빈 칸이어도 켜져 있다(얼굴이 없을 때만 꺼짐). 얼굴이 있을 때 후보 요청만 막히면 "다른 얼굴"만 꺼진다. 코드는 `features/auth/face-policy.ts` 한 곳.
- 후보 429는 "다른 얼굴"만 `Retry-After` 초 동안 끈다(남은 횟수는 보이지 않는다. 남은 시간은 47·48 안내로, 12-07 2차). 보이던 얼굴과 저장은 그대로다(#118).
- 서버는 후보를 잡아 두지 않는다. 그래서 저장 때 다른 사람이 먼저 가져가면 `409 icon_taken`이다(3-4).
- 뒷모습(로그인 전·남기기 전 눈길, 12-05 Q0-7 A안): 자리마다 모자·모자 띠·머리·목도리·옷 색을 무작위로 뽑는다. 그 사람의 실제 아이콘과 상관없다. 들어올 때마다 다시 뽑는다. 난수는 `Math.random`이어도 된다(보안과 상관없음). 서버는 사람 수만 준다. 이것은 아이콘이 아니라 장식이라 12-06 결정과 상관없다.

### 3-4. 저장과 기기 임시 저장 (결정 12-06, 12-05 D-7의 임시 저장 유지)

- 결정: 서버 저장은 "이 이름으로 남기기/시작하기"를 누를 때 닉네임과 같은 요청 `POST /me/profile {"nickname", "icon"}`으로 한다. 그 전에는 서버에 없다. 성공은 `201`(또는 같은 값으로 이미 지었으면 `200`)이고 응답 `{nickname, icon}`이 계정의 값이다.
- 처음 짓기에 `PUT /me/nickname`을 쓰지 않는다. 닉네임이 없는 계정의 `PUT /me/nickname`은 `409 profile_required`다. `PUT /me/nickname`은 닉네임 바꾸기 전용이다.
- 닉네임이 있는지는 `GET /me/profile`(또는 `GET /me/nickname`)로 본다. 둘 다 `null`이면 닉네임 짓기를 연다.
- `POST /me/profile`의 오류: `nickname_taken`은 닉네임 칸 오류(얼굴은 그대로). `icon_taken`은 그 얼굴을 다른 사람이 먼저 가져간 것이다(닉네임도 저장되지 않았다). 결정(PM 12-06, #118): `POST /me/icon-candidates`를 새로 불러 그 첫째를 보이고(받아 둔 다음 후보를 쓰지 않는다), 이름은 그대로, 칸 오류 없이 사람이 한 번 더 누른다. 자동으로 다시 보내지 않는다(`requirements/person-icon-nickname.md`, 12-06 N2). 토스트 46 "그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요"를 먼저 띄우고, 그 뒤 "새 얼굴: …"을 읽는다(대표 12-07 2차). `profile_exists`는 다른 기기에서 이미 지은 것이다. `GET /me/profile`로 다시 읽고 짓기를 닫는다. 따로 안내하지 않는다(알림은 "남겼어요" 하나, 12-07 2차). 끊김은 칸 아래 27, 그 밖 오류는 28(로그인 단계도 같다, 12-07 2차). `invalid_icon`은 웹 잘못이라 임시 저장을 지우고 후보를 다시 받는다(#118: `FacePicker.replace({ forget: true })`).
- 결정(대표 12-05 D-7, 12-06 12차): 기기에 임시 저장한다. 닉네임 짓기에서 받은 **서버 후보 묶음과 지금 커서**를 쓰던 글과 같은 저장 어댑터(`platform.storage`)에 `iconDraft` 키로 둔다. 값 `IconDraft = { v: 1, candidates: Icon[], index, ownerUserId }`(`lib/platform/types.ts`). 서버 값 그대로이고 번호·토큰은 없다.
  1. 화면을 떠났다 돌아오거나 새로고침해도 같은 얼굴(같은 묶음, 같은 커서)을 보인다. 서버 후보는 처음 들어올 때만 받는다.
  2. "다른 얼굴"을 누르면 커서(새 묶음이면 묶음과 커서)를 덮어쓴다.
  3. 프로필 저장(`POST /me/profile` `201`·`200`, 또는 `409 profile_exists` 뒤 이어 남김)이 성공하면 지운다. `icon_taken`이면 새 묶음으로 덮어쓴다. 로그아웃·계정 삭제 때도 지운다(쓰던 글과 같은 규칙, `web-client-parts.md` 2-5). `ownerUserId`가 지금 계정과 다르거나 모양이 틀리면 쓰지 않고 지운다.
  - 유지한 얼굴을 그사이 다른 사람이 가져갔으면 저장 때 `icon_taken` 흐름을 탄다.
  - 이유: 얼굴이 바뀌면 "내 얼굴을 받았다"는 느낌이 깨진다. 값은 개인정보가 아니다. 임시 저장한 후보는 서버가 잡아 두지 않으므로 저장 때 `icon_taken`이 날 수 있다(위 오류 처리).
- 적용(#118): `features/auth/faces.ts`(`FacePicker`), `face-policy.ts`(처음 실패·기기 유지 두 정책), `login.ts`(`fetchIconCandidates`, `saveProfile`), `state.svelte.ts`(`GET /me/profile`, `auth.icon`), `LoginSheet.svelte`. 그림은 `lib/scene/PersonIcon.svelte`(SVG, `role="img"`, 이름 "내 사람 아이콘: …"). 단위 테스트 `faces.test.ts`(기기 유지·처음 실패), `sprites/person/person.test.ts`. 인수 테스트: `tests/acceptance/flow-01/profile.e2e.ts`(후보·저장·오류), `profile-keep.e2e.ts`(기기 유지·처음 실패), `nickname-face.e2e.ts`(후보 429 쉬기, 낭독 이름, 그림 크기).

### 3-5. 테스트

1. 스냅샷(Vitest): 고정 `icon` 여덟 개(부위마다 끝값 포함)의 `renderPerson` 격자를 글자 그림으로 저장해 비교한다. 같은 `icon`을 두 번 그리면 같다.
2. 전수 검사(Vitest): 9개 값의 모든 조합(5 × 4 × 8 × 5 × 8 × 2 × 8 × 8 × 8)을 다 돌기엔 많으므로 부위별 끝값 조합과 무작위 표본을 그려 예외가 없고 격자 크기가 맞다(추천).
3. 범위 밖(Vitest): 범위 밖 값, 빠진 키 → 기본 아이콘, 예외 없음.
4. 후보(Vitest·Playwright, 모의 API): 화면이 후보 첫째를 보이고, "다른 얼굴"이 다음 후보를 보이며, 다 보면 `POST /me/icon-candidates`를 다시 부른다. 웹 코드에 아이콘 난수가 없다(원칙 검사 추천).
5. 저장(Vitest·Playwright): 처음 짓기는 `POST /me/profile` 한 번에 닉네임과 보인 얼굴을 보내고 `PUT /me/nickname`을 부르지 않는다. `icon_taken`이면 다음 후보로 바뀐다.
6. 임시 저장(Vitest·Playwright): 닉네임 짓기에서 새로고침해도 같은 얼굴, `POST /me/profile` 성공 뒤 `iconDraft` 키 없음.

## 4. 적용 (#88, 장면 엔진 첫 단계)

- 2026-12-05 frontend-dev. 범위: 1-3의 `layout/`, `draw/`, `motion/`, `palette.ts`, `Scene.svelte`, `bake.ts` 자리, 데모 경로. 사람 아이콘(3절)과 공개일 연출은 다음 이슈다.
- 인수 테스트: `web/tests/acceptance/scene/`(test-designer). 공개 이름은 그 폴더의 `README.md` 표와 `contract.ts`가 원본이다.

### 4-1. 파일

| 파일 (`web/src/lib/scene/`) | 하는 일 |
|---|---|
| `types.ts` | `SceneInput`, `ScenePerson`, `SceneGeom`, `CssBox` 등. `index.ts`가 타입을 내보낸다 |
| `palette.ts` | 픽셀 그림 고유 색. `SKY` #0C1230, `SNOW` #ECEEFB, `TREE_COLORS`, `THEME_CLASS` |
| `layout/scale.ts` | `pickScale`, `sceneGeom`, 칸 → CSS px(`cssX`, `cssY`), 달 자리 |
| `layout/seats.ts` | 공개 전 사람 자리 10칸, 폭별 줄 나누기, 사람이 서는 차례 `waitingSeatOrder`(4-3) |
| `layout/hit.ts` | `toCssBox`, `sceneHitBoxes`, `pickPersonAt`(4-4) |
| `sprites/grid.ts` | 칸 격자. 칸마다 불투명 단색 하나 |
| `sprites/yard.ts` | 캔버스 130×96칸 그림(시안 `Y3.paint`를 옮김). 트리 칸 판별 `inTree` |
| `sprites/ground.ts` | 위 하늘 띠(`addBands`), 아래 앞쪽 눈 바닥(`addFore`) |
| `sprites/person/` | 사람 그림(#118): `parts.ts` 부위 표, `render.ts` 큰·작은·목록 그림, `describe.ts` 스크린리더 이름(피부 없음), `back.ts` 뒷모습(무작위 색). 장면 밖 그리기는 `PersonIcon.svelte` |
| `sprites/people.ts` | 눈길 위 사람(#116): 아이콘이 있으면 작은 그림, 없으면 뒷모습(색은 장면 씨앗과 자리로 정함) |
| `draw/index.ts` | `drawScene`: 칸 격자를 기기 픽셀로 칠한다 |
| `motion/index.ts` | `prefersReducedMotion`, 반짝임 박자 |
| `motion/frame-loop.ts` | `createFrameLoop(step)`: `requestAnimationFrame`이 부를 때마다 지난 시간(dt, 100ms에서 자름)을 `step`에 준다. 별 반짝·고리 반짝 점·살아 있는 마당·창밖 눈이 쓴다(#714). 세우면 그 자리에서 이어진다 |
| `motion/living-yard.ts` | `createLivingYard({ seed, width, height, blocked })` → `castAt`·`slots`·`frame`·`still`(#714 1단계). 씨앗 → 출연진(처음부터 땅 둘 + 하늘 0~1, 4분마다 하나 바꿈) → 5~8초 칸 순서표(첫 칸 1.5초 토끼, 둘째 칸 눈싸움, 쉼 r<0.1, 12-24 #737 F7a) → 사건 모양(토끼, 눈싸움 아이 둘, 별똥별)·발자국. DOM·시계·`Math.random`을 모른다. 사건이 지나는 모든 자리가 금지 구역과 겹치면 그 사건을 건너뛴다(칸은 남는다). 같은 모듈에 값 함수가 있다: `livingGapMs`·`livingSlotIsRest`·`bandStarCount`·`sceneTwinklingStarCount`·`livingSnow`(눈 두 겹의 눈송이 자리)·`livingLayersAfterDrops` |
| `sprites/living.ts`, `draw/living.ts` | 토끼·아이 칸 그림(칸 3px)과 띠 캔버스에 칠하기(바뀐 사각형만 지우고 다시 칠한다) |
| `draw/me-ring.ts` | 얼굴 공 둘레 칸 고리와 반짝 점 계산·칠하기(#714 R1-C). 칠하는 부품은 `features/yard/MeRing.svelte` |
| `LivingYard.svelte` | 땅 띠·하늘 띠 캔버스 두 장(`[data-living-yard]`, `aria-hidden`, 누름 없음). 금지 구역을 DOM에서 읽고(누르는 것·말풍선·머리 띠·아래 탭·`data-living-block`, 둘레 6px) 배치가 바뀌면(MutationObserver·ResizeObserver) 같은 씨앗으로 계획을 다시 짠다. 8fps 걸음으로 칠한다. 평균 프레임이 24ms를 넘으면 앞 눈 겹(`drops` 1) → 하늘 → 땅 순서로 끈다(다시 켜지 않음. 뒤 눈 겹은 남는다). 움직임 줄이기는 `still()` 한 번 |
| `watch.ts` | `watchSceneSize`: 2-3 그대로. 브라우저 API는 `env`로 받는다 |
| `bake.ts` | `bakeScene`: 정지 장면을 PNG Blob으로. `OffscreenCanvas`가 없으면 `null`. 캡션 글자는 단체 사진 이슈에서 더한다(예정) |
| `Scene.svelte` | canvas 하나(`aria-hidden="true"`) + 누르는 곳 DOM 버튼. 장면 상자에 `THEME_CLASS` 클래스를 단다. #89: 선택 props `overlay`(Snippet, 구도 `SceneGeom`을 받는다)로 장면 위 글(마당 말풍선)을 장면 칸 좌표로 얹는다 |

### 4-2. 그리기

- `drawScene`은 장면 상자 전체를 칠한다. 캔버스 위 줄은 하늘 띠, 0–95줄은 캔버스 그림, 그 아래는 앞쪽 눈 바닥이다.
- 칸 (x, y)는 기기 픽셀 `(X0 + x·D, Y0 + y·D, D, D)`다. `X0 = round(left × dpr)`, `Y0 = round(top × dpr)`.
- `drawScene`은 불투명 단색 `fillRect`만 쓴다. 같은 색 칸은 가로로 이어 한 번에 칠한다.
- 시안의 투명 겹침(`globalAlpha`)은 격자에 칠할 때 아래 색과 미리 섞는다. 결과는 단색이다.
- 결정: 트리 칸에는 겹침을 칠하지 않는다. 트리 칸 색은 `TREE_COLORS`에만 있다. 이유: 덮개 맞춤 검사(2-5 3)가 트리 버튼 가운데 점의 색을 그 목록에서 찾는다. 그래서 시안과 두 곳이 다르다. ① 트리 위 별빛 겹침을 그리지 않는다. ② 트리 불빛 둘레 3×3 겹침을 그리지 않는다.
- 캔버스 130칸보다 장면이 넓으면 캔버스 줄과 눈 바닥 줄은 양끝 칸 색을 늘인다. 하늘 띠는 `SKY`로 채운다.
- 반짝임: 움직임 줄이기가 아니면 하늘 띠 별 중 4분의 1이 700ms마다 어두워진다. 움직임 줄이기면 `time`과 상관없이 같은 그림이다. 시계는 `createFrameLoop`이 쌓은 시간이다(#714: 예전 `setInterval`을 바꿨다). `Scene`의 `paused`(마당 정지 단추)이면 그 박자에서 서고 풀면 이어진다.
- 살아 있는 마당(#714, `LivingYard.svelte`): 기존 장면 캔버스는 `TWINKLE_MS`마다 전체를 다시 그리므로 같은 캔버스에 얹지 않는다. 땅 띠·하늘 띠 캔버스 두 장이 따로 있고 그림 순서는 장면 → 살아 있는 마당 → 버튼·말풍선이다. 움직이는 것은 동시에 3개 이하, 발자국 24개 이하. 공개 후 마당과 공개 전 마당이 같이 쓴다(#765): 상태("정지"·덮임·느린 기기·움직임 줄이기)는 `features/yard/yard-motion.svelte.ts`의 `createYardMotion`, 층과 "정지"·"재생" 단추는 `YardMotion.svelte`다. 땅 사건의 자리는 `settleGround`가 금지 구역을 뺀 맞는 자리에서 씨앗으로 뽑는다(없을 때만 건너뜀). 눈 두 겹(#737 F7a)은 캔버스가 아니라 CSS 애니메이션 DOM(`LivingSnow.svelte`, `[data-living-snow="back"|"front"]`, `aria-hidden`, 누름 없음)이고 `Scene`이 그린다: 뒤 겹은 장면 캔버스 위에 트리 칸을 마스크로 뺀 채, 앞 겹은 사람 버튼 아래에 둔다. 멈춤은 `animation-play-state`, 움직임 줄이기에서는 그리지 않는다. 하늘 띠 별이 늘고(`bandStarCount`) 장면 별 46개 가운데 24개가 반짝이는 값은 `Scene`의 `living` 속성이 정한다(기본은 공개 후만, 공개 전 `Yard`는 켠다, #765). 사람 그림(뒷모습·얼굴)은 `living`과 상관없이 `phase`가 정한다.
- 트리 가장자리 선(#691, `draw/ring.ts` `drawTreeRing`): 키보드 초점(`:focus-visible`)일 때만 있다. 트리 모양(층·밑동·별, `sprites/yard.ts` `treeShapeCells`) 둘레 바깥에 노랑 + 바깥 남색 받침 2px 고정 선을 장면 그림 위 캔버스 하나(`aria-hidden`, 누름 없음)에 그린다. 네모 `outline`은 없다(`forced-colors: active`에서만 `outline`). 마우스·터치로 온 초점에는 선이 없다. 마당에는 반짝 쉼이 없다(12-23 #714, 앞 판 `pulse` 속성·5초 반짝은 없앴다. 공개일 연출의 것은 그대로).
- 공개 후 그림은 불 켜진 트리다(시안 1안, 방울 없음). 얼굴 장식은 장면 위에 얹는 버튼이다(`features/yard/RevealedYard.svelte`, 자리 `scene/layout/ornaments.ts`, #201).
- 장면 아래 칸의 바닥(#871): 장면 상자 밑에 다른 것(공개일 질문 줄)을 둘 때는 `SceneGround.svelte`로 바탕을 잇는다. `drawGround`(`draw/index.ts`)가 장면과 같은 구도로 아랫변 칸을 거울처럼 뒤집어 그린다(사람 제외). 장면 상자는 겹치지 않고 위에서 끝난다.

### 4-3. 사람 자리 (공개 전, proto-yard.md "좁은 화면 자리 배치")

- 결정(#95, 대표): 앞줄 자리 수 `nF = min(8, max(6, floor(W / 48)))`(W = 장면 폭 CSS px), 나머지 `10 − nF` 자리는 뒷줄. 384px 이상 8+2, 336–383px 7+3, 336px 미만 6+4(288px 미만도 6+4).
- 자리 → 줄·칸은 W로만 정한다(`waitingSeatSlot`). 누가 있는지·들어온 순서와 상관없다. 그래서 새 사람이 들어와도 다른 사람 자리가 움직이지 않는다.
- 결정(#678, 대표 12-22 "가운데부터 채우기"): 몇 번째 사람이 어느 자리에 서는지는 `waitingSeatOrder(W)`가 정한다. 자리의 칸 위치는 그대로다. 앞줄은 가운데에서 바깥으로 번갈아, 가운데가 둘이면 왼쪽 먼저: nF = 8 `3,4,2,5,1,6,0,7`, nF = 7 `3,2,4,1,5,0,6`, nF = 6 `2,3,1,4,0,5`. 앞줄이 다 차면 뒷줄 안쪽(6·7, 그 폭에서 쓰일 때) → 바깥(8·9). 나도 다른 사람과 같은 차례다(나 혼자면 앞줄 가운데). 마당(`features/yard/Yard.svelte`)이 장면이 알려 준 폭 W(`Scene`의 `onSize`)로 사람 i에게 `waitingSeatOrder(W)[i]`를 준다. 공개일 연출 걸어옴(`RevealStage.svelte`)과 공개 후 31명 이상 마당(standing, `RevealedYard.svelte`)도 같은 차례를 쓴다(#714): 연출·마당 모두 장면 폭 W로 `waitingSeatOrder(W)`를 쓰고, 31명 이상은 팻말 자리(3·4)를 뺀 `standSeatOrder(W)`(`layout/crowd.ts`)다. 나 먼저라서 나는 앞줄 가운데(31명 이상은 팻말 바로 옆)에 선다. 자리의 칸 위치와 걸어옴 출발 규칙은 그대로다.

| 자리 | 그림 왼쪽 위 칸(줄이기 전) | 줄 |
|---|---|---|
| 0 … nF−1 | 그림 가운데 x = 65 + (j − (nF−1)/2) × 12, y 83. nF = 8이면 x 19, 31, …, 103 | 앞줄 |
| 8 | B0: x 26, y 70 | 뒷줄 왼쪽 바깥(언제나) |
| 6 | B1: x 40, y 70 | 뒷줄 왼쪽 안쪽(6+4일 때) |
| 7 | B2: x 79, y 70 | 뒷줄 오른쪽 안쪽(7+3, 6+4일 때) |
| 9 | B3: x 93, y 70 | 뒷줄 오른쪽 바깥(언제나) |

- 그림은 7×11칸이다. 발밑 그림자 한 줄이 y + 11에 있다.
- 화면 폭 맞춤(시안 `fitRows`): 줄마다 가운데(65)를 두고 간격만 좁힌다. 배율 `k = min(1, (보이는 칸 − 7 − 2.4) / (줄 양끝 가운데 거리))`.
- 결정(#88, #95): 줄 양끝은 그 줄의 칸 전체로 잡는다. 앞줄은 0 … nF−1, 뒷줄은 B0 … B3(B1·B2를 쓰지 않는 폭에서도). 이유: 누가 더 들어와도 다른 사람 자리가 움직이지 않는다.
- 결정(#88): 그림의 x는 칸으로 반올림한다(칸 경계에 그린다, `waitingSeatCell`). `drawScene`도 이 칸에 그린다. 사람 버튼은 반올림 전 그림 가운데로 자리를 잡는다(4-4 "사람 버튼 자리"). 시안과 같다.
- 384px 이상은 #88의 값과 한 칸도 다르지 않다.
- 결과(#95, 10명): 버튼 가운데가 그림 가운데에서 벗어난 거리(최대). "반올림 전"은 명세(proto-yard.md 4)의 값, "그린 그림"은 칸으로 반올림해 그린 그림 가운데에서 잰 값(반 칸까지 더 벌어진다).

| 화면 | 앞줄·뒷줄 | 앞줄 겹침 | 반올림 전 앞줄 / 뒷줄 | 그린 그림 | 뒷줄·앞줄 |
|---|---|---|---|---|---|
| 320×568 dpr 2 | 6+4 | 없음 | 0 / 0px | 2.0px | 맞닿음(뒷줄 4px 올림) |
| 360×740 dpr 2.625 | 7+3 | 없음 | 0.92 / 0.92px | 2.67px | 맞닿음(뒷줄 2.1px 올림) |
| 375×812 dpr 3 | 7+3 | 없음 | 0 / 0px | 3.0px | 맞닿음(올리지 않음) |
| 390×800 dpr 3, 390×844 dpr 3 | 8+2 | 없음 | 1.2 / 0px | 3.0px | 맞닿음(올리지 않음) |
| 430×932 dpr 3 | 8+2 | 없음 | 0 / 0px | 2.2px | 맞닿음(올리지 않음) |

- 폭 288–480px, 높이 560–1000px, dpr 1·1.5·2·2.625·3·3.5 전체에서 반올림 전 최대는 앞줄 4.65px(384×668 dpr 2.625), 뒷줄 5.70px(291×560 dpr 1, 장면 끝에서 안으로 민 B3)다. 그린 그림에서는 최대 약 7.33px(294×560 dpr 1.5 뒷줄). 검사: `scene.test.ts`가 위 표 화면마다 표 값 + 0.05px, 무작위 화면은 앞줄 4.70px·뒷줄 5.75px·그린 그림 = 그 값 + 반 칸을 상한으로 본다.
- 0–9가 아닌 자리, 같은 자리의 두 번째 사람은 그리지 않고 버튼도 없다.

### 4-4. 누르는 곳

- `sceneHitBoxes`는 Tab 순서대로 돌려준다: 트리 → 사람(이름 가나다순).
- 트리 버튼: proto-yard.md "누르는 영역 규칙" 그대로다. 이름은 공개 전·공개 후 모두 "트리: 질문 보기"다(시안 `treeButton`과 같다).
  - 깎기(#95): 앞줄·뒷줄 안쪽(B1·B2) 사람 버튼에 걸리면 아래끝을 그 버튼 위끝까지 먼저 깎고, 그다음 줄어든 상자로 뒷줄 바깥(B0·B3) 버튼에 걸리면 옆을 깎는다(가운데 65칸보다 왼쪽 사람은 왼쪽 끝, 오른쪽 사람은 오른쪽 끝). 사람 순서와 상관없이 같은 결과다. 내 사람은 "나" 표 16px까지 피한다.
- 사람 버튼(공개 전): 48 × (11·칸 + 12)px. `id`는 `seat:<자리>`다.
- 사람 버튼 자리(#88, #95): 10자리 모두의 자리를 한 번에 정하고, 있는 사람만 버튼을 둔다. 그래서 누가 더 들어와도 버튼이 움직이지 않는다.
  - 앞줄 가로: 버튼 가운데 간격 `p = min(max(그림 간격, 48), (W − 48) / (nF − 1))`. 줄 가운데(그림 가운데들의 가운데)를 두고 `p` 간격으로 놓는다. 줄이 장면 밖이면 줄째로 안으로 민다.
  - 뒷줄 가로: B0–B3 버튼마다 따로 장면 안으로 민다(왼쪽 0 이상, 오른쪽 W 이하). 그다음 B1 왼쪽 ≥ B0 왼쪽 + 48, B2 왼쪽 ≤ B3 왼쪽 − 48로 민다. 줄째로 밀지 않는다(가운데가 비어 있다).
  - 세로: 앞줄 위끝 = 88.5칸의 CSS y − 높이/2. 뒷줄 위끝 = min(75.5칸의 CSS y − 높이/2, 앞줄 위끝 − 높이). 높이는 그대로다.
  - 결정(#95, 대표): 48px 하한이 먼저다. W ≥ 288px이면 사람 버튼끼리 겹치지 않는다. W < 288px이면 앞줄 이웃 버튼끼리만 `(288 − W) / 5`px 겹친다(240px 9.6px). 다른 쌍은 겹치지 않는다. 버튼 크기는 줄이지 않는다.
  - 결정(#95, 대표): 겹친 곳을 포인터(터치·마우스)로 누르면 누른 점에서 버튼 가운데까지 거리가 가장 짧은 사람 버튼이 눌린다. DOM 순서로 정하지 않는다. 구현: `Scene.svelte`가 사람 버튼의 `click` 좌표(장면 상자 기준)로 `pickPersonAt`(그 점을 덮는 사람 버튼 중 가운데가 가장 가까운 것)을 부른다. 키보드(Enter/Space, `detail` 0)는 포커스된 버튼 그대로다. 버튼은 각각 `button`·이름을 그대로 가진다. 포커스 링은 버튼 전체에 그린다.
  - 검사: `src/lib/scene/scene.test.ts` "사람 버튼끼리 겹치지 않음"(240×600, 264×640 dpr 3, 320×568, 360×740 dpr 2.625, 390×800, 390×844, 430×932에서 1–10명 모든 조합, 폭 240–480 무작위)과 "겹친 곳 누르기". 그린 그림 가운데는 288px 이상에서 자기 버튼 가장자리에서 12px 이상 안쪽이다. 인수 테스트 `tests/acceptance/scene/narrow-seats.*`.
- 사람 버튼 이름: 닉네임. 닉네임이 없으면 "기다리는 사람". 나는 뒤에 "(나)"를 붙인다. 내 버튼 위에 "나" 표(16px, `aria-hidden`)를 둔다. 표는 누르기를 받지 않는다(`pointer-events: none`). 뒤에 선 사람 버튼 아래끝 16px과 겹치기 때문이다. 검사: `tests/e2e/scene-me-tag.e2e.ts`(데모 경로 쿼리 `?names=…&me=…`, 앞줄 양끝과 뒷줄 안쪽의 나).
- 공개 후: 트리 버튼 하나 + 얼굴 장식 버튼(읽는 사람은 이름이 닉네임, 함께하지 않은 사람은 "얼굴 장식", #201). 트리 이름은 읽는 사람 "트리: 모두의 답 읽기".
- 결정(#88): 누르는 곳이 장면 상자 밖으로 나가면 크기를 두고 안으로 민다.

### 4-5. 입력 값

- `ScenePerson.state` 값(#282): `'waiting'`(공개 전 눈길에서 기다리는 사람)과 `'standing'`(공개 후 31명 이상 마당의 눈길에 서 있는 사람, 같은 자리·같은 그림·사람 버튼). 공개 전 단계는 waiting만, 공개 후 단계는 standing만 그린다. 공개일 연출의 걷는 사람·불빛·장식은 장면 엔진 밖(features/yard RevealStage)이 `Scene passive`(누르는 곳 없이 그림만) 위에 DOM으로 얹는다. 16–30명 장식 자리 `midSeats`·모양 `crowdMode`는 `layout/crowd.ts`.
- `ScenePerson.icon`: 계약 `Icon` 객체 모양(`PersonIcon`). 있으면 `renderPerson(icon, 'small')`로 그린다(#118).
- 사람 그림(#118): 아이콘이 있는 사람은 `renderPerson(icon, 'small')`, 없는 사람(로그인 전·남기기 전 `people_count`만큼, 최대 10명)은 `renderBack`(얼굴 없음). 뒷모습 색은 `Scene.svelte`가 띄울 때 뽑은 씨앗(`DrawOptions.backSeed`)으로 무작위다.
- `colorTheme` → 장면 상자 클래스: `THEME_CLASS`(`night` → `theme-night`, `fir` → `theme-fir`). `tokens.css`의 색 테마 클래스와 하나씩 맞는다(인수 테스트 `palette.test.ts`).

### 4-6. 데모 경로

- 결정(#88, PM): 데모 경로(`/dev/*`, 부품 데모 `/demo/*`도 같은 플래그)는 빌드 때 환경 변수 `VITE_DEMO_ROUTES=1`일 때만 켠다. 빌드에는 셸 환경 변수로만 준다. `.env`, `.env.production`에 두지 않는다. 이유: `scripts/finalize-headers.mjs`는 셸 값만 읽는다.
- 개발 서버(`npm run dev`)는 `.env.development`로 켠다(#87, 2026-12-06 PM). `vite build`(production 모드)와 vitest(test 모드)는 이 파일을 읽지 않으므로 운영 빌드에 들어가지 않는다.
- 플래그가 없는 운영 빌드에서 `/dev/*`는 SvelteKit 404 화면이다(`routes/dev/+layout.ts`).
- 데모 화면 조각(`routes/dev/scene/SceneDemo.svelte`)은 플래그가 켜진 빌드에서만 `import()`한다. 운영 빌드에는 그 조각이 없다. 검사: `tests/rules/build-output.test.ts` "데모 경로"가 `build/`의 JS·HTML에 데모 표식 문자열이 없음을 본다.
- 데모 빌드는 `build-demo/`에 나온다. 운영 배포 폴더 `build/`에 섞이지 않는다.
- `/dev/scene`: 모의 데이터 공개 전 10명 장면(닉네임 있는 사람, 나 하나, 닉네임 없는 사람 둘). 화면 전체가 장면 상자다. 링크는 없다. 검사용 쿼리: `names`(쉼표로 10개, 빈 값은 닉네임 없음), `me`(나 자리 0–9, 기본 2). 사람을 누르면 `role="status"`에 `자리 N`, 트리는 `트리`, 누르기 전에는 빈 글이다.
- Playwright `webServer`는 `VITE_DEMO_ROUTES=1`로 빌드하고 `vite preview`로 띄운다. `reuseExistingServer: false`다. 포트(기본 4173, `PW_PORT`로 바꿈)에 다른 서버가 있으면 실패한다.

### 4-7. 확인하지 못한 것

- 가정: iOS Safari가 `image-rendering: pixelated`를 지원한다(2-1). #88에서 caniuse를 확인하지 않았다. 1:1로 그리므로 지원하지 않아도 그림은 같다.
- 실제 기기(중간급 Android) 프레임 측정은 하지 않았다(1-2 다시 볼 조건). 지금 장면은 정지 그림 + 700ms마다 다시 칠하기다.

