import { describe, expect, it } from 'vitest';
import { ORNAMENT_SEATS, ornamentCell, ornamentCenter } from './ornaments';
import { sceneGeom } from './scale';

describe('공개 후 얼굴 장식 자리(15명 이하, #201)', () => {
	it('15자리까지 있고 16번째는 없다', () => {
		expect(ORNAMENT_SEATS).toBe(15);
		expect(ornamentCell(14, 6)).not.toBeNull();
		expect(ornamentCell(15, 6)).toBeNull();
	});

	it('배율이 커서 간격이 48px 이상이면 시안 자리 그대로다', () => {
		expect(ornamentCell(0, 6)).toEqual([65, 51]);
		expect(ornamentCell(4, 6)).toEqual([65, 32]);
	});

	for (const size of [
		{ width: 360, height: 740, dpr: 1 },
		{ width: 390, height: 844, dpr: 3 },
		{ width: 320, height: 568, dpr: 2 }
	]) {
		it(`${size.width}×${size.height}: 48px 장식 가운데끼리 48px 이상 떨어지고 장면 안에 있다`, () => {
			const g = sceneGeom(size);
			const pts = Array.from({ length: ORNAMENT_SEATS }, (_, k) => ornamentCenter(k, g)!);
			for (let i = 0; i < pts.length; i++) {
				const a = pts[i]!;
				expect(a.x - 24).toBeGreaterThanOrEqual(0);
				expect(a.x + 24).toBeLessThanOrEqual(g.width);
				for (let j = i + 1; j < pts.length; j++) {
					const b = pts[j]!;
					const apart = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
					expect(apart).toBeGreaterThanOrEqual(47.9);
				}
			}
		});
	}
});
