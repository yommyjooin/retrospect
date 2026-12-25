// 시즌 만들기 4단계(/seasons/new): 1단계 질문 세트 카드, 2단계 질문 다듬기, 3단계 공개일·시즌 이름, 4단계 누가, 만들기 요청 본문.
// 명세: flows 10 "단계"·"질문 세트 카드"·분기표, 5 확정 표(30개·200자·고른 구역 맨 끝), 6 "공개 시각과 시간대",
// 7 "공개일 질문 기본 문장", 0-13(기기 선택기만, 칩 없음), system.md 8-3, 시안 1-1–4-1, docs/content/questions/,
// seasons 계약 POST /seasons(reveal_at 범위, #172 visibility·question_set, #295 질문 {text, answer_phase, zone}),
// GET /season-options(#295: 세트 질문은 {text, zone} 객체, "웹은 이 값으로 POST /seasons의 questions를 채운다").
import { expect, test } from '@playwright/test';
import { DEFAULT_REVEAL_AT, NOW, SEASON_OPTIONS, installApi } from './fake-api';
import {
	CARD_NAMES,
	RELATIONSHIP,
	REVEAL_CHIP,
	REVEAL_Q_RELATIONSHIP,
	REVEAL_Q_YEAR_END,
	STEP2,
	STEP3,
	THIRTY_LINE,
	TODAY,
	YEAR_END,
	addQuestion,
	addQuestionButton,
	afterOf,
	alertWith,
	beforeOf,
	createButton,
	dialog,
	expectNoProgress,
	lastCreateBody,
	linkCard,
	next,
	onlyMeCard,
	openStep1,
	questionCard,
	removeQuestion,
	seasonNameField,
	seoulDate,
	setCard,
	setDateTime,
	stepHeading,
	toStep2,
	toStep3,
	toStep4,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('step 1: question set cards', () => {
	test('four_cards_in_decision_order_year_end_n_day_relationship_custom', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		const radios = page.getByRole('radio');
		await expect(radios).toHaveCount(4);
		for (const [i, name] of CARD_NAMES.entries()) {
			await expect(radios.nth(i)).toHaveAccessibleName(new RegExp(`^${name}`));
		}
		// 관계 회고 카드 설명(12-06 13차)
		await expect(page.getByText('곁에 있는 사람', { exact: true })).toBeVisible();
	});

	test('year_end_is_chosen_at_first_and_n_day_challenge_never_is', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		// 처음 골라진 카드는 시안(연말 회고)을 따른다(flows 10 "처음 골라진 카드")
		await expect(setCard(page, '연말 회고')).toBeChecked();
		await expect(setCard(page, 'n일 챌린지')).not.toBeChecked();
	});

	test('n_day_challenge_card_is_disabled_and_named_for_screen_readers_as_preparing', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		const card = setCard(page, 'n일 챌린지');
		// 화면 읽기 "n일 챌린지, 준비 중"(12-06 12차 보충, 시안 1-1)
		await expect(card).toHaveAccessibleName(/^n일 챌린지,\s*준비 중$/);
		await expect(card).toHaveAttribute('aria-disabled', 'true');
		await expect(card.getByText('준비 중')).toBeVisible();
	});

	test('pressing_n_day_challenge_keeps_the_other_choice', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		await setCard(page, '관계 회고').click();
		await expect(setCard(page, '관계 회고')).toBeChecked();
		await setCard(page, 'n일 챌린지').click({ force: true });
		await expect(setCard(page, '관계 회고')).toBeChecked();
		await expect(setCard(page, 'n일 챌린지')).not.toBeChecked();
		// 키보드로도 고를 수 없다
		await setCard(page, 'n일 챌린지').focus();
		await page.keyboard.press('Space');
		await expect(setCard(page, 'n일 챌린지')).not.toBeChecked();
		await expect(setCard(page, '관계 회고')).toBeChecked();
	});

	test('no_progress_bar_or_step_number_on_any_step', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		await expectNoProgress(page);
		await next(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await expectNoProgress(page);
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expectNoProgress(page);
		await seasonNameField(page).fill('우리 연말');
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
		await expectNoProgress(page);
	});
});

test.describe('step 2: questions', () => {
	test('year_end_set_fills_its_twelve_questions_in_order', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		for (const x of YEAR_END) await expect(page.getByText(x.text, { exact: true })).toBeVisible();
		for (const zone of ['지난날', '오늘', '다가올 날']) {
			await expect(page.getByText(zone, { exact: true }).first()).toBeVisible();
		}
	});

	test('relationship_set_fills_its_six_questions_including_decided_second_and_third', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep2(page, '관계 회고');
		for (const x of RELATIONSHIP) await expect(page.getByText(x.text, { exact: true })).toBeVisible();
		// 연말 회고 문장이 섞이지 않는다
		await expect(page.getByText(YEAR_END[0]?.text ?? '', { exact: true })).toHaveCount(0);
	});

	test('next_with_zero_questions_shows_an_error_and_stays_then_adding_one_clears_it', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		for (const x of YEAR_END) await removeQuestion(page, x.text);
		// "다음"은 꺼 두지 않는다(12-06 11차 고를 것 7)
		await expect(next(page)).toBeEnabled();
		await next(page).click();
		// 오류 한 문장(문구 content-writer, 추천 "질문을 하나 이상 두어 주세요.")
		await expect(alertWith(page)).toHaveCount(1);
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await expect(stepHeading(page, STEP3)).toHaveCount(0);
		await addQuestion(page, '요즘 자주 듣는 노래는?');
		await expect(alertWith(page)).toHaveCount(0);
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
	});

	test('add_sheet_starts_on_today_and_new_question_goes_to_the_end_of_its_zone', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		await addQuestionButton(page).click();
		const sheet = dialog(page);
		// 구역 기본 오늘(flows 5 "구역 고르기 시트(기본 오늘)")
		await expect(sheet.getByRole('radio', { name: '오늘', exact: true })).toBeChecked();
		await sheet.locator('textarea').fill('오늘 더한 질문은?');
		await sheet.getByRole('button', { name: '더하기', exact: true }).click();
		await expect(sheet).toHaveCount(0);
		await addQuestion(page, '지난날에 더한 질문은?', '지난날');
		await next(page).click();
		await seasonNameField(page).fill('우리 연말');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const before = beforeOf(lastCreateBody(api));
		expect(before.map((x) => x.text)).toEqual([
			...YEAR_END.filter((x) => x.zone === 'past').map((x) => x.text),
			'지난날에 더한 질문은?',
			...YEAR_END.filter((x) => x.zone === 'present').map((x) => x.text),
			'오늘 더한 질문은?',
			...YEAR_END.filter((x) => x.zone === 'future').map((x) => x.text)
		]);
		expect(before.find((x) => x.text === '오늘 더한 질문은?')?.zone).toBe('present');
		expect(before.find((x) => x.text === '지난날에 더한 질문은?')?.zone).toBe('past');
	});

	test('question_field_stops_at_two_hundred_unicode_code_points', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		await addQuestionButton(page).click();
		const field = dialog(page).locator('textarea');
		const limit = '🎄'.repeat(200);
		await field.focus();
		await page.keyboard.insertText(limit);
		await page.keyboard.insertText('🎄');
		await expect(field).toHaveValue(limit);
		await dialog(page).getByRole('button', { name: '더하기', exact: true }).click();
		await expect(dialog(page)).toHaveCount(0);
		await next(page).click();
		await seasonNameField(page).fill('우리 연말');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		expect(beforeOf(lastCreateBody(api)).some((x) => x.text === limit)).toBe(true);
	});

	test('at_thirty_questions_the_add_button_becomes_the_thirty_line_and_returns_after_removing_one', async ({
		page
	}) => {
		test.setTimeout(120_000);
		await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		for (let i = 1; i <= 29 - YEAR_END.length; i += 1) await addQuestion(page, `더한 질문 ${i}번은?`);
		// 29개: 버튼이 있다
		await expect(addQuestionButton(page)).toBeVisible();
		await addQuestion(page, '마지막으로 더한 질문은?');
		// 30개: 버튼을 지우고 문장(흐린 버튼 없음, 남은 개수 없음)
		await expect(addQuestionButton(page)).toHaveCount(0);
		await expect(page.getByText(THIRTY_LINE, { exact: true })).toBeVisible();
		const text = await visibleText(page);
		expect(text).not.toMatch(/30\s*\/\s*30|\d+\s*개\s*남/);
		await removeQuestion(page, '마지막으로 더한 질문은?');
		await expect(addQuestionButton(page)).toBeVisible();
		await expect(page.getByText(THIRTY_LINE, { exact: true })).toHaveCount(0);
	});

	test('removing_a_question_while_creating_needs_no_confirmation', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		await questionCard(page, YEAR_END[0]?.text ?? '').click();
		await dialog(page).getByRole('button', { name: '이 질문 빼기', exact: true }).click();
		await expect(dialog(page)).toHaveCount(0);
		await expect(page.getByText(YEAR_END[0]?.text ?? '', { exact: true })).toHaveCount(0);
	});
});

test.describe('step 3: reveal date and season name', () => {
	test('empty_season_name_blocks_next_with_an_error_under_the_field', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep3(page);
		// #675: 연말 회고는 이름 칸을 "{올해} 연말 회고"로 미리 채운다(flows 10 "시즌 이름 칸"). 빈 칸은 지워서 만든다
		await seasonNameField(page).fill('');
		await next(page).click();
		await expect(alertWith(page)).toHaveCount(1);
		await expect(seasonNameField(page)).toHaveAttribute('aria-invalid', 'true');
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(linkCard(page)).toHaveCount(0);
		// 공백만도 빈 칸이다(계약 title 앞뒤 공백 제거 1–40자)
		await seasonNameField(page).fill('   ');
		await next(page).click();
		await expect(linkCard(page)).toHaveCount(0);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
	});

	test('default_reveal_is_december_25_at_19_seoul_and_is_sent_as_that_instant', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page, '우리 연말');
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		expect(Date.parse(body.reveal_at)).toBe(Date.parse(DEFAULT_REVEAL_AT));
		// 시간대가 있는 시각(계약 reveal_at 형식)
		expect(body.reveal_at).toMatch(/(Z|[+-]\d{2}:\d{2})$/);
	});

	test('date_picker_is_the_device_picker_limited_to_today_through_365_days', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep3(page);
		const date = page.locator('input[type="date"]');
		await expect(date).toHaveCount(1);
		await expect(page.locator('input[type="time"]')).toHaveCount(1);
		await expect(date).toHaveAttribute('min', TODAY);
		await expect(date).toHaveAttribute('max', seoulDate(NOW.getTime() + 365 * 86_400_000));
	});

	test('no_time_chips_no_calendar_sheet_no_nights_countdown_no_color_choice', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep3(page);
		for (const chip of ['아침 9시', '낮 12시', '저녁 7시']) {
			await expect(page.getByRole('button', { name: chip, exact: true })).toHaveCount(0);
			await expect(page.getByRole('radio', { name: chip, exact: true })).toHaveCount(0);
		}
		await expect(page.getByRole('grid')).toHaveCount(0);
		const text = await visibleText(page);
		expect(text).not.toMatch(/까지\s*\d+\s*밤/);
		for (const color of ['남색', '초록']) {
			await expect(page.getByRole('radio', { name: new RegExp(color) })).toHaveCount(0);
			await expect(page.getByRole('button', { name: new RegExp(color) })).toHaveCount(0);
		}
	});

	test('a_time_already_past_today_blocks_next_with_an_error', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep3(page);
		await seasonNameField(page).fill('우리 연말');
		// 지금(서울 10:00)보다 앞선 오늘 9:00
		await setDateTime(page, TODAY, '09:00');
		await next(page).click();
		await expect(alertWith(page)).toHaveCount(1);
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(linkCard(page)).toHaveCount(0);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
	});

	test('chosen_date_and_time_are_sent_as_the_seoul_instant', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep3(page);
		await seasonNameField(page).fill('우리 연말');
		await setDateTime(page, '2026-12-31', '21:30');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(Date.parse('2026-12-31T21:30:00+09:00'));
	});

	test('reveal_question_defaults_follow_the_chosen_set', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep3(page, '관계 회고');
		await expect(page.getByText(REVEAL_Q_RELATIONSHIP, { exact: true })).toBeVisible();
		await expect(page.getByText(REVEAL_CHIP, { exact: true })).toBeVisible();
		await expect(page.getByText(REVEAL_Q_YEAR_END, { exact: true })).toHaveCount(0);
	});

	for (const set of ['연말 회고', '직접 짓기'] as const) {
		test(`reveal_question_default_for_${set === '연말 회고' ? 'year_end' : 'custom'}_is_how_reading_feels`, async ({
			page
		}) => {
			await installApi(page, { loggedIn: true });
			await toStep2(page, set);
			if (set === '직접 짓기') await addQuestion(page, '직접 지은 질문은?');
			await next(page).click();
			await expect(stepHeading(page, STEP3)).toBeVisible();
			await expect(page.getByText(REVEAL_Q_YEAR_END, { exact: true })).toBeVisible();
		});
	}
});

test.describe('step 4: who and the create request', () => {
	test('link_card_is_chosen_at_first', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep4(page);
		await expect(linkCard(page)).toBeChecked();
		await expect(onlyMeCard(page)).not.toBeChecked();
	});

	test('year_end_defaults_send_link_year_end_set_zones_and_one_reveal_question', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page, '  우리 연말  ');
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		expect(body.title.trim()).toBe('우리 연말');
		expect(body.visibility).toBe('link');
		expect(body.question_set).toBe('year_end');
		expect(beforeOf(body).map((x) => ({ text: x.text, zone: x.zone }))).toEqual(YEAR_END);
		const after = afterOf(body);
		expect(after).toHaveLength(1);
		expect(after[0]?.text).toBe(REVEAL_Q_YEAR_END);
	});

	test('relationship_set_sends_its_questions_zones_and_reveal_question', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page, '곁의 사람들', '관계 회고');
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		expect(body.question_set).toBe('relationship');
		expect(beforeOf(body).map((x) => ({ text: x.text, zone: x.zone }))).toEqual(RELATIONSHIP);
		expect(afterOf(body).map((x) => x.text)).toEqual([REVEAL_Q_RELATIONSHIP]);
	});

	// #294: 세트 질문의 문장·구역과 공개일 질문은 서버 GET /season-options에서 온다(seasons 계약 #172·#295 Q-295d,
	// "웹은 이 값으로 POST /seasons의 questions를 채운다"). 서버 데이터가 바뀌면 앱을 다시 내지 않아도 요청이 따라 바뀐다.
	test('set_questions_zones_and_reveal_question_come_from_season_options', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		const fromServer = [
			{ text: '서버가 준 지난날 질문은?', zone: 'past' },
			{ text: '서버가 준 다가올 날 질문은?', zone: 'future' }
		] as const;
		api.on('GET /season-options', () => ({
			status: 200,
			body: {
				...SEASON_OPTIONS,
				question_sets: SEASON_OPTIONS.question_sets.map((x) =>
					x.key === 'year_end' ? { ...x, questions: fromServer, reveal_question: '서버가 준 공개일 질문은?' } : x
				)
			}
		}));
		await toStep2(page, '연말 회고');
		for (const x of fromServer) await expect(page.getByText(x.text, { exact: true })).toBeVisible();
		// 웹이 따로 가진 문장 표를 쓰지 않는다
		await expect(page.getByText(YEAR_END[0]?.text ?? '', { exact: true })).toHaveCount(0);
		await next(page).click();
		await expect(page.getByText('서버가 준 공개일 질문은?', { exact: true }).first()).toBeVisible();
		await seasonNameField(page).fill('서버 세트');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		expect(beforeOf(body).map((x) => ({ text: x.text, zone: x.zone }))).toEqual(fromServer);
		expect(afterOf(body).map((x) => x.text)).toEqual(['서버가 준 공개일 질문은?']);
	});

	// 공개 전 질문 항목의 구역 순위는 배열 순서대로 줄지 않는다(계약 #295, 어기면 400 invalid_questions. 서버는 다시 늘어놓지 않는다)
	test('create_request_lists_questions_in_zone_order_so_the_server_accepts_it', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep2(page, '연말 회고');
		await addQuestion(page, '다가올 날에 더한 질문은?', '다가올 날');
		await addQuestion(page, '지난날에 더한 질문은?', '지난날');
		await next(page).click();
		await seasonNameField(page).fill('구역 순서');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		const rank = { past: 0, present: 1, future: 2 } as Record<string, number>;
		const ranks = beforeOf(body).map((x) => rank[String(x.zone)] ?? -1);
		expect(ranks.every((r) => r >= 0)).toBe(true);
		expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
		await expect.poll(() => api.created).toBe(1);
	});

	test('custom_set_sends_custom', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep2(page, '직접 짓기');
		await addQuestion(page, '직접 지은 질문은?');
		await next(page).click();
		await seasonNameField(page).fill('내 질문들');
		await next(page).click();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const body = lastCreateBody(api);
		expect(body.question_set).toBe('custom');
		expect(beforeOf(body).find((x) => x.text === '직접 지은 질문은?')?.zone).toBe('present');
	});

	test('only_me_sends_private', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page);
		await onlyMeCard(page).click();
		await expect(onlyMeCard(page)).toBeChecked();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		expect(lastCreateBody(api).visibility).toBe('private');
	});

	test('pressing_create_twice_sends_one_request', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		api.on('POST /seasons', (call, a) => ({ ...a.defaultReply(call), delayMs: 800 }));
		await toStep4(page);
		await createButton(page).click();
		await createButton(page)
			.click({ timeout: 500 })
			.catch(() => undefined);
		await page.waitForTimeout(1500);
		expect(api.callsTo('POST /seasons')).toHaveLength(1);
	});
});
