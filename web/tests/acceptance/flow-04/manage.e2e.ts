// 시즌 관리(/i/{code}/manage): 상태별 줄과 맨 아래 버튼, 공개일 바꾸기(지금 + 1시간), "누가" 바꾸기·잠금, 질문 정리(지우기 확인,
// 마지막 질문, 보관·다시 보이기 30개), 답 받기 멈추기·지우기(지우는 사이 남김 → 닫기 확인 시트).
// 명세: flows 10-B 표·"누가" 줄의 경계, 10-C 규칙·화면 순서·분기표, 6 "공개일 바꾸기", 5 확정 표·분기표·"지울 때 확인 시트",
// 0-15(혼자 시즌은 초대 줄 없음), 시안 C-1–C-23, seasons 계약 #172(PUT /seasons/{id}/reveal-at·visibility),
// #280(SeasonDetail closed·others_answered, 질문 archived·has_answers, 질문 정리·닫기·지우기), #295(질문 구역 바꾸기 {zone}),
// answers 계약 시즌 요약 participants(함께한 사람). #194에서 공개일·누가, #294에서 나머지를 계약 요청으로 바꿈(README "변경 기록").
// 문구는 대부분 추천이라 구조(대화 상자, 버튼 이름, 요청)로 본다. 버튼·줄 이름은 README "공개 이름" 표.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { NOW, installApi, q, type FakeApi, type SeedSeason } from './fake-api';
import {
	addQuestionButton,
	alertWith,
	anyStatusText,
	closeSeason,
	deleteSeason,
	dialog,
	manageRow,
	questionCard,
	reopenSeason,
	setDateTime,
	seoulDate,
	shareButton,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const REVEALED_AT = '2026-12-01T19:00:00+09:00';
// #737: 관리 초대 줄의 이름은 명세가 "초대 링크·코드 보내기"(10-B)로만 적고 바꾸는지 정하지 않았다. 앞 이름과 입구 이름("초대장 보내기") 둘 다 받는다
const inviteRow = (p: Page) => p.getByRole('button', { name: /^초대(장| 링크) 보내기$/ });
/** 고치기 시트의 구역 고르기(만들기 2-4·더하기 시트와 같은 radio 이름, flows 5) */
const ZONE_NAMES = ['지난날', '오늘', '다가올 날'] as const;
/**
 * 관리 질문 고치기 시트의 저장 버튼. 이름이 정해지지 않았다(flows 5 "저장 버튼 이름은 designer 확인"):
 * 시안 C-12 "이대로 두기" 또는 관리 시트 공통 "저장"(README "관리 시트 저장")
 */
const saveQuestionIn = (sheet: Locator) => sheet.getByRole('button', { name: /^\s*(저장|이대로 두기)\s*$/ });
const questionPatches = (api: FakeApi) => api.callsTo('PATCH /seasons/{id}/questions/{qid}');
const yOf = async (p: Page, text: string) =>
	(await p.getByText(text, { exact: true }).first().boundingBox())?.y ?? Number.NaN;

/** 글 칸이 잠겼다: 고칠 수 있는 글 칸이 없다(칸이 없거나, 있으면 읽기만) */
async function expectTextLocked(sheet: Locator): Promise<void> {
	const boxes = sheet.getByRole('textbox');
	const n = await boxes.count();
	for (let i = 0; i < n; i += 1) await expect(boxes.nth(i)).not.toBeEditable();
}

/** 열린 시트를 닫는다(Escape, 아니면 "닫기") */
async function closeSheet(page: Page): Promise<void> {
	await page.keyboard.press('Escape');
	await dialog(page)
		.getByRole('button', { name: '닫기', exact: true })
		.click({ timeout: 1000 })
		.catch(() => undefined);
	await expect(dialog(page)).toHaveCount(0);
}

async function openManage(page: Page, seed: SeedSeason): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, seasons: [seed] });
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	return api;
}

/** 고칠 수 없는 줄: 버튼이 아니다(흐린 버튼도 없다), 값만 보인다 */
async function expectLocked(page: Page, label: Parameters<typeof manageRow>[1], value?: string): Promise<void> {
	await expect(manageRow(page, label)).toHaveCount(0);
	if (value) await expect(page.getByText(value, { exact: true }).first()).toBeVisible();
}

test.describe('rows and bottom button by season state', () => {
	test('before_reveal_no_other_answers_link_season_everything_editable_and_delete_at_bottom', async ({ page }) => {
		await openManage(page, {});
		for (const label of ['시즌 이름', '질문', '공개일', '공개일 질문', '누가'] as const) {
			await expect(manageRow(page, label)).toBeVisible();
		}
		await expect(inviteRow(page)).toBeVisible();
		await expect(deleteSeason(page)).toBeVisible();
		await expect(closeSeason(page)).toHaveCount(0);
		await expect(reopenSeason(page)).toHaveCount(0);
		// 색 테마 줄은 없다(12-06 11차)
		await expect(page.getByRole('button', { name: /색|테마/ })).toHaveCount(0);
	});

	test('with_other_answers_close_replaces_delete_and_who_row_shows_only_its_value', async ({ page }) => {
		await openManage(page, { others: ['귤껍질'] });
		await expect(closeSeason(page)).toBeVisible();
		await expect(deleteSeason(page)).toHaveCount(0);
		await expectLocked(page, '누가', '링크가 있는 사람');
		await expect(manageRow(page, '공개일')).toBeVisible();
	});

	test('after_reveal_reveal_date_reveal_question_and_who_rows_show_only_values', async ({ page }) => {
		await openManage(page, { revealAt: REVEALED_AT, others: ['귤껍질'] });
		await expectLocked(page, '공개일');
		await expectLocked(page, '공개일 질문');
		await expectLocked(page, '누가', '링크가 있는 사람');
		await expect(manageRow(page, '질문')).toBeVisible();
		await expect(closeSeason(page)).toBeVisible();
		await expect(reopenSeason(page)).toHaveCount(0);
	});

	test('after_reveal_without_other_answers_still_offers_delete', async ({ page }) => {
		await openManage(page, { revealAt: REVEALED_AT });
		await expect(deleteSeason(page)).toBeVisible();
		await expect(closeSeason(page)).toHaveCount(0);
	});

	test('closed_before_reveal_locks_reveal_date_and_offers_reopen_and_invite', async ({ page }) => {
		await openManage(page, { closed: true, others: ['귤껍질'] });
		await expectLocked(page, '공개일');
		await expect(reopenSeason(page)).toBeVisible();
		await expect(closeSeason(page)).toHaveCount(0);
		await expect(deleteSeason(page)).toHaveCount(0);
		// 닫힌 시즌에서도 초대 링크 보내기는 된다(12-06 2차)
		await expect(inviteRow(page)).toBeVisible();
	});

	test('closed_after_reveal_cannot_be_reopened', async ({ page }) => {
		await openManage(page, { closed: true, revealAt: REVEALED_AT, others: ['귤껍질'] });
		await expect(reopenSeason(page)).toHaveCount(0);
		await expectLocked(page, '공개일');
	});

	test('only_me_season_has_no_invite_row_and_lists_only_me_and_offers_delete', async ({ page }) => {
		await openManage(page, { visibility: 'private' });
		await expect(inviteRow(page)).toHaveCount(0);
		await expect(shareButton(page)).toHaveCount(0);
		await expect(manageRow(page, '누가')).toBeVisible();
		await expect(page.getByText('나만', { exact: true }).first()).toBeVisible();
		await expect(deleteSeason(page)).toBeVisible();
		await expect(closeSeason(page)).toHaveCount(0);
		const people = page.getByRole('list').filter({ hasText: '솔방울' });
		await expect(people.getByRole('listitem')).toHaveCount(1);
	});

	test('only_me_season_after_reveal_locks_who', async ({ page }) => {
		await openManage(page, { visibility: 'private', revealAt: REVEALED_AT });
		await expectLocked(page, '누가', '나만');
	});

	test('people_list_puts_me_first_then_korean_order_without_counts_or_phone', async ({ page }) => {
		const api = await openManage(page, { others: ['눈오리', '귤껍질', '가랑비'] });
		const people = page.getByRole('list').filter({ hasText: '귤껍질' });
		const items = people.getByRole('listitem');
		await expect(items).toHaveCount(4);
		const names = await items.allInnerTexts();
		expect(names[0]).toContain('솔방울');
		expect(names.slice(1).map((n) => n.trim())).toEqual([
			expect.stringContaining('가랑비'),
			expect.stringContaining('귤껍질'),
			expect.stringContaining('눈오리')
		]);
		const text = await visibleText(page);
		expect(text).not.toMatch(/\d+\s*명/);
		expect(text).not.toMatch(/01[016789]-?[\d*•]{3,4}-?\d{4}/);
		// 함께한 사람은 SeasonDetail에 없다. 시즌 요약의 participants에서 온다(seasons 계약 "다루지 않는 것", answers SeasonSummary)
		expect(api.callsTo('GET /invites/{code}/summary').length).toBeGreaterThan(0);
	});

	test('manage_shows_the_full_long_season_name', async ({ page }) => {
		const longTitle = '마흔 글자까지 짓는 아주 긴 시즌 이름이라 마당 머리에서는 줄어드는 이름';
		await openManage(page, { title: longTitle });
		await expect(page.getByText(longTitle, { exact: true }).first()).toBeVisible();
	});
});

test.describe('changing the reveal date', () => {
	test('a_time_within_one_hour_is_refused_with_an_error_and_a_later_time_is_saved', async ({ page }) => {
		const api = await openManage(page, {});
		await manageRow(page, '공개일').click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		// 기기 선택기만, 칩 없음(12-06 11차)
		await expect(sheet.getByRole('button', { name: '저녁 7시', exact: true })).toHaveCount(0);
		const today = seoulDate(NOW.getTime());
		await setDateTime(sheet, today, '10:30');
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect(sheet.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
		await expect(sheet).toBeVisible();
		// 보냈다면 서버가 거절했다. 저장된 공개일은 그대로다
		expect(Date.parse(api.season.reveal_at)).toBe(Date.parse('2026-12-25T19:00:00+09:00'));
		await setDateTime(sheet, today, '13:00');
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect(sheet).toHaveCount(0);
		const last = api.callsTo('PUT /seasons/{id}/reveal-at').at(-1)?.body as { reveal_at?: string } | undefined;
		expect(Date.parse(last?.reveal_at ?? '')).toBe(Date.parse(`${today}T13:00:00+09:00`));
		// 계약 요청 본문은 reveal_at 하나(#172). 공개일을 임시 PATCH로 보내지 않는다
		expect(Object.keys(last ?? {})).toEqual(['reveal_at']);
		expect(api.callsTo('PATCH /seasons/{id}')).toHaveLength(0);
	});

	test('server_refusal_invalid_reveal_at_shows_an_error_and_keeps_the_sheet', async ({ page }) => {
		const api = await openManage(page, {});
		api.on('PUT /seasons/{id}/reveal-at', () => ({ status: 400, body: { error: 'invalid_reveal_at' } }));
		await manageRow(page, '공개일').click();
		const sheet = dialog(page);
		await setDateTime(sheet, '2026-12-27', '19:00');
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/reveal-at').length).toBe(1);
		await expect(sheet.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
		await expect(sheet).toBeVisible();
	});
});

test.describe('who can enter', () => {
	test('link_to_only_me_without_other_answers_sends_private_and_removes_invite', async ({ page }) => {
		const api = await openManage(page, {});
		await manageRow(page, '누가').click();
		const sheet = dialog(page);
		await sheet.getByRole('radio', { name: /^나만/ }).click();
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/visibility').length).toBe(1);
		// 계약 요청 본문은 visibility 하나(#172)
		expect(api.callsTo('PUT /seasons/{id}/visibility')[0]?.body).toEqual({ visibility: 'private' });
		await expect(inviteRow(page)).toHaveCount(0);
	});

	test('only_me_to_link_sends_link', async ({ page }) => {
		const api = await openManage(page, { visibility: 'private' });
		await manageRow(page, '누가').click();
		const sheet = dialog(page);
		await sheet.getByRole('radio', { name: /^링크가 있는 사람/ }).click();
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/visibility').length).toBe(1);
		expect(api.callsTo('PUT /seasons/{id}/visibility')[0]?.body).toEqual({ visibility: 'link' });
	});

	test('someone_answering_meanwhile_refuses_link_to_only_me_and_keeps_link', async ({ page }) => {
		const api = await openManage(page, {});
		api.on('PUT /seasons/{id}/visibility', () => ({ status: 409, body: { error: 'others_answered' } }));
		await manageRow(page, '누가').click();
		const sheet = dialog(page);
		await sheet.getByRole('radio', { name: /^나만/ }).click();
		await sheet.getByRole('button', { name: '저장', exact: true }).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/visibility').length).toBe(1);
		await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
		expect(api.season.visibility).toBe('link');
		await expect(page.getByText('이제 나만 보는 시즌이에요')).toHaveCount(0);
	});
});

test.describe('tidying questions', () => {
	async function openQuestions(page: Page): Promise<void> {
		await manageRow(page, '질문').click();
		await expect(page.getByRole('heading', { name: '질문 다듬기' })).toBeVisible();
	}

	test('deleting_a_question_asks_first_and_keep_sends_nothing', async ({ page }) => {
		const answered = q('답이 달린 질문은?', 'past', { has_answers: true });
		const api = await openManage(page, { questions: [answered, q('다른 질문은?', 'present')] });
		await openQuestions(page);
		await questionCard(page, answered.text).click();
		await dialog(page).getByRole('button', { name: /지우기/ }).first().click();
		const confirm = dialog(page).filter({ has: page.getByRole('button', { name: '지우기', exact: true }) });
		await expect(confirm).toBeVisible();
		await confirm.getByRole('button', { name: '그대로 두기', exact: true }).click();
		await expect(confirm).toHaveCount(0);
		expect(api.callsTo('DELETE /seasons/{id}/questions/{qid}')).toHaveLength(0);
		await expect(page.getByText(answered.text, { exact: true })).toBeVisible();
	});

	test('confirming_delete_sends_delete_for_that_question_and_it_disappears', async ({ page }) => {
		const answered = q('답이 달린 질문은?', 'past', { has_answers: true });
		const api = await openManage(page, { questions: [answered, q('다른 질문은?', 'present')] });
		await openQuestions(page);
		await questionCard(page, answered.text).click();
		await dialog(page).getByRole('button', { name: /지우기/ }).first().click();
		await dialog(page).getByRole('button', { name: '지우기', exact: true }).click();
		await expect.poll(() => api.callsTo('DELETE /seasons/{id}/questions/{qid}').length).toBe(1);
		expect(api.callsTo('DELETE /seasons/{id}/questions/{qid}')[0]?.path).toBe(
			`/seasons/${api.season.id}/questions/${answered.id}`
		);
		await expect(page.getByText(answered.text, { exact: true })).toHaveCount(0);
	});

	test('the_last_question_cannot_be_deleted_and_points_to_deleting_the_season', async ({ page }) => {
		const only = q('하나뿐인 질문은?', 'present');
		const api = await openManage(page, { questions: [only] });
		await openQuestions(page);
		await questionCard(page, only.text).click();
		await dialog(page).getByRole('button', { name: /지우기/ }).first().click();
		const confirm = dialog(page).getByRole('button', { name: '지우기', exact: true });
		if (await confirm.isVisible().catch(() => false)) await confirm.click();
		// 마지막 질문 안내: 시즌 지우기로 가는 길(12-05, 시안 C-15)
		await expect(dialog(page).getByRole('button', { name: /시즌 지우기/ })).toBeVisible();
		await expect(page.getByText(only.text, { exact: true }).first()).toBeVisible();
		expect(api.season.questions.some((x) => x.id === only.id)).toBe(true);
	});

	test('answered_question_sheet_locks_the_text_but_offers_the_zone_before_reveal', async ({ page }) => {
		// 답이 달린 질문은 글만 고치지 않는다. 구역 고르기는 열려 있다(flows 5 Q5-4 "글에만 걸린다", 12-12 대표 Q-295c B)
		const answered = q('답이 달린 질문은?', 'past', { has_answers: true });
		const fresh = q('아직 답이 없는 질문은?', 'present');
		await openManage(page, { questions: [answered, fresh] });
		await openQuestions(page);
		await questionCard(page, answered.text).click();
		const sheet = dialog(page);
		await expect(sheet.getByRole('button', { name: /보관/ })).toBeVisible();
		await expectTextLocked(sheet);
		for (const zone of ZONE_NAMES) await expect(sheet.getByRole('radio', { name: zone, exact: true })).toBeEnabled();
		await expect(sheet.getByRole('radio', { name: '지난날', exact: true })).toBeChecked();
		await closeSheet(page);
		await questionCard(page, fresh.text).click();
		await expect(dialog(page).locator('textarea')).toHaveValue(fresh.text);
		await expect(dialog(page).locator('textarea')).toBeEditable();
		await expect(dialog(page).getByRole('radio', { name: '오늘', exact: true })).toBeChecked();
	});

	test('changing_only_the_zone_of_an_answered_question_sends_only_zone_and_moves_it_to_the_end_of_that_zone', async ({
		page
	}) => {
		// 구역만 바꾸면 {zone}만 보낸다(flows 5 화면 순서, 계약 #295 구역 바꾸기). 새 구역 맨 끝으로 간다(5절 "새 구역 맨 끝")
		const answered = q('답이 달린 지난날 질문은?', 'past', { has_answers: true });
		const later = q('다가올 날 첫 질문은?', 'future');
		const api = await openManage(page, { questions: [answered, q('오늘 질문은?', 'present'), later] });
		await openQuestions(page);
		await questionCard(page, answered.text).click();
		const sheet = dialog(page);
		await sheet.getByRole('radio', { name: '다가올 날', exact: true }).check({ force: true });
		await saveQuestionIn(sheet).click();
		await expect.poll(() => questionPatches(api).length).toBe(1);
		const call = questionPatches(api)[0];
		expect(call?.path).toBe(`/seasons/${api.season.id}/questions/${answered.id}`);
		expect(call?.body).toEqual({ zone: 'future' });
		await expect(sheet).toHaveCount(0);
		// 응답의 차례: 다가올 날 첫 질문 < 옮긴 질문
		await expect.poll(async () => (await yOf(page, later.text)) < (await yOf(page, answered.text))).toBe(true);
	});

	test('changing_only_the_zone_of_an_unanswered_question_also_sends_only_zone', async ({ page }) => {
		const fresh = q('구역을 옮길 질문은?', 'present');
		const api = await openManage(page, { questions: [q('지난날 질문은?', 'past'), fresh] });
		await openQuestions(page);
		await questionCard(page, fresh.text).click();
		const sheet = dialog(page);
		await sheet.getByRole('radio', { name: '지난날', exact: true }).check({ force: true });
		await saveQuestionIn(sheet).click();
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.body).toEqual({ zone: 'past' });
	});

	test('editing_the_text_sends_the_text_without_other_keys_and_shows_the_new_text', async ({ page }) => {
		// 글 고치기 본문은 {text} 또는 {text, zone}(계약 #280·#295 키 묶음). zone을 함께 보내면 지금 구역이라 자리가 그대로다
		const fresh = q('고칠 질문은?', 'present');
		const api = await openManage(page, { questions: [q('지난날 질문은?', 'past'), fresh] });
		await openQuestions(page);
		await questionCard(page, fresh.text).click();
		const sheet = dialog(page);
		await sheet.locator('textarea').fill('고친 질문은?');
		await saveQuestionIn(sheet).click();
		await expect.poll(() => questionPatches(api).length).toBe(1);
		const body = (questionPatches(api)[0]?.body ?? {}) as Record<string, unknown>;
		expect(body['text']).toBe('고친 질문은?');
		expect(Object.keys(body).filter((k) => k !== 'text' && k !== 'zone')).toEqual([]);
		if ('zone' in body) expect(body['zone']).toBe('present');
		await expect(sheet).toHaveCount(0);
		await expect(page.getByText('고친 질문은?', { exact: true })).toBeVisible();
	});

	test('question_locked_on_save_keeps_the_sheet_open_with_a_line', async ({ page }) => {
		// 다른 기기에서 답이 막 달려 글이 잠긴 경우: 서버가 409 question_locked. 시트를 닫지 않고 한 줄을 보인다(flows 5 화면 순서, planner 판단)
		const fresh = q('막 답이 달린 질문은?', 'present');
		const api = await openManage(page, { questions: [q('지난날 질문은?', 'past'), fresh] });
		api.on('PATCH /seasons/{id}/questions/{qid}', () => ({ status: 409, body: { error: 'question_locked' } }));
		await openQuestions(page);
		await questionCard(page, fresh.text).click();
		const sheet = dialog(page);
		await sheet.locator('textarea').fill('늦게 고친 질문은?');
		await saveQuestionIn(sheet).click();
		await expect.poll(() => questionPatches(api).length).toBe(1);
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(1);
		expect(api.season.questions.find((x) => x.id === fresh.id)?.text).toBe(fresh.text);
	});

	const noZoneCases: { id: string; seed: SeedSeason }[] = [
		{ id: 'after_reveal', seed: { revealAt: REVEALED_AT, others: ['귤껍질'] } },
		{ id: 'closed_before_reveal', seed: { closed: true, others: ['귤껍질'] } }
	];
	for (const { id, seed } of noZoneCases) {
		test(`question_sheet_offers_no_zone_change_${id}`, async ({ page }) => {
			// 공개 후·닫힌 시즌은 보관·지우기만(flows 5 분기표 "구역 바꾸기·순서 끌기 안 됨", 계약 #295 season_revealed·season_closed)
			const x = q('구역이 굳은 질문은?', 'past');
			const api = await openManage(page, { ...seed, questions: [x, q('다른 질문은?', 'present')] });
			await openQuestions(page);
			await questionCard(page, x.text).click();
			const sheet = dialog(page);
			await expect(sheet.getByRole('button', { name: /보관/ })).toBeVisible();
			for (const zone of ZONE_NAMES) await expect(sheet.getByRole('radio', { name: zone, exact: true })).toHaveCount(0);
			await expectTextLocked(sheet);
			expect(questionPatches(api)).toHaveLength(0);
		});
	}

	test('after_reveal_no_add_button_and_questions_cannot_be_edited', async ({ page }) => {
		const x = q('공개된 질문은?', 'past');
		await openManage(page, { revealAt: REVEALED_AT, questions: [x, q('또 다른 질문은?', 'present')] });
		await openQuestions(page);
		await expect(addQuestionButton(page)).toHaveCount(0);
		await questionCard(page, x.text).click();
		await expect(dialog(page).locator('textarea')).toHaveCount(0);
		await expect(dialog(page).getByRole('button', { name: /보관/ })).toBeVisible();
	});

	test('archived_question_cannot_be_shown_again_while_thirty_are_visible', async ({ page }) => {
		const archived = q('보관해 둔 질문은?', 'past', { archived: true });
		const visible = Array.from({ length: 30 }, (_v, i) => q(`보이는 질문 ${i + 1}번은?`, 'present'));
		const api = await openManage(page, { questions: [...visible, archived] });
		await openQuestions(page);
		await expect(page.getByText(archived.text, { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: /다시 보이기/ })).toHaveCount(0);
		// 30개: 더하기 버튼도 문장으로(보관한 질문은 세지 않으므로 보이는 30개가 기준)
		await expect(addQuestionButton(page)).toHaveCount(0);
		expect(api.callsTo('PATCH /seasons/{id}/questions/{qid}')).toHaveLength(0);
	});

	test('archived_question_is_shown_again_with_twenty_nine_visible', async ({ page }) => {
		const archived = q('보관해 둔 질문은?', 'past', { archived: true });
		const visible = Array.from({ length: 29 }, (_v, i) => q(`보이는 질문 ${i + 1}번은?`, 'present'));
		const api = await openManage(page, { questions: [...visible, archived] });
		await openQuestions(page);
		await expect(addQuestionButton(page)).toBeVisible();
		await page.getByRole('button', { name: /다시 보이기/ }).click();
		await expect.poll(() => api.callsTo('PATCH /seasons/{id}/questions/{qid}').length).toBe(1);
		const call = api.callsTo('PATCH /seasons/{id}/questions/{qid}')[0];
		expect(call?.path).toBe(`/seasons/${api.season.id}/questions/${archived.id}`);
		// 계약 #280: archived는 다른 키와 함께 보내지 않는다(함께면 400 invalid_body)
		expect(call?.body).toEqual({ archived: false });
	});

	test('archiving_sends_archived_true', async ({ page }) => {
		const x = q('보관할 질문은?', 'past', { has_answers: true });
		const api = await openManage(page, { questions: [x, q('남을 질문은?', 'present')] });
		await openQuestions(page);
		await questionCard(page, x.text).click();
		await dialog(page).getByRole('button', { name: /보관/ }).click();
		await expect.poll(() => api.callsTo('PATCH /seasons/{id}/questions/{qid}').length).toBe(1);
		// 계약 #280: archived는 다른 키와 함께 보내지 않는다(함께면 400 invalid_body)
		expect(api.callsTo('PATCH /seasons/{id}/questions/{qid}')[0]?.body).toEqual({ archived: true });
	});

	const holdCases = [
		{ id: 'delete', key: 'DELETE /seasons/{id}/questions/{qid}' },
		{ id: 'archive', key: 'PATCH /seasons/{id}/questions/{qid}' }
	] as const;
	for (const { id, key } of holdCases) {
		test(`holding_the_last_visible_answer_refusal_on_${id}_shows_one_line_without_who_or_how_many`, async ({ page }) => {
			// 누군가의 보이는 답을 0으로 만드는 보관·지우기는 서버가 거절한다. 안내 한 줄, 누구·몇 명 없음
			// (flows 5 "주인의 보관·지우기 막힘" Q0-170e, 계약 #280 409 question_holds_last_visible_answer)
			const x = q('누군가의 하나뿐인 답이 달린 질문은?', 'past', { has_answers: true });
			const api = await openManage(page, { others: ['귤껍질'], questions: [x, q('다른 질문은?', 'present')] });
			api.on(key, () => ({ status: 409, body: { error: 'question_holds_last_visible_answer' } }));
			await openQuestions(page);
			await questionCard(page, x.text).click();
			if (id === 'delete') {
				await dialog(page).getByRole('button', { name: /지우기/ }).first().click();
				await dialog(page).getByRole('button', { name: '지우기', exact: true }).click();
			} else {
				await dialog(page).getByRole('button', { name: /보관/ }).click();
			}
			await expect.poll(() => api.callsTo(key).length).toBe(1);
			const line = page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first();
			await expect(line).toBeVisible();
			const said = await line.innerText();
			expect(said).not.toMatch(/\d/);
			expect(said).not.toContain('귤껍질');
			await expect(page.getByText(x.text, { exact: true }).first()).toBeVisible();
		});
	}
});

test.describe('closing and deleting the season', () => {
	test('delete_asks_with_a_delete_button_then_sends_delete', async ({ page }) => {
		const api = await openManage(page, {});
		await deleteSeason(page).click();
		const confirm = dialog(page);
		await expect(confirm.getByRole('button', { name: '지우기', exact: true })).toBeVisible();
		expect(api.callsTo('DELETE /seasons/{id}')).toHaveLength(0);
		await confirm.getByRole('button', { name: '지우기', exact: true }).click();
		await expect.poll(() => api.callsTo('DELETE /seasons/{id}').length).toBe(1);
		await expect.poll(() => new URL(page.url()).pathname.endsWith('/manage')).toBe(false);
		await expect(anyStatusText(page).first()).toBeVisible();
	});

	// 10-C 화면 순서 3 "지우기 → 시즌 탭, 토스트", #261 PM 정리 4: `/`가 아니라 시즌 탭 `/seasons`로
	test('deleting_the_season_ends_on_the_season_tab_with_a_toast', async ({ page }) => {
		const api = await openManage(page, {});
		await deleteSeason(page).click();
		await dialog(page).getByRole('button', { name: '지우기', exact: true }).click();
		await expect.poll(() => api.callsTo('DELETE /seasons/{id}').length).toBe(1);
		await expect.poll(() => new URL(page.url()).pathname).toBe('/seasons');
		await expect(anyStatusText(page).first()).toBeVisible();
		// 웹 첫 주소 화면·코드 화면이 아니다
		await expect(page.getByLabel('초대 코드', { exact: true })).toHaveCount(0);
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toHaveCount(0);
		await page.waitForTimeout(800);
		expect(new URL(page.url()).pathname).toBe('/seasons');
	});

	test('someone_answering_while_deleting_turns_it_into_the_close_confirmation', async ({ page }) => {
		const api = await openManage(page, {});
		api.on('DELETE /seasons/{id}', () => ({ status: 409, body: { error: 'others_answered' } }));
		await deleteSeason(page).click();
		await dialog(page).getByRole('button', { name: '지우기', exact: true }).click();
		// 닫기 확인 시트(C-19): 주 버튼 "답 받기 멈추기"(12-24 #737 flows 10 "화면 이름" 12, 앞 판 "시즌 닫기")
		const closeConfirm = dialog(page).getByRole('button', { name: '답 받기 멈추기', exact: true });
		await expect(closeConfirm).toBeVisible();
		expect(api.callsTo('POST /seasons/{id}/close')).toHaveLength(0);
		await closeConfirm.click();
		await expect.poll(() => api.callsTo('POST /seasons/{id}/close').length).toBe(1);
		// 닫기 → 마당, 토스트(10-C 화면 순서 3)
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${api.season.invite_code}`);
		await expect(anyStatusText(page).first()).toBeVisible();
	});

	test('close_asks_with_close_and_keep_buttons_then_returns_to_the_yard', async ({ page }) => {
		const api = await openManage(page, { others: ['귤껍질'] });
		await closeSeason(page).click();
		const confirm = dialog(page);
		await expect(confirm.getByRole('button', { name: '답 받기 멈추기', exact: true })).toBeVisible();
		await expect(confirm.getByRole('button', { name: '그대로', exact: true })).toBeVisible();
		// 닫기 확인에는 되돌릴 수 없는 "지우기"가 없다
		await expect(confirm.getByRole('button', { name: '지우기', exact: true })).toHaveCount(0);
		await confirm.getByRole('button', { name: '그대로', exact: true }).click();
		expect(api.callsTo('POST /seasons/{id}/close')).toHaveLength(0);
		await closeSeason(page).click();
		await dialog(page).getByRole('button', { name: '답 받기 멈추기', exact: true }).click();
		await expect.poll(() => api.callsTo('POST /seasons/{id}/close').length).toBe(1);
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${api.season.invite_code}`);
	});

	test('reopen_sends_reopen_before_reveal', async ({ page }) => {
		const api = await openManage(page, { closed: true, others: ['귤껍질'] });
		await reopenSeason(page).click();
		// 12-24 #737 flows 10 "화면 이름" 16·17: 확인 단추 "답 다시 받기"(앞 판 "다시 열기")
		const confirm = dialog(page).getByRole('button', { name: '답 다시 받기', exact: true });
		if (await confirm.isVisible().catch(() => false)) await confirm.click();
		await expect.poll(() => api.callsTo('POST /seasons/{id}/reopen').length).toBe(1);
	});
});

test('manage_has_no_error_alert_on_a_normal_open', async ({ page }) => {
	await openManage(page, {});
	await expect(alertWith(page)).toHaveCount(0);
});

// #191: 시즌 이름 고치기 시트(시안 C-6)의 오류. 빈 칸은 보내지 않고 빈 이름 문구, 서버 `400 invalid_title`은 빈 이름과 다른 문구.
// 문구는 추천이라 글자로 보지 않는다: "빈 이름 문구와 다르다 · 칸 아래 오류 한 문장 · 적은 값 그대로"를 본다.
test.describe('renaming the season (#191)', () => {
	async function openTitleSheet(page: Page): Promise<{ sheet: Locator; field: Locator }> {
		await manageRow(page, '시즌 이름').click();
		const sheet = dialog(page);
		await expect(sheet).toBeVisible();
		const field = sheet.getByRole('textbox');
		await expect(field).toHaveCount(1);
		return { sheet, field };
	}

	const saveIn = (sheet: Locator) => sheet.getByRole('button', { name: '저장', exact: true });
	const sheetAlert = (sheet: Locator) => sheet.getByRole('alert').filter({ hasText: /\S/ });

	/** 시트 안 글 있는 오류 하나: 한 문장이고 칸 아래에 있다. 그 글을 돌려준다 */
	async function errorBelowField(sheet: Locator, field: Locator): Promise<string> {
		const alert = sheetAlert(sheet);
		await expect(alert).toHaveCount(1);
		const text = (await alert.innerText()).trim();
		// 한 문장: 문장 끝 표시는 맨 끝에만 있다
		expect(text).toMatch(/^[^.?!。\n]+[.?!。]?$/);
		const f = await field.boundingBox();
		const a = await alert.boundingBox();
		expect(f && a).toBeTruthy();
		if (f && a) expect(a.y).toBeGreaterThanOrEqual(f.y + f.height - 1);
		return text;
	}

	test('empty_name_sends_nothing_and_shows_the_empty_name_error_below_the_field', async ({ page }) => {
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		const { sheet, field } = await openTitleSheet(page);
		await field.fill('');
		await saveIn(sheet).click();
		await errorBelowField(sheet, field);
		await expect(sheet).toBeVisible();
		expect(api.callsTo('PATCH /seasons/{id}')).toHaveLength(0);
		expect(api.season.title).toBe('우리들의 크리스마스');
	});

	test('invalid_title_refusal_shows_an_error_different_from_the_empty_name_error_and_keeps_the_typed_name', async ({
		page
	}) => {
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		const { sheet, field } = await openTitleSheet(page);
		// 먼저 빈 칸으로 빈 이름 문구를 얻는다(요청 없음)
		await field.fill('');
		await saveIn(sheet).click();
		const emptyText = await errorBelowField(sheet, field);
		expect(api.callsTo('PATCH /seasons/{id}')).toHaveLength(0);

		api.on('PATCH /seasons/{id}', () => ({ status: 400, body: { error: 'invalid_title' } }));
		const typed = '서버가 받지 않는 이름';
		await field.fill(typed);
		await saveIn(sheet).click();
		await expect.poll(() => api.callsTo('PATCH /seasons/{id}').length).toBe(1);
		expect(api.callsTo('PATCH /seasons/{id}')[0]?.body).toMatchObject({ title: typed });
		// 거절 문구가 보일 때까지 기다린 뒤 비교한다
		await expect(sheetAlert(sheet)).not.toHaveText(emptyText);
		const refusedText = await errorBelowField(sheet, field);
		expect(refusedText).not.toBe(emptyText);
		await expect(sheet).toBeVisible();
		await expect(field).toHaveValue(typed);
		expect(api.season.title).toBe('우리들의 크리스마스');
	});

	test('invalid_title_refusal_without_trying_empty_first_is_not_the_empty_name_error', async ({ page }) => {
		const api = await openManage(page, { title: '우리들의 크리스마스' });
		api.on('PATCH /seasons/{id}', () => ({ status: 400, body: { error: 'invalid_title' } }));
		const { sheet, field } = await openTitleSheet(page);
		const typed = '새 이름';
		await field.fill(typed);
		await saveIn(sheet).click();
		await expect.poll(() => api.callsTo('PATCH /seasons/{id}').length).toBe(1);
		const refusedText = await errorBelowField(sheet, field);
		await expect(field).toHaveValue(typed);
		// 같은 시트에서 빈 칸 문구를 얻어 다른지 본다(빈 칸은 보내지 않는다)
		await field.fill('');
		await saveIn(sheet).click();
		await expect(sheetAlert(sheet)).not.toHaveText(refusedText);
		const emptyText = await errorBelowField(sheet, field);
		expect(emptyText).not.toBe(refusedText);
		expect(api.callsTo('PATCH /seasons/{id}')).toHaveLength(1);
	});
});

// #137: 공개 전 GET /invites/{code}(·summary)는 공개일 질문의 text가 null이다(가짜 API도 그렇게 준다). 주인 화면은 깨지지 않는다.
test.describe('reveal question text is null before reveal (#137)', () => {
	test('owner_yard_before_reveal_opens_without_error_or_null_text', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await page.goto(`/i/${api.season.invite_code}`);
		await expect(page.getByRole('button', { name: '관리', exact: true })).toBeVisible();
		await expect(alertWith(page)).toHaveCount(0);
		expect(await visibleText(page)).not.toMatch(/\bnull\b|\bundefined\b/);
	});

	test('manage_before_reveal_still_shows_the_reveal_question_from_season_detail', async ({ page }) => {
		await openManage(page, { revealQuestion: '공개일에 읽는 기분은?' });
		await expect(manageRow(page, '공개일 질문')).toBeVisible();
		await expect(page.getByText('공개일에 읽는 기분은?').first()).toBeVisible();
		expect(await visibleText(page)).not.toMatch(/\bnull\b|\bundefined\b/);
		await expect(alertWith(page)).toHaveCount(0);
	});
});
