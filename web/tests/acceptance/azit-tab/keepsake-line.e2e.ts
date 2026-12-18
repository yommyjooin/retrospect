// 기념품이 빠지는 지우기 확인 줄(#513): 다이어리 시즌 안의 지우기 확인 창과 나만 보기 확인 창. GET /me/azit의 받은 기념품 중
// sole_answer_id가 그 답 id면 한 줄 "이 답을 지우면 방의 {기념품 이름}도 사라져요"(나만 보기 창은 "이 답을 나만 보기로 바꾸면 …").
// 아니면(null, 다른 id, upcoming) 줄 없음. GET /me/azit 실패면 줄 없이 창은 그대로 열린다(지우기를 막지 않음, PM 결정 12-17).
// 대비책(AZIT_TAB_ON 꺼짐)이면 줄이 없고 GET /me/azit도 부르지 않는다.
// 명세: docs/design/flows/11-azit-diary.md "기념품이 빠지는 지우기"(이름 표, 조건 표, 마지막 보이는 답 규칙과의 관계), contracts/azits.md MyKeepsake
// (sole_answer_id의 뜻, upcoming은 늘 null), contracts/answers.md DELETE·PATCH /answers/{id}, docs/content/azit-tab-copy.md 10절.
// 가짜 API는 다이어리의 것(../diary/fake-api.ts, 지금 = 서울 2026-12-11)에 GET /me/azit을 덮는다. 마당 내 답 지우기는 코드에 없어 범위 밖(PM).
import { expect, test, type Page } from '@playwright/test';
import { installApi as installDiaryApi, type FakeApi as DiaryApi, type Reply, type SeedSeason } from '../diary/fake-api';
import {
	DELETE_CONFIRM,
	DELETE_LINE,
	PRIVATE_CONFIRM,
	ROW_DELETE,
	ROW_PRIVATE,
	TOAST_DELETED,
	DIARY_PATH,
	chooseAction,
	deleteSheet,
	diaryAnswer,
	diaryHeading,
	enterSeason,
	privateSheet,
	toast
} from '../diary/helpers';
import { received, upcoming, type MyKeepsake } from './fake-api';
import { AZIT_TAB_ON, COPY, keepsakeName } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ON = () => test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 기념품 줄이 없다');

const T_SOLO = '혼자 쓴 가을 노트';
const T_LINK = '가을 독서 모임';
const T_SOON = '2026 연말 회고';
const Q_SOLO_A = '이번 가을에 가장 오래 걸은 길은?';
const Q_SOLO_B = '요즘 자주 듣는 노래는?';
const Q_ARCH = '올가을 가장 오래 붙잡고 있던 책은?';
const Q_LINK_VISIBLE = '책 모임에서 새로 알게 된 것은?';
const Q_SOON = '올해 나를 신나게 한 작은 물건이나 장소는?';

/** 혼자 시즌(공개됨, 2026): 답을 모두 지울 수 있다(빠지는 지우기가 생긴다, flows 11 표 "혼자 시즌") */
const soloSeason = (): SeedSeason => ({
	title: T_SOLO,
	revealAt: '2026-11-30T19:00:00+09:00',
	solo: true,
	answers: [
		{ question: Q_SOLO_A, body: '강변 산책로', createdAt: '2026-11-20T03:00:00Z' },
		{ question: Q_SOLO_B, body: '겨울 플레이리스트', createdAt: '2026-11-21T03:00:00Z' }
	]
});
/** 링크 시즌(공개됨, 2026): 보관한 질문의 남긴 답(나만 보기가 된다, flows 11 표 "링크 시즌 × 보관·지운 질문의 남긴 답") + 보이는 답 하나 */
const linkSeason = (): SeedSeason => ({
	title: T_LINK,
	revealAt: '2026-11-30T19:00:00+09:00',
	answers: [
		{ question: Q_ARCH, body: '두꺼운 소설 한 권', createdAt: '2026-11-20T03:00:00Z', questionState: 'archived' },
		{ question: Q_LINK_VISIBLE, body: '같은 문장을 다르게 읽는 사람들', createdAt: '2026-11-21T03:00:00Z' }
	]
});
/** 혼자 시즌(공개 전, 2026-12-25): 곧 올 기념품만 있다 */
const soonSeason = (): SeedSeason => ({
	title: T_SOON,
	revealAt: '2026-12-25T19:00:00+09:00',
	solo: true,
	answers: [
		{ question: Q_SOON, body: '뜨개 가게 2층 작업대', createdAt: '2026-12-08T16:30:00Z' },
		{ question: '요즘 하루 중 기다려지는 작은 낙은?', body: '퇴근길 붕어빵' }
	]
});

/** GET /me/azit을 계약 모양으로 덮는다. keepsakes는 다이어리 답 id를 알 수 있게 부를 때마다 만든다 */
function azitReturns(api: DiaryApi, keepsakes: (api: DiaryApi) => MyKeepsake[]): void {
	api.on('GET /me/azit', (_c, a) => ({
		status: 200,
		body: { nickname: '털실', icon: null, keepsakes: keepsakes(a), bubbles: [] }
	}));
}

const deleteLine = (p: Page, year = 2026) => deleteSheet(p).getByText(COPY.lostDelete(keepsakeName(year)), { exact: true });
const privateLine = (p: Page, year = 2026) =>
	privateSheet(p).getByText(COPY.lostPrivate(keepsakeName(year)), { exact: true });
/** 확인 창 안의 기념품 줄(어느 해든, 어느 말이든) */
const anyKeepsakeLine = (scope: ReturnType<typeof deleteSheet>) => scope.getByText(/방의 .*도 사라져요/);

/**
 * GET /me/azit을 먼저 덮고(화면이 다이어리를 열 때 부르든 확인 창을 열 때 부르든 같은 값) 다이어리 → 그 시즌 안 화면까지 간다.
 * azit이 함수면 계약 모양 200(keepsakes는 다이어리 답 id를 알 수 있게 부를 때마다 만든다), Reply면 그 응답(실패 흉내).
 */
async function open(
	page: Page,
	seasons: SeedSeason[],
	title: string,
	azit: ((api: DiaryApi) => MyKeepsake[]) | Reply
): Promise<DiaryApi> {
	const api = await installDiaryApi(page, { loggedIn: true, seasons });
	if (typeof azit === 'function') azitReturns(api, azit);
	else api.on('GET /me/azit', () => azit);
	await page.goto(DIARY_PATH);
	await expect(diaryHeading(page)).toBeVisible();
	await enterSeason(page, api, title);
	return api;
}

test.describe('delete window', () => {
	test('delete_window_adds_the_keepsake_line_when_this_answer_is_the_sole_answer', async ({ page }) => {
		ON();
		const api = await open(page, [soloSeason()], T_SOLO, (a) => [received(2026, a.answer(Q_SOLO_A).id)]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteSheet(page)).toBeVisible();
		await expect(deleteLine(page)).toBeVisible();
		await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(1);
		expect(api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
	});

	test('keepsake_line_comes_after_the_existing_line_and_the_buttons_stay', async ({ page }) => {
		ON();
		await open(page, [soloSeason()], T_SOLO, (a) => [received(2026, a.answer(Q_SOLO_A).id)]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		const existing = deleteSheet(page).getByText(DELETE_LINE, { exact: true });
		await expect(existing).toBeVisible();
		await expect(deleteLine(page)).toBeVisible();
		const a = await existing.boundingBox();
		const b = await deleteLine(page).boundingBox();
		expect((b?.y ?? 0) > (a?.y ?? 0), '기존 줄 다음').toBe(true);
		await expect(deleteSheet(page).getByRole('button', { name: DELETE_CONFIRM, exact: true })).toBeVisible();
		await expect(deleteSheet(page).getByRole('button', { name: '그대로 두기', exact: true })).toBeVisible();
	});

	test('delete_window_has_no_keepsake_line_when_sole_answer_id_is_null', async ({ page }) => {
		ON();
		const api = await open(page, [soloSeason()], T_SOLO, () => [received(2026, null)]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteSheet(page).getByText(DELETE_LINE, { exact: true })).toBeVisible();
		await expect.poll(() => api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(0);
	});

	test('delete_window_has_no_keepsake_line_when_sole_answer_id_is_another_answer_of_the_same_year', async ({ page }) => {
		ON();
		const api = await open(page, [soloSeason()], T_SOLO, (a) => [received(2026, a.answer(Q_SOLO_B).id)]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteSheet(page).getByText(DELETE_LINE, { exact: true })).toBeVisible();
		await expect.poll(() => api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(0);
	});

	test('delete_window_has_no_keepsake_line_for_an_answer_of_an_unrevealed_season', async ({ page }) => {
		// 곧 올 기념품(upcoming, sole_answer_id 늘 null): 아직 받지 않은 것을 "사라져요"라 하지 않는다
		ON();
		const api = await open(page, [soonSeason()], T_SOON, () => [upcoming('2026-12-25T19:00:00+09:00')]);
		await chooseAction(page, Q_SOON, ROW_DELETE);
		await expect(deleteSheet(page).getByText(DELETE_LINE, { exact: true })).toBeVisible();
		await expect.poll(() => api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(0);
	});

	test('keepsake_line_names_the_keepsake_whose_sole_answer_it_is', async ({ page }) => {
		// 2026은 다른 답이 근거, 2025는 이 답 하나가 근거 → 줄은 2025 기념품
		ON();
		await open(page, [soloSeason()], T_SOLO, (a) => [
			upcoming('2027-01-01T00:00:00+09:00'),
			received(2026, a.answer(Q_SOLO_B).id),
			received(2025, a.answer(Q_SOLO_A).id)
		]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteLine(page, 2025)).toBeVisible();
		await expect(deleteLine(page, 2026)).toHaveCount(0);
		await expect(deleteLine(page, 2027)).toHaveCount(0);
	});

	test('confirming_delete_with_the_line_sends_one_delete_and_removes_the_answer', async ({ page }) => {
		ON();
		const api = await open(page, [soloSeason()], T_SOLO, (a) => [received(2026, a.answer(Q_SOLO_A).id)]);
		const id = api.answer(Q_SOLO_A).id;
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteLine(page)).toBeVisible();
		await deleteSheet(page).getByRole('button', { name: DELETE_CONFIRM, exact: true }).click();
		await expect(toast(page, TOAST_DELETED)).toBeVisible();
		expect(api.callsTo('DELETE /answers/{answer_id}').map((c) => c.path)).toEqual([`/answers/${id}`]);
		await expect(diaryAnswer(page, Q_SOLO_A)).toHaveCount(0);
	});

	for (const c of [
		{ id: 'server_503', reply: { status: 503, body: { error: 'unavailable' } } },
		{ id: 'network_drop', reply: { status: 0, abort: true } }
	]) {
		test(`when_the_azit_request_fails_${c.id}_the_delete_window_opens_without_the_line_and_delete_works`, async ({
			page
		}) => {
			ON();
			const api = await open(page, [soloSeason()], T_SOLO, c.reply);
			const id = api.answer(Q_SOLO_A).id;
			await chooseAction(page, Q_SOLO_A, ROW_DELETE);
			await expect(deleteSheet(page)).toBeVisible();
			await expect(deleteSheet(page).getByText(DELETE_LINE, { exact: true })).toBeVisible();
			await page.waitForTimeout(500);
			await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(0);
			await deleteSheet(page).getByRole('button', { name: DELETE_CONFIRM, exact: true }).click();
			await expect(toast(page, TOAST_DELETED)).toBeVisible();
			expect(api.callsTo('DELETE /answers/{answer_id}').map((x) => x.path)).toEqual([`/answers/${id}`]);
		});
	}
});

test.describe('private window', () => {
	test('private_window_adds_the_private_keepsake_line_for_the_sole_answer', async ({ page }) => {
		ON();
		await open(page, [linkSeason()], T_LINK, (a) => [received(2026, a.answer(Q_ARCH).id)]);
		await chooseAction(page, Q_ARCH, ROW_PRIVATE);
		await expect(privateSheet(page)).toBeVisible();
		await expect(privateLine(page)).toBeVisible();
		// 나만 보기 창에서는 "지우면"이 틀린 말이다
		await expect(privateSheet(page).getByText(COPY.lostDelete(keepsakeName(2026)), { exact: true })).toHaveCount(0);
		await expect(privateSheet(page).getByRole('button', { name: PRIVATE_CONFIRM, exact: true })).toBeVisible();
	});

	test('private_window_has_no_keepsake_line_when_the_answer_is_not_the_sole_answer', async ({ page }) => {
		ON();
		const api = await open(page, [linkSeason()], T_LINK, (a) => [received(2026, a.answer(Q_LINK_VISIBLE).id)]);
		await chooseAction(page, Q_ARCH, ROW_PRIVATE);
		await expect(privateSheet(page)).toBeVisible();
		await expect.poll(() => api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(privateSheet(page))).toHaveCount(0);
	});

	test('when_the_azit_request_fails_the_private_window_opens_without_the_line', async ({ page }) => {
		ON();
		await open(page, [linkSeason()], T_LINK, { status: 503, body: { error: 'unavailable' } });
		await chooseAction(page, Q_ARCH, ROW_PRIVATE);
		await expect(privateSheet(page)).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(privateSheet(page))).toHaveCount(0);
		await expect(privateSheet(page).getByRole('button', { name: PRIVATE_CONFIRM, exact: true })).toBeVisible();
	});
});

test.describe('fallback', () => {
	test('fallback_shows_no_keepsake_line_and_does_not_ask_the_azit', async ({ page }) => {
		test.skip(AZIT_TAB_ON, 'AZIT_TAB_ON 켜짐: 대비책 판이 아니다');
		const api = await open(page, [soloSeason()], T_SOLO, (a) => [received(2026, a.answer(Q_SOLO_A).id)]);
		await chooseAction(page, Q_SOLO_A, ROW_DELETE);
		await expect(deleteSheet(page).getByText(DELETE_LINE, { exact: true })).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyKeepsakeLine(deleteSheet(page))).toHaveCount(0);
		await page.keyboard.press('Escape');
		expect(api.callsTo('GET /me/azit'), '대비책에서는 GET /me/azit을 부르지 않는다').toEqual([]);
	});
});
