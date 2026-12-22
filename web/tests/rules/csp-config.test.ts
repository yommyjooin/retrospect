// 빌드 CSP의 API 출처는 VITE_API_BASE_URL에서 온다(#658). 값이 없거나 https가 아니면 실패한다.
import { describe, expect, it } from 'vitest';
import { BEACON_SRC } from '../../src/lib/platform/analytics.js';
import { apiOrigin, buildDirectives, CWA_SCRIPT, directives } from '../../csp.config.js';

describe('apiOrigin', () => {
	it('https 주소의 출처만 돌려준다', () => {
		expect(apiOrigin('https://api.example.test/v1/')).toBe('https://api.example.test');
	});
	it.each([undefined, '', 'http://localhost:8080', 'api.example.test'])('%s는 실패하고 변수 이름을 알린다', (v) => {
		expect(() => apiOrigin(v)).toThrow(/VITE_API_BASE_URL/);
	});
});

describe('buildDirectives', () => {
	it('connect-src는 self, API 출처, 방문 분석 보고 주소뿐이다(#671)', () => {
		expect(buildDirectives('https://api.example.test')['connect-src']).toEqual([
			'self',
			'https://api.example.test',
			'https://cloudflareinsights.com'
		]);
	});
	it('script-src 외부 출처는 비콘 파일 한 개이고 코드가 쓰는 주소와 같다(#671)', () => {
		expect(directives['script-src']).toEqual(['self', 'https://static.cloudflareinsights.com/beacon.min.js']);
		expect(CWA_SCRIPT).toBe(BEACON_SRC);
	});
	it('다른 지시어는 넓히지 않는다(#671)', () => {
		const d = buildDirectives('https://api.example.test');
		for (const k of ['default-src', 'img-src', 'font-src', 'form-action']) {
			expect(d[k]?.every((v) => !v.startsWith('https:'))).toBe(true);
		}
		expect(d['object-src']).toEqual(['none']);
		expect(d['base-uri']).toEqual(['none']);
	});
});
