// #730 4번 "4A"(대표 12-23 원문 "4번: 4a"): 공개 후 읽기 시트 [질문] 접힌 줄의 위아래 여백 14, 질문 글과 얼굴 묶음 사이 8.
// 구분선·접힌 줄 짜임은 그대로. 공개일 질문 카드 안의 접힌 줄도 같다(같은 부품).
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침" 표 "줄 간격"(12-23 4A), 16-owner-decisions.md "미리 보기 모양 3·4·8번".
// 값: design/current/feedback-730d.md "정함 기록" 표 "4A"(위아래 14, 사이 8, 구분선 1px --hair).
// 재는 법(README "B 묶음 재는 법"): 줄 = 펼침 단추(aria-expanded). 질문 글 = 단추 안에서 글이 질문 글 그대로인 가장 바깥 요소의 상자.
// 얼굴 묶음 = 단추 안 가장 바깥 aria-hidden 덩어리 중 얼굴 그림을 품은 것의 상자. 위 여백 = 글 위 끝 − 줄 위 끝,
// 사이 = 묶음 위 끝 − 글 아래 끝, 아래 여백 = 줄 아래 끝 − 묶음 아래 끝. 허용 ±1px.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ME, REVEAL_QUESTION, installApi, q, standardSeeds, type Question, type Seed } from '../flow-03/fake-api';
import { openReadSheet, openYard, readSheet, revealCard } from '../flow-03/helpers';
import { type Box } from './helpers';
import { bottom, escapeRe, settleAnimations } from './measure-b';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const PAD = 14;
const BETWEEN = 8;
const TOL = 1;

const foldIn = (scope: Locator, p: Page, x: Question) =>
	scope
		.getByRole('button', { name: new RegExp(`^${escapeRe(x.text)}(,\\s*내 답 있음)?$`) })
		.and(p.locator('[aria-expanded]'));

interface RowParts {
	row: Box;
	text: Box;
	faces: Box;
}

async function rowParts(button: Locator, question: string): Promise<RowParts> {
	return button.evaluate((btn, qt) => {
		const toBox = (r: DOMRect) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
		const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
		// 질문 글 요소: 글이 질문 글 그대로인 가장 안쪽 요소. 글 줄(inline)이면 블록 상자를 가진 부모까지 올라간다
		const exact = [btn, ...Array.from(btn.querySelectorAll('*'))].filter(
			(e) => norm(e.textContent) === norm(qt) && !e.closest('[aria-hidden="true"]')
		);
		let text: Element | undefined = exact[exact.length - 1];
		while (text && text.parentElement && text !== btn && getComputedStyle(text).display === 'inline') text = text.parentElement;
		if (!text) throw new Error('줄에 질문 글 요소가 없다');
		const isPicture = (e: Element) => {
			if (e.matches('img, canvas, svg') && !e.parentElement?.closest('svg')) return true;
			if (e.getAttribute('role') === 'img') return true;
			const bg = getComputedStyle(e).backgroundImage;
			return bg !== 'none' && bg !== '';
		};
		const groups = Array.from(btn.querySelectorAll('[aria-hidden="true"]')).filter(
			(h) =>
				!h.parentElement?.closest('[aria-hidden="true"]') &&
				Array.from(h.querySelectorAll('*')).some((e) => {
					const r = e.getBoundingClientRect();
					return isPicture(e) && r.width >= 12 && r.width <= 64 && r.height >= 12 && r.height <= 64;
				})
		);
		const g = groups[0];
		if (!g) throw new Error('줄에 얼굴 묶음이 없다');
		return { row: toBox(btn.getBoundingClientRect()), text: toBox(text.getBoundingClientRect()), faces: toBox(g.getBoundingClientRect()) };
	}, question);
}

async function openSheet(page: Page, seeds?: Seed[]): Promise<void> {
	await installApi(page, seeds ? { seeds } : {});
	await openYard(page);
	await openReadSheet(page);
	await settleAnimations(readSheet(page));
}

function expectGaps(p: RowParts, what: string): void {
	const top = p.text.y - p.row.y;
	const between = p.faces.y - bottom(p.text);
	const below = bottom(p.row) - bottom(p.faces);
	expect(Math.abs(top - PAD), `${what}: 위 여백 ${top.toFixed(2)} = ${PAD}`).toBeLessThanOrEqual(TOL);
	expect(Math.abs(between - BETWEEN), `${what}: 질문 글 ~ 얼굴 묶음 ${between.toFixed(2)} = ${BETWEEN}`).toBeLessThanOrEqual(TOL);
	expect(Math.abs(below - PAD), `${what}: 아래 여백 ${below.toFixed(2)} = ${PAD}`).toBeLessThanOrEqual(TOL);
}

/** 공개일 질문에 나와 남이 남긴 답(얼굴 묶음이 생긴다) */
const revealSeeds = (): Seed[] => [
	...standardSeeds(),
	{ by: '하늘', q: 'reveal', body: '두근두근 따뜻해요', at: '2026-12-25T10:30:00Z' },
	{ by: ME, q: 'reveal', body: '조금 떨리고 많이 따뜻해요', at: '2026-12-25T11:00:00Z' }
];

test.describe('question row spacing in the read sheet (#730 4A)', () => {
	for (const qi of [0, 1, 2]) {
		test(`folded_question_row_has_14px_above_the_question_and_14px_below_the_faces_q${qi}`, async ({ page }) => {
			await openSheet(page);
			const b = foldIn(readSheet(page), page, q(qi));
			await expect(b).toHaveAttribute('aria-expanded', 'false');
			const p = await rowParts(b, q(qi).text);
			const top = p.text.y - p.row.y;
			const below = bottom(p.row) - bottom(p.faces);
			expect(Math.abs(top - PAD), `위 여백 ${top.toFixed(2)}`).toBeLessThanOrEqual(TOL);
			expect(Math.abs(below - PAD), `아래 여백 ${below.toFixed(2)}`).toBeLessThanOrEqual(TOL);
		});

		test(`question_text_bottom_to_face_group_top_is_8px_q${qi}`, async ({ page }) => {
			await openSheet(page);
			const b = foldIn(readSheet(page), page, q(qi));
			const p = await rowParts(b, q(qi).text);
			const between = p.faces.y - bottom(p.text);
			expect(Math.abs(between - BETWEEN), `사이 ${between.toFixed(2)}`).toBeLessThanOrEqual(TOL);
		});
	}

	test('folded_row_in_the_reveal_question_card_has_the_same_14_8_14_spacing', async ({ page }) => {
		await openSheet(page, revealSeeds());
		const b = foldIn(revealCard(page), page, REVEAL_QUESTION);
		await expect(b).toHaveAttribute('aria-expanded', 'false');
		await b.scrollIntoViewIfNeeded();
		expectGaps(await rowParts(b, REVEAL_QUESTION.text), '공개일 질문 카드 줄');
	});

	test('reveal_card_row_and_question_tab_row_have_the_same_space_around_the_question', async ({ page }) => {
		// 같은 부품: 줄 높이에서 질문 글 높이를 뺀 값(위 여백 + 사이 + 얼굴 묶음 + 아래 여백)이 같다. 질문 글 줄 수는 폭에 따라 다를 수 있다
		await openSheet(page, revealSeeds());
		const a = await rowParts(foldIn(readSheet(page), page, q(0)), q(0).text);
		const b = foldIn(revealCard(page), page, REVEAL_QUESTION);
		await b.scrollIntoViewIfNeeded();
		const r = await rowParts(b, REVEAL_QUESTION.text);
		const rest = (x: RowParts) => x.row.height - x.text.height;
		expect(Math.abs(rest(r) - rest(a)), `공개일 카드 줄 ${rest(r).toFixed(2)} = 질문 칸 줄 ${rest(a).toFixed(2)}`).toBeLessThanOrEqual(TOL);
	});

	test('a_divider_line_still_separates_folded_question_rows', async ({ page }) => {
		await openSheet(page);
		const r0 = await foldIn(readSheet(page), page, q(0)).boundingBox();
		const r1 = await foldIn(readSheet(page), page, q(1)).boundingBox();
		if (!r0 || !r1) throw new Error('줄 상자 없음');
		// 두 줄 사이(앞 줄 아래 여백 4px ~ 다음 줄 위 여백 4px), 줄 가로 가운데 40px 폭을 찍는다
		const clip = { x: r0.x + r0.width / 2 - 20, y: r0.y + r0.height - 4, width: 40, height: Math.max(8, r1.y - (r0.y + r0.height) + 8) };
		const png = await page.screenshot({ clip, scale: 'device', animations: 'disabled', caret: 'hide' });
		const lines = await page.evaluate(async (b64) => {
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
			const px = (x: number, y: number) => {
				const k = (y * bmp.width + x) * 4;
				return [d[k] ?? 0, d[k + 1] ?? 0, d[k + 2] ?? 0];
			};
			const bg = px(0, 0);
			const dist = (a: number[], b: number[]) =>
				Math.abs((a[0] ?? 0) - (b[0] ?? 0)) + Math.abs((a[1] ?? 0) - (b[1] ?? 0)) + Math.abs((a[2] ?? 0) - (b[2] ?? 0));
			let found = 0;
			for (let y = 0; y < bmp.height; y += 1) {
				let off = 0;
				for (let x = 0; x < bmp.width; x += 1) if (dist(px(x, y), bg) >= 10) off += 1;
				if (off >= bmp.width * 0.9) found += 1;
			}
			return found;
		}, png.toString('base64'));
		expect(lines, '두 줄 사이에 바탕과 다른 색의 가로줄(구분선)이 있다').toBeGreaterThanOrEqual(1);
	});
});
