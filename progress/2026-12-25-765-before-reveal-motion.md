# #765 공개 전 마당에도 살아 있는 마당 (설계 메모, frontend-dev, 2026-12-25)

대표 원문(12-25): "그리고 공개되지 않은 마당에서도 애니메이션 다 볼 수 있게 해". 정함 Q2-714j B. 규칙 원본: `docs/design/flows/07-after-reveal.md` "살아 있는 마당"·"마당 값 (12-24 #737 F7a)". 1–9절은 **구현 전에 쓴 설계 메모**라 "지금"은 0.14.0을 뜻한다. 10절은 자리 뽑기의 구현과 측정, 11절은 한 일·결정·남은 일이다.

## 1. 지금 공개 전·후 마당이 갈라지는 곳

| 곳 | 공개 후 | 공개 전 |
|---|---|---|
| 부품 | `features/yard/RevealedYard.svelte` | `features/yard/Yard.svelte`. 둘 다 `Scene`을 쓰고 위에 얹는 것이 다르다. 고르는 곳은 `routes/i/[code]/+page.svelte`의 `{#if revealed}` 하나 |
| 눈 내림 | `<Scene snow={slowDrops >= 1 ? 'back' : 'both'}>`, `paused={held}` | `snow`도 `paused`도 안 넘김 → 눈 없음 |
| 땅·하늘 사건, 발자국 | `<LivingYard paused={held} bind:drops={slowDrops} />` | 없음 |
| "정지"·"재생" 단추 | `RevealedYard` 안(`.stop`, 오른쪽 위 62px, `reduced`이면 없음) | 없음 |
| 멈춤(`held`) | `stopped`(단추) 또는 `covered`(시트·글쓰기·넘겨보기·로그인·확인이 덮음, 페이지의 `yardCovered`) | 없음. `Yard`에는 `covered` 속성이 없다 |
| 하늘 띠 별 수 | `bandStarCount(rows)`(`130×줄×0.02`) | `round(130×줄×0.008)` — `paintSkyBand(rows, open)`의 `open`이 `input.phase === 'after_reveal'`에서 온다 |
| 장면 안 하늘 별 반짝 | `twinkleScene`이 46개 가운데 앞 24개를 박자마다 어둡게 | 반짝 없음 — `draw/index.ts`가 `open && !reducedMotion`일 때만 부른다 |
| 사람 그림 | `standing`(얼굴 공) | `waiting`(뒷모습) — `want(open)` |
| 움직임 줄이기 | 사건 없음, 정지 토끼 1·발자국 2~3, 눈 없음 | 해당 없음 |

## 2. 공유할 부품(이미 `scene/`에 있다)

- `LivingYard`는 마당 크기와 금지 구역을 **DOM에서 읽는다**(button·a[href]·role=button·role=status·header·banner·nav·`data-living-block`, 둘레 6px). 부모가 `Yard`든 `RevealedYard`든 같다. 그래서 새 계산이 필요 없다. 위에 얹기만 하면 된다.
- `LivingSnow`는 `Scene`의 `snow` 속성으로 켠다(`geom`, 씨앗, `paused`). `Yard`는 이 속성을 넘기기만 하면 된다.
- 단추 모양은 `RevealedYard`의 `.stop`과 `PixelIcon`(pause/play)이다. 문구는 `messages.moveStop`·`moveResume`(`features/yard/messages.ts`).

## 3. 갈래를 줄이는 법

1. **움직임 한 덩어리를 부품 하나로 뺀다.** `features/yard/YardMotion.svelte`(가칭): 속성 `covered`, 안에 `stopped`·`reduced`·`slowDrops`, `<LivingYard>`, "정지"·"재생" 단추를 담고 `snow`값(`'both'|'back'`)과 `held`를 밖에 내준다(`bind:`). `RevealedYard`·`Yard` 모두 이것만 쓴다. 지금 `RevealedYard`에 흩어진 `stopped`·`held`·`slowDrops`·`reduced`·`.stop` 스타일이 한 곳으로 모인다. `held`는 사람 공의 `MeRing paused`와 `Scene paused`에도 쓰이므로 부품이 값을 내준다.
2. **`Scene` 안의 "공개 후만"을 단계가 아니라 이름 있는 값으로.** `phase === 'after_reveal'`이 별 수·별 반짝·사람 그림 셋을 한꺼번에 가른다. 별 수·별 반짝만 `SceneInput`의 새 값(예: `living: boolean`)으로 따로 받게 한다. 사람 그림은 `phase` 그대로 둔다(뒷모습 규칙이 그대로여야 한다). 테마가 여러 개가 될 수 있어(#738) 값 이름은 단계가 아니라 "움직임을 쓴다"로 한다.
3. **페이지의 `{#if revealed}`는 그대로 둔다.** 두 마당을 한 부품으로 합치지 않는다(차이가 사람·말풍선·둘러보기여서 크다).
4. `yardCovered`를 `Yard`에도 `covered`로 넘긴다.

## 4. 금지 구역이 공개 전에 다른 점

`Yard`에는 `RevealedYard`의 이름표(`.ntag`)·장식 말풍선·31명 이상 눈길 사람·팻말이 없다. 대신 있는 것: 뒷모습 사람 버튼(`Scene`의 `.hit` button이라 선택자가 이미 잡는다), 입구·힌트 말풍선(`role="status"`, 글 있을 때만), 둘러보기(`Tour`, 안의 button/status), 머리 띠와 초대 버튼(header). 눌리는 것은 전부 button·role로 잡혀 선택자만으로 된다. **확인할 것**: 말풍선이 `role="status"`가 아닌 것이 있는지(`.bubble.center`는 281줄, `.bubble`은 296줄에서 모두 `role="status"` 확인), 0명 마당의 자리 단추, 처음 안내 말풍선이 떠 있는 동안. 말풍선이 닫히면 구역이 달라지니 관찰자가 다시 읽는다(이미 그렇게 만들어져 있다).

## 5. 정보가 새지 않게

움직임은 인원수·답을 모르는 장식이다. 공개 전 마당에서 새로 알려지는 값이 없도록: 사건 수·출연 수·눈송이 수를 화면·`aria`·`data-*`에 싣지 않는다(눈은 `data-living-snow`를 이미 쓴다, 숫자 없음). 뒷모습 수는 `Scene` 입력 그대로다. 별·사건은 사람 수와 상관없는 씨앗으로 고른다. 0명·1명 마당과 15명 마당에서 움직임이 같다.

## 6. 깨질 시험(내가 고치지 않는다. test-designer에게 알린다)

- `tests/acceptance/feedback-714-scene/living-yard.e2e.ts` `the_yard_before_reveal_has_no_living_layers_and_no_stop_button`(Q2-714j A 시절, "나중").
- `tests/acceptance/feedback-737/living-snow.e2e.ts` `the_yard_before_reveal_has_no_snow_layers`(시험 문장 12의 눈 부분).
- 07 시험 문장 12 "공개 전 마당의 사건 간격·출연진 규칙은 지금 그대로다(없으면 없음)"는 문장 자체가 Q2-714j B로 바뀐다. 문장 9의 별 값("공개 후 마당의 별")·F7a 범위 문장 "공개 전 마당의 별 값은 지금 그대로"도 바뀐다.
- `tests/acceptance/scene`의 `draw.test.ts`가 공개 전 별 수·반짝 없음을 단언하는지는 구현 전에 한 번 더 읽는다(`paintSkyBand(rows)` 기본 `open=false`의 호출이 있는지).
- 공개 전 마당의 스크린샷·픽셀 시험이 있으면 눈·사건 때문에 흔들린다(시계를 얼리는 `page.clock` 쓰는 쪽은 `openYardFrozen`을 공개 전에도 쓰면 된다).

## 7. 명세에서 모호한 점(추천)

1. **공개 전 별 수·별 반짝도 공개 후 값으로 가나** — "공개 후 마당과 같은 움직임(눈 내림, 별, …)"이니 같게 간다고 읽는다. F7a의 "공개 전 마당의 별 값은 그대로"는 Q2-714j A 시절 문장이다. 추천: 같게(별 띠 0.02, 장면 별 24개 반짝). 아니면 별만 다르게 두는 값이 생겨 갈래가 늘어난다.
2. **같은 씨앗·출연진 규칙(1·2·7·8)** — 공개 전에도 그대로 간다고 읽는다(처음 출연진에 토끼·눈싸움, 첫 칸 1.5초 토끼).
3. **`covered` 범위** — 공개 전에는 시트가 "질문 시트"와 글쓰기다. 둘 다 `yardCovered`가 이미 덮는다고 본다.
4. **공개 전 마당의 둘러보기(`Tour`)가 떠 있는 동안** 사건을 서게 할지: 둘러보기는 `[role=status]`·button 구역을 만든다. 서게 하지 않고 구역 규칙에 맡긴다고 읽는다.
5. **움직임 줄이기에서 "정지" 단추 없음**은 공개 후와 같게 한다.
6. 공개 순간(마당이 공개 전 `Yard`에서 `RevealedYard`로 바뀔 때) 출연진 씨앗이 바뀐다. 한 방문 안에서 이어 가야 하는지: 이어 가지 않는다고 읽는다(새 방문 규칙은 "마당을 열 때마다").

## 8. 커밋 순서

1. 문서: 07 "살아 있는 마당"의 "어디서" 줄·F7a 범위 줄·시험 문장 12·9의 공개 전 부분을 B로 고친다(planner 몫이면 제안으로 넘긴다. flows 소유가 planner라 내가 쓰지 않고 제안만 보고한다).
2. `YardMotion` 추출(`RevealedYard`만 쓴다, 동작 그대로). 기존 시험이 전부 같다.
3. `Scene`의 별 수·반짝을 `phase`에서 떼어 새 값으로 받는다(`RevealedYard`는 켬, `Yard`는 아직 끔). 장면 단위 시험은 test-designer 몫이다.
4. `Yard`가 `YardMotion`을 쓰고 `covered`를 받는다. 별 값을 켠다. 위 6절의 두 시험이 깨지는 커밋이다(test-designer가 새 시험을 쓴 뒤).
5. 문서·progress 마무리.

시험 순서: test-designer가 먼저 명세에서 공개 전 문장을 쓰고 나서 4번을 한다(인수 테스트를 먼저, `/feature` 순서).

## 9. 시험 절차

로컬은 `feedback-714-scene`·`feedback-737/living-snow`·`flow-02`(공개 전 마당)·`yard-tour`만. 넓은 회귀는 CI.

## 10. 땅 사건 자리 뽑기(명세 문장 26, Q2-765a B) — 구현과 측정 (12-25)

- 구현: `living-yard.ts`의 `settleGround(r, ctx, range, at)`. 씨앗으로 한 자리를 뽑아 맞으면 그 자리다(난수를 쓰는 차례가 앞과 같다). 안 맞으면 12번 다시 뽑지 않고, 같은 모양의 상자를 왼쪽 위 끝에 놓고 금지 구역과 겹치는 옮김 구간을 줄마다 빼서 남는 자리 전부에서 한 자리를 씨앗으로 뽑는다. 하나도 없을 때만 건너뛴다. 모양(토끼 방향·뜀 수, 눈싸움 간격)은 앞처럼 12번까지 다시 뽑는다. 토끼·눈싸움 둘이 같은 함수를 쓰고, 공개 후·공개 전 마당이 같은 부품(`LivingYard`)이라 규칙이 같다. 별똥별(하늘)과 정지 토끼(`still`)는 바꾸지 않았다.
- 자리가 넉넉한 화면에서 같은 씨앗의 결과: 첫 뽑기가 맞으면 앞과 같다(이어지는 난수도 같다). 측정(씨앗 1–500, 첫 두 칸의 첫 걸음 그림 전체 비교): 375×667·360×640·390×844에서 6명·10명·22명은 500/500 앞과 같다. 42명은 169(360×640)·257(375×667)·393(390×844)만 같다(나머지는 첫 뽑기가 금지 구역에 걸려 앞 방식과 다른 자리).
- 건너뛴 비율(씨앗 1–500, 첫 칸 토끼·둘째 칸 눈싸움): 위 모든 경우에서 고치기 전 0%·고친 뒤 0%다. 공개 후 마당의 땅 띠(화면 높이 78–97%)가 트리·얼굴 공 아래로 비어 있어 앞 12번 뽑기도 늘 맞았다. 명세가 걱정한 화면은 이 측정에서 만들어지지 않았다(공개 전 마당은 아직 못 쟀다: 켜기 전).
- 인위로 땅 띠를 막고 가로 150px 틈 하나만 둔 375×667(합성): 토끼 건너뜀 301/500 → 2/500, 눈싸움 35/500 → 0/500, 금지 구역과 겹친 걸음 0 → 0. 토끼 2건은 뜀 5번짜리 모양이 틈보다 넓은 씨앗이다(모양도 12번 안에 못 고름).
- 깨지는 기존 시험: 이 변경으로 vitest 전체(1423)가 그대로 통과한다. 자리가 넉넉한 화면에서 씨앗 결과가 바뀌어 깨지는 시험은 찾지 못했다. 바뀌는 것은 금지 구역이 많아 첫 뽑기가 걸리는 경우(위 41명)뿐이다.
- 시험은 td-746이 쓴다. 필요한 것: (1) 맞는 자리가 하나라도 있으면(틈이 하나인 화면 상자·구역) 어느 씨앗이든 첫 칸 토끼·둘째 칸 눈싸움이 나온다, (2) 그 그림이 어느 구역과도 겹치지 않는다, (3) 맞는 자리가 없으면 건너뛴다, (4) 자리가 넉넉하면 같은 씨앗의 결과가 같다.

## 11. 한 일, 결정, 남은 일 (PM, 12-25)

**한 일**
- 준비(동작 그대로): `YardMotion`(835184ff), `Scene`의 `living` 속성(591ca520), 땅 사건 자리 뽑기 `settleGround`(5181083e).
- 켬(ec3f8010): `Yard.svelte`가 `YardMotion`을 쓰고 `Scene`에 `paused`·`snow`·`living`을 넘긴다. `Yard`에 `covered` 속성을 더했다. 페이지의 `yardCovered`에 질문 추가하기(`page.state.contribute`)를 더했다.
- 시험(6eba8e45): `web/tests/acceptance/before-reveal-motion/` 35개와 순수 시험 5개. 옛 시험 2개는 뜻이 반대로 바뀌었다. CI 목록 fac6d9d9.
- main(0.15.0, #760)을 합침(044bbbdf).

**결정**
- 사람 그림(뒷모습 등)과 트리 불은 단계(`phase`) 그대로, 별과 움직임만 `living`으로 가른다. 테마가 늘 수 있어서다(#738).
- 자리가 하나라도 있으면 뽑고, 없을 때만 건너뛴다(Q2-765a B). 공개 후 마당도 같은 규칙이라 좁은 배치의 자리가 바뀐다.
- 큰 시트가 덮으면 멈추고, 둘러보기·말풍선은 멈추지 않는다. 공개일 연출은 바꾸지 않았다.

**QA (qa-737f, 044bbbdf)**
- 2차: 통과(13cf2b9e). 1차: 반려 2건(이 노트, 흔들리는 시험 `who-and-stop.e2e.ts:154`). 제품 코드에서는 고칠 것이 없었다.
- 0.15.0과 7가지 사람 × 390·1280을 견줘 사람·트리 불·칩·서버 요청이 같음을 봤다. 프레임 비용은 공개 후 마당과 같은 수준이다(CPU 4배 느리게, 50ms 넘는 작업 0).
- 권고(막지 않음): 좁은 배치에서 토끼 뜀 수 때문에 드물게(만든 사건 200가지 중 3) 자리가 있어도 건너뛴다. 가장 짧은 모양을 마지막에 한 번 더 보면 된다.

**남은 일**
- WebKit과 360 폭은 CI에서 본다. 배포는 대표 승인 뒤.
- 새 동물(#765 둘째 부분)은 따로 한다: 여우 → 참새 → 펭귄.

**다음 시작점:** `web/src/lib/features/yard/YardMotion.svelte`, `web/src/lib/scene/motion/living-yard.ts`.
