// 로그인 단계의 오류와 기다림: 인증번호 6자리 저절로 확인, 틀림·만료, 다시 받기(0:00 뒤에만, 12-11 #290), 머리 ←(번호 입력으로),
// 429 문구와 기다림 길이, 번호 오류, 닉네임 오류.
// #290 명세: docs/design/flows/04-login.md 화면 순서 3·"다시 받기와 머리 ←"(두 표), 시안 design/current/otp-header-back-1214.md,
// 문구 docs/content/otp-header-back-copy.md(← 읽는 이름 "번호 입력으로 돌아가기"). ❓Q4-290c는 추천 A, Q4-290b는 B(12-15 #368: ← 뒤 번호 칸 비움)를 따른다.
// 명세: docs/design/flows.md 4절 "오류", 4-B 닉네임 짓기 분기표, contracts/auth.md, web-client-ui.md 3-3,
// flow-01-entry.md "인증번호 시간과 429"·"429·잠금 길이"(12-06 8차 17·18, 9차 19·20, 시안 waitLen·limitText), 4-3–4-9, 5-1·5-2,
// 로그인 단계 끊김 27·그 밖 28(12-07 2차, flow-01-entry.md "문구" 번호 없는 줄).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from './fake-api';
import { MODS } from './modifiers';
import { expectOtpHeadBack } from '../flow-04/pixel-icon';
import {
	EXPIRED_LINE,
	NO_RESPONSE_LINE,
	OLD_CUT_LINE,
	PHONE_DIGITS,
	SERVER_LINE,
	YARD_PATH,
	alertExactly,
	alertWith,
	backToPhone,
	expectResendHidden,
	expectResendShown,
	first,
	fixNumber,
	fixNumberText,
	goToOtp,
	leaveButton,
	nicknameConfirm,
	nicknameField,
	openWriter,
	otpField,
	paper,
	phoneField,
	phoneLogin,
	requestCode,
	resend,
	sheetClose,
	statusWith,
	typeOtp,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '눈 오는 날 산책';
const retryHeader = (v: string | null): Record<string, string> => (v === null ? {} : { 'retry-after': v });

// 정한 문구(12-06 8차 17·18, 9차 19·20). {N}은 Retry-After 길이: 61–3600초와 잠금은 5분 단위 올림(5–60, 60분이면 "1시간쯤"),
// 받기 요청 3601초 이상은 시간 단위 올림(2–24).
const SHORT = '같은 번호로는 잠시 후에 다시 받아 주세요.';
/** 다시 받기 버튼 이름(꺼진 "다시 받기 0:42"·켜진 "인증번호 다시 받기" 모두) */
const RESEND_NAME_RE = /다시 받기/;
const hourText = (len: string) => `인증번호를 여러 번 받아서, ${len} 뒤에 다시 해 주세요.`;
const dayText = (len: string) => `하루에 받을 수 있는 만큼 받아서, ${len} 뒤에 다시 해 주세요.`;
const lockText = (len: string) => `인증번호가 여러 번 맞지 않아서, 이 번호로는 ${len} 뒤에 다시 해 주세요.`;
/** 네 종류 문장의 머리. 보여야 하는 것 말고는 화면에 없어야 한다 */
const WAIT_HEADS = [
	'같은 번호로는 잠시 후에',
	'인증번호를 여러 번 받아서',
	'하루에 받을 수 있는 만큼',
	'인증번호가 여러 번 맞지 않아서'
];

async function toPhoneStep(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await leaveButton(page).click();
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
}

/** 이 기다림 문장만 보이고 다른 종류는 없다. 문장은 정확히 같아야 한다(글자 하나 다르면 실패) */
async function expectOnlyWait(page: Page, text: string | RegExp): Promise<void> {
	await expect(page.getByText(text, { exact: true })).toBeVisible();
	const shown = await visibleText(page);
	const expected = typeof text === 'string' ? text : '';
	for (const head of WAIT_HEADS) {
		if (typeof text === 'string' ? !expected.startsWith(head) : !text.source.includes(head)) {
			expect(shown, `다른 기다림 문장 "${head}…"`).not.toContain(head);
		}
	}
	// "60분쯤"은 쓰지 않는다(60분이면 "1시간쯤", 9차 18·20)
	expect(shown).not.toContain('60분쯤');
	// 시각("오후 5시 41분부터")은 어디에도 쓰지 않는다(12-05)
	expect(shown).not.toMatch(/오전|오후|\d{1,2}\s*시\s*\d{1,2}\s*분/);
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
		await expect(alertWith(page)).toHaveText('문자로 온 인증번호와 같은지 다시 확인해 주세요.');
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
		// 12-06 8차 15
		await expect(alertWith(page).first()).toHaveText('인증번호를 다시 받아 주세요.');
	});

});

// --- 12-11 #290: 다시 받기는 남은 시간 0:00 뒤에만, "번호 고치기" 대신 머리 ← ---
// 대표 결정 원문(12-11): "(b) 남은 시간 3:00이 끝난 뒤다. 그 전에는 보이지 않는다. 서버 계약(60초 간격)은 그대로 둔다(화면이 더 늦게 보일 뿐)."
// 시계: page.clock.install 뒤 fastForward로 당긴다(실제 시간도 조금 흐르므로 경계는 0.5–1.5초 띄워 본다. 180초 경계는 기존 만료 테스트와 같은 방식).
const CODE_TITLE = '문자로 온 6자리를 적어 주세요';

async function toOtpWithClock(page: Page, opts: Parameters<typeof installApi>[1] = {}): Promise<FakeApi> {
	await page.clock.install();
	const api = await installApi(page, opts);
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await goToOtp(page);
	return api;
}

test.describe('resend appears only after 0:00 (12-11 #290)', () => {
	test('resend_is_hidden_at_2_59_and_still_hidden_at_1_59_after_the_server_interval', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.runFor(1_000);
		await expectResendHidden(page, '2:59');
		// 서버의 다시 받기 간격 60초(resend_after 60)가 지나도 화면은 숨긴 채다
		await page.clock.fastForward(60_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '1:59');
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('resend_is_still_hidden_just_before_0_00', async ({ page }) => {
		await toOtpWithClock(page);
		await page.clock.fastForward(178_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '0:01');
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
	});

	test('at_0_00_resend_appears_enabled_together_with_the_field_error', async ({ page }) => {
		await toOtpWithClock(page);
		await page.clock.fastForward(178_000);
		await page.clock.runFor(500);
		await expect(resend(page)).toHaveCount(0);
		await page.clock.fastForward(2_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expectResendShown(page, '0:00');
		// 꺼진 모양으로 먼저 나타났다 켜지는 것이 아니라 바로 누를 수 있다
		await expect(page.getByRole('button', { name: RESEND_NAME_RE })).toHaveCount(1);
	});

	test('pressing_resend_at_0_00_requests_once_empties_the_field_and_hides_resend_again', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await otpField(page).pressSequentially('123');
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(otpField(page)).toHaveValue('');
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await expect(otpField(page)).toBeFocused();
		// 12-06 8차 22
		await expect(statusWith(page, '인증번호를 다시 보냈어요')).toBeVisible();
		await expectResendHidden(page, '다시 받은 뒤');
	});

	test('after_resend_the_three_minutes_count_from_the_start_and_resend_stays_hidden_until_the_next_0_00', async ({
		page
	}) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		// 응답을 처리한 뒤부터 센다(토스트가 뜬 때)
		await expect(statusWith(page, '인증번호를 다시 보냈어요')).toBeVisible();
		await page.clock.fastForward(61_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '다시 받고 61초');
		await page.clock.fastForward(116_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '다시 받고 178초');
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await page.clock.fastForward(2_500);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expectResendShown(page, '두 번째 0:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});

	test('resend_pressed_twice_quickly_sends_one_request', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.on('POST /auth/otp/request', () => ({
			status: 202,
			body: { expires_in: 180, resend_after: 60 },
			delayMs: 800
		}));
		await resend(page)
			.first()
			.evaluate((el) => {
				(el as HTMLButtonElement).click();
				(el as HTMLButtonElement).click();
			});
		await page.waitForTimeout(1_500);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});

	// ❓Q4-290c 추천 A: 다시 받기가 보인 뒤의 429는 숨기지 않고 꺼진 채 보인다(429 표 그대로)
	test('short_429_on_resend_after_0_00_keeps_resend_visible_but_off_then_on_again', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.on('POST /auth/otp/request', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '42' }
		}));
		await resend(page).first().click();
		await expect(page.getByText(SHORT, { exact: true })).toBeVisible();
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
		api.overrides.delete('POST /auth/otp/request');
		await page.clock.fastForward(43_000);
		await page.clock.runFor(1_000);
		await expect(resend(page).first()).toBeEnabled();
	});

	test('long_429_on_resend_after_0_00_keeps_resend_visible_but_off', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		api.on('POST /auth/otp/request', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '1800' }
		}));
		await resend(page).first().click();
		await expect(page.getByText(hourText('30분쯤'), { exact: true })).toBeVisible();
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
		await expect(backToPhone(page)).toBeEnabled();
	});
});

test.describe('head back instead of fix number (12-11 #290)', () => {
	test('code_step_has_no_fix_number_button_link_or_text', async ({ page }) => {
		await toOtpWithClock(page);
		await expect(fixNumber(page)).toHaveCount(0);
		await expect(fixNumberText(page)).toHaveCount(0);
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expect(fixNumber(page)).toHaveCount(0);
		await expect(fixNumberText(page)).toHaveCount(0);
	});

	test('code_step_head_back_is_the_pixel_back_icon_left_above_the_title_and_the_close_stays', async ({ page }) => {
		await toOtpWithClock(page);
		await expect(backToPhone(page)).toBeVisible();
		await expectOtpHeadBack(backToPhone(page), page.getByText(CODE_TITLE, { exact: true }), '로그인 시트 인증번호 ←');
		// 닫기 ×는 그대로 있다(flows 4 화면 순서 3 "머리 ←")
		await expect(sheetClose(page)).toBeVisible();
	});

	test('head_back_returns_to_the_phone_step_in_the_same_open_sheet_with_an_empty_focused_number_field', async ({
		page
	}) => {
		const api = await toOtpWithClock(page);
		await otpField(page).pressSequentially('12');
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
		await expect(sheetClose(page)).toBeVisible();
		await expect(paper(page)).toHaveValue(BODY);
		// Q4-290b B(대표 결정 12-15 #368 "b 비운다"): 번호 칸은 비어 있고 포커스는 번호 칸
		await expect(phoneField(page)).toHaveValue('');
		await expect(phoneField(page)).toBeFocused();
		// 번호 입력은 첫 단계라 ← 가 없다(시안 A3)
		await expect(backToPhone(page)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(0);
	});

	test('same_number_again_within_three_minutes_returns_without_a_request_and_keeps_the_remaining_time', async ({
		page
	}) => {
		const api = await toOtpWithClock(page);
		await otpField(page).pressSequentially('12');
		await page.clock.fastForward(100_000);
		await backToPhone(page).click();
		await expect(phoneField(page)).toHaveValue('');
		// 번호 칸이 비어 있으니(12-15 #368) 같은 번호를 다시 적는다
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
		await expect(otpField(page)).toHaveValue('');
		await expectResendHidden(page, '같은 번호로 돌아옴');
		// 남은 시간 그대로: 처음 받은 때부터 180초에 0:00(새 3:00이 아니다)
		await page.clock.fastForward(77_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await page.clock.fastForward(4_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expectResendShown(page, '처음 받은 때부터 0:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('same_number_again_after_0_00_requests_a_new_code', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toHaveValue('');
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(otpField(page)).toBeVisible();
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await expectResendHidden(page, '새로 받음');
	});

	test('another_number_after_head_back_sends_a_new_request_for_that_number', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(30_000);
		await backToPhone(page).click();
		await expect(phoneField(page)).toHaveValue('');
		await phoneField(page).pressSequentially('01098765432');
		await requestCode(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		const [a, b] = api.callsTo('POST /auth/otp/request');
		const phoneOf = (c: typeof a) => {
			const v = (c?.body as { phone?: unknown } | null)?.phone;
			return typeof v === 'string' ? v.replace(/\D/g, '') : '';
		};
		expect(phoneOf(a)).toMatch(/1012345678$/);
		expect(phoneOf(b)).toMatch(/1098765432$/);
		await expect(otpField(page)).toBeVisible();
		await expectResendHidden(page, '다른 번호');
		// 새 번호의 3:00은 새로 센다: 앞 번호의 0:00(지금부터 150초)에 끝나지 않는다
		await page.clock.fastForward(160_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
	});
});

test.describe('wait after 429 on requesting a code', () => {
	const cases: [string, string | null, string, string][] = [
		['ra_1', '1', 'short', SHORT],
		['ra_42', '42', 'short', SHORT],
		['ra_60', '60', 'short', SHORT],
		['ra_61', '61', 'five_minutes', hourText('5분쯤')],
		['ra_300', '300', 'five_minutes', hourText('5분쯤')],
		['ra_301', '301', 'ten_minutes', hourText('10분쯤')],
		['ra_1500', '1500', 'twenty_five_minutes', hourText('25분쯤')],
		['ra_3299', '3299', 'fifty_five_minutes', hourText('55분쯤')],
		['ra_3301', '3301', 'one_hour', hourText('1시간쯤')],
		['ra_3600', '3600', 'one_hour', hourText('1시간쯤')],
		['ra_3601', '3601', 'two_hours_daily', dayText('2시간쯤')],
		['ra_7200', '7200', 'two_hours_daily', dayText('2시간쯤')],
		['ra_7201', '7201', 'three_hours_daily', dayText('3시간쯤')],
		['ra_30000', '30000', 'nine_hours_daily', dayText('9시간쯤')],
		['ra_86400', '86400', 'twenty_four_hours_daily', dayText('24시간쯤')],
		['ra_90000', '90000', 'twenty_four_hours_daily', dayText('24시간쯤')],
		['no_header', null, 'short', SHORT]
	];
	for (const [id, retryAfter, kind, text] of cases) {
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
			await expectOnlyWait(page, text);
			await expect(requestCode(page)).toBeDisabled();
			await expect(otpField(page)).toHaveCount(0);
		});
	}

	for (const [id, retryAfter, text] of [
		['short', '42', SHORT],
		['hour', '1800', hourText('30분쯤')]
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
			// 받는 중에도 버튼은 꺼져 있으므로, 기다림 문장이 보인 뒤(429 처리 뒤)에 꺼짐을 본다
			await expectOnlyWait(page, text);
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
		// 3000초 → 5분 단위 올림 50분
		await expect(statusWith(page, hourText('50분쯤'))).toBeVisible();
		await expect(page.getByRole('alert').filter({ hasText: hourText('50분쯤') })).toHaveCount(0);
	});
});

test.describe('lock after 429 on verifying a code', () => {
	for (const [id, retryAfter, text] of [
		['ra_30', '30', lockText('5분쯤')],
		['ra_700', '700', lockText('15분쯤')],
		['ra_3000', '3000', lockText('50분쯤')],
		['ra_3600', '3600', lockText('1시간쯤')],
		['ra_7200', '7200', lockText('1시간쯤')],
		['no_header', null, /^인증번호가 여러 번 맞지 않아서, 이 번호로는 (\d+분쯤|1시간쯤) 뒤에 다시 해 주세요\.$/]
	] as const) {
		test(`verify_429_${id}_shows_locked_wait_keeps_resend_hidden_and_leaves_only_the_head_back`, async ({ page }) => {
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
			await expectOnlyWait(page, text);
			// 0:00 전이면 다시 받기 숨김 그대로. 누를 수 있는 것은 머리 ←뿐(flows 4 "다시 받기" 표 확인 429 줄, 12-11 #290)
			await expect(resend(page)).toHaveCount(0);
			await expect(backToPhone(page)).toBeVisible();
			await expect(backToPhone(page)).toBeEnabled();
			await expect(fixNumber(page)).toHaveCount(0);
		});
	}

	// ❓Q4-290c와 같은 기준(추천 A): 잠금 중 0:00이 되면 다시 받기는 꺼진 채 보인다
	test('verify_429_lock_then_0_00_shows_resend_visible_but_off', async ({ page }) => {
		const api = await toOtpWithClock(page);
		api.on('POST /auth/otp/verify', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '3000' }
		}));
		await typeOtp(page, api.otp);
		await expectOnlyWait(page, lockText('50분쯤'));
		await expect(resend(page)).toHaveCount(0);
		await page.clock.fastForward(181_000);
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
		await expect(backToPhone(page)).toBeEnabled();
	});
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
		await expect(alertWith(page)).toHaveText('휴대폰 번호를 다시 확인해 주세요.');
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
		// 저장 버튼은 닉네임이 빈 칸이어도 켜져 있다(얼굴이 있을 때, 12-06 12차 face-policy). 누르면 칸 오류
		await expect(nicknameConfirm(page)).toBeEnabled();
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toHaveText('닉네임을 적어 주세요.');
		await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true');
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		expect(api.mine).toHaveLength(0);
	});

	test('blocked_nickname_shows_an_error_and_nothing_is_left', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /me/profile', () => ({
			status: 400,
			body: { error: 'invalid_nickname' }
		}));
		await toNickname(page, api);
		await nicknameField(page).fill('운영자');
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toHaveText('쓸 수 없는 닉네임이라, 다른 닉네임을 지어 주세요.');
		await expect(nicknameField(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true');
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.mine).toHaveLength(0);
	});

	test('taken_nickname_shows_suggestions_and_a_picked_one_fills_the_field_without_leaving', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true, takenNicknames: ['털실'] });
		await toNickname(page, api);
		await nicknameField(page).fill('털실');
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toHaveText(
			'이미 있는 닉네임이라, 아래에서 고르거나 다른 닉네임을 지어 주세요.'
		);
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
		// 제안 = 꾸밈말(시안 MODS 155개) + 띄어쓰기 + 닉네임(flow-01-entry.md "꾸밈말")
		expect(pick.endsWith(' 털실'), pick).toBe(true);
		expect(MODS).toContain(pick.slice(0, -' 털실'.length));
	});

	test('nickname_field_is_limited_to_20_characters', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNickname(page, api);
		await nicknameField(page).pressSequentially('가'.repeat(21));
		expect([...(await nicknameField(page).inputValue())]).toHaveLength(20);
	});
});

// 로그인 단계 요청이 끊기거나(27) 그 밖 오류(28): 칸 아래 한 문장 그대로(12-07 2차, flow-01-entry.md "문구").
// 옛 임시 문구 "연결이 잠깐 끊겼어요"는 쓰지 않는다. 닉네임 단계(POST /me/profile)는 profile.e2e.ts "saving errors"가 본다.
// 받기 요청 503은 인증번호 화면으로 넘어가고(12-06 12차), 확인 요청 503은 12-07 1차 문장이 우선이라 여기서 보지 않는다.
const VERIFY_503_LINE = '인증번호 확인이 실패했어요';

test.describe('connection errors on login steps', () => {
	async function expectOnlyLine(page: Page, line: string): Promise<void> {
		await expect(alertExactly(page, line)).toBeVisible();
		const shown = await visibleText(page);
		expect(shown).not.toContain(OLD_CUT_LINE);
		expect(shown).not.toContain(line === SERVER_LINE ? NO_RESPONSE_LINE : SERVER_LINE);
		// 문자 발송 실패(21)·확인 503(12-07 1차)·틀림(14) 문장이 아니다
		expect(shown).not.toContain('문자 보내기가 실패했어요');
		expect(shown).not.toContain(VERIFY_503_LINE);
		expect(shown).not.toContain('문자로 온 인증번호와 같은지');
	}

	for (const [id, reply, line] of [
		['network_cut', { status: 0, abort: true }, NO_RESPONSE_LINE],
		['internal_500', { status: 500, body: { error: 'internal' } }, SERVER_LINE]
	] as const) {
		test(`request_code_${id}_shows_the_${line === SERVER_LINE ? '28' : '27'}_line_under_the_phone_field`, async ({
			page
		}) => {
			const api = await installApi(page);
			api.on('POST /auth/otp/request', () => reply);
			await toPhoneStep(page);
			await phoneField(page).pressSequentially(PHONE_DIGITS);
			await requestCode(page).click();
			await expectOnlyLine(page, line);
			// 번호 화면에 머문다(503과 달리 인증번호 화면으로 넘어가지 않는다)
			await expect(otpField(page)).toHaveCount(0);
			await expect(phoneField(page)).toBeVisible();
			await expect(requestCode(page)).toBeEnabled();
		});
	}

	for (const [id, reply, line] of [
		['network_cut', { status: 0, abort: true }, NO_RESPONSE_LINE],
		['internal_500', { status: 500, body: { error: 'internal' } }, SERVER_LINE]
	] as const) {
		test(`verify_code_${id}_shows_the_${line === SERVER_LINE ? '28' : '27'}_line_under_the_code_field`, async ({
			page
		}) => {
			const api = await installApi(page, { isNewUser: true });
			api.on('POST /auth/otp/verify', () => reply);
			await page.goto(YARD_PATH);
			await openWriter(page, first());
			await paper(page).pressSequentially(BODY);
			await goToOtp(page);
			await typeOtp(page, api.otp);
			await expectOnlyLine(page, line);
			await expect(otpField(page)).toBeVisible();
			await expect(nicknameField(page)).toHaveCount(0);
		});
	}

	test('resend_network_cut_shows_the_27_line_on_the_code_step', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await page.clock.fastForward(181_000);
		await expect(resend(page).first()).toBeEnabled();
		api.on('POST /auth/otp/request', () => ({ status: 0, abort: true }));
		await resend(page).first().click();
		await expectOnlyLine(page, NO_RESPONSE_LINE);
		await expect(statusWith(page, '인증번호를 다시 보냈어요')).toHaveCount(0);
		await expect(otpField(page)).toBeVisible();
		// 다시 받기 보임 그대로(flows 4 "다시 받기" 표 네트워크 끊김 줄)
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeEnabled();
	});
});
