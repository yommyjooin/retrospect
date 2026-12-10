// Web Vitals(web_vital 항목): 종류·이름·값 모양만 본다. 값은 기기마다 달라 숫자를 정확히 비교하지 않는다.
// 명세: web-client-auth.md 6절(웹 속도는 우리 API로, 경로 틀, 화면을 떠날 때 묶어 보냄), contracts/client-reports.md "요청 본문"(web_vital).
import { expect, test } from '@playwright/test';
import { CODE_MARKERS, VITAL_NAMES, expectContractShape, expectNoMarkers, installApi } from './fake-api';
import { hide, openFirst, openYard, settle, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('web vitals (#193)', () => {
	test('web_vitals_are_reported_on_hide_with_known_names_and_numeric_values', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		// INP를 잴 거리를 준다
		await tree(page).click();
		await hide(page);
		await settle(page, () => api.itemsOf('web_vital').length > 0, 'Web Vitals 보고');
		const vitals = api.itemsOf('web_vital');
		for (const v of vitals) {
			expect(VITAL_NAMES as readonly unknown[], JSON.stringify(v)).toContain(v['name']);
			expect(typeof v['value'], JSON.stringify(v)).toBe('number');
			expect(v['route'], '마당의 Web Vitals는 마당 경로 틀').toBe('/i/[code]');
		}
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('page_load_vitals_include_a_paint_or_server_timing_metric', async ({ page }) => {
		// 처음 불러온 문서는 FCP·TTFB·LCP 중 하나 이상을 잰다
		const api = await installApi(page);
		await openFirst(page);
		await hide(page);
		await settle(page, () => api.itemsOf('web_vital').length > 0, 'Web Vitals 보고');
		const names = new Set(api.itemsOf('web_vital').map((v) => v['name']));
		expect(
			['FCP', 'TTFB', 'LCP'].some((n) => names.has(n)),
			[...names].join(',')
		).toBe(true);
		for (const v of api.itemsOf('web_vital')) expect(v['route']).toBe('/');
	});
});
