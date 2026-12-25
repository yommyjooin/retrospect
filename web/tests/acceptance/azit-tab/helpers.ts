// 내 아지트 탭(#489)과 지우기 확인 기념품 줄(#513)을 따라가는 손잡이와 정한 문구. 셀렉터는 역할·접근 가능한 이름·글만 쓴다
// (README "구현이 맞춰야 할 공개 이름"). 문구는 docs/content/azit-tab-copy.md(522a557, content-writer 확정) 그대로이고 이 파일의 COPY 한 곳에만 둔다.
// 문구가 바뀌면 PM이 COPY를 같은 작업에서 고친다.
import { expect, type Locator, type Page } from '@playwright/test';
import { AZIT_TAB_ON } from '../../../src/lib/features/azit/tab-switch';
import { reallyVisibleProblem } from '../visible';
import { installApi, type FakeApi, type FakeApiOptions } from './fake-api';

export { AZIT_TAB_ON };

export const AZIT_PATH = '/azit';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ----- 문구(azit-tab-copy.md) -----

export const COPY = {
	/** 1절 탭 이름. 브라우저 탭 제목은 "아지트 · Retrospect"(system.md 9-7) */
	tab: '아지트',
	docTitle: '아지트 · Retrospect',
	/** 2절 목록 없음 말풍선(마침표 없음) */
	bubble: '시즌에 답을 남기면 기념품이 도착해요',
	/** 3절 방 아래 두 버튼. 12-17 대표 결정(원문 "초대 코드로 들어가기, 새 시즌 만들기 로 맞추고"): 시즌 탭과 같은 글자 */
	enterByCode: '초대 코드로 들어가기',
	newSeason: '새 시즌 만들기',
	/** 4절 곧 올 기념품의 공개일 줄. date는 0-16 날짜 글자 */
	upcomingLine: (date: string) => `${date}에 열린 뒤 받아요`,
	/** 6절 */
	loading: '불러오는 중…',
	loadFailed: '기념품을 불러오지 못했어요',
	retry: '다시 시도하기',
	/** 7절 도착 장면 */
	arrivalTitle: '기념품이 도착했어요',
	place: '이 자리에 두기',
	arrivalArt: (name: string) => `${name}이 방 탁자 위에 놓였어요`,
	/** 8절 첫 책장 장면 */
	shelfTitle: '방에 책장이 놓였어요',
	shelfLine: '여기는 나만의 아지트예요',
	shelfArt: '방 한쪽에 놓인 책장',
	/** 9절 방 그림 접근 이름 */
	roomArt: '내 아지트 방',
	myIcon: '내 아이콘',
	bookshelf: '책장',
	/** 10절 확인 창 덧붙임(#513) */
	lostDelete: (name: string) => `이 답을 지우면 방의 ${name}도 사라져요`,
	lostPrivate: (name: string) => `이 답을 나만 보기로 바꾸면 방의 ${name}도 사라져요`
} as const;

/**
 * 기념품 이름 표(12-22 #691, flows 11 "기념품 이름 줄과 우표"): 대표가 (오브제, 해)마다 짓는다. 12/25 줄은 트리 × 2026 = "2026 회고 트리".
 * 우표 색 번호(0–11)도 이 표에 둔다(비면 공식 색). 대표가 새 이름을 지으면 PM이 이 표에 한 줄을 더한다.
 */
export const NAME_TABLE: readonly { objectType: string; year: number; name: string; postage: number | null }[] = [
	{ objectType: 'tree', year: 2026, name: '2026 회고 트리', postage: 0 }
];

/**
 * 기념품 이름: 이름 표에 있으면 그 이름, 없으면 "{해} {오브제 기본 이름}"(트리 = "크리스마스 트리", 예 "2027 크리스마스 트리").
 * 기본 이름이 정해지지 않은 오브제는 옛 5절 그대로 "{해} 기념품"(README "모호한 점" #691).
 */
export function keepsakeName(year: number, objectType = 'tree'): string {
	const row = NAME_TABLE.find((r) => r.objectType === objectType && r.year === year);
	if (row) return row.name;
	return objectType === 'tree' ? `${year} 크리스마스 트리` : `${year} 기념품`;
}

/** 아래 탭 이름, 왼쪽부터(PM 결정: AZIT_TAB_ON 켜짐 넷, 꺼짐 셋) */
export const TABS: readonly { name: string; path: string }[] = AZIT_TAB_ON
	? [
			{ name: '아지트', path: '/azit' },
			{ name: '다이어리', path: '/diary' },
			{ name: '시즌', path: '/seasons' },
			{ name: '더보기', path: '/more' }
		]
	: [
			{ name: '다이어리', path: '/diary' },
			{ name: '시즌', path: '/seasons' },
			{ name: '더보기', path: '/more' }
		];

// ----- 기기 키(flows 11 "첫 책장" 표, 도착 장면 표) -----

export const SHELF_KEY = 'seen:furniture-bookshelf';
export const keepsakeKey = (year: number) => `seen:keepsake-tree-${year}`;
/** 둘러보기 봄 키(../tour-seen.ts와 같은 두 키). 로그아웃 뒤에도 남는 다른 seen:* 키의 예 */
export const TOUR_KEYS = ['seen:tour-before', 'seen:tour-after'] as const;

const seenValue = () => JSON.stringify({ v: 1, seenAt: new Date().toISOString() });

/**
 * 페이지보다 먼저 심는다: 이 테스트에서 처음 연 문서에서만 기기 키를 정리한다. present는 적고(없을 때만), absent는 지운다
 * (끝이 *이면 그 앞 글자로 시작하는 키 모두).
 * 새로고침(같은 탭)에서는 다시 하지 않는다(sessionStorage 표시). 그래서 화면이 적은 키는 새로고침 뒤에도 남는다.
 */
export async function seedDeviceKeys(page: Page, present: readonly string[], absent: readonly string[] = []): Promise<void> {
	await page.addInitScript(
		([p, a, v]) => {
			try {
				if (sessionStorage.getItem('test:azit-tab-seeded') !== null) return;
				sessionStorage.setItem('test:azit-tab-seeded', '1');
				for (const k of Object.keys(localStorage)) {
					if (a.some((x) => (x.endsWith('*') ? k.startsWith(x.slice(0, -1)) : k === x))) localStorage.removeItem(k);
				}
				for (const k of p) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
			} catch {
				// 막힌 저장소
			}
		},
		[present, absent, seenValue()] as const
	);
}

/**
 * 장면 봄 키(seen:furniture-*, seen:keepsake-*)를 기기에 적지 못하게 한다(setItem이 QuotaExceededError). 다른 키는 그대로 적힌다.
 * 페이지보다 먼저 심는다(flows 11 "적지 못하면 장면을 띄우지 않는다").
 */
export async function blockSceneKeyWrites(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const descriptor = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem');
		const original = descriptor?.value as (this: Storage, key: string, value: string) => void;
		Storage.prototype.setItem = function setItem(this: Storage, key: string, value: string) {
			if (key.startsWith('seen:furniture') || key.startsWith('seen:keepsake')) {
				throw new DOMException('blocked by test', 'QuotaExceededError');
			}
			original.call(this, key, value);
		};
	});
}

/** 기기 키 값(없으면 null) */
export const storageValue = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** 기기의 seen:* 키 이름 모두 */
export const seenKeys = (page: Page) =>
	page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('seen:')).sort());

// ----- 화면 요소 -----

/** 아래 탭 막대: "더보기" 링크가 든 navigation */
export const tabBar = (p: Page) =>
	p.getByRole('navigation').filter({ has: p.getByRole('link', { name: '더보기', exact: true }) });
/** 아래 탭 하나(링크, 이름이 정확히 탭 글자. 아이콘은 장식이라 이름에 들지 않는다) */
export const tabLink = (p: Page, name: string) => tabBar(p).getByRole('link', { name, exact: true });

export const roomArt = (p: Page) => p.getByRole('img', { name: COPY.roomArt, exact: true });
export const myIcon = (p: Page) => p.getByRole('img', { name: COPY.myIcon, exact: true });
export const bookshelfImg = (p: Page) => p.getByRole('img', { name: COPY.bookshelf, exact: true });
/** 받은 기념품 그림(방 탁자 위). 이름이 기념품 이름 */
export const keepsakeImg = (p: Page, year: number, objectType = 'tree') =>
	p.getByRole('img', { name: keepsakeName(year, objectType), exact: true });
export const bubble = (p: Page) => p.getByText(COPY.bubble, { exact: true });

export const buttonOrLink = (scope: Page | Locator, name: string) =>
	scope.getByRole('button', { name, exact: true }).or(scope.getByRole('link', { name, exact: true }));
export const enterByCodeButton = (p: Page) => buttonOrLink(p, COPY.enterByCode);
export const newSeasonButton = (p: Page) => buttonOrLink(p, COPY.newSeason);

/** 기념품 목록: 아래 탭 밖의 목록(ul·ol·role=list) */
export const keepsakeList = (p: Page) =>
	p.locator(':is(ul, ol, [role="list"]):not(nav *):not([role="navigation"] *)');
/** 기념품 목록의 항목(한 줄에 기념품 하나) */
export const keepsakeItems = (p: Page) => keepsakeList(p).getByRole('listitem');
/**
 * 그 기념품의 항목: 이름 줄(글이 정확히 기념품 이름인 요소)을 품은 항목. 12-22 #691 엽서 카드는 우표 소인에 해가 보이는 글로 있어
 * 항목 글이 이름으로 시작하지 않을 수 있다(소인은 aria-hidden)
 */
export const itemOf = (p: Page, year: number, objectType = 'tree') =>
	keepsakeItems(p).filter({ has: p.getByText(keepsakeName(year, objectType), { exact: true }) });

export const loadingLine = (p: Page) => p.getByText(COPY.loading, { exact: true });
export const failedLine = (p: Page) => p.getByText(COPY.loadFailed, { exact: true });
export const retryButton = (p: Page) => p.getByRole('button', { name: COPY.retry, exact: true });

/** 장면(첫 책장·도착)의 버튼 하나 "이 자리에 두기" */
export const placeButton = (p: Page) => p.getByRole('button', { name: COPY.place, exact: true });
export const shelfTitle = (p: Page) => p.getByText(COPY.shelfTitle, { exact: true });
export const shelfLine = (p: Page) => p.getByText(COPY.shelfLine, { exact: true });
export const shelfArt = (p: Page) => p.getByRole('img', { name: COPY.shelfArt, exact: true });
export const arrivalTitle = (p: Page) => p.getByText(COPY.arrivalTitle, { exact: true });

export const pathOf = (page: Page) => decodeURIComponent(new URL(page.url()).pathname);

/** 아래 탭 밖의 보이는 글(아래 탭 글자 "아지트"·"다이어리"…를 뺀다) */
export async function textOutsideTabs(page: Page): Promise<string> {
	return page.evaluate(() => {
		let out = document.body.innerText;
		for (const n of Array.from(document.querySelectorAll<HTMLElement>('nav, [role="navigation"]'))) {
			const t = n.innerText;
			if (t) out = out.replace(t, ' ');
		}
		return out;
	});
}

/** 보이는 버튼·링크(아래 탭 밖)의 이름 */
export async function controlsOutsideTabs(page: Page): Promise<string[]> {
	return page.locator('button, a[href], [role=button], [role=link]').evaluateAll((els) =>
		els
			.filter((el) => {
				const r = el.getBoundingClientRect();
				return (
					r.width > 0 &&
					r.height > 0 &&
					getComputedStyle(el).visibility !== 'hidden' &&
					el.closest('nav, [role=navigation]') === null &&
					el.closest('[aria-hidden="true"]') === null
				);
			})
			.map((el) => ((el as HTMLElement).innerText || el.getAttribute('aria-label') || el.tagName).trim())
	);
}

/** 요소가 정말 보이지 않는다: 없거나, 숨었거나, 다른 것(장면)에 덮였다 */
export async function isHiddenOrCovered(l: Locator): Promise<boolean> {
	const n = await l.count();
	for (let i = 0; i < n; i += 1) {
		const one = l.nth(i);
		if (!(await one.isVisible())) continue;
		if ((await reallyVisibleProblem(one)) === null) return false;
	}
	return true;
}

/** 아래 탭이 정말 보이지 않는다(장면 동안) */
export async function expectTabsHidden(page: Page): Promise<void> {
	await expect
		.poll(async () => {
			for (const t of ['아지트', '다이어리', '시즌', '더보기']) {
				if (!(await isHiddenOrCovered(page.getByRole('link', { name: t, exact: true })))) return `${t} 탭이 보인다`;
			}
			return 'ok';
		})
		.toBe('ok');
}

/** 상자 a가 상자 b 안에 든다(±1px) */
export async function isInside(inner: Locator, outer: Locator): Promise<boolean> {
	const a = await inner.boundingBox();
	const b = await outer.boundingBox();
	if (!a || !b) return false;
	return a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;
}

/** 요소의 가운데가 상자의 가운데 1/3(가로) 안이고 세로로 상자와 겹친다 */
export async function isInTheMiddleOf(inner: Locator, outer: Locator): Promise<string> {
	const a = await inner.boundingBox();
	const b = await outer.boundingBox();
	if (!a || !b) return '상자가 없다';
	const cx = a.x + a.width / 2;
	const leftThird = b.x + b.width / 3;
	const rightThird = b.x + (2 * b.width) / 3;
	if (cx < leftThird || cx > rightThird) return `가로 가운데 ${cx.toFixed(0)}가 방 가운데 1/3(${leftThird.toFixed(0)}~${rightThird.toFixed(0)}) 밖`;
	if (a.y + a.height < b.y || a.y > b.y + b.height) return '방과 세로로 겹치지 않는다';
	return 'ok';
}

/** 그 요소 안(자신 포함)에 computed filter에 blur가 든 요소가 있다 */
export async function hasBlur(l: Locator): Promise<boolean> {
	return l.evaluate((root) => {
		const all = [root, ...Array.from(root.querySelectorAll('*'))];
		return all.some((el) => getComputedStyle(el).filter.includes('blur'));
	});
}

/** 지금 도는 움직임 중 자리를 옮기는 것(transform·translate·top·bottom·margin)의 이름. 장면의 튀기·떨어짐 */
export async function movingAnimations(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		document
			.getAnimations()
			.filter((a) => a.playState === 'running')
			.filter((a) => {
				const e = a.effect;
				if (!(e instanceof KeyframeEffect)) return false;
				const props = ['transform', 'translate', 'top', 'bottom', 'marginTop', 'marginBottom', 'offsetDistance'];
				return e.getKeyframes().some((k) => props.some((p) => p in k));
			})
			.map((a) => ('animationName' in a ? String((a as CSSAnimation).animationName) : a.id || a.constructor.name))
	);
}

/** ms 동안 자리를 옮기는 움직임이 한 번도 돌지 않는다(움직임 줄이기) */
export async function expectNoMovementFor(page: Page, ms = 1_400): Promise<void> {
	const seen = new Set<string>();
	const end = Date.now() + ms;
	while (Date.now() < end) {
		for (const n of await movingAnimations(page)) seen.add(n);
		await page.waitForTimeout(100);
	}
	expect([...seen], '움직임 줄이기에서 도는 자리 움직임').toEqual([]);
}

// ----- 따라가기 -----

/** 첫 책장 장면을 이미 본 기기로 내 아지트를 연다(장면 없이 방). 키를 적지 않으려면 shelfSeen false */
export async function openAzit(
	page: Page,
	o: FakeApiOptions = {},
	shelfSeen = true
): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, ...o });
	if (shelfSeen) await seedDeviceKeys(page, [SHELF_KEY]);
	await page.goto(AZIT_PATH);
	return api;
}

/** 방 그림이 보일 때까지 */
export async function waitRoom(page: Page): Promise<void> {
	await expect(roomArt(page)).toBeVisible();
}

/**
 * 화면 읽기가 읽는 글의 근사: aria-hidden·display none·visibility hidden 밖의 글 마디를 문서 차례로 한 칸 띄워 잇는다.
 * 12-22 #691: 엽서 카드의 소인(해)과 우표 그림은 aria-hidden이라 빠진다
 */
export async function readableTextOf(l: Locator): Promise<string> {
	return l.evaluate((root) => {
		const parts: string[] = [];
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const el = n.parentElement;
			if (!el) continue;
			if (el.closest('[aria-hidden="true"]')) continue;
			let hidden = false;
			for (let e: Element | null = el; e; e = e.parentElement) {
				const cs = getComputedStyle(e);
				if (cs.display === 'none' || cs.visibility === 'hidden') hidden = true;
			}
			if (hidden) continue;
			const t = (n.textContent ?? '').trim();
			if (t) parts.push(t);
		}
		return parts.join(' ').replace(/\s+/g, ' ').trim();
	});
}

/** 목록 항목들의 읽히는 글(위에서 아래). 소인·우표 그림(aria-hidden)은 빠진다 */
export async function itemTexts(page: Page): Promise<string[]> {
	const n = await keepsakeItems(page).count();
	const out: string[] = [];
	for (let i = 0; i < n; i += 1) out.push(await readableTextOf(keepsakeItems(page).nth(i)));
	return out;
}

// ----- 장면의 빛 테두리(12-21 대표 #644 5번 "5-A": 기념품 놓기 장면의 노란 네모 없음, 튀기는 그대로) -----

/**
 * 지금 화면에서 "빛 테두리"로 볼 것들. 클래스 이름에 기대지 않고 보이는 결과로 찾는다.
 * - 노란 테두리: 보이는 요소의 border·outline·box-shadow 색이 노랑, 또는 속이 빈(fill none·투명) svg 도형의 stroke가 노랑.
 * - 깜박임: 도는 무한 반복 애니메이션 중 자리를 옮기지 않는 것(투명도·그림자만 바뀜). 튀기(자리 움직임)는 세지 않는다.
 * 노랑: r ≥ 200, g ≥ 150, b ≤ 140, 불투명도 > 0.1.
 */
export async function glowFrames(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const out: string[] = [];
		const yellow = (v: string) =>
			Array.from(v.matchAll(/rgba?\(([^)]+)\)/g)).some((m) => {
				const [r, g, b, a] = (m[1] ?? '').split(/[\s,/]+/).filter(Boolean).map(Number);
				return (r ?? 0) >= 200 && (g ?? 0) >= 150 && (b ?? 255) <= 140 && (a === undefined || a > 0.1);
			});
		const shown = (el: Element) => {
			const r = el.getBoundingClientRect();
			if (r.width <= 0 || r.height <= 0) return false;
			for (let n: Element | null = el; n; n = n.parentElement) {
				const cs = getComputedStyle(n);
				if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
			}
			return true;
		};
		const name = (el: Element) => `${el.tagName.toLowerCase()}${el.getAttribute('class') ? '.' + el.getAttribute('class') : ''}`;
		for (const el of Array.from(document.querySelectorAll('body *'))) {
			const cs = getComputedStyle(el);
			const edges: string[] = [];
			if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') edges.push(cs.borderTopColor);
			if (parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none') edges.push(cs.outlineColor);
			if (cs.boxShadow !== 'none') edges.push(cs.boxShadow);
			if (el instanceof SVGGeometryElement) {
				const fill = cs.fill;
				const hollow = fill === 'none' || /rgba\([^)]*,\s*0\)/.test(fill) || parseFloat(cs.fillOpacity) === 0;
				if (hollow && cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0 && parseFloat(cs.strokeOpacity) > 0)
					edges.push(cs.stroke);
			}
			if (edges.some(yellow) && shown(el)) out.push(`노란 테두리 ${name(el)}`);
		}
		const moves = ['transform', 'translate', 'top', 'bottom', 'left', 'right', 'marginTop', 'marginBottom', 'offsetDistance'];
		for (const a of document.getAnimations()) {
			if (a.playState !== 'running') continue;
			const e = a.effect;
			if (!(e instanceof KeyframeEffect)) continue;
			if (e.getTiming().iterations !== Infinity) continue;
			if (e.getKeyframes().some((k) => moves.some((p) => p in k))) continue;
			const t = e.target;
			if (t && !shown(t)) continue;
			out.push(`깜박임 ${'animationName' in a ? String((a as CSSAnimation).animationName) : a.id}`);
		}
		return out;
	});
}

/** ms 동안 빛 테두리가 한 번도 없다 */
export async function expectNoGlowFor(page: Page, ms = 1_400): Promise<void> {
	const seen = new Set<string>();
	const end = Date.now() + ms;
	while (Date.now() < end) {
		for (const g of await glowFrames(page)) seen.add(g);
		await page.waitForTimeout(100);
	}
	expect([...seen], '장면의 빛 테두리(노란 네모)·깜박임').toEqual([]);
}
