import { describe, expect, it } from 'vitest';
import { dayLabel } from './day';

describe('dayLabel (0-16)', () => {
	const now = '2026-12-16T03:00:00Z';
	it('drops the year in the same Seoul year', () => {
		expect(dayLabel('2026-12-22T10:00:00+09:00', now)).toBe('12월 22일');
	});
	it('adds the year for past and future years', () => {
		expect(dayLabel('2025-12-24T10:00:00+09:00', now)).toBe('2025년 12월 24일');
		expect(dayLabel('2027-01-05T19:00:00+09:00', now)).toBe('2027년 1월 5일');
	});
	it('adds only the weekday on top of the same label', () => {
		expect(dayLabel('2026-12-25T19:00:00+09:00', now, { weekday: true })).toBe('12월 25일 금요일');
		expect(dayLabel('2027-01-01T19:00:00+09:00', now, { weekday: true })).toBe('2027년 1월 1일 금요일');
	});
	it('uses the Seoul date at the new year boundary', () => {
		expect(dayLabel('2025-12-31T15:00:00Z', now)).toBe('1월 1일');
		expect(dayLabel('2025-12-31T14:59:59Z', now)).toBe('2025년 12월 31일');
	});
	it('takes the reference year from the Seoul year of now', () => {
		expect(dayLabel('2026-12-02T01:00:00Z', '2026-12-31T15:30:00Z')).toBe('2026년 12월 2일');
		expect(dayLabel('2026-12-02T01:00:00Z', '2026-12-31T14:30:00Z')).toBe('12월 2일');
	});
});
