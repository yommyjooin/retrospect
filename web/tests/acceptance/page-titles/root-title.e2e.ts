// `/`의 세션 확인 중 탭 제목(#277): 세션 확인 중은 "Retrospect"만이다. 로그인한 사람의 `/`는 탭 제목이 한 번도 "로그인 · Retrospect"가 되지 않는다.
// #261: 로그인한 사람의 `/`는 시즌 탭 `/seasons`로 바뀌고 제목은 "시즌 · Retrospect"(#260 PM 정리 10). "코드로 들어가기" 제목도 거치지 않는다.
// #120: 이 규칙은 로그인 표시가 있는 브라우저의 것이다(landing-120.md 27). 표시가 없으면 첫 화면이 바로 보이고 제목은 "로그인 · Retrospect"다(landing-120/mark.e2e.ts).
// 명세: docs/design/flows/01-entry.md 1-C "웹 첫 주소 화면의 탭 제목"(세션 확인 중 "정함"), 1-C 상태표 "세션 확인 중" 줄,
// docs/product/requirements/landing.md "로그인 뒤"(#277 줄).
import { expect, test, type Page } from '@playwright/test';
import { installApi as installLandingApi } from '../flow-01c/fake-api';
import { codeField, pathOf, phoneLogin } from '../flow-01c/helpers';
import { seedLoginMark } from '../login-mark';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ROOT_TITLE = {
	landing: '로그인 · Retrospect',
	codeScreen: '코드로 들어가기 · Retrospect',
	sessionCheck: 'Retrospect',
	seasonTab: '시즌 · Retrospect'
} as const;

/**
 * 페이지보다 먼저 심는 감시: document.title에 들어간 값을 모두 적는다.
 * `document.title` 쓰기(설정자)와 `<title>` 글 바뀜(MutationObserver)을 둘 다 본다.
 */
const TITLE_WATCH = `(() => {
	const seen = [];
	Object.defineProperty(window, '__titles', { value: seen });
	const push = (t) => { const v = (t || '').trim(); if (seen[seen.length - 1] !== v) seen.push(v); };
	const d = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
	if (d && d.set && d.get) {
		Object.defineProperty(Document.prototype, 'title', {
			configurable: true,
			enumerable: d.enumerable,
			get() { return d.get.call(this); },
			set(v) { d.set.call(this, v); push(d.get.call(this)); }
		});
	}
	const read = () => push(document.title);
	new MutationObserver(read).observe(document, { childList: true, subtree: true, characterData: true });
	document.addEventListener('DOMContentLoaded', read);
})();`;

async function titlesSeen(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __titles: string[] }).__titles.slice());
}

const trimmedTitle = async (page: Page) => (await page.title()).trim();

test.describe('root title while the session check is pending', () => {
	test('root_title_is_only_the_service_name_while_a_logged_in_session_check_is_pending', async ({ page }) => {
		const api = await installLandingApi(page, { loggedIn: true });
		await seedLoginMark(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		expect(await trimmedTitle(page)).toBe(ROOT_TITLE.sessionCheck);
		gate.release();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(() => trimmedTitle(page)).toBe(ROOT_TITLE.seasonTab);
	});

	test('logged_in_root_title_is_never_the_login_or_code_title_during_a_slow_session_check', async ({ page }) => {
		const api = await installLandingApi(page, { loggedIn: true });
		await seedLoginMark(page);
		await page.addInitScript(TITLE_WATCH);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(800);
		gate.release();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(() => trimmedTitle(page)).toBe(ROOT_TITLE.seasonTab);
		await expect(codeField(page)).toHaveCount(0);
		await page.waitForTimeout(500);
		const seen = await titlesSeen(page);
		expect(seen, JSON.stringify(seen)).toContain(ROOT_TITLE.sessionCheck);
		expect(seen, JSON.stringify(seen)).not.toContain(ROOT_TITLE.landing);
		expect(seen, JSON.stringify(seen)).not.toContain(ROOT_TITLE.codeScreen);
		expect(seen.filter((t) => t.startsWith('로그인')), JSON.stringify(seen)).toEqual([]);
	});

	test('logged_in_root_title_is_never_the_login_or_code_title_with_a_fast_session_check', async ({ page }) => {
		await installLandingApi(page, { loggedIn: true });
		await seedLoginMark(page);
		await page.addInitScript(TITLE_WATCH);
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(() => trimmedTitle(page)).toBe(ROOT_TITLE.seasonTab);
		await page.waitForTimeout(500);
		const seen = await titlesSeen(page);
		expect(seen, JSON.stringify(seen)).not.toContain(ROOT_TITLE.landing);
		expect(seen, JSON.stringify(seen)).not.toContain(ROOT_TITLE.codeScreen);
		expect(seen.filter((t) => t.startsWith('로그인')), JSON.stringify(seen)).toEqual([]);
	});

	test('guest_root_title_goes_from_the_service_name_to_the_login_title', async ({ page }) => {
		const api = await installLandingApi(page);
		await seedLoginMark(page);
		await page.addInitScript(TITLE_WATCH);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		expect(await trimmedTitle(page)).toBe(ROOT_TITLE.sessionCheck);
		// 세션 확인 중에는 "로그인" 제목이 아직 없다
		expect(await titlesSeen(page)).not.toContain(ROOT_TITLE.landing);
		gate.release();
		await expect(phoneLogin(page)).toBeVisible();
		await expect.poll(() => trimmedTitle(page)).toBe(ROOT_TITLE.landing);
	});
});
