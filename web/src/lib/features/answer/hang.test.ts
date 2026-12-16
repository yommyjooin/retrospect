// 나만 보기·저장·다시 남기기의 요청 본문과 is_private 읽기(계약 answers #76 3덩어리 #181, #190).
import { describe, expect, it } from 'vitest';
import type { AnswerItemWire } from '#lib/api/index.js';
import { isPrivateAnswer, patchBodyOf, writerEscCloses } from './hang';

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

function item(over: Partial<AnswerItemWire>): AnswerItemWire {
	return {
		id: 'a',
		question_id: 'q',
		author_nickname: '털실',
		author_icon: icon,
		created_at: '2026-12-01T00:00:00Z',
		body: '글',
		is_mine: true,
		is_private: false,
		...over
	};
}

describe('AnswerItem.is_private', () => {
	it('내 답의 is_private: true만 나만 보는 답이다', () => {
		expect(isPrivateAnswer(item({ is_private: true }))).toBe(true);
		expect(isPrivateAnswer(item({ is_private: false }))).toBe(false);
	});
	it('키가 없거나 bool이 아니면 남긴 답이다(true가 아닌 값이 화면 모델에 새지 않는다)', () => {
		const old = Object.fromEntries(Object.entries(item({})).filter(([k]) => k !== 'is_private'));
		expect(isPrivateAnswer(old as unknown as AnswerItemWire)).toBe(false);
		expect(isPrivateAnswer({ ...item({}), is_private: 'true' } as unknown as AnswerItemWire)).toBe(false);
	});
	it('남의 행은 is_private가 와도 나만 보는 답으로 보지 않는다', () => {
		expect(isPrivateAnswer(item({ is_mine: false, is_private: true }))).toBe(false);
	});
});

describe('PATCH /answers/{answer_id} 본문', () => {
	it('고쳐 남기기·저장은 body만, 나만 보기는 is_private: true만(고치던 글 없음), 다시 남기기는 body + is_private: false', () => {
		expect(patchBodyOf({ kind: 'edit', answerId: 'a', body: 'x' })).toEqual({ body: 'x' });
		expect(patchBodyOf({ kind: 'save_private', answerId: 'a', body: 'x' })).toEqual({ body: 'x' });
		expect(patchBodyOf({ kind: 'make_private', answerId: 'a' })).toEqual({ is_private: true });
		expect(patchBodyOf({ kind: 'leave_again', answerId: 'a', body: 'x' })).toEqual({ body: 'x', is_private: false });
	});
	it('#479: 내 답 읽기의 나만 보기·다시 남기기는 본문 없이, 바뀐 글이 있는 고치기의 나만 보기는 본문과 한 요청(C-479d)', () => {
		expect(patchBodyOf({ kind: 'leave_again', answerId: 'a' })).toEqual({ is_private: false });
		expect(patchBodyOf({ kind: 'make_private', answerId: 'a', body: 'x' })).toEqual({ body: 'x', is_private: true });
	});
	it('계약 키(body, is_private) 밖의 키를 싣지 않는다', () => {
		const actions = [
			{ kind: 'edit', answerId: 'a', body: 'x' },
			{ kind: 'save_private', answerId: 'a', body: 'x' },
			{ kind: 'make_private', answerId: 'a' },
			{ kind: 'leave_again', answerId: 'a', body: 'x' }
		] as const;
		for (const a of actions) {
			for (const k of Object.keys(patchBodyOf(a))) expect(['body', 'is_private']).toContain(k);
		}
	});
	it('본문은 2000자에서 자른다', () => {
		const long = 'a'.repeat(2005);
		expect(patchBodyOf({ kind: 'leave_again', answerId: 'a', body: long })).toEqual({
			body: 'a'.repeat(2000),
			is_private: false
		});
	});
});

describe('writerEscCloses (#448)', () => {
	const esc = { key: 'Escape', isComposing: false, keyCode: 27 };
	it('Esc closes when focus is inside the writer', () => {
		expect(writerEscCloses(esc, true)).toBe(true);
	});
	it('does not close while composing Hangul', () => {
		expect(writerEscCloses({ ...esc, isComposing: true }, true)).toBe(false);
		expect(writerEscCloses({ ...esc, keyCode: 229 }, true)).toBe(false);
	});
	it('does not close when a sheet above the writer has the focus', () => {
		expect(writerEscCloses(esc, false)).toBe(false);
	});
	it('ignores other keys', () => {
		expect(writerEscCloses({ ...esc, key: 'a' }, true)).toBe(false);
	});
});
