// 계약 전 임시 이름(#168)을 읽는 곳이 한 곳인지, 모양이 결정 댓글과 같은지 본다.
// 나만 보기(is_private, PATCH 본문)는 계약 이름이 되어(#181) hang.test.ts가 본다(#190).
import { describe, expect, it } from 'vitest';
import { summaryHasNewAnswers, summaryOrnamentRoster } from './pending-wire';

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

describe('summary.ornament_roster(C-201a)', () => {
	const base = { questions: [], participants: [] };
	const icon = {
		skin: 0,
		hair_style: 0,
		hair_color: 0,
		headwear: 0,
		headwear_color: 0,
		accessory: 0,
		accessory_color: 0,
		outfit_color: 0,
		scarf_color: 0
	};
	it('공개 전(null)·키 없음·요약 없음은 null', () => {
		expect(summaryOrnamentRoster({ ...base, ornament_roster: null } as never)).toBeNull();
		expect(summaryOrnamentRoster(base)).toBeNull();
		expect(summaryOrnamentRoster(null)).toBeNull();
	});
	it('배열이면 항목을 화면 모양으로, 순서는 받은 그대로', () => {
		const roster = [
			{ nickname: '하늘', icon, is_me: false },
			{ nickname: '털실', icon, is_me: true }
		];
		expect(summaryOrnamentRoster({ ...base, ornament_roster: roster } as never)).toEqual([
			{ nickname: '하늘', icon, isMe: false },
			{ nickname: '털실', icon, isMe: true }
		]);
	});
	it('모양이 틀린 항목과 겹친 닉네임은 버린다', () => {
		const roster = [
			{ nickname: '', icon, is_me: false },
			{ nickname: '가람', icon: { skin: 99 }, is_me: false },
			{ nickname: '눈오리', icon, is_me: 'no' },
			null,
			{ nickname: '몽글', icon, is_me: false },
			{ nickname: '몽글', icon, is_me: false }
		];
		expect(summaryOrnamentRoster({ ...base, ornament_roster: roster } as never)).toEqual([
			{ nickname: '몽글', icon, isMe: false }
		]);
	});
});
