// 웹 첫 주소 화면의 카카오 로그인: 동작 "그냥 로그인"(login), 시작한 곳 `/`. 돌아온 결과(로그인·새 계정·취소·실패·이미 로그인),
// 로그인 끝과 이미 로그인한 사람은 시즌 탭 `/seasons`(#261 PM 정리 1·2), 취소·실패는 웹 첫 주소 화면 `/` 그대로,
// start 실패, 다른 브라우저로 돌아옴(시작한 곳 기록 없음), 처음 온 사람의 `/seasons/new`(만들기용 시트, 동작 create).
// 가짜 카카오: POST /auth/kakao/start의 authorize_url이 같은 출처의 돌아온 주소 /auth/kakao?…다(카카오가 302로 돌려보내는 것과 같다).
// 명세: docs/design/flows/01-entry.md 1-C 화면 순서 5, 분기표 카카오 줄 전부·"처음 온 사람이 /seasons/new를 엶",
// docs/design/flows/04-login.md "카카오 로그인" 돌아갈 곳 표·분기표, contracts/auth.md "카카오 로그인",
// docs/product/requirements/landing.md 수용 기준 "카카오".
import { expect, test, type Page } from '@playwright/test';
import { KAKAO_STATE, installApi, type FakeApi, type KakaoBack, type Reply } from './fake-api';
import {
	LOGGED_IN_TOAST,
	LOGIN_LINE_FOR_CREATE,
	PHONE_DIGITS,
	STEP1,
	anyStatusText,
	dialog,
	exactly,
	expectLanding,
	expectSeasonTab,
	kakaoFailedAlert,
	kakaoLogin,
	leaveWithName,
	nicknameField,
	otpField,
	pathOf,
	phoneField,
	phoneLogin,
	requestCode,
	sheetClose,
	startWithName,
	statusWith,
	stepHeading
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const kakaoCalls = (api: FakeApi, path: string) => api.calls.filter((c) => c.path === path);

/** 웹 첫 주소에서 카카오 버튼을 누르고 돌아와 `/`(취소·실패) 또는 `/seasons`(로그인 끝, #261)에 닿을 때까지 */
async function kakaoFromLanding(page: Page): Promise<void> {
	await page.goto('/');
	await expect(kakaoLogin(page)).toBeVisible();
	const back = cameBack(page);
	await kakaoLogin(page).click();
	await back;
	await page.waitForURL((u) => ROOT_OR_SEASON_TAB.has(u.pathname) && !/code=|state=|error=/.test(u.search), {
		timeout: 10_000
	});
}

/** 카카오에서 돌아온 뒤 닿는 곳: 웹 첫 주소 `/` 또는 시즌 탭 `/seasons`(#261) */
const ROOT_OR_SEASON_TAB = new Set(['/', '/seasons']);

/**
 * 돌아온 주소(/auth/kakao)가 이 탭에 들어설 때까지 기다린다(main frame의 framenavigated). 누르기 전에 부른다.
 * 이동 요청이 나간 순간이 아니라 들어선 뒤라야, 다음의 `/` 기다림이 떠나기 전의 `/`로 풀리지 않는다.
 */
function cameBack(page: Page) {
	return page.waitForEvent('framenavigated', {
		predicate: (f) => f === page.mainFrame() && new URL(f.url()).pathname === '/auth/kakao',
		timeout: 10_000
	});
}

test.describe('kakao from the first address', () => {
	test('kakao_button_starts_plain_login_and_comes_back_to_the_season_tab_with_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await kakaoFromLanding(page);
		await expectSeasonTab(page);
		expect(kakaoCalls(api, '/auth/kakao/start').map((c) => c.body)).toEqual([{ purpose: 'login' }]);
		expect(kakaoCalls(api, '/auth/kakao/login').map((c) => c.body)).toEqual([
			{ code: 'kakao-code-1', state: KAKAO_STATE }
		]);
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		await expect(anyStatusText(page)).toHaveCount(1);
		// 시작한 곳 `/`: 시즌 만들기로 가지 않는다. 끝은 시즌 탭(#261)
		await page.waitForTimeout(800);
		expect(pathOf(page)).toBe('/seasons');
		expect(page.url()).not.toMatch(/code=|state=|error=/);
	});

	test('kakao_new_account_names_itself_first_with_start_button_and_an_empty_field', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await kakaoFromLanding(page);
		await expect(nicknameField(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveValue('');
		await expect(startWithName(page)).toBeVisible();
		await expect(leaveWithName(page)).toHaveCount(0);
		await nicknameField(page).fill('귤빛');
		await startWithName(page).click();
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
		expect(api.nickname).toBe('귤빛');
	});

	test('kakao_cancel_returns_to_the_landing_with_no_message_and_no_sheet', async ({ page }) => {
		const api = await installApi(page);
		api.kakaoBack = { error: 'access_denied', error_description: 'User denied access', state: KAKAO_STATE };
		await kakaoFromLanding(page);
		await expectLanding(page);
		await page.waitForTimeout(500);
		await expect(dialog(page)).toHaveCount(0);
		await expect(kakaoFailedAlert(page)).toHaveCount(0);
		await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
		expect(kakaoCalls(api, '/auth/kakao/login')).toEqual([]);
		expect(api.loggedIn).toBe(false);
	});

	const failures: [string, KakaoBack | null, Reply | null][] = [
		['kakao_error_server_error', { error: 'server_error', state: KAKAO_STATE }, null],
		['missing_state', { code: 'kakao-code-1' }, null],
		['missing_code', { state: KAKAO_STATE }, null],
		['login_400_invalid_state', null, { status: 400, body: { error: 'invalid_state' } }],
		['login_400_invalid_code', null, { status: 400, body: { error: 'invalid_code' } }],
		['login_403_forbidden', null, { status: 403, body: { error: 'forbidden' } }],
		['login_503_unavailable', null, { status: 503, body: { error: 'unavailable' } }],
		['login_network_cut', null, { status: 0, abort: true }]
	];
	for (const [id, back, reply] of failures) {
		test(`kakao_failure_${id}_shows_the_kakao_failure_line_on_the_landing`, async ({ page }) => {
			const api = await installApi(page);
			if (back) api.kakaoBack = back;
			if (reply) api.on('POST /auth/kakao/login', () => reply);
			await kakaoFromLanding(page);
			await expectLanding(page);
			await expect(kakaoFailedAlert(page)).toBeVisible();
			await expect(kakaoFailedAlert(page)).toHaveCount(1);
			// 웹 첫 주소 화면의 오류 자리다. 로그인 시트를 열지 않는다(버튼이 화면에 있다)
			await expect(dialog(page)).toHaveCount(0);
			expect(api.loggedIn).toBe(false);
			if (back) expect(kakaoCalls(api, '/auth/kakao/login')).toEqual([]);
		});
	}

	for (const [id, reply] of [
		['status_503', { status: 503, body: { error: 'unavailable' } }],
		['status_403', { status: 403, body: { error: 'forbidden' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`kakao_start_${id}_stays_on_root_with_the_kakao_failure_line`, async ({ page }) => {
			const api = await installApi(page);
			api.on('POST /auth/kakao/start', () => reply);
			await page.goto('/');
			await kakaoLogin(page).click();
			await expect(kakaoFailedAlert(page)).toBeVisible();
			expect(pathOf(page)).toBe('/');
			await expectLanding(page);
			await expect(dialog(page)).toHaveCount(0);
			expect(kakaoCalls(api, '/auth/kakao/login')).toEqual([]);
		});
	}

	test('pressing_kakao_again_after_a_failure_starts_over', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		let first = true;
		api.on('POST /auth/kakao/login', () => {
			if (!first) return undefined;
			first = false;
			return { status: 503, body: { error: 'unavailable' } };
		});
		await kakaoFromLanding(page);
		await expect(kakaoFailedAlert(page)).toBeVisible();
		const back = cameBack(page);
		await kakaoLogin(page).click();
		await back;
		await page.waitForURL((u) => ROOT_OR_SEASON_TAB.has(u.pathname) && !/code=|state=/.test(u.search), {
			timeout: 10_000
		});
		await expectSeasonTab(page);
		await expect(kakaoFailedAlert(page)).toHaveCount(0);
		expect(kakaoCalls(api, '/auth/kakao/start')).toHaveLength(2);
	});
});

test.describe('kakao return without a start record', () => {
	// #261 PM 정리 1: 로그인한 사람이 닿는 `/`는 시즌 탭
	test('already_logged_in_return_sends_nothing_and_shows_the_season_tab_without_toast', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await page.goto(`/auth/kakao?code=kakao-code-1&state=${KAKAO_STATE}`);
		await page.waitForURL((u) => u.pathname === '/seasons', { timeout: 10_000 });
		await expectSeasonTab(page);
		await page.waitForTimeout(800);
		await expect(anyStatusText(page)).toHaveCount(0);
		await expect(kakaoFailedAlert(page)).toHaveCount(0);
		expect(kakaoCalls(api, '/auth/kakao/login')).toEqual([]);
	});

	test('other_browser_return_with_login_success_lands_on_the_season_tab_with_toast', async ({ page }) => {
		// 이 탭에는 시작한 곳 기록이 없다(다른 브라우저로 돌아옴). 결과는 그냥 로그인으로 받는다. 끝은 시즌 탭(#261)
		const api = await installApi(page, { isNewUser: false });
		await page.goto(`/auth/kakao?code=kakao-code-1&state=${KAKAO_STATE}`);
		await page.waitForURL((u) => u.pathname === '/seasons' && !/code=|state=/.test(u.search), { timeout: 10_000 });
		expect(kakaoCalls(api, '/auth/kakao/login')).toHaveLength(1);
		await expectSeasonTab(page);
		await expect(statusWith(page, exactly(LOGGED_IN_TOAST))).toBeVisible();
	});

	// 닉네임 짓기가 `/` 위인지 `/seasons` 위인지는 보지 않는다(README 모호한 점 8)
	test('other_browser_return_with_new_account_opens_nickname_naming', async ({ page }) => {
		await installApi(page, { isNewUser: true });
		await page.goto(`/auth/kakao?code=kakao-code-1&state=${KAKAO_STATE}`);
		await page.waitForURL((u) => ROOT_OR_SEASON_TAB.has(u.pathname) && !/code=|state=/.test(u.search), {
			timeout: 10_000
		});
		await expect(nicknameField(page)).toBeVisible();
		await expect(startWithName(page)).toBeVisible();
	});

	test('other_browser_return_with_invalid_state_shows_the_landing_and_the_failure_line', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/auth/kakao?code=kakao-code-1&state=state-from-another-browser');
		await page.waitForURL((u) => u.pathname === '/', { timeout: 10_000 });
		await expectLanding(page);
		await expect(kakaoFailedAlert(page)).toBeVisible();
		expect(api.loggedIn).toBe(false);
	});

	test('other_browser_return_with_cancel_shows_the_landing_without_message', async ({ page }) => {
		await installApi(page);
		await page.goto(`/auth/kakao?error=access_denied&state=${KAKAO_STATE}`);
		await page.waitForURL((u) => u.pathname === '/', { timeout: 10_000 });
		await expectLanding(page);
		await page.waitForTimeout(500);
		await expect(kakaoFailedAlert(page)).toHaveCount(0);
		await expect(dialog(page)).toHaveCount(0);
	});
});

test.describe('first-time visitor opens /seasons/new', () => {
	test('logged_out_seasons_new_opens_the_create_login_sheet_over_the_landing_on_root', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/seasons/new');
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		await expect(sheet.getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expect(stepHeading(page, STEP1)).toHaveCount(0);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
		// × → 웹 첫 주소 화면
		await sheetClose(sheet).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectLanding(page);
	});

	test('create_sheet_phone_login_ends_on_seasons_new_step1', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await page.goto('/seasons/new');
		const sheet = dialog(page);
		await expect(sheet.getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		await phoneLogin(sheet).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await otpField(page).pressSequentially(api.otp);
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});

	test('create_sheet_kakao_uses_the_create_action_and_ends_on_seasons_new_step1', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await page.goto('/seasons/new');
		const sheet = dialog(page);
		await expect(sheet.getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		const back = cameBack(page);
		await kakaoLogin(sheet).click();
		await back;
		await page.waitForURL((u) => u.pathname === '/seasons/new', { timeout: 15_000 });
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(kakaoCalls(api, '/auth/kakao/start').map((c) => c.body)).toEqual([{ purpose: 'login' }]);
		expect(kakaoCalls(api, '/auth/kakao/login')).toHaveLength(1);
	});

	test('create_sheet_kakao_new_account_names_itself_then_reaches_step1', async ({ page }) => {
		await installApi(page, { isNewUser: true });
		await page.goto('/seasons/new');
		const sheet = dialog(page);
		await expect(sheet.getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		const back = cameBack(page);
		await kakaoLogin(sheet).click();
		await back;
		await expect(nicknameField(page)).toBeVisible({ timeout: 15_000 });
		await nicknameField(page).fill('귤빛');
		await startWithName(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});
});
