// 트리 키보드 초점 표시(#691): 대표 12-22 "네모박스 없애줘"의 네모는 트리 버튼의 키보드 초점 테두리였다(tree-edge.md "네모의 정체").
// 초점 표시를 없애지 않고 모양을 바꾼다(WCAG 2.4.7): 키보드 초점이면 트리 모양을 따라 노랑 + 바깥 남색 받침, 깜빡이지 않음
// (tree-pulse.md "접근성" 키보드 초점, tree-edge.md "상태 나누기"). 12-22 #714 R2: 마당에는 반짝 쉼이 없다(공개일 연출에서만). 초점 선만 남는다.
// 터치로 시트를 닫으면 표시 없음(tree-edge.md "구현 제안" 3). 고대비(forced-colors)에서는 네모 outline을 그대로 둔다(tree-edge.md).
import { expect, test, type Page } from '@playwright/test';
import { installClock } from '../clock';
import { installApi } from '../flow-02/fake-api';
import { YARD_PATH, questionSheet, tree } from '../flow-02/helpers';
import {
	GOLD,
	GOLD_TOL,
	NAVY_BACK,
	RING_MIN,
	colorCount,
	cornerChange,
	freezeClock,
	makeRingMask,
	newColorCount,
	ringShare,
	runUntilVisible,
	shoot,
	treeClip,
	type TreeClip
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
test.describe.configure({ timeout: 90_000 });

const OTHERS = ['몽글', '눈오리', '가람'];
const sheetClose = (p: Page) => questionSheet(p).getByRole('button', { name: '닫기', exact: true });

const isFocused = (p: Page) => tree(p).evaluate((el) => el === document.activeElement);
const isFocusVisible = (p: Page) => tree(p).evaluate((el) => el.matches(':focus-visible'));

/** 키보드로 트리에 초점을 준다: Tab으로 닿으면 그대로, 닿지 않으면(WebKit은 Tab이 버튼을 건너뛸 수 있다) 키를 누른 뒤 초점을 옮긴다 */
async function focusTreeByKeyboard(page: Page): Promise<void> {
	for (let i = 0; i < 25; i += 1) {
		await page.keyboard.press('Tab');
		if (await isFocused(page)) break;
	}
	if (!(await isFocused(page))) {
		await page.keyboard.press('Shift');
		await tree(page).focus();
	}
	expect(await isFocused(page), '트리에 초점').toBe(true);
	expect(await isFocusVisible(page), '키보드 초점(:focus-visible)').toBe(true);
}

/**
 * 답이 있는 사람(반짝 쉼 없음)의 마당. 첫 진입 안내(2.5초)가 지난 뒤의 사진을 'ref'로 둔다.
 * still: "정지"를 눌러 마당을 세운 뒤 찍는다. #765부터 공개 전 마당에 눈이 내려, 버튼 상자 귀퉁이를 지나는 눈송이가 달라진 픽셀로 세어진다.
 */
async function answeredYard(page: Page, { still = false } = {}): Promise<TreeClip> {
	await installApi(page, { others: OTHERS, mine: [{ question: 0, body: '뜨개질' }] });
	await installClock(page);
	await freezeClock(page);
	await page.goto(YARD_PATH);
	await runUntilVisible(page, tree(page));
	await page.clock.runFor(3_000);
	if (still) {
		await page.getByRole('button', { name: '정지', exact: true }).click();
		await expect(page.getByRole('button', { name: '재생', exact: true })).toBeVisible();
	}
	const clip = await treeClip(tree(page));
	await shoot(page, clip, 'ref');
	return clip;
}

test.describe('keyboard focus on the tree (WCAG 2.4.7, tree-edge.md)', () => {
	test('keyboard_focus_on_the_tree_shows_a_tree_shaped_gold_ring_with_a_navy_backing_and_no_box', async ({ page }) => {
		const clip = await answeredYard(page, { still: true });
		await focusTreeByKeyboard(page);
		await page.clock.runFor(100);
		await shoot(page, clip, 'focus');
		// 초점 표시가 있다(없애지 않았다): 노랑이 트리 둘레에 생긴다
		expect(await newColorCount(page, 'focus', 'ref', GOLD, GOLD_TOL), '노란 초점 선').toBeGreaterThanOrEqual(RING_MIN);
		// 두 색: 바깥 남색 받침 #1B1530(눈밭·능선에서도 3:1)
		expect(await newColorCount(page, 'focus', 'ref', NAVY_BACK, 10), '남색 받침').toBeGreaterThanOrEqual(RING_MIN / 3);
		// 네모가 아니다: 버튼 상자 귀퉁이는 그대로
		expect(await cornerChange(page, 'focus', 'ref', clip), '버튼 상자 둘레에 네모가 없다').toBeLessThanOrEqual(4);
	});

	test('keyboard_focus_ring_on_the_tree_stays_steady_without_blinking', async ({ page }) => {
		const clip = await answeredYard(page);
		await focusTreeByKeyboard(page);
		const counts: number[] = [];
		for (let t = 0; t <= 3_000; t += 100) {
			await page.clock.runFor(100);
			await shoot(page, clip, `s${t}`);
			counts.push(await colorCount(page, `s${t}`, GOLD, GOLD_TOL));
		}
		const ref = await colorCount(page, 'ref', GOLD, GOLD_TOL);
		for (const c of counts) expect(c - ref, '초점 선은 늘 보인다').toBeGreaterThanOrEqual(RING_MIN);
		expect((Math.max(...counts) - Math.min(...counts)) / Math.max(...counts), '깜빡이지 않는다').toBeLessThanOrEqual(0.1);
	});

	test('closing_the_question_sheet_with_escape_returns_focus_to_the_tree_with_the_tree_ring_not_a_box', async ({ page }) => {
		// 대표 실기기의 네모: 시트를 닫고 초점이 트리로 돌아올 때 생겼다(tree-edge.md). 키보드로 닫으면 표시는 트리 모양이다
		const clip = await answeredYard(page, { still: true });
		await focusTreeByKeyboard(page);
		await page.keyboard.press('Enter');
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeHidden();
		expect(await isFocused(page), '초점이 트리로 돌아온다').toBe(true);
		await shoot(page, clip, 'back');
		expect(await newColorCount(page, 'back', 'ref', GOLD, GOLD_TOL), '트리 모양 초점 선').toBeGreaterThanOrEqual(RING_MIN);
		expect(await cornerChange(page, 'back', 'ref', clip), '네모가 없다').toBeLessThanOrEqual(4);
	});

	test('closing_the_question_sheet_by_touch_leaves_neither_a_box_nor_a_ring_on_the_tree', async ({ page }) => {
		// tree-edge.md "구현 제안" 3: 터치로 닫았으면 표시 없음. 대표가 폰에서 본 네모가 없어야 한다
		const clip = await answeredYard(page, { still: true });
		await tree(page).tap({ force: true });
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeVisible();
		await sheetClose(page).tap();
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeHidden();
		await shoot(page, clip, 'back');
		expect(await newColorCount(page, 'back', 'ref', GOLD, GOLD_TOL), '노란 선이 없다').toBeLessThan(RING_MIN / 2);
		expect(await cornerChange(page, 'back', 'ref', clip), '네모가 없다').toBeLessThanOrEqual(4);
	});

	test('in_forced_colors_mode_keyboard_focus_on_the_tree_keeps_an_outline', async ({ page, browserName }) => {
		// tree-edge.md: forced-colors: active에서는 캔버스 그림이 바뀌지 않으므로 기존 네모 outline을 그대로 둔다
		test.skip(browserName !== 'chromium', 'forcedColors 흉내는 Chromium에서 본다');
		await page.emulateMedia({ forcedColors: 'active' });
		await answeredYard(page);
		await focusTreeByKeyboard(page);
		const o = await tree(page).evaluate((el) => {
			const cs = getComputedStyle(el);
			return { style: cs.outlineStyle, width: Number.parseFloat(cs.outlineWidth) };
		});
		expect(o.style, '고대비에서 초점 outline이 있다').not.toBe('none');
		expect(o.width).toBeGreaterThanOrEqual(1);
	});
});

test.describe('keyboard focus ring for a person without answers (#714 R2: 반짝 쉼 없음)', () => {
	// 앞 판(#691): "초점이 오면 반짝 쉼이 즉시 멈추고 초점이 떠나도 다시 오지 않는다". 12-22 #714 R2로 마당에는 반짝 쉼이 없다.
	// 남는 것: 초점 동안 고정 선이 보이고, 초점 전·뒤에는 트리 둘레에 노랑이 없다
	// (앞 판 이름 keyboard_focus_stops_the_pulse_and_the_pulse_does_not_return_after_focus_leaves)
	test('for_a_person_without_answers_the_tree_edge_shows_only_while_the_keyboard_focus_is_on_the_tree', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		// 이 기기 첫 진입(초대 말풍선)을 지나 두 번째 진입에서 잰다(앞 판에서 반짝 쉼이 뜨던 진입)
		await installClock(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await tree(page).click({ force: true });
		await expect(questionSheet(page)).toBeVisible();
		await sheetClose(page).click();
		await expect(questionSheet(page)).toBeHidden();
		await freezeClock(page);
		await page.reload();
		await runUntilVisible(page, tree(page));
		await page.clock.runFor(48);
		const clip = await treeClip(tree(page));
		const pre: string[] = [];
		for (let t = 0; t <= 1_500; t += 100) {
			await shoot(page, clip, `p${t}`);
			pre.push(`p${t}`);
			await page.clock.runFor(100);
		}
		let elapsed = 1_600;
		await focusTreeByKeyboard(page);
		const during: string[] = [];
		for (let t = 0; t <= 750; t += 250) {
			await page.clock.runFor(250);
			elapsed += 250;
			await shoot(page, clip, `k${t}`);
			during.push(`k${t}`);
		}
		await page.keyboard.press('Shift+Tab');
		expect(await isFocused(page)).toBe(false);
		const after: string[] = [];
		while (elapsed < 9_000) {
			await page.clock.runFor(250);
			elapsed += 250;
			await shoot(page, clip, `a${elapsed}`);
			after.push(`a${elapsed}`);
		}
		const ref = after.at(-1) ?? '';
		for (const n of during) {
			expect(await newColorCount(page, n, ref, GOLD, GOLD_TOL), `초점 동안 ${n}: 선이 보인다`).toBeGreaterThanOrEqual(RING_MIN);
		}
		// 초점 선 자리(초점 사진 - 끝 사진)에서 초점 전·뒤 사진에 노랑이 없다: 반짝 쉼 없음
		expect(await makeRingMask(page, during[0] ?? '', ref), '초점 선 자리').toBeGreaterThanOrEqual(RING_MIN);
		for (const n of [...pre, ...after]) expect(await ringShare(page, n, ref), `초점 밖 ${n}: 둘레에 노랑 없음`).toBeLessThanOrEqual(0.15);
		const grown: number[] = [];
		for (const n of [...pre, ...after]) grown.push(await newColorCount(page, n, ref, GOLD, GOLD_TOL));
		expect(Math.max(...grown), '초점 밖에서 새 노랑 없음').toBeLessThan(RING_MIN / 2);
	});
});
