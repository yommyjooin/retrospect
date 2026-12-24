// #730 8번 "8B"(대표 12-23 원문 "8b번: 8b"): 시즌 관리 정보 표의 줄은 이름이 위, 값이 아래. 값은 줄 폭을 쓴다.
// 날짜 값(공개일·답 받는 기간)은 390 폭에서 한 줄. 시즌 이름은 줄이지 않는다(Q10-15). 바꿀 수 있는 줄의 ›는 값 줄 오른쪽·세로 가운데.
// 잠긴 줄은 › 없음. 줄 순서·접근 이름·날짜 글자 규칙은 그대로.
// 명세: docs/design/flows/10-season-manage.md 10-B "관리 정보 표의 줄 모양"(12-23 8B), 16-owner-decisions.md "미리 보기 모양 3·4·8번".
// 값: design/current/feedback-730d.md "정함 기록" 표 "8B". 날짜 글자는 0-16 규칙(../date-rule/date-label.ts)으로 날짜만 본다.
// 시각 글자("저녁 7시" 등)는 구현(day.ts) 그대로라 글자를 정하지 않고, 값 전체가 한 줄인지만 본다.
// 재는 법(README "B 묶음 재는 법"): 줄 = 바꿀 수 있으면 그 단추, 잠겼으면 이름 글 요소에서 위로 올라가 값 글을 처음 품는 요소.
// 이름 상자 = 이름 글 요소의 Range, 값 상자 = 줄 안 나머지 보이는 글(›·aria-hidden 뺌)의 Range 합, › = 글 "›" 또는 줄 안 aria-hidden 그림.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dayLabel, hasDayLabel } from '../date-rule/date-label';
import { NOW, installApi, type SeedSeason } from '../flow-04/fake-api';
import { manageRow } from '../flow-04/helpers';
import { W390, type Box } from './helpers';
import { bottom, centerY, right } from './measure-b';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', viewport: W390 });

// 12-24 #737 flows 10 "화면 이름" 1: 앞 판 줄 이름 "지난 시즌으로"
const LABELS = ['시즌 이름', '질문', '공개일', '공개일 질문', '답 받는 기간', '누가'] as const;
type Label = (typeof LABELS)[number];

const REVEALED_AT = '2026-12-01T19:00:00+09:00';

/** 바꿀 수 있는 줄의 단추 */
const editable = (p: Page, label: Label): Locator =>
	label === '답 받는 기간' ? p.getByRole('button', { name: /^답 받는 기간/ }) : manageRow(p, label);

interface RowMeasure {
	row: Box;
	key: Box;
	value: Box;
	valueText: string;
	/** 값 글의 줄 수(Range 사각형 위 끝을 3px 안으로 묶음) */
	valueLines: number;
	arrow: Box | null;
	/** 값 글을 품은 요소 중 넘쳐 잘린 것(줄임표·overflow) */
	clipped: string[];
	isButton: boolean;
}

/** 이름 글이 label 그대로인 요소에서 줄을 찾아 잰다. 바꿀 수 있는 줄이면 그 단추가 줄이다 */
async function measureRow(page: Page, label: Label): Promise<RowMeasure> {
	const main = page.locator('main').or(page.locator('body')).first();
	return main.evaluate((root, lb) => {
		const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
		const toBox = (r: DOMRect) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
		const keys = Array.from(root.querySelectorAll('*')).filter(
			(e) =>
				norm(e.textContent) === lb &&
				!e.closest('[aria-hidden="true"]') &&
				!e.closest('[role="dialog"]') &&
				!e.matches('h1,h2,h3,h4,h5,h6') &&
				Array.from(e.children).every((c) => norm(c.textContent) !== lb)
		);
		for (const keyEl of keys) {
			let row: Element | null = keyEl.closest('button');
			if (!row) {
				row = keyEl.parentElement;
				while (row && norm(row.textContent) === lb) row = row.parentElement;
			}
			if (!row) continue;
			const rowText = norm(row.textContent);
			if (!rowText.startsWith(lb) || rowText.length > 240) continue;
			const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
			const valueNodes: Text[] = [];
			let arrowNode: Text | null = null;
			for (let n = walker.nextNode(); n; n = walker.nextNode()) {
				const t = n as Text;
				if (!t.data.trim()) continue;
				if (keyEl.contains(t)) continue;
				if (t.data.trim() === '›') {
					arrowNode = t;
					continue;
				}
				if (t.parentElement?.closest('[aria-hidden="true"]')) continue;
				valueNodes.push(t);
			}
			if (valueNodes.length === 0) continue;
			const rangeBox = (ns: Node[]) => {
				let x0 = Infinity;
				let y0 = Infinity;
				let x1 = -Infinity;
				let y1 = -Infinity;
				const tops: number[] = [];
				for (const t of ns) {
					const rg = document.createRange();
					rg.selectNodeContents(t);
					for (const r of Array.from(rg.getClientRects())) {
						if (r.width === 0) continue;
						x0 = Math.min(x0, r.left);
						y0 = Math.min(y0, r.top);
						x1 = Math.max(x1, r.right);
						y1 = Math.max(y1, r.bottom);
						if (!tops.some((v) => Math.abs(v - r.top) < 3)) tops.push(r.top);
					}
				}
				return { box: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, lines: tops.length };
			};
			const key = rangeBox([keyEl]);
			const value = rangeBox(valueNodes);
			let arrow: { x: number; y: number; width: number; height: number } | null = null;
			if (arrowNode) arrow = rangeBox([arrowNode]).box;
			else {
				const pics = Array.from(row.querySelectorAll('[aria-hidden="true"]'))
					.filter((e) => !keyEl.contains(e) && !valueNodes.some((t) => e.contains(t)))
					.map((e) => e.getBoundingClientRect())
					.filter((r) => r.width >= 4 && r.width <= 32 && r.height >= 4 && r.height <= 32)
					.sort((a, b) => b.left - a.left);
				if (pics[0]) arrow = toBox(pics[0]);
			}
			const clipped: string[] = [];
			const holders = new Set<Element>();
			for (const t of valueNodes) {
				for (let e = t.parentElement; e && e !== row.parentElement; e = e.parentElement) holders.add(e);
			}
			for (const e of holders) {
				const s = getComputedStyle(e);
				const he = e as HTMLElement;
				if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && he.scrollWidth > he.clientWidth + 1)
					clipped.push(`${e.tagName} 줄임표`);
				if (s.webkitLineClamp && s.webkitLineClamp !== 'none') clipped.push(`${e.tagName} line-clamp ${s.webkitLineClamp}`);
				if (s.overflowY !== 'visible' && he.scrollHeight > he.clientHeight + 1) clipped.push(`${e.tagName} 세로 잘림`);
				if (s.overflowX !== 'visible' && he.scrollWidth > he.clientWidth + 1) clipped.push(`${e.tagName} 가로 잘림`);
			}
			return {
				row: toBox(row.getBoundingClientRect()),
				key: key.box,
				value: value.box,
				valueText: norm(valueNodes.map((t) => t.data).join(' ')),
				valueLines: value.lines,
				arrow,
				clipped,
				isButton: row.tagName === 'BUTTON' || row.getAttribute('role') === 'button'
			};
		}
		throw new Error(`정보 표에 "${lb}" 줄이 없다`);
	}, label);
}

async function openManage(page: Page, seed: SeedSeason): Promise<void> {
	const api = await installApi(page, { loggedIn: true, seasons: [seed] });
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	await expect(editable(page, '시즌 이름')).toBeVisible();
}

const STATES = [
	{ id: 'before_reveal', seed: {} as SeedSeason, locked: [] as Label[] },
	{ id: 'after_reveal', seed: { revealAt: REVEALED_AT, others: ['귤껍질'] } as SeedSeason, locked: ['공개일', '공개일 질문', '누가'] as Label[] }
] as const;

/** 40자 시즌 이름(띄어쓰기 포함, 코드 포인트 40) */
const TITLE40 = '우리 동네 뜨개 모임 사람들과 함께 돌아보는 아주 긴 이름의 겨울 시즌!';

test.describe('season manage info rows: name above, value below (#730 8B)', () => {
	test('forty_char_title_fixture_is_40_code_points', () => {
		expect([...TITLE40].length).toBe(40);
	});

	for (const { id, seed } of STATES) {
		test(`each_info_row_puts_the_name_above_the_value_${id}`, async ({ page }) => {
			await openManage(page, seed);
			for (const label of LABELS) {
				const m = await measureRow(page, label);
				expect(bottom(m.key), `${label}: 이름 아래 끝 ${bottom(m.key).toFixed(1)} ≤ 값 위 끝 ${m.value.y.toFixed(1)}`).toBeLessThanOrEqual(
					m.value.y + 0.5
				);
			}
		});

		test(`each_info_row_value_starts_at_the_same_left_edge_as_its_name_${id}`, async ({ page }) => {
			// 값은 줄 폭을 쓴다: 이름 오른쪽이 아니라 이름 아래, 같은 왼쪽 끝에서 시작한다
			await openManage(page, seed);
			for (const label of LABELS) {
				const m = await measureRow(page, label);
				expect(Math.abs(m.value.x - m.key.x), `${label}: 값 왼쪽 ${m.value.x.toFixed(1)} = 이름 왼쪽 ${m.key.x.toFixed(1)}`).toBeLessThanOrEqual(1);
			}
		});
	}

	const DATES = [
		{ id: 'default_dates', seed: {} as SeedSeason, reveal: '2026-12-25T19:00:00+09:00', past: '2027-01-08T19:00:00+09:00' },
		{
			id: 'long_dates_with_minutes',
			seed: { revealAt: '2027-11-28T19:53:00+09:00', pastSeasonAt: '2027-12-25T19:53:00+09:00' } as SeedSeason,
			reveal: '2027-11-28T19:53:00+09:00',
			past: '2027-12-25T19:53:00+09:00'
		}
	] as const;
	for (const { id, seed, reveal, past } of DATES) {
		test(`reveal_and_past_season_date_values_fit_on_one_line_at_390_${id}`, async ({ page }) => {
			await openManage(page, seed);
			for (const [label, at] of [
				['공개일', reveal],
				['답 받는 기간', past]
			] as const) {
				const m = await measureRow(page, label);
				// "답 받는 기간" 값에는 요일이 없다(12-24 #737 PM 결정, 390에서 한 줄). 공개일은 그대로 요일이 있다
				const period = label === '답 받는 기간';
				const want = dayLabel(at, NOW, { weekday: !period });
				expect(hasDayLabel(m.valueText, want), `${label} 값 "${m.valueText}"에 날짜 "${want}"`).toBe(true);
				expect(m.valueText, `${label}: 날짜 뒤에 시각이 있다`).toMatch(/시/);
				if (period) {
					expect(m.valueText, `${label}: 요일 없음`).not.toMatch(/요일/);
					expect(m.valueText.trim(), `${label}: "까지"로 끝난다`).toMatch(/까지$/);
				}
				expect(m.valueLines, `${label} 값 "${m.valueText}"는 한 줄`).toBe(1);
			}
		});
	}

	test('editable_row_arrow_sits_right_of_the_value_and_vertically_centered_on_it', async ({ page }) => {
		await openManage(page, {});
		for (const label of LABELS) {
			await expect(editable(page, label), `${label}는 공개 전에 바꿀 수 있다`).toBeVisible();
			const m = await measureRow(page, label);
			expect(m.isButton).toBe(true);
			expect(m.arrow, `${label}: › 화살표가 있다`).not.toBeNull();
			if (!m.arrow) continue;
			expect(m.arrow.x, `${label}: ›는 값 오른쪽`).toBeGreaterThanOrEqual(right(m.value) - 0.5);
			expect(
				Math.abs(centerY(m.arrow) - centerY(m.value)),
				`${label}: › 세로 가운데 ${centerY(m.arrow).toFixed(1)} = 값 세로 가운데 ${centerY(m.value).toFixed(1)}`
			).toBeLessThanOrEqual(2);
			expect(m.arrow.y, `${label}: ›는 이름 줄이 아니라 값 줄에 있다`).toBeGreaterThanOrEqual(bottom(m.key) - 2);
		}
	});

	test('locked_rows_have_no_arrow_after_reveal', async ({ page }) => {
		await openManage(page, STATES[1].seed);
		for (const label of STATES[1].locked) {
			const m = await measureRow(page, label);
			expect(m.isButton, `${label}는 잠긴 줄`).toBe(false);
			expect(m.arrow, `${label}: 잠긴 줄에 › 없음`).toBeNull();
		}
	});

	test('forty_char_season_name_is_not_shortened_and_wraps_below_its_name', async ({ page }) => {
		await openManage(page, { title: TITLE40 });
		const m = await measureRow(page, '시즌 이름');
		expect(m.valueText, '이름 전체가 보인다').toBe(TITLE40);
		expect(m.clipped, '줄임표·잘림 없음').toEqual([]);
		expect(bottom(m.key)).toBeLessThanOrEqual(m.value.y + 0.5);
		expect(Math.abs(m.value.x - m.key.x)).toBeLessThanOrEqual(1);
		expect(m.arrow).not.toBeNull();
		if (m.arrow) {
			expect(m.arrow.x).toBeGreaterThanOrEqual(right(m.value) - 0.5);
			expect(Math.abs(centerY(m.arrow) - centerY(m.value)), '› 는 여러 줄 값의 세로 가운데').toBeLessThanOrEqual(2);
		}
		expect(right(m.value), '값이 줄 안에 있다').toBeLessThanOrEqual(right(m.row) + 0.5);
	});

	for (const { id, seed, locked } of STATES) {
		test(`row_order_and_accessible_names_stay_the_same_${id}`, async ({ page }) => {
			await openManage(page, seed);
			const ys: number[] = [];
			for (const label of LABELS) {
				const m = await measureRow(page, label);
				ys.push(m.row.y);
				if ((locked as readonly Label[]).includes(label)) {
					expect(m.isButton, `${label} 잠김`).toBe(false);
				} else {
					// 접근 이름은 이름 글로 시작하는 단추 하나(flow-04 helpers manageRow와 같은 규칙)
					await expect(editable(page, label), `${label} 단추 하나`).toHaveCount(1);
					expect(m.isButton, `${label} 줄 = 그 단추`).toBe(true);
				}
			}
			for (let i = 1; i < ys.length; i += 1) {
				expect(ys[i] ?? 0, `${LABELS[i]}는 ${LABELS[i - 1]} 아래`).toBeGreaterThan(ys[i - 1] ?? 0);
			}
		});
	}
});
