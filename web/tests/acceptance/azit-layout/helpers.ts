// 아지트 배치 (가) 2차(#543) 인수 테스트의 잣대. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 화면에 놓인 상자와 computed style만 잰다. 구현의 클래스·토큰 이름은 보지 않는다.
// 명세: docs/design/flows/11-azit-diary.md "아지트 배치 (가) 2차: 공통과 내 아지트", "배치 (가) 2차: 남의 아지트".
import { expect, type Locator, type Page } from '@playwright/test';

/** 상자 허용 오차(±1px, center-column과 같다) */
export const TOL = 1;

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

export async function boxOf(l: Locator, what: string): Promise<Box> {
	const b = await l.boundingBox();
	if (!b) throw new Error(`${what}: 상자가 없다(보이지 않는다)`);
	return b;
}

export const near = (a: number, b: number, tol = TOL) => Math.abs(a - b) <= tol;

export function sameBox(a: Box, b: Box, tol = TOL): boolean {
	return near(a.x, b.x, tol) && near(a.y, b.y, tol) && near(a.width, b.width, tol) && near(a.height, b.height, tol);
}

export const fmt = (b: Box) =>
	`x ${b.x.toFixed(1)} y ${b.y.toFixed(1)} 폭 ${b.width.toFixed(1)} 높이 ${b.height.toFixed(1)}`;

/** system.md 10-1 칸: W ≥ 900이면 480, 아니면 min(W, 440). 가로 가운데(center-column/helpers.ts columnFor와 같은 표) */
export function columnFor(viewportWidth: number): { x: number; width: number } {
	const width = viewportWidth >= 900 ? 480 : Math.min(viewportWidth, 440);
	return { x: (viewportWidth - width) / 2, width };
}

/**
 * 방 높이 규칙(flows 11 "방 높이 규칙" 표, ❓Q11-543c 정함 B 12-18). 화면 폭·화면 높이(뷰포트, px)로만 정한다.
 * 폭 900 이상 → 340. 폭 900 미만: 높이 > 700 → 380, 651–700 → 300, ≤ 650 → 280.
 */
export function roomHeightFor(viewportWidth: number, viewportHeight: number): number {
	if (viewportWidth >= 900) return 340;
	if (viewportHeight > 700) return 380;
	if (viewportHeight > 650) return 300;
	return 280;
}

/**
 * 방 폭과 x(flows 11 "방 크기 값"): 폭 900 이상이면 가운데 칸 480, 폭 440 이하면 화면 폭·x 0.
 * 441–899는 flows("화면 폭")와 system.md 10-1(칸 min(W, 440))이 갈라져 null(재지 않는다, README "모호한 점").
 */
export function roomColumnFor(viewportWidth: number): { x: number; width: number } | null {
	if (viewportWidth >= 900) return { x: (viewportWidth - 480) / 2, width: 480 };
	if (viewportWidth <= 440) return { x: 0, width: viewportWidth };
	return null;
}

/** 고정 창 크기를 테스트가 정하는 묶음을 chromium-360에서 건너뛸 때의 사유(center-column 관례) */
export const FIXED_VIEWPORT_SKIP = '창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)';

// ----- 화면 요소 -----

/** 아래 탭 막대: "더보기" 링크가 든 navigation */
export const tabBar = (p: Page) =>
	p.getByRole('navigation').filter({ has: p.getByRole('link', { name: '더보기', exact: true }) });

/** 내 아지트 방 그림(azit-tab-copy.md 9절). 이 상자가 "방"이다 */
export const myRoom = (p: Page) => p.getByRole('img', { name: '내 아지트 방', exact: true });
/** 남의 아지트 방 그림("{닉네임}의 아지트 방", azit-tab-copy.md 9절 "roomArt"). 이 상자가 "방"이다 */
export const ownerRoom = (p: Page, nickname: string) =>
	p.getByRole('img', { name: `${nickname}의 아지트 방`, exact: true });

/** 내 아지트 목록 영역: role=list, 접근 이름 = 목록 칸 머리 글자("기념품" 류, 문구 content-writer) */
export const MY_LIST_NAME = /기념품/;
export const myList = (p: Page) => p.getByRole('list', { name: MY_LIST_NAME });
/** 남의 아지트 목록 영역: role=list, 접근 이름 "함께한 시즌"(flows 11 "목록 칸 머리") */
export const VISIT_LIST_NAME = '함께한 시즌';
export const visitList = (p: Page) => p.getByRole('list', { name: VISIT_LIST_NAME, exact: true });

/** 목록 칸 머리: 아래 탭·목록 밖에 보이는, 글이 목록 접근 이름과 같은 요소 하나 */
export async function listHeader(page: Page, list: Locator): Promise<Locator> {
	const name = await list.evaluate((el) => {
		const by = el.getAttribute('aria-labelledby');
		if (by) {
			return by
				.split(/\s+/)
				.map((id) => document.getElementById(id)?.textContent ?? '')
				.join(' ')
				.trim();
		}
		return (el.getAttribute('aria-label') ?? '').trim();
	});
	if (!name) throw new Error('목록 영역에 접근 이름이 없다');
	return page
		.getByText(name, { exact: true })
		.filter({ visible: true })
		.and(page.locator(':not([role="list"] *):not(nav *)'))
		.first();
}

// ----- 스크롤 -----

export interface ListScroll {
	top: number;
	scrollHeight: number;
	clientHeight: number;
}

export async function listScroll(list: Locator): Promise<ListScroll> {
	return list.evaluate((el) => ({ top: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
}

/**
 * 문서(창) 스크롤 자리를 바꾼다. where: 맨 위·가운데·맨 아래.
 * 12-24 #737(flows 11 "방 화면 공통 배치" 문서 스크롤, C-737l): 목록 영역에 안쪽 스크롤이 없어 목록 끝으로 가려면 문서를 내린다.
 */
export async function scrollDocumentTo(page: Page, where: 'top' | 'middle' | 'bottom'): Promise<void> {
	await page.evaluate((w) => {
		const el = document.scrollingElement ?? document.documentElement;
		const max = el.scrollHeight - window.innerHeight;
		window.scrollTo(0, w === 'top' ? 0 : w === 'bottom' ? max : Math.round(max / 2));
	}, where);
	await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** 앞 판 이름. 12-24부터 목록이 아니라 문서를 스크롤한다(scrollDocumentTo) */
export async function scrollListTo(list: Locator, where: 'top' | 'middle' | 'bottom'): Promise<void> {
	await scrollDocumentTo(list.page(), where);
}

/** 문서(창) 스크롤 상태 */
export async function docScroll(page: Page): Promise<{ scrollY: number; scrollHeight: number; innerHeight: number }> {
	return page.evaluate(() => ({
		scrollY: window.scrollY,
		scrollHeight: document.documentElement.scrollHeight,
		innerHeight: window.innerHeight
	}));
}

/**
 * 12-24 #737(11-4): 방 화면의 목록 영역에 안쪽 스크롤이 없다. 화면 안 모든 목록(role=list·ul·ol)이 넘치는 스크롤 칸이 아니다
 * (scrollHeight = clientHeight, overflow-y가 auto·scroll이면서 넘치는 것이 없다). 앞 판 "문서 높이 = 화면 높이"를 덮는다.
 */
export async function expectNoInnerListScroll(page: Page, what: string): Promise<void> {
	const bad = await page.evaluate((tol) => {
		const out: string[] = [];
		for (const el of Array.from(document.querySelectorAll('[role="list"], ul, ol'))) {
			const h = el as HTMLElement;
			if (h.closest('nav')) continue;
			const cs = getComputedStyle(h);
			const scrolls = /(auto|scroll)/.test(cs.overflowY) && h.scrollHeight > h.clientHeight + tol;
			if (scrolls || h.scrollTop > tol) out.push(`${h.getAttribute('aria-label') ?? h.tagName}: ${h.scrollHeight}/${h.clientHeight}`);
		}
		return out;
	}, TOL);
	expect(bad, `${what}: 안쪽 스크롤이 있는 목록`).toEqual([]);
}

// ----- 더 있다는 표시(그림자) -----

export interface EdgeShade {
	/** 목록 영역 위 가장자리 8px 띠가 가운데 띠보다 어두운 정도(밝기 0–255) */
	top: number;
	/** 아래 가장자리 8px 띠가 가운데 띠보다 어두운 정도 */
	bottom: number;
}

/**
 * 목록 영역 가장자리 그림자를 잰다. 카드가 없는 왼쪽 여백 세로줄(목록 영역 왼쪽 끝부터 첫 카드 왼쪽 끝 앞까지)에서
 * 위 8px·아래 8px 띠의 평균 밝기를 가운데 10px 띠와 비교한다. 그림자(검정 0→55%, 30px)가 있으면 가장자리 띠가 크게 어둡다.
 * 여백이 4px보다 좁으면 잴 수 없다고 던진다(README "모호한 점").
 */
export async function edgeShade(page: Page, list: Locator): Promise<EdgeShade> {
	// 12-24: 목록이 문서와 함께 길어져 화면 밖으로 나간다. 보이는 부분(화면 위 끝·머리 아래부터 아래 탭 위까지)만 잰다
	const whole = await boxOf(list, '목록 영역');
	const tabsTop = (await boxOf(tabBar(page), '아래 탭')).y;
	const y0 = Math.max(whole.y, 0);
	const y1 = Math.min(whole.y + whole.height, tabsTop);
	const box = { x: whole.x, y: y0, width: whole.width, height: Math.max(20, y1 - y0) };
	// 카드 왼쪽 끝: 목록 안에서 무언가 그려지는(바탕색·테두리·그림·글이 있는) 요소 중 가장 왼쪽
	const cardLeft = await list.evaluate((el) => {
		const drawn = (e: Element) => {
			const cs = getComputedStyle(e);
			if (['SVG', 'IMG', 'CANVAS'].includes(e.tagName.toUpperCase())) return true;
			if (cs.backgroundImage !== 'none') return true;
			if (!/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(cs.backgroundColor)) return true;
			if (parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderTopWidth) > 0) return true;
			return Array.from(e.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
		};
		const full = el.getBoundingClientRect().width;
		const xs = Array.from(el.querySelectorAll('*'))
			.filter(drawn)
			.map((e) => e.getBoundingClientRect())
			// 목록 폭을 다 덮는 층(그림자 층 등)은 카드가 아니다
			.filter((r) => r.width > 0 && r.height > 0 && r.width < full - 4)
			.map((r) => r.left);
		return xs.length ? Math.min(...xs) : el.getBoundingClientRect().right;
	});
	const margin = Math.floor(cardLeft - box.x) - 2;
	if (margin < 4) throw new Error(`목록 영역 왼쪽 여백(${margin}px)이 좁아 그림자를 잴 수 없다`);
	const png = await page.screenshot({
		clip: { x: box.x, y: box.y, width: box.width, height: box.height },
		animations: 'disabled',
		scale: 'css'
	});
	return page.evaluate(
		async ({ b64, marginPx }) => {
			const img = new Image();
			img.src = `data:image/png;base64,${b64}`;
			await img.decode();
			const c = document.createElement('canvas');
			c.width = img.width;
			c.height = img.height;
			const ctx = c.getContext('2d');
			if (!ctx) throw new Error('canvas 없음');
			ctx.drawImage(img, 0, 0);
			const x0 = 1;
			const x1 = Math.max(x0 + 2, Math.min(img.width, Math.round(marginPx)));
			const mean = (y0: number, y1: number) => {
				const d = ctx.getImageData(x0, y0, x1 - x0, Math.max(1, y1 - y0)).data;
				let s = 0;
				let n = 0;
				for (let k = 0; k < d.length; k += 4) {
					s += 0.2126 * (d[k] ?? 0) + 0.7152 * (d[k + 1] ?? 0) + 0.0722 * (d[k + 2] ?? 0);
					n += 1;
				}
				return n ? s / n : 0;
			};
			const h = img.height;
			const mid = mean(Math.round(h / 2) - 5, Math.round(h / 2) + 5);
			return { top: mid - mean(0, 8), bottom: mid - mean(h - 8, h) };
		},
		{ b64: png.toString('base64'), marginPx: margin }
	);
}

/** 그림자가 있다고 보는 어둠(밝기 0–255). 55% 검정 끝의 8px 띠는 밝은 바탕에서 80 넘게 어두워진다 */
export const SHADE_ON = 15;
/** 그림자가 없다고 보는 어둠 */
export const SHADE_OFF = 6;

export async function expectShade(
	page: Page,
	list: Locator,
	want: { top: boolean; bottom: boolean },
	what: string
): Promise<void> {
	await expect
		.poll(
			async () => {
				const s = await edgeShade(page, list);
				const ok = (v: number, on: boolean) => (on ? v >= SHADE_ON : v <= SHADE_OFF);
				return ok(s.top, want.top) && ok(s.bottom, want.bottom)
					? 'ok'
					: `${what}: 위 어둠 ${s.top.toFixed(1)}(${want.top ? '있어야' : '없어야'}), 아래 어둠 ${s.bottom.toFixed(1)}(${want.bottom ? '있어야' : '없어야'})`;
			},
			{ timeout: 3_000 }
		)
		.toBe('ok');
}

// ----- 고정되는 것 -----

export interface Fixed {
	room: Box;
	header: Box;
	list: Box;
	tabs: Box;
	/** 머리의 글(남의 아지트: O의 닉네임). 없으면 null */
	head: Box | null;
}

/** 화면 맨 위 100px 안에 글이 정확히 text인 글 줄의 상자(머리). 없으면 null */
export async function headTextBox(page: Page, text: string): Promise<Box | null> {
	return page.evaluate((t) => {
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			if ((n.textContent ?? '').trim() !== t) continue;
			const range = document.createRange();
			range.selectNodeContents(n);
			const r = range.getBoundingClientRect();
			if (r.width > 0 && r.height > 0 && r.top >= -1 && r.bottom <= 100) {
				return { x: r.x, y: r.y, width: r.width, height: r.height };
			}
		}
		return null;
	}, text);
}

export async function fixedBoxes(page: Page, room: Locator, list: Locator, headText?: string): Promise<Fixed> {
	return {
		room: await boxOf(room, '방'),
		header: await boxOf(await listHeader(page, list), '목록 칸 머리'),
		list: await boxOf(list, '목록 영역'),
		tabs: await boxOf(tabBar(page), '아래 탭'),
		head: headText === undefined ? null : await headTextBox(page, headText)
	};
}

/**
 * 고정되는 것이 그대로인가. 12-24 #737(11-3): 머리와 아래 탭 둘뿐이다. 방·목록 칸 머리·목록은 문서와 함께 위로 지나간다
 * (앞 판: 방·칸 머리·목록 영역도 고정).
 */
export function fixedProblems(before: Fixed, after: Fixed): string[] {
	const out: string[] = [];
	for (const k of ['tabs'] as const) {
		if (!sameBox(before[k], after[k])) out.push(`${k}: ${fmt(before[k])} → ${fmt(after[k])}`);
	}
	if (before.head || after.head) {
		if (!before.head || !after.head || !sameBox(before.head, after.head)) {
			out.push(`머리 글: ${before.head ? fmt(before.head) : '없음'} → ${after.head ? fmt(after.head) : '없음'}`);
		}
	}
	return out;
}

/**
 * 칸 머리는 방 아래, 목록은 칸 머리 아래에서 시작하고 안쪽 스크롤이 없다.
 * 12-24 #737: 앞 판 "목록 영역 아래 끝 = 아래 탭 위 끝"(목록만 스크롤)을 덮는다. 문서 맨 아래에서 마지막 카드가 아래 탭 위에 있는지는
 * expectLastItemAboveTabsAtBottom이 본다.
 */
export async function expectListAreaBetweenHeaderAndTabs(page: Page, list: Locator, room: Locator): Promise<void> {
	const f = await fixedBoxes(page, room, list);
	expect(f.header.y, '칸 머리가 방 아래에 있다').toBeGreaterThanOrEqual(f.room.y + f.room.height - TOL);
	expect(f.list.y, '목록 영역이 칸 머리 아래에서 시작한다').toBeGreaterThanOrEqual(f.header.y + f.header.height - TOL);
	await expectNoInnerListScroll(page, '목록 영역');
}

/** 11-1·11-2·11-7: 문서를 맨 아래까지 내리면 목록의 마지막 항목 위·아래 끝이 머리 아래·아래 탭 위에 있다(잘리지 않는다) */
export async function expectLastItemAboveTabsAtBottom(page: Page, list: Locator, what: string): Promise<void> {
	await scrollDocumentTo(page, 'bottom');
	const items = list.getByRole('listitem');
	const n = await items.count();
	expect(n, `${what}: 항목이 있다`).toBeGreaterThan(0);
	const last = await boxOf(items.nth(n - 1), `${what}: 마지막 항목`);
	const tabs = await boxOf(tabBar(page), '아래 탭');
	expect(last.y + last.height, `${what}: 마지막 항목 아래 끝 ≤ 아래 탭 위 끝`).toBeLessThanOrEqual(tabs.y + TOL);
	expect(last.y, `${what}: 마지막 항목 위 끝이 화면 안(머리 아래)`).toBeGreaterThanOrEqual(56 - TOL);
}

// ----- computed style -----

/** 그 요소 안(자신 포함)에서 computed filter에 blur가 든 요소들의 filter 글자 */
export async function blurFilters(scope: Locator): Promise<string[]> {
	return scope.evaluate((root) =>
		[root, ...Array.from(root.querySelectorAll('*'))]
			.map((el) => getComputedStyle(el).filter)
			.filter((f) => f.includes('blur'))
	);
}

/** 문서 안 모든 요소 중 computed filter에 blur가 든 것의 수 */
export async function blurCountInDocument(page: Page): Promise<number> {
	return page.evaluate(
		() => Array.from(document.querySelectorAll('*')).filter((el) => getComputedStyle(el).filter.includes('blur')).length
	);
}

export async function waitFrames(page: Page): Promise<void> {
	await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

// ----- 시즌 안 화면의 띠 -----

export interface BandFacts {
	x: number;
	width: number;
	top: number;
	text: string;
	radii: string[];
	shadow: string;
	borderTop: number;
	borderBottom: number;
	hasArticle: boolean;
	squares64: number;
}

/**
 * 띠 = h1에서 위로 올라가며 처음으로 칸 폭(±1)을 채우는 조상. 띠가 칸보다 좁으면 더 위의 큰 덩어리(답까지 든 것)가 잡혀
 * 아래 검사(답 article 없음, 2 선)에서 걸린다.
 */
export async function bandFacts(page: Page): Promise<BandFacts | string> {
	const col = columnFor(page.viewportSize()?.width ?? 0);
	return page.getByRole('heading', { level: 1 }).evaluate(
		(h1, c) => {
			for (let e: HTMLElement | null = h1 as HTMLElement; e && e !== document.body; e = e.parentElement) {
				const r = e.getBoundingClientRect();
				if (r.width < c.width - 1) continue;
				const cs = getComputedStyle(e);
				const squares = Array.from(e.querySelectorAll('*')).filter((d) => {
					const b = d.getBoundingClientRect();
					return Math.abs(b.width - 64) <= 2 && Math.abs(b.height - 64) <= 2;
				}).length;
				return {
					x: r.left,
					width: r.width,
					top: r.top,
					text: e.innerText,
					radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius],
					shadow: cs.boxShadow,
					borderTop: parseFloat(cs.borderTopWidth),
					borderBottom: parseFloat(cs.borderBottomWidth),
					hasArticle: e.querySelector('article, [role="article"]') !== null,
					squares64: squares
				};
			}
			return '칸 폭을 채우는 h1 조상이 없다';
		},
		col
	);
}

export async function band(page: Page): Promise<BandFacts> {
	const f = await bandFacts(page);
	if (typeof f === 'string') throw new Error(f);
	return f;
}

// ----- 화면 픽셀 세로줄(시즌 안 머리 안 3, #567) -----

export type Rgb = [number, number, number];

/** 화면 좌표 x부터 폭 3px, y0..y1 세로줄의 줄(y)마다 평균 색. 결과[i] = y0 + i 줄 */
export async function rowRgb(page: Page, x: number, y0: number, y1: number): Promise<Rgb[]> {
	const png = await page.screenshot({
		clip: { x, y: y0, width: 3, height: y1 - y0 },
		animations: 'disabled',
		scale: 'css'
	});
	return page.evaluate(async (b64) => {
		const img = new Image();
		img.src = `data:image/png;base64,${b64}`;
		await img.decode();
		const c = document.createElement('canvas');
		c.width = img.width;
		c.height = img.height;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('canvas 없음');
		ctx.drawImage(img, 0, 0);
		const out: [number, number, number][] = [];
		for (let y = 0; y < img.height; y += 1) {
			const d = ctx.getImageData(0, y, img.width, 1).data;
			const n = d.length / 4;
			let r = 0;
			let g = 0;
			let b = 0;
			for (let k = 0; k < d.length; k += 4) {
				r += d[k] ?? 0;
				g += d[k + 1] ?? 0;
				b += d[k + 2] ?? 0;
			}
			out.push([r / n, g / n, b / n]);
		}
		return out;
	}, png.toString('base64'));
}

/**
 * 그 화면 점에 놓인 요소가 물려받은 테마 색 `--bg`(띠 바탕)와 `--ink`(먹 선)를 RGB로 읽는다.
 * 테마(전나무·밤 등)마다 값이 달라서 밝기 차이 고정값으로 보지 않고 이 두 색과 비교한다.
 */
export async function themeColours(page: Page, x: number, y: number): Promise<{ bg: Rgb; ink: Rgb }> {
	return page.evaluate(
		([px, py]) => {
			const at = document.elementFromPoint(px, py) ?? document.body;
			const cs = getComputedStyle(at);
			const toRgb = (v: string): [number, number, number] => {
				const probe = document.createElement('span');
				probe.style.color = v.trim();
				document.body.appendChild(probe);
				const m = /rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)/.exec(getComputedStyle(probe).color);
				probe.remove();
				return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [NaN, NaN, NaN];
			};
			return { bg: toRgb(cs.getPropertyValue('--bg')), ink: toRgb(cs.getPropertyValue('--ink')) };
		},
		[x, y] as const
	);
}

export const colourDistance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** 바탕과 같은 색으로 보는 거리 */
export const SAME_COLOUR = 10;

/** 그 줄 색이 먹 선인가: `--bg`보다 `--ink`에 가깝다 */
export const isInk = (px: Rgb, c: { bg: Rgb; ink: Rgb }) => colourDistance(px, c.ink) < colourDistance(px, c.bg);
/** 그 줄 색이 띠 바탕인가 */
export const isBg = (px: Rgb, c: { bg: Rgb; ink: Rgb }) => colourDistance(px, c.bg) <= SAME_COLOUR;

/**
 * 띠(안 3)를 칸 왼쪽 끝 +3px 세로줄로 잰다. 색은 그 자리 요소의 `--bg`·`--ink`(테마마다 다름)와 비교한다.
 * 반환: uniformUntil = y 0부터 `--bg`와 같은 색이 이어지는 마지막 줄, lineTop = `--ink`에 더 가까운 첫 줄(없으면 -1), lineRows = 그 선의 줄 수.
 */
export async function bandStrip(page: Page, maxY = 400): Promise<{ lineTop: number; lineRows: number; uniformUntil: number }> {
	const col = columnFor(page.viewportSize()?.width ?? 0);
	const c = await themeColours(page, col.x + 3, 20);
	const rows = await rowRgb(page, col.x + 3, 0, maxY);
	let uniformUntil = -1;
	for (let y = 0; y < rows.length && isBg(rows[y] ?? [NaN, NaN, NaN], c); y += 1) uniformUntil = y;
	const lineTop = rows.findIndex((px) => isInk(px, c));
	let lineRows = 0;
	if (lineTop >= 0) for (let y = lineTop; y < rows.length && isInk(rows[y] ?? [NaN, NaN, NaN], c); y += 1) lineRows += 1;
	return { lineTop, lineRows, uniformUntil };
}

/** 이 페이지에서 보냈지만 아직 끝나지 않은 요청 수를 센다. 페이지를 열기 전에 부른다 */
export function countPending(page: Page): () => number {
	const open = new Set<unknown>();
	page.on('request', (r) => open.add(r));
	page.on('requestfinished', (r) => open.delete(r));
	page.on('requestfailed', (r) => open.delete(r));
	return () => open.size;
}

/**
 * 화면이 다 그려질 때까지 기다린다: 끝나지 않은 요청이 없고, 문서 높이가 두 프레임 동안 같다.
 * 남의 아지트 시즌 안 화면은 첫 답이 보인 뒤에도 답마다 한마디를 늦게 받아 문서 높이가 바뀐다(#577 측정: 390에서 1790 → 1758, 360에서 1790 → 1835).
 * 그 전에 재고 내리면 위의 답 높이가 바뀐 만큼 스크롤 앵커가 scrollY를 옮겨 목표에 닿지 못한다(390 800 → 790, 360 800 → 816)
 */
export async function settled(page: Page, pending: () => number): Promise<void> {
	const twoFrames = () =>
		page.evaluate(
			() =>
				new Promise<[number, number]>((r) => {
					const a = document.documentElement.scrollHeight;
					requestAnimationFrame(() => requestAnimationFrame(() => r([a, document.documentElement.scrollHeight])));
				})
		);
	await expect
		.poll(async () => {
			if (pending() > 0) return false;
			const [a, b] = await twoFrames();
			return pending() === 0 && a === b;
		}, '요청이 끝나고 문서 높이가 두 프레임 동안 같다')
		.toBe(true);
}
