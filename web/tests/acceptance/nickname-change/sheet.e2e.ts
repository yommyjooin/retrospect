// 바꾸기 확인 시트: 두 상태 모두 뜬다, 바꾸기 잠김의 시트에는 30일 안내가 없다, 닫으면 아무것도 보내지 않는다,
// 보내는 중에는 닫기가 꺼지고 요청은 하나, 200이면 더보기로.
// 명세: flows 12-more.md 화면 순서 3·4·5, 분기표 "바꿀 수 있음/잠김 × 빈 칸 아님"·"시트에서 닫기…"·"시트에서 바꾸기",
// 12-11 대표(시트를 넣는다), 12-12 PM(잠김에서도 시트, 30일 문장 뺌), 문구 nickname-change-copy.md 4·6절.
import { expect, test, type Page } from '@playwright/test';
import { ME } from './fake-api';
import {
	COPY,
	expectNoMoreCalls,
	field,
	MORE_PATH,
	nicknameRow,
	openChange,
	pathname,
	sendChange,
	sheet,
	sheetCancel,
	sheetClose,
	sheetConfirm,
	submit,
	tapOutside,
	textOnPage,
	toSheet,
	typeName,
	undoButton
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LOCKED = { lockedUntil: '2027-01-09T15:20:00+09:00' };

test.describe('sheet opens before sending', () => {
	test('open_state_main_button_opens_the_sheet_with_both_names_and_the_30_day_line_and_sends_nothing', async ({
		page
	}) => {
		const api = await openChange(page);
		await toSheet(page, '보리');
		const s = sheet(page);
		await expect(s).toContainText(COPY.sheetTitle);
		await expect(s).toContainText(ME);
		await expect(s).toContainText('보리');
		await expect(s.getByText(COPY.sheetLock, { exact: true })).toBeVisible();
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 0, 800);
	});

	test('open_state_sheet_has_the_30_day_line_even_for_a_spacing_only_change', async ({ page }) => {
		// 화면은 보내기 전에 세 종류를 가르지 않는다
		await openChange(page);
		await toSheet(page, '털 실');
		await expect(sheet(page).getByText(COPY.sheetLock, { exact: true })).toBeVisible();
	});

	test('locked_state_main_button_opens_the_sheet_without_the_30_day_line_and_sends_nothing_until_confirm', async ({
		page
	}) => {
		const api = await openChange(page, LOCKED);
		await toSheet(page, '구름');
		const s = sheet(page);
		await expect(s).toContainText(COPY.sheetTitle);
		await expect(s).toContainText(ME);
		await expect(s).toContainText('구름');
		await expect(s.getByText(COPY.sheetLock)).toHaveCount(0);
		await expect(s.getByText(/30일/)).toHaveCount(0);
		// 잠김의 시트에는 {때}도 없다
		await expect(s.getByText(/1월 9일/)).toHaveCount(0);
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 0, 800);
		await sheetConfirm(page).click();
		await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(1);
		expect(api.sentNicknames()).toEqual(['구름']);
	});

	test('locked_state_sheet_shows_for_a_spacing_only_change_too', async ({ page }) => {
		const api = await openChange(page, LOCKED);
		await toSheet(page, '털 실');
		await expect(sheet(page).getByText(/30일/)).toHaveCount(0);
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 0, 500);
	});

	test('sheet_new_name_is_the_field_value_as_typed_and_the_request_sends_it', async ({ page }) => {
		const api = await openChange(page);
		await toSheet(page, '보 리');
		await expect(sheet(page)).toContainText('보 리');
		await sheetConfirm(page).click();
		await expect.poll(() => api.sentNicknames()).toEqual(['보 리']);
	});

	test('sheet_names_line_reads_current_and_new_nickname_for_screen_readers', async ({ page }) => {
		await openChange(page);
		await toSheet(page, '보리');
		const s = sheet(page);
		const spoken = COPY.sheetNamesAria(ME, '보리');
		await expect(s.getByText(spoken, { exact: true }).or(s.getByLabel(spoken, { exact: true })).first()).toBeAttached();
		// 화살표 "→"는 읽지 않는다
		const arrows = s.getByText('→', { exact: true });
		for (let i = 0; i < (await arrows.count()); i++) {
			const hidden = await arrows.nth(i).evaluate((el) => el.closest('[aria-hidden="true"]') !== null);
			expect(hidden, '→ 는 aria-hidden').toBe(true);
		}
	});

	test('sheet_is_a_modal_dialog', async ({ page }) => {
		await openChange(page);
		await toSheet(page, '보리');
		await expect(sheet(page)).toHaveAttribute('aria-modal', 'true');
		await expect(sheetCancel(page)).toBeVisible();
		await expect(sheetClose(page)).toBeVisible();
	});
});

test.describe('closing the sheet sends nothing', () => {
	const ways = [
		['cancel', async (p: Page) => sheetCancel(p).click()],
		['close_x', async (p: Page) => sheetClose(p).click()],
		['escape', async (p: Page) => p.keyboard.press('Escape')],
		['outside', async (p: Page) => tapOutside(p)]
	] as const;
	for (const [id, close] of ways) {
		test(`sheet_${id}_closes_only_the_sheet_keeps_the_value_and_sends_nothing`, async ({ page }) => {
			const api = await openChange(page);
			await toSheet(page, '보리');
			await close(page);
			await expect(sheet(page)).toHaveCount(0);
			expect(pathname(page)).toBe('/more/nickname');
			await expect(field(page)).toHaveValue('보리');
			await expectNoMoreCalls(page, api, 'PUT /me/nickname', 0, 800);
			// 다시 누르면 시트가 다시 뜬다
			await submit(page).click();
			await expect(sheet(page)).toBeVisible();
		});
	}

	test('sheet_browser_back_closes_only_the_sheet_and_sends_nothing', async ({ page }) => {
		const api = await openChange(page);
		await toSheet(page, '보리');
		await page.goBack();
		await expect(sheet(page)).toHaveCount(0);
		await expect(field(page)).toHaveValue('보리');
		expect(pathname(page)).toBe('/more/nickname');
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 0, 800);
	});
});

test.describe('sending', () => {
	test('while_sending_the_sheet_cannot_be_closed_and_a_double_press_sends_one_request', async ({ page }) => {
		const api = await openChange(page);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		api.on('PUT /me/nickname', async () => {
			await gate;
			return undefined;
		});
		await toSheet(page, '보리');
		await sheetConfirm(page).click();
		await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(1);
		// 두 번째 누름(꺼져 있어도 눌러 본다)
		await sheetConfirm(page).dispatchEvent('click');
		await sheetConfirm(page).click({ force: true });
		await expect(sheetCancel(page)).toBeDisabled();
		await expect(sheetClose(page)).toBeDisabled();
		await page.keyboard.press('Escape');
		await tapOutside(page);
		await expect(sheet(page)).toBeVisible();
		await page.waitForTimeout(500);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(1);
		release();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(1);
	});

	test('success_closes_sheet_and_screen_returns_to_more_with_the_toast_and_refetches_profile', async ({ page }) => {
		const api = await openChange(page);
		await sendChange(page, '보리');
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(sheet(page)).toHaveCount(0);
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
		await expect(textOnPage(page, COPY.toastChanged)).toBeVisible();
		await expect(undoButton(page)).toBeVisible();
		const putSeq = api.callsTo('PUT /me/nickname')[0]?.seq ?? Infinity;
		await expect
			.poll(() => api.callsTo('GET /me/profile').filter((c) => c.seq > putSeq).length, '200 뒤 GET /me/profile을 다시 받는다')
			.toBeGreaterThan(0);
		// 다시 받은 뒤에도 토스트는 그대로다
		await expect(undoButton(page)).toBeVisible();
	});

	for (const [id, value, options] of [
		['spacing_only_open', '털 실', {}],
		['spacing_only_locked', '털 실', LOCKED],
		['undo_by_typing_locked', '보리', { ...LOCKED, myHolds: { 보리: '2027-01-09T15:20:00+09:00' } }]
	] as const) {
		test(`uncounted_change_${id}_also_shows_the_undo_toast`, async ({ page }) => {
			await openChange(page, options);
			await sendChange(page, value);
			await expect.poll(() => pathname(page)).toBe(MORE_PATH);
			await expect(textOnPage(page, COPY.toastChanged)).toBeVisible();
			await expect(undoButton(page)).toBeVisible();
		});
	}

	test('counted_change_locks_the_screen_on_the_next_open', async ({ page }) => {
		await openChange(page);
		await sendChange(page, '보리');
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await nicknameRow(page).click();
		await expect(field(page)).toHaveValue('보리');
		// NOW(12-12 10:00 서울) + 30일 = 1월 11일 10시대 → 다음 정시
		await expect(page.getByText(/^1월 11일 오전 1[01]시부터 다른 닉네임으로 바꿀 수 있어요\.$/)).toBeVisible();
		await expect(textOnPage(page, COPY.lineOpen)).toHaveCount(0);
		await typeName(page, '구름');
		await submit(page).click();
		await expect(sheet(page).getByText(/30일/)).toHaveCount(0);
	});
});
