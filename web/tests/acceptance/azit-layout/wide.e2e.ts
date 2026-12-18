// 넓은 화면(1280×800, 가운데 칸 480, system.md 10-1)의 아지트 배치 (가) 2차(#543): 명세가 정한 값만 본다.
// 방 높이 340·폭 480(내 아지트·남의 아지트, 항목 수와 상관없이), 목록 영역만 스크롤("규칙은 390과 같다"), 시즌 안 띠 폭 = 칸 폭 480.
// 명세: docs/design/flows/11-azit-diary.md "방 화면 공통 배치" 표 "방 크기 값", "화면 폭마다 보여야 하는 것" 1280 줄, "시즌 안 화면" 표 "화면 폭".
import { expect, test, type Page } from '@playwright/test';
import { AZIT_TAB_ON, openAzit } from '../azit-tab/helpers';
import { received, upcoming, type MyKeepsake } from '../azit-tab/fake-api';
import { installApi, type FakeApi, type FakeApiOptions } from '../azit-visit/fake-api';
import { CODE_XMAS, O, VERY_LONG_BODY, roomPath, seasonPath, xmas } from '../azit-visit/helpers';
import {
	FIXED_VIEWPORT_SKIP,
	SAME_BG,
	band,
	boxOf,
	columnFor,
	expectDocumentDoesNotScroll,
	fixedBoxes,
	fixedProblems,
	fmt,
	listScroll,
	myList,
	myRoom,
	near,
	ownerRoom,
	rowLuma,
	scrollListTo,
	visitList,
	waitFrames,
	type Box
} from './helpers';
import { T_XMAS, manyWorld, oneWorld, titleOf } from './visit-world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', viewport: { width: 1280, height: 800 } });

test.beforeEach(() => {
	test.skip(test.info().project.name === 'chromium-360', FIXED_VIEWPORT_SKIP);
});

const XMAS = '2026-12-25T19:00:00+09:00';
const MANY: MyKeepsake[] = [upcoming(XMAS), ...Array.from({ length: 12 }, (_, i) => received(2025 - i))];

function expectRoom340x480(b: Box, what: string): void {
	const col = columnFor(1280);
	expect(near(b.height, 340), `${what} 방 높이 ${b.height}`).toBe(true);
	expect(near(b.width, 480), `${what} 방 폭 ${b.width}`).toBe(true);
	expect(near(b.x, col.x), `${what} 방 x ${b.x} / 칸 x ${col.x}`).toBe(true);
}

async function waitVisit(page: Page, first: string): Promise<void> {
	await expect(visitList(page).getByRole('link', { name: new RegExp(first) })).toBeVisible();
	await expect(ownerRoom(page, O)).toBeVisible();
	await waitFrames(page);
}

async function reopenVisit(page: Page, api: FakeApi, world: FakeApiOptions, first: string): Promise<void> {
	api.setWorld(world.seasons ?? [], world.owners ?? []);
	await page.goto(roomPath(O));
	await waitVisit(page, first);
}

test.describe('wide screen 1280x800', () => {
	test('my_room_is_340_high_and_480_wide_in_the_column_with_no_one_and_many_keepsakes', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책)');
		const api = await openAzit(page, { keepsakes: [] });
		await expect(page.getByText('시즌에 답을 남기면 기념품이 도착해요', { exact: true })).toBeVisible();
		expectRoom340x480(await boxOf(myRoom(page), '목록 없음'), '목록 없음');
		for (const [what, ks] of [
			['하나', [received(2025)]],
			['여럿', MANY]
		] as const) {
			api.keepsakes = [...ks];
			await page.goto('/azit');
			await expect(myList(page).getByRole('listitem')).toHaveCount(ks.length);
			await waitFrames(page);
			expectRoom340x480(await boxOf(myRoom(page), what), what);
		}
	});

	test('someone_elses_room_is_340_high_and_480_wide_in_the_column_with_one_and_many_seasons', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, ...oneWorld() });
		await page.goto(roomPath(O));
		await waitVisit(page, T_XMAS);
		expectRoom340x480(await boxOf(ownerRoom(page, O), '시즌 하나'), '시즌 하나');
		await reopenVisit(page, api, manyWorld(9), titleOf(0));
		expectRoom340x480(await boxOf(ownerRoom(page, O), '시즌 여럿'), '시즌 여럿');
	});

	test('only_the_season_list_scrolls_on_the_wide_screen', async ({ page }) => {
		await installApi(page, { loggedIn: true, ...manyWorld(9) });
		await page.goto(roomPath(O));
		await waitVisit(page, titleOf(0));
		const list = visitList(page);
		const before = await fixedBoxes(page, ownerRoom(page, O), list, O);
		await scrollListTo(list, 'bottom');
		expect((await listScroll(list)).top).toBeGreaterThan(0);
		const after = await fixedBoxes(page, ownerRoom(page, O), list, O);
		expect(fixedProblems(before, after)).toEqual([]);
		await expectDocumentDoesNotScroll(page, '1280 목록 끝까지 스크롤 뒤');
	});

	test('only_the_keepsake_list_scrolls_on_the_wide_screen', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책)');
		await openAzit(page, { keepsakes: MANY });
		await expect(myList(page).getByRole('listitem')).toHaveCount(MANY.length);
		await waitFrames(page);
		const list = myList(page);
		const before = await fixedBoxes(page, myRoom(page), list);
		await scrollListTo(list, 'bottom');
		expect((await listScroll(list)).top).toBeGreaterThan(0);
		const after = await fixedBoxes(page, myRoom(page), list);
		expect(fixedProblems(before, after), `${fmt(before.room)}`).toEqual([]);
		await expectDocumentDoesNotScroll(page, '1280 기념품 목록 끝까지 스크롤 뒤');
	});

	test('season_band_is_as_wide_as_the_480_column', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			seasons: [xmas()],
			owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }]
		});
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(T_XMAS);
		const col = columnFor(1280);
		const b = await band(page);
		expect(near(b.width, 480), `띠 폭 ${b.width}`).toBe(true);
		expect(near(b.x, col.x), `띠 x ${b.x} / 칸 x ${col.x}`).toBe(true);
	});

	test('season_head_is_painted_only_inside_the_column_and_the_back_bar_stays_fixed_in_it', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			seasons: [
				xmas([
					{ by: O, q: 0, body: VERY_LONG_BODY },
					{ by: O, q: 2, body: VERY_LONG_BODY },
					{ by: O, q: 3, body: VERY_LONG_BODY }
				])
			],
			owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }]
		});
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(T_XMAS);
		const col = columnFor(1280);
		const inside = await rowLuma(page, col.x + 3, 0, 40);
		const outside = await rowLuma(page, col.x - 20, 0, 40);
		expect(Math.abs((inside[20] ?? 0) - (outside[20] ?? 0)), '칸 밖은 띠 색이 아니다').toBeGreaterThan(SAME_BG);
		const link = page.getByRole('link', { name: '마당 보기', exact: true });
		const l0 = await boxOf(link, '마당 보기');
		expect(l0.x + l0.width, '마당 보기가 칸 안').toBeLessThanOrEqual(col.x + col.width + 1);
		expect(l0.x).toBeGreaterThanOrEqual(col.x - 1);
		await page.evaluate(() => window.scrollTo(0, 800));
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(800);
		const l1 = await boxOf(link, '마당 보기');
		expect(near(l0.y, l1.y) && near(l0.x, l1.x), `마당 보기 ${fmt(l0)} → ${fmt(l1)}`).toBe(true);
		const barInside = await rowLuma(page, col.x + 3, 0, 40);
		const barOutside = await rowLuma(page, col.x - 20, 0, 40);
		expect(Math.abs((barInside[20] ?? 0) - (barOutside[20] ?? 0)), '내린 뒤에도 ← 줄은 칸 안').toBeGreaterThan(SAME_BG);
	});
});
