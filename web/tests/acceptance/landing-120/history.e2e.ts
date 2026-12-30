// 웹 첫 주소의 로그인 시트와 브라우저 기록(#906 QA). 시트를 뒤로·앞으로 오가도, 새로고침해도 기록에 `/`가 남지 않는다.
// 명세: docs/design/flows/01-entry.md 1-C 화면 순서 5("`/`는 기록에 남지 않는다"), 분기표 "로그인 끝난 뒤 브라우저 뒤로",
// "다른 탭에서 로그인", 04-login.md 분기표 "번호·닉네임 단계에서 새로고침", landing-120.md 수용 기준 32·35.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { installApi, type FakeApi, type Gate } from '../flow-01c/fake-api';
import {
	BROKEN_LINK,
	PHONE_DIGITS,
	codeLink,
	dialog,
	expectSeasonTab,
	otpField,
	pathOf,
	phoneField,
	phoneLogin,
	phoneLoginFromLanding,
	requestCode,
	sheetClose
} from '../flow-01c/helpers';
import { CUT, ME, drain, expectFirstScreen } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 앞 페이지(링크 오류 화면) → `/`. 앞 페이지의 확인은 끊어 로그인 표시가 생기지 않게 한다 */
async function arrive(page: Page, api: FakeApi): Promise<void> {
	api.on(ME, () => CUT);
	await page.goto(BROKEN_LINK);
	await expect(codeLink(page)).toBeVisible();
	api.off(ME);
}

async function openSheet(page: Page): Promise<void> {
	await phoneLogin(page).click();
	await expect(phoneField(dialog(page))).toBeVisible();
}

/** 시트가 열린 채 뒤로(닫힘)·앞으로(다시 열림)를 n번 */
async function backAndForward(page: Page, n: number): Promise<void> {
	for (let i = 0; i < n; i += 1) {
		await page.goBack();
		await expect(dialog(page), `${i + 1}번째 뒤로`).toHaveCount(0);
		await expect(codeLink(page)).toBeVisible();
		await page.goForward();
		await expect(phoneField(dialog(page)), `${i + 1}번째 앞으로`).toBeVisible();
	}
}

/** 열린 시트에서 번호로 로그인을 끝낸다 */
async function finishLogin(page: Page, api: FakeApi): Promise<void> {
	await phoneField(dialog(page)).pressSequentially(PHONE_DIGITS);
	await requestCode(dialog(page)).click();
	await otpField(page).pressSequentially(api.otp);
	await expectSeasonTab(page);
}

/** 뒤로 한 번이면 `/` 앞 페이지다. 그 뒤 저절로 다른 곳으로 가지 않는다 */
async function expectBackIsPreviousPage(page: Page): Promise<void> {
	await drain(page);
	await page.goBack();
	await expect.poll(() => pathOf(page), '뒤로 한 번').toBe(BROKEN_LINK);
	await expect(codeLink(page)).toBeVisible();
	await expect(dialog(page)).toHaveCount(0);
	await drain(page);
	expect(pathOf(page)).toBe(BROKEN_LINK);
}

const TIMES = [0, 1, 2, 3] as const;
/** 시트가 열린 채 새로고침한 뒤 같은 일을 한다 */
const WAYS = [
	...TIMES.map((n) => ({ id: `${n}_back_and_forward`, n, reload: false })),
	{ id: 'reload', n: 0, reload: true },
	{ id: 'reload_and_1_back_and_forward', n: 1, reload: true }
] as const;

/** 새로고침 뒤 시트가 다시 열려 있지 않으면 다시 연다(다시 열리는지는 여기서 보지 않는다, README 모호한 점) */
async function goAround(page: Page, way: (typeof WAYS)[number]): Promise<void> {
	if (way.reload) {
		await page.reload();
		// 시트가 열려 있으면 뒤의 첫 화면은 역할로 찾을 수 없다: 둘 가운데 하나만 보인다
		await expect(phoneLogin(page).or(phoneField(dialog(page)))).toBeVisible();
		if ((await dialog(page).count()) === 0) await openSheet(page);
	}
	await backAndForward(page, way.n);
}

test.describe('the login sheet leaves no first address in the history', () => {
	for (const way of WAYS) {
		test(`after_${way.id}_login_then_back_is_the_previous_page`, async ({ page }) => {
			const api = await installApi(page, { isNewUser: false });
			await arrive(page, api);
			await page.goto('/');
			await openSheet(page);
			await goAround(page, way);
			await finishLogin(page, api);
			await expect(dialog(page)).toHaveCount(0);
			await expectBackIsPreviousPage(page);
		});

		test(`after_${way.id}_close_then_back_is_the_previous_page`, async ({ page }) => {
			const api = await installApi(page);
			await arrive(page, api);
			await page.goto('/');
			await openSheet(page);
			await goAround(page, way);
			await sheetClose(dialog(page)).click();
			await expect(dialog(page)).toHaveCount(0);
			await expectFirstScreen(page);
			await expectBackIsPreviousPage(page);
		});

		test(`after_${way.id}_a_late_logged_in_check_then_back_is_the_previous_page`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true });
			await arrive(page, api);
			const me = api.hold(ME);
			await page.goto('/');
			await expect.poll(() => me.held).toBe(1);
			await openSheet(page);
			await goAround(page, way);
			await expect.poll(() => me.held).toBe(way.reload ? 2 : 1);
			me.release();
			await expectSeasonTab(page);
			await expect(dialog(page)).toHaveCount(0);
			await expectBackIsPreviousPage(page);
		});

		test(`after_${way.id}_login_in_another_tab_then_back_is_the_previous_page`, async ({ context }) => {
			const { a, api } = await openInTab(context);
			await openSheet(a);
			await goAround(a, way);
			await loginInAnotherTab(context, api);
			await a.bringToFront();
			await expectSeasonTab(a);
			await expect(dialog(a)).toHaveCount(0);
			await expectBackIsPreviousPage(a);
		});
	}
});

async function openInTab(context: BrowserContext): Promise<{ a: Page; api: FakeApi }> {
	const api = await installApi(context, { isNewUser: false });
	const a = await context.newPage();
	await arrive(a, api);
	await a.goto('/');
	await expectFirstScreen(a);
	return { a, api };
}

async function loginInAnotherTab(context: BrowserContext, api: FakeApi): Promise<void> {
	const b = await context.newPage();
	await b.goto('/');
	await phoneLoginFromLanding(b, api);
	await expectSeasonTab(b);
}

// 시트를 브라우저 뒤로 벗어난 뒤 로그인함을 알게 된다. 기다리는 화면(점)에 머물지 않고 시즌 탭으로 간다
test.describe('knowing the login after leaving the sheet with back goes to the season tab', () => {
	async function leaveSheetWithBack(page: Page, n: number): Promise<void> {
		await openSheet(page);
		await backAndForward(page, n);
		await page.goBack();
		await expect(dialog(page)).toHaveCount(0);
		await expectFirstScreen(page);
	}

	for (const n of [0, 1, 2]) {
		test(`late_logged_in_check_after_${n}_back_and_forward`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true });
			await arrive(page, api);
			const me = api.hold(ME);
			await page.goto('/');
			await expect.poll(() => me.held).toBe(1);
			await leaveSheetWithBack(page, n);
			me.release();
			await expectSeasonTab(page);
			await expectBackIsPreviousPage(page);
		});

		test(`login_in_another_tab_after_${n}_back_and_forward`, async ({ context }) => {
			const { a, api } = await openInTab(context);
			await leaveSheetWithBack(a, n);
			await loginInAnotherTab(context, api);
			await a.bringToFront();
			await expectSeasonTab(a);
			await expectBackIsPreviousPage(a);
		});

		test(`the_otp_answer_that_arrives_after_back_after_${n}_back_and_forward`, async ({ page }) => {
			const api = await installApi(page, { isNewUser: false });
			await arrive(page, api);
			await page.goto('/');
			await openSheet(page);
			await backAndForward(page, n);
			const verify: Gate = api.hold('POST /auth/otp/verify');
			await phoneField(dialog(page)).pressSequentially(PHONE_DIGITS);
			await requestCode(dialog(page)).click();
			await otpField(page).pressSequentially(api.otp);
			await expect.poll(() => verify.held).toBe(1);
			await page.goBack();
			await expect(dialog(page)).toHaveCount(0);
			api.loggedIn = true;
			verify.release({
				status: 200,
				body: { expires_at: '2099-01-01T00:00:00Z', user: api.user(), is_new_user: false }
			});
			await expectSeasonTab(page);
			await expectBackIsPreviousPage(page);
		});
	}
});
