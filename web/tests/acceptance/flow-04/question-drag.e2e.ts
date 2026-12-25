// 시즌 주인 "질문 목록"의 순서: 길게 눌러 끌기(손가락·펜), "위로·아래로 옮기기"(마우스·키보드·스크린리더), 고친 열린 줄에서 옮기기.
// 명세: flows 10 "질문 목록 (12-24 #737 안 A)"의 "길게 눌러 끌기"·"고친 열린 줄에서 옮기기" 표, "밀기"의 마우스 줄, "포커스와 키보드" 5,
// 시험 6–18, flows 05 "끌어 놓은 순서는 그대로 저장되고 참여자도 그 순서로 본다", seasons 계약 #295 {zone_index}.
// 앞 판(≡ 손잡이 #674, 편집 모드 #675)은 덮였다. 없앤 시험과 이유는 README "#737 시즌 주인의 질문 목록".
import { expect, test, type Page } from '@playwright/test';
import type { FakeApi, Reply } from './fake-api';
import { beforeOf, createButton, lastCreateBody, next, seasonNameField, STEP3, stepHeading } from './helpers';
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
	LONG,
	PAST_REVEAL_AT,
	REVEALED_AT,
	WHERE,
	alertLine,
	anySheet,
	anySwiped,
	bodies,
	boxOf,
	centered,
	drag,
	expectOrder,
	field,
	fold,
	frames,
	inList,
	inSheet,
	motionDone,
	mouseDrag,
	open,
	openCreate,
	openManage,
	openRow,
	patches,
	row,
	save,
	savedOrder,
	sheet,
	swipe,
	toast,
	touch,
	twoFingerDrag,
	watchAbove,
	writes,
	zoneRadio,
	type Where
} from './question-list';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const PATCH = 'PATCH /seasons/{id}/questions/{qid}';
const up = (p: Page) => inList(p, COPY.up);
const down = (p: Page) => inList(p, COPY.down);
const FAIL: Reply = { status: 503, body: { error: 'unavailable' } };
/** 첫 요청만 실패시킨다 */
const failOnce = (api: FakeApi, match: (body: object) => boolean = () => true) => {
	let failed = false;
	api.on(PATCH, (c) => {
		if (failed || !match((c.body ?? {}))) return undefined;
		failed = true;
		return FAIL;
	});
};
/** 열 때까지 답을 붙잡는다 */
function gate(api: FakeApi, key: string): () => void {
	let release = () => {};
	const opened = new Promise<void>((r) => (release = r));
	api.on(key, async (c, a) => {
		await opened;
		return a.defaultReply(c);
	});
	return release;
}
/** 만들기를 끝까지 가서 보낸 공개 전 질문의 [글, 구역] */
async function finishCreate(page: Page, api: FakeApi): Promise<[string, string][]> {
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
	await seasonNameField(page).fill('우리 연말');
	await next(page).click();
	await createButton(page).click();
	await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
	return beforeOf(lastCreateBody(api)).map((x) => [x.text, x.zone ?? 'present']);
}
/** 저장된 차례: 만들기는 만들기 요청, 관리는 가짜 서버 */
const stored = async (page: Page, api: FakeApi, where: Where) =>
	where === 'create' ? (await finishCreate(page, api)).map(([t]) => t) : savedOrder(api);

const MOVED = [B, C, A, D, E, F].map((x) => x.text);

for (const where of WHERE) {
	test.describe(`${where}: finger drag`, () => {
		test.skip(({ browserName }) => browserName !== 'chromium', CHROMIUM_TOUCH);

		test(`${where}_long_press_then_drag_moves_the_row_and_stores_the_order`, async ({ page }) => {
			const api = await open(page, where);
			await drag(page, A.text, 'after', C.text);
			await expectOrder(page, MOVED);
			await expect(fold(page), '끌기는 줄을 열지 않는다').toHaveCount(0);
			if (where === 'manage') {
				await expect.poll(() => bodies(patches(api))).toEqual([{ zone_index: 3 }]);
				expect(patches(api)[0]?.path).toBe(`/seasons/${api.season.id}/questions/${A.id}`);
			}
			expect(await stored(page, api, where)).toEqual(MOVED);
		});

		test(`${where}_a_drag_into_another_zone_stops_at_the_end_of_its_own_zone`, async ({ page }) => {
			const api = await open(page, where);
			await drag(page, A.text, 'after', F.text);
			await expectOrder(page, MOVED);
			if (where === 'create') {
				expect((await finishCreate(page, api)).find(([t]) => t === A.text)?.[1]).toBe('past');
				return;
			}
			await expect.poll(() => bodies(patches(api))).toEqual([{ zone_index: 3 }]);
			expect(api.season.questions.find((x) => x.id === A.id)?.zone).toBe('past');
		});

		test(`${where}_a_drag_up_into_another_zone_stops_at_the_first_place_of_its_own_zone`, async ({ page }) => {
			await open(page, where);
			await drag(page, E.text, 'before', A.text);
			await expectOrder(page, [A, B, C, E, D, F].map((x) => x.text));
		});

		test(`${where}_a_short_press_opens_the_row_and_a_long_press_without_moving_does_not`, async ({ page }) => {
			const api = await open(page, where);
			await touch(page, row(page, A.text), { holdMs: LONG });
			await frames(page);
			await expect(fold(page), '문턱을 넘겨 누르고 제자리에 놓음: 열리지 않는다').toHaveCount(0);
			await expectOrder(page, ALL);
			await touch(page, row(page, A.text), { holdMs: 60 });
			await expect(field(page)).toHaveValue(A.text);
			expect(writes(api)).toHaveLength(0);
		});

		test(`${where}_moving_before_the_long_press_threshold_does_not_lift_the_row`, async ({ page }) => {
			const api = await open(page, where);
			await drag(page, A.text, 'after', C.text, { holdMs: 0 });
			await frames(page);
			await expectOrder(page, ALL, '문턱 전에 세로로 움직이면 스크롤이다');
			await expect(fold(page)).toHaveCount(0);
			expect(writes(api)).toHaveLength(0);
		});

		test(`${where}_dropping_at_the_same_place_or_losing_the_finger_changes_nothing`, async ({ page }) => {
			const api = await open(page, where);
			const b = await centered(page, row(page, B.text));
			await touch(page, row(page, B.text), { holdMs: LONG, to: { y: b.y + b.height / 2 + 3 } });
			await drag(page, A.text, 'after', C.text, { cancel: true });
			await frames(page);
			await expectOrder(page, ALL, '손을 떼지 못하고 끊기면 원래 자리다');
			expect(writes(api)).toHaveLength(0);
		});

		test(`${where}_with_an_edited_open_row_no_other_row_can_be_lifted`, async ({ page }) => {
			const api = await open(page, where);
			await openRow(page, D.text);
			await field(page).fill('고치는 중인 글은?');
			await drag(page, A.text, 'after', C.text);
			await frames(page);
			await expectOrder(page, [A, B, C].map((x) => x.text));
			await expect(field(page)).toHaveValue('고치는 중인 글은?');
			expect(writes(api)).toHaveLength(0);
		});
	});

	test.describe(`${where}: mouse`, () => {
		test(`${where}_holding_and_dragging_with_a_mouse_never_moves_a_row`, async ({ page }) => {
			const api = await open(page, where);
			const h = (await boxOf(row(page, C.text))).y - (await boxOf(row(page, A.text))).y;
			await mouseDrag(page, A.text, { dy: h, holdMs: 1000 });
			await frames(page);
			await expectOrder(page, ALL);
			expect(writes(api)).toHaveLength(0);
			expect(await stored(page, api, where)).toEqual(ALL);
		});

		test(`${where}_a_long_mouse_press_released_on_the_same_row_opens_it`, async ({ page }) => {
			await open(page, where);
			await mouseDrag(page, A.text, { holdMs: LONG });
			await expect(field(page)).toHaveValue(A.text);
		});

		test(`${where}_move_down_in_the_open_row_moves_it_one_place_and_keeps_it_open`, async ({ page }) => {
			const api = await open(page, where);
			await openRow(page, A.text);
			await down(page).click();
			await expectOrder(page, [B, A, C, D, E, F].map((x) => x.text));
			await expect(field(page)).toHaveValue(A.text);
			await expect(anySheet(page)).toHaveCount(0);
			await expect(toast(page, COPY.moved(A.text, 1, 2)), '옮김 알림').toHaveCount(1);
			if (where === 'manage') expect(bodies(patches(api))).toEqual([{ zone_index: 2 }]);
			else expect(writes(api)).toHaveLength(0);
		});
	});

	test.describe(`${where}: move buttons`, () => {
		test(`${where}_first_row_has_no_up_last_row_has_no_down_and_a_lone_row_has_neither`, async ({ page }) => {
			await open(page, where);
			for (const [text, hasUp, hasDown] of [
				[A.text, 0, 1],
				[B.text, 1, 1],
				[C.text, 1, 0],
				[F.text, 0, 0]
			] as const) {
				await openRow(page, text);
				await expect(up(page), `${text}: 위로`).toHaveCount(hasUp);
				await expect(down(page), `${text}: 아래로`).toHaveCount(hasDown);
				await fold(page).click();
				await expect(row(page, text)).toBeVisible();
			}
		});

		test(`${where}_by_keyboard_focus_stays_on_the_move_button_and_goes_to_the_other_one_at_the_end`, async ({
			page
		}) => {
			const api = await open(page, where);
			await row(page, A.text).focus();
			await page.keyboard.press('Enter');
			await expect(field(page)).toBeFocused();
			await down(page).focus();
			await page.keyboard.press('Enter');
			await expectOrder(page, [B, A, C].map((x) => x.text));
			await expect(down(page), '누른 단추에 남는다').toBeFocused();
			await expect(toast(page, COPY.moved(A.text, 1, 2))).toHaveCount(1);
			await page.keyboard.press('Enter');
			await expectOrder(page, [B, C, A].map((x) => x.text));
			await expect(down(page)).toHaveCount(0);
			await expect(up(page), '끝 자리: 남은 옮기기 단추').toBeFocused();
			if (where === 'manage') expect(bodies(patches(api))).toEqual([{ zone_index: 2 }, { zone_index: 3 }]);
		});

		test(`${where}_folding_after_a_move_discards_the_text_and_the_zone_but_not_the_order`, async ({ page }) => {
			const api = await open(page, where);
			await openRow(page, A.text);
			await field(page).fill('버릴 글은?');
			await zoneRadio(page, 'future').check({ force: true });
			await down(page).click();
			await expect(field(page)).toHaveValue('버릴 글은?');
			await expect(zoneRadio(page, 'future'), '고른 구역도 그대로').toBeChecked();
			await expect(anySheet(page)).toHaveCount(0);
			await expect(toast(page, '1번째에서 2번째로 옮겼어요'), '옮김을 알린다').toHaveCount(1);
			await fold(page).click();
			await inSheet(sheet(page, COPY.discardTitle), '버리기').click();
			const order = [B, A, C, D, E, F].map((x) => x.text);
			await expectOrder(page, order);
			await expect(page.getByText('버릴 글은?')).toHaveCount(0);
			if (where === 'manage') expect(bodies(patches(api))).toEqual([{ zone_index: 2 }]);
			expect(await stored(page, api, where)).toEqual(order);
		});
	});
}

test.describe('manage: moving an edited open row', () => {
	test('move_sends_only_zone_index_keeps_the_typed_text_and_save_then_sends_only_text', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await field(page).fill('고친 첫 질문은?');
		await down(page).click();
		await expect.poll(() => bodies(patches(api))).toEqual([{ zone_index: 2 }]);
		await expect(toast(page, '2번째로 옮겼어요')).toHaveCount(1);
		await expect(field(page), '응답의 저장된 글로 덮지 않는다').toHaveValue('고친 첫 질문은?');
		await expect(anySheet(page)).toHaveCount(0);
		await save(page).click();
		await expect(row(page, '고친 첫 질문은?')).toBeFocused();
		expect(bodies(patches(api))).toEqual([{ zone_index: 2 }, { text: '고친 첫 질문은?' }]);
		await expectOrder(page, [B.text, '고친 첫 질문은?', C.text]);
	});

	test('a_failed_move_returns_the_row_and_keeps_it_open_with_the_typed_text', async ({ page }) => {
		const api = await openManage(page);
		failOnce(api);
		await openRow(page, A.text);
		await field(page).fill('고친 첫 질문은?');
		await down(page).click();
		await expect(toast(page, COPY.moveFailed)).toHaveCount(1);
		await expectOrder(page, ['고친 첫 질문은?', B.text, C.text]);
		await expect(field(page)).toHaveValue('고친 첫 질문은?');
		expect(savedOrder(api)).toEqual(ALL);
		// 다시 누르면 된다
		await down(page).click();
		await expectOrder(page, [B.text, '고친 첫 질문은?', C.text]);
	});

	test('a_failed_save_after_a_move_keeps_the_new_place_and_save_works_again', async ({ page }) => {
		const api = await openManage(page);
		failOnce(api, (b) => 'text' in b);
		await openRow(page, A.text);
		await field(page).fill('고친 첫 질문은?');
		await down(page).click();
		await expect(toast(page, '2번째로 옮겼어요')).toHaveCount(1);
		await save(page).click();
		await expect(alertLine(page)).toHaveText(COPY.saveFailed);
		await expect(field(page)).toHaveValue('고친 첫 질문은?');
		await expectOrder(page, [B.text, '고친 첫 질문은?', C.text]);
		await save(page).click();
		await expect(row(page, '고친 첫 질문은?')).toBeVisible();
		await expect(alertLine(page)).toHaveCount(0);
		expect(bodies(patches(api))).toEqual([
			{ zone_index: 2 },
			{ text: '고친 첫 질문은?' },
			{ text: '고친 첫 질문은?' }
		]);
		expect(savedOrder(api).slice(0, 3)).toEqual([B.text, '고친 첫 질문은?', C.text]);
	});

	test('move_down_pressed_twice_while_the_first_request_waits_sends_one_request', async ({ page }) => {
		const api = await openManage(page);
		const release = gate(api, PATCH);
		await openRow(page, A.text);
		await down(page).focus();
		await page.keyboard.press('Enter');
		await expect.poll(() => patches(api).length).toBe(1);
		await expect(down(page), '요청 중에도 포커스가 그 단추에 남는다').toBeFocused();
		await expect(toast(page, '옮겼어요'), '성공한 뒤 알린다').toHaveCount(0);
		await page.keyboard.press('Enter');
		await frames(page);
		release();
		await expect(toast(page, '2번째로 옮겼어요')).toHaveCount(1);
		expect(bodies(patches(api))).toEqual([{ zone_index: 2 }]);
	});

	for (const [error, line] of [
		['season_revealed', COPY.lockedRevealed],
		['season_closed', COPY.lockedClosed]
	] as const) {
		test(`a_move_refused_by_${error}_returns_the_row_and_says_why_once`, async ({ page }) => {
			const api = await openManage(page);
			await openRow(page, A.text);
			if (error === 'season_closed') api.season.closed = true;
			else api.season.reveal_at = '2026-12-08T09:59:00+09:00';
			await down(page).click();
			await expect.poll(() => patches(api).length).toBe(1);
			await expect(page.getByText(line, { exact: true })).toHaveCount(1);
			await expectOrder(page, ALL);
			await expect(page.getByText(COPY.addRefused)).toHaveCount(0);
		});
	}
});

test.describe('manage: finger drag and the server', () => {
	test.skip(({ browserName }) => browserName !== 'chromium', CHROMIUM_TOUCH);

	for (const motion of ['no-preference', 'reduce'] as const) {
		for (const result of ['fails', 'succeeds'] as const) {
			test(`a_dragged_row_stays_at_the_dropped_place_until_the_answer_and_then_${result}__motion_${motion}`, async ({
				page
			}) => {
				await page.emulateMedia({ reducedMotion: motion });
				const api = await openManage(page);
				let release = () => {};
				const opened = new Promise<void>((r) => (release = r));
				api.on(PATCH, async (c, a) => {
					await opened;
					return result === 'fails' ? FAIL : a.defaultReply(c);
				});
				await drag(page, A.text, 'after', C.text);
				await expect.poll(() => bodies(patches(api))).toEqual([{ zone_index: 3 }]);
				// 놓은 뒤의 움직임이 다 끝난 뒤에도 놓은 자리다(움직이는 중에 재면 돌아가는 줄도 맞아 보인다)
				await motionDone(page);
				const stop = await watchAbove(page, C.text, A.text);
				await frames(page, 30);
				if (result === 'succeeds') {
					release();
					await expect.poll(() => savedOrder(api)).toEqual(MOVED);
					await frames(page, 10);
					await motionDone(page);
				}
				const seen = await stop();
				expect(seen.length).toBeGreaterThan(20);
				expect(seen, '한 번도 원래 자리로 가지 않는다').not.toContain(false);
				if (result === 'fails') {
					release();
					await expect(toast(page, COPY.moveFailed)).toHaveCount(1);
					await motionDone(page);
				}
				await expectOrder(page, result === 'fails' ? ALL : MOVED);
				expect(patches(api)).toHaveLength(1);
			});
		}
	}

	for (const kind of ['long_press_and_drag', 'swipe', 'tap'] as const) {
		test(`a_second_finger_on_another_row_is_ignored_while_the_first_row_is_held__${kind}`, async ({ page }) => {
			const api = await openManage(page);
			await twoFingerDrag(page, { text: A.text, after: C.text }, { text: D.text, kind }, async () => {
				await frames(page, 20);
				expect(writes(api), '둘째 손가락을 떼도 든 줄이 놓이지 않는다').toHaveLength(0);
				await expect(fold(page)).toHaveCount(0);
				await expect(anySwiped(page)).toHaveCount(0);
			});
			await expect.poll(() => savedOrder(api)).toEqual(MOVED);
			await expectOrder(page, MOVED);
			await frames(page, 20);
			await expect(fold(page)).toHaveCount(0);
			await expect(anySheet(page)).toHaveCount(0);
			expect(patches(api).map((c) => [c.path, c.body])).toEqual([
				[`/seasons/${api.season.id}/questions/${A.id}`, { zone_index: 3 }]
			]);
		});
	}

	test('while_a_move_request_waits_other_rows_cannot_be_swiped_or_dragged', async ({ page }) => {
		const api = await openManage(page);
		const release = gate(api, PATCH);
		await drag(page, A.text, 'after', C.text);
		await expect.poll(() => patches(api).length).toBe(1);
		await swipe(page, D.text, 0.7);
		await drag(page, D.text, 'after', E.text);
		await frames(page);
		await expect(anySheet(page)).toHaveCount(0);
		release();
		await expect.poll(() => savedOrder(api)).toEqual(MOVED);
		await expectOrder(page, MOVED);
		expect(writes(api)).toHaveLength(1);
		// 응답 뒤에는 다시 된다
		await expect(async () => {
			await drag(page, D.text, 'after', E.text);
			await expect.poll(() => patches(api).length, { timeout: 1000 }).toBe(2);
		}).toPass({ timeout: 8000 });
	});

	test('answered_and_contributed_questions_can_be_dragged_and_the_archived_one_cannot', async ({ page }) => {
		const mine = { ...D };
		const added = { ...F, zone: 'present' as const };
		const api = await openManage(page, { questions: [A, B, G, mine, added].map((x) => ({ ...x })) });
		await drag(page, B.text, 'before', A.text);
		await expect.poll(() => bodies(patches(api))).toEqual([{ zone_index: 1 }]);
		await expectOrder(page, [B, A, mine, added].map((x) => x.text));
		await drag(page, added.text, 'before', mine.text);
		await expect.poll(() => patches(api).length).toBe(2);
		await expectOrder(page, [B, A, added, mine].map((x) => x.text));
		await touch(page, page.getByText(G.text, { exact: true }), { holdMs: LONG, to: { y: 200 } });
		await frames(page);
		expect(patches(api)).toHaveLength(2);
	});

	for (const [id, seed] of [
		['after_reveal', { revealAt: REVEALED_AT }],
		['closed', { closed: true }],
		['past_season', { revealAt: PAST_REVEAL_AT }]
	] as const) {
		test(`a_long_press_lifts_nothing_and_there_are_no_move_buttons__${id}`, async ({ page }) => {
			const api = await openManage(page, seed);
			await drag(page, A.text, 'after', C.text);
			await frames(page);
			await expectOrder(page, ALL);
			await openRow(page, B.text);
			await expect(up(page)).toHaveCount(0);
			await expect(down(page)).toHaveCount(0);
			expect(writes(api)).toHaveLength(0);
		});
	}
});

test('the_order_set_by_the_owner_is_kept_after_reopening_and_is_what_participants_get', async ({ page }) => {
	const api = await openManage(page);
	await openRow(page, B.text);
	await up(page).click();
	const order = [B, A, C, D, E, F].map((x) => x.text);
	await expectOrder(page, order);
	await expect.poll(() => savedOrder(api)).toEqual(order);
	const seen = api.inviteSeason(api.season).questions.filter((x) => x.answer_phase === 'before_reveal');
	expect(seen.map((x) => x.text)).toEqual(order);
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await page.getByRole('button', { name: /^질문(?!\s*추가하기)/ }).click();
	await expectOrder(page, order);
});

test.describe('computer', () => {
	test.use(DESKTOP);
	test('create_on_a_computer_moves_with_the_buttons_and_sends_the_new_order', async ({ page }) => {
		const api = await openCreate(page);
		await openRow(page, E.text);
		await up(page).click();
		await fold(page).click();
		const order = [A, B, C, E, D, F].map((x) => x.text);
		await expectOrder(page, order);
		expect((await finishCreate(page, api)).map(([t]) => t)).toEqual(order);
	});
});
