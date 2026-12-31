// 웹 첫 주소의 로그인 화면(Landing)이 GET /auth/methods 결과대로 켜진 방법의 버튼만 그린다(#649).
// 명세: docs/architecture/web-client-auth.md 2-7 1–5·8, contracts/auth.md "`GET /auth/methods`".
import { expect, test } from '@playwright/test';
import { installClock } from '../clock';
import {
	BOTH_OFF,
	BOTH_ON,
	COMBOS,
	FAILURES,
	LANDING_TITLE,
	METHODS,
	allowedKinds,
	codeLink,
	expectLandingFor,
	expectOnlyKakaoPart,
	expectSeenFor,
	installHeldMethodsApi,
	installMethodsApi,
	landingParts,
	ok,
	seenAt,
	storageText,
	watchMethods
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('first address shows only the enabled login methods (2-7 2)', () => {
	for (const { id, m } of COMBOS) {
		test(`first_address_with_${id}_shows_only_the_enabled_methods`, async ({ page }) => {
			await watchMethods(page);
			await installMethodsApi(page, m);
			await page.goto('/');
			await expectLandingFor(page, m);
			// 결과 전의 카카오 버튼 말고, 꺼진 방법의 버튼·맞지 않는 안내는 한 번도 그려지지 않았다(2-7 3, 8, #120)
			await expectSeenFor(page, 'page', m);
		});
	}

	test('first_address_with_both_off_shows_exactly_the_one_line_and_still_the_code_link', async ({ page }) => {
		await installMethodsApi(page, BOTH_OFF);
		await page.goto('/');
		const parts = landingParts(page);
		await expect(parts.none).toHaveCount(1);
		await expect(parts.none).toHaveText('지금은 로그인할 수 없어요.');
		await expect(codeLink(page)).toBeVisible();
		await expect(parts.retry).toHaveCount(0);
	});
});

test.describe('extra keys are ignored (2-7 4 body shape, 5f2c944)', () => {
	test('first_address_ignores_extra_keys_and_draws_by_phone_and_kakao', async ({ page }) => {
		await watchMethods(page);
		await installMethodsApi(page, {
			status: 200,
			body: { phone: false, kakao: true, reason: 'no_sender', phone_ready: true, x: 1 }
		});
		await page.goto('/');
		await expectLandingFor(page, { phone: false, kakao: true });
		expect(await seenAt(page, 'page')).toEqual(allowedKinds({ phone: false, kakao: true }));
	});
});

test.describe('before the result only the kakao button is drawn (2-7 3, 8, #120)', () => {
	for (const { id, m } of COMBOS) {
		test(`first_address_draws_only_kakao_until_the_result_then_${id}`, async ({ page }) => {
			await watchMethods(page);
			const { gate } = await installHeldMethodsApi(page);
			await page.goto('/');
			await expect.poll(() => gate.held).toBe(1);
			// 화면의 다른 부분은 그대로 그린다
			await expect(page.getByRole('heading', { name: LANDING_TITLE, exact: true })).toBeVisible();
			await expect(codeLink(page)).toBeVisible();
			await page.waitForTimeout(1_000);
			await expectOnlyKakaoPart(landingParts(page), 'pending');
			expect(await seenAt(page, 'page'), '결과 전에 그려진 것').toEqual(['kakao']);
			gate.release(ok(m));
			await expectLandingFor(page, m);
			await expectSeenFor(page, 'page', m);
		});
	}

	test('methods_request_goes_out_with_the_session_check_not_after_it', async ({ page }) => {
		// 2-7 1: 앱이 시작할 때 세션 확인과 함께 보낸다. 세션 확인 응답을 기다리지 않는다
		const { api } = await installHeldMethodsApi(page);
		const me = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => me.held).toBe(1);
		await expect.poll(() => api.callsTo(METHODS).length).toBe(1);
		me.release();
		api.releaseAll();
	});

	test('both_on_result_keeps_both_buttons_once_drawn', async ({ page }) => {
		await watchMethods(page);
		const { gate } = await installHeldMethodsApi(page);
		await page.goto('/');
		await expect(codeLink(page)).toBeVisible();
		gate.release(ok(BOTH_ON));
		await expectLandingFor(page, BOTH_ON);
		await page.waitForTimeout(1_000);
		await expectLandingFor(page, BOTH_ON);
	});
});

test.describe('without a result both are shown (2-7 4)', () => {
	for (const { id, reply } of FAILURES) {
		test(`first_address_methods_${id}_shows_both_buttons_and_the_notice`, async ({ page }) => {
			await watchMethods(page);
			await installMethodsApi(page, reply);
			await page.goto('/');
			await expectLandingFor(page, BOTH_ON);
			expect(await seenAt(page, 'page')).toEqual(allowedKinds(BOTH_ON));
		});
	}

	test('first_address_methods_not_answered_in_20s_shows_both_at_20s_and_not_before', async ({ page }) => {
		await watchMethods(page);
		await installClock(page);
		const { gate } = await installHeldMethodsApi(page);
		await page.goto('/');
		await expect.poll(() => gate.held).toBe(1);
		await expect(codeLink(page)).toBeVisible();
		await page.clock.runFor(19_000);
		await expectOnlyKakaoPart(landingParts(page), '19s');
		await page.clock.runFor(1_000);
		await expectLandingFor(page, BOTH_ON);
		// 늦게 온 결과는 이미 그린 자리를 바꾸지 않는다(2-7 5)
		gate.release(ok(BOTH_OFF));
		await page.waitForTimeout(1_000);
		await expectLandingFor(page, BOTH_ON);
		expect(await seenAt(page, 'page')).toEqual(allowedKinds(BOTH_ON));
	});
});

test.describe('one request per document, nothing stored (2-7 1)', () => {
	test('first_address_asks_methods_once_while_moving_inside_the_document', async ({ page }) => {
		const api = await installMethodsApi(page, { phone: true, kakao: false });
		await page.goto('/');
		await expectLandingFor(page, { phone: true, kakao: false });
		// 코드로 들어가기 → ← → 번호 로그인 시트 열고 닫기: 같은 문서다
		await codeLink(page).click();
		await page.goBack();
		await expectLandingFor(page, { phone: true, kakao: false });
		await landingParts(page).phone.first().click();
		await page.keyboard.press('Escape');
		await page.waitForTimeout(500);
		expect(api.callsTo(METHODS)).toHaveLength(1);
		// 새로 고침 = 새 문서: 다시 묻는다
		await page.reload();
		await expectLandingFor(page, { phone: true, kakao: false });
		expect(api.callsTo(METHODS)).toHaveLength(2);
	});

	test('a_failed_methods_request_is_not_asked_again_in_the_same_document', async ({ page }) => {
		const api = await installMethodsApi(page, { status: 503, body: { error: 'unavailable' } });
		await page.goto('/');
		await expectLandingFor(page, BOTH_ON);
		await codeLink(page).click();
		await page.goBack();
		await expectLandingFor(page, BOTH_ON);
		await page.waitForTimeout(1_000);
		expect(api.callsTo(METHODS)).toHaveLength(1);
	});

	test('the_result_is_not_kept_on_the_device_across_documents', async ({ page }) => {
		const api = await installMethodsApi(page, { phone: false, kakao: true });
		await page.goto('/');
		await expectLandingFor(page, { phone: false, kakao: true });
		const stored = await storageText(page);
		expect(stored).not.toMatch(/"?phone"?\s*:\s*false/);
		// 다음 문서에서 결과를 받지 못하면 둘 다(앞 문서의 결과를 쓰지 않는다)
		api.on(METHODS, () => ({ status: 0, abort: true }));
		await page.reload();
		await expectLandingFor(page, BOTH_ON);
	});
});
