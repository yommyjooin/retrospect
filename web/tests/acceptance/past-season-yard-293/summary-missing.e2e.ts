// 로그인했고 요약이 아직 없으면 불러오기 화면, 받지 못하면 불러오기 실패 화면이다. 카드는 한 프레임도 보이지 않는다(#293 QA 반려 407b093d).
// 명세: docs/design/flows/09-past-season.md 분기표 아래 "함께한 사람인지 아직 모르는 동안 …"(카드에서 로그인한 뒤에 받지 못한 때도 같다, PM 12-26).
// 로그인하기 전부터 있던 카드(로그인 링크)는 세지 않는다. 로그인한 사람의 카드는 "시즌 탭으로 가기"로 안다.
import { expect, test, type Page } from '@playwright/test';
import { failNext } from '../auth-check-failure/helpers';
import { q } from '../flow-03/fake-api';
import { leaveButton, openReadSheet, outsiderTree, paper, replaceText, toast, writeChip } from '../flow-03/helpers';
import { deviceDraftHas } from '../closed-season/helpers';
import {
	A,
	FRIEND,
	HOST,
	INVITE,
	SUMMARY as TAB_SUMMARY,
	YARD,
	loginElsewhere,
	logoutElsewhere,
	openMore,
	openTabs,
	tree
} from '../login-change/helpers';
import { loginLink, loginSheet, phoneLogin, phoneLoginInSheet } from '../read-sheet-login/helpers';
import {
	ENDED_TITLE,
	FAILURES,
	LEAVE,
	MEMBER,
	OUTSIDER,
	PAST_ON_LEAVE,
	TO_SEASONS,
	YARD_PATH,
	anyTree,
	cardLogin,
	countNotices,
	endedTitle,
	expectOnlyCard,
	expectPastYard,
	failedYard,
	failureReply,
	hold,
	installYard,
	loadingYard,
	missSummary,
	retryYard,
	setSeason,
	watchFromNow,
	watchShown,
	withSeasonKeys,
	type MissingSummary,
	type Failure
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DRAFT = '첼로를 배우며 겨울을 보내고 싶다';
const MEMBER_CARD = { card: TO_SEASONS };
const ANY_CARD = { card: ENDED_TITLE };

/** 요약을 기다리는 동안은 불러오기, 실패하면 실패 화면, 다시 시도하면 마당 */
async function expectLoadingThenFailedThenYard(
	page: Page,
	summary: MissingSummary,
	failure: Failure,
	shown: () => string[]
): Promise<void> {
	await expect.poll(summary.count).toBeGreaterThan(0);
	await expect(loadingYard(page)).toBeVisible();
	await expect(endedTitle(page)).toHaveCount(0);
	summary.fail(failure);
	await expect(failedYard(page)).toBeVisible();
	await expect(endedTitle(page)).toHaveCount(0);
	await expect(anyTree(page)).toHaveCount(0);
	expect(shown(), '카드가 한 프레임도 보이지 않는다').toEqual([]);
	summary.heal();
	await retryYard(page).click();
	await expectPastYard(page);
	expect(shown()).toEqual([]);
}

for (const failure of FAILURES) {
	test(`after_login_from_the_card_a_summary_that_is_${failure}_shows_the_failed_screen`, async ({ page }) => {
		const shown = await watchShown(page, MEMBER_CARD);
		const api = await installYard(page, { ...MEMBER, loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		const summary = missSummary(api);
		await phoneLoginInSheet(page);
		await expectLoadingThenFailedThenYard(page, summary, failure, shown);
	});

	test(`after_the_card_login_finds_a_live_session_a_summary_that_is_${failure}_shows_the_failed_screen`, async ({
		page
	}) => {
		const shown = await watchShown(page, MEMBER_CARD);
		const api = await installYard(page, MEMBER);
		const check = await failNext(page, '/auth/me', 'cut', 1);
		await page.goto(YARD_PATH);
		await expect.poll(() => check.failed()).toBe(1);
		await expect(cardLogin(page)).toBeVisible();
		const summary = missSummary(api);
		await cardLogin(page).click();
		await expect.poll(summary.count).toBeGreaterThan(0);
		await expect(phoneLogin(loginSheet(page))).toHaveCount(0);
		await expectLoadingThenFailedThenYard(page, summary, failure, shown);
	});

	test(`after_a_login_to_leave_is_refused_a_summary_that_is_${failure}_shows_the_failed_screen`, async ({ page }) => {
		const shown = await watchShown(page, ANY_CARD);
		const said = await countNotices(page, PAST_ON_LEAVE);
		const api = await installYard(page, { ...MEMBER, loggedIn: false, stage: 'revealed' });
		await page.goto(YARD_PATH);
		await openReadSheet(page, outsiderTree);
		await writeChip(page, q(2)).click();
		await replaceText(page, DRAFT);
		await leaveButton(page).click();
		await expect(phoneLogin(loginSheet(page))).toBeVisible();
		setSeason(api, { stage: 'past' });
		const summary = missSummary(api);
		await phoneLoginInSheet(page);
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expect(paper(page)).toHaveCount(0);
		await expectLoadingThenFailedThenYard(page, summary, failure, shown);
		expect(said()).toBe(1);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		expect(await deviceDraftHas(page, DRAFT)).toBe(true);
	});

	test(`after_login_in_another_tab_a_summary_that_is_${failure}_shows_the_failed_screen`, async ({ context }) => {
		const t = await openTabs(context, {
			revealed: true,
			owner: HOST,
			answers: [
				{ q: 0, by: FRIEND, body: '눈사람을 만든 날' },
				{ q: 0, by: A, body: '앞 계정이 남긴 답' }
			],
			seen: [A],
			loggedIn: A
		});
		for (const key of [INVITE, TAB_SUMMARY]) {
			const usual = t.world.api.overrides.get(key);
			t.world.api.on(key, async (c, a) =>
				withSeasonKeys((await usual?.(c, a)) ?? a.defaultReply(c), { stage: 'past' })
			);
		}
		await openMore(t);
		await t.a.bringToFront();
		await t.a.goto(YARD);
		await expect(tree(t.a)).toBeVisible();
		await logoutElsewhere(t);
		await expect(cardLogin(t.a)).toBeVisible();
		const shown = await watchFromNow(t.a, MEMBER_CARD);
		const held = t.world.hold(TAB_SUMMARY);
		t.world.special.set(TAB_SUMMARY, () => failureReply(failure));
		await loginElsewhere(t, A);
		await expect.poll(held.count).toBeGreaterThan(0);
		await expect(loadingYard(t.a)).toBeVisible();
		await expect(endedTitle(t.a)).toHaveCount(0);
		held.release();
		await expect(failedYard(t.a)).toBeVisible();
		await expect(endedTitle(t.a)).toHaveCount(0);
		expect(shown()).toEqual([]);
		t.world.special.delete(TAB_SUMMARY);
		await retryYard(t.a).click();
		await expect(tree(t.a)).toBeVisible();
	});
}

test.describe('the read sheet login finds a live session and the summary says the season is past', () => {
	/** 첫 세션 확인이 끊긴 공개 후 마당의 읽기 시트. 그 사이 시즌이 지난 시즌이 되고, 로그인 링크를 누르면 이미 로그인되어 있다 */
	async function press(page: Page, o: typeof MEMBER | typeof OUTSIDER) {
		const api = await installYard(page, { ...o, stage: 'revealed' });
		const check = await failNext(page, '/auth/me', 'cut', 1);
		await page.goto(YARD_PATH);
		await expect.poll(() => check.failed()).toBe(1);
		await openReadSheet(page, outsiderTree);
		setSeason(api, { stage: 'past' });
		const held = hold(api, 'GET /invites/{code}/summary');
		await loginLink(page).click();
		await expect.poll(held.count).toBeGreaterThan(0);
		await expect(phoneLogin(loginSheet(page))).toHaveCount(0);
		held.release();
	}

	test('a_member_gets_the_past_yard_and_never_the_card', async ({ page }) => {
		const shown = await watchShown(page, ANY_CARD);
		await press(page, MEMBER);
		await expectPastYard(page);
		expect(shown()).toEqual([]);
	});

	test('a_person_who_did_not_join_gets_only_the_card', async ({ page }) => {
		await press(page, OUTSIDER);
		await expectOnlyCard(page, 'logged_in');
	});
});
