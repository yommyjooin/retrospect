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
import {
	CODE,
	CODE_NORMAL,
	KAKAO_STATE,
	installApi as installLandingApi,
	type FakeApi,
	type FakeApiOptions
} from '../flow-01c/fake-api';
import {
	BROKEN_LINK,
	LOGGED_IN_TOAST,
	YARD_PATH,
	codeField,
	codeLink,
	exactly,
	expectLanding,
	expectSeasonTab,
	kakaoLogin,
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
	REPORTED,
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
		// 앞 페이지도 목록 안이어야 `/`가 비콘 문서다. /privacy는 #120 전에는 없는 화면이지만 주소와 기록은 같다
		await page.goto('/privacy');
		await page.waitForLoadState('networkidle');
		const before = (await reports(page)).length;
		await page.goto('/');
		await expectLanding(page);
		await expectBeaconRan(page, before);
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/privacy');
		await expectOnlyListedPathsReported(page);
	});
});

// PM 확정 12-26 4차: 이 탭이 목록 밖 경로에 있었던 적이 있으면 이 탭에서는 싣지 않는다(sessionStorage 표시).
// 앞 문서의 앱 안 기록은 새로고침이나 같은 주소를 새로 연 뒤에도 같은 문서에 남는다. 그래서 문서가 열린 방법으로는 막을 수 없다.
test.describe('a tab that has been outside the list', () => {
	/** 기록: 없는 초대 링크, 마당, `/`(마당에서 앱 안 이동으로 옴). `/`를 새로 고친다 */
	async function reloadFirstAddressReachedFromYard(page: Page) {
		await page.goto(BROKEN_LINK);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		await page.reload();
		await expectLanding(page);
	}

	test('reload_in_a_tab_that_stayed_on_the_first_address_reports_only_that_address', async ({ page }) => {
		// 이때 싣는지는 정하지 않았다. 새지 않는 것만 본다
		await openLandingWithBeacon(page);
		await page.reload();
		await expectLanding(page);
		await page.waitForLoadState('networkidle');
		await clickAppLink(page, YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	for (const how of ['browser_back', 'link', 'new_document'] as const) {
		test(`first_address_reached_from_the_yard_by_${how}_does_not_load_the_beacon`, async ({ page }) => {
			const { beacon } = await openLandingWithBeacon(page);
			await clickAppLink(page, YARD_PATH);
			await expect(tree(page)).toBeVisible();
			if (how === 'browser_back') await page.goBack();
			else if (how === 'link') await clickAppLink(page, '/');
			else await page.goto('/');
			await expectLanding(page);
			await expectNoBeaconHere(page);
			await hideTab(page);
			expect(beacon.requests, '처음 연 `/`의 요청 하나뿐').toHaveLength(1);
			await expectOnlyListedPathsReported(page);
		});
	}

	test('first_address_after_cancelling_kakao_does_not_load_the_beacon', async ({ page }) => {
		const { beacon, api } = await openLandingWithBeacon(page);
		api.kakaoBack = { error: 'access_denied', state: KAKAO_STATE };
		await kakaoLogin(page).click();
		// 카카오가 돌려보낸 /auth/kakao 문서를 지나 `/`로 온다
		await expect.poll(async () => (await documents(page)).at(-1)).toBe('/auth/kakao');
		await expectLanding(page);
		await expectNoBeaconHere(page);
		await hideTab(page);
		expect(beacon.requests).toHaveLength(1);
		await expectOnlyListedPathsReported(page);
	});

	test('another_new_tab_still_loads_the_beacon', async ({ page, context }) => {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		const other = await context.newPage();
		const otherBeacon = await installBeacon(other);
		await other.goto('/');
		await expectLanding(other);
		await expectBeaconRan(other);
		expect(otherBeacon.requests).toHaveLength(1);
		await expectNeverLoaded(page, beacon);
	});

	// noopener 새 탭은 sessionStorage를 물려받지 않아 탭의 표시가 없다. 앞 문서(referrer)만 어디서 왔는지 말한다
	for (const { from, path, expected } of [
		{ from: 'the_yard', path: YARD_PATH, expected: 'does_not_load' },
		{ from: 'the_first_address', path: '/', expected: 'loads' }
	]) {
		test(`first_address_in_a_noopener_tab_opened_from_${from}_${expected}_the_beacon`, async ({ page, context }) => {
			const { beacon } = await setup(page);
			// 새 탭은 열리자마자 시작하므로 시험용 토큰을 문맥 전체에 둔다
			await context.addInitScript(() => {
				(globalThis as { __cwaToken?: string }).__cwaToken = 'e2e-token';
			});
			await page.goto(path);
			if (path === '/') await expectBeaconRan(page);
			else await expect(tree(page)).toBeVisible();
			const before = beacon.requests.length;
			const opened = context.waitForEvent('page');
			await page.evaluate(() => {
				const a = document.createElement('a');
				a.href = '/';
				a.target = '_blank';
				a.rel = 'noopener';
				document.body.appendChild(a);
				a.click();
			});
			const tab = await opened;
			await expectLanding(tab);
			expect(new URL(await tab.evaluate(() => document.referrer)).pathname, '앞 문서').toBe(path);
			if (expected === 'loads') await expect.poll(() => beacon.requests.length).toBe(before + 1);
			else {
				await expectNoBeaconHere(tab);
				expect(beacon.requests).toEqual([]);
			}
		});
	}

	// QA가 90fa3b87에서 찾은 길: 같은 주소를 새로 열면 브라우저는 기록을 바꿔 넣고, 앞의 마당 기록은 새 문서와 이어진 채 남는다
	for (const how of ['assign', 'replace', 'document_link', 'address_bar'] as const) {
		for (const file of ['on_time', 'late'] as const) {
			test(`same_address_opened_anew_by_${how}_then_back_with_the_beacon_file_${file}_reports_no_invite_path`, async ({
				page
			}) => {
				const { beacon } = await setup(page);
				await page.goto(YARD_PATH);
				await expect(tree(page)).toBeVisible();
				await moveInApp(page, '/');
				await expectLanding(page);
				const releaseBeacon = file === 'late' ? beacon.hold() : () => {};
				await openSameAddress(page, how);
				await goBackOverSlowDocument(page, beacon, releaseBeacon);
				await expectOnlyListedPathsReported(page);
				await expectNeverLoaded(page, beacon);
			});
		}
	}

	test('the_mark_kept_in_the_tab_holds_no_address_code_or_nickname', async ({ page }) => {
		await setup(page, { loggedIn: true });
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, ROOM);
		await moveInApp(page, '/seasons');
		const kept = await page.evaluate(() =>
			Object.entries({ ...sessionStorage }).filter(([k]) => !k.startsWith('__test_') && !k.startsWith('sveltekit:'))
		);
		expect(kept.length, '표시가 있다').toBeGreaterThan(0);
		const text = decodeURIComponent(JSON.stringify(kept)).toUpperCase();
		for (const secret of [CODE, CODE_NORMAL, azit.O, '/I/', '/AZIT', '/SEASONS']) expect(text).not.toContain(secret);
	});

	for (const mode of ['reading', 'writing'] as const) {
		test(`first_address_does_not_load_the_beacon_when_session_storage_blocks_${mode}`, async ({ page }) => {
			const { beacon } = await setup(page);
			await page.addInitScript((m) => {
				const denied = () => {
					throw new DOMException('denied', 'SecurityError');
				};
				// sessionStorage 자체가 던지면 비콘과 상관없이 앱이 500 화면이 된다(토큰이 없어도 같다). 그래서 읽기·쓰기 함수만 막는다
				const own = window.sessionStorage;
				const name = m === 'reading' ? 'getItem' : 'setItem';
				const real = Object.getOwnPropertyDescriptor(Storage.prototype, name)?.value as (...a: string[]) => unknown;
				Object.defineProperty(Storage.prototype, name, {
					configurable: true,
					value(this: Storage, ...args: string[]) {
						if (this === own) denied();
						return real.apply(this, args);
					}
				});
			}, mode);
			await page.goto('/');
			await expectLanding(page);
			await expectNoBeaconHere(page);
			expect(beacon.requests).toEqual([]);
		});
	}

	test('back_to_the_yard_after_a_reload_keeps_the_history_order_without_the_beacon', async ({ page }) => {
		const { beacon } = await setup(page);
		await reloadFirstAddressReachedFromYard(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.goForward();
		await expectLanding(page);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe(BROKEN_LINK);
		await expectNeverLoaded(page, beacon);
	});

	// 앞 이동이 아직 끝나지 않았을 때 다시 누른 뒤로. SvelteKit은 이동 중에 시작한 이동에 beforeNavigate를 부르지 않을 때가 있다
	// (@sveltejs/kit 3.5.0 client.js `if (!is_navigating)`와 그 주석)
	test('second_back_while_the_first_is_still_moving_reaches_the_yard_without_the_beacon', async ({ page }) => {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		await clickAppLink(page, '/?step=1');
		await expect.poll(() => new URL(page.url()).search).toBe('?step=1');
		await page.reload();
		await expectLanding(page);
		await page.evaluate(() => {
			window.addEventListener('popstate', () => history.back(), { once: true });
			history.back();
		});
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectNeverLoaded(page, beacon);
	});

	// QA가 24f1f94a에서 재현한 길: 주소는 뒤로를 누른 순간 마당으로 바뀌고, 느린 새 문서를 기다리는 동안 늦게 온 비콘이 그 주소를 보고했다
	test('beacon_file_arriving_after_back_while_the_next_document_is_slow_does_not_report_the_invite_path', async ({
		page
	}) => {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		const releaseBeacon = beacon.hold();
		await page.reload({ waitUntil: 'commit' });
		await expectLanding(page);
		await goBackOverSlowDocument(page, beacon, releaseBeacon);
		await expectOnlyListedPathsReported(page);
		await expectNeverLoaded(page, beacon);
	});

	test('beacon_file_arriving_after_a_link_while_the_next_document_is_slow_reports_only_the_first_address', async ({
		page
	}) => {
		const { beacon } = await setup(page);
		const releaseBeacon = beacon.hold();
		await page.goto('/', { waitUntil: 'commit' });
		await expect.poll(() => beacon.requests.length).toBe(1);
		const releaseDocument = await holdDocument(page, YARD_PATH);
		await clickAppLink(page, YARD_PATH);
		releaseBeacon();
		releaseDocument();
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await expectOnlyListedPathsReported(page);
	});
});

// 첫 방어(탭의 표시)가 사라진 상태를 만든다: 마당에 있었던 탭의 sessionStorage를 지우고 `/`를 새로 연다.
// 비콘 문서에 마당 기록이 이어져 있다. 이때도 둘째 방어(뒤로 갈 때 새 문서, 떠날 때 보고 막음, 늦은 파일 막음)가 새지 않게 한다.
test.describe('second defence when the mark is lost', () => {
	async function beaconDocumentWithYardHistory(page: Page, hold = false) {
		const { beacon } = await setup(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await moveInApp(page, '/');
		await expectLanding(page);
		await forgetTabOnNextDocument(page);
		const release = hold ? beacon.hold() : () => {};
		await openSameAddress(page, 'assign');
		await expect.poll(() => beacon.requests.length, '표시가 없어 비콘을 싣는다').toBe(1);
		return { beacon, release };
	}

	test('back_to_the_yard_opens_a_new_document_and_reports_only_the_first_address', async ({ page }) => {
		await beaconDocumentWithYardHistory(page);
		await expectBeaconRan(page);
		const docs = (await documents(page)).length;
		await page.goBack();
		await expect.poll(async () => (await documents(page)).length, '마당은 새 문서다').toBe(docs + 1);
		await expect(tree(page)).toBeVisible();
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});

	test('beacon_file_arriving_after_back_while_the_yard_document_is_slow_reports_nothing', async ({ page }) => {
		const { beacon, release } = await beaconDocumentWithYardHistory(page, true);
		await goBackOverSlowDocument(page, beacon, release);
		await expectNoBeaconHere(page);
		await hideTab(page);
		await expectOnlyListedPathsReported(page);
	});
});

test.describe('the logged-in toast carried to the next document', () => {
	/** 비콘 문서에서 로그인해 시즌 탭(새 문서)에서 토스트를 본다 */
	async function logInAndSeeToast(page: Page) {
		await watchToast(page);
		const { api } = await openLandingWithBeacon(page, { isNewUser: false });
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
	}

	test('toast_is_shown_once_and_not_again_after_a_reload', async ({ page }) => {
		await logInAndSeeToast(page);
		await page.reload();
		await expectSeasonTab(page);
		await page.waitForLoadState('networkidle');
		expect(await toastSeen(page)).toEqual(['/seasons']);
	});

	test('toast_is_shown_once_and_not_again_when_the_season_tab_is_opened_anew', async ({ page }) => {
		await logInAndSeeToast(page);
		for (const path of ['/more', '/seasons']) {
			await page.goto(path);
			await expect(diary.tabBar(page)).toBeVisible();
			await page.waitForLoadState('networkidle');
		}
		await expectSeasonTab(page);
		expect(await toastSeen(page)).toEqual(['/seasons']);
	});

	test('toast_is_shown_once_and_not_again_after_moving_to_other_tabs', async ({ page }) => {
		await logInAndSeeToast(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST)), '스스로 사라진다').toHaveCount(0, { timeout: 15_000 });
		for (const path of ['/more', '/diary', '/seasons']) await moveInApp(page, path);
		await page.goto('/more');
		await expect(diary.tabBar(page)).toBeVisible();
		await page.waitForLoadState('networkidle');
		expect(await toastSeen(page)).toEqual(['/seasons']);
	});

	test('toast_does_not_come_late_on_another_screen_when_the_next_document_failed_to_open', async ({ page }) => {
		await watchToast(page);
		const { api } = await openLandingWithBeacon(page, { isNewUser: false });
		let failed = 0;
		await page.route(
			(u) => u.pathname === '/seasons',
			async (route) => {
				if (route.request().resourceType() !== 'document' || failed > 0) return route.fallback();
				failed += 1;
				return route.abort('internetdisconnected');
			}
		);
		await phoneLoginFromLanding(page, api);
		await expect.poll(() => failed, '시즌 탭 문서가 열리지 않았다').toBe(1);
		// 실패 화면이 자리 잡는 동안 새 이동이 끊길 수 있어 될 때까지 연다
		await expect(async () => {
			await page.goto('/more');
		}).toPass();
		await expect(diary.tabBar(page)).toBeVisible();
		await page.waitForLoadState('networkidle');
		await moveInApp(page, '/seasons');
		await expectSeasonTab(page);
		await page.goto('/seasons');
		await expectSeasonTab(page);
		await page.waitForLoadState('networkidle');
		// 로그인한 그 화면(`/`)에서 보이는 것은 늦게 뜬 것이 아니다
		expect((await toastSeen(page)).filter((p) => p !== '/')).toEqual([]);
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

/** 지금 주소 `/`를 새 문서로 연다 */
async function openSameAddress(page: Page, how: 'assign' | 'replace' | 'document_link' | 'address_bar'): Promise<void> {
	const before = (await documents(page)).length;
	if (how === 'address_bar') await page.goto('/', { waitUntil: 'commit' });
	else
		await page.evaluate((h) => {
			if (h === 'assign') location.assign('/');
			else if (h === 'replace') location.replace('/');
			else {
				const a = document.createElement('a');
				a.href = '/';
				a.setAttribute('data-sveltekit-reload', '');
				document.body.appendChild(a);
				a.click();
			}
		}, how);
	await expect.poll(async () => (await documents(page)).length).toBe(before + 1);
	await expectLanding(page);
}

/**
 * 뒤로 눌러 마당에 간다. 마당 문서의 응답은 늦게 온다. 붙잡은 비콘 파일은 마당으로 가기 시작한 뒤에 놓는다.
 * 비콘을 요청한 문서면 늦은 파일의 보고가 나오거나 요청이 끊길 때까지 문서를 붙잡아 둔다. 새지 않는 구현은 둘 다 없을 수 있어
 * 2초로 끊는다. 문서를 기다리는 동안 page.evaluate는 답하지 않아 콘솔로 안다
 */
async function goBackOverSlowDocument(page: Page, beacon: Beacon, releaseBeacon: () => void): Promise<void> {
	let asked = false;
	page.on('request', (q) => {
		if (q.isNavigationRequest() && new URL(q.url()).pathname === YARD_PATH) asked = true;
	});
	const releaseDocument = await holdDocument(page, YARD_PATH);
	await page.evaluate(() => void setTimeout(() => history.back()));
	// 앱 안 이동이면 주소가 바뀌고, 문서를 새로 여는 구현이면 문서를 부른다(그동안 주소를 `/`로 되돌려 두어도 된다)
	await expect.poll(() => asked || pathOf(page) === YARD_PATH, '마당으로 간다').toBe(true);
	const settled =
		beacon.requests.length === 0
			? undefined
			: Promise.race([
					page.waitForEvent('console', { predicate: (m) => m.text() === REPORTED, timeout: 2_000 }).catch(() => null),
					page.waitForEvent('requestfailed', { predicate: (q) => beacon.requests.includes(q), timeout: 2_000 }).catch(() => null)
				]);
	releaseBeacon();
	await settled;
	releaseDocument();
	await expect(tree(page)).toBeVisible();
}

/** 다음에 열리는 문서 하나에서, 앱이 시작하기 전에 시험용 키 말고 sessionStorage를 비운다 */
async function forgetTabOnNextDocument(page: Page): Promise<void> {
	await page.evaluate(() => sessionStorage.setItem('__test_forget', '1'));
	await page.addInitScript(() => {
		if (sessionStorage.getItem('__test_forget') === null) return;
		for (const k of Object.keys(sessionStorage))
			if (!k.startsWith('__test_') || k === '__test_forget') sessionStorage.removeItem(k);
	});
}

/** 그 경로의 문서 응답을 붙잡는다. 돌려준 함수를 부르면 놓는다 */
async function holdDocument(page: Page, path: string): Promise<() => void> {
	let release = () => {};
	const gate = new Promise<void>((r) => (release = r));
	await page.route(
		(u) => decodeURIComponent(u.pathname) === path,
		async (route) => {
			if (route.request().resourceType() === 'document') await gate;
			await route.fallback().catch(() => undefined);
		}
	);
	return release;
}

const TOAST_KEY = '__test_toast_seen';
/** "로그인했어요" 토스트가 나타날 때마다(없다가 생김) 그때의 경로를 탭에 적는다. 잠깐 떴다 사라진 것도 센다 */
async function watchToast(page: Page): Promise<void> {
	await page.addInitScript(
		({ key, text }) => {
			let shown = false;
			new MutationObserver(() => {
				const now = Array.from(document.querySelectorAll('[role="status"]')).some((e) => e.textContent?.trim() === text);
				if (now && !shown) {
					const seen = JSON.parse(sessionStorage.getItem(key) ?? '[]') as string[];
					sessionStorage.setItem(key, JSON.stringify([...seen, location.pathname]));
				}
				shown = now;
			}).observe(document, { childList: true, subtree: true, characterData: true });
		},
		{ key: TOAST_KEY, text: LOGGED_IN_TOAST }
	);
}
const toastSeen = (page: Page) =>
	page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? '[]') as string[], TOAST_KEY);
