// 공개일 연출 "나" 표: 내 사람 발밑의 금빛 고리(#714, 시안 A1, design/explorations/1222-714/azit-714.md).
// 장면 칸으로 쌓은 타원 한 줄 + 먹 윤곽 한 칸. 글자는 없다. 그림만 계산하고 화면은 모른다.

/** 고리 가로·세로 반지름(칸)과 고리 두께(칸). 이웃 사람(앞줄 간격 12칸, 좁은 화면은 줄어든다)을 덮지 않을 만큼 좁다 */
export const RING_RX = 5.6;
export const RING_RY = 1.9;
export const RING_T = 1.1;
/** 고리 가운데가 사람 그림 위 끝에서 내려간 칸: 그림 높이 11칸 + 반 칸(발끝 바로 밑) */
export const RING_CY = 11.5;

export type RingCell = { x: number; y: number; ink: boolean };
export type RingShape = { w: number; h: number; cells: RingCell[] };

/** 고리 칸 목록. 가로·세로 칸 수가 홀수라 가운데 칸이 사람 그림의 가운데 칸과 같은 줄에 선다 */
export function ringShape(rx = RING_RX, ry = RING_RY, t = RING_T): RingShape {
	const w = 2 * Math.ceil(rx) + 3;
	const h = 2 * Math.ceil(ry) + 3;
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
