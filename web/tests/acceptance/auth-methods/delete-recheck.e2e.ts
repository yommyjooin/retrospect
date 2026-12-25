// 계정 삭제의 다시 확인은 GET /auth/methods 결과를 보지 않는다. 그 계정의 로그인 방법을 따른다(#649, 2-7 6).
// 번호 계정은 "인증번호 받기"(accounts-delete 계약 POST /me/delete/otp), 카카오 계정은 "카카오로 확인하기"
// (POST /auth/kakao/start purpose account_delete, flows 12 "카카오 계정의 다시 확인").
import { expect, test, type Page } from '@playwright/test';
import { BOTH_OFF, FAILURES, installMethodsApi, type Methods } from './helpers';
import type { Reply } from '../flow-01c/fake-api';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const requestDeleteCode = (p: Page) =>
	p.getByRole('button', { name: /^인증번호 받기/ });
const kakaoConfirm = (p: Page) =>
	p.getByRole('button', { name: '카카오로 확인하기', exact: true });

const CASES: readonly { id: string; reply: Methods | Reply }[] = [
	{ id: 'both_off', reply: BOTH_OFF },
	{ id: 'kakao_only', reply: { phone: false, kakao: true } },
	{ id: 'phone_only', reply: { phone: true, kakao: false } },
	{ id: 'methods_503', reply: FAILURES.find((f) => f.id === 'status_503')?.reply ?? { status: 503 } }
];

for (const { id, reply } of CASES) {
	test(`phone_account_delete_recheck_offers_the_code_when_methods_${id}`, async ({ page }) => {
		const api = await installMethodsApi(page, reply, { loggedIn: true, loginMethod: 'phone' });
		await page.goto('/more/delete');
		await expect(requestDeleteCode(page)).toBeVisible();
		await expect(kakaoConfirm(page)).toHaveCount(0);
		await requestDeleteCode(page).click();
		await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(1);
		await expect(page.locator('input[autocomplete="one-time-code"]')).toBeVisible();
	});

	test(`kakao_account_delete_recheck_offers_kakao_when_methods_${id}`, async ({ page }) => {
		const api = await installMethodsApi(page, reply, { loggedIn: true, loginMethod: 'kakao' });
		await page.goto('/more/delete');
		await expect(kakaoConfirm(page)).toBeVisible();
		await expect(requestDeleteCode(page)).toHaveCount(0);
		await kakaoConfirm(page).click();
		await expect.poll(() => api.callsTo('POST /auth/kakao/start').length).toBe(1);
		expect(api.callsTo('POST /auth/kakao/start')[0]?.body).toEqual({ purpose: 'account_delete' });
	});
}
