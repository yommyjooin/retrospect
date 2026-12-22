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

/** 노랑 픽셀이 ref보다 RING_MIN 이상 많아질 때까지 step씩 옮긴다(최대 max ms). 찾으면 그 사진 이름 */
async function runUntilLit(page: Page, clip: TreeClip, ref: string, max: number, step = STEP): Promise<string | null> {
	for (let t = 0; t <= max; t += step) {
		const name = `lit${t}`;
		await shoot(page, clip, name);
		if ((await newColorCount(page, name, ref, GOLD, GOLD_TOL)) >= RING_MIN) return name;
		await page.clock.runFor(step);
	}
	return null;
}

/** 지금부터 until(ms)까지 step마다: 트리 가장자리 노랑이 ref보다 RING_MIN/2 이상 늘어난 사진의 시각 */
async function litMoments(page: Page, clip: TreeClip, ref: string, until: number, step: number, prefix: string): Promise<number[]> {
	const lit: number[] = [];
	for (let t = 0; t <= until; t += step) {
		const name = `${prefix}${t}`;
		await shoot(page, clip, name);
		if ((await newColorCount(page, name, ref, GOLD, GOLD_TOL)) >= RING_MIN / 2) lit.push(t);
		if (t + step <= until) await page.clock.runFor(step);
	}
	return lit;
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
		await shoot(page, clip, 'f0');
		const lit = await runUntilLit(page, clip, 'f0', PERIOD);
		expect(lit, '첫 주기 안에 노란 가장자리가 보인다').not.toBeNull();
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
		await shoot(page, clip, 'f0');
		expect(await runUntilLit(page, clip, 'f0', PERIOD), '첫 주기 안에 노란 가장자리가 보인다').not.toBeNull();
		// 5초 뒤에는 꺼져 있다
		await page.clock.runFor(TOTAL);
		const lit = await litMoments(page, clip, 'f0', 2_000, 250, 'after');
		expect(lit, '5초 뒤 멈춘다').toEqual([]);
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
		await shoot(page, clip, 'f0');
		expect(await runUntilLit(page, clip, 'f0', PERIOD), '누르기 전에 반짝이고 있다').not.toBeNull();
		await tree(page).click({ force: true });
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeVisible();
		await sheetClose(page).click();
		await page.clock.runFor(300);
		await expect(questionSheet(page)).toBeHidden();
		// 남은 시간 동안(본디 둘째 반짝임이 올 때 포함) 다시 켜지지 않는다
		const lit = await litMoments(page, clip, 'f0', END - 1_000, 250, 'a');
		expect(lit, '시트를 연 뒤 반짝임이 없다').toEqual([]);
	});

	test('pressing_a_person_stops_the_pulse_at_once', async ({ page }) => {
		const clip = await noAnswerYard(page);
		await shoot(page, clip, 'f0');
		expect(await runUntilLit(page, clip, 'f0', PERIOD), '누르기 전에 반짝이고 있다').not.toBeNull();
		await waitingPeople(page).first().click({ force: true });
		await page.clock.runFor(STEP);
		const lit = await litMoments(page, clip, 'f0', END - 1_000, 250, 'a');
		expect(lit, '사람을 누른 뒤(말풍선이 뜸) 반짝임이 없다').toEqual([]);
	});

	test('the_pulse_adds_nothing_for_screen_readers', async ({ page }) => {
		// "장식이라 aria-hidden": 밝을 때와 꺼졌을 때 접근성 트리가 같다(트리 버튼 이름 그대로, 새 읽기 글 없음)
		const clip = await noAnswerYard(page);
		await shoot(page, clip, 'f0');
		const lit = await runUntilLit(page, clip, 'f0', PERIOD);
		expect(lit).not.toBeNull();
		const during = await page.locator('body').ariaSnapshot();
		// 쉼(꺼짐)으로 옮긴다: 밝아진 때에서 반 주기 + 조금
		await page.clock.runFor(FLASH);
		await shoot(page, clip, 'rest');
		expect(await newColorCount(page, 'rest', 'f0', GOLD, GOLD_TOL), '쉼에는 꺼져 있다').toBeLessThan(RING_MIN / 2);
		const resting = await page.locator('body').ariaSnapshot();
		expect(resting).toBe(during);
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
		const during = grown.slice(r.start, r.end + 1);
		expect((Math.max(...during) - Math.min(...during)) / Math.max(...during), '밝기가 바뀌지 않는다(고정 선)').toBeLessThanOrEqual(0.1);
	});
});
