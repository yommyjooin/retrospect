// 같은 주소 `/` 안의 화면 이동 알림(#277): 웹 첫 주소 화면 ↔ 코드로 들어가기 화면이 바뀌면 화면 이름을 aria-live 한 줄로 읽는다.
// 처음 열 때와 시트를 열고 닫을 때는 알리지 않는다. 알림 줄은 눈에 보이지 않는다.
// #261: 로그인한 사람의 `/`·로그인 끝은 시즌 탭 `/seasons`다. 그리로 바뀔 때도 화면 이름("로그인"/"코드로 들어가기")을 알리지 않는다.
// 명세: docs/design/flows/01-entry.md 1-C "웹 첫 주소 화면의 탭 제목"(화면 이동 알림 "정함"), "#211이 얹는 것" 표의 알림 줄,
// docs/product/requirements/landing.md "로그인 전"(#277 줄 셋).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { installApi, type FakeApi } from './fake-api';
import {
	LOGGED_IN_TOAST,
	backButton,
	codeLink,
	dialog,
	exactly,
	expectGuestCodeScreen,
	expectLanding,
	expectSeasonTab,
	nicknameField,
	otpField,
	pathOf,
	phoneField,
	phoneLogin,
	phoneLoginFromLanding,
	sheetClose,
	startWithName,
	statusWith
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 화면 이름(탭 제목의 앞부분, 1-C "알리는 말") */
const LANDING_NAME = '로그인';
const CODE_NAME = '코드로 들어가기';

/**
 * 페이지보다 먼저 심는 감시: 대화 상자 밖 `[aria-live]` 요소의 글이 바뀔 때마다,
 * 새 글이 정확히 화면 이름("로그인" 또는 "코드로 들어가기")이면 적는다.
 * 탭 제목 전체("… · Retrospect", SvelteKit 알림 자리)는 화면 이름이 아니라 적지 않는다.
 */
const ANNOUNCE_WATCH = `(() => {
	const log = [];
	Object.defineProperty(window, '__announced', { value: log });
	const names = new Set(['${LANDING_NAME}', '${CODE_NAME}']);
	const last = new WeakMap();
	const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
	const scan = () => {
		for (const el of document.querySelectorAll('[aria-live]')) {
			if (el.closest('[role="dialog"], dialog')) continue;
			const t = norm(el.textContent);
			if (last.get(el) === t) continue;
			last.set(el, t);
			if (names.has(t)) log.push(t);
		}
	};
	new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
	document.addEventListener('DOMContentLoaded', scan);
})();`;

async function announced(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __announced: string[] }).__announced.slice());
}

async function openWatched(page: Page, options: { loggedIn?: boolean } = {}) {
	const api = await installApi(page, options);
	await page.addInitScript(ANNOUNCE_WATCH);
	return api;
}

/** 두 탭이 같은 가짜 서버를 보게 브라우저 맥락 전체에 가짜 API와 감시를 심는다 */
async function openWatchedContext(context: BrowserContext, options: { loggedIn?: boolean } = {}) {
	const api = await installApi(context, { isNewUser: false, ...options });
	await context.addInitScript(ANNOUNCE_WATCH);
	return api;
}

/** 다른 탭에서 세션을 끝낸다: 계정 삭제 → 인증번호 6자리(arrivals.e2e.ts와 같은 길, README 모호한 점 5) */
async function endSessionInTab(page: Page, api: FakeApi): Promise<void> {
	await page.goto('/more/delete');
	await page.getByRole('button', { name: /^인증번호 받기/ }).click();
	await expect(otpField(page)).toBeVisible();
	await otpField(page).pressSequentially(api.otp);
	await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
}

/** 지금 글이 정확히 `name`인 알림 줄이 있고, 화면에 보이지 않는다(읽기 프로그램에는 남는다) */
async function expectHiddenLiveRegionSays(page: Page, name: string): Promise<void> {
	await expect
		.poll(() => announced(page).then((log) => log.at(-1)), `알림 줄이 "${name}"을 읽는다`)
		.toBe(name);
	const regions = await page.evaluate((text) => {
		const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
		return [...document.querySelectorAll('[aria-live]')]
			.filter((el) => !el.closest('[role="dialog"], dialog') && norm(el.textContent) === text)
			.map((el) => {
				const s = getComputedStyle(el);
				const r = el.getBoundingClientRect();
				const zeroClip = /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(s.clip.replace(/\s+/g, ' '));
				const clipped = zeroClip || /inset\(50%\)|inset\(100%\)/.test(s.clipPath);
				const tiny = r.width <= 1 && r.height <= 1;
				const offscreen = r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight;
				return {
					live: el.getAttribute('aria-live'),
					ariaHidden: el.closest('[aria-hidden="true"]') !== null,
					rendered: s.display !== 'none' && s.visibility !== 'hidden',
					visuallyHidden: tiny || clipped || offscreen || s.opacity === '0'
				};
			});
	}, name);
	expect(regions.length, `글이 "${name}"인 aria-live 줄`).toBeGreaterThan(0);
	for (const r of regions) {
		expect(['polite', 'assertive']).toContain(r.live);
		// 읽기 프로그램이 읽을 수 있다: display:none·visibility:hidden·aria-hidden이 아니다
		expect(r.rendered).toBe(true);
		expect(r.ariaHidden).toBe(false);
		// 눈에는 보이지 않는다(1px 시각 숨김 허용)
		expect(r.visuallyHidden).toBe(true);
	}
}

test.describe('screen change on root is announced', () => {
	test('code_link_announces_the_code_screen_name_in_a_hidden_live_region', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await expectLanding(page);
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
	});

	test('back_arrow_on_the_code_screen_announces_the_login_screen_name', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		await backButton(page).click();
		await expectLanding(page);
		await expectHiddenLiveRegionSays(page, LANDING_NAME);
	});

	test('browser_back_from_the_code_screen_announces_the_login_screen_name', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await page.goBack();
		await expectLanding(page);
		await expectHiddenLiveRegionSays(page, LANDING_NAME);
	});

	test('browser_forward_to_the_code_screen_announces_the_code_screen_name', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		// 사람은 알림이 읽힌 뒤에 뒤로 간다. 기다리지 않으면 알림이 채워지기 전에 화면이 바뀐다
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		await page.goBack();
		await expectLanding(page);
		await expectHiddenLiveRegionSays(page, LANDING_NAME);
		await page.goForward();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		expect(await announced(page)).toEqual([CODE_NAME, LANDING_NAME, CODE_NAME]);
	});

	test('each_screen_change_is_announced_once_in_order', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		await backButton(page).click();
		await expectLanding(page);
		await expectHiddenLiveRegionSays(page, LANDING_NAME);
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		await page.waitForTimeout(500);
		expect(await announced(page)).toEqual([CODE_NAME, LANDING_NAME, CODE_NAME]);
	});
});

test.describe('no announcement without a screen change', () => {
	test('first_open_of_root_does_not_change_the_announcement', async ({ page }) => {
		await openWatched(page);
		await page.goto('/');
		await expectLanding(page);
		await page.waitForTimeout(1_000);
		expect(await announced(page)).toEqual([]);
	});

	test('first_open_after_a_slow_session_check_does_not_change_the_announcement', async ({ page }) => {
		const api = await openWatched(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		gate.release();
		await expectLanding(page);
		await page.waitForTimeout(1_000);
		expect(await announced(page)).toEqual([]);
	});

	test('first_open_of_root_when_logged_in_goes_to_the_season_tab_without_an_announcement', async ({
		page
	}) => {
		await openWatched(page, { loggedIn: true });
		await page.goto('/');
		await expectSeasonTab(page);
		await page.waitForTimeout(1_000);
		expect(await announced(page)).toEqual([]);
	});

	for (const [id, close] of [
		['close_button', (p: Page) => sheetClose(dialog(p)).click()],
		['browser_back', (p: Page) => p.goBack()]
	] as const) {
		test(`opening_and_closing_the_login_sheet_does_not_change_the_announcement_${id}`, async ({ page }) => {
			await openWatched(page);
			await page.goto('/');
			await expectLanding(page);
			await phoneLogin(page).click();
			await expect(phoneField(page)).toBeVisible();
			await page.waitForTimeout(300);
			expect(await announced(page)).toEqual([]);
			await close(page);
			await expect(dialog(page)).toHaveCount(0);
			await expectLanding(page);
			await page.waitForTimeout(800);
			expect(await announced(page)).toEqual([]);
		});

		test(`login_sheet_after_returning_to_the_landing_does_not_announce_again_${id}`, async ({ page }) => {
			await openWatched(page);
			await page.goto('/');
			await codeLink(page).click();
			await expectGuestCodeScreen(page);
			await expectHiddenLiveRegionSays(page, CODE_NAME);
			await backButton(page).click();
			await expectLanding(page);
			await expectHiddenLiveRegionSays(page, LANDING_NAME);
			const before = await announced(page);
			await phoneLogin(page).click();
			await expect(phoneField(page)).toBeVisible();
			await close(page);
			await expect(dialog(page)).toHaveCount(0);
			await expectLanding(page);
			await page.waitForTimeout(800);
			expect(await announced(page)).toEqual(before);
		});
	}
});

test.describe('no announcement when login state changes the root screen', () => {
	// 1-C "알리지 않을 때": 로그인을 마친 뒤 `/` 화면이 바뀔 때. 토스트 "로그인했어요"가 읽힌다
	test('finishing_phone_login_does_not_change_the_announcement', async ({ page }) => {
		const api = await openWatched(page);
		await page.goto('/');
		await expectLanding(page);
		await phoneLoginFromLanding(page, api);
		await expect(dialog(page)).toHaveCount(0);
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		await page.waitForTimeout(800);
		expect(await announced(page)).toEqual([]);
	});

	test('finishing_phone_login_with_nickname_naming_does_not_change_the_announcement', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.addInitScript(ANNOUNCE_WATCH);
		await page.goto('/');
		await expectLanding(page);
		await phoneLoginFromLanding(page, api);
		await nicknameField(page).fill('귤껍질');
		await startWithName(page).click();
		await expect(nicknameField(page)).toHaveCount(0);
		await expectSeasonTab(page);
		await page.waitForTimeout(800);
		expect(await announced(page)).toEqual([]);
	});

	test('finishing_phone_login_after_screen_changes_adds_no_announcement', async ({ page }) => {
		const api = await openWatched(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expectHiddenLiveRegionSays(page, CODE_NAME);
		await backButton(page).click();
		await expectLanding(page);
		await expectHiddenLiveRegionSays(page, LANDING_NAME);
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await page.waitForTimeout(800);
		expect(await announced(page)).toEqual([CODE_NAME, LANDING_NAME]);
	});

	// 1-C "알리지 않을 때": 다른 탭에서 로그인·로그아웃해 이 탭의 `/` 화면이 바뀔 때
	test('login_in_another_tab_does_not_change_the_announcement_in_this_tab', async ({ context }) => {
		const api = await openWatchedContext(context);
		const a = await context.newPage();
		await a.goto('/');
		await expectLanding(a);
		const b = await context.newPage();
		await b.goto('/');
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		// 다른 탭 로그인 → 이 탭도 로그인한 사람의 `/` = 시즌 탭(#261, README 정함 6)
		await expectSeasonTab(a);
		await a.waitForTimeout(800);
		expect(await announced(a)).toEqual([]);
	});

	// 대표 결정(#261 댓글): 다른 탭에서 세션이 끝나면 시즌 탭은 토스트 없이 웹 첫 주소 화면 `/`로. 알림도 없다
	test('session_ending_in_another_tab_does_not_change_the_announcement_in_this_tab', async ({ context }) => {
		const api = await openWatchedContext(context, { loggedIn: true });
		const a = await context.newPage();
		await a.goto('/');
		await expectSeasonTab(a);
		const b = await context.newPage();
		await endSessionInTab(b, api);
		await expect.poll(() => pathOf(a)).toBe('/');
		await expectLanding(a);
		await a.waitForTimeout(800);
		expect(await announced(a)).toEqual([]);
	});
});

test.describe('the same screen name announced twice in a row still changes the live region', () => {
	// 코드 화면("코드로 들어가기" 알림) → 다른 탭 로그인 → 다른 탭 세션 끝 → 다시 "코드로 들어가기".
	// 줄의 글이 그대로면 DOM이 바뀌지 않아 읽기 프로그램이 다시 읽지 않는다. 감시는 글이 다른 값(빈 줄 포함)을
	// 거쳐 다시 화면 이름이 될 때만 새로 적는다.
	// #120 뒤: 다른 탭에서 로그인해도 코드 화면에 머문다. ←를 누르면 시즌 탭(`/seasons`)이고, 다른 탭 세션 끝에서 웹 첫 주소 화면 `/`로 돌아온다
	// (대표 결정, #261 댓글 1). 그 사이 알림은 없다.
	test('repeated_code_screen_name_after_other_tab_changes_is_announced_again', async ({ context }) => {
		const api = await openWatchedContext(context);
		const a = await context.newPage();
		await a.goto('/');
		await codeLink(a).click();
		await expectGuestCodeScreen(a);
		await expectHiddenLiveRegionSays(a, CODE_NAME);
		const b = await context.newPage();
		await b.goto('/');
		const profile = a.waitForResponse((r) => new URL(r.url()).pathname === '/me/profile' && r.status() === 200);
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await (await profile).finished();
		await expectGuestCodeScreen(a);
		await backButton(a).click();
		await expectSeasonTab(a);
		await endSessionInTab(b, api);
		await expect.poll(() => pathOf(a)).toBe('/');
		await expectLanding(a);
		await a.waitForTimeout(500);
		expect(await announced(a)).toEqual([CODE_NAME]);
		await codeLink(a).click();
		await expectGuestCodeScreen(a);
		await expect
			.poll(() => announced(a), '같은 글자를 다시 알릴 때 줄이 바뀐다(비움 후 채움)')
			.toEqual([CODE_NAME, CODE_NAME]);
		await expectHiddenLiveRegionSays(a, CODE_NAME);
	});
});
