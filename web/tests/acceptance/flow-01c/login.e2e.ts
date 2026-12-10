// 웹 첫 주소 화면의 번호 로그인: 시트가 번호 입력부터, 끝나면 같은 `/`의 코드로 들어가기 + "새 시즌 만들기" + 토스트,
// 닉네임 짓기("이 이름으로 시작하기")와 ×, 시트 ×, 로그인 뒤 뒤로가기, 로그인한 사람의 `/`(한 프레임도 첫 화면 없음),
// 다른 탭 로그인, 로그인 중 오류(4절 그대로).
// 명세: docs/design/flows/01-entry.md 1-C 화면 순서 3·4·7, 분기표("번호 로그인 끝", "닉네임 짓기에서 ×", "로그인 시트 ×",
// "로그인 끝난 뒤 브라우저 뒤로", "다른 탭에서 로그인", "문자 503·429·400, 확인 503"), "서버",
// docs/product/requirements/landing.md 수용 기준 "로그인 뒤"·"오류", design/current/flow-01c-landing.md 3·4.
import { expect, test, type Page } from '@playwright/test';
import { MY_NICKNAME, installApi } from './fake-api';
import {
	BROKEN_LINK,
	LANDING_WATCH,
	LOGGED_IN_TOAST,
	NO_RESPONSE_LINE,
	PHONE_DIGITS,
	anyStatusText,
	codeField,
	dialog,
	exactly,
	expectLanding,
	expectSignedInCodeScreen,
	landingSeen,
	leaveWithName,
	newSeason,
	nicknameField,
	otpField,
	pathOf,
	phoneField,
	phoneLogin,
	phoneLoginFromLanding,
	requestCode,
	sheetClose,
	startWithName,
	statusWith
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 확인 503 문장(로그인, flows 4절 "확인 `503` 규칙" 12-07 1-B) */
const VERIFY_503_LINE = '인증번호 확인이 실패했어요. 잠시 뒤에 다시 시도해 주세요.';
/** 0:00 줄(12-06 8차 15) */
const EXPIRED_LINE = '인증번호를 다시 받아 주세요.';
const confirmAgain = (p: Page) => p.getByRole('button', { name: '다시 확인', exact: true });
const alertExactly = (p: Page, t: string) => p.getByRole('alert').filter({ hasText: exactly(t) });

test.describe('phone login from the first address', () => {
	test('phone_login_button_opens_the_login_sheet_at_the_phone_step', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await phoneLogin(page).click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		// 번호 입력(4-2)부터: 시트 4-1의 고르기를 다시 보이지 않는다
		await expect(phoneField(sheet)).toBeVisible();
		await expect(phoneField(sheet)).toBeFocused();
		await expect(phoneLogin(sheet)).toHaveCount(0);
		await expect(requestCode(sheet)).toBeVisible();
		expect(pathOf(page)).toBe('/');
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('login_with_nickname_stays_on_root_and_shows_code_screen_with_new_season', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(dialog(page)).toHaveCount(0);
		await expectSignedInCodeScreen(page);
		await expect(nicknameField(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
		// /seasons/new로 보내지 않는다(❓Q1-211b 추천 B)
		await page.waitForTimeout(800);
		expect(pathOf(page)).toBe('/');
	});

	test('login_shows_exactly_one_logged_in_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		await expect(anyStatusText(page)).toHaveCount(1);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('new_account_names_itself_with_start_button_then_code_screen_and_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(nicknameField(page)).toBeVisible();
		await expect(startWithName(page)).toBeVisible();
		await expect(leaveWithName(page)).toHaveCount(0);
		await nicknameField(page).fill('귤껍질');
		await startWithName(page).click();
		await expect(nicknameField(page)).toHaveCount(0);
		await expectSignedInCodeScreen(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		await expect(anyStatusText(page)).toHaveCount(1);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.nickname).toBe('귤껍질');
	});

	test('existing_account_without_nickname_also_gets_the_start_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nicknameAfterLogin: null });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(nicknameField(page)).toBeVisible();
		await expect(startWithName(page)).toBeVisible();
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('closing_nickname_naming_keeps_the_login_and_shows_code_screen_without_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(nicknameField(page)).toBeVisible();
		await sheetClose(dialog(page)).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(1_000);
		await expect(anyStatusText(page)).toHaveCount(0);
		expect(api.loggedIn).toBe(true);
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
	});

	test('closing_the_login_sheet_at_the_phone_step_keeps_the_landing', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await phoneLogin(page).click();
		await expect(phoneField(page)).toBeVisible();
		await sheetClose(dialog(page)).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectLanding(page);
	});

	test('closing_the_login_sheet_at_the_code_step_keeps_the_landing', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await sheetClose(dialog(page)).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectLanding(page);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('browser_back_after_login_does_not_reopen_the_login_sheet_or_code_step', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		// `/` 앞 페이지를 하나 둔다
		await page.goto(BROKEN_LINK);
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expectSignedInCodeScreen(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await page.waitForTimeout(500);
		await expect(dialog(page)).toHaveCount(0);
		await expect(phoneField(page)).toHaveCount(0);
		await expect(otpField(page)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('browser_back_after_nickname_naming_does_not_reopen_any_login_step', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(BROKEN_LINK);
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await nicknameField(page).fill('귤껍질');
		await startWithName(page).click();
		await expectSignedInCodeScreen(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await page.waitForTimeout(500);
		await expect(nicknameField(page)).toHaveCount(0);
		await expect(otpField(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
	});
});

test.describe('logged-in visitor opens root', () => {
	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_never_draws_the_landing_even_for_one_frame', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		// 세션 확인을 늦춰 깜빡일 틈을 넓힌다
		api.on('GET /auth/me', () => ({ status: 200, body: { user: api.user() }, delayMs: 600 }));
		await page.addInitScript(LANDING_WATCH);
		await page.goto('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(500);
		expect(await landingSeen(page)).toEqual([]);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_without_nickname_never_draws_the_landing', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('GET /auth/me', () => ({ status: 200, body: { user: api.user() }, delayMs: 600 }));
		await page.addInitScript(LANDING_WATCH);
		await page.goto('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(500);
		expect(await landingSeen(page)).toEqual([]);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_shows_code_screen_with_new_season_and_no_toast', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(800);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_does_not_ask_for_the_season_list', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await page.goto('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(1_000);
		expect(api.callsTo('GET /seasons')).toHaveLength(0);
		expect(api.apiKeys().filter((k) => k.includes('/invites/'))).toEqual([]);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('logged_in_root_does_not_send_to_seasons_new', async ({ page }) => {
		await installApi(page, { loggedIn: true, nickname: MY_NICKNAME });
		await page.goto('/');
		await expectSignedInCodeScreen(page);
		await page.waitForTimeout(1_500);
		expect(pathOf(page)).toBe('/');
	});
});

test.describe('login in another tab', () => {
	// 임시, #261에서 시즌 탭으로 바뀜
	test('login_in_another_tab_turns_this_landing_into_the_code_screen_and_closes_the_sheet', async ({ context }) => {
		const api = await installApi(context, { isNewUser: false });
		const a = await context.newPage();
		await a.goto('/');
		await phoneLogin(a).click();
		await expect(phoneField(a)).toBeVisible();
		const b = await context.newPage();
		await b.goto('/');
		await phoneLoginFromLanding(b, api);
		await expectSignedInCodeScreen(b);
		// 탭 A: 열린 로그인 시트가 닫히고 코드로 들어가기 화면 + "새 시즌 만들기", 토스트 없음
		await expect(dialog(a)).toHaveCount(0);
		await expect(codeField(a)).toBeVisible();
		await expect(newSeason(a)).toBeVisible();
		await expect(phoneLogin(a)).toHaveCount(0);
		await expect(anyStatusText(a)).toHaveCount(0);
		expect(pathOf(a)).toBe('/');
	});
});

test.describe('login errors from the first address keep the section 4 rules', () => {
	test('request_400_invalid_phone_shows_the_phone_error', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => ({ status: 400, body: { error: 'invalid_phone' } }));
		await page.goto('/');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByRole('alert').filter({ hasText: exactly('휴대폰 번호를 다시 확인해 주세요.') })).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
	});

	test('request_429_without_header_shows_the_short_wait_and_turns_the_button_off', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => ({ status: 429, body: { error: 'too_many_requests' } }));
		await page.goto('/');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText('같은 번호로는 잠시 후에 다시 받아 주세요.', { exact: true })).toBeVisible();
		await expect(requestCode(page)).toBeDisabled();
		await expect(otpField(page)).toHaveCount(0);
	});

	test('request_network_cut_shows_the_27_line_and_stays_on_the_phone_step', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => ({ status: 0, abort: true }));
		await page.goto('/');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByRole('alert').filter({ hasText: exactly(NO_RESPONSE_LINE) })).toBeVisible();
		await expect(phoneField(page)).toBeVisible();
		expect(pathOf(page)).toBe('/');
	});

	test('verify_503_shows_the_could_not_verify_line_and_stays_on_the_code_step', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/verify', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(page.getByText('인증번호 확인이 실패했어요').first()).toBeVisible();
		await expect(otpField(page)).toBeVisible();
		expect(api.loggedIn).toBe(false);
	});

	// 확인 503 규칙(flows 4절 "확인 `503` 규칙" 12-07, 12-09 Q4-184a C, 0:00 줄 Q4-15 B). 본보기: account-delete/delete.e2e.ts
	test('verify_503_shows_the_line_and_a_confirm_again_button_and_keeps_the_code', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		api.on('POST /auth/otp/verify', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(alertExactly(page, VERIFY_503_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toBeVisible();
		await expect(otpField(page)).toHaveValue(api.otp);
		// 아래 주 버튼 "확인"은 없다. "다시 확인"이 유일한 확인 버튼(Q4-184a C)
		await expect(page.getByRole('button', { name: '확인', exact: true })).toHaveCount(0);
		// 자동 재시도 없음
		await page.waitForTimeout(2_500);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
	});

	// 임시, #261에서 시즌 탭으로 바뀜
	test('confirm_again_sends_the_same_phone_and_code_once_without_a_new_text_then_logs_in', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		let fails = 1;
		api.on('POST /auth/otp/verify', () => {
			if (fails <= 0) return undefined;
			fails -= 1;
			return { status: 503, body: { error: 'unavailable' } };
		});
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(confirmAgain(page)).toBeVisible();
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(2);
		const [firstCall, again] = api.callsTo('POST /auth/otp/verify');
		expect(again?.body).toEqual(firstCall?.body);
		expect((again?.body as { code?: unknown }).code).toBe(api.otp);
		// 다시 확인은 문자를 보내지 않는다
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
		// 성공은 평소와 같다: 시트가 닫히고 `/` 코드 화면 + 토스트
		await expect(dialog(page)).toHaveCount(0);
		await expectSignedInCodeScreen(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(2);
	});

	test('confirm_again_503_again_keeps_the_same_state', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/verify', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(2);
		await expect(alertExactly(page, VERIFY_503_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toBeVisible();
		await expect(otpField(page)).toHaveValue(api.otp);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('editing_the_code_after_verify_503_hides_the_line_and_button_without_retrying', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/verify', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(confirmAgain(page)).toBeVisible();
		await otpField(page).press('Backspace');
		await expect(otpField(page)).toHaveValue(api.otp.slice(0, 5));
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
		await page.waitForTimeout(1_500);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('reaching_0_00_after_verify_503_shows_the_expired_line_and_hides_confirm_again', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		api.on('POST /auth/otp/verify', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expect(confirmAgain(page)).toBeVisible();
		// 인증번호 만료 180초(계약 auth). 503은 만료 시각을 바꾸지 않는다
		await page.clock.fastForward(181_000);
		await expect(page.getByText(EXPIRED_LINE, { exact: true })).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});
});
