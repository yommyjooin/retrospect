// 글꼴은 같은 출처에서만 받는다(web-client-ui.md 1-2 F1, D-6).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { titleFillCss } from '../../scripts/gen-title-fill.mjs';

const uiDir = new URL('../../src/lib/ui/', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, uiDir), 'utf8');

describe('글꼴', () => {
	it('fonts/title-fill.css가 생성 스크립트 결과와 같다', () => {
		expect(read('fonts/title-fill.css')).toBe(titleFillCss());
	});

	it('Title Fill에 굵기 서술자가 없다(400 자리에 800 모양)', () => {
		expect(read('fonts/title-fill.css')).not.toMatch(/font-weight/);
	});

	it('ui CSS가 외부 주소를 부르지 않는다', () => {
		const files = ['tokens.css', 'fonts.css', 'global.css', 'fonts/title-fill.css'];
		for (const f of files) {
			expect(read(f), f).not.toMatch(/(https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/i);
		}
	});

	it('Galmuri14 하위 집합과 라이선스가 static/fonts에 있다', () => {
		const dir = new URL('../../static/fonts/', import.meta.url);
		expect(existsSync(new URL('galmuri14-stamp.woff', dir))).toBe(true);
		expect(readdirSync(dir)).toContain('Galmuri-OFL.txt');
	});
});
