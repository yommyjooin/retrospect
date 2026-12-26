import { describe, expect, it } from 'vitest';
import {
	dayLabel,
	findAnswer,
	isLastVisible,
	mergeSeasons,
	patchAnswer,
	questionStateTag,
	removeAnswer,
	rowLabelsOf,
	rowsOf,
	seasonTag,
	showsPrivateTag,
	type DiaryAnswer,
	type DiarySeason
} from './model';
import { toDiarySeason } from './model';
import { messages } from './messages';

const ans = (id: string, isPrivate = false): DiaryAnswer => ({
	id,
	questionId: `q-${id}`,
	questionText: `질문 ${id}`,
	phase: 'before_reveal',
	body: `본문 ${id}`,
	createdAt: '2026-12-08T16:30:00Z',
	isPrivate,
	questionState: 'visible'
});
const season = (id: string, answers: DiaryAnswer[], o: Partial<DiarySeason> = {}): DiarySeason => ({
	id,
	title: `시즌 ${id}`,
	revealAt: '2026-12-25T10:00:00Z',
	revealed: false,
	isSolo: false,
	isDeleted: false,
	isClosed: false,
	isPast: false,
	inviteCode: 'ABCD-2345',
	answers,
	...o
});

describe('mergeSeasons', () => {
	it('keeps server order and skips ids already shown', () => {
		const a = season('a', [ans('1')]);
		const b = season('b', [ans('2')]);
		const c = season('c', [ans('3')]);
		expect(mergeSeasons([a, b], [b, c]).map((s) => s.id)).toEqual(['a', 'b', 'c']);
	});
	it('keeps the first copy when the same season comes again', () => {
		const first = season('a', [ans('1')]);
		const again = season('a', [ans('1'), ans('2')]);
		expect(mergeSeasons([first], [again])[0]).toBe(first);
	});
});

describe('rowsOf', () => {
	it('past_season_has_no_edit_row_and_shares_again_only_when_not_closed', () => {
		const past = season('a', [], { isPast: true });
		expect(rowsOf(past, ans('1'))).toEqual(['private', 'delete']);
		expect(rowsOf(past, ans('1', true))).toEqual(['leave_again', 'delete']);
		expect(rowsOf({ ...past, isClosed: true }, ans('1', true))).toEqual(['delete']);
		expect(rowLabelsOf(past).leave_again).toBe('함께한 사람에게도 보이기');
		expect(rowLabelsOf(season('a', []))).toEqual({});
	});
	it('follows the branch table', () => {
		expect(rowsOf(season('a', []), ans('1'))).toEqual(['edit', 'private', 'delete']);
		expect(rowsOf(season('a', []), ans('1', true))).toEqual(['edit', 'leave_again', 'delete']);
		expect(rowsOf(season('a', [], { isSolo: true }), ans('1', true))).toEqual(['edit', 'delete']);
		expect(rowsOf(season('a', [], { isDeleted: true }), ans('1'))).toEqual(['delete']);
		expect(rowsOf(season('a', [], { isDeleted: true, isSolo: true }), ans('1', true))).toEqual(['delete']);
	});
});

describe('rowsOf by question state and closed season (#360)', () => {
	const withState = (a: DiaryAnswer, questionState: DiaryAnswer['questionState']): DiaryAnswer => ({ ...a, questionState });
	it('archived question: no edit, no leave again', () => {
		expect(rowsOf(season('a', []), withState(ans('1'), 'archived'))).toEqual(['private', 'delete']);
		expect(rowsOf(season('a', []), withState(ans('1', true), 'archived'))).toEqual(['delete']);
	});
	it('deleted question: delete only', () => {
		expect(rowsOf(season('a', []), withState(ans('1'), 'deleted'))).toEqual(['delete']);
		expect(rowsOf(season('a', []), withState(ans('1', true), 'deleted'))).toEqual(['delete']);
	});
	it('closed season: no edit, no leave again (#426 Q-426a)', () => {
		const closed = season('a', [], { isClosed: true });
		expect(rowsOf(closed, ans('1'))).toEqual(['private', 'delete']);
		expect(rowsOf(closed, ans('1', true))).toEqual(['delete']);
		expect(rowsOf(closed, withState(ans('1', true), 'archived'))).toEqual(['delete']);
		expect(rowsOf(season('a', [], { isClosed: true, isSolo: true }), ans('1'))).toEqual(['delete']);
		expect(rowsOf(season('a', [], { isClosed: true, isSolo: true }), ans('1', true))).toEqual(['delete']);
		expect(rowsOf(season('a', [], { isClosed: true, isDeleted: true }), ans('1'))).toEqual(['delete']);
	});
});

describe('isLastVisible with question state (#360)', () => {
	const revealed = { revealed: true };
	it('does not count archived or deleted question answers as visible', () => {
		const a = ans('1');
		const archived = { ...ans('2'), questionState: 'archived' as const };
		const deleted = { ...ans('3'), questionState: 'deleted' as const };
		expect(isLastVisible(season('s', [a, archived, deleted], revealed), a)).toBe(true);
		expect(isLastVisible(season('s', [a, archived], revealed), archived)).toBe(false);
		expect(isLastVisible(season('s', [a, deleted], revealed), deleted)).toBe(false);
	});
	it('ignores is_closed', () => {
		const a = ans('1');
		expect(isLastVisible(season('s', [a], { ...revealed, isClosed: true }), a)).toBe(true);
	});
});

describe('seasonTag and questionStateTag (#360)', () => {
	it('shows only the deleted mark for a deleted and closed season (Q-322a)', () => {
		expect(seasonTag(season('s', [], { isClosed: true, isDeleted: true }))).toBe('deleted');
		expect(seasonTag(season('s', [], { isClosed: true }))).toBe('closed');
		expect(seasonTag(season('s', []))).toBeNull();
	});
	it('marks archived and deleted questions only', () => {
		expect(questionStateTag(ans('1'))).toBeNull();
		expect(questionStateTag({ ...ans('1'), questionState: 'archived' })).toBe(messages.archivedQuestion);
		expect(questionStateTag({ ...ans('1'), questionState: 'deleted' })).toBe(messages.deletedQuestion);
	});
});

describe('isLastVisible', () => {
	const open = { revealed: true };
	it('is true for the only visible answer after reveal', () => {
		const a = ans('1');
		expect(isLastVisible(season('s', [a, ans('2', true)], open), a)).toBe(true);
	});
	it('is false with two visible answers', () => {
		const a = ans('1');
		expect(isLastVisible(season('s', [a, ans('2')], open), a)).toBe(false);
	});
	it('is the same before reveal (P16)', () => {
		const a = ans('1');
		expect(isLastVisible(season('s', [a]), a)).toBe(true);
		expect(isLastVisible(season('s', [a, ans('2')]), a)).toBe(false);
	});
	it('is false in solo and deleted seasons, and for private answers', () => {
		const a = ans('1');
		expect(isLastVisible(season('s', [a], { ...open, isSolo: true }), a)).toBe(false);
		expect(isLastVisible(season('s', [a], { ...open, isDeleted: true }), a)).toBe(false);
		const p = ans('2', true);
		expect(isLastVisible(season('s', [p], open), p)).toBe(false);
	});
});

describe('showsPrivateTag', () => {
	it('hides the tag in solo seasons', () => {
		expect(showsPrivateTag(season('s', []), ans('1', true))).toBe(true);
		expect(showsPrivateTag(season('s', [], { isSolo: true }), ans('1', true))).toBe(false);
		expect(showsPrivateTag(season('s', []), ans('1'))).toBe(false);
	});
});

describe('list updates', () => {
	const list = [season('a', [ans('1'), ans('2')]), season('b', [ans('3')])];
	it('patchAnswer changes only that answer', () => {
		const next = patchAnswer(list, '2', { body: '새 글', isPrivate: true });
		expect(findAnswer(next, '2')?.answer).toMatchObject({ body: '새 글', isPrivate: true, createdAt: '2026-12-08T16:30:00Z' });
		expect(findAnswer(next, '1')?.answer.body).toBe('본문 1');
	});
	it('removeAnswer drops the bundle with its last answer', () => {
		expect(removeAnswer(list, '1').map((s) => s.answers.length)).toEqual([1, 1]);
		expect(removeAnswer(list, '3').map((s) => s.id)).toEqual(['a']);
	});
});

describe('dayLabel', () => {
	const now = new Date('2026-12-11T01:00:00Z');
	it('uses Seoul time and drops the year in the current year', () => {
		expect(dayLabel('2026-12-08T16:30:00Z', now)).toBe('12월 9일');
	});
	it('adds the year for another year', () => {
		expect(dayLabel('2025-11-20T03:00:00Z', now)).toBe('2025년 11월 20일');
	});
});

describe('toDiarySeason invite_code (#544)', () => {
	const wire = (invite_code: string | null) => ({
		id: 's',
		title: '시즌',
		reveal_at: '2026-12-25T10:00:00Z',
		revealed: false,
		stage: 'before_reveal' as const,
		is_solo: false,
		is_deleted: invite_code === null,
		is_closed: false,
		invite_code,
		answers: []
	});
	it('keeps the code as given and null for a deleted season', () => {
		expect(toDiarySeason(wire('ABCD-2345')).inviteCode).toBe('ABCD-2345');
		expect(toDiarySeason(wire(null)).inviteCode).toBeNull();
	});
});
