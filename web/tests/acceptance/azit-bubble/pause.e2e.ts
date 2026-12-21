// 말풍선 멈춤(#593, WCAG 2.2.2): 내 아지트 멈춤 배지, 남의 방 말풍선 단추, 잠깐 멈춤, 화면 읽기, 움직임 줄이기, 숨김 판·닉네임 짓기 전.
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선" "멈춤 (#593)"(멈춤 상태 표, 멈춤 배지, 남의 방 말풍선 단추, 입력 수단별,
// 잠깐 멈춤의 범위, 화면 읽기, 다시 도는 때, 경계), 분기표(내 아지트·남의 방), "도는 규칙"(흔들림, 움직임 줄이기),
// docs/product/requirements/azit.md "멈춤" 체크 항목, 문구 docs/content/azit-bubble-copy.md 9·10절,
// 시안 design/current/azit-bubble-552.md "#593 멈춤 방법"(안 B). 시안과 flows가 다르면 flows를 따른다(README "모호한 점").
// 시계: world.ts freezeClock·Ticker·page.clock.runFor. 흔들림: 실제 시간 동안 보이는 글의 세로 자리를 잰다(world.ts verticalRange).
import { expect, test, type Page } from '@playwright/test';
import { received } from '../azit-tab/fake-api';
import { AZIT_TAB_ON, tabLink } from '../azit-tab/helpers';
import { COPY, STEP_MS, visitBubbleName } from './copy';
import { useHiddenBubbleEdition, useNormalBubbleEdition } from './hidden-edition';
import {
	O,
	PUT_KEY,
	Ticker,
	addButton,
	anyBadge,
	boxMotion,
	closeButton,
	descriptionOf,
	deviceState,
	editButton,
	expectShown,
	expectStays,
	field,
	focusHolds,
	freezeClock,
	oldBubbleButton,
	liveAround,
	liveRegionText,
	myRoom,
	occurrences,
	openMine,
	openVisit,
	pauseBadge,
	prepareMine,
	removeButton,
	resumeBadge,
	roomPath,
	saveButton,
	sheet,
	shownTexts,
	spokenText,
	tabTo,
	textMotion,
	visitBubbleButton
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const B1 = '오늘은 뜨개 하는 날';
const B2 = '귤 까먹는 중';
const B3 = '놀러 와 줘서 고마워';
const THREE = [B1, B2, B3];
const GUIDES = [COPY.keepsakeGuide, COPY.writeGuide];
const ALL = [...THREE, ...GUIDES];

const V1 = '가람의 첫 말';
const V2 = '겨울엔 붕어빵';
const V3 = '천천히 둘러봐요';
const VTHREE = [V1, V2, V3];
const VALL = [...VTHREE, ...GUIDES, '내 말풍선은 남의 방에 없다'];

/** 흔들린다고 보는 세로 폭(px). 시안 3px */
const MOVING = 1;
/** 서 있다고 보는 세로 폭(px) */
const STILL = 0.5;

const WEBKIT_TAB =
	'WebKit은 기본 설정에서 Tab이 단추를 건너뛴다(Safari "Tab으로 각 항목 강조" 꺼짐). 키보드 Tab 순서·초점 고리 초점은 Chromium에서 본다';

/** 마우스를 말풍선·배지에서 멀리 둔다(잠깐 멈춤을 풀어 둔다) */
const mouseAway = (page: Page) => page.mouse.move(1, 1);

/** 초점을 내려놓는다 */
const blurAll = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/** 보이는 말풍선 글의 가운데 */
async function centerOf(page: Page, text: string): Promise<{ x: number; y: number }> {
	const [shown] = await shownTexts(page, [text]);
	if (!shown) throw new Error(`"${text}"가 보이지 않는다`);
	return { x: shown.box.x + shown.box.width / 2, y: shown.box.y + shown.box.height / 2 };
}

/**
 * 시계를 5초, 다시 4초(모두 9초) 넘기며 그때마다 text가 그대로인지 본다. 멈춤이 없으면 두 번 다 틀린다:
 * text가 p초(p < 3) 보인 뒤 부르면 멈추지 않은 타이머는 5초 안에 한 번, 9초 안에 두 번 넘긴다.
 * 글 셋은 한 번·두 번 넘기면 다른 글이고 글 둘은 한 번 넘기면 다른 글이다. 한 바퀴(12초·8초)의 배수를 쓰지 않는다(QA #593 m3·m9).
 */
async function expectHeld(page: Page, cands: readonly string[], text: string, why: string): Promise<void> {
	await page.clock.runFor(5_000);
	await expectStays(page, cands, text, `${why} 5초 뒤`);
	await page.clock.runFor(4_000);
	await expectStays(page, cands, text, `${why} 9초 뒤`);
}

/** 내 아지트 셋(기념품 목록 없음)을 열고 첫 글이 보이면 시계를 멈춘다 */
async function openThreeFrozen(page: Page) {
	const m = await openMine(page, { bubbles: THREE, keepsakes: [] });
	await expectShown(page, ALL, B1);
	await freezeClock(page);
	return { ...m, t: new Ticker(page) };
}

/** 셋을 열고 B2가 보일 때 멈춤 배지를 누른다(배지 멈춤, B2에 섬) */
async function pausedAtSecond(page: Page) {
	const m = await openThreeFrozen(page);
	await m.t.step();
	await expectShown(page, ALL, B2, '4초 뒤');
	await pauseBadge(page).click();
	await mouseAway(page);
	await expect(resumeBadge(page)).toHaveCount(1);
	return m;
}

// ---------------------------------------------------------------------------------------------------------------
test.describe('my azit pause badge', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	for (const [id, bubbles, keepsakes, first] of [
		['three-bubbles', THREE, [], B1],
		['two-bubbles', [B1, B2], [received(2025)], B1],
		['empty-two-guides', [], [], COPY.keepsakeGuide],
		['empty-write-guide-only', [], [received(2025)], COPY.writeGuide]
	] as const) {
		test(`pause_badge_is_shown_when_the_bubble_moves_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: [...bubbles], keepsakes: [...keepsakes] });
			await expectShown(page, ALL, first);
			await expect(pauseBadge(page)).toHaveCount(1);
			await expect(pauseBadge(page)).toBeVisible();
			await expect(resumeBadge(page), '처음에는 ⏸').toHaveCount(0);
		});
	}

	test('pause_badge_is_absent_when_there_is_one_bubble', async ({ page }) => {
		await openMine(page, { bubbles: [B1], keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(editButton(page)).toHaveCount(1);
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('pause_badge_is_absent_while_my_azit_is_loading', async ({ page }) => {
		const { api } = await prepareMine(page, { bubbles: THREE, keepsakes: [] });
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		const base = api.overrides.get('GET /me/azit');
		api.on('GET /me/azit', async (call, a) => {
			await gate;
			return base?.(call, a);
		});
		await page.goto('/azit');
		await expect(myRoom(page)).toBeVisible();
		await expect(page.getByText('불러오는 중…', { exact: true })).toBeVisible();
		await expect(anyBadge(page)).toHaveCount(0);
		release();
		await expectShown(page, ALL, B1);
		await expect(pauseBadge(page), '받은 뒤에는 ⏸').toHaveCount(1);
	});

	test('pause_badge_is_absent_when_my_azit_fails_to_load', async ({ page }) => {
		const { api } = await prepareMine(page, { bubbles: THREE, keepsakes: [] });
		api.on('GET /me/azit', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/azit');
		await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('pause_button_is_a_separate_48px_button_just_left_of_the_edit_button_below_the_room', async ({ page }) => {
		// 12-21 #644: 멈춤 단추는 말풍선에서 떨어져 말풍선 편집 단추 왼쪽(같은 줄). 12-22 #677: 그 줄은 방 그림 바로 아래 방 밖
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		const box = await pauseBadge(page).boundingBox();
		const edit = await editButton(page).boundingBox();
		const room = await myRoom(page).boundingBox();
		expect(box && edit && room, '멈춤 단추·편집 단추·방 상자').toBeTruthy();
		if (!box || !edit || !room) return;
		expect(box.width, '누르는 영역 너비 48').toBeGreaterThanOrEqual(47.5);
		expect(box.height, '누르는 영역 높이 48').toBeGreaterThanOrEqual(47.5);
		expect(
			await pauseBadge(page).evaluate((el) => el.parentElement?.closest('button, [role="button"]') !== null),
			'멈춤 단추는 다른 단추 안에 있지 않다'
		).toBe(false);
		expect(box.x + box.width, '멈춤 단추는 편집 단추 왼쪽').toBeLessThanOrEqual(edit.x + 1);
		expect(box.y < edit.y + edit.height && box.y + box.height > edit.y, '두 단추는 같은 줄(세로로 겹침)').toBe(true);
		// 12-22 #677: 방 그림 밖 바로 아래 줄
		expect(box.y, '멈춤 단추는 방 그림 아래(방 밖)').toBeGreaterThanOrEqual(room.y + room.height - 1);
		// 말풍선에는 아무 단추도 붙지 않는다: 보이는 글과 멈춤 단추가 겹치지 않는다
		const c = await centerOf(page, B1);
		expect(c.y, '멈춤 단추는 말풍선보다 아래').toBeLessThan(box.y);
	});

	test('the_guide_bubble_has_nothing_on_it_and_the_room_shows_the_pause_and_edit_buttons', async ({ page }) => {
		// 12-21 #644: 안내 말풍선도 글자만(연필·멈춤 배지가 붙지 않는다). 방 바로 아래(12-22 #677)에 멈춤 단추 + 말풍선 편집 단추
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(1);
		await expect(editButton(page)).toHaveCount(1);
		const box = await pauseBadge(page).boundingBox();
		const c = await centerOf(page, COPY.keepsakeGuide);
		expect(box).toBeTruthy();
		if (!box) return;
		expect(box.y, '멈춤 단추는 안내 말풍선 위가 아니라 아래(방 바닥)').toBeGreaterThan(c.y);
	});

	test('pressing_pause_stops_on_the_shown_text_turns_to_resume_and_opens_no_sheet', async ({ page }) => {
		const { api } = await pausedAtSecond(page);
		await expect(pauseBadge(page)).toHaveCount(0);
		await expect(sheet(page), '배지는 쓰기 시트를 열지 않는다').toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expectHeld(page, ALL, B2, '배지 멈춤');
		await expect(resumeBadge(page)).toHaveCount(1);
		expect(api.callsTo(PUT_KEY)).toEqual([]);
	});

	test('pressing_resume_continues_from_the_paused_text_and_shows_it_4s_before_the_next', async ({ page }) => {
		const { t } = await openThreeFrozen(page);
		await t.step();
		await expectShown(page, ALL, B2);
		// B2가 2초 보인 뒤 멈춘다. 이어 돌 때 4초를 새로 센다(남은 2초가 아니다, planner 판단)
		await page.clock.runFor(2_000);
		await pauseBadge(page).click();
		await mouseAway(page);
		await expectHeld(page, ALL, B2, '배지 멈춤');
		await resumeBadge(page).click();
		await mouseAway(page);
		await expect(pauseBadge(page), '이어 보면 ⏸').toHaveCount(1);
		await expect(resumeBadge(page)).toHaveCount(0);
		await page.clock.runFor(3_500);
		await expectStays(page, ALL, B2, '이어 본 뒤 3.5초');
		await page.clock.runFor(900);
		await expectShown(page, ALL, B3, '이어 본 뒤 4.4초');
		await page.clock.runFor(STEP_MS);
		await expectShown(page, ALL, B1, '그다음 4초');
	});

	for (const [id, first, second] of [
		['enter-then-space', 'Enter', 'Space'],
		['space-then-enter', 'Space', 'Enter']
	] as const) {
		test(`keyboard_enter_and_space_press_the_badge_and_focus_stays_on_it_${id}`, async ({ page }) => {
			await openThreeFrozen(page);
			await pauseBadge(page).focus();
			await page.keyboard.press(first);
			await expect(resumeBadge(page)).toHaveCount(1);
			await expect(anyBadge(page), '누른 뒤 초점은 배지에').toBeFocused();
			await expect(sheet(page)).toHaveCount(0);
			await expectHeld(page, ALL, B1, '키보드로 멈춤');
			await page.keyboard.press(second);
			await expect(pauseBadge(page)).toHaveCount(1);
			await expect(anyBadge(page), '다시 누른 뒤에도 초점은 배지에').toBeFocused();
			await expect(sheet(page)).toHaveCount(0);
			// 배지의 초점은 잠깐 멈춤이 아니다(planner 판단): 초점이 배지에 있어도 돈다
			await page.clock.runFor(STEP_MS + 400);
			await expectShown(page, ALL, B2, '배지에 초점이 있어도 4초 뒤 다음');
		});
	}

	test('badge_names_carry_no_aria_pressed', async ({ page }) => {
		await openThreeFrozen(page);
		await expect(pauseBadge(page)).toHaveAccessibleName(COPY.pauseBadge);
		await expect(pauseBadge(page)).not.toHaveAttribute('aria-pressed');
		await pauseBadge(page).click();
		await expect(resumeBadge(page)).toHaveAccessibleName(COPY.resumeBadge);
		await expect(resumeBadge(page)).not.toHaveAttribute('aria-pressed');
	});

	test('pressing_the_badge_makes_no_announcement_and_has_no_live_region', async ({ page }) => {
		await openThreeFrozen(page);
		const before = await liveRegionText(page);
		await pauseBadge(page).click();
		await expect(resumeBadge(page)).toHaveCount(1);
		await expect.poll(() => liveRegionText(page), { timeout: 1_000 }).toBe(before);
		await resumeBadge(page).click();
		await expect(pauseBadge(page)).toHaveCount(1);
		await expect.poll(() => liveRegionText(page), { timeout: 1_000 }).toBe(before);
		expect(
			await liveAround(page, [COPY.pauseBadge, COPY.resumeBadge]),
			'배지와 조상에 aria-live·role=status 없음'
		).toEqual([]);
	});

	test('pressing_the_badge_sends_no_request_and_stores_nothing_on_the_device', async ({ page }) => {
		const { api } = await openThreeFrozen(page);
		const calls = api.calls.length;
		const device = await deviceState(page);
		await pauseBadge(page).click();
		await expect(resumeBadge(page)).toHaveCount(1);
		await resumeBadge(page).click();
		await expect(pauseBadge(page)).toHaveCount(1);
		await pauseBadge(page).click();
		await expect(resumeBadge(page)).toHaveCount(1);
		expect(api.calls.length, '멈춤은 요청을 보내지 않는다').toBe(calls);
		expect(await deviceState(page), '멈춤은 기기에 남지 않는다').toBe(device);
	});

	test('the_write_guide_bobs_until_the_badge_is_pressed_and_bobs_again_after_resume', async ({ page }) => {
		// 쓰기 안내만(기념품 있음): 글은 바뀌지 않고 흔들리기만 한다
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		expect(await textMotion(page, COPY.writeGuide), '안내 말풍선은 흔들린다').toBeGreaterThanOrEqual(MOVING);
		await pauseBadge(page).click();
		await mouseAway(page);
		await expect(resumeBadge(page)).toHaveCount(1);
		expect(await textMotion(page, COPY.writeGuide), '배지 멈춤이면 흔들림이 선다').toBeLessThan(STILL);
		await resumeBadge(page).click();
		await mouseAway(page);
		await expect(pauseBadge(page)).toHaveCount(1);
		expect(await textMotion(page, COPY.writeGuide), '이어 보면 다시 흔들린다').toBeGreaterThanOrEqual(MOVING);
	});

	test('the_badge_itself_does_not_bob_with_the_guide', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		expect(await boxMotion(pauseBadge(page)), '배지는 흔들리지 않는다').toBeLessThan(STILL);
	});

	test('pausing_the_two_guides_stops_both_the_text_change_and_the_bob', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await freezeClock(page);
		await new Ticker(page).step();
		await expectShown(page, ALL, COPY.writeGuide);
		await pauseBadge(page).click();
		await mouseAway(page);
		await expectHeld(page, ALL, COPY.writeGuide, '배지 멈춤');
		expect(await textMotion(page, COPY.writeGuide), '흔들림도 선다').toBeLessThan(STILL);
		await expect(sheet(page)).toHaveCount(0);
	});

	for (const id of ['close-button', 'escape', 'unchanged-save'] as const) {
		test(`while_badge_paused_opening_and_closing_the_sheet_without_saving_keeps_the_paused_text_${id}`, async ({
			page
		}) => {
			const { api } = await pausedAtSecond(page);
			await editButton(page).click();
			const s = sheet(page);
			await expect(s, '말풍선 편집 단추가 쓰기 시트를 연다').toBeVisible();
			if (id === 'close-button') await closeButton(s).click();
			if (id === 'escape') await page.keyboard.press('Escape');
			if (id === 'unchanged-save') await saveButton(s).click();
			await expect(sheet(page)).toHaveCount(0);
			await mouseAway(page);
			await expectShown(page, ALL, B2, '닫은 뒤 멈춘 글 그대로');
			await expect(resumeBadge(page), '닫은 뒤 배지 ▶').toHaveCount(1);
			await expectHeld(page, ALL, B2, '닫은 뒤');
			expect(api.callsTo(PUT_KEY)).toEqual([]);
		});
	}

	test('while_badge_paused_a_successful_save_stands_on_the_first_new_text_and_stays_paused', async ({ page }) => {
		const NEW = '새 첫 말';
		const cands = [NEW, ...ALL];
		await pausedAtSecond(page);
		await page.clock.resume();
		await editButton(page).click();
		const s = sheet(page);
		await expect(s).toBeVisible();
		await field(s, 0).fill(NEW);
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await mouseAway(page);
		await expectShown(page, cands, NEW, '저장 뒤 새 목록의 첫 글');
		await expect(resumeBadge(page), '배지 멈춤이 남는다').toHaveCount(1);
		await freezeClock(page);
		await expectHeld(page, cands, NEW, '저장 뒤');
	});

	test('while_badge_paused_saving_down_to_one_hides_the_badge_and_saving_many_again_shows_resume', async ({ page }) => {
		const AGAIN = '다시 둘째';
		const cands = [...ALL, AGAIN];
		await pausedAtSecond(page);
		await page.clock.resume();
		await editButton(page).click();
		let s = sheet(page);
		await expect(s).toBeVisible();
		await removeButton(s, 2).click();
		await removeButton(s, 1).click();
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await mouseAway(page);
		await expectShown(page, cands, B1, '하나로 저장');
		await expect(anyBadge(page), '말풍선 하나면 배지가 없다').toHaveCount(0);
		// 같은 화면에서 다시 여럿으로
		await editButton(page).click();
		s = sheet(page);
		await expect(s).toBeVisible();
		await addButton(s).click();
		await field(s, 1).fill(AGAIN);
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await mouseAway(page);
		await expectShown(page, cands, B1, '다시 여럿: 첫 글');
		await expect(resumeBadge(page), '배지 멈춤이 남아 ▶').toHaveCount(1);
		await freezeClock(page);
		await expectHeld(page, cands, B1, '다시 여럿');
	});

	test('while_badge_paused_clearing_all_stands_the_guide_on_its_first_text_without_bob', async ({ page }) => {
		await pausedAtSecond(page);
		await page.clock.resume();
		await editButton(page).click();
		const s = sheet(page);
		await expect(s).toBeVisible();
		await removeButton(s, 2).click();
		await removeButton(s, 1).click();
		await removeButton(s, 0).click();
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await mouseAway(page);
		await expectShown(page, ALL, COPY.keepsakeGuide, '모두 비운 뒤 안내 말풍선 첫 글(기념품 안내)');
		await expect(resumeBadge(page), '배지 ▶').toHaveCount(1);
		expect(await textMotion(page, COPY.keepsakeGuide), '흔들리지 않는다').toBeLessThan(STILL);
		await freezeClock(page);
		await expectHeld(page, ALL, COPY.keepsakeGuide, '모두 비운 뒤');
	});

	for (const id of ['reload', 'tab-away-and-back', 'back'] as const) {
		test(`redrawing_the_room_drops_the_badge_pause_and_rotates_from_the_first_${id}`, async ({ page }) => {
			test.skip(id !== 'reload' && !AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐: 아지트 탭이 없다');
			await pausedAtSecond(page);
			await page.clock.resume();
			if (id === 'reload') await page.reload();
			if (id === 'tab-away-and-back' || id === 'back') {
				await tabLink(page, '더보기').click();
				await expect.poll(() => new URL(page.url()).pathname).toBe('/more');
				if (id === 'back') await page.goBack();
				else await tabLink(page, '아지트').click();
			}
			await expect(myRoom(page)).toBeVisible();
			await expectShown(page, ALL, B1, '다시 그린 뒤 첫 글');
			await expect(pauseBadge(page), '다시 그리면 ⏸').toHaveCount(1);
			await freezeClock(page);
			await new Ticker(page).step();
			await expectShown(page, ALL, B2, '다시 돈다');
		});
	}

	test('a_hidden_then_visible_browser_tab_keeps_the_badge_pause', async ({ page }) => {
		await pausedAtSecond(page);
		const setHidden = (hidden: boolean) =>
			page.evaluate((h) => {
				Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
				Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
				document.dispatchEvent(new Event('visibilitychange'));
			}, hidden);
		await setHidden(true);
		await page.clock.runFor(STEP_MS * 2);
		await setHidden(false);
		await expectHeld(page, ALL, B2, '탭이 다시 보인 뒤');
		await expect(resumeBadge(page)).toHaveCount(1);
	});

	test('another_tab_of_the_same_account_keeps_rotating_when_one_tab_pauses', async ({ page, context }) => {
		await pausedAtSecond(page);
		const other = await context.newPage();
		await prepareMine(other, { bubbles: THREE, keepsakes: [] });
		await other.goto('/azit');
		await expect(myRoom(other)).toBeVisible();
		await expectShown(other, ALL, B1, '다른 탭');
		await expect(pauseBadge(other), '다른 탭은 ⏸').toHaveCount(1);
		await freezeClock(other);
		await new Ticker(other).step();
		await expectShown(other, ALL, B2, '다른 탭은 돈다');
		await expect(resumeBadge(page), '처음 탭은 그대로 ▶').toHaveCount(1);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('my azit short pause by hover and focus', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('mouse_over_my_bubble_holds_the_text_and_leaving_continues_4s_later', async ({ page }) => {
		await openThreeFrozen(page);
		// B1이 2초 보인 뒤 건다. 멈춤이 없으면 expectHeld가 틀리고, 나간 뒤 남은 2초로 세면 3.5초 확인이 틀린다
		await page.clock.runFor(2_000);
		const c = await centerOf(page, B1);
		await page.mouse.move(c.x, c.y);
		await expectHeld(page, ALL, B1, '마우스가 말풍선 위');
		await expect(pauseBadge(page), '잠깐 멈춤에는 ⏸ 그대로').toHaveCount(1);
		await mouseAway(page);
		await page.clock.runFor(3_500);
		await expectStays(page, ALL, B1, '마우스가 나간 뒤 3.5초');
		await page.clock.runFor(900);
		await expectShown(page, ALL, B2, '마우스가 나간 뒤 4.4초');
	});

	test('mouse_over_the_badge_does_not_hold_the_text', async ({ page }) => {
		await openThreeFrozen(page);
		const box = await pauseBadge(page).boundingBox();
		expect(box).toBeTruthy();
		if (!box) return;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.clock.runFor(STEP_MS + 400);
		await expectShown(page, ALL, B2, '배지 위 마우스로는 멈추지 않는다');
	});

	test('mouse_over_the_guide_holds_the_text_but_not_the_bob', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		const c = await centerOf(page, COPY.writeGuide);
		await page.mouse.move(c.x, c.y);
		expect(await textMotion(page, COPY.writeGuide), '잠깐 멈춤은 흔들림을 멈추지 않는다').toBeGreaterThanOrEqual(MOVING);
	});

	test('keyboard_focus_order_is_pause_then_edit_then_below_the_room', async ({ page, browserName }) => {
		// 12-21 #644: 머리 → 멈춤 단추 → 말풍선 편집 단추 → 방 아래. 말풍선에는 초점이 가지 않는다
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await tabTo(page, pauseBadge(page));
		await page.keyboard.press('Tab');
		await expect(editButton(page), '멈춤 단추 다음은 말풍선 편집 단추').toBeFocused();
		await page.keyboard.press('Tab');
		const at = await page.evaluate(() => {
			const el = document.activeElement;
			if (!el || el === document.body) return null;
			return el.getBoundingClientRect().top + window.scrollY;
		});
		const room = await myRoom(page).boundingBox();
		const scrollY = await page.evaluate(() => window.scrollY);
		expect(at !== null && room !== null, '편집 단추 다음 초점').toBe(true);
		if (at === null || !room) return;
		expect(at, '편집 단추 다음은 방 아래').toBeGreaterThanOrEqual(room.y + scrollY + room.height - 1);
	});

	test('my_bubble_takes_no_keyboard_focus_and_focus_on_the_two_buttons_does_not_hold_the_text', async ({
		page,
		browserName
	}) => {
		// 12-21 #644: 내 아지트 말풍선은 초점을 받지 않아 초점으로 걸리는 잠깐 멈춤이 없다. 두 단추의 초점도 잠깐 멈춤이 아니다
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openThreeFrozen(page);
		for (let i = 0; i < 30; i += 1) {
			await page.keyboard.press('Tab');
			for (const t of THREE) {
				expect(await focusHolds(page, t), `Tab ${i + 1}번째: 말풍선 "${t}"에 초점이 가지 않는다`).toBe(false);
			}
		}
		await blurAll(page);
		await expectShown(page, ALL, B1);
		await tabTo(page, editButton(page));
		await page.clock.runFor(STEP_MS + 400);
		await expectShown(page, ALL, B2, '편집 단추에 초점이 있어도 4초 뒤 다음');
	});

	test('focus_returned_after_a_touch_opened_sheet_does_not_hold_the_text', async ({ page }) => {
		await openThreeFrozen(page);
		await editButton(page).tap();
		const s = sheet(page);
		await expect(s).toBeVisible();
		await closeButton(s).tap();
		await expect(sheet(page)).toHaveCount(0);
		await expectShown(page, ALL, B1, '닫은 뒤 첫 글');
		await page.clock.runFor(STEP_MS + 400);
		await expectShown(page, ALL, B2, '터치로 닫은 뒤 돌아온 초점으로는 멈추지 않는다');
		await expect(pauseBadge(page), '시트 멈춤 뒤에도 ⏸').toHaveCount(1);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('my azit pause badge with reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('reduced_motion_has_no_pause_badge_for_many_bubbles', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(editButton(page)).toHaveCount(1);
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('reduced_motion_has_no_pause_badge_for_the_guide_and_the_guide_does_not_bob', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(editButton(page), '움직임 줄이기여도 말풍선 편집 단추는 있다').toHaveCount(1);
		await expect(anyBadge(page)).toHaveCount(0);
		expect(await textMotion(page, COPY.keepsakeGuide), '움직임 줄이기면 흔들리지 않는다').toBeLessThan(STILL);
	});
});

test.describe('my azit pause badge when reduced motion changes while viewing', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('turning_reduced_motion_on_stands_on_the_shown_text_and_off_continues_from_it', async ({ page }) => {
		const { t } = await openThreeFrozen(page);
		await t.step();
		await expectShown(page, ALL, B2);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(anyBadge(page), '켜지면 배지가 없어진다').toHaveCount(0);
		await expectHeld(page, ALL, B2, '켜진 뒤 그 글에 선다(첫 글로 돌아가지 않는다)');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await expect(pauseBadge(page), '꺼지면 ⏸').toHaveCount(1);
		await page.clock.runFor(STEP_MS + 400);
		await expectShown(page, ALL, B3, '꺼진 뒤 그 글에서 이어 돈다');
	});

	test('turning_reduced_motion_on_and_off_keeps_the_badge_pause', async ({ page }) => {
		await pausedAtSecond(page);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(anyBadge(page), '켜지면 배지가 없어진다').toHaveCount(0);
		await expectHeld(page, ALL, B2, '켜진 동안');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await expect(resumeBadge(page), '꺼지면 배지 멈춤이 남아 ▶').toHaveCount(1);
		await expectHeld(page, ALL, B2, '꺼진 뒤에도 선 채로');
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('lone keepsake guide does not bob', () => {
	test('before_the_nickname_the_lone_keepsake_guide_does_not_bob_and_has_no_badge', async ({ page, context }) => {
		await useNormalBubbleEdition(context);
		await openMine(page, { nickname: null, bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(anyBadge(page)).toHaveCount(0);
		expect(
			await textMotion(page, COPY.keepsakeGuide),
			'닉네임 짓기 전 혼자 뜬 기념품 안내는 흔들리지 않는다(PM 판단 12-20)'
		).toBeLessThan(STILL);
	});

	test('hidden_edition_the_lone_keepsake_guide_does_not_bob_and_has_no_badge', async ({ page }) => {
		await useHiddenBubbleEdition(page);
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(anyBadge(page)).toHaveCount(0);
		expect(
			await textMotion(page, COPY.keepsakeGuide),
			'숨김 판 혼자 뜬 기념품 안내는 흔들리지 않는다(PM 판단 12-20)'
		).toBeLessThan(STILL);
	});

	test('hidden_edition_with_saved_bubbles_has_no_badge', async ({ page }) => {
		await useHiddenBubbleEdition(page);
		await openMine(page, { bubbles: THREE, keepsakes: [received(2025)] });
		await expect(page.getByRole('listitem').first()).toBeVisible();
		await expect(anyBadge(page)).toHaveCount(0);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('visited azit bubble button', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('visit_room_with_many_bubbles_has_one_bubble_button_named_with_owner_and_shown_text', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await expect(visitBubbleButton(page)).toHaveCount(1);
		await expect(visitBubbleButton(page)).toHaveAccessibleName(visitBubbleName(O, V1));
		expect(await descriptionOf(visitBubbleButton(page)), 'copy 10절 설명').toBe(COPY.visitDescription);
		await expect(page.getByRole('button', { name: /말풍선/ }), '말풍선 단추는 하나').toHaveCount(1);
	});

	test('visit_bubble_button_is_not_aria_hidden_and_not_removed_from_tab_order', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		const btn = visitBubbleButton(page);
		expect(await btn.evaluate((el) => el.closest('[aria-hidden="true"]') === null), 'aria-hidden 없음').toBe(true);
		expect(await btn.getAttribute('tabindex'), 'tabindex=-1 없음').not.toBe('-1');
	});

	test('visit_bubble_button_is_reached_with_tab', async ({ page, browserName }) => {
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await tabTo(page, visitBubbleButton(page));
		await expect(visitBubbleButton(page)).toBeFocused();
	});

	for (const how of ['click', 'enter', 'space'] as const) {
		test(`pressing_the_visit_bubble_shows_the_next_and_stops_rotation_${how}`, async ({ page }) => {
			const { api } = await openVisit(page, VTHREE);
			await expectShown(page, VALL, V1);
			await freezeClock(page);
			const btn = visitBubbleButton(page);
			if (how === 'click') {
				const c = await centerOf(page, V1);
				await page.mouse.click(c.x, c.y);
				await mouseAway(page);
			} else {
				await btn.focus();
				await page.keyboard.press(how === 'enter' ? 'Enter' : 'Space');
			}
			await expectShown(page, VALL, V2, '누른 뒤 다음 말풍선');
			await expect(btn).toHaveAccessibleName(visitBubbleName(O, V2));
			await blurAll(page);
			await expectHeld(page, VALL, V2, '누른 뒤, 초점·마우스 없음');
			await expect(sheet(page)).toHaveCount(0);
			expect(api.calls.filter((c) => c.method === 'PUT')).toEqual([]);
		});
	}

	test('keyboard_presses_walk_through_all_bubbles_and_loop_to_the_first', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await freezeClock(page);
		const btn = visitBubbleButton(page);
		await btn.focus();
		for (const next of [V2, V3, V1]) {
			await page.keyboard.press('Enter');
			await expectShown(page, VALL, next);
			await expect(btn).toHaveAccessibleName(visitBubbleName(O, next));
		}
	});

	test('visit_room_has_no_pause_badge_and_no_new_button', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await expect(anyBadge(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(0);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: /멈추|이어 보기|다시 돌리기|재생|일시/ })).toHaveCount(0);
	});

	test('visit_screen_reader_reads_only_the_shown_text_through_the_button_and_no_old_hidden_text', async ({ page }) => {
		const counts = async () => {
			const spoken = await spokenText(page);
			return VTHREE.map((b) => occurrences(spoken, b));
		};
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await freezeClock(page);
		await expect
			.poll(counts, { message: '보이는 글만 한 번 읽고 나머지는 읽지 않는다(모든 글을 읽던 숨은 글 없음)' })
			.toEqual([1, 0, 0]);
		await visitBubbleButton(page).focus();
		await page.keyboard.press('Enter');
		await expectShown(page, VALL, V2);
		await expect.poll(counts, { message: '누른 뒤에는 다음 글만' }).toEqual([0, 1, 0]);
	});

	test('visit_bubble_name_follows_rotation_when_not_focused', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await freezeClock(page);
		await new Ticker(page).step();
		await expectShown(page, VALL, V2);
		await expect(visitBubbleButton(page)).toHaveAccessibleName(visitBubbleName(O, V2));
	});

	test('keyboard_focus_on_the_visit_bubble_holds_text_and_name_and_leaving_continues_4s_later', async ({
		page,
		browserName
	}) => {
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await freezeClock(page);
		// V1이 2초 보인 뒤 건다. 멈춤이 없으면 expectHeld가 틀리고, 나간 뒤 남은 2초로 세면 3.5초 확인이 틀린다
		await page.clock.runFor(2_000);
		await tabTo(page, visitBubbleButton(page));
		await expectHeld(page, VALL, V1, '초점이 있는 동안');
		await expect(visitBubbleButton(page), '초점 동안 이름이 저절로 바뀌지 않는다').toHaveAccessibleName(
			visitBubbleName(O, V1)
		);
		await page.keyboard.press('Tab');
		await expect(visitBubbleButton(page)).not.toBeFocused();
		await page.clock.runFor(3_500);
		await expectStays(page, VALL, V1, '초점이 나간 뒤 3.5초');
		await page.clock.runFor(900);
		await expectShown(page, VALL, V2, '초점이 나간 뒤 4.4초');
	});

	test('mouse_over_the_visit_bubble_holds_the_text_and_leaving_continues', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await freezeClock(page);
		// V1이 2초 보인 뒤 건다. 멈춤이 없으면 expectHeld가 틀리고, 나간 뒤 남은 2초로 세면 3.5초 확인이 틀린다
		await page.clock.runFor(2_000);
		const c = await centerOf(page, V1);
		await page.mouse.move(c.x, c.y);
		await expectHeld(page, VALL, V1, '마우스가 말풍선 위');
		await mouseAway(page);
		await page.clock.runFor(3_500);
		await expectStays(page, VALL, V1, '마우스가 나간 뒤 3.5초');
		await page.clock.runFor(900);
		await expectShown(page, VALL, V2, '마우스가 나간 뒤 4.4초');
	});

	test('visit_room_with_one_bubble_has_no_button_no_focus_and_reads_it_once', async ({ page, browserName }) => {
		await openVisit(page, [V1]);
		await expectShown(page, VALL, V1);
		await expect(page.getByRole('button', { name: /말풍선/ }), '하나면 단추가 아니다').toHaveCount(0);
		expect(occurrences(await spokenText(page), V1), '글로 한 번 읽는다').toBe(1);
		// WebKit은 Tab이 단추를 건너뛰어 초점 검사가 뜻이 없다(WEBKIT_TAB)
		if (browserName === 'webkit') return;
		for (let i = 0; i < 30; i += 1) {
			await page.keyboard.press('Tab');
			expect(await focusHolds(page, V1), `Tab ${i + 1}번째: 말풍선에 초점이 가지 않는다`).toBe(false);
		}
	});

	test('pressing_the_visit_bubble_makes_no_announcement_and_it_has_no_live_ancestor', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		const before = await liveRegionText(page);
		await visitBubbleButton(page).focus();
		await page.keyboard.press('Enter');
		await expectShown(page, VALL, V2);
		await expect.poll(() => liveRegionText(page), { timeout: 1_000 }).toBe(before);
		expect(
			await visitBubbleButton(page).evaluate((el) => {
				for (let n: Element | null = el; n; n = n.parentElement) {
					const live = n.getAttribute('aria-live');
					const role = n.getAttribute('role') ?? '';
					if ((live !== null && live !== 'off') || ['status', 'log', 'alert', 'marquee', 'timer'].includes(role)) return true;
				}
				return false;
			}),
			'말풍선 단추와 조상에 aria-live·role=status 없음'
		).toBe(false);
	});

	test('reopening_the_visit_room_after_a_keyboard_press_rotates_again', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await visitBubbleButton(page).focus();
		await page.keyboard.press('Enter');
		await expectShown(page, VALL, V2);
		await page.goto(roomPath(O));
		await expectShown(page, VALL, V1, '다시 열면 첫 글');
		await freezeClock(page);
		await new Ticker(page).step();
		await expectShown(page, VALL, V2, '다시 저절로 돈다');
	});
});

test.describe('visited azit bubble button with reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('reduced_motion_visit_bubble_is_still_a_button_and_enter_shows_the_next', async ({ page }) => {
		await openVisit(page, VTHREE);
		await expectShown(page, VALL, V1);
		await expect(visitBubbleButton(page)).toHaveCount(1);
		await visitBubbleButton(page).focus();
		await page.keyboard.press('Enter');
		await expectShown(page, VALL, V2, '움직임 줄이기에서도 바로 다음');
		await expect(visitBubbleButton(page)).toHaveAccessibleName(visitBubbleName(O, V2));
	});
});
