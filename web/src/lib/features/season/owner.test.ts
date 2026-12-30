import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn<(...a: unknown[]) => unknown>();
vi.mock('#lib/api/index.js', () => ({ send: (...a: unknown[]): unknown => send(...a) }));
vi.mock('#lib/features/auth/index.js', async (orig) => ({
	...(await orig<object>()),
	startSession: () => Promise.resolve({})
}));

const { findMySeason, findOwnedSeason, toOwned } = await import('./owner');

const joined = { invite_code: 'ABCD-EFGH', is_owner: false, object_type: 'tree', reveal_at: '2026-12-25T10:00:00Z', stage: 'before_reveal', title: '남의 시즌' };
const owned = {
	id: 's1',
	invite_code: 'ABCD-EFGH',
	is_owner: true,
	stage: 'before_reveal',
	title: '내 시즌',
	theme: null,
	reveal_at: '2026-12-25T10:00:00Z',
	past_season_at: '2027-01-08T10:00:00Z',
	visibility: 'link',
	question_set: 'custom',
	questions: []
};

describe('findOwnedSeason: 답한 시즌 항목(#257)', () => {
	beforeEach(() => send.mockReset());

	it('같은 코드의 답한 시즌 항목만 있으면 주인 시즌으로 찾지 않는다', async () => {
		send.mockResolvedValue({ ok: true, data: { seasons: [joined], next_cursor: null } });
		expect(await findOwnedSeason('ABCD-EFGH')).toEqual({ kind: 'not_found' });
	});

	it('주인 항목은 찾는다', async () => {
		send.mockResolvedValue({ ok: true, data: { seasons: [joined, owned], next_cursor: null } });
		const r = await findOwnedSeason('ABCD-EFGH');
		expect(r.kind).toBe('ok');
	});
});

describe('findMySeason: 답한 시즌 항목(#754)', () => {
	beforeEach(() => send.mockReset());

	it('주인 항목이 없고 답한 시즌 항목만 있으면 joined', async () => {
		send.mockResolvedValue({ ok: true, data: { seasons: [joined], next_cursor: null } });
		expect(await findMySeason('ABCD-EFGH')).toEqual({
			kind: 'joined',
			season: { code: 'ABCD-EFGH', title: '남의 시즌', revealAt: '2026-12-25T10:00:00Z', closed: false, past: false }
		});
	});

	it('같은 코드의 주인 항목이 뒤 쪽에 있으면 그것이 이긴다', async () => {
		send
			.mockResolvedValueOnce({ ok: true, data: { seasons: [joined], next_cursor: 'p2' } })
			.mockResolvedValueOnce({ ok: true, data: { seasons: [owned], next_cursor: null } });
		expect((await findMySeason('ABCD-EFGH')).kind).toBe('ok');
	});

	it('목록을 못 받으면 failed, 없으면 not_found', async () => {
		send.mockResolvedValueOnce({ ok: false, status: 503 });
		expect(await findMySeason('ABCD-EFGH')).toEqual({ kind: 'failed', reason: 'server' });
		send.mockResolvedValueOnce({ ok: true, data: { seasons: [], next_cursor: null } });
		expect(await findMySeason('ABCD-EFGH')).toEqual({ kind: 'not_found' });
	});
});

describe('toOwned: 보탠 사람 닉네임(#737)', () => {
	it('보탠 질문은 닉네임, 주인 질문은 null, 키가 없으면 null', () => {
		const q = { id: 'q', position: 1, text: '글', answer_phase: 'before_reveal', zone: 'past', archived: false, has_answers: false };
		const season = toOwned({
			...owned,
			questions: [
				{ ...q, id: 'a', position: 1, added_by_nickname: '소영' },
				{ ...q, id: 'b', position: 2, added_by_nickname: null },
				{ ...q, id: 'c', position: 3 }
			]
		} as never);
		expect(season.questions.map((x) => x.addedByNickname)).toEqual(['소영', null, null]);
	});
});
