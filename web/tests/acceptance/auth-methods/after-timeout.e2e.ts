// 20초가 지나면 그 문서에서는 둘 다 켜짐으로 정한다. 그 뒤 온 결과는 쓰지 않는다. 뒤에 처음 여는 시트도 둘 다다(#649, 2-7 5, 5f2c944).
// 시트는 초대 마당의 "남기기"에서 연다(flows 04-login 화면 순서 1, 4-1). 가짜 API는 ../flow-02/fake-api.ts(로그인 전)를 쓰고,
// GET /auth/methods만 page.route로 덮는다(나중에 건 길이 먼저 불린다).
import { expect, test, type Page, type Route } from '@playwright/test';
import { API_ORIGIN, installApi, q } from '../flow-02/fake-api';
import { leaveButton, openYard, openSheet, paper, writeRow } from '../flow-02/helpers';
import { BOTH_ON, allowedKinds, expectParts, seenAt, sheetParts, watchMethods } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** GET /auth/methods를 붙잡는다. release(body)로 200을 준다 */
async function holdMethods(page: Page): Promise<{ held: () => number; release: (body: unknown) => Promise<void> }> {
	const routes: Route[] = [];
	await page.route(`${API_ORIGIN}/auth/methods`, async (route) => {
		if (route.request().method() !== 'GET') return route.fallback();
		routes.push(route);
	});
	return {
		held: () => routes.length,
		release: async (body: unknown) => {
			for (const r of routes.splice(0)) {
				const origin = r.request().headers()['origin'];
				await r
					.fulfill({
						status: 200,
						headers: {
							'content-type': 'application/json',
							'access-control-allow-origin': origin ?? '*',
							...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
							'cache-control': 'no-store'
						},
						body: JSON.stringify(body)
					})
					.catch(() => undefined);
			}
		}
	};
}

test('a_login_sheet_first_opened_after_the_20s_timeout_shows_both_even_if_a_late_result_says_off', async ({ page }) => {
	await watchMethods(page);
	await page.clock.install();
	await installApi(page, { loggedIn: false });
	const methods = await holdMethods(page);
	await openYard(page);
	await expect.poll(methods.held).toBe(1);
	await page.clock.runFor(20_000);
	// 20초 뒤에 온 결과: 쓰지 않는다
	await methods.release({ phone: false, kakao: false });
	await page.waitForTimeout(500);
	await openSheet(page);
	await writeRow(page, q(0)).click();
	await paper(page).pressSequentially('늦은 결과');
	await leaveButton(page).click();
	await expectParts(sheetParts(page), BOTH_ON, 'sheet after timeout');
	expect(await seenAt(page, 'dialog')).toEqual(allowedKinds(BOTH_ON));
});

test('a_login_sheet_opened_before_20s_with_a_result_follows_the_result', async ({ page }) => {
	// 위 시험의 반례: 20초 전에 온 결과는 쓴다
	await installApi(page, { loggedIn: false });
	const methods = await holdMethods(page);
	await openYard(page);
	await expect.poll(methods.held).toBe(1);
	await methods.release({ phone: false, kakao: true });
	await openSheet(page);
	await writeRow(page, q(0)).click();
	await paper(page).pressSequentially('제때 온 결과');
	await leaveButton(page).click();
	await expectParts(sheetParts(page), { phone: false, kakao: true }, 'sheet');
});
