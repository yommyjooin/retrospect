// 질문 시트 → 종이 글쓰기, 쓰던 글 기기 저장, 글쓰기 아래 줄(로그인 전·닉네임 전·조사 로/으로).
// 명세: docs/design/flows.md 2절 "질문 시트", 3절 화면 순서·쓰던 글 저장·분기표, proto-yard.md "공개 전 질문 시트"·"종이 글쓰기",
// web-client-parts.md 2-2·2-3·2-4, flow-01-entry.md 3-1–3-6·"문구"·"조사 로/으로"(시안 ro), mobile-a4.md 12-06 3차·8차·9차 4·5·10차(Q3-13).
import { expect, test } from '@playwright/test';
import { QUESTIONS, installApi } from './fake-api';
import {
	YARD_PATH,
	afterRevealQuestion,
	closeWriter,
	draftKeys,
	first,
	leaveButton,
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

	test('people_tab_before_leaving_an_answer_says_leave_one_to_see_them', async ({ page }) => {
		await installApi(page, { peopleCount: 3 });
		await page.goto(YARD_PATH);
		await openSheet(page);
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		// 12-06 9차 4
		await expect(
			questionSheet(page).getByText('답을 하나 남기면 함께한 사람이 보여요.', {
				exact: true
			})
		).toBeVisible();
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
		await expect(leaveButton(page)).toBeVisible();
		expect(await placeholderCount(page)).toBe(0);
	});

	test('leaving_empty_shows_toast_and_stays_without_login_or_request', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page);
		await leaveButton(page).click();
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

test.describe('line under the paper', () => {
	test('before_login_the_line_says_log_in_when_leaving', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		// 12-06 9차 5
		await expect(page.getByText('남길 때 로그인해요', { exact: true })).toBeVisible();
	});

	test('logged_in_without_nickname_the_line_says_name_when_leaving', async ({ page }) => {
		await installApi(page, { loggedIn: true, nickname: null });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		// 12-06 8차 6
		await expect(page.getByText('남길 때 닉네임을 지어요', { exact: true })).toBeVisible();
	});

	// 조사 로/으로(flow-01-entry.md "조사 로/으로", 시안 ro, 12-06 8차, 10차 Q3-13):
	// 한글 끝 = 받침 없음·ㄹ 받침 → 로, 그 밖 → 으로. 숫자 끝 = 숫자 읽기(0 영·3 삼·6 육 → 으로, 1·7·8 ㄹ, 2·4·5·9 받침 없음 → 로),
	// 끝이 0인 여러 자리 수는 자릿수 읽기 끝 글자(십·백·천·만·억 → 으로, 조 → 로), 앞의 0은 뗀다. 한글·숫자가 아닌 끝 → 로.
	const cases: [string, string, string][] = [
		['hangul_l_final', '털실', '털실로'],
		['hangul_l_final_2', '솔방울', '솔방울로'],
		['hangul_open', '눈오리', '눈오리로'],
		['hangul_closed', '별빛', '별빛으로'],
		['hangul_closed_2', '곰', '곰으로'],
		['digit_3', '털실3', '털실3으로'],
		['digit_7', '털실7', '털실7로'],
		['digit_10', '털실10', '털실10으로'],
		['digit_2', '털실2', '털실2로'],
		['digit_6', '털실6', '털실6으로'],
		['digit_0', '털실0', '털실0으로'],
		['digit_100', '털실100', '털실100으로'],
		['digit_leading_zero_010', '털실010', '털실010으로'],
		['digit_10000_man', '털실10000', '털실10000으로'],
		['digit_10e12_jo', '털실1000000000000', '털실1000000000000로'],
		['latin', 'Gini', 'Gini로'],
		['latin_closed_sound', 'Bob', 'Bob로'],
		['emoji', '별❤️', '별❤️로'],
		['punctuation', '눈!', '눈!로']
	];
	for (const [id, nickname, said] of cases) {
		test(`line_after_naming_picks_ro_or_euro_${id}`, async ({ page }) => {
			await installApi(page, { loggedIn: true, nickname });
			await page.goto(YARD_PATH);
			await openWriter(page, first());
			await expect(page.getByText(`${said} 남겨요`, { exact: true })).toBeVisible();
		});
	}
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
