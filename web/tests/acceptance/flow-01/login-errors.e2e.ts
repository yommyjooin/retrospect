// 로그인 단계의 오류와 기다림: 인증번호 6자리 저절로 확인, 틀림·만료, 다시 받기 60초, 429 문구 고르기, 번호 오류, 닉네임 오류.
// 명세: docs/design/flows.md 4절 "오류", 4-B 닉네임 짓기 분기표, contracts/auth.md, web-client-ui.md 3-3,
// flow-01-entry.md "인증번호 시간과 429", 4-3–4-9, 5-1·5-2.
import { expect, test, type Page } from '@playwright/test';
import { waitMessages } from '../../../src/lib/ui/messages';
import { installApi, type FakeApi } from './fake-api';
import {
	PHONE_DIGITS,
	YARD_PATH,
	alertWith,
	first,
	fixNumber,
	goToOtp,
	hangButton,
	nicknameConfirm,
	nicknameField,
	openWriter,
	otpField,
	paper,
	phoneField,
	phoneLogin,
	requestCode,
	resend,
	statusWith,
	typeOtp,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '눈 오는 날 산책';
type WaitKind = keyof typeof waitMessages;
const retryHeader = (v: string | null): Record<string, string> => (v === null ? {} : { 'retry-after': v });
const KINDS = Object.keys(waitMessages) as WaitKind[];

async function toPhoneStep(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await hangButton(page).click();
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
}

/** 이 종류의 기다림 문구만 보이고 다른 종류는 없다 */
async function expectOnlyWait(page: Page, kind: WaitKind): Promise<void> {
	await expect(page.getByText(waitMessages[kind])).toBeVisible();
	for (const other of KINDS) {
		if (other !== kind) await expect(page.getByText(waitMessages[other])).toHaveCount(0);
	}
	// 시각("오후 5시 41분부터")은 어디에도 쓰지 않는다(12-05)
	expect(await visibleText(page)).not.toMatch(/오전|오후|\d{1,2}\s*시\s*\d{1,2}\s*분/);
}

test.describe('code entry', () => {
	test('code_is_verified_automatically_when_the_sixth_digit_is_typed', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await expect(otpField(page)).toBeFocused();
		await otpField(page).pressSequentially(api.otp.slice(0, 5));
		await page.waitForTimeout(600);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(0);
		await otpField(page).pressSequentially(api.otp.slice(5));
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
	});

	test('code_field_uses_one_time_code_numeric_input', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await expect(otpField(page)).toHaveAttribute('inputmode', 'numeric');
		await expect(phoneField(page)).toHaveCount(0);
	});

	test('wrong_code_shows_one_field_error_and_a_right_code_then_logs_in', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, '000000');
		await expect(alertWith(page)).toBeVisible();
		await expect(otpField(page)).toHaveAttribute('aria-invalid', 'true');
		await otpField(page).fill('');
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
	});

	test('expired_code_message_appears_at_180s_and_differs_from_wrong_code', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, '000000');
		await expect(alertWith(page)).toBeVisible();
		const wrong = (await alertWith(page).first().innerText()).trim();
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		await page.clock.fastForward(178_000);
		await page.clock.runFor(500);
		await expect(alertWith(page).first()).toHaveText(wrong);
		await page.clock.fastForward(2_000);
		await expect(alertWith(page).first()).not.toHaveText(wrong);
		await expect(alertWith(page).first()).toHaveText(/\S/);
	});

	test('resend_is_off_for_60_seconds_then_requests_a_new_code', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await expect(resend(page).first()).toBeDisabled();
		await page.clock.fastForward(58_000);
		await page.clock.runFor(500);
		await expect(resend(page).first()).toBeDisabled();
		await page.clock.fastForward(2_000);
		await expect(resend(page).first()).toBeEnabled();
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
	});

	test('fix_number_returns_to_the_phone_step', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await fixNumber(page).first().click();
		await expect(phoneField(page)).toBeVisible();
	});
});

test.describe('wait after 429 on requesting a code', () => {
	const cases: [string, string | null, WaitKind][] = [
		['ra_1', '1', 'short'],
		['ra_42', '42', 'short'],
		['ra_60', '60', 'short'],
		['ra_61', '61', 'hour'],
		['ra_3600', '3600', 'hour'],
		['ra_3601', '3601', 'day'],
		['ra_86400', '86400', 'day'],
		['no_header', null, 'short']
	];
	for (const [id, retryAfter, kind] of cases) {
		test(`request_429_${id}_shows_${kind}_wait_and_turns_the_button_off`, async ({ page }) => {
			const api = await installApi(page);
			api.on('POST /auth/otp/request', () => ({
				status: 429,
				body: { error: 'too_many_requests' },
				headers: retryHeader(retryAfter)
			}));
			await toPhoneStep(page);
			await phoneField(page).pressSequentially(PHONE_DIGITS);
			await requestCode(page).click();
			await expectOnlyWait(page, kind);
			await expect(requestCode(page)).toBeDisabled();
			await expect(otpField(page)).toHaveCount(0);
		});
	}

	for (const [id, retryAfter] of [
		['short', '42'],
		['hour', '1800']
	] as const) {
		test(`request_429_${id}_wait_turns_the_button_back_on_when_the_number_is_changed`, async ({ page }) => {
			const api = await installApi(page);
			api.on('POST /auth/otp/request', () => ({
				status: 429,
				body: { error: 'too_many_requests' },
				headers: { 'retry-after': retryAfter }
			}));
			await toPhoneStep(page);
			await phoneField(page).pressSequentially(PHONE_DIGITS);
			await requestCode(page).click();
			await expect(requestCode(page)).toBeDisabled();
			await phoneField(page).press('Backspace');
			await phoneField(page).pressSequentially('9');
			await expect(requestCode(page)).toBeEnabled();
		});
	}

	test('short_wait_counts_down_in_the_button_label', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '42' }
		}));
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(requestCode(page)).toHaveAccessibleName(/0:4[12]/);
	});

	test('wait_message_is_a_status_not_a_red_alert_for_long_limits', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '3000' }
		}));
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(statusWith(page, waitMessages.hour)).toBeVisible();
		await expect(page.getByRole('alert').filter({ hasText: waitMessages.hour })).toHaveCount(0);
	});
});

test.describe('lock after 429 on verifying a code', () => {
	for (const [id, retryAfter] of [
		['ra_30', '30'],
		['ra_3600', '3600'],
		['no_header', null]
	] as const) {
		test(`verify_429_${id}_shows_locked_wait_and_leaves_only_fix_number`, async ({ page }) => {
			const api = await installApi(page);
			api.on('POST /auth/otp/verify', () => ({
				status: 429,
				body: { error: 'too_many_requests' },
				headers: retryHeader(retryAfter)
			}));
			await page.goto(YARD_PATH);
			await openWriter(page, first());
			await paper(page).pressSequentially(BODY);
			await goToOtp(page);
			await typeOtp(page, api.otp);
			await expectOnlyWait(page, 'locked');
			await expect(resend(page).first()).toBeDisabled();
			await expect(fixNumber(page).first()).toBeVisible();
			await expect(fixNumber(page).first()).toBeEnabled();
		});
	}
});

test.describe('phone errors', () => {
	test('server_invalid_phone_shows_an_error_under_the_phone_field', async ({ page }) => {
		const api: FakeApi = await installApi(page);
		api.on('POST /auth/otp/request', () => ({
			status: 400,
			body: { error: 'invalid_phone' }
		}));
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(alertWith(page)).toBeVisible();
		await expect(phoneField(page)).toHaveAttribute('aria-invalid', 'true');
		await expect(otpField(page)).toHaveCount(0);
	});

	test('landline_number_shows_an_error_and_does_not_reach_the_code_step', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially('0212345678');
		await requestCode(page).click();
		await expect(alertWith(page)).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
	});

	test('phone_field_uses_tel_input_and_autofocus', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		await expect(phoneField(page)).toBeFocused();
		await expect(phoneField(page)).toHaveAttribute('type', 'tel');
		await expect(phoneField(page)).toHaveAttribute('autocomplete', 'tel');
		expect(await phoneField(page).evaluate((el) => el.hasAttribute('maxlength'))).toBe(false);
	});
});

test.describe('nickname errors', () => {
	async function toNickname(page: Page, api: FakeApi): Promise<void> {
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
	}

	test('empty_nickname_shows_an_error_and_sends_nothing', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNickname(page, api);
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true');
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		expect(api.mine).toHaveLength(0);
	});

	test('blocked_nickname_shows_an_error_and_nothing_is_hung', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /me/profile', () => ({
			status: 400,
			body: { error: 'invalid_nickname' }
		}));
		await toNickname(page, api);
		await nicknameField(page).fill('운영자');
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toBeVisible();
		await expect(nicknameField(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true');
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.mine).toHaveLength(0);
	});

	test('taken_nickname_shows_suggestions_and_a_picked_one_fills_the_field_without_hanging', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true, takenNicknames: ['털실'] });
		await toNickname(page, api);
		await nicknameField(page).fill('털실');
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toBeVisible();
		const group = page.getByRole('group', { name: '닉네임 제안' });
		await expect(group).toBeVisible();
		const chips = group.getByRole('button');
		const n = await chips.count();
		expect(n).toBeGreaterThanOrEqual(2);
		expect(n).toBeLessThanOrEqual(3);
		const pick = (await chips.first().innerText()).trim();
		expect(pick).not.toBe('');
		const savesBefore = api.callsTo('POST /me/profile').length;
		await chips.first().click();
		await expect(nicknameField(page)).toHaveValue(pick);
		await page.waitForTimeout(300);
		expect(api.callsTo('POST /me/profile')).toHaveLength(savesBefore);
		expect(api.mine).toHaveLength(0);
		await nicknameConfirm(page).click();
		await expect(statusWith(page, /^남겼어요$/)).toBeVisible();
		expect(api.nickname).toBe(pick);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
	});

	test('nickname_field_is_limited_to_20_characters', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNickname(page, api);
		await nicknameField(page).pressSequentially('가'.repeat(21));
		expect([...(await nicknameField(page).inputValue())]).toHaveLength(20);
	});
});
