// 처리방침 링크 세 자리와 14세 줄(#120). 명세: docs/design/flows/privacy-120.md "링크 세 자리", 분기표, "접근성", "시험할 문장" 3·4·7
// 자리: 웹 첫 주소 화면(1-C), 로그인 시트 4-1(4절), 더보기(12절). 시트는 처음 온 사람이 /seasons/new를 열어 띄운다(../auth-methods와 같은 입구).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	BOTH_OFF,
	BOTH_ON,
	METHODS,
	expectLandingFor,
	expectNoParts,
	expectSheetFor,
	landingParts,
	ok,
	sheetParts
} from '../auth-methods/helpers';
import {
	PHONE_DIGITS,
	STEP1,
	codeLink,
	dialog,
	expectSeasonTab,
	kakaoLogin,
	nicknameField,
	otpField,
	phoneField,
	phoneLogin,
	requestCode,
	stepHeading
} from '../flow-01c/helpers';
import { accountDeleteLink, logoutRow } from '../more-logout/helpers';
import { expectReallyVisible } from '../visible';
import {
	NAME,
	PRIVACY,
	ageLine,
	box,
	consentControls,
	expectPolicy,
	frames,
	install,
	pathOf,
	pressHeight,
	privacyLink,
	sheetPrivacyLink,
	trackPaths,
	underlined
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 14세 줄 하나와 링크 하나가 보인다 */
async function expectBoth(scope: Page | Locator, link: Locator = privacyLink(scope)): Promise<void> {
	await expect(ageLine(scope)).toHaveCount(1);
	await expect(ageLine(scope)).toBeVisible();
	await expect(link).toHaveCount(1);
	await expect(link).toBeVisible();
	await expect(link).toHaveAttribute('href', PRIVACY);
}

async function expectPlainAgeLine(page: Page): Promise<void> {
	await expect(page.getByRole('alert').filter({ hasText: /만 14세/ })).toHaveCount(0);
	await expect(consentControls(page)).toHaveCount(0);
}

test.describe('web first address', () => {
	test('s03_the_age_line_and_the_link_are_last_after_the_code_link', async ({ page, context }) => {
		await install(context, page);
		await page.goto('/');
		await expectLandingFor(page, BOTH_ON);
		await expectBoth(page);
		await expectPlainAgeLine(page);
		const code = await box(codeLink(page));
		expect((await box(ageLine(page))).top).toBeGreaterThanOrEqual(code.bottom - 1);
		expect((await box(privacyLink(page))).top).toBeGreaterThanOrEqual(code.bottom - 1);
		await expect(page.getByRole('link').or(page.getByRole('button')).last()).toHaveAttribute('href', PRIVACY);
		await privacyLink(page).scrollIntoViewIfNeeded();
		await expectReallyVisible(ageLine(page));
		await expectReallyVisible(privacyLink(page));
		expect(await pressHeight(privacyLink(page))).toBeGreaterThanOrEqual(44);
		expect(await underlined(privacyLink(page))).toBe(true);
	});

	test('the_link_opens_in_the_same_tab', async ({ page, context }) => {
		await install(context, page);
		await page.goto('/');
		await privacyLink(page).click();
		await expectPolicy(page);
		expect(context.pages()).toHaveLength(1);
	});

	test('s03_both_are_there_before_the_login_methods_arrive_and_when_both_are_off', async ({ page, context }) => {
		const api = await install(context, page);
		const gate = api.hold(METHODS);
		await page.goto('/');
		await expect.poll(() => gate.held).toBe(1);
		await expectBoth(page);
		await expectNoParts(landingParts(page), 'pending');
		gate.release(ok(BOTH_OFF));
		await expectLandingFor(page, BOTH_OFF);
		await expectBoth(page);
	});

	test('s04_login_takes_the_same_two_presses', async ({ page, context }) => {
		const api = await install(context, page);
		await page.goto('/');
		await expectBoth(page);
		await phoneLogin(page).click();
		await phoneField(page).fill(PHONE_DIGITS);
		await requestCode(page).click();
		await otpField(page).fill(api.otp);
		await expectSeasonTab(page);
	});

	test('the_link_does_nothing_while_leaving_for_kakao', async ({ page, context }) => {
		const api = await install(context, page);
		await page.goto('/');
		// 처리방침 화면 파일을 미리 받는다. 그래야 틀린 구현이 파일을 기다리다 카카오 이동에 덮여 통과하지 않는다
		await privacyLink(page).click();
		await expectPolicy(page);
		await page.goBack();
		await expect(kakaoLogin(page)).toBeVisible();
		const gate = api.hold('POST /auth/kakao/start');
		const paths = trackPaths(page);
		await kakaoLogin(page).click();
		await expect.poll(() => gate.held).toBe(1);
		await privacyLink(page).click({ force: true });
		await frames(page, 10);
		expect(pathOf(page)).toBe('/');
		gate.release();
		await expectSeasonTab(page);
		expect(paths).toContain('/auth/kakao');
		expect(paths).not.toContain(PRIVACY);
	});
});

test.describe('login sheet first step', () => {
	test('s03_the_age_line_and_the_link_are_last_in_the_sheet', async ({ page, context }) => {
		await install(context, page);
		await page.goto('/seasons/new');
		await expectSheetFor(page, BOTH_ON);
		const sheet = dialog(page);
		await expectBoth(sheet, sheetPrivacyLink(sheet));
		expect((await sheetPrivacyLink(sheet).innerText()).trim()).toBe(NAME);
		await expectPlainAgeLine(page);
		await expectReallyVisible(ageLine(sheet));
		await expectReallyVisible(sheetPrivacyLink(sheet));
		const parts = sheetParts(page);
		const end = Math.max(
			(await box(parts.phone)).bottom,
			(await box(parts.kakao)).bottom,
			(await box(parts.notice)).bottom
		);
		expect((await box(ageLine(sheet))).top).toBeGreaterThanOrEqual(end - 1);
		expect((await box(sheetPrivacyLink(sheet))).top).toBeGreaterThanOrEqual(end - 1);
		expect(await pressHeight(sheetPrivacyLink(sheet))).toBeGreaterThanOrEqual(44);
		expect(await underlined(sheetPrivacyLink(sheet))).toBe(true);
	});

	test('s03_both_are_there_before_the_login_methods_arrive_and_when_both_are_off', async ({ page, context }) => {
		const api = await install(context, page);
		const gate = api.hold(METHODS);
		await page.goto('/seasons/new');
		await expect.poll(() => gate.held).toBe(1);
		await expectBoth(dialog(page), sheetPrivacyLink(dialog(page)));
		await expectNoParts(sheetParts(page), 'pending sheet');
		gate.release(ok(BOTH_OFF));
		await expectSheetFor(page, BOTH_OFF);
		await expectBoth(dialog(page), sheetPrivacyLink(dialog(page)));
	});

	test('s04_login_takes_the_same_two_presses_and_the_later_steps_have_neither', async ({ page, context }) => {
		const api = await install(context, page, { isNewUser: true });
		const neither = async () => {
			await expect(ageLine(dialog(page))).toHaveCount(0);
			await expect(dialog(page).getByRole('link', { name: /개인정보 처리방침/ })).toHaveCount(0);
			await expect(consentControls(page)).toHaveCount(0);
		};
		await page.goto('/seasons/new');
		await expectBoth(dialog(page), sheetPrivacyLink(dialog(page)));
		await phoneLogin(dialog(page)).click();
		await expect(phoneField(page)).toBeVisible();
		await neither();
		await phoneField(page).fill(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await neither();
		await otpField(page).fill(api.otp);
		await expect(nicknameField(page).or(stepHeading(page, STEP1)).first()).toBeVisible();
		expect(api.loggedIn).toBe(true);
		if (await nicknameField(page).isVisible()) await neither();
	});
});

test.describe('more', () => {
	test('s07_the_row_is_between_logout_and_account_delete_and_opens_in_the_same_tab', async ({ page, context }) => {
		await install(context, page, { loggedIn: true });
		await page.goto('/more');
		await expect(logoutRow(page)).toBeVisible();
		await expect(privacyLink(page)).toHaveCount(1);
		await expect(privacyLink(page)).toHaveAttribute('href', PRIVACY);
		await expect(ageLine(page)).toHaveCount(0);
		const row = await box(privacyLink(page));
		expect(row.top).toBeGreaterThanOrEqual((await box(logoutRow(page))).bottom - 1);
		expect(row.bottom).toBeLessThanOrEqual((await box(accountDeleteLink(page))).top + 1);
		// 키보드 차례도 같다
		const names = await page
			.getByRole('main')
			.locator('a, button')
			.evaluateAll((all) => all.map((el) => el.textContent.replace(/[\s›]/g, '')));
		const at = (name: string) => names.findIndex((n) => n.startsWith(name));
		expect(at('로그아웃')).toBeGreaterThanOrEqual(0);
		expect([at('개인정보처리방침'), at('계정삭제')]).toEqual([at('로그아웃') + 1, at('로그아웃') + 2]);
		expect(await pressHeight(privacyLink(page))).toBeGreaterThanOrEqual(44);
		await privacyLink(page).click();
		await expectPolicy(page);
		expect(context.pages()).toHaveLength(1);
	});

	test('after_a_failed_session_check_more_has_no_row_but_the_address_opens', async ({ page, context }) => {
		const api = await install(context, page, { loggedIn: true });
		api.on('GET /auth/me', () => ({ status: 500, body: { error: 'internal' } }));
		await page.goto('/more');
		await expect(page.getByRole('button', { name: /다시 시도/ }).first()).toBeVisible();
		expect(pathOf(page)).toBe('/more');
		await expect(privacyLink(page)).toHaveCount(0);
		await page.goto(PRIVACY);
		await expectPolicy(page);
	});
});
