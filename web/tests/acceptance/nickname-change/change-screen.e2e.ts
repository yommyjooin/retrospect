// 닉네임 바꾸기 화면(/more/nickname): 불러오기, 칸, 주 버튼, 닫기, 제목 아래 한 줄({때} 꼴).
// 명세: flows 12-more.md "닉네임 바꾸기 흐름" 화면 순서 1·2, "제목 아래 한 줄" 표, 분기표 첫 두 줄(빈 칸·21자),
// 마지막 줄(GET /me/profile 실패), 문구 nickname-change-copy.md 2·3·5·6절, 계약 answers GET /me/profile.
import { expect, test } from '@playwright/test';
import { ME } from './fake-api';
import {
	alertWith,
	changeTitle,
	closeScreen,
	COPY,
	exactly,
	expectNoMoreCalls,
	field,
	MORE_PATH,
	nicknameRow,
	openChange,
	openMore,
	pathname,
	retryButton,
	sheet,
	statusWith,
	submit,
	textOnPage,
	typeName
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('change screen', () => {
	test('field_is_prefilled_with_the_current_nickname_and_the_open_line_shows', async ({ page }) => {
		await openChange(page);
		await expect(field(page)).toHaveValue(ME);
		await expect(textOnPage(page, COPY.lineOpen)).toBeVisible();
		await expect(page.getByText(/부터 다른 닉네임으로 바꿀 수 있어요/)).toHaveCount(0);
	});

	test('change_screen_has_no_other_face_button', async ({ page }) => {
		await openChange(page);
		await expect(page.getByRole('button', { name: /다른 얼굴/ })).toHaveCount(0);
	});

	test('field_and_main_button_are_off_while_the_profile_loads', async ({ page }) => {
		const api = await openMore(page);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		api.on('GET /me/profile', async () => {
			await gate;
			return undefined;
		});
		await nicknameRow(page).click();
		await expect(field(page)).toBeDisabled();
		await expect(submit(page)).toBeDisabled();
		release();
		await expect(field(page)).toBeEnabled();
		await expect(field(page)).toHaveValue(ME);
	});

	test('main_button_is_off_when_the_value_equals_the_current_nickname_to_the_letter', async ({ page }) => {
		await openChange(page);
		await expect(submit(page)).toBeDisabled();
		await typeName(page, '털 실');
		await expect(submit(page)).toBeEnabled();
		await typeName(page, '보리');
		await expect(submit(page)).toBeEnabled();
		await typeName(page, ME);
		await expect(submit(page)).toBeDisabled();
	});

	test('field_does_not_take_a_21st_character', async ({ page }) => {
		await openChange(page);
		await field(page).fill('');
		await field(page).pressSequentially('가'.repeat(21));
		expect([...(await field(page).inputValue())]).toHaveLength(20);
	});

	for (const [id, value] of [
		['empty', ''],
		['spaces_only', '   ']
	] as const) {
		test(`blank_field_${id}_shows_the_error_under_the_field_without_a_sheet_or_request`, async ({ page }) => {
			const api = await openChange(page);
			await field(page).fill(value);
			await submit(page).click();
			await expect(alertWith(page)).toHaveText(exactly(COPY.empty));
			await expect(sheet(page)).toHaveCount(0);
			await page.waitForTimeout(500);
			expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		});
	}

	test('close_returns_to_more_without_asking_and_drops_the_typed_value', async ({ page }) => {
		const api = await openChange(page);
		await typeName(page, '구름');
		await closeScreen(page).click();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(sheet(page)).toHaveCount(0);
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria(ME));
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		await nicknameRow(page).click();
		await expect(field(page)).toHaveValue(ME);
	});
});

test.describe('locked line', () => {
	// NOW = 서울 12-12 10:00. 잠김 끝 1월 9일 15:20(서울) → 다음 정시 오후 4시
	test('locked_line_rounds_minutes_up_to_the_next_hour_in_the_device_time_zone', async ({ page }) => {
		await openChange(page, { lockedUntil: '2027-01-09T15:20:00+09:00' });
		await expect(textOnPage(page, COPY.lineLocked('1월 9일 오후 4시'))).toBeVisible();
		await expect(textOnPage(page, COPY.lineOpen)).toHaveCount(0);
	});

	test('locked_line_keeps_an_exact_hour_as_it_is', async ({ page }) => {
		await openChange(page, { lockedUntil: '2027-01-09T16:00:00+09:00' });
		await expect(textOnPage(page, COPY.lineLocked('1월 9일 오후 4시'))).toBeVisible();
	});

	test('locked_line_rounds_one_minute_past_the_hour_up', async ({ page }) => {
		await openChange(page, { lockedUntil: '2027-01-09T16:01:00+09:00' });
		await expect(textOnPage(page, COPY.lineLocked('1월 9일 오후 5시'))).toBeVisible();
	});

	test('locked_line_shows_no_day_count', async ({ page }) => {
		await openChange(page, { lockedUntil: '2027-01-09T15:20:00+09:00' });
		const line = textOnPage(page, COPY.lineLocked('1월 9일 오후 4시'));
		await expect(line).toBeVisible();
		await expect(page.getByText(/\d+\s*일\s*(뒤|후|남)/)).toHaveCount(0);
	});

	test('locked_field_and_main_button_stay_on', async ({ page }) => {
		await openChange(page, { lockedUntil: '2027-01-09T15:20:00+09:00' });
		await expect(field(page)).toBeEnabled();
		await typeName(page, '털 실');
		await expect(submit(page)).toBeEnabled();
	});
});

test.describe('locked line in another time zone', () => {
	test.use({ timezoneId: 'America/New_York' });

	test('locked_line_uses_the_device_time_zone_not_seoul', async ({ page }) => {
		// 2027-01-09 15:20 서울 = 01:20 뉴욕 → 오전 2시
		await openChange(page, { lockedUntil: '2027-01-09T15:20:00+09:00' });
		await expect(textOnPage(page, COPY.lineLocked('1월 9일 오전 2시'))).toBeVisible();
	});
});

test.describe('profile load failure', () => {
	test('profile_load_failure_on_open_stays_on_more_with_a_toast_and_no_automatic_retry', async ({ page }) => {
		const api = await openMore(page);
		api.on('GET /me/profile', () => ({ status: 503, body: { error: 'unavailable' } }));
		const before = api.callsTo('GET /me/profile').length;
		await nicknameRow(page).click();
		await expect(statusWith(page, COPY.toastLoadFailed)).toBeVisible();
		await expect(retryButton(page)).toBeVisible();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(changeTitle(page)).toHaveCount(0);
		const afterFail = api.callsTo('GET /me/profile').length;
		expect(afterFail).toBeGreaterThan(before);
		await expectNoMoreCalls(page, api, 'GET /me/profile', afterFail);
	});

	test('profile_load_failure_retry_asks_for_the_profile_again', async ({ page }) => {
		const api = await openMore(page);
		api.on('GET /me/profile', () => ({ status: 0, abort: true }));
		await nicknameRow(page).click();
		await expect(retryButton(page)).toBeVisible();
		const afterFail = api.callsTo('GET /me/profile').length;
		api.off('GET /me/profile');
		await retryButton(page).click();
		await expect.poll(() => api.callsTo('GET /me/profile').length).toBeGreaterThan(afterFail);
	});
});
