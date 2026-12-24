// 터치 기기의 날짜·시각 줄(#746)을 재는 손잡이. 줄은 보이는 이름 글("날짜", "시각")에서 찾고, 칸은 줄 위의 점을 눌러 맞는 요소로 찾는다.
// 진짜 기기 선택기는 시험이 열 수 없다. 그래서 "누른 자리의 맨 위 요소가 그 줄의 진짜 칸인가"를 잰다(README "재는 방법").
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import {
	createButton,
	dialog,
	lastCreateBody,
	manageRow,
	next,
	seasonNameField,
	toStep3,
	toStep4
} from '../flow-04/helpers';

export type Kind = 'date' | 'time';
export const KINDS: readonly Kind[] = ['date', 'time'];
/** 줄에 보이는 이름이자 칸의 접근성 이름(계약 3) */
export const NAME: Record<Kind, string> = { date: '날짜', time: '시각' };

export type Scope = Page | Locator;
const rootOf = (scope: Scope): Locator => ('goto' in scope ? scope.locator('body') : scope);
export const fieldOf = (scope: Scope, kind: Kind): Locator => scope.locator(`input[type="${kind}"]`);

// ----- 쓰는 곳 다섯(계약 5) -----

export interface Place {
	id: string;
	/** 처음 값의 날짜(YYYY-MM-DD)와 줄의 글. 시각은 모두 19:00 "저녁 7시" */
	first: { date: string; text: string };
	/** 시험이 고르는 날짜(시각은 19:30)와 줄의 글 */
	pick: { date: string; text: string };
	open: (page: Page) => Promise<{ api: FakeApi; scope: Scope }>;
	/** 저장(만들기는 끝까지 만들기)을 누른다 */
	save: (page: Page, scope: Scope) => Promise<void>;
	/** 지금까지 저장 요청에 간 시각들 */
	sent: (api: FakeApi) => string[];
}

const saveIn = (s: Scope) => s.getByRole('button', { name: '저장', exact: true });

async function openManageSheet(page: Page, row: Locator): Promise<{ api: FakeApi; scope: Locator }> {
	const api = await installApi(page, { loggedIn: true, seasons: [{}] });
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	await row.click();
	await expect(dialog(page)).toBeVisible();
	return { api, scope: dialog(page) };
}
const deadlineRow = (p: Page) => p.getByRole('button', { name: /^\s*질문 추가하기/ });
const pickDateCard = (s: Scope) => s.getByRole('radio', { name: /^날짜 정하기/ });

const putBodies = (api: FakeApi, call: string, key: string): string[] =>
	api.callsTo(call).map((c) => String((c.body as Record<string, unknown> | null)?.[key]));

const DEC25 = { date: '2026-12-25', text: '12월 25일 금요일' };

export const PLACES: readonly Place[] = [
	{
		id: 'create_reveal',
		first: DEC25,
		pick: { date: '2026-12-31', text: '12월 31일 목요일' },
		open: async (page) => {
			const api = await installApi(page, { loggedIn: true });
			await toStep3(page);
			return { api, scope: page };
		},
		save: async (page) => {
			await seasonNameField(page).fill('우리 연말');
			await next(page).click();
			await createButton(page).click();
		},
		sent: (api) => (api.callsTo('POST /seasons').length === 0 ? [] : [lastCreateBody(api).reveal_at])
	},
	{
		id: 'create_deadline',
		first: DEC25,
		pick: { date: '2026-12-24', text: '12월 24일 목요일' },
		open: async (page) => {
			const api = await installApi(page, { loggedIn: true });
			await toStep4(page);
			await deadlineRow(page).click();
			await expect(dialog(page)).toBeVisible();
			await pickDateCard(dialog(page)).click();
			return { api, scope: dialog(page) };
		},
		save: async (page, scope) => {
			await saveIn(scope).click();
			await expect(dialog(page)).toHaveCount(0);
			await createButton(page).click();
		},
		sent: (api) => putBodies(api, 'POST /seasons', 'contribute_closes_at')
	},
	{
		id: 'manage_reveal',
		first: DEC25,
		pick: { date: '2026-12-27', text: '12월 27일 일요일' },
		open: (page) => openManageSheet(page, manageRow(page, '공개일')),
		save: (_page, scope) => saveIn(scope).click(),
		sent: (api) => putBodies(api, 'PUT /seasons/{id}/reveal-at', 'reveal_at')
	},
	{
		id: 'manage_deadline',
		first: DEC25,
		pick: { date: '2026-12-24', text: '12월 24일 목요일' },
		open: async (page) => {
			const opened = await openManageSheet(page, deadlineRow(page));
			await pickDateCard(opened.scope).click();
			return opened;
		},
		save: (_page, scope) => saveIn(scope).click(),
		sent: (api) => putBodies(api, 'PUT /seasons/{id}/contribute-closes-at', 'contribute_closes_at')
	},
	{
		id: 'manage_transition',
		first: { date: '2027-01-08', text: '2027년 1월 8일 금요일' },
		pick: { date: '2027-01-20', text: '2027년 1월 20일 수요일' },
		open: (page) => openManageSheet(page, page.getByRole('button', { name: /^답 받는 기간/ })),
		save: (_page, scope) => saveIn(scope).click(),
		sent: (api) => putBodies(api, 'PUT /seasons/{id}/past-season-at', 'past_season_at')
	}
];

export const place = (id: string): Place => {
	const p = PLACES.find((x) => x.id === id);
	if (!p) throw new Error(`쓰는 곳 표에 ${id}가 없다`);
	return p;
};

// ----- 줄 찾기 -----

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * 줄에 표시(data-td746-row)를 달고 그 로케이터를 준다.
 * 줄 = 보이는 이름 글("날짜")에서 위로, 다른 줄의 이름 글("시각")을 담기 전까지 올라간 가장 큰 조상.
 * 칸의 크기에서 줄을 정하지 않는다: 칸이 줄보다 작으면 드러나야 한다.
 */
export async function rowOf(scope: Scope, kind: Kind): Promise<Locator> {
	const root = rootOf(scope);
	const mark = () =>
		root.evaluate(
			(el, { kind: k, mine, other }) => {
				const label = (name: string): Element | null => {
					const re = new RegExp(`^\\s*${name}\\s*·?\\s*$`);
					const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
					for (let n = w.nextNode(); n; n = w.nextNode()) {
						const r = document.createRange();
						r.selectNodeContents(n);
						const b = r.getBoundingClientRect();
						if (re.test(n.textContent ?? '') && b.width > 2 && b.height > 2) return n.parentElement;
					}
					return null;
				};
				for (const old of Array.from(document.querySelectorAll(`[data-td746-row="${k}"]`)))
					old.removeAttribute('data-td746-row');
				const from = label(mine);
				const stop = label(other);
				if (!from || !stop || from === stop) return false;
				let row: Element = from;
				while (row.parentElement && row !== el && !row.parentElement.contains(stop)) row = row.parentElement;
				row.setAttribute('data-td746-row', k);
				return true;
			},
			{ kind, mine: NAME[kind], other: NAME[kind === 'date' ? 'time' : 'date'] }
		);
	await expect.poll(mark, { message: `보이는 이름 "${NAME[kind]}"이 있는 줄` }).toBe(true);
	return root.locator(`[data-td746-row="${kind}"]`);
}

/** 줄에 보이는 글이 이 글을 담을 때까지 기다린다 */
export async function expectRowText(scope: Scope, kind: Kind, text: string): Promise<void> {
	await expect(await rowOf(scope, kind), `${NAME[kind]} 줄의 글`).toContainText(text);
}

/** 줄을 창 가운데로 옮기고, 줄과 그 위 움직임(시트가 올라옴)이 멈춘 뒤의 상자를 준다 */
export async function settledRow(scope: Scope, kind: Kind): Promise<Rect> {
	const row = await rowOf(scope, kind);
	await row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
	// 시트가 멈출 때까지: 그리는 틀 사이에 자리가 같고, 조상에 끝이 있는 움직임이 돌고 있지 않다
	await expect
		.poll(
			() =>
				row.evaluate(async (el) => {
					const top = () => el.getBoundingClientRect().top;
					const a = top();
					await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
					const moving = document.getAnimations().some((an) => {
						const t = an.effect instanceof KeyframeEffect ? an.effect.target : null;
						const end = Number(an.effect?.getComputedTiming().endTime ?? 0);
						return an.playState === 'running' && Number.isFinite(end) && !!t?.contains(el);
					});
					return !moving && top() === a;
				}),
			{ message: '줄이 멈춘다' }
		)
		.toBe(true);
	const box = await row.boundingBox();
	if (!box) throw new Error(`${NAME[kind]} 줄의 상자가 없다`);
	return box;
}

// ----- 누른 자리(계약 1) -----

/** 줄 위의 점 아홉. 모서리는 둥근 모서리(--r) 안쪽으로 12px 들어간다 */
export function pointsOn(r: Rect): { at: string; x: number; y: number }[] {
	const [l, cx, rt] = [r.x, r.x + r.width / 2, r.x + r.width];
	const [t, cy, b] = [r.y, r.y + r.height / 2, r.y + r.height];
	return [
		{ at: 'left_end', x: l + 4, y: cy },
		{ at: 'center', x: cx, y: cy },
		{ at: 'right_end', x: rt - 4, y: cy },
		{ at: 'top_edge', x: cx, y: t + 4 },
		{ at: 'bottom_edge', x: cx, y: b - 4 },
		{ at: 'top_left', x: l + 12, y: t + 6 },
		{ at: 'top_right', x: rt - 12, y: t + 6 },
		{ at: 'bottom_left', x: l + 12, y: b - 6 },
		{ at: 'bottom_right', x: rt - 12, y: b - 6 }
	];
}

/** 이 점의 맨 위 요소가 무엇인지 짧은 말로. 누를 수 있는 칸이면 "input[type=date]" 꼴 그대로 */
const hitAt = (page: Page, p: { x: number; y: number }): Promise<string> =>
	page.evaluate(({ x, y }) => {
		const el = document.elementFromPoint(x, y);
		if (!el) return '아무것도 없음(창 밖)';
		if (!(el instanceof HTMLInputElement)) return `<${el.tagName.toLowerCase()}>`;
		const wrong = [
			el.matches(':disabled') && 'disabled',
			el.readOnly && 'readonly',
			getComputedStyle(el).pointerEvents === 'none' && 'pointer-events:none'
		].filter(Boolean);
		return [`input[type=${el.type}]`, ...wrong].join(' ');
	}, p);

/** 계약 1: 줄의 어느 점을 눌러도 맨 위는 그 줄의 칸이고, 칸은 쓸 수 있고 높이 48 이상이다 */
export async function expectRowIsTheField(page: Page, scope: Scope, kind: Kind): Promise<void> {
	const row = await settledRow(scope, kind);
	const what = `${NAME[kind]} 줄`;
	// 줄을 제대로 찾았는지: 한 줄 높이(system.md 8-3 `.irow` 56)이고 창 안이다
	expect(row.height, `${what} 높이`).toBeGreaterThanOrEqual(48);
	expect(row.height, `${what} 하나만 쟀다`).toBeLessThan(100);
	const hits: Record<string, string> = {};
	const want: Record<string, string> = {};
	for (const p of pointsOn(row)) {
		hits[p.at] = await hitAt(page, p);
		want[p.at] = `input[type=${kind}]`;
	}
	expect(hits, `${what}: 누른 자리의 맨 위 요소`).toEqual(want);
	const field = fieldOf(scope, kind);
	await expect(field).toHaveCount(1);
	expect((await field.boundingBox())?.height ?? 0, `${what} 칸의 높이`).toBeGreaterThanOrEqual(48);
}

// ----- 기기 선택기가 하는 일 흉내(계약 2·4) -----

/**
 * 줄 가운데에서 누른 자리의 칸에 기기 선택기가 값을 넣은 것처럼 한다: 값이 바뀌고 input·change가 온다. 빈 글은 "재설정"이다.
 * 누른 자리가 그 종류의 칸이 아니면 실패한다. 줄 뒤에 숨은 칸을 찾아서 넣지 않는다.
 */
export async function pickOnRow(page: Page, scope: Scope, kind: Kind, value: string): Promise<void> {
	const r = await settledRow(scope, kind);
	const got = await page.evaluate(
		({ x, y, kind: k, value: v }) => {
			const el = document.elementFromPoint(x, y);
			if (!(el instanceof HTMLInputElement) || el.type !== k) return `<${el?.tagName.toLowerCase() ?? '없음'}>`;
			el.value = v;
			el.dispatchEvent(new Event('input', { bubbles: true }));
			el.dispatchEvent(new Event('change', { bubbles: true }));
			return 'ok';
		},
		{ x: r.x + r.width / 2, y: r.y + r.height / 2, kind, value }
	);
	expect(got, `${NAME[kind]} 줄 가운데를 누르면 닿는 것이 그 칸이다`).toBe('ok');
}

/** showPicker가 없거나(사라짐) 불러도 아무 일도 하지 않는 브라우저 */
export const PICKER_SUPPORT = ['missing', 'does_nothing'] as const;
export async function breakShowPicker(page: Page, how: (typeof PICKER_SUPPORT)[number]): Promise<void> {
	await page.addInitScript((h) => {
		if (h === 'missing') {
			Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
			return;
		}
		Object.defineProperty(HTMLInputElement.prototype, 'showPicker', {
			configurable: true,
			writable: true,
			value: () => undefined
		});
	}, how);
}

// ----- 초점 표시(계약 3) -----

/** 줄 둘레 8px까지의 사진을 화면 픽셀로 */
const PAD = 8;
async function shot(page: Page, r: Rect): Promise<string> {
	const clip = { x: r.x - PAD, y: r.y - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD };
	return (await page.screenshot({ clip, scale: 'css', animations: 'disabled' })).toString('base64');
}

/** 두 사진에서 뚜렷하게 다른 픽셀 수를 줄의 네 변(변 안팎 8px 띠)마다 센다 */
const changedOnSides = (page: Page, a: string, b: string) =>
	page.evaluate(
		async ({ a: a64, b: b64, band }) => {
			const read = async (s: string) => {
				const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
				const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
				const c = document.createElement('canvas');
				c.width = bmp.width;
				c.height = bmp.height;
				const ctx = c.getContext('2d');
				if (!ctx) throw new Error('2d 문맥 없음');
				ctx.drawImage(bmp, 0, 0);
				return ctx.getImageData(0, 0, c.width, c.height);
			};
			const [p, q] = [await read(a64), await read(b64)];
			const sides = { top: 0, bottom: 0, left: 0, right: 0 };
			for (let y = 0; y < p.height; y += 1)
				for (let x = 0; x < p.width; x += 1) {
					const i = (y * p.width + x) * 4;
					const d = Math.max(...[0, 1, 2].map((k) => Math.abs((p.data[i + k] ?? 0) - (q.data[i + k] ?? 0))));
					if (d < 40) continue;
					if (y < band) sides.top += 1;
					if (y >= p.height - band) sides.bottom += 1;
					if (x < band) sides.left += 1;
					if (x >= p.width - band) sides.right += 1;
				}
			return sides;
		},
		{ a, b, band: PAD * 2 }
	);

/** 칸에 초점이 가면 줄의 네 변 모두에서 보이는 것이 바뀐다(고리). 투명한 칸에만 그린 고리는 보이지 않으므로 걸린다 */
export async function expectVisibleFocusOnRow(page: Page, scope: Scope, kind: Kind): Promise<void> {
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	const r = await settledRow(scope, kind);
	const before = await shot(page, r);
	await fieldOf(scope, kind).evaluate((el) => el.focus({ preventScroll: true }));
	await expect(fieldOf(scope, kind)).toBeFocused();
	await expect
		.poll(
			async () => {
				const s = await changedOnSides(page, before, await shot(page, r));
				return Object.entries(s)
					.filter(([, n]) => n < 12)
					.map(([side, n]) => `${side} ${n}px`);
			},
			{ message: `${NAME[kind]} 줄: 초점 표시가 보이지 않는 변` }
		)
		.toEqual([]);
}

/** 이 줄에서 Tab으로 멈출 수 있는 곳(보이고, 막히지 않고, tabindex가 0 이상) */
export async function tabStopsOnRow(scope: Scope, kind: Kind): Promise<string[]> {
	return (await rowOf(scope, kind)).evaluate((row) => {
		const sel = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
		return [row, ...Array.from(row.querySelectorAll(sel))]
			.filter((el): el is HTMLElement => el instanceof HTMLElement && el.matches(sel))
			.filter(
				(el) =>
					el.tabIndex >= 0 &&
					!el.matches(':disabled') &&
					!el.closest('[inert]') &&
					getComputedStyle(el).visibility !== 'hidden' &&
					el.getClientRects().length > 0
			)
			.map((el) => (el instanceof HTMLInputElement ? `input[type=${el.type}]` : el.tagName.toLowerCase()));
	});
}

/** 칸에 연결된 오류·설명 글(aria-describedby, aria-errormessage) */
export const linkedText = (field: Locator): Promise<string> =>
	field.evaluate((el) =>
		['aria-describedby', 'aria-errormessage']
			.flatMap((a) => (el.getAttribute(a) ?? '').split(/\s+/))
			.filter(Boolean)
			.map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
			.join(' ')
	);
