// 처리방침 화면은 새 경로 하나를 더하고 CSP를 넓히지 않는다(#120). 명세: docs/design/flows/privacy-120.md "처리방침 화면", "구현 때 같이 바꿀 것"
// 서버 WEB_ROUTES와 web/src/routes가 같은지는 server/tests/unit/test_client_reports_internals.py의
// test_web_routes_match_the_sveltekit_routes_folder가 본다. 경로 목록 전체는 ../flow-01c/routes.test.ts가 본다.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDirectives, headerOnly } from '../../../csp.config.js';
import { parsePolicy } from './helpers';

const ROUTES = join(import.meta.dirname, '..', '..', '..', 'src', 'routes');

describe('privacy route', () => {
	it('privacy_is_its_own_route_and_not_under_more', () => {
		expect(existsSync(join(ROUTES, 'more', 'privacy'))).toBe(false);
		expect(existsSync(join(ROUTES, 'privacy', '+page.svelte'))).toBe(true);
	});
});

describe('content security policy', () => {
	it('the_policy_page_widens_no_directive', () => {
		expect({ ...buildDirectives('https://api.example.test'), ...headerOnly }).toEqual({
			'default-src': ['self'],
			'script-src': ['self', 'https://static.cloudflareinsights.com/beacon.min.js'],
			'style-src': ['self', 'unsafe-inline'],
			'img-src': ['self', 'data:', 'blob:'],
			'font-src': ['self'],
			'connect-src': ['self', 'https://api.example.test', 'https://cloudflareinsights.com'],
			'object-src': ['none'],
			'base-uri': ['none'],
			'form-action': ['self'],
			'frame-ancestors': ['none']
		});
	});
});

describe('reading the source document', () => {
	it('reads_only_the_body_and_drops_marks_and_the_date_line', () => {
		const md = [
			'> 읽는 법',
			'# 이름',
			'시행일: 2026년 1월 2일',
			'---',
			'## 1. 목적〔1〕',
			'글 **굵게** [이름](https://a.test)〔2〕〔3〕',
			'- 하나',
			'  - 둘',
			'| 가 | 나 |',
			'|---|---|',
			'| 다〔4〕 | 라 |',
			'<!-- 본문 끝 -->',
			'## 확인 필요',
			'- 셋'
		].join('\n');
		expect(parsePolicy(md)).toEqual({
			headings: [{ level: 2, text: '1. 목적' }],
			listItems: ['하나', '둘'],
			paragraphs: ['글 굵게 이름'],
			tables: [
				[
					['가', '나'],
					['다', '라']
				]
			]
		});
	});
});
