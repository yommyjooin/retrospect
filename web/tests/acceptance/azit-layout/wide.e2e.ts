// 넓은 화면(1280×800, 가운데 칸 480, system.md 10-1)의 아지트 배치 (가) 2차(#543): 명세가 정한 값만 본다.
// 방 높이 340·폭 480(내 아지트·남의 아지트, 항목 수와 상관없이), 목록 영역만 스크롤("규칙은 390과 같다"), 시즌 안 띠 폭 = 칸 폭 480.
// 명세: docs/design/flows/11-azit-diary.md "방 화면 공통 배치" 표 "방 크기 값", "화면 폭마다 보여야 하는 것" 1280 줄, "시즌 안 화면" 표 "화면 폭".
import { expect, test, type Page } from '@playwright/test';
import { AZIT_TAB_ON, openAzit } from '../azit-tab/helpers';
import { received, upcoming, type MyKeepsake } from '../azit-tab/fake-api';
import { installApi, type FakeApi, type FakeApiOptions } from '../azit-visit/fake-api';
import { CODE_XMAS, O, VERY_LONG_BODY, backArrow, roomPath, seasonPath, xmas } from '../azit-visit/helpers';
import {
	FIXED_VIEWPORT_SKIP,
	band,
	boxOf,
	columnFor,
	countPending,
	expectLastItemAboveTabsAtBottom,
	expectNoInnerListScroll,
	fixedBoxes,
	fixedProblems,
	fmt,
	myList,
	myRoom,
	near,
	ownerRoom,
	settled,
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

	// 12-24 #737(C-737l): 넓은 화면도 문서 스크롤. 머리·아래 탭만 제자리, 목록에 안쪽 스크롤 없음(앞 판 "목록만 스크롤")
	test('the_document_scrolls_on_the_wide_screen_for_someone_elses_seasons', async ({ page }) => {
		await installApi(page, { loggedIn: true, ...manyWorld(9) });
		await page.goto(roomPath(O));
		await waitVisit(page, titleOf(0));
		const list = visitList(page);
		const before = await fixedBoxes(page, ownerRoom(page, O), list, O);
		await expectNoInnerListScroll(page, '1280 맨 위');
		await expectLastItemAboveTabsAtBottom(page, list, '1280 시즌');
		const after = await fixedBoxes(page, ownerRoom(page, O), list, O);
		expect(fixedProblems(before, after)).toEqual([]);
	});

	test('the_document_scrolls_on_the_wide_screen_for_my_keepsakes', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책)');
		await openAzit(page, { keepsakes: MANY });
		await expect(myList(page).getByRole('listitem')).toHaveCount(MANY.length);
		await waitFrames(page);
		const list = myList(page);
		const before = await fixedBoxes(page, myRoom(page), list);
		await expectNoInnerListScroll(page, '1280 맨 위');
		await expectLastItemAboveTabsAtBottom(page, list, '1280 기념품');
		const after = await fixedBoxes(page, myRoom(page), list);
		expect(fixedProblems(before, after), `${fmt(before.room)}`).toEqual([]);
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
				// 12-21 #644: 한마디 없는 카드는 띠가 없어 낮아졌다. 문서가 띠(174)를 넉넉히 지나 내려가게 답을 넷(질문 넷 모두)으로 둔다
				xmas([
					{ by: O, q: 0, body: VERY_LONG_BODY },
					{ by: O, q: 1, body: VERY_LONG_BODY },
					{ by: O, q: 2, body: VERY_LONG_BODY },
					{ by: O, q: 3, body: VERY_LONG_BODY }
				])
			],
			owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }]
		});
		const pending = countPending(page);
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(T_XMAS);
		// 한마디까지 받아 문서 높이가 멈춘 뒤 잰다. 그 전에 내리면 스크롤 앵커가 scrollY를 옮긴다(#577)
		await settled(page, pending);
		const col = columnFor(1280);
		// 칸 밖과 띠는 둘 다 --bg라 색으로 가를 수 없다. 띠와 ← 줄 요소의 상자가 칸(x 400, 폭 480)과 같은지 본다
		const b = await band(page);
		expect(near(b.x, col.x) && near(b.width, col.width), `띠 x ${b.x} 폭 ${b.width}`).toBe(true);
		const back = await backArrow(page);
		const barBox = () =>
			back.evaluate((el, w) => {
				for (let e: HTMLElement | null = el as HTMLElement; e && e !== document.body; e = e.parentElement) {
					const r = e.getBoundingClientRect();
					if (r.width >= w - 1) return { x: r.left, y: r.top, width: r.width, height: r.height };
				}
				return null;
			}, col.width);
		const bar0 = await barBox();
		expect(bar0, '← 줄').not.toBeNull();
		expect(near(bar0?.x ?? -1, col.x) && near(bar0?.width ?? -1, col.width), `← 줄 ${JSON.stringify(bar0)}`).toBe(true);
		const link = page.getByRole('link', { name: '마당 보기', exact: true });
		const l0 = await boxOf(link, '마당 보기');
		expect(l0.x + l0.width, '마당 보기가 칸 안').toBeLessThanOrEqual(col.x + col.width + 1);
		expect(l0.x).toBeGreaterThanOrEqual(col.x - 1);
		// #568: 목록 카드가 4줄로 짧아져 문서가 800만큼 내려가지 않을 수 있다. 띠(174)를 넘게 내릴 수 있는 만큼 내린다
		const target = await page.evaluate(() =>
			Math.min(800, Math.floor(document.documentElement.scrollHeight - window.innerHeight))
		);
		expect(target, '띠를 지나 내릴 수 있다').toBeGreaterThan(200);
		await page.evaluate((y) => window.scrollTo(0, y), target);
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(target);
		const l1 = await boxOf(link, '마당 보기');
		expect(near(l0.y, l1.y) && near(l0.x, l1.x), `마당 보기 ${fmt(l0)} → ${fmt(l1)}`).toBe(true);
		const backBox = await back.boundingBox();
		expect(backBox && backBox.y >= -1 && backBox.y + backBox.height <= 57, '내린 뒤에도 ←가 위에 고정').toBe(true);
		const bar1 = await barBox();
		expect(
			bar1 !== null && near(bar1.x, col.x) && near(bar1.width, col.width) && bar1.y + bar1.height > 0,
			`내린 뒤 ← 줄이 칸 안: ${JSON.stringify(bar1)}`
		).toBe(true);
	});
});
