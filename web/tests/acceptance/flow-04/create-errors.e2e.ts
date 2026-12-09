// 만들기 실패: 시트 "만들지 못했어요"(적은 내용 유지, 다시 시도), 하루 20개 429(길이로, 시각 없음).
// 명세: flows 10 분기표 "만들기 실패"·"하루 20개를 넘김", seasons 계약 POST /seasons 429 + Retry-After,
// 시안 4-3·4-4(문구는 추천이라 구조와 길이만 본다), 4절 "길이 표시"(3601초 이상은 시간 단위 올림, 시안 PM 확인 항목 8).
import { expect, test } from '@playwright/test';
import { installApi, NEW_CODE } from './fake-api';
import { createButton, dialog, lastCreateBody, toStep4, visibleText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const retryButton = (p: import('@playwright/test').Page) =>
	dialog(p).getByRole('button', { name: /^다시 (만들기|시도)/ });

for (const [id, reply] of [
	['server_503', { status: 503, body: { error: 'unavailable' } }],
	['network_cut', { status: 0, abort: true }]
] as const) {
	test(`create_${id}_shows_the_could_not_create_sheet_and_retry_sends_the_same_season`, async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		let failed = false;
		api.on('POST /seasons', () => {
			if (failed) return undefined;
			failed = true;
			return reply;
		});
		await toStep4(page, '눈 오는 날');
		await createButton(page).click();
		await expect(dialog(page).filter({ hasText: /만들지 못했어요/ })).toBeVisible();
		// 저절로 다시 보내지 않는다
		await page.waitForTimeout(1500);
		expect(api.callsTo('POST /seasons')).toHaveLength(1);
		const firstBody = lastCreateBody(api);
		await retryButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(2);
		// 적은 내용 유지: 같은 시즌을 다시 보낸다
		expect(lastCreateBody(api)).toEqual(firstBody);
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${NEW_CODE}`);
	});
}

test('closing_the_could_not_create_sheet_keeps_the_written_season_on_step4', async ({ page }) => {
	const api = await installApi(page, { loggedIn: true });
	api.on('POST /seasons', () => ({ status: 503, body: { error: 'unavailable' } }));
	await toStep4(page, '눈 오는 날');
	await createButton(page).click();
	const sheet = dialog(page).filter({ hasText: /만들지 못했어요/ });
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: '닫기', exact: true }).click();
	await expect(sheet).toHaveCount(0);
	await expect(createButton(page)).toBeVisible();
	api.overrides.delete('POST /seasons');
	await createButton(page).click();
	await expect.poll(() => api.callsTo('POST /seasons').length).toBe(2);
	expect(lastCreateBody(api).title.trim()).toBe('눈 오는 날');
});

for (const [retryAfter, hours] of [
	['7200', 2],
	['86400', 24],
	['3601', 2]
] as const) {
	test(`daily_limit_429_with_retry_after_${retryAfter}_says_about_${hours}_hours_without_a_clock_time`, async ({
		page
	}) => {
		const api = await installApi(page, { loggedIn: true });
		api.on('POST /seasons', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': retryAfter }
		}));
		await toStep4(page);
		await createButton(page).click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText(`${hours}시간쯤`);
		// 시각을 보이지 않는다(12-05 "시각 대신 길이")
		const text = await sheet.innerText();
		expect(text).not.toMatch(/\d{1,2}:\d{2}|오전|오후|\d+시\s*\d+분/);
		expect(await visibleText(page)).not.toMatch(/만들지 못했어요/);
		// 저절로 다시 보내지 않는다
		await page.waitForTimeout(1500);
		expect(api.callsTo('POST /seasons')).toHaveLength(1);
	});
}
