// 로그인 시트 4-1의 링크는 새 탭이다. 앞 탭의 마당·시트·쓰던 글이 그대로다(#120).
// 명세: docs/design/flows/privacy-120.md "4-1의 링크를 새 탭으로 여는 이유", 분기표, "시험할 문장" 5·6
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { localStorageText } from '../auth-check-failure/helpers';
import { phoneLogin, settle } from '../auth-late-check/helpers';
import { expectLanding } from '../flow-01c/helpers';
import {
	A,
	FRIEND,
	HOST,
	LEAVE,
	LEFT,
	YARD,
	loginHere,
	openTabs,
	openYard,
	paper,
	toast,
	tree,
	writeAndAskLogin,
	type Tabs
} from '../login-change/helpers';
import { back, expectPolicy, pathOf, sheetPrivacyLink } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 글쓰기도 dialog라서 로그인 버튼이 있는 것으로 고른다 */
const loginSheet = (p: Page) => p.getByRole('dialog').filter({ has: phoneLogin(p) });

const BODY = '로그인하기 전에 쓴 새 답이다';

/** 로그인 전 마당에서 새 답을 쓰고 "남기기"로 로그인 시트를 연다 */
async function writeThenSheet(context: BrowserContext): Promise<Tabs> {
	const t = await openTabs(context, {
		loggedIn: null,
		owner: HOST,
		answers: [{ q: 0, by: FRIEND, body: '친구가 남긴 답' }]
	});
	await openYard(t);
	await writeAndAskLogin(t.a, 1, BODY);
	return t;
}

async function openPolicyTab(t: Tabs, context: BrowserContext): Promise<Page> {
	const opened = context.waitForEvent('page');
	await sheetPrivacyLink(loginSheet(t.a)).click();
	const policy = await opened;
	await expectPolicy(policy);
	return policy;
}

test('s05_the_link_opens_a_new_tab_and_the_answer_is_left_after_phone_login', async ({ context }) => {
	const t = await writeThenSheet(context);
	const policy = await openPolicyTab(t, context);
	// 앞 탭은 그대로다
	await t.a.bringToFront();
	await settle(t.a, t.tracker);
	expect(pathOf(t.a)).toBe(YARD);
	await expect(loginSheet(t.a)).toBeVisible();
	await expect(paper(t.a)).toHaveValue(BODY);
	await loginHere(t, A);
	await expect(toast(t.a, LEFT)).toBeVisible();
	expect(t.world.sent(LEAVE)).toBe(1);
	expect(t.world.rows.filter((r) => r.body === BODY).map((r) => r.by.id)).toEqual([A.id]);
	// 다른 탭의 로그인도 처리방침을 바꾸지 않는다
	await policy.bringToFront();
	await expectPolicy(policy);
});

test('s06_back_in_the_new_tab_goes_to_the_first_address_and_the_yard_tab_stays', async ({ context }) => {
	const t = await writeThenSheet(context);
	const policy = await openPolicyTab(t, context);
	await back(policy).click();
	await expectLanding(policy);
	await t.a.bringToFront();
	expect(pathOf(t.a)).toBe(YARD);
	await expect(loginSheet(t.a)).toBeVisible();
	await expect(paper(t.a)).toHaveValue(BODY);
});

test('the_new_tab_knows_it_came_from_an_invite_so_the_visit_beacon_can_stay_off', async ({ context }) => {
	const t = await writeThenSheet(context);
	await expect(sheetPrivacyLink(loginSheet(t.a))).toHaveAttribute('target', '_blank');
	expect((await sheetPrivacyLink(loginSheet(t.a)).getAttribute('rel')) ?? '').not.toContain('noreferrer');
	const policy = await openPolicyTab(t, context);
	expect(new URL(await policy.evaluate(() => document.referrer)).pathname).toBe(YARD);
});

test('the_text_stays_on_the_device_when_the_page_opens_in_the_same_window', async ({ context }) => {
	const t = await writeThenSheet(context);
	await expect.poll(() => localStorageText(t.a)).toContain(BODY);
	await t.a.goto('/privacy');
	await expectPolicy(t.a);
	await t.a.goBack();
	await expect(tree(t.a)).toBeAttached();
	expect(pathOf(t.a)).toBe(YARD);
	await settle(t.a, t.tracker);
	expect(await localStorageText(t.a)).toContain(BODY);
});
