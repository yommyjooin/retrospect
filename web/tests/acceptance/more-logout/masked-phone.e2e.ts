// 가린 번호 규칙 하나: 더보기 "연결된 로그인" 값과 계정 삭제 인증번호 화면의 번호(이슈 #399 2, #338 후속).
// 명세: PM 판단(12-15, 이슈 #399 댓글) "가린 번호: 한 함수. 서버 값 모양이 맞지 않으면 어디서도 그 값을 보이지 않는다
// (더보기는 값 비움, 계정 삭제 인증번호 화면은 번호가 든 상황 문장을 빼고 칸은 그대로 연다)."
// 서버 값의 계약 모양: auth.md "계정 모양" user.phone = mask_phone(e164), server-foundation.md mask_phone "앞 5자 + **** + 끝 4자리"("+8210****5678").
// 화면 글자: 더보기 "010-••••-5678 · 나에게만 보여요"(flows 12 항목 표, #338 PM 판단), 계정 삭제 인증번호 화면 "010-****-5678로 보냈어요"
// (flows 12 화면 순서 2 → 4절 인증번호 화면), 받기 503이면 "010-****-5678로 문자를 보내지 못했을 수 있어요"(flows 12 260·350줄).
// 화면 글자의 끝 4자리는 서버 값에서 만든다(박아 둔 글자가 아니다). 그래서 5678이 아닌 값도 본다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installDeleteApi, type FakeApi as DeleteApi } from '../flow-04/fake-api';
import { otpField } from '../flow-04/helpers';
import { COPY, loginRowLabel, openMoreScreen, phoneValueRe, visibleText, wholeDomText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DELETE_PATH = '/more/delete';
const PREVIEW = {
	answer_count: 37,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};
const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });

/** 모양이 계약과 다른 서버 값(mask_phone 결과가 아니다) */
const BAD_PHONES = [
	{ id: 'unmasked_e164', value: '+82105551234' },
	{ id: 'not_a_phone', value: 'abc' },
	{ id: 'screen_shape_not_server_shape', value: '010-****-5678' },
	{ id: 'three_tail_digits', value: '+8210****567' }
] as const;

/** 계정 삭제 화면을 위한 가짜 API(flow-04, 시계 건드리지 않음). GET /auth/me만 계약 키 셋으로 덮고 phone은 주어진 값 */
async function installDelete(page: Page, phone: string): Promise<DeleteApi> {
	const api = await installDeleteApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn ? { status: 200, body: { user: { id: a.userId, phone, login_method: 'phone' } } } : undefined
	);
	return api;
}

/** 미리 보기 → "인증번호 받기" → 인증번호 칸이 보일 때까지 */
async function toCodeStep(page: Page, api: DeleteApi): Promise<void> {
	await page.goto(DELETE_PATH);
	await expect(getCode(page)).toBeVisible();
	await getCode(page).click();
	await expect(otpField(page)).toBeVisible();
	expect(api.callsTo('POST /me/delete/otp')).toHaveLength(1);
}

/** 서버 값이나 그 조각, 가린 모양이 화면 어디에도 없다 */
async function expectNoPhoneAnywhere(page: Page, raw: string): Promise<void> {
	const all = await wholeDomText(page);
	expect(all).not.toContain(raw);
	const shown = await visibleText(page);
	expect(shown).not.toContain('+82');
	expect(shown).not.toMatch(/010-/);
	expect(shown).not.toContain('****');
	expect(shown).not.toContain('••••');
	expect(shown).not.toMatch(/\d{7,}/);
}

test.describe('more: linked login value follows the one masked number rule', () => {
	for (const [id, server, tail] of [
		['ends_5678', '+8210****5678', '5678'],
		['ends_0427', '+8210****0427', '0427']
	] as const) {
		test(`more_shows_the_dotted_masked_number_from_a_contract_shaped_server_value_${id}`, async ({ page }) => {
			await openMoreScreen(page, { maskedPhone: server });
			await expect.poll(() => visibleText(page)).toMatch(phoneValueRe(server));
			const shown = await visibleText(page);
			expect(shown).toContain(`010-••••-${tail}`);
			expect(await wholeDomText(page)).not.toContain(server);
		});
	}

	for (const bad of BAD_PHONES) {
		test(`more_shows_no_number_for_a_badly_shaped_server_value_${bad.id}`, async ({ page }) => {
			await openMoreScreen(page, { maskedPhone: bad.value });
			// 줄은 그대로 있고 값만 비운다
			await expect(loginRowLabel(page)).toBeVisible();
			await page.waitForTimeout(500);
			await expectNoPhoneAnywhere(page, bad.value);
			// 카카오 계정 값으로 바꿔 보이지도 않는다
			await expect(page.getByText(COPY.kakaoValue, { exact: true })).toHaveCount(0);
		});
	}
});

test.describe('account delete code step: masked number follows the same rule', () => {
	for (const [id, server, tail] of [
		['ends_5678', '+8210****5678', '5678'],
		['ends_0427', '+8210****0427', '0427']
	] as const) {
		test(`delete_code_step_says_sent_to_the_starred_masked_number_from_a_contract_shaped_value_${id}`, async ({
			page
		}) => {
			const api = await installDelete(page, server);
			await toCodeStep(page, api);
			await expect(page.getByText(`010-****-${tail}로 보냈어요`, { exact: false }).first()).toBeVisible();
			const all = await wholeDomText(page);
			expect(all).not.toContain(server);
			expect(all).not.toContain('+82');
		});

		test(`delete_code_step_after_send_503_says_maybe_not_sent_to_the_masked_number_${id}`, async ({ page }) => {
			const api = await installDelete(page, server);
			api.on('POST /me/delete/otp', () => ({ status: 503, body: { error: 'unavailable' } }));
			await toCodeStep(page, api);
			await expect(
				page.getByText(`010-****-${tail}로 문자를 보내지 못했을 수 있어요`, { exact: false }).first()
			).toBeVisible();
			expect(await wholeDomText(page)).not.toContain(server);
		});
	}

	for (const bad of BAD_PHONES) {
		test(`delete_code_step_opens_the_code_field_without_the_number_line_for_a_badly_shaped_value_${bad.id}`, async ({
			page
		}) => {
			const api = await installDelete(page, bad.value);
			await toCodeStep(page, api);
			// 칸은 그대로 열린다(포커스, 적을 수 있음)
			await expect(otpField(page)).toBeEnabled();
			await expect(otpField(page)).toBeFocused();
			await page.waitForTimeout(500);
			// 번호가 든 상황 문장이 없다
			await expect(page.getByText(/010-.*로 보냈어요/)).toHaveCount(0);
			await expect(page.getByText(`${bad.value}로`, { exact: false })).toHaveCount(0);
			await expectNoPhoneAnywhere(page, bad.value);
			// 칸은 평소처럼 쓴다: 6자리면 저절로 확인을 보낸다
			await otpField(page).pressSequentially('123456');
			await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
		});

		test(`delete_code_step_after_send_503_shows_no_number_for_a_badly_shaped_value_${bad.id}`, async ({ page }) => {
			const api = await installDelete(page, bad.value);
			api.on('POST /me/delete/otp', () => ({ status: 503, body: { error: 'unavailable' } }));
			await toCodeStep(page, api);
			await expect(otpField(page)).toBeEnabled();
			await page.waitForTimeout(500);
			await expect(page.getByText(`${bad.value}로`, { exact: false })).toHaveCount(0);
			await expectNoPhoneAnywhere(page, bad.value);
		});
	}
});
