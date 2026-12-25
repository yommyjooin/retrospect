// 앱이 시작할 때 로그인했든 아니든, 어느 주소로 열었든 GET /auth/methods를 문서마다 한 번 보낸다(#649, 2-7 1, 5f2c944).
import { expect, test } from '@playwright/test';
import { CODE } from '../flow-01c/fake-api';
import { expectSeasonTab } from '../flow-01c/helpers';
import { METHODS, installMethodsApi } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const CASES: readonly { id: string; path: string; loggedIn: boolean }[] = [
	{ id: 'logged_in_seasons', path: '/seasons', loggedIn: true },
	{ id: 'logged_in_more', path: '/more', loggedIn: true },
	{ id: 'logged_in_first_address', path: '/', loggedIn: true },
	{ id: 'logged_out_invite_yard', path: `/i/${CODE}`, loggedIn: false },
	{ id: 'logged_out_seasons_new', path: '/seasons/new', loggedIn: false }
];

for (const { id, path, loggedIn } of CASES) {
	test(`${id}_opened_directly_asks_methods_exactly_once`, async ({ page }) => {
		const api = await installMethodsApi(page, { phone: true, kakao: true }, { loggedIn });
		await page.goto(path);
		await expect.poll(() => api.callsTo('GET /auth/me').length).toBeGreaterThan(0);
		await expect.poll(() => api.callsTo(METHODS).length).toBe(1);
		await page.waitForTimeout(1_000);
		expect(api.callsTo(METHODS)).toHaveLength(1);
	});
}

test('logged_in_seasons_asks_methods_even_while_the_session_check_is_pending', async ({ page }) => {
	const api = await installMethodsApi(page, { phone: true, kakao: true }, { loggedIn: true });
	const me = api.hold('GET /auth/me');
	await page.goto('/seasons');
	await expect.poll(() => me.held).toBe(1);
	await expect.poll(() => api.callsTo(METHODS).length).toBe(1);
	me.release();
	await expectSeasonTab(page);
	expect(api.callsTo(METHODS)).toHaveLength(1);
});
