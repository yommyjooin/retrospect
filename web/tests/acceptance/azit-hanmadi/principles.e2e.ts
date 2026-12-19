// 남의 아지트 시즌 안 화면의 한마디 원칙(#511): 누르는 것 48×48px 이상, 글자 13px 이상(입력칸 16px 이상), 한마디 개수·점수·진행이 없다.
// 명세: AGENTS.md 원칙(점수·랭킹 없음), web-client-rules.md 1-3(48px·13px), docs/design/flows/07-after-reveal.md "최소 범위 [12/25]"
// "쓰는 곳과 보이는 것" "개수"(한마디 개수를 어디에도 보이지 않는다), flows 11 "남의 아지트"(개수 없음), ../azit-visit/principles.e2e.ts와 같은 방식.
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { countLeaks } from '../hanmadi/comment-rules';
import { GET_COMMENTS, POST_COMMENT } from '../hanmadi/fake-comments';
import { WROTE_TOAST, textAndLabelsOf } from '../hanmadi/helpers';
import { withMineOnGaram } from '../hanmadi/scenarios';
import { installAzitHanmadi } from './fake';
import {
	O_SEASON,
	answerArticle,
	datesIn,
	expectErrorLineAbove,
	inputIn,
	itemsIn,
	onGaramQ1,
	openAzitSeason,
	q,
	retryIn,
	sendIn,
	toast
} from './helpers';

// #568 acceptance-change(12-19 대표 U1): 시즌 안 화면 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다(목록 카드 + 한 장 화면).
// 이 파일은 앞 판(답 article 안의 한마디)을 본다. 새 규칙은 ../season-view/(목록 카드·한 장·부르는 때·실패 줄)와 이 폴더 request-results·parity-results(한 장 화면)가 본다.
test.skip(true, '#568: 시즌 안 목록에서 한마디가 한 장 화면으로 옮겼다(../season-view)');

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function check(page: Page, screen: string): Promise<void> {
	await page.waitForTimeout(400);
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자·16px 미만 입력칸`).toEqual([]);
}

/** 그 답 안 글·라벨에 한마디 개수가 숫자로 없다(날짜 글은 뺀다) */
async function expectNoCountIn(page: Page, question: number, count: number): Promise<void> {
	const a = answerArticle(page, q(question));
	await expect(itemsIn(a)).toHaveCount(count);
	const text = await textAndLabelsOf(a);
	expect(countLeaks(text, count, datesIn(text))).toEqual([]);
}

test.describe('touch and text rules', () => {
	test('season_page_with_comments_and_write_lines_meets_touch_and_text_rules', async ({ page }) => {
		await openAzitSeason(page, [...withMineOnGaram(), ...onGaramQ1()]);
		await expect(itemsIn(answerArticle(page, q(0)))).toHaveCount(3);
		await expect(itemsIn(answerArticle(page, q(1)))).toHaveCount(2);
		await check(page, '한마디가 있는 시즌 안 화면');
	});

	test('comment_load_failure_meets_touch_and_text_rules', async ({ page }) => {
		const fake = await installAzitHanmadi(page, withMineOnGaram());
		fake.comments.on(GET_COMMENTS, () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto(O_SEASON);
		await expect(retryIn(answerArticle(page, q(0)))).toBeVisible({ timeout: 10_000 });
		await check(page, '한마디 불러오기 실패');
	});

	test('write_failure_line_meets_touch_and_text_rules', async ({ page }) => {
		const { comments } = await openAzitSeason(page, withMineOnGaram());
		comments.on(POST_COMMENT, () => ({ status: 503, body: { error: 'unavailable' } }));
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill('보내지 못한 한마디');
		await sendIn(a0).click();
		await expectErrorLineAbove(a0, inputIn(a0));
		await check(page, '한마디 쓰기 실패');
	});
});

test.describe('no comment counts', () => {
	test('an_answer_with_three_comments_shows_no_comment_count', async ({ page }) => {
		await openAzitSeason(page, withMineOnGaram());
		await expectNoCountIn(page, 0, 3);
	});

	test('after_writing_the_fourth_comment_no_count_appears', async ({ page }) => {
		await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await inputIn(a0).fill('네 번째로 남기는 한마디');
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expectNoCountIn(page, 0, 4);
	});

	test('season_page_with_comments_shows_no_count_progress_or_score', async ({ page }) => {
		await openAzitSeason(page, [...withMineOnGaram(), ...onGaramQ1()]);
		await expect(itemsIn(answerArticle(page, q(0)))).toHaveCount(3);
		await expect(itemsIn(answerArticle(page, q(1)))).toHaveCount(2);
		const text = await page.evaluate(() => document.body.innerText);
		expect(text).not.toMatch(/한마디\s*[(:·]?\s*\d+/);
		expect(text).not.toMatch(/\d+\s*(개|명|번째)/);
		expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
		expect(text).not.toMatch(/연속|랭킹|점수|달성|레벨/);
		await expect(page.getByRole('progressbar')).toHaveCount(0);
	});
});
