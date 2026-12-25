// #730 2번 "A"(대표 12-23 원문 "2번:a"): 공개 후 읽기 시트 [함께한 사람] 탭, 내 답이 없을 때 펼친 내 줄의 "질문 보고 쓰기"는 도구 알약이다.
// 보이는 면(테두리 있는 알약) 높이 36, 누르는 영역 48 이상, 글자 14px/700, 테두리 있음, 글자 앞 연필 16×16. 누르면 하는 일은 그대로.
// 값: design/current/feedback-730d.md "정함 기록"(2번 A) · feedback-730d.html 2번 절 안 A(.tool 48 / .pill 36·테두리 2px·--t-label, 연필 8칸 × 2px).
// planner 명세는 아직 없다(README "B 묶음 모호한 점"). 연필 자리·간격은 pencil-beside-text.e2e.ts가 본다.
// 하는 일 = flows 07 "누르는 곳 → 결과" [함께한 사람] 내 줄 × 내 답 없음(12-10 #201): 시트를 닫지 않고 [질문] 칸으로 바꾼다.
import { expect, test, type Page } from '@playwright/test';
import { ME, installApi, q, seedsWithoutMe } from '../flow-03/fake-api';
import {
	NO_SHARED_ANSWER,
	exactFoldRow,
	openReadSheet,
	openYard,
	peopleTab,
	questionsTab,
	readSheet,
	unfoldPerson
} from '../flow-03/helpers';
import { iconAndText, settleAnimations } from './measure-b';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const WRITE_FROM_EMPTY = '질문 보고 쓰기';

async function openMyEmptyRow(page: Page) {
	await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
	await openYard(page);
	await openReadSheet(page);
	await peopleTab(page).click();
	const panel = await unfoldPerson(page, ME);
	await expect(panel.getByText(NO_SHARED_ANSWER, { exact: true })).toBeVisible();
	const button = panel.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true });
	await expect(button).toBeVisible();
	await settleAnimations(button);
	return button;
}

test.describe('write from my empty row is a tool pill (#730 2A)', () => {
	test('write_from_empty_pill_visible_face_is_36px_tall', async ({ page }) => {
		const m = await iconAndText(await openMyEmptyRow(page));
		expect(m.face, '글자를 품은 테두리 있는 면(알약)이 있다').not.toBeNull();
		if (!m.face) return;
		expect(Math.abs(m.face.box.height - 36), `보이는 면 높이 ${m.face.box.height}`).toBeLessThanOrEqual(1);
	});

	test('write_from_empty_touch_area_is_at_least_48px', async ({ page }) => {
		const m = await iconAndText(await openMyEmptyRow(page));
		expect(m.button.height, '누르는 영역 높이').toBeGreaterThanOrEqual(47.5);
		expect(m.button.width, '누르는 영역 너비').toBeGreaterThanOrEqual(47.5);
	});

	test('write_from_empty_pill_has_a_visible_border', async ({ page }) => {
		const m = await iconAndText(await openMyEmptyRow(page));
		expect(m.face, '테두리 있는 면').not.toBeNull();
		expect(m.face?.border ?? 0, '테두리 두께').toBeGreaterThanOrEqual(1);
	});

	test('write_from_empty_label_is_14px_bold', async ({ page }) => {
		const m = await iconAndText(await openMyEmptyRow(page));
		expect(m.label).toBe(WRITE_FROM_EMPTY);
		expect(m.fontSize, '글자 크기').toBe(14);
		expect(m.fontWeight, '글자 굵기').toBeGreaterThanOrEqual(700);
	});

	test('write_from_empty_shows_a_16px_pencil_before_the_label', async ({ page }) => {
		const m = await iconAndText(await openMyEmptyRow(page));
		expect(m.pictures.length, '그림 하나(연필)').toBe(1);
		const pen = m.pictures[0];
		if (!pen) return;
		expect(Math.abs(pen.width - 16), `연필 너비 ${pen.width}`).toBeLessThanOrEqual(0.5);
		expect(Math.abs(pen.height - 16), `연필 높이 ${pen.height}`).toBeLessThanOrEqual(0.5);
		expect(pen.x + pen.width, '연필이 글자 앞').toBeLessThanOrEqual(m.text.x + 0.5);
	});

	test('write_from_empty_still_switches_the_sheet_to_the_questions_tab', async ({ page }) => {
		const button = await openMyEmptyRow(page);
		await button.click();
		await expect(readSheet(page)).toBeVisible();
		await expect(questionsTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'false');
		await expect(exactFoldRow(page, q(0), false)).toBeVisible();
	});
});
