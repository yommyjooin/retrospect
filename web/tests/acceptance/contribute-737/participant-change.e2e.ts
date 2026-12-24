// #737 참여자 질문 목록에서 보태기·고치기·지우기와 거절.
// 명세: flows 10 "참여자 보기" 표·"보태기 닫힘일 때"·포커스 3·경계·시험 2·4·5·7·8·13, flows 5 경계, seasons 계약 "질문 보태기 (#737)".
import { expect, test, type Page } from '@playwright/test';
import { BLOCKED_WORD, type Reply } from '../flow-02/fake-api';
import {
	ADDED_STATUS,
	CLOSED_LINE,
	DEADLINE,
	DEADLINE_LINE,
	DELETE,
	DELETE_TITLE,
	DESKTOP,
	GUIDE_LINE,
	LAST_BODY,
	LAST_TITLE,
	LOCKED_LINE,
	MINE,
	NOW_ANSWERED_LINE,
	OWNER_FUTURE,
	OWNER_PAST,
	OWNER_PRESENT,
	PASSED,
	PATCH,
	POST,
	UNTIL_REVEAL_LINE,
	addRows,
	alertIn,
	anyRowButton,
	backToSheet,
	button,
	contributeButton,
	expectNoOldWording,
	field,
	install,
	list,
	listHeading,
	myRow,
	openAdd,
	openList,
	pressTwice,
	questionSheet,
	questionWrites,
	rowText,
	sheetNamed,
	touch
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const NEW = '올겨울에 자주 걷는 길은?';
const top = async (page: Page, text: string) => (await rowText(page, text).boundingBox())?.y ?? NaN;

test.describe('adding', () => {
	test('adding_in_today_sends_text_and_zone_once_and_focuses_the_new_row_at_the_end_of_today', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await openAdd(page, 'present');
		// 구역 고르기가 없다(그 구역이다)
		await expect(list(page).getByRole('radio')).toHaveCount(0);
		await field(page).fill(NEW);
		await button(list(page), '추가하기').click();
		await expect(myRow(page, NEW)).toBeFocused();
		await expect(field(page)).toHaveCount(0);
		await expect(page.getByRole('status').filter({ hasText: ADDED_STATUS })).toHaveCount(1);
		expect(api.callsTo(POST).map((c) => c.body)).toEqual([{ text: NEW, zone: 'present' }]);
		expect(await top(page, NEW)).toBeGreaterThan(await top(page, MINE));
		expect(await top(page, NEW)).toBeLessThan(await top(page, OWNER_FUTURE));
		// ←로 돌아가면 질문 시트 목록에도 있고 포커스는 "질문 추가하기"
		await backToSheet(page).click();
		await expect(listHeading(page)).toHaveCount(0);
		await expect(questionSheet(page).getByText(NEW, { exact: true })).toBeVisible();
		await expect(contributeButton(page)).toBeFocused();
	});

	for (const zone of ['past', 'future'] as const) {
		test(`the_add_row_of_${zone}_sends_that_zone`, async ({ page }) => {
			const { api } = await install(page);
			await openList(page);
			await openAdd(page, zone);
			await field(page).fill(NEW);
			await button(list(page), '추가하기').click();
			await expect(myRow(page, NEW)).toBeVisible();
			expect(api.callsTo(POST).map((c) => c.body)).toEqual([{ text: NEW, zone }]);
		});
	}

	test('blank_text_sends_nothing_and_shows_one_line', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await openAdd(page, 'present');
		await field(page).fill('   ');
		await button(list(page), '추가하기').click();
		await expect(alertIn(list(page))).toHaveCount(1);
		await expect(field(page)).toBeVisible();
		expect(questionWrites(api)).toHaveLength(0);
	});

	test('cancel_on_an_empty_field_closes_it_without_a_request', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await openAdd(page, 'present');
		await button(list(page), '취소').click();
		await expect(field(page)).toHaveCount(0);
		await expect(addRows(page)).toHaveCount(3);
		expect(questionWrites(api)).toHaveLength(0);
	});

	test('a_changed_deadline_updates_the_top_line_after_a_successful_add', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toBeVisible();
		api.contributeDeadline = DEADLINE; // 시즌 주인이 다른 기기에서 정했다
		await openAdd(page, 'present');
		await field(page).fill(NEW);
		await button(list(page), '추가하기').click();
		await expect(myRow(page, NEW)).toBeVisible();
		await expect(list(page).getByText(DEADLINE_LINE, { exact: true })).toBeVisible();
		await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toHaveCount(0);
	});
});

test('participant_screens_never_use_the_old_wording_while_adding_and_after_a_refusal', async ({ page }) => {
	const { api } = await install(page);
	await openList(page);
	await expectNoOldWording(page, '질문 목록');
	await openAdd(page, 'present');
	await field(page).fill(NEW);
	await button(list(page), '추가하기').click();
	await expect(page.getByRole('status').filter({ hasText: ADDED_STATUS })).toHaveCount(1);
	await expectNoOldWording(page, '추가한 뒤');
	await backToSheet(page).click();
	await expect(contributeButton(page)).toBeVisible();
	await expectNoOldWording(page, '질문 시트');
	await contributeButton(page).click();
	await expect(listHeading(page)).toBeVisible();
	await openAdd(page, 'present');
	await field(page).fill('거절되는 질문은?');
	api.contributeDeadline = PASSED;
	await button(list(page), '추가하기').click();
	await expect(alertIn(list(page))).toHaveText(CLOSED_LINE);
	await expectNoOldWording(page, '거절 뒤');
});

test('a_reveal_postponed_meanwhile_still_says_until_reveal_after_the_next_request', async ({ page }) => {
	const { api } = await install(page);
	await openList(page);
	// 시즌 주인이 공개일을 미뤘다. 마감은 정하지 않았으므로 다시 받은 두 값은 여전히 같은 시각이다
	Object.defineProperty(api, 'revealAt', { value: '2026-12-27T19:00:00+09:00' });
	await openAdd(page, 'present');
	await field(page).fill(NEW);
	await button(list(page), '추가하기').click();
	await expect(myRow(page, NEW)).toBeVisible();
	await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toBeVisible();
	await expect(list(page).getByText(/\d+월 \d+일/)).toHaveCount(0);
});

test('tab_in_the_open_row_goes_save_then_fold_then_delete', async ({ page, browserName }) => {
	await install(page);
	await openList(page);
	await myRow(page, MINE).click();
	await expect(field(page)).toBeFocused();
	// Safari는 기본 설정에서 Tab이 단추를 건너뛴다. Option+Tab이 모든 단추를 지난다
	const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
	const focused = () => page.evaluate(() => document.activeElement?.textContent.trim() ?? '');
	// 글 칸 다음은 구역 고르기(묶음 하나 또는 셋), 그다음이 [저장]
	for (let i = 0; i < 4 && (await focused()) !== '저장'; i += 1) await page.keyboard.press(tab);
	await expect(button(list(page), '저장')).toBeFocused();
	await page.keyboard.press(tab);
	await expect(button(list(page), '접기')).toBeFocused();
	await page.keyboard.press(tab);
	await expect(button(list(page), '지우기')).toBeFocused();
});

test('pressing_outside_a_swiped_row_puts_it_back_and_does_not_press_what_is_below', async ({ page, browserName }) => {
	test.skip(browserName !== 'chromium', '손가락 밀기는 Chromium CDP로만 낸다');
	const { api } = await install(page);
	await openList(page);
	const row = myRow(page, MINE);
	const left = async () => (await row.boundingBox())?.x ?? NaN;
	const start = await left();
	await touch(page, row, { dx: -0.25 });
	await expect.poll(left).toBeLessThan(start - 40);
	const below = await addRows(page).nth(0).boundingBox();
	if (!below) throw new Error('추가하기 줄의 상자가 없다');
	await page.touchscreen.tap(below.x + below.width / 2, below.y + below.height / 2);
	await expect.poll(async () => Math.abs((await left()) - start)).toBeLessThan(1);
	await expect(field(page)).toHaveCount(0);
	expect(questionWrites(api)).toHaveLength(0);
});

test('adding_saving_and_deleting_twice_in_a_row_without_leaving_the_list_all_work', async ({ page }) => {
	const { api } = await install(page);
	await openList(page);
	const texts = ['첫 번째로 쓴 질문은?', '두 번째로 쓴 질문은?'] as const;
	for (const text of texts) {
		await openAdd(page, 'present');
		await expect(field(page)).toHaveValue('');
		await field(page).fill(text);
		await button(list(page), '추가하기').click();
		await expect(myRow(page, text)).toBeVisible();
		await expect(field(page)).toHaveCount(0);
	}
	for (const text of texts) {
		await myRow(page, text).click();
		await field(page).fill(`고친 ${text}`);
		await button(list(page), '저장').click();
		await expect(myRow(page, `고친 ${text}`)).toBeVisible();
		await expect(field(page)).toHaveCount(0);
	}
	for (const text of texts) {
		await myRow(page, `고친 ${text}`).click();
		await button(list(page), '지우기').click();
		const sheet = sheetNamed(page, DELETE_TITLE);
		await button(sheet, '지우기').click();
		await expect(sheet).toHaveCount(0);
		await expect(rowText(page, `고친 ${text}`)).toHaveCount(0);
		await expect(field(page)).toHaveCount(0);
	}
	expect([POST, PATCH, DELETE].map((k) => api.callsTo(k).length)).toEqual([2, 2, 2]);
});

test.describe('refusals keep what was typed', () => {
	const closings = [
		{ id: 'contribute_closed', close: (a: { contributeDeadline: string | null }) => (a.contributeDeadline = PASSED) },
		{ id: 'season_closed', close: (a: { closed: boolean }) => (a.closed = true) }
	];
	for (const { id, close } of closings) {
		test(`${id}_shows_one_line_keeps_the_text_and_turns_the_list_read_only`, async ({ page }) => {
			const { api } = await install(page, { contributeDeadline: DEADLINE });
			await openList(page);
			await openAdd(page, 'present');
			await field(page).fill(NEW);
			close(api);
			await button(list(page), '추가하기').click();
			await expect(alertIn(list(page))).toHaveText(CLOSED_LINE);
			await expect(field(page)).toHaveValue(NEW);
			await expect(addRows(page)).toHaveCount(0);
			await expect(list(page).getByText(/까지 추가할 수 있어요/)).toHaveCount(0);
			await expect(list(page).getByText(GUIDE_LINE, { exact: true })).toHaveCount(0);
			// 내 줄도 단추가 아니다. 잠김 한 줄도 없다
			await expect(rowText(page, MINE)).toBeVisible();
			await expect(anyRowButton(page, MINE)).toHaveCount(0);
			await expect(list(page).getByText(LOCKED_LINE, { exact: true })).toHaveCount(0);
			expect(api.callsTo(POST)).toHaveLength(1);
			await backToSheetAfterTyping(page);
			await expect(contributeButton(page)).toHaveCount(0);
		});
	}

	/** 쓴 칸을 [취소]로 닫는다. 버릴지 묻는 시트가 뜨면 버리는 쪽을 고른 뒤 ← */
	async function backToSheetAfterTyping(page: Page): Promise<void> {
		await button(list(page), '취소').click();
		const discard = page.getByRole('button', { name: /^(버리기|나가기)$/ });
		await expect(async () => {
			if (await discard.isVisible()) await discard.click();
			await expect(field(page)).toHaveCount(0, { timeout: 500 });
		}).toPass({ timeout: 5_000 });
		await backToSheet(page).click();
		await expect(listHeading(page)).toHaveCount(0);
	}

	test('a_deadline_moved_later_meanwhile_keeps_the_list_open_and_the_same_text_can_be_sent_again', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await openAdd(page, 'present');
		await field(page).fill(NEW);
		api.on(POST, (_c, a) => {
			if (a.callsTo(POST).length > 1) return undefined;
			a.contributeDeadline = DEADLINE; // 거절 바로 뒤 주인이 마감을 미뤘다
			return { status: 409, body: { error: 'contribute_closed' } };
		});
		await button(list(page), '추가하기').click();
		await expect(alertIn(list(page))).toHaveText(CLOSED_LINE);
		await expect(list(page).getByText(DEADLINE_LINE, { exact: true })).toBeVisible();
		await expect(field(page)).toHaveValue(NEW);
		await button(list(page), '추가하기').click();
		await expect(myRow(page, NEW)).toBeVisible();
		expect(api.callsTo(POST)).toHaveLength(2);
	});

	const cases: { id: string; text: string; reply?: Reply }[] = [
		{ id: 'duplicate_question', text: ` ${OWNER_PRESENT.replace('?', ' ?')}` },
		{ id: 'question_text_blocked', text: `${BLOCKED_WORD} 어때?` },
		{ id: 'server_503', text: NEW, reply: { status: 503, body: { error: 'unavailable' } } },
		{ id: 'connection_lost', text: NEW, reply: { status: 0, abort: true } }
	];
	for (const { id, text, reply } of cases) {
		test(`${id}_shows_one_line_and_keeps_the_text_and_the_open_list`, async ({ page }) => {
			const { api } = await install(page);
			if (reply) api.on(POST, () => reply);
			await openList(page);
			await openAdd(page, 'present');
			await field(page).fill(text);
			await button(list(page), '추가하기').click();
			await expect(alertIn(list(page))).toHaveCount(1);
			await expect(field(page)).toHaveValue(text);
			await expect(list(page).getByText(UNTIL_REVEAL_LINE, { exact: true })).toBeVisible();
			// 어느 낱말이 걸렸는지 말하지 않는다(flows 5)
			await expect(alertIn(list(page))).not.toContainText(BLOCKED_WORD);
		});
	}

	test('too_many_questions_meanwhile_keeps_the_text', async ({ page }) => {
		const { api } = await install(page);
		api.on(POST, () => ({ status: 409, body: { error: 'too_many_questions' } }));
		await openList(page);
		await openAdd(page, 'present');
		await field(page).fill(NEW);
		await button(list(page), '추가하기').click();
		await expect(alertIn(list(page))).toHaveCount(1);
		await expect(field(page)).toHaveValue(NEW);
	});
});

test.describe('changing my question', () => {
	test('saving_a_new_text_sends_only_text_once_and_has_no_owner_buttons', async ({ page }) => {
		const { api, find } = await install(page);
		const id = find(MINE).id;
		await openList(page);
		await myRow(page, MINE).click();
		await expect(field(page)).toBeFocused();
		await expect(list(page).getByRole('button', { name: /보관|옮기기/ })).toHaveCount(0);
		await field(page).fill('요즘 자주 듣는 말은?');
		await button(list(page), '저장').click();
		await expect(myRow(page, '요즘 자주 듣는 말은?')).toBeFocused();
		await expect(rowText(page, MINE)).toHaveCount(0);
		expect(api.callsTo(PATCH).map((c) => c.body)).toEqual([{ text: '요즘 자주 듣는 말은?' }]);
		expect(api.callsTo(PATCH)[0]?.path.endsWith(`/questions/${id}`)).toBe(true);
	});

	test('changing_only_the_zone_sends_only_zone_and_moves_to_the_end_of_that_zone', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await list(page).getByRole('radio', { name: '지난날', exact: true }).check({ force: true });
		await button(list(page), '저장').click();
		await expect(field(page)).toHaveCount(0);
		await expect(myRow(page, MINE)).toBeVisible();
		expect(api.callsTo(PATCH).map((c) => c.body)).toEqual([{ zone: 'past' }]);
		expect(await top(page, MINE)).toBeGreaterThan(await top(page, OWNER_PAST));
		expect(await top(page, MINE)).toBeLessThan(await top(page, OWNER_PRESENT));
	});

	test('fold_without_a_change_closes_the_row_without_a_request', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await button(list(page), '접기').click();
		await expect(field(page)).toHaveCount(0);
		await expect(myRow(page, MINE)).toBeFocused();
		expect(questionWrites(api)).toHaveLength(0);
	});

	test('an_answer_that_arrived_meanwhile_keeps_the_text_and_says_why', async ({ page }) => {
		const { api, find } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await field(page).fill('늦게 고친 글은?');
		const meta = api.contributed.get(find(MINE).id);
		if (meta) meta.answered = true;
		await button(list(page), '저장').click();
		await expect(list(page).getByText(NOW_ANSWERED_LINE, { exact: true })).toBeVisible();
		await expect(field(page)).toHaveValue('늦게 고친 글은?');
		expect(api.callsTo(PATCH)).toHaveLength(1);
		expect(find(MINE).text).toBe(MINE);
	});

	test('a_question_the_owner_removed_meanwhile_leaves_the_list_after_404', async ({ page }) => {
		const { api, find } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await field(page).fill('사라진 질문의 새 글은?');
		api.questions.splice(api.questions.indexOf(find(MINE)), 1);
		await button(list(page), '저장').click();
		await expect.poll(() => api.callsTo(PATCH).length).toBe(1);
		await expect(myRow(page, MINE)).toHaveCount(0);
		await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
		await expect(listHeading(page)).toBeVisible();
	});

	test('a_failed_save_keeps_the_row_open_with_the_text', async ({ page }) => {
		const { api } = await install(page);
		api.on(PATCH, () => ({ status: 503, body: { error: 'unavailable' } }));
		await openList(page);
		await myRow(page, MINE).click();
		await field(page).fill('저장되지 않은 글은?');
		await button(list(page), '저장').click();
		await expect(alertIn(list(page))).toHaveCount(1);
		await expect(field(page)).toHaveValue('저장되지 않은 글은?');
	});
});

test.describe('deleting my question', () => {
	test('swiping_past_half_asks_first_and_delete_sends_one_request', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '손가락 밀기는 Chromium CDP로만 낸다');
		const { api, find } = await install(page);
		const id = find(MINE).id;
		await openList(page);
		await touch(page, myRow(page, MINE), { dx: -0.7 });
		const sheet = sheetNamed(page, DELETE_TITLE);
		await expect(sheet).toBeVisible();
		expect(api.callsTo(DELETE)).toHaveLength(0);
		await button(sheet, '지우기').click();
		await expect(rowText(page, MINE)).toHaveCount(0);
		await expect(sheet).toHaveCount(0);
		expect(api.callsTo(DELETE)).toHaveLength(1);
		expect(api.callsTo(DELETE)[0]?.path.endsWith(`/questions/${id}`)).toBe(true);
	});

	test('delete_in_the_open_row_asks_first_and_keeping_sends_nothing', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await button(list(page), '지우기').click();
		const sheet = sheetNamed(page, DELETE_TITLE);
		await expect(sheet).toBeVisible();
		await button(sheet, '그대로 두기').click();
		await expect(sheet).toHaveCount(0);
		await expect(rowText(page, MINE).or(field(page)).first()).toBeVisible();
		expect(questionWrites(api)).toHaveLength(0);
	});

	test('last_question_refusal_opens_the_notice_without_a_way_to_delete_the_season', async ({ page }) => {
		const { api } = await install(page);
		api.on(DELETE, () => ({ status: 409, body: { error: 'last_question' } }));
		await openList(page);
		await myRow(page, MINE).click();
		await button(list(page), '지우기').click();
		await button(sheetNamed(page, DELETE_TITLE), '지우기').click();
		const notice = sheetNamed(page, LAST_TITLE);
		await expect(notice).toBeVisible();
		await expect(notice.getByText(LAST_BODY, { exact: true })).toBeVisible();
		await expect(notice.getByRole('button', { name: /시즌 지우기/ })).toHaveCount(0);
		await button(notice, '닫기').last().click();
		await expect(notice).toHaveCount(0);
		expect(api.callsTo(DELETE)).toHaveLength(1);
	});

	test('an_answer_that_arrived_meanwhile_refuses_the_delete_and_the_question_stays', async ({ page }) => {
		const { api, find } = await install(page);
		await openList(page);
		await myRow(page, MINE).click();
		await button(list(page), '지우기').click();
		const meta = api.contributed.get(find(MINE).id);
		if (meta) meta.answered = true;
		await button(sheetNamed(page, DELETE_TITLE), '지우기').click();
		await expect(list(page).getByText(NOW_ANSWERED_LINE, { exact: true })).toBeVisible();
		expect(api.callsTo(DELETE)).toHaveLength(1);
		expect(find(MINE).text).toBe(MINE);
	});
});

for (const how of ['tap', 'mouse'] as const) {
	test.describe(`pressing twice with ${how}`, () => {
		if (how === 'mouse') test.use(DESKTOP);
		const slow = (api: Awaited<ReturnType<typeof install>>['api'], key: string) =>
			api.on(key, (c, a) => ({ ...a.defaultReply(c), delayMs: 400 }));

		test(`add_twice_by_${how}_sends_one_request`, async ({ page }) => {
			const { api } = await install(page);
			slow(api, POST);
			await openList(page);
			await openAdd(page, 'present');
			await field(page).fill(NEW);
			await pressTwice(page, button(list(page), '추가하기'), how);
			await expect(myRow(page, NEW)).toBeVisible();
			expect(api.callsTo(POST)).toHaveLength(1);
			await expect(rowText(page, NEW)).toHaveCount(1);
		});

		test(`save_twice_by_${how}_sends_one_request`, async ({ page }) => {
			const { api } = await install(page);
			slow(api, PATCH);
			await openList(page);
			await myRow(page, MINE).click();
			await field(page).fill('두 번 누른 글은?');
			await pressTwice(page, button(list(page), '저장'), how);
			await expect(myRow(page, '두 번 누른 글은?')).toBeVisible();
			expect(api.callsTo(PATCH)).toHaveLength(1);
		});

		test(`delete_twice_by_${how}_sends_one_request`, async ({ page }) => {
			const { api } = await install(page);
			slow(api, DELETE);
			await openList(page);
			await myRow(page, MINE).click();
			await button(list(page), '지우기').click();
			await pressTwice(page, button(sheetNamed(page, DELETE_TITLE), '지우기'), how);
			await expect(rowText(page, MINE)).toHaveCount(0);
			expect(api.callsTo(DELETE)).toHaveLength(1);
		});
	});
}

test.describe('computer', () => {
	test.use(DESKTOP);
	test('dragging_my_row_with_a_mouse_reveals_nothing_and_the_open_row_deletes', async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		const b = await myRow(page, MINE).boundingBox();
		if (!b) throw new Error('내 줄의 상자가 없다');
		await page.mouse.move(b.x + b.width * 0.9, b.y + b.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width * 0.1, b.y + b.height / 2, { steps: 12 });
		await page.mouse.up();
		await expect(sheetNamed(page, DELETE_TITLE)).toHaveCount(0);
		expect(questionWrites(api)).toHaveLength(0);
		// 끌기가 누름으로 끝나 줄이 열렸을 수도 있다. 어느 쪽이든 열린 줄의 "지우기"로 지운다
		if ((await field(page).count()) === 0) await myRow(page, MINE).click();
		await button(list(page), '지우기').click();
		await button(sheetNamed(page, DELETE_TITLE), '지우기').click();
		await expect(rowText(page, MINE)).toHaveCount(0);
		expect(api.callsTo(DELETE)).toHaveLength(1);
	});
});
