import { describe, expect, it } from 'vitest';
import { chosenDeadline, clampDeadlineToReveal, deadlineInRange, deadlineRequestValue, deadlineValueText } from './contribute-deadline';

const reveal = Date.parse('2026-12-25T19:00:00+09:00');
const now = Date.parse('2026-12-08T10:00:00+09:00');

describe('deadlineValueText', () => {
	it('공개 시각과 같으면 "공개될 때까지"', () => {
		expect(deadlineValueText(reveal, reveal, now)).toBe('공개될 때까지');
	});
	it('다르면 날짜 요일 · 시각까지, 서울 시각', () => {
		expect(deadlineValueText(Date.parse('2026-12-24T19:00:00+09:00'), reveal, now)).toBe('12월 24일 목요일 · 저녁 7시까지');
		expect(deadlineValueText(Date.parse('2026-12-24T19:28:00+09:00'), reveal, now)).toBe('12월 24일 목요일 · 저녁 7시 28분까지');
	});
});

describe('chosenDeadline', () => {
	it('공개 시각보다 이르면 정한 값, 같으면 정하지 않음', () => {
		expect(chosenDeadline(reveal - 1, reveal)).toBe(reveal - 1);
		expect(chosenDeadline(reveal, reveal)).toBeNull();
	});
});

describe('deadlineInRange', () => {
	it('지금보다 뒤, 공개 시각까지(같아도 됨)', () => {
		expect(deadlineInRange(now, now, reveal)).toBe(false);
		expect(deadlineInRange(now + 1, now, reveal)).toBe(true);
		expect(deadlineInRange(reveal, now, reveal)).toBe(true);
		expect(deadlineInRange(reveal + 60_000, now, reveal)).toBe(false);
		expect(deadlineInRange(NaN, now, reveal)).toBe(false);
	});
});

describe('clampDeadlineToReveal', () => {
	it('공개일을 정한 때보다 이르게 바꾸면 공개될 때까지로 돌아간다', () => {
		const chosen = Date.parse('2026-12-24T19:00:00+09:00');
		expect(clampDeadlineToReveal(chosen, reveal)).toBe(chosen);
		expect(clampDeadlineToReveal(chosen, chosen - 2 * 86_400_000)).toBeNull();
		expect(clampDeadlineToReveal(chosen, chosen)).toBeNull();
		expect(clampDeadlineToReveal(null, reveal)).toBeNull();
	});
});

describe('deadlineRequestValue', () => {
	it('정하지 않았거나 공개 시각과 같으면 null, 아니면 그 시각(UTC ISO)', () => {
		expect(deadlineRequestValue(null, reveal)).toBeNull();
		expect(deadlineRequestValue(reveal, reveal)).toBeNull();
		expect(deadlineRequestValue(Date.parse('2026-12-24T19:00:00+09:00'), reveal)).toBe('2026-12-24T10:00:00.000Z');
	});
});
