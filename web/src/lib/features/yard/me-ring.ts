// 공개일 연출 "나" 표: 내 사람 발밑의 금빛 고리(#714, 시안 A1, design/explorations/1222-714/azit-714.md).
// 장면 칸으로 쌓은 타원 한 줄 + 먹 윤곽 한 칸. 글자는 없다. 그림만 계산하고 화면은 모른다.

/** 고리 가로·세로 반지름(칸)과 고리 두께(칸). 이웃 사람(앞줄 간격 12칸, 좁은 화면은 줄어든다)을 덮지 않을 만큼 좁다 */
export const RING_RX = 5.6;
export const RING_RY = 1.9;
export const RING_T = 1.1;
/**
 * 고리 위 끝(먹 윤곽 줄)이 사람 그림 격자 위 끝에서 내려간 칸. 그림은 테두리 한 칸을 붙인 13칸 높이라 발끝 아래 끝이 13이다.
 * 고리는 발끝 줄 아래에 놓는다: 옆 사람과 발이 붙어 서도(앞줄은 좁은 화면에서 그림이 거의 맞닿는다) 이웃 그림을 덮지 않는다.
 */
export const RING_TOP = 13;

export type RingCell = { x: number; y: number; ink: boolean };
export type RingShape = { w: number; h: number; cells: RingCell[] };

/**
 * 고리 칸 목록. 가로 가운데가 칸 경계(`halfCell` false)이거나 칸 가운데(true)에 오도록 가로 칸 수의 홀짝을 맞춘다.
 * 세로는 가운데가 칸 경계(짝수 높이)라 발끝 줄(RING_CY)에 놓인다.
 */
export function ringShape(halfCell = false, rx = RING_RX, ry = RING_RY, t = RING_T): RingShape {
	const w = 2 * Math.ceil(rx) + 2 + (halfCell ? 1 : 0);
	const h = 2 * Math.ceil(ry) + 2;
	const inner = Math.pow(Math.max(0, 1 - t / Math.min(rx, ry)), 2);
	const gold = new Set<string>();
	const key = (x: number, y: number) => `${x},${y}`;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const dx = (x + 0.5 - w / 2) / rx;
			const dy = (y + 0.5 - h / 2) / ry;
			const d = dx * dx + dy * dy;
			if (d <= 1 && d > inner) gold.add(key(x, y));
		}
	}
	const ink = new Set<string>();
	for (const k of gold) {
		const [x, y] = k.split(',').map(Number) as [number, number];
		for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
			const n = key(x + a, y + b);
			if (!gold.has(n)) ink.add(n);
		}
	}
	const cells: RingCell[] = [];
	for (const k of ink) {
		const [x, y] = k.split(',').map(Number) as [number, number];
		cells.push({ x, y, ink: true });
	}
	for (const k of gold) {
		const [x, y] = k.split(',').map(Number) as [number, number];
		cells.push({ x, y, ink: false });
	}
	return { w, h, cells };
}
