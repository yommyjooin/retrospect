// 트리 반짝 쉼(#691). 명세: docs/design/system.md 7-1 "트리 반짝 쉼"(대표 12-22 원문 "나 반짝 쉼"),
// design/explorations/1222-yard/tree-pulse.md("나 반짝 쉼" 줄, "언제 멈추는가", "접근성"), tree-edge.md("안1 가는 선" 2px, 노랑 #F5C842).
// 시간으로 기다리지 않는다: 페이지 시계를 멈추고(page.clock) runFor로만 옮기며, 옮길 때마다 트리 둘레 화면 사진의 픽셀을 센다.
// 가정(README): 반짝 쉼은 페이지 시계(타이머·requestAnimationFrame·performance.now)를 따른다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installFlow01 } from '../flow-01/fake-api';
import { installApi as installAfter, seedsWithoutMe } from '../flow-03/fake-api';
import { YARD_PATH as AFTER_PATH, anyTree } from '../flow-03/helpers';
import { installApi, type FakeApiOptions } from '../flow-02/fake-api';
import { YARD_PATH, questionSheet, tree, waitingPeople } from '../flow-02/helpers';
import {
	GOLD,
	GOLD_TOL,
	RING_MIN,
	colorCount,
	cornerChange,
	freezeClock,
	makeRingMask,
	maskHasSolidSquare,
	newColorCount,
	ringShare,
	runUntilVisible,
	runsOf,
	shoot,
	treeClip,
	type TreeClip
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
test.describe.configure({ timeout: 90_000 });

const OTHERS = ['몽글', '눈오리', '가람'];
/** system.md 7-1: 주기 2.5초 = 1.25초 서서히 밝았다 꺼짐 + 1.25초 쉼, 두 주기(5초) 뒤 멈춤 */
const PERIOD = 2_500;
const FLASH = 1_250;
const TOTAL = 5_000;
const STEP = 100;
/** 멈춘 뒤를 보는 끝 시각 */
const END = 9_000;
/** 누르는 때: 첫 반짝임(0–1.25초)이 지난 쉼 */
const PRESS_AT = 1_500;

const sheetClose = (p: Page) => questionSheet(p).getByRole('button', { name: '닫기', exact: true });

/** 이 기기 첫 진입을 지나(초대 말풍선이 뜰 수 있다) 시계를 멈추고 두 번째 진입에 선다. 장면이 보인 때가 시각 0 근처다 */
async function secondEntryFrozen(page: Page): Promise<TreeClip> {
	await page.clock.install();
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
	return treeClip(tree(page));
}

/** 첫 진입부터 시계를 멈추고 연다(답이 있는 사람: 첫 진입에도 반짝 쉼이 없어야 한다) */
async function firstEntryFrozen(page: Page): Promise<TreeClip> {
	await page.clock.install();
	await freezeClock(page);
	await page.goto(YARD_PATH);
	await runUntilVisible(page, tree(page));
	await page.clock.runFor(48);
	return treeClip(tree(page));
}

/** 지금부터 until(ms)까지 step마다 사진을 찍는다. 찍은 이름과 시각(이 호출 기준 ms) */
async function record(page: Page, clip: TreeClip, until: number, step: number, prefix: string) {
	const names: string[] = [];
	const times: number[] = [];
	for (let t = 0; t <= until; t += step) {
		const name = `${prefix}${t}`;
		await shoot(page, clip, name);
		names.push(name);
		times.push(t);
		if (t + step <= until) await page.clock.runFor(step);
	}
	return { names, times };
}

/**
 * 기준 사진: 반짝 쉼이 끝나고(5초) 첫 진입 안내(2.5초)도 사라진 뒤의 사진. 안내 말풍선이 트리 위 노란 장식을 가리므로
 * 진입 직후 사진을 기준으로 쓰지 않는다(가린 장식이 드러나면 "새 노랑"으로 잘못 센다). 장면이 보인 때부터 at ms까지 옮긴 뒤 찍는다.
 */
async function finalRef(page: Page, clip: TreeClip, elapsed: number, at = END): Promise<string> {
	if (at > elapsed) await page.clock.runFor(at - elapsed);
	await shoot(page, clip, 'ref');
	return 'ref';
}

/** 사진들 중 기준보다 노랑이 RING_MIN 이상 늘어난 것이 있나 */
async function anyLit(page: Page, names: readonly string[], ref: string): Promise<boolean> {
	for (const n of names) if ((await newColorCount(page, n, ref, GOLD, GOLD_TOL)) >= RING_MIN) return true;
	return false;
}

/** 가장 노란 사진으로 가장자리 자리를 잡은 뒤, 사진마다 켜졌나(가장자리 자리 15% 넘게 노랑이 섞임) */
async function ringOnFlags(page: Page, before: readonly string[], names: readonly string[], ref: string): Promise<{ mask: number; on: boolean[] }> {
	const golds: number[] = [];
	for (const n of before) golds.push(await colorCount(page, n, GOLD, GOLD_TOL));
	const peak = before[golds.indexOf(Math.max(...golds))] ?? '';
	const mask = await makeRingMask(page, peak, ref);
	const on: boolean[] = [];
	for (const n of names) on.push((await ringShare(page, n, ref)) > 0.15);
	return { mask, on };
}

async function noAnswerYard(page: Page, o: FakeApiOptions = {}): Promise<TreeClip> {
	await installApi(page, { others: OTHERS, ...o });
	return secondEntryFrozen(page);
}

test.describe('tree edge pulse "나 반짝 쉼" (system.md 7-1)', () => {
	test('tree_edge_flashes_twice_with_a_full_rest_between_then_stops_within_five_seconds', async ({ page }) => {
		const clip = await noAnswerYard(page);
		const { names, times } = await record(page, clip, END, STEP, 'f');
		const ref = names.at(-1) ?? '';
		// 가장 노란 사진에서 가장자리 자리를 잡는다(트리 별처럼 원래 노란 그림은 멈춘 뒤 사진에도 있어 빠진다)
		const golds = [];
		for (const n of names) golds.push(await colorCount(page, n, GOLD, GOLD_TOL));
		const peak = names[golds.indexOf(Math.max(...golds))] ?? '';
		const maskSize = await makeRingMask(page, peak, ref);
		expect(maskSize, '노란 가장자리가 보인 적이 있다(답이 없는 사람)').toBeGreaterThanOrEqual(RING_MIN);

		const shares = [];
		for (const n of names) shares.push(await ringShare(page, n, ref));
		const on = shares.map((s) => s > 0.15);
		const runs = runsOf(on);
		const detail = `켜진 구간(ms): ${runs.map((r) => `${times[r.start]}–${times[r.end]}`).join(', ')}`;
		expect(runs, `두 번 반짝인다. ${detail}`).toHaveLength(2);
		const [r1, r2] = runs as [{ start: number; end: number }, { start: number; end: number }];
		const t = (i: number) => times[i] ?? NaN;
		for (const r of runs) {
			expect(t(r.end) - t(r.start), `한 번 반짝임은 ${FLASH}ms 안. ${detail}`).toBeLessThanOrEqual(FLASH + STEP);
		}
		// 쉼: 반짝임 사이에 가장자리가 완전히 꺼진 1.25초(숨쉬듯 20%까지만 어두워지는 안이면 여기서 걸린다)
		expect(t(r2.start) - t(r1.end), `반짝임 사이 쉼 ${FLASH}ms 이상. ${detail}`).toBeGreaterThanOrEqual(FLASH - STEP);
		expect(Math.abs(t(r2.start) - t(r1.start) - PERIOD), `주기 ${PERIOD}ms. ${detail}`).toBeLessThanOrEqual(3 * STEP);
		// 두 주기(5초) 뒤 멈춘다: 둘째 반짝임이 첫 반짝임 시작 뒤 5초 안에 끝나고, 그 뒤로는 꺼져 있다(위 runs가 둘뿐)
		expect(t(r2.end) - t(r1.start), `5초 안에 끝난다. ${detail}`).toBeLessThanOrEqual(TOTAL + STEP);
	});

	test('tree_edge_is_a_thin_gold_line_around_the_tree_shape_not_a_box', async ({ page }) => {
		const clip = await noAnswerYard(page);
		const { names } = await record(page, clip, PERIOD, STEP, 'f');
		await page.clock.runFor(END - PERIOD);
		await shoot(page, clip, 'ref');
		const golds = [];
		for (const n of names) golds.push(await colorCount(page, n, GOLD, GOLD_TOL));
		const peak = names[golds.indexOf(Math.max(...golds))] ?? '';
		// 노랑 #F5C842(tree-edge.md, system.md 7-1)
		expect(await makeRingMask(page, peak, 'ref'), '노란 가장자리').toBeGreaterThanOrEqual(RING_MIN);
		// 안1 가는 선 2px(대표 12-22 "안1 가는 선"): 4×4 노란 덩어리가 없다(한 칸 6px 선이나 칠한 면이면 있다)
		expect(await maskHasSolidSquare(page, peak, 4), '가는 선(2px)이다').toBe(false);
		// 네모가 아니다(대표 12-22 "네모박스 없애줘"): 트리 버튼 상자의 네 귀퉁이는 바뀌지 않는다
		expect(await cornerChange(page, peak, 'ref', clip), '버튼 상자 귀퉁이에 선이 없다').toBeLessThanOrEqual(4);
	});

	test('logged_out_visitor_without_answers_also_sees_the_pulse', async ({ page }) => {
		// "내 답이 없는 사람에게만": 로그인 전 처음 온 사람도 답이 없다. 두 번째 진입(초대 말풍선은 첫 진입에 본다)
		await installFlow01(page);
		const clip = await secondEntryFrozen(page);
		const { names } = await record(page, clip, PERIOD, STEP, 'f');
		const ref = await finalRef(page, clip, PERIOD);
		expect(await anyLit(page, names, ref), '첫 주기 안에 노란 가장자리가 보인다').toBe(true);
	});
});

test.describe('pulse after reveal (tree-pulse.md "공개 전·후 모두", PM 12-22)', () => {
	test('after_reveal_a_person_without_answers_also_sees_the_pulse_and_it_stops_within_five_seconds', async ({ page }) => {
		// 흐름 03 가짜: 공개 후, 나는 답이 없다(함께하지 않은 사람). 브라우저 시계는 가짜가 NOW에 깔고 흐르게 둔다
		await installAfter(page, { seeds: seedsWithoutMe() });
		await page.goto(AFTER_PATH);
		await expect(anyTree(page)).toBeVisible();
		// 첫 진입(초대 말풍선이 뜰 수 있다)을 지나 두 번째 진입에서 잰다
		await anyTree(page).click({ force: true });
		await expect(page.getByRole('dialog').first()).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await freezeClock(page);
		await page.reload();
		await runUntilVisible(page, anyTree(page));
		await page.clock.runFor(48);
		const clip = await treeClip(anyTree(page));
		const first = await record(page, clip, PERIOD, STEP, 'f');
		// 5초 뒤(5.5–9초)에는 꺼져 있다
		await page.clock.runFor(5_500 - PERIOD);
		const late = await record(page, clip, END - 5_500, 250, 'late');
		const ref = late.names.at(-1) ?? '';
		expect(await anyLit(page, first.names, ref), '첫 주기 안에 노란 가장자리가 보인다').toBe(true);
		const { mask, on } = await ringOnFlags(page, first.names, late.names, ref);
		expect(mask).toBeGreaterThanOrEqual(RING_MIN);
		expect(on.filter(Boolean), '5초 뒤 멈춘다').toEqual([]);
	});
});

test.describe('who sees the pulse (system.md 7-1 "내 답이 없는 사람에게만")', () => {
	for (const c of [
		{ id: 'visible_answer', mine: [{ question: 0, body: '뜨개질' }] },
		{ id: 'private_answer_only', mine: [{ question: 0, body: '뜨개질', is_private: true }] }
	] as const) {
		test(`no_pulse_for_a_person_who_has_an_answer_even_on_the_first_entry_${c.id}`, async ({ page }) => {
			await installApi(page, { others: OTHERS, mine: [...c.mine] });
			const clip = await firstEntryFrozen(page);
			// 끝 사진을 기준으로, 그 전 어느 때에도 노란 가장자리가 생기지 않는다
			const { names } = await record(page, clip, 7_000, 250, 'f');
			const ref = names.at(-1) ?? '';
			const grown = [];
			for (const n of names) grown.push(await newColorCount(page, n, ref, GOLD, GOLD_TOL));
			expect(Math.max(...grown), '노란 가장자리가 없다').toBeLessThan(RING_MIN / 2);
		});
	}
});

test.describe('what stops the pulse at once (system.md 7-1, tree-pulse.md "언제 멈추는가")', () => {
	test('pressing_the_tree_stops_the_pulse_and_it_does_not_come_back_after_the_sheet_closes', async ({ page }) => {
		const clip = await noAnswerYard(page);
		// 첫 반짝임을 지나(1.5초, 쉼) 누른다. 멈추지 않으면 둘째 반짝임(2.5초–)이 보인다
		const pre = await record(page, clip, PRESS_AT, STEP, 'p');
		await tree(page).click({ force: true });
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeVisible();
		await sheetClose(page).click();
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeHidden();
		const post = await record(page, clip, END - PRESS_AT - 600, 250, 'a');
		const ref = post.names.at(-1) ?? '';
		const { mask, on } = await ringOnFlags(page, pre.names, post.names, ref);
		expect(mask, '누르기 전에 반짝이고 있었다').toBeGreaterThanOrEqual(RING_MIN);
		expect(on.map((v, i) => (v ? post.times[i] : null)).filter((v) => v !== null), '시트를 연 뒤 반짝임이 없다').toEqual([]);
	});

	test('pressing_a_person_stops_the_pulse_at_once', async ({ page }) => {
		const clip = await noAnswerYard(page);
		const pre = await record(page, clip, PRESS_AT, STEP, 'p');
		await waitingPeople(page).first().click({ force: true });
		await page.clock.runFor(STEP);
		await expect(page.getByText('답을 하나 남기면 누구인지 보여요')).toBeVisible();
		// 같은 사람을 한 번 더 눌러 말풍선을 닫는다(말풍선이 트리 장식을 가리면 기준 사진과 달라진다). 이것도 사람 누름이다
		await waitingPeople(page).first().click({ force: true });
		await page.clock.runFor(STEP);
		await expect(page.getByText('답을 하나 남기면 누구인지 보여요')).toBeHidden();
		const post = await record(page, clip, END - PRESS_AT - 2 * STEP, 250, 'a');
		const ref = post.names.at(-1) ?? '';
		const { mask, on } = await ringOnFlags(page, pre.names, post.names, ref);
		expect(mask, '누르기 전에 반짝이고 있었다').toBeGreaterThanOrEqual(RING_MIN);
		expect(on.map((v, i) => (v ? post.times[i] : null)).filter((v) => v !== null), '사람을 누른 뒤(말풍선이 뜸) 반짝임이 없다').toEqual([]);
	});

	test('the_pulse_adds_nothing_for_screen_readers', async ({ page }) => {
		// "장식이라 aria-hidden": 밝을 때와 꺼졌을 때 접근성 트리가 같다(트리 버튼 이름 그대로, 새 읽기 글 없음)
		const clip = await noAnswerYard(page);
		// 첫 주기 동안 사진과 접근성 트리를 함께 남긴다(첫 진입 안내는 2.5초 내내 같이 떠 있다)
		const names: string[] = [];
		const snaps: string[] = [];
		for (let t = 0; t <= 2_200; t += STEP) {
			await shoot(page, clip, `f${t}`);
			names.push(`f${t}`);
			snaps.push(await page.locator('body').ariaSnapshot());
			await page.clock.runFor(STEP);
		}
		const ref = await finalRef(page, clip, 2_300);
		const grown: number[] = [];
		for (const n of names) grown.push(await newColorCount(page, n, ref, GOLD, GOLD_TOL));
		const lit = grown.findIndex((g) => g >= RING_MIN);
		const rest = grown.findIndex((g, i) => i > lit && g < RING_MIN / 4);
		expect(lit, '밝은 때가 있다').toBeGreaterThanOrEqual(0);
		expect(rest, '쉼(꺼진 때)이 있다').toBeGreaterThan(lit);
		expect(snaps[rest], '밝을 때와 꺼졌을 때 접근성 트리가 같다').toBe(snaps[lit]);
		await expect(tree(page)).toHaveAccessibleName('트리: 질문 보기');
	});
});

test.describe('pulse with reduced motion (system.md 7-1)', () => {
	test.use({ reducedMotion: 'reduce' });

	test('with_reduced_motion_the_tree_edge_is_a_steady_line_for_five_seconds_then_gone', async ({ page }) => {
		const clip = await noAnswerYard(page);
		const { names, times } = await record(page, clip, END - 1_000, STEP, 'f');
		const ref = names.at(-1) ?? '';
		const grown = [];
		for (const n of names) grown.push(await newColorCount(page, n, ref, GOLD, GOLD_TOL));
		const runs = runsOf(grown.map((g) => g >= RING_MIN));
		const detail = `켜진 구간(ms): ${runs.map((r) => `${times[r.start]}–${times[r.end]}`).join(', ')}`;
		expect(runs, `깜빡이지 않고 한 번 켜져 있다. ${detail}`).toHaveLength(1);
		const r = runs[0] ?? { start: 0, end: 0 };
		const len = (times[r.end] ?? 0) - (times[r.start] ?? 0) + STEP;
		expect(Math.abs(len - TOTAL), `5초 보인다. ${detail}`).toBeLessThanOrEqual(3 * STEP);
		// 밝기가 바뀌지 않는다(고정 선). 첫 진입 안내(2.5초)가 선 일부를 가리는 동안은 빼고, 안내가 사라진 뒤 켜진 동안을 본다
		const steady = grown.filter((_, i) => i >= r.start && i <= r.end && (times[i] ?? 0) >= 2_700);
		expect(steady.length, `안내가 사라진 뒤에도 켜져 있다. ${detail}`).toBeGreaterThan(5);
		expect((Math.max(...steady) - Math.min(...steady)) / Math.max(...steady), '밝기가 바뀌지 않는다(고정 선)').toBeLessThanOrEqual(0.1);
	});
});
