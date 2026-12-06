// tokens.css와 design/current/a4-base.css의 같은 이름 변수 값이 같은지 본다(web-client-ui.md 1-1, web-client-rules.md 1-3).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeValue, readVars } from './css-vars';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const design = readVars(read('../../../design/current/a4-base.css'));
const web = readVars(read('../../src/lib/ui/tokens.css'));

// 시안 선택자 → 웹 선택자. 시안의 면 글자색 규칙은 웹에서 두 클래스가 된다.
const pairs: [string, string][] = [
	[':root', ':root'],
	['.theme-fir', '.theme-fir'],
	['.theme-night', '.theme-night'],
	['.phone', '.surface-theme'],
	['.paper', '.surface-paper']
];

describe('토큰 맞춤', () => {
	it.each(pairs)('시안 %s의 변수가 웹 %s에 같은 값으로 있다', (from, to) => {
		const src = design.get(from);
		const dst = web.get(to);
		expect(src, `시안에 ${from} 변수 블록이 없다`).toBeDefined();
		expect(dst, `웹에 ${to} 변수 블록이 없다`).toBeDefined();
		expect(Object.fromEntries(dst ?? [])).toEqual(Object.fromEntries(src ?? []));
	});

	it('웹 tokens.css에 시안에 없는 선택자가 없다', () => {
		expect([...web.keys()].sort()).toEqual(pairs.map(([, to]) => to).sort());
	});

	it('값 비교는 공백·대소문자 차이만 무시한다', () => {
		expect(normalizeValue('400 var(--a)/var(--b)  X')).toBe(normalizeValue('400 var(--a) / var(--b) X'));
		expect(normalizeValue('#FFFDF6')).toBe('#fffdf6');
		expect(normalizeValue('#FFFDF6')).not.toBe(normalizeValue('#FFFDF7'));
	});
});
