// web-client-scene.md 2-1(캔버스 크기), 2-2(남는 자리: 가로 가운데, 세로 T), proto-yard.md "공개일 연출 구도".
// 위치는 CSS px 반올림·기기 픽셀 맞춤을 허락해 0.5px 안에서 본다(README.md 모호한 점 3).
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LayoutApi } from './contract';
import { loadLayout } from './load';
import { SCREENS, screenId } from './screens';

const TOL = 0.5;
let layout: LayoutApi;
beforeAll(async () => {
	layout = await loadLayout();
});

/** 2-2 세로 자리 식 */
const expectedTop = (S: number, H: number) =>
	Math.max(56 - 8 * S, Math.min(0.45 * H - 47 * S, H - 84 - 96 * S));

const near = (got: number, want: number, tol = TOL) =>
	expect(Math.abs(got - want), `got ${got}, want ${want}`).toBeLessThanOrEqual(tol);

describe('sceneGeom: 세로 자리 T', () => {
	it('proto_390x800_puts_canvas_top_at_78_and_tree_center_at_360', () => {
		const g = layout.sceneGeom({ width: 390, height: 800, dpr: 3 });
		expect(g.S).toBe(6);
		near(g.top, 78);
		near(g.top + 47 * g.cell, 360); // 트리 가운데(47줄)
		near(g.top + 96 * g.cell, 654); // 캔버스 바닥
	});

	it('390x844_follows_the_45_percent_term', () => {
		near(layout.sceneGeom({ width: 390, height: 844, dpr: 2 }).top, 0.45 * 844 - 47 * 6); // 97.8
	});

	it('short_screen_uses_the_bottom_term_so_canvas_bottom_sits_84px_above_the_end', () => {
		// 390×680: S=6, 0.45·680−282 = 24, 680−84−576 = 20 → T = 20
		const g = layout.sceneGeom({ width: 390, height: 680, dpr: 2 });
		expect(g.S).toBe(6);
		near(g.top, 20);
		near(g.top + 96 * g.cell, 680 - 84);
	});

	it('very_short_screen_keeps_the_star_below_the_head_with_56_minus_8S', () => {
		// 320×400: S=4, 두 항이 모두 24보다 작다 → T = 56 − 32 = 24
		const g = layout.sceneGeom({ width: 320, height: 400, dpr: 2 });
		expect(g.S).toBe(4);
		near(g.top, 24);
	});

	it.each(SCREENS.filter((s) => Number.isInteger(s.dpr)).map((s) => [screenId(s), s] as const))(
		'top_follows_the_formula_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			near(g.top, expectedTop(g.S, s.height));
		}
	);
});

describe('sceneGeom: 가로 가운데', () => {
	it('proto_390_shows_cells_32_5_to_97_5', () => {
		const g = layout.sceneGeom({ width: 390, height: 800, dpr: 3 });
		near(g.left, -195);
		expect(g.visibleLeft).toBeCloseTo(32.5, 1);
		expect(g.visibleLeft + 390 / g.cell).toBeCloseTo(97.5, 1);
	});

	it.each(SCREENS.map((s) => [screenId(s), s] as const))(
		'cell_65_sits_at_the_horizontal_center_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			near(g.left + 65 * g.cell, s.width / 2);
			expect(g.visibleLeft).toBeCloseTo(-g.left / g.cell, 6);
		}
	);

	it('overflow_is_cut_equally_on_both_sides', () => {
		const g = layout.sceneGeom({ width: 320, height: 568, dpr: 2 });
		const leftCut = -g.left;
		const rightCut = g.left + 130 * g.cell - 320;
		near(leftCut, rightCut, 2 * TOL);
	});
});

describe('sceneGeom: 배율과 캔버스 크기', () => {
	it.each(SCREENS.map((s) => [screenId(s), s] as const))(
		'geom_carries_the_same_scale_as_pickScale_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			const p = layout.pickScale(s);
			expect([g.S, g.D]).toEqual([p.S, p.D]);
			expect(g.cell).toBeCloseTo(p.cell, 9);
			expect([g.width, g.height, g.dpr]).toEqual([s.width, s.height, s.dpr]);
		}
	);

	it.each([
		[390, 844, 3, 1170, 2532],
		[360, 740, 2.625, 945, 1942.5],
		[320, 568, 2, 640, 1136]
	])('canvas_pixels_for_%ix%i_dpr_%s_are_css_size_times_dpr', (width, height, dpr, pw, ph) => {
		const g = layout.sceneGeom({ width, height, dpr });
		expect(g.pixelWidth).toBe(pw);
		// 소수가 되는 경우는 반올림·내림 어느 쪽이든 1px 안(README.md 모호한 점 4)
		expect(Math.abs(g.pixelHeight - ph)).toBeLessThan(1);
		expect(Number.isInteger(g.pixelHeight)).toBe(true);
	});
});

describe('sceneGeom: 성질', () => {
	const size = fc.record({
		width: fc.integer({ min: 240, max: 1000 }),
		height: fc.integer({ min: 300, max: 1600 }),
		dpr: fc.constantFrom(1, 2, 3)
	});

	it('top_is_never_above_56_minus_8S', () => {
		fc.assert(
			fc.property(size, (s) => {
				const g = layout.sceneGeom(s);
				expect(g.top).toBeGreaterThanOrEqual(56 - 8 * g.S - TOL);
			})
		);
	});

	it('canvas_bottom_stays_84px_above_the_end_unless_the_head_rule_wins', () => {
		fc.assert(
			fc.property(size, (s) => {
				const g = layout.sceneGeom(s);
				if (g.top > 56 - 8 * g.S + TOL) {
					expect(g.top + 96 * g.cell).toBeLessThanOrEqual(s.height - 84 + TOL);
				}
			})
		);
	});

	it('top_matches_the_formula_for_any_integer_dpr_screen', () => {
		fc.assert(
			fc.property(size, (s) => {
				const g = layout.sceneGeom(s);
				near(g.top, expectedTop(g.S, s.height));
			})
		);
	});

	it('changing_only_dpr_keeps_the_layout_in_css_px', () => {
		fc.assert(
			fc.property(size, fc.constantFrom(1, 2, 3), (s, other) => {
				const a = layout.sceneGeom(s);
				const b = layout.sceneGeom({ ...s, dpr: other });
				near(a.top, b.top);
				near(a.left, b.left);
			})
		);
	});
});
