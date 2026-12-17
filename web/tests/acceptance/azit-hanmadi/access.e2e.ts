// 남의 아지트 시즌 안 화면에서 한마디가 없어야 하는 사람·상태(#511).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 자리 표("방문 불가": 시즌 안 화면 없다, "시즌 안 빈 상태"), 경계 표("`401`": 웹 첫 주소),
// "서버가 내려주는 것과 숨기는 것"(답 본문 = 답 목록 범위 안에서 거름: 볼 수 있는 계정이 아니면 남의 답이 없다),
// docs/design/flows/07-after-reveal.md "권한" 표(로그인한 함께하지 않은 사람·처음 온 사람: 보기·쓰기 안 됨),
// 계약 contracts/answers.md GET /invites/{code}/answers(#501 author_nickname, 범위 밖의 답은 나오지 않는다), contracts/azits.md(방문 불가 404),
// contracts/comments.md(볼 수 있는 계정이 아니면 403).
import { expect, test, type Page } from '@playwright/test';
import { SEASON_EMPTY, decodedPath, seasonPath } from '../azit-visit/helpers';
import { OWNER, seedsWithoutMe } from '../flow-03/fake-api';
import { anyCommentInput, anyCommentList } from '../hanmadi/helpers';
import { C, othersOnGaram } from '../hanmadi/scenarios';
import { ANSWERS, CODE, installAzitHanmadi, jointOwners, type AzitHanmadi } from './fake';
import { BODY, O, O_SEASON, answerArticle, q } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 화면이 답 목록이나 아지트 조회를 부른 뒤 조금 더 기다린다(늦게 그리는 것까지 보려고) */
async function settle(page: Page, fake: AzitHanmadi): Promise<void> {
	await expect
		.poll(() => fake.api.calls.some((c) => c.path.startsWith('/azits/') || c.path.endsWith('/answers')), {
			timeout: 10_000
		})
		.toBe(true);
	await page.waitForTimeout(1_000);
}

/** 답 본문·한마디·입력 줄이 없고 한마디 요청도 없다 */
async function expectNoAnswerOrHanmadi(page: Page, fake: AzitHanmadi): Promise<void> {
	const text = await page.evaluate(() => document.body.innerText);
	expect(text).not.toContain(BODY.garamQ0);
	expect(text).not.toContain(BODY.garamQ1);
	expect(text).not.toContain(C.skyOnGaram);
	await expect(page.getByRole('article')).toHaveCount(0);
	await expect(anyCommentInput(page)).toHaveCount(0);
	await expect(anyCommentList(page)).toHaveCount(0);
	expect(fake.comments.calls, '한마디 경로 요청이 없다').toEqual([]);
}

test.describe('logged out', () => {
	test('logged_out_person_opening_the_azit_season_address_lands_on_the_first_address_without_comment_requests', async ({
		page
	}) => {
		const fake = await installAzitHanmadi(page, othersOnGaram(), { flow: { loggedIn: false } });
		await page.goto(O_SEASON);
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await page.waitForTimeout(500);
		expect(fake.comments.calls).toEqual([]);
		await expect(anyCommentInput(page)).toHaveCount(0);
	});
});

test.describe('person who did not join the season', () => {
	test('not_joined_person_sees_no_owner_answer_no_write_line_and_asks_no_comments', async ({ page }) => {
		// 나(털실)는 이 시즌에 답이 없다(볼 수 있는 계정 아님). 가람과 함께한 시즌도 없다 → 아지트 조회 404, 답 목록은 범위 밖이라 빈 목록
		const fake = await installAzitHanmadi(page, othersOnGaram(), {
			flow: { seeds: seedsWithoutMe() },
			owners: [{ nickname: O, joint: [] }]
		});
		await page.goto(O_SEASON);
		await settle(page, fake);
		await expectNoAnswerOrHanmadi(page, fake);
	});

	test('when_the_answer_list_says_404_there_is_no_owner_answer_no_write_line_and_no_comment_request', async ({
		page
	}) => {
		// 코드가 틀렸거나 그사이 시즌이 지워짐 → 답 목록 404
		const fake = await installAzitHanmadi(page, othersOnGaram(), { owners: [{ nickname: O, joint: [] }] });
		fake.api.on(ANSWERS, () => ({ status: 404, body: { error: 'not_found' } }));
		await page.goto(O_SEASON);
		await settle(page, fake);
		await expectNoAnswerOrHanmadi(page, fake);
	});
});

test.describe('owner without answers', () => {
	test('season_page_of_an_owner_without_answers_has_no_write_line_and_asks_no_comments', async ({ page }) => {
		// 시즌 주인 솔방울은 답이 없다 → 시즌 안 빈 상태. 쓸 답이 없으니 쓰기 줄도 없다
		const fake = await installAzitHanmadi(page, othersOnGaram(), { owners: jointOwners([OWNER]) });
		await page.goto(seasonPath(OWNER, CODE));
		await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
		await page.waitForTimeout(800);
		await expect(anyCommentInput(page)).toHaveCount(0);
		await expect(anyCommentList(page)).toHaveCount(0);
		expect(fake.comments.calls).toEqual([]);
		expect(decodedPath(page)).toBe(`/azit/${OWNER}/${CODE}`);
	});
});

test.describe('only the owner answers carry comments', () => {
	test('other_peoples_answers_and_their_comments_are_not_on_the_owner_season_page', async ({ page }) => {
		// 하늘의 답에 달린 한마디는 가람의 시즌 안 화면에 없다
		const { comments } = await installAzitHanmadi(page, [
			...othersOnGaram(),
			{ on: { by: '하늘', q: 0 }, by: '눈오리', body: '하늘 답에 남긴 눈오리의 한마디', at: '2026-12-26T01:00:00Z' }
		]);
		await page.goto(O_SEASON);
		await expect(answerArticle(page, q(0))).toContainText(BODY.garamQ0);
		await page.waitForTimeout(800);
		expect(await page.evaluate(() => document.body.innerText)).not.toContain('하늘 답에 남긴 눈오리의 한마디');
		const skyAnswer = comments.answerIdOf('하늘', 0);
		expect(comments.calls.filter((c) => c.path.includes(skyAnswer))).toEqual([]);
	});
});
