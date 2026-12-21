// 늦은 세션 확인 — 로그아웃 뒤(#583, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 2·3).
// 3: 로그아웃 뒤 새로고침 없이, 로그아웃 전에 보낸 GET /auth/me 200이나 GET /me/profile 200이 auth.status를 in으로 되돌리거나 닉네임을 다시 채우지 않는다.
//    401을 받은 화면은 웹 첫 주소(`/`)로 가고 그 뒤에 /seasons로 다시 가지 않는다(#561, flows 01-entry 1-C 분기표).
// 가짜 서버는 실제 서버처럼 세션이 끝나면 그 뒤 도착한 모든 로그인 요청이 401이다(README "가짜 서버"). 경쟁은 확인 응답을 붙잡아서만 만든다.
// 붙잡은 응답을 놓은 뒤에는 그 응답이 탭에 닿고, 그것이 부른 요청과 화면 이동이 끝난 뒤에 단언한다(releaseAndSettle).
import { expect, test, type BrowserContext } from '@playwright/test';
import {
	clientNavigate,
	endSession,
	holdNext,
	installSharedApi,
	kakaoConfirm,
	logoutFromMore,
	OWNER_NICKNAME,
	pathname,
	phoneLogin,
	releaseAndSettle,
	tab,
	trackApi,
	wholeText
} from './helpers';
import { API_ORIGIN } from '../flow-04/fake-api';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const PREVIEW = { answer_count: 1, seasons_to_delete: [], seasons_to_keep: [] };

/**
 * 카카오 계정의 계정 삭제(flows 12 "카카오 계정의 다시 확인"): 미리 보기 → "카카오로 확인하기" → 돌아온 주소 `/auth/kakao`(새 문서).
 * 돌아온 주소의 앱 시작 확인 GET /auth/me가 서버에 닿아 200으로 정해진 바로 뒤 세션이 끝난다(30일, 다른 기기에서 계정 삭제).
 * 그 뒤 닿는 삭제 요청은 401이다. 확인 응답은 붙잡아 둔다.
 */
async function kakaoDelete401WhileCheckIsLate(context: BrowserContext) {
	const api = await installSharedApi(context, { loggedIn: true, kakao: true, deletePreview: PREVIEW });
	const page = await context.newPage();
	await page.goto('/more/delete');
	await expect(kakaoConfirm(page)).toBeVisible();
	const tracker = trackApi(page);
	const held = holdNext(api, 'GET /auth/me', { page, onArrive: () => endSession(api) });
	const deleted = page.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/delete/kakao`);
	await kakaoConfirm(page).click();
	const reply = await held.arrived;
	expect(reply.status).toBe(200);
	expect((await deleted).status()).toBe(401);
	await expect.poll(() => pathname(page)).toBe('/');
	await expect(phoneLogin(page)).toBeVisible();
	const mark = tracker.navigations.length;
	return { api, page, tracker, held, mark };
}

test.describe('late session check after logout (contract 3)', () => {
	test('late_auth_me_200_after_401_keeps_web_first_address_and_login_button', async ({ context }) => {
		const { page, tracker, held, mark } = await kakaoDelete401WhileCheckIsLate(context);
		await releaseAndSettle(page, held, '/auth/me', tracker);
		expect(pathname(page)).toBe('/');
		expect(tracker.navigations.slice(mark)).not.toContain('/seasons');
		await expect(phoneLogin(page)).toBeVisible();
		expect(await wholeText(page)).not.toContain(OWNER_NICKNAME);
	});

	test('late_profile_200_after_other_tab_logout_keeps_this_tab_logged_out', async ({ context }) => {
		// 탭 B는 더보기에 있다. 탭 A가 `/`를 열고 시작 확인을 보낸다: GET /auth/me 200 → GET /me/profile(서버가 200으로 정함, 응답은 늦음).
		// 그 사이 탭 B가 로그아웃한다(204, 서버 세션 끝, 다른 탭에 logout 알림 — 계약 1 "다른 탭의 logout").
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '더보기')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /me/profile', { page: a });
		await a.goto('/');
		expect((await held.arrived).status).toBe(200);
		await logoutFromMore(b);
		await a.bringToFront();
		await expect(phoneLogin(a)).toBeVisible();
		expect(pathname(a)).toBe('/');
		const mark = tracker.navigations.length;
		await releaseAndSettle(a, held, '/me/profile', tracker);
		expect(pathname(a)).toBe('/');
		expect(tracker.navigations.slice(mark)).not.toContain('/seasons');
		await expect(phoneLogin(a)).toBeVisible();
		expect(await wholeText(a)).not.toContain(OWNER_NICKNAME);
	});

	test('late_auth_me_200_after_other_tab_logout_keeps_this_tab_logged_out', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '더보기')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /auth/me', { page: a });
		await a.goto('/');
		expect((await held.arrived).status).toBe(200);
		await logoutFromMore(b);
		await a.bringToFront();
		await expect(phoneLogin(a)).toBeVisible();
		const mark = tracker.navigations.length;
		await releaseAndSettle(a, held, '/auth/me', tracker);
		expect(pathname(a)).toBe('/');
		expect(tracker.navigations.slice(mark)).not.toContain('/seasons');
		await expect(phoneLogin(a)).toBeVisible();
		expect(await wholeText(a)).not.toContain(OWNER_NICKNAME);
	});

	test('after_late_check_logout_moving_to_more_in_same_tab_shows_no_nickname', async ({ context }) => {
		// 계약 3 "닉네임을 다시 채움"이 없다: 로그아웃된 탭에서 새로고침 없이 더보기로 가도 내 닉네임이 보이지 않는다.
		const { page, tracker, held } = await kakaoDelete401WhileCheckIsLate(context);
		await releaseAndSettle(page, held, '/auth/me', tracker);
		await clientNavigate(page, '/more', tracker);
		await expect(page.locator('body')).not.toBeEmpty();
		expect(await wholeText(page)).not.toContain(OWNER_NICKNAME);
	});

	test('after_late_profile_and_other_tab_logout_moving_to_more_shows_no_nickname', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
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
		await releaseAndSettle(a, held, '/me/profile', tracker);
		await clientNavigate(a, '/more', tracker);
		await expect(a.locator('body')).not.toBeEmpty();
		expect(await wholeText(a)).not.toContain(OWNER_NICKNAME);
	});
});
