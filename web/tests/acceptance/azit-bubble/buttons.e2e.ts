// 내 아지트 말풍선 단추 자리(12-21 대표 #644 2차 B): 말풍선은 글자만, 방 바닥 오른쪽 아래에 멈춤 단추("멈추기"/"이어 보기") +
// 말풍선 편집 단추("말풍선 편집"). 남의 방은 그대로(❓Q11-644b 기본값 A). 내 말풍선은 마우스·손가락으로 누르면 쓰기 시트,
// 키보드 초점은 받지 않는다(❓Q11-644c 기본값 A).
// 명세: docs/design/flows/11-azit-diary.md "말풍선 단추 자리 (12-21 #644)"(항목 표, 말풍선(내 아지트) 표, 키보드와 초점 1–5,
// 멈춤 단추 글자, 경계(#644)), "보이는 곳" 내 아지트 방 줄, 분기표 머리말, "멈춤 (#593)" 멈춤 배지 표(12-21 덮은 줄),
// "입력 수단별" 내 아지트 칸, "쓰기 시트" 들어오는 길, requirements/azit.md "내 아지트 말풍선 단추 자리".
// 멈춤의 뜻(배지 멈춤·다시 도는 때)은 pause.e2e.ts가 본다. 이 파일은 자리·모양·이름·초점·보이는 조건만 본다.
import { expect, test, type Locator } from '@playwright/test';
import { received } from '../azit-tab/fake-api';
import { keepsakeImg, keepsakeItems } from '../azit-tab/helpers';
import { COPY, STEP_MS } from './copy';
import { useHiddenBubbleEdition, useNormalBubbleEdition } from './hidden-edition';
import {
	anyBadge,
	bubbleCenter,
	boxMotion,
	clickBubble,
	closeButton,
	editButton,
	expectShown,
	field,
	fieldValues,
	fields,
	freezeClock,
	myRoom,
	oldBubbleButton,
	openMine,
	openVisit,
	pauseBadge,
	prepareMine,
	removeButton,
	resumeBadge,
	saveButton,
	sheet,
	shownTexts,
	spokenText,
	occurrences,
	tabTo
} from './world';
import { LOADING_SPOKEN, spokenHas } from '../feedback-714/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const B1 = '오늘은 뜨개 하는 날';
const B2 = '귤 까먹는 중';
const B3 = '놀러 와 줘서 고마워';
const THREE = [B1, B2, B3];
const GUIDES = [COPY.keepsakeGuide, COPY.writeGuide];
const ALL = [...THREE, ...GUIDES];

const WEBKIT_TAB =
	'WebKit은 기본 설정에서 Tab이 단추를 건너뛴다(Safari "Tab으로 각 항목 강조" 꺼짐). 키보드 Tab 순서는 Chromium에서 본다';

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(l: Locator, what: string): Promise<Box> {
	const b = await l.boundingBox();
	if (!b) throw new Error(`${what} 상자가 없다`);
	return b;
}

/**
 * 자리가 멈춘 뒤의 상자(12-22 #677). 단추 줄이 방 아래 흐름 안에 와서 위쪽 배치(글꼴, 방 그림, 시트 닫힘 전환)가 끝나기 전에
 * 재면 몇 px 다르게 나온다. 글꼴 준비 뒤 150ms 사이로 두 번 잰 값이 같을 때까지 기다린다(3초).
 * 실제로 자리가 옮겨진 경우는 멈춘 값끼리 비교하므로 그대로 잡힌다.
 */
async function settledBoxOf(l: Locator, what: string): Promise<Box> {
	await l.page().evaluate(() => document.fonts.ready.then(() => undefined));
	let prev = await boxOf(l, what);
	for (let i = 0; i < 20; i++) {
		await l.page().waitForTimeout(150);
		const now = await boxOf(l, what);
		if (Math.abs(now.x - prev.x) < 0.5 && Math.abs(now.y - prev.y) < 0.5) return now;
		prev = now;
	}
	throw new Error(`${what} 자리가 3초 안에 멈추지 않는다`);
}

const overlaps = (a: Box, b: Box) =>
	a.x < b.x + b.width - 0.5 && a.x + a.width > b.x + 0.5 && a.y < b.y + b.height - 0.5 && a.y + a.height > b.y + 0.5;

/**
 * 12-22 #677(PM 기본값): 두 단추는 방 그림 바로 아래, 방 밖 한 줄, 오른쪽 맞춤(멈추기 왼쪽, 말풍선 편집 오른쪽, 사이 8px),
 * 방과 시작하기 카드(또는 목록) 사이. 허용 오차(test-designer 판단): 방 아래와의 틈 24 이하, 오른쪽 끝은 방 오른쪽 끝에서
 * 안쪽 24(화면 여백) 안, 두 단추 사이 0–16.
 */
const RIGHT_SLACK = 24;
const BELOW_GAP = 24;
function rowProblems(room: Box, edit: Box, pause: Box | null): string[] {
	const out: string[] = [];
	const roomBottom = room.y + room.height;
	const roomRight = room.x + room.width;
	const both: [Box, string][] = [[edit, '편집 단추']];
	if (pause) both.push([pause, '멈춤 단추']);
	for (const [b, what] of both) {
		if (b.y < roomBottom - 1) out.push(`${what} 위쪽 ${b.y.toFixed(1)}이 방 아래쪽 ${roomBottom.toFixed(1)}보다 위(방 안)`);
		if (b.y - roomBottom > BELOW_GAP) out.push(`${what}가 방 바로 아래가 아님(틈 ${(b.y - roomBottom).toFixed(1)})`);
	}
	const editRight = edit.x + edit.width;
	if (editRight > roomRight + 1 || editRight < roomRight - RIGHT_SLACK)
		out.push(`편집 단추 오른쪽 끝 ${editRight.toFixed(1)}이 방 오른쪽 끝 ${roomRight.toFixed(1)}과 맞지 않음`);
	if (pause) {
		if (!(pause.y < edit.y + edit.height && pause.y + pause.height > edit.y)) out.push('두 단추가 같은 줄이 아님');
		const gap = edit.x - (pause.x + pause.width);
		if (gap < -1 || gap > 16) out.push(`멈춤 단추가 편집 단추 바로 왼쪽이 아님(사이 ${gap.toFixed(1)})`);
	}
	return out;
}

/** 지금 초점을 가진 요소가 이 단추다 */
const isFocused = (l: Locator) => l.evaluate((el) => el === document.activeElement);

/** 단추 안에 이름 있는 그림이 없고(아이콘은 aria-hidden 장식) 보이는 글자가 이것을 품는다 */
async function expectIconAndText(button: Locator, visible: string): Promise<void> {
	await expect(button.getByRole('img'), '아이콘은 장식(aria-hidden)').toHaveCount(0);
	const text = (await button.innerText()).replace(/\s+/g, ' ').trim();
	expect(text, '보이는 글자').toContain(visible);
}

// ---------------------------------------------------------------------------------------------------------------
test.describe('bubble edit button and pause button (12-21 #644)', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	for (const [id, bubbles, keepsakes, first] of [
		['empty-no-keepsakes', [], [], COPY.keepsakeGuide],
		['empty-with-keepsakes', [], [received(2025)], COPY.writeGuide],
		['one-bubble', [B1], [], B1],
		['three-bubbles', THREE, [received(2025)], B1]
	] as const) {
		test(`edit_button_is_in_my_room_whatever_the_list_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: [...bubbles], keepsakes: [...keepsakes] });
			await expectShown(page, ALL, first);
			await expect(editButton(page)).toHaveCount(1);
			await expect(editButton(page)).toBeVisible();
			await expect(oldBubbleButton(page), '옛 말풍선 단추 없음').toHaveCount(0);
		});
	}

	test('edit_button_shows_a_pencil_icon_and_the_visible_text_bubble_edit_and_is_named_exactly_that', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(editButton(page)).toHaveAccessibleName(COPY.editBubble);
		await expectIconAndText(editButton(page), COPY.editBubble);
	});

	test('pause_button_shows_stop_text_while_moving_and_resume_text_when_paused_and_its_name_carries_the_text', async ({
		page
	}) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(pauseBadge(page)).toHaveAccessibleName(COPY.pauseBadge);
		await expectIconAndText(pauseBadge(page), COPY.pauseText);
		expect(COPY.pauseBadge, '이름이 보이는 글자를 품는다(WCAG 2.5.3)').toContain(COPY.pauseText);
		await pauseBadge(page).click();
		await page.mouse.move(1, 1);
		await expect(resumeBadge(page)).toHaveAccessibleName(COPY.resumeBadge);
		await expectIconAndText(resumeBadge(page), COPY.resumeText);
		expect((await resumeBadge(page).innerText()).includes(COPY.pauseText), '▶일 때 "정지" 글자가 없다').toBe(false);
		expect(COPY.resumeBadge).toContain(COPY.resumeText);
	});

	test('edit_button_and_pause_button_are_at_least_48px_square', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		for (const [b, what] of [
			[editButton(page), '말풍선 편집'],
			[pauseBadge(page), '멈춤']
		] as const) {
			const box = await boxOf(b, what);
			expect(box.width, `${what} 단추 너비`).toBeGreaterThanOrEqual(47.5);
			expect(box.height, `${what} 단추 높이`).toBeGreaterThanOrEqual(47.5);
		}
	});

	test('both_buttons_sit_in_one_row_right_below_the_room_outside_it_right_aligned_with_pause_on_the_left', async ({ page }) => {
		// 12-22 대표 #677 "멈추기와 말풍선 편집 버튼을 아지트 섹션의 아래로": 방 그림 밖 바로 아래 한 줄
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		const room = await boxOf(myRoom(page), '방');
		const edit = await boxOf(editButton(page), '편집 단추');
		const pause = await boxOf(pauseBadge(page), '멈춤 단추');
		expect(rowProblems(room, edit, pause)).toEqual([]);
	});

	test('the_button_row_is_between_the_room_and_the_start_cards', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		const edit = await boxOf(editButton(page), '편집 단추');
		const pause = await boxOf(pauseBadge(page), '멈춤 단추');
		const card = await boxOf(page.getByRole('link', { name: '새 시즌 만들기', exact: true }), '첫 시작하기 카드');
		for (const [b, what] of [
			[edit, '편집 단추'],
			[pause, '멈춤 단추']
		] as const) {
			expect(b.y + b.height, `${what}는 시작하기 카드보다 위`).toBeLessThanOrEqual(card.y + 1);
		}
	});

	test('with_one_bubble_the_edit_button_alone_keeps_the_right_end_below_the_room', async ({ page }) => {
		await openMine(page, { bubbles: [B1], keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(anyBadge(page)).toHaveCount(0);
		const room = await boxOf(myRoom(page), '방');
		const edit = await boxOf(editButton(page), '편집 단추');
		expect(rowProblems(room, edit, null)).toEqual([]);
	});

	test('my_bubble_has_no_button_on_it_and_neither_button_sits_on_the_bubble', async ({ page }) => {
		// 12-21 #644: 말풍선은 글자만. 연필 원 배지·멈춤 배지가 말풍선에 붙지 않는다
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(oldBubbleButton(page)).toHaveCount(0);
		const [shown] = await shownTexts(page, [B1]);
		if (!shown) throw new Error('말풍선이 보이지 않는다');
		for (const [b, what] of [
			[editButton(page), '편집 단추'],
			[pauseBadge(page), '멈춤 단추']
		] as const) {
			expect(overlaps(await boxOf(b, what), shown.box), `${what}가 말풍선 글과 겹치지 않는다`).toBe(false);
		}
		// 말풍선 글을 품은 단추가 없다(말풍선이 단추 안에 있지 않다)
		expect(
			await page.evaluate((t) => {
				const el = Array.from(document.querySelectorAll('body *')).find(
					(n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim() === t && n.children.length === 0
				);
				return el ? el.closest('button, [role="button"], a[href]') !== null : null;
			}, B1),
			'말풍선 글이 단추·링크 안에 있지 않다'
		).toBe(false);
	});

	test('mouse_pressing_the_edit_button_opens_the_write_sheet_with_the_saved_fields', async ({ page }) => {
		const { api } = await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await editButton(page).click();
		const s = sheet(page);
		await expect(s).toBeVisible();
		expect(await fieldValues(s)).toEqual(THREE);
		expect(api.callsTo('PUT /me/azit/bubbles'), '여는 것만으로 저장하지 않는다').toEqual([]);
	});

	for (const key of ['Enter', 'Space'] as const) {
		test(`keyboard_${key.toLowerCase()}_on_the_edit_button_opens_the_sheet_with_one_empty_focused_field_in_an_empty_azit`, async ({
			page
		}) => {
			await openMine(page, { bubbles: [], keepsakes: [] });
			await expectShown(page, ALL, COPY.keepsakeGuide);
			await editButton(page).focus();
			await page.keyboard.press(key);
			const s = sheet(page);
			await expect(s).toBeVisible();
			await expect(fields(s)).toHaveCount(1);
			await expect(field(s, 0)).toHaveValue('');
			await expect(field(s, 0), '시트를 열면 초점은 첫 칸').toBeFocused();
		});
	}

	test('pressing_the_edit_button_while_badge_paused_keeps_the_pause_and_the_pause_button_never_opens_the_sheet', async ({
		page
	}) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await pauseBadge(page).click();
		await page.mouse.move(1, 1);
		await expect(sheet(page), '멈춤 단추는 쓰기 시트를 열지 않는다').toHaveCount(0);
		await editButton(page).click();
		await expect(sheet(page)).toBeVisible();
		await closeButton(sheet(page)).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(resumeBadge(page), '편집 단추는 배지 멈춤을 바꾸지 않는다').toHaveCount(1);
	});

	test('mouse_over_the_edit_button_does_not_hold_the_text', async ({ page }) => {
		// 두 단추의 마우스는 잠깐 멈춤이 아니다(flows "말풍선(내 아지트)" 잠깐 멈춤 줄)
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		const box = await boxOf(editButton(page), '편집 단추');
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.clock.runFor(STEP_MS + 400);
		await expectShown(page, ALL, B2, '편집 단추 위 마우스로는 멈추지 않는다');
	});

	test('the_edit_button_does_not_bob_with_the_guide', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		expect(await boxMotion(editButton(page)), '편집 단추는 흔들리지 않는다').toBeLessThan(0.5);
	});

	test('my_bubble_is_read_as_its_text_once_not_through_a_button_name', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		const spoken = await spokenText(page);
		expect(occurrences(spoken, B1), '보이는 글을 글로 한 번 읽는다').toBe(1);
		expect(spoken, '옛 단추 이름을 읽지 않는다').not.toContain(COPY.oldEditButtonPrefix);
	});

	test('the_guide_is_read_as_text_and_no_write_bubble_button_name_is_spoken', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		const spoken = await spokenText(page);
		expect(occurrences(spoken, COPY.writeGuide), '안내 글을 글로 읽는다').toBeGreaterThanOrEqual(1);
		await expect(page.getByRole('button', { name: COPY.oldGuideButton, exact: true })).toHaveCount(0);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('bubble buttons are absent (12-21 #644)', () => {
	test('both_buttons_are_absent_while_my_azit_is_loading', async ({ page, context }) => {
		await useNormalBubbleEdition(context);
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
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중(#714 R1: 화면 읽기 글)' }).toBe(true);
		await expect(editButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(0);
		release();
		await expectShown(page, ALL, B1);
		await expect(editButton(page), '받은 뒤에는 편집 단추').toHaveCount(1);
	});

	test('both_buttons_are_absent_when_my_azit_fails_to_load', async ({ page, context }) => {
		await useNormalBubbleEdition(context);
		const { api } = await prepareMine(page, { bubbles: THREE, keepsakes: [] });
		api.on('GET /me/azit', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/azit');
		await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
		await expect(editButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('both_buttons_are_absent_before_the_nickname', async ({ page, context }) => {
		await useNormalBubbleEdition(context);
		await openMine(page, { nickname: null, bubbles: [], keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(editButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('both_buttons_are_absent_in_the_hidden_edition', async ({ page }) => {
		await useHiddenBubbleEdition(page);
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, COPY.keepsakeGuide);
		await expect(editButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(0);
	});

	test('the_visited_room_has_neither_button_and_its_bubble_button_stays_as_before', async ({ page, context }) => {
		// ❓Q11-644b 기본값 A: 남의 방은 12-20 안 B 그대로(멈춤 단추 없음, 말풍선 여럿이면 말풍선이 단추)
		await useNormalBubbleEdition(context);
		await openVisit(page, ['가람의 첫 말', '겨울엔 붕어빵']);
		await expectShown(page, ['가람의 첫 말', '겨울엔 붕어빵'], '가람의 첫 말');
		await expect(editButton(page)).toHaveCount(0);
		await expect(anyBadge(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: /^가람의 말풍선\. 지금 / })).toHaveCount(1);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('bubble buttons with reduced motion (12-21 #644)', () => {
	test.use({ reducedMotion: 'reduce' });
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	for (const [id, bubbles] of [
		['empty', []],
		['three', THREE]
	] as const) {
		test(`reduced_motion_shows_only_the_edit_button_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: [...bubbles], keepsakes: [] });
			await expectShown(page, ALL, bubbles.length === 0 ? COPY.keepsakeGuide : B1);
			await expect(editButton(page)).toHaveCount(1);
			await expect(anyBadge(page)).toHaveCount(0);
		});
	}
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('edit button stays put (12-21 #644)', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('edit_button_does_not_move_when_the_pause_button_goes_away_and_comes_back_with_reduced_motion', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await expect(pauseBadge(page)).toHaveCount(1);
		const before = await settledBoxOf(editButton(page), '편집 단추');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(anyBadge(page)).toHaveCount(0);
		const without = await settledBoxOf(editButton(page), '편집 단추');
		expect(Math.abs(without.x - before.x), '가로 자리 그대로').toBeLessThan(1);
		expect(Math.abs(without.y - before.y), '세로 자리 그대로').toBeLessThan(1);
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await expect(pauseBadge(page)).toHaveCount(1);
		const again = await settledBoxOf(editButton(page), '편집 단추');
		expect(Math.abs(again.x - before.x)).toBeLessThan(1);
		expect(Math.abs(again.y - before.y)).toBeLessThan(1);
	});

	test('edit_button_does_not_move_when_saving_down_to_one_bubble_removes_the_pause_button', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		const before = await settledBoxOf(editButton(page), '편집 단추');
		await editButton(page).click();
		const s = sheet(page);
		await expect(s).toBeVisible();
		await removeButton(s, 2).click();
		await removeButton(s, 1).click();
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(anyBadge(page), '하나면 멈춤 단추가 없다').toHaveCount(0);
		const after = await settledBoxOf(editButton(page), '편집 단추');
		expect(Math.abs(after.x - before.x)).toBeLessThan(1);
		expect(Math.abs(after.y - before.y)).toBeLessThan(1);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('focus around the bubble buttons (12-21 #644)', () => {
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	for (const how of ['close-button', 'escape'] as const) {
		test(`closing_the_sheet_opened_from_the_edit_button_returns_focus_to_the_edit_button_${how}`, async ({ page }) => {
			await openMine(page, { bubbles: THREE, keepsakes: [] });
			await expectShown(page, ALL, B1);
			await editButton(page).focus();
			await page.keyboard.press('Enter');
			const s = sheet(page);
			await expect(s).toBeVisible();
			if (how === 'close-button') await closeButton(s).click();
			else await page.keyboard.press('Escape');
			await expect(sheet(page)).toHaveCount(0);
			await expect(editButton(page)).toBeFocused();
		});
	}

	test('closing_the_sheet_opened_by_clicking_the_bubble_returns_focus_to_the_edit_button', async ({ page }) => {
		// 말풍선은 초점을 받지 않으므로 돌아갈 곳은 말풍선 편집 단추(flows 키보드와 초점 4)
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await clickBubble(page, B1);
		const s = sheet(page);
		await expect(s).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toHaveCount(0);
		await expect(editButton(page)).toBeFocused();
	});

	test('saving_the_sheet_returns_focus_to_the_edit_button', async ({ page }) => {
		await openMine(page, { bubbles: [B1], keepsakes: [] });
		await expectShown(page, ALL, B1);
		await editButton(page).click();
		const s = sheet(page);
		await expect(s).toBeVisible();
		await field(s, 0).fill('바꾼 말');
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(editButton(page)).toBeFocused();
	});

	test('when_the_focused_pause_button_goes_away_focus_moves_to_the_edit_button', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await pauseBadge(page).focus();
		expect(await isFocused(pauseBadge(page))).toBe(true);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(anyBadge(page)).toHaveCount(0);
		await expect(editButton(page), '초점이 문서 맨 앞으로 튀지 않고 편집 단추로').toBeFocused();
	});

	test('tab_from_the_page_start_reaches_the_pause_button_before_the_edit_button_and_never_the_bubble', async ({
		page,
		browserName
	}) => {
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await freezeClock(page);
		await tabTo(page, pauseBadge(page));
		await page.keyboard.press('Tab');
		await expect(editButton(page)).toBeFocused();
		const focusedText = await page.evaluate(() => (document.activeElement?.textContent ?? '').replace(/\s+/g, ' '));
		for (const t of THREE) expect(focusedText.includes(t), '초점 요소가 말풍선 글을 품지 않는다').toBe(false);
	});
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('touch on my bubble (❓Q11-644c default A)', () => {
	test.use({ hasTouch: true });
	test.beforeEach(async ({ context }) => {
		await useNormalBubbleEdition(context);
	});

	test('tapping_my_bubble_opens_the_write_sheet', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		const c = await bubbleCenter(page, B1);
		await page.touchscreen.tap(c.x, c.y);
		await expect(sheet(page)).toBeVisible();
		expect(await fieldValues(sheet(page))).toEqual(THREE);
	});

	test('tapping_the_guide_opens_the_write_sheet_with_one_empty_field', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, ALL, COPY.writeGuide);
		const c = await bubbleCenter(page, COPY.writeGuide);
		await page.touchscreen.tap(c.x, c.y);
		await expect(sheet(page)).toBeVisible();
		await expect(fields(sheet(page))).toHaveCount(1);
	});

	test('tapping_the_pause_button_pauses_without_opening_the_sheet', async ({ page }) => {
		await openMine(page, { bubbles: THREE, keepsakes: [] });
		await expectShown(page, ALL, B1);
		await pauseBadge(page).tap();
		await expect(resumeBadge(page)).toHaveCount(1);
		await expect(sheet(page)).toHaveCount(0);
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 12-22 #677: 390·375·360×640·1280 모두 두 단추가 방 그림 바로 아래 방 밖 한 줄, 오른쪽 맞춤, 방 아래 목록보다 위
// (1280은 가운데 칸 480 안의 방). 방 밖이라 사람 아이콘·말풍선·기념품과 겹칠 수 없다.
for (const [id, viewport] of [
	['w390', { width: 390, height: 844 }],
	['w375', { width: 375, height: 667 }],
	['w360x640', { width: 360, height: 640 }],
	['w1280', { width: 1280, height: 800 }]
] as const) {
	test.describe(`bubble buttons layout ${id}`, () => {
		test.use({ viewport });
		test.beforeEach(async ({ context }) => {
			await useNormalBubbleEdition(context);
		});

		test(`both_buttons_sit_in_one_row_right_below_the_room_above_the_list_and_overlap_nothing_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: THREE, keepsakes: [received(2025)] });
			await expectShown(page, ALL, B1);
			await expect(keepsakeImg(page, 2025)).toBeVisible();
			const room = await boxOf(myRoom(page), '방');
			const edit = await boxOf(editButton(page), '편집 단추');
			const pause = await boxOf(pauseBadge(page), '멈춤 단추');
			expect(rowProblems(room, edit, pause)).toEqual([]);
			expect(overlaps(edit, pause), '두 단추가 서로 겹치지 않는다').toBe(false);
			expect(edit.x + edit.width, '화면 안').toBeLessThanOrEqual(viewport.width + 0.5);
			const item = await boxOf(keepsakeItems(page).first(), '첫 기념품 항목');
			for (const [b, what] of [
				[edit, '편집 단추'],
				[pause, '멈춤 단추']
			] as const) {
				expect(b.y + b.height, `${what}는 방 아래 목록보다 위`).toBeLessThanOrEqual(item.y + 1);
			}
		});

		test(`the_two_buttons_are_really_visible_and_pressable_${id}`, async ({ page }) => {
			await openMine(page, { bubbles: THREE, keepsakes: [received(2025)] });
			await expectShown(page, ALL, B1);
			for (const b of [editButton(page), pauseBadge(page)]) {
				const box = await boxOf(b, '단추');
				expect(
					await b.evaluate(
						(el, [x, y]) => {
							const h = document.elementFromPoint(x, y);
							return h !== null && (h === el || el.contains(h));
						},
						[box.x + box.width / 2, box.y + box.height / 2] as const
					),
					'단추 가운데를 다른 것이 덮지 않는다'
				).toBe(true);
			}
		});
	});
}
