// 질문 시트 "질문에 답하기": [질문](2-1, "내 답"/"쓰기" 칩, 나만 보는 답 이름 4-5), [함께한 사람] 남기기 전(2-3)·남긴 뒤(2-4)·사람 줄(2-5),
// 불러오지 못함(2-6)과 다시 시도하기.
// 명세: design/current/flow-02-before.md 2-1·2-3·2-4·2-5·2-6·4-5·"토큰과 부품" 접근성, docs/design/flows.md 2절(질문 시트 표, 분기표,
// 빈 상태·로딩·오류), contracts/answers.md(시즌 요약 participants 순서, 답 목록), 이슈 #168 결정 댓글(is_private).
import { expect, test } from '@playwright/test';
import { QUESTIONS, installApi, q } from './fake-api';
import {
	inviteButtons,
	myAnswerRow,
	openSheet,
	openYard,
	peopleTab,
	personBubble,
	personRow,
	pinDeviceClock,
	privateRow,
	questionSheet,
	questionsTab,
	SAME_YEAR_BEFORE_REVEAL,
	writeRow
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const MINE = [
	{ question: 0, body: '뜨개질하다 웃었다' },
	{ question: 1, body: '창문 열기', is_private: true }
];

test.describe('questions tab (2-1, 4-5)', () => {
	test('rows_show_my_answer_chip_or_write_chip_and_private_answer_has_its_own_name', async ({ page }) => {
		await installApi(page, { mine: MINE, others: ['몽글'] });
		await openYard(page);
		await openSheet(page);
		await expect(questionsTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(questionSheet(page).getByText('하나만 남겨도 괜찮아요.', { exact: true })).toBeVisible();
		await expect(myAnswerRow(page, q(0))).toBeVisible();
		await expect(myAnswerRow(page, q(0))).toContainText('내 답');
		// 4-5: 칩은 "내 답" 그대로, 이름만 "…, 나만 보는 내 답 보기"(12-05, #479 PM 판단으로 "열기" → "보기")
		await expect(privateRow(page, q(1))).toBeVisible();
		await expect(privateRow(page, q(1))).toContainText('내 답');
		await expect(myAnswerRow(page, q(1))).toHaveCount(0);
		await expect(writeRow(page, q(2))).toBeVisible();
		await expect(writeRow(page, q(2))).toContainText('쓰기');
		await expect(writeRow(page, q(2))).not.toContainText('내 답');
	});

	test('rows_keep_the_season_order_and_hide_the_reveal_day_question', async ({ page }) => {
		await installApi(page, { mine: MINE });
		await openYard(page);
		await openSheet(page);
		const ys: number[] = [];
		for (const row of [myAnswerRow(page, q(0)), privateRow(page, q(1)), writeRow(page, q(2))]) {
			const box = await row.boundingBox();
			ys.push(box?.y ?? Number.NaN);
		}
		expect(ys).toEqual([...ys].sort((a, b) => a - b));
		const after = QUESTIONS.find((x) => x.answer_phase === 'after_reveal');
		expect(await questionSheet(page).innerText()).not.toContain(after?.text ?? '?');
	});

	test('question_sheet_shows_no_count_progress_or_remaining_number', async ({ page }) => {
		await installApi(page, { mine: MINE });
		await openYard(page);
		await openSheet(page);
		await expect(myAnswerRow(page, q(0))).toBeVisible();
		const text = await questionSheet(page).innerText();
		expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
		expect(text).not.toMatch(/\d+\s*(개|%|명)/);
		expect(text).not.toMatch(/남은/);
		await expect(page.getByRole('progressbar')).toHaveCount(0);
		await expect(page.getByRole('meter')).toHaveCount(0);
	});
});

test.describe('people tab (2-3, 2-4, 2-5)', () => {
	test('before_leaving_the_people_tab_has_one_line_and_invite_link_and_no_names', async ({ page }) => {
		await installApi(page, { others: ['몽글', '눈오리'] });
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		await expect(
			questionSheet(page).getByText('답을 하나 남기면 함께한 사람이 보여요.', {
				exact: true
			})
		).toBeVisible();
		await expect(
			questionSheet(page).getByRole('button', {
				name: '초대 링크 보내기',
				exact: true
			})
		).toBeVisible();
		const text = await questionSheet(page).innerText();
		expect(text).not.toContain('몽글');
		expect(text).not.toContain('눈오리');
		await expect(questionSheet(page).getByRole('listitem')).toHaveCount(0);
	});

	test('after_leaving_me_comes_first_then_others_in_korean_alphabetical_order', async ({ page }) => {
		await installApi(page, {
			mine: MINE,
			others: ['몽글', '하늘', '가람', '눈오리']
		});
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		const rows = questionSheet(page).getByRole('listitem');
		await expect(rows).toHaveCount(5);
		const texts = await rows.allInnerTexts();
		const order = texts.map((t) => ['털실', '가람', '눈오리', '몽글', '하늘'].find((n) => t.includes(n)));
		expect(order).toEqual(['털실', '가람', '눈오리', '몽글', '하늘']);
		// 나 맨 위에 "나" 표(flows 2 질문 시트 표)
		await expect(personRow(page, '털실')).toContainText('나');
	});

	test('after_leaving_the_list_has_no_headers_counts_or_wrote_marks', async ({ page }) => {
		await installApi(page, {
			mine: MINE,
			others: ['몽글', '하늘', '가람', '눈오리']
		});
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		await expect(questionSheet(page).getByRole('listitem')).toHaveCount(5);
		const text = await questionSheet(page).innerText();
		expect(text).not.toMatch(/썼어요|\d+\s*(개|명)|답을 하나 남기면/);
		// ㄱ·ㄴ·ㄷ 머리글 없음
		expect(text.split('\n').map((l) => l.trim())).not.toContain('ㄱ');
	});

	test('after_leaving_invite_link_is_at_the_bottom_of_the_list', async ({ page }) => {
		await installApi(page, { mine: MINE, others: ['몽글', '가람'] });
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		const invite = questionSheet(page).getByRole('button', {
			name: '초대 링크 보내기',
			exact: true
		});
		await expect(invite).toBeVisible();
		const last = await questionSheet(page).getByRole('listitem').last().boundingBox();
		const inv = await invite.boundingBox();
		expect(inv?.y ?? 0).toBeGreaterThan(last?.y ?? Number.POSITIVE_INFINITY);
	});

	test('when_i_am_the_only_person_the_list_has_just_my_row_and_no_empty_message', async ({ page }) => {
		await installApi(page, { mine: MINE, others: [] });
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		await expect(questionSheet(page).getByRole('listitem')).toHaveCount(1);
		await expect(personRow(page, '털실')).toBeVisible();
		await expect(questionSheet(page).getByText('답을 하나 남기면 함께한 사람이 보여요.')).toHaveCount(0);
	});

	test('tapping_a_person_row_closes_the_sheet_and_shows_the_nickname_bubble_in_the_yard', async ({
		page
	}) => {
		await pinDeviceClock(page);
		await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL, mine: MINE, others: ['몽글', '가람'] });
		await openYard(page);
		await openSheet(page);
		await peopleTab(page).click();
		await personRow(page, '몽글').click();
		await expect(questionSheet(page)).toBeHidden();
		await expect(personBubble(page, '몽글')).toBeVisible();
	});

	test('yard_with_sheet_closed_still_has_exactly_one_invite_button_in_the_head', async ({ page }) => {
		await installApi(page, { mine: MINE, others: ['몽글'] });
		await openYard(page);
		await expect(inviteButtons(page)).toHaveCount(1);
	});
});

// 2-6: [질문] 칸은 내 답과 그 상태(나만 보기, is_private)가 있어야 그릴 수 있다. 상태는 GET /invites/{code}/answers에만 있다
// (요약은 has_mine뿐). 그래서 그 요청이 실패하면 [질문] 칸이 불러오지 못한 상태다(README "명세를 읽은 방법").
test.describe('questions tab fails to load (2-6)', () => {
	test('failed_load_keeps_the_sheet_shape_and_shows_one_line_and_retry', async ({ page }) => {
		const api = await installApi(page, { mine: MINE, others: ['몽글'] });
		api.on('GET /invites/{code}/answers', () => ({
			status: 500,
			body: { error: 'unavailable' }
		}));
		await openYard(page);
		await openSheet(page);
		await expect(
			questionSheet(page).getByText('질문을 불러오지 못했어요.', {
				exact: true
			})
		).toBeVisible();
		await expect(
			questionSheet(page).getByRole('button', {
				name: '다시 시도하기',
				exact: true
			})
		).toBeVisible();
		// 시안 "원칙 점검": 2-6은 role="alert"
		await expect(
			questionSheet(page).getByRole('alert').filter({ hasText: '질문을 불러오지 못했어요.' })
		).toBeVisible();
		await expect(questionsTab(page)).toBeVisible();
		await expect(peopleTab(page)).toBeVisible();
		// 틀린 칩을 그리지 않는다
		await expect(writeRow(page, q(0))).toHaveCount(0);
		await expect(myAnswerRow(page, q(0))).toHaveCount(0);
	});

	test('retry_loads_again_and_shows_the_rows', async ({ page }) => {
		const api = await installApi(page, { mine: MINE, others: ['몽글'] });
		let fail = true;
		api.on('GET /invites/{code}/answers', () =>
			fail ? { status: 500, body: { error: 'unavailable' } } : undefined
		);
		await openYard(page);
		await openSheet(page);
		const retry = questionSheet(page).getByRole('button', {
			name: '다시 시도하기',
			exact: true
		});
		await expect(retry).toBeVisible();
		const before = api.callsTo('GET /invites/{code}/answers').length;
		fail = false;
		await retry.click();
		await expect(myAnswerRow(page, q(0))).toBeVisible();
		await expect(privateRow(page, q(1))).toBeVisible();
		await expect(writeRow(page, q(2))).toBeVisible();
		await expect(questionSheet(page).getByText('질문을 불러오지 못했어요.')).toHaveCount(0);
		expect(api.callsTo('GET /invites/{code}/answers').length).toBeGreaterThan(before);
	});

	test('network_cut_also_shows_the_failed_line', async ({ page }) => {
		const api = await installApi(page, { mine: MINE });
		api.on('GET /invites/{code}/answers', () => ({ status: 0, abort: true }));
		await openYard(page);
		await openSheet(page);
		await expect(
			questionSheet(page).getByText('질문을 불러오지 못했어요.', {
				exact: true
			})
		).toBeVisible();
	});

	test('people_tab_still_works_while_the_questions_tab_failed', async ({ page }) => {
		// flows 2 "빈 상태, 로딩, 오류": [질문]과 [함께한 사람]은 따로 불러오고 따로 실패한다(추천)
		const api = await installApi(page, { mine: MINE, others: ['몽글'] });
		api.on('GET /invites/{code}/answers', () => ({
			status: 500,
			body: { error: 'unavailable' }
		}));
		await openYard(page);
		await openSheet(page);
		await expect(
			questionSheet(page).getByText('질문을 불러오지 못했어요.', {
				exact: true
			})
		).toBeVisible();
		await peopleTab(page).click();
		await expect(personRow(page, '몽글')).toBeVisible();
		await expect(personRow(page, '털실')).toBeVisible();
	});
});
