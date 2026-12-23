import { describe, expect, it } from 'vitest';
import { faceStack } from './face-stack';
import type { ReadAnswer } from './read';

const ans = (by: string, mine = false): ReadAnswer =>
	({
		kind: mine ? 'mine' : 'open',
		id: `${by}-${Math.random()}`,
		questionId: 'q',
		authorNickname: by,
		authorIcon: { base: by },
		createdAt: '2026-12-01T00:00:00Z',
		body: '글',
		isMine: mine,
		isPrivate: false
	}) as unknown as ReadAnswer;

const people = (n: number, mine = false) => [
	...(mine ? [ans('나', true)] : []),
	...Array.from({ length: n - (mine ? 1 : 0) }, (_, i) => ans(`남${i}`))
];

describe('faceStack', () => {
	it('답이 없으면 묶음이 없다', () => expect(faceStack([])).toBeNull());
	it('6명 이하는 모두 보이고 +n이 없다', () => {
		const s = faceStack(people(6));
		expect(s?.faces).toHaveLength(6);
		expect(s?.more).toBe(0);
	});
	it('7명이면 5명과 +2', () => {
		const s = faceStack(people(7));
		expect(s?.faces).toHaveLength(5);
		expect(s?.more).toBe(2);
	});
	it('내 얼굴이 맨 앞이고 한 사람은 한 번 센다', () => {
		const list = [...people(12, true), ans('남0')];
		const s = faceStack(list);
		expect(s?.faces[0]?.mine).toBe(true);
		expect(s?.more).toBe(7);
	});
});
