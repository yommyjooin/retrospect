// 더보기 로그아웃 시트는 브라우저 기록 하나다(이슈 #409, 부딪침 C-400a).
// 명세: docs/design/flows/12-more.md "로그아웃 분기표"("그대로 두기"·닫기 = 시트만 닫음, "시트를 연 채 브라우저 뒤로" = 시트를 닫고 더보기에 머묾,
// "보내는 중 브라우저 뒤로" = 시트는 닫히고 결과를 기다린다: 끝(204·401)이면 웹 첫 주소 + 토스트, 실패면 더보기 + 토스트(같은 문장),
// "응답이 오지 않음" = 20초 뒤 5xx와 같다), docs/architecture/web-client-parts.md 시트 "뒤로 가기"(열 때 pushState 기록 하나, 뒤로 한 번이면 닫힘,
// Esc·가림막·닫기도 history.back()으로 닫는다). features.json "web-history-entries" 3·4단계.
// 문장: 끝 토스트 "로그아웃했어요"(solo-season-logout-copy.md 4절), 실패 공용 문장 27·28(../more-logout/logout.e2e.ts와 같다).
// "실패면 더보기 + 토스트(같은 문장)"는 시트 안에 보이던 실패 문장(5xx·시간 초과 28, 끊김 27)을 토스트로 보인다고 읽는다(README "모호한 점" 1).
import { expect, test, type Page } from '@playwright/test';
import { pauseClock } from '../nickname-change/helpers';
import type { FakeApi, Reply } from '../nickname-change/fake-api';
import {
	COPY,
	DRAFT_KEY,
	draftKeys,
	installMoreApi,
	logoutSheet,
	MORE_PATH,
	nicknameRow,
	openLogoutSheet,
	phoneLoginButton,
	seedDraft,
	sheetConfirm,
	sheetKeep
} from '../more-logout/helpers';
import { expectPath, pathOf, statusExactly, watchStatusText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 서버 오류 공용 문장(28) */
const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
/** 끊김 공용 문장(27) */
const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';
/** 더보기 앞 화면 */
const BEFORE_MORE = '/seasons';

const logoutCalls = (api: FakeApi) => api.callsTo('POST /auth/logout').length;

/** 시즌 탭 → 더보기 순서로 들어와 기록에 더보기 앞 화면을 하나 둔다 */
async function openMoreAfterSeasons(page: Page): Promise<FakeApi> {
	const api = await installMoreApi(page);
	await page.goto(BEFORE_MORE);
	await page.goto(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	return api;
}

/** 시트만 닫히고 더보기에 머문다: 시트 없음, 주소 /more, 닉네임 줄, 로그아웃 요청 없음, 로그인 그대로 */
async function expectOnlySheetClosed(page: Page, api: FakeApi): Promise<void> {
	await expect(logoutSheet(page)).toBeHidden();
	await expectPath(page, MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	expect(logoutCalls(api)).toBe(0);
	expect(api.loggedIn).toBe(true);
}

/** 뒤로 한 번이면 더보기 앞 화면이다(기록에 남은 시트 칸이 없다) */
async function expectOneBackLeavesMore(page: Page): Promise<void> {
	await page.goBack();
	await expectPath(page, BEFORE_MORE);
	await expect(logoutSheet(page)).toHaveCount(0);
}

/** 답을 미뤄 두는 문: open()을 부를 때까지 로그아웃 응답이 가지 않는다 */
function holdLogout(api: FakeApi, answer: (a: FakeApi) => Reply | undefined): () => void {
	let open: () => void = () => undefined;
	const gate = new Promise<void>((r) => {
		open = r;
	});
	api.on('POST /auth/logout', async (_c, a) => {
		await gate;
		return answer(a);
	});
	return () => open();
}

/** "로그아웃"을 누르고 요청이 나간 뒤 뒤로 가기: 시트가 닫히고 더보기에서 기다린다(끝 토스트·첫 주소 없음) */
async function confirmThenBack(page: Page, api: FakeApi): Promise<void> {
	await sheetConfirm(page).click();
	await expect.poll(() => logoutCalls(api)).toBe(1);
	await page.goBack();
	await expect(logoutSheet(page), '보내는 중 뒤로: 시트는 닫힌다').toBeHidden();
	expect(pathOf(page)).toBe(MORE_PATH);
	await expect(statusExactly(page, COPY.toastDone)).toHaveCount(0);
}

test.describe('logout sheet is one history entry (12 "시트를 연 채 브라우저 뒤로")', () => {
	test('back_with_the_logout_sheet_open_closes_only_the_sheet_and_stays_on_more', async ({ page }) => {
		const api = await openMoreAfterSeasons(page);
		await openLogoutSheet(page);
		await page.goBack();
		await expectOnlySheetClosed(page, api);
		// 잠시 뒤에도 더보기 그대로(늦게 떠나지 않는다)
		await page.waitForTimeout(800);
		await expectOnlySheetClosed(page, api);
	});

	test('second_back_after_closing_the_logout_sheet_with_back_goes_to_the_screen_before_more', async ({ page }) => {
		const api = await openMoreAfterSeasons(page);
		await openLogoutSheet(page);
		await page.goBack();
		await expectOnlySheetClosed(page, api);
		await expectOneBackLeavesMore(page);
	});

	test('keep_closes_the_logout_sheet_and_one_back_then_goes_to_the_screen_before_more', async ({ page }) => {
		// 시트 규칙: 닫기도 history.back()으로 닫는다. 그래서 닫은 뒤 뒤로 가기가 헛돌지 않는다
		const api = await openMoreAfterSeasons(page);
		await openLogoutSheet(page);
		await sheetKeep(page).click();
		await expectOnlySheetClosed(page, api);
		await expectOneBackLeavesMore(page);
	});

	test('escape_closes_the_logout_sheet_and_one_back_then_goes_to_the_screen_before_more', async ({ page }) => {
		const api = await openMoreAfterSeasons(page);
		await openLogoutSheet(page);
		await page.keyboard.press('Escape');
		await expectOnlySheetClosed(page, api);
		await expectOneBackLeavesMore(page);
	});

	test('opening_and_keeping_the_logout_sheet_three_times_still_leaves_one_back_to_the_screen_before_more', async ({
		page
	}) => {
		const api = await openMoreAfterSeasons(page);
		for (let i = 0; i < 3; i += 1) {
			await openLogoutSheet(page);
			await sheetKeep(page).click();
			await expectOnlySheetClosed(page, api);
		}
		await expectOneBackLeavesMore(page);
	});

	test('reopening_the_logout_sheet_after_closing_it_with_back_closes_again_with_back', async ({ page }) => {
		const api = await openMoreAfterSeasons(page);
		await openLogoutSheet(page);
		await page.goBack();
		await expectOnlySheetClosed(page, api);
		await openLogoutSheet(page);
		await page.goBack();
		await expectOnlySheetClosed(page, api);
		await expectOneBackLeavesMore(page);
	});
});

test.describe('back while logout is sending (12 "보내는 중 브라우저 뒤로")', () => {
	for (const [id, answer] of [
		['ok_204', () => undefined],
		[
			'ended_401',
			(a: FakeApi): Reply => {
				a.loggedIn = false;
				return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
			}
		]
	] as const) {
		test(`back_while_logout_is_sending_closes_the_sheet_and_on_${id}_ends_on_the_first_address_with_one_toast`, async ({
			page
		}) => {
			const doneSeen = await watchStatusText(page, '__heLogoutDone', COPY.toastDone);
			const api = await openMoreAfterSeasons(page);
			await seedDraft(page, api);
			const release = holdLogout(api, answer);
			await openLogoutSheet(page);
			await confirmThenBack(page, api);
			// 결과를 기다리는 동안: 더보기, 시트 없음, 토스트 없음
			await page.waitForTimeout(800);
			expect(pathOf(page)).toBe(MORE_PATH);
			await expect(logoutSheet(page)).toHaveCount(0);
			expect(doneSeen()).toBe(0);
			release();
			await expectPath(page, '/');
			await expect(statusExactly(page, COPY.toastDone), '끝 토스트').toBeVisible({ timeout: 10_000 });
			await expect(phoneLoginButton(page)).toBeVisible();
			// 토스트(기본 2초)가 사라진 뒤까지 기다린다: 늦게 한 번 더 뜨는 토스트도 센다
			await page.waitForTimeout(3_500);
			expect(doneSeen(), '"로그아웃했어요"가 나온 횟수').toBe(1);
			expect(api.loggedIn).toBe(false);
			await expect.poll(() => draftKeys(page)).toEqual([]);
			await expect(page.getByText(SERVER_LINE, { exact: true })).toHaveCount(0);
			expect(logoutCalls(api)).toBe(1);
		});
	}

	for (const [id, reply, line, other] of [
		['server_503', { status: 503, body: { error: 'unavailable' } }, SERVER_LINE, NO_RESPONSE_LINE],
		['server_500', { status: 500, body: { error: 'internal' } }, SERVER_LINE, NO_RESPONSE_LINE],
		['no_response', { status: 0, abort: true }, NO_RESPONSE_LINE, SERVER_LINE]
	] as const) {
		test(`back_while_logout_is_sending_closes_the_sheet_and_on_${id}_stays_on_more_with_the_failure_toast`, async ({
			page
		}) => {
			const doneSeen = await watchStatusText(page, '__heLogoutDone', COPY.toastDone);
			const api = await openMoreAfterSeasons(page);
			await seedDraft(page, api);
			const release = holdLogout(api, () => ({ ...reply }));
			await openLogoutSheet(page);
			await confirmThenBack(page, api);
			release();
			await expect(statusExactly(page, line), '실패 토스트(시트 안 문장과 같은 문장)').toBeVisible({ timeout: 10_000 });
			await expect(page.getByText(other, { exact: true })).toHaveCount(0);
			expect(pathOf(page)).toBe(MORE_PATH);
			await expect(nicknameRow(page)).toBeVisible();
			// 시트를 다시 열지 않는다
			await expect(logoutSheet(page)).toHaveCount(0);
			expect(doneSeen()).toBe(0);
			// 실패: 이 기기의 로그인과 쓰던 글은 그대로, 저절로 다시 보내지 않는다
			await page.waitForTimeout(1_000);
			expect(api.loggedIn).toBe(true);
			expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
			expect(logoutCalls(api)).toBe(1);
			// 기록에 시트 칸이 남지 않았다: 뒤로 한 번이면 더보기 앞 화면
			await expectOneBackLeavesMore(page);
		});
	}

	test('back_while_logout_is_sending_with_no_answer_is_still_waiting_on_more_just_before_20_seconds', async ({
		page
	}) => {
		test.setTimeout(60_000);
		const api = await openMoreAfterSeasons(page);
		api.on('POST /auth/logout', () => new Promise(() => undefined));
		await openLogoutSheet(page);
		await confirmThenBack(page, api);
		await pauseClock(page);
		await page.clock.runFor(19_000);
		expect(pathOf(page)).toBe(MORE_PATH);
		await expect(logoutSheet(page)).toHaveCount(0);
		await expect(statusExactly(page, SERVER_LINE)).toHaveCount(0);
		await expect(statusExactly(page, NO_RESPONSE_LINE)).toHaveCount(0);
		await expect(statusExactly(page, COPY.toastDone)).toHaveCount(0);
		expect(api.loggedIn).toBe(true);
	});

	test('back_while_logout_is_sending_with_no_answer_in_20_seconds_stays_on_more_with_the_server_line_toast', async ({
		page
	}) => {
		// 12 "응답이 오지 않음": 20초 뒤 5xx와 같다. 그래서 보내는 중 뒤로 간 뒤에도 실패 갈래(더보기 + 토스트, 5xx 문장)
		test.setTimeout(60_000);
		const doneSeen = await watchStatusText(page, '__heLogoutDone', COPY.toastDone);
		const api = await openMoreAfterSeasons(page);
		await seedDraft(page, api);
		api.on('POST /auth/logout', () => new Promise(() => undefined));
		await openLogoutSheet(page);
		await confirmThenBack(page, api);
		await pauseClock(page);
		await page.clock.runFor(21_000);
		await page.clock.resume();
		await expect(statusExactly(page, SERVER_LINE), '시간 초과 = 5xx 토스트').toBeVisible({ timeout: 10_000 });
		await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toHaveCount(0);
		expect(pathOf(page)).toBe(MORE_PATH);
		await expect(logoutSheet(page)).toHaveCount(0);
		expect(doneSeen()).toBe(0);
		await page.waitForTimeout(1_000);
		expect(api.loggedIn).toBe(true);
		expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
		expect(logoutCalls(api), '저절로 다시 보내지 않는다').toBe(1);
	});
});
