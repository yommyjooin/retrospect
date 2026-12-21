// 방문 분석 비콘이 초대 경로를 밖으로 보내지 않는다(#671, web-client-rules.md 1-2 "측정 요청").
// 실제 비콘(beacon.min.js 2026.10.1)처럼 가짜 비콘이 불러오기가 끝날 때와 탭을 숨길 때 그 순간의 location.pathname을 보낸다.
// 데모 빌드는 시험용 전역 __cwaToken이 있을 때만 비콘을 싣는다(lib/platform/analytics.ts).
import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;
const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const RUM = 'https://cloudflareinsights.com/cdn-cgi/rum';

const FAKE_BEACON = `
const send = () => fetch(${JSON.stringify(RUM)}, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ location: location.pathname, referrer: document.referrer }) });
if (document.readyState === 'complete') setTimeout(send); else window.addEventListener('load', () => setTimeout(send));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); }, true);
`;

async function setup(page: Page): Promise<{ rum: string[]; beaconLoads: () => number }> {
	const rum: string[] = [];
	let loads = 0;
	await page.addInitScript(() => {
		(globalThis as { __cwaToken?: string }).__cwaToken = 'e2e-token';
	});
	await page.route(`${API_ORIGIN}/**`, (route) => {
		const origin = route.request().headers()['origin'] ?? '*';
		const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' };
		if (route.request().method() === 'OPTIONS') {
			return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
		}
		return route.fulfill({
			status: route.request().url().includes('/invites/') ? 404 : 401,
			headers: { ...cors, 'content-type': 'application/json' },
			body: JSON.stringify({ error: 'unauthorized' })
		});
	});
	await page.route(BEACON, (route) => {
		loads++;
		return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_BEACON });
	});
	await page.route(RUM, (route) => {
		rum.push(route.request().postData() ?? '');
		return route.fulfill({ status: 204 });
	});
	return { rum, beaconLoads: () => loads };
}

async function hide(page: Page): Promise<void> {
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	});
}

test('/에서 비콘을 싣고 초대 경로로 이동해 탭을 숨겨도 /i/ 주소가 나가지 않는다', async ({ page }) => {
	const { rum, beaconLoads } = await setup(page);
	await page.goto('/');
	await expect.poll(() => rum.length).toBeGreaterThan(0); // 비콘이 실제로 돌았다
	expect(beaconLoads()).toBe(1);
	// 클라이언트 이동 흉내: 앱 안 링크(시즌 목록 카드, 마당 보기, 카카오 뒤 goto도 같은 beforeNavigate를 지난다)
	await page.evaluate(() => {
		const a = document.createElement('a');
		a.id = 'to-invite';
		a.href = '/i/ABCD-EFGH';
		a.textContent = 'x';
		document.body.append(a);
	});
	await page.locator('#to-invite').click();
	await expect(page).toHaveURL(/\/i\/ABCD-EFGH/);
	await hide(page);
	await page.waitForTimeout(500);
	expect(rum.length).toBeGreaterThan(0);
	for (const body of rum) expect(body).not.toMatch(/\/i\//i);
	// 앞 문서의 보고는 앞 주소다
	expect(rum.some((b) => (JSON.parse(b) as { location: string }).location === '/')).toBe(true);
});

test('초대 링크로 처음 연 문서에는 비콘이 없다', async ({ page }) => {
	const { rum, beaconLoads } = await setup(page);
	await page.goto('/i/ABCD-EFGH');
	await page.waitForLoadState('networkidle');
	await hide(page);
	await page.waitForTimeout(300);
	expect(beaconLoads()).toBe(0);
	expect(rum).toEqual([]);
});
