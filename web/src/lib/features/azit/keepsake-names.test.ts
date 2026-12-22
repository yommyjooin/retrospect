import { describe, expect, it } from 'vitest';
import { isPostage, keepsakeName, withYear, postageIndex, spokenKeepsakeName } from './keepsake-names';

const tree = (year: number) => ({ object_type: 'tree', year });
const cake = (year: number) => ({ object_type: 'cake', year });

describe('기념품 이름', () => {
	it('이름 표에 있으면 그 이름', () => expect(keepsakeName(tree(2026))).toBe('2026 회고 트리'));
	it('표에 없으면 "{해} {오브제 기본 이름}"', () => {
		expect(keepsakeName(tree(2027))).toBe('2027 크리스마스 트리');
		expect(keepsakeName(cake(2026))).toBe('2026 기념품');
		expect(keepsakeName({ object_type: 'unknown', year: 2030 })).toBe('2030 기념품');
	});
	it('withYear: 이름에 그 해가 없으면 앞에 붙이고 있으면 그대로', () => {
		expect(withYear('기념품', 2027)).toBe('2027 기념품');
		expect(withYear('회고 트리', 2026)).toBe('2026 회고 트리');
		expect(withYear('2026 회고 트리', 2026)).toBe('2026 회고 트리');
		expect(withYear('12026 트리', 2026)).toBe('2026 12026 트리');
	});
	it('읽는 이름은 해가 이름에 없을 때만 해를 앞에 붙인다', () => {
		expect(spokenKeepsakeName(tree(2026))).toBe('2026 회고 트리');
		expect(spokenKeepsakeName(cake(2027))).toBe('2027 기념품');
	});
});

describe('우표 색 번호', () => {
	it('이름 표의 색 칸이 먼저(2026 트리 = 0)', () => expect(postageIndex(tree(2026))).toBe(0));
	it('공식: (시작 번호 + (해 − 2026)) mod 12', () => {
		expect(postageIndex(tree(2027))).toBe(1);
		expect(postageIndex(cake(2026))).toBe(8);
		expect(postageIndex(cake(2025))).toBe(7);
	});
	it('음수는 12를 더하고 13번째 해는 12해 전 색으로 돌아온다', () => {
		expect(postageIndex(tree(2025))).toBe(11);
		expect(postageIndex(tree(2038))).toBe(0);
		expect(postageIndex(tree(2000))).toBe(10);
	});
});

describe('색 칸 값 검사', () => {
	it('0–11 정수만 색 칸으로 받는다', () => {
		for (const ok of [0, 5, 11]) expect(isPostage(ok)).toBe(true);
		for (const bad of [12, 13, -1, 1.5, Number.NaN, null, undefined]) expect(isPostage(bad)).toBe(false);
	});
});
