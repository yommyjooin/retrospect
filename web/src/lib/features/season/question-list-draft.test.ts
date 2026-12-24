import { describe, expect, it } from 'vitest';
import { createListDraft, resetListDraft } from './question-list';

describe('resetListDraft (앞 계정·앞 시즌의 글을 비운다)', () => {
	it('쓴 글·열린 줄·보내는 중을 처음 모양으로 돌린다', () => {
		const d = createListDraft();
		d.addZone = 'past';
		d.addText = '앞 사람이 쓴 글';
		d.openId = 'q1';
		d.draftText = '고친 글';
		d.sending = {};
		resetListDraft(d);
		expect(d).toEqual(createListDraft());
	});
});
