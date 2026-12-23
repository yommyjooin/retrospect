// #730: 내 아지트 시작하기 두 카드의 모양(운영 0.10.0에서 그림이 글에 붙고 화살표가 위로 올라감).
// 명세: docs/design/flows/11-azit-diary.md "12/25 아지트 탭 화면" 자리 표 "시작하기" 줄(목록 없음 칸만),
// "시작하기 두 카드 (12-21 #644)"(아이콘·제목·설명, 카드 하나 = 링크 하나). 모양 값은 designer 시안
// design/explorations/677-azit-head/677-azit-head-2.html `.stc`(그림과 글 사이 gap 12, 안쪽 12 14, 그림 48)와
// docs/design/system.md 7절 간격 표("카드 안쪽" 가장 작은 좌우 12).
// 같은 화면에 받은 기념품이 있으면 시작 카드가 없고 기념품 카드 모양(우표 | 이름)이 그대로다(../azit-691, ../feedback-714 시험과 함께).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { received, upcoming } from '../azit-tab/fake-api';
import { AZIT_TAB_ON, COPY, keepsakeName, openAzit, waitRoom } from '../azit-tab/helpers';
import { W360, W390, boxOf, type Box } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ON = () => test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');

/** 시안 .stc gap 12 */
const ART_TEXT_GAP = 12;
/** system.md 7절 카드 안쪽 좌우 가장 작은 값 12 */
const INNER_LEFT = 12;
/** 화살표 세로 가운데 허용 */
const ARROW_TOL = 2;

const NEW_SEASON_LINE = '질문을 직접 만들고 함께할 사람을 초대해요';
const ENTER_CODE_LINE = '초대받은 시즌에 함께해요';

const CARDS = [
	{ id: 'new_season', name: COPY.newSeason, line: NEW_SEASON_LINE },
	{ id: 'enter_code', name: COPY.enterByCode, line: ENTER_CODE_LINE }
] as const;

const card = (p: Page, name: string) => p.getByRole('link', { name, exact: true });

interface CardParts {
	card: Box;
	/** 그림 칸: 카드 안 aria-hidden 덩어리 중 12×12 이상, 가장 왼쪽 */
	art: Box;
	/** 제목·설명 글 상자(두 글 줄 Range의 합) */
	text: Box;
	/** 화살표: 글 오른쪽에 있는 보이는 것(요소 또는 글자) 중 가장 오른쪽. 없으면 null */
	arrow: Box | null;
	/** 카드 왼쪽 테두리 두께 */
	borderLeft: number;
}

/** 카드 하나의 그림·글·화살표 상자. 클래스 이름을 보지 않는다 */
async function partsOf(c: Locator, title: string, line: string): Promise<CardParts> {
	return c.evaluate(
		(root, { title, line }) => {
			const box = (r: DOMRect) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
			const union = (rs: DOMRect[]) => {
				const x0 = Math.min(...rs.map((r) => r.left));
				const y0 = Math.min(...rs.map((r) => r.top));
				const x1 = Math.max(...rs.map((r) => r.right));
				const y1 = Math.max(...rs.map((r) => r.bottom));
				return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
			};
			// 글 줄: 글이 정확히 title·line인 가장 안쪽 요소의 글 Range
			const textEls: Element[] = [];
			const textRects: DOMRect[] = [];
			for (const want of [title, line]) {
				const el = Array.from(root.querySelectorAll('*')).find(
					(e) =>
						(e.textContent ?? '').replace(/\s+/g, ' ').trim() === want &&
						!Array.from(e.children).some((k) => (k.textContent ?? '').replace(/\s+/g, ' ').trim() === want)
				);
				if (!el) throw new Error(`카드 안에 "${want}" 글이 없다`);
				textEls.push(el);
				const rg = document.createRange();
				rg.selectNodeContents(el);
				textRects.push(rg.getBoundingClientRect());
			}
			const text = union(textRects);
			// 그림: 가장 바깥 aria-hidden 덩어리 중 12×12 이상, 가장 왼쪽
			const big = Array.from(root.querySelectorAll('[aria-hidden="true"]'))
				.filter((h) => !h.parentElement?.closest('[aria-hidden="true"]'))
				.filter((h) => {
					const r = h.getBoundingClientRect();
					return r.width >= 12 && r.height >= 12;
				})
				.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
			const artEl = big[0];
			if (!artEl) throw new Error('카드 안에 그림(aria-hidden 12×12 이상)이 없다');
			const art = box(artEl.getBoundingClientRect());
			// 화살표 후보: 글 요소·그림 밖의 보이는 잎 요소와 글자 마디 중, 글 상자 오른쪽 끝보다 오른쪽에 가운데가 있는 것
			const cands: DOMRect[] = [];
			const inside = (n: Node) => textEls.some((t) => t.contains(n)) || artEl.contains(n);
			const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
			for (let n = walker.nextNode(); n; n = walker.nextNode()) {
				if (inside(n)) continue;
				let r: DOMRect;
				if (n.nodeType === Node.TEXT_NODE) {
					if ((n.textContent ?? '').trim() === '') continue;
					const rg = document.createRange();
					rg.selectNodeContents(n);
					r = rg.getBoundingClientRect();
				} else {
					const e = n as Element;
					const leaf = e.children.length === 0 || e.matches('svg, img, canvas');
					if (!leaf) continue;
					const s = getComputedStyle(e);
					if (s.display === 'none' || s.visibility === 'hidden') continue;
					r = e.getBoundingClientRect();
				}
				if (r.width === 0 || r.height === 0) continue;
				if (r.left + r.width / 2 <= text.x + text.width) continue;
				cands.push(r);
			}
			cands.sort((a, b) => b.right - a.right);
			const cs = getComputedStyle(root);
			return {
				card: box(root.getBoundingClientRect()),
				art,
				text,
				arrow: cands[0] ? box(cands[0]) : null,
				borderLeft: parseFloat(cs.borderLeftWidth) || 0
			};
		},
		{ title, line }
	);
}

async function openEmpty(page: Page) {
	ON();
	await openAzit(page, { keepsakes: [] });
	await waitRoom(page);
	for (const c of CARDS) await expect(card(page, c.name)).toBeVisible();
}

const SIZES = [
	{ id: 'w390x844', viewport: W390 },
	{ id: 'w360x740', viewport: W360 }
] as const;

for (const { id: size, viewport } of SIZES) {
	test.describe(`start card shape at ${size} (#730)`, () => {
		test.use({ viewport });

		for (const c of CARDS) {
			test(`${c.id}_card_art_and_text_do_not_overlap_and_keep_a_12px_gap_${size}`, async ({ page }) => {
				await openEmpty(page);
				const p = await partsOf(card(page, c.name), c.name, c.line);
				const gap = p.text.x - (p.art.x + p.art.width);
				expect(gap, `그림 오른쪽 끝 → 글 왼쪽 끝 ${gap.toFixed(1)}px(시안 ${ART_TEXT_GAP})`).toBeGreaterThanOrEqual(
					ART_TEXT_GAP - 0.5
				);
			});

			test(`${c.id}_card_has_inner_left_padding_before_the_art_${size}`, async ({ page }) => {
				await openEmpty(page);
				const p = await partsOf(card(page, c.name), c.name, c.line);
				const inner = p.art.x - p.card.x - p.borderLeft;
				expect(inner, `카드 왼쪽 안쪽 여백 ${inner.toFixed(1)}px(0이 아니다, ${INNER_LEFT} 이상)`).toBeGreaterThanOrEqual(
					INNER_LEFT - 0.5
				);
			});

			test(`${c.id}_card_art_and_text_sit_inside_the_card_${size}`, async ({ page }) => {
				await openEmpty(page);
				const p = await partsOf(card(page, c.name), c.name, c.line);
				for (const [what, b] of [
					['그림', p.art],
					['글', p.text]
				] as const) {
					expect(b.x, `${what}이 카드 안(왼쪽)`).toBeGreaterThanOrEqual(p.card.x);
					expect(b.x + b.width, `${what}이 카드 안(오른쪽)`).toBeLessThanOrEqual(p.card.x + p.card.width + 0.5);
					expect(b.y, `${what}이 카드 안(위)`).toBeGreaterThanOrEqual(p.card.y - 0.5);
					expect(b.y + b.height, `${what}이 카드 안(아래)`).toBeLessThanOrEqual(p.card.y + p.card.height + 0.5);
				}
			});

			test(`${c.id}_card_arrow_is_at_the_vertical_center_right_of_the_text_${size}`, async ({ page }) => {
				await openEmpty(page);
				const p = await partsOf(card(page, c.name), c.name, c.line);
				expect(p.arrow, '오른쪽 화살표가 있다').not.toBeNull();
				if (!p.arrow) return;
				const cardMid = p.card.y + p.card.height / 2;
				const arrowMid = p.arrow.y + p.arrow.height / 2;
				expect(
					Math.abs(arrowMid - cardMid),
					`화살표 세로 가운데 ${arrowMid.toFixed(1)} / 카드 세로 가운데 ${cardMid.toFixed(1)}`
				).toBeLessThanOrEqual(ARROW_TOL);
				expect(p.arrow.x, '화살표는 글 오른쪽').toBeGreaterThanOrEqual(p.text.x + p.text.width - 0.5);
				expect(p.arrow.x + p.arrow.width, '화살표는 카드 안').toBeLessThanOrEqual(p.card.x + p.card.width);
			});
		}

		test(`both_start_cards_put_the_art_at_the_same_left_${size}`, async ({ page }) => {
			await openEmpty(page);
			const a = await partsOf(card(page, CARDS[0].name), CARDS[0].name, CARDS[0].line);
			const b = await partsOf(card(page, CARDS[1].name), CARDS[1].name, CARDS[1].line);
			expect(Math.abs(a.art.x - a.card.x - (b.art.x - b.card.x)), '두 카드의 그림 왼쪽 자리가 같다').toBeLessThanOrEqual(1);
		});
	});
}

test.describe('with received keepsakes the keepsake card keeps its shape (#730)', () => {
	test.use({ viewport: W390 });

	const cardOf = (p: Page, year: number) =>
		p.getByRole('button', { name: `${keepsakeName(year)}, 방에서 보기`, exact: true });

	test('received_keepsake_hides_the_start_cards_and_its_card_keeps_stamp_then_name_without_overlap', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming('2026-12-25T19:00:00+09:00'), received(2025)] });
		await waitRoom(page);
		await expect(card(page, COPY.newSeason), '받은 기념품이 있으면 시작 카드 없음').toHaveCount(0);
		await expect(card(page, COPY.enterByCode)).toHaveCount(0);
		const kc = cardOf(page, 2025);
		await expect(kc).toBeVisible();
		const name = kc.getByText(keepsakeName(2025), { exact: true });
		await expect(name).toBeVisible();
		const c = await boxOf(kc);
		const n = await boxOf(name);
		const stamp = await kc.evaluate((root) => {
			const hidden = Array.from(root.querySelectorAll('[aria-hidden="true"]'))
				.filter((h) => !h.parentElement?.closest('[aria-hidden="true"]'))
				.map((h) => h.getBoundingClientRect())
				.filter((r) => r.width >= 12 && r.height >= 12)
				.sort((a, b) => a.left - b.left);
			const r = hidden[0];
			return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
		});
		expect(stamp, '기념품 카드에 우표(aria-hidden 그림)가 있다').not.toBeNull();
		if (!stamp) return;
		expect(stamp.x, '우표가 카드 안쪽 여백 뒤(왼쪽 여백이 0이 아니다)').toBeGreaterThan(c.x + 2);
		expect(n.x, '이름은 우표 오른쪽(겹치지 않는다)').toBeGreaterThanOrEqual(stamp.x + stamp.width - 0.5);
		expect(n.x + n.width, '이름은 카드 안').toBeLessThanOrEqual(c.x + c.width + 0.5);
		expect(stamp.y, '우표는 카드 안(위)').toBeGreaterThanOrEqual(c.y - 0.5);
		expect(stamp.y + stamp.height, '우표는 카드 안(아래)').toBeLessThanOrEqual(c.y + c.height + 0.5);
	});
});
