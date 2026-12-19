// 남의 아지트 시즌 안 화면(`/azit/{닉네임}/{초대 코드}`, #501): 그 시즌의 O의 답만, 시즌 마당의 질문 순서(구역·순서)로,
// 답마다 질문 한 줄 + 본문(긴 답은 다이어리처럼 접고 "더 읽기"), O의 답이 없으면 한 줄 + 뒤로(다시 부르지 않음), 머리 O의 닉네임 + 뒤로.
// 답 본문은 GET /invites/{code}/answers?author_nickname=O를 next_cursor 끝까지 받는다. 한마디 읽기·쓰기는 이번 범위가 아니다(#495 뒤).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 자리 표("시즌 안 화면", "답 순서", "시즌 안 빈 상태"), "서버가 내려주는 것과 숨기는 것"
// (답 본문 = 기존 답 목록 + 사람 거르기), contracts/answers.md GET /invites/{code}/answers(#501 author_nickname, 페이지 나누기),
// GET /invites/{code}/summary(questions 순서 = position 오름차순), seasons.md "질문 구역과 순서"(#295). PM 범위(이슈 #501 12-17) 5.
import { expect, test } from '@playwright/test';
import { lookupKey } from './fake-api';
import {
	CODE_XMAS,
	FOLD,
	MY_BODY_B,
	O,
	O_BODY_A,
	O_BODY_C,
	O_BODY_R,
	O_PRIVATE_BODY,
	QA,
	QB,
	QC,
	QR,
	READ_MORE,
	SEASON_EMPTY,
	SEASON_OWNER,
	SKY_BODY_A,
	TRY_AGAIN,
	VERY_LONG_BODY,
	VERY_LONG_TAIL,
	answerOf,
	articleQuestionOrder,
	backArrow,
	buttonOrLink,
	decodedPath,
	isClipped,
	openSeason,
	visibleText,
	world,
	xmas
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ALL_QUESTIONS = [QA, QB, QC, QR] as const;

test.describe('owner answers in yard question order', () => {
	test('season_page_shows_each_owner_answer_with_its_question_and_body', async ({ page }) => {
		await openSeason(page);
		await expect(answerOf(page, QA)).toContainText(O_BODY_A);
		await expect(answerOf(page, QC)).toContainText(O_BODY_C);
		await expect(answerOf(page, QR)).toContainText(O_BODY_R);
	});

	test('answers_follow_the_yard_question_order_not_the_order_they_were_written', async ({ page }) => {
		// 가람은 공개일 질문 → 다가올 날 → 지난날 순으로 썼다. 화면은 요약의 질문 순서(지난날 → 다가올 날 → 공개일 질문)
		await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		await expect(answerOf(page, QR)).toBeVisible();
		expect(await articleQuestionOrder(page, ALL_QUESTIONS)).toEqual([QA, QC, QR]);
	});

	test('answers_follow_the_summary_question_positions_whatever_the_question_texts', async ({ page }) => {
		// 구역 순서(지난날 0, 오늘 1, 다가올 날 2)는 position 순서와 같다(seasons #295 불변식). 질문 글 순서를 바꿔 다시 본다
		const o = world();
		o.seasons = [
			{
				...xmas([
					{ by: O, q: 2, body: O_BODY_A, at: '2026-12-01T01:00:00Z' },
					{ by: O, q: 1, body: O_BODY_C, at: '2026-12-02T01:00:00Z' },
					{ by: O, q: 0, body: O_BODY_R, at: '2026-12-03T01:00:00Z' }
				]),
				questions: [
					{ text: QC, zone: 'past' },
					{ text: QA, zone: 'present' },
					{ text: QB, zone: 'future' },
					{ text: QR, phase: 'after_reveal' }
				]
			}
		];
		await openSeason(page, O, CODE_XMAS, o);
		await expect(answerOf(page, QB)).toBeVisible();
		expect(await articleQuestionOrder(page, ALL_QUESTIONS)).toEqual([QC, QA, QB]);
	});

	test('question_without_an_owner_answer_is_not_shown', async ({ page }) => {
		await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		await expect(answerOf(page, QB)).toHaveCount(0);
		expect(await visibleText(page)).not.toContain(QB);
	});

	test('season_page_shows_no_one_elses_answers_and_no_private_answer', async ({ page }) => {
		await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		const text = await visibleText(page);
		expect(text, '하늘의 답').not.toContain(SKY_BODY_A);
		expect(text, '내 답').not.toContain(MY_BODY_B);
		expect(text, 'O의 나만 보는 답(서버가 주지 않음)').not.toContain(O_PRIVATE_BODY);
	});

	test('every_answer_list_request_is_filtered_by_the_owner_nickname', async ({ page }) => {
		const api = await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		const calls = api.callsTo('GET /invites/{code}/answers');
		expect(calls.length).toBeGreaterThanOrEqual(1);
		for (const c of calls) {
			const authors = c.query.getAll('author_nickname');
			expect(authors, c.url).toHaveLength(1);
			expect(lookupKey(authors[0] ?? ''), c.url).toBe(lookupKey(O));
		}
	});

	test('season_page_asks_the_summary_of_that_season_code', async ({ page }) => {
		const api = await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		const summary = api.callsTo('GET /invites/{code}/summary');
		expect(summary.length).toBeGreaterThanOrEqual(1);
		for (const c of [...summary, ...api.callsTo('GET /invites/{code}/answers')]) {
			expect(c.path.replace(/-/g, ''), c.url).toContain(CODE_XMAS.replace(/-/g, ''));
		}
	});

	test('answers_on_later_pages_are_fetched_with_the_cursor_until_the_end', async ({ page }) => {
		const api = await openSeason(page, O, CODE_XMAS, { ...world(), answersPageMax: 1 });
		await expect(answerOf(page, QR)).toContainText(O_BODY_R);
		await expect(answerOf(page, QA)).toContainText(O_BODY_A);
		await expect(answerOf(page, QC)).toContainText(O_BODY_C);
		const calls = api.callsTo('GET /invites/{code}/answers');
		expect(calls.length, '가람의 답 셋 = 세 페이지').toBeGreaterThanOrEqual(3);
		expect(calls[1]?.query.get('cursor')).toBe('ans-p1');
		expect(calls[2]?.query.get('cursor')).toBe('ans-p2');
		for (const c of calls) expect(lookupKey(c.query.get('author_nickname') ?? ''), c.url).toBe(lookupKey(O));
		// 다 받은 뒤에는 질문 순서로 놓는다
		expect(await articleQuestionOrder(page, ALL_QUESTIONS)).toEqual([QA, QC, QR]);
	});
});

test.describe('long answers (다이어리와 같게)', () => {
	// #568 acceptance-change(12-19 대표 U1·4줄 "ㅇㅇ"): 목록 카드는 4줄 뒤 흐림이고 "더 읽기"·"접기"가 없다. 카드를 누르면 한 장에 본문 전체.
	// 새 규칙은 ../season-view/list-card.e2e.ts(a_long_body_stops_after_four_lines_with_a_fade)·one-page.e2e.ts가 본다.
	test.skip('answer_over_eight_lines_is_folded_with_read_more_that_opens_in_place_and_folds_back', async ({ page }) => {
		const o = world();
		o.seasons = [xmas([{ by: O, q: 0, body: VERY_LONG_BODY }, { by: O, q: 2, body: O_BODY_C }])];
		await openSeason(page, O, CODE_XMAS, o);
		const a = answerOf(page, QA);
		const more = buttonOrLink(a, READ_MORE);
		await expect(more).toBeVisible();
		const tail = a.getByText(VERY_LONG_TAIL, { exact: false });
		expect(await isClipped(tail), '접힌 동안 끝 문장은 잘린다').toBe(true);
		await more.click();
		await expect(buttonOrLink(a, READ_MORE)).toHaveCount(0);
		expect(await isClipped(tail)).toBe(false);
		await expect(tail).toBeVisible();
		// 그 자리에서 펼친다
		expect(decodedPath(page)).toBe(`/azit/${O}/${CODE_XMAS}`);
		await buttonOrLink(a, FOLD).click();
		await expect(buttonOrLink(a, READ_MORE)).toBeVisible();
		expect(await isClipped(tail)).toBe(true);
	});

	test('short_answer_has_no_read_more', async ({ page }) => {
		await openSeason(page);
		await expect(answerOf(page, QC)).toBeVisible();
		await expect(buttonOrLink(answerOf(page, QC), READ_MORE)).toHaveCount(0);
	});
});

test.describe('head and empty', () => {
	// #567 안 3(12-18 대표): 주인 닉네임은 머리 줄이 아니라 띠의 주인 줄에 있다(시즌 이름 <h1> 아래, 첫 답 위)
	test('season_page_head_shows_the_owner_nickname_and_a_back_control', async ({ page }) => {
		await openSeason(page);
		await expect(answerOf(page, QA)).toBeVisible();
		await page.evaluate(() => window.scrollTo(0, 0));
		const h1 = await page.getByRole('heading', { level: 1 }).boundingBox();
		const first = await page.getByRole('article').first().boundingBox();
		expect(h1, '띠의 시즌 이름').not.toBeNull();
		expect(first, '첫 답').not.toBeNull();
		const ownerLine = await page.evaluate(
			({ name, top, bottom }) => {
				const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
				for (let n = walker.nextNode(); n; n = walker.nextNode()) {
					if (!(n.textContent ?? '').includes(name)) continue;
					const r = document.createRange();
					r.selectNodeContents(n);
					const b = r.getBoundingClientRect();
					if (b.height > 0 && b.top >= top - 1 && b.bottom <= bottom + 1) return true;
				}
				return false;
			},
			{ name: O, top: (h1?.y ?? 0) + (h1?.height ?? 0), bottom: first?.y ?? 0 }
		);
		expect(ownerLine, '시즌 이름 아래·첫 답 위에 주인 닉네임').toBe(true);
		await expect(await backArrow(page)).toBeVisible();
	});

	test('owner_with_no_answers_in_the_season_gets_one_line_and_back_and_no_refetch', async ({ page }) => {
		// 솔방울은 크리스마스 시즌 주인이고 답이 없다(함께한 시즌에는 든다)
		const api = await openSeason(page, SEASON_OWNER, CODE_XMAS);
		await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
		await expect(await backArrow(page)).toBeVisible();
		await expect(page.getByRole('article')).toHaveCount(0);
		await expect(page.getByRole('button', { name: TRY_AGAIN, exact: true })).toHaveCount(0);
		await page.waitForTimeout(1500);
		expect(api.callsTo('GET /invites/{code}/answers'), '다시 부르지 않는다').toHaveLength(1);
	});

	test('empty_season_page_line_shows_no_counts', async ({ page }) => {
		await openSeason(page, SEASON_OWNER, CODE_XMAS);
		await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
		const text = await visibleText(page);
		// 줄을 넘어 맞추지 않는다(띠의 주인 줄 "가람의 답" 다음 줄이 공개일 "12월 25일…"이다, #567 안 3)
		expect(text).not.toMatch(/\d+[ \t\u00a0]*(개|명)/);
		expect(text).not.toMatch(/답[ \t\u00a0]*\d+/);
	});
});
