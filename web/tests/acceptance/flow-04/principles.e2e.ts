// 흐름 04의 화면: 누르는 것 48×48px 이상, 글자 13px 이상(입력칸 16px), 자리표시자 없음, 인원 수·답 수 숫자 없음.
// 명세: frontend.md 3절, web-client-rules.md 1-3·1-4, system.md 9-3, flows 0-15·10(인원·답 수 없음), 흐름 01 principles.e2e.ts 방식.
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { installApi } from './fake-api';
import {
	STEP2,
	STEP3,
	YEAR_END,
	createButton,
	dialog,
	inviteSheet,
	linkCard,
	manageRow,
	next,
	openStep1,
	ownerRow,
	placeholderCount,
	seasonNameField,
	stepHeading,
	visibleText,
	zoneAddRow
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function check(page: Page, screen: string): Promise<void> {
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자·16px 미만 입력칸`).toEqual([]);
	expect(await placeholderCount(page), `${screen}: 자리표시자`).toBe(0);
}

test('every_create_step_and_the_invite_sheet_meet_touch_text_and_no_placeholder_rules', async ({ page }) => {
	await installApi(page, { loggedIn: true });
	await openStep1(page);
	await check(page, '1단계');
	await next(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
	await check(page, '2단계');
	await ownerRow(page, YEAR_END[0]?.text ?? '').click();
	await expect(page.getByRole('button', { name: '접기', exact: true })).toBeVisible();
	await check(page, '2단계 열린 줄');
	await zoneAddRow(page, '오늘').click();
	await expect(page.getByRole('button', { name: '추가하기', exact: true })).toBeVisible();
	await check(page, '2단계 더하기 칸');
	await page.getByRole('button', { name: '취소', exact: true }).click();
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
	await check(page, '3단계');
	await seasonNameField(page).fill('우리 연말');
	await next(page).click();
	await expect(linkCard(page)).toBeVisible();
	await check(page, '4단계');
	await createButton(page).click();
	await expect(inviteSheet(page)).toBeVisible();
	await page.waitForTimeout(400);
	await check(page, '초대 시트');
});

test('manage_screen_meets_rules_and_shows_no_people_or_answer_numbers', async ({ page }) => {
	const api = await installApi(page, {
		loggedIn: true,
		seasons: [{ others: ['귤껍질', '눈오리', '가랑비', '몽글', '털실', '솔잎'] }]
	});
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	await check(page, '시즌 관리');
	const text = await visibleText(page);
	expect(text).not.toMatch(/\d+\s*명/);
	expect(text).not.toMatch(/답\s*\d+\s*개|\d+\s*개의?\s*답/);
	await manageRow(page, '질문').click();
	await page.getByRole('button', { name: /, 열기$/ }).first().click();
	await expect(page.getByRole('button', { name: '접기', exact: true })).toBeVisible();
	await check(page, '질문 목록의 열린 줄');
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await manageRow(page, '공개일').click();
	await expect(dialog(page)).toBeVisible();
	await page.waitForTimeout(400);
	await check(page, '공개일 바꾸기 시트');
});
