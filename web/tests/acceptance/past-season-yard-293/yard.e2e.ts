// 지난 시즌 마당 × 함께한 사람·시즌 주인(#293). 쓰기 입구·초대·첫 진입 안내가 없고, 읽기·한마디·넘겨보기는 공개 후와 같다.
// 명세: docs/design/flows/09-past-season.md "1/8 조각" 분기표 "마당 주소 × 지난 시즌", 06-reveal.md 107줄(연출 한 번).
// 단계는 서버의 stage만 믿는다: 공개 다음 날의 past와, 14일이 지난 revealed를 함께 본다.
import { expect, test } from '@playwright/test';
import { BODY, ME, NOW, q, REVEAL_QUESTION } from '../flow-03/fake-api';
import {
	HINT_OWNER,
	HINT_READ,
	NO_SHARED_ANSWER,
	RQ_BUBBLE,
	answerCard,
	exactFoldRow,
	inviteButtons,
	manageButton,
	myOrnament,
	nameTag,
	openReadSheet,
	openYard,
	peopleTab,
	personRow,
	readTree,
	reenter,
	revealedChip,
	unfold,
	unfoldPerson,
	writeLines
} from '../flow-03/helpers';
import { WRITE_FROM_EMPTY, expectAt, flipBack, nextAnswer, openQuestionFlip } from '../flow-03-flip/helpers';
import { laterButton, skipButton } from '../flow-03-reveal/helpers';
import { installComments } from '../hanmadi/fake-comments';
import { WROTE_TOAST, anyItem, commentInput, commentItem, confirmDelete, deleteIn, hideIn, sendButton } from '../hanmadi/helpers';
import { installSolo, openMineAfter } from '../madang-delete/fixtures';
import { AFTER, expectBubble, tour } from '../yard-tour/helpers';
import { toast } from '../flow-02/helpers';
import {
	AFTER_FOURTEEN_DAYS,
	MEMBER,
	OWNER_WITHOUT_ANSWER,
	SUMMARY,
	endedTitle,
	expectNoWriteEntry,
	expectPastYard,
	installYard,
	pastChipText,
	runTimers,
	setSeason,
	withSeasonKeys
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('who sees the past yard', () => {
	for (const [id, o] of [
		['member', MEMBER],
		['season_owner_without_an_answer', OWNER_WITHOUT_ANSWER],
		['member_of_a_season_without_an_owner', { ...MEMBER, owner: null }],
		['member_of_a_closed_season', { ...MEMBER, closed: true }]
	] as const) {
		test(`${id}_sees_the_yard_with_one_date_chip_and_no_invite_or_write_entry`, async ({ page }) => {
			const api = await installYard(page, o);
			await openYard(page);
			await expectPastYard(page);
			await expect(page.getByText(/답 받기/)).toHaveCount(0);
			await openReadSheet(page);
			await expectNoWriteEntry(page);
			await peopleTab(page).click();
			await expect(personRow(page, '가람')).toBeVisible();
			await expect(inviteButtons(page)).toHaveCount(0);
			expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(0);
		});
	}

	test('season_owner_still_has_manage_in_the_head', async ({ page }) => {
		await installYard(page, OWNER_WITHOUT_ANSWER);
		await openYard(page);
		await expectPastYard(page);
		await expect(manageButton(page)).toBeVisible();
	});

	test('member_who_is_not_the_owner_has_no_manage', async ({ page }) => {
		await installYard(page);
		await openYard(page);
		await expectPastYard(page);
		await expect(manageButton(page)).toHaveCount(0);
	});

	test('owner_of_an_only_me_season_sees_the_yard_without_write_entry', async ({ page }) => {
		const s = await installSolo(page, { revealed: true, seeds: [{ q: 0, body: BODY.meQ0 }] });
		const usual = s.api.overrides.get(SUMMARY);
		s.api.on(SUMMARY, async (c, a) => withSeasonKeys((await usual?.(c, a)) ?? a.defaultReply(c), { stage: 'past' }));
		const first = s.questions[0];
		const second = s.questions[1];
		if (!first || !second) throw new Error('질문이 모자란다');
		await openMineAfter(page, first, { path: `/i/${s.code}` });
		await expect(page.getByRole('button', { name: '저장', exact: true })).toHaveCount(0);
		await page.goto(`/i/${s.code}`);
		await expect(readTree(page)).toBeVisible();
		await expect(page.getByText('12월 1일 공개', { exact: true })).toBeVisible();
		await expect(manageButton(page)).toBeVisible();
		await openReadSheet(page);
		await unfold(page, second);
		await expect(writeLines(page)).toHaveCount(0);
	});
});

test.describe('the chip', () => {
	test('chip_has_the_year_when_the_reveal_was_last_year', async ({ page }) => {
		await installYard(page, { deviceNow: AFTER_FOURTEEN_DAYS });
		await openYard(page);
		expect(pastChipText(AFTER_FOURTEEN_DAYS)).toBe('2026년 12월 25일 공개');
		await expectPastYard(page, AFTER_FOURTEEN_DAYS);
	});

	test('chip_has_no_year_in_the_same_year', async ({ page }) => {
		await installYard(page);
		await openYard(page);
		expect(pastChipText(NOW)).toBe('12월 25일 공개');
		await expectPastYard(page);
	});
});

test.describe('unanswered questions', () => {
	test('a_question_without_my_answer_reads_like_after_the_reveal_and_says_nothing_about_a_gap', async ({ page }) => {
		await installYard(page);
		await openYard(page);
		await openReadSheet(page);
		await expect(exactFoldRow(page, q(2), false)).toBeVisible();
		await unfold(page, q(2));
		await expect(answerCard(page, '하늘')).toContainText(BODY.skyQ2);
		await unfold(page, REVEAL_QUESTION);
		await expect(writeLines(page)).toHaveCount(0);
		expect(await page.locator('body').innerText()).not.toMatch(/아직 안 씀|안 썼|빈칸|남지 않은 질문|\d+\s*개/);
	});

	test('empty_place_of_an_owner_without_answers_has_no_way_to_write', async ({ page }) => {
		await installYard(page, OWNER_WITHOUT_ANSWER);
		await openYard(page);
		await openReadSheet(page);
		await peopleTab(page).click();
		const panel = await unfoldPerson(page, ME);
		await expect(panel.getByText(NO_SHARED_ANSWER, { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true })).toHaveCount(0);
		await openYard(page);
		await myOrnament(page, ME).click();
		await nameTag(page, ME).click();
		await expect(flipBack(page)).toBeVisible();
		await expect(page.getByText(NO_SHARED_ANSWER, { exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true })).toHaveCount(0);
	});
});

test.describe('reading, flipping and comments stay', () => {
	test('flip_moves_through_the_answers_of_a_question', async ({ page }) => {
		await installYard(page);
		await openQuestionFlip(page, q(0), '가람');
		await expectAt(page, '가람', q(0));
		await nextAnswer(page).click();
		await expectAt(page, '눈오리', q(0));
	});

	test('a_comment_can_be_written_and_deleted', async ({ page }) => {
		const api = await installYard(page);
		const comments = await installComments(page, api);
		await openQuestionFlip(page, q(0), '가람');
		await commentInput(page, '가람').fill('어묵탕 이야기 좋았어요');
		await sendButton(page).click();
		await expect(toast(page, WROTE_TOAST)).toBeVisible();
		const item = commentItem(page, '어묵탕 이야기 좋았어요');
		await expect(item).toBeVisible();
		await deleteIn(item).click();
		await confirmDelete(page).click();
		await expect(anyItem(page, '어묵탕 이야기 좋았어요')).toHaveCount(0);
		expect(comments.comments).toHaveLength(0);
	});

	test('a_comment_on_my_answer_can_be_hidden', async ({ page }) => {
		const api = await installYard(page);
		const comments = await installComments(page, api, [
			{ on: { by: ME, q: 0 }, by: '하늘', body: '목도리 예뻐요', at: '2026-12-25T12:00:00Z' }
		]);
		await openQuestionFlip(page, q(0), ME);
		await hideIn(commentItem(page, '목도리 예뻐요')).click();
		await expect.poll(() => comments.comments[0]?.isHidden).toBe(true);
	});
});

test.describe('first entry', () => {
	const NO_TOUR_SEEN = { tourSeen: false } as const;

	test('no_first_entry_guide_is_shown', async ({ page }) => {
		await installYard(page, NO_TOUR_SEEN);
		await openYard(page);
		await runTimers(page);
		await expectPastYard(page);
		for (const hint of [HINT_READ, HINT_OWNER, RQ_BUBBLE]) await expect(page.getByText(hint)).toHaveCount(0);
	});

	test('the_same_entry_in_a_revealed_season_shows_the_guide', async ({ page }) => {
		await installYard(page, { ...NO_TOUR_SEEN, stage: 'revealed' });
		await openYard(page);
		await runTimers(page);
		await expect(tour(page)).toBeVisible();
		await expectBubble(page, AFTER.treeReader);
	});

	test('a_member_who_has_not_seen_the_reveal_gets_it_once', async ({ page }) => {
		const api = await installYard(page, { revealSeenAt: null });
		await page.goto('/i/7K3M-Q9TD');
		await expect(skipButton(page)).toBeVisible();
		await skipButton(page).click();
		await laterButton(page).click();
		await expectPastYard(page);
		await expect.poll(() => api.revealSeenAt).not.toBeNull();
		await reenter(page);
		await expectPastYard(page);
		await expect(skipButton(page)).toHaveCount(0);
	});
});

test.describe('the stage comes from the server only', () => {
	for (const deviceNow of [NOW, AFTER_FOURTEEN_DAYS]) {
		const id = deviceNow === NOW ? 'one_day' : 'sixteen_days';
		test(`revealed_season_${id}_after_the_reveal_keeps_invite_write_and_its_chip`, async ({ page }) => {
			await installYard(page, { stage: 'revealed', deviceNow });
			await openYard(page);
			await expect(revealedChip(page)).toBeVisible();
			await expect(page.getByText(pastChipText(deviceNow), { exact: true })).toHaveCount(0);
			await expect(inviteButtons(page)).toHaveCount(1);
			await openReadSheet(page);
			await unfold(page, q(2));
			await expect(writeLines(page)).toHaveCount(1);
		});
	}

	test('an_open_yard_does_not_change_when_the_season_becomes_past_until_the_next_entry', async ({ page }) => {
		const api = await installYard(page, { stage: 'revealed' });
		await openYard(page);
		setSeason(api, { stage: 'past' });
		const asked = api.callsTo(SUMMARY).length;
		await page.clock.fastForward(15 * 24 * 60 * 60 * 1000);
		await runTimers(page);
		expect(api.callsTo(SUMMARY), '단계를 보려고 다시 부르지 않는다').toHaveLength(asked);
		await expect(revealedChip(page)).toBeVisible();
		await expect(inviteButtons(page)).toHaveCount(1);
		await expect(endedTitle(page)).toHaveCount(0);
		await reenter(page);
		await expectPastYard(page, AFTER_FOURTEEN_DAYS);
	});
});
