// 초대 코드 칸의 모양과 입력 규칙(flows 1-B "코드 칸 규칙", 12-06 12차 안 A, 입력 규칙 12-05). 웹 첫 주소 `/`(로그인 전)에서 본다.
// 명세: docs/design/flows.md 0-13·1-B, design/current/flow-01-entry.md "입력 칸 규칙 · 초대 코드"(12-06 12차 판)·7-1·7-3,
// docs/design/system.md 9-1·9-3, contracts/seasons.md "초대 코드".
import { expect, test } from '@playwright/test';
import fc from 'fast-check';
import { installApi } from './fake-api';
import {
	codeCells,
	codeField,
	enterButton,
	expectedCells,
	expectedValue,
	openFirstAddress,
	pasteInto,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('shape: four boxes, fixed dash, four boxes, one real input', () => {
	test('code_field_is_one_real_input_labelled_invite_code', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await expect(codeField(page)).toHaveCount(1);
		// 칸이 여덟이어도 입력할 수 있는 것은 하나다(flows 1-B "실제 입력 하나")
		await expect(page.getByRole('textbox')).toHaveCount(1);
		await expect(
			page.locator('input:not([type=hidden]), textarea, [contenteditable=""], [contenteditable=true]')
		).toHaveCount(1);
	});

	test('fixed_dash_is_drawn_between_the_boxes_even_when_empty', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await expect.poll(() => codeCells(page)).toBe('-');
		await expect(codeField(page)).toHaveValue('');
	});

	test('typed_characters_fill_the_boxes_from_the_first_box', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K');
		await expect.poll(() => codeCells(page)).toBe('7K-');
		await codeField(page).pressSequentially('3MQ');
		// 다섯째 글자는 "-" 뒤 첫 칸
		await expect.poll(() => codeCells(page)).toBe('7K3M-Q');
	});

	test('mixed_input_shows_7K3M_dash_Q9TD_and_the_value_has_no_dash', async ({ page }) => {
		// flow-01-entry.md 7-3: `7k3m q9td` → 여덟 칸 `7K3M` `-` `Q9TD`
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7k3m q9td');
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
		await expect.poll(() => codeCells(page)).toBe('7K3M-Q9TD');
	});

	test('screen_reader_reads_only_the_input_not_the_boxes_or_the_dash', async ({ page }) => {
		// 추천 행(flows 1-B "스크린리더"): 실제 입력 하나를 라벨 "초대 코드"로 읽고, 칸 여덟과 "-"는 읽지 않는다
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await expect(codeField(page)).toHaveAccessibleName('초대 코드');
		const snapshot = await page.locator('body').ariaSnapshot();
		const others = snapshot
			.split('\n')
			.filter((line) => !/^\s*- textbox\b/.test(line))
			.join('\n');
		// 칸에 보이는 글자(K, M, Q, T, D)가 입력 말고 다른 곳에서 읽히지 않는다
		expect(others, snapshot).not.toMatch(/[KMQTD]/);
		// "-" 한 글자가 글로 읽히지 않는다
		expect(others, snapshot).not.toMatch(/(^|\s)text:\s*["']?[-‐‑–—−]["']?\s*$/m);
	});
});

test.describe('input attributes', () => {
	test('code_input_capitalizes_characters_and_turns_off_autocorrect_and_spellcheck', async ({ page }) => {
		// flows 1-B "키보드"(12-05)
		await installApi(page);
		await openFirstAddress(page);
		await expect(codeField(page)).toHaveAttribute('autocapitalize', 'characters');
		await expect(codeField(page)).toHaveAttribute('autocorrect', 'off');
		await expect(codeField(page)).toHaveAttribute('spellcheck', 'false');
	});

	test('code_input_has_the_designer_attributes_text_off_go', async ({ page }) => {
		// flow-01-entry.md "입력 칸 규칙 · 초대 코드"(12-06 12차 판)
		await installApi(page);
		await openFirstAddress(page);
		await expect(codeField(page)).toHaveAttribute('type', 'text');
		await expect(codeField(page)).toHaveAttribute('inputmode', 'text');
		await expect(codeField(page)).toHaveAttribute('autocomplete', 'off');
		await expect(codeField(page)).toHaveAttribute('enterkeyhint', 'go');
	});

	test('code_input_has_no_maxlength', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		expect(await codeField(page).getAttribute('maxlength')).toBeNull();
	});

	test('first_address_has_no_placeholder_and_no_format_help', async ({ page }) => {
		// flows 0-13 "자리표시자·형식 도움말 없음", system.md 9-3. 코드로 들어가기는 제목 아래 한 줄도 없다
		await installApi(page);
		await openFirstAddress(page);
		expect(await page.locator('[placeholder]').count()).toBe(0);
		const text = await visibleText(page);
		for (const help of ['XXXX', '8글자', '여덟', '대소문자', '하이픈', '상관없어요', '적어 주세요', '링크에 있는']) {
			expect(text, `형식 도움말 "${help}"`).not.toContain(help);
		}
	});
});

test.describe('typing rules', () => {
	const cases = [
		['lowercase_becomes_uppercase', '7k3mq9td', '7K3MQ9TD'],
		['letter_O_becomes_zero', 'O0oO', '0000'],
		['letters_I_and_L_become_one', 'IiLl', '1111'],
		['mixed_o_i_l', '7k3moil', '7K3M011'],
		['dash_is_dropped', '7K3M-Q9TD', '7K3MQ9TD'],
		['space_is_dropped', '7K3M Q9TD', '7K3MQ9TD'],
		['symbols_are_dropped', '7K.3/M_Q!9(T)D', '7K3MQ9TD'],
		['U_outside_the_alphabet_is_kept', '7k3mq9tu', '7K3MQ9TU'],
		['ninth_character_is_cut', '7K3MQ9TDX', '7K3MQ9TD'],
		['exactly_eight_is_kept', '7K3MQ9TD', '7K3MQ9TD'],
		['seven_is_kept_as_seven', '7K3MQ9T', '7K3MQ9T']
	] as const;
	for (const [id, typed, value] of cases) {
		test(`typing_${id}`, async ({ page }) => {
			await installApi(page);
			await openFirstAddress(page);
			await codeField(page).pressSequentially(typed);
			await expect(codeField(page)).toHaveValue(value);
			await expect.poll(() => codeCells(page)).toBe(expectedCells(value));
		});
	}

	for (const [id, typed] of [
		['hangul_jamo', '7ㅋK3'],
		['hangul_syllable', '7가K3'],
		['fullwidth_letter', '7ＫK3'],
		['accented_letter', '7éK3']
	] as const) {
		test(`typing_non_ascii_${id}_is_dropped`, async ({ page }) => {
			// PM 결정(#192) 2: ASCII 글자·숫자만 남기고 나머지는 기호처럼 버린다
			await installApi(page);
			await openFirstAddress(page);
			await codeField(page).pressSequentially(typed);
			await expect(codeField(page)).toHaveValue('7K3');
		});
	}

	test('O_turns_into_zero_as_soon_as_it_is_typed', async ({ page }) => {
		// "바로 바꿔 보인다": 다음 글자를 치기 전에 이미 0이다
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3M');
		await codeField(page).press('o');
		await expect(codeField(page)).toHaveValue('7K3M0');
		await expect.poll(() => codeCells(page)).toBe('7K3M-0');
		await codeField(page).press('Shift+L');
		await expect(codeField(page)).toHaveValue('7K3M01');
	});

	for (const [id, key] of [
		['dash', '-'],
		['space', ' '],
		['period', '.'],
		['slash', '/']
	] as const) {
		test(`typing_${id}_does_not_change_the_field`, async ({ page }) => {
			// flows 1-B: "-", 공백, 그 밖의 기호는 버린다. 쳐도 칸이 바뀌지 않는다
			await installApi(page);
			await openFirstAddress(page);
			await codeField(page).pressSequentially('7K3M');
			await codeField(page).press(key);
			await expect(codeField(page)).toHaveValue('7K3M');
			await expect.poll(() => codeCells(page)).toBe('7K3M-');
			await codeField(page).press('q');
			await expect(codeField(page)).toHaveValue('7K3MQ');
		});
	}

	test('ninth_key_on_a_full_field_changes_nothing', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await codeField(page).press('A');
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
		await expect.poll(() => codeCells(page)).toBe('7K3M-Q9TD');
	});
});

test.describe('paste', () => {
	const cases = [
		['lower_with_space', '7k3m q9td'],
		['upper_with_dash', '7K3M-Q9TD'],
		['normal_form', '7K3MQ9TD'],
		['code_copied_from_the_end_of_a_link_lowercase', '7k3m-q9td'],
		['padded_with_spaces_and_tab', ' \t7k3m - q9td \n'],
		['spaced_letters', '7 K 3 M Q 9 T D']
	] as const;
	for (const [id, raw] of cases) {
		test(`paste_${id}_fills_from_the_first_box`, async ({ page }) => {
			await installApi(page);
			await openFirstAddress(page);
			await pasteInto(page, raw);
			await expect(codeField(page)).toHaveValue('7K3MQ9TD');
			await expect.poll(() => codeCells(page)).toBe('7K3M-Q9TD');
		});
	}

	for (const [id, raw] of [
		['full_link_with_query', 'https://retro.dogu.im/i/7k3m-q9td?x=1'],
		['full_link_with_hash', 'https://retro.dogu.im/i/7K3MQ9TD#top'],
		['full_link_with_trailing_path', 'retro.dogu.im/i/7k3m q9td/'],
		['path_only', '/i/7K3M-Q9TD']
	] as const) {
		test(`paste_${id}_reads_only_the_piece_after_i`, async ({ page }) => {
			// PM 결정(#192) 1: 붙여넣은 글에 /i/가 있으면 그 뒤 조각(다음 / ? # 전까지)만 코드로 읽는다
			await installApi(page);
			await openFirstAddress(page);
			await pasteInto(page, raw);
			await expect(codeField(page)).toHaveValue('7K3MQ9TD');
			await expect.poll(() => codeCells(page)).toBe('7K3M-Q9TD');
		});
	}

	test('paste_longer_than_eight_is_cut_to_eight_not_rejected', async ({ page }) => {
		// maxlength가 없어 붙여넣기가 잘리지 않고, 규칙으로 맞춘 뒤 8글자로 자른다
		await installApi(page);
		await openFirstAddress(page);
		await pasteInto(page, '7k3m-q9td-xyz');
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
	});

	test('paste_where_dashes_would_push_past_nine_raw_characters_still_gives_eight', async ({ page }) => {
		// 원래 글은 11자다. 원래 글 길이로 자르면 "7K3M-Q9" 근처에서 끊긴다
		await installApi(page);
		await openFirstAddress(page);
		await pasteInto(page, '7-K-3-M-Q9TD');
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
	});

	test('paste_after_some_typed_characters_appends_and_cuts', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K');
		await pasteInto(page, '3m-q9td');
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
	});
});

test.describe('deleting', () => {
	test('backspace_deletes_the_last_character', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await codeField(page).press('Backspace');
		await expect(codeField(page)).toHaveValue('7K3MQ9T');
		await expect.poll(() => codeCells(page)).toBe('7K3M-Q9T');
	});

	test('backspace_with_the_fifth_box_empty_deletes_the_fourth_character', async ({ page }) => {
		// 추천 행(flows 1-B "지우기"): "-"는 값이 아니라 지울 대상이 아니다
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ');
		await codeField(page).press('Backspace');
		await expect(codeField(page)).toHaveValue('7K3M');
		await codeField(page).press('Backspace');
		await expect(codeField(page)).toHaveValue('7K3');
		await expect.poll(() => codeCells(page)).toBe('7K3-');
	});

	test('deleting_everything_leaves_an_empty_value_and_the_dash', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ');
		for (let i = 0; i < 5; i += 1) await codeField(page).press('Backspace');
		await expect(codeField(page)).toHaveValue('');
		await expect.poll(() => codeCells(page)).toBe('-');
		// 빈 칸에서 한 번 더 지워도 그대로
		await codeField(page).press('Backspace');
		await expect(codeField(page)).toHaveValue('');
	});
});

test.describe('pressing a box', () => {
	test('pressing_a_middle_box_focuses_the_one_input_and_typing_continues', async ({ page }) => {
		// 추천 행(flows 1-B "가운데 칸을 누름"): 실제 입력 하나에 포커스. 커서 위치는 느슨히 본다(값 길이만)
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3M');
		await enterButton(page).focus();
		// "-" 왼쪽 칸 묶음의 가운데쯤을 누른다
		const box = await page.evaluate(() => {
			for (const el of Array.from(document.body.querySelectorAll('*'))) {
				if (el.children.length === 0 && (el.textContent ?? '').trim() === 'K') {
					const r = el.getBoundingClientRect();
					if (r.width > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
				}
			}
			return null;
		});
		expect(box, '칸에 보이는 글자 "K"').not.toBeNull();
		if (!box) return;
		await page.mouse.click(box.x, box.y);
		await expect(codeField(page)).toBeFocused();
		await page.keyboard.type('Q');
		await expect(codeField(page)).toHaveValue(/^[7K3MQ]{5}$/);
	});
});

test.describe('property: value always follows the contract letter rules', () => {
	// 항상 참("/"는 빼서 /i/ 링크 규칙과 겹치지 않게): 어떤 ASCII 글을 치거나 붙여넣어도 값 = 대문자·영숫자만·O→0·I/L→1·앞 8글자, 칸 = 앞 4 + "-" + 뒤
	const samples = fc.sample(
		fc.string({
			unit: fc.constantFrom(...'0123456789abcdefghijklmnopqrstuvwxyzOILUoilu -_.!#'.split('')),
			maxLength: 14
		}),
		{ seed: 192, numRuns: 10 }
	);
	samples.forEach((raw, i) => {
		const how = i % 2 === 0 ? 'typed' : 'pasted';
		test(`random_${how}_input_${i}_is_normalized_like_the_contract`, async ({ page }) => {
			await installApi(page);
			await openFirstAddress(page);
			if (how === 'typed') {
				if (raw !== '') await codeField(page).pressSequentially(raw);
			} else {
				await pasteInto(page, raw);
			}
			const want = expectedValue(raw);
			await expect(codeField(page), JSON.stringify(raw)).toHaveValue(want);
			await expect.poll(() => codeCells(page), JSON.stringify(raw)).toBe(expectedCells(want));
		});
	});
});
