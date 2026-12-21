// 쓰기 시트(#552): 칸 더하기·지우기·순서·글자 셈·20자·닫기. 저장과 오류는 save.e2e.ts.
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선" "쓰기 시트"(동작 표), "글 규칙"(세는 예, 21자, 화면의 글자 셈, 빈 칸), "경계"(상한 N, 20자),
// 문구 docs/content/azit-bubble-copy.md 1–3·6절, 시안 design/current/azit-bubble-552.md "쓰기 시트"(입력 글씨 16px, 키보드 화살표).
import { expect, test, type Page } from '@playwright/test';
import { COPY, MAX_LEN, codePoints } from './copy';
import { useNormalBubbleEdition } from './hidden-edition';
import {
	PUT_KEY,
	addButton,
	closeButton,
	counters,
	editButton,
	field,
	fieldValues,
	fields,
	guideButton,
	moveButton,
	moveButtons,
	openMine,
	removeButton,
	removeButtons,
	saveButton,
	sheet
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

/** 빈 아지트에서 쓰기 시트를 연다 */
async function openEmptySheet(page: Page) {
	const m = await openMine(page, { bubbles: [], keepsakes: [] });
	await guideButton(page).click();
	const s = sheet(page);
	await expect(s).toBeVisible();
	return { ...m, s };
}

/** 저장된 말풍선으로 쓰기 시트를 연다 */
async function openSheetWith(page: Page, bubbles: string[]) {
	const m = await openMine(page, { bubbles });
	await editButton(page).click();
	const s = sheet(page);
	await expect(s).toBeVisible();
	return { ...m, s };
}

test.describe('write sheet', () => {
	test('sheet_is_a_modal_dialog_titled_write_bubble_with_the_subtitle', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await expect(s).toHaveAttribute('aria-modal', 'true');
		await expect(s.getByText(COPY.sheetTitle, { exact: true })).toBeVisible();
		await expect(s.getByText(COPY.sheetSub, { exact: true })).toBeVisible();
		await expect(saveButton(s)).toBeVisible();
		await expect(closeButton(s)).toBeVisible();
	});

	test('empty_field_shows_the_placeholder_and_no_remove_button', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await expect(field(s, 0)).toHaveAttribute('placeholder', COPY.placeholder);
		await expect(removeButtons(s), '빈 칸에서는 ×를 숨긴다').toHaveCount(0);
		await field(s, 0).fill('하나');
		await expect(removeButton(s, 0), '글을 쓰면 ×가 나온다').toBeVisible();
	});

	test('add_button_appends_an_empty_field_at_the_bottom_and_focuses_it', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await field(s, 0).fill('첫 말');
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(2);
		expect(await fieldValues(s)).toEqual(['첫 말', '']);
		await expect(field(s, 1)).toBeFocused();
	});

	test('add_button_is_hidden_at_three_fields_without_a_sentence_and_returns_after_removing_one', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나']);
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(3);
		await expect(addButton(s)).toHaveCount(0);
		const text = await s.innerText();
		expect(text, '한도를 알리는 문장이 없다').not.toMatch(/까지 둘 수|세 개|3개|여기까지/);
		await removeButton(s, 0).click();
		await expect(fields(s)).toHaveCount(2);
		await expect(addButton(s)).toBeVisible();
	});

	test('sheet_opens_with_three_saved_fields_and_no_add_button', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나', '다']);
		expect(await fieldValues(s)).toEqual(['가', '나', '다']);
		await expect(addButton(s)).toHaveCount(0);
	});

	test('remove_button_deletes_that_field_immediately_without_a_confirm', async ({ page }) => {
		const { s, api } = await openSheetWith(page, ['가', '나', '다']);
		await removeButton(s, 1).click();
		expect(await fieldValues(s)).toEqual(['가', '다']);
		await expect(page.getByRole('alertdialog')).toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(1);
		expect(api.callsTo(PUT_KEY), '지우기는 저장 전까지 시트 안 상태다').toEqual([]);
	});

	test('removing_the_last_field_leaves_one_empty_field_without_a_remove_button', async ({ page }) => {
		const { s } = await openSheetWith(page, ['하나뿐']);
		await removeButton(s, 0).click();
		await expect(fields(s)).toHaveCount(1);
		await expect(field(s, 0)).toHaveValue('');
		await expect(removeButtons(s)).toHaveCount(0);
	});

	test('move_handles_are_absent_with_one_field_and_one_per_field_with_two_or_more', async ({ page }) => {
		const { s } = await openSheetWith(page, ['하나']);
		await expect(moveButtons(s)).toHaveCount(0);
		await expect(s.getByText(COPY.orderHint, { exact: true }), '칸이 하나면 순서 안내도 숨긴다').toHaveCount(0);
		await addButton(s).click();
		await expect(moveButtons(s)).toHaveCount(2);
		await expect(moveButton(s, 0)).toBeVisible();
		await expect(moveButton(s, 1)).toBeVisible();
		await expect(s.getByText(COPY.orderHint, { exact: true })).toBeVisible();
	});

	test('controls_in_the_sheet_are_at_least_48px', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나']);
		for (const l of [removeButton(s, 0), moveButton(s, 0), addButton(s)]) {
			const b = await l.boundingBox();
			expect(b?.width ?? 0).toBeGreaterThanOrEqual(47.5);
			expect(b?.height ?? 0).toBeGreaterThanOrEqual(47.5);
		}
	});

	test('arrow_keys_on_a_move_handle_move_that_field_one_step_and_keep_focus_on_its_handle', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나', '다']);
		await moveButton(s, 2).focus();
		await page.keyboard.press('ArrowUp');
		expect(await fieldValues(s)).toEqual(['가', '다', '나']);
		await expect(moveButton(s, 1), '옮긴 뒤 초점은 그 칸의 ≡').toBeFocused();
		await page.keyboard.press('ArrowUp');
		expect(await fieldValues(s)).toEqual(['다', '가', '나']);
		await expect(moveButton(s, 0)).toBeFocused();
		await page.keyboard.press('ArrowUp');
		expect(await fieldValues(s), '맨 위에서 위쪽은 아무 일 없음').toEqual(['다', '가', '나']);
		await page.keyboard.press('ArrowDown');
		expect(await fieldValues(s)).toEqual(['가', '다', '나']);
		await expect(moveButton(s, 1)).toBeFocused();
	});

	test('arrow_down_at_the_bottom_does_nothing', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나']);
		await moveButton(s, 1).focus();
		await page.keyboard.press('ArrowDown');
		expect(await fieldValues(s)).toEqual(['가', '나']);
	});

	test('moving_by_keyboard_announces_the_move_once', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나', '다']);
		await moveButton(s, 2).focus();
		await page.keyboard.press('ArrowUp');
		await expect(page.getByRole('status').filter({ hasText: '셋째 말풍선을 둘째로 옮겼어요.' })).toHaveCount(1);
	});

	const counts: [string, string, number][] = [
		['spaced-word', '안녕 하세요', 6],
		['trimmed', '  안녕  ', 2],
		['thumbs-up', '👍', 1],
		['skin-tone', '👍🏽', 2],
		['family-zwj', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', 5],
		['fullwidth', 'ＡＢ', 2]
	];
	for (const [id, text, n] of counts) {
		test(`counter_shows_the_code_points_of_the_cleaned_text_${id}`, async ({ page }) => {
			const { s } = await openEmptySheet(page);
			await expect(counters(s)).toHaveText(['0/20']);
			await field(s, 0).click();
			await page.keyboard.insertText(text);
			await expect(counters(s)).toHaveText([`${n}/20`]);
		});
	}

	test('each_field_has_its_own_counter_in_field_order', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가나다', '라']);
		await expect(counters(s)).toHaveText(['3/20', '1/20']);
	});

	test('typing_stops_at_20_code_points_without_a_message', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await field(s, 0).click();
		await page.keyboard.type('a'.repeat(MAX_LEN));
		await page.keyboard.type('b');
		await expect(field(s, 0)).toHaveValue('a'.repeat(MAX_LEN));
		await expect(counters(s)).toHaveText(['20/20']);
		await expect(page.getByRole('alert')).toHaveCount(0);
	});

	test('twenty_emoji_fit_because_the_limit_counts_code_points_not_utf16_units', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await field(s, 0).click();
		await page.keyboard.insertText('👍'.repeat(MAX_LEN));
		expect(codePoints(await field(s, 0).inputValue())).toBe(MAX_LEN);
		await expect(counters(s)).toHaveText(['20/20']);
		await page.keyboard.insertText('👍');
		expect(codePoints(await field(s, 0).inputValue()), '21번째는 받지 않는다').toBe(MAX_LEN);
	});

	test('pasting_more_than_20_keeps_the_first_20_code_points', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		const pasted = '가나다라마바사아자차카타파하ABCDEFGHIJ';
		await field(s, 0).click();
		await page.keyboard.insertText(pasted);
		await expect(field(s, 0)).toHaveValue([...pasted].slice(0, MAX_LEN).join(''));
	});

	test('input_text_is_at_least_16px', async ({ page }) => {
		const { s } = await openSheetWith(page, ['가', '나']);
		const sizes = await fields(s).evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
		expect(sizes.length).toBe(2);
		for (const px of sizes) expect(px, '입력 글씨 16px 이상(iOS 초점 확대 방지)').toBeGreaterThanOrEqual(16);
	});

	for (const how of ['close-button', 'escape'] as const) {
		test(`closing_discards_edits_without_asking_and_sends_nothing_${how}`, async ({ page }) => {
			const { s, api } = await openSheetWith(page, ['원래 말']);
			await field(s, 0).fill('바꾼 말');
			await addButton(s).click();
			await field(s, 1).fill('더한 말');
			if (how === 'close-button') await closeButton(s).click();
			else await page.keyboard.press('Escape');
			await expect(sheet(page)).toHaveCount(0);
			await expect(page.getByRole('alertdialog'), '버릴까요 확인이 없다').toHaveCount(0);
			expect(api.callsTo(PUT_KEY)).toEqual([]);
			await editButton(page).click();
			expect(await fieldValues(sheet(page)), '다시 열면 저장된 목록').toEqual(['원래 말']);
		});
	}

	test('edits_are_not_kept_on_the_device', async ({ page }) => {
		const { s } = await openSheetWith(page, ['원래 말']);
		await field(s, 0).fill('기기에 남으면 안 되는 말');
		const stored = await page.evaluate(() =>
			[localStorage, sessionStorage].flatMap((st) => Object.keys(st).map((k) => st.getItem(k) ?? '')).join('\n')
		);
		expect(stored).not.toContain('기기에 남으면 안 되는 말');
		await page.reload();
		await editButton(page).click();
		expect(await fieldValues(sheet(page))).toEqual(['원래 말']);
	});
});
