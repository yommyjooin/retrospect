// 로그아웃 요청의 20초 시간 제한(이슈 #399 1, #338 후속).
// 명세: PM 판단(12-15, 이슈 #399 댓글) "로그아웃 요청에 20초 시간 제한(다른 요청과 같은 값, frontend.md '서버 오류·20초 시간 초과').
// 시간 초과는 5xx와 같다: 시트에 머묾 + 서버 오류 문장, 로컬 상태를 지우지 않음, 버튼 다시 누를 수 있음."
// 5xx의 끝은 logout.e2e.ts "logout request fails"(README "모호한 점" 1)와 같다: 시트 안 공용 문장 "잠시 뒤에 다시 시도해 주세요.", 더보기에 머묾,
// 토스트 없음, draft:*·서버 세션 그대로. 다시 "로그아웃"을 누르면 다시 보낸다.
// 시간은 가짜 시계(page.clock)로 민다. 실제로 20초 기다리지 않는다(nickname-change/retry-timeout.e2e.ts와 같은 방법).
import { expect, test, type Page } from '@playwright/test';
import { pauseClock } from '../nickname-change/helpers';
import type { FakeApi } from '../nickname-change/fake-api';
import {
	COPY,
	DRAFT_KEY,
	draftKeys,
	expectStillOnMore,
	logoutSheet,
	ME,
	MORE_PATH,
	nicknameRow,
	openLogoutSheet,
	openMoreScreen,
	pathname,
	seedDraft,
	sheetConfirm,
	sheetKeep,
	toast
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 서버 오류 공용 문장(logout.e2e.ts와 같다) */
const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
/** 끊김 공용 문장. 시간 초과는 5xx와 같아 이 문장이 아니다(PM 판단 12-15) */
const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';

const logoutCalls = (api: FakeApi) => api.callsTo('POST /auth/logout').length;

/** 로그아웃 요청에 답하지 않는다(네트워크가 멈춤) */
function neverAnswer(api: FakeApi): void {
	api.on('POST /auth/logout', () => new Promise(() => undefined));
}

/** 시트의 "로그아웃"을 누르고 요청이 나간 뒤 시계를 멈춘다 */
async function confirmAndPause(page: Page, api: FakeApi, calls = 1): Promise<void> {
	await sheetConfirm(page).click();
	await expect.poll(() => logoutCalls(api)).toBe(calls);
	await pauseClock(page);
}

/** 아직 기다리는 중: 시트·더보기 그대로, 실패 문장·토스트 없음, 첫 주소로 가지 않음 */
async function expectStillWaiting(page: Page): Promise<void> {
	await expect(logoutSheet(page)).toBeVisible();
	await expect(page.getByText(SERVER_LINE, { exact: true })).toHaveCount(0);
	await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toHaveCount(0);
	await expect(toast(page, COPY.toastDone)).toHaveCount(0);
	expect(pathname(page)).toBe(MORE_PATH);
}

test.describe('logout timeout', () => {
	test('logout_with_no_answer_is_still_waiting_just_before_20_seconds', async ({ page }) => {
		test.setTimeout(60_000);
		const api = await openMoreScreen(page);
		neverAnswer(api);
		await openLogoutSheet(page);
		await confirmAndPause(page, api);
		await page.clock.runFor(19_000);
		await expectStillWaiting(page);
		expect(api.loggedIn).toBe(true);
	});

	test('logout_with_no_answer_in_20_seconds_stays_on_the_sheet_with_the_server_line', async ({ page }) => {
		test.setTimeout(60_000);
		const api = await openMoreScreen(page);
		neverAnswer(api);
		await openLogoutSheet(page);
		await confirmAndPause(page, api);
		await page.clock.runFor(21_000);
		await page.clock.resume();
		await expect(logoutSheet(page).getByText(SERVER_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
		await expect(logoutSheet(page)).toBeVisible();
		// 시간 초과는 5xx와 같다: 끊김 문장이 아니다
		await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toHaveCount(0);
		expect(pathname(page)).toBe(MORE_PATH);
		await expect(toast(page, COPY.toastDone)).toHaveCount(0);
		// 시트 버튼은 다시 누를 수 있다
		await expect(sheetConfirm(page)).toBeEnabled();
		await expect(sheetKeep(page)).toBeEnabled();
		// 저절로 다시 보내지 않는다
		await page.waitForTimeout(1_000);
		expect(logoutCalls(api)).toBe(1);
	});

	test('logout_timeout_keeps_local_state_and_the_session', async ({ page }) => {
		test.setTimeout(60_000);
		const api = await openMoreScreen(page);
		await seedDraft(page, api);
		neverAnswer(api);
		await openLogoutSheet(page);
		await confirmAndPause(page, api);
		await page.clock.runFor(21_000);
		await page.clock.resume();
		await expect(logoutSheet(page).getByText(SERVER_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
		await page.waitForTimeout(500);
		// 로컬 상태를 지우지 않는다
		expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
		expect(api.loggedIn).toBe(true);
		await expect(toast(page, COPY.toastDone)).toHaveCount(0);
		// 다시 불러와도 로그인한 채 더보기다
		api.off('POST /auth/logout');
		await page.reload();
		await expectStillOnMore(page);
		await expect(nicknameRow(page)).toContainText(ME);
		expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
	});

	test('logout_timeout_then_confirm_again_sends_again_and_ends_on_the_first_address', async ({ page }) => {
		test.setTimeout(60_000);
		const api = await openMoreScreen(page);
		await seedDraft(page, api);
		neverAnswer(api);
		await openLogoutSheet(page);
		await confirmAndPause(page, api);
		await page.clock.runFor(21_000);
		await page.clock.resume();
		await expect(logoutSheet(page).getByText(SERVER_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
		// 이번에는 서버가 답한다(기본 204)
		api.off('POST /auth/logout');
		await sheetConfirm(page).click();
		await expect.poll(() => logoutCalls(api)).toBe(2);
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(toast(page, COPY.toastDone)).toBeVisible();
		await expect(toast(page, COPY.toastDone)).toHaveCount(1);
		expect(api.loggedIn).toBe(false);
		await expect.poll(() => draftKeys(page)).toEqual([]);
	});

	test('logout_timeout_twice_still_stays_on_the_sheet_and_each_press_sends_once', async ({ page }) => {
		// 두 번째 요청도 답이 없으면 다시 20초 뒤 같은 끝이다(시간 제한은 요청마다)
		test.setTimeout(60_000);
		const api = await openMoreScreen(page);
		neverAnswer(api);
		await openLogoutSheet(page);
		await confirmAndPause(page, api);
		await page.clock.runFor(21_000);
		await page.clock.resume();
		await expect(logoutSheet(page).getByText(SERVER_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
		await confirmAndPause(page, api, 2);
		await page.clock.runFor(19_000);
		// 두 번째 요청이 20초가 되기 전에는 첫 실패 문장이 남아 있든 없든 첫 주소로 가지 않고 시트에 머문다
		await expect(logoutSheet(page)).toBeVisible();
		expect(pathname(page)).toBe(MORE_PATH);
		await page.clock.runFor(2_000);
		await page.clock.resume();
		await expect(logoutSheet(page).getByText(SERVER_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
		expect(pathname(page)).toBe(MORE_PATH);
		await expect(toast(page, COPY.toastDone)).toHaveCount(0);
		expect(logoutCalls(api)).toBe(2);
		expect(api.loggedIn).toBe(true);
	});
});
