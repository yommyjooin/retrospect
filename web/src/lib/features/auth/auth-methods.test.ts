import { describe, expect, it } from 'vitest';
import { parseAuthMethods } from './auth-methods.svelte';

describe('parseAuthMethods (web-client-auth.md 2-7 4)', () => {
	it('accepts two booleans and ignores extra keys', () => {
		expect(parseAuthMethods({ phone: false, kakao: true, extra: 1 })).toEqual({ phone: false, kakao: true });
	});
	it.each([
		['missing key', { phone: true }],
		['string values', { phone: 'false', kakao: 'false' }],
		['empty strings', { phone: '', kakao: '' }],
		['numbers', { phone: 0, kakao: 0 }],
		['nulls', { phone: null, kakao: null }],
		['null body', null],
		['array body', [false, false]],
		['undefined body', undefined]
	])('rejects %s', (_name, body) => {
		expect(parseAuthMethods(body)).toBeNull();
	});
});
