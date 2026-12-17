import { describe, expect, it } from 'vitest';
import type { AnswerPageWire, SummaryResultWire } from '#lib/api/index.js';
import { orderOwnerAnswers } from './model';

const Q = (id: string, position: number, text: string | null = `질문 ${id}`) => ({
	id,
	position,
	text,
	answer_phase: 'before_reveal' as const,
	zone: null
});
const icon = {} as AnswerPageWire['answers'][number]['author_icon'];
const A = (id: string, q: string, body: string | null): AnswerPageWire['answers'][number] => ({
	id,
	question_id: q,
	author_nickname: '가람',
	author_icon: icon,
	created_at: `2026-12-0${id}T00:00:00Z`,
	body,
	is_mine: false,
	is_private: false
});
const summary = (qs: string[], withSummary = true): SummaryResultWire =>
	({
		season: { questions: [Q('b', 2), Q('a', 1), Q('c', 3)] },
		viewer: {},
		summary: withSummary ? { questions: qs.map((question_id) => ({ question_id, has_mine: false })) } : null
	}) as unknown as SummaryResultWire;

describe('orderOwnerAnswers', () => {
	it('요약의 질문 순서대로 놓는다(쓴 순서가 아니다)', () => {
		const out = orderOwnerAnswers([A('1', 'c', 'x'), A('2', 'a', 'y'), A('3', 'b', 'z')], summary(['a', 'b', 'c']));
		expect(out.map((o) => o.questionId)).toEqual(['a', 'b', 'c']);
	});

	it('한 질문에 답이 여럿이면 서버 순서를 지킨다', () => {
		const out = orderOwnerAnswers([A('1', 'a', 'x'), A('2', 'a', 'y')], summary(['a']));
		expect(out.map((o) => o.id)).toEqual(['1', '2']);
	});

	it('요약이 없으면 시즌 질문의 position 순서를 쓴다', () => {
		const out = orderOwnerAnswers([A('1', 'c', 'x'), A('2', 'a', 'y')], summary([], false));
		expect(out.map((o) => o.questionId)).toEqual(['a', 'c']);
	});

	it('질문 글을 모르는 답과 본문 없는 답은 뺀다', () => {
		const out = orderOwnerAnswers([A('1', 'zzz', 'x'), A('2', 'a', null), A('3', 'a', 'y')], summary(['a']));
		expect(out.map((o) => o.id)).toEqual(['3']);
	});
});
