// 넘겨보기 카드와 남의 아지트 시즌 안 화면이 같은 답의 한마디를 같게 보인다(#511).
// 두 화면은 같은 가짜 서버(흐름 03 세계 + 한마디 가짜)를 본다. 그래서 같은 답의 한마디 수·순서(글 목록)가 같아야 한다.
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 자리 표("한마디 불러오기": 마당 읽기 시트와 같은 방법(#495 계약),
// "한마디 순서": 한마디 계약의 순서(최신순), "쓰기 줄": 규칙은 마당 쓰기와 같다), 경계 표("두 기기": 서버 값이라 같다),
// features.json azit-visit-hanmadi "같은 답의 한마디 수·순서가 넘겨보기와 같다".
import { expect, test, type Page } from '@playwright/test';
import { openQuestionFlip } from '../flow-03-flip/helpers';
import { WROTE_TOAST, commentItems, itemTexts } from '../hanmadi/helpers';
import { C, withMineOnGaram } from '../hanmadi/scenarios';
import { installAzitHanmadi } from './fake';
import {
	O,
	O_SEASON,
	Q1_NEW,
	Q1_OLD,
	answerArticle,
	bodiesOf,
	inputIn,
	itemTextsIn,
	itemsIn,
	onGaramQ1,
	q,
	sendIn,
	toast
} from './helpers';

// #568 acceptance-change(12-19 대표 U1): 시즌 안 화면 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다(목록 카드 + 한 장 화면).
// 이 파일은 앞 판(답 article 안의 한마디)을 본다. 새 규칙은 ../season-view/(목록 카드·한 장·부르는 때·실패 줄)와 이 폴더 request-results·parity-results(한 장 화면)가 본다.
test.skip(true, '#568: 시즌 안 목록에서 한마디가 한 장 화면으로 옮겼다(../season-view)');

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const KNOWN = [C.meOnGaram, C.duckOnGaram, C.skyOnGaram, Q1_NEW, Q1_OLD];

async function flipBodies(page: Page, question: number, count: number): Promise<string[]> {
	await openQuestionFlip(page, q(question), O);
	await expect(commentItems(page)).toHaveCount(count);
	return bodiesOf(await itemTexts(page), KNOWN);
}

async function azitBodies(page: Page, question: number, count: number): Promise<string[]> {
	await page.goto(O_SEASON);
	const a = answerArticle(page, q(question));
	await expect(itemsIn(a)).toHaveCount(count);
	return bodiesOf(await itemTextsIn(a), KNOWN);
}

test.describe('same comments as the flip card', () => {
	test('azit_season_page_shows_the_same_comments_in_the_same_order_as_the_flip_card', async ({ page }) => {
		await installAzitHanmadi(page, [...withMineOnGaram(), ...onGaramQ1()]);
		const flip0 = await flipBodies(page, 0, 3);
		const flip1 = await flipBodies(page, 1, 2);
		const azit0 = await azitBodies(page, 0, 3);
		const azit1 = await azitBodies(page, 1, 2);
		expect(azit0).toEqual(flip0);
		expect(azit1).toEqual(flip1);
		// 둘 다 최신순이다
		expect(azit0).toEqual([C.meOnGaram, C.duckOnGaram, C.skyOnGaram]);
		expect(azit1).toEqual([Q1_NEW, Q1_OLD]);
	});

	test('a_comment_written_on_the_azit_page_is_at_the_top_of_the_flip_card', async ({ page }) => {
		const text = '아지트에서 쓰고 마당에서 다시 보는 한마디';
		await installAzitHanmadi(page, withMineOnGaram());
		await page.goto(O_SEASON);
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(3);
		await inputIn(a0).fill(text);
		await sendIn(a0).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		await expect(itemsIn(a0)).toHaveCount(4);
		const azit = bodiesOf(await itemTextsIn(a0), [text, ...KNOWN]);
		await openQuestionFlip(page, q(0), O);
		await expect(commentItems(page)).toHaveCount(4);
		const flip = bodiesOf(await itemTexts(page), [text, ...KNOWN]);
		expect(flip[0]).toBe(text);
		expect(azit).toEqual(flip);
	});
});
