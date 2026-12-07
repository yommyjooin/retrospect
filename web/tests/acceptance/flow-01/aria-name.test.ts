// accessibleName(helpers.ts)이 쓰는 스냅샷 읽기. 입력은 playwright 1.65 + Chrome에서 aria-label을 달아 실제로 찍은 ariaSnapshot() 값이다.
// 콜론이 든 이름(flow-01-entry.md "내 사람 아이콘: …")은 줄 전체가 작은따옴표로 감싸진다(QA #140 반려 1).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nameFromAriaSnapshot } from './aria-name';

const REAL: { id: string; snapshot: string; name: string }[] = [
	{ id: 'plain_with_commas', snapshot: '- img "갈색 긴 머리, 파란 옷"', name: '갈색 긴 머리, 파란 옷' },
	{
		id: 'colon_prefix_spec_347',
		snapshot: `- 'img "내 사람 아이콘: 갈색 긴 머리, 분홍 리본, 파란 옷"'`,
		name: '내 사람 아이콘: 갈색 긴 머리, 분홍 리본, 파란 옷'
	},
	{
		id: 'colon_single_and_double_quotes',
		snapshot: `- 'img "내 사람 아이콘: 털실''s \\"큰\\" 얼굴"'`,
		name: `내 사람 아이콘: 털실's "큰" 얼굴`
	},
	{ id: 'colon_backslash', snapshot: `- 'img "a\\\\b: c"'`, name: 'a\\b: c' },
	{ id: 'leading_dash', snapshot: '- img "- 시작"', name: '- 시작' },
	{ id: 'leading_single_quote', snapshot: `- img "'따옴표'로 시작"`, name: "'따옴표'로 시작" },
	{ id: 'button_with_colon', snapshot: `- 'button "다른 얼굴: 새"'`, name: '다른 얼굴: 새' },
	{
		id: 'attributes_and_text_after_key',
		snapshot: `- 'button "다시: 시도" [disabled]': x`,
		name: '다시: 시도'
	},
	{ id: 'no_name', snapshot: '- img', name: '' }
];

describe('nameFromAriaSnapshot', () => {
	for (const { id, snapshot, name } of REAL) {
		it(`reads_the_name_${id}`, () => {
			expect(nameFromAriaSnapshot(snapshot)).toBe(name);
		});
	}

	it('reads_only_the_first_line_when_children_follow', () => {
		const snap = `- 'img "내 사람 아이콘: 갈색 긴 머리, 파란 옷"':\n  - img "다른 이름"`;
		expect(nameFromAriaSnapshot(snap)).toBe('내 사람 아이콘: 갈색 긴 머리, 파란 옷');
	});

	it('throws_instead_of_returning_empty_on_unknown_format', () => {
		expect(() => nameFromAriaSnapshot('img "이름"')).toThrow();
		expect(() => nameFromAriaSnapshot(`- 'img "열린 따옴표: 끝 없음"`)).toThrow();
		expect(() => nameFromAriaSnapshot('- img "닫히지 않음')).toThrow();
	});

	it('round_trips_any_name_through_the_playwright_key_escaping', () => {
		// playwright-core isomorphic/yaml.ts yamlEscapeKeyIfNeeded + ariaSnapshotRenderer createKey와 같은 규칙(따옴표가 필요하면 '…', 안의 '는 '')
		const needsQuotes = (s: string) => /[\n:](\s|$)/.test(s) || /\s#/.test(s) || /[{}`]/.test(s) || /^['"]/.test(s);
		const render = (role: string, name: string) => {
			const key = `${role} ${JSON.stringify(name)}`;
			return `- ${needsQuotes(key) ? `'${key.replace(/'/g, "''")}'` : key}`;
		};
		fc.assert(
			fc.property(fc.constantFrom('img', 'button'), fc.string({ minLength: 1 }), (role, name) => {
				expect(nameFromAriaSnapshot(render(role, name))).toBe(name);
			})
		);
		expect(nameFromAriaSnapshot(render('img', "a: b ' c"))).toBe("a: b ' c");
	});
});
