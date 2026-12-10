// 흐름 04 들어오는 길: 웹 첫 주소 "새 시즌 만들기"(로그인한 사람) 또는 로그인 전 /seasons/new(웹 첫 주소 위 만들기용 로그인 시트, flows 1-C #211) → 로그인 시트 → 번호 → 인증번호 → (처음이면) 닉네임 짓기
// "이 이름으로 시작하기" → /seasons/new 1단계, 토스트 없음.
// 명세: flows 10 "들어오는 길"·분기표, 4절 화면 순서 1·5(12-06 8차 11, 12-06 12차 Q4-6), 4절 분기표 "처음 온 사람 × 시즌 만들기",
// web-client.md 1-2(`/seasons/new` 로그인 필요), 시안 0-1.
import { expect, test } from '@playwright/test';
import { installApi } from './fake-api';
import {
	LOGIN_LINE_FOR_CREATE,
	PHONE_DIGITS,
	STEP1,
	anyStatusText,
	dialog,
	newSeasonEntry,
	nicknameField,
	otpField,
	phoneField,
	phoneLogin,
	requestCode,
	startWithName,
	stepHeading
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('new season entry from the first address', () => {
	test('logged_out_seasons_new_opens_the_login_sheet_with_the_create_line', async ({ page }) => {
		// 로그인 전 `/`에는 "새 시즌 만들기"가 없다. /seasons/new를 직접 연다(flows 1-C 분기표 "처음 온 사람이 /seasons/new를 엶", #211)
		const api = await installApi(page);
		await page.goto('/seasons/new');
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		// 한 줄은 정함(12-06 8차 11). 제목은 flows 4절이 "결정 전"이라 보지 않는다(README 모호한 점 1).
		await expect(sheet.getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
		await expect(phoneLogin(page)).toBeVisible();
		// 남기기에서 열린 한 줄이 아니다
		await expect(sheet.getByText('쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.')).toHaveCount(0);
		// 아직 만들기 화면으로 가지 않았고 시즌 요청도 없다
		await expect(stepHeading(page, STEP1)).toHaveCount(0);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
	});

	test('new_account_logs_in_names_itself_with_start_button_and_lands_on_step1_without_toast', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto('/seasons/new');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await otpField(page).pressSequentially(api.otp);
		// 처음이면 닉네임 짓기, 버튼은 "이 이름으로 시작하기"(12-05 Q4-7)
		await expect(nicknameField(page)).toBeVisible();
		await expect(page.getByRole('button', { name: '이 이름으로 남기기', exact: true })).toHaveCount(0);
		await nicknameField(page).fill('귤껍질');
		await startWithName(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/seasons/new');
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		// 시즌 만들기에서 왔으면 토스트 없이 1단계(12-06 12차 Q4-6)
		await page.waitForTimeout(800);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	test('existing_account_with_nickname_skips_naming_and_lands_on_step1', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		await page.goto('/seasons/new');
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await otpField(page).pressSequentially(api.otp);
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/seasons/new');
		await expect(nicknameField(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
	});

	test('logged_in_new_season_goes_straight_to_step1_without_login_sheet', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/');
		await newSeasonEntry(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/seasons/new');
		await expect(phoneLogin(page)).toHaveCount(0);
	});

	test('logged_in_direct_address_seasons_new_shows_step1', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/seasons/new');
		await expect(stepHeading(page, STEP1)).toBeVisible();
	});
});
