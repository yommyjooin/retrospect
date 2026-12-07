// web-client-scene.md 2-5 3: 360·390·430 폭, DPR 2·3에서 캔버스 width가 CSS 폭 × DPR과 같고,
// 트리 버튼 가운데 점의 캔버스 색이 트리 색 목록 안에 있다(덮개가 그림과 맞는지).
// 데모 경로 /dev/scene(이슈 #88 할 일 5, 모의 데이터 공개 전 장면)을 쓴다. README.md 참고.
import { expect, test } from '@playwright/test';
import type { PaletteApi } from './contract';
import { scenePath } from './load';
import { findSmallTouchTargets } from '../../e2e/principles';

const loadPalette = async () => (await import(scenePath('palette.ts'))) as PaletteApi;

const toHex = (rgba: number[]) =>
	'#' +
	rgba
		.slice(0, 3)
		.map((v) => v.toString(16).padStart(2, '0'))
		.join('');

for (const dpr of [2, 3]) {
	for (const [width, height] of [
		[360, 740],
		[390, 844],
		[430, 932]
	] as const) {
		test.describe(`scene at ${width}x${height} dpr ${dpr}`, () => {
			test.use({ deviceScaleFactor: dpr, viewport: { width, height } });

			test(`canvas_pixels_equal_css_size_times_dpr_${width}_dpr${dpr}`, async ({ page }) => {
				await page.goto('/dev/scene');
				const canvas = page.locator('canvas').first();
				await expect(canvas).toHaveAttribute('aria-hidden', 'true');
				const m = await canvas.evaluate((el: HTMLCanvasElement) => {
					const r = el.getBoundingClientRect();
					return { w: el.width, h: el.height, cw: r.width, ch: r.height, dpr: devicePixelRatio };
				});
				expect(m.dpr).toBe(dpr);
				expect(m.w).toBe(Math.round(m.cw * dpr));
				expect(Math.abs(m.h - m.ch * dpr)).toBeLessThan(1);
			});

			test(`tree_button_center_is_drawn_with_a_tree_color_${width}_dpr${dpr}`, async ({ page }) => {
				const palette = await loadPalette();
				await page.goto('/dev/scene');
				const tree = page.getByRole('button', { name: '트리: 질문 보기' });
				await expect(tree).toBeVisible();
				const box = await tree.boundingBox();
				expect(box).not.toBeNull();
				if (!box) return;
				const cx = box.x + box.width / 2;
				const cy = box.y + box.height / 2;
				const rgba = await page.locator('canvas').first().evaluate(
					(el: HTMLCanvasElement, p: { x: number; y: number }) => {
						const r = el.getBoundingClientRect();
						const sx = Math.floor((p.x - r.left) * (el.width / r.width));
						const sy = Math.floor((p.y - r.top) * (el.height / r.height));
						const ctx = el.getContext('2d');
						return ctx ? [...ctx.getImageData(sx, sy, 1, 1).data] : [];
					},
					{ x: cx, y: cy }
				);
				expect(rgba).toHaveLength(4);
				const colors = palette.TREE_COLORS.map((c) => c.toLowerCase());
				expect(colors).toContain(toHex(rgba));
			});

			test(`scene_hit_areas_are_48px_or_more_${width}_dpr${dpr}`, async ({ page }) => {
				await page.goto('/dev/scene');
				await expect(page.getByRole('button', { name: '트리: 질문 보기' })).toBeVisible();
				expect(await findSmallTouchTargets(page)).toEqual([]);
			});
		});
	}
}
