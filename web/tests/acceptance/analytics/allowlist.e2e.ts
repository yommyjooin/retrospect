// 방문 분석 비콘은 로그인하지 않은 사람의 웹 첫 주소 화면(`/`)과 `/privacy`에서만 돈다(이슈 #787, PM 확정 12-26 2차).
// 닉네임·초대 코드·시즌 id가 든 경로는 나가지 않고, 로그인한 사람의 이동은 모두 앱 안 이동 그대로다.
// 가짜 비콘(helpers.ts)이 load와 탭 숨김 때 그 순간의 경로와 앞 문서를 적는다. 이동은 모두 실제 브라우저 이동이다.
// 로그인 뒤: docs/design/flows/01-entry.md 1-C(끝나면 시즌 탭 + 토스트 하나, 브라우저 뒤로는 `/` 앞 페이지),
// 다이어리: 11-azit-diary.md 화면 순서 5(보던 스크롤 자리), "다시 부르기"(바꾼 것이 없으면 다시 부르지 않음).
import { expect, test, type Page } from '@playwright/test';
import * as azit from '../azit-visit/helpers';
import { installApi as installAzitApi } from '../azit-visit/fake-api';
import * as diary from '../diary/helpers';
import type { SeedSeason } from '../diary/fake-api';
import { installApi as installLandingApi, type FakeApi, type FakeApiOptions } from '../flow-01c/fake-api';
import {
	BROKEN_LINK,
	LOGGED_IN_TOAST,
	YARD_PATH,
	codeField,
	codeLink,
	exactly,
	expectLanding,
	expectSeasonTab,
	phoneLoginFromLanding,
	statusWith,
	tree
} from '../flow-01c/helpers';
import { openLogoutSheet, openMoreScreen, sheetConfirm } from '../more-logout/helpers';
import {
	clickAppLink,
	documents,
	expectBeaconRan,
	expectNoBeaconHere,
	expectOnlyListedPathsReported,
	hideTab,
	installBeacon,
	pathOf,
	reports,
	screenAtBeacon,
	type Beacon
} from './helpers';
import { ALLOWED_PATHS, allRoutes } from './routes';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ROOM = `/azit/${azit.O}`;
const SEASON_IN_ROOM = `${ROOM}/${azit.CODE_XMAS}`;

const slug = (path: string) => path.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'root';
/** 비콘이 돌면 안 되는 주소: 목록 밖의 모든 라우트(폴더에서 읽음. 데모 빌드에만 있는 /demo·/dev는 뺀다) + 모르는 경로 + 다른 모양 */
const CLOSED: { id: string; path: string }[] = [
	...allRoutes()
		.filter((r) => !(ALLOWED_PATHS as readonly string[]).includes(r.id) && !/^\/(demo|dev)\//.test(r.id))
		.map((r) => ({ id: slug(r.id), path: r.fill(azit.CODE_XMAS) })),
	{ id: 'auth_kakao_with_query', path: '/auth/kakao?code=secret-code&state=secret-state' },
	{ id: 'unknown', path: '/nowhere/secret-value' },
	{ id: 'azit_upper_case', path: `/AZIT/${azit.CODE_XMAS}` },
	{ id: 'azit_trailing_slash', path: `/azit/${azit.CODE_XMAS}/` }
];

async function setup(page: Page, o: FakeApiOptions = {}): Promise<{ beacon: Beacon; api: FakeApi }> {
	const beacon = await installBeacon(page);
	return { beacon, api: await installLandingApi(page, o) };
}

/** 로그인하지 않은 사람이 첫 주소를 열고 비콘이 돌 때까지 */
async function openLandingWithBeacon(page: Page, o: FakeApiOptions = {}) {
	const s = await setup(page, o);
	await page.goto('/');
	await expectLanding(page);
	await expectBeaconRan(page);
	return s;
}

/** 이 탭에서 비콘이 한 번도 실리지 않았다 */
async function expectNeverLoaded(page: Page, beacon: Beacon): Promise<void> {
	await expectNoBeaconHere(page);
	await hideTab(page);
	expect(beacon.requests).toEqual([]);
	expect(await reports(page)).toEqual([]);
}

/** 문서를 새로 열지 않고 그 경로로 간다 */
async function moveInApp(page: Page, path: string): Promise<void> {
	const before = (await documents(page)).length;
	await clickAppLink(page, path);
	await expect.poll(() => pathOf(page)).toBe(path);
	expect((await documents(page)).length, `${path}: 앱 안 이동이다`).toBe(before);
}

test.describe('the first address', () => {
	test('logged_out_person_gets_the_beacon_only_after_the_login_screen_is_shown', async ({ page }) => {
		const { beacon, api } = await setup(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		expect(beacon.requests, '세션 확인 중').toEqual([]);
		gate.release();
		await expectLanding(page);
		await expectBeaconRan(page);
		expect(await screenAtBeacon(page), '비콘이 들어온 순간의 화면').toBe('login');
		expect(beacon.requests).toHaveLength(1);
		await expectOnlyListedPathsReported(page);
	});

	test('logged_in_person_moves_on_in_the_same_document_without_the_beacon', async ({ page }) => {
		const { beacon } = await setup(page, { loggedIn: true });
		await page.goto('/');
		await expectSeasonTab(page);
		await expectNeverLoaded(page, beacon);
		expect(await documents(page)).toEqual(['/']);
	});

	for (const [id, reply] of [
		['server_error', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`session_check_${id}_shows_the_login_screen_without_the_beacon`, async ({ page }) => {
			const { beacon, api } = await setup(page, { loggedIn: true });
			api.on('GET /auth/me', () => reply);
			await page.goto('/');
			await expectLanding(page);
			await expectNeverLoaded(page, beacon);
		});
	}

	test('visit_from_another_site_loads_the_beacon', async ({ page }) => {
		await setup(page);
		await page.goto('/', { referer: 'https://search.example.com/i/other-site-path' });
		await expectLanding(page);
		expect(await page.evaluate(() => document.referrer)).toContain('https://search.example.com/');
		await expectBeaconRan(page);
	});

	test('document_opened_from_an_invite_document_does_not_load_the_beacon', async ({ page }) => {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.evaluate(() => location.assign('/'));
		await expectLanding(page);
		// 앞 문서가 실제로 초대 주소였다(아니면 이 시험은 아무것도 보지 않는다)
		expect(await page.evaluate(() => document.referrer)).toContain(YARD_PATH);
		await expectNeverLoaded(page, beacon);
	});

	test('document_opened_from_the_first_address_loads_the_beacon_again', async ({ page }) => {
		const { beacon } = await openLandingWithBeacon(page);
		const before = (await reports(page)).length;
		await page.evaluate(() => location.assign('/?again=1'));
		await expect.poll(() => beacon.requests.length).toBe(2);
		await expectBeaconRan(page, before);
		await expectOnlyListedPathsReported(page);
	});

	test('document_that_was_an_invite_yard_does_not_load_the_beacon_on_the_first_address', async ({ page }) => {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		await expectNeverLoaded(page, beacon);
	});

	test('login_screen_after_logging_out_does_not_load_the_beacon', async ({ page }) => {
		const beacon = await installBeacon(page);
		await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expectLanding(page);
		expect(await documents(page)).toEqual(['/more']);
		await expectNeverLoaded(page, beacon);
	});

	test('the_beacon_request_carries_no_path_query_or_hash_of_the_page', async ({ page }) => {
		const { beacon } = await setup(page);
		await page.goto('/?from=/i/SECRET-CODE#/azit/SECRET-NAME');
		await expectBeaconRan(page);
		const [request] = beacon.requests;
		if (!request) throw new Error('비콘 요청이 없다');
		expect(new URL(request.url()).search).toBe('');
		const referer = (await request.allHeaders())['referer'];
		// 출처만이거나 없다
		expect(referer === undefined || new URL(referer).pathname === '/').toBe(true);
		expect(JSON.stringify([request.url(), referer ?? ''])).not.toMatch(/SECRET/);
		await expectOnlyListedPathsReported(page);
	});
});

test.describe('every other address', () => {
	for (const { id, path } of CLOSED) {
		// 로그인하지 않은 사람은 이 가운데 여럿에서 앱 안 이동으로 `/`에 온다. 그 문서에도 비콘은 없다
		for (const who of ['logged_out', 'logged_in'] as const) {
			test(`${who}_document_${id}_does_not_load_the_beacon`, async ({ page }) => {
				const { beacon } = await setup(page, { loggedIn: who === 'logged_in' });
				await page.goto(path);
				await expectNeverLoaded(page, beacon);
			});
		}

		test(`link_from_the_first_address_to_${id}_opens_a_new_document_without_the_beacon`, async ({ page }) => {
			const { beacon } = await openLandingWithBeacon(page);
			await clickAppLink(page, path);
			await expect.poll(async () => (await documents(page)).length).toBe(2);
			await expectNoBeaconHere(page);
			await hideTab(page);
			expect(beacon.requests).toHaveLength(1);
			expect((await reports(page)).map((r) => r.location)).toContain('/');
			await expectOnlyListedPathsReported(page);
		});
	}
});

test.describe('leaving the first address with the beacon', () => {
	test('link_pressed_before_the_beacon_file_arrives_also_opens_a_new_document', async ({ page }) => {
		const { beacon } = await setup(page);
		const release = beacon.hold();
		await page.goto('/', { waitUntil: 'commit' });
		await expect.poll(() => beacon.requests.length).toBe(1);
		await clickAppLink(page, YARD_PATH);
		await expect.poll(async () => (await documents(page)).length).toBe(2);
		release();
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	test('screens_on_the_first_address_open_and_close_in_the_same_document', async ({ page }) => {
		await openLandingWithBeacon(page);
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		await page.goBack();
		await expectLanding(page);
		expect(await documents(page)).toEqual(['/']);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	test('logging_in_opens_the_season_tab_in_a_new_document_with_its_toast', async ({ page }) => {
		const { beacon, api } = await openLandingWithBeacon(page, { isNewUser: false });
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		expect(await documents(page)).toEqual(['/', '/seasons']);
		await expectNoBeaconHere(page);
		await hideTab(page);
		expect(beacon.requests).toHaveLength(1);
		await expectOnlyListedPathsReported(page);
	});

	test('browser_back_after_logging_in_goes_to_the_page_before_the_first_address', async ({ page }) => {
		const { api } = await setup(page, { isNewUser: false });
		await page.goto(BROKEN_LINK);
		await page.goto('/');
		await expectLanding(page);
		await expectBeaconRan(page);
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await expectOnlyListedPathsReported(page);
	});
});

test.describe('browser back and forward', () => {
	/** 기록: 없는 초대 링크, 마당, `/`. 앱 안 이동으로 온 `/`를 새로 고쳐 비콘 문서로 만든다 */
	async function yardThenFirstAddress(page: Page) {
		const s = await setup(page);
		await page.goto(BROKEN_LINK);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		return s;
	}
	async function reloadIntoBeacon(page: Page) {
		await page.reload();
		await expectLanding(page);
		await expectBeaconRan(page);
	}

	test('back_to_an_invite_path_opens_a_new_document_and_keeps_the_history_order', async ({ page }) => {
		await yardThenFirstAddress(page);
		await reloadIntoBeacon(page);
		const docs = (await documents(page)).length;
		await page.goBack();
		await expect.poll(async () => (await documents(page)).length, '마당은 새 문서다').toBe(docs + 1);
		expect(pathOf(page)).toBe(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
		// 한 번 더 뒤로: 브라우저 기록 그대로 마당 앞의 화면이다
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await expectOnlyListedPathsReported(page);
	});

	test('forward_to_an_invite_path_opens_a_new_document', async ({ page }) => {
		await yardThenFirstAddress(page);
		await moveInApp(page, YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.goBack();
		await expectLanding(page);
		await reloadIntoBeacon(page);
		const docs = (await documents(page)).length;
		await page.goForward();
		await expect.poll(async () => (await documents(page)).length, '마당은 새 문서다').toBe(docs + 1);
		expect(pathOf(page)).toBe(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectOnlyListedPathsReported(page);
	});

	// 앞 이동이 아직 끝나지 않았을 때 다시 누른 뒤로. SvelteKit은 이동 중에 시작한 이동에 beforeNavigate를 부르지 않을 때가 있다
	// (@sveltejs/kit 3.5.0 client.js `if (!is_navigating)`와 그 주석)
	test('second_back_while_the_first_is_still_moving_opens_a_new_document', async ({ page }) => {
		await yardThenFirstAddress(page);
		await clickAppLink(page, '/?step=1');
		await expect.poll(() => new URL(page.url()).search).toBe('?step=1');
		await reloadIntoBeacon(page);
		const docs = (await documents(page)).length;
		await page.evaluate(() => {
			window.addEventListener('popstate', () => history.back(), { once: true });
			history.back();
		});
		await expect.poll(async () => (await documents(page)).length, '마당은 새 문서다').toBe(docs + 1);
		expect(pathOf(page)).toBe(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});
});

test.describe('a logged-in person keeps moving inside the app', () => {
	test('tabs_rooms_and_seasons_never_open_a_new_document_or_load_the_beacon', async ({ page }) => {
		const beacon = await installBeacon(page);
		await installAzitApi(page, { loggedIn: true, ...azit.world() });
		await page.goto('/seasons');
		await expect(diary.tabBar(page)).toBeVisible();
		for (const path of ['/diary', '/more', '/azit', ROOM]) await moveInApp(page, path);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await azit.seasonRow(page, azit.T_XMAS).click();
		await expect(azit.answerOf(page, azit.QA)).toBeVisible();
		expect(pathOf(page)).toBe(SEASON_IN_ROOM);
		await (await azit.backArrow(page)).click();
		await expect.poll(() => pathOf(page)).toBe(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/azit');
		expect(await documents(page)).toEqual(['/seasons']);
		await expectNeverLoaded(page, beacon);
	});

	for (const how of ['back_arrow', 'browser_back'] as const) {
		test(`${how}_to_the_diary_list_keeps_its_scroll_place_and_does_not_ask_again`, async ({ page }) => {
			const beacon = await installBeacon(page);
			const api = await diary.openDiaryList(page, { seasons: manySeasons() });
			const card = diary.cover(page, titleOf(11));
			await card.scrollIntoViewIfNeeded();
			expect(await page.evaluate(() => window.scrollY), '목록을 내렸다').toBeGreaterThan(0);
			const top = () => card.evaluate((el) => el.getBoundingClientRect().top);
			const before = await top();
			await diary.enterSeason(page, api, titleOf(11));
			const calls = api.callsTo('GET /me/diary').length;
			if (how === 'back_arrow') await (await diary.backArrow(page)).click();
			else await page.goBack();
			await expect.poll(() => pathOf(page)).toBe(diary.DIARY_PATH);
			await expect(card).toBeVisible();
			await expect.poll(async () => Math.abs((await top()) - before), '보던 스크롤 자리').toBeLessThanOrEqual(8);
			await expectNeverLoaded(page, beacon);
			expect(api.callsTo('GET /me/diary').length, '다시 부르지 않는다').toBe(calls);
			expect(await documents(page)).toEqual([diary.DIARY_PATH]);
		});
	}
});

const titleOf = (i: number) => `책장 ${String(i).padStart(2, '0')}번 모임`;
/** 목록이 한 화면을 넘는 시즌 14개(공개 전, 같은 해) */
function manySeasons(): SeedSeason[] {
	const base = Date.parse('2027-11-30T19:00:00+09:00');
	return Array.from({ length: 14 }, (_, k) => ({
		title: titleOf(k + 1),
		revealAt: new Date(base - (k + 1) * 86_400_000).toISOString(),
		answers: [{ question: `${k + 1}번 모임에서 떠올린 장면은?`, body: '창가의 귤' }]
	}));
}
