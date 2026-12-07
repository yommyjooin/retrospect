// web-client-scene.md 2-1(그리기: imageSmoothingEnabled = false, 칸 = 정수 기기 픽셀 D), 2-2(하늘 띠·아래 눈 바닥),
// 2-5 3(덮개가 그림과 맞음: 트리 버튼 가운데 점의 색이 트리 색 목록 안), 1-4(움직임 줄이기).
// 그림은 가짜 캔버스(fake-canvas.ts)에서 픽셀로 읽는다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DrawApi, LayoutApi, PaletteApi, SceneGeom, SceneInput } from './contract';
import { type FakeContext, installOffscreenCanvas, makeContext, normalizeColor } from './fake-canvas';
import { loadDraw, loadLayout, loadPalette } from './load';
import { SCREENS, TEN_PEOPLE, beforeReveal, screenId } from './screens';

let layout: LayoutApi;
let draw: DrawApi;
let palette: PaletteApi;
let uninstall: () => void;

beforeAll(async () => {
	uninstall = installOffscreenCanvas();
	[layout, draw, palette] = await Promise.all([loadLayout(), loadDraw(), loadPalette()]);
});
afterAll(() => uninstall());

function render(input: SceneInput, g: SceneGeom, opts = { reducedMotion: true, time: 0 }): FakeContext {
	const ctx = makeContext(g.pixelWidth, g.pixelHeight);
	draw.drawScene(ctx as unknown as CanvasRenderingContext2D, input, g, opts);
	return ctx;
}

const treeColors = () => new Set(palette.TREE_COLORS.map(normalizeColor));

const CASES = SCREENS.map((s) => [screenId(s), s] as const);

describe('drawScene: 그리기 설정', () => {
	it('turns_image_smoothing_off', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const ctx = render(beforeReveal(), g);
		expect(ctx.imageSmoothingEnabled).toBe(false);
	});

	it('draws_something_with_fill_rect', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 2 });
		const ctx = render(beforeReveal(), g);
		expect(ctx.calls.filter((c) => c === 'fillRect' || c === 'drawImage').length).toBeGreaterThan(0);
	});
});

describe('drawScene: 덮개가 그림과 맞는다 (2-5 3)', () => {
	it.each(CASES)('tree_button_center_pixel_is_a_tree_color_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		for (const input of [beforeReveal(), beforeReveal(TEN_PEOPLE)]) {
			const ctx = render(input, g);
			const t = layout.sceneHitBoxes(input, g).find((b) => b.id === 'tree');
			expect(t).toBeDefined();
			if (!t) return;
			const px = Math.floor((t.left + t.width / 2) * s.dpr);
			const py = Math.floor((t.top + t.height / 2) * s.dpr);
			const color = ctx.colorAt(px, py);
			expect(treeColors().has(color), `(${px}, ${py}) ${color}`).toBe(true);
		}
	});

	it.each(CASES)('pixel_under_cell_65_46_is_a_tree_color_on_%s', (_id, s) => {
		// 그림이 sceneGeom과 같은 자리에 그려졌는지: 칸 (65, 46)의 가운데 = 트리 몸통 가운데
		const g = layout.sceneGeom(s);
		const ctx = render(beforeReveal(), g);
		const px = Math.floor((g.left + 65.5 * g.cell) * s.dpr);
		const py = Math.floor((g.top + 46.5 * g.cell) * s.dpr);
		expect(treeColors().has(ctx.colorAt(px, py))).toBe(true);
	});
});

describe('drawScene: 칸 하나 = 정수 기기 픽셀 D (2-1)', () => {
	/** 트리 영역 안 한 줄에서 색이 바뀌는 자리를 모아 D로 나눈 나머지가 하나뿐인지 본다(시작점은 상관없다). */
	function edgeResidues(ctx: FakeContext, g: SceneGeom, axis: 'x' | 'y'): Set<number> {
		const res = new Set<number>();
		const x0 = Math.ceil((g.left + 40 * g.cell) * g.dpr);
		const x1 = Math.floor((g.left + 90 * g.cell) * g.dpr);
		const y0 = Math.ceil((g.top + 12 * g.cell) * g.dpr);
		const y1 = Math.floor((g.top + 80 * g.cell) * g.dpr);
		if (axis === 'x') {
			for (let y = y0; y < y1; y += Math.max(1, Math.floor(g.D / 2))) {
				const row = ctx.row(y, x0, x1);
				for (let i = 1; i < row.length; i++) if (row[i] !== row[i - 1]) res.add((x0 + i) % g.D);
			}
		} else {
			for (let x = x0; x < x1; x += Math.max(1, Math.floor(g.D / 2))) {
				for (let y = y0 + 1; y < y1; y++) {
					if (ctx.colorAt(x, y) !== ctx.colorAt(x, y - 1)) res.add(y % g.D);
				}
			}
		}
		return res;
	}

	it.each(CASES)('tree_cells_change_color_only_on_a_D_pixel_grid_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		const ctx = render(beforeReveal(), g);
		const xs = edgeResidues(ctx, g, 'x');
		const ys = edgeResidues(ctx, g, 'y');
		expect(xs.size, '트리에 가로 경계가 없다').toBeGreaterThan(0);
		expect([...xs]).toHaveLength(1);
		expect([...ys]).toHaveLength(1);
	});
});

describe('drawScene: 남는 자리 (2-2)', () => {
	it.each(CASES)('band_above_the_canvas_is_mostly_sky_0C1230_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		const ctx = render(beforeReveal(), g);
		const rows = Math.floor(g.top * s.dpr);
		expect(rows).toBeGreaterThan(0);
		let sky = 0;
		let all = 0;
		for (let y = 0; y < rows; y += 2) {
			for (const c of ctx.row(y)) {
				all++;
				if (c === normalizeColor(palette.SKY)) sky++;
			}
		}
		expect(sky / all).toBeGreaterThanOrEqual(0.9);
	});

	it.each(CASES)('band_below_the_canvas_is_painted_ground_not_sky_or_empty_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		const ctx = render(beforeReveal(), g);
		const from = Math.ceil((g.top + 96 * g.cell) * s.dpr);
		expect(from).toBeLessThan(g.pixelHeight);
		let bad = 0;
		let all = 0;
		for (let y = from; y < g.pixelHeight; y += 2) {
			for (const c of ctx.row(y)) {
				all++;
				if (c === 'transparent' || c === normalizeColor(palette.SKY)) bad++;
			}
		}
		expect(bad / all).toBeLessThan(0.1);
	});

	it.each(CASES)('whole_scene_box_is_painted_edge_to_edge_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		const ctx = render(beforeReveal(), g);
		for (const y of [0, Math.floor(g.pixelHeight / 2), g.pixelHeight - 1]) {
			expect(ctx.colorAt(0, y)).not.toBe('transparent');
			expect(ctx.colorAt(g.pixelWidth - 1, y)).not.toBe('transparent');
		}
	});
});

describe('drawScene: 움직임 줄이기 (1-4)', () => {
	it('reduced_motion_draws_the_same_still_frame_at_any_time', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 2 });
		// 사람 없이 본다: 뒷모습 색은 들어올 때마다 무작위일 수 있다(web-client-scene.md 3-3)
		const input = beforeReveal();
		const first = render(input, g, { reducedMotion: true, time: 0 });
		for (const time of [16, 600, 1200, 2500, 10_000]) {
			const later = render(input, g, { reducedMotion: true, time });
			expect(later.sameAs(first), `time ${time}`).toBe(true);
		}
	});
});
