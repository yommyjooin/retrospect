// 번호 계정 계정 삭제(`/more/delete`)의 401 → 웹 첫 주소, 로그아웃 상태(#583, PR #584 QA 권고).
// 명세: web-client-auth.md 2-2 "늦은 세션 확인" 1(요청의 401은 로그아웃)·3(401을 받은 화면은 `/`로 가고 `/seasons`로 다시 가지 않는다),
// 2-3 끝나는 경우 401 줄, flows 01-entry 1-C 분기표, flows 12 계정 삭제 분기표(세션이 끝남 → 웹 첫 주소).
// 세션은 서버에서 끝난다(30일, 다른 기기에서 계정 삭제). 그 뒤 모든 로그인 요청이 401이다.
// `/more/delete`는 세션 확인이 끝난 뒤에 미리 보기를 그리므로 확인 응답과 겹치지 않는다(README "모호한 점" 1). 그래서 늦은 응답 없이 401만 본다.
// 카카오 계정의 401(`/auth/kakao`)은 after-logout.e2e.ts의 late_auth_me_200_after_401… 시험이 본다(확인이 늦는 동안 로그인 버튼이 보여야 한다).
import { expect, test, type BrowserContext } from '@playwright/test';
import {
	clientNavigate,
	endSession,
	installSharedApi,
	OWNER_NICKNAME,
	otpField,
	pathname,
	phoneLogin,
	requestCode,
	settle,
	trackApi,
	wholeText
} from './helpers';
import { API_ORIGIN } from '../flow-04/fake-api';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function openPhoneDelete(context: BrowserContext) {
	const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
	const page = await context.newPage();
	const tracker = trackApi(page);
	await page.goto('/more/delete');
	await expect(requestCode(page)).toBeVisible();
	return { api, page, tracker };
}

async function expectLoggedOutAtFirstAddress(
	page: import('@playwright/test').Page,
	tracker: ReturnType<typeof trackApi>,
	mark: number
) {
	await expect.poll(() => pathname(page)).toBe('/');
	await expect(phoneLogin(page)).toBeVisible();
	await settle(page, tracker);
	expect(pathname(page)).toBe('/');
	expect(tracker.navigations.slice(mark)).not.toContain('/seasons');
	await expect(phoneLogin(page)).toBeVisible();
	expect(await wholeText(page)).not.toContain(OWNER_NICKNAME);
	// 새로고침 없이 더보기로 가도 내 닉네임이 없다
	await clientNavigate(page, '/more', tracker);
	expect(await wholeText(page)).not.toContain(OWNER_NICKNAME);
}

test.describe('phone account delete 401 (contract 1, 3)', () => {
	test('preview_load_401_goes_to_web_first_address_logged_out', async ({ context }) => {
		// 세션 확인(200)이 끝난 뒤, 미리 보기 요청이 서버에 닿기 직전에 세션이 끝났다
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		api.on('GET /me/delete/preview', (_c, a) => {
			endSession(a);
			return undefined;
		});
		const page = await context.newPage();
		const tracker = trackApi(page);
		const res = page.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/delete/preview`);
		await page.goto('/more/delete');
		expect((await res).status()).toBe(401);
		await expectLoggedOutAtFirstAddress(page, tracker, 0);
	});

	test('code_request_401_goes_to_web_first_address_logged_out', async ({ context }) => {
		const { api, page, tracker } = await openPhoneDelete(context);
		endSession(api);
		const mark = tracker.navigations.length;
		const res = page.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/delete/otp`);
		await requestCode(page).click();
		expect((await res).status()).toBe(401);
		await expectLoggedOutAtFirstAddress(page, tracker, mark);
	});

	// 이 401은 화면이 "이미 지워짐"으로 볼 수 있어 unauthorized()를 거치지 않을 수 있다. 끝(로그아웃 상태의 `/`)만 본다
	test('delete_confirm_401_goes_to_web_first_address_logged_out', async ({ context }) => {
		const { api, page, tracker } = await openPhoneDelete(context);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		endSession(api);
		const mark = tracker.navigations.length;
		const res = page.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/delete` && r.request().method() === 'POST');
		await otpField(page).fill('123456');
		expect((await res).status()).toBe(401);
		await expectLoggedOutAtFirstAddress(page, tracker, mark);
	});
});
