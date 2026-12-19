// 남의 아지트 시즌 안 화면: 답마다 쓰기 줄로 한마디 쓰기, 내가 쓴 한마디 지우기(#511).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 자리 표("쓰기 줄": 답마다 한 줄 입력 + 보내기, 규칙은 마당 쓰기와 같다
// (1–200자, 개수 상한 없음, 계정마다 60초에 10개), 보내면 그 답 아래 맨 위에 붙는다. 서버 요청은 #495 POST 그대로),
// design/current/azit-room-1216.md "4. 남의 아지트 시즌 안 (X-4)"(답마다 아래에 쓰기 줄: 입력 칸 + [쓰기]),
// docs/design/flows/07-after-reveal.md "한마디" 표("쓰는 곳": 자리표시 "{닉네임}님에게 한마디", 토스트 "한마디를 썼어요", "길이", "내가 쓴 한마디": 지우기 → 확인 시트),
// "화면 상태"(비었거나 공백만, 200자, 보내는 중, 쓰기 성공), 경계 표("두 기기 × 같은 한마디를 둘 다 지움", 지우기 실패),
// 계약 contracts/comments.md(POST {"body"} → 201 CommentItem, DELETE 204·두 번째 404).
import { expect, test } from '@playwright/test';
import { COMMENT_MAX } from '../hanmadi/comment-rules';
import { DELETE_COMMENT, POST_COMMENT } from '../hanmadi/fake-comments';
import { WROTE_TOAST, confirmDelete, deleteIn, deleteSheet, meMark } from '../hanmadi/helpers';
import { C, manyMineOnGaram, othersOnGaram, withMineOnGaram } from '../hanmadi/scenarios';
import { docTop } from '../azit-visit/helpers';
import {
	BODY,
	ME,
	O,
	Q1_NEW,
	Q1_OLD,
	answerArticle,
	inputIn,
	itemIn,
	itemTextsIn,
	itemsIn,
	listIn,
	onGaramQ1,
	openAzitSeason,
	q,
	sendIn,
	toast
} from './helpers';

// #568 acceptance-change(12-19 대표 U1): 시즌 안 화면 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다(목록 카드 + 한 장 화면).
// 이 파일은 앞 판(답 article 안의 한마디)을 본다. 새 규칙은 ../season-view/(목록 카드·한 장·부르는 때·실패 줄)와 이 폴더 request-results·parity-results(한 장 화면)가 본다.
test.skip(true, '#568: 시즌 안 목록에서 한마디가 한 장 화면으로 옮겼다(../season-view)');

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const NEW_TEXT = '어묵탕 이야기 읽고 배가 고파졌어요';

test.describe('a write line under every owner answer', () => {
	test('each_owner_answer_has_its_own_input_with_the_owner_placeholder_and_a_send_button', async ({ page }) => {
		await openAzitSeason(page, othersOnGaram());
		for (const i of [0, 1]) {
			const a = answerArticle(page, q(i));
			await expect(inputIn(a)).toHaveCount(1);
			await expect(inputIn(a)).toBeVisible();
			await expect(sendIn(a)).toHaveCount(1);
		}
		// 답이 둘이니 입력 줄도 둘(화면 맨 아래 하나가 아니다)
		await expect(page.getByPlaceholder(`${O}님에게 한마디`, { exact: true })).toHaveCount(2);
	});

	test('comment_input_is_a_48px_one_line_text_input_with_send_enter_key_and_no_autocomplete', async ({ page }) => {
		await openAzitSeason(page, othersOnGaram());
		const input = inputIn(answerArticle(page, q(0)));
		expect(await input.evaluate((el) => el.tagName)).toBe('INPUT');
		await expect(input).toHaveAttribute('type', 'text');
		await expect(input).toHaveAttribute('enterkeyhint', 'send');
		await expect(input).toHaveAttribute('autocomplete', 'off');
		const box = await input.boundingBox();
		expect(box).not.toBeNull();
		expect(Math.abs((box?.height ?? 0) - 48)).toBeLessThan(0.5);
	});

	test('the_write_line_sits_below_the_answer_body', async ({ page }) => {
		// X-4 "답마다 아래에 쓰기 줄"
		await openAzitSeason(page, othersOnGaram());
		for (const [i, body] of [
			[0, BODY.garamQ0],
			[1, BODY.garamQ1]
		] as const) {
			const a = answerArticle(page, q(i));
			const bodyTop = await docTop(a.getByText(body));
			expect(await docTop(inputIn(a))).toBeGreaterThan(bodyTop);
		}
	});
});

test.describe('writing a comment', () => {
	test('writing_puts_my_comment_at_the_top_of_that_answer_clears_the_input_and_shows_the_toast', async ({
		page
	}) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(2);
		await inputIn(a0).fill(NEW_TEXT);
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a0)).toHaveCount(3);
		const top = itemsIn(a0).first();
		await expect(top).toContainText(NEW_TEXT);
		await expect(top).toContainText(meMark(ME));
		await expect(itemsIn(a0).last()).toContainText(C.skyOnGaram);
		await expect(inputIn(a0)).toHaveValue('');
		const posts = comments.callsTo(POST_COMMENT);
		expect(posts).toHaveLength(1);
		expect(posts[0]?.path).toBe(`/answers/${comments.answerIdOf(O, 0)}/comments`);
		expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(NEW_TEXT);
	});

	test('writing_on_one_answer_sends_to_that_answer_and_leaves_the_other_answer_unchanged', async ({ page }) => {
		const { comments } = await openAzitSeason(page, [...othersOnGaram(), ...onGaramQ1()]);
		const a0 = answerArticle(page, q(0));
		const a1 = answerArticle(page, q(1));
		await expect(itemsIn(a0)).toHaveCount(2);
		await expect(itemsIn(a1)).toHaveCount(2);
		const before0 = await itemTextsIn(a0);
		await inputIn(a1).fill(NEW_TEXT);
		await sendIn(a1).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a1)).toHaveCount(3);
		await expect(itemsIn(a1).first()).toContainText(NEW_TEXT);
		await expect(itemsIn(a1).nth(1)).toContainText(Q1_NEW);
		await expect(itemsIn(a1).nth(2)).toContainText(Q1_OLD);
		// 다른 답의 목록·입력 줄은 그대로
		expect(await itemTextsIn(a0)).toEqual(before0);
		await expect(a0).not.toContainText(NEW_TEXT);
		const posts = comments.callsTo(POST_COMMENT);
		expect(posts).toHaveLength(1);
		expect(posts[0]?.path).toBe(`/answers/${comments.answerIdOf(O, 1)}/comments`);
	});

	test('a_draft_in_one_answer_input_does_not_appear_in_the_other_answer_input', async ({ page }) => {
		await openAzitSeason(page, othersOnGaram());
		await inputIn(answerArticle(page, q(0))).fill(NEW_TEXT);
		await expect(inputIn(answerArticle(page, q(1)))).toHaveValue('');
	});

	test('first_comment_on_an_answer_without_comments_shows_up_in_its_list', async ({ page }) => {
		await openAzitSeason(page, []);
		const a1 = answerArticle(page, q(1));
		await inputIn(a1).fill(NEW_TEXT);
		await sendIn(a1).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(listIn(a1)).toBeVisible();
		await expect(itemsIn(a1)).toHaveCount(1);
		await expect(itemIn(a1, NEW_TEXT)).toContainText(meMark(ME));
	});

	test('enter_key_in_the_comment_input_sends_the_comment', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(NEW_TEXT);
		await inputIn(a0).press('Enter');
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemIn(a0, NEW_TEXT)).toBeVisible();
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
	});

	test('i_can_write_a_22nd_comment_on_one_answer', async ({ page }) => {
		// 개수 상한 없음(12-17 Q7-481b A): 가람 답에 하루 전 21개를 썼어도(요청 수 창 밖) 22번째가 써진다
		const { comments } = await openAzitSeason(page, manyMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(21);
		await inputIn(a0).fill(NEW_TEXT);
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a0)).toHaveCount(22);
		await expect(itemsIn(a0).first()).toContainText(NEW_TEXT);
		expect(comments.commentsOn(comments.answerIdOf(O, 0)).filter((c) => c.by === ME)).toHaveLength(22);
	});
});

test.describe('send button guards', () => {
	test('send_is_disabled_while_the_input_is_empty', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await expect(inputIn(a0)).toHaveValue('');
		await expect(sendIn(a0)).toBeDisabled();
		await sendIn(a0).click({ force: true });
		await inputIn(a0).press('Enter');
		await page.waitForTimeout(500);
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
	});

	for (const [id, blank] of [
		['spaces', '     '],
		['tab_and_spaces', ' \t  '],
		['ideographic_space', '　　']
	] as const) {
		test(`send_is_disabled_when_the_input_has_only_whitespace_${id}`, async ({ page }) => {
			const { comments } = await openAzitSeason(page, othersOnGaram());
			const a0 = answerArticle(page, q(0));
			await inputIn(a0).fill(blank);
			await expect(sendIn(a0)).toBeDisabled();
			await sendIn(a0).click({ force: true });
			await inputIn(a0).press('Enter');
			await page.waitForTimeout(500);
			expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
		});
	}

	test('typing_more_than_200_characters_stops_at_200_and_sends_exactly_200', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).click();
		await page.keyboard.type('눈'.repeat(COMMENT_MAX + 5));
		await expect(inputIn(a0)).toHaveValue('눈'.repeat(COMMENT_MAX));
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		const posts = comments.callsTo(POST_COMMENT);
		expect(posts).toHaveLength(1);
		expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe('눈'.repeat(COMMENT_MAX));
	});

	test('pasting_201_characters_keeps_at_most_200', async ({ page }) => {
		await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).click();
		await page.keyboard.insertText('별'.repeat(COMMENT_MAX + 1));
		expect([...(await inputIn(a0).inputValue())].length).toBeLessThanOrEqual(COMMENT_MAX);
	});

	test('exactly_200_characters_can_be_sent', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill('달'.repeat(COMMENT_MAX));
		await expect(sendIn(a0)).toBeEnabled();
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		expect((comments.callsTo(POST_COMMENT)[0]?.body as { body?: unknown } | null)?.body).toBe('달'.repeat(COMMENT_MAX));
	});

	test('send_cannot_be_pressed_again_while_sending', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		comments.on(POST_COMMENT, (call, fake) => ({ ...fake.defaultReply(call), delayMs: 1_500 }));
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(NEW_TEXT);
		await sendIn(a0).click();
		await expect(sendIn(a0)).toBeDisabled();
		await sendIn(a0).click({ force: true });
		await page.keyboard.press('Enter');
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await page.waitForTimeout(300);
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
		await expect(itemsIn(a0).filter({ hasText: NEW_TEXT })).toHaveCount(1);
	});
});

test.describe('deleting my comment', () => {
	test('delete_opens_a_confirm_sheet_and_confirming_removes_only_my_comment', async ({ page }) => {
		const { comments } = await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await deleteIn(itemIn(a0, C.meOnGaram)).click();
		await expect(deleteSheet(page)).toBeVisible();
		// 확인 전에는 지우지 않는다
		expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(0);
		await confirmDelete(page).click();
		await expect(deleteSheet(page)).toBeHidden();
		await expect(itemIn(a0, C.meOnGaram)).toHaveCount(0);
		await expect(itemsIn(a0)).toHaveCount(2);
		const dels = comments.callsTo(DELETE_COMMENT);
		expect(dels).toHaveLength(1);
		const id = dels[0]?.path.split('/').at(-1);
		expect(comments.comments.some((c) => c.id === id)).toBe(false);
	});

	test('closing_the_delete_sheet_with_escape_keeps_my_comment', async ({ page }) => {
		const { comments } = await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await deleteIn(itemIn(a0, C.meOnGaram)).click();
		await expect(deleteSheet(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(deleteSheet(page)).toBeHidden();
		await expect(itemIn(a0, C.meOnGaram)).toBeVisible();
		expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(0);
	});

	test('a_comment_already_deleted_on_another_device_is_removed_without_an_error', async ({ page }) => {
		// flows 7 경계 "두 기기 × 같은 한마디를 둘 다 지움": 늦은 쪽은 404. 화면은 지운 것으로 처리하고 목록에서 뺀다. 오류를 보이지 않는다
		const { comments } = await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await expect(itemIn(a0, C.meOnGaram)).toBeVisible();
		const i = comments.comments.findIndex((c) => c.body === C.meOnGaram);
		comments.comments.splice(i, 1);
		await deleteIn(itemIn(a0, C.meOnGaram)).click();
		await confirmDelete(page).click();
		await expect(deleteSheet(page)).toBeHidden();
		await expect(itemIn(a0, C.meOnGaram)).toHaveCount(0);
		await expect(itemsIn(a0)).toHaveCount(2);
		expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(1);
		await page.waitForTimeout(500);
		const alerts = (await page.getByRole('alert').allInnerTexts()).map((t) => t.trim()).filter((t) => t !== '');
		expect(alerts).toEqual([]);
	});

	test('delete_server_failure_keeps_the_sheet_open_with_a_sentence_and_the_comment_stays', async ({ page }) => {
		const { comments } = await openAzitSeason(page, withMineOnGaram());
		comments.on(DELETE_COMMENT, () => ({ status: 500, body: { error: 'unavailable' } }));
		const a0 = answerArticle(page, q(0));
		await deleteIn(itemIn(a0, C.meOnGaram)).click();
		const sheet = deleteSheet(page);
		await expect(sheet).toBeVisible();
		const before = (await sheet.innerText()).trim();
		await confirmDelete(page).click();
		await expect.poll(async () => (await sheet.innerText()).trim().length).toBeGreaterThan(before.length);
		await expect(sheet).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(itemIn(a0, C.meOnGaram)).toBeVisible();
	});

	test('after_deleting_i_can_write_again_on_the_same_answer', async ({ page }) => {
		await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await deleteIn(itemIn(a0, C.meOnGaram)).click();
		await confirmDelete(page).click();
		await expect(itemIn(a0, C.meOnGaram)).toHaveCount(0);
		await inputIn(a0).fill('지우고 다시 쓴 한마디');
		await sendIn(a0).click();
		await expect(itemsIn(a0).first()).toContainText('지우고 다시 쓴 한마디');
	});
});
