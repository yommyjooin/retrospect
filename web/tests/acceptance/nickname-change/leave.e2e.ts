// 떠나기와 방문 기록(QA 1차 #283): 보내는 중 떠나기, 불러오는 중 떠나기, 200 뒤 기록.
// 명세: flows 12-more.md 화면 순서 4("브라우저 뒤로·탭 닫기는 막지 않는다. 그때는 되돌리기 토스트가 없다.
// 결과는 다음에 더보기를 열 때 GET /me/profile로 보인다"), 화면 순서 5-1("시트와 닉네임 바꾸기 화면이 함께 닫히고 더보기로 돌아간다"),
// 분기표 마지막 줄(GET /me/profile 실패 → 더보기에 머문다), "되돌리기 토스트" 경계(더보기를 떠나면 토스트와 되돌리기가 사라진다).
import { expect, test, type Page } from '@playwright/test';
import { installApi } from './fake-api';
import {
	changeTitle,
	closeScreen,
	COPY,
	CHANGE_PATH,
	field,
	MORE_PATH,
	nicknameRow,
	openChange,
	openMore,
	pathname,
	sendChange,
	sheet,
	textOnPage,
	toSheet,
	undoButton
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 풀 때까지 붙잡아 두는 문 */
function gate(): { wait: Promise<void>; open: () => void } {
	let open: () => void = () => undefined;
	const wait = new Promise<void>((r) => {
		open = r;
	});
	return { wait, open };
}

/** 바꾸기 화면을 벗어날 때까지 브라우저 뒤로(시트가 기록 한 칸이면 두 번) */
async function backOutOfChangeScreen(page: Page): Promise<void> {
	for (let i = 0; i < 3 && pathname(page) === CHANGE_PATH; i++) {
		await page.goBack();
		await page.waitForTimeout(300);
	}
	expect(pathname(page), '뒤로로 바꾸기 화면을 떠났다').not.toBe(CHANGE_PATH);
}

test.describe('leaving while sending', () => {
	const ways = [
		['back', backOutOfChangeScreen],
		[
			'one_back',
			async (p: Page) => {
				// 뒤로 한 번만(시트 기록이 있으면 시트 자리에서 멈출 수 있다). 그래도 되돌리기 토스트는 없다
				await p.goBack();
				await p.waitForTimeout(300);
			}
		]
	] as const;
	for (const [id, leave] of ways) {
		test(`leaving_by_${id}_while_the_change_is_sending_shows_no_undo_toast_and_more_shows_the_new_name_next_time`, async ({
			page
		}) => {
			const api = await openChange(page);
			const g = gate();
			api.on('PUT /me/nickname', async () => {
				await g.wait;
				return undefined;
			});
			await toSheet(page, '보리');
			await sheet(page).getByRole('button', { name: COPY.sheetConfirm, exact: true }).click();
			await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(1);
			await leave(page);
			const left = pathname(page);
			g.open();
			await expect.poll(() => api.nickname).toBe('보리');
			await page.waitForTimeout(1000);
			// 떠난 곳에 그대로, 되돌리기 토스트 없음. 뒤로 한 번이 바꾸기 주소에 머문 때(시트 기록만 닫힘)
			// 200 뒤 더보기로 가는지는 흐름이 정하지 않아(README "모호한 점") 주소를 보지 않는다
			if (left !== CHANGE_PATH) expect(pathname(page)).toBe(left);
			await expect(undoButton(page)).toHaveCount(0);
			await expect(textOnPage(page, COPY.toastChanged)).toHaveCount(0);
			// 다음에 더보기를 열면 GET /me/profile로 새 닉네임
			await page.goto(MORE_PATH);
			await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
			await expect(undoButton(page)).toHaveCount(0);
		});
	}
});

test.describe('leaving while loading', () => {
	for (const [id, leave] of [
		['close', async (p: Page) => closeScreen(p).click()],
		['back', async (p: Page) => void (await p.goBack())]
	] as const) {
		test(`leaving_by_${id}_while_the_profile_loads_then_a_failure_does_not_move_the_person_again`, async ({
			page
		}) => {
			const api = await openMore(page);
			const g = gate();
			api.on('GET /me/profile', async () => {
				await g.wait;
				return { status: 503, body: { error: 'unavailable' } };
			});
			await nicknameRow(page).click();
			await expect.poll(() => pathname(page)).toBe(CHANGE_PATH);
			await expect(changeTitle(page)).toBeVisible();
			await leave(page);
			await expect.poll(() => pathname(page)).not.toBe(CHANGE_PATH);
			const left = pathname(page);
			const historyLength = await page.evaluate(() => history.length);
			g.open();
			await page.waitForTimeout(1500);
			// 한 칸 더 뒤로 가지 않는다(주소가 그대로)
			expect(pathname(page)).toBe(left);
			expect(page.url()).not.toBe('about:blank');
			expect(await page.evaluate(() => history.length)).toBeGreaterThanOrEqual(historyLength);
		});
	}
});

test.describe('history after a change', () => {
	test('after_a_change_back_never_shows_the_more_screen_at_the_change_address', async ({ page }) => {
		await openChange(page);
		await sendChange(page, '보리');
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await page.goBack();
		await page.waitForTimeout(800);
		const at = pathname(page);
		if (at === CHANGE_PATH) {
			// 주소가 바꾸기 화면이면 화면도 바꾸기 화면이어야 한다
			await expect(changeTitle(page)).toBeVisible();
			await expect(field(page)).toBeVisible();
		} else if (at === MORE_PATH) {
			await expect(changeTitle(page)).toHaveCount(0);
			await expect(sheet(page)).toHaveCount(0);
		}
		// 더보기 화면(닉네임 줄)과 바꾸기 주소가 함께 있는 때가 없다
		const mismatch = at === CHANGE_PATH && (await changeTitle(page).count()) === 0;
		expect(mismatch, `주소 ${at}`).toBe(false);
	});

	test('after_a_change_one_back_goes_to_the_screen_before_more', async ({ page }) => {
		// 기록: / → /more → /more/nickname(→ 시트). 200이면 바꾸기 화면과 시트가 기록에서 닫힌다
		await installApi(page);
		await page.goto('/');
		await page.goto(MORE_PATH);
		await nicknameRow(page).click();
		await expect(changeTitle(page)).toBeVisible();
		await expect(field(page)).toBeEnabled();
		await sendChange(page, '보리');
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(undoButton(page)).toBeVisible();
		await page.goBack();
		await expect.poll(() => pathname(page)).toBe('/');
	});
});
