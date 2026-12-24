// #737 새로 넣은 누르는 곳은 48×48px 이상이다: 추가 마감 줄(시즌 만들기 4단계·시즌 관리), 질문 목록의 줄·더하기 줄·칸 안 단추, 계정 삭제 "지워지지 않는 것".
// 명세: system.md "누르는 영역은 모든 단계에서 48×48px 이상이다".
import { expect, test, type Locator, type Page } from '@playwright/test';
import { findSmallTouchTargets } from '../../e2e/principles';
import { installApi } from '../flow-04/fake-api';
import { toStep4 } from '../flow-04/helpers';
import { MINE, addRows, button, field, install, list, myRow, openAdd, openList } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 이름으로 찾은 그 단추를 잰다. 잰 값은 결과의 annotation에도 남는다 */
async function expectBig(what: string, target: Locator): Promise<void> {
	await expect(target, what).toBeVisible();
	const box = await target.boundingBox();
	const size = `${what} ${box?.width ?? 0}x${box?.height ?? 0}`;
	test.info().annotations.push({ type: 'size', description: size });
	expect.soft(Math.min(box?.width ?? 0, box?.height ?? 0), size).toBeGreaterThanOrEqual(48);
}

const expectNoSmall = async (page: Page, screen: string) =>
	expect.soft(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);

const deadlineRow = (p: Page) => p.getByRole('button', { name: /^\s*질문 추가하기/ });

test('deadline_row_of_season_manage_is_at_least_48px', async ({ page }) => {
	const api = await installApi(page, { loggedIn: true, seasons: [{}] });
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expectBig('시즌 관리 마감 줄', deadlineRow(page));
	await expectNoSmall(page, '시즌 관리');
});

test('deadline_row_of_create_step_4_is_at_least_48px', async ({ page }) => {
	await installApi(page, { loggedIn: true });
	await toStep4(page);
	await expectBig('만들기 4단계 마감 줄', deadlineRow(page));
	await expectNoSmall(page, '만들기 4단계');
});

test('rows_and_buttons_of_the_question_list_are_at_least_48px', async ({ page }) => {
	await install(page);
	await openList(page);
	await expectBig('내 질문 줄', myRow(page, MINE));
	await expect(addRows(page)).toHaveCount(3);
	for (const [i, r] of (await addRows(page).all()).entries()) await expectBig(`더하기 줄 ${i + 1}`, r);
	await expectNoSmall(page, '질문 목록');
	await openAdd(page, 'present');
	for (const name of ['추가하기', '취소']) await expectBig(`더하기 칸 ${name}`, button(list(page), name));
	await button(list(page), '취소').click();
	await expect(field(page)).toHaveCount(0);
	await myRow(page, MINE).click();
	for (const name of ['저장', '접기', '지우기']) await expectBig(`열린 줄 ${name}`, button(list(page), name));
});

test('kept_list_button_of_account_delete_is_at_least_48px', async ({ page }) => {
	const deletePreview = { answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] };
	await installApi(page, { loggedIn: true, deletePreview }, { clock: false });
	await page.goto('/more/delete');
	await expectBig('지워지지 않는 것', page.getByRole('button', { name: '지워지지 않는 것', exact: true }));
	await expectNoSmall(page, '계정 삭제');
});
