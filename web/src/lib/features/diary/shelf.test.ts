import { describe, expect, it } from 'vitest';
import { groupShelf, isOpen, seoulYear, shelves } from './shelf';
import type { DiarySeason } from './model';

const season = (id: string, revealAt: string, extra: Partial<DiarySeason> = {}): DiarySeason => ({
	id,
	title: id,
	revealAt,
	revealed: false,
	isSolo: false,
	isDeleted: false,
	isClosed: false,
	isPast: false,
	inviteCode: 'ABCD-2345',
	answers: [],
	...extra
});

describe('seoulYear', () => {
	it('counts the year in Seoul, not UTC', () => {
		// 서울 2026-01-01 00:30 = UTC 2025-12-31 15:30
		expect(seoulYear('2026-01-01T00:30:00+09:00')).toBe(2026);
		expect(seoulYear('2025-12-31T23:30:00+09:00')).toBe(2025);
	});
});

describe('groupShelf', () => {
	const list = [
		season('a', '2026-12-25T19:00:00+09:00'),
		season('b', '2026-03-01T19:00:00+09:00'),
		season('c', '2025-12-25T19:00:00+09:00'),
		season('d', '2024-07-01T19:00:00+09:00'),
		season('x', '2026-05-01T19:00:00+09:00', { isDeleted: true })
	];

	it('groups by year in server order and puts deleted seasons in one last group', () => {
		const g = groupShelf(list);
		expect(g.map((x) => x.key)).toEqual(['y2026', 'y2025', 'y2024', 'deleted']);
		expect(g[0]?.seasons.map((s) => s.id)).toEqual(['a', 'b']);
		expect(g[3]?.seasons.map((s) => s.id)).toEqual(['x']);
	});

	it('opens only the two most recent years first and folds the rest and the deleted head', () => {
		const g = groupShelf(list);
		expect(g.map((_, i) => isOpen(g, i, {}))).toEqual([true, true, false, false]);
	});

	it('lets a toggled head override the first rule', () => {
		const g = groupShelf(list);
		expect(isOpen(g, 2, { y2024: true })).toBe(true);
		expect(isOpen(g, 0, { y2026: false })).toBe(false);
	});

	it('has no groups for no seasons and no deleted group without deleted seasons', () => {
		expect(groupShelf([])).toEqual([]);
		expect(groupShelf([season('a', '2026-12-25T19:00:00+09:00')]).map((x) => x.key)).toEqual(['y2026']);
	});
});

describe('shelves', () => {
	it('puts two per shelf', () => {
		expect(shelves([1, 2, 3, 4, 5])).toEqual([[1, 2], [3, 4], [5]]);
	});
});
