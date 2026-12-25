// #737 계정 삭제 미리 보기: "지워지는 것"의 새 줄과 접힌 목록 "지워지지 않는 것".
// 명세: flows 12 "지워지지 않는 것 (접힌 목록, 12-24 #737)" 시험 1–7, 문구 737-participant-and-delete-copy.md (2). 초대장이 나가는 판이라 "이미 보낸 초대장" 항목이 늘 있다(항목 3, 시즌 다음·이미지 앞).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type DeletePreview, type FakeApi } from '../flow-04/fake-api';
import { DESKTOP, expectNoOldWording, expectNoSideScroll } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DELETED_ROW = '내가 추가한 질문 중 답이 없는 것';
const KEPT_QUESTION = '내가 추가한 질문 중 답이 달린 것과, 시즌에 남은 하나뿐인 질문은 닉네임 없이 시즌에 남아요.';
const KEPT_SEASON = '남의 답이 있는 내 시즌은 이름과 질문, 남의 답이 남아요. 위의 "주인 없이 남는 시즌"이에요.';
const KEPT_INVITE =
	'이미 보낸 초대장은 받은 사람에게 남아요. 그림에 든 내 닉네임과 얼굴도 그대로예요. 이미 나간 것이라 지울 수 없어요.';
const KEPT_IMAGES =
	'이미 내려받거나 보낸 단체 사진과 공유 이미지는 그대로 남아요. 이미 나간 것이라 지울 수 없어요.';

const NOTHING: DeletePreview = { answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] };
const WITH_KEPT: DeletePreview = {
	answer_count: 37,
	seasons_to_delete: [],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};

const heading = (p: Page) => p.getByRole('heading', { name: '지워지지 않는 것', exact: true });
const toggle = (p: Page) => heading(p).getByRole('button', { name: '지워지지 않는 것', exact: true });
/** aria-controls가 가리키는 영역 */
async function region(page: Page) {
	const id = await toggle(page).getAttribute('aria-controls');
	expect(id, 'aria-controls').toBeTruthy();
	return page.locator(`[id="${id ?? ''}"]`);
}

async function openPreview(
	page: Page,
	deletePreview: DeletePreview,
	method: 'phone' | 'kakao' = 'phone'
): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview }, { clock: false });
	api.on('GET /auth/me', (_c, a) => ({
		status: 200,
		body: { user: { id: a.userId, phone: method === 'kakao' ? null : '+8210****5678', login_method: method } }
	}));
	await page.goto('/more/delete');
	await expect(toggle(page)).toBeVisible();
	return api;
}

for (const method of ['phone', 'kakao'] as const) {
	test(`${method}_preview_lists_my_unanswered_questions_and_starts_folded`, async ({ page }) => {
		await openPreview(page, NOTHING, method);
		await expect(page.getByRole('listitem').filter({ hasText: DELETED_ROW })).toHaveText(DELETED_ROW);
		await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
		await expect(await region(page)).toBeHidden();
		await expect(page.getByText(KEPT_QUESTION, { exact: true })).toBeHidden();
	});
}

for (const how of ['tap', 'Enter', 'Space'] as const) {
	test(`${how}_unfolds_and_folds_the_list_keeps_focus_and_sends_nothing`, async ({ page }) => {
		const api = await openPreview(page, WITH_KEPT);
		const area = await region(page);
		const press = async () => {
			if (how === 'tap') await toggle(page).tap();
			else await page.keyboard.press(how);
		};
		if (how !== 'tap') await toggle(page).focus();
		const before = api.calls.length;
		await press();
		await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
		await expect(area).toBeVisible();
		// WebKit은 누름으로 단추에 포커스를 주지 않을 수 있어(#304) 포커스는 키보드로 볼 때만 본다
		if (how !== 'tap') await expect(toggle(page)).toBeFocused();
		await press();
		await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
		await expect(area).toBeHidden();
		if (how !== 'tap') await expect(toggle(page)).toBeFocused();
		expect(api.calls).toHaveLength(before);
	});
}

for (const method of ['phone', 'kakao'] as const) {
	test(`${method}_without_seasons_to_keep_the_list_has_the_three_items_that_are_always_there`, async ({ page }) => {
		await openPreview(page, NOTHING, method);
		await toggle(page).click();
		const area = await region(page);
		await expect(area.getByRole('listitem')).toHaveText([KEPT_QUESTION, KEPT_INVITE, KEPT_IMAGES]);
		await expect(area).not.toContainText(/\d/);
	});

	test(`${method}_with_seasons_to_keep_the_invite_item_is_between_the_season_and_the_images`, async ({ page }) => {
		await openPreview(page, WITH_KEPT, method);
		await toggle(page).click();
		const area = await region(page);
		await expect(area.getByRole('listitem')).toHaveText([KEPT_QUESTION, KEPT_SEASON, KEPT_INVITE, KEPT_IMAGES]);
		// 이름을 되풀이하지 않고 개수를 쓰지 않는다
		await expect(area).not.toContainText('우리들의 크리스마스');
		await expect(area).not.toContainText(/\d/);
	});
}

test('the_list_sits_after_the_seasons_left_without_an_owner', async ({ page }) => {
	await openPreview(page, WITH_KEPT);
	const season = await page.getByText('우리들의 크리스마스', { exact: false }).boundingBox();
	const t = await toggle(page).boundingBox();
	expect(t?.y ?? 0).toBeGreaterThan(season?.y ?? Infinity);
});

test('coming_back_after_giving_up_finds_the_list_folded', async ({ page }) => {
	const link = page.getByRole('link', { name: '계정 삭제', exact: true });
	await openPreview(page, WITH_KEPT);
	await toggle(page).click();
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
	await page
		.getByRole('button', { name: '그만두기', exact: true })
		.or(page.getByRole('link', { name: '그만두기', exact: true }))
		.click();
	// 앱 안에서 다시 들어온다(새로고침이 아니다)
	await expect(toggle(page)).toHaveCount(0);
	await link.click();
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(await region(page)).toBeHidden();
});

test('delete_preview_never_uses_the_old_wording', async ({ page }) => {
	await openPreview(page, WITH_KEPT);
	await toggle(page).click();
	await expect(page.getByText(KEPT_QUESTION, { exact: true })).toBeVisible();
	await expectNoOldWording(page, '계정 삭제 미리 보기');
});

test.describe('computer', () => {
	test.use(DESKTOP);
	test('unfolded_list_fits_at_width_1280', async ({ page }) => {
		await openPreview(page, WITH_KEPT);
		await toggle(page).click();
		await expect(await region(page)).toBeVisible();
		await expectNoSideScroll(page);
	});
});
