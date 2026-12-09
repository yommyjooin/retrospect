import { describe, expect, it } from 'vitest';
import { nextPick, showsNewAnswerSparkle, sparklesMe, type AnswerOutcome } from './sparkle';

describe('내 사람 반짝(3-3·4-2·4-7, 4-6B·4-4 없음)', () => {
	const cases: [AnswerOutcome, boolean][] = [
		['leave', true],
		['edit', true],
		['leave_again', true],
		['save_private', false],
		['make_private', false]
	];
	it.each(cases)('%s → %s', (outcome, want) => {
		expect(sparklesMe(outcome)).toBe(want);
	});
});

describe('새 답 반짝임(flows 2 사람 표)', () => {
	it('로그인한 사람 × 새 답 있음만 반짝인다', () => {
		expect(showsNewAnswerSparkle({ loggedIn: true, hasNewAnswers: true })).toBe(true);
		expect(showsNewAnswerSparkle({ loggedIn: true, hasNewAnswers: false })).toBe(false);
		expect(showsNewAnswerSparkle({ loggedIn: false, hasNewAnswers: true })).toBe(false);
		expect(showsNewAnswerSparkle({ loggedIn: false, hasNewAnswers: false })).toBe(false);
	});
});

describe('사람 말풍선 열고 닫기(1-3B)', () => {
	it('같은 사람을 다시 누르면 닫힌다', () => {
		expect(nextPick(3, 3)).toBeNull();
	});
	it('다른 사람이나 닫힌 뒤 누르면 그 사람이 열린다', () => {
		expect(nextPick(3, 4)).toBe(4);
		expect(nextPick(null, 4)).toBe(4);
	});
});
