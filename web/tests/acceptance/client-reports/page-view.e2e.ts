// 화면 보기(page_view): 경로 틀만, 화면마다 한 번, 쿼리·해시·실제 코드 없음.
// 명세: web-client-auth.md 2-6 5·6절 보호 규칙 1과 추천("afterNavigate에서 경로 틀, 한 화면에 한 번"),
// contracts/client-reports.md "경로 틀"(SvelteKit 라우트 id, 적어도 "/"와 "/i/[code]"), web-client.md 1-2(경로 목록).
import { expect, test } from '@playwright/test';
import { CODE, CODE_MARKERS, expectContractShape, expectNoMarkers, installApi, type Item } from './fake-api';
import { codeEntryLink, codeField, enterButton, hide, openFirst, openYard, phoneLogin, settle, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const routes = (items: Item[]) => items.map((i) => i['route']);

test.describe('page views (#193)', () => {
	test('yard_page_view_route_is_the_route_template_not_the_real_code', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length > 0, '마당의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/i/[code]']);
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('first_address_page_view_route_is_root', async ({ page }) => {
		const api = await installApi(page);
		await openFirst(page);
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length > 0, '첫 주소의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/']);
	});

	test('opening_the_question_sheet_is_not_a_new_screen_view', async ({ page }) => {
		// 시트는 경로가 아니다(shallow 기록, web-client.md 1-2). 화면 보기는 한 화면에 한 번.
		const api = await installApi(page);
		await openYard(page);
		await tree(page).click();
		await expect(page.getByRole('dialog', { name: '질문에 답하기' })).toBeVisible();
		await page.goBack();
		await expect(page.getByRole('dialog', { name: '질문에 답하기' })).toHaveCount(0);
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length > 0, '마당의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/i/[code]']);
	});

	test('lowercase_code_link_is_reported_once_as_the_template', async ({ page }) => {
		// 주소를 XXXX-XXXX로 고치는 replaceState가 화면 보기를 하나 더 만들지 않는다
		const api = await installApi(page);
		await page.goto('/i/7k3m-q9td');
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length > 0, '마당의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/i/[code]']);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('in_app_navigation_sends_one_page_view_per_screen_in_order', async ({ page }) => {
		const api = await installApi(page);
		await openFirst(page);
		// 코드 칸은 "코드로 들어가기" 뒤 같은 `/`(shallow, 새 화면 보기가 아니다. flows 1-C "클라이언트 보고", #211)
		await codeEntryLink(page).click();
		await codeField(page).fill(CODE);
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length >= 2, '두 화면의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/', '/i/[code]']);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('query_and_hash_are_not_part_of_the_reported_route', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/?ref=zebraref#zebrahash');
		await expect(phoneLogin(page)).toBeVisible();
		await hide(page);
		await settle(page, () => api.itemsOf('page_view').length > 0, '첫 주소의 화면 보기');
		expect(routes(api.itemsOf('page_view'))).toEqual(['/']);
		expectNoMarkers(api, ['zebraref', 'zebrahash', 'ref=']);
	});

	test('unknown_path_is_never_reported_as_its_real_path', async ({ page }) => {
		// 모르는 경로는 "링크를 열 수 없음" 화면이다. 무엇을 보내든 실제 주소 조각은 보내지 않는다.
		const api = await installApi(page);
		await page.goto(`/zebrapath/${CODE}/zebratail`);
		await expect(
			page.getByRole('button', { name: '코드로 들어가기' }).or(page.getByRole('link', { name: '코드로 들어가기' }))
		).toBeVisible();
		await hide(page);
		await page.waitForTimeout(3_000);
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, [...CODE_MARKERS, 'zebrapath', 'zebratail']);
	});
});
