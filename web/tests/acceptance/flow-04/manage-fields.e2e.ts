// 시즌 관리(/i/{code}/manage)의 칸 고치기(#194): 시즌 이름 고치기, 지난 시즌으로 넘어가는 날(전환일), 질문 더하기.
// 명세: flows 10-B 표(이름·전환일·질문 다듬기의 공개 전/후·지난 시즌·닫힌 시즌 칸), 9 "전환"·Q9-1(공개일 + 1–90일, 넘어간 뒤 안 됨),
// 6 "공개일 바꾸기"(전환일 다시 계산), 5 확정 표(30개·200자·구역·Q5-11 주인은 보태기 마감 뒤에도 더함, Q5-17 같은 글), 0-2,
// 시안 flow-04 C-1·C-6·C-10·C-11·"문구", seasons 계약 #172(SeasonDetail past_season_at·contribute_closes_at, PUT reveal-at),
// #280(PATCH /seasons/{id} {title}, POST /seasons/{id}/questions), #295(질문 더하기 zone), #330(PUT /seasons/{id}/past-season-at, Q-330a).
// 요청 본문은 그 일에 필요한 키만 보낸다(이름은 title, 전환일은 past_season_at, 더하기는 text·zone).
// 문구는 대부분 추천이라 구조(대화 상자, 버튼 이름, role=alert·status, 요청)로 본다. 정한 문구만 글자로 본다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi, q, type FakeApi, type SeedSeason } from './fake-api';
import {
	THIRTY_LINE,
	addQuestion,
	addQuestionButton,
	anyStatusText,
	dialog,
	manageRow,
	questionCard,
	setDateTime
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 공개 후, 아직 지난 시즌 전(전환 = 12-15 19:00, 지금 = 12-08 10:00) */
const REVEALED_AT = '2026-12-01T19:00:00+09:00';
/** 지난 시즌: 공개 11-01, 전환 11-15(기본 + 14일)이 지금(12-08)보다 앞 */
const LONG_AGO_REVEAL = '2026-11-01T19:00:00+09:00';

async function openManage(page: Page, seed: SeedSeason): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, seasons: [seed] });
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	return api;
}

const saveIn = (sheet: Locator) => sheet.getByRole('button', { name: '저장', exact: true });
const alertIn = (scope: Page | Locator) => scope.getByRole('alert').filter({ hasText: /\S/ });
const chars = (s: string) => [...s].length;

/** 이름 고치기 요청 본문들(계약 #280 PATCH /seasons/{id}) */
const patchBodies = (api: FakeApi) =>
	api.callsTo('PATCH /seasons/{id}').map((c) => (c.body ?? {}) as Record<string, unknown>);

// --- 시즌 이름 고치기 (시안 C-6, flows 10-B "시즌 이름 고치기", Q10-14·Q10-15) ---

test.describe('renaming the season', () => {
	async function openTitleSheet(page: Page): Promise<{ sheet: Locator; field: Locator }> {
		await manageRow(page, '시즌 이름').click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		const field = sheet.getByRole('textbox');
		await expect(field).toHaveCount(1);
		return { sheet, field };
	}

	test('rename_sheet_starts_with_the_full_current_name', async ({ page }) => {
		// 관리·이름 시트에서는 이름을 줄이지 않는다(12-06 11차 Q10-15)
		const longTitle = '마흔 글자까지 짓는 아주 긴 시즌 이름이라 마당 머리에서는 줄어드는 이름';
		await openManage(page, { title: longTitle });
		const { field } = await openTitleSheet(page);
		await expect(field).toHaveValue(longTitle);
	});

	test('saving_a_new_name_sends_only_title_and_shows_the_new_name', async ({ page }) => {
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		const { sheet, field } = await openTitleSheet(page);
		await field.fill('올해의 트리');
		await saveIn(sheet).click();
		await expect.poll(() => patchBodies(api).length).toBe(1);
		// 이름만 보낸다. 공개일·누가·전환일 키를 함께 보내지 않는다
		expect(patchBodies(api)[0]).toEqual({ title: '올해의 트리' });
		expect(api.callsTo('PUT /seasons/{id}/reveal-at')).toHaveLength(0);
		expect(api.callsTo('PUT /seasons/{id}/visibility')).toHaveLength(0);
		expect(pastSeasonPuts(api)).toHaveLength(0);
		await expect(sheet).toHaveCount(0);
		await expect(page.getByText('올해의 트리', { exact: true }).first()).toBeVisible();
		await expect(page.getByText('우리들의 크리스마스', { exact: true })).toHaveCount(0);
		// 저장 토스트(문구는 추천이라 글자로 보지 않는다)
		await expect(anyStatusText(page).first()).toBeVisible();
	});

	test('a_forty_character_name_is_saved', async ({ page }) => {
		const api = await openManage(page, {});
		const forty = '가'.repeat(40);
		const { sheet, field } = await openTitleSheet(page);
		await field.fill(forty);
		await saveIn(sheet).click();
		await expect.poll(() => patchBodies(api).length).toBe(1);
		expect(patchBodies(api)[0]?.['title']).toBe(forty);
		await expect(sheet).toHaveCount(0);
	});

	test('a_name_longer_than_forty_characters_is_never_sent', async ({ page }) => {
		const api = await openManage(page, {});
		const { sheet, field } = await openTitleSheet(page);
		await field.pressSequentially('나'.repeat(41));
		await saveIn(sheet).click();
		// 칸이 40자에서 멈추거나(그러면 40자로 저장) 칸 아래 오류로 막는다. 어느 쪽이든 41자는 서버로 가지 않는다
		await expect.poll(async () => (await sheet.count()) === 0 || (await alertIn(sheet).count()) > 0).toBe(true);
		for (const body of patchBodies(api)) {
			const t = body['title'];
			expect(typeof t === 'string' ? chars(t) : 0).toBeLessThanOrEqual(40);
		}
	});

	test('a_blank_name_of_only_spaces_sends_nothing_and_shows_an_error', async ({ page }) => {
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		const { sheet, field } = await openTitleSheet(page);
		await field.fill('   ');
		await saveIn(sheet).click();
		await expect(alertIn(sheet)).toHaveCount(1);
		await expect(sheet).toBeVisible();
		expect(patchBodies(api)).toHaveLength(0);
		expect(api.season.title).toBe('우리들의 크리스마스');
	});

	const editableNameCases: { id: string; seed: SeedSeason }[] = [
		{ id: 'after_reveal', seed: { revealAt: REVEALED_AT, others: ['귤껍질'] } },
		{ id: 'closed_before_reveal', seed: { closed: true, others: ['귤껍질'] } },
		{
			id: 'closed_after_reveal',
			seed: { closed: true, revealAt: REVEALED_AT, others: ['귤껍질'] }
		}
	];
	for (const { id, seed } of editableNameCases) {
		test(`name_can_still_be_changed_${id}`, async ({ page }) => {
			// flows 10-B: 공개 후 됨(추천), 닫힌 시즌 됨(Q10-14 정함)
			const api = await openManage(page, seed);
			const { sheet, field } = await openTitleSheet(page);
			await field.fill('고친 이름');
			await saveIn(sheet).click();
			await expect.poll(() => patchBodies(api).length).toBe(1);
			expect(patchBodies(api)[0]).toEqual({ title: '고친 이름' });
			await expect(sheet).toHaveCount(0);
		});
	}

	test('season_past_refusal_of_a_rename_shows_an_error_and_keeps_the_old_name', async ({ page }) => {
		// 이름 시트를 연 사이 전환 시각이 지나면 서버가 거절한다(Q10-14, 계약 #280 ① 409 season_past)
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		api.on('PATCH /seasons/{id}', () => ({ status: 409, body: { error: 'season_past' } }));
		const { sheet, field } = await openTitleSheet(page);
		await field.fill('늦게 고친 이름');
		await saveIn(sheet).click();
		await expect.poll(() => patchBodies(api).length).toBe(1);
		await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
		await expect(page.getByText('늦게 고친 이름', { exact: true })).toHaveCount(0);
		expect(api.season.title).toBe('우리들의 크리스마스');
		// 자동으로 다시 보내지 않는다
		await page.waitForTimeout(300);
		expect(patchBodies(api)).toHaveLength(1);
	});

	test('past_season_name_row_shows_only_its_value', async ({ page }) => {
		// 지난 시즌은 이름을 고치지 않는다(Q10-14). 줄은 값만, 흐린 버튼도 없다
		await openManage(page, {
			title: '지난 겨울',
			revealAt: LONG_AGO_REVEAL,
			others: ['귤껍질']
		});
		await expect(manageRow(page, '시즌 이름')).toHaveCount(0);
		await expect(page.getByText('지난 겨울', { exact: true }).first()).toBeVisible();
	});
});

// --- 지난 시즌으로 넘어가는 날 (시안 C-10, flows 9 Q9-1, 10-B "지난 시즌 전환일", 6 Q6-7·Q6-10) ---

/** 관리의 전환일 줄: 이름이 "답 받는 기간"으로 시작하는 버튼(12-24 #737 flows 10 "화면 이름" 1, 앞 판 "지난 시즌으로") */
const transitionRow = (p: Page) => p.getByRole('button', { name: /^답 받는 기간/ });
/** 전환 시각 바꾸기 요청들(계약 #330 PUT /seasons/{id}/past-season-at) */
const pastSeasonPuts = (api: FakeApi) => api.callsTo('PUT /seasons/{id}/past-season-at');
const pastSeasonBodies = (api: FakeApi) => pastSeasonPuts(api).map((c) => (c.body ?? {}) as Record<string, unknown>);
/** "1월 14일" 꼴(사이 공백 허용) */
const monthDay = (m: number, d: number) => new RegExp(`${m}월\\s*${d}일`);

test.describe('past season transition date', () => {
	async function openTransitionSheet(page: Page): Promise<Locator> {
		await transitionRow(page).click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		return sheet;
	}

	test('row_shows_the_default_transition_date_two_weeks_after_reveal', async ({ page }) => {
		// 공개 12-25 19:00 → past_season_at 2027-01-08 19:00(계약 #172 기본 + 14일)
		await openManage(page, {});
		await expect(transitionRow(page)).toBeVisible();
		await expect(transitionRow(page)).toContainText(monthDay(1, 8));
	});

	test('row_shows_past_season_at_from_season_detail', async ({ page }) => {
		// 화면은 서버가 준 SeasonDetail.past_season_at을 보인다(계약 이름, 공개일에서 스스로 계산하지 않는다)
		await openManage(page, { pastSeasonAt: '2027-01-14T19:00:00+09:00' });
		await expect(transitionRow(page)).toContainText(monthDay(1, 14));
		await expect(transitionRow(page)).not.toContainText(monthDay(1, 8));
	});

	test('sheet_offers_dates_from_one_to_ninety_days_after_the_reveal_date_with_the_device_picker_only', async ({
		page
	}) => {
		await openManage(page, {});
		const sheet = await openTransitionSheet(page);
		// 공개일 2026-12-25 + 1일 ~ + 90일(Q9-1). 서울 날짜
		const date = sheet.locator('input[type="date"]');
		await expect(date).toHaveCount(1);
		await expect(date).toHaveAttribute('min', '2026-12-26');
		await expect(date).toHaveAttribute('max', '2027-03-25');
		await expect(sheet.locator('input[type="time"]')).toHaveCount(1);
		// 기기 선택기만, 빠른 고르기 칩 없음(12-06 11차)
		await expect(sheet.getByRole('button', { name: '저녁 7시', exact: true })).toHaveCount(0);
		await expect(sheet.getByRole('button', { name: /2주|14일/ })).toHaveCount(0);
	});

	test('saving_sends_only_past_season_at_and_the_row_shows_the_new_date', async ({ page }) => {
		const api = await openManage(page, {});
		const sheet = await openTransitionSheet(page);
		await setDateTime(sheet, '2027-01-20', '19:00');
		await saveIn(sheet).click();
		await expect.poll(() => pastSeasonPuts(api).length).toBe(1);
		// 계약 #330: PUT /seasons/{id}/past-season-at, 본문은 past_season_at 하나(오프셋 있는 시각, Q-330b 시각으로 받는다)
		expect(pastSeasonPuts(api)[0]?.path).toBe(`/seasons/${api.season.id}/past-season-at`);
		const body = pastSeasonBodies(api)[0] ?? {};
		expect(Object.keys(body)).toEqual(['past_season_at']);
		const sent = String(body['past_season_at']);
		expect(sent).toMatch(/(Z|[+-]\d{2}:\d{2})$/);
		expect(Date.parse(sent)).toBe(Date.parse('2027-01-20T19:00:00+09:00'));
		// 이름 고치기(PATCH)·공개일 바꾸기로 보내지 않는다(PATCH의 past_season_at은 서버가 무시한다, 계약 #280)
		expect(patchBodies(api)).toHaveLength(0);
		expect(api.callsTo('PUT /seasons/{id}/reveal-at')).toHaveLength(0);
		await expect(sheet).toHaveCount(0);
		await expect(transitionRow(page)).toContainText(monthDay(1, 20));
		await expect(anyStatusText(page).first()).toBeVisible();
	});

	test('server_refusal_keeps_the_sheet_with_an_error_and_the_old_date', async ({ page }) => {
		const api = await openManage(page, {});
		api.on('PUT /seasons/{id}/past-season-at', () => ({
			status: 400,
			body: { error: 'invalid_past_season_at' }
		}));
		const sheet = await openTransitionSheet(page);
		await setDateTime(sheet, '2027-01-20', '19:00');
		await saveIn(sheet).click();
		await expect.poll(() => pastSeasonPuts(api).length).toBe(1);
		await expect(alertIn(sheet)).toHaveCount(1);
		await expect(sheet).toBeVisible();
		expect(Date.parse(api.season.past_season_at)).toBe(Date.parse('2027-01-08T19:00:00+09:00'));
	});

	test('changing_the_reveal_date_shows_the_new_transition_date_from_the_response', async ({ page }) => {
		// 공개일을 바꾸면 전환일도 다시 계산된다(Q6-7, 계약 #172). 화면은 응답의 past_season_at을 보인다
		const api = await openManage(page, {});
		await manageRow(page, '공개일').click();
		const sheet = dialog(page);
		await setDateTime(sheet, '2026-12-27', '19:00');
		await saveIn(sheet).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/reveal-at').length).toBe(1);
		await expect(sheet).toHaveCount(0);
		await expect(transitionRow(page)).toContainText(monthDay(1, 10));
		// 전환 간격은 그대로라 전환 시각을 따로 보내지 않는다(계약 #330 "공개일 바꾸기는 간격을 바꾸지 않는다")
		expect(patchBodies(api)).toHaveLength(0);
		expect(pastSeasonPuts(api)).toHaveLength(0);
	});

	const editableTransitionCases: { id: string; seed: SeedSeason }[] = [
		{ id: 'after_reveal', seed: { revealAt: REVEALED_AT, others: ['귤껍질'] } },
		{ id: 'closed_before_reveal', seed: { closed: true, others: ['귤껍질'] } },
		{
			id: 'closed_after_reveal',
			seed: { closed: true, revealAt: REVEALED_AT, others: ['귤껍질'] }
		}
	];
	for (const { id, seed } of editableTransitionCases) {
		test(`transition_date_can_still_be_changed_${id}`, async ({ page }) => {
			// flows 10-B: 공개 후 됨(같은 범위), 닫힌 시즌 됨(12-06 2차, 계약 #330 "닫힌 시즌에서 막히지 않는 것")
			const api = await openManage(page, seed);
			const sheet = await openTransitionSheet(page);
			const revealDay = (seed.revealAt ?? '2026-12-25').slice(0, 10);
			const target = revealDay === '2026-12-01' ? '2026-12-20' : '2027-01-20';
			await setDateTime(sheet, target, '19:00');
			await saveIn(sheet).click();
			await expect.poll(() => pastSeasonPuts(api).length).toBe(1);
			expect(Object.keys(pastSeasonBodies(api)[0] ?? {})).toEqual(['past_season_at']);
			await expect(sheet).toHaveCount(0);
		});
	}

	test('after_reveal_a_transition_earlier_than_one_hour_from_now_is_refused_and_a_later_time_is_saved', async ({
		page
	}) => {
		// 공개 뒤에는 지금 + 1시간보다 이른 전환 시각을 받지 않는다(계약 #330 7단계, Q-330a). 공개일 + 1일(12-02)은 이미 지났다.
		// 화면이 먼저 막든 서버가 거절하든, 시트에 오류가 보이고 저장된 값은 그대로다
		const api = await openManage(page, { revealAt: REVEALED_AT, others: ['귤껍질'] });
		const sheet = await openTransitionSheet(page);
		await setDateTime(sheet, '2026-12-08', '10:30');
		await saveIn(sheet).click();
		await expect(alertIn(sheet)).toHaveCount(1);
		await expect(sheet).toBeVisible();
		expect(Date.parse(api.season.past_season_at)).toBe(Date.parse('2026-12-15T19:00:00+09:00'));
		await setDateTime(sheet, '2026-12-08', '13:00');
		await saveIn(sheet).click();
		await expect(sheet).toHaveCount(0);
		const last = pastSeasonBodies(api).at(-1) ?? {};
		expect(Object.keys(last)).toEqual(['past_season_at']);
		expect(Date.parse(String(last['past_season_at']))).toBe(Date.parse('2026-12-08T13:00:00+09:00'));
		await expect(transitionRow(page)).toContainText(monthDay(12, 8));
	});

	test('season_past_refusal_of_the_transition_keeps_the_old_date', async ({ page }) => {
		// 시트를 연 사이 전환 시각이 지나면 서버가 거절한다(계약 #330 3단계 409 season_past, Q9-1 넘어간 뒤 되돌리지 않음)
		const api = await openManage(page, { revealAt: REVEALED_AT, others: ['귤껍질'] });
		api.on('PUT /seasons/{id}/past-season-at', () => ({ status: 409, body: { error: 'season_past' } }));
		const sheet = await openTransitionSheet(page);
		await setDateTime(sheet, '2026-12-20', '19:00');
		await saveIn(sheet).click();
		await expect.poll(() => pastSeasonPuts(api).length).toBe(1);
		await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
		await page.waitForTimeout(300);
		expect(pastSeasonPuts(api)).toHaveLength(1);
	});

	test('past_season_is_judged_by_past_season_at_not_by_two_weeks_after_reveal', async ({ page }) => {
		// 전환 간격을 5일로 줄인 시즌: 공개 11-30, 전환 12-05(지금 12-08보다 앞). 공개 + 14일(12-14)은 아직이지만 지난 시즌이다(#330)
		await openManage(page, {
			title: '짧게 끝난 시즌',
			revealAt: '2026-11-30T19:00:00+09:00',
			pastSeasonAt: '2026-12-05T19:00:00+09:00',
			others: ['귤껍질']
		});
		await expect(manageRow(page, '시즌 이름')).toHaveCount(0);
		await expect(transitionRow(page)).toHaveCount(0);
		await expect(page.getByText(monthDay(12, 5)).first()).toBeVisible();
	});

	test('a_longer_interval_keeps_name_and_transition_editable_after_two_weeks', async ({ page }) => {
		// 전환 간격 50일: 공개 11-10, 전환 12-30. 공개 + 14일(11-24)은 지났지만 아직 지난 시즌이 아니다(#330)
		await openManage(page, {
			revealAt: '2026-11-10T19:00:00+09:00',
			pastSeasonAt: '2026-12-30T19:00:00+09:00',
			others: ['귤껍질']
		});
		await expect(manageRow(page, '시즌 이름')).toBeVisible();
		await expect(transitionRow(page)).toBeVisible();
		await expect(transitionRow(page)).toContainText(monthDay(12, 30));
	});

	test('past_season_transition_row_shows_only_its_value', async ({ page }) => {
		// 넘어간 뒤에는 바꾸지 않는다(Q9-1). 줄은 값만, 흐린 버튼도 없다
		await openManage(page, { revealAt: LONG_AGO_REVEAL, others: ['귤껍질'] });
		await expect(transitionRow(page)).toHaveCount(0);
		await expect(page.getByText(monthDay(11, 15)).first()).toBeVisible();
	});
});

// --- 질문 더하기 (관리 · 질문 다듬기, 시안 C-11, flows 5 확정 표·분기표, 10-B "질문 다듬기") ---

test.describe('adding a question in manage', () => {
	async function openQuestions(page: Page): Promise<void> {
		await manageRow(page, '질문').click();
		await expect(page.getByRole('heading', { name: '질문 다듬기' })).toBeVisible();
	}

	const addCalls = (api: FakeApi) => api.callsTo('POST /seasons/{id}/questions');

	test('add_sheet_starts_on_today_and_sends_only_text_and_zone', async ({ page }) => {
		const api = await openManage(page, {});
		await openQuestions(page);
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		await expect(sheet.getByRole('radio', { name: '오늘', exact: true })).toBeChecked();
		await sheet.locator('textarea').fill('요즘 자주 듣는 노래는?');
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		await expect.poll(() => addCalls(api).length).toBe(1);
		const call = addCalls(api)[0];
		expect(call?.path).toBe(`/seasons/${api.season.id}/questions`);
		expect(call?.body).toEqual({
			text: '요즘 자주 듣는 노래는?',
			zone: 'present'
		});
		// 시즌을 다시 만들거나 시즌 전체를 고치는 요청으로 보내지 않는다
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
		expect(patchBodies(api)).toHaveLength(0);
		await expect(sheet).toHaveCount(0);
		await expect(page.getByText('요즘 자주 듣는 노래는?', { exact: true })).toBeVisible();
	});

	test('chosen_zone_is_sent_and_the_question_appears_at_the_end_of_that_zone', async ({ page }) => {
		const past1 = q('지난날 첫 질문은?', 'past');
		const past2 = q('지난날 둘째 질문은?', 'past');
		const present1 = q('오늘 첫 질문은?', 'present');
		const future1 = q('다가올 날 첫 질문은?', 'future');
		const api = await openManage(page, {
			questions: [past1, past2, present1, future1]
		});
		await openQuestions(page);
		await addQuestion(page, '지난날에 더한 질문은?', '지난날');
		await expect.poll(() => addCalls(api).length).toBe(1);
		expect(addCalls(api)[0]?.body).toEqual({
			text: '지난날에 더한 질문은?',
			zone: 'past'
		});
		// 화면 차례: 지난날 둘째 < 더한 질문 < 오늘 첫(flows 5 "보탠 뒤", 고른 구역 맨 끝)
		const y = async (t: string) => (await page.getByText(t, { exact: true }).first().boundingBox())?.y ?? NaN;
		const [a, b, c] = [await y(past2.text), await y('지난날에 더한 질문은?'), await y(present1.text)];
		expect(a).toBeLessThan(b);
		expect(b).toBeLessThan(c);
	});

	test('an_empty_question_sends_nothing_and_shows_the_empty_question_line', async ({ page }) => {
		const api = await openManage(page, {});
		await openQuestions(page);
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		await sheet.locator('textarea').fill('   ');
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		// 빈 질문 문구는 정함(시안 "문구": 흐름 02 5-3과 같음)
		await expect(alertIn(sheet)).toHaveText(/^\s*질문을 적어 주세요\.\s*$/);
		await expect(sheet).toBeVisible();
		expect(addCalls(api)).toHaveLength(0);
	});

	test('question_field_stops_at_two_hundred_unicode_code_points_and_sends_them', async ({ page }) => {
		const api = await openManage(page, {});
		await openQuestions(page);
		await addQuestionButton(page).click();
		const field = dialog(page).locator('textarea');
		const limit = '🎄'.repeat(200);
		await field.focus();
		await page.keyboard.insertText(limit);
		await page.keyboard.insertText('🎄');
		await expect(field).toHaveValue(limit);
		await dialog(page).getByRole('button', { name: '더하기', exact: true }).click();
		await expect.poll(() => addCalls(api).length).toBe(1);
		expect((addCalls(api)[0]?.body as { text?: string }).text).toBe(limit);
	});

	test('thirty_visible_questions_replace_the_add_button_with_the_thirty_line', async ({ page }) => {
		const visible = Array.from({ length: 30 }, (_v, i) => q(`보이는 질문 ${i + 1}번은?`, 'present'));
		const api = await openManage(page, { questions: visible });
		await openQuestions(page);
		await expect(addQuestionButton(page)).toHaveCount(0);
		await expect(page.getByText(THIRTY_LINE, { exact: true })).toBeVisible();
		expect(addCalls(api)).toHaveLength(0);
	});

	test('twenty_nine_visible_questions_still_offer_add_and_the_thirtieth_is_sent', async ({ page }) => {
		const visible = Array.from({ length: 29 }, (_v, i) => q(`보이는 질문 ${i + 1}번은?`, 'present'));
		const api = await openManage(page, { questions: visible });
		await openQuestions(page);
		await addQuestion(page, '서른째 질문은?');
		await expect.poll(() => addCalls(api).length).toBe(1);
		// 30개가 되면 버튼 대신 문장(흐린 버튼 없음)
		await expect(addQuestionButton(page)).toHaveCount(0);
		await expect(page.getByText(THIRTY_LINE, { exact: true })).toBeVisible();
	});

	test('owner_can_still_add_after_the_contribute_deadline_before_reveal', async ({ page }) => {
		// 시즌 주인이 정한 보태기 마감(#737)이 어제 지났다. 시즌 주인의 더하기는 공개 전까지 된다(Q5-11 정함)
		const api = await openManage(page, {
			revealAt: '2026-12-10T10:00:00+09:00',
			contributeDeadline: '2026-12-07T10:00:00+09:00'
		});
		expect(Date.parse(api.season.contribute_closes_at)).toBeLessThan(Date.parse('2026-12-08T10:00:00+09:00'));
		await openQuestions(page);
		await addQuestion(page, '마감 뒤에 더한 질문은?');
		await expect.poll(() => addCalls(api).length).toBe(1);
	});

	test('closed_season_has_no_add_button', async ({ page }) => {
		// 닫힌 시즌 질문 다듬기는 보관·지우기만(flows 10-B, Q10-10 "새 답 막힘"의 뜻대로 더하기 안 됨)
		const x = q('닫힌 시즌의 질문은?', 'past');
		const api = await openManage(page, {
			closed: true,
			others: ['귤껍질'],
			questions: [x]
		});
		await openQuestions(page);
		await expect(questionCard(page, x.text)).toBeVisible();
		await expect(addQuestionButton(page)).toHaveCount(0);
		expect(addCalls(api)).toHaveLength(0);
	});

	test('a_duplicate_question_keeps_the_sheet_and_the_typed_question_with_an_error', async ({ page }) => {
		// 보이는 질문과 같은 글(공백·문장부호를 무시한 비교)은 막는다. 칸 아래 오류 한 문장, 쓴 질문은 칸에 남긴다
		// (flows 5 Q5-17 "시즌 주인의 더하기·고치기에도 같은 비교", 계약 #280 409 duplicate_question).
		// 화면이 먼저 막든 서버가 거절하든 결과는 같다
		const api = await openManage(page, {
			questions: [q('올해 가장 큰 일은?', 'past'), q('요즘 즐거운 일은?', 'present')]
		});
		await openQuestions(page);
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		const typed = ' 올해  가장 큰 일은 ? ';
		await sheet.locator('textarea').fill(typed);
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		await expect(alertIn(sheet)).toHaveCount(1);
		await expect(sheet).toBeVisible();
		await expect(sheet.locator('textarea')).toHaveValue(typed);
		expect(api.season.questions.filter((x) => x.answer_phase === 'before_reveal')).toHaveLength(2);
	});

	test('a_duplicate_refusal_from_the_server_keeps_the_sheet_and_the_typed_question', async ({ page }) => {
		// 다른 기기에서 같은 글을 먼저 더한 경우: 서버만 안다(계약 #280 ⑤ 409 duplicate_question)
		const api = await openManage(page, {});
		api.on('POST /seasons/{id}/questions', () => ({ status: 409, body: { error: 'duplicate_question' } }));
		await openQuestions(page);
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		await sheet.locator('textarea').fill('다른 기기에서 더한 질문은?');
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		await expect.poll(() => addCalls(api).length).toBe(1);
		await expect(alertIn(sheet)).toHaveCount(1);
		await expect(sheet).toBeVisible();
		await expect(sheet.locator('textarea')).toHaveValue('다른 기기에서 더한 질문은?');
	});

	test('a_failed_add_keeps_the_sheet_and_the_typed_question', async ({ page }) => {
		const api = await openManage(page, {});
		api.on('POST /seasons/{id}/questions', () => ({
			status: 503,
			body: { error: 'unavailable' }
		}));
		await openQuestions(page);
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		await sheet.locator('textarea').fill('보내지 못할 질문은?');
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		await expect.poll(() => addCalls(api).length).toBe(1);
		await expect(alertIn(page).first()).toBeVisible();
		await expect(sheet).toBeVisible();
		await expect(sheet.locator('textarea')).toHaveValue('보내지 못할 질문은?');
		// 자동으로 다시 보내지 않는다
		expect(addCalls(api)).toHaveLength(1);
	});
});
