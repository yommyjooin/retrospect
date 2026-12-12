// 되돌리기 토스트: 바꾼 직후 더보기에 5초, "되돌리기"는 시트 없이 바로 PUT(보내기 전 닉네임), 되돌려도 30일 잠김은 남는다,
// 되돌린 결과 토스트에는 버튼이 없다, 포커스·포인터가 있는 동안 멈춤, 더보기를 떠나면 사라짐, 실패 분기.
// 명세: flows 12-more.md "되돌리기 토스트"(12-11 대표 B, 12-12 PM 5초), 그 분기표와 경계, Q12-283e(12-12 대표 A: 되돌려도 잠김은 남는다),
// 화면 순서 4(보내기 전 닉네임을 기억), 계약 answers PUT /me/nickname 검사 3·4, 문구 nickname-change-copy.md 6절.
import { expect, test, type Page } from '@playwright/test';
import { ME } from './fake-api';
import {
	changeAndSeeToast,
	closeScreen,
	COPY,
	expectNoMoreCalls,
	field,
	MORE_PATH,
	nicknameRow,
	openChange,
	pathname,
	retryButton,
	statusWith,
	textOnPage,
	undoButton,
	UNLOCK_WORDS,
	visibleText,
	watchDialogs
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 브라우저 시계를 지금에서 멈춘다(그 뒤로는 runFor로만 흐른다) */
async function pauseClock(page: Page): Promise<void> {
	const t = await page.evaluate(() => Date.now());
	await page.clock.pauseAt(t + 1);
}

test.describe('undo toast', () => {
	test('change_shows_the_toast_as_a_status_line_with_an_undo_button', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
		await expect(textOnPage(page, COPY.toastChanged)).toBeVisible();
	});

	test('undo_sends_the_nickname_before_the_change_at_once_without_any_dialog', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		const dialogsSeen = await watchDialogs(page);
		await undoButton(page).click();
		await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(2);
		expect(api.sentNicknames()).toEqual(['보리', ME]);
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria(ME));
		expect(await dialogsSeen(), '되돌리기는 시트를 띄우지 않는다').toBe(0);
	});

	test('undone_toast_has_no_undo_button_and_does_not_say_the_lock_is_gone', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		await undoButton(page).click();
		await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
		await expect(undoButton(page)).toHaveCount(0);
		await expect(textOnPage(page, COPY.toastChanged)).toHaveCount(0);
		expect(await visibleText(page)).not.toMatch(UNLOCK_WORDS);
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 2, 500);
	});

	test('undo_after_a_counted_change_keeps_the_change_lock', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		const undoSeq = api.calls.length;
		await undoButton(page).click();
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria(ME));
		// 되돌린 뒤 GET /me/profile을 다시 받는다
		await expect
			.poll(() => api.callsTo('GET /me/profile').filter((c) => c.seq >= undoSeq).length)
			.toBeGreaterThan(0);
		// 바꾸기 화면을 다시 열면 잠김 한 줄이다(Q12-283e: 되돌려도 잠김은 남는다)
		await nicknameRow(page).click();
		await expect(field(page)).toHaveValue(ME);
		await expect(page.getByText(/^1월 11일 오전 1[01]시부터 다른 닉네임으로 바꿀 수 있어요\.$/)).toBeVisible();
		await expect(textOnPage(page, COPY.lineOpen)).toHaveCount(0);
	});

	test('undo_after_a_spacing_only_change_sends_the_name_as_it_was_before', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '털 실');
		await undoButton(page).click();
		await expect.poll(() => api.sentNicknames()).toEqual(['털 실', ME]);
		await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
	});

	test('undo_toast_disappears_with_its_button_when_leaving_more', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		await nicknameRow(page).click();
		await expect(field(page)).toBeVisible();
		await expect(undoButton(page)).toHaveCount(0);
		await closeScreen(page).click();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(undoButton(page)).toHaveCount(0);
		await expect(textOnPage(page, COPY.toastChanged)).toHaveCount(0);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(1);
	});
});

test.describe('undo toast timing', () => {
	test('undo_toast_stays_for_5_seconds_then_goes', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await pauseClock(page);
		await page.clock.runFor(4000);
		await expect(undoButton(page)).toBeVisible();
		await page.clock.runFor(1500);
		await page.clock.resume();
		await expect(undoButton(page)).toHaveCount(0);
		await expect(textOnPage(page, COPY.toastChanged)).toHaveCount(0);
	});

	test('undo_toast_waits_while_the_undo_button_has_focus', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await pauseClock(page);
		await undoButton(page).focus();
		await page.clock.runFor(8000);
		await expect(undoButton(page)).toBeVisible();
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await page.clock.runFor(6000);
		await page.clock.resume();
		await expect(undoButton(page)).toHaveCount(0);
	});

	test('undo_toast_waits_while_the_pointer_is_over_the_undo_button', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		await pauseClock(page);
		await undoButton(page).hover();
		await page.clock.runFor(8000);
		await expect(undoButton(page)).toBeVisible();
		const w = page.viewportSize()?.width ?? 390;
		await page.mouse.move(Math.round(w / 2), 40);
		await page.clock.runFor(6000);
		await page.clock.resume();
		await expect(undoButton(page)).toHaveCount(0);
	});
});

test.describe('undo failures', () => {
	test('undo_to_a_name_that_became_blocked_shows_a_toast_and_keeps_the_new_name', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		api.on('PUT /me/nickname', () => ({ status: 400, body: { error: 'invalid_nickname' } }));
		await undoButton(page).click();
		await expect(statusWith(page, COPY.toastUndoBlocked)).toBeVisible();
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
		await expect(retryButton(page)).toHaveCount(0);
		await expect(undoButton(page)).toHaveCount(0);
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 2, 800);
	});

	const failures = [
		['unavailable_503', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }],
		['unexpected_409', { status: 409, body: { error: 'nickname_taken' } }]
	] as const;
	for (const [id, reply] of failures) {
		test(`undo_failure_${id}_shows_a_toast_with_retry_and_syncs_the_row_without_retrying_by_itself`, async ({
			page
		}) => {
			const api = await openChange(page);
			await changeAndSeeToast(page, '보리');
			api.on('PUT /me/nickname', () => ({ ...reply }));
			const failSeq = api.calls.length;
			await undoButton(page).click();
			await expect(statusWith(page, COPY.toastUndoFailed)).toBeVisible();
			await expect(retryButton(page)).toBeVisible();
			// 닉네임 줄은 GET /me/profile로 맞춘다
			await expect
				.poll(() => api.callsTo('GET /me/profile').filter((c) => c.seq >= failSeq).length)
				.toBeGreaterThan(0);
			await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
			// 자동 재시도 없음
			await expectNoMoreCalls(page, api, 'PUT /me/nickname', 2, 2000);
		});

		test(`undo_failure_${id}_retry_resends_the_same_request_without_a_dialog`, async ({ page }) => {
			const api = await openChange(page);
			await changeAndSeeToast(page, '보리');
			api.on('PUT /me/nickname', () => ({ ...reply }));
			await undoButton(page).click();
			await expect(retryButton(page)).toBeVisible();
			api.off('PUT /me/nickname');
			const dialogsSeen = await watchDialogs(page);
			await retryButton(page).click();
			await expect.poll(() => api.callsTo('PUT /me/nickname').length).toBe(3);
			expect(api.sentNicknames()).toEqual(['보리', ME, ME]);
			await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria(ME));
			await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
			expect(await dialogsSeen()).toBe(0);
		});
	}

	test('undo_401_goes_to_the_first_address', async ({ page }) => {
		const api = await openChange(page);
		await changeAndSeeToast(page, '보리');
		api.on('PUT /me/nickname', (_c, a) => {
			a.loggedIn = false;
			return undefined;
		});
		await undoButton(page).click();
		await expect.poll(() => pathname(page)).toBe('/');
	});
});
