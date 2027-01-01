// "이 시즌은 끝났어요" 카드일 때 질문·답·주인 닉네임이 어떤 길로도 DOM에 들어오지 않는다(#293 QA 반려 407b093d).
// 명세: docs/design/flows/09-past-season.md 분기표 "마당 주소 × 지난 시즌"(그리지 않는 것), "전환 순간의 경계"(토스트 한 번, 글은 기기에).
// 길: 카카오에서 돌아옴, 브라우저 앞으로·뒤로·새로고침, 열려 있던 읽기 시트·글쓰기·넘겨보기, 기기 시계가 늦음.
import { expect, test, type Page } from '@playwright/test';
import { REVEAL_QUESTION, ME, SEEN_AT, q, standardSeeds } from '../flow-03/fake-api';
import {
	answerCard,
	closeWriter,
	foldRow,
	leaveButton,
	openWriteLine,
	openReadSheet,
	openYard,
	outsiderTree,
	paper,
	readSheet,
	replaceText,
	revealedChip,
	saveButton,
	toast,
	writeChip
} from '../flow-03/helpers';
import { flipBack } from '../flow-03-flip/helpers';
import { deviceDraftHas, patchBodies } from '../closed-season/helpers';
import {
	KAKAO_FAILED,
	KAKAO_STATE,
	kakaoLogin,
	loginSheet,
	phoneLogin,
	phoneLoginInSheet
} from '../read-sheet-login/helpers';
import {
	A,
	FRIEND,
	HOST,
	INVITE,
	Q,
	SUMMARY as TAB_SUMMARY,
	YARD,
	logoutElsewhere,
	openMore,
	openSheet,
	openTabs,
	tree
} from '../login-change/helpers';
import {
	LEAKS,
	LEAVE,
	MEMBER,
	OUTSIDER,
	PAST_ON_EDIT,
	PAST_ON_LEAVE,
	PRIVATE_ONLY,
	SECRET,
	YARD_PATH,
	cardLogin,
	countNotices,
	endedTitle,
	expectNothingOfTheSeason,
	expectOnlyCard,
	expectPastYard,
	hold,
	installYard,
	mine,
	pastChip,
	runTimers,
	setSeason,
	travel,
	watchFromNow,
	watchShown,
	withSeasonKeys
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DRAFT = '첼로를 배우며 겨울을 보내고 싶다';
const SECOND = '앞 글을 보내는 사이에 쓴 둘째 글';
const CANCELLED = { error: 'access_denied', error_description: 'User denied access', state: KAKAO_STATE };
const FAILED = { error: 'server_error', state: KAKAO_STATE };
const keeps = (page: Page, text = DRAFT) =>
	expect.poll(() => deviceDraftHas(page, text), { message: `기기에 남은 글: ${text}` }).toBe(true);

/** 로그인 시트의 카카오를 누르고 이 마당으로 돌아올 때까지 */
async function throughKakao(page: Page): Promise<void> {
	const back = page.waitForEvent('framenavigated', {
		predicate: (f) => new URL(f.url()).pathname === '/auth/kakao'
	});
	await kakaoLogin(loginSheet(page)).click();
	await back;
	await expect.poll(() => new URL(page.url()).pathname).toBe(YARD_PATH);
}

/** 카드 위에 로그인 시트 하나만 있다. 닫으면 카드다 */
async function expectLoginSheetOnCard(page: Page, failed: boolean): Promise<void> {
	await expect(phoneLogin(loginSheet(page))).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(1);
	await expect(page.getByText(KAKAO_FAILED)).toHaveCount(failed ? 1 : 0);
	await expect(page.locator('textarea')).toHaveCount(0);
	await expectNothingOfTheSeason(page);
	await page.keyboard.press('Escape');
	await expectOnlyCard(page, 'logged_out');
}

/** 새 답을 쓰고 남기기까지. 함께하지 않은 사람의 공개 후 마당에서 시작한다 */
async function writeAsOutsider(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openReadSheet(page, outsiderTree);
	await writeChip(page, q(2)).click();
	await replaceText(page, DRAFT);
	await keeps(page);
}

for (const [id, kakaoBack] of [
	['cancelled', CANCELLED],
	['failed', FAILED]
] as const) {
	test(`kakao_${id}_from_the_card_opens_only_the_login_sheet_on_the_card`, async ({ page }) => {
		const shown = await watchShown(page, LEAKS);
		await installYard(page, { ...MEMBER, loggedIn: false, kakaoBack });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		await throughKakao(page);
		await expectLoginSheetOnCard(page, id === 'failed');
		expect(shown(), '한 프레임도 나타나지 않는다').toEqual([]);
	});

	test(`kakao_${id}_while_leaving_after_the_season_became_past_shows_the_card_and_keeps_the_text`, async ({ page }) => {
		const api = await installYard(page, { ...OUTSIDER, loggedIn: false, stage: 'revealed', kakaoBack });
		await writeAsOutsider(page);
		await leaveButton(page).click();
		await expect(phoneLogin(loginSheet(page))).toBeVisible();
		setSeason(api, { stage: 'past' });
		await throughKakao(page);
		await expectLoginSheetOnCard(page, id === 'failed');
		expect(api.callsTo(LEAVE)).toHaveLength(0);
		await keeps(page);
	});
}

test('kakao_login_while_leaving_after_the_season_became_past_says_one_sentence_on_the_card_and_keeps_the_text', async ({
	page
}) => {
	const said = await countNotices(page, PAST_ON_LEAVE);
	const api = await installYard(page, { ...OUTSIDER, loggedIn: false, stage: 'revealed' });
	await writeAsOutsider(page);
	await leaveButton(page).click();
	await expect(phoneLogin(loginSheet(page))).toBeVisible();
	setSeason(api, { stage: 'past' });
	await throughKakao(page);
	await expect.poll(said, { message: '남기지 못했다고 한 번 말한다' }).toBe(1);
	await expectOnlyCard(page, 'logged_in');
	await runTimers(page);
	expect(said()).toBe(1);
	expect(api.callsTo(LEAVE).length, '다시 보내지 않는다').toBeLessThanOrEqual(1);
	expect(mine(api, q(2))).toBeUndefined();
	await keeps(page);
});

test('a_member_who_comes_back_from_kakao_while_leaving_gets_the_past_yard_with_one_sentence', async ({ page }) => {
	const said = await countNotices(page, PAST_ON_LEAVE);
	const api = await installYard(page, {
		nickname: ME,
		seeds: standardSeeds(),
		revealSeenAt: SEEN_AT,
		loggedIn: false,
		stage: 'revealed'
	});
	await writeAsOutsider(page);
	await leaveButton(page).click();
	await expect(phoneLogin(loginSheet(page))).toBeVisible();
	setSeason(api, { stage: 'past' });
	await throughKakao(page);
	await expect.poll(said).toBe(1);
	await expectPastYard(page);
	await expect(paper(page)).toHaveCount(0);
	await keeps(page);
});

test.describe('after a refused new answer turned the yard into the card', () => {
	async function refused(page: Page) {
		const api = await installYard(page, { ...OUTSIDER, stage: 'revealed' });
		await page.goto('/seasons');
		await writeAsOutsider(page);
		setSeason(api, { stage: 'past' });
		await leaveButton(page).click();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectOnlyCard(page, 'logged_in');
		return api;
	}

	test('focus_is_on_the_card_title', async ({ page }) => {
		await refused(page);
		await expect(endedTitle(page)).toBeFocused();
	});

	test('browser_forward_twice_shows_only_the_card', async ({ page }) => {
		const api = await refused(page);
		const shown = await watchFromNow(page, LEAKS);
		await travel(page, 'forward');
		await expectOnlyCard(page, 'logged_in');
		await travel(page, 'forward');
		await expectOnlyCard(page, 'logged_in');
		expect(shown()).toEqual([]);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		await keeps(page);
	});

	test('reload_after_browser_forward_shows_only_the_card', async ({ page }) => {
		await refused(page);
		await travel(page, 'forward');
		await page.reload();
		await expectOnlyCard(page, 'logged_in');
	});

	test('browser_back_never_shows_the_season_and_forward_again_shows_only_the_card', async ({ page }) => {
		await refused(page);
		await travel(page, 'back');
		await expectNothingOfTheSeason(page);
		await expect(paper(page)).toHaveCount(0);
		await travel(page, 'forward');
		await expectOnlyCard(page, 'logged_in');
	});
});

test('focus_is_on_the_card_title_when_the_login_ends_in_a_refusal', async ({ page }) => {
	const api = await installYard(page, { ...OUTSIDER, loggedIn: false, stage: 'revealed' });
	await writeAsOutsider(page);
	await leaveButton(page).click();
	setSeason(api, { stage: 'past' });
	await phoneLoginInSheet(page);
	await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
	await expectOnlyCard(page, 'logged_in');
	await expect(endedTitle(page)).toBeFocused();
});

test.describe('a person with only a private answer', () => {
	test('refused_edit_shows_the_card_with_one_sentence_and_no_way_back_to_the_answer', async ({ page }) => {
		const said = await countNotices(page, PAST_ON_EDIT);
		const api = await installYard(page, { ...PRIVATE_ONLY, stage: 'revealed' });
		await openYard(page, outsiderTree);
		await openReadSheet(page, outsiderTree);
		await readSheet(page).getByRole('button', { name: new RegExp(`^${q(0).text.replace('?', '\\?')}, 나만 보는`) }).click();
		await expect(paper(page)).toHaveValue(SECRET);
		await paper(page).click();
		await replaceText(page, DRAFT);
		await keeps(page);
		setSeason(api, { stage: 'past' });
		await saveButton(page).click();
		await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
		await expectOnlyCard(page, 'logged_in');
		await expect(endedTitle(page)).toBeFocused();
		await runTimers(page);
		expect(said(), '한 번만 말한다').toBe(1);
		expect(patchBodies(api)).toHaveLength(1);
		expect(mine(api, q(0))?.body).toBe(SECRET);
		await travel(page, 'forward');
		await expectOnlyCard(page, 'logged_in');
		await page.reload();
		await expectOnlyCard(page, 'logged_in');
		await keeps(page);
	});

	test('an_open_answer_reloaded_after_the_season_became_past_shows_only_the_card', async ({ page }) => {
		const api = await installYard(page, { ...PRIVATE_ONLY, stage: 'revealed' });
		await openYard(page, outsiderTree);
		await openReadSheet(page, outsiderTree);
		await readSheet(page).getByRole('button', { name: new RegExp(`^${q(0).text.replace('?', '\\?')}, 나만 보는`) }).click();
		await expect(paper(page)).toHaveValue(SECRET);
		setSeason(api, { stage: 'past' });
		const shown = await watchShown(page, LEAKS);
		await page.reload();
		await expectOnlyCard(page, 'logged_in');
		await runTimers(page);
		await expectOnlyCard(page, 'logged_in');
		expect(shown()).toEqual([]);
	});
});

test.describe('screens left open when a member logs out in another tab', () => {
	for (const open of ['read_sheet', 'flip'] as const) {
		test(`${open}_is_gone_from_the_card_and_browser_forward_does_not_bring_it_back`, async ({ context }) => {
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
			const sheet = await openSheet(t.a);
			if (open === 'flip') {
				await sheet.getByRole('button', { name: Q[0] }).first().click();
				await answerCard(t.a, FRIEND.nickname).click();
				await expect(flipBack(t.a)).toBeVisible();
			}
			await logoutElsewhere(t);
			const nothing = async () => {
				await expect(cardLogin(t.a)).toBeVisible();
				await expect(t.a.getByRole('dialog')).toHaveCount(0);
				await expect(flipBack(t.a)).toHaveCount(0);
				const html = await t.a.content();
				for (const s of [...Q, FRIEND.nickname, HOST.nickname, '눈사람을 만든 날', '앞 계정이 남긴 답'])
					expect(html, s).not.toContain(s);
			};
			await nothing();
			for (let i = 0; i < 2; i += 1) {
				await travel(t.a, 'forward');
				await nothing();
			}
		});
	}
});

test.describe('the device clock is behind the reveal', () => {
	const BEHIND = '2026-12-24T12:00:00+09:00';
	for (const [id, o, who] of [
		['logged_in', OUTSIDER, 'logged_in'],
		['logged_out', { ...OUTSIDER, loggedIn: false }, 'logged_out']
	] as const) {
		test(`a_person_who_did_not_join_and_is_${id}_still_sees_only_the_card`, async ({ page }) => {
			const shown = await watchShown(page, LEAKS);
			await installYard(page, { ...o, deviceNow: BEHIND });
			await page.goto(YARD_PATH);
			await expectOnlyCard(page, who, BEHIND);
			expect(shown()).toEqual([]);
		});
	}

	test('a_member_still_sees_the_past_yard', async ({ page }) => {
		await installYard(page, { deviceNow: BEHIND });
		await openYard(page);
		await expectPastYard(page, BEHIND);
	});
});

test.describe('the refusal of an answer arrives after moving to another question', () => {
	/** 첫 글을 보내고(응답은 붙잡음) 글쓰기를 닫은 뒤 다른 질문의 글쓰기를 연다 */
	async function moveOn(page: Page, o: typeof OUTSIDER | typeof MEMBER) {
		const said = await countNotices(page, PAST_ON_LEAVE);
		const api = await installYard(page, { ...o, stage: 'revealed' });
		const member = o === MEMBER;
		const write = async (x: ReturnType<typeof q>, text: string) => {
			if (member) {
				await expect(readSheet(page)).toBeVisible();
				await openWriteLine(page, x);
			} else await writeChip(page, x).click();
			await replaceText(page, text);
			await keeps(page, text);
		};
		await page.goto(YARD_PATH);
		await openReadSheet(page, member ? undefined : outsiderTree);
		await write(q(2), DRAFT);
		const held = hold(api, LEAVE);
		await leaveButton(page).click();
		await expect.poll(held.count).toBe(1);
		// 12-26 #454 acceptance-change: 보내는 중의 ×는 닫지 않는다. 뒤로 나간다
		await page.evaluate(() => history.back());
		await expect(paper(page)).toHaveCount(0);
		if (member) await expect(foldRow(page, q(2)), '글쓰기를 닫아도 펼쳤던 줄은 펼친 채다(#870)').toHaveAttribute('aria-expanded', 'true');
		await write(member ? REVEAL_QUESTION : q(1), SECOND);
		setSeason(api, { stage: 'past' });
		held.release();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await runTimers(page);
		expect(said(), '한 번만 말한다').toBe(1);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		// 12-30 #454 acceptance-change: 쓰던 글쓰기는 앞 답의 거절로 닫히지 않는다(03 "글쓰기를 연 채 … 앎", 09 카드의 예외)
		await expect(paper(page)).toHaveValue(SECOND);
		await expect(paper(page)).toBeEditable();
		await expect(endedTitle(page), '카드는 글쓰기가 닫힌 뒤').toHaveCount(0);
		await bothKept(page);
		return api;
	}
	async function bothKept(page: Page): Promise<void> {
		await keeps(page, DRAFT);
		await keeps(page, SECOND);
	}
	/** 끝: 참여자는 지난 시즌 마당, 참여하지 않은 사람은 카드만. 남길 수 있는 글쓰기가 없고 두 글이 기기에 있다 */
	async function expectEnd(page: Page, o: typeof OUTSIDER | typeof MEMBER): Promise<void> {
		await expect(paper(page)).toHaveCount(0);
		await expect(leaveButton(page), '남길 수 있는 글쓰기가 남지 않는다').toHaveCount(0);
		if (o === MEMBER) {
			await expect(pastChip(page)).toHaveCount(1);
			await expect(revealedChip(page)).toHaveCount(0);
			await expect(endedTitle(page)).toHaveCount(0);
		} else await expectOnlyCard(page, 'logged_in');
		await bothKept(page);
	}

	for (const [id, o, shows] of [
		['a_member', MEMBER, 'the_past_yard'],
		['a_person_who_did_not_join', OUTSIDER, 'only_the_card']
	] as const) {
		test(`${id}_gets_${shows}_after_closing_the_writer_and_both_texts_stay_on_the_device`, async ({ page }) => {
			const api = await moveOn(page, o);
			await closeWriter(page).click();
			await expectEnd(page, o);
			await runTimers(page);
			await expectEnd(page, o);
			expect(api.callsTo(LEAVE), '닫을 때 보내지 않는다').toHaveLength(1);
		});

		test(`${id}_gets_${shows}_after_the_refusal_of_the_second_answer_and_both_texts_stay_on_the_device`, async ({
			page
		}) => {
			const api = await moveOn(page, o);
			await expect(toast(page, PAST_ON_LEAVE)).toHaveCount(0);
			await leaveButton(page).click();
			await expect(toast(page, PAST_ON_LEAVE), '자기 거절도 알린다').toBeVisible();
			await expectEnd(page, o);
			await runTimers(page);
			await expectEnd(page, o);
			expect(api.callsTo(LEAVE), '자기 요청 한 번').toHaveLength(2);
		});
	}
});
