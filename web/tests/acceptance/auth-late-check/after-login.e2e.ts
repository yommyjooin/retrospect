// 늦은 세션 확인 — 로그인 뒤(#583, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 2·4).
// 2: 세션 확인을 보낸 뒤 그 응답이 오기 전에 로그인·새 세션 확인이 있었으면, 그 응답은 상태를 바꾸지 않는다.
// 4: 로그인 성공 뒤, 로그인 전에 보낸 세션 확인의 401이 상태를 out으로 바꾸지 않는다.
// 웹 흐름: 로그인 전인 탭 A가 `/`를 열어 시작 확인 GET /auth/me를 보낸다(서버가 401로 정함, 응답은 늦음).
// 그 사이 탭 B가 번호로 로그인한다 → A는 다른 탭 login 알림으로 새 세션 확인을 보내 시즌 탭으로 간다(flows 01-entry 1-C 분기표 "다른 탭에서 로그인").
// 그 뒤 A에 늦은 401이 닿는다. A는 로그인 상태로 시즌 탭에 남는다.
// 같은 탭의 로그인(계약 4 그대로): 세션이 이미 끝난 브라우저에서 탭 A가 `/`를 열어 시작 확인(401로 정함, 늦음)을 보낸다.
// 탭 B(아직 더보기)가 로그아웃하면 서버는 401(이미 끝난 세션)이고 웹은 끝난 것으로 보고 다른 탭에 logout을 알린다(flows 12 로그아웃 분기표 401 줄).
// A는 확인을 기다리던 중 로그아웃 상태가 되어 로그인 버튼을 그린다. A에서 번호로 로그인한 뒤 늦은 401이 닿는다.
import { expect, test } from '@playwright/test';
import {
	endSession,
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

test.describe('late session check after login (contract 2, 4)', () => {
	test('late_401_check_sent_before_other_tab_login_does_not_log_this_tab_out', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: false, nickname: OWNER_NICKNAME, isNewUser: false, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/');
		await expect(phoneLogin(b)).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /auth/me', { page: a });
		await a.goto('/');
		expect((await held.arrived).status).toBe(401);
		await loginByPhone(b);
		await a.bringToFront();
		await expect.poll(() => pathname(a)).toBe('/seasons');
		const mark = tracker.navigations.length;
		await releaseAndSettle(a, held, '/auth/me', tracker);
		expect(pathname(a)).toBe('/seasons');
		expect(tracker.navigations.slice(mark)).not.toContain('/');
		await expect(phoneLogin(a)).toHaveCount(0);
		// 아직 로그인 상태: 더보기에 내 닉네임이 보인다
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
		await expect(phoneLogin(a)).toHaveCount(0);
	});

	test('late_401_check_sent_before_login_in_same_tab_does_not_log_this_tab_out', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: true, isNewUser: false, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '더보기')).toBeVisible();
		endSession(api);
		const a = await context.newPage();
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /auth/me', { page: a });
		await a.goto('/');
		expect((await held.arrived).status).toBe(401);
		await logoutFromMore(b);
		await a.bringToFront();
		await expect(phoneLogin(a)).toBeVisible();
		await loginByPhone(a);
		const mark = tracker.navigations.length;
		await releaseAndSettle(a, held, '/auth/me', tracker);
		expect(pathname(a)).toBe('/seasons');
		expect(tracker.navigations.slice(mark)).not.toContain('/');
		await expect(phoneLogin(a)).toHaveCount(0);
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
		await expect(phoneLogin(a)).toHaveCount(0);
	});
});
