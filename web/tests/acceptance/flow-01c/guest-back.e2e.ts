// 처음 온 사람의 되돌아가는 길(#277): 마당에서 브라우저 뒤로 돌아온 코드로 들어가기 화면은 직전 코드를 칸에 남긴다.
// 코드 화면의 ←는 history.back()이라 같은 화면이 기록에 두 번 남지 않는다.
// 명세: docs/product/requirements/landing.md "로그인 전"(#277 줄, "되돌아온 … ←는 history.back()" 줄),
// docs/design/flows/01-entry.md 1-C "웹 첫 주소 화면의 탭 제목" 마지막 "정함", "#211이 얹는 것" 표의 마당 → 브라우저 뒤로 줄,
// 1-C 분기표 "다른 탭에서 로그아웃·계정 삭제"(칸 값은 버린다).
import { expect, test, type Page } from '@playwright/test';
import { CODE_NORMAL, installApi, type FakeApi } from './fake-api';
import {
	BROKEN_LINK,
	YARD_PATH,
	anyStatusText,
	backButton,
	codeField,
	codeLink,
	seasonTabCodeButton,
	enterButton,
	expectGuestCodeScreen,
	expectLanding,
	expectSeasonTab,
	otpField,
	pathOf,
	phoneLoginFromLanding,
	tree
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const historyLength = (page: Page) => page.evaluate(() => history.length);

/** `/` 앞에 사이트의 다른 페이지(링크 오류 화면)를 하나 두고 `/`의 웹 첫 주소 화면을 연다 */
async function openRootAfterAnotherPage(page: Page): Promise<void> {
	await page.goto(BROKEN_LINK);
	await expect(codeLink(page)).toBeVisible();
	await page.goto('/');
	await expectLanding(page);
}

/** 웹 첫 주소 → "코드로 들어가기" → 코드 입력 → "들어가기" → 마당 */
async function enterYardFromRoot(page: Page, typed: string): Promise<void> {
	await codeLink(page).click();
	await expectGuestCodeScreen(page);
	await codeField(page).pressSequentially(typed);
	await enterButton(page).click();
	await expect(tree(page)).toBeVisible();
	await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
}

test.describe('guest returns from the yard with browser back', () => {
	// 1-B 칸 규칙: 값은 "-" 없는 8글자 대문자다. 남은 값도 그 모양이다
	for (const [id, typed] of [
		['normalized_code', CODE_NORMAL],
		['lowercase_with_space', '7k3m q9td']
	] as const) {
		test(`browser_back_from_the_yard_shows_the_code_screen_with_the_last_code_kept_${id}`, async ({ page }) => {
			await installApi(page);
			await page.goto('/');
			await expectLanding(page);
			await enterYardFromRoot(page, typed);
			await page.goBack();
			await expectGuestCodeScreen(page);
			await expect(codeField(page)).toHaveValue(CODE_NORMAL);
		});
	}

	test('browser_back_from_the_yard_entered_with_enter_key_keeps_the_last_code', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await codeField(page).pressSequentially(CODE_NORMAL);
		await codeField(page).press('Enter');
		await expect(tree(page)).toBeVisible();
		await page.goBack();
		await expectGuestCodeScreen(page);
		await expect(codeField(page)).toHaveValue(CODE_NORMAL);
	});

	test('kept_code_on_the_returned_code_screen_enters_the_yard_again', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await enterYardFromRoot(page, CODE_NORMAL);
		await page.goBack();
		await expect(codeField(page)).toHaveValue(CODE_NORMAL);
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
	});
});

/** 다른 탭에서 세션을 끝낸다: 계정 삭제 → 인증번호 6자리(announce.e2e.ts와 같은 길, README 모호한 점 5) */
async function endSessionInTab(page: Page, api: FakeApi): Promise<void> {
	await page.goto('/more/delete');
	await page.getByRole('button', { name: /^인증번호 받기/ }).click();
	await expect(otpField(page)).toBeVisible();
	await otpField(page).pressSequentially(api.otp);
	await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
}

// 1-C 분기표 "다른 탭에서 로그아웃·계정 삭제": 웹 첫 주소 화면, 칸 값은 버린다.
// 마당에서 뒤로 돌아와 칸에 남은 코드도 버린 칸 값이다. 코드 화면을 다시 열면 옛 코드가 나타나지 않는다.
// #261 대표 결정(이슈 댓글 1): 로그인한 탭은 시즌 탭(`/seasons`)에 있고, 다른 탭에서 세션이 끝나면 시즌 탭과 시즌 탭에서 연
// 코드 화면 모두 토스트 없이 웹 첫 주소 화면 `/`로 간다. 마당에서 뒤로 온 코드 보존은 #277 규칙 그대로다.
test.describe('kept code is dropped when the session ends in another tab', () => {
	test('kept_code_from_the_guest_back_path_is_gone_after_other_tab_login_and_account_deletion', async ({
		context
	}) => {
		const api = await installApi(context, { isNewUser: false });
		const a = await context.newPage();
		await a.goto('/');
		await expectLanding(a);
		await enterYardFromRoot(a, CODE_NORMAL);
		await a.goBack();
		await expectGuestCodeScreen(a);
		await expect(codeField(a)).toHaveValue(CODE_NORMAL);
		// 다른 탭 번호 로그인 → 이 탭은 코드 화면에 머물고 코드도 그대로다(#120, landing-120.md "코드로 들어가기" 줄)
		const b = await context.newPage();
		await b.goto('/');
		const profile = a.waitForResponse((r) => new URL(r.url()).pathname === '/me/profile' && r.status() === 200);
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await (await profile).finished();
		await expectGuestCodeScreen(a);
		await expect(codeField(a)).toHaveValue(CODE_NORMAL);
		// 다른 탭 계정 삭제 → 이 탭은 웹 첫 주소 화면
		await endSessionInTab(b, api);
		await expect.poll(() => pathOf(a)).toBe('/');
		await expectLanding(a);
		await expect(codeField(a)).toHaveCount(0);
		await codeLink(a).click();
		await expectGuestCodeScreen(a);
		await expect(codeField(a)).toHaveValue('');
	});

	test('kept_code_from_the_signed_in_back_path_is_gone_after_account_deletion_in_another_tab', async ({
		context
	}) => {
		const api = await installApi(context, { loggedIn: true });
		const a = await context.newPage();
		await a.goto('/');
		// #261: 로그인한 `/`는 시즌 탭. 코드 화면은 시즌 탭의 "초대 코드로 들어가기"(#489 12-17 대표)로 연다
		await expectSeasonTab(a);
		await seasonTabCodeButton(a).click();
		await codeField(a).pressSequentially(CODE_NORMAL);
		await enterButton(a).click();
		await expect(tree(a)).toBeVisible();
		await expect.poll(() => pathOf(a)).toBe(YARD_PATH);
		await a.goBack();
		// 시즌 탭에서 연 코드 화면도 마당에서 뒤로 오면 코드가 남는다(#277 규칙)
		await expect(codeField(a)).toHaveValue(CODE_NORMAL);
		const b = await context.newPage();
		await endSessionInTab(b, api);
		// 시즌 탭에서 연 코드 화면도 웹 첫 주소 화면 `/`로, 토스트 없음
		await expect.poll(() => pathOf(a)).toBe('/');
		await expectLanding(a);
		await expect(anyStatusText(a)).toHaveCount(0);
		await expect(codeField(a)).toHaveCount(0);
		await codeLink(a).click();
		await expectGuestCodeScreen(a);
		await expect(codeField(a)).toHaveValue('');
	});
});

test.describe('back arrow on the code screen uses history back', () => {
	test('back_arrow_on_the_returned_code_screen_shows_the_landing_once_and_next_back_leaves_root', async ({
		page
	}) => {
		await installApi(page);
		await openRootAfterAnotherPage(page);
		await enterYardFromRoot(page, CODE_NORMAL);
		const lengthAtYard = await historyLength(page);
		await page.goBack();
		await expectGuestCodeScreen(page);
		await backButton(page).click();
		await expectLanding(page);
		// history.back()은 기록을 더하지도 지우지도 않는다
		expect(await historyLength(page)).toBe(lengthAtYard);
		// 웹 첫 주소 화면은 기록에 한 번만 있다: 한 번 더 뒤로 가면 `/` 앞 페이지다
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await expect(codeField(page)).toHaveCount(0);
	});

	test('back_arrow_on_the_returned_code_screen_keeps_forward_history', async ({ page }) => {
		await installApi(page);
		await openRootAfterAnotherPage(page);
		await enterYardFromRoot(page, CODE_NORMAL);
		await page.goBack();
		await expectGuestCodeScreen(page);
		await backButton(page).click();
		await expectLanding(page);
		// history.back()이면 앞 기록(코드 화면 → 마당)이 남는다
		await page.goForward();
		await expectGuestCodeScreen(page);
		await page.goForward();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
	});

	test('back_arrow_on_the_code_screen_opened_from_the_landing_leaves_no_duplicate_landing', async ({ page }) => {
		await installApi(page);
		await openRootAfterAnotherPage(page);
		const lengthAtLanding = await historyLength(page);
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		const lengthAtCode = await historyLength(page);
		await backButton(page).click();
		await expectLanding(page);
		expect(await historyLength(page)).toBe(lengthAtCode);
		expect(lengthAtCode).toBeGreaterThan(lengthAtLanding);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
	});
});
