// 접근성: 터치 48px, 칸 라벨·오류 잇기(aria-describedby, role=alert), 닫기 이름.
// 명세: design/current/flow-12-nickname-change.md "원칙 점검"(터치 48px, 글자 13px, 시트 role=dialog·aria-modal, 오류 alert·기다림 status,
// 칸 aria-describedby), 문구 nickname-change-copy.md 2절(닫기 이름), web-client-rules.md 1-3(터치 48).
import { expect, test } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import {
	alertWith,
	closeScreen,
	COPY,
	exactly,
	field,
	openChange,
	openMore,
	sendChange,
	submit,
	suggestionGroup,
	toSheet,
	undoButton,
	changeAndSeeToast
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('touch targets and text size', () => {
	test('more_screen_targets_are_at_least_48px', async ({ page }) => {
		await openMore(page);
		expect(await findSmallTouchTargets(page)).toEqual([]);
		expect(await findSmallText(page)).toEqual([]);
	});

	test('change_screen_targets_are_at_least_48px', async ({ page }) => {
		await openChange(page);
		await expect(closeScreen(page)).toBeVisible();
		await expect(submit(page)).toBeVisible();
		expect(await findSmallTouchTargets(page)).toEqual([]);
		expect(await findSmallText(page)).toEqual([]);
	});

	test('sheet_targets_are_at_least_48px', async ({ page }) => {
		await openChange(page);
		await toSheet(page, '보리');
		expect(await findSmallTouchTargets(page)).toEqual([]);
	});

	test('suggestion_chips_are_at_least_48px', async ({ page }) => {
		await openChange(page);
		await sendChange(page, '눈오리');
		await expect(suggestionGroup(page).getByRole('button').first()).toBeVisible();
		expect(await findSmallTouchTargets(page)).toEqual([]);
	});

	test('undo_toast_button_is_at_least_48px', async ({ page }) => {
		await openChange(page);
		await changeAndSeeToast(page, '보리');
		const box = await undoButton(page).boundingBox();
		expect(box && box.width >= 47.5 && box.height >= 47.5, JSON.stringify(box)).toBe(true);
	});
});

test.describe('field and errors', () => {
	test('close_button_is_named_close_back_to_more', async ({ page }) => {
		await openChange(page);
		await expect(closeScreen(page)).toHaveAccessibleName(COPY.closeAria);
	});

	test('blank_error_is_an_alert_tied_to_the_field', async ({ page }) => {
		await openChange(page);
		await field(page).fill('');
		await submit(page).click();
		const alert = alertWith(page);
		await expect(alert).toHaveText(exactly(COPY.empty));
		const ids = ((await field(page).getAttribute('aria-describedby')) ?? '').split(/\s+/).filter(Boolean);
		const texts = await Promise.all(
			ids.map((id) => page.evaluate((i) => document.getElementById(i)?.textContent ?? '', id))
		);
		expect(texts.some((t) => t.includes(COPY.empty)), texts.join(' | ')).toBe(true);
	});
});
