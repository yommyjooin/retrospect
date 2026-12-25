// 숨김 판(12-22 대비책): 말풍선 기능을 숨기고 낸다(#552). 데모 빌드에서 localStorage['dev:azit-bubble'] = 'off'로 켠다(hidden-edition.ts).
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선" 공통 상태 "판", "경계" 숨김 판 줄(안내 말풍선·아지트 말풍선·배지·쓰기 시트 없음, 내 방·남의 방 모두,
// 기념품 안내는 "12/25 아지트 탭 화면" 그대로(목록 없음일 때 혼자, 돌지 않음), 서버에 목록이 있어도 그리지 않음, PUT을 부르지 않음),
// docs/design/flows/12-more.md 12절(숨김 판이면 "아지트 말풍선" 줄 없음).
import { expect, test } from '@playwright/test';
import { received } from '../azit-tab/fake-api';
import { COPY } from './copy';
import { NOTHING, WITH_ANSWERS, bubbleRow, openDeletePreview } from './delete-preview';
import { BUBBLE_EDITION_KEY, useHiddenBubbleEdition } from './hidden-edition';
import {
	PUT_KEY,
	Ticker,
	editButton,
	expectShown,
	expectStays,
	freezeClock,
	oldBubbleButton,
	openMine,
	openVisit,
	sheet,
	shownTexts
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const SAVED = ['서버에는 있는 말', '두 번째 말'];
const ALL = [...SAVED, COPY.writeGuide, COPY.keepsakeGuide];

test.describe('hidden edition', () => {
	test.beforeEach(async ({ page }) => {
		await useHiddenBubbleEdition(page);
	});

	test('hidden_edition_key_is_on_the_device_before_the_app_runs', async ({ page }) => {
		await openMine(page, { bubbles: [] });
		expect(await page.evaluate((k) => localStorage.getItem(k), BUBBLE_EDITION_KEY)).toBe('off');
	});

	test('hidden_my_room_with_saved_bubbles_shows_no_bubble_badge_or_guide', async ({ page }) => {
		await openMine(page, { bubbles: SAVED, keepsakes: [received(2025)] });
		await expect(page.getByRole('listitem').first()).toBeVisible();
		await expectStays(page, ALL, null, '숨김 판 내 방');
		await expect(editButton(page)).toHaveCount(0);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		for (const t of SAVED) await expect(page.getByText(t)).toHaveCount(0);
	});

	test('hidden_empty_azit_shows_only_the_keepsake_guide_and_it_does_not_rotate', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await freezeClock(page);
		await new Ticker(page).step(3);
		await expectStays(page, ALL, COPY.keepsakeGuide, '숨김 판 12초 뒤');
		await expect(page.getByText(COPY.writeGuide, { exact: true })).toHaveCount(0);
		await expect(oldBubbleButton(page)).toHaveCount(0);
	});

	test('hidden_empty_azit_with_saved_bubbles_still_shows_the_keepsake_guide', async ({ page }) => {
		await openMine(page, { bubbles: SAVED, keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide, '서버 목록이 있어도 그리지 않고 기념품 안내는 그대로');
	});

	test('hidden_my_room_has_no_write_sheet_and_never_calls_put', async ({ page }) => {
		const { api } = await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		const [shown] = await shownTexts(page, [COPY.keepsakeGuide]);
		if (shown) await page.mouse.click(shown.box.x + shown.box.width / 2, shown.box.y + shown.box.height / 2);
		await expect(sheet(page)).toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.reload();
		await expectShown(page, ALL, COPY.keepsakeGuide);
		expect(api.callsTo(PUT_KEY)).toEqual([]);
	});

	test('hidden_visit_room_shows_no_bubbles', async ({ page }) => {
		const { api } = await openVisit(page, SAVED);
		await expect(page.getByRole('link', { name: /우리들의 크리스마스/ }).first()).toBeVisible();
		await expectStays(page, ALL, null, '숨김 판 남의 방');
		for (const t of SAVED) await expect(page.getByText(t)).toHaveCount(0);
		expect(api.calls.filter((c) => c.method === 'PUT')).toEqual([]);
	});

	for (const [id, preview] of [
		['with-answers', WITH_ANSWERS],
		['nothing', NOTHING]
	] as const) {
		test(`hidden_account_delete_preview_has_no_bubble_row_${id}`, async ({ page }) => {
			await openDeletePreview(page, preview);
			await expect(page.getByRole('listitem').filter({ hasText: /^\s*휴대폰 번호/ })).toHaveCount(1);
			await expect(bubbleRow(page)).toHaveCount(0);
			await expect(page.getByText(COPY.deleteRow)).toHaveCount(0);
		});
	}
});
