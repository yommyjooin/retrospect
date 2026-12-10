import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SeasonParticipant, SeasonQuestion } from '#lib/features/season/index.js';
import { mixedDeck, nextPerson, personDeck, questionDeck } from './flip';
import type { ReadAnswer } from './read';

const Q = [
	{ id: 'q0', text: '질문 0', phase: 'before_reveal', position: 0 },
	{ id: 'q1', text: '질문 1', phase: 'before_reveal', position: 1 },
	{ id: 'rq', text: '공개일 질문', phase: 'after_reveal', position: 0 }
] as SeasonQuestion[];

let n = 0;
function ans(by: string, questionId: string, o: { mine?: boolean; priv?: boolean } = {}): ReadAnswer {
	n += 1;
	return {
		kind: o.mine ? 'mine' : 'open',
		id: `a${n}`,
		questionId,
		authorNickname: by,
		authorIcon: { base: 'a' },
		createdAt: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}Z`,
		body: `${by}-${questionId}-${n}`,
		isMine: o.mine ?? false,
		isPrivate: o.priv ?? false
	} as unknown as ReadAnswer;
}

const people = (names: string[], me: string) =>
	names.map((nickname) => ({ nickname, isMe: nickname === me, icon: { base: 'a' } }) as unknown as SeasonParticipant);

describe('질문별 차례(#201)', () => {
	const all = [ans('하늘', 'q0'), ans('털실', 'q0', { mine: true }), ans('가람', 'q0'), ans('가람', 'q1'), ans('하늘', 'rq')];
	it('질문 안 내 답 → 가나다순, 공개 전 질문은 한 구역으로 이어진다', () => {
		const deck = questionDeck(all, Q, 'q0');
		expect(deck.map((a) => `${a.authorNickname}/${a.questionId}`)).toEqual(['털실/q0', '가람/q0', '하늘/q0', '가람/q1']);
	});
	it('공개일 질문은 따로 한 구역', () => {
		expect(questionDeck(all, Q, 'rq').map((a) => a.questionId)).toEqual(['rq']);
	});
	it('없는 질문은 빈 차례', () => {
		expect(questionDeck(all, Q, 'zz')).toEqual([]);
	});
});

describe('사람별 차례와 다음 사람(#201)', () => {
	const all = [ans('가람', 'q1'), ans('가람', 'q0'), ans('눈오리', 'rq'), ans('하늘', 'q0')];
	it('그 사람 답만 질문 순서로', () => {
		expect(personDeck(all, Q, '가람').map((a) => a.questionId)).toEqual(['q0', 'q1']);
	});
	it('공개일 질문 답은 질문 순서 맨 뒤에 온다', () => {
		const mixed = [ans('가람', 'rq'), ans('가람', 'q1'), ans('가람', 'q0')];
		expect(personDeck(mixed, Q, '가람').map((a) => a.questionId)).toEqual(['q0', 'q1', 'rq']);
	});
	it('다음 사람은 읽을 답이 있는 다음 사람, 마지막이면 null', () => {
		const p = people(['털실', '가람', '눈오리', '몽글', '하늘'], '털실');
		expect(nextPerson(p, all, '가람')).toBe('눈오리');
		expect(nextPerson(p, all, '눈오리')).toBe('하늘');
		expect(nextPerson(p, all, '하늘')).toBeNull();
		expect(nextPerson(p, all, '없는사람')).toBeNull();
	});
});

describe('한 통씩 넘겨 읽기 차례(#201, flows 6)', () => {
	const authors = ['털실', '가람', '눈오리', '하늘'];
	const arb = fc.array(
		fc.record({ by: fc.constantFrom(...authors), q: fc.constantFrom('q0', 'q1', 'rq'), priv: fc.boolean() }),
		{ minLength: 0, maxLength: 14 }
	);
	const make = (rows: { by: string; q: string; priv: boolean }[]) =>
		rows.map((r) => ans(r.by, r.q, { mine: r.by === '털실', priv: r.by === '털실' && r.priv }));

	it('나만 보는 내 답은 빼고 나머지가 한 번씩 나온다', () => {
		fc.assert(
			fc.property(arb, fc.integer({ min: 1, max: 2 ** 30 }), (rows, seed) => {
				const input = make(rows);
				let s = seed;
				const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
				const deck = mixedDeck(input, Q, rand);
				const want = input.filter((a) => !(a.isMine && a.isPrivate)).map((a) => a.id).sort();
				expect(deck.map((a) => a.id).sort()).toEqual(want);
			})
		);
	});
	it('나만 보는 답이 아닌 내 답이 있으면 첫 장은 내 답(질문 순서로 첫 답)', () => {
		const input = [ans('가람', 'q0'), ans('털실', 'q1', { mine: true }), ans('털실', 'q0', { mine: true }), ans('하늘', 'q0')];
		for (let i = 0; i < 20; i += 1) {
			const deck = mixedDeck(input, Q);
			expect(deck[0]?.isMine).toBe(true);
			expect(deck[0]?.questionId).toBe('q0');
		}
	});
	it('번갈아 늘어놓을 수 있으면 같은 사람이 연달아 나오지 않는다', () => {
		const input = [
			ans('털실', 'q0', { mine: true }),
			ans('털실', 'q1', { mine: true }),
			ans('가람', 'q0'),
			ans('가람', 'q1'),
			ans('눈오리', 'q0'),
			ans('하늘', 'q0'),
			ans('하늘', 'q1')
		];
		for (let i = 0; i < 200; i += 1) {
			const deck = mixedDeck(input, Q);
			for (let k = 1; k < deck.length; k += 1) expect(deck[k]?.authorNickname).not.toBe(deck[k - 1]?.authorNickname);
		}
	});
	it('홀수 개라 한 사람이 양 끝에 서야 하는 시즌에서도 같은 사람이 연달아 나오지 않는다', () => {
		const input = [
			ans('가람', 'q0'),
			ans('가람', 'q1'),
			ans('하늘', 'q0'),
			ans('눈오리', 'q0'),
			ans('눈오리', 'q1')
		];
		for (let i = 0; i < 500; i += 1) {
			const deck = mixedDeck(input, Q);
			for (let k = 1; k < deck.length; k += 1) expect(deck[k]?.authorNickname).not.toBe(deck[k - 1]?.authorNickname);
		}
		const odd = [ans('가람', 'q0'), ans('가람', 'q1'), ans('하늘', 'q0')];
		for (let i = 0; i < 200; i += 1) {
			expect(mixedDeck(odd, Q).map((a) => a.authorNickname)).toEqual(['가람', '하늘', '가람']);
		}
	});
	it('늘어놓을 수 없는 시즌에서도 모든 답이 나온다', () => {
		const input = [ans('가람', 'q0'), ans('가람', 'q1'), ans('가람', 'rq'), ans('하늘', 'q0')];
		expect(mixedDeck(input, Q)).toHaveLength(4);
	});
});
