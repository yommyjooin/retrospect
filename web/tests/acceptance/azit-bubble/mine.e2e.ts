// 내 아지트(/azit)의 아지트 말풍선과 안내 말풍선(#552). 판은 보통(숨김 판은 hidden.e2e.ts).
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선"(보이는 곳, 분기표: 내 아지트, 빈 아지트 한 문장, 안내 말풍선의 모양·이름,
// 도는 규칙, 경계 "말풍선을 저장해 목록 빔 → 하나 이상"), 문구 docs/content/azit-bubble-copy.md 5·7절, 시안 design/current/azit-bubble-552.md.
// 도는 것은 가짜 시계(page.clock)를 멈추고 4초씩 넘겨 잰다(world.ts expectRotation). 가짜 API = ../azit-tab/fake-api.ts + world.ts 덮개.
import { expect, test } from '@playwright/test';
import { received, upcoming } from '../azit-tab/fake-api';
import { COPY } from './copy';
import { BUBBLE_EDITION_KEY, useNormalBubbleEdition } from './hidden-edition';
import {
	Ticker,
	clickBubble,
	editButton,
	expectFirstShown,
	expectRotation,
	expectShown,
	expectStays,
	field,
	fieldValues,
	fields,
	freezeClock,
	oldBubbleButton,
	myIcon,
	myRoom,
	openMine,
	prepareMine,
	sheet,
	shownTexts
} from './world';
import { LOADING_SEEN, LOADING_SPOKEN, spokenHas, visibleTextsMatching } from '../feedback-714/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

const XMAS = '2026-12-25T19:00:00+09:00';
const B1 = '오늘은 뜨개 하는 날';
const B2 = '귤 까먹는 중';
const B3 = '놀러 와 줘서 고마워';
const THREE = [B1, B2, B3];
const GUIDES = [COPY.keepsakeGuide, COPY.writeGuide];
/** 이 화면에서 말풍선 자리에 나올 수 있는 글 모두 */
const ALL = [...THREE, ...GUIDES];

test.describe('my azit bubbles', () => {
	test('normal_edition_key_is_on_the_device_before_the_app_runs', async ({ page }) => {
		await openMine(page, { bubbles: [B1], keepsakes: [received(2025)] });
		expect(await page.evaluate((k) => localStorage.getItem(k), BUBBLE_EDITION_KEY)).toBe('on');
		await expect(editButton(page)).toHaveCount(1);
	});

	test('my_room_with_one_bubble_shows_it_above_my_icon_inside_the_room', async ({ page }) => {
		await openMine(page, { bubbles: [B1], keepsakes: [received(2025)] });
		await expectShown(page, ALL, B1);
		const [shown] = await shownTexts(page, [B1]);
		const icon = await myIcon(page).boundingBox();
		const room = await myRoom(page).boundingBox();
		expect(shown && icon && room, '말풍선·내 아이콘·방 상자').toBeTruthy();
		if (!shown || !icon || !room) return;
		const b = shown.box;
		expect(b.y + b.height / 2, '말풍선 가운데가 내 아이콘 위쪽 1/4보다 위').toBeLessThan(icon.y + icon.height / 4);
		expect(b.x < icon.x + icon.width && b.x + b.width > icon.x, '말풍선이 내 아이콘과 가로로 겹친다(머리 위)').toBe(true);
		expect(b.y >= room.y - 1 && b.y + b.height <= room.y + room.height + 1, '말풍선이 방 그림 안').toBe(true);
	});

	test('my_bubble_is_text_not_a_button_and_the_room_has_one_edit_button_named_bubble_edit', async ({ page }) => {
		// 12-21 #644: 말풍선은 글자만. 옛 단추 이름("말풍선 고치기. 지금 …")은 쓰지 않는다. 쓰는 길의 이름은 "말풍선 편집" 하나
		await openMine(page, { bubbles: THREE });
		await expectShown(page, ALL, B1);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: new RegExp(B1) }), '말풍선 글을 이름으로 가진 단추가 없다').toHaveCount(0);
		await expect(editButton(page)).toHaveCount(1);
		await expect(editButton(page)).toHaveAccessibleName(COPY.editBubble);
		await expect(page.getByText(COPY.writeGuide, { exact: true }), '내 말풍선이 있으면 안내 말풍선이 없다').toHaveCount(0);
	});

	test('my_room_with_one_bubble_never_changes', async ({ page }) => {
		await openMine(page, { bubbles: [B1] });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await new Ticker(page).step(3);
		await expectStays(page, ALL, B1, '12초 뒤');
	});

	test('my_room_with_three_bubbles_rotates_in_saved_order_every_4s_and_loops_forever', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		// 한 바퀴(12초) 뒤에도 멈추지 않는다(12-18 대표 "계속 돌게")
		await expectRotation(page, ALL, [B1, B2, B3, B1, B2, B3, B1]);
	});

	test('my_bubbles_do_not_change_before_4s', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await page.clock.runFor(3_000);
		await expectStays(page, ALL, B1, '3초 뒤');
	});

	test('my_bubbles_hide_the_keepsake_guide_even_when_the_keepsake_list_is_empty', async ({ page }) => {
		await openMine(page, { bubbles: [B1, B2], keepsakes: [] });
		await expectRotation(page, ALL, [B1, B2, B1, B2]);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(page.getByText(COPY.writeGuide, { exact: true })).toHaveCount(0);
		await expect(page.getByText(COPY.keepsakeGuide, { exact: true })).toHaveCount(0);
	});

	test('empty_azit_guide_plays_once_keepsake_guide_then_write_guide_and_stays_on_the_write_guide', async ({ page }) => {
		// 대표 2026-12-19: "기념품 안내 먼저 하고 쓰기 안내 하도록". 12-22 #691 Q11-691a A("a로 하고"): 한 번 재생 뒤 쓰기 안내에 선다.
		// 옛 기대(①→②→①… 끝없이, 12-18 "계속 돌게")는 안내 말풍선에서 12-22가 덮었다
		await openMine(page, { bubbles: [], keepsakes: [] });
		const t = await expectRotation(page, ALL, [COPY.keepsakeGuide, COPY.writeGuide]);
		for (const n of [1, 2, 3]) {
			await t.step();
			await expectStays(page, ALL, COPY.writeGuide, `바뀐 뒤 ${n * 4}초`, 300);
		}
	});

	test('empty_azit_guide_is_text_not_a_button_and_the_edit_button_stays_while_either_guide_shows', async ({ page }) => {
		// 12-21 #644: 안내 말풍선은 단추가 아니다(옛 이름 "말풍선 쓰기" 단추 없음). 어느 안내가 보이든 말풍선 편집 단추 하나
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectFirstShown(page, ALL, COPY.keepsakeGuide);
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(1);
		await freezeClock(page);
		await new Ticker(page).step();
		await expectShown(page, ALL, COPY.writeGuide);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(1);
	});

	test('empty_azit_keeps_the_two_buttons_below_the_room', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		for (const name of ['초대 코드로 들어가기', '새 시즌 만들기']) {
			await expect(
				page.getByRole('button', { name, exact: true }).or(page.getByRole('link', { name, exact: true }))
			).toBeVisible();
		}
	});

	for (const which of ['keepsake-guide', 'write-guide'] as const) {
		test(`mouse_pressing_the_guide_opens_the_write_sheet_with_one_empty_focused_field_${which}`, async ({ page }) => {
			// ❓Q11-644c 기본값 A: 말풍선은 단추가 아니어도 마우스·손가락으로 누르면 쓰기 시트
			const { api } = await openMine(page, { bubbles: [], keepsakes: [] });
			await expectFirstShown(page, ALL, COPY.keepsakeGuide);
			await expectShown(page, ALL, COPY.keepsakeGuide);
			if (which === 'write-guide') {
				await freezeClock(page);
				await new Ticker(page).step();
				await expectShown(page, ALL, COPY.writeGuide);
			}
			await clickBubble(page, which === 'write-guide' ? COPY.writeGuide : COPY.keepsakeGuide);
			const s = sheet(page);
			await expect(s).toBeVisible();
			await expect(fields(s)).toHaveCount(1);
			await expect(field(s, 0)).toHaveValue('');
			await expect(field(s, 0)).toBeFocused();
			expect(api.callsTo('PUT /me/azit/bubbles'), '여는 것만으로 저장하지 않는다').toEqual([]);
		});
	}

	for (const [id, keepsakes] of [
		['upcoming-only', [upcoming(XMAS)]],
		['received', [received(2025)]],
		['received-and-upcoming', [upcoming(XMAS), received(2025)]]
	] as const) {
		test(`with_keepsakes_the_guide_is_the_write_guide_only_and_does_not_rotate_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: [], keepsakes: [...keepsakes] });
			await expectShown(page, ALL, COPY.writeGuide);
			await expect(editButton(page)).toHaveCount(1);
			await freezeClock(page);
			await new Ticker(page).step(3);
			await expectStays(page, ALL, COPY.writeGuide, '12초 뒤');
			await expect(page.getByText(COPY.keepsakeGuide, { exact: true })).toHaveCount(0);
		});
	}

	test('before_the_nickname_there_is_no_guide_bubble_and_only_the_keepsake_guide_stays', async ({ page }) => {
		await openMine(page, { nickname: null, bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(0);
		await freezeClock(page);
		await new Ticker(page).step(2);
		await expectStays(page, ALL, COPY.keepsakeGuide, '8초 뒤');
		await expect(page.getByText(COPY.writeGuide, { exact: true })).toHaveCount(0);
	});

	test('before_the_nickname_with_keepsakes_there_is_no_bubble_at_all', async ({ page }) => {
		await openMine(page, { nickname: null, bubbles: [], keepsakes: [received(2025)] });
		await expect(page.getByRole('listitem').first()).toBeVisible();
		await expectStays(page, ALL, null, '닉네임 짓기 전');
		await expect(oldBubbleButton(page)).toHaveCount(0);
	});

	test('while_my_azit_is_loading_the_bubble_spot_is_empty', async ({ page }) => {
		const { api } = await prepareMine(page, { bubbles: THREE, keepsakes: [] });
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		const base = api.overrides.get('GET /me/azit');
		let asked = 0;
		api.on('GET /me/azit', async (call, a) => {
			asked += 1;
			await gate;
			return base?.(call, a);
		});
		await page.goto('/azit');
		await expect(myRoom(page)).toBeVisible();
		// #714 R1: 보이는 글은 없다. 방 요청(GET /me/azit)이 붙잡힌 것과 화면 읽기 '불러오는 중'으로 기다린다
		await expect.poll(() => asked, { message: 'GET /me/azit 붙잡음' }).toBeGreaterThan(0);
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중(화면 읽기)' }).toBe(true);
		expect(await visibleTextsMatching(page, LOADING_SEEN), '보이는 불러오기 글 없음').toEqual([]);
		await expectStays(page, ALL, null, '불러오는 중');
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(0);
		release();
		await expectShown(page, ALL, B1, '받은 뒤 첫 말풍선부터');
	});

	for (const [id, reply] of [
		['503', { status: 503, body: { error: 'unavailable' } }],
		['offline', { status: 0, abort: true }]
	] as const) {
		test(`when_my_azit_fails_the_bubble_spot_is_empty_${id}`, async ({ page }) => {
			const { api } = await prepareMine(page, { bubbles: THREE, keepsakes: [] });
			api.on('GET /me/azit', () => ({ ...reply }));
			await page.goto('/azit');
			await expect(myRoom(page)).toBeVisible();
			await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
			await expectStays(page, ALL, null, '불러오기 실패');
			await expect(oldBubbleButton(page)).toHaveCount(0);
			await expect(editButton(page)).toHaveCount(0);
		});
	}

	test('mouse_pressing_my_bubble_opens_the_sheet_with_saved_fields_in_order', async ({ page }) => {
		// ❓Q11-644c 기본값 A: 말풍선을 마우스로 누르면 쓰기 시트
		const { api } = await openMine(page, { bubbles: THREE });
		await expectShown(page, ALL, B1);
		await clickBubble(page, B1);
		const s = sheet(page);
		await expect(s).toBeVisible();
		expect(await fieldValues(s)).toEqual(THREE);
		expect(api.callsTo('PUT /me/azit/bubbles')).toEqual([]);
	});

	test('opening_the_sheet_stops_rotation_and_closing_restarts_from_the_first', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		const t = await expectRotation(page, ALL, [B1, B2]);
		await editButton(page).click();
		await expect(sheet(page)).toBeVisible();
		await t.step(3);
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toHaveCount(0);
		await expectShown(page, ALL, B1, '시트를 닫은 뒤 첫 글부터');
		await t.step();
		await expectShown(page, ALL, B2, '닫은 뒤 4초');
	});

	test('reopening_my_room_starts_again_from_the_first_bubble', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		await expectRotation(page, ALL, [B1, B2, B3]);
		await page.reload();
		await expect(myRoom(page)).toBeVisible();
		await expectShown(page, ALL, B1, '새로고침 뒤');
	});
});

test.describe('my azit bubbles with reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });

	test('reduced_motion_my_three_bubbles_stay_on_the_first', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await new Ticker(page).step(4);
		await expectStays(page, ALL, B1, '움직임 줄이기 16초 뒤');
	});

	test('reduced_motion_empty_azit_guide_stays_on_the_keepsake_guide', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectFirstShown(page, ALL, COPY.keepsakeGuide);
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await freezeClock(page);
		await new Ticker(page).step(4);
		await expectStays(page, ALL, COPY.keepsakeGuide, '움직임 줄이기 16초 뒤');
		await clickBubble(page, COPY.keepsakeGuide);
		await expect(sheet(page)).toBeVisible();
	});
});
