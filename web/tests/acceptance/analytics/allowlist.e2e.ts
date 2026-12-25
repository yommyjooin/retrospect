// 방문 분석 비콘은 실어도 되는 경로에서만 돌고, 닉네임·초대 코드·시즌 id가 든 경로는 나가지 않는다(이슈 #787, PM 확정 12-26).
// 가짜 비콘(helpers.ts)이 load와 탭 숨김 때 그 순간의 경로와 앞 문서를 적는다. 이동은 모두 실제 브라우저 이동이다.
// 돌아오는 곳: docs/design/flows/11-azit-diary.md 다이어리 화면 순서 5(←·기기 뒤로 → 시즌 목록, 보던 스크롤 자리),
// "얼굴 누르기 → 아지트" 표 "이동"(기록 하나, 기기 뒤로·머리 ← → 누른 화면), "마당 ←" 표 "브라우저 뒤로 가기"(브라우저 기록 그대로).
import { expect, test, type Locator, type Page } from '@playwright/test';
import * as azit from '../azit-visit/helpers';
import { installApi as installAzitApi } from '../azit-visit/fake-api';
import * as diary from '../diary/helpers';
import type { SeedSeason } from '../diary/fake-api';
import {
	clickAppLink,
	documents,
	expectBeaconRan,
	expectNoBeaconHere,
	expectOnlyListedPathsReported,
	hideTab,
	installBeacon,
	pathOf,
	reports
} from './helpers';
import { ALLOWED_PATHS, allRoutes } from './routes';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ROOM = `/azit/${azit.O}`;
const SEASON_IN_ROOM = `${ROOM}/${azit.CODE_XMAS}`;

const slug = (path: string) => path.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'root';
/** 비콘이 돌면 안 되는 주소: 매개변수가 있는 모든 라우트(폴더에서 읽음) + 카카오 돌아오는 주소 + 모르는 경로 + 다른 모양 */
const CLOSED: { id: string; path: string }[] = [
	...allRoutes()
		.filter((r) => r.hasParam)
		.map((r) => ({ id: slug(r.id), path: r.fill(azit.CODE_XMAS) })),
	{ id: 'auth_kakao', path: '/auth/kakao?code=secret-code&state=secret-state' },
	{ id: 'unknown', path: '/nowhere/secret-value' },
	{ id: 'azit_upper_case', path: `/AZIT/${azit.CODE_XMAS}` },
	{ id: 'azit_trailing_slash', path: `/azit/${azit.CODE_XMAS}/` }
];

async function setup(page: Page) {
	const beacon = await installBeacon(page);
	await installAzitApi(page, { loggedIn: true, ...azit.world() });
	return beacon;
}

/** 문서를 새로 열지 않고 그 경로로 간다 */
async function moveInApp(page: Page, path: string): Promise<void> {
	const before = (await documents(page)).length;
	await clickAppLink(page, path);
	await expect.poll(() => pathOf(page)).toBe(path);
	expect((await documents(page)).length, `${path}: 앱 안 이동이다`).toBe(before);
}

test.describe('which documents load the beacon', () => {
	// /privacy는 아직 라우트가 없다. path-allowlist.test.ts가 본다
	const existing = new Set(allRoutes().map((r) => r.id));
	for (const path of ALLOWED_PATHS.filter((p) => existing.has(p))) {
		test(`document_${slug(path)}_loads_the_beacon`, async ({ page }) => {
			const beacon = await setup(page);
			await page.goto(path);
			await expectBeaconRan(page);
			expect(beacon.requests).toHaveLength(1);
			await expectOnlyListedPathsReported(page);
		});
	}

	for (const { id, path } of CLOSED) {
		test(`document_${id}_does_not_load_the_beacon`, async ({ page }) => {
			const beacon = await setup(page);
			await page.goto(path);
			await expectNoBeaconHere(page);
			await hideTab(page);
			expect(beacon.requests).toEqual([]);
			expect(await reports(page)).toEqual([]);
		});
	}

	test('a_listed_document_opened_from_a_document_with_a_nickname_does_not_load_the_beacon', async ({ page }) => {
		const beacon = await setup(page);
		await page.goto(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await page.evaluate(() => location.assign('/more'));
		await expect.poll(() => pathOf(page)).toBe('/more');
		await expectNoBeaconHere(page);
		// 앞 문서가 실제로 닉네임 주소였다(아니면 이 시험은 아무것도 보지 않는다)
		expect(decodeURIComponent(await page.evaluate(() => document.referrer))).toContain(ROOM);
		expect(beacon.requests).toEqual([]);
	});

	test('a_listed_document_opened_from_a_listed_document_loads_the_beacon', async ({ page }) => {
		const beacon = await setup(page);
		await page.goto('/more');
		await expectBeaconRan(page);
		const before = (await reports(page)).length;
		await page.evaluate(() => location.assign('/seasons'));
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(() => beacon.requests.length).toBe(2);
		await expectBeaconRan(page, before);
	});

	test('the_beacon_request_carries_no_path_query_or_hash_of_the_page', async ({ page }) => {
		const beacon = await setup(page);
		await page.goto('/more?from=/i/SECRET-CODE#/azit/SECRET-NAME');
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

test.describe('leaving a document that has the beacon', () => {
	for (const { id, path } of CLOSED) {
		test(`link_to_${id}_opens_a_new_document_without_the_beacon`, async ({ page }) => {
			const beacon = await setup(page);
			await page.goto('/more');
			await expectBeaconRan(page);
			await clickAppLink(page, path);
			await expect.poll(async () => (await documents(page)).length).toBe(2);
			await expectNoBeaconHere(page);
			await hideTab(page);
			expect(beacon.requests).toHaveLength(1);
			expect((await reports(page)).map((r) => r.location)).toContain('/more');
			await expectOnlyListedPathsReported(page);
		});
	}

	test('link_pressed_before_the_beacon_file_arrives_also_opens_a_new_document', async ({ page }) => {
		const beacon = await setup(page);
		const release = beacon.hold();
		await page.goto('/more', { waitUntil: 'commit' });
		await expect.poll(() => beacon.requests.length).toBe(1);
		await clickAppLink(page, ROOM);
		await expect.poll(async () => (await documents(page)).length).toBe(2);
		release();
		await azit.waitRoomReady(page, azit.T_XMAS);
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	test('moving_between_listed_paths_stays_in_the_app', async ({ page }) => {
		await setup(page);
		await page.goto('/more');
		await expectBeaconRan(page);
		await moveInApp(page, '/seasons');
		await moveInApp(page, '/diary');
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	test('browser_back_to_a_nickname_path_opens_a_new_document_and_keeps_the_history_order', async ({ page }) => {
		const beacon = await setup(page);
		// 기록: /azit, 방(비콘 없음), /seasons, /more. /more를 새로 고쳐 비콘 문서로 만든다
		await page.goto('/azit');
		await expectBeaconRan(page);
		await page.goto(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await moveInApp(page, '/seasons');
		await moveInApp(page, '/more');
		const before = (await reports(page)).length;
		await page.reload();
		await expect.poll(() => beacon.requests.length, '/more 문서에 비콘이 있다').toBe(2);
		await expectBeaconRan(page, before);
		await expect(diary.tabBar(page)).toBeVisible();
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect(diary.tabItem(page, '시즌')).toHaveAttribute('aria-current', 'page');
		const docs = (await documents(page)).length;
		await page.goBack();
		await expect.poll(async () => (await documents(page)).length, '방은 새 문서다').toBe(docs + 1);
		expect(pathOf(page)).toBe(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
		// 한 번 더 뒤로: 브라우저 기록 그대로 방 앞의 화면이다
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/azit');
		await expectOnlyListedPathsReported(page);
	});

	// 앞 이동이 아직 끝나지 않았을 때 다시 누른 이동. SvelteKit은 이동 중에 시작한 이동에 beforeNavigate를 부르지 않을 때가 있다
	// (@sveltejs/kit 3.5.0 client.js `if (!is_navigating)`와 그 주석). beforeNavigate만 쓰는 구현은 browser_back에서 실패했다
	for (const how of ['browser_back', 'link'] as const) {
		test(`${how}_to_a_nickname_path_while_another_move_is_still_loading_opens_a_new_document`, async ({ page }) => {
			await setup(page);
			// 기록: 방, /seasons, /more. /more를 새로 고쳐 비콘 문서로 만든다(/seasons 화면 코드는 아직 받지 않았다)
			await page.goto(ROOM);
			await azit.waitRoomReady(page, azit.T_XMAS);
			await moveInApp(page, '/seasons');
			await moveInApp(page, '/more');
			await page.reload();
			await expectBeaconRan(page);
			await expect(diary.tabBar(page)).toBeVisible();
			const docs = (await documents(page)).length;
			// 앞 이동이 끝나지 않게 화면 코드를 붙잡는다
			let release = () => {};
			const gate = new Promise<void>((r) => (release = r));
			await page.route(/\/_app\/.*\.js/, async (route) => {
				await gate;
				await route.continue().catch(() => undefined);
			});
			if (how === 'browser_back') {
				await page.evaluate(() => {
					window.addEventListener('popstate', () => history.back(), { once: true });
					history.back();
				});
				await expect.poll(() => pathOf(page)).toBe(ROOM);
			} else {
				await clickAppLink(page, '/seasons');
				await clickAppLink(page, ROOM);
			}
			release();
			await expect.poll(async () => (await documents(page)).length, '방은 새 문서다').toBe(docs + 1);
			await expect.poll(() => pathOf(page)).toBe(ROOM);
			await azit.waitRoomReady(page, azit.T_XMAS);
			await expectNoBeaconHere(page);
			await hideTab(page);
			await expectOnlyListedPathsReported(page);
		});
	}

	test('browser_forward_to_a_nickname_path_opens_a_new_document', async ({ page }) => {
		const beacon = await setup(page);
		// 기록: 방, /more, /seasons, 방 시즌. /seasons로 돌아와 새로 고쳐 비콘 문서로 만든다
		await page.goto(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await moveInApp(page, '/more');
		await moveInApp(page, '/seasons');
		await moveInApp(page, SEASON_IN_ROOM);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await page.reload();
		await expect.poll(() => beacon.requests.length, '/seasons 문서에 비콘이 있다').toBe(1);
		await expectBeaconRan(page);
		await expect(diary.tabBar(page)).toBeVisible();
		const docs = (await documents(page)).length;
		await page.goForward();
		await expect.poll(async () => (await documents(page)).length, '방 시즌은 새 문서다').toBe(docs + 1);
		expect(pathOf(page)).toBe(SEASON_IN_ROOM);
		await expect(azit.answerOf(page, azit.QA)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectOnlyListedPathsReported(page);
	});
});

test.describe('what the person was doing still works', () => {
	test('a_document_without_the_beacon_keeps_moving_inside_the_app', async ({ page }) => {
		const beacon = await setup(page);
		await page.goto(ROOM);
		await azit.waitRoomReady(page, azit.T_XMAS);
		await azit.seasonRow(page, azit.T_XMAS).click();
		await expect(azit.answerOf(page, azit.QA)).toBeVisible();
		expect(pathOf(page)).toBe(SEASON_IN_ROOM);
		await page.goBack();
		await azit.waitRoomReady(page, azit.T_XMAS);
		await moveInApp(page, '/more');
		await moveInApp(page, ROOM);
		expect(await documents(page)).toEqual([ROOM]);
		expect(beacon.requests).toEqual([]);
	});

	for (const how of ['back_arrow', 'browser_back'] as const) {
		test(`${how}_from_a_room_opened_on_my_azit_returns_to_my_azit`, async ({ page }) => {
			await setup(page);
			await page.goto('/azit');
			await expectBeaconRan(page);
			const start = pathOf(page);
			await clickAppLink(page, ROOM);
			await expect.poll(() => pathOf(page)).toBe(ROOM);
			await azit.waitRoomReady(page, azit.T_XMAS);
			await azit.seasonRow(page, azit.T_XMAS).click();
			await expect(azit.answerOf(page, azit.QA)).toBeVisible();
			for (const back of [ROOM, start]) {
				if (how === 'back_arrow') await (await azit.backArrow(page)).click();
				else await page.goBack();
				await expect.poll(() => pathOf(page)).toBe(back);
				if (back === ROOM) await azit.waitRoomReady(page, azit.T_XMAS);
			}
			await hideTab(page);
			await expectOnlyListedPathsReported(page);
		});

		test(`${how}_from_a_diary_season_card_returns_to_the_list`, async ({ page }) => {
			await installBeacon(page);
			const { card } = await openCardAndReturn(page, how);
			await expect(card).toBeVisible();
			await hideTab(page);
			await expectOnlyListedPathsReported(page);
		});

		test(`${how}_from_a_diary_season_card_keeps_the_scroll_place_of_the_list`, async ({ page }) => {
			await installBeacon(page);
			const { card, before } = await openCardAndReturn(page, how);
			await expect
				.poll(async () => Math.abs((await topOf(card)) - before), '보던 스크롤 자리')
				.toBeLessThanOrEqual(120);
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

const topOf = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);

/** 비콘이 있는 다이어리 목록을 내려 시즌 카드로 들어갔다가 돌아온다 */
async function openCardAndReturn(page: Page, how: 'back_arrow' | 'browser_back') {
	const api = await diary.openDiaryList(page, { seasons: manySeasons() });
	await expectBeaconRan(page);
	const title = titleOf(11);
	const card = diary.cover(page, title);
	await card.scrollIntoViewIfNeeded();
	expect(await page.evaluate(() => window.scrollY), '목록을 내렸다').toBeGreaterThan(0);
	const before = await topOf(card);
	await diary.enterSeason(page, api, title);
	expect((await documents(page)).at(-1), '시즌 안 화면은 새 문서다').toBe(diary.seasonPathOf(api, title));
	await expectNoBeaconHere(page);
	if (how === 'back_arrow') await (await diary.backArrow(page)).click();
	else await page.goBack();
	await expect.poll(() => pathOf(page)).toBe(diary.DIARY_PATH);
	return { card, before };
}
