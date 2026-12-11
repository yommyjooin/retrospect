import { describe, expect, it } from 'vitest';
import {
	ASK_MS,
	FINISHED,
	START,
	advance,
	flightPlan,
	phasesFor,
	progressOf,
	skip,
	tap,
	walkMs,
	walkPlan,
	type Phase,
	type Run
} from './reveal-plan';

const names = (ps: readonly Phase[]) => ps.map((p) => p.name);

describe('단계 목록(reveal-spec 1절)', () => {
	it('내 사람이 있으면 일곱 단계, 합이 15.5초 안쪽(5초를 다 기다려도)', () => {
		const ps = phasesFor({ people: 5, hasMe: true, walkMs: 3200 });
		expect(names(ps)).toEqual(['walk', 'dark', 'lights', 'ask', 'mine', 'fly', 'star']);
		const sum = ps.reduce((a, p) => a + (p.ms ?? ASK_MS), 0);
		expect(sum).toBeLessThanOrEqual(15_500);
	});

	it('내 사람이 없으면 4·5단계가 없고 9.5초 안쪽', () => {
		const ps = phasesFor({ people: 4, hasMe: false, walkMs: 3200 });
		expect(names(ps)).toEqual(['walk', 'dark', 'lights', 'fly', 'star']);
		expect(ps.reduce((a, p) => a + (p.ms ?? 0), 0)).toBeLessThanOrEqual(9_500);
	});

	it('공개 전 참여 0명이면 어두워짐 → 별·눈가루뿐(약 2초)', () => {
		const ps = phasesFor({ people: 0, hasMe: false, walkMs: 0 });
		expect(names(ps)).toEqual(['dark', 'star']);
		expect(ps.reduce((a, p) => a + (p.ms ?? 0), 0)).toBe(2000);
	});
});

describe('진행(페이지 시계 dt로만 흐른다)', () => {
	const ps = phasesFor({ people: 5, hasMe: true, walkMs: 3000 });
	const toAsk = (): Run => advance(START, 3000 + 600 + 1800, ps);

	it('걸어옴 3.0 + 어두워짐 0.6 + 불빛 1.8초 뒤에 안내 단계다', () => {
		const r = toAsk();
		expect(ps[r.idx]!.name).toBe('ask');
		expect(r.elapsed).toBe(0);
	});

	it('안내는 4.75초에 남아 있고 5.0초에 5단계로 간다(5초 규칙)', () => {
		const r = toAsk();
		expect(ps[advance(r, 4_750, ps).idx]!.name).toBe('ask');
		expect(ps[advance(r, 4_999, ps).idx]!.name).toBe('ask');
		expect(ps[advance(r, 5_000, ps).idx]!.name).toBe('mine');
	});

	it('탭은 지금 단계를 끝내고 다음으로, 마지막 단계의 탭은 끝 장면', () => {
		expect(ps[tap(toAsk(), ps).idx]!.name).toBe('mine');
		const last: Run = { idx: ps.length - 1, elapsed: 10, done: false };
		expect(tap(last, ps)).toEqual(FINISHED);
	});

	it('건너뛰기는 안내 중이어도 끝 장면이다', () => {
		expect(skip()).toEqual(FINISHED);
		expect(advance(FINISHED, 5000, ps)).toEqual(FINISHED);
	});

	it('끝까지 흐르면 끝 장면(걸어옴 3.0 + 0.6 + 1.8 + 5.0 + 1.0 + 2.5 + 1.4 = 15.3초)', () => {
		expect(advance(START, 15_300, ps).done).toBe(true);
		expect(advance(START, 15_299, ps).done).toBe(false);
	});

	it('진행 비율', () => {
		const r = advance(START, 1500, ps);
		expect(progressOf(r, ps, 'walk')).toBe(0.5);
		expect(progressOf(r, ps, 'dark')).toBe(0);
		expect(progressOf(advance(START, 3300, ps), ps, 'walk')).toBe(1);
	});
});

describe('걸어옴(reveal-spec 1절 1단계)', () => {
	it('가운데에 가까울수록 늦게 출발하고 뒷줄은 0.35초 더 늦다', () => {
		const [far, near, back] = walkPlan([
			{ x: 19, back: false },
			{ x: 55, back: false },
			{ x: 55, back: true }
		]);
		expect(near!.delay).toBeGreaterThan(far!.delay);
		expect(back!.delay - near!.delay).toBeCloseTo(0.35);
		expect(far!.from).toBe(-12);
	});

	it('열 명이 걸어와도 3.2초를 넘지 않는다', () => {
		const xs = [19, 31, 43, 55, 67, 79, 91, 103, 26, 93];
		const ms = walkMs(walkPlan(xs.map((x, i) => ({ x, back: i >= 8 }))));
		expect(ms).toBeLessThanOrEqual(3200);
		expect(ms).toBeGreaterThan(2000);
		expect(walkMs([])).toBe(0);
	});
});

describe('불빛 날아감', () => {
	it('내 불빛은 5단계, 눈길 사람은 0.2초 간격(16명 이상 0.17초), 눈길 밖은 1.3초 뒤', () => {
		const f = flightPlan(
			[
				{ me: true, off: false },
				{ me: false, off: false },
				{ me: false, off: false },
				{ me: false, off: true }
			],
			false
		);
		expect(f[0]).toEqual({ phase: 'mine', st: 0, du: 0.9 });
		expect(
			f
				.slice(1, 3)
				.map((x) => x.st)
				.sort()
		).toEqual([0, 0.2]);
		expect(f[3]!.st).toBeGreaterThanOrEqual(1.3);
		const many = flightPlan(
			[
				{ me: false, off: false },
				{ me: false, off: false }
			],
			true
		);
		expect(Math.max(...many.map((x) => x.st))).toBeCloseTo(0.17);
	});
});
