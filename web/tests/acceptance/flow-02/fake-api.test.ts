// 가짜 API가 계약(answers·seasons)과 #168 임시 이름(is_private, PATCH {"body"?, "private"?}, summary.has_new_answers)을 따르는지 본다.
// 브라우저 없이 FakeApi.defaultReply를 직접 부른다. 이 검사가 틀리면 e2e의 기대도 틀린다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ANSWER_ITEM_KEYS, FakeApi, QUESTIONS, q, type AnswerItem, type Call } from './fake-api';

const WEB = { 'x-client': 'web', origin: 'http://localhost:4173' };

function call(method: string, path: string, body: unknown = null): Call {
	return {
		method,
		path,
		url: `https://api.retro.dogu.im${path}`,
		body,
		headers: { ...WEB }
	};
}

const sorted = (xs: readonly string[]) => [...xs].sort();

describe('fake api follows the contract and the #168 temporary names', () => {
	it('invite_season_has_exactly_the_contract_keys_and_no_answer_count', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a' }],
			others: ['몽글']
		});
		const r = api.defaultReply(call('GET', '/invites/7K3M-Q9TD'));
		expect(r.status).toBe(200);
		const season = (r.body as { season: Record<string, unknown> }).season;
		expect(sorted(Object.keys(season))).toEqual(
			sorted([
				'invite_code',
				'title',
				'theme',
				'object_type',
				'reveal_at',
				'questions',
				'people_count',
				'owner_nickname'
			])
		);
		expect(season['people_count']).toBe(2);
	});

	it('summary_is_null_for_a_non_participant_and_has_no_new_answer_flag_there', () => {
		const api = new FakeApi({ others: ['몽글'], hasNewAnswers: true });
		const r = api.defaultReply(call('GET', '/invites/7K3MQ9TD/summary'));
		expect((r.body as { summary: unknown }).summary).toBeNull();
	});

	it('summary_for_a_participant_has_questions_participants_and_a_boolean_new_answer_flag', () => {
		for (const flag of [true, false]) {
			const api = new FakeApi({
				mine: [{ question: 1, body: 'a', private: true }],
				others: ['하늘', '가람'],
				hasNewAnswers: flag
			});
			const body = api.defaultReply(call('GET', '/invites/7K3MQ9TD/summary')).body as {
				summary: Record<string, unknown>;
			};
			expect(sorted(Object.keys(body.summary))).toEqual(['has_new_answers', 'participants', 'questions']);
			expect(body.summary['has_new_answers']).toBe(flag);
			const qs = body.summary['questions'] as {
				question_id: string;
				has_mine: boolean;
			}[];
			expect(qs.map((x) => x.question_id)).toEqual(QUESTIONS.map((x) => x.id));
			expect(qs.map((x) => x.has_mine)).toEqual([false, true, false, false]);
			// 나만 보는 답만 있어도 함께한 사람(flows 0-1 Q0-4). 순서는 nickname_key 오름차순
			const ps = body.summary['participants'] as {
				nickname: string;
				is_me: boolean;
			}[];
			expect(ps.map((p) => p.nickname)).toEqual(['가람', '털실', '하늘']);
			expect(ps.filter((p) => p.is_me).map((p) => p.nickname)).toEqual(['털실']);
		}
	});

	it('answer_items_have_exactly_the_contract_keys_plus_is_private_and_only_mine_before_reveal', () => {
		const api = new FakeApi({
			mine: [
				{ question: 0, body: 'a' },
				{ question: 1, body: 'b', private: true }
			],
			others: ['몽글']
		});
		const r = api.defaultReply(call('GET', '/invites/7K3MQ9TD/answers'));
		const answers = (r.body as { answers: Record<string, unknown>[] }).answers;
		expect(answers).toHaveLength(2);
		for (const a of answers) {
			expect(sorted(Object.keys(a))).toEqual(sorted(ANSWER_ITEM_KEYS));
			expect(a['is_mine']).toBe(true);
		}
		expect(answers.map((a) => a['is_private'])).toEqual([false, true]);
	});

	it('patch_private_true_makes_it_private_and_keeps_the_body', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { private: true }));
		expect(r.status).toBe(200);
		const a = (r.body as { answer: AnswerItem }).answer;
		expect(a).toMatchObject({ id, body: 'a', is_private: true, is_mine: true });
		expect(sorted(Object.keys(a))).toEqual(sorted(ANSWER_ITEM_KEYS));
	});

	it('patch_body_alone_keeps_the_private_state', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', private: true }]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: '  새 글  ' }));
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({
			body: '새 글',
			is_private: true
		});
	});

	it('patch_body_with_private_false_leaves_it_again', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', private: true }]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: '다시', private: false }));
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({
			body: '다시',
			is_private: false
		});
	});

	it('patch_rejects_unknown_answer_empty_body_and_bad_private', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
		const id = api.mine[0]?.id ?? '';
		expect(
			api.defaultReply(
				call('PATCH', '/answers/00000000-0000-0000-0000-000000000000', {
					body: 'x'
				})
			).status
		).toBe(404);
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, { body: '   ' })).body).toEqual({
			error: 'invalid_answer_body'
		});
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, { body: 'x'.repeat(2001) })).body).toEqual({
			error: 'invalid_answer_body'
		});
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, { body: 'x'.repeat(2000) })).status).toBe(200);
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, { private: 'yes' })).body).toEqual({
			error: 'invalid_body'
		});
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, {})).body).toEqual({
			error: 'invalid_body'
		});
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, [1])).body).toEqual({ error: 'invalid_body' });
	});

	it('state_changing_requests_without_web_headers_are_forbidden', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply({
			...call('PATCH', `/answers/${id}`, { private: true }),
			headers: {}
		});
		expect(r).toMatchObject({ status: 403, body: { error: 'forbidden' } });
	});

	it('post_answer_returns_a_non_private_item_and_refuses_a_second_answer', () => {
		const api = new FakeApi();
		const r = api.defaultReply(
			call('POST', '/invites/7K3MQ9TD/answers', {
				question_id: q(0).id,
				body: ' 글 '
			})
		);
		expect(r.status).toBe(201);
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({
			body: '글',
			is_private: false,
			is_mine: true
		});
		const again = api.defaultReply(
			call('POST', '/invites/7K3MQ9TD/answers', {
				question_id: q(0).id,
				body: '또'
			})
		);
		expect(again.body).toEqual({ error: 'already_answered' });
	});

	it('any_sequence_of_patches_keeps_one_answer_whose_state_is_the_last_private_sent', () => {
		fc.assert(
			fc.property(
				fc.array(
					fc.record(
						{
							body: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ''),
							private: fc.boolean()
						},
						{ requiredKeys: [] }
					),
					{ maxLength: 12 }
				),
				(steps) => {
					const api = new FakeApi({ mine: [{ question: 0, body: 'start' }] });
					const id = api.mine[0]?.id ?? '';
					let priv = false;
					let text = 'start';
					for (const s of steps) {
						const r = api.defaultReply(call('PATCH', `/answers/${id}`, s));
						if (!('body' in s) && !('private' in s)) {
							expect(r.status).toBe(400);
							continue;
						}
						expect(r.status).toBe(200);
						if (s.private !== undefined) priv = s.private;
						if (s.body !== undefined) text = s.body.trim();
					}
					expect(api.mine).toHaveLength(1);
					expect(api.mine[0]?.is_private).toBe(priv);
					expect(api.mine[0]?.body).toBe(text);
				}
			)
		);
	});
});
