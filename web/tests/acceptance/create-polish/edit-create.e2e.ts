// 시즌 만들기 2단계 "질문 목록"(12-24 #737 안 A): 줄 열기·고치기·빼기·더하기·되돌리기, 0개와 30개, 안내 한 줄.
// 명세: flows 10 "질문 목록 (12-24 #737 안 A)"의 공통 상태·열린 줄·밀기·더하기 줄·안내 한 줄·되돌리기 토스트·포커스·경계 표,
// 시험 4·5·17·18·22·23·32–35, 분기표 "질문 0개로 다음". 만들기의 질문은 이 화면 안 초안이라 요청이 없다.
// 순서는 ../flow-04/question-drag.e2e.ts, 두 번 누름의 자리는 list-double-press.e2e.ts가 본다.
import fc from 'fast-check';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { FakeApi } from '../flow-04/fake-api';
import {
	STEP1,
	STEP2,
	STEP3,
	beforeOf,
	createButton,
	lastCreateBody,
	newSeasonEntry,
	next,
	seasonNameField,
	setCard,
	setYearEndQuestions,
	stepHeading,
	toStep2
} from '../flow-04/helpers';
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
	ZONES,
	ZONE_NAME,
	addButton,
	addRow,
	addRows,
	alertLine,
	anySheet,
	anySwiped,
	boxOf,
	centered,
	browserBack,
	expectExactHistoryMove,
	expectOrder,
	field,
	fold,
	frames,
	inList,
	inSheet,
	openAdd,
	openCreate,
	openRow,
	restingBox,
	row,
	save,
	sheet,
	standInHistory,
	swipe,
	swiped,
	tabKey,
	tabStops,
	toast,
	touch,
	undo,
	writes,
	zoneRadio
} from '../flow-04/question-list';
import { THIRTY, backButton, quitButton } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const remove = (p: Page) => inList(p, '빼기');
const discard = (p: Page) => sheet(p, COPY.discardTitle);

async function finishCreate(page: Page, api: FakeApi): Promise<string[]> {
	const n = api.callsTo('POST /seasons').length;
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
	await seasonNameField(page).fill('우리 연말');
	await next(page).click();
	await createButton(page).click();
	await expect.poll(() => api.callsTo('POST /seasons').length).toBe(n + 1);
	return beforeOf(lastCreateBody(api)).map((x) => x.text);
}
async function openThirty(page: Page): Promise<FakeApi> {
	return openCreate(
		page,
		THIRTY.map((x) => ({ ...A, ...x }))
	);
}

test.describe('closed rows', () => {
	test('every_row_is_one_button_and_there_is_no_edit_mode_handle_or_minus', async ({ page }) => {
		await openCreate(page);
		for (const t of ALL) await expect(row(page, t), t).toHaveCount(1);
		await expectOrder(page, ALL);
		await expect(page.getByRole('button', { name: /^(편집|완료)$/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /옮기기|들었어요|빼기|보관/ })).toHaveCount(0);
		await expect(page.getByText(/[≡−▲▼]/)).toHaveCount(0);
		await expect(field(page)).toHaveCount(0);
		await expect(addRows(page)).toHaveCount(3);
	});

	test('the_guide_line_is_there_after_leaving_and_coming_back', async ({ page }) => {
		await openCreate(page);
		const guide = page.getByText(COPY.guideCreateTouch, { exact: true }).or(
			page.getByText(COPY.guideCreateMouse, { exact: true })
		);
		await expect(guide).toHaveCount(1);
		expect((await boxOf(guide)).y).toBeLessThan((await boxOf(row(page, A.text))).y);
		await page.goto('about:blank');
		await toStep2(page, '연말 회고');
		await expect(guide).toHaveCount(1);
	});
});

test.describe('open row', () => {
	test('the_open_row_has_text_zone_save_fold_move_and_remove_and_only_one_row_is_open', async ({ page }) => {
		await openCreate(page);
		await openRow(page, B.text);
		await expect(field(page)).toHaveValue(B.text);
		await expect(field(page)).toBeFocused();
		await expect(zoneRadio(page, 'past')).toBeChecked();
		for (const name of ['저장', '접기', '빼기', COPY.up, COPY.down]) await expect(inList(page, name), name).toHaveCount(1);
		await expect(inList(page, /보관하기|지우기/)).toHaveCount(0);
		await expect(anySheet(page)).toHaveCount(0);
		// 고치지 않았으면 다른 줄을 바로 연다
		await row(page, D.text).click();
		await expect(field(page)).toHaveValue(D.text);
		await expect(row(page, B.text)).toHaveCount(1);
		await expect(anySheet(page)).toHaveCount(0);
	});

	test('tab_goes_text_zone_save_fold_move_then_remove_and_escape_folds', async ({ page, browserName }) => {
		await openCreate(page);
		await row(page, B.text).focus();
		await page.keyboard.press('Space');
		await expect(field(page)).toBeFocused();
		const stops = await tabStops(page, tabKey(browserName), 9);
		const from = stops.indexOf('저장');
		expect(from, '글 칸과 [저장] 사이에 구역 고르기').toBeGreaterThan(0);
		expect(stops.slice(from, from + 5)).toEqual(['저장', '접기', COPY.up, COPY.down, '빼기']);
		await page.keyboard.press('Escape');
		await expect(field(page)).toHaveCount(0);
		await expect(row(page, B.text)).toBeFocused();
	});

	test('saving_a_new_text_and_zone_puts_the_row_at_the_end_of_that_zone', async ({ page }) => {
		const api = await openCreate(page);
		await openRow(page, A.text);
		await field(page).fill('고친 첫 질문은?');
		await zoneRadio(page, 'present').check({ force: true });
		await save(page).click();
		await expect(row(page, '고친 첫 질문은?')).toBeFocused();
		const order = [B.text, C.text, D.text, E.text, '고친 첫 질문은?', F.text];
		await expectOrder(page, order);
		expect(await finishCreate(page, api)).toEqual(order);
	});

	for (const [id, text] of [
		['blank', '   '],
		['duplicate', ` ${B.text.replace('?', ' ?')}`]
	] as const) {
		test(`saving_a_${id}_text_shows_one_line_and_keeps_the_row_open`, async ({ page }) => {
			await openCreate(page);
			await openRow(page, A.text);
			await field(page).fill(text);
			await save(page).click();
			await expect(alertLine(page)).toHaveCount(1);
			await expect(field(page)).toHaveValue(text);
		});
	}

	test('the_text_field_stops_at_two_hundred_code_points', async ({ page }) => {
		await openCreate(page);
		await openRow(page, A.text);
		await field(page).fill('');
		const limit = '🎄'.repeat(200);
		await page.keyboard.insertText(limit);
		await page.keyboard.insertText('🎄');
		await expect(field(page)).toHaveValue(limit);
	});
});

// 같은 글 = 서버의 비교 키(seasons 계약 "질문 비교 키"): 공백과 유니코드 P·Z만 지운다. 대소문자와 기호(S)는 남는다
const KEYS: { id: string; have: string; typed: string; same: boolean }[] = [
	{ id: 'a_plus_sign', have: '1+1은?', typed: '11은?', same: false },
	{ id: 'letter_case', have: 'A는?', typed: 'a는?', same: false },
	{ id: 'a_currency_sign', have: '$5로 산 것은?', typed: '5로 산 것은?', same: false },
	{ id: 'a_hyphen', have: '1-1은?', typed: '11은?', same: true },
	{ id: 'a_fullwidth_question_mark', have: '올해의 말은?', typed: '올해의말은？', same: true }
];
for (const { id, have, typed, same } of KEYS) {
	test(`texts_that_differ_only_by_${id}_are_${same ? 'the_same' : 'different'}_when_editing_and_adding`, async ({
		page
	}) => {
		await openCreate(page, [A, { ...B, text: have }]);
		await openRow(page, A.text);
		await field(page).fill(typed);
		await save(page).click();
		if (same) {
			await expect(alertLine(page)).toHaveCount(1);
			await expect(field(page)).toHaveValue(typed);
			await field(page).fill(A.text);
			await fold(page).click();
		} else {
			await expect(row(page, typed)).toBeVisible();
			await openRow(page, typed);
			await remove(page).click();
			await expect(page.getByText(typed, { exact: true })).toHaveCount(0);
		}
		await openAdd(page, 'past');
		await field(page).fill(typed);
		await addButton(page).click();
		if (same) await expect(alertLine(page)).toHaveCount(1);
		else await expect(row(page, typed)).toBeVisible();
	});
}

// 저장하지 않은 글이 있을 때(시험 39·40·44): 고친 글, 바꾼 구역, 글이 있는 더하기 칸
const UNSAVED = '버리면 안 되는 글은?';
const KINDS: { id: string; start: (p: Page) => Promise<void>; kept: (p: Page) => Promise<void> }[] = [
	{
		id: 'an_edited_text',
		start: async (p) => {
			await openRow(p, A.text);
			await field(p).fill(UNSAVED);
		},
		kept: (p) => expect(field(p)).toHaveValue(UNSAVED)
	},
	{
		id: 'a_changed_zone',
		start: async (p) => {
			await openRow(p, A.text);
			await zoneRadio(p, 'future').check({ force: true });
		},
		kept: (p) => expect(zoneRadio(p, 'future')).toBeChecked()
	},
	{
		id: 'a_typed_add_field',
		start: async (p) => {
			await openAdd(p, 'past');
			await field(p).fill(UNSAVED);
		},
		kept: (p) => expect(field(p)).toHaveValue(UNSAVED)
	}
];
const WAYS: { id: string; rowOnly?: true; leave: (p: Page) => Promise<void>; then: (p: Page) => Promise<void> }[] = [
	{ id: 'fold', rowOnly: true, leave: (p) => fold(p).click(), then: (p) => expect(row(p, A.text)).toBeFocused() },
	{
		id: 'escape',
		rowOnly: true,
		leave: async (p) => {
			await fold(p).focus();
			await p.keyboard.press('Escape');
		},
		then: (p) => expect(row(p, A.text)).toBeFocused()
	},
	{ id: 'another_row', leave: (p) => row(p, D.text).click(), then: (p) => expect(field(p)).toHaveValue(D.text) },
	{ id: 'an_add_row', leave: (p) => addRow(p, 'future').click(), then: (p) => expect(field(p)).toHaveValue('') },
	{ id: 'next', leave: (p) => next(p).click(), then: (p) => expect(stepHeading(p, STEP3)).toBeVisible() },
	{ id: 'back', leave: (p) => backButton(p).click(), then: (p) => expect(stepHeading(p, STEP1)).toBeVisible() },
	{
		id: 'quit',
		leave: (p) => quitButton(p).click(),
		then: async (p) => {
			// 저장한 적은 내용이 없으면 ×는 그만둘지 묻지 않고 시즌 탭으로 간다
			await expect(p).toHaveURL(/\/seasons$/);
			await expect(anySheet(p)).toHaveCount(0);
		}
	},
	{ id: 'browser_back', leave: browserBack, then: (p) => expect(stepHeading(p, STEP2)).toHaveCount(0) }
];
/** 앱 안에서 들어온다: 브라우저 뒤로가 앱 안의 이동이 된다 */
async function openFromSeasons(page: Page): Promise<void> {
	await openCreate(page);
	await page.goto('/seasons');
	await newSeasonEntry(page).first().click();
	await setCard(page, '연말 회고').click();
	await next(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
}

test.describe('unsaved text', () => {
	for (const kind of KINDS) {
		for (const way of WAYS.filter((x) => !x.rowOnly || kind.id !== 'a_typed_add_field')) {
			test(`leaving_${kind.id}_by_${way.id}_asks_once_and_keep_editing_keeps_it`, async ({ page }) => {
				await openFromSeasons(page);
				await kind.start(page);
				await way.leave(page);
				await expect(discard(page)).toContainText(COPY.discardLine);
				await expect(anySheet(page)).toHaveCount(1);
				await inSheet(discard(page), '계속 고치기').click();
				await expect(anySheet(page)).toHaveCount(0);
				await expect(stepHeading(page, STEP2)).toBeVisible();
				await kind.kept(page);
				await way.leave(page);
				await inSheet(discard(page), '버리기').click();
				await way.then(page);
				await expect(page.getByText(UNSAVED)).toHaveCount(0);
				if (way.id === 'next') {
					await backButton(page).click();
					await expectOrder(page, ALL);
				}
			});
		}
	}

	for (const way of WAYS) {
		test(`leaving_an_unchanged_row_by_${way.id}_does_not_ask_to_discard`, async ({ page }) => {
			await openFromSeasons(page);
			await openRow(page, A.text);
			await way.leave(page);
			await way.then(page);
			await expect(discard(page)).toHaveCount(0);
		});
	}

	for (const way of ['back_two', 'forward'] as const) {
		test(`discarding_after_browser_${way}_lands_on_that_exact_history_entry`, async ({ page }) => {
			await openCreate(page);
			await standInHistory(page, '/seasons/new');
			await setCard(page, '연말 회고').click();
			await next(page).click();
			await openRow(page, A.text);
			await field(page).fill(UNSAVED);
			await expectExactHistoryMove(page, way, '/seasons/new');
		});
	}

	test('quitting_after_a_saved_change_asks_to_discard_and_then_asks_to_stop_making_the_season', async ({ page }) => {
		await openFromSeasons(page);
		await openRow(page, D.text);
		await field(page).fill('저장한 글은?');
		await save(page).click();
		await expect(row(page, '저장한 글은?')).toBeVisible();
		await openRow(page, A.text);
		await field(page).fill(UNSAVED);
		await quitButton(page).click();
		await inSheet(discard(page), '버리기').click();
		await expect(sheet(page, COPY.quitTitle)).toBeVisible();
		await expect(anySheet(page)).toHaveCount(1);
		await expect(page).toHaveURL(/\/seasons\/new$/);
	});

	test('removing_an_edited_row_asks_first_and_undo_brings_back_the_saved_text', async ({ page }) => {
		await openCreate(page);
		await openRow(page, A.text);
		await field(page).fill(UNSAVED);
		await remove(page).click();
		await inSheet(discard(page), '계속 고치기').click();
		await expect(field(page)).toHaveValue(UNSAVED);
		await expect(toast(page, COPY.removed)).toHaveCount(0);
		await remove(page).click();
		await inSheet(discard(page), '버리기').click();
		await expect(toast(page, COPY.removed)).toHaveCount(1);
		await undo(page).click();
		await expectOrder(page, ALL);
		await expect(page.getByText(UNSAVED)).toHaveCount(0);
	});
});

test.describe('removing', () => {
	const ways: { id: string; go: (p: Page, t: string) => Promise<void>; touch: boolean }[] = [
		{
			id: 'the_open_row',
			touch: false,
			go: async (p, t) => {
				await openRow(p, t);
				await remove(p).click();
			}
		},
		{
			id: 'the_swiped_button',
			touch: true,
			go: async (p, t) => {
				await swipe(p, t, 0.25);
				await swiped(p, t, '빼기').tap();
			}
		},
		{ id: 'a_swipe_past_half', touch: true, go: (p, t) => swipe(p, t, 0.7) }
	];
	for (const way of ways) {
		test(`removing_by_${way.id}_happens_at_once_and_undo_returns_the_row_to_its_place`, async ({ page, browserName }) => {
			test.skip(way.touch && browserName !== 'chromium', CHROMIUM_TOUCH);
			const api = await openCreate(page);
			await way.go(page, B.text);
			await expect(page.getByText(B.text, { exact: true })).toHaveCount(0);
			await expect(anySheet(page)).toHaveCount(0);
			await expect(toast(page, COPY.removed)).toHaveCount(1);
			// 토스트는 포커스를 가져가지 않는다: 같은 구역 다음 줄로 간다
			await expect(row(page, C.text)).toBeFocused();
			await undo(page).click();
			await expect(row(page, B.text)).toBeFocused();
			await expectOrder(page, ALL);
			await expect(undo(page)).toHaveCount(0);
			expect(writes(api)).toHaveLength(0);
			expect(await finishCreate(page, api)).toEqual(ALL);
		});
	}

	test('after_a_removal_focus_goes_to_the_next_row_then_the_previous_then_the_add_row', async ({ page }) => {
		await openCreate(page);
		for (const [text, to] of [
			[D.text, row(page, E.text)],
			[E.text, addRow(page, 'present')],
			[C.text, row(page, B.text)]
		] as const) {
			await openRow(page, text);
			await remove(page).click();
			await expect(to).toBeFocused();
		}
	});

	test('a_second_removal_replaces_the_toast_and_only_the_second_can_be_undone', async ({ page }) => {
		const api = await openCreate(page);
		for (const x of [A, D]) {
			await openRow(page, x.text);
			await remove(page).click();
			await expect(page.getByText(x.text, { exact: true })).toHaveCount(0);
		}
		await expect(toast(page, COPY.removed)).toHaveCount(1);
		await undo(page).click();
		await expect(row(page, D.text)).toBeVisible();
		expect(await finishCreate(page, api)).toEqual([B, C, D, E, F].map((x) => x.text));
	});

	test('leaving_the_step_drops_the_toast_and_keeps_the_removal', async ({ page }) => {
		await openCreate(page);
		await openRow(page, A.text);
		await remove(page).click();
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(undo(page)).toHaveCount(0);
		await backButton(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await expect(row(page, B.text)).toBeVisible();
		await expect(page.getByText(A.text, { exact: true })).toHaveCount(0);
		await expect(undo(page)).toHaveCount(0);
	});
});

test('closed_rows_expose_no_remove_button_to_the_tree_or_to_tab', async ({ page, browserName }) => {
	await openCreate(page);
	await expect(anySwiped(page)).toHaveCount(0);
	await row(page, A.text).focus();
	expect(await tabStops(page, tabKey(browserName), 3)).toEqual([
		`${B.text}, 열기`,
		`${C.text}, 열기`,
		COPY.addRow('past')
	]);
});

for (const width of [390, 320]) {
	test.describe(`above the fixed next button at ${width}`, () => {
		test.use({ viewport: { width, height: width === 320 ? 640 : 844 } });

		const above = async (page: Page, parts: Locator[]) => {
			// 스크롤이 멈춘 뒤 잰다
			for (const x of parts) {
				await expect
					.poll(async () => {
						const b = await restingBox(page, x);
						return b.y + b.height - (await boxOf(next(page))).y;
					})
					.toBeLessThanOrEqual(0.5);
			}
		};
		test(`the_last_add_field_and_its_buttons_are_not_covered__${width}`, async ({ page }) => {
			await openCreate(page);
			await openAdd(page, 'future');
			await above(page, [field(page), addButton(page), inList(page, '취소')]);
		});

		test(`the_last_open_row_and_its_buttons_are_not_covered__${width}`, async ({ page }) => {
			await openCreate(page);
			await openRow(page, F.text);
			await above(page, [save(page), fold(page), remove(page)]);
		});
	});
}

test.describe('swiping', () => {
	test.skip(({ browserName }) => browserName !== 'chromium', CHROMIUM_TOUCH);

	test('a_small_swipe_shows_the_button_and_pressing_elsewhere_only_puts_the_row_back', async ({ page }) => {
		await openCreate(page);
		const left = async () => (await row(page, A.text).boundingBox())?.x ?? NaN;
		const start = await left();
		await swipe(page, A.text, 0.25);
		await expect(swiped(page, A.text, '빼기')).toBeVisible();
		await expect.poll(left).toBeLessThan(start - 40);
		const other = await boxOf(row(page, D.text));
		await page.touchscreen.tap(other.x + other.width / 2, other.y + other.height / 2);
		await expect.poll(async () => Math.abs((await left()) - start)).toBeLessThan(1);
		await expect(field(page), '그 누름은 아래로 지나가지 않는다').toHaveCount(0);
		await expectOrder(page, ALL);
	});

	test('swiping_another_row_puts_the_first_one_back', async ({ page }) => {
		await openCreate(page);
		const left = async (t: string) => (await row(page, t).boundingBox())?.x ?? NaN;
		const start = await left(A.text);
		await swipe(page, A.text, 0.25);
		await expect.poll(() => left(A.text)).toBeLessThan(start - 40);
		// 밀린 줄 밖의 몸짓이 앞 줄만 되돌려도 되고, 그 줄을 밀어도 된다. 밀린 줄은 많아야 하나다
		await swipe(page, D.text, 0.25);
		await expect.poll(async () => Math.abs((await left(A.text)) - start)).toBeLessThan(1);
	});

	test('swiping_right_or_moving_down_shows_no_button', async ({ page }) => {
		await openCreate(page);
		const b = await centered(page, row(page, A.text));
		await touch(page, row(page, A.text), { at: 0.2, to: { x: b.x + b.width * 0.9 } });
		await touch(page, row(page, A.text), { at: 0.5, to: { y: b.y + b.height * 2 } });
		await frames(page);
		expect((await boxOf(row(page, A.text))).x, '줄이 왼쪽으로 밀려 있지 않다').toBeGreaterThanOrEqual(b.x - 1);
		await expectOrder(page, ALL);
	});
});

test.describe('zero and thirty', () => {
	test('removing_every_row_leaves_three_add_rows_and_next_shows_one_error_that_undo_clears', async ({ page }) => {
		await openCreate(page, [A, D]);
		for (const x of [A, D]) {
			await openRow(page, x.text);
			await remove(page).click();
			await expect(page.getByText(x.text, { exact: true })).toHaveCount(0);
		}
		await expect(addRows(page)).toHaveCount(3);
		for (const z of ZONES) await expect(page.getByText(ZONE_NAME[z], { exact: true }).first()).toBeVisible();
		await next(page).click();
		await expect(alertLine(page)).toHaveCount(1);
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await undo(page).click();
		await expect(row(page, D.text)).toBeVisible();
		await expect(alertLine(page)).toHaveCount(0);
	});

	test('thirty_rows_have_no_add_row_and_the_sentence_once_and_removing_one_brings_them_back', async ({ page }) => {
		await openThirty(page);
		await expect(row(page, THIRTY[29]?.text ?? '')).toBeVisible();
		await expect(addRows(page)).toHaveCount(0);
		const line = page.getByText(COPY.thirty, { exact: true });
		await expect(line).toHaveCount(1);
		expect((await boxOf(line)).y).toBeGreaterThan((await boxOf(row(page, THIRTY[29]?.text ?? ''))).y);
		await openRow(page, THIRTY[0]?.text ?? '');
		await remove(page).click();
		await expect(addRows(page)).toHaveCount(3);
		await expect(line).toHaveCount(0);
	});

	test('undo_with_thirty_shown_is_refused_with_the_thirty_sentence', async ({ page }) => {
		await openThirty(page);
		const gone = THIRTY[3]?.text ?? '';
		await openRow(page, gone);
		await remove(page).click();
		await expect(undo(page)).toBeVisible();
		await openAdd(page, 'future');
		await field(page).fill('서른째 자리를 채운 질문은?');
		await addButton(page).click();
		await expect(row(page, '서른째 자리를 채운 질문은?')).toBeVisible();
		// 더하기가 토스트를 닫아도 된다(명세에 없다). 남아 있으면 되돌리지 않고 까닭을 말한다
		if ((await undo(page).count()) > 0) {
			await undo(page).click();
			await expect(toast(page, COPY.thirty)).toHaveCount(1);
		}
		await expect(page.getByText(gone, { exact: true })).toHaveCount(0);
	});
});

test.describe('adding', () => {
	for (const zone of ZONES) {
		test(`the_add_row_of_${zone}_opens_a_field_there_and_adds_at_the_end_of_that_zone`, async ({ page }) => {
			const api = await openCreate(page);
			await openAdd(page, zone);
			await expect(page.getByRole('radio'), '구역 고르기가 없다').toHaveCount(0);
			await expect(anySheet(page)).toHaveCount(0);
			await field(page).fill('새로 더한 질문은?');
			await addButton(page).click();
			await expect(row(page, '새로 더한 질문은?')).toBeVisible();
			await expect(toast(page, COPY.added)).toHaveCount(1);
			await expect(field(page)).toHaveCount(0);
			const at = { past: 3, present: 5, future: 6 }[zone];
			const order = [...ALL.slice(0, at), '새로 더한 질문은?', ...ALL.slice(at)];
			await expectOrder(page, order);
			expect(await finishCreate(page, api)).toEqual(order);
		});
	}

	test('a_blank_question_shows_the_line_and_cancel_on_an_empty_field_closes_it', async ({ page }) => {
		await openCreate(page);
		await openAdd(page, 'present');
		await addButton(page).click();
		await expect(alertLine(page)).toHaveText(COPY.emptyQuestion);
		await expect(field(page)).toBeVisible();
		await inList(page, '취소').click();
		await expect(field(page)).toHaveCount(0);
		await expect(anySheet(page)).toHaveCount(0);
		await expectOrder(page, ALL);
	});

	test('cancel_on_a_typed_field_asks_like_an_edited_row', async ({ page }) => {
		await openCreate(page);
		await openAdd(page, 'present');
		await field(page).fill('쓰다 만 질문은?');
		await inList(page, '취소').click();
		await inSheet(discard(page), '계속 고치기').click();
		await expect(field(page)).toHaveValue('쓰다 만 질문은?');
		await inList(page, '취소').click();
		await inSheet(discard(page), '버리기').click();
		await expect(field(page)).toHaveCount(0);
		await expectOrder(page, ALL);
	});
});

test.describe('computer', () => {
	test.use(DESKTOP);
	test('dragging_left_with_a_mouse_reveals_nothing_and_the_guide_names_no_finger_gesture', async ({ page }) => {
		await openCreate(page);
		await expect(page.getByText(COPY.guideCreateMouse, { exact: true })).toHaveCount(1);
		await expect(page.getByText(/밀면|길게/)).toHaveCount(0);
		const b = await boxOf(row(page, A.text));
		await page.mouse.move(b.x + b.width * 0.9, b.y + b.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width * 0.1, b.y + b.height / 2, { steps: 12 });
		await expect(remove(page), '끄는 동안').toHaveCount(0);
		await page.mouse.up();
		// 같은 줄 위에서 놓으면 보통 누름이다: 줄이 열린다. 빠지지 않는다
		await expect(field(page)).toHaveValue(A.text);
		await expect(toast(page, COPY.removed)).toHaveCount(0);
	});
});

test('any_removals_with_an_optional_undo_send_the_remaining_questions_in_their_order', async ({ page }) => {
	test.setTimeout(240_000);
	const api = await openCreate(page);
	await fc.assert(
		fc.asyncProperty(
			fc.shuffledSubarray([0, 1, 2, 3, 4, 5], { minLength: 1, maxLength: 5 }),
			fc.boolean(),
			async (picks, back) => {
				setYearEndQuestions(
					api,
					[A, B, C, D, E, F].map((x) => ({ text: x.text, zone: x.zone ?? 'present' }))
				);
				await page.goto('/seasons/new');
				await setCard(page, '연말 회고').click();
				await next(page).click();
				await expect(stepHeading(page, STEP2)).toBeVisible();
				const gone = picks.map((i) => ALL[i] ?? '');
				for (const t of gone) {
					await openRow(page, t);
					await remove(page).click();
					await expect(page.getByText(t, { exact: true })).toHaveCount(0);
				}
				if (back) await undo(page).click();
				const want = ALL.filter((t) => !gone.includes(t) || (back && t === gone.at(-1)));
				await expectOrder(page, want);
				expect(await finishCreate(page, api)).toEqual(want);
			}
		),
		{ numRuns: 6, seed: 737 }
	);
});
