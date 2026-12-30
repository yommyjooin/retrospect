// 표시가 없어 첫 화면이 먼저 보인 뒤 세션 확인이 끝날 때(수용 기준 33–36, 38)와 "세션 확인(C)이 도는 채 첫 화면이 보일 때" 표.
// 명세: docs/design/flows/landing-120.md "첫 화면이 먼저 보인 뒤 세션 확인이 끝났을 때".
import { expect, test, type Page } from '@playwright/test';
import { expectBeaconRan, installBeacon } from '../analytics/helpers';
import { BOTH_ON, METHODS, expectParts, ok } from '../auth-methods/helpers';
import { CODE_NORMAL, installApi, type FakeApi, type FakeApiOptions, type Gate } from '../flow-01c/fake-api';
import {
	LOGGED_IN_TOAST,
	YARD_PATH,
	anyAlertText,
	anyStatusText,
	backButton,
	codeField,
	codeLink,
	dialog,
	enterButton,
	exactly,
	expectSeasonTab,
	kakaoLogin,
	pathOf,
	phoneField,
	phoneLogin,
	phoneLoginFromLanding,
	statusWith,
	tree
} from '../flow-01c/helpers';
import {
	CAPTIONS,
	CUT,
	ME,
	PLACES,
	START,
	STARTED,
	UNAUTHORIZED,
	UNAVAILABLE,
	drain,
	expectCaption,
	expectFirstScreen,
	freezeClock,
	picture,
	releaseAndDrain,
	startCalls,
	watchKakaoExit,
	type Place
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LANDING = PLACES[0] as Place;

/** 표시가 없는 브라우저. 확인을 붙잡은 채 둘 다 켜진 첫 화면 */
async function openWhileChecking(page: Page, o: FakeApiOptions = {}): Promise<{ api: FakeApi; me: Gate }> {
	const api = await installApi(page, o);
	api.on(METHODS, () => ok(BOTH_ON));
	const me = api.hold(ME);
	await page.goto('/');
	await expect.poll(() => me.held).toBe(1);
	await expectFirstScreen(page);
	await expectParts(LANDING.parts(page), BOTH_ON, '확인 중');
	return { api, me };
}

const ENDS = [
	{ id: 'unauthorized', reply: UNAUTHORIZED },
	{ id: 'status_503', reply: UNAVAILABLE },
	{ id: 'cut', reply: CUT }
] as const;

test.describe('a check that does not end logged in changes nothing', () => {
	for (const { id, reply } of ENDS) {
		test(`${id}_keeps_the_scene_going_and_the_focus_on_kakao`, async ({ page }) => {
			await freezeClock(page);
			const { me } = await openWhileChecking(page);
			await kakaoLogin(page).focus();
			await page.clock.runFor(3_000);
			await expectCaption(page, CAPTIONS[1], '확인이 끝나기 전');
			await releaseAndDrain(page, '/auth/me', () => me.release(reply));
			await expectCaption(page, CAPTIONS[1], '확인이 끝난 뒤');
			await expect(kakaoLogin(page)).toBeFocused();
			// 처음부터 다시 움직였으면 아직 둘째 문장이다
			await page.clock.runFor(2_500);
			await expectCaption(page, CAPTIONS[2], '이어서 움직인다');
			await expectFirstScreen(page);
		});

		test(`${id}_keeps_the_open_phone_sheet_and_its_number`, async ({ page }) => {
			const { me } = await openWhileChecking(page);
			await phoneLogin(page).click();
			await phoneField(dialog(page)).pressSequentially('0101234');
			const typed = await phoneField(dialog(page)).inputValue();
			await releaseAndDrain(page, '/auth/me', () => me.release(reply));
			await expect(dialog(page)).toBeVisible();
			await expect(phoneField(dialog(page))).toHaveValue(typed);
			await expect(phoneField(dialog(page))).toBeFocused();
		});

		test(`${id}_while_leaving_keeps_leaving_without_another_check`, async ({ page }) => {
			const { api, me } = await openWhileChecking(page);
			const exits = await watchKakaoExit(page);
			const start = api.hold(START);
			await kakaoLogin(page).click();
			await expect.poll(() => start.held, '확인을 기다리지 않는다').toBe(1);
			await releaseAndDrain(page, '/auth/me', () => me.release(reply));
			expect(api.callsTo(ME), '세션을 다시 확인하지 않는다').toHaveLength(1);
			expect(startCalls(api)).toBe(1);
			start.release(STARTED);
			await expect.poll(exits).toBe(1);
		});
	}
});

test.describe('a check that ends logged in', () => {
	test('goes_to_the_season_tab_after_only_the_picture_was_pressed', async ({ page }) => {
		const { me } = await openWhileChecking(page, { loggedIn: true });
		await picture(page).click();
		me.release();
		await expectSeasonTab(page);
		await drain(page);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	test('wins_over_a_pending_kakao_start', async ({ page }) => {
		const { api, me } = await openWhileChecking(page, { loggedIn: true });
		const exits = await watchKakaoExit(page);
		const start = api.hold(START);
		await kakaoLogin(page).click();
		await expect.poll(() => start.held, '확인을 기다리지 않는다').toBe(1);
		me.release();
		await expectSeasonTab(page);
		start.release(STARTED);
		await drain(page);
		expect(exits()).toBe(0);
		await expectSeasonTab(page);
	});

	test('does_not_stop_a_start_that_already_answered', async ({ page }) => {
		const { api } = await openWhileChecking(page, { loggedIn: true });
		const exits = await watchKakaoExit(page);
		api.on(START, () => STARTED);
		await kakaoLogin(page).click();
		await expect.poll(exits).toBe(1);
	});

	test('after_a_failed_start_leaves_no_line_and_no_toast', async ({ page }) => {
		const { api, me } = await openWhileChecking(page, { loggedIn: true });
		api.on(START, () => UNAVAILABLE);
		await kakaoLogin(page).click();
		await expect(LANDING.failed(page)).toHaveCount(1);
		me.release();
		await expectSeasonTab(page);
		await drain(page);
		await expect(anyAlertText(page)).toHaveCount(0);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	test('closes_the_phone_sheet_and_goes_to_the_season_tab', async ({ page }) => {
		const { me } = await openWhileChecking(page, { loggedIn: true });
		await phoneLogin(page).click();
		await phoneField(dialog(page)).pressSequentially('0101234');
		me.release();
		await expectSeasonTab(page);
		await expect(dialog(page)).toHaveCount(0);
		await drain(page);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	test('keeps_the_code_screen_and_its_code_and_back_goes_to_the_season_tab', async ({ page }) => {
		const { me } = await openWhileChecking(page, { loggedIn: true });
		await codeLink(page).click();
		await codeField(page).pressSequentially('7K3M');
		await releaseAndDrain(page, '/me/profile', () => me.release());
		await expect(codeField(page)).toBeVisible();
		await expect(codeField(page)).toHaveValue('7K3M');
		expect(pathOf(page)).toBe('/');
		await expect(anyStatusText(page)).toHaveCount(0);
		await backButton(page).click();
		await expectSeasonTab(page);
	});

	test('code_screen_then_enters_the_yard_as_the_logged_in_person', async ({ page }) => {
		const { api, me } = await openWhileChecking(page, { loggedIn: true });
		await codeLink(page).click();
		await releaseAndDrain(page, '/me/profile', () => me.release());
		await codeField(page).pressSequentially(CODE_NORMAL);
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
		await expect.poll(() => api.callsTo('GET /invites/{code}/summary').length, '로그인한 사람의 요약').toBeGreaterThan(0);
	});

	for (const { id, reply } of ENDS) {
		test(`code_screen_stays_after_${id}`, async ({ page }) => {
			const { me } = await openWhileChecking(page);
			await codeLink(page).click();
			await codeField(page).pressSequentially('7K3M');
			await releaseAndDrain(page, '/auth/me', () => me.release(reply));
			await expect(codeField(page)).toHaveValue('7K3M');
			await backButton(page).click();
			await expectFirstScreen(page);
		});
	}

	test('login_in_another_tab_also_keeps_the_code_screen', async ({ context }) => {
		const api = await installApi(context, { isNewUser: false });
		const a = await context.newPage();
		await a.goto('/');
		await codeLink(a).click();
		await codeField(a).pressSequentially('7K3M');
		const b = await context.newPage();
		await b.goto('/');
		const profile = a.waitForResponse((r) => new URL(r.url()).pathname === '/me/profile' && r.status() === 200);
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await a.bringToFront();
		await (await profile).finished();
		await drain(a);
		await expect(codeField(a)).toHaveValue('7K3M');
		await backButton(a).click();
		await expectSeasonTab(a);
	});
});

// 앞 확인이 실패해 번호 버튼이 세션을 다시 확인하는 동안 코드 화면을 열었다. 늦은 끝이 코드 화면을 빼앗지 않는다
test.describe('code screen opened while the phone button checks the session again', () => {
	async function openCodeDuringRecheck(page: Page): Promise<Gate> {
		const api = await installApi(page, { loggedIn: true });
		api.on(METHODS, () => ok(BOTH_ON));
		api.on(ME, () => UNAVAILABLE);
		await page.goto('/');
		await expect.poll(() => api.callsTo(ME).length).toBe(1);
		await expectFirstScreen(page);
		await expectParts(LANDING.parts(page), BOTH_ON, '확인 실패 뒤');
		await drain(page);
		const recheck = api.hold(ME);
		await phoneLogin(page).click();
		await expect.poll(() => recheck.held, '세션을 다시 확인한다').toBe(1);
		await codeLink(page).click();
		await codeField(page).pressSequentially('7K3M');
		return recheck;
	}

	async function expectCodeKept(page: Page): Promise<void> {
		await expect(codeField(page)).toBeVisible();
		await expect(codeField(page)).toHaveValue('7K3M');
		await expect(dialog(page)).toHaveCount(0);
		expect(pathOf(page)).toBe('/');
	}

	test('a_late_logged_in_recheck_keeps_the_code_and_back_goes_to_the_season_tab', async ({ page }) => {
		const recheck = await openCodeDuringRecheck(page);
		await releaseAndDrain(page, '/me/profile', () => recheck.release());
		await expectCodeKept(page);
		await expect(anyStatusText(page)).toHaveCount(0);
		await backButton(page).click();
		await expectSeasonTab(page);
	});

	for (const { id, reply } of ENDS) {
		test(`a_late_${id}_recheck_keeps_the_code_without_a_sheet`, async ({ page }) => {
			const recheck = await openCodeDuringRecheck(page);
			await releaseAndDrain(page, '/auth/me', () => recheck.release(reply));
			await expectCodeKept(page);
			await backButton(page).click();
			await expectFirstScreen(page);
		});
	}
});

test('a_late_401_after_phone_login_in_the_sheet_is_dropped_with_one_toast', async ({ page }) => {
	const { api, me } = await openWhileChecking(page, { isNewUser: false });
	await phoneLoginFromLanding(page, api);
	await expectSeasonTab(page);
	await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toHaveCount(1);
	await releaseAndDrain(page, '/auth/me', () => me.release(UNAUTHORIZED));
	await expectSeasonTab(page);
	await expect(kakaoLogin(page)).toHaveCount(0);
});

test('the_methods_result_does_not_wait_for_the_check', async ({ page }) => {
	const api = await installApi(page);
	const me = api.hold(ME);
	const methods = api.hold(METHODS);
	await page.goto('/');
	await expectFirstScreen(page);
	await expect.poll(() => methods.held).toBe(1);
	await releaseAndDrain(page, '/auth/methods', () => methods.release(ok({ phone: true, kakao: false })));
	await expectParts(LANDING.parts(page), { phone: true, kakao: false }, '확인 중');
	expect(me.held).toBe(1);
});

test('the_visit_beacon_waits_for_the_401_even_when_the_first_screen_is_already_shown', async ({ page }) => {
	const beacon = await installBeacon(page);
	const { me } = await openWhileChecking(page);
	await drain(page);
	expect(beacon.requests, '확인 중').toEqual([]);
	me.release(UNAUTHORIZED);
	await expectBeaconRan(page);
	expect(beacon.requests).toHaveLength(1);
});
