// 다이어리·남의 아지트 시즌 안 화면·시즌 관리의 지난 시즌(#293).
// 명세: docs/product/requirements/diary.md 25·88·89행, docs/design/flows/09-past-season.md "지난 시즌의 답 동작", 10-season-manage.md 표(878행),
// 계약 diary.md DiarySeason.stage. 다이어리 시계는 2026-12-11이다: 11일 전에 공개된 past와, 14일이 훨씬 지난 revealed를 함께 본다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installAzit } from '../azit-visit/fake-api';
import { CODE_XMAS, O, O_BODY_A, QA, answerOf, seasonPath, world } from '../azit-visit/helpers';
import { expectReadOnlyWriter } from '../closed-season/helpers';
import { installApi as installDiary, type FakeApi, type FakeApiOptions } from '../diary/fake-api';
import {
	BB1,
	BB2,
	DIARY_PATH,
	QB1,
	QB2,
	REVEAL_GONE,
	ROW_DELETE,
	ROW_EDIT,
	ROW_LEAVE_AGAIN,
	ROW_PRIVATE,
	T_BOOK,
	actionRows,
	book,
	chooseAction,
	enterSeason,
	lastPatch,
	lastPatchSent,
	openActions,
	paper,
	saveButton,
	toast
} from '../diary/helpers';
import { installApi as installManage, type SeedSeason } from '../flow-04/fake-api';
import { closeSeason } from '../flow-04/helpers';
import { markTourSeen } from '../tour-seen';
import { cardButton, onePage } from '../season-view/helpers';
import { PAST_ON_EDIT, SHARE_AGAIN, expectFocusSomewhere, runTimers, shareAgain, withSeasonKeys, type Stage } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const TWO = [
	{ question: QB1, body: BB1 },
	{ question: QB2, body: BB2, private: true }
];
const BOTH_VISIBLE = [{ question: QB1, body: BB1 }, { question: QB2, body: BB2 }];

interface DiaryWorld {
	api: FakeApi;
	setStage: (s: Stage) => void;
}

/** 시즌 하나가 든 다이어리의 시즌 안 화면. 단계는 시험이 정한다 */
async function openDiarySeason(page: Page, stage: Stage, seasons: FakeApiOptions['seasons']): Promise<DiaryWorld> {
	let now = stage;
	await markTourSeen(page);
	const api = await installDiary(page, { loggedIn: true, ...(seasons ? { seasons } : {}) });
	api.on('GET /me/diary', (c, a) => {
		const r = a.defaultReply(c);
		const body = r.body as { seasons: object[]; next_cursor: string | null };
		return { ...r, body: { ...body, seasons: body.seasons.map((s) => ({ ...s, stage: now })) } };
	});
	for (const key of ['GET /invites/{code}', 'GET /invites/{code}/summary'])
		api.on(key, (c, a) => withSeasonKeys(a.defaultReply(c), { stage: now }));
	api.on('PATCH /answers/{answer_id}', (c) =>
		now === 'past' && typeof c.body === 'object' && c.body !== null && 'body' in c.body
			? { status: 409, body: { error: 'season_past' } }
			: undefined
	);
	await page.goto(DIARY_PATH);
	await enterSeason(page, api, T_BOOK);
	return { api, setStage: (s) => (now = s) };
}

async function rows(page: Page, question: string): Promise<string[]> {
	return actionRows(await openActions(page, question));
}

test.describe('diary answer actions', () => {
	test('visible_answer_of_a_past_season_has_no_edit_row', async ({ page }) => {
		await openDiarySeason(page, 'past', [book(TWO)]);
		expect(await rows(page, QB1)).toEqual([ROW_PRIVATE, ROW_DELETE]);
	});

	test('private_answer_of_a_past_season_can_be_shown_again_or_deleted', async ({ page }) => {
		const { api } = await openDiarySeason(page, 'past', [book(TWO)]);
		expect(await rows(page, QB2)).toEqual([SHARE_AGAIN, ROW_DELETE]);
		await page.keyboard.press('Escape');
		await chooseAction(page, QB2, SHARE_AGAIN);
		await expect.poll(() => api.answer(QB2).is_private).toBe(false);
		expect(lastPatch(api)).toEqual({ is_private: false });
		expect(api.answer(QB2).body).toBe(BB2);
	});

	test('private_answer_of_a_closed_and_past_season_can_only_be_deleted', async ({ page }) => {
		await openDiarySeason(page, 'past', [{ ...book(TWO), closed: true }]);
		expect(await rows(page, QB2)).toEqual([ROW_DELETE]);
	});

	test('revealed_season_keeps_edit_and_leave_again_long_after_the_reveal', async ({ page }) => {
		await openDiarySeason(page, 'revealed', [{ ...book(TWO), revealAt: REVEAL_GONE }]);
		const visible = await rows(page, QB1);
		expect(visible).toContain(ROW_EDIT);
		await page.keyboard.press('Escape');
		const hidden = await rows(page, QB2);
		expect(hidden).toContain(ROW_EDIT);
		expect(hidden).toContain(ROW_LEAVE_AGAIN);
		expect(hidden).not.toContain(SHARE_AGAIN);
	});

	test('one_page_view_of_a_past_answer_has_no_edit', async ({ page }) => {
		await openDiarySeason(page, 'past', [book(TWO)]);
		await cardButton(page, QB1).click();
		await expect(onePage(page)).toBeVisible();
		await expect(onePage(page).getByText(BB1)).toBeVisible();
		await expect(onePage(page).getByRole('button', { name: /고치기/ })).toHaveCount(0);
	});

	test('an_edit_refused_because_the_season_became_past_says_one_sentence_and_loads_the_list_again', async ({ page }) => {
		const { api, setStage } = await openDiarySeason(page, 'revealed', [book(BOTH_VISIBLE)]);
		await chooseAction(page, QB1, ROW_EDIT);
		await expect(paper(page)).toHaveValue(BB1);
		const before = api.callsTo('GET /me/diary').length;
		await paper(page).fill('다시 쓴 책 이야기');
		setStage('past');
		await saveButton(page).click();
		await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
		expect(lastPatchSent(api)).toEqual({ status: 409, error: 'season_past' });
		await expect.poll(() => api.callsTo('GET /me/diary').length).toBeGreaterThan(before);
		await expectReadOnlyWriter(page, BB1);
		await runTimers(page);
		expect(api.callsTo('PATCH /answers/{answer_id}')).toHaveLength(1);
		expect(api.answer(QB1).body).toBe(BB1);
	});

	test('a_private_answer_whose_edit_was_refused_can_be_shown_again_without_the_refused_text', async ({ page }) => {
		const { api, setStage } = await openDiarySeason(page, 'revealed', [book(TWO)]);
		await chooseAction(page, QB2, ROW_EDIT);
		await paper(page).fill('거절될 글');
		setStage('past');
		await saveButton(page).click();
		await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
		await expectReadOnlyWriter(page, BB2);
		await expectFocusSomewhere(page);
		await shareAgain(page).click();
		await expect.poll(() => api.answer(QB2).is_private).toBe(false);
		await runTimers(page);
		expect(api.callsTo('PATCH /answers/{answer_id}').map((c) => c.body)).toEqual([
			{ body: '거절될 글' },
			{ is_private: false }
		]);
		expect(api.answer(QB2).body).toBe(BB2);
		await expectFocusSomewhere(page);
	});

	test('a_past_yard_opened_from_the_diary_goes_back_to_the_diary', async ({ page }) => {
		await openDiarySeason(page, 'past', [book(BOTH_VISIBLE)]);
		const from = new URL(page.url()).pathname;
		await page.getByRole('link', { name: `${T_BOOK} 마당 보기`, exact: true }).click();
		await expect(page.getByText('11월 30일 공개', { exact: true })).toBeVisible();
		await expect(page.getByText('지금 시즌으로 돌아가기')).toHaveCount(0);
		const back = page
			.getByRole('button', { name: '다이어리 시즌으로', exact: true })
			.or(page.getByRole('link', { name: '다이어리 시즌으로', exact: true }));
		await back.click();
		await expect.poll(() => new URL(page.url()).pathname).toBe(from);
	});
});

test.describe('season view in another azit', () => {
	test('answers_of_a_past_season_look_the_same_as_after_the_reveal_and_have_no_edit', async ({ page }) => {
		let stage: Stage = 'revealed';
		const api = await installAzit(page, { loggedIn: true, ...world() });
		for (const key of ['GET /invites/{code}', 'GET /invites/{code}/summary'])
			api.on(key, (c, a) => withSeasonKeys(a.defaultReply(c), { stage }));
		const texts = async () => {
			await page.goto(seasonPath(O, CODE_XMAS));
			await expect(answerOf(page, QA)).toContainText(O_BODY_A);
			return page.getByRole('article').allInnerTexts();
		};
		const revealed = await texts();
		stage = 'past';
		expect(await texts()).toEqual(revealed);
		await expect(page.getByText('고치기')).toHaveCount(0);
		await expect(page.getByText('이 시즌은 끝났어요')).toHaveCount(0);
	});
});

test.describe('season manage', () => {
	/** 관리 시계는 2026-12-08이다 */
	async function openManage(page: Page, seed: SeedSeason): Promise<void> {
		const api = await installManage(page, { loggedIn: true, seasons: [{ title: '지난 겨울', others: ['귤껍질'], ...seed }] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		await expect(page.getByText('지난 겨울', { exact: true }).first()).toBeVisible();
	}
	/** 공개 뒤 여드레, 간격 닷새 */
	const PAST: SeedSeason = { revealAt: '2026-11-30T19:00:00+09:00', pastSeasonAt: '2026-12-05T19:00:00+09:00' };

	for (const closed of [false, true]) {
		test(`past_season_has_no_stop_button_and_no_invite_row${closed ? '_when_closed' : ''}`, async ({ page }) => {
			await openManage(page, { ...PAST, closed });
			await expect(closeSeason(page)).toHaveCount(0);
			await expect(page.getByText('답 받기 멈추기')).toHaveCount(0);
			await expect(page.getByRole('button', { name: '초대장 보내기', exact: true })).toHaveCount(0);
			await expect(page.getByRole('button', { name: '답 다시 받기', exact: true })).toHaveCount(0);
		});
	}

	test('revealed_season_with_a_long_period_keeps_the_stop_button', async ({ page }) => {
		await openManage(page, { revealAt: '2026-11-10T19:00:00+09:00', pastSeasonAt: '2026-12-30T19:00:00+09:00' });
		await expect(closeSeason(page)).toBeVisible();
	});
});

