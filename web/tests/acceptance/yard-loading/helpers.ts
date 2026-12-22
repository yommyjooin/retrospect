// 마당 불러오기 점·트리 반짝 쉼(#691) 인수 테스트 손잡이.
// 명세: docs/design/system.md 7-1 "트리 반짝 쉼"·"불러오기 점", design/explorations/1222-yard/loading.md·tree-pulse.md·tree-edge.md.
// 구현 코드를 보지 않고 쓴다. 점은 "aria-hidden 안의 정사각 상자(배경색 = 점 색)"로, 트리 가장자리는 "화면 사진의 픽셀"로 찾는다.
// README "테스트 방식"에 가정을 적었다.
import { expect, type Locator, type Page } from '@playwright/test';

// ---------------------------------------------------------------- 공통 값

/** 마당 불러오는 중 글(season 문구, 흐름 01 entry.e2e.ts와 같은 글) */
export const YARD_LOADING_TEXT = '마당을 불러오고 있어요';
/** 흰 종이 화면 한 줄(azit·diary 문구, 기존 인수 테스트와 같은 글) */
export const LINE_LOADING_TEXT = '불러오는 중…';

/** `--gold` #F5C842(system.md 7-1 `--dot-color`, tree-edge.md 노랑) */
export const GOLD: Rgb = [245, 200, 66];
/** 키보드 초점 받침 #1B1530(tree-edge.md "바깥 남색 받침 2px", 장면 선 색) */
export const NAVY_BACK: Rgb = [0x1b, 0x15, 0x30];
export const GOLD_CSS = 'rgb(245, 200, 66)';

export type Rgb = readonly [number, number, number];

/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

/** 마당 불러오는 중 글(role=status, 글이 정확히 이것) */
export const yardLoadingStatus = (p: Page) =>
	p.getByRole('status').filter({ hasText: exactly(YARD_LOADING_TEXT) });

// ---------------------------------------------------------------- 불러오기 점 찾기

export interface Dot {
	/** CSS px, 뷰포트 기준 */
	x: number;
	y: number;
	w: number;
	h: number;
	/** 계산된 배경색 rgb() */
	bg: string;
	/** 자신 또는 조상에 aria-hidden="true"가 있다 */
	ariaHidden: boolean;
	/** 자신과 조상의 opacity 곱 × filter brightness() 곱 */
	light: number;
	/** 화면에 보인다(visibility, 크기, 곱한 opacity > 0.05) */
	shown: boolean;
}

export interface DotQuery {
	/** 한 변 CSS px(±0.6) */
	size: number;
	/** 배경색 rgb(). 없으면 colorOfText 글의 color */
	color?: string;
	/** 이 글이 정확히 적힌 요소의 계산된 color를 점 색으로 본다(currentColor 점) */
	colorOfText?: string;
}

/**
 * 화면의 점: 크기 size×size(±0.6)인 요소 중 배경색이 점 색인 것. 다른 점을 품은 요소(줄)는 뺀다.
 * 가정: 점 하나가 요소 하나다(가상 요소 ::before 점은 찾지 못한다, README).
 */
export async function findDots(page: Page, q: DotQuery): Promise<Dot[]> {
	return page.evaluate((q) => {
		const norm = (c: string) => c.replace(/\s+/g, '').toLowerCase();
		let color = q.color ? norm(q.color) : null;
		if (!color && q.colorOfText) {
			const want = q.colorOfText;
			const el = [...document.querySelectorAll<HTMLElement>('body *')].find(
				(e) => (e.textContent ?? '').trim() === want && ![...e.children].some((c) => (c.textContent ?? '').trim() === want)
			);
			color = el ? norm(getComputedStyle(el).color) : '__none__';
		}
		const lightOf = (el: Element) => {
			let v = 1;
			for (let n: Element | null = el; n; n = n.parentElement) {
				const cs = getComputedStyle(n);
				v *= Number.parseFloat(cs.opacity || '1');
				for (const m of cs.filter.matchAll(/brightness\(([\d.]+)(%?)\)/g)) {
					const x = Number.parseFloat(m[1] ?? '1');
					v *= m[2] === '%' ? x / 100 : x;
				}
			}
			return v;
		};
		const shownOf = (el: Element) => {
			const cs = getComputedStyle(el);
			if (cs.visibility !== 'visible' || cs.display === 'none') return false;
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) return false;
			let o = 1;
			for (let n: Element | null = el; n; n = n.parentElement) o *= Number.parseFloat(getComputedStyle(n).opacity || '1');
			return o > 0.05;
		};
		const hits: Element[] = [];
		for (const el of document.querySelectorAll('body *')) {
			const r = el.getBoundingClientRect();
			if (Math.abs(r.width - q.size) > 0.6 || Math.abs(r.height - q.size) > 0.6) continue;
			if (norm(getComputedStyle(el).backgroundColor) !== color) continue;
			hits.push(el);
		}
		const leaves = hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)));
		return leaves
			.map((el) => {
				const r = el.getBoundingClientRect();
				return {
					x: r.x,
					y: r.y,
					w: r.width,
					h: r.height,
					bg: getComputedStyle(el).backgroundColor,
					ariaHidden: el.closest('[aria-hidden="true"]') !== null,
					light: lightOf(el),
					shown: shownOf(el)
				};
			})
			.sort((a, b) => a.x - b.x);
	}, q);
}

/** 지금 보이는 점 */
export async function shownDots(page: Page, q: DotQuery): Promise<Dot[]> {
	return (await findDots(page, q)).filter((d) => d.shown);
}

/** 글이 정확히 text인 요소가 보이는가(visibility·크기·곱한 opacity) — 점과 같은 순간에 재려고 한 번에 읽는다 */
export async function textAndDotsShown(page: Page, text: string, q: DotQuery): Promise<{ text: boolean; dots: number }> {
	const dots = await shownDots(page, q);
	const textShown = await page.evaluate((want) => {
		const el = [...document.querySelectorAll<HTMLElement>('body *')].find(
			(e) => (e.textContent ?? '').trim() === want && ![...e.children].some((c) => (c.textContent ?? '').trim() === want)
		);
		if (!el) return false;
		const cs = getComputedStyle(el);
		if (cs.visibility !== 'visible' || cs.display === 'none') return false;
		const r = el.getBoundingClientRect();
		if (r.width < 1 || r.height < 1) return false;
		let o = 1;
		for (let n: Element | null = el; n; n = n.parentElement) o *= Number.parseFloat(getComputedStyle(n).opacity || '1');
		return o > 0.05;
	}, text);
	return { text: textShown, dots: dots.length };
}

/** 점 셋의 움직임을 Web Animations로 멈춰 두고 시각을 옮겨 가며 잰 값 */
export interface DotTimeline {
	/** 잰 시각(ms, 멈춘 때부터) */
	times: number[];
	/** tops[i][k]: 점 i의 k번째 시각 위쪽 y(CSS px) */
	tops: number[][];
	/** lights[i][k]: 점 i의 밝기(opacity 곱 × brightness 곱) */
	lights: number[][];
	/** 찾은 애니메이션 수 */
	animations: number;
	/** 점 애니메이션의 반복 수(Infinity면 끝없음) */
	iterations: number[];
}

/**
 * 점(aria-hidden 안 size×size 점 색 요소)에 걸린 애니메이션(CSS 애니메이션·Web Animations)을 모두 멈추고,
 * 각 애니메이션의 지금 시각에 t를 더해 가며 점의 자리·밝기를 잰다. 점끼리의 시차는 그대로 남는다.
 * 가정: 점 움직임이 document.getAnimations()에 잡힌다(README).
 */
export async function sampleDots(page: Page, q: DotQuery, from: number, to: number, step: number): Promise<DotTimeline> {
	return page.evaluate(
		({ q, from, to, step }) => {
			const norm = (c: string) => c.replace(/\s+/g, '').toLowerCase();
			const color = norm(q.color ?? '');
			const hits: Element[] = [];
			for (const el of document.querySelectorAll('body *')) {
				const r = el.getBoundingClientRect();
				if (Math.abs(r.width - q.size) > 0.6 || Math.abs(r.height - q.size) > 0.6) continue;
				if (norm(getComputedStyle(el).backgroundColor) !== color) continue;
				hits.push(el);
			}
			const dots = hits
				.filter((el) => !hits.some((o) => o !== el && el.contains(o)))
				.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
			const related = (t: Element | null) => !!t && dots.some((d) => d === t || d.contains(t) || t.contains(d));
			const anims = document.getAnimations().filter((a) => {
				const eff = a.effect;
				return eff instanceof KeyframeEffect && related(eff.target);
			});
			const dotAnims = anims.filter((a) => {
				const eff = a.effect as KeyframeEffect;
				return dots.some((d) => d === eff.target || d.contains(eff.target));
			});
			const iterations = dotAnims.map((a) => a.effect?.getComputedTiming().iterations ?? 0);
			const base = anims.map((a) => {
				a.pause();
				const c = a.currentTime;
				return typeof c === 'number' ? c : 0;
			});
			const lightOf = (el: Element) => {
				let v = 1;
				for (let n: Element | null = el; n; n = n.parentElement) {
					const cs = getComputedStyle(n);
					v *= Number.parseFloat(cs.opacity || '1');
					for (const m of cs.filter.matchAll(/brightness\(([\d.]+)(%?)\)/g)) {
						const x = Number.parseFloat(m[1] ?? '1');
						v *= m[2] === '%' ? x / 100 : x;
					}
				}
				return v;
			};
			const times: number[] = [];
			const tops: number[][] = dots.map(() => []);
			const lights: number[][] = dots.map(() => []);
			for (let t = from; t <= to + 1e-9; t += step) {
				anims.forEach((a, i) => {
					a.currentTime = (base[i] ?? 0) + t;
				});
				times.push(t);
				dots.forEach((d, i) => {
					tops[i]?.push(d.getBoundingClientRect().y);
					lights[i]?.push(lightOf(d));
				});
			}
			anims.forEach((a, i) => {
				a.currentTime = base[i] ?? 0;
				a.play();
			});
			return { times, tops, lights, animations: anims.length, iterations };
		},
		{ q, from, to, step }
	);
}

/** 시각 t(ms)에 가장 가까운 표본 번호 */
export const indexAt = (times: readonly number[], t: number) => {
	let best = 0;
	for (let i = 1; i < times.length; i += 1) {
		if (Math.abs((times[i] ?? 0) - t) < Math.abs((times[best] ?? 0) - t)) best = i;
	}
	return best;
};

/** 앞뒤 공백 말고 글이 정확히 text인 첫 요소의 상자와 글자 범위(Range) 상자 */
export async function textBoxes(
	page: Page,
	text: string
): Promise<{ el: { x: number; y: number; w: number; h: number }; glyphs: { x: number; y: number; w: number; h: number } } | null> {
	return page.evaluate((want) => {
		const el = [...document.querySelectorAll<HTMLElement>('body *')].find(
			(e) => (e.textContent ?? '').trim() === want && ![...e.children].some((c) => (c.textContent ?? '').trim() === want)
		);
		if (!el) return null;
		const r = el.getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(el);
		const g = range.getBoundingClientRect();
		return { el: { x: r.x, y: r.y, w: r.width, h: r.height }, glyphs: { x: g.x, y: g.y, w: g.width, h: g.height } };
	}, text);
}

// ---------------------------------------------------------------- 시계

/**
 * 페이지 시계를 멈춘다(시간은 runFor로만 간다). 페이지를 열기 전에도, 연 뒤에도 부를 수 있다.
 * 느린 러너에서 "Cannot fast-forward to the past"가 나면 시각을 다시 읽는다(azit-bubble/world.ts freezeClock과 같은 방식).
 */
export async function freezeClock(page: Page): Promise<void> {
	for (let attempt = 1; ; attempt += 1) {
		const now = await page.evaluate(() => Date.now()).catch(() => Date.now());
		try {
			await page.clock.pauseAt(now + 50);
			return;
		} catch (e) {
			if (attempt >= 8 || !/to the past/i.test(String(e))) throw e;
		}
	}
}

/** 멈춘 시계에서 locator가 보일 때까지 16ms씩 시계를 옮긴다(장면 그리기가 requestAnimationFrame을 기다릴 수 있다). 옮긴 ms를 돌려준다 */
export async function runUntilVisible(page: Page, target: Locator, maxMs = 20_000): Promise<number> {
	let moved = 0;
	while (moved <= maxMs) {
		if (await target.isVisible().catch(() => false)) return moved;
		await page.clock.runFor(16);
		moved += 16;
	}
	await expect(target).toBeVisible({ timeout: 1 });
	return moved;
}

// ---------------------------------------------------------------- 트리 가장자리 픽셀

/** 트리 둘레 화면 사진을 찍는 틀(트리 버튼 상자 + 여백). 사진은 CSS px 배율 */
export interface TreeClip {
	x: number;
	y: number;
	width: number;
	height: number;
	/** 틀 안에서 트리 버튼 상자의 자리 */
	box: { left: number; top: number; width: number; height: number };
}

export const CLIP_PAD = 8;

export async function treeClip(tree: Locator): Promise<TreeClip> {
	const b = await tree.boundingBox();
	if (!b) throw new Error('트리 버튼 상자가 없다');
	const page = tree.page();
	const vp = page.viewportSize() ?? { width: 390, height: 844 };
	const x = Math.max(0, Math.floor(b.x - CLIP_PAD));
	const y = Math.max(0, Math.floor(b.y - CLIP_PAD));
	const right = Math.min(vp.width, Math.ceil(b.x + b.width + CLIP_PAD));
	const bottom = Math.min(vp.height, Math.ceil(b.y + b.height + CLIP_PAD));
	return {
		x,
		y,
		width: right - x,
		height: bottom - y,
		box: { left: b.x - x, top: b.y - y, width: b.width, height: b.height }
	};
}

/**
 * 틀의 화면 사진을 찍어 페이지 안 저장소(window.__yl)에 이름으로 둔다. 픽셀 계산은 페이지 안에서 한다(큰 배열을 옮기지 않으려고).
 * 사진은 화면에 그려진 그대로다: 캔버스든 CSS든 트리 가장자리를 어떻게 그렸는지와 상관없다.
 */
export async function shoot(page: Page, clip: TreeClip, name: string): Promise<void> {
	const png = await page.screenshot({
		clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height },
		scale: 'css',
		animations: 'allow',
		caret: 'hide'
	});
	await page.evaluate(
		async ({ b64, name }) => {
			const w = window as unknown as { __yl?: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
			w.__yl ??= {};
			const bin = atob(b64);
			const bytes = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
			const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
			const c = document.createElement('canvas');
			c.width = bmp.width;
			c.height = bmp.height;
			const ctx = c.getContext('2d', { willReadFrequently: true });
			if (!ctx) throw new Error('2d 문맥 없음');
			ctx.drawImage(bmp, 0, 0);
			w.__yl[name] = { w: bmp.width, h: bmp.height, d: ctx.getImageData(0, 0, bmp.width, bmp.height).data };
		},
		{ b64: png.toString('base64'), name }
	);
}

/** 사진 속 색 c(±tol, 유클리드 거리)인 픽셀 수 */
export async function colorCount(page: Page, name: string, c: Rgb, tol: number): Promise<number> {
	return page.evaluate(
		({ name, c, tol }) => {
			const f = (window as unknown as { __yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }> }).__yl[name];
			if (!f) throw new Error(`사진 없음: ${name}`);
			let n = 0;
			for (let i = 0; i < f.d.length; i += 4) {
				const dr = (f.d[i] ?? 0) - c[0];
				const dg = (f.d[i + 1] ?? 0) - c[1];
				const db = (f.d[i + 2] ?? 0) - c[2];
				if (dr * dr + dg * dg + db * db <= tol * tol) n += 1;
			}
			return n;
		},
		{ name, c, tol }
	);
}

/** 사진 a에서 색 c(±tol)이고 사진 ref에서는 c가 아닌 픽셀 수(새로 생긴 그 색) */
export async function newColorCount(page: Page, a: string, ref: string, c: Rgb, tol: number): Promise<number> {
	return page.evaluate(
		({ a, ref, c, tol }) => {
			const w = window as unknown as { __yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
			const f = w.__yl[a];
			const r = w.__yl[ref];
			if (!f || !r) throw new Error('사진 없음');
			const is = (d: Uint8ClampedArray, i: number) => {
				const dr = (d[i] ?? 0) - c[0];
				const dg = (d[i + 1] ?? 0) - c[1];
				const db = (d[i + 2] ?? 0) - c[2];
				return dr * dr + dg * dg + db * db <= tol * tol;
			};
			let n = 0;
			const len = Math.min(f.d.length, r.d.length);
			for (let i = 0; i < len; i += 4) if (is(f.d, i) && !is(r.d, i)) n += 1;
			return n;
		},
		{ a, ref, c, tol }
	);
}

/** 노랑으로 보는 거리(블렌드 알파 약 0.85 이상) */
export const GOLD_TOL = 40;

/**
 * 가장자리 자리(mask): peak 사진에서 노랑이고 ref 사진에서 노랑이 아닌 픽셀. 트리 별 같은 원래 노란 그림은 ref에도 있어 빠진다.
 * 자리 수를 돌려준다.
 */
export async function makeRingMask(page: Page, peak: string, ref: string): Promise<number> {
	return page.evaluate(
		({ peak, ref, gold, tol }) => {
			const w = window as unknown as {
				__yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
				__ylMask?: number[];
			};
			const p = w.__yl[peak];
			const r = w.__yl[ref];
			if (!p || !r) throw new Error('사진 없음');
			const isGold = (d: Uint8ClampedArray, i: number) => {
				const dr = (d[i] ?? 0) - gold[0];
				const dg = (d[i + 1] ?? 0) - gold[1];
				const db = (d[i + 2] ?? 0) - gold[2];
				return dr * dr + dg * dg + db * db <= tol * tol;
			};
			const mask: number[] = [];
			const n = Math.min(p.d.length, r.d.length);
			for (let i = 0; i < n; i += 4) if (isGold(p.d, i) && !isGold(r.d, i)) mask.push(i);
			w.__ylMask = mask;
			return mask.length;
		},
		{ peak, ref, gold: GOLD, tol: GOLD_TOL }
	);
}

/**
 * 가장자리 자리마다 "ref 색에서 노랑 쪽으로 얼마나 섞였나"(알파 추정)를 구해, 노랑이 조금이라도(알파 ≥ 0.06) 섞인 자리의 몫(0–1).
 * 노랑 쪽 직선에서 먼 색(흰 말풍선이 덮음 등)은 세지 않는다. 그래서 "숨쉬듯(20%까지만 어두워짐)"과 "쉼(완전히 꺼짐)"을 가른다.
 */
export async function ringShare(page: Page, name: string, ref: string): Promise<number> {
	return page.evaluate(
		({ name, ref, gold }) => {
			const w = window as unknown as {
				__yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
				__ylMask?: number[];
			};
			const f = w.__yl[name];
			const r = w.__yl[ref];
			const mask = w.__ylMask ?? [];
			if (!f || !r) throw new Error('사진 없음');
			if (mask.length === 0) return 0;
			let on = 0;
			for (const i of mask) {
				const v = [(f.d[i] ?? 0) - (r.d[i] ?? 0), (f.d[i + 1] ?? 0) - (r.d[i + 1] ?? 0), (f.d[i + 2] ?? 0) - (r.d[i + 2] ?? 0)];
				const g = [gold[0] - (r.d[i] ?? 0), gold[1] - (r.d[i + 1] ?? 0), gold[2] - (r.d[i + 2] ?? 0)];
				const gg = g[0]! * g[0]! + g[1]! * g[1]! + g[2]! * g[2]!;
				if (gg < 1) continue;
				const a = (v[0]! * g[0]! + v[1]! * g[1]! + v[2]! * g[2]!) / gg;
				const res = Math.hypot(v[0]! - a * g[0]!, v[1]! - a * g[1]!, v[2]! - a * g[2]!);
				if (a >= 0.06 && a <= 1.25 && res <= 30) on += 1;
			}
			return on / mask.length;
		},
		{ name, ref, gold: GOLD }
	);
}

/** 가장자리 자리 안에 한 변 side px 정사각이 통째로 들어가는 곳이 있는가(선 굵기 검사: 2px 선에는 4×4가 들어가지 않는다) */
export async function maskHasSolidSquare(page: Page, name: string, side: number): Promise<boolean> {
	return page.evaluate(
		({ name, side }) => {
			const w = window as unknown as {
				__yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
				__ylMask?: number[];
			};
			const f = w.__yl[name];
			if (!f) throw new Error('사진 없음');
			const set = new Set((w.__ylMask ?? []).map((i) => i / 4));
			for (const p of set) {
				const x = p % f.w;
				const y = Math.floor(p / f.w);
				if (x + side > f.w || y + side > f.h) continue;
				let all = true;
				for (let dy = 0; dy < side && all; dy += 1) {
					for (let dx = 0; dx < side && all; dx += 1) if (!set.has((y + dy) * f.w + x + dx)) all = false;
				}
				if (all) return true;
			}
			return false;
		},
		{ name, side }
	);
}

/** 트리 버튼 상자 네 귀퉁이(한 변 side px 정사각) 안에서 두 사진의 색이 다른(채널 차 > 16) 픽셀 수. 네모 테두리를 잡는다 */
export async function cornerChange(page: Page, a: string, b: string, clip: TreeClip, side = 14): Promise<number> {
	return page.evaluate(
		({ a, b, box, side }) => {
			const w = window as unknown as { __yl: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
			const f = w.__yl[a];
			const g = w.__yl[b];
			if (!f || !g) throw new Error('사진 없음');
			const L = Math.round(box.left);
			const T = Math.round(box.top);
			const R = Math.round(box.left + box.width) - side;
			const B = Math.round(box.top + box.height) - side;
			let n = 0;
			for (const [cx, cy] of [
				[L, T],
				[R, T],
				[L, B],
				[R, B]
			] as const) {
				for (let y = cy; y < cy + side; y += 1) {
					for (let x = cx; x < cx + side; x += 1) {
						if (x < 0 || y < 0 || x >= f.w || y >= f.h) continue;
						const i = (y * f.w + x) * 4;
						const d = Math.max(
							Math.abs((f.d[i] ?? 0) - (g.d[i] ?? 0)),
							Math.abs((f.d[i + 1] ?? 0) - (g.d[i + 1] ?? 0)),
							Math.abs((f.d[i + 2] ?? 0) - (g.d[i + 2] ?? 0))
						);
						if (d > 16) n += 1;
					}
				}
			}
			return n;
		},
		{ a, b, box: clip.box, side }
	);
}

/** 가장자리가 "있다"로 보는 노랑 픽셀 증가 수(트리 둘레 2px 선은 390 폭에서 수천 픽셀이다) */
export const RING_MIN = 300;

/** 같은 값이 이어진 구간(시작·끝 표본 번호) */
export function runsOf(flags: readonly boolean[]): { start: number; end: number }[] {
	const out: { start: number; end: number }[] = [];
	let s = -1;
	flags.forEach((f, i) => {
		if (f && s < 0) s = i;
		if (!f && s >= 0) {
			out.push({ start: s, end: i - 1 });
			s = -1;
		}
	});
	if (s >= 0) out.push({ start: s, end: flags.length - 1 });
	return out;
}
