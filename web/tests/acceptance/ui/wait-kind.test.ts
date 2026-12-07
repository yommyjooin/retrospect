// 429 Retry-After로 기다림 종류 고르기(web-client-ui.md 3-3, flow-01-entry.md "429를 화면에 나누는 규칙",
// web-client-rules.md 1-4 "429 고르기": 경계값 60/61, 3600/3601, 헤더 없음).
import { describe, expect, it } from 'vitest';
import { waitKind } from '#lib/features/auth/wait.js';

const SEND = ['POST /auth/otp/request', 'POST /me/delete/otp'] as const;
const CONFIRM = ['POST /auth/otp/verify', 'POST /me/delete'] as const;

describe.each(SEND.map((e) => [e.replace(/\W+/g, '_'), e] as const))('waitKind %s', (_id, endpoint) => {
	it.each([
		['one_second', 1, 'short'],
		['sixty', 60, 'short'],
		['sixty_one', 61, 'hour'],
		['thirty_six_hundred', 3600, 'hour'],
		['thirty_six_hundred_one', 3601, 'day'],
		['one_day', 86_400, 'day']
	] as const)('%s', (_n, sec, want) => {
		expect(waitKind(endpoint, sec)).toBe(want);
	});

	it('missing header falls back to short', () => {
		expect(waitKind(endpoint, null)).toBe('short');
	});

	it('non-number header falls back to short', () => {
		expect(waitKind(endpoint, Number.NaN)).toBe('short');
	});
});

describe.each(CONFIRM.map((e) => [e.replace(/\W+/g, '_'), e] as const))('waitKind %s', (_id, endpoint) => {
	it.each([
		['one', 1],
		['sixty', 60],
		['sixty_one', 61],
		['hour', 3600],
		['day', 86_400]
	] as const)('any value is locked (%s)', (_n, sec) => {
		expect(waitKind(endpoint, sec)).toBe('locked');
	});

	it('missing header is still locked', () => {
		expect(waitKind(endpoint, null)).toBe('locked');
	});
});
