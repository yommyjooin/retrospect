// date-label.ts(0-16 날짜 규칙의 기대값 계산기)가 명세 표대로 계산하는지 본다. 이 검사가 틀리면 e2e 기대도 틀린다.
// 브라우저 없이 Vitest(Node)에서 돈다. 성질은 fast-check로 본다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { dayLabel, hasDayLabel, seoulDate } from './date-label';

const instant = fc.integer({ min: Date.parse('2020-01-01T00:00:00Z'), max: Date.parse('2030-12-31T00:00:00Z') });

describe('0-16 examples from the spec table', () => {
	it('same_seoul_year_has_no_year', () => {
		expect(dayLabel('2026-12-22T10:00:00+09:00', '2026-12-26T12:00:00+09:00')).toBe('12월 22일');
	});
	it('another_year_has_the_year_before_and_after', () => {
		expect(dayLabel('2025-12-24T10:00:00+09:00', '2026-12-26T12:00:00+09:00')).toBe('2025년 12월 24일');
		expect(dayLabel('2027-01-05T19:00:00+09:00', '2026-12-16T12:00:00+09:00')).toBe('2027년 1월 5일');
	});
	it('weekday_is_added_to_the_same_rule', () => {
		expect(dayLabel('2026-12-25T19:00:00+09:00', '2026-12-08T10:00:00+09:00', { weekday: true })).toBe(
			'12월 25일 금요일'
		);
		expect(dayLabel('2027-01-01T19:00:00+09:00', '2026-12-08T10:00:00+09:00', { weekday: true })).toBe(
			'2027년 1월 1일 금요일'
		);
	});
	it('seoul_midnight_on_new_year_is_the_new_year_even_though_utc_is_still_december', () => {
		// 2025-12-31T15:00Z = 서울 2026-01-01 00:00
		expect(dayLabel('2025-12-31T15:00:00Z', '2026-12-26T12:00:00+09:00')).toBe('1월 1일');
		expect(dayLabel('2025-12-31T14:59:59Z', '2026-12-26T12:00:00+09:00')).toBe('2025년 12월 31일');
	});
	it('the_reference_year_is_the_seoul_year_of_the_device_clock', () => {
		// 기기 2026-12-31T15:30Z = 서울 2027-01-01 00:30: 2026년 답에 연도가 붙는다
		expect(dayLabel('2026-12-02T01:00:00Z', '2026-12-31T15:30:00Z')).toBe('2026년 12월 2일');
		expect(dayLabel('2026-12-02T01:00:00Z', '2026-12-31T14:30:00Z')).toBe('12월 2일');
	});
});

describe('0-16 properties', () => {
	it('a_label_has_a_year_exactly_when_the_seoul_years_differ', () => {
		fc.assert(
			fc.property(instant, instant, (t, now) => {
				const label = dayLabel(t, now);
				const differ = seoulDate(t).year !== seoulDate(now).year;
				expect(label.includes('년')).toBe(differ);
				if (differ) expect(label.startsWith(`${seoulDate(t).year}년 `)).toBe(true);
			})
		);
	});

	it('the_weekday_label_is_the_plain_label_plus_a_weekday', () => {
		fc.assert(
			fc.property(instant, instant, (t, now) => {
				const plain = dayLabel(t, now);
				const withDay = dayLabel(t, now, { weekday: true });
				expect(withDay).toMatch(new RegExp(`^${plain} [일월화수목금토]요일$`));
			})
		);
	});

	it('seoul_date_is_nine_hours_ahead_of_utc', () => {
		fc.assert(
			fc.property(instant, (t) => {
				const s = seoulDate(t);
				const u = new Date(t + 9 * 3_600_000);
				expect([s.year, s.month, s.day]).toEqual([u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate()]);
			})
		);
	});

	it('has_day_label_finds_a_label_and_rejects_the_other_shape', () => {
		fc.assert(
			fc.property(instant, instant, (t, now) => {
				const label = dayLabel(t, now);
				expect(hasDayLabel(`하늘 ${label} 넘겨 읽기`, label)).toBe(true);
				if (!label.includes('년')) {
					expect(hasDayLabel(`하늘 2019년 ${label}`, label)).toBe(false);
				}
			})
		);
	});

	it('has_day_label_does_not_match_inside_longer_numbers', () => {
		expect(hasDayLabel('11월 1일', '1월 1일')).toBe(false);
		expect(hasDayLabel('1월 10일', '1월 1일')).toBe(false);
		expect(hasDayLabel('2026년 1월 1일', '1월 1일')).toBe(false);
		expect(hasDayLabel('2026년 1월 1일', '2026년 1월 1일')).toBe(true);
		expect(hasDayLabel('12월  25일\n금요일', '12월 25일 금요일')).toBe(true);
	});
});
