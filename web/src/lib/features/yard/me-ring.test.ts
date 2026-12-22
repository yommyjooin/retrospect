import { describe, expect, it } from 'vitest';
import { ringShape } from './me-ring';

describe('ringShape (#714)', () => {
	const r = ringShape(true);
	it('가운데가 칸 가운데면 가로 칸 수가 홀수, 칸 경계면 짝수다. 세로는 짝수다', () => {
		expect(r.w % 2).toBe(1);
		expect(ringShape(false).w % 2).toBe(0);
		expect(r.h % 2).toBe(0);
		for (const c of r.cells) {
			expect(c.x).toBeGreaterThanOrEqual(0);
			expect(c.x).toBeLessThan(r.w);
			expect(c.y).toBeGreaterThanOrEqual(0);
			expect(c.y).toBeLessThan(r.h);
		}
	});
	it('좌우가 같은 모양이다', () => {
		const key = (x: number, y: number, ink: boolean) => `${x},${y},${ink}`;
		const set = new Set(r.cells.map((c) => key(c.x, c.y, c.ink)));
		for (const c of r.cells) expect(set.has(key(r.w - 1 - c.x, c.y, c.ink))).toBe(true);
	});
	it('금 칸과 먹 칸이 겹치지 않고 둘 다 있다', () => {
		const seen = new Set<string>();
		for (const c of r.cells) {
			const k = `${c.x},${c.y}`;
			expect(seen.has(k)).toBe(false);
			seen.add(k);
		}
		expect(r.cells.some((c) => c.ink)).toBe(true);
		expect(r.cells.some((c) => !c.ink)).toBe(true);
	});
});
