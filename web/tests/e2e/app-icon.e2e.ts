// 앱 아이콘(#650): head 링크와 manifest가 200이고 아이콘 PNG 크기가 manifest·링크 선언과 맞는지 본다.
import { expect, test } from '@playwright/test';

/** PNG 머리(IHDR)에서 폭·높이를 읽는다. */
function pngSize(buf: Buffer): [number, number] {
	return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test('head의 아이콘 링크와 manifest가 200이고 아이콘 크기가 맞다', async ({ page, request }) => {
	await page.goto('/');
	// SvelteKit이 head 링크를 절대 주소로 바꿀 수 있어 경로만 비교한다.
	const href = async (sel: string) => {
		const v = await page.locator(sel).first().getAttribute('href');
		return v === null ? null : new URL(v, page.url()).pathname;
	};
	expect(await href('link[rel="icon"][type="image/svg+xml"]')).toBe('/favicon.svg');
	expect(await href('link[rel="icon"][sizes="32x32"]')).toBe('/favicon-32.png');
	expect(await href('link[rel="apple-touch-icon"]')).toBe('/apple-touch-icon.png');
	expect(await href('link[rel="manifest"]')).toBe('/manifest.webmanifest');
	expect(await page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#16224A');

	const svg = await request.get('/favicon.svg');
	expect(svg.status()).toBe(200);
	expect(svg.headers()['content-type']).toContain('image/svg+xml');

	const png = async (path: string) => {
		const res = await request.get(path);
		expect(res.status(), path).toBe(200);
		expect(res.headers()['content-type'], path).toContain('image/png');
		return pngSize(await res.body());
	};
	expect(await png('/favicon-32.png')).toEqual([32, 32]);
	expect(await png('/apple-touch-icon.png')).toEqual([180, 180]);

	const res = await request.get('/manifest.webmanifest');
	expect(res.status()).toBe(200);
	const manifest = (await res.json()) as {
		name: string;
		short_name: string;
		start_url: string;
		icons: { src: string; sizes: string; purpose: string }[];
	};
	expect(manifest.name).toBe('Retrospect');
	expect(manifest.short_name).toBe('Retrospect');
	expect(manifest.start_url).toBe('/');
	const icons = manifest.icons;
	expect(icons.map((i) => i.purpose)).toEqual(['any', 'any', 'maskable']);
	for (const icon of icons) {
		const n = Number(icon.sizes.split('x')[0]);
		expect(await png(icon.src), icon.src).toEqual([n, n]);
	}
});
