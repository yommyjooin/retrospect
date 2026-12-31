// 그림의 사람, 종이, 우체통, 달, 달력, 반짝임은 어느 폭에서도 가운데 칸 밖으로 잘리지 않는다(#906 QA).
// 명세: docs/design/flows/landing-120.md "그림을 접는 때" 배율 줄. 가로로 잘려도 되는 것은 하늘, 땅, 풀, 작은 별뿐이다.
// 캔버스의 칸을 직접 읽는다. 양 끝 열에 나오는 색(하늘·땅)이 아닌 칸이 다섯 칸 넘게 붙어 있으면 그림의 내용이다.
// 작은 별(한 칸)과 풀(네 칸까지)은 그보다 작다. 가장 작은 내용인 반짝임은 아홉 칸이다.
import { expect, test, type Page } from '@playwright/test';
import { BOTH_ON, METHODS, expectParts, ok } from '../auth-methods/helpers';
import { installApi } from '../flow-01c/fake-api';
import { PLACES, drain, freezeClock, picture, type Place } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LANDING = PLACES[0] as Place;
/** 배경의 색을 모으는 양 끝의 열 수 */
const EDGE = 4;
/** 이보다 작은 덩어리는 작은 별과 풀이다 */
const SMALLEST = 5;

interface Look {
	/** 내용이 있는 칸의 범위(끝은 포함하지 않음) */
	content: { left: number; right: number; top: number; bottom: number };
	/** 가운데 칸, 그림 버튼, 화면이 함께 보여 주는 칸의 범위 */
	shown: { left: number; right: number; top: number; bottom: number };
}

async function look(page: Page): Promise<Look> {
	return picture(page).evaluate((button, { edge, smallest }) => {
		const canvas = button.querySelector('canvas');
		const data = canvas?.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
		if (!canvas || !data) throw new Error('그림 버튼 안에 읽을 수 있는 캔버스가 없다');
		const { width: w, height: h } = canvas;
		const at = (x: number, y: number) => {
			const i = (y * w + x) * 4;
			return `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
		};
		const back = new Set<string>();
		for (let y = 0; y < h; y += 1) {
			for (let x = 0; x < edge; x += 1) {
				back.add(at(x, y));
				back.add(at(w - 1 - x, y));
			}
		}
		const seen = new Uint8Array(w * h);
		const content = { left: w, right: 0, top: h, bottom: 0 };
		for (let y = 0; y < h; y += 1) {
			for (let x = 0; x < w; x += 1) {
				if (seen[y * w + x] || back.has(at(x, y))) continue;
				// 붙은 칸(대각선도)을 한 덩어리로 모은다
				const cells: [number, number][] = [[x, y]];
				seen[y * w + x] = 1;
				for (let k = 0; k < cells.length; k += 1) {
					const [cx, cy] = cells[k] as [number, number];
					for (let ny = Math.max(0, cy - 1); ny <= Math.min(h - 1, cy + 1); ny += 1) {
						for (let nx = Math.max(0, cx - 1); nx <= Math.min(w - 1, cx + 1); nx += 1) {
							if (seen[ny * w + nx] || back.has(at(nx, ny))) continue;
							seen[ny * w + nx] = 1;
							cells.push([nx, ny]);
						}
					}
				}
				if (cells.length < smallest) continue;
				for (const [cx, cy] of cells) {
					content.left = Math.min(content.left, cx);
					content.right = Math.max(content.right, cx + 1);
					content.top = Math.min(content.top, cy);
					content.bottom = Math.max(content.bottom, cy + 1);
				}
			}
		}
		const c = canvas.getBoundingClientRect();
		const box = { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
		for (let n: Element | null = canvas; n; n = n.parentElement) {
			if (n !== canvas && n !== button && getComputedStyle(n).overflowX === 'visible') continue;
			const r = n.getBoundingClientRect();
			box.left = Math.max(box.left, r.left);
			box.right = Math.min(box.right, r.right);
			box.top = Math.max(box.top, r.top);
			box.bottom = Math.min(box.bottom, r.bottom);
		}
		const sx = c.width / w;
		const sy = c.height / h;
		return {
			content,
			shown: {
				left: (box.left - c.left) / sx,
				right: (box.right - c.left) / sx,
				top: (box.top - c.top) / sy,
				bottom: (box.bottom - c.top) / sy
			}
		};
	}, { edge: EDGE, smallest: SMALLEST });
}

for (const [width, height] of [
	[320, 700],
	[320, 844],
	[360, 800],
	[390, 844],
	[412, 915],
	[430, 932],
	[440, 956],
	[768, 1024],
	[1280, 900]
] as const) {
	test(`nothing_but_the_background_is_cut_at_${width}x${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await freezeClock(page);
		const api = await installApi(page);
		api.on(METHODS, () => ok(BOTH_ON));
		await page.goto('/');
		await expectParts(LANDING.parts(page), BOTH_ON, '첫 화면');
		let widest = 0;
		for (let t = 0; t <= 20; t += 1) {
			await page.clock.runFor(t === 0 ? 20 : 500);
			await drain(page);
			const { content, shown } = await look(page);
			const why = `${t / 2}초`;
			widest = Math.max(widest, content.right - content.left);
			expect(content.left, `${why} 왼쪽`).toBeGreaterThanOrEqual(shown.left - 0.01);
			expect(content.right, `${why} 오른쪽`).toBeLessThanOrEqual(shown.right + 0.01);
			expect(content.top, `${why} 위`).toBeGreaterThanOrEqual(shown.top - 0.01);
			expect(content.bottom, `${why} 아래`).toBeLessThanOrEqual(shown.bottom + 0.01);
		}
		// 내용을 배경으로 잘못 보아 아무것도 재지 않는 일을 막는다. 명세의 내용 너비는 130칸이다
		expect(widest, '잰 내용의 너비').toBeGreaterThan(100);
		expect(widest, '잰 내용의 너비').toBeLessThanOrEqual(130);
	});
}
