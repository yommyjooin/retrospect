// 계정 삭제 화면 머리 ←의 스크린리더 이름 "계정 삭제 그만두기"(이슈 #338, docs/content/logout-sheet-copy.md 2절).
// 정함: ← 하나가 미리 보기·인증번호 단계 머리에 있고, 어느 단계에서나 이름이 같다. 지금 이름 "뒤로"는 쓰지 않는다.
// 이 이름은 계정 삭제 화면에만 쓴다(로그인 시트 ←는 "번호 입력으로 돌아가기" 그대로, 다른 화면의 ←는 바꾸지 않음 — 여기서는 보지 않는다).
// ←가 가는 곳은 이번에 정하지 않는다(#338 대표 질문). 아무것도 지워지지 않는 것만 본다.
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import { otpField } from '../flow-04/helpers';
import { COPY } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
const headBack = (p: Page) =>
	p
		.getByRole('button', { name: COPY.deleteBackAria, exact: true })
		.or(p.getByRole('link', { name: COPY.deleteBackAria, exact: true }));
const oldBack = (p: Page) =>
	p.getByRole('button', { name: '뒤로', exact: true }).or(p.getByRole('link', { name: '뒤로', exact: true }));

async function openPreview(page: Page): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true }, { clock: false });
	await page.goto('/more/delete');
	await expect(getCode(page)).toBeVisible();
	return api;
}

test.describe('account delete head back name', () => {
	test('delete_code_step_head_back_is_read_as_stop_deleting_the_account', async ({ page }) => {
		await openPreview(page);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await expect(headBack(page)).toHaveCount(1);
		await expect(headBack(page)).toBeVisible();
		await expect(oldBack(page)).toHaveCount(0);
		// 머리에 있다: 화면 위 56px 안
		const box = await headBack(page).boundingBox();
		expect(box?.y ?? 999).toBeLessThan(56);
	});

	test('delete_preview_head_back_has_the_same_name', async ({ page }) => {
		await openPreview(page);
		await expect(headBack(page)).toHaveCount(1);
		await expect(oldBack(page)).toHaveCount(0);
	});

	test('pressing_the_code_step_head_back_deletes_nothing', async ({ page }) => {
		const api = await openPreview(page);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await headBack(page).click();
		await expect(otpField(page)).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		expect(api.loggedIn).toBe(true);
	});
});
