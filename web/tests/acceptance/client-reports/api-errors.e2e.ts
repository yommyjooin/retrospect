// API 5xx·네트워크 끊김 보고(error 항목, source "api"): 경로 모양과 상태만. 4xx·401은 오류가 아니다.
// 명세: web-client-auth.md 7-1 1("lib/api가 받은 5xx·네트워크 실패(경로 모양과 상태만)")·7절 조건 1(요청 본문·쿼리를 모으지 않음),
// contracts/client-reports.md "요청 본문"(api_route = 서버 경로 틀, status 0 = 네트워크 실패, request_id `^[0-9a-f]{32}$`),
// events-and-logs.md "요청 id"(응답 X-Request-Id, CORS 노출).
import { expect, test } from '@playwright/test';
import { CODE_MARKERS, expectContractShape, expectNoMarkers, installApi, type Item } from './fake-api';
import { YARD_PATH, hide, settle, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 응답 본문에만 있는 표식. 보고에 나오면 안 된다 */
const RESPONSE_MARKER = 'zebraresponsebody';

const apiErrors = (items: Item[]) => items.filter((i) => i['source'] === 'api');

test.describe('api failure reports (#193)', () => {
	test('a_5xx_response_is_reported_as_api_error_with_the_server_route_template_and_status', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({
			status: 503,
			body: { error: 'unavailable', detail: RESPONSE_MARKER }
		}));
		await page.goto(YARD_PATH);
		// 실패 화면이 뜰 때까지(트리 없음) 조금 기다린다
		await expect.poll(() => api.calls.filter((c) => c.path.startsWith('/invites/')).length).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		await expect(tree(page)).toHaveCount(0);
		await hide(page);
		await settle(page, () => apiErrors(api.itemsOf('error')).length > 0, 'API 5xx 보고');
		const items = apiErrors(api.itemsOf('error'));
		for (const it of items) {
			expect(it['api_route'], JSON.stringify(it)).toBe('/invites/{code}');
			expect(it['status'], JSON.stringify(it)).toBe(503);
			expect(it['route'], JSON.stringify(it)).toBe('/i/[code]');
			// request_id는 넣어도 되고 빼도 된다. 넣으면 그 실패 응답의 X-Request-Id다
			if ('request_id' in it) expect(api.requestIds.get('GET /invites/{code}') ?? []).toContain(it['request_id']);
		}
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, [...CODE_MARKERS, RESPONSE_MARKER, 'unavailable']);
	});

	test('a_network_failure_is_reported_as_api_error_with_status_zero', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({ status: 0, abort: true }));
		await page.goto(YARD_PATH);
		await expect.poll(() => api.calls.filter((c) => c.path.startsWith('/invites/')).length).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		await hide(page);
		await settle(page, () => apiErrors(api.itemsOf('error')).length > 0, 'API 끊김 보고');
		for (const it of apiErrors(api.itemsOf('error'))) {
			expect(it['api_route'], JSON.stringify(it)).toBe('/invites/{code}');
			expect(it['status'], JSON.stringify(it)).toBe(0);
			expect('request_id' in it, '응답이 없으면 request_id도 없다').toBe(false);
		}
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('4xx_and_401_responses_are_not_reported_as_errors', async ({ page }) => {
		// 없는 코드(404)와 로그인 전 GET /auth/me(401)는 정상 흐름이다(7-1 1: 5xx와 네트워크 실패만)
		const api = await installApi(page, { loggedIn: false });
		await page.goto('/i/ZZZZ-ZZZZ');
		await expect(
			page.getByRole('button', { name: '코드로 들어가기' }).or(page.getByRole('link', { name: '코드로 들어가기' }))
		).toBeVisible();
		await hide(page);
		// 보고가 나간 뒤(화면 보기)에 본다
		await settle(page, () => api.itemsOf('page_view').length > 0, '화면 보기');
		expect(apiErrors(api.itemsOf('error')), JSON.stringify(api.itemsOf('error'))).toEqual([]);
		expectNoMarkers(api, ['ZZZZ']);
	});

	test('a_5xx_on_a_logged_in_request_reports_only_the_route_template_and_status', async ({ page }) => {
		// 쿼리(question_id 등)가 붙는 요청도 api_route는 경로 틀뿐이다
		const api = await installApi(page, { loggedIn: true });
		api.on('GET /invites/{code}/summary', () => ({
			status: 500,
			body: { error: 'internal', detail: RESPONSE_MARKER }
		}));
		api.on('GET /invites/{code}/answers', () => ({
			status: 502,
			body: { error: 'bad_gateway', detail: RESPONSE_MARKER }
		}));
		await page.goto(YARD_PATH);
		await expect
			.poll(() => api.calls.filter((c) => /\/(summary|answers)$/.test(c.path)).length, {
				message: '로그인 뒤 요약·답 요청'
			})
			.toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		await hide(page);
		await settle(page, () => apiErrors(api.itemsOf('error')).length > 0, 'API 5xx 보고');
		for (const it of apiErrors(api.itemsOf('error'))) {
			expect(['/invites/{code}/summary', '/invites/{code}/answers'], JSON.stringify(it)).toContain(it['api_route']);
			expect([500, 502], JSON.stringify(it)).toContain(it['status']);
		}
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, [...CODE_MARKERS, RESPONSE_MARKER, 'question_id']);
	});
});
