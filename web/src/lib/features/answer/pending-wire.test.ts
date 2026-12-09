// 계약 전 임시 이름(#168)을 읽는 곳이 한 곳인지, 모양이 결정 댓글과 같은지 본다.
// 나만 보기(is_private, PATCH 본문)는 계약 이름이 되어(#181) hang.test.ts가 본다(#190).
import { describe, expect, it } from 'vitest';
import { summaryHasNewAnswers } from './pending-wire';

describe('summary.has_new_answers(C-168b)', () => {
	const base = { questions: [], participants: [] };
	it('bool true일 때만 참', () => {
		expect(summaryHasNewAnswers({ ...base, has_new_answers: true } as never)).toBe(true);
		expect(summaryHasNewAnswers({ ...base, has_new_answers: false } as never)).toBe(false);
		expect(summaryHasNewAnswers({ ...base, has_new_answers: 3 } as never)).toBe(false);
		expect(summaryHasNewAnswers(base)).toBe(false);
		expect(summaryHasNewAnswers(null)).toBe(false);
	});
});
