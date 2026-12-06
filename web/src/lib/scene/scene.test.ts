// 장면 엔진 단위 테스트(frontend-dev). 인수 테스트(tests/acceptance/scene)가 보지 않는 구현 규칙을 본다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bakeScene } from './bake';
import { sceneCanvasGrid } from './draw/index';
import { cssX, cssY, sceneGeom, sceneHitBoxes, waitingSeatCell, WAITING_SEATS } from './layout/index';
import { twinkleBeat } from './motion/index';
import { TREE_COLORS } from './palette';
import { mix } from './sprites/grid';
import { CANVAS_H, CANVAS_W, inTree, paintYard } from './sprites/yard';
import type { CssBox, SceneInput, ScreenSize } from './types';

const ten: SceneInput = {
	colorTheme: 'night',
	phase: 'before_reveal',
	people: WAITING_SEATS.map((_, seat) => ({ seat, isMe: seat === 2, state: 'waiting' as const }))
};

describe('트리 칸의 색', () => {
	it.each([
		[false, [90, 11]],
		[true, [90, 11]],
		[false, [104, 16]],
		[true, [70, 20]]
	] as const)('open=%s moon=%j: every tree cell uses only TREE_COLORS', (open, moon) => {
		const g = paintYard({ open, moon });
		const allowed = new Set(TREE_COLORS);
		for (let y = 0; y < CANVAS_H; y++) {
			for (let x = 0; x < CANVAS_W; x++) {
				if (inTree(x, y)) expect(allowed.has(g.get(x, y)), `(${x}, ${y}) ${g.get(x, y)}`).toBe(true);
			}
		}
	});

	it('every_cell_is_an_opaque_hex_color', () => {
		const g = paintYard({ open: true, moon: [90, 11] });
		for (const c of g.cells) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/);
	});

	it('same_input_paints_the_same_grid', () => {
		const a = paintYard({ open: false, moon: [90, 11] });
		const b = paintYard({ open: false, moon: [90, 11] });
		expect(a.cells).toEqual(b.cells);
	});
});

describe('사람 자리', () => {
	it('front_row_on_390_is_about_48px_apart_and_centered', () => {
		const g = sceneGeom({ width: 390, height: 800, dpr: 3 });
		const xs = [0, 1, 2, 3, 4, 5, 6, 7].map((s) => waitingSeatCell(s, g)?.[0] ?? NaN);
		for (let i = 1; i < xs.length; i++) {
			const gap = ((xs[i] ?? 0) - (xs[i - 1] ?? 0)) * g.cell;
			expect(gap).toBeGreaterThanOrEqual(42);
			expect(gap).toBeLessThanOrEqual(54);
		}
		expect(((xs[0] ?? 0) + (xs[7] ?? 0) + 7) / 2).toBeCloseTo(65, 0);
	});

	it('a_seat_does_not_move_when_other_people_join', () => {
		const g = sceneGeom({ width: 360, height: 740, dpr: 3 });
		const alone = sceneHitBoxes({ ...ten, people: [{ seat: 5, isMe: false, state: 'waiting' }] }, g);
		const full = sceneHitBoxes(ten, g);
		expect(alone.find((b) => b.id === 'seat:5')).toEqual(full.find((b) => b.id === 'seat:5'));
	});

	it('unknown_or_duplicate_seats_get_no_button', () => {
		const g = sceneGeom({ width: 390, height: 844, dpr: 3 });
		const boxes = sceneHitBoxes(
			{
				...ten,
				people: [
					{ seat: 10, isMe: false, state: 'waiting' },
					{ seat: -1, isMe: false, state: 'waiting' },
					{ seat: 1.5, isMe: false, state: 'waiting' },
					{ seat: 3, isMe: false, state: 'waiting' },
					{ seat: 3, isMe: false, state: 'waiting', nickname: '둘째' }
				]
			},
			g
		);
		expect(boxes.map((b) => b.id)).toEqual(['tree', 'seat:3']);
	});

	it('people_are_drawn_on_their_seat_before_reveal_and_not_after', () => {
		const g = sceneGeom({ width: 390, height: 844, dpr: 3 });
		const [x, y] = waitingSeatCell(0, g) ?? [0, 0];
		const empty = sceneCanvasGrid({ ...ten, people: [] }, g);
		const before = sceneCanvasGrid(ten, g);
		const after = sceneCanvasGrid({ ...ten, phase: 'after_reveal' }, g);
		expect(before.get(x + 3, y + 5)).not.toBe(empty.get(x + 3, y + 5));
		expect(after.get(x + 3, y + 5)).toBe(sceneCanvasGrid({ ...ten, people: [], phase: 'after_reveal' }, g).get(x + 3, y + 5));
	});

	it('after_reveal_has_only_the_tree_button_for_now', () => {
		const g = sceneGeom({ width: 390, height: 844, dpr: 3 });
		expect(sceneHitBoxes({ ...ten, phase: 'after_reveal' }, g).map((b) => b.id)).toEqual(['tree']);
	});

	it('tab_order_is_tree_then_people_by_name', () => {
		const g = sceneGeom({ width: 390, height: 844, dpr: 3 });
		const named: SceneInput = {
			...ten,
			people: [
				{ seat: 0, isMe: false, state: 'waiting', nickname: '하늘' },
				{ seat: 1, isMe: false, state: 'waiting', nickname: '가을' },
				{ seat: 2, isMe: false, state: 'waiting', nickname: '나무' }
			]
		};
		expect(sceneHitBoxes(named, g).map((b) => b.label)).toEqual(['트리: 질문 보기', '가을', '나무', '하늘']);
	});
});

describe('사람 버튼끼리 겹치지 않음 (web-client-scene.md 4-4)', () => {
	const EPS = 1e-6;
	const SIZES: ScreenSize[] = [
		{ width: 320, height: 568, dpr: 2 },
		{ width: 360, height: 740, dpr: 2.625 },
		{ width: 390, height: 800, dpr: 3 },
		{ width: 390, height: 844, dpr: 3 },
		{ width: 430, height: 932, dpr: 3 }
	];
	const seatOf = (b: CssBox) => Number(b.id.slice('seat:'.length));
	const front = (seat: number) => WAITING_SEATS[seat]?.[1] === 83;
	/** 문서 예외: 폭 384px 미만에서 앞줄 이웃끼리만 (384 − W) / 7 px 겹칠 수 있다 */
	const allowed = (a: number, b: number, width: number) =>
		front(a) && front(b) && Math.abs(a - b) === 1 ? Math.max(0, (384 - width) / 7) : 0;

	function check(seats: number[], s: ScreenSize) {
		const g = sceneGeom(s);
		const people = seats.map((seat) => ({ seat, isMe: seat === seats[0], state: 'waiting' as const }));
		const boxes = sceneHitBoxes({ ...ten, people }, g).filter((b) => b.id.startsWith('seat:'));
		expect(boxes).toHaveLength(seats.length);
		for (const b of boxes) {
			expect(b.width, `${b.id} 폭`).toBeGreaterThanOrEqual(48);
			expect(b.height, `${b.id} 높이`).toBeGreaterThanOrEqual(48);
			expect(b.left).toBeGreaterThanOrEqual(-EPS);
			expect(b.left + b.width).toBeLessThanOrEqual(g.width + EPS);
			// 그린 그림의 가운데가 자기 버튼 안(가장자리에서 12px 이상)이다
			const [x, y] = waitingSeatCell(seatOf(b), g) ?? [0, 0];
			const fx = cssX(g, x + 3.5);
			expect(fx - b.left, `${b.id} 그림 가운데`).toBeGreaterThanOrEqual(12);
			expect(b.left + b.width - fx, `${b.id} 그림 가운데`).toBeGreaterThanOrEqual(12);
			const fy = cssY(g, y + 5.5);
			expect(fy).toBeGreaterThan(b.top);
			expect(fy).toBeLessThan(b.top + b.height);
		}
		for (let i = 0; i < boxes.length; i++) {
			for (let j = i + 1; j < boxes.length; j++) {
				const a = boxes[i] as CssBox;
				const b = boxes[j] as CssBox;
				const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
				const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
				if (w <= EPS || h <= EPS) continue;
				expect(w, `${a.id}·${b.id} ${s.width}×${s.height} 겹침`).toBeLessThanOrEqual(
					allowed(seatOf(a), seatOf(b), g.width) + EPS
				);
			}
		}
	}

	it.each(SIZES.map((s) => [`${s.width}x${s.height}-dpr${s.dpr}`, s] as const))(
		'every_set_of_1_to_10_people_on_%s_has_48px_buttons_that_do_not_overlap',
		(_id, s) => {
			for (let mask = 1; mask < 1 << 10; mask++) {
				check(
					WAITING_SEATS.map((_, i) => i).filter((i) => mask & (1 << i)),
					s
				);
			}
		}
	);

	// 문서 4-3 표: 버튼 가운데가 그린 그림 가운데에서 벗어나는 최대 거리(px)
	const driftOf = (s: ScreenSize) => {
		const g = sceneGeom(s);
		let max = 0;
		for (const b of sceneHitBoxes(ten, g).filter((x) => x.id.startsWith('seat:'))) {
			const [x] = waitingSeatCell(seatOf(b), g) ?? [0, 0];
			max = Math.max(max, Math.abs(cssX(g, x + 3.5) - (b.left + b.width / 2)));
		}
		return max;
	};

	it.each([
		[{ width: 320, height: 568, dpr: 2 }, 6.0],
		[{ width: 360, height: 740, dpr: 2.625 }, 0.2],
		[{ width: 375, height: 812, dpr: 3 }, 6.0],
		[{ width: 390, height: 800, dpr: 3 }, 3.0],
		[{ width: 390, height: 844, dpr: 3 }, 3.0],
		[{ width: 430, height: 932, dpr: 3 }, 2.2]
	] as const)('button_center_stays_near_the_drawn_figure_on_%j_up_to_%s_px', (s, max) => {
		expect(driftOf(s)).toBeLessThanOrEqual(max + 0.05);
	});

	it('property_button_center_is_at_most_8px_from_the_drawn_figure_on_any_phone', () => {
		fc.assert(
			fc.property(
				fc.record({
					width: fc.integer({ min: 320, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(s) => {
					// 폭 320–480 전체 최대 7.62px(374×668 dpr 2.625, 문서 4-3)
					expect(driftOf(s)).toBeLessThanOrEqual(8);
				}
			),
			{ numRuns: 300 }
		);
	});

	it('screens_384px_or_wider_have_no_overlap_at_all', () => {
		expect(allowed(3, 4, 384)).toBe(0);
		for (const s of [
			{ width: 390, height: 800, dpr: 3 },
			{ width: 390, height: 844, dpr: 2 },
			{ width: 384, height: 700, dpr: 1 }
		]) {
			const g = sceneGeom(s);
			const fronts = sceneHitBoxes(ten, g)
				.filter((b) => b.id.startsWith('seat:') && front(seatOf(b)))
				.sort((a, b) => a.left - b.left);
			for (let i = 1; i < fronts.length; i++) {
				const prev = fronts[i - 1] as CssBox;
				expect((fronts[i] as CssBox).left).toBeGreaterThanOrEqual(prev.left + prev.width - EPS);
			}
		}
	});

	it('property_any_phone_and_seats_follow_the_overlap_rule', () => {
		fc.assert(
			fc.property(
				fc.subarray([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { minLength: 1 }),
				fc.record({
					width: fc.integer({ min: 320, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(seats, s) => check(seats, s)
			),
			{ numRuns: 300 }
		);
	});
});

describe('작은 도구', () => {
	it('mix_blends_like_source_over', () => {
		expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
		expect(mix('', '#123456', 0.3)).toBe('#123456');
	});

	it('twinkle_beat_is_zero_with_reduced_motion', () => {
		expect(twinkleBeat(5000, true)).toBe(0);
		expect(twinkleBeat(1400, false)).toBe(2);
	});

	it('bake_returns_null_without_offscreen_canvas', async () => {
		expect('OffscreenCanvas' in globalThis).toBe(false);
		expect(await bakeScene(ten, { width: 390, height: 844, dpr: 2 })).toBeNull();
	});
});
