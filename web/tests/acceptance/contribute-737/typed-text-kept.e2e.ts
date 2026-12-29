// #737 참여자 질문 목록에 쓰던 글: 뒤로 닫아도 남고, 늦은 응답·다른 줄 지우기가 지우지 않는다. 다른 계정·로그아웃 뒤·다른 시즌에는 없다(QA 반려 ①–④).
// 명세: flows 10 "질문 목록" 열린 줄 규칙의 이유 "고친 글을 말없이 잃지 않는다"(뒤로에 적용은 PM 12-24), web-client-auth.md 2-4 13·14(다른 탭 로그아웃).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { installApi as installOwnerApi } from '../flow-04/fake-api';
import { loginByPhone, logoutFromMore } from '../auth-late-check/helpers';
import { leaveButton, openSheet, paper, writeRow } from '../flow-02/helpers';
import { letFramesPass } from '../invite-card/card-device';
import { statusExactly } from '../history-entries/helpers';
import { addAccounts, phoneLoginInSheet, type Accounts } from '../my-answer/session';
import {
	DELETE,
	DELETE_TITLE,
	MINE,
	OWNER_FUTURE,
	OWNER_PRESENT,
	PATCH,
	POST,
	SUMMARY,
	alertIn,
	button,
	contributeButton,
	field,
	install,
	list,
	listHeading,
	myRow,
	openAdd,
	openList,
	pressTwice,
	questionSheet,
	questionWrites,
	rowText,
	sheetNamed,
	touch,
	type World
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const TYPED = '쓰다 만 질문은 무엇일까?';

for (const where of ['add_field', 'open_row'] as const) {
	test(`browser_back_keeps_the_text_typed_in_the_${where}_for_the_next_opening`, async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		if (where === 'add_field') await openAdd(page, 'present');
		else await myRow(page, MINE).click();
		await field(page).fill(TYPED);
		await page.goBack();
		await expect(listHeading(page)).toHaveCount(0);
		await contributeButton(page).click();
		await expect(listHeading(page)).toBeVisible();
		await expect(field(page)).toHaveValue(TYPED);
		expect(questionWrites(api)).toHaveLength(0);
	});
}

/** 로그인 전 모습의 이 탭에서 답을 남겨 로그인 시트를 열고 번호로 로그인한다. 새로고침이 없다 */
async function logInByLeavingAnAnswer(page: Page, w: World, accounts: Accounts): Promise<void> {
	if (!(await questionSheet(page).isVisible())) await openSheet(page);
	await writeRow(page, w.find(OWNER_PRESENT)).click();
	await paper(page).fill('따뜻한 국물을 기다리는 시간');
	await leaveButton(page).click();
	await phoneLoginInSheet(page);
	await expect.poll(() => accounts.logins()).toBe(1);
	if (accounts.nextLogin === 'other') for (const x of w.api.contributed.values()) x.byMe = false;
}

/**
 * 이 탭이 세션이 끝난 줄 모른 채 남긴 답이 401을 받고, 다른 계정이 번호로 로그인한다. 새로고침이 없다.
 * 앞 계정의 답은 보내지 않고 글쓰기와 연 시트가 닫힌다(03-answer.md "새 답 남기기의 `401`과 계정" 둘째 줄, #757). 그래서 시트를 다시 연다
 */
async function logInAsAnotherAccountAfter401(page: Page, w: World, accounts: Accounts): Promise<void> {
	await logInByLeavingAnAnswer(page, w, accounts);
	await expect(statusExactly(page, '로그인했어요')).toBeVisible();
	await expect(paper(page)).toHaveCount(0);
	await expect(questionSheet(page)).toHaveCount(0);
	await openSheet(page);
	await expect(contributeButton(page)).toBeVisible();
}

/** 질문 목록을 다시 열면 앞에서 쓴 글이 어느 칸에도 없다 */
async function expectTypedTextGone(page: Page): Promise<void> {
	await contributeButton(page).click();
	await expect(rowText(page, OWNER_FUTURE)).toBeVisible();
	await expect(field(page)).toHaveCount(0);
	await openAdd(page, 'present');
	await expect(field(page)).toHaveValue('');
	await expect(list(page).getByText(TYPED)).toHaveCount(0);
}

async function typeAndGoBack(page: Page): Promise<void> {
	await openList(page);
	await openAdd(page, 'present');
	await field(page).fill(TYPED);
	await page.goBack();
	await expect(listHeading(page)).toHaveCount(0);
	await expect(contributeButton(page)).toBeVisible();
}

test('another_account_logging_in_after_401_does_not_see_the_text_the_previous_person_typed', async ({ page }) => {
	const w = await install(page);
	const accounts = addAccounts(w.api);
	await typeAndGoBack(page);
	accounts.nextLogin = 'other';
	accounts.cut();
	await logInAsAnotherAccountAfter401(page, w, accounts);
	expect(accounts.currentUserId()).toBe(accounts.otherUserId);
	await expectTypedTextGone(page);
});

for (const next of ['same', 'other'] as const) {
	test(`typed_text_is_gone_when_the_${next}_account_logs_in_after_a_logout_in_another_tab`, async ({ page, context }) => {
		const w = await install(page);
		const accounts = addAccounts(w.api);
		await typeAndGoBack(page);
		const other = await context.newPage();
		await installOwnerApi(other, { loggedIn: true, isNewUser: false, seasons: [{}] }, { clock: false });
		await other.goto('/more');
		accounts.nextLogin = next;
		accounts.cut();
		await logoutFromMore(other);
		await page.bringToFront();
		// 마당은 같은 주소에서 로그인 전 모습이 되고 시트가 닫힌다(web-client-auth.md 13)
		await expect(questionSheet(page)).toHaveCount(0);
		await logInByLeavingAnAnswer(page, w, accounts);
		await expectTypedTextGone(page);
	});
}

test('typed_text_of_one_season_is_not_in_the_question_list_of_another_season', async ({ page }) => {
	const { api } = await install(page);
	const B = '2B4C-6D8E';
	const isB = (path: string) => path.includes('2B4C');
	const seasonB = () => ({ ...api.season(), invite_code: B, title: '다른 시즌' });
	api.on('GET /invites/{code}', (c) => (isB(c.path) ? { status: 200, body: { season: seasonB() } } : undefined));
	api.on(SUMMARY, (c) => (isB(c.path) ? { status: 200, body: { ...api.summaryBody(), season: seasonB() } } : undefined));
	api.on('GET /invites/{code}/answers', (c) =>
		isB(c.path) ? { status: 200, body: { answers: [], next_cursor: null } } : undefined
	);
	await typeAndGoBack(page);
	await page.goBack();
	await expect(questionSheet(page)).toHaveCount(0);
	// 앱 안 이동(새로고침 없음)
	await page.evaluate((code) => {
		const a = document.createElement('a');
		a.href = `/i/${code}`;
		document.body.append(a);
		a.click();
		a.remove();
	}, B);
	await expect(page.getByRole('heading', { name: '다른 시즌' })).toBeVisible();
	await openSheet(page);
	await expectTypedTextGone(page);
});

test('deleting_another_row_keeps_the_text_in_the_add_field', async ({ page, browserName }) => {
	test.skip(browserName !== 'chromium', '손가락 밀기는 Chromium CDP로만 낸다');
	const { api } = await install(page);
	await openList(page);
	await openAdd(page, 'present');
	await field(page).fill(TYPED);
	await touch(page, myRow(page, MINE), { dx: -0.7 });
	await button(sheetNamed(page, DELETE_TITLE), '지우기').click();
	await expect(rowText(page, MINE)).toHaveCount(0);
	await expect(field(page)).toHaveValue(TYPED);
	expect(api.callsTo(DELETE)).toHaveLength(1);
});

test.describe('closing the list while an add is on its way', () => {
	/** 보낸 채 응답을 붙잡고, 뒤로 닫았다가 다시 연다 */
	async function reopenWhileSending(page: Page): Promise<{ w: World; release: () => void }> {
		const w = await install(page);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		w.api.on(POST, async () => {
			await gate;
			return undefined;
		});
		await openList(page);
		await openAdd(page, 'present');
		await field(page).fill(TYPED);
		await button(list(page), '추가하기').click();
		await expect.poll(() => w.api.callsTo(POST).length).toBe(1);
		await page.goBack();
		await expect(listHeading(page)).toHaveCount(0);
		await contributeButton(page).click();
		await expect(listHeading(page)).toBeVisible();
		return { w, release };
	}

	test('a_late_response_does_not_erase_the_text_typed_after_it_was_sent', async ({ page }) => {
		const { w, release } = await reopenWhileSending(page);
		const newer = '그 뒤에 새로 쓰는 질문은?';
		if ((await field(page).count()) === 0) await openAdd(page, 'present');
		await field(page).fill(newer);
		release();
		// 새 줄은 응답을 처리한 뒤에 보인다. 그때 쓴 글이 지워지지 않았다
		await expect(myRow(page, TYPED)).toBeVisible();
		await expect(field(page)).toHaveValue(newer);
		expect(w.api.callsTo(POST)).toHaveLength(1);
	});

	test('a_late_response_of_the_previous_account_does_not_let_the_next_account_send_twice', async ({ page }) => {
		const w = await install(page);
		const accounts = addAccounts(w.api);
		const release: (() => void)[] = [];
		w.api.on(POST, async (c, a) => {
			const reply = a.defaultReply(c); // 서버는 바로 처리했고 응답만 늦다
			await new Promise<void>((r) => release.push(r));
			return reply;
		});
		// 앞 계정이 보낸다. 응답은 아직이다
		await openList(page);
		await openAdd(page, 'present');
		await field(page).fill(TYPED);
		await button(list(page), '추가하기').click();
		await expect.poll(() => release.length).toBe(1);
		await page.goBack();
		await expect(listHeading(page)).toHaveCount(0);
		// 다른 계정으로 로그인해 보낸다. 이 응답도 아직이다
		accounts.nextLogin = 'other';
		accounts.cut();
		await logInAsAnotherAccountAfter401(page, w, accounts);
		const second = '다음 사람이 쓴 질문은?';
		await contributeButton(page).click();
		await openAdd(page, 'present');
		await field(page).fill(second);
		await button(list(page), '추가하기').click();
		await expect.poll(() => release.length).toBe(2);
		// 앞 계정의 응답이 온 뒤에도 다음 계정은 보내는 중이다. 여러 프레임에 걸쳐 다시 눌러도 요청이 없다
		const arrived = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/questions'));
		release[0]?.();
		await (await arrived).finished();
		for (let i = 0; i < 5; i += 1) {
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
			await pressTwice(page, button(list(page), '추가하기'), 'tap');
		}
		await expect(field(page)).toHaveValue(second);
		expect(w.api.callsTo(POST)).toHaveLength(2);
		release[1]?.();
		await expect(myRow(page, second)).toBeVisible();
		expect(w.api.callsTo(POST)).toHaveLength(2);
	});

	test('pressing_add_again_after_reopening_sends_no_second_request', async ({ page }) => {
		const { w, release } = await reopenWhileSending(page);
		const again = button(list(page), '추가하기');
		// 누를 수 없게 막은 단추여도 그 자리를 실제로 누른다
		if ((await again.count()) > 0) await pressTwice(page, again, 'tap');
		release();
		await expect(myRow(page, TYPED)).toBeVisible();
		await expect(rowText(page, TYPED)).toHaveCount(1);
		expect(w.api.callsTo(POST)).toHaveLength(1);
	});
});

// ----- 질문 요청이 401(#755, PM 12-30) -----
// 쓰던 글이 있으면 목록과 글이 남고 한 줄을 보인다. 없으면 web-client-auth.md 2-2의 13(같은 주소의 로그인 전 모습, 시트 닫힘, 토스트 없음).

const LOGIN_AGAIN = '다시 로그인해 주세요.';

const OTHER_ACCOUNT = '00000000-0000-4000-8000-0000000000b7';

const QUESTION_FIELDS = [
	['add', POST, (p: Page) => openAdd(p, 'present'), '추가하기'],
	['edit', PATCH, (p: Page) => myRow(p, MINE).click(), '저장']
] as const;

/** 목록과 쓴 질문이 남고, 실패 문장 자리(목록 안 role=alert)에 한 줄이 있다 */
async function expectAskedToLogInAgain(page: Page): Promise<void> {
	await expect(alertIn(list(page))).toHaveText(LOGIN_AGAIN);
	await expect(listHeading(page)).toBeVisible();
	await expect(field(page)).toHaveValue(TYPED);
}

/** 로그인이 풀린 것을 아는 동안 다시 눌러도 요청이 없고 글과 문장이 그대로다(PM 12-30) */
async function expectPressingAgainSendsNothing(page: Page, press: string, sent: () => number): Promise<void> {
	const before = sent();
	await button(list(page), press).click();
	await letFramesPass(page, 5);
	await expectAskedToLogInAgain(page);
	expect(sent()).toBe(before);
}

/** 로그인한 다른 탭의 더보기에서 로그아웃한다. 이 탭의 서버 세션도 끝난다 */
async function logOutElsewhere(page: Page, context: BrowserContext, w: World): Promise<Page> {
	const other = await context.newPage();
	await installOwnerApi(other, { loggedIn: true, isNewUser: false, seasons: [{}] }, { clock: false });
	await other.goto('/more');
	w.api.loggedIn = false;
	await logoutFromMore(other);
	await page.bringToFront();
	return other;
}

/** 그 다른 탭에서 번호로 로그인한다. 이 탭의 서버 세션도 그 계정이 된다. 다른 계정도 이 시즌에 답이 있다 */
async function logInElsewhere(page: Page, other: Page, w: World, who: 'same' | 'other'): Promise<void> {
	if (who === 'other') {
		Object.assign(w.api, { userId: OTHER_ACCOUNT, nickname: '새벽별' });
		for (const x of w.api.contributed.values()) x.byMe = false;
	}
	w.api.loggedIn = true;
	const followed = page.waitForResponse((r) => new URL(r.url()).pathname === '/auth/me' && r.ok());
	await loginByPhone(other);
	await page.bringToFront();
	await (await followed).finished();
}

for (const [id, key, open, press] of QUESTION_FIELDS) {
	test(`question_${id}_meeting_401_keeps_the_list_and_the_typed_question_and_says_to_log_in_again`, async ({ page }) => {
		const { api } = await install(page);
		await openList(page);
		await open(page);
		await field(page).fill(TYPED);
		const where = new URL(page.url()).pathname;
		api.loggedIn = false;
		await button(list(page), press).click();
		await expectAskedToLogInAgain(page);
		expect(new URL(page.url()).pathname).toBe(where);
		expect(api.callsTo(key)).toHaveLength(1);
		await expectPressingAgainSendsNothing(page, press, () => questionWrites(api).length);
	});

	test(`logout_in_another_tab_with_a_typed_question_keeps_the_list_and_says_to_log_in_again__${id}`, async ({
		page,
		context
	}) => {
		const w = await install(page);
		await openList(page);
		await open(page);
		await field(page).fill(TYPED);
		const where = new URL(page.url()).pathname;
		await logOutElsewhere(page, context, w);
		await expectAskedToLogInAgain(page);
		expect(new URL(page.url()).pathname).toBe(where);
		await expectPressingAgainSendsNothing(page, press, () => questionWrites(w.api).length);
		expect(questionWrites(w.api)).toHaveLength(0);
	});

	test(`logout_in_another_tab_without_a_typed_question_closes_the_list__${id}`, async ({ page, context }) => {
		const w = await install(page);
		await openList(page);
		await open(page);
		await logOutElsewhere(page, context, w);
		await expect(listHeading(page)).toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByRole('button', { name: /^트리: / })).toBeVisible();
		await expect(page.getByText(LOGIN_AGAIN)).toHaveCount(0);
	});
}

// 질문 칸의 글이 남은 채 다른 탭에서 로그인함(PM 12-30 F)
for (const [id, key, open, press] of QUESTION_FIELDS) {
	test(`same_account_logging_in_elsewhere_keeps_the_typed_question_clears_the_line_and_sends_it_once__${id}`, async ({
		page,
		context
	}) => {
		const w = await install(page);
		await openList(page);
		await open(page);
		await field(page).fill(TYPED);
		const other = await logOutElsewhere(page, context, w);
		await expectAskedToLogInAgain(page);
		await logInElsewhere(page, other, w, 'same');
		await expect(page.getByText(LOGIN_AGAIN)).toHaveCount(0);
		await expect(listHeading(page)).toBeVisible();
		await expect(field(page)).toHaveValue(TYPED);
		// 저절로 보내지 않는다
		await letFramesPass(page, 5);
		expect(questionWrites(w.api)).toHaveLength(0);
		await button(list(page), press).click();
		await expect(myRow(page, TYPED)).toBeVisible();
		expect(questionWrites(w.api)).toHaveLength(1);
		expect(w.api.callsTo(key).map((c) => c.headers['x-account'])).toEqual([w.api.userId]);
	});

	test(`another_account_logging_in_elsewhere_erases_the_typed_question_and_closes_the_list__${id}`, async ({
		page,
		context
	}) => {
		const w = await install(page);
		await openList(page);
		await open(page);
		await field(page).fill(TYPED);
		const other = await logOutElsewhere(page, context, w);
		await expectAskedToLogInAgain(page);
		await logInElsewhere(page, other, w, 'other');
		await expect(listHeading(page)).toHaveCount(0);
		await expect(page.getByText(LOGIN_AGAIN)).toHaveCount(0);
		if (!(await questionSheet(page).isVisible())) await openSheet(page);
		await expect(contributeButton(page)).toBeVisible();
		await expectTypedTextGone(page);
		expect(questionWrites(w.api)).toHaveLength(0);
	});
}

test('question_delete_meeting_401_without_typed_text_leaves_the_logged_out_yard', async ({ page }) => {
	const { api } = await install(page);
	await openList(page);
	const where = new URL(page.url()).pathname;
	await myRow(page, MINE).click();
	await button(list(page), '지우기').click();
	api.loggedIn = false;
	await button(sheetNamed(page, DELETE_TITLE), '지우기').click();
	await expect(listHeading(page)).toHaveCount(0);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^트리: / })).toBeVisible();
	await expect(page.getByRole('button', { name: '시즌 목록으로', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /\(나\)/ })).toHaveCount(0);
	await expect(page.getByText(LOGIN_AGAIN)).toHaveCount(0);
	expect(new URL(page.url()).pathname).toBe(where);
	expect(api.callsTo(DELETE)).toHaveLength(1);
});
