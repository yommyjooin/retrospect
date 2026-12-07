// 시트를 놓았을 때 어디로 가는가(web-client-parts.md 1-3 "놓기", 1-4 표 1; proto-yard.md "질문 시트 두 높이").
// 기준 무대: 시트가 놓이는 곳 높이 800px(390×844 프레임), 공개 전 기본 위끝 180px.
// 닫힘 경계 = 180 + (800 − 180) × 25% = 335px. 전체 화면 경계 = 180 / 2 = 90px.
// velocityPxPerMs: 화면 아래쪽(+y)이 양수다(README "구현이 맞춰야 할 공개 이름").
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { settle, type SettleInput, type SettleResult } from '#lib/ui/sheet/settle.js';

const HOST = 800;
const BASE = 180;
const CLOSE_LINE = BASE + (HOST - BASE) * 0.25; // 335

function input(p: Partial<SettleInput>): SettleInput {
	return {
		start: 'base',
		topPx: BASE,
		baseTopPx: BASE,
		hostHeightPx: HOST,
		velocityPxPerMs: 0,
		movedPx: 40,
		...p
	};
}

describe('settle: 명세 표(web-client-parts.md 1-4)', () => {
	const rows: [string, Partial<SettleInput>, SettleResult][] = [
		['6px moved is a tap', { movedPx: 6, topPx: BASE - 6 }, 'tap'],
		['fast flick up 0.6 goes full', { velocityPxPerMs: -0.6, topPx: BASE - 30, movedPx: 30 }, 'full'],
		['fast flick down 0.6 from base closes', { velocityPxPerMs: 0.6, topPx: BASE + 30, movedPx: 30 }, 'closed'],
		[
			'fast flick down 0.6 from full returns to base',
			{ start: 'full', velocityPxPerMs: 0.6, topPx: 30, movedPx: 30 },
			'base'
		],
		['slow release 26pct below base closes', { topPx: BASE + (HOST - BASE) * 0.26, movedPx: 161 }, 'closed'],
		['slow release 24pct below base stays base', { topPx: BASE + (HOST - BASE) * 0.24, movedPx: 149 }, 'base'],
		['slow release above half of base top goes full', { topPx: BASE / 2 - 1, movedPx: 91 }, 'full']
	];
	it.each(rows)('%s', (_name, p, want) => {
		expect(settle(input(p))).toBe(want);
	});
});

describe('settle: 경계와 반례', () => {
	it('movement of 7px is not a tap', () => {
		expect(settle(input({ movedPx: 7, topPx: BASE - 7 }))).not.toBe('tap');
	});

	it('a tap stays a tap even when the pointer moved fast', () => {
		expect(settle(input({ movedPx: 3, velocityPxPerMs: 2, topPx: BASE + 3 }))).toBe('tap');
	});

	it('a tap from full is still a tap', () => {
		expect(settle(input({ start: 'full', movedPx: 0, topPx: 0 }))).toBe('tap');
	});

	it('exactly 0.5px/ms is not a flick (must be more than 0.5)', () => {
		// 튕김이면 기본에서 아래로 = 닫힘. 튕김이 아니면 천천히 규칙: 30px 내려감은 경계(335) 위라 기본.
		expect(settle(input({ velocityPxPerMs: 0.5, topPx: BASE + 30, movedPx: 30 }))).toBe('base');
		expect(settle(input({ velocityPxPerMs: -0.5, topPx: BASE - 30, movedPx: 30 }))).toBe('base');
	});

	it('0.51px/ms down from base is a flick and closes', () => {
		expect(settle(input({ velocityPxPerMs: 0.51, topPx: BASE + 30, movedPx: 30 }))).toBe('closed');
	});

	it('flick up from full stays full', () => {
		expect(settle(input({ start: 'full', velocityPxPerMs: -0.8, topPx: 0, movedPx: 20 }))).toBe('full');
	});

	it('flick moves one step only: fast down from full never closes even if far below', () => {
		expect(settle(input({ start: 'full', velocityPxPerMs: 1.5, topPx: 400, movedPx: 400 }))).toBe('base');
	});

	it('slow release exactly at 25pct below base does not close (must be more than 25pct)', () => {
		expect(settle(input({ topPx: CLOSE_LINE, movedPx: 155 }))).toBe('base');
	});

	it('slow release 1px past 25pct closes', () => {
		expect(settle(input({ topPx: CLOSE_LINE + 1, movedPx: 156 }))).toBe('closed');
	});

	it('slow release just below half of base top snaps to base', () => {
		expect(settle(input({ topPx: BASE / 2 + 1, movedPx: 89 }))).toBe('base');
	});

	it('slow release from full far below base closes too', () => {
		expect(settle(input({ start: 'full', topPx: CLOSE_LINE + 10, movedPx: 345 }))).toBe('closed');
	});

	it('slow release from full near the top stays full', () => {
		expect(settle(input({ start: 'full', topPx: 40, movedPx: 40 }))).toBe('full');
	});

	it('uses the post-reveal base (15pct) the same way', () => {
		const base = HOST * 0.15; // 120
		const line = base + (HOST - base) * 0.25; // 290
		const p = { baseTopPx: base, movedPx: 50 };
		expect(settle(input({ ...p, topPx: line + 1, movedPx: 171 }))).toBe('closed');
		expect(settle(input({ ...p, topPx: line - 1, movedPx: 169 }))).toBe('base');
		expect(settle(input({ ...p, topPx: base / 2 - 1, movedPx: 61 }))).toBe('full');
		expect(settle(input({ ...p, topPx: base / 2 + 1, movedPx: 59 }))).toBe('base');
	});

	it('works on a short host (360x740 viewport: base top 120)', () => {
		const host = 740;
		const base = Math.max(56, host - 620);
		const line = base + (host - base) * 0.25;
		const p = { hostHeightPx: host, baseTopPx: base };
		expect(settle(input({ ...p, topPx: line + 1, movedPx: 200 }))).toBe('closed');
		expect(settle(input({ ...p, topPx: line - 1, movedPx: 150 }))).toBe('base');
	});
});

describe('settle: 늘 참인 성질', () => {
	const arb = fc.record({
		start: fc.constantFrom<'base' | 'full'>('base', 'full'),
		topPx: fc.double({ min: 0, max: HOST, noNaN: true }),
		velocityPxPerMs: fc.double({ min: -5, max: 5, noNaN: true }),
		movedPx: fc.double({ min: 0, max: HOST, noNaN: true })
	});

	it('always returns one of base, full, closed, tap', () => {
		fc.assert(
			fc.property(arb, (p) => {
				expect(['base', 'full', 'closed', 'tap']).toContain(settle(input(p)));
			})
		);
	});

	it('any movement of 6px or less is a tap', () => {
		fc.assert(
			fc.property(arb, fc.double({ min: 0, max: 6, noNaN: true }), (p, moved) => {
				expect(settle(input({ ...p, movedPx: moved }))).toBe('tap');
			})
		);
	});

	it('slow releases follow the 25pct and half-base lines', () => {
		fc.assert(
			fc.property(
				fc.constantFrom<'base' | 'full'>('base', 'full'),
				fc.double({ min: 0, max: HOST, noNaN: true }),
				fc.double({ min: -0.5, max: 0.5, noNaN: true }),
				(start, top, v) => {
					fc.pre(Math.abs(top - CLOSE_LINE) > 0.01 && Math.abs(top - BASE / 2) > 0.01);
					const got = settle(input({ start, topPx: top, velocityPxPerMs: v, movedPx: 50 }));
					const want = top > CLOSE_LINE ? 'closed' : top < BASE / 2 ? 'full' : 'base';
					expect(got).toBe(want);
				}
			)
		);
	});

	it('fast flicks move exactly one step in their direction', () => {
		fc.assert(
			fc.property(
				fc.constantFrom<'base' | 'full'>('base', 'full'),
				fc.double({ min: 0, max: HOST, noNaN: true }),
				fc.double({ min: 0.501, max: 5, noNaN: true }),
				fc.boolean(),
				(start, top, speed, down) => {
					const got = settle(
						input({ start, topPx: top, velocityPxPerMs: down ? speed : -speed, movedPx: 50 })
					);
					const want = down ? (start === 'full' ? 'base' : 'closed') : 'full';
					expect(got).toBe(want);
				}
			)
		);
	});
});
