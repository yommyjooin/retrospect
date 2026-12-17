// 아래 탭(#489): 아지트·다이어리·시즌·더보기(왼쪽부터), 주소 /azit·/diary·/seasons·/more, 탭마다 장식 아이콘 + 글자, 지금 탭은 aria-current="page".
// 대비책(PM 결정 12-17, AZIT_TAB_ON 꺼짐): 다이어리·시즌·더보기 셋. 기대값은 helpers.ts TABS 한 곳이 설정을 따른다.
// 명세: docs/design/flows/11-azit-diary.md "아래 탭과 주소"·"대비책", requirements/azit.md "아래 탭", design/current/azit-room-1216.md 2차
// "탭 아이콘(단색 도트)", docs/content/azit-tab-copy.md 1절. 같은 탭을 다시 누르면 방 그대로(flows 11 planner 판단).
import { expect, test, type Page } from '@playwright/test';
import { installApi } from './fake-api';
import { AZIT_PATH, AZIT_TAB_ON, SHELF_KEY, TABS, openAzit, pathOf, roomArt, seedDeviceKeys, tabBar, tabLink, waitRoom } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function openSeasonTab(page: Page): Promise<void> {
	await installApi(page);
	await seedDeviceKeys(page, [SHELF_KEY]);
	await page.goto('/seasons');
	await expect(tabBar(page)).toBeVisible();
}

test.describe('bottom tabs', () => {
	test('bottom_tabs_are_azit_diary_season_more_from_the_left', async ({ page }) => {
		await openSeasonTab(page);
		const labels = (await tabBar(page).getByRole('link').allInnerTexts()).map((t) => t.trim()).filter((t) => t !== '');
		expect(labels).toEqual(TABS.map((t) => t.name));
		const lefts: number[] = [];
		for (const t of TABS) {
			const box = await tabLink(page, t.name).boundingBox();
			if (!box) throw new Error(`탭이 보이지 않는다: ${t.name}`);
			lefts.push(box.x);
		}
		for (let i = 1; i < lefts.length; i += 1) expect(lefts[i - 1] ?? 0).toBeLessThan(lefts[i] ?? 0);
	});

	test('each_tab_points_to_its_address', async ({ page }) => {
		await openSeasonTab(page);
		for (const t of TABS) {
			const href = (await tabLink(page, t.name).getAttribute('href')) ?? '';
			expect(new URL(href, page.url()).pathname, t.name).toBe(t.path);
		}
	});

	test('each_tab_has_a_decorative_icon_beside_its_label', async ({ page }) => {
		// 시안: 탭마다 단색 도트 아이콘 + 글자. 아이콘은 장식이라 접근 이름은 글자 그대로(tabLink가 exact 이름으로 찾는다)
		await openSeasonTab(page);
		for (const t of TABS) {
			const icons = await tabLink(page, t.name).evaluate((a) =>
				Array.from(a.querySelectorAll('svg, img, canvas, [aria-hidden="true"], [role="presentation"], [role="none"]'))
					.filter((el) => {
						const r = el.getBoundingClientRect();
						const named = el.getAttribute('aria-label') || (el.tagName === 'IMG' && el.getAttribute('alt'));
						return r.width >= 8 && r.height >= 8 && !named;
					})
					.map((el) => el.tagName)
			);
			expect(icons.length, `${t.name} 탭의 장식 아이콘`).toBeGreaterThan(0);
		}
	});

	test('azit_tab_is_the_current_tab_on_the_azit_screen', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 아지트 탭이 없다');
		await openAzit(page);
		await waitRoom(page);
		await expect(tabLink(page, '아지트')).toHaveAttribute('aria-current', 'page');
		await expect(tabBar(page).locator('[aria-current="page"]')).toHaveCount(1);
	});

	test('azit_tab_from_the_season_tab_opens_the_room', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 아지트 탭이 없다');
		await openSeasonTab(page);
		await tabLink(page, '아지트').click();
		await expect.poll(() => pathOf(page)).toBe(AZIT_PATH);
		await waitRoom(page);
	});

	test('tapping_the_azit_tab_again_keeps_the_room_at_the_top', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 아지트 탭이 없다');
		await openAzit(page);
		await waitRoom(page);
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await tabLink(page, '아지트').click();
		await expect.poll(() => pathOf(page)).toBe(AZIT_PATH);
		await expect(roomArt(page)).toBeVisible();
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
	});

	test('fallback_has_no_azit_tab_anywhere', async ({ page }) => {
		test.skip(AZIT_TAB_ON, 'AZIT_TAB_ON 켜짐: 대비책 판이 아니다');
		await openSeasonTab(page);
		await expect(tabBar(page).getByRole('link', { name: '아지트', exact: true })).toHaveCount(0);
		await expect(tabBar(page).locator('a[href="/azit"]')).toHaveCount(0);
	});
});
