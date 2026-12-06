// 질문 시트 → 종이 글쓰기, 쓰던 글 기기 저장.
// 명세: docs/design/flows.md 2절 "질문 시트", 3절 화면 순서·쓰던 글 저장·분기표, proto-yard.md "공개 전 질문 시트"·"종이 글쓰기",
// web-client-parts.md 2-2·2-3·2-4, flow-01-entry.md 3-1·3-3.
import { expect, test } from '@playwright/test';
import { QUESTIONS, installApi } from './fake-api';
import {
	YARD_PATH,
	afterRevealQuestion,
	closeWriter,
	draftKeys,
	first,
	hangButton,
	openSheet,
	openWriter,
	paper,
	phoneLogin,
	placeholderCount,
	questionSheet,
	second,
	statusWith,
	tree,
	visibleText,
	writeRow
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('question sheet', () => {
	test('tree_opens_question_sheet_on_the_questions_tab', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await openSheet(page);
		const sheet = questionSheet(page);
		await expect(sheet.getByRole('tab', { name: '질문', exact: true })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(sheet.getByRole('tab', { name: '함께한 사람', exact: true })).toBeVisible();
		await expect(sheet.getByText('하나만 남겨도 괜찮아요.')).toBeVisible();
	});

	test('question_rows_follow_position_order_and_offer_write', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		const before = QUESTIONS.filter((q) => q.answer_phase === 'before_reveal');
		const ys: number[] = [];
		for (const q of before) {
			const row = writeRow(page, q);
			await expect(row).toBeVisible();
			const box = await row.boundingBox();
			ys.push(box?.y ?? Number.NaN);
		}
		expect(ys).toEqual([...ys].sort((a, b) => a - b));
	});

	test('after_reveal_question_is_not_in_the_sheet_before_reveal', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		await expect(writeRow(page, first())).toBeVisible();
		expect(await questionSheet(page).innerText()).not.toContain(afterRevealQuestion().text);
	});

	test('question_sheet_shows_no_progress_like_n_of_m', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		const text = await questionSheet(page).innerText();
		expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
		expect(text).not.toMatch(/\d+\s*(개|명|%)/);
	});
});

test.describe('paper writer', () => {
	test('question_row_opens_paper_writer_with_focus_in_the_text_area', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await expect(paper(page)).toBeFocused();
		await expect(page.getByText(first().text)).toBeVisible();
		await expect(closeWriter(page)).toBeVisible();
		await expect(hangButton(page)).toBeVisible();
		expect(await placeholderCount(page)).toBe(0);
	});

	test('hanging_empty_shows_toast_and_stays_without_login_or_request', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page);
		await hangButton(page).click();
		await expect(statusWith(page, '한 줄만 적어도 남길 수 있어요')).toBeVisible();
		await expect(phoneLogin(page)).toHaveCount(0);
		await expect(paper(page)).toBeVisible();
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(0);
	});

	test('answer_stops_at_2000_characters_and_shows_no_remaining_count', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page);
		await page.keyboard.insertText('가'.repeat(2001));
		await expect.poll(async () => (await paper(page).inputValue()).length).toBe(2000);
		await page.keyboard.type('나');
		expect((await paper(page).inputValue()).length).toBe(2000);
		const text = await visibleText(page);
		expect(text).not.toMatch(/2,?000/);
	});

	test('answer_of_exactly_2000_characters_is_kept_whole', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page);
		await page.keyboard.insertText('a'.repeat(1999));
		await page.keyboard.type('b');
		expect(await paper(page).inputValue()).toBe(`${'a'.repeat(1999)}b`);
	});
});

test.describe('draft saved on device', () => {
	const BODY = '바다 앞 작은 카페';

	test('draft_survives_leaving_the_page_right_after_typing', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		// 0.5초 디바운스를 기다리지 않고 바로 떠난다(pagehide에서 바로 저장, parts 2-3 2)
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await openWriter(page, first());
		await expect(paper(page)).toHaveValue(BODY);
	});

	test('draft_survives_reload', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await page.waitForTimeout(700);
		await page.reload();
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await expect(paper(page)).toHaveValue(BODY);
	});

	test('closing_the_writer_does_not_ask_and_keeps_the_draft', async ({ page }) => {
		await installApi(page);
		let dialogs = 0;
		page.on('dialog', (d) => {
			dialogs += 1;
			void d.dismiss();
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await closeWriter(page).click();
		await expect(paper(page)).toBeHidden();
		await expect(page.getByRole('alertdialog')).toHaveCount(0);
		expect(dialogs).toBe(0);
		await openWriter(page, first());
		await expect(paper(page)).toHaveValue(BODY);
	});

	test('draft_is_kept_per_question', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await closeWriter(page).click();
		await openWriter(page, second());
		await expect(paper(page)).toHaveValue('');
	});

	test('draft_is_stored_under_a_draft_key_with_the_question_id', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await expect
			.poll(() => draftKeys(page), { timeout: 3_000 })
			.toEqual([expect.stringMatching(new RegExp(`^draft:[^:]+:${first().id}$`))]);
		const raw = await page.evaluate((k) => localStorage.getItem(k), (await draftKeys(page))[0] ?? '');
		const draft = JSON.parse(raw ?? 'null') as {
			v: number;
			body: string;
			ownerUserId: string | null;
		};
		expect(draft.v).toBe(1);
		expect(draft.body).toBe(BODY);
		expect(draft.ownerUserId).toBeNull();
	});
});
