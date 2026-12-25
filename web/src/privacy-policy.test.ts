// 처리방침 원본을 화면용 HTML로 바꾸는 도구(web/privacy-policy.config.js). 원본 문장은 여기에 적지 않는다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POLICY_PATH, inline, renderPolicy } from '../privacy-policy.config.js';

const md = (body: string) => `> 읽는 법\n\n# 이름\n\n시행일: 2026년 1월 2일\n\n${body}\n\n<!-- 본문 끝 -->\n\n## 확인 필요\n\n- 대표용\n`;

describe('renderPolicy', () => {
	it('cuts_at_the_end_mark_and_takes_the_date_line', () => {
		const out = renderPolicy(md('## 1. 목적\n\n글'));
		expect(out.title).toBe('이름');
		expect(out.effectiveDate).toBe('2026년 1월 2일');
		expect(out.html).toBe('<h2>1. 목적</h2><p>글</p>');
		expect(out.html).not.toContain('대표용');
	});

	it('nests_lists_and_closes_them_in_order', () => {
		const out = renderPolicy(md('- 하나\n  - 둘\n  - 셋\n- 넷\n\n문단'));
		expect(out.html).toBe('<ul><li>하나<ul><li>둘</li><li>셋</li></ul></li><li>넷</li></ul><p>문단</p>');
	});

	it('draws_a_table_and_keeps_escaped_pipes_in_a_cell', () => {
		const out = renderPolicy(md('| 가 | 나 |\n|---|---|\n| a\\|b | **c** |'));
		expect(out.html).toContain('<th>가</th><th>나</th>');
		expect(out.html).toContain('<td>a|b</td><td><strong>c</strong></td>');
	});

	it('escapes_html_and_opens_only_http_links_in_a_new_tab', () => {
		expect(inline('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
		expect(inline('[a](https://x.test)')).toBe('<a href="https://x.test" target="_blank" rel="noopener">a</a>');
		expect(() => inline('[a](javascript:x)')).toThrow(/링크 주소/);
		expect(inline('문의 a.b@c.test')).toBe('문의 <a href="mailto:a.b@c.test">a.b@c.test</a>');
		expect(inline('`**x**`')).toBe('<code>**x**</code>');
	});

	it('names_each_table_box_after_the_heading_above_it_and_makes_it_reachable', () => {
		const t = '| 가 | 나 | 다 | 라 |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |';
		const out = renderPolicy(md(`## 첫째\n\n${t}\n\n**아래**\n\n${t}`));
		expect(out.html).toContain('role="region" aria-label="첫째"');
		expect(out.html).toContain('aria-label="첫째, 아래"');
		expect(out.html.match(/tabindex="0"/g)).toHaveLength(2);
		expect(out.html).toContain('<table class="wide">');
		expect(renderPolicy(md('## 둘\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |')).html).toContain('<table>');
	});

	it.each([
		['1) 번호'],
		['+ 더하기'],
		['##### 다섯'],
		['*기울임*'],
		['_기울임_'],
		['~~지움~~'],
		['[a][1]'],
		['[a](/privacy)'],
		['[a](#x)'],
		['![그림](https://x.test/a.png)'],
		['- 하나\n\t- 탭'],
		['- 하나\n   - 세 칸'],
		['문단 `닫지 않은']
	])('stops_on_%j', (body) => {
		expect(() => renderPolicy(md(body))).toThrow(/처리방침 원본 \d+줄/);
	});

	it('stops_on_a_shape_it_does_not_read', () => {
		expect(() => renderPolicy(md('> 인용'))).toThrow(/읽지 않는 모양/);
		expect(() => renderPolicy('# 이름\n\n글')).toThrow(/본문 끝/);
	});

	it('reads_the_real_source', () => {
		const out = renderPolicy(readFileSync(POLICY_PATH, 'utf8'));
		expect(out.html).toContain('<h2>');
		expect(out.html).not.toContain('확인 필요 (대표용');
	});
});
