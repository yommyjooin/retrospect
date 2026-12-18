// 남의 아지트 시즌 안 화면의 한마디 불러오기 실패, 쓰기 실패·거절·요청 수(#511).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 경계 표("쓰기 중 방문 불가로 바뀜": #495 규칙으로 판정,
// "쓰기 실패": 12-17 #546에 그 답의 입력 줄 위 오류 줄·"쓰기"를 다시 누름으로 바뀜, "요청 수": 마당과 같은 안내, 숫자 없음),
// docs/design/flows/07-after-reveal.md "화면 상태"(한마디 불러오기 실패: 한마디 자리에 한 줄 + "다시 시도하기", 답과 입력 줄은 그대로,
// 쓰기 거절 × 답 상태가 바뀜, 쓰기 거절 × 요청 수(429): 입력 줄 위 오류 줄, 숫자·남은 초 없음, "쓰기"는 막지 않음, 쓰기 실패 × 서버 오류·끊김),
// 계약 contracts/comments.md(POST 403 not_participant, 404 not_found, 409 nickname_required, 429 too_many_requests + Retry-After).
// 거절 안내·오류 줄 문구는 여기서 보지 않는다. 응답마다의 자리·역할·GONE_LINE은 request-results.e2e.ts(flows 7 "한마디 요청 결과")가 본다.
import { expect, test, type Page } from '@playwright/test';
import type { Reply } from '../flow-03/fake-api';
import { GET_COMMENTS, POST_COMMENT } from '../hanmadi/fake-comments';
import { WROTE_TOAST, waitForNotice } from '../hanmadi/helpers';
import { C, othersOnGaram, rateLimitedByMe } from '../hanmadi/scenarios';
import {
	BODY,
	O,
	O_SEASON,
	answerArticle,
	errorLinesIn,
	expectErrorLineAbove,
	inputIn,
	itemIn,
	itemsIn,
	onGaramQ1,
	openAzitSeason,
	q,
	retryIn,
	sendIn,
	toast
} from './helpers';
import { installAzitHanmadi } from './fake';

// #568 acceptance-change(12-19 대표 U1): 시즌 안 화면 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다(목록 카드 + 한 장 화면).
// 이 파일은 앞 판(답 article 안의 한마디)을 본다. 새 규칙은 ../season-view/(목록 카드·한 장·부르는 때·실패 줄)와 이 폴더 request-results·parity-results(한 장 화면)가 본다.
test.skip(true, '#568: 시즌 안 목록에서 한마디가 한 장 화면으로 옮겼다(../season-view)');

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DRAFT = '보내지 못해도 남아 있어야 하는 한마디';

test.describe('loading comments fails', () => {
	for (const [id, fail] of [
		['service_unavailable', { status: 503, body: { error: 'unavailable' } }],
		['network_lost', { status: 0, abort: true }]
	] as const) {
		test(`load_${id}_shows_one_line_and_retry_under_that_answer_and_keeps_the_answer_body`, async ({ page }) => {
			const fake = await installAzitHanmadi(page, othersOnGaram());
			let failing = true;
			fake.comments.on(GET_COMMENTS, () => (failing ? fail : undefined));
			await page.goto(O_SEASON);
			const a0 = answerArticle(page, q(0));
			await expect(retryIn(a0)).toBeVisible({ timeout: 10_000 });
			// 답 본문과 입력 줄은 그대로
			await expect(a0).toContainText(BODY.garamQ0);
			await expect(inputIn(a0)).toBeVisible();
			await expect(itemIn(a0, C.skyOnGaram)).toHaveCount(0);
			failing = false;
			const before = fake.comments.callsTo(GET_COMMENTS).length;
			await retryIn(a0).click();
			await expect(itemsIn(a0)).toHaveCount(2);
			await expect(retryIn(a0)).toHaveCount(0);
			expect(fake.comments.callsTo(GET_COMMENTS).length).toBeGreaterThan(before);
		});
	}

	test('load_failure_of_one_answer_does_not_hide_the_other_answer_comments', async ({ page }) => {
		const fake = await installAzitHanmadi(page, [...othersOnGaram(), ...onGaramQ1()]);
		const q0 = fake.comments.answerIdOf(O, 0);
		fake.comments.on(GET_COMMENTS, (call) =>
			call.path === `/answers/${q0}/comments` ? { status: 503, body: { error: 'unavailable' } } : undefined
		);
		await page.goto(O_SEASON);
		const a0 = answerArticle(page, q(0));
		const a1 = answerArticle(page, q(1));
		await expect(retryIn(a0)).toBeVisible({ timeout: 10_000 });
		await expect(itemsIn(a1)).toHaveCount(2);
		await expect(retryIn(a1)).toHaveCount(0);
		await expect(a1).toContainText(BODY.garamQ1);
	});
});

test.describe('server or network failure while writing', () => {
	for (const [id, fail] of [
		['server_error', { status: 500, body: { error: 'unavailable' } }],
		['service_unavailable', { status: 503, body: { error: 'unavailable' } }],
		['network_lost', { status: 0, abort: true }]
	] as const) {
		test(`write_${id}_shows_an_error_line_above_the_input_and_keeps_the_draft`, async ({ page }) => {
			const { comments } = await openAzitSeason(page, othersOnGaram());
			comments.on(POST_COMMENT, () => fail);
			const a0 = answerArticle(page, q(0));
			await inputIn(a0).fill(DRAFT);
			await sendIn(a0).click();
			await expectErrorLineAbove(a0, inputIn(a0));
			await expect(inputIn(a0)).toHaveValue(DRAFT);
			await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
			await expect(itemsIn(a0)).toHaveCount(2);
			await expect(itemIn(a0, DRAFT)).toHaveCount(0);
		});
	}

	test('pressing_send_again_after_a_network_failure_writes_the_comment_once', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		let n = 0;
		comments.on(POST_COMMENT, () => (n++ === 0 ? { status: 0, abort: true } : undefined));
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(DRAFT);
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		await expect(sendIn(a0)).toBeEnabled();
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a0).first()).toContainText(DRAFT);
		await expect(inputIn(a0)).toHaveValue('');
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(2);
		expect(comments.comments.filter((c) => c.body === DRAFT)).toHaveLength(1);
	});

	test('a_write_failure_on_one_answer_does_not_touch_the_other_answer_input', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		comments.on(POST_COMMENT, () => ({ status: 503, body: { error: 'unavailable' } }));
		const a0 = answerArticle(page, q(0));
		const a1 = answerArticle(page, q(1));
		await inputIn(a0).fill(DRAFT);
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		await expect(inputIn(a1)).toHaveValue('');
		await expect(errorLinesIn(a1)).toHaveCount(0);
	});
});

test.describe('server refuses the comment', () => {
	test('answer_made_private_while_writing_shows_a_notice_and_keeps_the_draft', async ({ page }) => {
		// 다른 기기에서 가람이 그 답을 나만 보기로 바꿨다 → 서버 404 not_found
		const { api, comments } = await openAzitSeason(page, othersOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(DRAFT);
		api.makePrivate(O, q(0));
		await sendIn(a0).click();
		await waitForNotice(page);
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
		await expect(inputIn(a0)).toHaveValue(DRAFT);
		await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
		await expect(itemIn(a0, DRAFT)).toHaveCount(0);
	});

	for (const [id, refuse] of [
		['not_participant_403', { status: 403, body: { error: 'not_participant' } }],
		['not_found_404', { status: 404, body: { error: 'not_found' } }],
		['nickname_required_409', { status: 409, body: { error: 'nickname_required' } }],
		['not_revealed_409', { status: 409, body: { error: 'not_revealed' } }]
	] as const) {
		test(`write_refused_${id}_shows_a_notice_and_keeps_the_draft`, async ({ page }) => {
			const { comments } = await openAzitSeason(page, othersOnGaram());
			comments.on(POST_COMMENT, () => refuse);
			const a0 = answerArticle(page, q(0));
			await inputIn(a0).fill(DRAFT);
			await sendIn(a0).click();
			await waitForNotice(page);
			await expect(inputIn(a0)).toHaveValue(DRAFT);
			await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
			await expect(itemIn(a0, DRAFT)).toHaveCount(0);
			// 답 본문은 그대로
			await expect(a0).toContainText(BODY.garamQ0);
		});
	}
});

/** 429 응답(계약 POST 11단계): Retry-After 초는 화면에 나오면 안 된다 */
const TOO_MANY: Reply = { status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': '37' } };

async function expectNoNumberInErrorLines(page: Page): Promise<void> {
	const texts = (await errorLinesIn(answerArticle(page, q(0))).allInnerTexts()).map((t) => t.trim());
	expect(texts.length).toBeGreaterThan(0);
	for (const t of texts) {
		expect(t).not.toMatch(/\d/);
		expect(t).not.toMatch(/초|개/);
	}
}

test.describe('too many comment requests (429)', () => {
	test('too_many_requests_shows_an_error_line_without_numbers_and_keeps_the_draft', async ({ page }) => {
		// 60초 안에 이미 10개(가람·하늘·내 답에 나눠 씀) → 가짜 서버가 429
		const { comments } = await openAzitSeason(page, rateLimitedByMe());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(DRAFT);
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		await expectNoNumberInErrorLines(page);
		await expect(inputIn(a0)).toHaveValue(DRAFT);
		await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
		await expect(itemIn(a0, DRAFT)).toHaveCount(0);
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
	});

	test('send_stays_enabled_after_too_many_requests_and_pressing_it_sends_again', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		let n = 0;
		comments.on(POST_COMMENT, () => (n++ === 0 ? TOO_MANY : undefined));
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(DRAFT);
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		await expect(sendIn(a0)).toBeEnabled();
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a0).first()).toContainText(DRAFT);
		expect(comments.callsTo(POST_COMMENT)).toHaveLength(2);
	});

	test('retry_after_seconds_are_never_shown_on_screen', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		comments.on(POST_COMMENT, () => TOO_MANY);
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill(DRAFT);
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		expect(await page.evaluate(() => document.body.innerText)).not.toContain('37');
	});
});
