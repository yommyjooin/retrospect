// 남의 아지트(/azit/{닉네임})의 아지트 말풍선(#552). 판은 보통.
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선"(보이는 곳, 분기표: 남의 방, "누른 뒤 멈춤", 도는 규칙, 경계 "남의 방 목록 다음 페이지"),
// 시안 design/current/azit-bubble-552.md "내 것·남의 것"(그림은 aria-hidden + 숨은 글 하나).
// 가짜 API = ../azit-visit/fake-api.ts(나 = 털실, O = 가람, 지금 = 서울 2026-12-26 낮) + world.ts 덮개.
import { expect, test } from '@playwright/test';
import { CODE_XMAS, seasonPath } from '../azit-visit/helpers';
import { COPY } from './copy';
import { useNormalBubbleEdition } from './hidden-edition';
import {
	O,
	Ticker,
	editButton,
	expectRotation,
	expectShown,
	expectStays,
	freezeClock,
	guideButton,
	occurrences,
	openVisit,
	ownerRoom,
	prepareVisit,
	readableText,
	roomPath,
	sheet,
	shownTexts
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

const B1 = '가람의 첫 말';
const B2 = '겨울엔 붕어빵';
const B3 = '천천히 둘러봐요';
const THREE = [B1, B2, B3];
const ALL = [...THREE, COPY.writeGuide, COPY.keepsakeGuide, '내 말풍선은 남의 방에 없다'];

/** 보이는 말풍선 글의 가운데를 누른다(그림은 aria-hidden이라 역할로 찾지 않는다) */
async function pressShownBubble(page: import('@playwright/test').Page, text: string): Promise<void> {
	const [shown] = await shownTexts(page, [text]);
	if (!shown) throw new Error(`"${text}"가 보이지 않는다`);
	await page.mouse.click(shown.box.x + shown.box.width / 2, shown.box.y + shown.box.height / 2);
}

test.describe('visited azit bubbles', () => {
	test('visit_room_with_no_bubbles_shows_no_bubble_and_no_guide', async ({ page }) => {
		await openVisit(page, []);
		await expect(page.getByRole('link', { name: /우리들의 크리스마스/ }).first()).toBeVisible();
		await expectStays(page, ALL, null, '말풍선 없는 남의 방');
		await expect(guideButton(page)).toHaveCount(0);
		await expect(page.getByText(COPY.writeGuide, { exact: true })).toHaveCount(0);
		await expect(page.getByText(COPY.keepsakeGuide, { exact: true })).toHaveCount(0);
	});

	test('visit_room_shows_the_owners_bubble_inside_the_room_not_mine', async ({ page }) => {
		await openVisit(page, [B1]);
		await expectShown(page, ALL, B1);
		const [shown] = await shownTexts(page, [B1]);
		const room = await ownerRoom(page).boundingBox();
		expect(shown && room).toBeTruthy();
		if (!shown || !room) return;
		expect(shown.box.y >= room.y - 1 && shown.box.y + shown.box.height <= room.y + room.height + 1, '방 그림 안').toBe(true);
		expect(shown.box.x >= room.x - 1 && shown.box.x + shown.box.width <= room.x + room.width + 1, '방 그림 안').toBe(true);
	});

	test('visit_room_with_one_bubble_never_changes_and_pressing_it_does_nothing', async ({ page }) => {
		await openVisit(page, [B1]);
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await new Ticker(page).step(3);
		await expectStays(page, ALL, B1, '12초 뒤');
		await pressShownBubble(page, B1);
		await expectStays(page, ALL, B1, '누른 뒤');
		await expect(sheet(page)).toHaveCount(0);
		expect(new URL(page.url()).pathname, '누르면 아무 일 없다').toBe(roomPath(O));
	});

	test('visit_room_with_three_bubbles_rotates_in_order_every_4s_and_loops_forever', async ({ page }) => {
		await openVisit(page, THREE);
		await expectRotation(page, ALL, [B1, B2, B3, B1, B2, B3, B1]);
	});

	test('pressing_a_visit_bubble_shows_the_next_and_then_it_no_longer_rotates_by_itself', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		const t = new Ticker(page);
		await pressShownBubble(page, B1);
		await expectShown(page, ALL, B2, '누른 뒤 다음 말풍선');
		await t.step(4);
		await expectStays(page, ALL, B2, '누른 뒤 16초');
		await pressShownBubble(page, B2);
		await expectShown(page, ALL, B3, '다시 누름');
		await pressShownBubble(page, B3);
		await expectShown(page, ALL, B1, '끝에서 누르면 첫 말풍선');
		await t.step(2);
		await expectStays(page, ALL, B1, '그 뒤에도 저절로 돌지 않는다');
	});

	test('reopening_the_visit_room_after_pressing_rotates_again_from_the_first', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, ALL, B1);
		await pressShownBubble(page, B1);
		await expectShown(page, ALL, B2);
		await page.reload();
		await expect(ownerRoom(page)).toBeVisible();
		await expectRotation(page, ALL, [B1, B2, B3]);
	});

	test('visit_room_never_opens_the_write_sheet_and_has_no_pencil_badge_button', async ({ page }) => {
		const { api } = await openVisit(page, THREE);
		await expectShown(page, ALL, B1);
		await expect(editButton(page)).toHaveCount(0);
		await expect(guideButton(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: /말풍선/ }), '남의 방에 말풍선 단추가 없다').toHaveCount(0);
		await pressShownBubble(page, B1);
		await expect(sheet(page)).toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		expect(api.calls.filter((c) => c.method === 'PUT'), '남의 방에서 PUT 없음').toEqual([]);
	});

	test('visit_screen_reader_reads_all_bubbles_once_in_order_from_one_hidden_text', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, ALL, B1);
		const read = await readableText(page);
		for (const b of THREE) expect(occurrences(read, b), `"${b}"를 한 번 읽는다`).toBe(1);
		const at = THREE.map((b) => read.indexOf(b));
		expect(at, '말풍선 목록 순서대로').toEqual([...at].sort((a, b) => a - b));
		// 도는 동안 읽는 글이 바뀌지 않는다
		await freezeClock(page);
		await new Ticker(page).step();
		await expectShown(page, ALL, B2);
		expect(await readableText(page)).toBe(read);
	});

	test('while_the_visit_room_is_loading_the_bubble_spot_is_empty', async ({ page }) => {
		const { api } = await prepareVisit(page, THREE);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		const base = api.overrides.get('GET /azits/{nickname}');
		api.on('GET /azits/{nickname}', async (call, a) => {
			await gate;
			return base?.(call, a);
		});
		await page.goto(roomPath(O));
		await expect(page.getByText(/불러오는 중/).first()).toBeVisible();
		await expectStays(page, ALL, null, '불러오는 중');
		release();
		await expectShown(page, ALL, B1, '받은 뒤');
	});

	test('when_the_visit_room_fails_the_bubble_spot_is_empty', async ({ page }) => {
		const { api } = await prepareVisit(page, THREE);
		api.on('GET /azits/{nickname}', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto(roomPath(O));
		await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
		await expectStays(page, ALL, null, '실패');
	});

	test('my_own_bubbles_never_show_in_someone_elses_room', async ({ page }) => {
		await openVisit(page, []);
		await expect(page.getByText('내 말풍선은 남의 방에 없다')).toHaveCount(0);
	});

	test('the_season_screen_inside_a_visited_azit_shows_no_bubble', async ({ page }) => {
		await prepareVisit(page, THREE);
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expectStays(page, ALL, null, '시즌 안');
		for (const b of THREE) await expect(page.getByText(b, { exact: true })).toHaveCount(0);
	});
});

test.describe('visited azit bubbles with reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });

	test('reduced_motion_visit_bubbles_stay_on_the_first_but_pressing_still_advances', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await new Ticker(page).step(4);
		await expectStays(page, ALL, B1, '움직임 줄이기 16초 뒤');
		await pressShownBubble(page, B1);
		await expectShown(page, ALL, B2, '움직임 줄이기에서도 누르면 다음');
	});
});
