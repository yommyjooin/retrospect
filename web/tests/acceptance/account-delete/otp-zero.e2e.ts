// 계정 삭제 인증번호 화면: 0:00 뒤 다시 받기 실패, 0:00에 저절로 확인 멈춤, 잠금 중 0:00(#362 2번, #379).
// 명세: docs/design/flows/12-more.md 계정 삭제 화면 순서 2·분기표("0:00이 됨", "다시 받기 → 끊김·500, 잠금 중 0:00 (#362)")·오류 표 "네트워크 끊김",
// docs/design/flows/04-login.md "다시 받기와 머리 ←" 다시 받기 표, Q4-362a(정함 12-15 대표 B). 계약 contracts/accounts-delete.md.
// 4절의 "503 기록으로 돌아옴"과 "요청 중 ←"는 계정 삭제에 없다(flows 12 #362 줄).
// #379 구현 전 실패 예상: "delete code is not verified after 0:00"와 "delete lock at 0:00 (Q4-362a B)" 묶음.
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import {
	EXPIRED_LINE,
	NO_RESPONSE_LINE,
	SERVER_LINE,
	alertExactly,
	alertWith,
	expectResendHidden,
	expectResendShown,
	otpField,
	resend,
	statusWith,
	visibleText
} from '../flow-01/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const PREVIEW = {
	answer_count: 2,
	seasons_to_delete: [
		{
			id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10',
			title: '시험 삼아 만든 시즌'
		}
	],
	seasons_to_keep: []
};
const RESENT_TOAST = '다시 보냈어요';
/** 12-06 9차 20. 응답을 받은 때의 값으로 한 번 고르고 줄여 세지 않는다(flows 4 "길이 표시"). Retry-After 700 → 15분쯤 */
const LOCK_LINE = '인증번호가 여러 번 맞지 않아서, 이 번호로는 15분쯤 뒤에 다시 해 주세요.';
const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });

async function toCodeStepWithClock(page: Page): Promise<FakeApi> {
	const api = await installApi(page, {
		loggedIn: true,
		deletePreview: PREVIEW
	});
	await page.goto('/more/delete');
	await expect(getCode(page)).toBeVisible();
	await getCode(page).click();
	await expect(otpField(page)).toBeVisible();
	return api;
}

function expectNothingDeleted(page: Page, api: FakeApi): void {
	expect(new URL(page.url()).pathname).toBe('/more/delete');
	expect(api.loggedIn).toBe(true);
}

test.describe('delete resend failure after 0:00 shows one line', () => {
	for (const [id, reply, line] of [
		['network_cut', { status: 0, abort: true }, NO_RESPONSE_LINE],
		['internal_500', { status: 500, body: { error: 'internal' } }, SERVER_LINE]
	] as const) {
		test(`delete_resend_${id}_after_0_00_shows_only_the_${line === SERVER_LINE ? '28' : '27'}_line_without_line_15_or_toast`, async ({
			page
		}) => {
			const api = await toCodeStepWithClock(page);
			await otpField(page).pressSequentially('123');
			await page.clock.fastForward(181_000);
			await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
			await expectResendShown(page, '0:00');
			const valueBefore = await otpField(page).inputValue();
			api.on('POST /me/delete/otp', () => reply);
			await resend(page).first().click();
			await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(2);
			await expect(alertExactly(page, line)).toBeVisible();
			await expect(alertWith(page).filter({ visible: true })).toHaveCount(1);
			await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
			const shown = await visibleText(page);
			expect(shown, '0:00 문장 15와 실패 줄을 함께 두지 않는다').not.toContain(EXPIRED_LINE);
			expect(shown).not.toContain(line === SERVER_LINE ? NO_RESPONSE_LINE : SERVER_LINE);
			expect(shown).toMatch(/(^|\D)0:00(\D|$)/);
			await expect(statusWith(page, RESENT_TOAST)).toHaveCount(0);
			await expect(statusWith(page, line), '실패 줄은 토스트가 아니다').toHaveCount(0);
			await expectResendShown(page, '실패 뒤');
			await expect(otpField(page)).toHaveValue(valueBefore);
			expect(api.callsTo('POST /me/delete')).toHaveLength(0);
			expectNothingDeleted(page, api);
		});

		test(`delete_resend_202_after_a_${id}_clears_the_line_and_hides_resend`, async ({ page }) => {
			const api = await toCodeStepWithClock(page);
			await page.clock.fastForward(181_000);
			await expectResendShown(page, '0:00');
			api.on('POST /me/delete/otp', () => reply);
			await resend(page).first().click();
			await expect(alertExactly(page, line)).toBeVisible();
			api.overrides.delete('POST /me/delete/otp');
			await resend(page).first().click();
			await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(3);
			await expect(alertExactly(page, line)).toHaveCount(0);
			await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
			await expect(otpField(page)).toHaveValue('');
			await expectResendHidden(page, '다시 받기 202 뒤');
		});
	}
});

// #379 구현 전 실패 예상
test.describe('delete code is not verified after 0:00', () => {
	test('delete_six_digits_typed_after_0_00_send_no_post_me_delete', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		if (await otpField(page).isEditable()) {
			await otpField(page).fill('');
			await otpField(page).pressSequentially(api.otp);
		}
		await page.clock.runFor(1_000);
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		expectNothingDeleted(page, api);
		await expectResendShown(page, '0:00 뒤 6자리');
	});

	test('delete_code_started_before_0_00_and_finished_after_0_00_is_not_sent', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await otpField(page).pressSequentially(api.otp.slice(0, 3));
		await page.clock.fastForward(181_000);
		await expect(alertExactly(page, EXPIRED_LINE)).toBeVisible();
		if (await otpField(page).isEditable()) await otpField(page).pressSequentially(api.otp.slice(3));
		await page.clock.runFor(1_000);
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		expectNothingDeleted(page, api);
	});

	test('delete_six_digits_typed_just_before_0_00_are_still_sent', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await page.clock.fastForward(176_000);
		await page.clock.runFor(500);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await otpField(page).pressSequentially(api.otp);
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
	});
});

// #379 구현 전 실패 예상
test.describe('delete lock at 0:00 (Q4-362a B)', () => {
	async function lockThenZero(page: Page): Promise<FakeApi> {
		const api = await toCodeStepWithClock(page);
		api.on('POST /me/delete', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '700' }
		}));
		await otpField(page).pressSequentially(api.otp);
		await expect(page.getByText(LOCK_LINE, { exact: true })).toBeVisible();
		await page.clock.fastForward(181_000);
		await page.clock.runFor(1_000);
		return api;
	}

	test('delete_lock_then_0_00_shows_only_the_lock_line_20_and_not_line_15', async ({ page }) => {
		const api = await lockThenZero(page);
		await expect(page.getByText(LOCK_LINE, { exact: true })).toBeVisible();
		await expect(page.getByText(LOCK_LINE, { exact: true })).toHaveCount(1);
		await expect(alertExactly(page, EXPIRED_LINE)).toHaveCount(0);
		await expect(page.getByText(EXPIRED_LINE)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain(EXPIRED_LINE);
		expectNothingDeleted(page, api);
	});

	test('delete_lock_then_0_00_shows_resend_but_off', async ({ page }) => {
		const api = await lockThenZero(page);
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
		await page.clock.fastForward(5_000);
		await expect(resend(page).first()).toBeDisabled();
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
	});

	test('delete_lock_then_0_00_keeps_the_code_field_off_and_sends_nothing_more', async ({ page }) => {
		const api = await lockThenZero(page);
		await expect(otpField(page)).toBeDisabled();
		expect(api.callsTo('POST /me/delete')).toHaveLength(1);
	});
});
