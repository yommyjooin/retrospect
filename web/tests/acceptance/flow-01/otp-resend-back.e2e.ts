// 로그인 시트 인증번호 단계: 다시 받기와 머리 ←의 남은 줄(#362 2번, #379).
// 명세: docs/design/flows/04-login.md 화면 순서 3, "다시 받기와 머리 ←"(다시 받기 표·머리 ← 표·"요청 중 ←의 결과" 표),
// Q4-12 C(받은 기록은 페이지 메모리에만, 12-10 #207 20 A), Q4-16, Q4-362a(정함 12-15 대표 B), 4절 오류 표 "네트워크 끊김",
// 문구 docs/content/otp-header-back-copy.md(← 이름 "번호 입력으로 돌아가기"). 계약 contracts/auth.md.
// #379 구현 전 실패 예상: "code is not verified after 0:00"와 "lock at 0:00 (Q4-362a B)" 묶음.
import { expect, test, type Page } from '@playwright/test';
import { installClock } from '../clock';
import { installApi, type FakeApi, type Reply } from './fake-api';
import {
	EXPIRED_LINE,
	NO_RESPONSE_LINE,
	PHONE_DIGITS,
	SERVER_LINE,
	YARD_PATH,
	alertExactly,
	alertWith,
	backToPhone,
	expectResendHidden,
	expectResendShown,
	first,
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
const MASKED = '010-****-5678';
/** 문구 21(12-06 12차 B) */
const COULD_NOT_SEND = `${MASKED}로 문자를 보내지 못했을 수 있어요`;
/** 평소 상황 문구 줄 */
const SENT = `${MASKED}로 보냈어요`;
/** 12-06 8차 22: 다시 받기 202 토스트 */
const RESENT_TOAST = '인증번호를 다시 보냈어요';
/** 12-06 9차 20: 잠금 꼬리표. 문장은 응답을 받은 때의 값으로 한 번 고르고 줄여 세지 않는다(flows 4 "길이 표시"). Retry-After 3000 → 50분쯤 */
const LOCK_LINE = '인증번호가 여러 번 맞지 않아서, 이 번호로는 50분쯤 뒤에 다시 해 주세요.';
const UNAVAILABLE: Reply = { status: 503, body: { error: 'unavailable' } };
const CUT: Reply = { status: 0, abort: true };
const INTERNAL: Reply = { status: 500, body: { error: 'internal' } };
/** 요청 중 ← 뒤 번호 입력에 보이면 안 되는 문장 조각(오류·꼬리표·토스트) */
const NOT_ON_PHONE_STEP = [
	'문자로 온 인증번호와 같은지',
	'여러 번 맞지 않아서',
	'인증번호 확인이 실패했어요',
	'같은 번호로는 잠시 후에',
	'인증번호를 여러 번 받아서',
	'하루에 받을 수 있는 만큼',
	'보내지 못했을 수 있어요',
	NO_RESPONSE_LINE,
	SERVER_LINE,
	EXPIRED_LINE,
	RESENT_TOAST
];

/** 열어 둔 문. open()을 부를 때까지 응답을 잡아 둔다 */
function gate(): { wait: Promise<void>; open: () => void } {
	let open = () => {};
	const wait = new Promise<void>((r) => {
		open = r;
	});
	return { wait, open };
}

async function toOtpWithClock(page: Page, opts: Parameters<typeof installApi>[1] = {}): Promise<FakeApi> {
	await installClock(page);
	const api = await installApi(page, opts);
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await goToOtp(page);
	return api;
}

async function toPhoneStep(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await leaveButton(page).click();
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
}

/** ← 뒤 번호 칸에 같은 번호를 적고 "인증번호 받기" */
async function sameNumberAgain(page: Page): Promise<void> {
	await expect(phoneField(page)).toHaveValue('');
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
}

/** 칸 아래 한 줄이 이 문장 하나뿐이다: 보이는 알림은 이 하나, 0:00 문장 15는 없다, 토스트 없음 */
async function expectOnlyResendFailureLine(page: Page, line: string): Promise<void> {
	await expect(alertExactly(page, line)).toBeVisible();
	await expect(alertWith(page).filter({ visible: true })).toHaveCount(1);
	await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
	const shown = await visibleText(page);
	expect(shown, '0:00 문장 15와 실패 줄을 함께 두지 않는다').not.toContain(EXPIRED_LINE);
	expect(shown).not.toContain(line === SERVER_LINE ? NO_RESPONSE_LINE : SERVER_LINE);
	await expect(statusWith(page, RESENT_TOAST)).toHaveCount(0);
	await expect(statusWith(page, line), '실패 줄은 토스트가 아니다').toHaveCount(0);
}

async function expectNothingFromTheDroppedResponse(page: Page): Promise<void> {
	await expect(alertWith(page).filter({ visible: true })).toHaveCount(0);
	const shown = await visibleText(page);
	for (const piece of NOT_ON_PHONE_STEP) expect(shown, `번호 입력에 "${piece}" 없음`).not.toContain(piece);
	await expect(statusWith(page, RESENT_TOAST)).toHaveCount(0);
}

async function storageSnapshot(page: Page): Promise<Record<string, string>> {
	return page.evaluate(() => {
		const out: Record<string, string> = {};
		for (const [name, store] of [
			['local', localStorage],
			['session', sessionStorage]
		] as const) {
			for (let i = 0; i < store.length; i += 1) {
				const k = store.key(i);
				if (k !== null) out[`${name}:${k}`] = store.getItem(k) ?? '';
			}
		}
		return out;
	});
}

const historyLength = (page: Page) => page.evaluate(() => history.length);

// --- 머리 ←는 기록을 쌓지 않는다(flows 4 "브라우저 뒤로가기" 줄: 단계는 기록을 쌓지 않는다, #126) ---
test.describe('head back does not add browser history', () => {
	test('head_back_from_the_code_step_does_not_grow_history', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		const atPhone = await historyLength(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		const atOtp = await historyLength(page);
		expect(atOtp, '번호 → 인증번호 단계가 기록을 쌓지 않는다').toBe(atPhone);
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		expect(await historyLength(page), '← 뒤').toBe(atOtp);
	});

	test('head_back_and_return_three_times_keeps_history_length', async ({ page }) => {
		const api = await installApi(page);
		await toPhoneStep(page);
		const atPhone = await historyLength(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		for (let i = 0; i < 3; i += 1) {
			await backToPhone(page).click();
			await expect(phoneField(page)).toBeVisible();
			await sameNumberAgain(page);
			await expect(otpField(page)).toBeVisible();
		}
		expect(await historyLength(page)).toBe(atPhone);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('browser_back_after_head_back_closes_the_sheet_to_the_writer_not_the_code_step', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await page.goBack();
		await expect(paper(page)).toBeVisible();
		await expect(paper(page)).toHaveValue(BODY);
		await expect(otpField(page)).toHaveCount(0);
		await expect(phoneField(page)).toHaveCount(0);
	});
});

// --- 받은 기록은 페이지 메모리에만(Q4-12 C, 12-10 #207 20 A, Q4-16, #126 금지) ---
test.describe('sent record stays out of browser storage', () => {
	test('getting_a_code_and_head_back_leave_local_and_session_storage_unchanged', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		const before = await storageSnapshot(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		expect(await storageSnapshot(page), '받은 뒤').toEqual(before);
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		expect(await storageSnapshot(page), '← 뒤').toEqual(before);
		await sameNumberAgain(page);
		await expect(otpField(page)).toBeVisible();
		expect(await storageSnapshot(page), '같은 번호로 돌아온 뒤').toEqual(before);
	});

	test('request_503_record_is_not_written_to_storage_either', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => UNAVAILABLE);
		await toPhoneStep(page);
		const before = await storageSnapshot(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		expect(await storageSnapshot(page)).toEqual(before);
	});

	test('no_storage_value_holds_the_phone_number_after_getting_a_code', async ({ page }) => {
		await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		const all = Object.entries(await storageSnapshot(page))
			.map(([k, v]) => `${k}=${v}`)
			.join('\n');
		expect(all).not.toContain('12345678');
		expect(all).not.toContain('1234-5678');
	});

	test('after_reload_the_same_number_sends_a_new_request_because_the_record_was_only_in_memory', async ({ page }) => {
		const api = await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await page.reload();
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
	});

	test('a_new_tab_has_no_sent_record_and_sends_a_new_request', async ({ page, context }) => {
		await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		const other = await context.newPage();
		const api2 = await installApi(other);
		await toPhoneStep(other);
		await phoneField(other).pressSequentially(PHONE_DIGITS);
		await requestCode(other).click();
		await expect.poll(() => api2.callsTo('POST /auth/otp/request').length).toBe(1);
	});
});

// --- 받기 503 기록으로 돌아오면 문구 21(flows 4 머리 ← 표 "위 줄 × 그 기록의 받기가 503", #362) ---
test.describe('returning on a 503 record keeps line 21', () => {
	test('same_number_after_request_503_returns_without_a_request_and_shows_line_21', async ({ page }) => {
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => UNAVAILABLE);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await backToPhone(page).click();
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
		await sameNumberAgain(page);
		await expect(otpField(page)).toBeVisible();
		await expect(otpField(page)).toHaveValue('');
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await expect(page.getByText(SENT)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('same_number_after_resend_503_returns_without_a_request_and_shows_line_21', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.on('POST /auth/otp/request', () => UNAVAILABLE);
		await resend(page).first().click();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await backToPhone(page).click();
		await sameNumberAgain(page);
		await expect(otpField(page)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await expect(page.getByText(SENT)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});

	test('same_number_after_a_202_record_returns_with_the_sent_line_not_line_21', async ({ page }) => {
		const api = await installApi(page);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText(SENT)).toBeVisible();
		await backToPhone(page).click();
		await sameNumberAgain(page);
		await expect(otpField(page)).toBeVisible();
		await expect(page.getByText(SENT)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('same_number_after_request_503_then_resend_202_returns_with_the_sent_line', async ({ page }) => {
		await installClock(page);
		const api = await installApi(page);
		api.on('POST /auth/otp/request', () => UNAVAILABLE);
		await toPhoneStep(page);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.overrides.delete('POST /auth/otp/request');
		await resend(page).first().click();
		await expect(page.getByText(SENT)).toBeVisible();
		await backToPhone(page).click();
		await sameNumberAgain(page);
		await expect(otpField(page)).toBeVisible();
		await expect(page.getByText(SENT)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});
});

// --- 0:00 뒤 다시 받기 실패: 칸 아래 한 줄(27·28)만, 15 없음, 토스트 없음, 다시 받기 켜짐(#362) ---
test.describe('resend failure after 0:00 shows one line', () => {
	for (const [id, reply, line] of [
		['network_cut', CUT, NO_RESPONSE_LINE],
		['internal_500', INTERNAL, SERVER_LINE]
	] as const) {
		test(`resend_${id}_after_0_00_shows_only_the_${line === SERVER_LINE ? '28' : '27'}_line_without_line_15_or_toast`, async ({
			page
		}) => {
			const api = await toOtpWithClock(page);
			await otpField(page).pressSequentially('123');
			await page.clock.fastForward(181_000);
			await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
			await expectResendShown(page, '0:00');
			const valueBefore = await otpField(page).inputValue();
			api.on('POST /auth/otp/request', () => reply);
			await resend(page).first().click();
			await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
			await expectOnlyResendFailureLine(page, line);
			// 다시 받기 보임 그대로(켜짐), 남은 시간 0:00 그대로, 칸 값 그대로
			await expectResendShown(page, '실패 뒤');
			await expect(otpField(page)).toBeVisible();
			await expect(otpField(page)).toHaveValue(valueBefore);
			expect(await visibleText(page)).toMatch(/(^|\D)0:00(\D|$)/);
			expect(await visibleText(page)).not.toContain(COULD_NOT_SEND);
		});

		test(`resend_${id}_twice_keeps_one_line`, async ({ page }) => {
			const api = await toOtpWithClock(page);
			await page.clock.fastForward(181_000);
			await expectResendShown(page, '0:00');
			api.on('POST /auth/otp/request', () => reply);
			await resend(page).first().click();
			await expectOnlyResendFailureLine(page, line);
			await resend(page).first().click();
			await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(3);
			await expectOnlyResendFailureLine(page, line);
			await expectResendShown(page, '두 번 실패 뒤');
		});

		test(`resend_202_after_a_${id}_clears_the_line_and_restarts_three_minutes`, async ({ page }) => {
			const api = await toOtpWithClock(page);
			await page.clock.fastForward(181_000);
			api.on('POST /auth/otp/request', () => reply);
			await resend(page).first().click();
			await expectOnlyResendFailureLine(page, line);
			api.overrides.delete('POST /auth/otp/request');
			await resend(page).first().click();
			await expect(statusWith(page, RESENT_TOAST)).toBeVisible();
			await expect(alertExactly(page, line)).toHaveCount(0);
			await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
			await expect(otpField(page)).toHaveValue('');
			await expectResendHidden(page, '다시 받기 202 뒤');
		});
	}
});

// --- 0:00에 저절로 확인 멈춤(flows 4 화면 순서 3 "0:00이 되면", 다시 받기 표 "0:00이 됨"). #379 구현 전 실패 예상 ---
test.describe('code is not verified after 0:00', () => {
	test('six_digits_typed_after_0_00_send_no_verify_request', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		if (await otpField(page).isEditable()) {
			await otpField(page).fill('');
			await typeOtp(page, api.otp);
		}
		await page.clock.runFor(1_000);
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(0);
		await expect(nicknameField(page)).toHaveCount(0);
		await expectResendShown(page, '0:00 뒤 6자리');
	});

	test('code_started_before_0_00_and_finished_after_0_00_is_not_verified', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await otpField(page).pressSequentially(api.otp.slice(0, 3));
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		if (await otpField(page).isEditable()) await otpField(page).pressSequentially(api.otp.slice(3));
		await page.clock.runFor(1_000);
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(0);
		await expect(nicknameField(page)).toHaveCount(0);
	});

	test('six_digits_typed_just_before_0_00_are_still_verified', async ({ page }) => {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(176_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await typeOtp(page, api.otp);
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
		await expect(nicknameField(page)).toBeVisible();
	});
});

// --- 잠금 중 0:00: 꼬리표 20만, 15 없음, 다시 받기 꺼진 채, 칸 꺼짐(Q4-362a 정함 12-15 대표 B). #379 구현 전 실패 예상 ---
test.describe('lock at 0:00 (Q4-362a B)', () => {
	async function lockThenZero(page: Page): Promise<FakeApi> {
		const api = await toOtpWithClock(page);
		api.on('POST /auth/otp/verify', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '3000' }
		}));
		await typeOtp(page, api.otp);
		await expect(page.getByText(LOCK_LINE, { exact: true })).toBeVisible();
		await page.clock.fastForward(181_000);
		await page.clock.runFor(1_000);
		return api;
	}

	test('lock_then_0_00_shows_only_the_lock_line_20_and_not_line_15', async ({ page }) => {
		await lockThenZero(page);
		await expect(page.getByText(LOCK_LINE, { exact: true })).toBeVisible();
		await expect(page.getByText(LOCK_LINE, { exact: true })).toHaveCount(1);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain(EXPIRED_LINE);
	});

	test('lock_then_0_00_does_not_announce_line_15_as_an_alert', async ({ page }) => {
		await lockThenZero(page);
		await expect(page.getByRole('alert').filter({ hasText: EXPIRED_LINE })).toHaveCount(0);
		await expect(page.getByText(EXPIRED_LINE)).toHaveCount(0);
	});

	test('lock_then_0_00_shows_resend_but_off_and_head_back_on', async ({ page }) => {
		const api = await lockThenZero(page);
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
		await expect(backToPhone(page)).toBeEnabled();
		await page.clock.fastForward(5_000);
		await expect(resend(page).first()).toBeDisabled();
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(1);
	});

	test('lock_then_0_00_keeps_the_code_field_off_and_sends_nothing', async ({ page }) => {
		const api = await lockThenZero(page);
		await expect(otpField(page)).toBeDisabled();
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
	});
});

// --- 요청 중 ←(flows 4 머리 ← 표 두 "요청 중 ←" 줄, "요청 중 ←의 결과" 표) ---
test.describe('head back while verifying', () => {
	test('head_back_is_enabled_while_verify_is_pending_and_goes_to_an_empty_focused_phone_step_at_once', async ({
		page
	}) => {
		const api = await installApi(page);
		const g = gate();
		api.on('POST /auth/otp/verify', async () => {
			await g.wait;
			return undefined;
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
		await expect(backToPhone(page)).toBeEnabled();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await expect(phoneField(page)).toHaveValue('');
		await expect(phoneField(page)).toBeFocused();
		// "인증번호 받기"는 응답이 올 때까지 꺼진다
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await expect(requestCode(page)).toBeDisabled();
		g.open();
	});

	test('verify_success_after_head_back_still_continues_to_nickname_naming', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		const g = gate();
		api.on('POST /auth/otp/verify', async () => {
			await g.wait;
			return undefined;
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		g.open();
		await expect(nicknameField(page)).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
	});

	test('verify_success_after_head_back_for_a_named_account_leaves_the_answer', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		const g = gate();
		api.on('POST /auth/otp/verify', async () => {
			await g.wait;
			return undefined;
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		g.open();
		await expect.poll(() => api.mine[0]?.body).toBe(BODY);
		await expect(phoneField(page)).toHaveCount(0);
	});

	for (const [id, reply] of [
		['invalid_code_400', { status: 400, body: { error: 'invalid_code' } }],
		[
			'lock_429',
			{
				status: 429,
				body: { error: 'too_many_requests' },
				headers: { 'retry-after': '3000' }
			}
		],
		['unavailable_503', UNAVAILABLE],
		['internal_500', INTERNAL],
		['network_cut', CUT]
	] as const) {
		test(`verify_${id}_after_head_back_is_dropped_and_the_phone_step_shows_nothing`, async ({ page }) => {
			const api = await installApi(page);
			const g = gate();
			api.on('POST /auth/otp/verify', async () => {
				await g.wait;
				return reply;
			});
			await page.goto(YARD_PATH);
			await openWriter(page, first());
			await paper(page).pressSequentially(BODY);
			await goToOtp(page);
			await typeOtp(page, api.otp);
			await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
			await backToPhone(page).click();
			await expect(phoneField(page)).toBeVisible();
			await phoneField(page).pressSequentially(PHONE_DIGITS);
			g.open();
			// 응답이 오면 "인증번호 받기"가 켜진다
			await expect(requestCode(page)).toBeEnabled();
			await page.waitForTimeout(300);
			await expect(phoneField(page)).toBeVisible();
			await expect(otpField(page)).toHaveCount(0);
			await expectNothingFromTheDroppedResponse(page);
			await expect(page.getByRole('button', { name: '다시 확인', exact: true })).toHaveCount(0);
			expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		});
	}
});

test.describe('head back while resending', () => {
	async function resendPendingThenBack(
		page: Page,
		reply: Reply | undefined
	): Promise<{ api: FakeApi; open: () => void }> {
		const api = await toOtpWithClock(page);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		const g = gate();
		api.on('POST /auth/otp/request', async () => {
			await g.wait;
			return reply;
		});
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(2);
		await expect(backToPhone(page)).toBeEnabled();
		await backToPhone(page).click();
		await expect(phoneField(page)).toBeVisible();
		await expect(phoneField(page)).toHaveValue('');
		await expect(phoneField(page)).toBeFocused();
		return { api, open: g.open };
	}

	test('request_code_stays_off_until_the_pending_resend_answers', async ({ page }) => {
		const { open } = await resendPendingThenBack(page, undefined);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await expect(requestCode(page)).toBeDisabled();
		open();
		await expect(requestCode(page)).toBeEnabled();
	});

	test('resend_202_after_head_back_stays_on_the_phone_step_without_a_toast_and_counts_a_new_three_minutes', async ({
		page
	}) => {
		const { api, open } = await resendPendingThenBack(page, undefined);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		open();
		await expect(requestCode(page)).toBeEnabled();
		await page.waitForTimeout(300);
		await expect(phoneField(page)).toBeVisible();
		await expect(otpField(page)).toHaveCount(0);
		await expectNothingFromTheDroppedResponse(page);
		// 같은 번호로 돌아오면 새 3:00, 상황 문구는 평소 문장, 요청 없음
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await expect(page.getByText(SENT)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toHaveCount(0);
		await expect(statusWith(page, RESENT_TOAST)).toHaveCount(0);
		await expectResendHidden(page, '새 3:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
		await page.clock.fastForward(170_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await page.clock.fastForward(15_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
	});

	test('resend_503_after_head_back_stays_on_the_phone_step_and_returning_shows_line_21', async ({ page }) => {
		const { api, open } = await resendPendingThenBack(page, UNAVAILABLE);
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		open();
		await expect(requestCode(page)).toBeEnabled();
		await page.waitForTimeout(300);
		await expect(otpField(page)).toHaveCount(0);
		await expectNothingFromTheDroppedResponse(page);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await expect(page.getByText(COULD_NOT_SEND)).toBeVisible();
		await expect(page.getByText(SENT)).toHaveCount(0);
		await expectResendHidden(page, '새 3:00');
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(2);
	});

	for (const [id, reply] of [
		[
			'short_429',
			{
				status: 429,
				body: { error: 'too_many_requests' },
				headers: { 'retry-after': '42' }
			}
		],
		[
			'long_429',
			{
				status: 429,
				body: { error: 'too_many_requests' },
				headers: { 'retry-after': '1800' }
			}
		],
		['internal_500', INTERNAL],
		['network_cut', CUT]
	] as const) {
		test(`resend_${id}_after_head_back_is_dropped_and_the_phone_step_shows_nothing`, async ({ page }) => {
			const { api, open } = await resendPendingThenBack(page, reply);
			await phoneField(page).pressSequentially(PHONE_DIGITS);
			open();
			await expect(requestCode(page)).toBeEnabled();
			await page.waitForTimeout(300);
			await expect(phoneField(page)).toBeVisible();
			await expect(otpField(page)).toHaveCount(0);
			await expectNothingFromTheDroppedResponse(page);
			// 앞 기록은 0:00이 지나 없다. 같은 번호는 새 요청을 보낸다(flows 4 머리 ← 표 "0:00이 지났으면 기록이 없다")
			api.overrides.delete('POST /auth/otp/request');
			await requestCode(page).click();
			await expect.poll(() => api.callsTo('POST /auth/otp/request').length).toBe(3);
			await expect(otpField(page)).toBeVisible();
		});
	}
});
