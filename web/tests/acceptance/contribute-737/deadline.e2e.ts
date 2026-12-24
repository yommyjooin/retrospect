// #737 시즌 주인이 "질문 보태기" 마감을 정한다: 만들기 4단계와 시즌 관리. 보탠 질문의 글 고치기 거절.
// 명세: flows 10 "질문 보태기 마감 정하기" 표·상태·경계·시험 1–9, seasons 계약 "보태기 마감 정하기 (#737)", 문구 737-participant-and-delete-copy.md (1-2).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi, q, type FakeApi, type SeedSeason } from '../flow-04/fake-api';
import {
	STEP3,
	createButton,
	lastCreateBody,
	linkCard,
	manageRow,
	next,
	onlyMeCard,
	questionCard,
	setDateTime,
	stepHeading,
	toStep4,
	visibleText
} from '../flow-04/helpers';
import { backButton } from '../create-polish/helpers';
import { calendar, dateRow, dayButton } from '../date-time-desktop/helpers';
import { DESKTOP, alertIn, button, expectNoOldWording, expectNoSideScroll, pressTwice } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 시계는 서울 2026-12-08 10:00, 기본 공개는 12-25(금) 저녁 7시
const UNTIL_REVEAL = '공개될 때까지';
const RANGE_LINE = '지금보다 늦고 공개일보다 늦지 않은 때로 골라 주세요.';
const CHANGED = '질문을 추가할 수 있는 때를 바꿨어요';
const D = '2026-12-24T19:00:00+09:00';
const D_VALUE = /12월 24일 목요일\s*·\s*저녁 7시까지/;
const PUT = 'PUT /seasons/{id}/contribute-closes-at';

/** 고칠 수 있는 "질문 추가하기" 줄(이름이 줄 이름으로 시작하는 단추) */
const row = (p: Page) => p.getByRole('button', { name: /^\s*질문 추가하기/ });
const sheet = (p: Page) => p.getByRole('dialog', { name: '질문 추가하기', exact: true });
const untilReveal = (s: Locator) => s.getByRole('radio', { name: /^공개될 때까지/ });
const pickDate = (s: Locator) => s.getByRole('radio', { name: /^날짜 정하기/ });

async function openRowSheet(page: Page): Promise<Locator> {
	await row(page).click();
	await expect(sheet(page)).toBeVisible();
	return sheet(page);
}

async function choose(page: Page, date: string, time = '19:00'): Promise<Locator> {
	const s = await openRowSheet(page);
	await pickDate(s).click();
	await setDateTime(s, date, time);
	await button(s, '저장').click();
	return s;
}

test.describe('step 4 of creating a season', () => {
	const openStep4 = async (page: Page): Promise<FakeApi> => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page);
		return api;
	};
	const closes = (api: FakeApi) =>
		(lastCreateBody(api) as unknown as { contribute_closes_at?: string | null }).contribute_closes_at;

	test('untouched_row_says_until_reveal_and_create_sends_no_deadline', async ({ page }) => {
		const api = await openStep4(page);
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await createButton(page).click();
		await expect.poll(() => api.created).toBe(1);
		expect(closes(api) ?? null).toBeNull();
	});

	test('only_me_hides_the_row_and_sends_no_deadline_and_link_brings_the_value_back', async ({ page }) => {
		const api = await openStep4(page);
		await expect(await choose(page, '2026-12-24')).toHaveCount(0);
		await expect(row(page)).toContainText(D_VALUE);
		await onlyMeCard(page).click();
		await expect(row(page)).toHaveCount(0);
		await linkCard(page).click();
		await expect(row(page)).toContainText(D_VALUE);
		await onlyMeCard(page).click();
		await createButton(page).click();
		await expect.poll(() => api.created).toBe(1);
		expect(lastCreateBody(api).visibility).toBe('private');
		expect(lastCreateBody(api)).not.toHaveProperty('contribute_closes_at');
	});

	test('a_day_before_reveal_is_sent_as_that_instant', async ({ page }) => {
		const api = await openStep4(page);
		await expect(await choose(page, '2026-12-24')).toHaveCount(0);
		await expect(row(page)).toContainText(D_VALUE);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
		await createButton(page).click();
		await expect.poll(() => api.created).toBe(1);
		expect(Date.parse(closes(api) ?? '')).toBe(Date.parse(D));
	});

	test('moving_reveal_before_the_chosen_deadline_returns_the_row_to_until_reveal', async ({ page }) => {
		const api = await openStep4(page);
		await expect(await choose(page, '2026-12-24')).toHaveCount(0);
		await backButton(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await setDateTime(page, '2026-12-23', '19:00');
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await createButton(page).click();
		await expect.poll(() => api.created).toBe(1);
		expect(closes(api) ?? null).toBeNull();
	});

	test('choosing_the_reveal_instant_then_postponing_reveal_stays_until_reveal', async ({ page }) => {
		const api = await openStep4(page);
		const s = await openRowSheet(page);
		await pickDate(s).click(); // 처음 값은 공개일과 공개 시각
		await button(s, '저장').click();
		await expect(s).toHaveCount(0);
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await backButton(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await setDateTime(page, '2026-12-30', '19:00');
		await next(page).click();
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await createButton(page).click();
		await expect.poll(() => api.created).toBe(1);
		expect(closes(api) ?? null).toBeNull();
	});

	test('a_deadline_that_passed_while_waiting_keeps_step_4_with_one_line', async ({ page }) => {
		const api = await openStep4(page);
		await expect(await choose(page, '2026-12-24')).toHaveCount(0);
		api.on('POST /seasons', () => ({ status: 400, body: { error: 'invalid_contribute_closes_at' } }));
		await createButton(page).click();
		await expect(page.getByText(RANGE_LINE, { exact: true })).toBeVisible();
		await expect(linkCard(page)).toBeVisible();
		await expect(row(page)).toContainText(D_VALUE);
	});
});

test('create_step_4_and_its_sheet_never_use_the_old_wording', async ({ page }) => {
	await installApi(page, { loggedIn: true });
	await toStep4(page);
	await expect(row(page)).toBeVisible();
	await expectNoOldWording(page, '만들기 4단계');
	const s = await openRowSheet(page);
	await pickDate(s).click();
	await setDateTime(s, '2026-12-26', '19:00');
	await button(s, '저장').click();
	await expect(s.getByText(RANGE_LINE, { exact: true })).toBeVisible();
	await expectNoOldWording(page, '만들기 4단계 시트');
});

test.describe('season manage', () => {
	const openManage = async (page: Page, seed: SeedSeason): Promise<FakeApi> => {
		const api = await installApi(page, { loggedIn: true, seasons: [seed] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		return api;
	};

	test('row_sits_between_reveal_date_and_reveal_question', async ({ page }) => {
		await openManage(page, {});
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		const y = async (l: Locator) => (await l.boundingBox())?.y ?? NaN;
		expect(await y(row(page))).toBeGreaterThan(await y(manageRow(page, '공개일')));
		expect(await y(row(page))).toBeLessThan(await y(manageRow(page, '공개일 질문')));
	});

	test('manage_row_sheet_and_toast_never_use_the_old_wording', async ({ page }) => {
		await openManage(page, { contributeDeadline: D });
		await expect(row(page)).toBeVisible();
		await expectNoOldWording(page, '시즌 관리');
		const s = await openRowSheet(page);
		await expect(s.getByText('함께하는 사람이 질문을 추가할 수 있는 때예요.', { exact: true })).toBeVisible();
		await expectNoOldWording(page, '시즌 관리 시트');
		await untilReveal(s).click();
		await button(s, '저장').click();
		await expect(page.getByRole('status').filter({ hasText: CHANGED })).toBeVisible();
		await expectNoOldWording(page, '시즌 관리 토스트');
	});

	test('until_reveal_replaces_a_chosen_deadline_with_one_null_request', async ({ page }) => {
		const api = await openManage(page, { contributeDeadline: D });
		await expect(row(page)).toContainText(D_VALUE);
		const s = await openRowSheet(page);
		await expect(pickDate(s)).toBeChecked();
		await untilReveal(s).click();
		await button(s, '저장').click();
		await expect(s).toHaveCount(0);
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await expect(page.getByRole('status').filter({ hasText: CHANGED })).toBeVisible();
		expect(api.callsTo(PUT).map((c) => c.body)).toEqual([{ contribute_closes_at: null }]);
	});

	test('a_passed_deadline_can_be_moved_later_with_one_request', async ({ page }) => {
		const api = await openManage(page, { contributeDeadline: '2026-12-07T19:00:00+09:00' });
		await expect(row(page)).toContainText('12월 7일');
		await expect(await choose(page, '2026-12-24')).toHaveCount(0);
		await expect(row(page)).toContainText(D_VALUE);
		const bodies = api.callsTo(PUT).map((c) => c.body as Record<string, string>);
		expect(bodies).toHaveLength(1);
		expect(Object.keys(bodies[0] ?? {})).toEqual(['contribute_closes_at']);
		expect(Date.parse(bodies[0]?.['contribute_closes_at'] ?? '')).toBe(Date.parse(D));
	});

	for (const [id, contributeDeadline] of [
		['until_reveal', null],
		['a_date', D]
	] as const) {
		test(`saving_without_a_change_from_${id}_closes_the_sheet_without_a_request`, async ({ page }) => {
			const api = await openManage(page, { contributeDeadline });
			const s = await openRowSheet(page);
			await button(s, '저장').click();
			await expect(s).toHaveCount(0);
			expect(api.callsTo(PUT)).toHaveLength(0);
		});
	}

	const locked: { id: string; seed: SeedSeason }[] = [
		{ id: 'closed', seed: { closed: true, others: ['귤껍질'] } },
		{ id: 'revealed', seed: { revealAt: '2026-12-01T19:00:00+09:00', others: ['귤껍질'] } }
	];
	for (const { id, seed } of locked) {
		test(`${id}_season_shows_only_the_value_not_a_button`, async ({ page }) => {
			await openManage(page, seed);
			await expect(page.getByText('질문 추가하기', { exact: true })).toBeVisible();
			await expect(page.getByText(UNTIL_REVEAL, { exact: true })).toBeVisible();
			await expect(row(page)).toHaveCount(0);
		});
	}

	test('only_me_season_has_no_row_and_changing_to_link_brings_it', async ({ page }) => {
		await openManage(page, { visibility: 'private' });
		await expect(manageRow(page, '누가')).toBeVisible();
		await expect(page.getByText('질문 추가하기', { exact: true })).toHaveCount(0);
		await manageRow(page, '누가').click();
		const who = page.getByRole('dialog');
		await who.getByRole('radio', { name: /^링크가 있는 사람/ }).click();
		await button(who, '저장').click();
		await expect(row(page)).toBeVisible();
	});

	const outside = [
		{ id: 'the_past', date: '2026-12-08', time: '09:59' },
		{ id: 'one_minute_after_reveal', date: '2026-12-25', time: '19:01' }
	];
	for (const { id, date, time } of outside) {
		test(`choosing_${id}_shows_the_range_line_and_sends_nothing`, async ({ page }) => {
			const api = await openManage(page, {});
			const s = await choose(page, date, time);
			await expect(s.getByText(RANGE_LINE, { exact: true })).toBeVisible();
			await expect(s).toBeVisible();
			expect(api.callsTo(PUT)).toHaveLength(0);
		});
	}

	test('changing_reveal_earlier_shows_until_reveal_and_later_shows_the_chosen_date_again', async ({ page }) => {
		await openManage(page, { contributeDeadline: D });
		const moveReveal = async (date: string) => {
			await manageRow(page, '공개일').click();
			const s = page.getByRole('dialog');
			await setDateTime(s, date, '19:00');
			await button(s, '저장').click();
			await expect(s).toHaveCount(0);
		};
		await moveReveal('2026-12-20');
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		await moveReveal('2026-12-27');
		await expect(row(page)).toContainText(D_VALUE);
	});

	test('a_season_closed_on_another_device_refuses_in_the_sheet_and_locks_the_row', async ({ page }) => {
		const api = await openManage(page, { others: ['귤껍질'] });
		const s = await openRowSheet(page);
		await pickDate(s).click();
		await setDateTime(s, '2026-12-24', '19:00');
		api.season.closed = true;
		await button(s, '저장').click();
		await expect(alertIn(s)).toHaveCount(1);
		await page.keyboard.press('Escape');
		await expect(s).toHaveCount(0);
		await expect(row(page)).toHaveCount(0);
		await expect(page.getByText('질문 추가하기', { exact: true })).toBeVisible();
	});

	test('a_failed_save_keeps_the_sheet_and_the_chosen_card', async ({ page }) => {
		const api = await openManage(page, { contributeDeadline: D });
		api.on(PUT, () => ({ status: 503, body: { error: 'unavailable' } }));
		const s = await openRowSheet(page);
		await untilReveal(s).click();
		await button(s, '저장').click();
		await expect(alertIn(s)).toHaveCount(1);
		await expect(untilReveal(s)).toBeChecked();
	});

	test('saving_twice_sends_one_request', async ({ page }) => {
		const api = await openManage(page, { contributeDeadline: D });
		api.on(PUT, (c, a) => ({ ...a.defaultReply(c), delayMs: 400 }));
		const s = await openRowSheet(page);
		await untilReveal(s).click();
		await pressTwice(page, button(s, '저장'), 'tap');
		await expect(s).toHaveCount(0);
		await expect(row(page)).toContainText(UNTIL_REVEAL);
		expect(api.callsTo(PUT)).toHaveLength(1);
	});

	test.describe('device outside Seoul', () => {
		test.use({ timezoneId: 'America/Los_Angeles' });
		test('row_and_sheet_use_seoul_time_and_the_same_instant_is_sent', async ({ page }) => {
			const api = await openManage(page, { contributeDeadline: D });
			await expect(row(page)).toContainText(D_VALUE);
			const s = await openRowSheet(page);
			await expect(s.getByText(/12월 24일/).first()).toBeVisible();
			await expect(s.getByText(/저녁 7시/).first()).toBeVisible();
			await setDateTime(s, '2026-12-23', '19:00');
			await button(s, '저장').click();
			await expect(row(page)).toContainText(/12월 23일 수요일\s*·\s*저녁 7시까지/);
			const body = api.callsTo(PUT)[0]?.body as { contribute_closes_at?: string } | undefined;
			expect(Date.parse(body?.contribute_closes_at ?? '')).toBe(Date.parse('2026-12-23T19:00:00+09:00'));
		});
	});

	test.describe('computer', () => {
		test.use(DESKTOP);
		test('a_date_is_chosen_with_the_calendar_at_width_1280', async ({ page }) => {
			const api = await openManage(page, {});
			const s = await openRowSheet(page);
			await pickDate(s).click();
			// 처음 값은 공개일과 공개 시각
			await expect(dateRow(s)).toContainText('12월 25일');
			await dateRow(s).click();
			await dayButton(calendar(page), '2026-12-24').click();
			await expect(dateRow(s)).toContainText('12월 24일');
			await expectNoSideScroll(page);
			await button(s, '저장').click();
			await expect(row(page)).toContainText(D_VALUE);
			expect(api.callsTo(PUT)).toHaveLength(1);
		});
	});

	test('owner_editing_the_text_of_a_contributed_question_is_refused_without_breaking_the_screen', async ({ page }) => {
		// 시즌 주인 화면은 지금 그대로다(범위 밖). 서버의 409 question_locked에서 화면이 무너지지 않는지만 본다
		const added = q('귤껍질의 새 질문은?', 'present', { added_by_nickname: '귤껍질' });
		const api = await openManage(page, { others: ['귤껍질'], questions: [q('주인 질문은?', 'past'), added] });
		await manageRow(page, '질문').click();
		await questionCard(page, added.text).click();
		const s = page.getByRole('dialog');
		await expect(s).toBeVisible();
		const text = s.locator('textarea:not([readonly]):not([disabled])');
		// 글 칸이 처음부터 잠긴 구현도 받는다. 그때는 보낼 글이 없다
		if ((await text.count()) > 0) {
			await text.fill('주인이 바꾼 글은?');
			await button(s, '저장').click();
			await expect.poll(() => api.callsTo('PATCH /seasons/{id}/questions/{qid}').length).toBe(1);
			await expect(alertIn(s)).toHaveCount(1);
		}
		await expect(s).toBeVisible();
		expect(api.season.questions.find((x) => x.id === added.id)?.text).toBe(added.text);
		expect(await visibleText(page)).not.toMatch(/\bnull\b|\bundefined\b/);
	});
});
