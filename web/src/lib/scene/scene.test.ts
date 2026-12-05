// 장면 엔진 단위 테스트(frontend-dev). 인수 테스트(tests/acceptance/scene)가 보지 않는 구현 규칙을 본다.
import { describe, expect, it } from 'vitest';
import { bakeScene } from './bake';
import { sceneCanvasGrid } from './draw/index';
import { sceneGeom, sceneHitBoxes, waitingSeatCell, WAITING_SEATS } from './layout/index';
import { twinkleBeat } from './motion/index';
import { TREE_COLORS } from './palette';
import { mix } from './sprites/grid';
import { CANVAS_H, CANVAS_W, inTree, paintYard } from './sprites/yard';
import type { SceneInput } from './types';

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
