// 로그인이 필요한 화면은 로그아웃을 바로 따라간다(#598, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 11).
// 11: 이 탭의 상태가 out이 되면(다른 탭의 logout·계정 삭제 알림, 요청의 401) 로그인이 필요한 화면은 진행 중인 세션 확인을
//     기다리지 않고 바로 웹 첫 주소(`/`)로 바꿔 넣는다. "불러오는 중"이어도, 확인이 끝난 뒤여도 같다. 늦게 온 확인 응답은 버린다.
// 확인 응답을 붙잡은 채로 "/"와 로그인 버튼을 단언한다(기다림은 expect 기본 시간까지, 고정 sleep 없음). 그 뒤 놓아도 "/"에 머문다.
// 대상은 다른 탭의 logout·계정 삭제 알림뿐이다(ca9a339). 요청의 401은 이 파일이 보지 않는다(2-3, #561).
// 시즌 만들기(/seasons/new)도 만들기용 로그인 시트 없이 웹 첫 주소(Q1-598a A). 초대 마당(/i/[code])은 대상이 아니다: 주소를 바꾸지 않는다(3a28009). 모습이 바뀌는 때는 #607.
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
import { CARD_NAMES, STEP1, setCard, stepHeading } from '../flow-04/helpers';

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
	await a.goto(
		where
			.replace('{seasonId}', api.season.id)
			.replace('{code}', api.season.invite_code)
	);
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
	await expectNoSheetNoToast(a);
	const mark = tracker.navigations.length;
	await releaseAndSettle(a, held, PATH_OF[key], { inFlight: () => tracker.inFlight() });
	expect(pathname(a)).toBe('/');
	expect(tracker.navigations.slice(mark).filter((p) => p !== '/')).toEqual([]);
	await expect(phoneLogin(a)).toBeVisible();
	// 놓은 뒤에도 시트(만들기용 로그인 시트 포함)·토스트가 없다(QA M13)
	await expectNoSheetNoToast(a);
}

/** 바꿔 넣은 웹 첫 주소: 시트(만들기용 로그인 시트 포함)도 토스트도 없다 */
async function expectNoSheetNoToast(a: Page) {
	await expect(a.getByRole('dialog')).toHaveCount(0);
	await expect(a.getByRole('status').filter({ hasText: /\S/ })).toHaveCount(0);
}

const SCREENS = [
	{ id: 'seasons', where: '/seasons' },
	{ id: 'more', where: '/more' },
	{ id: 'diary', where: '/diary' },
	{ id: 'seasons_new', where: '/seasons/new' },
	{ id: 'azit', where: '/azit' }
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

	test('checking_season_manage_goes_to_web_first_address_on_other_tab_logout_before_check_ends', async ({
		context
	}) => {
		const { a, b, tracker, held } = await twoTabsWithCheckingA(context, '/i/{code}/manage', 'GET /auth/me');
		await logoutFromMore(b);
		await expectFirstAddressBeforeAndAfterRelease(a, held, 'GET /auth/me', tracker);
	});

	test('checking_other_azit_goes_to_web_first_address_on_other_tab_logout_before_check_ends', async ({
		context
	}) => {
		const { a, b, tracker, held } = await twoTabsWithCheckingA(
			context,
			`/azit/${encodeURIComponent('다른이')}`,
			'GET /auth/me'
		);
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

	test('loaded_season_create_goes_to_web_first_address_without_login_sheet_on_other_tab_logout', async ({ context }) => {
		await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '시즌')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		await a.goto('/seasons/new');
		// 1단계가 다 그려짐: 단계 제목과 세트 카드 radio(flows 10 1단계). #731(12-21 "테마 칸은 없애고")로 1단계에 글 칸이 없다
		await expect(stepHeading(a, STEP1)).toBeVisible();
		for (const name of CARD_NAMES) await expect(setCard(a, name)).toBeVisible();
		await settle(a, tracker);
		await logoutFromMore(b);
		await a.bringToFront();
		await expect.poll(() => pathname(a)).toBe('/');
		await expect(phoneLogin(a)).toBeVisible();
		await expectNoSheetNoToast(a);
	});
});

test('loaded_azit_tab_goes_to_web_first_address_on_other_tab_logout', async ({ context }) => {
	await installSharedApi(context, { loggedIn: true, seasons: [{}] });
	const b = await context.newPage();
	await b.goto('/more');
	await expect(tab(b, '시즌')).toBeVisible();
	const a = await context.newPage();
	const tracker = trackApi(a);
	await a.goto('/azit');
	// 가짜 서버에 아지트 끝점이 없어 기념품 읽기는 실패 줄이다. 로그인이 필요한 화면이 그려진 것만 본다
	await expect(a.getByRole('img', { name: '내 아지트 방' })).toBeVisible();
	await settle(a, tracker);
	expect(pathname(a)).toBe('/azit');
	await logoutFromMore(b);
	await a.bringToFront();
	await expect.poll(() => pathname(a)).toBe('/');
	await expect(phoneLogin(a)).toBeVisible();
	await expect(a.getByRole('dialog')).toHaveCount(0);
});

test.describe('screens usable without login are not the target of contract 11', () => {
	/** 마당의 "나" 버튼("{닉네임}(나)"). 로그인한 채 연 마당인지 보는 표지 */
	const meInYard = (p: Page) => p.getByRole('button', { name: /\(나\)$/ });
	/** 마당 머리의 ←. 로그인한 채 연 마당인지 보는 표지. 로그인 전 모습으로 바뀌는 때는 #607 */
	const backInYard = (p: Page) => p.getByRole('button', { name: '시즌 목록으로', exact: true });


	/** 로그인한 채 연 초대 마당("나" 버튼이 보임). B는 더보기 */
	async function yardOpenWhileLoggedIn(context: BrowserContext) {
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '시즌')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		const yard = `/i/${api.season.invite_code}`;
		await a.goto(yard);
		await expect(meInYard(a)).toBeVisible();
		await expect(backInYard(a)).toBeVisible();
		await settle(a, tracker);
		return { a, b, tracker, yard };
	}

	test('invite_yard_stays_on_its_address_on_other_tab_logout', async ({ context }) => {
		const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
		const mark = tracker.navigations.length;
		await logoutFromMore(b);
		await a.bringToFront();
		await settle(a, tracker);
		expect(pathname(a)).toBe(yard);
		expect(tracker.navigations.slice(mark).filter((p) => p !== yard)).toEqual([]);
		await expect(phoneLogin(a)).toHaveCount(0);
	});

	test('writing_in_invite_yard_stays_on_the_yard_address_on_other_tab_logout', async ({ context }) => {
		const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
		await a.getByRole('button', { name: '트리: 질문 보기' }).click();
		await a
			.getByRole('dialog', { name: '질문에 답하기' })
			.getByRole('button', { name: /, 쓰기$/ })
			.first()
			.click();
		const paper = a.locator('textarea');
		await expect(paper).toBeEditable();
		const mark = tracker.navigations.length;
		await logoutFromMore(b);
		await a.bringToFront();
		await settle(a, tracker);
		expect(pathname(a)).toBe(yard);
		expect(tracker.navigations.slice(mark).filter((p) => p !== yard)).toEqual([]);
		await expect(phoneLogin(a)).toHaveCount(0);
		// 쓰던 글이 남는지는 #605. 글쓰기를 닫은 뒤에도 마당 주소다
		const close = a.getByRole('button', { name: '쓰지 않고 닫기', exact: true });
		if (await close.isVisible()) await close.click();
		await settle(a, tracker);
		expect(pathname(a)).toBe(yard);
	});
});
