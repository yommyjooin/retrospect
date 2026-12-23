// #730 3번 "3b-1"(대표 12-23 원문 "3번: 3b-1"): 공개 후 읽기 시트 [질문] 접힌 줄의 얼굴 묶음에서 내 얼굴 칸 바깥은 금 고리 한 겹이다.
// 고리 바깥에 먹색 테두리가 없다. 얼굴 칸 자체의 먹 테두리(모든 얼굴에 있는 것)는 그대로다. 남의 얼굴에는 금 고리가 없다.
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침" 표 "내 얼굴"(12-23 3b-1), 16-owner-decisions.md "미리 보기 모양 3·4·8번".
// 값: design/current/feedback-730d.md "정함 기록" 표 "3b-1" 두 줄(금 고리 3px 한 겹, 얼굴 칸 안쪽 2px 먹 테두리).
// 얼굴과 고리의 가운데(±1px)는 read-sheet-me-ring.e2e.ts가 본다(3b-1도 같은 규칙).
// 재는 법(README "B 묶음 재는 법"): 얼굴 칸 하나만 보이게 하고 dpr 2로 찍어, 칸 가운데에서 바깥으로 뻗는 반지름 줄을 따라 색 띠(금·먹·바탕)를 센다.
// 위쪽(질문 글이 있는 쪽 120°)은 세지 않는다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ME, installApi, q, type Question } from '../flow-03/fake-api';
import { openReadSheet, openYard, readSheet } from '../flow-03/helpers';
import { W360, W390, type Box } from './helpers';
import { escapeRe, settleAnimations, tokenRgb } from './measure-b';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', deviceScaleFactor: 2 });

type Rgb = [number, number, number];
type Band = 'gold' | 'ink' | 'bg';
interface Run {
	c: Band;
	/** CSS px */
	len: number;
}

const foldButton = (p: Page, x: Question) =>
	readSheet(p)
		.getByRole('button', { name: new RegExp(`^${escapeRe(x.text)}(,\\s*내 답 있음)?$`) })
		.and(p.locator('[aria-expanded]'));

/**
 * 얼굴 칸에 data-td730b-face="{i}"(왼쪽부터 0 = 내 얼굴)를 붙이고 상자를 돌려준다.
 * 얼굴 묶음 = 펼침 단추(또는 부모·조부모) 안의 가장 바깥 aria-hidden 덩어리 중 얼굴 그림(12–64px)을 품은 것. 칸 = 그림을 품은 묶음의 자식.
 */
async function markFaces(button: Locator): Promise<Box[]> {
	return button.evaluate((btn) => {
		const isPicture = (e: Element) => {
			if (e.matches('img, canvas, svg') && !e.parentElement?.closest('svg')) return true;
			if (e.getAttribute('role') === 'img') return true;
			const bg = getComputedStyle(e).backgroundImage;
			return bg !== 'none' && bg !== '';
		};
		const sized = (e: Element) => {
			const r = e.getBoundingClientRect();
			return r.width >= 12 && r.height >= 12 && r.width <= 64 && r.height <= 64;
		};
		const pictures = (root: Element) => Array.from(root.querySelectorAll('*')).filter((e) => isPicture(e) && sized(e));
		const scopes: Element[] = [btn];
		if (btn.parentElement) scopes.push(btn.parentElement);
		if (btn.parentElement?.parentElement) scopes.push(btn.parentElement.parentElement);
		let group: Element | null = null;
		for (const scope of scopes) {
			const hidden = Array.from(scope.querySelectorAll('[aria-hidden="true"]')).filter(
				(h) => !h.parentElement?.closest('[aria-hidden="true"]') && pictures(h).length > 0
			);
			if (hidden[0]) {
				group = hidden[0];
				break;
			}
		}
		if (!group) throw new Error('접힌 줄에 aria-hidden 얼굴 묶음이 없다');
		const items: Element[] = [];
		for (const pic of pictures(group)) {
			let it: Element = pic;
			while (it.parentElement && it.parentElement !== group) it = it.parentElement;
			if (!items.includes(it)) items.push(it);
		}
		items.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
		return items.map((it, i) => {
			it.setAttribute('data-td730b-face', String(i));
			const r = it.getBoundingClientRect();
			return { x: r.left, y: r.top, width: r.width, height: r.height };
		});
	});
}

/**
 * 얼굴 칸 i 하나만 보이게 하고(다른 칸 visibility:hidden), 칸 둘레 6px를 dpr 2로 찍어 반지름 줄마다 바깥에서 안으로 색 띠를 센다.
 * 픽셀은 금·먹·바탕 중 가까운 색으로 가른다. 바탕 = 칸 아래 왼쪽 모서리 픽셀(줄 아래 여백).
 * 돌려주는 값: 각도마다 바깥 바탕 띠를 뺀 처음 세 띠.
 */
async function radialRuns(page: Page, faces: Box[], i: number, gold: Rgb, ink: Rgb): Promise<Run[][]> {
	const item = faces[i];
	if (!item) throw new Error(`얼굴 칸 ${i}가 없다`);
	const pad = 6;
	const clip = { x: item.x - pad, y: item.y - pad, width: item.width + pad * 2, height: item.height + pad * 2 };
	const style = await page.addStyleTag({
		content: `[data-td730b-face]:not([data-td730b-face="${i}"]){visibility:hidden !important}`
	});
	const png = await page.screenshot({ clip, scale: 'device', animations: 'disabled', caret: 'hide' });
	await style.evaluate((s) => (s as Element).remove());
	return page.evaluate(
		async ({ b64, clip, pad, gold, ink }) => {
			const bin = atob(b64);
			const bytes = new Uint8Array(bin.length);
			for (let k = 0; k < bin.length; k += 1) bytes[k] = bin.charCodeAt(k);
			const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
			const c = document.createElement('canvas');
			c.width = bmp.width;
			c.height = bmp.height;
			const ctx = c.getContext('2d', { willReadFrequently: true });
			if (!ctx) throw new Error('2d 문맥 없음');
			ctx.drawImage(bmp, 0, 0);
			const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
			const s = bmp.width / clip.width;
			const at = (x: number, y: number): [number, number, number] => {
				const xi = Math.min(bmp.width - 1, Math.max(0, Math.round(x)));
				const yi = Math.min(bmp.height - 1, Math.max(0, Math.round(y)));
				const k = (yi * bmp.width + xi) * 4;
				return [d[k] ?? 0, d[k + 1] ?? 0, d[k + 2] ?? 0];
			};
			const bg = at(1, bmp.height - 2);
			const dist = (a: number[], b: number[]) =>
				Math.abs((a[0] ?? 0) - (b[0] ?? 0)) + Math.abs((a[1] ?? 0) - (b[1] ?? 0)) + Math.abs((a[2] ?? 0) - (b[2] ?? 0));
			const classify = (p: number[]): 'gold' | 'ink' | 'bg' => {
				const g = dist(p, gold);
				const k = dist(p, ink);
				const b = dist(p, bg);
				// 금은 금에 가까울 때만(먹과 바탕이 섞인 가장자리 회색을 금으로 세지 않는다)
				if (g <= 90 && g <= k && g <= b) return 'gold';
				return k <= b ? 'ink' : 'bg';
			};
			const cx = (clip.width / 2) * s;
			const cy = (clip.height / 2) * s;
			const outer = (clip.width / 2 - 0.5) * s;
			const inner = (clip.width / 2 - pad - 6) * s;
			const step = 0.5;
			const out: { c: 'gold' | 'ink' | 'bg'; len: number }[][] = [];
			for (let deg = -15; deg <= 195; deg += 15) {
				const th = (deg * Math.PI) / 180;
				const runs: { c: 'gold' | 'ink' | 'bg'; len: number }[] = [];
				for (let r = outer; r >= inner; r -= step) {
					const cls = classify(at(cx + Math.cos(th) * r, cy + Math.sin(th) * r));
					const last = runs[runs.length - 1];
					if (last && last.c === cls) last.len += step / s;
					else runs.push({ c: cls, len: step / s });
				}
				while (runs[0]?.c === 'bg') runs.shift();
				out.push(runs.slice(0, 3));
			}
			return out;
		},
		{ b64: png.toString('base64'), clip, pad, gold, ink }
	);
}

/** 얼굴 칸마다 칸(또는 칸 안 요소) 중 가장 두꺼운 테두리의 두께·색(왼쪽부터). markFaces 뒤에 부른다 */
async function cellBorders(page: Page): Promise<{ width: number; color: string }[]> {
	return page.evaluate(() =>
		Array.from(document.querySelectorAll('[data-td730b-face]'))
			.sort((a, b) => Number(a.getAttribute('data-td730b-face')) - Number(b.getAttribute('data-td730b-face')))
			.map((item) => {
				let best = { width: 0, color: '' };
				for (const e of [item, ...Array.from(item.querySelectorAll('*'))]) {
					const s = getComputedStyle(e);
					const w = parseFloat(s.borderTopWidth) || 0;
					if (s.borderTopStyle !== 'none' && w > best.width) best = { width: w, color: s.borderTopColor };
				}
				return best;
			})
	);
}

const median = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	return s.length === 0 ? Number.NaN : (s[Math.floor((s.length - 1) / 2)] ?? Number.NaN);
};

interface Ready {
	page: Page;
	faces: Box[];
	gold: Rgb;
	ink: Rgb;
}

async function openRow(page: Page, x: Question): Promise<Ready> {
	await installApi(page);
	await openYard(page);
	await openReadSheet(page);
	const row = foldButton(page, x);
	await expect(row).toBeVisible();
	await expect(row).toHaveAttribute('aria-expanded', 'false');
	await expect(row, `내 답이 있는 줄(나 = ${ME})`).toHaveAccessibleName(/내 답 있음$/);
	await settleAnimations(row);
	const faces = await markFaces(row);
	expect(faces.length, '나 말고 남의 얼굴도 있다').toBeGreaterThanOrEqual(2);
	const gold = (await tokenRgb(row, '--gold')) ?? [0xf5, 0xc8, 0x42];
	const ink = await tokenRgb(row, '--ink');
	if (!ink) throw new Error('--ink 토큰이 없다');
	return { page, faces, gold, ink };
}

const SIZES = [
	{ id: 'w390x844', viewport: W390 },
	{ id: 'w360x740', viewport: W360 }
] as const;

for (const { id, viewport } of SIZES) {
	test.describe(`my face ring is one gold layer at ${id} (#730 3b-1)`, () => {
		test.use({ viewport });

		for (const qi of [0, 1]) {
			test(`my_face_cell_outside_is_one_gold_ring_with_no_ink_ring_outside_it_q${qi}_${id}`, async ({ page }) => {
				const r = await openRow(page, q(qi));
				const rays = await radialRuns(page, r.faces, 0, r.gold, r.ink);
				const firstIsGold = rays.filter((x) => x[0]?.c === 'gold').length;
				const firstIsInk = rays.filter((x) => x[0]?.c === 'ink').length;
				expect(firstIsInk, `바깥에서 처음 만나는 띠가 먹색인 반지름 수(바깥 먹 링). 띠: ${JSON.stringify(rays[3])}`).toBe(0);
				expect(firstIsGold / rays.length, '바깥에서 처음 만나는 띠가 금색인 반지름 비율').toBeGreaterThanOrEqual(0.8);
				const goldThenInk = rays.filter((x) => x[0]?.c === 'gold' && x[1]?.c === 'ink').length;
				expect(goldThenInk / rays.length, '금 띠는 한 겹이고 바로 안쪽이 얼굴 칸의 먹 테두리').toBeGreaterThanOrEqual(0.8);
			});
		}

		test(`my_gold_ring_is_3px_thick_${id}`, async ({ page }) => {
			const r = await openRow(page, q(0));
			const rays = await radialRuns(page, r.faces, 0, r.gold, r.ink);
			const gold = median(rays.map((x) => x.find((y) => y.c === 'gold')?.len ?? 0));
			expect(Math.abs(gold - 3), `금 고리 두께(가운데값) ${gold.toFixed(2)}px, 정함 기록 3px`).toBeLessThanOrEqual(0.75);
		});

		test(`my_face_cell_inner_ink_border_is_2px_like_the_other_faces_${id}`, async ({ page }) => {
			// 금 고리 바로 안쪽은 먹 띠(픽셀). 두께·색은 칸 요소의 테두리로 남의 칸과 견준다(얼굴 그림의 어두운 픽셀이 테두리에 붙어 픽셀로는 두께가 흔들린다)
			const r = await openRow(page, q(0));
			const mine = await radialRuns(page, r.faces, 0, r.gold, r.ink);
			const goldThenInk = mine.filter((x) => {
				const gi = x.findIndex((y) => y.c === 'gold');
				return gi >= 0 && x[gi + 1]?.c === 'ink';
			}).length;
			expect(goldThenInk / mine.length, '금 고리 안쪽에 먹 띠').toBeGreaterThanOrEqual(0.8);
			const borders = await cellBorders(page);
			const my = borders[0];
			expect(my, '내 얼굴 칸 테두리').toBeDefined();
			if (!my) return;
			expect(my.width, '내 얼굴 칸 테두리 두께').toBeCloseTo(2, 1);
			const ink = `rgb(${r.ink.join(', ')})`;
			expect(my.color, '내 얼굴 칸 테두리 색 = --ink').toBe(ink);
			for (const [i, b] of borders.entries()) {
				if (i === 0) continue;
				expect(b, `남의 칸 ${i} 테두리 = 내 칸 테두리`).toEqual(my);
			}
		});

		test(`other_faces_have_no_gold_ring_${id}`, async ({ page }) => {
			const r = await openRow(page, q(0));
			for (let i = 1; i < r.faces.length; i += 1) {
				const rays = await radialRuns(page, r.faces, i, r.gold, r.ink);
				const gold = rays.filter((x) => x[0]?.c === 'gold').length;
				expect(gold, `남의 칸 ${i}: 바깥 띠가 금색인 반지름 수`).toBe(0);
				const ink = rays.filter((x) => x[0]?.c === 'ink').length;
				expect(ink / rays.length, `남의 칸 ${i}: 바깥 띠는 먹 테두리`).toBeGreaterThanOrEqual(0.8);
			}
		});
	});
}
