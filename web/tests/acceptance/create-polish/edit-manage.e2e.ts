// 시즌 관리 "질문 목록"(12-24 #737 안 A): 고치기·보관하기·지우기·더하기·되돌리기를 서버에 보내고, 거절과 실패를 다룬다.
// 명세: flows 10 "질문 목록 (12-24 #737 안 A)"의 열린 줄·밀기·더하기 줄·되돌리기 토스트·보탠 질문의 줄·경계·계약 대조 표,
// 시험 1–5·18–21·24–28·32–35. 계약: seasons "질문 정리"(#280·#295·#737), 지우기 성공은 200 + 시즌 전체.
// 순서는 ../flow-04/question-drag.e2e.ts, 두 번 누름의 자리는 list-double-press.e2e.ts가 본다.
import { expect, test, type Page } from '@playwright/test';
import { q, type FakeApi, type Reply, type SeedSeason } from '../flow-04/fake-api';
import {
	A,
	ALL,
	B,
	C,
	CHROMIUM_TOUCH,
	COPY,
	D,
	DESKTOP,
	E,
	F,
	G,
	PAST_REVEAL_AT,
	REVEALED_AT,
	addButton,
	addRow,
	addRows,
	adds,
	alertLine,
	anySheet,
	anySwiped,
	bodies,
	boxOf,
	deletes,
	expectKept,
	expectOrder,
	field,
	fold,
	frames,
	inList,
	inSheet,
	listHeading,
	manageHeading,
	openAdd,
	openManage,
	openRow,
	patches,
	row,
	save,
	sheet,
	showAgain,
	swipe,
	swiped,
	tabKey,
	tabStops,
	toast,
	undo,
	writes,
	zoneRadio
} from '../flow-04/question-list';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const PATCH = 'PATCH /seasons/{id}/questions/{qid}';
const DELETE = 'DELETE /seasons/{id}/questions/{qid}';
const POST = 'POST /seasons/{id}/questions';
const archive = (p: Page) => inList(p, '보관하기');
const del = (p: Page) => inList(p, '지우기');
const confirm = (p: Page) => sheet(p, COPY.deleteTitle);
const lastGuide = (p: Page) => sheet(p, COPY.lastTitle);
const refuse = (error: string, status = 409): (() => Reply) => () => ({ status, body: { error } });
const FAILURES: [string, Reply][] = [
	['server_503', { status: 503, body: { error: 'unavailable' } }],
	['connection_lost', { status: 0, abort: true }]
];
const anyNotice = (p: Page) => p.getByRole('status').or(p.getByRole('alert')).filter({ hasText: /\S/ });

async function deleteFromOpenRow(page: Page, text: string): Promise<void> {
	await openRow(page, text);
	await del(page).click();
	await inSheet(confirm(page), '지우기').click();
}
async function archiveFromOpenRow(page: Page, text: string): Promise<void> {
	await openRow(page, text);
	await archive(page).click();
}

test.describe('closed rows', () => {
	test('rows_are_single_buttons_with_three_add_rows_and_an_archived_group_that_only_offers_show_again', async ({
		page
	}) => {
		await openManage(page);
		for (const t of ALL) await expect(row(page, t), t).toHaveCount(1);
		await expect(page.getByRole('button', { name: /^(편집|완료)$/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /옮기기|들었어요|빼기/ })).toHaveCount(0);
		await expect(page.getByText(/[≡−▲▼]/)).toHaveCount(0);
		await expect(addRows(page)).toHaveCount(3);
		await expect(page.getByText(G.text, { exact: true })).toBeVisible();
		await expect(row(page, G.text)).toHaveCount(0);
		await expect(showAgain(page)).toHaveCount(1);
	});

	test('the_guide_line_is_there_after_a_reload', async ({ page }) => {
		const api = await openManage(page);
		const guide = page.getByText(COPY.guideManageTouch, { exact: true }).or(
			page.getByText(COPY.guideManageMouse, { exact: true })
		);
		await expect(guide).toHaveCount(1);
		expect((await boxOf(guide)).y).toBeLessThan((await boxOf(row(page, A.text))).y);
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await page.getByRole('button', { name: /^질문(?!\s*추가하기)/ }).click();
		await expect(listHeading(page)).toBeVisible();
		await expect(guide).toHaveCount(1);
	});
});

test.describe('open row', () => {
	test('an_unanswered_question_has_text_zone_save_fold_move_archive_with_its_line_and_delete', async ({ page }) => {
		await openManage(page);
		await openRow(page, A.text);
		await expect(field(page)).toHaveValue(A.text);
		await expect(field(page)).toBeFocused();
		await expect(zoneRadio(page, 'past')).toBeChecked();
		for (const name of ['저장', '접기', COPY.down, '보관하기', '지우기']) await expect(inList(page, name), name).toHaveCount(1);
		await expect(inList(page, '빼기')).toHaveCount(0);
		const line = await boxOf(page.getByText(COPY.archiveOpen, { exact: true }));
		for (const b of [archive(page), del(page)]) {
			expect(line.y + line.height, '보관 설명은 단추 위').toBeLessThanOrEqual((await boxOf(b)).y + 0.5);
		}
	});

	test('tab_and_the_screen_follow_the_same_button_order', async ({ page, browserName }) => {
		const middle = q('지난날 가운데 질문은?', 'past');
		await openManage(page, { questions: [{ ...A }, middle, { ...C }, { ...D }] });
		await expect(anySwiped(page), '닫힌 줄만 있으면 밀기 단추가 읽히지 않는다').toHaveCount(0);
		await openRow(page, middle.text);
		await expect(field(page)).toBeFocused();
		const stops = await tabStops(page, tabKey(browserName), 10);
		const from = stops.indexOf('저장');
		expect(from, '글 칸과 [저장] 사이에 구역 고르기').toBeGreaterThan(0);
		expect(stops.slice(from, from + 6)).toEqual(['저장', '접기', COPY.up, COPY.down, '보관하기', '지우기']);
		const saveBox = await boxOf(save(page));
		expect(saveBox.x + saveBox.width).toBeLessThanOrEqual((await boxOf(fold(page))).x + 0.5);
		for (const move of [COPY.up, COPY.down]) {
			const m = await boxOf(inList(page, move));
			for (const b of [archive(page), del(page)]) {
				expect(m.x + m.width, `${move}: 보관하기·지우기의 왼쪽`).toBeLessThanOrEqual((await boxOf(b)).x + 0.5);
			}
		}
	});

	const locked = [
		{ id: 'answered', text: B.text, why: COPY.lockedAnswered, zone: 'past' as const },
		{ id: 'contributed', text: F.text, why: COPY.lockedContributed, zone: 'future' as const }
	];
	for (const x of locked) {
		test(`the_text_of_an_${x.id}_question_is_locked_with_one_reason_and_only_the_zone_is_sent`, async ({ page }) => {
			const api = await openManage(page);
			await row(page, x.text).focus();
			await page.keyboard.press('Enter');
			await expect(fold(page)).toBeVisible();
			await expect(field(page)).toHaveCount(0);
			await expect(page.getByText(x.why, { exact: true })).toHaveCount(1);
			await expect(zoneRadio(page, x.zone), '잠긴 글이면 포커스는 구역 고르기').toBeFocused();
			await zoneRadio(page, 'present').check({ force: true });
			await save(page).click();
			await expect(row(page, x.text)).toBeFocused();
			expect(bodies(patches(api))).toEqual([{ zone: 'present' }]);
			await expectOrder(page, [...ALL.slice(0, 5).filter((t) => t !== x.text), x.text]);
		});
	}

	test('a_contributed_question_that_was_answered_still_says_it_was_contributed', async ({ page }) => {
		const both = q('보탠 뒤 답이 달린 질문은?', 'past', { added_by_nickname: '귤껍질', has_answers: true });
		await openManage(page, { questions: [both, { ...D }] });
		await openRow(page, both.text);
		await expect(page.getByText(COPY.lockedContributed, { exact: true })).toHaveCount(1);
		await expect(page.getByText(COPY.lockedAnswered, { exact: true })).toHaveCount(0);
	});

	test('only_a_contributed_row_shows_who_added_it_with_the_right_particle', async ({ page }) => {
		const vowel = q('모음으로 끝난 사람의 질문은?', 'past', { added_by_nickname: '눈오리' });
		await openManage(page, { questions: [{ ...A }, vowel, { ...F }] });
		await expect(page.getByText('귤껍질이 추가한 질문', { exact: true })).toHaveCount(1);
		await expect(page.getByText('눈오리가 추가한 질문', { exact: true })).toHaveCount(1);
		await expect(page.getByText(/추가한 질문$/)).toHaveCount(2);
	});

	for (const [id, change, body, shown] of [
		['text', { text: '고친 첫 질문은?' }, { text: '고친 첫 질문은?' }, '고친 첫 질문은?'],
		['zone', { zone: 'future' }, { zone: 'future' }, A.text],
		[
			'text_and_zone',
			{ text: '고친 첫 질문은?', zone: 'future' },
			{ text: '고친 첫 질문은?', zone: 'future' },
			'고친 첫 질문은?'
		]
	] as const) {
		test(`save_sends_only_the_changed_keys__${id}`, async ({ page }) => {
			const api = await openManage(page);
			await openRow(page, A.text);
			if ('text' in change) await field(page).fill(change.text);
			if ('zone' in change) await zoneRadio(page, change.zone).check({ force: true });
			await save(page).click();
			await expect(row(page, shown)).toBeFocused();
			await expect(field(page)).toHaveCount(0);
			expect(bodies(patches(api))).toEqual([body]);
			expect(patches(api)[0]?.path).toBe(`/seasons/${api.season.id}/questions/${A.id}`);
			await expectOrder(page, 'zone' in change ? [...ALL.slice(1), shown] : [shown, ...ALL.slice(1)]);
		});
	}

	for (const [id, reply] of FAILURES) {
		test(`a_failed_save_keeps_the_row_open_with_the_text_and_one_line__${id}`, async ({ page }) => {
			const api = await openManage(page);
			api.on(PATCH, () => reply);
			await openRow(page, A.text);
			await field(page).fill('저장되지 않은 글은?');
			await save(page).click();
			await expect(alertLine(page)).toHaveText(COPY.saveFailed);
			await expect(field(page)).toHaveValue('저장되지 않은 글은?');
			expect(patches(api)).toHaveLength(1);
		});
	}

	test('an_answer_that_arrived_meanwhile_locks_the_open_row_with_the_saved_text_and_keeps_the_zone', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await field(page).fill('늦게 고친 글은?');
		await zoneRadio(page, 'present').check({ force: true });
		const saved = api.season.questions.find((x) => x.id === A.id);
		if (saved) saved.has_answers = true;
		await save(page).click();
		await expect(page.getByText(COPY.lockedAnswered, { exact: true })).toHaveCount(1);
		await expect(field(page)).toHaveCount(0);
		await expect(page.getByText('늦게 고친 글은?')).toHaveCount(0);
		await expect(zoneRadio(page, 'present'), '고른 구역은 남는다').toBeChecked();
		await save(page).click();
		await expect(row(page, A.text)).toBeVisible();
		expect(bodies(patches(api))).toEqual([{ text: '늦게 고친 글은?', zone: 'present' }, { zone: 'present' }]);
		await expectOrder(page, [B, C, D, E, A, F].map((x) => x.text));
	});

	test('a_question_removed_on_another_device_shows_the_reopen_line', async ({ page }) => {
		const api = await openManage(page);
		api.on(PATCH, refuse('not_found', 404));
		await openRow(page, A.text);
		await field(page).fill('사라진 질문의 새 글은?');
		await save(page).click();
		await expect(anyNotice(page).filter({ hasText: COPY.stale })).toHaveCount(1);
		expect(patches(api)).toHaveLength(1);
	});

	test('leaving_the_screen_with_an_edited_row_asks_first', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await field(page).fill('버리면 안 되는 글은?');
		const back = page.getByRole('banner').getByRole('button').or(page.locator('header button')).first();
		await back.click();
		await inSheet(sheet(page, COPY.discardTitle), '계속 고치기').click();
		await expect(field(page)).toHaveValue('버리면 안 되는 글은?');
		await back.click();
		await inSheet(sheet(page, COPY.discardTitle), '버리기').click();
		await expect(manageHeading(page)).toBeVisible();
		expect(writes(api)).toHaveLength(0);
	});

	test('pressing_another_row_with_an_edited_row_open_asks_and_discard_opens_that_row', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await field(page).fill('고치는 중인 글은?');
		await row(page, D.text).click();
		await inSheet(sheet(page, COPY.discardTitle), '계속 고치기').click();
		await expect(field(page)).toHaveValue('고치는 중인 글은?');
		await row(page, D.text).click();
		await inSheet(sheet(page, COPY.discardTitle), '버리기').click();
		await expect(field(page)).toHaveValue(D.text);
		await row(page, E.text).click();
		await expect(field(page), '고치지 않은 줄은 묻지 않는다').toHaveValue(E.text);
		expect(writes(api)).toHaveLength(0);
	});
});

test.describe('deleting', () => {
	const ways: { id: string; touch: boolean; go: (p: Page) => Promise<void> }[] = [
		{
			id: 'the_open_row',
			touch: false,
			go: async (p) => {
				await openRow(p, A.text);
				await del(p).click();
			}
		},
		{ id: 'a_swipe_past_half', touch: true, go: (p) => swipe(p, A.text, 0.7) },
		{
			id: 'the_swiped_button',
			touch: true,
			go: async (p) => {
				await swipe(p, A.text, 0.25);
				await swiped(p, A.text, '지우기').tap();
			}
		}
	];
	for (const way of ways) {
		test(`deleting_by_${way.id}_asks_first_then_sends_one_delete`, async ({ page, browserName }) => {
			test.skip(way.touch && browserName !== 'chromium', CHROMIUM_TOUCH);
			const api = await openManage(page);
			await way.go(page);
			await expect(confirm(page)).toContainText(COPY.deleteUnanswered);
			await inSheet(confirm(page), '그대로 두기').click();
			await expect(confirm(page)).toHaveCount(0);
			// 포커스는 시트를 연 단추로, 밀기로 열었으면 제자리로 돌아온 닫힌 줄로
			await expect(way.touch ? row(page, A.text) : del(page)).toBeFocused();
			expect(writes(api)).toHaveLength(0);
			if (way.touch) await way.go(page);
			else await del(page).click();
			await inSheet(confirm(page), '지우기').click();
			await expect(page.getByText(A.text, { exact: true })).toHaveCount(0);
			await expect(toast(page, COPY.deleted)).toHaveCount(1);
			await expect(undo(page)).toHaveCount(0);
			await expect(row(page, B.text), '같은 구역 다음 줄').toBeFocused();
			expect(deletes(api).map((c) => c.path)).toEqual([`/seasons/${api.season.id}/questions/${A.id}`]);
			expect(patches(api)).toHaveLength(0);
			await expectOrder(page, ALL.slice(1));
		});
	}

	test('deleting_an_answered_question_from_the_open_row_says_where_the_answers_stay', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, B.text);
		await del(page).click();
		await expect(confirm(page)).toContainText(COPY.deleteAnswered);
		await inSheet(confirm(page), '지우기').click();
		await expect(page.getByText(B.text, { exact: true })).toHaveCount(0);
		expect(deletes(api)).toHaveLength(1);
	});

	test('a_contributed_unanswered_question_is_deleted_by_swiping', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', CHROMIUM_TOUCH);
		const api = await openManage(page);
		await swipe(page, F.text, 0.25);
		await expect(swiped(page, F.text, '보관하기')).toHaveCount(0);
		await swiped(page, F.text, '지우기').tap();
		await inSheet(confirm(page), '지우기').click();
		await expect(addRow(page, 'future'), '구역이 비면 그 구역의 더하기 줄').toBeFocused();
		expect(deletes(api)).toHaveLength(1);
	});

	for (const [id, reply, line] of [
		['last_answer', refuse('question_holds_last_visible_answer')(), COPY.onlyAnswer],
		...FAILURES.map(([k, r]) => [k, r, null] as const)
	] as const) {
		test(`a_refused_delete_closes_the_sheet_and_keeps_the_question_with_one_toast__${id}`, async ({ page }) => {
			const api = await openManage(page);
			api.on(DELETE, () => reply);
			await deleteFromOpenRow(page, B.text);
			await expect.poll(() => deletes(api).length).toBe(1);
			await expect(confirm(page)).toHaveCount(0);
			await expect(line ? toast(page, line) : anyNotice(page)).toHaveCount(1);
			await expect(undo(page)).toHaveCount(0);
			await expectKept(page, B.text);
		});
	}
});

test.describe('archiving', () => {
	const ways: { id: string; touch: boolean; go: (p: Page) => Promise<void> }[] = [
		{ id: 'the_open_row', touch: false, go: (p) => archiveFromOpenRow(p, B.text) },
		{ id: 'a_swipe_past_half', touch: true, go: (p) => swipe(p, B.text, 0.7) },
		{
			id: 'the_swiped_button',
			touch: true,
			go: async (p) => {
				await swipe(p, B.text, 0.25);
				await expect(swiped(p, B.text, '지우기'), '답이 달린 줄에는 보관하기만').toHaveCount(0);
				await swiped(p, B.text, '보관하기').tap();
			}
		}
	];
	for (const way of ways) {
		test(`archiving_by_${way.id}_happens_at_once_and_undo_shows_it_again`, async ({ page, browserName }) => {
			test.skip(way.touch && browserName !== 'chromium', CHROMIUM_TOUCH);
			const api = await openManage(page);
			await way.go(page);
			await expect(row(page, B.text)).toHaveCount(0);
			await expect(anySheet(page)).toHaveCount(0);
			await expect(toast(page, COPY.archived)).toHaveCount(1);
			await expect(row(page, C.text)).toBeFocused();
			await expect(showAgain(page), '보관한 질문 묶음으로 간다').toHaveCount(2);
			expect(bodies(patches(api))).toEqual([{ archived: true }]);
			await undo(page).click();
			await expect(row(page, B.text)).toBeFocused();
			expect(bodies(patches(api))).toEqual([{ archived: true }, { archived: false }]);
			expect(patches(api)[1]?.path).toBe(`/seasons/${api.season.id}/questions/${B.id}`);
			await expectOrder(page, ALL);
			expect(deletes(api)).toHaveLength(0);
		});
	}

	test('an_unanswered_question_can_be_archived_from_the_open_row', async ({ page }) => {
		const api = await openManage(page);
		await archiveFromOpenRow(page, A.text);
		await expect(toast(page, COPY.archived)).toHaveCount(1);
		expect(bodies(patches(api))).toEqual([{ archived: true }]);
	});

	test('a_refusal_because_of_someones_only_answer_keeps_the_row_without_undo', async ({ page }) => {
		const api = await openManage(page);
		api.on(PATCH, refuse('question_holds_last_visible_answer'));
		await archiveFromOpenRow(page, B.text);
		await expect(toast(page, COPY.onlyAnswer)).toHaveCount(1);
		await expect(undo(page)).toHaveCount(0);
		await expectKept(page, B.text);
		await expect(anyNotice(page)).not.toContainText('귤껍질');
	});

	for (const [id, reply] of FAILURES) {
		test(`a_failed_archive_keeps_the_row_with_one_toast__${id}`, async ({ page }) => {
			const api = await openManage(page);
			api.on(PATCH, () => reply);
			await archiveFromOpenRow(page, B.text);
			await expect.poll(() => patches(api).length).toBe(1);
			await expect(anyNotice(page)).toHaveCount(1);
			await expect(undo(page)).toHaveCount(0);
			await expect(showAgain(page)).toHaveCount(1);
		});
	}

	test('a_failed_undo_keeps_it_archived_with_a_line_and_show_again_still_works', async ({ page }) => {
		const api = await openManage(page);
		await archiveFromOpenRow(page, B.text);
		await expect(undo(page)).toBeVisible();
		api.on(PATCH, (_c, a) => (patches(a).length === 2 ? { status: 503, body: { error: 'unavailable' } } : undefined));
		await undo(page).click();
		await expect.poll(() => patches(api).length).toBe(2);
		await expect(anyNotice(page).filter({ hasNotText: COPY.archived })).toHaveCount(1);
		await expect(row(page, B.text)).toHaveCount(0);
		await expect(showAgain(page)).toHaveCount(2);
		await showAgain(page).first().click();
		await expect.poll(() => bodies(patches(api)).at(-1)).toEqual({ archived: false });
	});

	test('undo_refused_at_thirty_shows_the_thirty_sentence', async ({ page }) => {
		const api = await openManage(page);
		await archiveFromOpenRow(page, B.text);
		await expect(undo(page)).toBeVisible();
		api.on(PATCH, refuse('too_many_questions'));
		await undo(page).click();
		await expect(anyNotice(page).filter({ hasText: COPY.thirtyUndoManage })).toHaveCount(1);
		await expect(row(page, B.text)).toHaveCount(0);
	});
});

test.describe('the last visible question', () => {
	const only: SeedSeason = { questions: [{ ...A }, { ...G }] };
	for (const [id, press] of [
		['archive', archive],
		['delete', del]
	] as const) {
		test(`${id}_in_the_open_row_shows_the_guide_and_sends_nothing`, async ({ page }) => {
			const api = await openManage(page, only);
			await openRow(page, A.text);
			await press(page).click();
			await expect(inSheet(lastGuide(page), '시즌 지우기로')).toBeVisible();
			await inSheet(lastGuide(page), '그대로 두기').click();
			await expect(lastGuide(page)).toHaveCount(0);
			await expect(press(page)).toBeFocused();
			expect(writes(api)).toHaveLength(0);
		});
	}

	for (const [id, x] of [
		['unanswered', A],
		['answered', B]
	] as const) {
		test(`the_swiped_button_of_the_last_${id}_question_shows_the_guide_and_the_row_returns`, async ({
			page,
			browserName
		}) => {
			test.skip(browserName !== 'chromium', CHROMIUM_TOUCH);
			const api = await openManage(page, { questions: [{ ...x }, { ...G }] });
			await swipe(page, x.text, 0.7);
			await inSheet(lastGuide(page), '그대로 두기').click();
			await expect(lastGuide(page)).toHaveCount(0);
			await expect(row(page, x.text)).toBeFocused();
			await expect(inList(page, /^(지우기|보관하기)$/)).toHaveCount(0);
			expect(writes(api)).toHaveLength(0);
		});
	}

	test('the_server_refusing_the_last_question_shows_the_same_guide', async ({ page }) => {
		const api = await openManage(page);
		api.on(DELETE, refuse('last_question'));
		await deleteFromOpenRow(page, A.text);
		await expect(lastGuide(page)).toBeVisible();
		expect(deletes(api)).toHaveLength(1);
	});
});

test.describe('adding', () => {
	test('the_past_add_row_sends_text_and_zone_once_and_the_row_is_last_in_that_zone', async ({ page }) => {
		const api = await openManage(page);
		await openAdd(page, 'past');
		await expect(page.getByRole('radio')).toHaveCount(0);
		await field(page).fill('새로 더한 질문은?');
		await addButton(page).click();
		await expect(row(page, '새로 더한 질문은?')).toBeVisible();
		await expect(toast(page, COPY.added)).toHaveCount(1);
		await expect(field(page)).toHaveCount(0);
		expect(bodies(adds(api))).toEqual([{ text: '새로 더한 질문은?', zone: 'past' }]);
		await expectOrder(page, [...ALL.slice(0, 3), '새로 더한 질문은?', ...ALL.slice(3)]);
	});

	for (const [id, reply, line] of [
		...FAILURES.map(([k, r]) => [k, r, COPY.saveFailed] as const),
		['duplicate_question', refuse('duplicate_question')(), null],
		['too_many_questions', refuse('too_many_questions')(), null],
		['season_revealed', refuse('season_revealed')(), null],
		['season_closed', refuse('season_closed')(), null]
	] as const) {
		test(`a_refused_add_keeps_the_field_and_the_text_with_one_line__${id}`, async ({ page }) => {
			const api = await openManage(page);
			api.on(POST, () => reply);
			await openAdd(page, 'past');
			await field(page).fill('보내지 못할 질문은?');
			await addButton(page).click();
			await expect.poll(() => adds(api).length).toBe(1);
			await expect(alertLine(page)).toHaveCount(1);
			if (line) await expect(alertLine(page)).toHaveText(line);
			await expect(field(page)).toHaveValue('보내지 못할 질문은?');
		});
	}

	test('thirty_visible_questions_have_no_add_row_and_the_sentence_once_and_show_again_is_not_offered', async ({
		page
	}) => {
		const many = Array.from({ length: 30 }, (_v, i) => q(`보이는 질문 ${i + 1}번은?`, 'present'));
		await openManage(page, { questions: [...many, { ...G }] });
		await expect(row(page, '보이는 질문 30번은?')).toBeVisible();
		await expect(addRows(page)).toHaveCount(0);
		await expect(page.getByText(COPY.thirty, { exact: true })).toHaveCount(1);
		await expect(showAgain(page)).toHaveCount(0);
	});
});

test.describe('by season stage', () => {
	const stages: { id: string; seed: SeedSeason; why: string; line: string; undo: number }[] = [
		{ id: 'after_reveal', seed: { revealAt: REVEALED_AT }, why: COPY.lockedRevealed, line: COPY.archiveOpen, undo: 1 },
		{ id: 'closed', seed: { closed: true }, why: COPY.lockedClosed, line: COPY.archiveClosed, undo: 0 },
		{
			id: 'closed_after_reveal',
			seed: { revealAt: REVEALED_AT, closed: true },
			why: COPY.lockedRevealed,
			line: COPY.archiveClosed,
			undo: 0
		},
		{
			id: 'past_season',
			seed: { revealAt: PAST_REVEAL_AT },
			why: COPY.lockedRevealed,
			line: COPY.archiveClosed,
			undo: 0
		}
	];
	for (const s of stages) {
		test(`the_open_row_only_offers_archive_delete_and_fold_with_the_reason__${s.id}`, async ({ page }) => {
			const api = await openManage(page, s.seed);
			await expect(addRows(page)).toHaveCount(0);
			await expect(page.getByText(COPY.thirty)).toHaveCount(0);
			await expect(page.getByText(COPY.guideManageLocked, { exact: true })).toHaveCount(1);
			await openRow(page, A.text);
			await expect(page.getByText(s.why, { exact: true })).toHaveCount(1);
			await expect(page.getByText(s.line, { exact: true })).toHaveCount(1);
			await expect(field(page)).toHaveCount(0);
			await expect(save(page)).toHaveCount(0);
			await expect(page.locator('input[type="radio"]:enabled, [role="radio"]:not([aria-disabled="true"]):not(input)')).toHaveCount(0);
			await expect(archive(page)).toHaveCount(1);
			await expect(del(page)).toHaveCount(1);
			await fold(page).click();
			await expect(row(page, A.text)).toBeFocused();
			expect(writes(api)).toHaveLength(0);
		});

		test(`archiving_offers_undo_and_show_again_only_when_the_server_would_accept__${s.id}`, async ({ page }) => {
			const api = await openManage(page, s.seed);
			await archiveFromOpenRow(page, B.text);
			await expect(toast(page, COPY.archived)).toHaveCount(1);
			await expect(undo(page)).toHaveCount(s.undo);
			await expect(page.getByText(G.text, { exact: true })).toBeVisible();
			await expect(showAgain(page)).toHaveCount(s.undo * 2);
			expect(bodies(patches(api))).toEqual([{ archived: true }]);
		});
	}

	test('deleting_still_works_after_reveal', async ({ page }) => {
		const api = await openManage(page, { revealAt: REVEALED_AT });
		await deleteFromOpenRow(page, A.text);
		await expect(page.getByText(A.text, { exact: true })).toHaveCount(0);
		expect(deletes(api)).toHaveLength(1);
	});

	test('a_save_refused_because_the_season_was_revealed_meanwhile_shows_one_line', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await field(page).fill('공개 뒤에 도착한 글은?');
		api.season.reveal_at = '2026-12-08T09:59:00+09:00';
		await save(page).click();
		await expect.poll(() => patches(api).length).toBe(1);
		await expect(anyNotice(page)).toHaveCount(1);
		expect(api.season.questions.find((x) => x.id === A.id)?.text).toBe(A.text);
	});
});

test.describe('computer', () => {
	test.use(DESKTOP);
	test('dragging_left_with_a_mouse_reveals_nothing_and_the_guide_names_no_finger_gesture', async ({ page }) => {
		const api: FakeApi = await openManage(page);
		await expect(page.getByText(COPY.guideManageMouse, { exact: true })).toHaveCount(1);
		await expect(page.getByText(/밀면|길게/)).toHaveCount(0);
		const b = await boxOf(row(page, A.text));
		await page.mouse.move(b.x + b.width * 0.9, b.y + b.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width * 0.1, b.y + b.height / 2, { steps: 12 });
		await expect(del(page), '끄는 동안').toHaveCount(0);
		await page.mouse.up();
		await frames(page);
		await expect(anySheet(page)).toHaveCount(0);
		await expect(field(page), '같은 줄 위에서 놓으면 보통 누름이다').toHaveValue(A.text);
		expect(writes(api)).toHaveLength(0);
	});
});
