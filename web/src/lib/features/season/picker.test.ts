import { describe, expect, it } from 'vitest';
import { addDays, addMonths, clampDate, monthWeeks, moveFocus, timeSlots, weekday } from './picker';
import { seoulInstant } from './when';

describe('컴퓨터 달력 계산(#461)', () => {
	it('날짜와 달 셈', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addMonths('2026-12-25', 1)).toBe('2027-01-25');
		expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
		expect(weekday('2026-12-25')).toBe(5);
	});
	it('한 달은 일요일 시작 주 목록이고 다른 달은 빈 칸', () => {
		const weeks = monthWeeks(2026, 12);
		expect(weeks).toHaveLength(5);
		expect(weeks[0]?.slice(0, 3)).toEqual([null, null, { ymd: '2026-12-01', day: 1 }]);
		expect(weeks.flat().filter(Boolean)).toHaveLength(31);
	});
	it('키보드 이동은 범위 안으로 당긴다', () => {
		expect(moveFocus('2026-12-25', 'ArrowDown', '2026-12-08', '2027-12-08')).toBe('2027-01-01');
		expect(moveFocus('2026-12-11', 'ArrowUp', '2026-12-08', '2027-12-08')).toBe('2026-12-08');
		expect(moveFocus('2026-12-25', 'PageUp', '2026-12-08', '2027-12-08')).toBe('2026-12-08');
		expect(moveFocus('2026-12-25', 'Home', '2026-12-08', '2027-12-08')).toBe('2026-12-20');
		expect(moveFocus('2026-12-25', 'End', '2026-12-08', '2027-12-08')).toBe('2026-12-26');
		expect(moveFocus('2026-12-25', 'a', '2026-12-08', '2027-12-08')).toBeNull();
		expect(clampDate('2030-01-01', '2026-12-08', '2027-12-08')).toBe('2027-12-08');
	});
	it('시각 목록은 48줄, 격자에 없는 값은 순서 자리에 한 줄 더', () => {
		const on = seoulInstant('2026-12-25', '19:00');
		expect(timeSlots(on, '2026-12-25')).toHaveLength(48);
		const off = seoulInstant('2026-12-25', '19:15');
		const slots = timeSlots(off, '2026-12-25');
		expect(slots).toHaveLength(49);
		expect(slots.map((s) => s.time).slice(38, 41)).toEqual(['19:00', '19:15', '19:30']);
		expect(slots[39]?.at).toBe(off);
	});
});
