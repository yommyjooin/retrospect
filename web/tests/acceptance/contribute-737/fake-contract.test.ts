// 이 폴더가 기대는 가짜 API가 계약(#737)대로 답하는지 본다. 화면은 보지 않는다.
// 계약: seasons.md "질문 보태기 (#737)"·"보태기 마감 정하기 (#737)", answers.md "질문 보태기 (#737)".
import { describe, expect, it } from 'vitest';
import { FakeApi as GuestApi, q as question, type Call } from '../flow-02/fake-api';
import { FakeApi as OwnerApi } from '../flow-04/fake-api';

const call = (method: string, path: string, body: unknown = null): Call => ({
	method,
	path,
	url: `https://api.test${path}`,
	body,
	headers: { origin: 'https://web.test', 'x-client': 'web' }
});
const REVEAL = '2026-12-25T19:00:00+09:00';
const D = '2026-12-20T19:00:00+09:00';
const QUESTIONS = '/invites/7K3MQ9TD/questions';

function guest(at: number, o: { deadline?: string; participant?: boolean } = {}): GuestApi {
	return new GuestApi({
		mine: (o.participant ?? true) ? [{ question: 0, body: '가' }] : [],
		revealAt: REVEAL,
		contributeDeadline: o.deadline ?? null,
		clock: () => new Date(at)
	});
}
interface Summary {
	viewer: { can_contribute: boolean; contribute_closes_at: string | null };
	summary: { questions: Record<string, unknown>[] } | null;
}
const summary = (a: GuestApi) => a.defaultReply(call('GET', '/invites/7K3MQ9TD/summary')).body as Summary;
const add = (a: GuestApi, text = '새 질문은?') => a.defaultReply(call('POST', QUESTIONS, { text, zone: 'present' }));

describe('guest fake follows the contribute contract', () => {
	it('deadline_boundary_is_exclusive', () => {
		const at = Date.parse(D);
		expect(add(guest(at - 1, { deadline: D })).status).toBe(201);
		expect(add(guest(at, { deadline: D }))).toEqual({ status: 409, body: { error: 'contribute_closed' } });
		expect(summary(guest(at - 1, { deadline: D })).viewer).toMatchObject({ can_contribute: true, contribute_closes_at: D });
		expect(summary(guest(at, { deadline: D })).viewer).toMatchObject({
			can_contribute: false,
			contribute_closes_at: null
		});
	});

	it('without_a_deadline_contributing_is_open_until_reveal', () => {
		const at = Date.parse(REVEAL);
		expect(add(guest(at - 1)).status).toBe(201);
		expect(add(guest(at))).toEqual({ status: 409, body: { error: 'season_revealed' } });
	});

	it('a_person_without_an_answer_is_not_a_contributor', () => {
		const a = guest(Date.parse(D), { participant: false });
		expect(add(a)).toEqual({ status: 403, body: { error: 'not_contributor' } });
		expect(summary(a).viewer.can_contribute).toBe(false);
	});

	it('summary_questions_have_exactly_five_keys_and_locked_only_for_mine', () => {
		const a = guest(Date.parse(D));
		add(a);
		const items = summary(a).summary?.questions ?? [];
		for (const x of items) {
			expect(Object.keys(x).sort()).toEqual(['added_by_me', 'added_by_nickname', 'has_mine', 'locked', 'question_id']);
		}
		expect(items.filter((x) => x['added_by_me'] === true).map((x) => x['locked'])).toEqual([false]);
		expect(items.filter((x) => x['added_by_me'] === false).every((x) => x['locked'] === null)).toBe(true);
	});

	it('answered_or_foreign_questions_cannot_be_changed_or_deleted', () => {
		const a = guest(Date.parse(D));
		const id = (add(a).body as { question_id: string }).question_id;
		expect(a.defaultReply(call('PATCH', `${QUESTIONS}/${question(0).id}`, { text: '남의 글' })).status).toBe(404);
		const meta = a.contributed.get(id);
		if (meta) meta.answered = true;
		for (const c of [call('PATCH', `${QUESTIONS}/${id}`, { zone: 'past' }), call('DELETE', `${QUESTIONS}/${id}`)]) {
			expect(a.defaultReply(c)).toEqual({ status: 409, body: { error: 'question_locked' } });
		}
	});
});

describe('owner fake follows the deadline contract', () => {
	const put = (a: OwnerApi, v: unknown) =>
		a.defaultReply(call('PUT', `/seasons/${a.season.id}/contribute-closes-at`, { contribute_closes_at: v }));

	it('put_accepts_null_and_reveal_and_refuses_the_past_and_after_reveal', () => {
		const a = new OwnerApi({ loggedIn: true, seasons: [{ revealAt: REVEAL }] });
		expect(Date.parse(a.season.contribute_closes_at)).toBe(Date.parse(REVEAL));
		expect(put(a, D).status).toBe(200);
		expect(Date.parse(a.season.contribute_closes_at)).toBe(Date.parse(D));
		for (const bad of ['2026-12-01T00:00:00+09:00', '2026-12-25T19:00:01+09:00', '2026-12-20', 3, undefined]) {
			expect(put(a, bad)).toEqual({ status: 400, body: { error: 'invalid_contribute_closes_at' } });
		}
		expect(put(a, REVEAL).status).toBe(200);
		expect(put(a, null).status).toBe(200);
		expect(Date.parse(a.season.contribute_closes_at)).toBe(Date.parse(REVEAL));
	});

	it('moving_reveal_keeps_the_stored_deadline', () => {
		const a = new OwnerApi({ loggedIn: true, seasons: [{ revealAt: REVEAL, contributeDeadline: D }] });
		const move = (v: string) => a.defaultReply(call('PUT', `/seasons/${a.season.id}/reveal-at`, { reveal_at: v }));
		move('2026-12-15T19:00:00+09:00');
		expect(Date.parse(a.season.contribute_closes_at)).toBe(Date.parse('2026-12-15T19:00:00+09:00'));
		move('2026-12-27T19:00:00+09:00');
		expect(Date.parse(a.season.contribute_closes_at)).toBe(Date.parse(D));
	});
});
