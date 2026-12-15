// 더보기 "로그아웃" 줄 → 확인 시트 → POST /auth/logout → 웹 첫 주소 + 토스트 "로그아웃했어요"(이슈 #338, #241 3).
// 명세: flows 12-more.md "항목" 로그아웃 줄(확인 시트 → 세션 끝, 이 기기의 쓰던 글 저장분을 지운다 Q3-9, 끝나면 웹 첫 주소 + 토스트, 마침표 없음),
// 문구 docs/content/logout-sheet-copy.md 1절(제목·본문·"로그아웃"·"그대로 두기"), solo-season-logout-copy.md 4절(토스트),
// 시안 design/current/diary-more.md 8-3·8-4, 계약 auth.md POST /auth/logout(204, 그 세션 즉시 무효, 쿠키 세션은 CSRF 검사) · GET /auth/me(로그아웃한 토큰 401),
// web-client.md 3-2 "지울 때" 2(로그아웃하면 이 기기의 draft:*를 모두 지운다).
// 로그아웃 실패(PM 판단 12-15, progress/2026-12-15-338-241-more-logout.md "결정과 이유", web-client.md 1-2 `/more` 줄):
// 끊김·5xx면 시트를 닫지 않고 더보기에 머물며 로컬 상태를 지우지 않는다(쿠키가 남을 수 있다). 시트 안에 공용 문장(5xx "잠시 뒤에 다시 시도해 주세요.",
// 끊김 "와이파이나 데이터를 확인하고 다시 시도해 주세요."). 다시 누르면 다시 보낸다. 401은 이미 끝난 세션으로 보고 성공과 같은 끝.
import { expect, test } from '@playwright/test';
import {
	COPY,
	DRAFT_KEY,
	draftKeys,
	exactly,
	expectStillOnMore,
	logoutSheet,
	ME,
	MORE_PATH,
	nicknameRow,
	openLogoutSheet,
	openMoreScreen,
	pathname,
	phoneLoginButton,
	seedDraft,
	sheetConfirm,
	sheetKeep,
	toast,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('logout sheet', () => {
	test('logout_row_opens_a_confirm_sheet_with_the_set_title_line_and_two_buttons', async ({ page }) => {
		const api = await openMoreScreen(page);
		await openLogoutSheet(page);
		const sheet = logoutSheet(page);
		await expect(sheet).toHaveCount(1);
		await expect(sheet).toHaveAccessibleName(COPY.sheetTitle);
		await expect(sheet.getByText(COPY.sheetTitle, { exact: true })).toBeVisible();
		await expect(sheet.getByText(COPY.sheetLine, { exact: true })).toBeVisible();
		await expect(sheetConfirm(page)).toBeVisible();
		await expect(sheetKeep(page)).toBeVisible();
		// 시트를 여는 것만으로는 로그아웃하지 않는다
		expect(api.callsTo('POST /auth/logout')).toHaveLength(0);
		expect(pathname(page)).toBe(MORE_PATH);
	});

	test('sheet_buttons_are_at_least_48px_tall', async ({ page }) => {
		await openMoreScreen(page);
		await openLogoutSheet(page);
		for (const b of [sheetConfirm(page), sheetKeep(page)]) {
			const box = await b.boundingBox();
			expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
		}
	});

	test('keep_closes_the_sheet_sends_nothing_and_stays_on_more', async ({ page }) => {
		const api = await openMoreScreen(page);
		await seedDraft(page, api);
		await openLogoutSheet(page);
		await sheetKeep(page).click();
		await expect(logoutSheet(page)).toHaveCount(0);
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /auth/logout')).toHaveLength(0);
		expect(api.loggedIn).toBe(true);
		await expectStillOnMore(page);
		await expect(nicknameRow(page)).toContainText(ME);
		// 쓰던 글도 그대로다
		expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
		await expect(toast(page, COPY.toastDone)).toHaveCount(0);
	});

	test('keep_then_logout_row_again_opens_the_sheet_again', async ({ page }) => {
		const api = await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetKeep(page).click();
		await expect(logoutSheet(page)).toHaveCount(0);
		await openLogoutSheet(page);
		await expect(sheetConfirm(page)).toBeVisible();
		expect(api.callsTo('POST /auth/logout')).toHaveLength(0);
	});
});

test.describe('logout confirmed', () => {
	test('confirm_sends_one_logout_request_with_web_csrf_headers', async ({ page }) => {
		const api = await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => api.callsTo('POST /auth/logout').length).toBe(1);
		const call = api.callsTo('POST /auth/logout')[0];
		// auth 계약 "웹 세션": 쿠키로 보내는 상태 바꾸는 요청은 X-Client: web + Origin(가짜 API는 없으면 403을 준다)
		expect(call?.headers['x-client']).toBe('web');
		expect(call?.headers['origin'] ?? '').not.toBe('');
		expect(api.loggedIn).toBe(false);
	});

	test('after_logout_the_first_address_opens_with_the_toast_without_a_period', async ({ page }) => {
		await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(toast(page, COPY.toastDone)).toBeVisible();
		await expect(page.getByRole('status').filter({ hasText: exactly(`${COPY.toastDone}.`) })).toHaveCount(0);
		// 로그인 전 웹 첫 주소(flows 1-C, #211): 로그인 버튼이 보이고 닉네임은 없다
		await expect(phoneLoginButton(page)).toBeVisible();
		await expect(logoutSheet(page)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain(ME);
	});

	test('after_logout_the_server_session_is_ended_so_a_reload_stays_logged_out', async ({ page }) => {
		const api = await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		// 세션은 서버에서 끝난다(화면 상태만 지우지 않는다): 가짜 API의 세션이 끝나 GET /auth/me는 401이다
		expect(api.loggedIn).toBe(false);
		await page.reload();
		await expect(phoneLoginButton(page)).toBeVisible();
		await page.waitForTimeout(500);
		expect(pathname(page)).toBe('/');
		expect(await visibleText(page)).not.toContain(ME);
	});

	test('after_logout_drafts_on_this_device_are_cleared', async ({ page }) => {
		const api = await openMoreScreen(page);
		await seedDraft(page, api);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect.poll(() => draftKeys(page)).toEqual([]);
		// 새로 불러와도 되살아나지 않는다
		await page.reload();
		await expect(phoneLoginButton(page)).toBeVisible();
		expect(await draftKeys(page)).toEqual([]);
	});

	test('going_back_after_logout_does_not_show_more_and_lands_on_the_first_address', async ({ page }) => {
		const api = await openMoreScreen(page);
		// 기록에 앞 화면을 하나 더 둔다: 로그아웃이 기록을 push로 쌓든 replace로 바꾸든 뒤로 가면 로그인이 필요한 화면이다
		await page.goto('/seasons');
		await page.goto(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(phoneLoginButton(page)).toBeVisible();
		await page.goBack();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(nicknameRow(page)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain(ME);
		expect(api.loggedIn).toBe(false);
	});

	test('opening_more_directly_after_logout_goes_to_the_first_address', async ({ page }) => {
		await openMoreScreen(page);
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await page.goto(MORE_PATH);
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(nicknameRow(page)).toHaveCount(0);
		await expect(phoneLoginButton(page)).toBeVisible();
	});

	test('two_quick_taps_on_confirm_send_one_logout_request', async ({ page }) => {
		const api = await openMoreScreen(page);
		api.on('POST /auth/logout', () => {
			api.loggedIn = false;
			return { status: 204, delayMs: 800 };
		});
		await openLogoutSheet(page);
		await sheetConfirm(page).dblclick();
		await expect.poll(() => pathname(page)).toBe('/');
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
		await expect(toast(page, COPY.toastDone)).toHaveCount(1);
	});

	test('kakao_account_logs_out_the_same_way', async ({ page }) => {
		const api = await openMoreScreen(page, { loginMethod: 'kakao' });
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(toast(page, COPY.toastDone)).toBeVisible();
		expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
		expect(api.loggedIn).toBe(false);
	});
});

/** 공용 실패 문장(web/src/lib/ui/messages.ts commonMessages serverLine·noResponseLine) */
const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';

test.describe('logout request fails', () => {
	for (const [id, reply, line, other] of [
		['server_503', { status: 503, body: { error: 'unavailable' } }, SERVER_LINE, NO_RESPONSE_LINE],
		['server_500', { status: 500, body: { error: 'internal' } }, SERVER_LINE, NO_RESPONSE_LINE],
		['no_response', { status: 0, abort: true }, NO_RESPONSE_LINE, SERVER_LINE]
	] as const) {
		test(`logout_${id}_keeps_the_sheet_open_on_more_with_the_common_line`, async ({ page }) => {
			const api = await openMoreScreen(page);
			api.on('POST /auth/logout', () => ({ ...reply }));
			await openLogoutSheet(page);
			await sheetConfirm(page).click();
			await expect(logoutSheet(page).getByText(line, { exact: true })).toBeVisible();
			await expect(logoutSheet(page)).toBeVisible();
			await expect(page.getByText(other, { exact: true })).toHaveCount(0);
			expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
			expect(pathname(page)).toBe(MORE_PATH);
			await expect(toast(page, COPY.toastDone)).toHaveCount(0);
			// 시트 버튼은 다시 누를 수 있다
			await expect(sheetConfirm(page)).toBeEnabled();
			await expect(sheetKeep(page)).toBeEnabled();
		});

		test(`logout_${id}_keeps_local_state_and_the_session`, async ({ page }) => {
			const api = await openMoreScreen(page);
			await seedDraft(page, api);
			api.on('POST /auth/logout', () => ({ ...reply }));
			await openLogoutSheet(page);
			await sheetConfirm(page).click();
			await expect(logoutSheet(page).getByText(line, { exact: true })).toBeVisible();
			await page.waitForTimeout(500);
			expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
			expect(api.loggedIn).toBe(true);
			// 다시 불러와도 로그인한 채 더보기다
			await page.reload();
			await expectStillOnMore(page);
			await expect(nicknameRow(page)).toContainText(ME);
			expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
		});

		test(`logout_${id}_then_confirm_again_retries_and_ends_on_the_first_address`, async ({ page }) => {
			const api = await openMoreScreen(page);
			await seedDraft(page, api);
			api.on('POST /auth/logout', () => ({ ...reply }));
			await openLogoutSheet(page);
			await sheetConfirm(page).click();
			await expect(logoutSheet(page).getByText(line, { exact: true })).toBeVisible();
			api.off('POST /auth/logout');
			await sheetConfirm(page).click();
			await expect.poll(() => pathname(page)).toBe('/');
			await expect(toast(page, COPY.toastDone)).toBeVisible();
			expect(api.callsTo('POST /auth/logout')).toHaveLength(2);
			expect(api.loggedIn).toBe(false);
			await expect.poll(() => draftKeys(page)).toEqual([]);
		});
	}

	test('logout_401_is_treated_as_an_ended_session_and_ends_on_the_first_address', async ({ page }) => {
		const api = await openMoreScreen(page);
		await seedDraft(page, api);
		api.on('POST /auth/logout', (_c, a) => {
			a.loggedIn = false;
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		});
		await openLogoutSheet(page);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(toast(page, COPY.toastDone)).toHaveCount(1);
		await expect(toast(page, COPY.toastDone)).toBeVisible();
		await expect(phoneLoginButton(page)).toBeVisible();
		await expect(page.getByText(SERVER_LINE, { exact: true })).toHaveCount(0);
		await expect.poll(() => draftKeys(page)).toEqual([]);
		expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
	});
});
