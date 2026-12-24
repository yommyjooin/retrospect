// 컴퓨터(hover + fine)는 바뀌지 않는다(#746 계약 6): 달력과 시각 목록, 기기 칸 없음. 자세한 동작은 ../date-time-desktop/ 이 본다.
import { expect, test } from '@playwright/test';
import { DESKTOP, calendar, dateRow, matchesFinePointer, timeList, timeRow } from '../date-time-desktop/helpers';
import { KINDS, PLACES, fieldOf } from './helpers';

test.use({ ...DESKTOP });

for (const p of PLACES) {
	test(`on_a_computer_${p.id}_opens_the_calendar_and_time_list_and_has_no_device_field`, async ({ page }) => {
		const { scope } = await p.open(page);
		expect(await matchesFinePointer(page), '컴퓨터 설정').toBe(true);
		await expect(dateRow(scope)).toContainText(p.first.text);
		for (const kind of KINDS) await expect(fieldOf(page, kind)).toHaveCount(0);
		await dateRow(scope).click();
		await expect(calendar(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(calendar(page)).toHaveCount(0);
		await timeRow(scope).click();
		await expect(timeList(page)).toBeVisible();
		for (const kind of KINDS) await expect(fieldOf(page, kind)).toHaveCount(0);
	});
}
