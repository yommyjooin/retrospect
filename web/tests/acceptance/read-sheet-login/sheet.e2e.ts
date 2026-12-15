// 링크를 누르면 로그인 시트(4-1부터). 시트 닫기 ×는 읽기 시트로(이슈 #262).
// 명세: docs/design/flows/01-entry.md 1-C "공개 후 읽기 시트의 로그인 링크" 첫 표(누르면·시트 닫기 ×),
// 04-login.md 들어오는 길(공개 후 읽기 시트의 로그인 링크)·화면 순서 1(로그인 시트 4-1: 제목 + 한 줄 + 번호 + 카카오, "나중에" 없음, 두 계정 안내),
// 문구 docs/content/season-tab-copy.md 7절(7-A 제목, 7-a 한 줄, 링크는 시트를 4-1부터 연다), kakao-login-copy.md 1-D.
import { expect, test } from '@playwright/test';
import { standardSeeds, q } from '../flow-03/fake-api';
import { readSheet, writeChip } from '../flow-03/helpers';
import {
	LEAVE_LINE,
	ONE_METHOD,
	SHEET_LINE,
	SHEET_TITLE,
	appearsWithin,
	exactly,
	expectOnYardPath,
	installReadSheetApi,
	kakaoLogin,
	loginLink,
	loginSheet,
	openGuestReadSheet,
	openLoginFromLink,
	outsiderLead,
	phoneField,
	phoneLogin,
	sheetCloseIn
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const GUEST = { seeds: standardSeeds() } as const;

test.describe('the link opens the login sheet at its first step (4-1)', () => {
	test('tapping_the_link_opens_the_login_sheet_with_title_line_phone_and_kakao', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const sheet = loginSheet(page);
		await expect(sheet).toHaveCount(1);
		await expect(sheet.getByText(SHEET_TITLE, { exact: true }), `제목 "${SHEET_TITLE}"`).toBeVisible();
		await expect(sheet.getByText(SHEET_LINE, { exact: true }), '한 줄 7-a').toBeVisible();
		await expect(phoneLogin(sheet)).toBeVisible();
		await expect(kakaoLogin(sheet)).toBeVisible();
		// 4-1부터: 번호 칸은 아직 없다(번호 입력 4-2부터 열지 않는다)
		await expect(phoneField(page)).toHaveCount(0);
	});

	test('the_login_sheet_from_the_link_has_the_two_account_notice', async ({ page }) => {
		// 1-C 로그인 시트 "두 계정 안내 한 줄: 둔다(모든 진입)"
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		await expect(loginSheet(page).getByText(exactly(ONE_METHOD))).toBeVisible();
	});

	test('the_login_sheet_from_the_link_has_no_later_button_and_no_leave_line', async ({ page }) => {
		// 4-1 "나중에"는 없다(닫기 ×가 같은 일). 남기기에서 연 시트의 한 줄은 이 입구의 것이 아니다
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const sheet = loginSheet(page);
		await expect(sheet.getByRole('button', { name: /나중에/ })).toHaveCount(0);
		await expect(sheet.getByText(LEAVE_LINE)).toHaveCount(0);
	});

	test('opening_the_login_sheet_sends_no_login_request_yet', async ({ page }) => {
		const api = await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		expect(api.calls.filter((c) => c.path.startsWith('/auth/otp') || c.path.startsWith('/auth/kakao'))).toEqual([]);
		expect(api.loggedIn).toBe(false);
	});
});

test.describe('closing the login sheet goes back to the read sheet (1-C 시트 닫기 ×)', () => {
	test('closing_the_login_sheet_returns_to_the_read_sheet_not_the_yard', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		await sheetCloseIn(loginSheet(page)).click();
		await expect(loginSheet(page)).toHaveCount(0);
		await expect(readSheet(page), '읽기 시트가 그대로 보인다').toBeVisible();
		await expect(outsiderLead(page)).toBeVisible();
		await expect(loginLink(readSheet(page))).toBeVisible();
		await expect(writeChip(page, q(0))).toBeVisible();
		await expectOnYardPath(page);
	});

	test('closing_the_login_sheet_at_the_phone_step_returns_to_the_read_sheet', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		await phoneLogin(loginSheet(page)).click();
		await expect(phoneField(page)).toBeVisible();
		await sheetCloseIn(loginSheet(page)).click();
		await expect(loginSheet(page)).toHaveCount(0);
		await expect(readSheet(page)).toBeVisible();
		await expect(loginLink(readSheet(page))).toBeVisible();
		await expectOnYardPath(page);
	});

	test('after_closing_the_login_sheet_the_link_opens_it_again_from_the_first_step', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		await phoneLogin(loginSheet(page)).click();
		await expect(phoneField(page)).toBeVisible();
		await sheetCloseIn(loginSheet(page)).click();
		await expect(loginSheet(page)).toHaveCount(0);
		await openLoginFromLink(page);
		await expect(loginSheet(page).getByText(SHEET_LINE, { exact: true })).toBeVisible();
		await expect(phoneField(page)).toHaveCount(0);
	});

	test('closing_the_login_sheet_keeps_the_person_logged_out', async ({ page }) => {
		const api = await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		await sheetCloseIn(loginSheet(page)).click();
		await expect(readSheet(page)).toBeVisible();
		expect(api.loggedIn).toBe(false);
		expect(await appearsWithin(page.getByRole('status').filter({ hasText: '로그인했어요' }), 1000)).toBe(false);
	});
});
