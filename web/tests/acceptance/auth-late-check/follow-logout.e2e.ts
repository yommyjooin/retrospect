// 로그인이 필요한 화면은 로그아웃을 바로 따라간다(#598, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 11).
// 11: 이 탭의 상태가 out이 되면(다른 탭의 logout·계정 삭제 알림, 요청의 401) 로그인이 필요한 화면은 진행 중인 세션 확인을
//     기다리지 않고 바로 웹 첫 주소(`/`)로 바꿔 넣는다. "불러오는 중"이어도, 확인이 끝난 뒤여도 같다. 늦게 온 확인 응답은 버린다.
// 확인 응답을 붙잡은 채로 "/"와 로그인 버튼을 단언한다(기다림은 expect 기본 시간까지, 고정 sleep 없음). 그 뒤 놓아도 "/"에 머문다.
// 재측정(2026-12-19, 652c35e): 확인 중인 /seasons·/more·/diary 탭은 응답을 놓을 때까지 "불러오는 중"에 머물렀다. 확인이 끝난 /diary는 머물렀다.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
	holdNext,
	installSharedApi,
	logoutFromMore,
	otpField,
	pathname,
	phoneLogin,
	releaseAndSettle,
	requestCode,
	settle,
	tab,
	trackApi,
	type Held
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

type HoldKey = 'GET /auth/me' | 'GET /me/profile';
const PATH_OF: Record<HoldKey, '/auth/me' | '/me/profile'> = {
	'GET /auth/me': '/auth/me',
	'GET /me/profile': '/me/profile'
};

/** 탭 B(더보기, 로그인)와 세션 확인을 붙잡은 채 `where`를 연 탭 A */
async function twoTabsWithCheckingA(context: BrowserContext, where: string, key: HoldKey) {
	const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
	const b = await context.newPage();
	await b.goto('/more');
	await expect(tab(b, '시즌')).toBeVisible();
	const a = await context.newPage();
	const tracker = trackApi(a);
	const held = holdNext(api, key, { page: a });
	await a.goto(where.replace('{seasonId}', api.season.id));
	expect((await held.arrived).status).toBe(200);
	return { api, a, b, tracker, held };
}

/** 확인 응답을 붙잡은 채: 웹 첫 주소와 로그인 버튼. 놓은 뒤에도 그대로 */
async function expectFirstAddressBeforeAndAfterRelease(
	a: Page,
	held: Held,
	key: HoldKey,
	tracker: ReturnType<typeof trackApi>
) {
	await a.bringToFront();
	await expect.poll(() => pathname(a)).toBe('/');
	await expect(phoneLogin(a)).toBeVisible();
	const mark = tracker.navigations.length;
	await releaseAndSettle(a, held, PATH_OF[key], { inFlight: () => tracker.inFlight() });
	expect(pathname(a)).toBe('/');
	expect(tracker.navigations.slice(mark).filter((p) => p !== '/')).toEqual([]);
	await expect(phoneLogin(a)).toBeVisible();
}

const SCREENS = [
	{ id: 'seasons', where: '/seasons' },
	{ id: 'more', where: '/more' },
	{ id: 'diary', where: '/diary' }
];
const HOLDS: { id: string; key: HoldKey }[] = [
	{ id: 'auth_me_held', key: 'GET /auth/me' },
	{ id: 'profile_held', key: 'GET /me/profile' }
];

test.describe('login-required screens follow logout without waiting for the check (contract 11)', () => {
	for (const s of SCREENS) {
		for (const h of HOLDS) {
			test(`checking_${s.id}_${h.id}_goes_to_web_first_address_on_other_tab_logout_before_check_ends`, async ({
				context
			}) => {
				const { a, b, tracker, held } = await twoTabsWithCheckingA(context, s.where, h.key);
				await logoutFromMore(b);
				await expectFirstAddressBeforeAndAfterRelease(a, held, h.key, tracker);
			});
		}
	}

	test('checking_diary_season_page_goes_to_web_first_address_on_other_tab_logout_before_check_ends', async ({
		context
	}) => {
		const { a, b, tracker, held } = await twoTabsWithCheckingA(context, '/diary/{seasonId}', 'GET /auth/me');
		await logoutFromMore(b);
		await expectFirstAddressBeforeAndAfterRelease(a, held, 'GET /auth/me', tracker);
	});

	test('checking_more_profile_goes_to_web_first_address_on_other_tab_logout_before_check_ends', async ({
		context
	}) => {
		const { a, b, tracker, held } = await twoTabsWithCheckingA(context, '/more/profile', 'GET /auth/me');
		await logoutFromMore(b);
		await expectFirstAddressBeforeAndAfterRelease(a, held, 'GET /auth/me', tracker);
	});

	test('checking_seasons_goes_to_web_first_address_on_other_tab_account_delete_before_check_ends', async ({
		context
	}) => {
		const { a, b, tracker, held } = await twoTabsWithCheckingA(context, '/seasons', 'GET /auth/me');
		// 탭 B: 번호 계정 삭제(미리 보기 → 인증번호 → POST /me/delete 204, 서버 세션 끝, 다른 탭에 알림)
		await b.bringToFront();
		await b.goto('/more/delete');
		await requestCode(b).click();
		await otpField(b).fill('123456');
		await expect.poll(() => pathname(b)).toBe('/');
		await expectFirstAddressBeforeAndAfterRelease(a, held, 'GET /auth/me', tracker);
	});

	test('loaded_diary_goes_to_web_first_address_on_other_tab_logout', async ({ context }) => {
		await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '시즌')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		await a.goto('/diary');
		await expect(tab(a, '시즌')).toBeVisible();
		await settle(a, tracker);
		await logoutFromMore(b);
		await a.bringToFront();
		await expect.poll(() => pathname(a)).toBe('/');
		await expect(phoneLogin(a)).toBeVisible();
	});
});
