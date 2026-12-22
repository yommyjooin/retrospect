// 흰 종이 화면 "불러오는 중…" 줄의 작은 픽셀 점(#691). 근거: 대표 12-22 "[불러오는 중] 이런 불러오는 중에서도 애니메이션 넣어줘"
// (이슈 #691 PM 댓글: "흰 종이 화면 '불러오는 중…'도 픽셀 점, 작은 모양"), 값은 design/explorations/1222-yard/loading.md
// "같은 글이 다른 화면에도 있는가" 표의 제안(같은 점을 작은 모양: `--dot-size` 6px, 색 `currentColor`).
// PM 12-22 답(모호한 점 2): 대표 원문이 정함. 움직임은 큰 점과 같은 규칙(주기 1.4s, 시차 .18s), 움직임 줄이기도 큰 점과 같이
// 하나씩 밝아짐(.7s). 오르는 높이·자리(글 위·옆)는 정해지지 않아 보지 않는다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installDiary } from '../diary/fake-api';
import { DIARY_PATH } from '../diary/helpers';
import { installApi as installAzit } from '../azit-tab/fake-api';
import { AZIT_PATH, AZIT_TAB_ON, SHELF_KEY, seedDeviceKeys } from '../azit-tab/helpers';
import { LINE_LOADING_TEXT, findDots, sampleDots, shownDots, type DotQuery, type DotTimeline } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** loading.md 제안: 작은 모양 6px, 색은 그 줄 글자 색 */
const SMALL: DotQuery = { size: 6, colorOfText: LINE_LOADING_TEXT };

const loadingLine = (p: Page) => p.getByText(LINE_LOADING_TEXT, { exact: true }).first();

/** 시안 loading.md 값(큰 점과 같은 규칙) */
const PERIOD = 1_400;
const STAGGER = 180;
const LIT_STEP = 700;
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

async function expectSmallDots(page: Page): Promise<string> {
	await expect(loadingLine(page)).toBeVisible();
	await expect.poll(async () => (await shownDots(page, SMALL)).length, '줄 옆 작은 점 셋').toBe(3);
	const dots = await shownDots(page, SMALL);
	for (const [i, d] of dots.entries()) {
		expect(d.ariaHidden, `점 ${i + 1}은 aria-hidden 안`).toBe(true);
		expect(Math.abs(d.w - d.h), `점 ${i + 1}은 정사각`).toBeLessThanOrEqual(0.6);
	}
	return dots[0]?.bg ?? '';
}

/** 큰 점과 같은 튀는 규칙: 움직이고, 끝없이 반복, 주기 1.4s, 둘째 .18s·셋째 .36s 늦음 */
function expectHopRule(tl: DotTimeline): void {
	expect(tl.tops, '점은 셋').toHaveLength(3);
	expect(tl.animations, '작은 점도 움직인다').toBeGreaterThan(0);
	for (const it of tl.iterations) expect(it, '끝없이 반복').toBe(Infinity);
	const offsets = tl.tops.map((ys) => {
		const rest = Math.max(...ys);
		return ys.map((y) => rest - y);
	});
	for (const [i, off] of offsets.entries()) expect(Math.max(...off), `점 ${i + 1}은 튄다`).toBeGreaterThan(1);
	const k = (ms: number) => Math.round(ms / 10);
	const same = (a: number[], shift: number, b: number[], count: number) => {
		let ok = 0;
		for (let j = 0; j < count; j += 1) if (near(a[j] ?? NaN, b[j + shift] ?? NaN, 1)) ok += 1;
		return ok / count;
	};
	const [d0, d1, d2] = offsets as [number[], number[], number[]];
	const n = k(PERIOD + STAGGER);
	expect(same(d0, k(PERIOD), d0, n), '주기 1.4초').toBeGreaterThanOrEqual(0.97);
	expect(same(d0, k(STAGGER), d1, n), '둘째 점은 .18초 늦다').toBeGreaterThanOrEqual(0.97);
	expect(same(d0, k(2 * STAGGER), d2, n), '셋째 점은 .36초 늦다').toBeGreaterThanOrEqual(0.97);
	expect(same(d0, 0, d1, n), '한꺼번에 튀지 않는다(차례로)').toBeLessThan(0.9);
}

/** 큰 점과 같은 움직임 줄이기: 제자리, 밝기 100%/50% 계단, 한 번에 하나, 왼쪽부터 .7초마다 다음 점 */
function expectLitRule(tl: DotTimeline): void {
	expect(tl.tops).toHaveLength(3);
	for (const [i, ys] of tl.tops.entries()) expect(Math.max(...ys) - Math.min(...ys), `점 ${i + 1}은 제자리`).toBeLessThanOrEqual(0.6);
	for (const [i, ls] of tl.lights.entries()) {
		expect(ls.filter((v) => !near(v, 1, 0.03) && !near(v, 0.5, 0.03)), `점 ${i + 1} 밝기는 100% 아니면 50%`).toEqual([]);
	}
	const bright = tl.times.map((_, k) => tl.lights.map((ls) => near(ls[k] ?? 0, 1, 0.03)));
	expect(bright.filter((row) => row.filter(Boolean).length === 1).length / bright.length, '한 번에 한 점만 밝다').toBeGreaterThanOrEqual(0.97);
	const runs: { i: number; len: number }[] = [];
	for (const w of bright.map((row) => row.indexOf(true))) {
		if (w < 0) continue;
		const last = runs.at(-1);
		if (last && last.i === w) last.len += 1;
		else runs.push({ i: w, len: 1 });
	}
	const meaningful = runs.filter((r) => r.len > 3);
	for (let j = 1; j < meaningful.length; j += 1) {
		expect(meaningful[j]?.i, '다음 밝은 점은 오른쪽 이웃').toBe(((meaningful[j - 1]?.i ?? 0) + 1) % 3);
	}
	for (const r of meaningful.slice(1, -1)) expect(Math.abs(r.len * 10 - LIT_STEP), `.7초씩: ${r.len * 10}ms`).toBeLessThanOrEqual(30);
	expect(meaningful.length).toBeGreaterThanOrEqual(5);
}

/** 다이어리 목록 불러오는 중에 세운다. 놓는 함수를 돌려준다 */
async function holdDiary(page: Page): Promise<() => void> {
	const api = await installDiary(page, { seasons: [] });
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	api.on('GET /me/diary', async () => {
		await gate;
		return undefined;
	});
	await page.goto(DIARY_PATH);
	return release;
}

/** 내 아지트 불러오는 중에 세운다 */
async function holdAzit(page: Page): Promise<() => void> {
	const api = await installAzit(page, { keepsakes: [] });
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	api.on('GET /me/azit', async () => {
		await gate;
		return undefined;
	});
	await seedDeviceKeys(page, [SHELF_KEY]);
	await page.goto(AZIT_PATH);
	return release;
}

const SCREENS = [
	{ id: 'diary', hold: holdDiary, azit: false },
	{ id: 'my_azit', hold: holdAzit, azit: true }
] as const;

test.describe('small loading dots on paper screens (대표 12-22, loading.md 6px currentColor)', () => {
	for (const s of SCREENS) {
		test(`${s.id}_loading_line_has_three_small_pixel_dots_that_hop_one_after_another`, async ({ page }) => {
			test.skip(s.azit && !AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
			const release = await s.hold(page);
			const color = await expectSmallDots(page);
			// 늦게 시작하는 점이 모두 움직인 뒤부터. 5ms 어긋나게 잡아 계단 경계를 피한다
			const from = 1005;
			expectHopRule(await sampleDots(page, { size: 6, color }, from, from + 2 * PERIOD + 2 * STAGGER, 10));
			release();
			await expect(page.getByText(LINE_LOADING_TEXT, { exact: true })).toHaveCount(0);
			await expect.poll(async () => (await findDots(page, SMALL)).filter((d) => d.shown).length).toBe(0);
		});
	}
});

test.describe('small loading dots with reduced motion (큰 점과 같이 하나씩 밝아짐)', () => {
	test.use({ reducedMotion: 'reduce' });
	for (const s of SCREENS) {
		test(`with_reduced_motion_${s.id}_small_dots_stay_put_and_light_up_one_at_a_time`, async ({ page }) => {
			test.skip(s.azit && !AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
			const release = await s.hold(page);
			const color = await expectSmallDots(page);
			const from = 3 * LIT_STEP + 5;
			expectLitRule(await sampleDots(page, { size: 6, color }, from, from + 6 * LIT_STEP, 10));
			release();
		});
	}
});
