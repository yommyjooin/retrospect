// 트리 가장자리 선(#691) 단위 테스트(frontend-dev). 캔버스 대신 비트맵에 같은 칠하기를 받아 그림을 본다.
import { describe, expect, it } from 'vitest';
import { sceneGeom } from '../layout/index';
import { treeShapeCells } from '../sprites/yard';
import { drawTreeRing, RING_BACK, RING_GOLD, ringThickness } from './ring';

/** fillRect·clearRect·destination-out만 받는 가짜 문맥: 칠한 색을 픽셀마다 남긴다 */
function bitmap(w: number, h: number) {
	const px: string[] = new Array<string>(w * h).fill('');
	let op = 'source-over';
	let color = '';
	const ctx = {
		setTransform() {},
		set globalCompositeOperation(v: string) {
			op = v;
		},
		set fillStyle(v: string) {
			color = v;
		},
		clearRect(x: number, y: number, rw: number, rh: number) {
			this.fillRect2(x, y, rw, rh, '');
		},
		fillRect(x: number, y: number, rw: number, rh: number) {
			this.fillRect2(x, y, rw, rh, op === 'destination-out' ? '' : color);
		},
		fillRect2(x: number, y: number, rw: number, rh: number, c: string) {
			for (let yy = Math.max(0, y); yy < Math.min(h, y + rh); yy++)
				for (let xx = Math.max(0, x); xx < Math.min(w, x + rw); xx++) px[yy * w + xx] = c;
		}
	};
	return { ctx: ctx as unknown as CanvasRenderingContext2D, px };
}

const sizes = [
	{ width: 360, height: 740, dpr: 1 },
	{ width: 390, height: 844, dpr: 1 },
	{ width: 390, height: 844, dpr: 2 },
	{ width: 390, height: 844, dpr: 3 }
];

/** 같은 색 픽셀 안에 한 변 side px 정사각이 통째로 들어가는 곳이 있는가 */
function hasSolidSquare(px: string[], w: number, h: number, color: string, side: number): boolean {
	const run = new Array<number>(w * h).fill(0);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const here = px[y * w + x] === color;
			run[y * w + x] = here ? (x > 0 && y > 0 ? 1 + Math.min(run[y * w + x - 1] ?? 0, run[(y - 1) * w + x] ?? 0, run[(y - 1) * w + x - 1] ?? 0) : 1) : 0;
			if ((run[y * w + x] ?? 0) >= side) return true;
		}
	}
	return false;
}

describe('트리 가장자리 선', () => {
	it.each(sizes)('노랑 선은 트리 칸 바깥에만 있고 2px 가는 선이다 ($width×$height, dpr $dpr)', (size) => {
		const g = sceneGeom(size);
		const { ctx, px } = bitmap(g.pixelWidth, g.pixelHeight);
		drawTreeRing(ctx, g, { backing: false });
		const gold = px.filter((c) => c === RING_GOLD).length;
		expect(gold).toBeGreaterThan(300 * size.dpr);
		expect(px.some((c) => c !== '' && c !== RING_GOLD)).toBe(false);
		// 트리 칸 안에는 칠하지 않는다
		const X0 = Math.round(g.left * g.dpr);
		const Y0 = Math.round(g.top * g.dpr);
		for (const k of treeShapeCells()) {
			const [x, y] = k.split(',').map(Number) as [number, number];
			expect(px[(Y0 + y * g.D) * g.pixelWidth + X0 + x * g.D]).toBe('');
		}
		// 가는 선: CSS 4×4가 통째로 들어가는 곳이 없다(한 칸 6px 선이나 칠한 면이면 있다)
		expect(hasSolidSquare(px, g.pixelWidth, g.pixelHeight, RING_GOLD, 4 * size.dpr)).toBe(false);
		expect(ringThickness(size.dpr)).toBe(2 * size.dpr);
	});

	it('초점이면 노랑 바깥에 남색 받침이 더해진다', () => {
		const g = sceneGeom({ width: 390, height: 844, dpr: 1 });
		const plain = bitmap(g.pixelWidth, g.pixelHeight);
		drawTreeRing(plain.ctx, g, { backing: false });
		const focus = bitmap(g.pixelWidth, g.pixelHeight);
		drawTreeRing(focus.ctx, g, { backing: true });
		const count = (px: string[], c: string) => px.filter((p) => p === c).length;
		expect(count(focus.px, RING_GOLD)).toBe(count(plain.px, RING_GOLD));
		expect(count(focus.px, RING_BACK)).toBeGreaterThan(300);
	});
});
