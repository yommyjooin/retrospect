// 장면 엔진 단위 테스트(frontend-dev). 인수 테스트(tests/acceptance/scene)가 보지 않는 구현 규칙을 본다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bakeScene } from './bake';
import { sceneCanvasGrid } from './draw/index';
import {
	cssX,
	cssY,
	frontCount,
	pickPersonAt,
	sceneGeom,
	sceneHitBoxes,
	SEAT_COUNT,
	waitingSeatCell,
	waitingSeatCenterX
} from './layout/index';
import { twinkleBeat } from './motion/index';
import { TREE_COLORS } from './palette';
import { mix } from './sprites/grid';
import { CANVAS_H, CANVAS_W, inTree, paintYard } from './sprites/yard';
import type { CssBox, SceneInput, ScreenSize } from './types';

const ten: SceneInput = {
	colorTheme: 'night',
	phase: 'before_reveal',
	people: Array.from({ length: SEAT_COUNT }, (_, seat) => ({ seat, isMe: seat === 2, state: 'waiting' as const }))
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
		{ width: 240, height: 600, dpr: 2 },
		{ width: 264, height: 640, dpr: 3 },
		{ width: 320, height: 568, dpr: 2 },
		{ width: 360, height: 740, dpr: 2.625 },
		{ width: 390, height: 800, dpr: 3 },
		{ width: 390, height: 844, dpr: 3 },
		{ width: 430, height: 932, dpr: 3 }
	];
	const seatOf = (b: CssBox) => Number(b.id.slice('seat:'.length));
	const front = (seat: number, width: number) => seat < frontCount(width);
	/** 문서 예외: 폭 288px 미만에서 앞줄 이웃끼리만 (288 − W) / 5 px 겹칠 수 있다. 288px 이상은 0 */
	const allowed = (a: number, b: number, width: number) =>
		front(a, width) && front(b, width) && Math.abs(a - b) === 1 ? Math.max(0, (288 - width) / 5) : 0;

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
			// 그린 그림의 가운데가 자기 버튼 안이다. 288px 이상은 가장자리에서 12px 이상 안쪽
			const [x, y] = waitingSeatCell(seatOf(b), g) ?? [0, 0];
			const fx = cssX(g, x + 3.5);
			const inset = s.width >= 288 ? 12 : 1;
			expect(fx - b.left, `${b.id} 그림 가운데`).toBeGreaterThanOrEqual(inset);
			expect(b.left + b.width - fx, `${b.id} 그림 가운데`).toBeGreaterThanOrEqual(inset);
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
					Array.from({ length: SEAT_COUNT }, (_, i) => i).filter((i) => mask & (1 << i)),
					s
				);
			}
		}
	);

	/**
	 * 버튼 가운데가 그림 가운데에서 벗어나는 최대 거리(px), 줄마다.
	 * raw = 반올림 전 그림 가운데(명세 proto-yard.md "좁은 화면 자리 배치" 4의 값), drawn = 그린(칸으로 반올림한) 그림 가운데.
	 */
	const driftOf = (s: ScreenSize) => {
		const g = sceneGeom(s);
		const out = { rawFront: 0, rawBack: 0, drawn: 0 };
		for (const b of sceneHitBoxes(ten, g).filter((x) => x.id.startsWith('seat:'))) {
			const seat = seatOf(b);
			const bc = b.left + b.width / 2;
			const raw = Math.abs(cssX(g, waitingSeatCenterX(seat, g) ?? NaN) - bc);
			const [x] = waitingSeatCell(seat, g) ?? [NaN];
			out.drawn = Math.max(out.drawn, Math.abs(cssX(g, x + 3.5) - bc));
			if (front(seat, s.width)) out.rawFront = Math.max(out.rawFront, raw);
			else out.rawBack = Math.max(out.rawBack, raw);
		}
		return out;
	};

	// 문서 4-3 표 (raw 앞줄, raw 뒷줄, 그린 그림)
	it.each([
		[{ width: 320, height: 568, dpr: 2 }, 0, 0, 2.0],
		[{ width: 360, height: 740, dpr: 2.625 }, 0.92, 0.92, 2.67],
		[{ width: 375, height: 812, dpr: 3 }, 0, 0, 3.0],
		[{ width: 390, height: 800, dpr: 3 }, 1.2, 0, 3.0],
		[{ width: 390, height: 844, dpr: 3 }, 1.2, 0, 3.0],
		[{ width: 430, height: 932, dpr: 3 }, 0, 0, 2.2],
		[{ width: 384, height: 668, dpr: 2.625 }, 4.65, 0, 6.48],
		[{ width: 291, height: 560, dpr: 1 }, 0, 5.7, 5.0]
	] as const)(
		'button_center_stays_near_the_figure_on_%j_front_%s_back_%s_drawn_%s_px',
		(s, rawFront, rawBack, drawn) => {
			const d = driftOf(s);
			expect(d.rawFront).toBeLessThanOrEqual(rawFront + 0.05);
			expect(d.rawBack).toBeLessThanOrEqual(rawBack + 0.05);
			expect(d.drawn).toBeLessThanOrEqual(drawn + 0.05);
		}
	);

	it('property_button_center_drift_stays_within_the_spec_on_any_phone_288_to_480', () => {
		fc.assert(
			fc.property(
				fc.record({
					width: fc.integer({ min: 288, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 1.5, 2, 2.625, 3, 3.5)
				}),
				(s) => {
					// 명세 최대: 앞줄 4.65px(384×668 dpr 2.625), 뒷줄 5.70px(291×560 dpr 1). 그린 그림은 반 칸 더(최대 7.34px)
					const d = driftOf(s);
					expect(d.rawFront).toBeLessThanOrEqual(4.65 + 0.05);
					expect(d.rawBack).toBeLessThanOrEqual(5.7 + 0.05);
					expect(d.drawn).toBeLessThanOrEqual(Math.max(d.rawFront, d.rawBack) + sceneGeom(s).cell / 2 + 1e-9);
				}
			),
			{ numRuns: 300 }
		);
	});

	it('screens_288px_or_wider_have_no_overlap_at_all', () => {
		expect(allowed(3, 4, 288)).toBe(0);
		expect(allowed(3, 4, 287)).toBeCloseTo(0.2, 9);
		for (const s of [
			{ width: 288, height: 640, dpr: 2 },
			{ width: 336, height: 700, dpr: 3 },
			{ width: 390, height: 800, dpr: 3 },
			{ width: 390, height: 844, dpr: 2 },
			{ width: 384, height: 700, dpr: 1 }
		]) {
			const g = sceneGeom(s);
			const fronts = sceneHitBoxes(ten, g)
				.filter((b) => b.id.startsWith('seat:') && front(seatOf(b), s.width))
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
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(seats, s) => check(seats, s)
			),
			{ numRuns: 300 }
		);
	});
});

describe('겹친 곳 누르기: 가장 가까운 버튼 가운데 (proto-yard.md "좁은 화면 자리 배치" 6)', () => {
	const box = (id: string, left: number): CssBox => ({ id, label: id, left, top: 100, width: 48, height: 60 });

	it('picks_the_nearer_center_on_both_sides_of_the_band_whatever_the_list_order', () => {
		// 두 버튼이 40–48px에서 겹친다. 가운데 24·64, 띠 가운데 44
		const a = box('seat:0', 0);
		const b = box('seat:1', 40);
		for (const list of [
			[a, b],
			[b, a]
		]) {
			expect(pickPersonAt(list, 41, 130)?.id).toBe('seat:0');
			expect(pickPersonAt(list, 47, 130)?.id).toBe('seat:1');
		}
	});

	it('only_buttons_under_the_point_count_and_the_tree_is_ignored', () => {
		const a = box('seat:0', 0);
		const far = box('seat:5', 200);
		const tree: CssBox = { id: 'tree', label: 't', left: 0, top: 0, width: 300, height: 400 };
		// 버튼 a의 끝(왼쪽 위 모서리)도 a다. 더 가까운 가운데가 있어도 그 버튼이 점 밖이면 고르지 않는다
		expect(pickPersonAt([tree, far, a], 1, 101)?.id).toBe('seat:0');
		expect(pickPersonAt([tree, far, a], 100, 130)).toBeNull();
	});

	it('on_240px_every_point_of_every_front_band_goes_to_the_nearer_center', () => {
		const g = sceneGeom({ width: 240, height: 600, dpr: 2 });
		const boxes = sceneHitBoxes(ten, g);
		const seat = (n: number) => boxes.find((b) => b.id === `seat:${n}`) as CssBox;
		for (let j = 0; j < 5; j++) {
			const l = seat(j);
			const r = seat(j + 1);
			const y = l.top + l.height / 2;
			const mid = (l.left + l.width / 2 + r.left + r.width / 2) / 2;
			expect(r.left).toBeLessThan(l.left + l.width);
			for (let x = r.left + 0.1; x < l.left + l.width; x += 0.5) {
				if (Math.abs(x - mid) < 1e-6) continue;
				expect(pickPersonAt(boxes, x, y)?.id, `x ${x}`).toBe(x < mid ? l.id : r.id);
			}
		}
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
