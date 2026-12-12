// QA 1차(#283)에 따라 더한 것: 바꾸기 실패 토스트의 다시 시도는 시트를 다시 거친다, PUT 시간 초과 20초,
// 되돌린 결과·다시 시도 토스트는 기본 길이(5초 되돌리기 토스트보다 짧다), 되돌린 뒤 포커스.
// 명세: flows 12-more.md 분기표 "`503`·시간 초과·네트워크 끊김"·"보낸 뒤 끊겨 결과를 모름 → 다시 누름"(처음처럼 시트를 거친다),
// 12-11 대표(바꾸기 전 확인 시트 "응 넣어"), PM 판단 ③(다시 시도도 시트), PM 판단 12-12(시간 초과 20초),
// PM ⑤(되돌린 결과·다시 시도 토스트는 기본 길이), "되돌리기 토스트" 경계(키보드·스크린 리더), 문구 nickname-change-copy.md 6절.
import { expect, test, type Page } from '@playwright/test';
import { ME } from './fake-api';
import {
	changeAndSeeToast,
	COPY,
	expectNoMoreCalls,
	field,
	openChange,
	pathname,
	retryButton,
	sendChange,
	sheet,
	sheetConfirm,
	statusWith,
	textOnPage,
	undoButton
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function pauseClock(page: Page): Promise<void> {
	const t = await page.evaluate(() => Date.now());
	await page.clock.pauseAt(t + 1);
}

/** 포인터와 포커스를 토스트에서 치운다(멈춤 규칙이 길이 재기에 끼지 않게) */
async function moveAway(page: Page): Promise<void> {
	const w = page.viewportSize()?.width ?? 390;
	await page.mouse.move(Math.round(w / 2), 40);
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test.describe('retry after a failed change', () => {
	for (const [id, reply] of [
		['unavailable_503', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`change_failure_${id}_retry_opens_the_sheet_again_and_sends_only_after_confirm`, async ({ page }) => {
			const api = await openChange(page);
			api.on('PUT /me/nickname', () => ({ ...reply }));
			await sendChange(page, '보리');
			await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
			api.off('PUT /me/nickname');
			await retryButton(page).click();
			await expect(sheet(page)).toBeVisible();
			await expect(sheet(page)).toContainText(COPY.sheetTitle);
			await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 800);
			await sheetConfirm(page).click();
			await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(2);
			expect(api.sentNicknames()).toEqual(['보리', '보리']);
		});
	}
});

test.describe('change timeout', () => {
	test('change_with_no_answer_in_20_seconds_is_treated_like_a_cut', async ({ page }) => {
		test.setTimeout(90_000);
		const api = await openChange(page);
		// 답하지 않는다
		api.on('PUT /me/nickname', () => new Promise(() => undefined));
		await sendChange(page, '보리');
		await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(1);
		await pauseClock(page);
		await page.clock.runFor(18_000);
		// 20초 전에는 아직 보내는 중(시트가 떠 있고 실패 토스트 없음)
		await expect(sheet(page)).toBeVisible();
		await expect(statusWith(page, COPY.toastChangeFailed)).toHaveCount(0);
		await page.clock.runFor(3_000);
		await page.clock.resume();
		await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible({ timeout: 30_000 });
		await expect(retryButton(page)).toBeVisible();
		await expect(sheet(page)).toHaveCount(0);
		expect(pathname(page)).toBe('/more/nickname');
		await expect(field(page)).toHaveValue('보리');
		// 자동 재시도 없음
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 1500);
		expect(api.nickname).toBe(ME);
	});
});

test.describe('default toast length', () => {
	test('undone_toast_goes_sooner_than_the_5_second_undo_toast', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await undoButton(page).click();
		await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
		await moveAway(page);
		await pauseClock(page);
		await page.clock.runFor(4_800);
		await page.clock.resume();
		await expect(textOnPage(page, COPY.toastUndone)).toHaveCount(0, { timeout: 1_000 });
	});

	test('undo_failure_retry_toast_goes_sooner_than_the_5_second_undo_toast', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		api.on('PUT /me/nickname', () => ({ status: 503, body: { error: 'unavailable' } }));
		await undoButton(page).click();
		await expect(statusWith(page, COPY.toastUndoFailed)).toBeVisible();
		await moveAway(page);
		await pauseClock(page);
		await page.clock.runFor(4_800);
		await page.clock.resume();
		await expect(textOnPage(page, COPY.toastUndoFailed)).toHaveCount(0, { timeout: 1_000 });
	});

	test('change_failure_retry_toast_goes_sooner_than_the_5_second_undo_toast', async ({ page }) => {
		const api = await openChange(page);
		api.on('PUT /me/nickname', () => ({ status: 503, body: { error: 'unavailable' } }));
		await sendChange(page, '보리');
		await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
		await moveAway(page);
		await pauseClock(page);
		await page.clock.runFor(4_800);
		await page.clock.resume();
		await expect(textOnPage(page, COPY.toastChangeFailed)).toHaveCount(0, { timeout: 1_000 });
	});
});

test.describe('focus after undo', () => {
	test('focus_does_not_fall_to_the_body_after_pressing_undo', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await undoButton(page).focus();
		await page.keyboard.press('Enter');
		await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
		await expect(undoButton(page)).toHaveCount(0);
		const where = await page.evaluate(() => {
			const el = document.activeElement;
			if (!el || el === document.body || el === document.documentElement) return 'body';
			const r = el.getBoundingClientRect();
			return el.isConnected && r.width > 0 && r.height > 0 ? 'ok' : 'gone';
		});
		expect(where, '포커스가 화면 안 요소에 있다').toBe('ok');
	});
});
