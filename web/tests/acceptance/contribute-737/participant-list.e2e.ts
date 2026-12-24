// #737 참여자 질문 목록: 들어오는 길, 맨 위 한 줄, 줄의 종류, 30개, 돌아가기.
// 명세: flows 10 "참여자 보기 (12-24 #737 Q-737-11 B)" 표·포커스·시험 1·3·6·7·9–12, flows 5 분기표, flows 2 "목록 맨 아래".
import { expect, test } from '@playwright/test';
import * as owner from '../flow-04/fake-api';
import { openSheet, tree } from '../flow-02/helpers';
import {
	DEADLINE,
	DEADLINE_LINE,
	DESKTOP,
	GUIDE_LINE,
	LOCKED_LINE,
	MINE,
	MINE_LOCKED,
	MY_NAME,
	OTHERS,
	OTHER_NAME,
	OWNER_FUTURE,
	OWNER_PAST,
	OWNER_PRESENT,
	PASSED,
	REVEAL_DAY,
	SUMMARY,
	THIRTY_LINE,
	UNTIL_REVEAL_LINE,
	addRows,
	anyRowButton,
	backToSheet,
	button,
	contributeButton,
	expectNoSideScroll,
	field,
	install,
	list,
	listHeading,
	myRow,
	openList,
	openQuestionSheet,
	questionSheet,
	questionWrites,
	rowText,
	touch
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('who sees the contribute button', () => {
	test('participant_opens_the_question_list_from_the_bottom_of_the_question_sheet', async ({ page }) => {
		const { api } = await install(page);
		await openQuestionSheet(page);
		await expect(contributeButton(page)).toBeVisible();
		// 마지막 질문 줄보다 아래
		const last = await questionSheet(page).getByText(OTHERS, { exact: true }).boundingBox();
		const b = await contributeButton(page).boundingBox();
		expect(b?.y ?? 0).toBeGreaterThan(last?.y ?? Infinity);
		await contributeButton(page).click();
		await expect(listHeading(page)).toBeVisible();
		await expect(listHeading(page)).toBeFocused();
		// 참여자는 GET /seasons/{id}를 부르지 않는다
		expect(api.calls.filter((c) => /^\/seasons\/[^/]+/.test(c.path))).toHaveLength(0);
	});

	const hidden = [
		{ id: 'a_person_without_an_answer', o: { participant: false } },
		{ id: 'a_participant_after_the_deadline', o: { contributeDeadline: PASSED } },
		{ id: 'a_participant_of_a_closed_season', o: { closed: true } }
	];
	for (const { id, o } of hidden) {
		test(`${id}_sees_no_contribute_button_and_no_sentence`, async ({ page }) => {
			const { api } = await install(page, o);
			await openQuestionSheet(page);
			await expect.poll(() => api.callsTo(SUMMARY).length).toBeGreaterThan(0);
			await expect(contributeButton(page)).toHaveCount(0);
			await expect(questionSheet(page).getByText(/추가할 수|추가하기|보태기/)).toHaveCount(0);
		});
	}

	test('season_owner_sees_no_contribute_button', async ({ page }) => {
		const api = await owner.installApi(page, { loggedIn: true, seasons: [{ others: [OTHER_NAME] }] });
		await page.goto(`/i/${api.season.invite_code}`);
		await expect(tree(page)).toBeVisible();
		await openSheet(page);
		await expect(questionSheet(page).getByText('요즘 하루 중 기다려지는 작은 낙은?', { exact: true })).toBeVisible();
		await expect(contributeButton(page)).toHaveCount(0);
	});
});

test.describe('line at the top', () => {
	test('deadline_equal_to_reveal_says_until_reveal_without_a_date', async ({ page }) => {
		await install(page);
		await openList(page);
		await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toBeVisible();
		await expect(list(page).getByText(GUIDE_LINE, { exact: true })).toBeVisible();
		await expect(list(page).getByText(/\d+월 \d+일/)).toHaveCount(0);
		await expect(list(page).getByText(/마감/)).toHaveCount(0);
	});

	test('deadline_five_days_before_reveal_shows_that_date_and_time', async ({ page }) => {
		await install(page, { contributeDeadline: DEADLINE });
		await openList(page);
		await expect(list(page).getByText(DEADLINE_LINE, { exact: true })).toBeVisible();
		await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toHaveCount(0);
	});

	test('deadline_with_minutes_shows_the_minutes', async ({ page }) => {
		await install(page, { contributeDeadline: '2026-12-22T19:28:00+09:00' });
		await openList(page);
		await expect(list(page).getByText('12월 22일 저녁 7시 28분까지 추가할 수 있어요', { exact: true })).toBeVisible();
	});

	test.describe('device outside Seoul', () => {
		test.use({ timezoneId: 'America/Los_Angeles' });
		test('deadline_is_shown_in_seoul_time_on_a_device_in_another_time_zone', async ({ page }) => {
			await install(page, { contributeDeadline: DEADLINE });
			await openList(page);
			await expect(list(page).getByText(DEADLINE_LINE, { exact: true })).toBeVisible();
		});
	});
});

test.describe('rows', () => {
	test('only_visible_before_reveal_questions_are_listed_and_owner_tools_are_absent', async ({ page }) => {
		await install(page);
		await openList(page);
		for (const t of [OWNER_PAST, MINE_LOCKED, OWNER_PRESENT, MINE, OWNER_FUTURE, OTHERS]) {
			await expect(rowText(page, t), t).toBeVisible();
		}
		await expect(rowText(page, REVEAL_DAY)).toHaveCount(0);
		await expect(list(page).getByText('보관한 질문')).toHaveCount(0);
		await expect(list(page).getByRole('button', { name: /편집|완료|옮기기|빼기|보관/ })).toHaveCount(0);
		await expect(addRows(page)).toHaveCount(3);
	});

	test('only_my_unanswered_question_is_a_button', async ({ page }) => {
		await install(page);
		await openList(page);
		await expect(myRow(page, MINE)).toBeVisible();
		for (const t of [OWNER_PAST, OWNER_PRESENT, OWNER_FUTURE, OTHERS, MINE_LOCKED]) {
			await expect(anyRowButton(page, t), t).toHaveCount(0);
		}
	});

	test('another_participants_question_shows_who_added_it', async ({ page }) => {
		await install(page);
		await openList(page);
		await expect(list(page).getByText(new RegExp(OTHER_NAME))).toHaveCount(1);
	});

	test('my_answered_question_shows_the_locked_line_once_and_not_my_nickname', async ({ page }) => {
		await install(page);
		await openList(page);
		await expect(list(page).getByText(LOCKED_LINE, { exact: true })).toHaveCount(1);
		const row = await rowText(page, MINE_LOCKED).boundingBox();
		const line = await list(page).getByText(LOCKED_LINE, { exact: true }).boundingBox();
		const next = await rowText(page, OWNER_PRESENT).boundingBox();
		expect(line?.y ?? 0).toBeGreaterThan(row?.y ?? Infinity);
		expect(line?.y ?? Infinity).toBeLessThan(next?.y ?? 0);
		// 잠긴 줄(다음 질문 전까지) 안에 내 닉네임이 없다
		for (const el of await list(page).getByText(new RegExp(MY_NAME)).all()) {
			const y = (await el.boundingBox())?.y ?? -1;
			expect(y > (row?.y ?? 0) && y < (next?.y ?? 0), '잠긴 줄에 내 닉네임').toBe(false);
		}
	});

	for (const text of [OWNER_PRESENT, OTHERS, MINE_LOCKED]) {
		const id = text === OWNER_PRESENT ? 'owner' : text === OTHERS ? 'other_participant' : 'my_locked';
		test(`tap_swipe_and_long_press_do_nothing_on_the_${id}_question`, async ({ page, browserName }) => {
			test.skip(browserName !== 'chromium', '손가락 밀기는 Chromium CDP로만 낸다');
			const { api } = await install(page);
			await openList(page);
			const row = rowText(page, text);
			await row.tap();
			await touch(page, row, { dx: -0.7 });
			await touch(page, row, { holdMs: 900 });
			// 뒤이어 내 줄을 열어, 앞 몸짓이 처리된 뒤의 화면을 본다. 열린 칸은 내 줄 하나뿐이다
			await expect(button(list(page), '지우기')).toHaveCount(0);
			await expect(field(page)).toHaveCount(0);
			await myRow(page, MINE).tap();
			await expect(field(page)).toHaveCount(1);
			await expect(field(page)).toHaveValue(MINE);
			await expect(page.getByRole('alertdialog')).toHaveCount(0);
			expect(questionWrites(api)).toHaveLength(0);
		});
	}
});

test.describe('thirty questions', () => {
	const extra = (n: number) => Array.from({ length: n }, (_v, i) => `주인이 더 둔 질문 ${i + 1}번은?`);

	test('thirty_questions_have_no_add_row_and_one_sentence_at_the_end', async ({ page }) => {
		// 기본 여섯에 스물넷을 더해 서른. 공개일 질문은 세지 않는다
		await install(page, { extra: extra(24) });
		await openQuestionSheet(page);
		// 질문 시트도 단추 대신 문장이다(flows 2 "목록 맨 아래")
		await expect(contributeButton(page)).toHaveCount(0);
		await expect(questionSheet(page).getByText(THIRTY_LINE, { exact: true })).toHaveCount(1);
	});

	test('adding_the_thirtieth_question_removes_every_add_row_and_shows_the_sentence', async ({ page }) => {
		await install(page, { extra: extra(23) });
		await openList(page);
		await expect(addRows(page)).toHaveCount(3);
		await addRows(page).nth(1).click();
		await field(page).fill('서른째 질문은?');
		await button(list(page), '추가하기').click();
		await expect(rowText(page, '서른째 질문은?')).toBeVisible();
		await expect(addRows(page)).toHaveCount(0);
		await expect(list(page).getByText(THIRTY_LINE, { exact: true })).toHaveCount(1);
		await expect(list(page).getByText(/하나를 빼면/)).toHaveCount(0);
		// ←: "질문 추가하기" 단추가 없어졌으므로 질문 시트에는 문장이 있다
		await backToSheet(page).click();
		await expect(listHeading(page)).toHaveCount(0);
		await expect(contributeButton(page)).toHaveCount(0);
		await expect(questionSheet(page).getByText(THIRTY_LINE, { exact: true })).toHaveCount(1);
	});
});

test.describe('going back', () => {
	const many = Array.from({ length: 14 }, (_v, i) => `스크롤을 만드는 질문 ${i + 1}번은?`);

	for (const way of ['head_back', 'browser_back'] as const) {
		test(`${way}_returns_to_the_question_sheet_at_the_same_scroll_and_focus`, async ({ page }) => {
			await install(page, { extra: many });
			await openQuestionSheet(page);
			await contributeButton(page).scrollIntoViewIfNeeded();
			const before = await contributeButton(page).boundingBox();
			await contributeButton(page).click();
			await expect(listHeading(page)).toBeVisible();
			if (way === 'head_back') await backToSheet(page).click();
			else await page.goBack();
			await expect(listHeading(page)).toHaveCount(0);
			await expect(questionSheet(page).getByRole('tab', { name: '질문', exact: true })).toHaveAttribute(
				'aria-selected',
				'true'
			);
			await expect(contributeButton(page)).toBeFocused();
			await expect
				.poll(async () => Math.abs(((await contributeButton(page).boundingBox())?.y ?? 9999) - (before?.y ?? 0)))
				.toBeLessThanOrEqual(2);
		});
	}
});

for (const [id, use] of [
	['390', { viewport: { width: 390, height: 844 } }],
	['1280', DESKTOP]
] as const) {
	test.describe(`width ${id}`, () => {
		test.use(use);
		test(`question_list_fits_and_works_at_width_${id}`, async ({ page }) => {
			await install(page, { contributeDeadline: DEADLINE });
			await openList(page);
			await expect(list(page).getByText(DEADLINE_LINE, { exact: true })).toBeVisible();
			await expectNoSideScroll(page);
			const width = page.viewportSize()?.width ?? 0;
			for (const loc of [backToSheet(page), myRow(page, MINE), addRows(page).nth(2)]) {
				await loc.scrollIntoViewIfNeeded();
				const b = await loc.boundingBox();
				expect(b?.x ?? -1).toBeGreaterThanOrEqual(0);
				expect((b?.x ?? 0) + (b?.width ?? Infinity)).toBeLessThanOrEqual(width);
				expect(b?.height ?? 0, '누르는 높이').toBeGreaterThanOrEqual(44);
			}
			await myRow(page, MINE).click();
			await expect(field(page)).toHaveValue(MINE);
			await expectNoSideScroll(page);
		});
	});
}
