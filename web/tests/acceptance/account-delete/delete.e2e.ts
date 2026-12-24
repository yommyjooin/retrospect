// 계정 삭제(/more/delete): 지울 것 미리 보기 → "인증번호 받기" → 인증번호 화면(번호 고치기 없음, 6자리면 저절로 POST /me/delete)
// → 204면 로그아웃 상태로 웹 첫 주소 + 토스트. 마지막 "지우기" 버튼 없음(확인 503 뒤 "다시 확인"만 예외).
// 명세: flows 12 "계정 삭제 흐름"(화면 순서·분기표·빈 상태/로딩/오류), 4절 "`503` 받기 규칙"·"확인 `503` 규칙"·"429를 나누는 규칙",
// 0-13(인증번호 입력 상황 문구), 계약 accounts-delete.md(미리 보기 모양, 204·400·429·503), auth.md(GET /auth/me 가린 번호).
// 12-11 #290: 다시 받기는 남은 시간 0:00 전에는 없고 0:00에 "인증번호 다시 받기"로 나타난다(flows 12 화면 순서 2·분기표,
// flows 4 "다시 받기와 머리 ←" 다시 받기 표). 받기 503 뒤도 같다(❓Q4-290a 추천 A). "번호 고치기"는 글로도 없다.
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { installApi, type FakeApi, type FakeApiOptions } from '../flow-04/fake-api';
import {
	alertWith,
	anyStatusText,
	exactly,
	fixNumber,
	otpField,
	placeholderCount,
	resend,
	visibleText
} from '../flow-04/helpers';
import { EXPIRED_LINE, expectResendHidden, expectResendShown, fixNumberText } from '../flow-01/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 가린 번호(GET /auth/me user.phone) */
const MASKED = '010-****-5678';
/** 정한 문구 */
const SEND_503_LINE = `${MASKED}로 문자를 보내지 못했을 수 있어요`; // 12-06 12차, flows 12
const VERIFY_503_LINE = '아직 아무것도 지워지지 않았어요.'; // 12-07
const WRONG_CODE_LINE = '문자로 온 인증번호와 같은지 다시 확인해 주세요.'; // 4절(흐름 01과 같은 문장)
const lockText = (len: string) => `인증번호가 여러 번 맞지 않아서, 이 번호로는 ${len} 뒤에 다시 해 주세요.`; // 12-06 9차 20
const dayText = (len: string) => `하루에 받을 수 있는 만큼 받아서, ${len} 뒤에 다시 해 주세요.`; // 12-06 9차 19
const LOGIN_VERIFY_503 = '인증번호 확인이 실패했어요'; // 로그인 쪽 문장. 계정 삭제에는 나오면 안 된다

const PREVIEW = {
	answer_count: 37,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};

const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
const giveUp = (p: Page) =>
	p.getByRole('button', { name: '그만두기', exact: true }).or(p.getByRole('link', { name: '그만두기', exact: true }));
const confirmAgain = (p: Page) => p.getByRole('button', { name: '다시 확인', exact: true });
/** 지우기·삭제 버튼(마지막에 따로 누르는 지우기 버튼은 없다, flows 12 정함 12-06 6차) */
// 머리 ←의 이름 "계정 삭제 그만두기"(logout-sheet-copy.md 2절, #338)는 지우는 버튼이 아니라 그만두는 버튼이라 셈에서 뺀다. 이름이 정확히 그것일 때만 뺀다.
const deleteLikeButtons = (p: Page) =>
	p.getByRole('button', { name: /^(?!\s*계정 삭제 그만두기\s*$).*(지우기|지워|삭제|탈퇴)/ });
/** 미리 보기의 접힌 목록 머리글 단추(flows 12 "지워지지 않는 것 (접힌 목록, 12-24 #737)"). 지우는 단추가 아니라 펼치는 단추다 */
const keptListToggle = (p: Page) =>
	p.getByRole('heading').getByRole('button', { name: '지워지지 않는 것', exact: true });

async function openPreview(page: Page, o: FakeApiOptions = {}): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW, ...o }, { clock: false });
	await page.goto('/more/delete');
	await expect(getCode(page)).toBeVisible();
	return api;
}

async function toCodeStep(page: Page, o: FakeApiOptions = {}): Promise<FakeApi> {
	const api = await openPreview(page, o);
	await getCode(page).click();
	await expect(otpField(page)).toBeVisible();
	return api;
}

async function expectEnd(page: Page, api: FakeApi): Promise<void> {
	// 끝: 로그아웃 상태로 웹 첫 주소 + 토스트(flows 12 화면 순서 3, 문구 content-writer)
	await expect.poll(() => new URL(page.url()).pathname).toBe('/');
	await expect(anyStatusText(page).first()).toBeVisible();
	// 웹 첫 주소 화면은 로그인 버튼이고 코드 칸은 없다(flows 1-C 분기표 "계정 삭제 끝", #211)
	await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
	await expect(page.getByLabel('초대 코드', { exact: true })).toHaveCount(0);
	expect(api.loggedIn).toBe(false);
}

test.describe('preview', () => {
	test('preview_lists_seasons_deleted_with_the_account_and_seasons_left_without_owner', async ({ page }) => {
		await openPreview(page);
		await expect(page.getByText('시험 삼아 만든 시즌', { exact: false })).toBeVisible();
		await expect(page.getByText('우리들의 크리스마스', { exact: false })).toBeVisible();
		await expect(giveUp(page)).toBeVisible();
	});

	test('preview_never_shows_the_answer_count_as_a_number', async ({ page }) => {
		await openPreview(page);
		const text = await visibleText(page);
		expect(text).not.toContain('37');
	});

	test('preview_has_no_final_delete_button_only_get_code_and_give_up', async ({ page }) => {
		await openPreview(page);
		// 12-24 #737: 이름이 정확히 "지워지지 않는 것"인 접기 단추 하나만 뺀다. 그 밖의 지우기류 이름은 그대로 잡는다
		await expect(keptListToggle(page)).toHaveCount(1);
		await expect(keptListToggle(page)).toHaveAttribute('aria-expanded', /^(true|false)$/);
		const others = (await deleteLikeButtons(page).all()).map((b) => b.innerText());
		expect((await Promise.all(others)).map((t) => t.trim())).toEqual(['지워지지 않는 것']);
	});

	test('preview_load_failure_shows_one_line_and_try_again_then_loads', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
		let failed = false;
		api.on('GET /me/delete/preview', () => {
			if (failed) return undefined;
			failed = true;
			return { status: 503, body: { error: 'unavailable' } };
		});
		await page.goto('/more/delete');
		await page.getByRole('button', { name: '다시 시도하기', exact: true }).click();
		await expect(getCode(page)).toBeVisible();
		await expect(page.getByText('시험 삼아 만든 시즌', { exact: false })).toBeVisible();
	});

	test('give_up_leaves_without_sending_anything', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
		await page.goto('/');
		await page.goto('/more/delete');
		await expect(getCode(page)).toBeVisible();
		await giveUp(page).click();
		await expect.poll(() => new URL(page.url()).pathname).not.toBe('/more/delete');
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(0);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});
});

test.describe('code step', () => {
	test('get_code_opens_the_code_step_with_the_masked_number_and_no_fix_number', async ({ page }) => {
		const api = await toCodeStep(page);
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
		await expect(page.getByText(MASKED, { exact: false }).first()).toBeVisible();
		await expect(fixNumber(page)).toHaveCount(0);
		await expect(fixNumberText(page)).toHaveCount(0);
		await expect(otpField(page)).toBeFocused();
		// 다시 받기 숨김(12-11 #290). 꺼진 버튼도 없다
		await expect(resend(page)).toHaveCount(0);
		// 번호 전체는 어디에도 없다(가린 번호만)
		expect(await visibleText(page)).not.toMatch(/010-?\d{4}-?\d{4}/);
		await expect(deleteLikeButtons(page)).toHaveCount(0);
	});

	test('six_digits_send_post_me_delete_by_themselves_and_204_ends_on_the_first_address', async ({ page }) => {
		const api = await toCodeStep(page);
		await otpField(page).pressSequentially('12345');
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		await otpField(page).pressSequentially('6');
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
		expect(api.callsTo('POST /me/delete')[0]?.body).toEqual({ code: '123456' });
		await expectEnd(page, api);
	});

	test('send_503_still_opens_the_code_step_with_the_could_not_send_line', async ({ page }) => {
		const api = await openPreview(page);
		api.on('POST /me/delete/otp', () => ({ status: 503, body: { error: 'unavailable' } }));
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await expect(otpField(page)).toBeEditable();
		await expect(page.getByText(SEND_503_LINE, { exact: false })).toBeVisible();
		await expect(fixNumber(page)).toHaveCount(0);
		await expect(fixNumberText(page)).toHaveCount(0);
		await expect(resend(page)).toHaveCount(0);
		// 꼬리표 없음, 자동 재시도 없음
		await expect(alertWith(page)).toHaveCount(0);
		await page.waitForTimeout(1500);
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
		// 늦게 온 문자로 적으면 평소처럼 지워진다
		await otpField(page).pressSequentially(api.otp);
		await expectEnd(page, api);
	});

	test('verify_503_keeps_the_code_and_shows_nothing_deleted_and_confirm_again', async ({ page }) => {
		const api = await toCodeStep(page);
		let fails = 1;
		api.on('POST /me/delete', () => {
			if (fails <= 0) return undefined;
			fails -= 1;
			return { status: 503, body: { error: 'unavailable' } };
		});
		await otpField(page).pressSequentially(api.otp);
		await expect(page.getByRole('alert').filter({ hasText: exactly(VERIFY_503_LINE) })).toBeVisible();
		await expect(otpField(page)).toHaveValue(api.otp);
		await expect(confirmAgain(page)).toBeVisible();
		expect(await visibleText(page)).not.toContain(LOGIN_VERIFY_503);
		// 자동 재시도 없음
		await page.waitForTimeout(2500);
		expect(api.callsTo('POST /me/delete')).toHaveLength(1);
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(2);
		expect(api.callsTo('POST /me/delete')[1]?.body).toEqual({ code: api.otp });
		await expectEnd(page, api);
	});

	test('confirm_again_503_again_keeps_the_same_state', async ({ page }) => {
		const api = await toCodeStep(page);
		api.on('POST /me/delete', () => ({ status: 503, body: { error: 'unavailable' } }));
		await otpField(page).pressSequentially(api.otp);
		await expect(confirmAgain(page)).toBeVisible();
		await confirmAgain(page).click();
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(2);
		await expect(page.getByRole('alert').filter({ hasText: exactly(VERIFY_503_LINE) })).toBeVisible();
		await expect(otpField(page)).toHaveValue(api.otp);
		await expect(confirmAgain(page)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/more/delete');
	});

	test('confirm_again_answered_401_already_deleted_ends_the_same_way', async ({ page }) => {
		const api = await toCodeStep(page);
		let n = 0;
		api.on('POST /me/delete', () => {
			n += 1;
			if (n === 1) return { status: 503, body: { error: 'unavailable' } };
			api.loggedIn = false;
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		});
		await otpField(page).pressSequentially(api.otp);
		await confirmAgain(page).click();
		await expectEnd(page, api);
	});

	test('wrong_code_400_shows_the_wrong_code_line_without_confirm_again', async ({ page }) => {
		const api = await toCodeStep(page);
		await otpField(page).pressSequentially('654321');
		await expect(alertWith(page)).toHaveText(WRONG_CODE_LINE);
		await expect(confirmAgain(page)).toHaveCount(0);
		expect(new URL(page.url()).pathname).toBe('/more/delete');
		expect(api.loggedIn).toBe(true);
	});

	test('verify_429_lock_shows_the_lock_wait_line_as_status_not_alert', async ({ page }) => {
		const api = await toCodeStep(page);
		api.on('POST /me/delete', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '700' }
		}));
		await otpField(page).pressSequentially(api.otp);
		await expect(page.getByRole('status').filter({ hasText: exactly(lockText('15분쯤')) })).toBeVisible();
		await expect(page.getByRole('alert').filter({ hasText: '여러 번 맞지 않아서' })).toHaveCount(0);
		await expect(confirmAgain(page)).toHaveCount(0);
	});

	test('get_code_429_daily_limit_shows_the_daily_wait_line', async ({ page }) => {
		const api = await openPreview(page);
		api.on('POST /me/delete/otp', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '7200' }
		}));
		await getCode(page).click();
		await expect(page.getByText(dayText('2시간쯤'), { exact: true })).toBeVisible();
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});
});

test('preview_and_code_step_meet_touch_text_and_no_placeholder_rules', async ({ page }) => {
	await openPreview(page);
	for (const screen of ['미리 보기', '인증번호']) {
		if (screen === '인증번호') {
			await getCode(page).click();
			await expect(otpField(page)).toBeVisible();
		}
		expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
		expect(await findSmallText(page), `${screen}: 13px 미만`).toEqual([]);
		expect(await placeholderCount(page), `${screen}: 자리표시자`).toBe(0);
	}
});

// --- 12-11 #290: 다시 받기는 0:00 뒤에만 ---
// 시계는 installApi 기본(NOW에 두고 흐름). fastForward로 당긴다.
test.describe('resend appears only after 0:00 (12-11 #290)', () => {
	async function toCodeStepWithClock(page: Page, send503 = false): Promise<FakeApi> {
		const api = await installApi(page, {
			loggedIn: true,
			deletePreview: PREVIEW
		});
		await page.goto('/more/delete');
		await expect(getCode(page)).toBeVisible();
		if (send503)
			api.on('POST /me/delete/otp', () => ({
				status: 503,
				body: { error: 'unavailable' }
			}));
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		return api;
	}

	test('delete_code_step_keeps_resend_hidden_at_2_59_1_59_and_just_before_0_00', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await page.clock.runFor(1_000);
		await expectResendHidden(page, '2:59');
		await page.clock.fastForward(60_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '1:59');
		await page.clock.fastForward(117_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '0:01');
		await expect(page.getByRole('alert').filter({ hasText: exactly(EXPIRED_LINE) })).toHaveCount(0);
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
	});

	test('delete_at_0_00_resend_appears_enabled_with_the_field_error_and_nothing_is_deleted', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await page.clock.fastForward(181_000);
		await expect(page.getByRole('alert').filter({ hasText: exactly(EXPIRED_LINE) })).toBeVisible();
		await expectResendShown(page, '계정 삭제 0:00');
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		expect(api.loggedIn).toBe(true);
	});

	test('delete_resend_at_0_00_requests_again_empties_the_field_and_hides_resend_until_the_next_0_00', async ({
		page
	}) => {
		const api = await toCodeStepWithClock(page);
		await otpField(page).pressSequentially('123');
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		await resend(page).first().click();
		await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(2);
		await expect(otpField(page)).toHaveValue('');
		await expect(page.getByRole('alert').filter({ hasText: exactly(EXPIRED_LINE) })).toHaveCount(0);
		await expectResendHidden(page, '다시 받은 뒤');
		await page.clock.fastForward(61_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '다시 받고 61초');
		await page.clock.fastForward(116_000);
		await page.clock.runFor(500);
		await expect(page.getByRole('alert').filter({ hasText: exactly(EXPIRED_LINE) })).toHaveCount(0);
		await page.clock.fastForward(2_500);
		await expectResendShown(page, '두 번째 0:00');
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});

	test('delete_send_503_keeps_resend_hidden_until_0_00', async ({ page }) => {
		const api = await toCodeStepWithClock(page, true);
		await expect(page.getByText(SEND_503_LINE, { exact: false })).toBeVisible();
		await expectResendHidden(page, '받기 503 직후');
		await page.clock.fastForward(61_000);
		await page.clock.runFor(500);
		await expectResendHidden(page, '받기 503 뒤 61초');
		await page.clock.fastForward(119_500);
		await expectResendShown(page, '받기 503 뒤 0:00');
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
	});

	// ❓Q4-290c 추천 A: 보인 뒤의 429는 꺼진 채 보인다(flows 12 분기표 "다시 받기가 429")
	test('delete_resend_429_after_0_00_keeps_resend_visible_but_off', async ({ page }) => {
		const api = await toCodeStepWithClock(page);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		api.on('POST /me/delete/otp', () => ({
			status: 429,
			body: { error: 'too_many_requests' },
			headers: { 'retry-after': '42' }
		}));
		await resend(page).first().click();
		await expect(
			page.getByText('같은 번호로는 잠시 후에 다시 받아 주세요.', {
				exact: true
			})
		).toBeVisible();
		await expect(resend(page).first()).toBeVisible();
		await expect(resend(page).first()).toBeDisabled();
	});

	test('delete_code_step_never_shows_fix_number_before_or_after_0_00', async ({ page }) => {
		await toCodeStepWithClock(page);
		await expect(fixNumberText(page)).toHaveCount(0);
		await page.clock.fastForward(181_000);
		await expectResendShown(page, '0:00');
		await expect(fixNumber(page)).toHaveCount(0);
		await expect(fixNumberText(page)).toHaveCount(0);
	});
});
