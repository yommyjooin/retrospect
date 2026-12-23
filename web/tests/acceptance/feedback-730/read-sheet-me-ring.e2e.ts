// #730 3a번: 공개 후 읽기 시트 [질문] 접힌 줄의 얼굴 묶음에서 내 얼굴이 금 고리 가운데에 있다(미리 보기에서 "나" 얼굴이 오른쪽으로 치우침).
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침 (12-22 #714)" 표 "내 얼굴"(금 칸 고리, 칸 2px)·
// "내 얼굴과 고리의 가운데"(시험: 내 얼굴 그림 상자와 고리 상자의 가운데 점 x·y 차이가 각각 1px 이하), "순서"(내 얼굴이 맨 앞),
// "접근성"(얼굴 묶음 aria-hidden, 줄 이름 "{질문}, 내 답 있음"). 390 × 844와 360 × 740, dpr 2.
// 가짜 API = ../flow-03/fake-api.ts(나 = 털실, 질문 0·1에 내 답). 얼굴 묶음·고리는 공개 이름이 없어 README "재는 법"대로 잰다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ME, installApi, q, type Question } from '../flow-03/fake-api';
import { openReadSheet, openYard, readSheet } from '../flow-03/helpers';
import { W360, W390, type Box } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', deviceScaleFactor: 2 });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 접힌 질문 줄의 펼침 단추: 이름 "{질문}" 또는 "{질문}, 내 답 있음", aria-expanded가 있다 */
const foldButton = (p: Page, x: Question) =>
	readSheet(p)
		.getByRole('button', { name: new RegExp(`^${escapeRe(x.text)}(,\\s*내 답 있음)?$`) })
		.and(p.locator('[aria-expanded]'));

interface Found {
	/** 내 얼굴 그림(맨 앞 얼굴의 그림 요소, 테두리·안쪽 여백을 뺀 그림 칸) */
	face: Box;
	/** 내 얼굴 덩어리(묶음의 맨 앞 칸) 상자 */
	item: Box;
	/** 금빛으로 볼 색들(토큰 --gold와 내 덩어리의 테두리·외곽선·그림자 색 중 금빛) */
	golds: [number, number, number][];
	/** 얼굴이 몇 개 있나(맨 앞을 고른 근거) */
	faces: number;
}

/**
 * 얼굴 묶음 = 펼침 단추(또는 그 부모·조부모) 안의 aria-hidden 덩어리 중 얼굴 그림(img·canvas·svg·배경 그림, 12–64px)을 품은 가장 가까운 것.
 * 얼굴 칸 = 묶음의 자식 중 얼굴 그림을 품은 것. 내 얼굴 = 가장 왼쪽 칸(07 "내 얼굴이 있으면 맨 앞").
 * 다른 얼굴 칸에는 data-td730-other를 붙인다(픽셀을 잴 때 숨긴다).
 */
async function findMyFace(button: Locator): Promise<Found> {
	return button.evaluate((btn) => {
		const isPicture = (e: Element) => {
			if (e.matches('img, canvas, svg') && !(e.parentElement?.closest('svg'))) return true;
			if (e.getAttribute('role') === 'img') return true;
			const bg = getComputedStyle(e).backgroundImage;
			return bg !== 'none' && bg !== '';
		};
		const sized = (e: Element) => {
			const r = e.getBoundingClientRect();
			return r.width >= 12 && r.height >= 12 && r.width <= 64 && r.height <= 64;
		};
		const pictures = (root: Element) =>
			Array.from(root.querySelectorAll('*')).filter((e) => isPicture(e) && sized(e));
		let group: Element | null = null;
		const scopes: Element[] = [btn];
		if (btn.parentElement) scopes.push(btn.parentElement);
		if (btn.parentElement?.parentElement) scopes.push(btn.parentElement.parentElement);
		for (const scope of scopes) {
			const hidden = Array.from(scope.querySelectorAll('[aria-hidden="true"]')).filter(
				(h) => !h.parentElement?.closest('[aria-hidden="true"]') && pictures(h).length > 0
			);
			const first = hidden[0];
			if (first) {
				group = first;
				break;
			}
		}
		if (!group) throw new Error('접힌 줄에 aria-hidden 얼굴 묶음이 없다');
		// 묶음 안 얼굴 칸: 그림을 품은 묶음의 자식(묶음이 그림 하나를 바로 품으면 그 그림)
		const items: Element[] = [];
		for (const pic of pictures(group)) {
			let it: Element = pic;
			while (it.parentElement && it.parentElement !== group) it = it.parentElement;
			if (!items.includes(it)) items.push(it);
		}
		items.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
		const mine = items[0];
		if (!mine) throw new Error('얼굴 묶음에 얼굴 칸이 없다');
		const inMine = [mine, ...Array.from(mine.querySelectorAll('*'))].filter((e) => isPicture(e) && sized(e));
		// 얼굴 그림 = 내 칸 안 그림 중 가장 작은 것(고리를 따로 그림으로 그렸어도 얼굴이 더 작다)
		inMine.sort((a, b) => {
			const ra = a.getBoundingClientRect();
			const rb = b.getBoundingClientRect();
			return ra.width * ra.height - rb.width * rb.height;
		});
		const pic = inMine[0];
		if (!pic) throw new Error('내 얼굴 칸에 그림이 없다');
		const r = pic.getBoundingClientRect();
		const s = getComputedStyle(pic);
		const px = (v: string) => parseFloat(v) || 0;
		const face = {
			x: r.left + px(s.borderLeftWidth) + px(s.paddingLeft),
			y: r.top + px(s.borderTopWidth) + px(s.paddingTop),
			width:
				r.width - px(s.borderLeftWidth) - px(s.paddingLeft) - px(s.borderRightWidth) - px(s.paddingRight),
			height:
				r.height - px(s.borderTopWidth) - px(s.paddingTop) - px(s.borderBottomWidth) - px(s.paddingBottom)
		};
		const ib = mine.getBoundingClientRect();
		for (const other of items.slice(1)) other.setAttribute('data-td730-other', '');
		// 금빛 색 모으기
		const rgb = (c: string): [number, number, number] | null => {
			const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
			if (!m) return null;
			if (m[4] !== undefined && Number(m[4]) < 0.5) return null;
			return [Number(m[1]), Number(m[2]), Number(m[3])];
		};
		const goldish = (c: [number, number, number]) =>
			c[0] >= 180 && c[1] >= 120 && c[2] <= 150 && c[0] - c[2] >= 70;
		const golds: [number, number, number][] = [];
		const probe = document.createElement('span');
		probe.style.color = 'var(--gold)';
		mine.appendChild(probe);
		const token = rgb(getComputedStyle(probe).color);
		probe.remove();
		if (token && goldish(token)) golds.push(token);
		golds.push([0xf5, 0xc8, 0x42]);
		for (const e of [mine, ...Array.from(mine.querySelectorAll('*'))]) {
			for (const pseudo of [null, '::before', '::after']) {
				const cs = getComputedStyle(e, pseudo);
				const colors = [
					cs.borderTopColor,
					cs.borderRightColor,
					cs.borderBottomColor,
					cs.borderLeftColor,
					cs.outlineColor,
					...(cs.boxShadow.match(/rgba?\([^)]*\)/g) ?? [])
				];
				for (const c of colors) {
					const v = rgb(c);
					if (v && goldish(v) && !golds.some((g) => g.every((x, i) => x === v[i]))) golds.push(v);
				}
			}
		}
		return {
			face,
			item: { x: ib.left, y: ib.top, width: ib.width, height: ib.height },
			golds,
			faces: items.length
		};
	});
}

/**
 * 고리 상자: 내 얼굴 칸 둘레(6px 넓힘)를 기기 픽셀로 찍고, 금빛 색(L1 거리 60 안)인 픽셀을 품은 상자(CSS px).
 * 다른 얼굴 칸은 숨기고 찍는다. 고리를 테두리·외곽선·그림자·의사 요소·그림 어느 것으로 그려도 그린 픽셀로 잰다.
 */
async function ringBox(page: Page, f: Found): Promise<Box | null> {
	const pad = 6;
	const clip = { x: f.item.x - pad, y: f.item.y - pad, width: f.item.width + pad * 2, height: f.item.height + pad * 2 };
	await page.addStyleTag({ content: '[data-td730-other]{visibility:hidden !important}' });
	const png = await page.screenshot({ clip, scale: 'device', animations: 'disabled', caret: 'hide' });
	return page.evaluate(
		async ({ b64, clip, golds }) => {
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
			const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
			const scale = bmp.width / clip.width;
			let x0 = Infinity;
			let y0 = Infinity;
			let x1 = -Infinity;
			let y1 = -Infinity;
			let n = 0;
			for (let y = 0; y < bmp.height; y += 1)
				for (let x = 0; x < bmp.width; x += 1) {
					const i = (y * bmp.width + x) * 4;
					const r = d[i] ?? 0;
					const gg = d[i + 1] ?? 0;
					const b = d[i + 2] ?? 0;
					const hit = golds.some((g) => Math.abs(r - g[0]) + Math.abs(gg - g[1]) + Math.abs(b - g[2]) <= 60);
					if (!hit) continue;
					n += 1;
					x0 = Math.min(x0, x);
					y0 = Math.min(y0, y);
					x1 = Math.max(x1, x + 1);
					y1 = Math.max(y1, y + 1);
				}
			if (n < 8) return null;
			return {
				x: clip.x + x0 / scale,
				y: clip.y + y0 / scale,
				width: (x1 - x0) / scale,
				height: (y1 - y0) / scale
			};
		},
		{ b64: png.toString('base64'), clip, golds: f.golds }
	);
}

async function openFoldedRow(page: Page, x: Question): Promise<Locator> {
	await installApi(page);
	await openYard(page);
	await openReadSheet(page);
	const row = foldButton(page, x);
	await expect(row).toBeVisible();
	await expect(row).toHaveAttribute('aria-expanded', 'false');
	// 시트가 다 올라올 때까지(움직임이 끝남) 기다린다
	await row.evaluate(async () => {
		for (let round = 0; round < 5; round += 1) {
			const running = document
				.getAnimations()
				.filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
			if (running.length === 0) break;
			await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
		}
		await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
	});
	return row;
}

const SIZES = [
	{ id: 'w390x844', viewport: W390 },
	{ id: 'w360x740', viewport: W360 }
] as const;

for (const { id, viewport } of SIZES) {
	test.describe(`my face in the gold ring at ${id} (#730 3a)`, () => {
		test.use({ viewport });

		for (const qi of [0, 1]) {
			test(`my_face_center_matches_the_gold_ring_center_within_1px_on_folded_row_q${qi}_${id}`, async ({ page }) => {
				const row = await openFoldedRow(page, q(qi));
				await expect(row, `내 답이 있는 줄(나 = ${ME})`).toHaveAccessibleName(/내 답 있음$/);
				const f = await findMyFace(row);
				expect(f.faces, '얼굴 묶음에 얼굴이 있다').toBeGreaterThanOrEqual(1);
				const ring = await ringBox(page, f);
				expect(ring, '내 얼굴 둘레에 금 고리 픽셀이 있다').not.toBeNull();
				if (!ring) return;
				const fc = { x: f.face.x + f.face.width / 2, y: f.face.y + f.face.height / 2 };
				const rc = { x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 };
				expect(
					Math.abs(fc.x - rc.x),
					`가로 가운데 차이 1px 이하(얼굴 ${fc.x.toFixed(2)}, 고리 ${rc.x.toFixed(2)})`
				).toBeLessThanOrEqual(1);
				expect(
					Math.abs(fc.y - rc.y),
					`세로 가운데 차이 1px 이하(얼굴 ${fc.y.toFixed(2)}, 고리 ${rc.y.toFixed(2)})`
				).toBeLessThanOrEqual(1);
			});
		}

		test(`the_gold_ring_surrounds_my_face_${id}`, async ({ page }) => {
			const row = await openFoldedRow(page, q(0));
			const f = await findMyFace(row);
			const ring = await ringBox(page, f);
			expect(ring).not.toBeNull();
			if (!ring) return;
			expect(ring.x, '고리 왼쪽 끝이 얼굴 왼쪽 끝보다 왼쪽(또는 같음)').toBeLessThanOrEqual(f.face.x + 0.5);
			expect(ring.x + ring.width, '고리 오른쪽 끝이 얼굴 오른쪽 끝보다 오른쪽').toBeGreaterThanOrEqual(
				f.face.x + f.face.width - 0.5
			);
			expect(ring.y).toBeLessThanOrEqual(f.face.y + 0.5);
			expect(ring.y + ring.height).toBeGreaterThanOrEqual(f.face.y + f.face.height - 0.5);
		});
	});
}
