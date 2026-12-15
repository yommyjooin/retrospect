// 계정 삭제 "그만두기"·머리 ←로 직전 화면(더보기)에 돌아갈 때 기록을 되돌린다(이슈 #399 4, #404 QA 5차).
// 명세: flows 12-more.md 화면 순서 1 "'그만두기'는 직전 화면으로 간다(정함 12-15 대표 #338, 원문 '그만두기는 직전 화면으로 가는걸로..')",
// "그만두기와 머리 ←"(머리 ←도 같은 곳). 직전 화면으로 "간다"는 기록을 하나 되돌리는 것이다: 더보기 → 계정 삭제 → 그만두기 뒤
// 기록에 더보기가 둘이 되지 않는다. 그래서 브라우저 뒤로 가기는 더보기 앞의 화면으로 간다.
// 이슈 #399 4: 더보기에서 들어왔을 때 history.back() 대신 항상 goto(…, replace)로 더보기를 넣어도 잡히는 테스트가 없었다.
// 주소를 바로 연 경우(직전 화면 없음 → /more)는 give-up.e2e.ts가 본다. 여기서는 더보기에서 들어온 경우만 본다.
// 가짜 API는 ../flow-04/fake-api.ts(시계 건드리지 않음).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import { otpField } from '../flow-04/helpers';
import { accountDeleteLink, MORE_PATH, nicknameRow } from '../nickname-change/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DELETE_PATH = '/more/delete';
/** 더보기 앞에 연 앱 화면(시즌 탭) */
const BEFORE_MORE = '/seasons';
const PREVIEW = {
	answer_count: 37,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};
/** docs/content/logout-sheet-copy.md 2절 */
const HEAD_BACK_NAME = '계정 삭제 그만두기';

const pathname = (p: Page) => new URL(p.url()).pathname;
const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
const giveUp = (p: Page) =>
	p.getByRole('button', { name: '그만두기', exact: true }).or(p.getByRole('link', { name: '그만두기', exact: true }));
const headBack = (p: Page) =>
	p
		.getByRole('button', { name: HEAD_BACK_NAME, exact: true })
		.or(p.getByRole('link', { name: HEAD_BACK_NAME, exact: true }));

async function install(page: Page): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn
			? { status: 200, body: { user: { id: a.userId, phone: '+8210****5678', login_method: 'phone' } } }
			: undefined
	);
	return api;
}

/** 시즌 탭 → 더보기 → "계정 삭제" 링크로 미리 보기까지. 더보기에 있을 때의 history.length를 준다 */
async function previewFromMoreAfterSeasons(page: Page): Promise<number> {
	await page.goto(BEFORE_MORE);
	await expect.poll(() => pathname(page)).toBe(BEFORE_MORE);
	await page.goto(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	const lengthOnMore = await page.evaluate(() => history.length);
	await accountDeleteLink(page).click();
	await expect.poll(() => pathname(page)).toBe(DELETE_PATH);
	await expect(getCode(page)).toBeVisible();
	return lengthOnMore;
}

/** 더보기에 돌아와 있다 */
async function expectBackOnMore(page: Page): Promise<void> {
	await expect.poll(() => pathname(page)).toBe(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
}

/** 브라우저 뒤로 가기는 더보기 앞의 화면으로 간다(기록에 더보기가 하나뿐) */
async function expectBrowserBackLeavesMore(page: Page): Promise<void> {
	await page.goBack();
	await expect.poll(() => pathname(page)).toBe(BEFORE_MORE);
	await page.waitForTimeout(300);
	expect(pathname(page)).toBe(BEFORE_MORE);
}

test.describe('give up from more steps the history back instead of adding more again', () => {
	test('give_up_on_the_preview_from_more_then_browser_back_goes_to_the_screen_before_more', async ({ page }) => {
		const api = await install(page);
		const lengthOnMore = await previewFromMoreAfterSeasons(page);
		await giveUp(page).click();
		await expectBackOnMore(page);
		// 기록이 되돌아갔다: 더보기 뒤에 미리 보기 기록이 앞으로 가기 쪽에 남는다(새 기록을 쌓지 않음)
		expect(await page.evaluate(() => history.length)).toBe(lengthOnMore + 1);
		await expectBrowserBackLeavesMore(page);
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(0);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});

	test('head_back_on_the_preview_from_more_then_browser_back_goes_to_the_screen_before_more', async ({ page }) => {
		const api = await install(page);
		await previewFromMoreAfterSeasons(page);
		await headBack(page).click();
		await expectBackOnMore(page);
		await expectBrowserBackLeavesMore(page);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});

	test('head_back_on_the_code_step_from_more_then_browser_back_goes_to_the_screen_before_more', async ({ page }) => {
		const api = await install(page);
		await previewFromMoreAfterSeasons(page);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await headBack(page).click();
		await expectBackOnMore(page);
		await expectBrowserBackLeavesMore(page);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	});

	test('give_up_then_browser_back_twice_does_not_show_more_again', async ({ page }) => {
		// 기록에 더보기가 둘이면 첫 뒤로 가기가 더보기를 다시 보인다
		await install(page);
		await previewFromMoreAfterSeasons(page);
		await giveUp(page).click();
		await expectBackOnMore(page);
		const seen: string[] = [];
		page.on('framenavigated', (f) => {
			if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname);
		});
		await page.goBack();
		await expect.poll(() => pathname(page)).not.toBe(MORE_PATH);
		await page.waitForTimeout(300);
		expect(pathname(page)).toBe(BEFORE_MORE);
		expect(seen).not.toContain(MORE_PATH);
	});
});
