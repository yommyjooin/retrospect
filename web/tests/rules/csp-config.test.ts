// 빌드 CSP의 API 출처는 VITE_API_BASE_URL에서 온다(#658). 값이 없거나 https가 아니면 실패한다.
import { describe, expect, it } from 'vitest';
import { apiOrigin, buildDirectives } from '../../csp.config.js';

describe('apiOrigin', () => {
	it('https 주소의 출처만 돌려준다', () => {
		expect(apiOrigin('https://api.example.test/v1/')).toBe('https://api.example.test');
	});
	it.each([undefined, '', 'http://localhost:8080', 'api.example.test'])('%s는 실패하고 변수 이름을 알린다', (v) => {
		expect(() => apiOrigin(v)).toThrow(/VITE_API_BASE_URL/);
	});
});

describe('buildDirectives', () => {
	it('connect-src는 self와 API 출처뿐이다', () => {
		expect(buildDirectives('https://api.example.test')['connect-src']).toEqual(['self', 'https://api.example.test']);
	});
});
