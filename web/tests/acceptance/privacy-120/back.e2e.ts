// 처리방침 화면의 머리 ←(#120). 명세: docs/design/flows/privacy-120.md "머리 ←", "시험할 문장" 6·7
import { expect, test } from '@playwright/test';
import { expectLanding, expectSeasonTab } from '../flow-01c/helpers';
import { logoutRow } from '../more-logout/helpers';
import { PRIVACY, back, expectPolicy, install, pathOf, privacyLink } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const historyLength = () => history.length;

test('back_goes_to_the_first_address_it_came_from_and_adds_no_history', async ({ page, context }) => {
	await install(context, page);
	await page.goto('/');
	await privacyLink(page).click();
	await expectPolicy(page);
	const length = await page.evaluate(historyLength);
	await back(page).click();
	await expectLanding(page);
	expect(await page.evaluate(historyLength)).toBe(length);
	// 브라우저 뒤로와 같다: 앞으로 가면 처리방침이다
	await page.goForward();
	await expectPolicy(page);
});

test('s07_back_goes_to_more_it_came_from_and_adds_no_history', async ({ page, context }) => {
	await install(context, page, { loggedIn: true });
	await page.goto('/more');
	await privacyLink(page).click();
	await expectPolicy(page);
	const length = await page.evaluate(historyLength);
	await back(page).click();
	await expect(logoutRow(page)).toBeVisible();
	expect(pathOf(page)).toBe('/more');
	expect(await page.evaluate(historyLength)).toBe(length);
	await page.goForward();
	await expectPolicy(page);
});

test('back_still_goes_to_more_after_a_reload', async ({ page, context }) => {
	await install(context, page, { loggedIn: true });
	await page.goto('/more');
	await privacyLink(page).click();
	await expectPolicy(page);
	await page.reload();
	await expectPolicy(page);
	await back(page).click();
	await expect(logoutRow(page)).toBeVisible();
	expect(pathOf(page)).toBe('/more');
});

test('back_from_a_pasted_address_goes_to_the_first_address', async ({ page, context }) => {
	await install(context, page);
	await page.goto(PRIVACY);
	await expectPolicy(page);
	await back(page).click();
	await expectLanding(page);
});

test('back_from_a_pasted_address_goes_to_the_season_tab_when_logged_in', async ({ page, context }) => {
	await install(context, page, { loggedIn: true });
	await page.goto(PRIVACY);
	await expectPolicy(page);
	await back(page).click();
	await expectSeasonTab(page);
});

test('back_does_not_return_to_a_page_outside_the_app', async ({ page, context }) => {
	await install(context, page);
	await page.goto(PRIVACY);
	const here = page.url();
	await context.route('https://search.test/**', (r) =>
		r.fulfill({ contentType: 'text/html', body: `<a href="${here}">result</a>` })
	);
	await page.goto('https://search.test/');
	await page.getByRole('link', { name: 'result' }).click();
	await expectPolicy(page);
	await back(page).click();
	await expectLanding(page);
});
