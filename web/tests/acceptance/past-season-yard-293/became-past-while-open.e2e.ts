// 지난 시즌이 된 것을 아는 때(요약, 거절, 다른 탭) × 열려 있는 것(로그인 단계, 확인 창, 글쓰기, 읽기 시트, 넘겨보기)(#293 QA 2차 반려 06baf6e5).
// 명세: docs/design/flows/09-past-season.md 분기표 "마당 주소 × 지난 시즌"과 "전환 순간의 경계", web-client-auth.md 2-3의 13·14.
// 칸마다 어느 시험인지와 뺀 칸의 이유는 README "전환을 아는 때 × 열려 있는 것".
import { expect, test, type Locator, type Page } from '@playwright/test';
import { deviceDraftHas } from '../closed-season/helpers';
import { BODY, SEEN_AT, q, type FakeApi } from '../flow-03/fake-api';
import {
	answerCard,
	beforeChip,
	foldRow,
	leaveButton,
	myCardWith,
	openMyCardEditor,
	openReadSheet,
	openWriteLine,
	openYard,
	outsiderTree,
	paper,
	readSheet,
	replaceText,
	revealedChip,
	rowPanel,
	saveButton,
	toPrivateLink,
	toast,
	unfold,
	writeChip,
	writeLines
} from '../flow-03/helpers';
import { flipBack } from '../flow-03-flip/helpers';
import {
	A,
	B,
	FRIEND,
	HOST,
	INVITE,
	Q,
	SUMMARY as TAB_SUMMARY,
	YARD,
	loginElsewhere,
	logoutElsewhere,
	openMore,
	openSheet,
	openTabs,
	openWriter,
	tree,
	type Tabs
} from '../login-change/helpers';
import {
	PHONE_DIGITS,
	leaveWithName,
	loginLink,
	loginSheet,
	nicknameField,
	otpField,
	phoneField,
	phoneLogin,
	phoneLoginInSheet,
	requestCode,
	sheetCloseIn,
	startWithName
} from '../read-sheet-login/helpers';
import {
	AFTER_FOURTEEN_DAYS,
	ENDED_TITLE,
	FAILURES,
	LEAVE,
	MEMBER,
	NEW_ACCOUNT,
	OUTSIDER,
	PAST_ON_EDIT,
	PAST_ON_LEAVE,
	PRIVATE_ONLY,
	SECRET,
	SUMMARY,
	YARD_PATH,
	anyTree,
	cardLogin,
	countNotices,
	endedTitle,
	expectFocusSomewhere,
	expectOnlyCard,
	expectPastYard,
	failedYard,
	hold,
	installYard,
	mine,
	missSummary,
	pastChip,
	retryYard,
	runTimers,
	setSeason,
	toSeasons,
	withSeasonKeys
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DRAFT = '첼로를 배우며 겨울을 보내고 싶다';
const NAME = '새벽별';
const PROFILE = 'POST /me/profile';
const VERIFY = 'POST /auth/otp/verify';
const keeps = (page: Page, text = DRAFT) =>
	expect.poll(() => deviceDraftHas(page, text), { message: `기기에 남은 글: ${text}` }).toBe(true);
/** "나만 보기로 바꾸기"의 확인 창 단추 */
const confirmPrivate = (page: Page) =>
	page.getByRole('dialog').getByRole('button', { name: '나만 보기', exact: true });

// ----- 공개 전에 열어 둔 마당 -----

test.describe('a yard opened before the reveal', () => {
	const BEFORE = '2026-12-24T12:00:00+09:00';
	/** 공개 전에 마당을 연 뒤, 공개와 14일이 모두 지난다. 화면은 아직 모른다 */
	async function openedBefore(page: Page, o: typeof MEMBER | typeof OUTSIDER) {
		let server = BEFORE;
		const api = await installYard(page, {
			...o,
			seeds: o.seeds.filter((s) => s.by !== '다온'),
			// 연출은 다른 기기에서 보았다
			revealSeenAt: o === MEMBER ? SEEN_AT : null,
			stage: 'before_reveal',
			deviceNow: BEFORE,
			clock: () => new Date(server)
		});
		await page.goto(YARD_PATH);
		await expect(beforeChip(page)).toBeVisible();
		await anyTree(page).click({ force: true });
		return {
			api,
			pass: async () => {
				server = AFTER_FOURTEEN_DAYS;
				setSeason(api, { stage: 'past' });
				await page.clock.setSystemTime(new Date(AFTER_FOURTEEN_DAYS));
			}
		};
	}

	/** 지난 시즌 마당이고 남의 답을 읽을 수 있다 */
	async function expectReadable(page: Page): Promise<void> {
		await expect(beforeChip(page)).toHaveCount(0);
		if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expectPastYard(page, AFTER_FOURTEEN_DAYS);
		await openReadSheet(page);
		await unfold(page, q(0));
		await expect(answerCard(page, '하늘')).toContainText(BODY.skyQ0);
		await expect(writeLines(page)).toHaveCount(0);
	}

	test('making_my_answer_private_turns_it_into_the_past_yard_with_the_answers_and_not_the_card', async ({ page }) => {
		const { api, pass } = await openedBefore(page, MEMBER);
		await page.getByRole('dialog').getByRole('button').filter({ hasText: q(0).text }).first().click();
		await expect(toPrivateLink(page)).toBeVisible();
		await pass();
		await toPrivateLink(page).click();
		await confirmPrivate(page).click();
		await expect.poll(() => mine(api, q(0))?.is_private).toBe(true);
		await runTimers(page);
		await expect(endedTitle(page)).toHaveCount(0);
		await expectReadable(page);
	});

	test('a_refused_new_answer_turns_it_into_the_past_yard_with_the_answers', async ({ page }) => {
		const { api, pass } = await openedBefore(page, MEMBER);
		await writeChip(page, q(2)).click();
		await replaceText(page, DRAFT);
		await keeps(page);
		await pass();
		await leaveButton(page).click();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expect(paper(page)).toHaveCount(0);
		await runTimers(page);
		await expectReadable(page);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		await keeps(page);
	});

	test('a_refused_new_answer_of_a_person_who_did_not_join_shows_only_the_card', async ({ page }) => {
		const { pass } = await openedBefore(page, OUTSIDER);
		await writeChip(page, q(2)).click();
		await replaceText(page, DRAFT);
		await keeps(page);
		await pass();
		await leaveButton(page).click();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectOnlyCard(page, 'logged_in', AFTER_FOURTEEN_DAYS);
		await keeps(page);
	});
});

// ----- 새 계정의 로그인 단계 -----

type Entry = 'read_sheet' | 'card' | 'leave';
const ENTRIES: Entry[] = ['read_sheet', 'card', 'leave'];

/** 로그인 시트를 연다. 그때 서버의 시즌은 지난 시즌이다(카드는 처음부터) */
async function openLogin(page: Page, entry: Entry): Promise<FakeApi> {
	const api = await installYard(page, {
		...NEW_ACCOUNT,
		loggedIn: false,
		stage: entry === 'card' ? 'past' : 'revealed'
	});
	await page.goto(YARD_PATH);
	if (entry === 'card') await cardLogin(page).click();
	else {
		await openReadSheet(page, outsiderTree);
		if (entry === 'read_sheet') await loginLink(page).click();
		else {
			await writeChip(page, q(2)).click();
			await replaceText(page, DRAFT);
			await keeps(page);
			await leaveButton(page).click();
		}
	}
	await expect(phoneLogin(loginSheet(page))).toBeVisible();
	setSeason(api, { stage: 'past' });
	return api;
}

/** 시트 밖에서 초점을 받을 수 있는 것(inert 밖에 있고 보이는 것) */
const reachableBehind = (page: Page) =>
	page.evaluate(() =>
		Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, textarea, [tabindex="0"]'))
			.filter((e) => !e.closest('[role="dialog"], dialog, [inert]') && e.getClientRects().length > 0)
			.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? e.tagName)
	);
const isInert = (l: Locator) => l.evaluate((e) => e.closest('[inert]') !== null);

/** 닉네임 단계가 열려 있고 앞 단계로 돌아가지 않았다 */
async function expectNicknameStep(page: Page): Promise<void> {
	await expect(nicknameField(page)).toBeVisible();
	for (const earlier of [phoneLogin(page), phoneField(page), otpField(page)]) await expect(earlier).toHaveCount(0);
}

for (const entry of ENTRIES) {
	const name = (page: Page) => (entry === 'leave' ? leaveWithName(page) : startWithName(page));

	test(`a_new_account_goes_from_phone_to_nickname_without_a_restart_when_the_login_from_the_${entry}_finds_a_past_season`, async ({
		page
	}) => {
		const api = await openLogin(page, entry);
		await phoneLoginInSheet(page);
		await runTimers(page, 1000);
		await expectNicknameStep(page);
		await nicknameField(page).pressSequentially(NAME);
		await expect(nicknameField(page)).toHaveValue(NAME);
		await name(page).click();
		await expectOnlyCard(page, 'logged_in');
		await runTimers(page);
		await expectOnlyCard(page, 'logged_in');
		expect(api.nickname).toBe(NAME);
		expect(api.callsTo(VERIFY)).toHaveLength(1);
		expect(api.callsTo(PROFILE)).toHaveLength(1);
		if (entry === 'leave') await keeps(page);
	});
}

// 남기기 로그인은 닉네임을 지은 뒤에 요약을 받으므로 이 때가 없다
for (const entry of ['read_sheet', 'card'] as const) {
	test(`the_nickname_field_keeps_the_focus_while_the_screen_behind_the_login_from_the_${entry}_becomes_the_card`, async ({
		page
	}) => {
		const api = await openLogin(page, entry);
		const held = hold(api, SUMMARY);
		await phoneLoginInSheet(page);
		await expect.poll(held.count).toBeGreaterThan(0);
		await expectNicknameStep(page);
		await nicknameField(page).focus();
		await page.keyboard.type('새벽');
		held.release();
		const behind = page.getByText(ENDED_TITLE, { exact: true });
		await expect(behind).toHaveCount(1);
		await runTimers(page, 1000);
		await expect(nicknameField(page), '초점은 시트의 칸에 있다').toBeFocused();
		expect(await isInert(behind), '뒤 화면은 inert다').toBe(true);
		expect(await reachableBehind(page)).toEqual([]);
		await page.keyboard.type('별');
		await expect(nicknameField(page)).toHaveValue(NAME);
		await sheetCloseIn(loginSheet(page)).click();
		await expectOnlyCard(page, 'logged_in');
		await expectFocusSomewhere(page);
		expect(await isInert(behind), '시트를 닫으면 뒤 화면을 쓸 수 있다').toBe(false);
	});
}

test('a_member_who_logs_in_from_the_card_has_the_focus_in_the_past_yard', async ({ page }) => {
	await installYard(page, { ...MEMBER, loggedIn: false });
	await page.goto(YARD_PATH);
	await cardLogin(page).click();
	await phoneLoginInSheet(page);
	await expectPastYard(page);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await runTimers(page, 1000);
	await expectFocusSomewhere(page);
});

// ----- 요약: 다른 글을 쓰는 중 -----

test('a_summary_after_a_saved_answer_that_says_past_does_not_lose_the_text_of_the_next_answer', async ({ page }) => {
	const api = await installYard(page, { ...MEMBER, stage: 'revealed' });
	await openYard(page);
	await openReadSheet(page);
	await openWriteLine(page, q(2));
	await replaceText(page, '먼저 보낸 글');
	const held = hold(api, SUMMARY);
	await leaveButton(page).click();
	await expect.poll(() => mine(api, q(2))?.body).toBe('먼저 보낸 글');
	await expect.poll(held.count).toBeGreaterThan(0);
	await expect(paper(page)).toHaveCount(0);
	// 첫 답은 전환 전에 저장되었다. 요약은 전환 뒤에 온다
	if ((await readSheet(page).count()) === 0) await openReadSheet(page);
	// #870 acceptance-change(12-27 대표): 카드는 내 답 읽기로 열린다. 글 칸을 눌러 고치기로 간다
	await openMyCardEditor(page, q(1), BODY.meQ1);
	await expect(paper(page)).toHaveValue(BODY.meQ1);
	await replaceText(page, DRAFT);
	await keeps(page);
	setSeason(api, { stage: 'past' });
	held.release();
	await runTimers(page);
	await expect(pastChip(page)).toHaveCount(1);
	await expect(endedTitle(page)).toHaveCount(0);
	await expectFocusSomewhere(page);
	await keeps(page);
	expect(mine(api, q(1))?.body).toBe(BODY.meQ1);
});

// ----- 거절: 글쓰기를 닫고 다른 것을 연 뒤 -----

test.describe('the refusal of a new answer arrives after the writer was closed', () => {
	for (const open of ['read_sheet', 'flip'] as const) {
		test(`with_the_${open}_open_it_says_one_sentence_and_nothing_can_be_written_any_more`, async ({ page }) => {
			const said = await countNotices(page, PAST_ON_LEAVE);
			const api = await installYard(page, { ...MEMBER, stage: 'revealed' });
			await openYard(page);
			await openReadSheet(page);
			await openWriteLine(page, q(2));
			await replaceText(page, DRAFT);
			await keeps(page);
			const held = hold(api, LEAVE);
			await leaveButton(page).click();
			await expect.poll(held.count).toBe(1);
			// 12-26 #454 acceptance-change: 보내는 중의 ×는 닫지 않는다. 뒤로 나간다
			await page.evaluate(() => history.back());
			await expect(paper(page)).toHaveCount(0);
			await expect(readSheet(page)).toBeVisible();
			await expect(foldRow(page, q(2)), '글쓰기를 닫아도 펼쳤던 줄은 펼친 채다(#870)').toHaveAttribute('aria-expanded', 'true');
			await unfold(page, q(0));
			if (open === 'flip') {
				await (await rowPanel(page, q(0))).getByRole('button', { name: /^하늘\s*,.*,\s*넘겨 읽기$/ }).click();
				await expect(flipBack(page)).toBeVisible();
			}
			setSeason(api, { stage: 'past' });
			held.release();
			await expect.poll(said).toBe(1);
			await runTimers(page);
			expect(said(), '한 번만 말한다').toBe(1);
			await expect(pastChip(page)).toHaveCount(1);
			await expect(revealedChip(page)).toHaveCount(0);
			for (const entry of [writeLines(page), leaveButton(page), saveButton(page)]) await expect(entry).toHaveCount(0);
			await expect(endedTitle(page)).toHaveCount(0);
			await expectFocusSomewhere(page);
			expect(api.callsTo(LEAVE)).toHaveLength(1);
			await keeps(page);
		});
	}
});

// ----- 다른 탭 -----

test.describe('a login change in another tab brings the past season', () => {
	const MINE = '앞 계정이 남긴 답';
	const SECOND = '앞 계정의 둘째 답';
	const FRIENDS = '눈사람을 만든 날';
	/** 카드만 남았다: 창·시트·글쓰기와 시즌의 글이 없고 초점은 화면 안에 있다 */
	async function expectNothingLeft(page: Page): Promise<void> {
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(paper(page)).toHaveCount(0);
		await expectFocusSomewhere(page);
		const html = await page.content();
		for (const s of [...Q, FRIEND.nickname, HOST.nickname, FRIENDS, MINE, SECOND]) expect(html, s).not.toContain(s);
	}
	const open = (context: Parameters<typeof openTabs>[0], loggedIn: typeof A | null) =>
		openTabs(context, {
			revealed: true,
			owner: HOST,
			answers: [
				{ q: 0, by: FRIEND, body: FRIENDS },
				{ q: 0, by: A, body: MINE },
				{ q: 1, by: A, body: SECOND }
			],
			seen: [A],
			...(loggedIn ? { loggedIn } : {})
		});
	function becomePast({ world }: Tabs): void {
		for (const key of [INVITE, TAB_SUMMARY]) {
			const usual = world.api.overrides.get(key);
			world.api.on(key, async (c, a) =>
				withSeasonKeys((await usual?.(c, a)) ?? a.defaultReply(c), { stage: 'past' })
			);
		}
	}

	test('logout_closes_the_open_confirm_window_and_shows_only_the_card', async ({ context }) => {
		const t = await open(context, A);
		becomePast(t);
		await openMore(t);
		await t.a.bringToFront();
		await t.a.goto(YARD);
		await expect(tree(t.a)).toBeVisible();
		const sheet = await openSheet(t.a);
		await sheet.getByRole('button', { name: Q[0] }).first().click();
		await myCardWith(t.a, MINE).click();
		await toPrivateLink(t.a).click();
		await expect(confirmPrivate(t.a)).toBeVisible();
		await logoutElsewhere(t);
		await expect(cardLogin(t.a)).toBeVisible();
		await expectNothingLeft(t.a);
	});

	// 로그인 전에 쓰던 글은 이 기기의 것이다: 다른 탭의 로그인이 지우지 않는다(login-change s06)
	test('login_of_a_person_who_did_not_join_closes_the_open_writer_and_keeps_the_text', async ({ context }) => {
		const t = await open(context, null);
		await t.a.goto(YARD);
		await expect(tree(t.a)).toBeVisible();
		await openWriter(t.a, 2);
		await replaceText(t.a, DRAFT);
		await keeps(t.a);
		becomePast(t);
		await loginElsewhere(t, B);
		await expect(toSeasons(t.a)).toBeVisible();
		await expectNothingLeft(t.a);
		await keeps(t.a);
	});

	test('login_of_a_member_closes_the_code_step_opened_from_the_card_and_shows_the_past_yard', async ({ context }) => {
		const t = await open(context, null);
		becomePast(t);
		await t.a.goto(YARD);
		await cardLogin(t.a).click();
		await phoneLogin(loginSheet(t.a)).click();
		await phoneField(t.a).pressSequentially(PHONE_DIGITS);
		await requestCode(t.a).click();
		await expect(otpField(t.a)).toBeVisible();
		await loginElsewhere(t, A);
		await expect(tree(t.a)).toBeVisible();
		await expect(endedTitle(t.a)).toHaveCount(0);
		await expect(t.a.getByRole('dialog')).toHaveCount(0);
		await expectFocusSomewhere(t.a);
	});
});

// ----- 요약 실패 화면의 탭 제목 -----

test.describe('the tab title of the failed screen', () => {
	const FAILED_NAME = '마당을 불러오지 못했어요';
	for (const failure of FAILURES) {
		test(`says_the_yard_did_not_load_when_the_summary_is_${failure}_and_the_yard_again_after_retry`, async ({ page }) => {
			const api = await installYard(page, MEMBER);
			const summary = missSummary(api);
			await page.goto(YARD_PATH);
			summary.fail(failure);
			await expect(failedYard(page)).toBeVisible();
			await expect(page).toHaveTitle(new RegExp(FAILED_NAME));
			summary.heal();
			await retryYard(page).click();
			await expectPastYard(page);
			await expect(page).not.toHaveTitle(new RegExp(FAILED_NAME));
			await expect(page).toHaveTitle(/마당/);
		});
	}

	test('changes_when_the_summary_after_the_card_login_fails', async ({ page }) => {
		const api = await installYard(page, { ...MEMBER, loggedIn: false });
		await page.goto(YARD_PATH);
		await cardLogin(page).click();
		const summary = missSummary(api);
		await phoneLoginInSheet(page);
		await expect.poll(summary.count).toBeGreaterThan(0);
		summary.fail('unavailable');
		await expect(failedYard(page)).toBeVisible();
		await expect(page).toHaveTitle(new RegExp(FAILED_NAME));
	});
});

// ----- 카드에서 뒤로 한 번 -----

test.describe('one browser back from the card goes to the place that opened the yard', () => {
	/** 뒤로 한 번에 마당 주소를 떠난다(헛도는 칸이 없다) */
	async function expectOneBackLeaves(page: Page): Promise<void> {
		await expectOnlyCard(page, 'logged_in');
		await runTimers(page);
		await page.goBack();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/seasons');
	}

	test('after_a_refused_new_answer', async ({ page }) => {
		const api = await installYard(page, { ...OUTSIDER, stage: 'revealed' });
		await page.goto('/seasons');
		await page.goto(YARD_PATH);
		await openReadSheet(page, outsiderTree);
		await writeChip(page, q(2)).click();
		await replaceText(page, DRAFT);
		setSeason(api, { stage: 'past' });
		await leaveButton(page).click();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectOneBackLeaves(page);
	});

	test('after_a_refused_edit_of_the_only_private_answer', async ({ page }) => {
		const api = await installYard(page, { ...PRIVATE_ONLY, stage: 'revealed' });
		await page.goto('/seasons');
		await openYard(page, outsiderTree);
		await openReadSheet(page, outsiderTree);
		await readSheet(page).getByRole('button', { name: new RegExp(`^${q(0).text.replace('?', '\\?')}, 나만 보는`) }).click();
		await expect(paper(page)).toHaveValue(SECRET);
		await paper(page).click();
		await replaceText(page, DRAFT);
		setSeason(api, { stage: 'past' });
		await saveButton(page).click();
		await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
		await expectOneBackLeaves(page);
	});

	test('after_a_summary_that_came_with_the_read_sheet_login', async ({ page }) => {
		const api = await installYard(page, { ...OUTSIDER, loggedIn: false, stage: 'revealed' });
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await page.goto(YARD_PATH);
		await openReadSheet(page, outsiderTree);
		await loginLink(page).click();
		setSeason(api, { stage: 'past' });
		await phoneLoginInSheet(page);
		// 연 곳은 `/`이고, 로그인한 사람의 `/`는 시즌 탭으로 간다(01-entry)
		await expectOneBackLeaves(page);
	});
});
