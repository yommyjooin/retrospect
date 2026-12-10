// 같은 주소 `/` 안의 화면 이동 알림(#277): 웹 첫 주소 화면 ↔ 코드로 들어가기 화면이 바뀌면 화면 이름을 aria-live 한 줄로 읽는다.
// 처음 열 때와 시트를 열고 닫을 때는 알리지 않는다. 알림 줄은 눈에 보이지 않는다.
// 명세: docs/design/flows/01-entry.md 1-C "웹 첫 주소 화면의 탭 제목"(화면 이동 알림 "정함"), "#211이 얹는 것" 표의 알림 줄,
// docs/product/requirements/landing.md "로그인 전"(#277 줄 셋).
import { expect, test, type Page } from '@playwright/test';
import { installApi } from './fake-api';
import {
	backButton,
	codeField,
	codeLink,
	dialog,
	expectGuestCodeScreen,
	expectLanding,
	phoneField,
	phoneLogin,
	sheetClose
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
		await backButton(page).click();
		await expectLanding(page);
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

	// 임시, #261에서 시즌 탭으로 바뀜
	test('first_open_of_root_when_logged_in_does_not_change_the_announcement', async ({ page }) => {
		await openWatched(page, { loggedIn: true });
		await page.goto('/');
		await expect(codeField(page)).toBeVisible();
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
