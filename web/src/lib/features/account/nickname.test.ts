// formatWhen: 잠김 한 줄의 {때}(flows 12, PM 12-12). 기기 시간대 기준이라 같은 시간대의 지역 값으로 만든다.
import { describe, expect, it } from 'vitest';
import { formatWhen } from './nickname';

const at = (h: number, min = 0, s = 0, ms = 0, month = 0, day = 9) =>
	new Date(2027, month, day, h, min, s, ms).toISOString();

describe('formatWhen', () => {
	it('keeps an exact hour', () => {
		expect(formatWhen(at(16))).toBe('1월 9일 오후 4시');
	});

	it('rounds minutes up to the next hour', () => {
		expect(formatWhen(at(15, 20))).toBe('1월 9일 오후 4시');
		expect(formatWhen(at(16, 1))).toBe('1월 9일 오후 5시');
	});

	it('rounds even one second or one millisecond past the hour up', () => {
		expect(formatWhen(at(16, 0, 1))).toBe('1월 9일 오후 5시');
		expect(formatWhen(at(16, 0, 0, 1))).toBe('1월 9일 오후 5시');
	});

	it('writes midnight as 오전 12시 and noon as 오후 12시', () => {
		expect(formatWhen(at(0))).toBe('1월 9일 오전 12시');
		expect(formatWhen(at(12))).toBe('1월 9일 오후 12시');
	});

	it('rolls over the day and the month when rounding up', () => {
		expect(formatWhen(at(23, 30))).toBe('1월 10일 오전 12시');
		expect(formatWhen(at(23, 30, 0, 0, 0, 31))).toBe('2월 1일 오전 12시');
	});

	it('never shows the year', () => {
		expect(formatWhen(at(9))).not.toMatch(/2027/);
	});
});
