// web-client-scene.md 2-1(배율 S, 기기 배율 D, CSS 칸 크기), 2-5 1(표).
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LayoutApi } from './contract';
import { loadLayout } from './load';
import { SCALE_TABLE } from './screens';

let layout: LayoutApi;
beforeAll(async () => {
	layout = await loadLayout();
});

/** 2-1 조건: ① 62·S ≤ 폭 ② 56 + 88·S + 84 ≤ 높이 */
const fits = (s: number, width: number, height: number) => 62 * s <= width && 56 + 88 * s + 84 <= height;

describe('pickScale: 2-5 표', () => {
	it.each(SCALE_TABLE.map((r) => [r.note, r] as const))(
		'table row %s gives the listed S and D',
		(_id, row) => {
			const got = layout.pickScale({ width: row.width, height: row.height, dpr: row.dpr });
			expect(got.S).toBe(row.S);
			expect(got.D).toBe(row.D);
			expect(got.cell).toBeCloseTo(row.D / row.dpr, 6);
		}
	);

	it('css_cell_is_4_952px_on_360_wide_dpr_2_625', () => {
		expect(layout.pickScale({ width: 360, height: 740, dpr: 2.625 }).cell).toBeCloseTo(4.952, 3);
	});

	it('css_cell_equals_S_when_dpr_is_an_integer', () => {
		for (const dpr of [1, 2, 3]) {
			const got = layout.pickScale({ width: 390, height: 844, dpr });
			expect(got.cell).toBe(got.S);
		}
	});
});

describe('pickScale: 경계', () => {
	// 폭 조건 경계: 62·S 정확히 / 1px 모자람 (높이는 넉넉히)
	it.each([
		[434, 7],
		[433, 6],
		[372, 6],
		[371, 5],
		[310, 5],
		[309, 4]
	])('width_%i_with_tall_screen_gives_S_%i', (width, S) => {
		expect(layout.pickScale({ width, height: 2000, dpr: 1 }).S).toBe(S);
	});

	// 높이 조건 경계: 56 + 88·S + 84 정확히 / 1px 모자람 (폭은 넉넉히)
	it.each([
		[756, 7],
		[755, 6],
		[668, 6],
		[667, 5],
		[580, 5],
		[579, 4]
	])('height_%i_with_wide_screen_gives_S_%i', (height, S) => {
		expect(layout.pickScale({ width: 1000, height, dpr: 1 }).S).toBe(S);
	});

	it('fractional_height_just_below_the_bound_does_not_round_up', () => {
		expect(layout.pickScale({ width: 1000, height: 667.9, dpr: 1 }).S).toBe(5);
	});

	it('screen_too_small_for_every_scale_falls_back_to_4', () => {
		expect(layout.pickScale({ width: 200, height: 300, dpr: 2 }).S).toBe(4);
		expect(layout.pickScale({ width: 1, height: 1, dpr: 1 }).S).toBe(4);
	});

	it('huge_screen_never_goes_above_7', () => {
		expect(layout.pickScale({ width: 4000, height: 4000, dpr: 1 }).S).toBe(7);
	});

	it('wide_but_short_screen_is_limited_by_height', () => {
		// 폭으로는 7이지만 높이 600은 5까지만 허락한다(proto-yard.md "주소창 보임(화면 약 600) → 5")
		expect(layout.pickScale({ width: 500, height: 600, dpr: 2 }).S).toBe(5);
	});
});

describe('pickScale: 성질', () => {
	const size = fc.record({
		width: fc.integer({ min: 1, max: 1600 }),
		height: fc.integer({ min: 1, max: 2400 }),
		dpr: fc.oneof(
			fc.constantFrom(1, 1.25, 1.75, 2, 2.625, 2.75, 3, 3.5, 4),
			fc.double({ min: 1, max: 4, noNaN: true })
		)
	});

	it('S_is_the_largest_of_7_6_5_that_fits_both_conditions_else_4', () => {
		fc.assert(
			fc.property(size, ({ width, height, dpr }) => {
				const { S } = layout.pickScale({ width, height, dpr });
				const expected = [7, 6, 5].find((s) => fits(s, width, height)) ?? 4;
				expect(S).toBe(expected);
			})
		);
	});

	it('D_is_S_times_dpr_rounded_to_a_whole_device_pixel', () => {
		fc.assert(
			fc.property(size, ({ width, height, dpr }) => {
				const { S, D } = layout.pickScale({ width, height, dpr });
				expect(Number.isInteger(D)).toBe(true);
				expect(D).toBeGreaterThanOrEqual(1);
				expect(Math.abs(D - S * dpr)).toBeLessThanOrEqual(0.5);
			})
		);
	});

	it('css_cell_is_D_divided_by_dpr', () => {
		fc.assert(
			fc.property(size, ({ width, height, dpr }) => {
				const { D, cell } = layout.pickScale({ width, height, dpr });
				expect(cell).toBeCloseTo(D / dpr, 9);
			})
		);
	});

	it('S_does_not_depend_on_dpr', () => {
		fc.assert(
			fc.property(size, fc.double({ min: 1, max: 4, noNaN: true }), (s, other) => {
				expect(layout.pickScale(s).S).toBe(layout.pickScale({ ...s, dpr: other }).S);
			})
		);
	});

	it('a_larger_screen_never_gets_a_smaller_S', () => {
		fc.assert(
			fc.property(size, fc.nat(400), fc.nat(400), (s, dw, dh) => {
				const big = { ...s, width: s.width + dw, height: s.height + dh };
				expect(layout.pickScale(big).S).toBeGreaterThanOrEqual(layout.pickScale(s).S);
			})
		);
	});
});
