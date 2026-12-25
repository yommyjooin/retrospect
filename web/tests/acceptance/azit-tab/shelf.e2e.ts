// 첫 책장 받는 장면(#489): 아지트를 처음 열 때(기기 키 seen:furniture-bookshelf 없음) 한 번. 머리·아래 탭 숨김, 버튼 하나 "이 자리에 두기" → 장면 닫고 /azit.
// 뜰 때 키를 적는다. 적지 못하면 장면을 띄우지 않는다(책장은 방에 그대로). 다시 열면 장면 없음. 움직임 줄이기면 튀기 없음.
// 처음 연 아지트에 받은 기념품이 있어도 도착 장면은 뜨지 않는다(도착 장면은 Q8-1 때에만).
// 명세: docs/design/flows/11-azit-diary.md "첫 책장" 표(누가·무엇·언제·장면의 강조·장면과 도착 장면이 겹침·저장), requirements/azit.md 12/25 조각,
// design/current/azit-room-1216.md 6차 2(W-4: 빛 테두리 + 1.1초마다 8px 튀기, 움직임 줄이기면 튀기 멈춤), docs/content/azit-tab-copy.md 8절.
// 12-21 대표 #644 5번 "5-A": 기념품 놓기 장면의 노란 네모(빛 테두리)를 뺀다. 튀기는 그대로.
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { installApi, received } from './fake-api';
import {
	AZIT_PATH,
	AZIT_TAB_ON,
	SHELF_KEY,
	arrivalTitle,
	blockSceneKeyWrites,
	bookshelfImg,
	expectNoGlowFor,
	expectNoMovementFor,
	expectTabsHidden,
	isHiddenOrCovered,
	movingAnimations,
	openAzit,
	pathOf,
	placeButton,
	roomArt,
	seedDeviceKeys,
	shelfArt,
	shelfLine,
	shelfTitle,
	storageValue,
	tabLink,
	waitRoom
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.beforeEach(() => {
	test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 아지트와 첫 책장 장면이 없다');
});

/** 첫 책장 장면이 보인다: 제목, 한 줄, 그림, 버튼 하나 */
async function expectShelfScene(page: Page): Promise<void> {
	await expect(shelfTitle(page)).toBeVisible();
	await expect(shelfLine(page)).toBeVisible();
	await expect(shelfArt(page)).toBeVisible();
	await expect(placeButton(page)).toBeVisible();
	await expect(placeButton(page)).toHaveCount(1);
}

test.describe('first bookshelf scene', () => {
	test('first_open_shows_the_bookshelf_scene_with_one_button', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		expect(pathOf(page)).toBe(AZIT_PATH);
	});

	test('bookshelf_scene_comes_to_an_account_without_a_nickname_or_keepsakes', async ({ page }) => {
		// 로그인한 모든 계정. 시즌 참여·답과 상관없다(12-17 대표 "(시즌 참여하지 않아도 책장은 준다)")
		await openAzit(page, { nickname: null, keepsakes: [] }, false);
		await expectShelfScene(page);
	});

	test('bookshelf_scene_hides_the_head_and_the_bottom_tabs', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expectTabsHidden(page);
		await expect(page.getByRole('heading', { name: '아지트', exact: true }).filter({ visible: true })).toHaveCount(0);
		// 방 화면 머리 "나의 아지트"(12-21 #644)는 장면 동안 숨거나 덮인다
		expect(
			await isHiddenOrCovered(page.getByRole('heading', { name: '나의 아지트', exact: true })),
			'머리 "나의 아지트"'
		).toBe(true);
	});

	test('showing_the_bookshelf_scene_writes_the_device_key', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expect.poll(() => storageValue(page, SHELF_KEY)).not.toBeNull();
	});

	test('place_button_closes_the_scene_and_shows_the_room_on_the_azit', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, false);
		await placeButton(page).click();
		await expect(shelfTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
		expect(pathOf(page)).toBe(AZIT_PATH);
		await waitRoom(page);
		await expect(bookshelfImg(page)).toBeVisible();
		await expect(tabLink(page, '아지트')).toBeVisible();
	});

	test('opening_the_azit_again_shows_no_bookshelf_scene', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await page.reload();
		await waitRoom(page);
		await page.waitForTimeout(600);
		await expect(shelfTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
	});

	test('leaving_the_scene_by_another_tab_and_coming_back_shows_no_scene', async ({ page }) => {
		// 뜰 때 적는다: 버튼을 누르지 않고 떠나도 다시 뜨지 않는다
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await page.goto('/seasons');
		await page.goto(AZIT_PATH);
		await waitRoom(page);
		await page.waitForTimeout(600);
		await expect(shelfTitle(page)).toHaveCount(0);
	});

	test('device_that_already_has_the_key_gets_no_bookshelf_scene', async ({ page }) => {
		await openAzit(page, { keepsakes: [] }, true);
		await waitRoom(page);
		await page.waitForTimeout(600);
		await expect(shelfTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
	});

	test('when_the_key_cannot_be_written_there_is_no_scene_and_the_bookshelf_stays_in_the_room', async ({ page }) => {
		await installApi(page, { keepsakes: [] });
		await blockSceneKeyWrites(page);
		await page.goto(AZIT_PATH);
		await waitRoom(page);
		await expect(bookshelfImg(page)).toBeVisible();
		await page.waitForTimeout(800);
		await expect(shelfTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
	});

	test('opening_the_azit_with_a_received_keepsake_shows_no_arrival_scene', async ({ page }) => {
		// 도착 장면은 마당의 Q8-1 때에만 뜬다(아지트를 열 때 뜨지 않는다). 책장 장면이 먼저
		await installApi(page, { keepsakes: [received(2026)] });
		await seedDeviceKeys(page, [], ['seen:keepsake-*']);
		await page.goto(AZIT_PATH);
		await expectShelfScene(page);
		await expect(arrivalTitle(page)).toHaveCount(0);
		await placeButton(page).click();
		await waitRoom(page);
		await page.waitForTimeout(600);
		await expect(arrivalTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
	});
});

test.describe('motion', () => {
	test('bookshelf_bounces_without_reduced_motion', async ({ page }) => {
		// W-4: 책장이 제자리에서 튄다(1.1초 주기, 반복)
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expect.poll(async () => (await movingAnimations(page)).length, { timeout: 3_000 }).toBeGreaterThan(0);
	});

	test('bookshelf_scene_has_no_glow_frame_and_the_bookshelf_still_bounces', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expect.poll(async () => (await movingAnimations(page)).length, { timeout: 3_000 }).toBeGreaterThan(0);
		await expectNoGlowFor(page);
	});

	test('reduced_motion_bookshelf_scene_has_no_glow_frame_either', async ({ page }) => {
		// 앞 판은 움직임 줄이기면 튀기만 멈추고 테두리가 남았다. 이제 테두리가 없다
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expectNoGlowFor(page);
	});

	test('reduced_motion_bookshelf_scene_has_no_bounce', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openAzit(page, { keepsakes: [] }, false);
		await expectShelfScene(page);
		await expectNoMovementFor(page);
	});
});

test('bookshelf_scene_meets_touch_and_text_rules', async ({ page }) => {
	await openAzit(page, { keepsakes: [] }, false);
	await expectShelfScene(page);
	await page.waitForTimeout(400);
	expect(await findSmallTouchTargets(page), '48px 미만').toEqual([]);
	expect(await findSmallText(page), '13px 미만').toEqual([]);
	await expect(roomArt(page).or(shelfArt(page)).first()).toBeVisible();
});
