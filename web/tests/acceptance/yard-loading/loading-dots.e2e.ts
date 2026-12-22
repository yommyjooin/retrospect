// 마당 불러오는 중 픽셀 점(#691). 명세: docs/design/system.md 7-1 "불러오기 점", design/explorations/1222-yard/loading.md
// "정함"·"정한 값"·"움직임 줄이기"·"스크린리더"(대표 12-22 "기본" = 움직임 줄이기는 한 개씩 차례로 밝아짐).
// 시간으로 기다리지 않는다: 점의 움직임은 Web Animations를 멈춰 두고 시각을 옮겨 가며 잰다(helpers sampleDots).
import { expect, test, type Page } from '@playwright/test';
import { installApi } from '../flow-01/fake-api';
import { YARD_PATH, tree } from '../flow-01/helpers';
import {
	GOLD_CSS,
	YARD_LOADING_TEXT,
	findDots,
	sampleDots,
	shownDots,
	textAndDotsShown,
	textBoxes,
	yardLoadingStatus,
	type DotQuery
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** system.md 7-1: `--dot-size` 8px, `--dot-color` `var(--gold)` */
const YARD_DOT: DotQuery = { size: 8, color: GOLD_CSS };
const SIZE = 8;
const GAP = 8;
const RISE = 12;
const STEP_PX = 4;
const PERIOD = 1400;
const STAGGER = 180;
const LIT_STEP = 700;
const TOL = 0.6;

/** 마당 응답을 붙잡아 불러오는 중 화면에 세운다. 놓는 함수를 돌려준다 */
async function holdYardLoading(page: Page): Promise<() => void> {
	const api = await installApi(page);
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	api.on('GET /invites/{code}', async () => {
		await gate;
		return undefined;
	});
	return release;
}

async function openLoading(page: Page): Promise<() => void> {
	const release = await holdYardLoading(page);
	const requested = page.waitForRequest((r) => r.url().includes('/invites/') && r.method() === 'GET');
	await page.goto(YARD_PATH, { waitUntil: 'commit' });
	await requested;
	await expect(yardLoadingStatus(page)).toBeVisible();
	return release;
}

const near = (a: number, b: number, tol = TOL) => Math.abs(a - b) <= tol;

test.describe('yard loading dots (system.md 7-1)', () => {
	test('yard_loading_shows_three_gold_8px_square_dots', async ({ page }) => {
		const release = await openLoading(page);
		const dots = await shownDots(page, YARD_DOT);
		expect(dots, '점은 셋').toHaveLength(3);
		for (const d of dots) {
			expect(d.bg).toBe(GOLD_CSS);
			expect(near(d.w, SIZE) && near(d.h, SIZE), `점은 ${SIZE}px 사각: ${d.w}×${d.h}`).toBe(true);
		}
		release();
		await expect(tree(page)).toBeVisible();
	});

	test('dot_tokens_have_the_spec_values', async ({ page }) => {
		// system.md 7-1의 토큰 이름과 값. 사용자 정의 속성은 상속되므로 점 요소에서 읽는다(:root에 두든 부품에 두든 같다)
		const release = await openLoading(page);
		const tokens = await page.evaluate((q) => {
			const norm = (c: string) => c.replace(/\s+/g, '').toLowerCase();
			const dot = [...document.querySelectorAll('body *')].find((el) => {
				const r = el.getBoundingClientRect();
				return (
					Math.abs(r.width - q.size) <= 0.6 &&
					Math.abs(r.height - q.size) <= 0.6 &&
					norm(getComputedStyle(el).backgroundColor) === norm(q.color ?? '')
				);
			});
			if (!dot) return null;
			const cs = getComputedStyle(dot);
			const read = (n: string) => cs.getPropertyValue(n).trim();
			const gold = read('--gold');
			return {
				size: read('--dot-size'),
				gap: read('--dot-gap'),
				color: read('--dot-color'),
				gold,
				rise: read('--dot-rise'),
				period: read('--dot-period'),
				stagger: read('--dot-stagger')
			};
		}, YARD_DOT);
		expect(tokens, '점 요소가 없다').not.toBeNull();
		if (!tokens) return;
		const ms = (v: string) => (v.endsWith('ms') ? Number.parseFloat(v) : Number.parseFloat(v) * 1000);
		expect(tokens.size).toBe('8px');
		expect(tokens.gap).toBe('8px');
		expect(tokens.rise).toBe('12px');
		expect(ms(tokens.period)).toBeCloseTo(1400, 5);
		expect(ms(tokens.stagger)).toBeCloseTo(180, 5);
		// `--dot-color`는 `var(--gold)`: 값이 --gold와 같고 #F5C842다
		expect(tokens.gold.toLowerCase()).toBe('#f5c842');
		expect(tokens.color.toLowerCase()).toBe(tokens.gold.toLowerCase());
		release();
	});

	test('loading_text_is_a_status_and_the_dots_are_hidden_from_screen_readers', async ({ page }) => {
		const release = await openLoading(page);
		await expect(yardLoadingStatus(page)).toHaveCount(1);
		const dots = await shownDots(page, YARD_DOT);
		expect(dots).toHaveLength(3);
		for (const [i, d] of dots.entries()) expect(d.ariaHidden, `점 ${i + 1}은 aria-hidden 안`).toBe(true);
		// 바깥의 aria-busy="true"는 그대로(loading.md "스크린리더")
		await expect(page.locator('[aria-busy="true"]').filter({ has: yardLoadingStatus(page) })).not.toHaveCount(0);
		// 화면 읽기 프로그램에는 글 한 줄만: status의 이름·글에 점이 보태는 글이 없다
		await expect(yardLoadingStatus(page)).toHaveText(new RegExp(`^\\s*${YARD_LOADING_TEXT}\\s*$`));
		release();
	});

	test('dots_and_text_appear_together', async ({ page }) => {
		// loading.md "점과 글은 지금처럼 1초 지연 뒤 같이 나타난다". 같은 순간에 둘을 함께 읽어 비교한다(어느 때에 읽든 둘이 같아야 한다)
		const release = await holdYardLoading(page);
		const requested = page.waitForRequest((r) => r.url().includes('/invites/') && r.method() === 'GET');
		await page.goto(YARD_PATH, { waitUntil: 'commit' });
		await requested;
		const first = await textAndDotsShown(page, YARD_LOADING_TEXT, YARD_DOT);
		expect(first.dots === 3, `글 ${first.text ? '보임' : '안 보임'}, 점 ${first.dots}개`).toBe(first.text);
		await expect(yardLoadingStatus(page)).toBeVisible();
		await expect.poll(async () => (await textAndDotsShown(page, YARD_LOADING_TEXT, YARD_DOT)).dots).toBe(3);
		release();
	});

	test('dots_are_gone_once_the_yard_has_loaded', async ({ page }) => {
		const release = await openLoading(page);
		expect(await shownDots(page, YARD_DOT)).toHaveLength(3);
		release();
		await expect(tree(page)).toBeVisible();
		await expect.poll(async () => (await findDots(page, YARD_DOT)).filter((d) => d.shown).length).toBe(0);
		await expect(yardLoadingStatus(page)).toHaveCount(0);
	});

	test('dots_hop_one_after_another_up_to_12px_in_4px_steps_with_a_rest', async ({ page }) => {
		const release = await openLoading(page);
		// 1초 뒤부터 잰다: 늦게 시작하는 점(시차)이 모두 움직이기 시작한 뒤. 5ms 어긋나게 잡아 계단 경계를 피한다
		const from = 1005;
		const span = 2 * PERIOD + 2 * STAGGER;
		const tl = await sampleDots(page, YARD_DOT, from, from + span, 10);
		expect(tl.tops, '점은 셋').toHaveLength(3);
		expect(tl.animations, '점 움직임이 Web Animations(CSS 애니메이션)로 보여야 한다').toBeGreaterThan(0);
		for (const it of tl.iterations) expect(it, '끝없이 반복한다(진행 표시가 아니다)').toBe(Infinity);

		const offsets = tl.tops.map((ys) => {
			const rest = Math.max(...ys);
			return ys.map((y) => rest - y);
		});
		for (const [i, off] of offsets.entries()) {
			const max = Math.max(...off);
			expect(near(max, RISE), `점 ${i + 1}은 ${RISE}px까지 오른다: ${max}`).toBe(true);
			const odd = off.filter((v) => !near(v / STEP_PX, Math.round(v / STEP_PX), TOL / STEP_PX));
			expect(odd, `점 ${i + 1}은 4px 계단으로만 움직인다(step-end)`).toEqual([]);
			const levels = new Set(off.map((v) => Math.round(v / STEP_PX) * STEP_PX));
			expect([...levels].sort((a, b) => a - b), `점 ${i + 1}은 0·4·8·12를 거친다`).toEqual([0, 4, 8, 12]);
		}

		const k = (ms: number) => Math.round(ms / 10);
		const same = (a: number[], shift: number, b: number[], count: number) => {
			let ok = 0;
			for (let j = 0; j < count; j += 1) if (near(a[j] ?? NaN, b[j + shift] ?? NaN, 1)) ok += 1;
			return ok / count;
		};
		const [d0, d1, d2] = offsets as [number[], number[], number[]];
		const n = k(PERIOD + STAGGER);
		expect(same(d0, k(PERIOD), d0, n), '주기 1.4초').toBeGreaterThanOrEqual(0.97);
		expect(same(d0, k(STAGGER), d1, n), '둘째 점은 첫째보다 .18초 늦다').toBeGreaterThanOrEqual(0.97);
		expect(same(d0, k(2 * STAGGER), d2, n), '셋째 점은 첫째보다 .36초 늦다').toBeGreaterThanOrEqual(0.97);
		expect(same(d0, 0, d1, n), '세 점이 한꺼번에 튀지 않는다(차례로)').toBeLessThan(0.9);

		// 쉬는 시간 0.5초 이상(loading.md "튀는 0.6s + 쉬는 0.5s 이상"): 한 주기 안에서 바닥(0)에 머무는 가장 긴 구간
		const cycle = d0.slice(0, k(PERIOD));
		const doubled = [...cycle, ...cycle];
		let best = 0;
		let run = 0;
		for (const v of doubled) {
			run = near(v, 0) ? run + 1 : 0;
			best = Math.max(best, Math.min(run, cycle.length));
		}
		expect(best * 10, '한 주기에 0.5초 이상 쉰다').toBeGreaterThanOrEqual(500);
		release();
	});
});

test.describe('yard loading dots with reduced motion (loading.md "움직임 줄이기", 대표 12-22 "기본")', () => {
	test.use({ reducedMotion: 'reduce' });

	test('dots_sit_in_one_row_8px_apart_centered_above_the_text_with_a_16px_gap', async ({ page }) => {
		// 움직임 줄이기에서는 점이 제자리라 자리를 잰다. loading.md "배치": 점 줄 아래 16px 띄워 글, 합쳐 세로 가운데
		const release = await openLoading(page);
		const dots = await shownDots(page, YARD_DOT);
		expect(dots).toHaveLength(3);
		const [a, b, c] = dots as [(typeof dots)[0], (typeof dots)[0], (typeof dots)[0]];
		expect(near(a.y, b.y) && near(b.y, c.y), `한 줄: ${a.y}, ${b.y}, ${c.y}`).toBe(true);
		expect(near(b.x - (a.x + a.w), GAP), `점 사이 ${GAP}px: ${b.x - (a.x + a.w)}`).toBe(true);
		expect(near(c.x - (b.x + b.w), GAP), `점 사이 ${GAP}px: ${c.x - (b.x + b.w)}`).toBe(true);
		const boxes = await textBoxes(page, YARD_LOADING_TEXT);
		expect(boxes).not.toBeNull();
		if (!boxes) return;
		// 글자 위에, 가로 가운데를 글자에 맞춘다
		const dotsMid = (a.x + c.x + c.w) / 2;
		const textMid = boxes.glyphs.x + boxes.glyphs.w / 2;
		expect(Math.abs(dotsMid - textMid), `점 묶음 가운데 ${dotsMid}, 글 가운데 ${textMid}`).toBeLessThanOrEqual(2);
		const gap = boxes.el.y - (a.y + a.h);
		expect(Math.abs(gap - 16), `점 아래와 글 사이 16px: ${gap}`).toBeLessThanOrEqual(1.5);
		// 합쳐 세로 가운데: 점 줄(높이 20 = 튀는 12 + 점 8)의 위부터 글 아래까지의 가운데가 화면 세로 가운데
		const vh = page.viewportSize()?.height ?? 844;
		const top = a.y - RISE;
		const bottom = boxes.el.y + boxes.el.h;
		expect(Math.abs((top + bottom) / 2 - vh / 2), `묶음 가운데 ${(top + bottom) / 2}, 화면 가운데 ${vh / 2}`).toBeLessThanOrEqual(12);
		release();
	});

	test('with_reduced_motion_dots_stay_put_and_light_up_one_at_a_time_left_to_right', async ({ page }) => {
		const release = await openLoading(page);
		// 늦게 시작하는 점이 모두 시작한 뒤(2.1초)부터 두 바퀴. 5ms 어긋나게 잡아 계단 경계를 피한다
		const from = 3 * LIT_STEP + 5;
		const tl = await sampleDots(page, YARD_DOT, from, from + 6 * LIT_STEP, 10);
		expect(tl.tops).toHaveLength(3);
		for (const [i, ys] of tl.tops.entries()) {
			expect(Math.max(...ys) - Math.min(...ys), `점 ${i + 1}은 제자리`).toBeLessThanOrEqual(TOL);
		}
		for (const [i, ls] of tl.lights.entries()) {
			const odd = ls.filter((v) => !near(v, 1, 0.03) && !near(v, 0.5, 0.03));
			expect(odd, `점 ${i + 1}의 밝기는 100% 아니면 50%(계단)`).toEqual([]);
		}
		// 표본마다 밝은 점은 하나
		const bright = tl.times.map((_, k) => tl.lights.map((ls) => near(ls[k] ?? 0, 1, 0.03)));
		const one = bright.filter((row) => row.filter(Boolean).length === 1).length / bright.length;
		expect(one, '한 번에 한 점만 밝다').toBeGreaterThanOrEqual(0.97);
		// 밝은 점의 차례: 왼쪽부터 오른쪽으로, .7초마다 다음 점
		const who = bright.map((row) => row.indexOf(true));
		const runs: { i: number; len: number }[] = [];
		for (const w of who) {
			if (w < 0) continue;
			const last = runs.at(-1);
			if (last && last.i === w) last.len += 1;
			else runs.push({ i: w, len: 1 });
		}
		const meaningful = runs.filter((r) => r.len > 3);
		for (let j = 1; j < meaningful.length; j += 1) {
			expect(meaningful[j]?.i, '다음 밝은 점은 오른쪽 이웃(끝에서는 첫 점)').toBe(((meaningful[j - 1]?.i ?? 0) + 1) % 3);
		}
		for (const r of meaningful.slice(1, -1)) {
			expect(Math.abs(r.len * 10 - LIT_STEP), `한 점이 .7초 밝다: ${r.len * 10}ms`).toBeLessThanOrEqual(30);
		}
		expect(meaningful.length, '두 바퀴 동안 여러 번 바뀐다').toBeGreaterThanOrEqual(5);
		release();
	});
});
