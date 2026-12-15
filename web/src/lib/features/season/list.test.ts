import { describe, expect, it } from 'vitest';
import { cardLabel, chipText, sortByNearest, type SeasonCard } from './list';

const card = (title: string, revealAt: string, extra: Partial<SeasonCard> = {}): SeasonCard => ({
	code: 'AAAA-AAAA',
	title,
	revealAt,
	revealed: false,
	owner: false,
	closed: false,
	...extra
});

describe('season tab list', () => {
	it('chip_is_the_korean_date_or_revealed', () => {
		expect(chipText(card('a', '2026-12-24T15:00:00Z'))).toBe('12월 25일 공개 예정');
		expect(chipText(card('a', '2026-12-24T15:00:00Z', { revealed: true }))).toBe('공개 완료');
	});

	it('label_adds_owner_chip_only_for_owner', () => {
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z'))).toBe('겨울, 12월 25일 공개 예정');
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { owner: true }))).toBe('겨울, 12월 25일 공개 예정, 내가 만듦');
	});

	it('label_puts_closed_before_the_owner_chip', () => {
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { closed: true }))).toBe('겨울, 12월 25일 공개 예정, 닫힘');
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { closed: true, owner: true }))).toBe(
			'겨울, 12월 25일 공개 예정, 닫힘, 내가 만듦'
		);
	});

	it('sorts_by_distance_to_now_and_keeps_received_order_on_ties', () => {
		const now = Date.parse('2026-12-11T00:00:00Z');
		const far = card('far', '2027-01-30T00:00:00Z');
		const nearA = card('nearA', '2026-12-12T00:00:00Z');
		const nearB = card('nearB', '2026-12-12T00:00:00Z');
		const before = card('before', '2026-12-10T12:00:00Z');
		expect(sortByNearest([far, nearA, nearB, before], now).map((c) => c.title)).toEqual(['before', 'nearA', 'nearB', 'far']);
	});

	it('sorts_by_absolute_distance_so_a_nearer_future_beats_an_older_revealed_season', () => {
		const now = Date.parse('2026-12-11T00:00:00Z');
		const revealedLongAgo = card('old', '2026-12-01T00:00:00Z', { revealed: true });
		const soon = card('soon', '2026-12-13T00:00:00Z');
		const later = card('later', '2026-12-30T00:00:00Z');
		expect(sortByNearest([revealedLongAgo, later, soon], now).map((c) => c.title)).toEqual(['soon', 'old', 'later']);
	});
});
