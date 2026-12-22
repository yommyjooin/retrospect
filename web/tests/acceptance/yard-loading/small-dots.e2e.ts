// 흰 종이 화면 "불러오는 중…" 줄의 작은 픽셀 점(#691). 근거: 대표 12-22 "[불러오는 중] 이런 불러오는 중에서도 애니메이션 넣어줘"
// (이슈 #691 PM 댓글: "흰 종이 화면 '불러오는 중…'도 픽셀 점, 작은 모양"), 값은 design/explorations/1222-yard/loading.md
// "같은 글이 다른 화면에도 있는가" 표의 제안(같은 점을 작은 모양: `--dot-size` 6px, 색 `currentColor`).
// system.md 7-1에는 아직 이 줄이 없다(README "모호한 점" 2). 자리·움직임 값은 정해지지 않아 보지 않는다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installDiary } from '../diary/fake-api';
import { DIARY_PATH } from '../diary/helpers';
import { installApi as installAzit } from '../azit-tab/fake-api';
import { AZIT_PATH, AZIT_TAB_ON, SHELF_KEY, seedDeviceKeys } from '../azit-tab/helpers';
import { LINE_LOADING_TEXT, findDots, sampleDots, shownDots, type DotQuery } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** loading.md 제안: 작은 모양 6px, 색은 그 줄 글자 색 */
const SMALL: DotQuery = { size: 6, colorOfText: LINE_LOADING_TEXT };

const loadingLine = (p: Page) => p.getByText(LINE_LOADING_TEXT, { exact: true }).first();

async function expectSmallDots(page: Page): Promise<void> {
	await expect(loadingLine(page)).toBeVisible();
	await expect.poll(async () => (await shownDots(page, SMALL)).length, '줄 옆 작은 점 셋').toBe(3);
	const dots = await shownDots(page, SMALL);
	for (const [i, d] of dots.entries()) {
		expect(d.ariaHidden, `점 ${i + 1}은 aria-hidden 안`).toBe(true);
		expect(Math.abs(d.w - d.h), `점 ${i + 1}은 정사각`).toBeLessThanOrEqual(0.6);
	}
	// 움직이는 점(끝없는 반복)
	const tl = await sampleDots(page, { size: 6, color: dots[0]?.bg ?? '' }, 0, 0, 1);
	expect(tl.animations, '작은 점도 움직인다').toBeGreaterThan(0);
	for (const it of tl.iterations) expect(it).toBe(Infinity);
}

test.describe('small loading dots on paper screens (loading.md proposal, #691 PM comment)', () => {
	test('diary_loading_line_has_three_small_pixel_dots', async ({ page }) => {
		const api = await installDiary(page, { seasons: [] });
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		api.on('GET /me/diary', async () => {
			await gate;
			return undefined;
		});
		await page.goto(DIARY_PATH);
		await expectSmallDots(page);
		release();
		await expect(page.getByText(LINE_LOADING_TEXT, { exact: true })).toHaveCount(0);
		expect((await findDots(page, SMALL)).filter((d) => d.shown)).toHaveLength(0);
	});

	test('my_azit_loading_line_has_three_small_pixel_dots', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
		const api = await installAzit(page, { keepsakes: [] });
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		api.on('GET /me/azit', async () => {
			await gate;
			return undefined;
		});
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto(AZIT_PATH);
		await expectSmallDots(page);
		release();
		await expect(page.getByText(LINE_LOADING_TEXT, { exact: true })).toHaveCount(0);
	});
});
