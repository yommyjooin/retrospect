// 얼굴 공 둘레 칸 고리(#714 R1-C): 모양이 가운데 기준으로 대칭이고, 반짝 점은 서로 반대편을 돈다.
import { describe, expect, it } from 'vitest';
import { meRingShape, RING_CELL, sparkleAt, SPARKLE_STEP_CELLS } from './me-ring';

describe('meRingShape', () => {
	for (const ball of [48, 32]) {
		it(`공 ${ball}px: 금·먹 칸이 가로·세로로 대칭이라 고리 상자의 가운데가 공 가운데다`, () => {
			const { half, gold, ink } = meRingShape(ball);
			const all = [...gold, ...ink];
			const xs = all.map(([i]) => i);
			const ys = all.map(([, j]) => j);
			// 칸 [i, i+1)의 가운데가 (0, 0) 기준이라 한쪽 끝 칸 번호 + 반대쪽 끝 칸 번호 = −1
			expect(Math.min(...xs) + Math.max(...xs)).toBe(-1);
			expect(Math.min(...ys) + Math.max(...ys)).toBe(-1);
			expect(Math.max(...xs) + 1).toBeLessThanOrEqual(half);
		});

		it(`공 ${ball}px: 고리는 공 바깥이다(금 칸 가운데가 공 반지름 밖, 바깥 윤곽은 공 반지름 +6px 안쪽 한 칸 둘레)`, () => {
			const { gold, ink } = meRingShape(ball);
			const r0 = ball / 2;
			for (const [i, j] of gold) expect(Math.hypot((i + 0.5) * RING_CELL, (j + 0.5) * RING_CELL)).toBeGreaterThanOrEqual(r0 + 1.5);
			const far = Math.max(...ink.map(([i, j]) => Math.hypot((i + 0.5) * RING_CELL, (j + 0.5) * RING_CELL)));
			expect(far).toBeLessThanOrEqual(r0 + 6 + 3 * RING_CELL);
		});
	}

	it('금 칸은 각도 차례다(한 바퀴)', () => {
		const { gold } = meRingShape(48);
		const angles = gold.map(([i, j]) => Math.atan2(j + 0.5, i + 0.5));
		for (let k = 1; k < angles.length; k += 1) expect(angles[k]!).toBeGreaterThanOrEqual(angles[k - 1]!);
	});
});

describe('sparkleAt', () => {
	it('흰 칸 둘은 고리 반대편이고 한 걸음에 한 칸 반씩 돈다', () => {
		const n = 56;
		const [a0, b0] = sparkleAt(n, 0);
		expect((b0 - a0 + n) % n).toBe(n / 2);
		const [a2] = sparkleAt(n, 2);
		expect(a2 - a0).toBe(Math.round(2 * SPARKLE_STEP_CELLS));
	});

	it('칸 수를 넘으면 처음으로 돌아간다', () => {
		const n = 10;
		for (let f = 0; f < 50; f += 1) {
			const [a, b] = sparkleAt(n, f);
			expect(a).toBeLessThan(n);
			expect(b).toBeLessThan(n);
		}
	});
});
