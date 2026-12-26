// "이 시즌은 끝났어요" 카드(#293): 함께하지 않은 사람과 로그인 안 한 사람. 로그인 뒤에는 표를 다시 본다.
// 명세: docs/design/flows/09-past-season.md 분기표 "마당 주소 × 지난 시즌"과 그 아래 줄(요약을 받는 중·실패), 01-entry.md 357줄,
// 문구 docs/content/past-season-copy-293.md 2절·4절.
import { expect, test } from '@playwright/test';
import { BODY, ME, NOW, standardSeeds, q } from '../flow-03/fake-api';
import { answerCard, comesBefore, manageButton, openReadSheet, outsiderTree, readTree, revealedChip, unfold } from '../flow-03/helpers';
import {
	kakaoLogin,
	loginSheet,
	nicknameField,
	phoneLogin,
	phoneLoginInSheet,
	skipButton,
	startWithName
} from '../read-sheet-login/helpers';
import { YARD_LOADING_TEXT } from '../yard-loading/helpers';
import { DISCONNECTED_TITLE } from '../flow-01c/helpers';
import {
	AFTER_FOURTEEN_DAYS,
	ENDED_LINE,
	ENDED_TITLE,
	LOGIN_TEXT,
	MEMBER,
	NEW_ACCOUNT,
	OUTSIDER,
	OWNER_WITHOUT_ANSWER,
	PEOPLE,
	PRIVATE_ONLY,
	SUMMARY,
	YARD_PATH,
	anyTree,
	cardLogin,
	endedTitle,
	expectEndedCard,
	expectNothingOfTheSeason,
	expectPastYard,
	hold,
	installYard,
	pastChip,
	toSeasons,
	watchShown
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const TREE = { tree: '트리: ' };
const CARD = { card: ENDED_TITLE };

test.describe('who sees the card', () => {
	for (const [id, o, who] of [
		['a_person_who_did_not_join', OUTSIDER, 'logged_in'],
		['a_person_with_only_a_private_answer', PRIVATE_ONLY, 'logged_in'],
		['a_logged_out_person', { ...MEMBER, loggedIn: false }, 'logged_out'],
		['a_person_who_did_not_join_a_closed_season', { ...OUTSIDER, closed: true }, 'logged_in'],
		['a_person_who_did_not_join_a_season_without_an_owner', { ...OUTSIDER, owner: null }, 'logged_in']
	] as const) {
		test(`${id}_sees_only_the_ended_card`, async ({ page }) => {
			const shown = await watchShown(page, TREE);
			await installYard(page, { ...o, peopleCount: PEOPLE });
			await page.goto(YARD_PATH);
			await expectEndedCard(page, who);
			await expectNothingOfTheSeason(page);
			expect(shown(), '마당이 한 번도 보이지 않는다').toEqual([]);
		});
	}

	test('season_name_and_chip_come_before_the_title_and_the_line_after_it', async ({ page }) => {
		await installYard(page, { ...OUTSIDER, deviceNow: AFTER_FOURTEEN_DAYS });
		await page.goto(YARD_PATH);
		await expectEndedCard(page, 'logged_in', AFTER_FOURTEEN_DAYS);
		const title = endedTitle(page);
		expect(await comesBefore(page.getByText('우리들의 크리스마스', { exact: true }), title)).toBe(true);
		expect(await comesBefore(pastChip(page, AFTER_FOURTEEN_DAYS), title)).toBe(true);
		expect(await comesBefore(title, page.getByText(ENDED_LINE, { exact: true }))).toBe(true);
	});

	test('the_button_goes_to_the_season_tab', async ({ page }) => {
		await installYard(page, OUTSIDER);
		await page.goto(YARD_PATH);
		await toSeasons(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/seasons');
	});

	for (const [id, o] of [
		['logged_in', OUTSIDER],
		['logged_out', { ...OUTSIDER, loggedIn: false }]
	] as const) {
		for (const deviceNow of [NOW, AFTER_FOURTEEN_DAYS]) {
			test(`revealed_season_shows_the_yard_to_an_outsider_${id}_${deviceNow === NOW ? 'one_day' : 'sixteen_days'}_after_the_reveal`, async ({
				page
			}) => {
				const shown = await watchShown(page, CARD);
				await installYard(page, { ...o, stage: 'revealed', deviceNow });
				await page.goto(YARD_PATH);
				await expect(outsiderTree(page)).toBeVisible();
				await expect(revealedChip(page)).toBeVisible();
				expect(shown()).toEqual([]);
			});
		}
	}

	test('a_link_that_finds_no_season_shows_the_link_error_and_not_the_card', async ({ page }) => {
		// 혼자 시즌 × 다른 사람, 지운 시즌: 서버가 초대 코드 경로 모두 404
		const shown = await watchShown(page, CARD);
		const api = await installYard(page, OUTSIDER);
		const gone = () => ({ status: 404, body: { error: 'not_found' } });
		api.on('GET /invites/{code}', gone).on(SUMMARY, gone);
		await page.goto(YARD_PATH);
		await expect(page.getByText('이 링크로는 마당을 찾지 못했어요')).toBeVisible();
		expect(shown()).toEqual([]);
	});
});

test.describe('while the summary is not here', () => {
	for (const [id, o] of [
		['member', MEMBER],
		['outsider', OUTSIDER]
	] as const) {
		test(`${id}_sees_the_loading_screen_and_neither_card_nor_yard_until_the_summary_comes`, async ({ page }) => {
			const shown = await watchShown(page, { ...CARD, ...TREE });
			const api = await installYard(page, o);
			const held = hold(api, SUMMARY);
			await page.goto(YARD_PATH);
			await expect.poll(held.count).toBeGreaterThan(0);
			await expect(page.getByText(YARD_LOADING_TEXT)).toBeVisible();
			expect(shown()).toEqual([]);
			held.release();
			if (id === 'member') {
				await expectPastYard(page);
				expect(shown(), '카드를 먼저 보이지 않는다').toEqual(['tree']);
			} else {
				await expectEndedCard(page, 'logged_in');
				expect(shown(), '마당을 먼저 보이지 않는다').toEqual(['card']);
			}
		});

		for (const failure of ['unavailable', 'disconnected'] as const) {
			test(`${id}_sees_the_failed_screen_and_not_the_card_when_the_summary_is_${failure}`, async ({ page }) => {
				const shown = await watchShown(page, CARD);
				const api = await installYard(page, o);
				const usual = api.overrides.get(SUMMARY);
				api.on(SUMMARY, () =>
					failure === 'unavailable'
						? { status: 503, body: { error: 'unavailable' } }
						: { status: 0, abort: true }
				);
				await page.goto(YARD_PATH);
				await expect(page.getByText(DISCONNECTED_TITLE, { exact: true })).toBeVisible();
				await expect(anyTree(page)).toHaveCount(0);
				expect(shown()).toEqual([]);
				if (usual) api.on(SUMMARY, usual);
				await page.getByRole('button', { name: '다시 시도하기', exact: true }).click();
				if (id === 'member') await expectPastYard(page);
				else await expectEndedCard(page, 'logged_in');
			});
		}
	}
});

test.describe('login from the card', () => {
	test('the_link_shows_its_words_and_opens_the_login_sheet', async ({ page }) => {
		await installYard(page, { ...MEMBER, loggedIn: false });
		await page.goto(YARD_PATH);
		await expect(cardLogin(page)).toHaveText(LOGIN_TEXT);
		await cardLogin(page).click();
		await expect(phoneLogin(loginSheet(page))).toBeVisible();
	});

	test('a_member_who_logs_in_gets_the_past_yard_and_can_read', async ({ page }) => {
		await installYard(page, { ...MEMBER, loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await phoneLoginInSheet(page);
		await expectPastYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		await expect(answerCard(page, '가람')).toContainText(BODY.garamQ0);
	});

	test('a_member_who_has_not_seen_the_reveal_gets_the_reveal_after_login', async ({ page }) => {
		await installYard(page, { ...MEMBER, loggedIn: false, revealSeenAt: null });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await phoneLoginInSheet(page);
		await expect(skipButton(page)).toBeVisible();
		await expect(endedTitle(page)).toHaveCount(0);
	});

	test('a_season_owner_without_an_answer_gets_the_yard_with_manage', async ({ page }) => {
		await installYard(page, { ...OWNER_WITHOUT_ANSWER, loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await phoneLoginInSheet(page);
		await expectPastYard(page);
		await expect(manageButton(page)).toBeVisible();
	});

	test('a_person_who_did_not_join_keeps_the_card_with_the_season_tab_button', async ({ page }) => {
		const shown = await watchShown(page, TREE);
		await installYard(page, { ...OUTSIDER, loggedIn: false, peopleCount: PEOPLE });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await phoneLoginInSheet(page);
		await expect(toSeasons(page)).toBeVisible();
		await expectEndedCard(page, 'logged_in');
		await expectNothingOfTheSeason(page);
		expect(shown()).toEqual([]);
	});

	test('a_new_account_makes_a_name_and_keeps_the_card', async ({ page }) => {
		const api = await installYard(page, { ...NEW_ACCOUNT, loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await phoneLoginInSheet(page);
		await nicknameField(page).fill('새벽별');
		await startWithName(page).click();
		await expect(toSeasons(page)).toBeVisible();
		await expectEndedCard(page, 'logged_in');
		expect(api.nickname).toBe('새벽별');
	});

	test('kakao_login_from_the_card_comes_back_to_this_yard', async ({ page }) => {
		await installYard(page, { nickname: ME, seeds: standardSeeds(), loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await kakaoLogin(loginSheet(page)).click();
		await expect(readTree(page)).toBeVisible();
		await expectPastYard(page);
		expect(new URL(page.url()).pathname).toMatch(/^\/i\//);
	});
});
