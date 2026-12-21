// 로그아웃 뒤에 새로 보낸 세션 확인(#583, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 5).
// 5: 로그아웃 뒤에 새로 보낸 세션 확인(다른 탭의 login 알림 등)은 그대로 적용한다. 그 응답이 200이면 다시 로그인 상태가 된다.
// 늦은 응답을 버리는 규칙(2·3)이 너무 넓어 새 확인까지 버리지 않는지 본다.
import { expect, test } from '@playwright/test';
import {
	holdNext,
	installSharedApi,
	loginByPhone,
	logoutFromMore,
	OWNER_NICKNAME,
	pathname,
	phoneLogin,
	releaseAndSettle,
	tab,
	trackApi
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('new session check after logout (contract 5)', () => {
	test('other_tab_login_after_logout_logs_this_tab_back_in', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: true, isNewUser: false, seasons: [{}] });
		const a = await context.newPage();
		await a.goto('/seasons');
		await expect(tab(a, '더보기')).toBeVisible();
		const b = await context.newPage();
		await b.goto('/more');
		await logoutFromMore(b);
		await a.bringToFront();
		// A는 logout 알림으로 웹 첫 주소(flows 12 로그아웃 분기표 "같은 브라우저의 다른 탭")
		await expect.poll(() => pathname(a)).toBe('/');
		await expect(phoneLogin(a)).toBeVisible();
		expect(api.loggedIn).toBe(false);
		await loginByPhone(b);
		await a.bringToFront();
		// A는 login 알림으로 새로 확인하고(200) 시즌 탭으로 간다(1-C 분기표 "다른 탭에서 로그인")
		await expect.poll(() => pathname(a)).toBe('/seasons');
		await expect(phoneLogin(a)).toHaveCount(0);
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
	});

	test('new_check_after_logout_applies_even_while_an_older_check_is_still_late', async ({ context }) => {
		// A의 시작 확인(GET /me/profile 200, 늦음)이 걸린 채 B가 로그아웃 → A 로그아웃 → B가 다시 로그인 → A가 새로 확인(200) → 로그인 상태.
		// 그 뒤 늦은 옛 응답이 닿아도 A는 로그인 상태다(옛 응답은 무시되고 새 확인이 남는다).
		const api = await installSharedApi(context, { loggedIn: true, isNewUser: false, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '더보기')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /me/profile', { page: a });
		await a.goto('/');
		await held.arrived;
		await logoutFromMore(b);
		await a.bringToFront();
		await expect(phoneLogin(a)).toBeVisible();
		await loginByPhone(b);
		await a.bringToFront();
		await expect.poll(() => pathname(a)).toBe('/seasons');
		await releaseAndSettle(a, held, '/me/profile', tracker);
		expect(pathname(a)).toBe('/seasons');
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
		await expect(phoneLogin(a)).toHaveCount(0);
	});
});
