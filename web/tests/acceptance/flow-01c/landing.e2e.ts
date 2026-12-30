// 처음 온 사람의 `/`: 웹 첫 주소 화면(로그인 버튼 둘 + 두 계정 안내 + 보조 "코드로 들어가기"), 없는 것, 부르는 API,
// 코드로 들어가기 화면(같은 주소, ←·뒤로), 로그인 없이 마당, 세션 확인 중(바탕만)과 세션 확인 실패.
// 명세: docs/design/flows/01-entry.md 1-C("`/`의 상태", 화면 순서 1·2·6, 분기표, "빈 상태, 로딩, 오류", "서버"),
// docs/product/requirements/landing.md 수용 기준 "로그인 전"·"오류", design/current/flow-01c-landing.md 1·3·5.
import { expect, test } from '@playwright/test';
import fc from 'fast-check';
import { CODE, CODE_NORMAL, OWNER_NICKNAME, SEASON_TITLE, installApi } from './fake-api';
import {
	DISCONNECTED_TITLE,
	LANDING_LINE,
	LANDING_TITLE,
	LOADING_LABEL,
	OLD_LANDING_LINE,
	WRONG_CODE,
	YARD_PATH,
	anyAlertText,
	backButton,
	codeField,
	codeLink,
	dialog,
	enterButton,
	exactly,
	expectBackdropOnly,
	expectGuestCodeScreen,
	expectLanding,
	expectSeasonTab,
	kakaoLogin,
	newSeason,
	pathOf,
	phoneField,
	phoneLogin,
	tree,
	visibleText
} from './helpers';
import { seedLoginMark } from '../login-mark';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('logged-out first address screen', () => {
	test('logged_out_root_shows_phone_and_kakao_login_one_method_notice_and_code_link', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expectLanding(page);
		// 제목 + 한 줄은 12-10 대표 확정 문구다. 글자를 정확히 본다(flow-01c-landing.md "문구")
		await expect(page.getByRole('heading', { name: LANDING_TITLE, exact: true })).toBeVisible();
		// 이어진 문장은 그림이 있으면 화면에 보이지 않고 읽기 프로그램이 읽는다(#120). 보이는 때는 landing-120/scene.e2e.ts가 본다
		await expect(page.getByText(exactly(LANDING_LINE))).toHaveCount(1);
		expect((await page.locator('body').ariaSnapshot()).replace(/\s+/g, ' ')).toContain(LANDING_LINE);
		await expect(page.getByText(exactly(OLD_LANDING_LINE))).toHaveCount(0);
		// 로그인 버튼은 화면에 바로 있다(시트가 아니다, ❓Q1-211c 추천 A)
		await expect(dialog(page)).toHaveCount(0);
	});

	test('logged_out_root_has_no_new_season_entry', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await expect(newSeason(page)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain('새 시즌');
	});

	test('logged_out_root_has_no_tab_bar_no_back_arrow_no_season_name_and_no_nickname', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await expect(page.getByRole('tablist')).toHaveCount(0);
		await expect(page.getByRole('tab')).toHaveCount(0);
		await expect(page.getByRole('navigation')).toHaveCount(0);
		await expect(backButton(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: /시즌 목록|뒤로|이전/ })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /시즌 목록|뒤로|이전|다이어리|더보기/ })).toHaveCount(0);
		const text = await visibleText(page);
		expect(text).not.toContain(SEASON_TITLE);
		expect(text).not.toContain(OWNER_NICKNAME);
	});

	test('logged_out_root_shows_no_numbers_at_all', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		// 사람 수·답 수·시즌 수·공개까지 남은 날 같은 숫자가 없다
		expect(await visibleText(page)).not.toMatch(/[0-9０-９]/);
	});

	test('logged_out_root_calls_no_api_but_get_auth_me', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await page.waitForTimeout(1_500);
		// 클라이언트 보고(POST /client-reports)는 화면 데이터가 아니라 뺀다(README 모호한 점 3)
		expect(api.apiKeys().length).toBeGreaterThan(0);
		// #649: 로그인 방법 켜짐(GET /auth/methods, web-client-auth.md 2-7 1)은 화면 데이터가 아니라 뺀다
		expect(new Set(api.apiKeys().filter((k) => k !== 'GET /auth/methods'))).toEqual(new Set(['GET /auth/me']));
		expect(api.callsTo('GET /seasons')).toHaveLength(0);
		expect(api.callsTo('GET /me/profile')).toHaveLength(0);
	});

	test('opening_the_code_screen_still_calls_no_season_answer_or_nickname_api', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		await page.waitForTimeout(800);
		expect(new Set(api.apiKeys().filter((k) => k !== 'GET /auth/methods'))).toEqual(new Set(['GET /auth/me']));
	});

	test('session_expired_401_shows_the_landing_without_any_message', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expectLanding(page);
		await expect(anyAlertText(page)).toHaveCount(0);
	});
});

test.describe('code screen opened from the first address', () => {
	test('code_link_opens_the_code_screen_on_the_same_root_address_without_new_season', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await expect(page.getByRole('button', { name: '들어가기', exact: true })).toHaveCount(1);
	});

	test('back_arrow_on_the_code_screen_returns_to_the_landing', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await backButton(page).click();
		await expectLanding(page);
	});

	test('browser_back_on_the_code_screen_returns_to_the_landing_on_root', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expectGuestCodeScreen(page);
		await page.goBack();
		await expectLanding(page);
	});

	test('code_screen_keeps_the_1b_field_rules', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await codeField(page).pressSequentially('7k3m q9td');
		// 1-B: 값은 "-" 없는 8글자, 소문자는 대문자
		await expect(codeField(page)).toHaveValue(CODE_NORMAL);
	});

	test('wrong_code_on_the_code_screen_shows_the_1b_error_and_stays_on_root', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await enterButton(page).click();
		await expect(page.getByRole('alert').filter({ hasText: exactly(WRONG_CODE) })).toBeVisible();
		expect(pathOf(page)).toBe('/');
		await expect(backButton(page)).toBeVisible();
	});

	test('entering_a_code_reaches_the_yard_without_asking_to_log_in', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await codeField(page).pressSequentially(CODE_NORMAL);
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(YARD_PATH);
		await expect(dialog(page)).toHaveCount(0);
		await expect(phoneLogin(page)).toHaveCount(0);
		await expect(phoneField(page)).toHaveCount(0);
		expect(api.calls.filter((c) => c.method === 'POST' && c.path.startsWith('/auth/'))).toHaveLength(0);
	});

	test('entering_with_enter_key_also_reaches_the_yard_without_login', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await codeField(page).pressSequentially(CODE);
		await codeField(page).press('Enter');
		await expect(tree(page)).toBeVisible();
		await expect(phoneLogin(page)).toHaveCount(0);
	});
});

// 세션 확인 중에 첫 화면을 가리는 것은 로그인 표시가 있을 때뿐이다(#120, landing-120.md 27). 표시가 없을 때는 landing-120/가 본다
test.describe('session check', () => {
	test('with_the_login_mark_a_pending_session_check_draws_only_the_backdrop', async ({ page }) => {
		const api = await installApi(page);
		await seedLoginMark(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(1_500);
		await expectBackdropOnly(page);
		// 화면 글자는 없고 스크린리더에만 "불러오는 중"(flow-01c-landing.md 3): role="status" 이름이나 글이 정확히 이것
		await expect(
			page
				.getByRole('status', { name: LOADING_LABEL, exact: true })
				.or(page.getByRole('status').filter({ hasText: exactly(LOADING_LABEL) }))
				.first()
		).toBeAttached();
		await expect(phoneLogin(page)).toHaveCount(0);
		await expect(kakaoLogin(page)).toHaveCount(0);
		await expect(codeField(page)).toHaveCount(0);
		await expect(newSeason(page)).toHaveCount(0);
		gate.release();
		await expectLanding(page);
	});

	// #261 PM 정리 1: 세션 확인 중에는 바탕만, 로그인됨이면 시즌 탭(`/seasons`)
	test('with_the_login_mark_a_pending_check_then_logged_in_goes_to_the_season_tab_not_the_landing', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await seedLoginMark(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(1_000);
		await expectBackdropOnly(page);
		gate.release();
		await expectSeasonTab(page);
	});

	for (const [id, reply] of [
		['status_500', { status: 500, body: { error: 'internal' } }],
		['status_502', { status: 502 }],
		['status_503', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`session_check_${id}_shows_the_landing_not_the_disconnected_screen`, async ({ page }) => {
			const api = await installApi(page);
			api.on('GET /auth/me', () => reply);
			await page.goto('/');
			await expectLanding(page);
			await expect(page.getByText(DISCONNECTED_TITLE)).toHaveCount(0);
			await expect(page.getByRole('button', { name: /다시 시도/ })).toHaveCount(0);
			await expect(anyAlertText(page)).toHaveCount(0);
		});
	}

	test('session_check_with_any_5xx_status_shows_the_landing', async ({ page }) => {
		// 성질: 500–599 어느 상태든 처음 온 사람으로 본다(시드 211, 4개)
		const statuses = fc.sample(fc.integer({ min: 500, max: 599 }), { seed: 211, numRuns: 4 });
		const api = await installApi(page);
		for (const status of statuses) {
			api.on('GET /auth/me', () => ({ status, body: { error: 'internal' } }));
			await page.goto('/');
			await expectLanding(page);
			await expect(page.getByText(DISCONNECTED_TITLE)).toHaveCount(0);
		}
	});

	test('with_the_login_mark_session_check_timeout_after_20_seconds_shows_the_landing', async ({ page }) => {
		test.setTimeout(75_000);
		const api = await installApi(page);
		await seedLoginMark(page);
		api.hold('GET /auth/me');
		await page.goto('/');
		// 20초 전에는 아직 세션 확인 중(바탕만)
		await page.waitForTimeout(3_000);
		await expectBackdropOnly(page);
		// 20초 시간 초과 → 웹 첫 주소 화면(연결 끊김 화면 아님)
		await expect(phoneLogin(page)).toBeVisible({ timeout: 30_000 });
		await expectLanding(page);
		await expect(page.getByText(DISCONNECTED_TITLE)).toHaveCount(0);
		await expect(page.getByRole('button', { name: /다시 시도/ })).toHaveCount(0);
	});
});
