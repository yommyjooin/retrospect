# 장면 엔진 인수 테스트 (이슈 #88)

> 독자: frontend-dev(구현), qa-reviewer. 작성: test-designer, 2026-12-05. 상태: 구현 전(지금은 실패한다).

명세: `docs/architecture/web-client-scene.md` 1·2절, `docs/architecture/web-client-ui.md` 1-1·1-3·5절, `design/current/proto-yard.md`("공개일 연출 구도", "누르는 영역 규칙"). 사람 아이콘(3절)과 연출은 범위 밖이다.

이 폴더의 파일은 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

## 실행

| 명령 (`web/`에서) | 하는 일 |
|---|---|
| `npx vitest run --config tests/acceptance/scene/vitest.config.ts` | 이 폴더의 Vitest 테스트만 |
| `npm run check` | `public-api.test.ts`의 타입 단언(`SceneInput`에 답 본문 칸 없음, export 모양) |
| `npm run test:e2e -- tests/acceptance/scene` | `scene.e2e.ts`(Playwright, `/dev/scene`) |

- 루트 `vite.config.ts`의 `test.include`에는 아직 `tests/acceptance`가 없다. 구현 PR이 `'tests/acceptance/**/*.test.ts'`를 더해야 `npm run test`가 이 테스트를 돌린다. 더하지 않으면 테스트가 조용히 빠진다.
- 값 import는 `load.ts`가 파일 경로로 불러온다. 이유: 구현이 없을 때도 `npm run lint`(타입 기반 규칙)가 깨지지 않게. 실제 export 타입은 `public-api.test.ts`가 정적 `import type`으로 본다. 그래서 구현 전에는 `npm run check`가 이 파일 하나에서만 실패한다.

## 구현이 맞춰야 할 공개 이름

명세가 정한 이름: `SceneInput`(1-3), `pickScale({ width, height, dpr })`(2-5), `sceneGeom`(1-3), `palette.ts`(1-3), 누르는 곳 `{ id, x, y, w, h, label }`(2-4). 나머지는 test-designer가 정했다. 모양은 `contract.ts`가 원본이다.

| 파일 (`web/src/lib/scene/`) | export | 모양 |
|---|---|---|
| `index.ts` | `type SceneInput` | `{ people: ScenePerson[]; colorTheme: 'night' \| 'fir'; phase: 'before_reveal' \| 'after_reveal' }`. 이 세 칸만 |
| `index.ts` | `type ScenePerson` | `{ seat: number; icon?; nickname?: string; isMe: boolean; state }`. 이 다섯 칸만. `state`는 `'waiting'`을 받는다 |
| `layout/index.ts` | `pickScale(size)` | `size = { width, height, dpr }` → `{ S, D, cell }`. `cell = D / dpr` |
| `layout/index.ts` | `sceneGeom(size)` | `{ ...size, S, D, cell, top, left, visibleLeft, pixelWidth, pixelHeight }`. `top` = T, `left` = 캔버스 0열의 x(CSS px), `visibleLeft = −left / cell`, `pixel*` = 장면 상자 × dpr |
| `layout/index.ts` | `toCssBox(rect, geom)` | 칸 사각형 → `{ id, label, left, top, width, height }`(CSS px, 장면 상자 기준). 48px보다 작으면 가운데를 두고 넓힌다 |
| `layout/index.ts` | `sceneHitBoxes(input, geom)` | 누르는 곳 목록(CSS px). 트리는 `id: 'tree'`, 사람은 `id: 'seat:<자리>'` |
| `draw/index.ts` | `drawScene(ctx, input, geom, { reducedMotion, time })` | `ctx.canvas`는 `pixelWidth × pixelHeight`. 장면 상자 전체(하늘 띠, 그림, 아래 눈 바닥)를 그린다 |
| `motion/index.ts` | `prefersReducedMotion(matchMedia)` | `'(prefers-reduced-motion: reduce)'`의 `matches` |
| `palette.ts` | `SKY`, `SNOW`, `TREE_COLORS`, `THEME_CLASS` | `#0C1230`, `#ECEEFB`, 트리 그림 색 전부(`#RRGGBB`), `{ night: 'theme-night', fir: 'theme-fir' }` |
| `watch.ts` | `watchSceneSize(box, onGeom, env)` | 브라우저 API는 `env`(`ResizeObserver`, `requestAnimationFrame`, `cancelAnimationFrame`, `matchMedia`, `devicePixelRatio()`)로 받는다. 돌려준 함수가 멈춘다 |
| 경로 | `/dev/scene` | 모의 데이터 공개 전 장면. 캔버스(`aria-hidden="true"`) + 트리 버튼(이름 "트리: 질문 보기"). Playwright가 `npm run build` + `preview`로 띄우므로 이 빌드에 있어야 한다(숨김, 링크 없음) |

- 이름을 `colorTheme`으로 한 이유: 용어집의 "테마"는 `Season.theme`(주제 글)다. `phase` 값은 용어집 `answer_phase`와 같은 말이다.
- node에는 `OffscreenCanvas`가 없다. `draw.test.ts`는 가짜 캔버스(`fake-canvas.ts`)를 전역 `OffscreenCanvas`로도 둔다. 가짜가 읽는 것: `fillStyle`(16진·`rgb()`), `fillRect`, `clearRect`, `drawImage`(가짜 캔버스 원본), `save`/`restore`, `translate`/`scale`/`setTransform`. path·글자는 픽셀로 읽지 않는다. 트리와 하늘은 이 메서드로 그려야 픽셀 검사가 의미를 가진다.

## 허용 오차

- 위치는 0.5 CSS px 안에서 본다(반올림·기기 픽셀 맞춤 허용). 48px 하한과 장면 상자 안은 0.5px 여유.
- 정수 기기 픽셀 검사는 시작점과 상관없이 "트리 안에서 색이 바뀌는 자리가 D 간격 격자 하나에만 있다"를 본다.
