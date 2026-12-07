// 글자 13px 미만 없음(web-client-rules.md 1-3)의 정적 검사. 화면 검사는 tests/e2e/principles.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = new URL('../../src', import.meta.url).pathname;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) return files(p);
		return /\.(css|svelte)$/.test(name) ? [p] : [];
	});
}

describe('글자 크기', () => {
	it('src의 CSS·Svelte에 13px보다 작은 font-size·--fs-* 값이 없다', () => {
		const bad: string[] = [];
		for (const f of files(src)) {
			const css = readFileSync(f, 'utf8');
			for (const m of css.matchAll(/(font-size|--fs-[\w-]+)\s*:\s*([\d.]+)(px|rem|em)/g)) {
				const n = Number(m[2]);
				const px = m[3] === 'px' ? n : n * 16;
				if (px < 13) bad.push(`${f.slice(src.length)}: ${m[0]}`);
			}
		}
		expect(bad).toEqual([]);
	});
});
