// 조사 로/으로(flow-01-entry.md "조사 로/으로", 시안 ro)
import { describe, expect, it } from 'vitest';
import { withRo } from './particle';

describe('withRo', () => {
	it.each([
		['털실', '털실로'],
		['별빛', '별빛으로'],
		['눈오리', '눈오리로'],
		['털실3', '털실3으로'],
		['털실7', '털실7로'],
		['털실10', '털실10으로'],
		['털실0', '털실0으로'],
		['털실010', '털실010으로'],
		['털실10000', '털실10000으로'],
		['털실1000000000000', '털실1000000000000로'],
		['Bob', 'Bob로'],
		['눈!', '눈!로']
	])('%s', (name, said) => {
		expect(withRo(name)).toBe(said);
	});
});
