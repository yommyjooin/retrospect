// 기다림 길이 말(12-06 8차·9차, 시안 waitLen)
import { describe, expect, it } from 'vitest';
import { waitLength } from './wait';

describe('waitLength', () => {
	it.each([
		[61, '5분쯤'],
		[300, '5분쯤'],
		[301, '10분쯤'],
		[3299, '55분쯤'],
		[3301, '1시간쯤'],
		[3600, '1시간쯤'],
		[3601, '2시간쯤'],
		[7201, '3시간쯤'],
		[90000, '24시간쯤']
	])('request_%i_seconds_is_%s', (sec, said) => {
		expect(waitLength(sec, false)).toBe(said);
	});

	it.each([
		[30, '5분쯤'],
		[700, '15분쯤'],
		[3600, '1시간쯤'],
		[7200, '1시간쯤']
	])('lock_%i_seconds_is_%s', (sec, said) => {
		expect(waitLength(sec, true)).toBe(said);
	});
});
