// 로그인 503(이슈 #188 할 일 1·2): 문자 발송 실패(`POST /auth/otp/request` 503) → 인증번호 화면으로 넘어감,
// 확인 실패(`POST /auth/otp/verify` 503) → 칸 값 그대로 + 칸 아래 문장 + "다시 확인"(누를 때만).
// 명세: docs/design/flows/04-login.md 화면 순서 2·3, "`503` 받기 규칙"(12-06 12차), "확인 `503` 규칙"(12-07, 12-09 Q4-184a C, Q4-15 B),
// 분기표 209–213줄, 오류 표 238·239줄. 다시 확인 → 네트워크 끊김 줄(대표 결정 2026-12-10). design/current/flow-01-entry.md 4-2F·4-6V, "확인 `503`의 '다시 확인' 버튼", 문구 21·50·51.
// 인증번호 화면에 아래 주 버튼 "확인"이 없다(12-09 Q4-184a C)는 모든 상태에서 본다.
// 12-11 #290: 상황 문구 줄 끝 "· 번호 고치기"는 없고 머리 ←("번호 입력으로 돌아가기")가 번호 입력으로 간다. 받기 503 뒤에도
// 다시 받기는 0:00까지 숨긴다(❓Q4-290a 추천 A, flows 4 "`503` 받기 규칙" 다시 받기 줄).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type Call, type FakeApi, type Reply } from './fake-api';
import {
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
/** 가린 번호(PHONE_DIGITS 01012345678) */
const MASKED = '010-****-5678';
/** 문구 21(12-06 12차 B): 받기 503 뒤 상황 문구 줄. 뒤의 " · 번호 고치기"는 12-11 #290으로 없앴다 */
const COULD_NOT_SEND = `${MASKED}로 문자를 보내지 못했을 수 있어요`;
/** 평소 상황 문구 줄(flows 4 화면 순서 3) */
const SENT = `${MASKED}로 보냈어요`;
/** 12-06 8차 21 옛 문장(12차가 덮음). 어디에도 없다 */
const OLD_21 = '문자를 보내지 못해서';
/** 문구 50(12-07 1차 1-B, 글자는 대표 2026-12-10) */
const VERIFY_503_LINE = '인증번호 확인이 실패했어요. 잠시 뒤에 다시 시도해 주세요.';
/** 12-06 8차 15: 0:00 줄 */
const EXPIRED_LINE = '인증번호를 다시 받아 주세요.';
/** 12-06 8차 14: invalid_code */
const WRONG_LINE = '문자로 온 인증번호와 같은지 다시 확인해 주세요.';
const UNAVAILABLE = { status: 503, body: { error: 'unavailable' } };

/** 문구 51: "다시 확인"(보조 버튼, 칸 아래) */
const confirmAgain = (p: Page) => p.getByRole('button', { name: '다시 확인', exact: true });
/** 아래 주 버튼 "확인"(12-09 Q4-184a C로 없음) */
const bottomConfirm = (p: Page) => p.getByRole('button', { name: '확인', exact: true });

async function toPhoneStep(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await leaveButton(page).click();
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
}

/** 번호를 적고 "인증번호 받기"를 누른다(받기 요청은 테스트가 정한 응답) */
async function requestWith503(page: Page, api: FakeApi): Promise<void> {
	api.on('POST /auth/otp/request', () => UNAVAILABLE);
	await toPhoneStep(page);
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
}

/** 받기 503 뒤 인증번호 화면: 칸 열림, 상황 문구 줄 21, 꼬리표 없음, 아래 "확인" 없음 */
async function expectCouldNotSendStep(page: Page): Promise<void> {
	await expect(otpField(page)).toBeVisible();
	await expect(otpField(page)).toBeEditable();
	await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
	await expect(backToPhone(page)).toBeVisible();
	await expect(fixNumber(page)).toHaveCount(0);
	await expect(fixNumberText(page)).toHaveCount(0);
	await expect(page.getByText(SENT)).toHaveCount(0);
	await expect(alertWith(page)).toHaveCount(0);
	await expect(bottomConfirm(page)).toHaveCount(0);
	const shown = await visibleText(page);
	expect(shown).not.toContain(OLD_21);
	expect(shown).not.toContain(SERVER_LINE);
}

/** 확인 503 뒤 상태: 칸 값 그대로(틀림 표시 없음), 문구 50 한 문장, "다시 확인" 하나, 아래 "확인" 없음, 인증번호 화면에 머묾 */
async function expectVerify503State(page: Page, code: string): Promise<void> {
	await expect(alertExactly(page, VERIFY_503_LINE)).toBeVisible();
	await expect(otpField(page)).toHaveValue(code);
	await expect(otpField(page)).not.toHaveAttribute('aria-invalid', 'true');
	await expect(confirmAgain(page)).toHaveCount(1);
	await expect(confirmAgain(page)).toBeVisible();
	await expect(confirmAgain(page)).toBeEnabled();
	await expect(bottomConfirm(page)).toHaveCount(0);
	await expect(nicknameField(page)).toHaveCount(0);
	// 일반 실패 문장(28)·틀림(14) 문장이 따로 있지 않다(문구 50은 28을 품으므로 정확히 같은 알림만 센다)
	await expect(alertExactly(page, SERVER_LINE)).toHaveCount(0);
	expect(await visibleText(page)).not.toContain(WRONG_LINE);
}

/** 확인 503 한 번 뒤로 가는 흐름(받기는 202) */
async function toVerify503(page: Page, api: FakeApi, failures = 1): Promise<void> {
	let left = failures;
	api.on('POST /auth/otp/verify', () => {
		if (left <= 0) return undefined;
		left -= 1;
		return UNAVAILABLE;
	});
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await goToOtp(page);
	await typeOtp(page, api.otp);
	await expectVerify503State(page, api.otp);
}

const bodyOf = (c: Call | undefined) => c?.body;

test.describe('request code 503 opens the code step', () => {
	test('request_503_moves_to_the_code_step_with_the_could_not_send_line_and_the_head_back', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await expect(otpField(page)).toBeFocused();
		await expect(phoneField(page)).toHaveCount(0);
		// 상황 문구 줄은 문장 하나로 끝난다(뒤에 "· 번호 고치기" 없음, 12-11 #290)
		await expect(page.getByText(/보내지 못했을 수 있어요\s*·/)).toHaveCount(0);
	});

	test('request_503_does_not_retry_by_itself', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await page.waitForTimeout(1_500);
		// 만료 180초(다시 받기가 나타나는 때)를 넘겨도 저절로 받지 않는다
		await page.clock.fastForward(200_000);
		await page.waitForTimeout(500);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('request_503_starts_the_three_minute_timer_and_expires_at_180s_not_before', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await page.clock.fastForward(178_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await page.clock.fastForward(2_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('request_503_keeps_resend_hidden_until_0_00_then_shows_it', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await expectResendHidden(page, '받기 503 직후');
		await page.clock.fastForward(61_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '받기 503 뒤 61초');
		await page.clock.fastForward(116_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '받기 503 뒤 178초');
		await page.clock.fastForward(2_500);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expectResendShown(page, '받기 503 뒤 0:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('late_sms_code_typed_after_request_503_verifies_as_usual', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await typeOtp(page, api.otp);
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
		await expect(nicknameField(page)).toBeVisible();
	});

	test('resend_success_after_request_503_returns_to_the_sent_line', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await page.clock.fastForward(181_000);
		await expect(resend(page).first()).toBeEnabled();
		api.overrides.delete('POST /auth/otp/request');
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(page.getByText(SENT)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
	});

	test('resend_503_at_0_00_shows_the_could_not_send_line_restarts_three_minutes_and_hides_resend', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await expect(page.getByText(SENT)).toBeVisible();
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.on('POST /auth/otp/request', () => UNAVAILABLE);
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expectCouldNotSendStep(page);
		await expect(otpField(page)).toHaveValue('');
		// 다시 받기 503도 다시 숨김(❓Q4-290a 추천 A, flows 4 "다시 받기 → 503" 줄)
		await expectResendHidden(page, '다시 받기 503 직후');
		await page.clock.fastForward(61_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '다시 받기 503 뒤 61초');
		// 3:00을 처음부터 센다
		await page.clock.fastForward(116_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await page.clock.fastForward(2_500);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expectResendShown(page, '다시 받기 503 뒤 0:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});

	test('head_back_after_request_503_returns_to_an_empty_focused_phone_step_and_drops_the_could_not_send_line', async ({ page }) => {
		const api = await installApi(page);
		await requestWith503(page, api);
		await expectCouldNotSendStep(page);
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
		// Q4-290b B(12-15 #368): 번호 칸은 비어 있고 포커스는 번호 칸
		await expect(phoneField(page)).toHaveValue('');
		await expect(phoneField(page)).toBeFocused();
	});
});

test.describe('verify code 503 keeps the code and offers confirm again', () => {
	test('verify_503_keeps_the_code_shows_the_50_line_and_one_confirm_again_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
	});

	test('verify_503_does_not_retry_by_itself', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		await page.waitForTimeout(2_500);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		await expectVerify503State(page, api.otp);
	});

	test('confirm_again_sends_the_same_code_once_and_success_continues_to_naming', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(2);
		const [a, b] = api.callsTo('POST /auth/otp/verify');
		expect(bodyOf(b)).toEqual(bodyOf(a));
		// 다시 확인은 문자를 보내지 않는다
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
		await expect(nicknameField(page)).toBeVisible();
	});

	test('confirm_again_answered_503_again_keeps_the_same_state', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api, 99);
		for (const n of [2, 3]) {
			await confirmAgain(page).click();
			await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(n);
			await expectVerify503State(page, api.otp);
		}
	});

	test('confirm_again_pressed_twice_quickly_sends_one_request', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		api.on('POST /auth/otp/verify', () => ({ ...UNAVAILABLE, delayMs: 800 }));
		await confirmAgain(page).evaluate((el) => {
			(el as HTMLButtonElement).click();
			(el as HTMLButtonElement).click();
		});
		await page.waitForTimeout(1_500);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(2);
	});

	test('editing_the_code_after_verify_503_removes_the_line_and_the_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		await otpField(page).click(); // 포커스는 "다시 확인" 버튼에 있다. 칸을 눌러 고친다
		await otpField(page).press('Backspace');
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(bottomConfirm(page)).toHaveCount(0);
		// 6자리가 다시 차면 평소처럼 저절로 확인한다
		await otpField(page).pressSequentially(api.otp.slice(-1));
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(2);
		await expect(nicknameField(page)).toBeVisible();
	});

	test('resend_after_verify_503_empties_the_field_and_removes_the_line_and_the_button', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		await expect(resend(page)).toHaveCount(0);
		await page.clock.fastForward(181_000);
		await expect(resend(page).first()).toBeEnabled();
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(otpField(page)).toHaveValue('');
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(statusWith(page, '인증번호를 다시 보냈어요')).toBeVisible();
	});

	test('timers_keep_counting_after_verify_503_and_at_0_00_confirm_again_is_hidden', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		// 503은 만료 시각을 바꾸지 않는다: 받은 때부터 180초에 0:00
		await page.clock.fastForward(178_000);
		await page.clock.runFor(500);
		await expect(confirmAgain(page)).toBeVisible();
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await expect(resend(page)).toHaveCount(0);
		await page.clock.fastForward(2_500);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(resend(page).first()).toBeEnabled();
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
	});

	test('confirm_again_answered_invalid_code_shows_the_wrong_code_line_and_hides_the_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		api.on('POST /auth/otp/verify', () => ({
			status: 400,
			body: { error: 'invalid_code' }
		}));
		await confirmAgain(page).click();
		await expect(alertExactly(page, WRONG_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(alertExactly(page, VERIFY_503_LINE)).toHaveCount(0);
	});

	test('confirm_again_answered_429_shows_the_lock_line_and_hides_the_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toVerify503(page, api);
		api.on('POST /auth/otp/verify', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '700' }
		}));
		await confirmAgain(page).click();
		await expect(
			page.getByText('인증번호가 여러 번 맞지 않아서, 이 번호로는 15분쯤 뒤에 다시 해 주세요.', { exact: true })
		).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
	});
});

// 다시 확인 → 네트워크 끊김(flows 4 "확인 `503` 규칙" 표, 대표 결정 2026-12-10, 12-07 2차 27번 따름):
// 화면·칸 값 그대로, 칸 아래 role=alert 한 줄(27번), 토스트 없음, "다시 확인"은 남는다.
// 칸을 고치거나 다시 받으면 줄과 버튼이 사라진다. 503 없이 처음 확인이 끊긴 경우는 login-errors.e2e.ts가 보고, 여기서는
// "다시 확인"이 없는 것만 본다(기존 동작 그대로).
test.describe('confirm again then network cut keeps the code step', () => {
	const CUT: Reply = { status: 0, abort: true };

	/** 확인 503 → "다시 확인"을 눌렀는데 끊김. 끊긴 요청까지 확인 요청은 2번 */
	async function toConfirmAgainCut(page: Page, api: FakeApi): Promise<void> {
		await toVerify503(page, api);
		api.on('POST /auth/otp/verify', () => CUT);
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(2);
	}

	/** 끊김 뒤 상태: 칸 값 그대로, 칸 아래 alert는 27번 한 줄뿐, 토스트·다시 시도 없음, "다시 확인" 하나 남음 */
	async function expectCutState(page: Page, code: string): Promise<void> {
		await expect(alertExactly(page, NO_RESPONSE_LINE)).toBeVisible();
		await expect(alertWith(page)).toHaveCount(1);
		await expect(otpField(page)).toBeVisible();
		await expect(otpField(page)).toHaveValue(code);
		await expect(confirmAgain(page)).toHaveCount(1);
		await expect(confirmAgain(page)).toBeVisible();
		await expect(confirmAgain(page)).toBeEnabled();
		await expect(bottomConfirm(page)).toHaveCount(0);
		await expect(nicknameField(page)).toHaveCount(0);
		// 토스트 없음: 끊김·실패를 말하는 status가 없고, 토스트의 "다시 시도" 버튼도 없다
		await expect(statusWith(page, /\S/).filter({ hasText: /끊|다시 시도|와이파이/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /^다시 시도/ })).toHaveCount(0);
		const shown = await visibleText(page);
		expect(shown).not.toContain(VERIFY_503_LINE);
		expect(shown).not.toContain(SERVER_LINE);
		expect(shown).not.toContain(OLD_CUT_LINE);
		expect(shown).not.toContain(WRONG_LINE);
	}

	test('confirm_again_network_cut_keeps_the_code_and_shows_only_the_27_line_without_a_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toConfirmAgainCut(page, api);
		await expectCutState(page, api.otp);
		// 다시 확인은 문자를 보내지 않고, 끊김 뒤 저절로 다시 보내지 않는다
		await page.waitForTimeout(1_500);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(2);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('confirm_again_after_network_cut_sends_the_same_code_and_success_continues_to_naming', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toConfirmAgainCut(page, api);
		await expectCutState(page, api.otp);
		api.overrides.delete('POST /auth/otp/verify');
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(3);
		const [a, , c] = api.callsTo('POST /auth/otp/verify');
		expect(bodyOf(c)).toEqual(bodyOf(a));
		await expect(nicknameField(page)).toBeVisible();
	});

	test('confirm_again_network_cut_twice_keeps_the_same_state', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toConfirmAgainCut(page, api);
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(3);
		await expectCutState(page, api.otp);
	});

	test('editing_the_code_after_confirm_again_network_cut_removes_the_line_and_the_button', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toConfirmAgainCut(page, api);
		await expectCutState(page, api.otp);
		await otpField(page).click(); // 포커스는 "다시 확인" 버튼에 있다. 칸을 눌러 고친다
		await otpField(page).press('Backspace');
		await expect(alertExactly(page, NO_RESPONSE_LINE)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(bottomConfirm(page)).toHaveCount(0);
	});

	test('resend_after_confirm_again_network_cut_empties_the_field_and_removes_the_line_and_the_button', async ({ page }) => {
		await page.clock.install();
		const api = await installApi(page, { isNewUser: true });
		await toConfirmAgainCut(page, api);
		await expectCutState(page, api.otp);
		await page.clock.fastForward(181_000);
		await expect(resend(page).first()).toBeEnabled();
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(otpField(page)).toHaveValue('');
		await expect(alertExactly(page, NO_RESPONSE_LINE)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
	});

	test('verify_network_cut_without_a_prior_503_does_not_show_confirm_again', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /auth/otp/verify', () => CUT);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(alertExactly(page, NO_RESPONSE_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(bottomConfirm(page)).toHaveCount(0);
	});
});

test.describe('code step has no bottom confirm button', () => {
	test('code_step_has_no_confirm_button_before_typing_and_with_five_digits', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await expect(bottomConfirm(page)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
		await typeOtp(page, api.otp.slice(0, 5));
		await expect(bottomConfirm(page)).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
	});

	test('confirm_again_does_not_appear_after_a_500_or_a_wrong_code', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		let n = 0;
		api.on('POST /auth/otp/verify', () => {
			n += 1;
			return n === 1 ? { status: 500, body: { error: 'internal' } } : { status: 400, body: { error: 'invalid_code' } };
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(alertExactly(page, SERVER_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
		await otpField(page).fill('');
		await typeOtp(page, '000000');
		await expect(alertExactly(page, WRONG_LINE)).toBeVisible();
		await expect(confirmAgain(page)).toHaveCount(0);
		await expect(bottomConfirm(page)).toHaveCount(0);
	});
});
