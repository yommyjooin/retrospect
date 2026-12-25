import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardLabel, chipText, sortByNearest, sortPast, type SeasonCard } from './list';

const card = (title: string, revealAt: string, extra: Partial<SeasonCard> = {}): SeasonCard => ({
	code: 'AAAA-AAAA',
	title,
	revealAt,
	revealed: false,
	past: false,
	owner: false,
	closed: false,
	...extra
});

describe('season tab list', () => {
	// 칩 날짜는 기기 지금의 서울 해가 기준이다(0-16). 해가 바뀌어도 기대가 흔들리지 않게 시계를 고정한다
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-16T03:00:00Z'));
	});
	afterEach(() => vi.useRealTimers());

	it('chip_is_the_korean_date_or_revealed', () => {
		expect(chipText(card('a', '2026-12-24T15:00:00Z'))).toBe('12월 25일 공개 예정');
		expect(chipText(card('a', '2026-12-24T15:00:00Z', { revealed: true }))).toBe('공개 완료');
	});

	it('label_adds_owner_chip_only_for_owner', () => {
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z'))).toBe('겨울, 12월 25일 공개 예정');
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { owner: true }))).toBe('겨울, 12월 25일 공개 예정, 내가 만듦');
	});

	it('label_puts_closed_before_the_owner_chip', () => {
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { closed: true }))).toBe('겨울, 12월 25일 공개 예정, 답 받기 멈춤');
		expect(cardLabel(card('겨울', '2026-12-24T15:00:00Z', { closed: true, owner: true }))).toBe(
			'겨울, 12월 25일 공개 예정, 답 받기 멈춤, 내가 만듦'
		);
	});

	it('past_card_chip_is_the_date_with_gongae_and_has_no_closed_mark', () => {
		const past = card('겨울', '2026-12-24T15:00:00Z', { past: true, revealed: true, closed: true, owner: true });
		expect(chipText(past)).toBe('12월 25일 공개');
		expect(cardLabel(past)).toBe('겨울, 12월 25일 공개, 내가 만듦');
	});

	it('past_sorts_later_reveal_first_and_keeps_received_order_on_ties', () => {
		const a = card('a', '2026-12-01T00:00:00Z');
		const b = card('b', '2026-12-20T00:00:00Z');
		const c = card('c', '2026-12-01T00:00:00Z');
		expect(sortPast([a, b, c]).map((x) => x.title)).toEqual(['b', 'a', 'c']);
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
