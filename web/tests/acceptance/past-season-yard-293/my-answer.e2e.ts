// 지난 시즌의 내 답(#293): 본문은 고칠 수 없고, 나만 보기·다시 보이기·지우기는 공개 후 규칙 그대로다.
// 명세: docs/design/flows/09-past-season.md 분기표 "지난 시즌의 답 동작", Q9-293b(12-26 대표), 문구 3-E.
import { expect, test, type Page } from '@playwright/test';
import { BODY, q } from '../flow-03/fake-api';
import {
	LAST_VISIBLE,
	DELETED,
	chooseDelete,
	deleteWindow,
	openDeleteWindow,
	windowConfirm
} from '../madang-delete/fixtures';
import { CLOSED_LINE, browserBack, closeRead, writer } from '../my-answer/helpers';
import { focusIsIn } from '../feedback-737/helpers';
import {
	exactFoldRow,
	leaveAgainLink,
	leaveButton,
	myCardWith,
	openMyCardEditor,
	openReadSheet,
	openYard,
	privateSheet,
	readSheet,
	replaceText,
	saveButton,
	toPrivateLink,
	toast,
	unfold,
	writeLines
} from '../flow-03/helpers';
import { deviceDraftHas, expectReadOnlyWriter, patchBodies } from '../closed-season/helpers';
import {
	DELETE,
	MEMBER_WITH_ONE,
	MEMBER_WITH_PRIVATE,
	PAST_READ_ONLY,
	SHARE_AGAIN,
	installYard,
	mine,
	openMine,
	setSeason,
	shareAgain
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('one of two visible answers', () => {
	test('my_visible_answer_is_read_only_with_the_past_season_line', async ({ page }) => {
		const api = await installYard(page);
		await openMine(page, q(0), BODY.meQ0);
		await expectReadOnlyWriter(page, BODY.meQ0);
		await expect(page.getByText(PAST_READ_ONLY, { exact: true })).toBeVisible();
		await expect(saveButton(page)).toHaveCount(0);
		await expect(leaveButton(page)).toHaveCount(0);
		await expect(shareAgain(page)).toHaveCount(0);
		await expect(toPrivateLink(page)).toBeVisible();
		expect(patchBodies(api)).toEqual([]);
	});

	test('make_private_sends_only_is_private_true', async ({ page }) => {
		const api = await installYard(page);
		await openMine(page, q(0), BODY.meQ0);
		await toPrivateLink(page).click();
		await privateSheet(page).getByRole('button', { name: '나만 보기', exact: true }).click();
		await expect(toast(page, '이제 나만 봐요')).toBeVisible();
		expect(patchBodies(api)).toEqual([{ is_private: true }]);
		expect(mine(api, q(0))).toMatchObject({ body: BODY.meQ0, is_private: true });
	});

	test('delete_removes_the_answer_and_leaves_no_write_line', async ({ page }) => {
		const api = await installYard(page);
		await openMine(page, q(0), BODY.meQ0);
		await openDeleteWindow(page);
		await windowConfirm(page).click();
		await expect(toast(page, DELETED)).toBeVisible();
		expect(api.callsTo(DELETE)).toHaveLength(1);
		expect(mine(api, q(0))).toBeUndefined();
		if (!(await readSheet(page).isVisible())) await openReadSheet(page);
		await expect(exactFoldRow(page, q(0), false)).toBeVisible();
		await unfold(page, q(0));
		await expect(writeLines(page)).toHaveCount(0);
	});

	test('a_text_kept_on_this_device_does_not_replace_the_server_body', async ({ page }) => {
		const api = await installYard(page, { stage: 'revealed' });
		await openYard(page);
		await openReadSheet(page);
		await openMyCardEditor(page, q(0), BODY.meQ0);
		await replaceText(page, '기기에만 있는 글');
		await expect.poll(() => deviceDraftHas(page, '기기에만 있는 글')).toBe(true);
		setSeason(api, { stage: 'past' });
		await openMine(page, q(0), BODY.meQ0);
		await expectReadOnlyWriter(page, BODY.meQ0);
		expect(await deviceDraftHas(page, '기기에만 있는 글')).toBe(true);
	});
});

// 07 "펼침" 표(PM 판단 12-27 #870): 남기지 않고 닫아도 줄은 펼친 채이고 초점은 그 카드다. 지난 시즌도 같다
test.describe('leaving my answer', () => {
	const LEAVE = {
		close_button: (page: Page) => closeRead(page).click(),
		esc: (page: Page) => page.keyboard.press('Escape'),
		browser_back: browserBack
	} as const;
	for (const how of ['close_button', 'esc', 'browser_back'] as const) {
		test(`${how}_returns_to_the_unfolded_row_with_focus_on_my_card`, async ({ page }) => {
			await installYard(page);
			await openMine(page, q(0), BODY.meQ0);
			await expect(closeRead(page)).toBeVisible();
			await LEAVE[how](page);
			await expect(writer(page)).toHaveCount(0);
			await expect(readSheet(page)).toBeVisible();
			await expect(exactFoldRow(page, q(0), true)).toHaveAttribute('aria-expanded', 'true');
			const card = myCardWith(page, BODY.meQ0);
			await expect(card).toBeVisible();
			await expect.poll(() => focusIsIn(card), { message: '초점은 이 내 답 카드' }).toBe(true);
		});
	}
});

test.describe('last visible answer', () => {
	test('make_private_is_refused_with_the_same_sentence', async ({ page }) => {
		const api = await installYard(page, MEMBER_WITH_ONE);
		await openMine(page, q(0), BODY.meQ0);
		await expectReadOnlyWriter(page, BODY.meQ0);
		await toPrivateLink(page).click();
		await expect(toast(page, LAST_VISIBLE)).toBeVisible();
		await expect(privateSheet(page)).toHaveCount(0);
		expect(mine(api, q(0))?.is_private).toBe(false);
	});

	test('delete_is_refused_with_the_same_sentence', async ({ page }) => {
		const api = await installYard(page, MEMBER_WITH_ONE);
		await openMine(page, q(0), BODY.meQ0);
		await chooseDelete(page);
		await expect(toast(page, LAST_VISIBLE)).toBeVisible();
		await expect(deleteWindow(page)).toHaveCount(0);
		expect(api.callsTo(DELETE)).toHaveLength(0);
	});
});

test.describe('private answer', () => {
	test('my_cards_are_named_like_in_an_open_season', async ({ page }) => {
		// 07 "펼침" 표(PM 판단 12-27 #870): 이름은 여는 것을 말하고 지난 시즌도 같다
		await installYard(page, MEMBER_WITH_PRIVATE);
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		await unfold(page, q(1));
		await expect(myCardWith(page, BODY.meQ0)).toHaveAccessibleName('내 답, 읽기');
		await expect(myCardWith(page, BODY.meQ1)).toHaveAccessibleName('나만 보는 답, 읽기');
	});

	test('my_private_answer_is_read_only_and_can_be_shown_again_without_a_body', async ({ page }) => {
		const api = await installYard(page, MEMBER_WITH_PRIVATE);
		await openMine(page, q(1), BODY.meQ1);
		await expectReadOnlyWriter(page, BODY.meQ1);
		await expect(page.getByText(PAST_READ_ONLY, { exact: true })).toBeVisible();
		await expect(saveButton(page)).toHaveCount(0);
		await expect(leaveAgainLink(page), `지난 시즌의 글자는 "${SHARE_AGAIN}"`).toHaveCount(0);
		await shareAgain(page).click();
		await expect.poll(() => patchBodies(api)).toEqual([{ is_private: false }]);
		expect(mine(api, q(1))).toMatchObject({ body: BODY.meQ1, is_private: false });
	});

	test('my_private_answer_can_be_deleted', async ({ page }) => {
		const api = await installYard(page, MEMBER_WITH_PRIVATE);
		await openMine(page, q(1), BODY.meQ1);
		await openDeleteWindow(page);
		await windowConfirm(page).click();
		await expect(toast(page, DELETED)).toBeVisible();
		expect(mine(api, q(1))).toBeUndefined();
	});

	test('closed_and_past_private_answer_cannot_be_shown_again', async ({ page }) => {
		await installYard(page, { ...MEMBER_WITH_PRIVATE, closed: true });
		await openMine(page, q(1), BODY.meQ1);
		await expectReadOnlyWriter(page, BODY.meQ1);
		await expect(shareAgain(page)).toHaveCount(0);
		await expect(leaveAgainLink(page)).toHaveCount(0);
		await expect(page.getByText(PAST_READ_ONLY, { exact: true })).toBeVisible();
		await expect(page.getByText(CLOSED_LINE, { exact: true })).toHaveCount(0);
	});

	test('revealed_season_keeps_save_and_leave_again', async ({ page }) => {
		const api = await installYard(page, { ...MEMBER_WITH_PRIVATE, stage: 'revealed' });
		await openYard(page);
		await openReadSheet(page);
		await openMyCardEditor(page, q(1), BODY.meQ1);
		await expect(leaveAgainLink(page)).toBeVisible();
		await expect(shareAgain(page)).toHaveCount(0);
		await replaceText(page, '조금 고친 아침');
		await saveButton(page).click();
		await expect(toast(page, '나만 보기로 저장했어요')).toBeVisible();
		expect(mine(api, q(1))?.body).toBe('조금 고친 아침');
	});
});
