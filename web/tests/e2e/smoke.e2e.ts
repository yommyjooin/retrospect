// 빌드 결과가 뜨는지와 원칙 검사 틀이 동작하는지 본다.
import { expect, test, type Page } from '@playwright/test';
import type { Draft } from '#lib/platform/index.js';
import { findSecretsInStorage, findSmallText, findSmallTouchTargets } from './principles';

/** 앱이 시작할 때 GET /auth/me를 보낸다(#89). 이 검사에는 서버가 없으므로 로그인 전(401)으로 답한다. */
const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;
async function loggedOutApi(page: Page): Promise<void> {
	await page.route(`${API_ORIGIN}/**`, (route) => {
		const origin = route.request().headers()['origin'] ?? '*';
		const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' };
		if (route.request().method() === 'OPTIONS') {
			return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
		}
		return route.fulfill({
			status: 401,
			headers: { ...cors, 'content-type': 'application/json' },
			body: JSON.stringify({ error: 'unauthorized' })
		});
	});
}

test('첫 주소가 콘솔 오류 없이 뜨고 남색 테마다', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (m) => {
		// 로그인 전 GET /auth/me 401은 브라우저가 "Failed to load resource"로 적는다. 앱 오류가 아니다.
		if (m.location().url.startsWith(API_ORIGIN)) return;
		if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
	});
	page.on('pageerror', (e) => errors.push(e.message));
	// 파비콘은 아직 없다(designer 몫). 그 밖의 실패한 요청은 오류다.
	page.on('response', (r) => {
		if (r.url().startsWith(API_ORIGIN)) return; // 로그인 전 401은 정상 응답이다
		if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`${r.status()} ${r.url()}`);
	});
	await loggedOutApi(page);
	await page.goto('/');
	await expect(page.locator('html')).toHaveClass(/theme-night/);
	await expect(page.locator('main')).toBeAttached();
	expect(errors).toEqual([]);
	expect(await findSmallTouchTargets(page)).toEqual([]);
	expect(await findSmallText(page)).toEqual([]);
	expect(await findSecretsInStorage(page)).toEqual([]);
});

test.describe('검사 틀', () => {
	test('48px보다 작은 버튼을 찾는다', async ({ page }) => {
		await page.setContent(
			'<button style="width:40px;height:48px">작음</button><button style="width:48px;height:48px">맞음</button>'
		);
		expect(await findSmallTouchTargets(page)).toEqual(['작음 40x48']);
	});

	test('13px보다 작은 글자와 16px보다 작은 입력칸을 찾는다', async ({ page }) => {
		await page.setContent(
			'<p style="font-size:12px">작은 글</p><p style="font-size:13px">메타</p><input style="font-size:14px">'
		);
		expect(await findSmallText(page)).toEqual(['작은 글 12px', '<input> 14px']);
	});

	test('기기 저장소의 토큰·번호를 찾는다', async ({ page }) => {
		await loggedOutApi(page);
		await page.goto('/');
		// 앱은 시작 때 30일 지난(또는 updatedAt을 읽을 수 없는) 쓰던 글을 지운다(purgeExpired, web-client.md 3-2).
		// 그래서 실제 쓰던 글 모양(방금 고친 글)으로 넣는다. 번호가 든 본문을 찾는지가 이 검사의 뜻이다.
		const draft = {
			v: 1,
			body: '010-1234-5678',
			updatedAt: new Date().toISOString(),
			ownerUserId: null,
			baseAnswerId: null
		} satisfies Draft;
		await page.evaluate((d) => {
			localStorage.setItem('draft:ABCD-EFGH:q1', d);
			localStorage.setItem('seen:intro', '{"v":1}');
		}, JSON.stringify(draft));
		expect(await findSecretsInStorage(page)).toEqual(['draft:ABCD-EFGH:q1']);
	});
});
