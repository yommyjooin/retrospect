// 다른 곳에서 `/`로 올 때: 초대 링크는 첫 화면을 거치지 않음, 링크 오류 "코드로 들어가기", 시즌 만들기 "그만두기"(되돌이 없음),
// 계정 삭제 끝(세션 확인 중을 거치지 않음), 로그아웃 끝, 다른 탭 로그아웃·계정 삭제, 클라이언트 보고(새 경로 없음).
// 명세: docs/design/flows/01-entry.md 1-C "들어오는 길", 분기표("링크 오류 화면 '코드로 들어가기'", "계정 삭제 끝",
// "로그아웃 끝", "시즌 만들기 '그만두기'", "다른 탭에서 로그아웃·계정 삭제"), "클라이언트 보고",
// docs/product/requirements/landing.md 수용 기준 "로그인 뒤"·"다른 곳에서 `/`로 올 때"·"오류" 마지막 줄.
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from './fake-api';
import {
	BROKEN_LINK,
	LANDING_WATCH,
	STEP1,
	YARD_PATH,
	anyStatusText,
	backButton,
	codeField,
	codeLink,
	dialog,
	enterButton,
	expectGuestCodeScreen,
	expectLanding,
	expectSignedInCodeScreen,
	hide,
	landingSeen,
	newSeason,
	otpField,
	pathOf,
	phoneLogin,
	quitCreate,
	stepHeading,
	tree
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 링크 오류 화면(1-4)의 주 버튼 "코드로 들어가기" */
const linkErrorEnterByCode = (p: Page) => codeLink(p);

test.describe('invite link', () => {
	test('invite_link_goes_straight_to_the_yard_without_the_landing', async ({ page }) => {
		await installApi(page);
		await page.addInitScript(LANDING_WATCH);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		expect(pathOf(page)).toBe(YARD_PATH);
		expect(await landingSeen(page)).toEqual([]);
	});
});

test.describe('link error screen code entry', () => {
	test('first_timer_link_error_code_entry_opens_the_code_screen_directly', async ({ page }) => {
		await installApi(page);
		await page.addInitScript(LANDING_WATCH);
		await page.goto(BROKEN_LINK);
		await expect(linkErrorEnterByCode(page)).toBeVisible();
		await linkErrorEnterByCode(page).click();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectGuestCodeScreen(page);
		// 웹 첫 주소 화면을 먼저 보이지 않는다
		expect(await landingSeen(page)).toEqual([]);
	});

	test('back_arrow_after_link_error_code_entry_shows_the_landing', async ({ page }) => {
		await installApi(page);
		await page.goto(BROKEN_LINK);
		await linkErrorEnterByCode(page).click();
		await expectGuestCodeScreen(page);
		await backButton(page).click();
		await expectLanding(page);
	});

	test('logged_in_link_error_code_entry_opens_code_screen_with_new_season', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto(BROKEN_LINK);
		await linkErrorEnterByCode(page).click();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectSignedInCodeScreen(page);
	});
});

test.describe('season create quit', () => {
	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_quit_on_seasons_new_stays_on_the_root_code_screen', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/seasons/new');
		await expect(stepHeading(page, STEP1)).toBeVisible();
		await quitCreate(page).first().click();
		// 적은 내용이 있으면 확인 시트가 뜰 수 있다(flows 10 분기표). 그때는 그만두기를 고른다
		const confirm = dialog(page).getByRole('button', { name: /그만두기|나가기/ });
		if (await confirm.count()) await confirm.first().click();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectSignedInCodeScreen(page);
		// /seasons/new로 다시 보내지 않는다(되돌이 없음)
		await page.waitForTimeout(1_500);
		expect(pathOf(page)).toBe('/');
		await expect(stepHeading(page, STEP1)).toHaveCount(0);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_new_season_from_root_reaches_step1_and_quit_returns_to_root', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/');
		await newSeason(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
		await quitCreate(page).first().click();
		const confirm = dialog(page).getByRole('button', { name: /그만두기|나가기/ });
		if (await confirm.count()) await confirm.first().click();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(1_500);
		expect(pathOf(page)).toBe('/');
	});
});

/** 로그인한 번호 계정이 /more/delete에서 인증번호 5자리까지 친다(마지막 한 자리는 테스트가 친다) */
async function toLastDeleteDigit(page: Page, api: FakeApi): Promise<void> {
	await page.goto('/more/delete');
	await page.getByRole('button', { name: /^인증번호 받기/ }).click();
	await expect(otpField(page)).toBeVisible();
	await otpField(page).pressSequentially(api.otp.slice(0, 5));
}

test.describe('account deletion end', () => {
	test('account_deletion_ends_on_the_landing_with_an_end_toast', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toLastDeleteDigit(page, api);
		await otpField(page).pressSequentially(api.otp.slice(5));
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectLanding(page);
		await expect(anyStatusText(page).first()).toBeVisible();
		await expect(codeField(page)).toHaveCount(0);
	});

	test('account_deletion_end_does_not_pass_through_the_session_check', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toLastDeleteDigit(page, api);
		// 삭제 뒤의 세션 확인에는 답하지 않는다. 세션 확인 중을 거치면 첫 화면이 그려지지 않는다
		api.hold('GET /auth/me');
		await otpField(page).pressSequentially(api.otp.slice(5));
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectLanding(page);
		await expect(anyStatusText(page).first()).toBeVisible();
	});
});

test.describe('logout end', () => {
	// 웹에는 아직 로그아웃 버튼·더보기 화면이 없다(landing.md 범위 밖, 1-C "로그아웃 끝(12-10 #207 7 A). 웹에 로그아웃 화면은 아직 없다").
	// 사람이 로그아웃을 시작할 화면이 생기면 이 테스트를 채운다(README 모호한 점 4).
	test.fixme('logout_ends_on_the_landing_with_a_toast', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/');
		await expectLanding(page);
		await expect(anyStatusText(page).first()).toBeVisible();
	});
});

test.describe('logout or deletion in another tab', () => {
	// 임시, #261에서 시즌 탭으로 바뀜
	test('account_deletion_in_another_tab_turns_this_code_screen_into_the_landing_without_toast', async ({
		context
	}) => {
		const api = await installApi(context, { loggedIn: true });
		const a = await context.newPage();
		await a.goto('/');
		await expectSignedInCodeScreen(a);
		await codeField(a).pressSequentially('7K3M');
		const b = await context.newPage();
		await toLastDeleteDigit(b, api);
		await otpField(b).pressSequentially(api.otp.slice(5));
		await expect.poll(() => pathOf(b)).toBe('/');
		// 탭 A: 웹 첫 주소 화면으로 바뀐다. 칸 값은 버린다. 토스트 없음
		await expect(phoneLogin(a)).toBeVisible();
		await expectLanding(a);
		await expect(anyStatusText(a)).toHaveCount(0);
		await expect(newSeason(a)).toHaveCount(0);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('session_ending_in_another_tab_drops_the_typed_code', async ({ context }) => {
		const api = await installApi(context, { loggedIn: true });
		const a = await context.newPage();
		await a.goto('/');
		await expectSignedInCodeScreen(a);
		await codeField(a).pressSequentially('7K3M');
		const b = await context.newPage();
		await toLastDeleteDigit(b, api);
		await otpField(b).pressSequentially(api.otp.slice(5));
		await expect(phoneLogin(a)).toBeVisible();
		await codeLink(a).click();
		await expect(codeField(a)).toHaveValue('');
	});
});

test.describe('client reports', () => {
	test('guest_code_screen_on_root_is_not_a_new_page_view', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		await backButton(page).click();
		await expect(phoneLogin(page)).toBeVisible();
		await hide(page);
		await expect.poll(() => api.reportItems('page_view').length, { timeout: 10_000 }).toBeGreaterThan(0);
		await page.waitForTimeout(1_500);
		expect(api.reportItems('page_view').map((i) => i['route'])).toEqual(['/']);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_page_view_route_is_root', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await page.goto('/');
		await expect(enterButton(page)).toBeVisible();
		await hide(page);
		await expect.poll(() => api.reportItems('page_view').length, { timeout: 10_000 }).toBeGreaterThan(0);
		await page.waitForTimeout(1_500);
		expect(api.reportItems('page_view').map((i) => i['route'])).toEqual(['/']);
	});
});
