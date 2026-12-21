// 로그인 시트의 처음 단계(LoginSheet)가 GET /auth/methods 결과대로 켜진 방법만 그린다(#649).
// 시트는 처음 온 사람이 /seasons/new를 열 때 웹 첫 주소 위에 뜨는 만들기용 시트로 연다(flow-01c kakao.e2e.ts와 같은 입구).
// 명세: docs/architecture/web-client-auth.md 2-7 2–5·8, flows 04-login 4-1(시트 처음 단계: 번호 + 카카오 + 두 계정 안내).
import { expect, test } from '@playwright/test';
import {
	BOTH_OFF,
	BOTH_ON,
	COMBOS,
	FAILURES,
	LOGIN_LINE_FOR_CREATE,
	allowedKinds,
	dialog,
	expectLandingFor,
	expectNoParts,
	expectSheetFor,
	installHeldMethodsApi,
	installMethodsApi,
	ok,
	pathOf,
	seenAt,
	sheetParts,
	watchMethods
} from './helpers';
import { sheetClose } from '../flow-01c/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('login sheet first step shows only the enabled methods (2-7 2)', () => {
	for (const { id, m } of COMBOS) {
		test(`login_sheet_with_${id}_shows_only_the_enabled_methods`, async ({ page }) => {
			await watchMethods(page);
			await installMethodsApi(page, m);
			await page.goto('/seasons/new');
			await expectSheetFor(page, m);
			expect(await seenAt(page, 'dialog')).toEqual(allowedKinds(m));
			// 시트를 닫으면 같은 결과의 웹 첫 주소 화면(2-7 2 "웹 첫 주소와 시트 처음 단계가 같다")
			await sheetClose(dialog(page)).click();
			await expect(dialog(page)).toHaveCount(0);
			await expectLandingFor(page, m);
		});
	}

	test('login_sheet_with_both_off_shows_exactly_the_one_line', async ({ page }) => {
		await installMethodsApi(page, BOTH_OFF);
		await page.goto('/seasons/new');
		const parts = sheetParts(page);
		await expect(parts.none).toHaveCount(1);
		await expect(parts.none).toHaveText('지금은 로그인할 수 없어요.');
		await expect(parts.retry).toHaveCount(0);
	});
});

test.describe('extra keys are ignored in the sheet (2-7 4, 5f2c944)', () => {
	test('login_sheet_ignores_extra_keys_and_draws_by_phone_and_kakao', async ({ page }) => {
		await installMethodsApi(page, { status: 200, body: { phone: true, kakao: false, extra: { a: 1 } } });
		await page.goto('/seasons/new');
		await expectSheetFor(page, { phone: true, kakao: false });
	});
});

test.describe('an open sheet waits for the result without closing (2-7 3, 5, 8)', () => {
	for (const { id, m } of COMBOS) {
		test(`open_login_sheet_draws_no_method_until_the_result_then_${id}_and_stays_open`, async ({ page }) => {
			await watchMethods(page);
			const { gate } = await installHeldMethodsApi(page);
			await page.goto('/seasons/new');
			await expect.poll(() => gate.held).toBe(1);
			// 시트의 다른 부분(한 줄, 닫기)은 그대로 그린다
			await expect(dialog(page).getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
			await page.waitForTimeout(1_000);
			await expectNoParts(sheetParts(page), 'pending sheet');
			expect(await seenAt(page, 'dialog'), '결과 전에 시트에 그려진 것').toEqual([]);
			gate.release(ok(m));
			// 늦은 결과는 시트를 닫지 않는다
			await expectSheetFor(page, m);
			expect(pathOf(page)).toBe('/');
			expect(await seenAt(page, 'dialog')).toEqual(allowedKinds(m));
		});
	}

	test('open_login_sheet_shows_both_at_20s_and_a_later_result_does_not_change_them', async ({ page }) => {
		await watchMethods(page);
		await page.clock.install();
		const { gate } = await installHeldMethodsApi(page);
		await page.goto('/seasons/new');
		await expect.poll(() => gate.held).toBe(1);
		await expect(dialog(page).getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		await page.clock.runFor(19_000);
		await expectNoParts(sheetParts(page), '19s');
		await page.clock.runFor(1_000);
		await expectSheetFor(page, BOTH_ON);
		gate.release(ok({ phone: false, kakao: false }));
		await page.waitForTimeout(1_000);
		await expectSheetFor(page, BOTH_ON);
		expect(await seenAt(page, 'dialog')).toEqual(allowedKinds(BOTH_ON));
	});
});

test.describe('without a result the sheet shows both (2-7 4)', () => {
	for (const { id, reply } of FAILURES) {
		test(`login_sheet_methods_${id}_shows_both_and_the_notice`, async ({ page }) => {
			await watchMethods(page);
			await installMethodsApi(page, reply);
			await page.goto('/seasons/new');
			await expectSheetFor(page, BOTH_ON);
			expect(await seenAt(page, 'dialog')).toEqual(allowedKinds(BOTH_ON));
		});
	}
});

test.describe('the enabled button still works', () => {
	test('kakao_only_sheet_kakao_button_starts_kakao_login', async ({ page }) => {
		const api = await installMethodsApi(page, { phone: false, kakao: true });
		await page.goto('/seasons/new');
		await expectSheetFor(page, { phone: false, kakao: true });
		await sheetParts(page).kakao.first().click();
		await expect.poll(() => api.callsTo('POST /auth/kakao/start').length).toBe(1);
		expect((api.callsTo('POST /auth/kakao/start')[0]?.body as { purpose?: unknown }).purpose).toBe('login');
	});
});
