// 보고 요청 자체의 규칙: 받는 곳, 본문 모양, credentials·keepalive, sendBeacon 없음, 쿠키·세션 헤더 없음, 사전 요청 없음, 제3자 출처 없음.
// 명세: contracts/client-reports.md "POST /client-reports"·"요청 본문"·"상한", web-client-auth.md 4절·5-2 4·6절·7-1 6,
// web-client-rules.md 1-2 "측정 요청", web-client.md 1-3.
import { expect, test } from '@playwright/test';
import {
	API_ORIGIN,
	CODE_MARKERS,
	beaconCalls,
	expectContractShape,
	expectNoMarkers,
	installApi,
	reportFetches
} from './fake-api';
import { YARD_PATH, hide, openYard, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('client reports transport (#193)', () => {
	test('reports_are_posted_to_api_client_reports_in_the_contract_shape', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await hide(page);
		await expect
			.poll(() => api.reports.length, {
				message: '화면을 떠나면 보고가 나간다'
			})
			.toBeGreaterThan(0);
		for (const r of api.reports) expectContractShape(r);
		expectNoMarkers(api, CODE_MARKERS);
	});

	test('report_fetches_use_credentials_omit_and_keepalive', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		const fetches = await reportFetches(page);
		expect(fetches.length, 'fetch로 보낸다').toBeGreaterThan(0);
		for (const f of fetches) {
			expect(f.method, JSON.stringify(f)).toBe('POST');
			expect(f.credentials, `credentials는 omit: ${JSON.stringify(f)}`).toBe('omit');
			expect(f.keepalive, `keepalive: ${JSON.stringify(f)}`).toBe(true);
		}
	});

	test('reports_never_use_navigator_send_beacon', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		expect(await beaconCalls(page), 'sendBeacon은 credentials가 include로 고정이라 쓰지 않는다').toEqual([]);
		// fetch로 나간 수와 받은 수가 같다(다른 길로 나간 보고가 없다)
		expect((await reportFetches(page)).length).toBe(api.reports.length);
	});

	test('report_requests_carry_no_cookie_even_when_an_api_session_cookie_exists', async ({ page }) => {
		// 세션 쿠키가 API 출처에 있는 로그인 상태. credentials: 'include'였다면 쿠키가 실린다(아래 대조군으로 확인).
		await page.context().addCookies([
			{
				name: '__Host-session',
				value: 'SESSIONMARKERzq',
				url: `${API_ORIGIN}/`,
				secure: true,
				sameSite: 'None',
				httpOnly: true
			}
		]);
		const api = await installApi(page, { loggedIn: true });
		await openYard(page);
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		// 대조군: 세션 API 요청(credentials: 'include')에는 이 브라우저가 쿠키를 싣는다. 싣지 않는 환경이면 이 테스트는 뜻이 없다.
		expect(
			api.calls.some((c) => (c.headers['cookie'] ?? '').includes('SESSIONMARKERzq')),
			'대조군: 세션 API 요청에 쿠키가 실린다'
		).toBe(true);
		for (const r of api.reports) {
			expect(r.headers['cookie'], '보고 요청에 쿠키가 없다').toBeUndefined();
			expect(r.raw).not.toContain('SESSIONMARKERzq');
		}
	});

	test('report_requests_are_text_plain_without_preflight_or_session_headers', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await openYard(page);
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		expect(api.reportPreflights, '사전 요청(OPTIONS) 없음').toBe(0);
		for (const r of api.reports) {
			expect(r.headers['content-type'] ?? '', 'Content-Type은 text/plain').toMatch(/^text\/plain/i);
			expect(r.headers['x-client'], '세션 API 헤더 X-Client 없음').toBeUndefined();
			expect(r.headers['authorization'], 'Authorization 없음').toBeUndefined();
		}
	});

	test('reports_are_sent_before_login', async ({ page }) => {
		const api = await installApi(page, { loggedIn: false });
		await openYard(page);
		await hide(page);
		await expect
			.poll(() => api.reports.length, {
				message: '로그인 전에도 보낸다(7-1 6)'
			})
			.toBeGreaterThan(0);
		for (const r of api.reports) {
			expectContractShape(r);
			if (r.body && 'signed_in' in r.body) expect(r.body['signed_in'], '로그인 전').toBe(false);
		}
	});

	test('reports_are_sent_after_login_with_signed_in_true_when_present', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await openYard(page);
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		for (const r of api.reports) {
			expectContractShape(r);
			if (r.body && 'signed_in' in r.body) expect(r.body['signed_in'], '로그인 뒤').toBe(true);
		}
	});

	test('reports_never_carry_the_real_code_query_or_hash', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/i/7k3m-q9td?utm_source=zebraquery&x=1#zebrahash');
		await expect(tree(page)).toBeVisible();
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		expectNoMarkers(api, [...CODE_MARKERS, 'utm_source', 'zebraquery', 'zebrahash']);
		for (const r of api.reports) expectContractShape(r);
	});

	test('the_page_sends_no_request_to_a_third_party_origin', async ({ page, baseURL }) => {
		const origins = new Set<string>();
		page.context().on('request', (r) => {
			const u = r.url();
			if (u.startsWith('data:') || u.startsWith('blob:')) return;
			origins.add(new URL(u).origin);
		});
		const api = await installApi(page);
		await openYard(page, YARD_PATH);
		await tree(page).click();
		await hide(page);
		await expect.poll(() => api.reports.length).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		const own = new URL(baseURL ?? 'http://localhost').origin;
		expect(
			[...origins].filter((o) => o !== own && o !== API_ORIGIN),
			'우리 출처와 API 밖으로 요청 없음'
		).toEqual([]);
		// 문서에 외부 스크립트가 없다(6절: 제3자 측정 스크립트 없음)
		const scripts = await page.evaluate(() =>
			Array.from(document.scripts)
				.map((s) => s.src)
				.filter((s) => s !== '')
		);
		for (const s of scripts) expect(new URL(s).origin, s).toBe(own);
	});
});
