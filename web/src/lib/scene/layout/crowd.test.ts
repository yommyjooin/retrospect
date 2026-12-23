import { describe, expect, it } from 'vitest';
import { crowdMode, midSeats, standSeatOrder } from './crowd';

/** 들어가는 가장 큰 n(reveal-spec 6-1 표의 gap 32 칸 = 마지막 gap의 자리 수) */
function capacity(S: number): number {
	let best = 0;
	for (let n = 1; n <= 60; n++) if (midSeats(n, S) !== null) best = n;
	return best;
}

describe('16–30명 mid 자리(reveal-spec 6-1)', () => {
	it('15 이하 big, S 5·6·7에서 30까지 mid, 31 이상 stand', () => {
		for (const S of [5, 6, 7]) {
			expect(crowdMode(15, S)).toBe('big');
			expect(crowdMode(16, S)).toBe('mid');
			expect(crowdMode(30, S)).toBe('mid');
			expect(crowdMode(31, S)).toBe('stand');
		}
	});

	it('S 4에서는 19명까지 mid, 20 이상은 stand', () => {
		expect(crowdMode(19, 4)).toBe('mid');
		expect(crowdMode(20, 4)).toBe('stand');
		expect(crowdMode(30, 4)).toBe('stand');
	});

	it('n개를 돌려주고 같은 입력은 같은 자리다', () => {
		const a = midSeats(30, 6);
		expect(a).toHaveLength(30);
		expect(midSeats(30, 6)).toEqual(a);
	});

	it('들어가는 자리 수가 표와 같다(S6 40, S5 34, S4 19)', () => {
		expect(capacity(6)).toBe(40);
		expect(capacity(5)).toBe(34);
		expect(capacity(4)).toBe(19);
	});

});

describe('standSeatOrder (#714)', () => {
	it('공개 전 마당 차례에서 팻말 자리 3·4를 뺀 여덟이다', () => {
		expect(standSeatOrder(390)).toEqual([2, 5, 1, 6, 0, 7, 8, 9]);
		expect(standSeatOrder(360)).toEqual([2, 1, 5, 0, 6, 7, 8, 9]);
		expect(standSeatOrder(320)).toEqual([2, 1, 0, 5, 6, 7, 8, 9]);
	});
});
