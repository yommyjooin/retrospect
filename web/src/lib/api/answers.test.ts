// 공개 전 남의 답 본문이 화면 모델에 들어오지 않는다(web-client-rules.md 1-1 "타입", "내 답만").
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
	toAnswerView,
	toAnswerViews,
	type AnswerItemWire,
	type AnswerView,
	type OpenAnswer,
	type SealedAnswer
} from './answers';

const item = (over: Partial<AnswerItemWire>): AnswerItemWire => ({
	id: 'a1',
	question_id: 'q1',
	author_nickname: '솔방울',
	author_icon: {
		skin: 0,
		hair_style: 0,
		hair_color: 0,
		headwear: 0,
		headwear_color: 0,
		accessory: 0,
		accessory_color: 0,
		outfit_color: 0,
		scarf_color: 0
	},
	created_at: '2026-12-05T00:00:00+00:00',
	body: null,
	is_mine: false,
	is_private: false,
	...over
});

describe('타입', () => {
	it('공개 전 남의 답(SealedAnswer)의 본문 칸은 null 타입뿐이다', () => {
		expectTypeOf<SealedAnswer['body']>().toEqualTypeOf<null>();
		expectTypeOf<SealedAnswer['isMine']>().toEqualTypeOf<false>();
		expect(toAnswerView(item({ body: 'x' }), { revealed: false }).body).toBeNull();
	});

	it('남의 본문(string)을 가진 모델은 OpenAnswer뿐이다', () => {
		type OthersWithBody = Extract<AnswerView, { isMine: false; body: string }>;
		expectTypeOf<OthersWithBody>().toEqualTypeOf<OpenAnswer>();
		expect(toAnswerView(item({ body: 'x' }), { revealed: true }).kind).toBe('open');
	});
});

describe('toAnswerView', () => {
	it('공개 전 남의 답은 서버가 본문을 보내도 sealed(null)이다', () => {
		const v = toAnswerView(item({ body: 'LEAK-1' }), { revealed: false });
		expect(v).toMatchObject({ kind: 'sealed', body: null });
		expect(JSON.stringify(v)).not.toContain('LEAK-1');
	});

	it('공개 뒤 남의 답은 본문이 있을 때만 open이다', () => {
		expect(toAnswerView(item({ body: '열림' }), { revealed: true })).toMatchObject({
			kind: 'open',
			body: '열림'
		});
		expect(toAnswerView(item({ body: null }), { revealed: true }).kind).toBe('sealed');
	});

	it('내 답은 mine이다', () => {
		expect(toAnswerView(item({ is_mine: true, body: '내 글' }), { revealed: false })).toMatchObject(
			{ kind: 'mine', isMine: true, body: '내 글' }
		);
	});
});

describe('toAnswerViews', () => {
	const rows = [
		item({ id: 'm', is_mine: true, body: '내 글' }),
		item({ id: 'o1', body: 'LEAK-2' }),
		item({ id: 'o2' })
	];

	it('공개 전에는 내 행만 남는다(남의 행 수도 남지 않는다)', () => {
		const views = toAnswerViews(rows, { revealed: false });
		expect(views.map((v) => v.id)).toEqual(['m']);
		expect(JSON.stringify(views)).not.toContain('LEAK-2');
	});

	it('공개 뒤에는 모든 행이 남는다', () => {
		expect(toAnswerViews(rows, { revealed: true }).map((v) => v.kind)).toEqual([
			'mine',
			'open',
			'sealed'
		]);
	});
});
