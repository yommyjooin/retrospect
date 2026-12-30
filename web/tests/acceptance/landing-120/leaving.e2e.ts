// 카카오로 떠나는 중에 생기는 일과 돌아옴(수용 기준 11–14)과 "떠나는 중에 생기는 다른 일" 표, 분기표의 돌아옴 줄.
// 명세: docs/design/flows/landing-120.md "분기표: 누름과 돌아옴", "기다림 표".
import { expect, test, type Page } from '@playwright/test';
import { BOTH_ON, METHODS, expectParts, ok } from '../auth-methods/helpers';
import { clickAppLink } from '../analytics/helpers';
import { KAKAO_STATE, installApi, type FakeApi, type Gate } from '../flow-01c/fake-api';
import {
	YARD_PATH,
	anyStatusText,
	codeField,
	codeLink,
	dialog,
	expectSeasonTab,
	pathOf,
	phoneLogin,
	phoneLoginFromLanding,
	tree
} from '../flow-01c/helpers';
import {
	CUT,
	FIRST_CAPTION,
	LAST_CAPTION,
	ME,
	PLACES,
	START,
	STARTED,
	UNAUTHORIZED,
	UNAVAILABLE,
	drain,
	expectCaption,
	expectFailedWith,
	expectFirstScreen,
	expectOnlyKakao,
	freezeClock,
	picture,
	pressAnyway,
	releaseAndDrain,
	startCalls,
	watchKakaoExit,
	type Place
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LANDING = PLACES[0] as Place;
const KAKAO_ONLY = { phone: false, kakao: true };
const kakao = (page: Page) => LANDING.parts(page).kakao;

/** 둘 다 켜진 첫 화면에서 카카오를 눌러 start를 붙잡는다 */
async function leaving(page: Page): Promise<{ api: FakeApi; start: Gate; exits: () => number }> {
	const api = await installApi(page);
	api.on(METHODS, () => ok(BOTH_ON));
	const start = api.hold(START);
	const exits = await watchKakaoExit(page);
	await page.goto('/');
	await expectParts(LANDING.parts(page), BOTH_ON, '누르기 전');
	await kakao(page).click();
	await expect.poll(() => start.held).toBe(1);
	return { api, start, exits };
}

test.describe('while leaving for kakao', () => {
	test('code_link_does_nothing_while_leaving_and_works_after_a_failure', async ({ page }) => {
		const { start, exits } = await leaving(page);
		await pressAnyway(codeLink(page));
		await drain(page);
		await expect(codeField(page)).toHaveCount(0);
		await expect(LANDING.parts(page).kakao).toHaveCount(1);
		await releaseAndDrain(page, '/auth/kakao/start', () => start.release(UNAVAILABLE));
		await expect(codeField(page), '앞의 누름이 나중에 열리지 않는다').toHaveCount(0);
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		expect(exits()).toBe(0);
	});

	test('phone_button_does_nothing_while_leaving', async ({ page }) => {
		const { start, exits } = await leaving(page);
		await pressAnyway(phoneLogin(page));
		await drain(page);
		await expect(dialog(page)).toHaveCount(0);
		start.release(STARTED);
		await expect.poll(exits).toBe(1);
		await expect(dialog(page)).toHaveCount(0);
	});

	test('picture_press_only_replays_the_scene_while_leaving', async ({ page }) => {
		await freezeClock(page);
		const { api, start, exits } = await leaving(page);
		await page.clock.runFor(12_000);
		await expectCaption(page, LAST_CAPTION, '12초');
		await picture(page).click();
		await expectCaption(page, FIRST_CAPTION, '그림을 누름');
		expect(startCalls(api)).toBe(1);
		start.release(STARTED);
		await expect.poll(exits).toBe(1);
	});

	test('login_in_another_tab_wins_and_the_late_start_answer_does_not_leave', async ({ context }) => {
		const api = await installApi(context, { isNewUser: false });
		const a = await context.newPage();
		const exits = await watchKakaoExit(a);
		const start = api.hold(START);
		await a.goto('/');
		await expectFirstScreen(a);
		await kakao(a).click();
		await expect.poll(() => start.held).toBe(1);
		const b = await context.newPage();
		await b.goto('/');
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await a.bringToFront();
		await expectSeasonTab(a);
		await expect(anyStatusText(a), '토스트 없음').toHaveCount(0);
		start.release(STARTED);
		await drain(a);
		expect(exits()).toBe(0);
		await expectSeasonTab(a);
	});

	test('moving_to_another_screen_makes_the_late_start_answer_do_nothing', async ({ page }) => {
		const { start, exits } = await leaving(page);
		await clickAppLink(page, YARD_PATH);
		await expect(tree(page)).toBeVisible();
		start.release(STARTED);
		await drain(page);
		expect(exits()).toBe(0);
		expect(pathOf(page)).toBe(YARD_PATH);
	});

	test('hiding_and_showing_the_page_keeps_the_running_start', async ({ page }) => {
		const { api, start, exits } = await leaving(page);
		await setHidden(page, true);
		await setHidden(page, false);
		await drain(page);
		expect(startCalls(api)).toBe(1);
		start.release(STARTED);
		await expect.poll(exits).toBe(1);
	});
});

async function setHidden(page: Page, hidden: boolean): Promise<void> {
	await page.evaluate((h) => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	}, hidden);
}

test.describe('coming back from kakao', () => {
	const BACKS = [
		{ id: 'cancel', query: `error=access_denied&state=${KAKAO_STATE}`, failed: 0 },
		{ id: 'failure', query: `error=server_error&state=${KAKAO_STATE}`, failed: 1 }
	] as const;
	for (const b of BACKS) {
		test(`kakao_${b.id}_shows_kakao_at_once_while_methods_are_pending`, async ({ page }) => {
			const api = await installApi(page);
			const methods = api.hold(METHODS);
			await page.goto(`/auth/kakao?${b.query}`);
			await expect.poll(() => pathOf(page)).toBe('/');
			await expectOnlyKakao(page, LANDING, b.id);
			await expect(LANDING.failed(page)).toHaveCount(b.failed);
			await expect(dialog(page)).toHaveCount(0);
			await releaseAndDrain(page, '/auth/methods', () => methods.release(ok(KAKAO_ONLY)));
			await expectOnlyKakao(page, LANDING, '결과 뒤');
			await expect(LANDING.failed(page)).toHaveCount(b.failed);
		});
	}

	for (const { id, m } of [
		{ id: 'phone_only', m: { phone: true, kakao: false } },
		{ id: 'both_off', m: { phone: false, kakao: false } }
	]) {
		test(`kakao_failure_line_follows_a_later_${id}_result`, async ({ page }) => {
			const api = await installApi(page);
			const methods = api.hold(METHODS);
			await page.goto(`/auth/kakao?${BACKS[1].query}`);
			await expect(LANDING.failed(page)).toHaveCount(1);
			await releaseAndDrain(page, '/auth/methods', () => methods.release(ok(m)));
			await expectFailedWith(page, LANDING, m, id);
		});
	}

	// Playwright의 Chromium은 앞 화면 되살리기(bfcache)를 끈다. 떠난 문서를 남겨 두고(204) 브라우저가 내는 사건만 준다
	test('a_restored_first_screen_can_press_kakao_again_without_a_failure_line', async ({ page }) => {
		const { api, start, exits } = await leaving(page);
		start.release(STARTED);
		await expect.poll(exits).toBe(1);
		await page.evaluate(() => {
			window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
			window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		});
		await expect(kakao(page)).toBeEnabled();
		await expect(LANDING.failed(page)).toHaveCount(0);
		await kakao(page).click();
		await expect.poll(() => startCalls(api)).toBe(2);
		await expect.poll(exits).toBe(2);
	});
});

test.describe('kakao after a failed session check', () => {
	async function pressAfterFailedCheck(page: Page) {
		const api = await installApi(page, { loggedIn: true });
		api.on(ME, () => UNAVAILABLE);
		const exits = await watchKakaoExit(page);
		await page.goto('/');
		await expect.poll(() => api.callsTo(ME).length).toBe(1);
		await expectFirstScreen(page);
		await drain(page);
		const recheck = api.hold(ME);
		const start = api.hold(START);
		await kakao(page).click();
		await expect.poll(() => recheck.held, '세션을 다시 확인한다').toBe(1);
		await pressAnyway(codeLink(page));
		await drain(page);
		await expect(codeField(page), '떠나는 중 모양').toHaveCount(0);
		expect(startCalls(api)).toBe(0);
		return { api, recheck, start, exits };
	}

	test('logged_in_recheck_goes_to_the_season_tab_without_start', async ({ page }) => {
		const { api, recheck } = await pressAfterFailedCheck(page);
		recheck.release();
		await expectSeasonTab(page);
		expect(startCalls(api)).toBe(0);
	});

	for (const { id, reply } of [
		{ id: 'unauthorized', reply: UNAUTHORIZED },
		{ id: 'failed_again', reply: CUT }
	]) {
		test(`${id}_recheck_goes_on_to_kakao`, async ({ page }) => {
			const { recheck, start, exits } = await pressAfterFailedCheck(page);
			recheck.release(reply);
			await expect.poll(() => start.held).toBe(1);
			start.release(STARTED);
			await expect.poll(exits).toBe(1);
		});
	}
});
