// 트리 얼굴 공의 "나" 칸 고리(#714 R1-C, flows 06 "트리 얼굴 공의 '나'", 시안 azit-714-r2.md R1).
// 공 둘레에 금 한 칸 + 먹 한 칸(칸 3px)을 쌓은 고리. 가운데는 칸 경계에 있어 위아래·좌우가 같다(고리 상자의 가운데 = 공 가운데).
// 반짝 점: 흰 칸 둘(서로 반대편)이 고리를 따라 0.3초마다 한 칸 반씩 돈다.
// 그림 값만 계산한다(DOM·캔버스를 모른다). 칠하기는 `paintMeRing`.

/** 고리 칸 한 변(CSS px) */
export const RING_CELL = 3;
/** 반짝 점 한 걸음(ms)과 한 걸음에 도는 칸 수 */
export const SPARKLE_STEP_MS = 300;
export const SPARKLE_STEP_CELLS = 1.5;
/** 반짝 점이 도는 시간(ms). 트리 반짝 쉼과 같은 5초(WCAG 2.2.2, PM 12-22 Q6-714m A) */
export const SPARKLE_MS = 5_000;

export const RING_GOLD = '#F5C842';
export const RING_INK = '#141414';
export const SPARK = '#FFFFFF';
export const SPARK_EDGE = '#FFF3C2';

export type MeRingShape = {
	/** 가운데에서 한쪽으로 가는 칸 수. 캔버스 한 변 = 2 × half × RING_CELL */
	half: number;
	/** 금 칸(고리를 한 바퀴 도는 차례, 각도순). 칸 좌표는 가운데가 (0, 0)인 칸 경계 기준 */
	gold: readonly (readonly [number, number])[];
	ink: readonly (readonly [number, number])[];
};

const cache = new Map<number, MeRingShape>();

/** 공 지름(CSS px)에 맞춘 고리 모양. 금 칸은 공 가장자리 바로 바깥 한 줄, 먹 칸은 그 바깥 윤곽 */
export function meRingShape(ball: number): MeRingShape {
	const hit = cache.get(ball);
	if (hit) return hit;
	const r0 = ball / 2;
	const half = Math.ceil((r0 + 3 * RING_CELL + 2) / RING_CELL);
	const goldSet = new Set<string>();
	const key = (i: number, j: number) => `${i},${j}`;
	for (let j = -half; j < half; j += 1)
		for (let i = -half; i < half; i += 1) {
			const d = Math.hypot((i + 0.5) * RING_CELL, (j + 0.5) * RING_CELL);
			if (d >= r0 + 1.5 && d < r0 + 1.5 + RING_CELL) goldSet.add(key(i, j));
		}
	const inkSet = new Set<string>();
	for (const k of goldSet) {
		const [i, j] = k.split(',').map(Number) as [number, number];
		for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
			const n = key(i + a, j + b);
			if (goldSet.has(n)) continue;
			const d = Math.hypot((i + a + 0.5) * RING_CELL, (j + b + 0.5) * RING_CELL);
			if (d > r0 + 3) inkSet.add(n);
		}
	}
	const parse = (k: string) => k.split(',').map(Number) as [number, number];
	const gold = [...goldSet]
		.map(parse)
		.sort((a, b) => Math.atan2(a[1] + 0.5, a[0] + 0.5) - Math.atan2(b[1] + 0.5, b[0] + 0.5));
	const shape = { half, gold, ink: [...inkSet].map(parse) };
	cache.set(ball, shape);
	return shape;
}

/** 반짝 점의 금 칸 번호 둘(서로 반대편). frame = 지난 걸음 수 */
export function sparkleAt(count: number, frame: number): [number, number] {
	const a = Math.round(frame * SPARKLE_STEP_CELLS) % count;
	return [a, (a + Math.floor(count / 2)) % count];
}

/** 캔버스(ctx.canvas는 이미 2 × half × cell × dpr 한 변)에 고리를 칠한다. frame이 null이면 정지 고리 */
export function paintMeRing(ctx: CanvasRenderingContext2D, shape: MeRingShape, dpr: number, frame: number | null): void {
	const cell = Math.round(RING_CELL * dpr);
	const c = shape.half * cell;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
	const fill = (cells: readonly (readonly [number, number])[], color: string) => {
		ctx.fillStyle = color;
		for (const [i, j] of cells) ctx.fillRect(c + i * cell, c + j * cell, cell, cell);
	};
	fill(shape.ink, RING_INK);
	fill(shape.gold, RING_GOLD);
	if (frame === null) return;
	const n = shape.gold.length;
	const [a, b] = sparkleAt(n, frame);
	for (const k of [a, b]) {
		const prev = shape.gold[(k + n - 1) % n]!;
		fill([prev], SPARK_EDGE);
		fill([shape.gold[k]!], SPARK);
	}
}
