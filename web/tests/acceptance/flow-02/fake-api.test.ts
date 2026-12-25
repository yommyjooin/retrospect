// 가짜 API가 계약(answers·seasons, #76 3덩어리: is_private, PATCH {"body"?, "is_private"?}, viewer.reveal_seen, POST /invites/{code}/reveal-seen)과
// #168 임시 이름(summary.has_new_answers)을 따르는지 본다.
// 브라우저 없이 FakeApi.defaultReply를 직접 부른다. 이 검사가 틀리면 e2e의 기대도 틀린다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ANSWER_ITEM_KEYS, FakeApi, QUESTIONS, q, routeKey, type AnswerItem, type Call } from './fake-api';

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

/** #168 임시 이름. 계약은 이 키를 무시한다(요청 키로 남지 않게 글자 그대로 쓰지 않는다). */
const TEMP_KEY = 'private';

describe('fake api follows the contract and the #168 temporary new answer flag', () => {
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
				'owner_nickname',
				'closed' // seasons 계약 #280. 가짜가 빠뜨렸던 키(#737에서 맞춤)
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
				mine: [
					{ question: 0, body: 'v' },
					{ question: 1, body: 'a', is_private: true }
				],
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
			expect(qs.map((x) => x.has_mine)).toEqual([true, true, false, false]);
			// 보이는 답이 있어 함께한 사람(12-15 #420). 순서는 nickname_key 오름차순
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
				{ question: 1, body: 'b', is_private: true }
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

	it('patch_is_private_true_makes_it_private_and_keeps_the_body', () => {
		const api = new FakeApi({
			mine: [
				{ question: 0, body: 'a' },
				{ question: 1, body: 'other' }
			]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: true }));
		expect(r.status).toBe(200);
		const a = (r.body as { answer: AnswerItem }).answer;
		expect(a).toMatchObject({ id, body: 'a', is_private: true, is_mine: true });
		expect(sorted(Object.keys(a))).toEqual(sorted(ANSWER_ITEM_KEYS));
	});

	it('patch_body_alone_keeps_the_private_state', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', is_private: true }]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: '  새 글  ' }));
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({
			body: '새 글',
			is_private: true
		});
	});

	it('patch_is_private_false_alone_leaves_it_again_with_the_same_body', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', is_private: true }]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: false }));
		expect(r.status).toBe(200);
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({ body: 'a', is_private: false });
	});

	it('patch_body_with_is_private_false_leaves_it_again_with_the_new_body', () => {
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', is_private: true }]
		});
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: '다시', is_private: false }));
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({
			body: '다시',
			is_private: false
		});
	});

	it('patch_with_the_same_is_private_value_is_still_200', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a', is_private: true }] });
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: true }));
		expect(r.status).toBe(200);
		expect(api.mine[0]?.is_private).toBe(true);
	});

	it('patch_with_neither_body_nor_is_private_is_invalid_body_and_changes_nothing', () => {
		// #168 임시 이름 "private"만 보낸 요청은 계약에서 두 키가 모두 없는 요청이다
		for (const req of [{}, { [TEMP_KEY]: true }, { [TEMP_KEY]: false }, { note: 'x' }, { Is_Private: true }]) {
			const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
			const id = api.mine[0]?.id ?? '';
			const r = api.defaultReply(call('PATCH', `/answers/${id}`, req));
			expect(r).toMatchObject({ status: 400, body: { error: 'invalid_body' } });
			expect(Object.keys(r.body as object)).toEqual(['error']);
			expect(api.mine[0]).toMatchObject({ body: 'a', is_private: false });
		}
	});

	it('patch_ignores_the_temporary_private_key_next_to_a_contract_key', () => {
		const api = new FakeApi({
			mine: [
				{ question: 0, body: 'a' },
				{ question: 1, body: 'other' }
			]
		});
		const id = api.mine[0]?.id ?? '';
		// "private": true는 무시된다: body만 바뀌고 나만 보는 답이 되지 않는다
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: 'b', [TEMP_KEY]: true }));
		expect(r.status).toBe(200);
		expect((r.body as { answer: AnswerItem }).answer).toMatchObject({ body: 'b', is_private: false });
		// is_private가 있으면 그것만 본다
		const r2 = api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: true, [TEMP_KEY]: false }));
		expect((r2.body as { answer: AnswerItem }).answer.is_private).toBe(true);
	});

	it('patch_rejects_unknown_answer_empty_body_and_a_non_boolean_is_private', () => {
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
		for (const bad of [0, 1, 'true', null, 'yes']) {
			expect(api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: bad })).body).toEqual({
				error: 'invalid_body'
			});
		}
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, [1])).body).toEqual({ error: 'invalid_body' });
		expect(api.mine[0]?.is_private).toBe(false);
	});

	it('state_changing_requests_without_web_headers_are_forbidden', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply({
			...call('PATCH', `/answers/${id}`, { is_private: true }),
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

	it('post_answer_follows_write_problem_before_and_after_reveal', () => {
		const REVEAL_AT = '2026-12-25T00:00:00+09:00';
		const after = QUESTIONS.find((x) => x.answer_phase === 'after_reveal');
		if (!after) throw new Error('공개일 질문이 없다');
		const post = (api: FakeApi, question_id: string) =>
			api.defaultReply(call('POST', '/invites/7K3MQ9TD/answers', { question_id, body: '글' }));
		const clock = (ms: number) => () => new Date(Date.parse(REVEAL_AT) + ms);
		// 공개 뒤 질문: 공개 전(1ms 전)이면 question_not_open이 not_participant보다 먼저
		expect(post(new FakeApi({ revealAt: REVEAL_AT, clock: clock(-1) }), after.id).body).toEqual({
			error: 'question_not_open'
		});
		// 공개 시각에 함께하지 않은 사람은 not_participant
		expect(post(new FakeApi({ revealAt: REVEAL_AT, clock: clock(0) }), after.id)).toEqual({
			status: 403,
			body: { error: 'not_participant' }
		});
		// 공개 시각에 참여자는 받는다
		const p = new FakeApi({ mine: [{ question: 0, body: 'a' }], revealAt: REVEAL_AT, clock: clock(0) });
		expect(post(p, after.id).status).toBe(201);
		// 공개 전 질문은 공개 후에도 누구든 받는다
		expect(post(new FakeApi({ revealAt: REVEAL_AT, clock: clock(86_400_000) }), q(1).id).status).toBe(201);
	});

	it('any_sequence_of_patches_keeps_one_answer_whose_state_is_the_last_is_private_sent', () => {
		fc.assert(
			fc.property(
				fc.array(
					fc.record(
						{
							body: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ''),
							is_private: fc.boolean()
						},
						{ requiredKeys: [] }
					),
					{ maxLength: 12 }
				),
				(steps) => {
					// 다른 보이는 답(질문 1)이 있어 마지막 보이는 답 규칙에 걸리지 않는다(아래 따로 본다)
					const api = new FakeApi({
						mine: [
							{ question: 0, body: 'start' },
							{ question: 1, body: 'keep' }
						]
					});
					const id = api.mine[0]?.id ?? '';
					let priv = false;
					let text = 'start';
					for (const s of steps) {
						const r = api.defaultReply(call('PATCH', `/answers/${id}`, s));
						if (!('body' in s) && !('is_private' in s)) {
							expect(r.status).toBe(400);
							continue;
						}
						expect(r.status).toBe(200);
						if (s.is_private !== undefined) priv = s.is_private;
						if (s.body !== undefined) text = s.body.trim();
					}
					expect(api.mine).toHaveLength(2);
					expect(api.mine[0]?.is_private).toBe(priv);
					expect(api.mine[0]?.body).toBe(text);
				}
			)
		);
	});

	it('summary_viewer_has_exactly_the_five_contract_keys', () => {
		for (const [mine, seen] of [
			[[], null],
			[[{ question: 0, body: 'a' }], null],
			[[{ question: 0, body: 'a' }], '2026-12-25T00:00:05+09:00'],
			[[], '2026-12-25T00:00:05+09:00']
		] as const) {
			const api = new FakeApi({ mine: [...mine], revealSeenAt: seen });
			const body = api.defaultReply(call('GET', '/invites/7K3MQ9TD/summary')).body as {
				viewer: Record<string, unknown>;
			};
			expect(sorted(Object.keys(body.viewer))).toEqual([
				'can_contribute',
				'contribute_closes_at',
				'is_owner',
				'is_participant',
				'reveal_seen'
			]);
			expect(body.viewer).toEqual({
				is_owner: false,
				is_participant: mine.length > 0,
				reveal_seen: seen !== null,
				// #737: 공개 전 참여자는 보탤 수 있고, 마감을 정하지 않은 시즌의 값은 reveal_at이다
				can_contribute: mine.length > 0,
				contribute_closes_at: mine.length > 0 ? api.revealAt : null
			});
		}
	});
});

describe('fake api POST /invites/{code}/reveal-seen follows the contract', () => {
	const REVEAL_AT = '2026-12-25T00:00:00+09:00';
	const at = (ms: number) => () => new Date(Date.parse(REVEAL_AT) + ms);
	const seen = (api: FakeApi, path = '/invites/7K3MQ9TD/reveal-seen') => api.defaultReply(call('POST', path));

	it('first_reveal_seen_is_201_and_the_second_is_200_with_the_same_value', () => {
		let t = 5_000;
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a' }],
			revealAt: REVEAL_AT,
			clock: () => new Date(Date.parse(REVEAL_AT) + t)
		});
		const first = seen(api);
		expect(first.status).toBe(201);
		const value = (first.body as { reveal_seen_at: string }).reveal_seen_at;
		expect(Date.parse(value)).toBe(Date.parse(REVEAL_AT) + 5_000);
		t = 60_000;
		const second = seen(api);
		expect(second).toMatchObject({ status: 200, body: { reveal_seen_at: value } });
		// 요약도 본 것으로 바뀐다
		const summary = api.defaultReply(call('GET', '/invites/7K3MQ9TD/summary')).body as {
			viewer: { reveal_seen: boolean };
		};
		expect(summary.viewer.reveal_seen).toBe(true);
	});

	it('reveal_seen_body_has_exactly_one_key_reveal_seen_at', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }], revealAt: REVEAL_AT, clock: at(0) });
		for (const status of [201, 200]) {
			const r = seen(api);
			expect(r.status).toBe(status);
			expect(Object.keys(r.body as object)).toEqual(['reveal_seen_at']);
			expect(typeof (r.body as { reveal_seen_at: unknown }).reveal_seen_at).toBe('string');
		}
	});

	it('an_existing_record_answers_200_with_the_first_value', () => {
		const first = '2026-12-25T00:00:05+09:00';
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a' }],
			revealAt: REVEAL_AT,
			clock: at(3_600_000),
			revealSeenAt: first
		});
		expect(seen(api)).toEqual({ status: 200, body: { reveal_seen_at: first } });
	});

	it('reveal_seen_before_reveal_is_409_not_revealed_even_1ms_before_and_leaves_no_record', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }], revealAt: REVEAL_AT, clock: at(-1) });
		expect(seen(api)).toEqual({ status: 409, body: { error: 'not_revealed' } });
		expect(api.revealSeenAt).toBeNull();
	});

	it('reveal_seen_exactly_at_reveal_at_is_201', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }], revealAt: REVEAL_AT, clock: at(0) });
		expect(seen(api).status).toBe(201);
	});

	it('reveal_seen_by_an_account_that_cannot_view_is_403_not_participant_and_leaves_no_record', () => {
		const api = new FakeApi({ others: ['몽글'], revealAt: REVEAL_AT, clock: at(1_000) });
		expect(seen(api)).toEqual({ status: 403, body: { error: 'not_participant' } });
		expect(api.revealSeenAt).toBeNull();
	});

	it('not_revealed_comes_before_not_participant', () => {
		const api = new FakeApi({ others: ['몽글'], revealAt: REVEAL_AT, clock: at(-1) });
		expect(seen(api)).toEqual({ status: 409, body: { error: 'not_revealed' } });
	});

	it('an_account_with_only_a_private_answer_is_not_a_participant_and_gets_403_on_reveal_seen', () => {
		// 12-15 #420: 나만 보는 답만 있는 계정(배포 전 데이터)은 공개 전후 참여자가 아니다
		const api = new FakeApi({
			mine: [{ question: 0, body: 'a', is_private: true }],
			revealAt: REVEAL_AT,
			clock: at(1)
		});
		expect(seen(api)).toEqual({ status: 403, body: { error: 'not_participant' } });
		expect(api.revealSeenAt).toBeNull();
	});

	it('a_participant_with_one_visible_and_one_private_answer_can_record_reveal_seen', () => {
		const api = new FakeApi({
			mine: [
				{ question: 0, body: 'a', is_private: true },
				{ question: 1, body: 'b' }
			],
			revealAt: REVEAL_AT,
			clock: at(1)
		});
		expect(seen(api).status).toBe(201);
	});

	it('reveal_seen_needs_login_a_known_code_and_web_headers', () => {
		const out = new FakeApi({ loggedIn: false, revealAt: REVEAL_AT, clock: at(1) });
		expect(seen(out)).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }], revealAt: REVEAL_AT, clock: at(1) });
		expect(seen(api, '/invites/ZZZZZZZZ/reveal-seen')).toEqual({ status: 404, body: { error: 'not_found' } });
		expect(api.defaultReply({ ...call('POST', '/invites/7K3MQ9TD/reveal-seen'), headers: {} })).toMatchObject({
			status: 403,
			body: { error: 'forbidden' }
		});
		expect(api.revealSeenAt).toBeNull();
	});

	it('reveal_seen_path_has_its_own_route_key', () => {
		expect(routeKey('POST', '/invites/7K3M-Q9TD/reveal-seen')).toBe('POST /invites/{code}/reveal-seen');
		expect(routeKey('PATCH', '/answers/abc')).toBe('PATCH /answers/{answer_id}');
	});
});

describe('fake api follows the 12-15 #420 shared participant rules', () => {
	const REVEAL_AT = '2026-12-25T00:00:00+09:00';
	const at = (ms: number) => () => new Date(Date.parse(REVEAL_AT) + ms);
	const summary = (api: FakeApi) =>
		api.defaultReply(call('GET', '/invites/7K3MQ9TD/summary')).body as {
			season: { people_count: number };
			viewer: { is_participant: boolean };
			summary: { participants: { nickname: string }[] } | null;
		};

	for (const [id, ms] of [
		['one_us_before_reveal', -1],
		['at_reveal', 0],
		['after_reveal', 60_000]
	] as const) {
		it(`last_visible_answer_cannot_be_made_private_${id}_and_nothing_changes`, () => {
			const api = new FakeApi({
				mine: [
					{ question: 0, body: 'a' },
					{ question: 1, body: 'b', is_private: true }
				],
				revealAt: REVEAL_AT,
				clock: at(ms)
			});
			const id0 = api.mine[0]?.id ?? '';
			for (const req of [{ is_private: true }, { body: '새 글', is_private: true }]) {
				const r = api.defaultReply(call('PATCH', `/answers/${id0}`, req));
				expect(r).toEqual({ status: 409, body: { error: 'last_visible_answer' } });
				expect(api.mine[0]).toMatchObject({ body: 'a', is_private: false });
			}
		});
	}

	it('last_visible_answer_can_still_be_edited_with_body_alone', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: 'a' }] });
		const id = api.mine[0]?.id ?? '';
		const r = api.defaultReply(call('PATCH', `/answers/${id}`, { body: '고친 글' }));
		expect(r.status).toBe(200);
		expect(api.mine[0]).toMatchObject({ body: '고친 글', is_private: false });
	});

	it('with_two_visible_answers_one_can_be_made_private_and_then_the_other_is_the_last', () => {
		const api = new FakeApi({
			mine: [
				{ question: 0, body: 'a' },
				{ question: 1, body: 'b' }
			]
		});
		const [a, b] = api.mine;
		expect(api.defaultReply(call('PATCH', `/answers/${a?.id}`, { is_private: true })).status).toBe(200);
		expect(api.defaultReply(call('PATCH', `/answers/${b?.id}`, { is_private: true }))).toEqual({
			status: 409,
			body: { error: 'last_visible_answer' }
		});
		expect(api.mine.map((x) => x.is_private)).toEqual([true, false]);
	});

	it('private_only_account_is_not_a_participant_before_or_after_reveal_but_gets_its_own_answers', () => {
		for (const ms of [-1, 0]) {
			const api = new FakeApi({
				mine: [{ question: 0, body: '비밀', is_private: true }],
				others: ['몽글'],
				revealAt: REVEAL_AT,
				clock: at(ms)
			});
			const s = summary(api);
			expect(s.viewer.is_participant).toBe(false);
			expect(s.summary).toBeNull();
			expect(s.season.people_count).toBe(1);
			const list = api.defaultReply(call('GET', '/invites/7K3MQ9TD/answers')).body as {
				answers: AnswerItem[];
			};
			expect(list.answers.map((x) => [x.body, x.is_private, x.is_mine])).toEqual([['비밀', true, true]]);
		}
	});

	it('private_only_account_cannot_post_a_second_answer_to_the_same_question', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: '비밀', is_private: true }] });
		const r = api.defaultReply(call('POST', '/invites/7K3MQ9TD/answers', { question_id: q(0).id, body: '새 답' }));
		expect(r).toEqual({ status: 409, body: { error: 'already_answered' } });
	});

	it('leaving_the_private_answer_again_makes_the_account_a_participant_on_the_next_request', () => {
		const api = new FakeApi({ mine: [{ question: 0, body: '비밀', is_private: true }], others: ['몽글'] });
		const id = api.mine[0]?.id ?? '';
		expect(api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: false })).status).toBe(200);
		const s = summary(api);
		expect(s.viewer.is_participant).toBe(true);
		expect(s.season.people_count).toBe(2);
	});

	it('after_any_sequence_of_patches_at_least_one_visible_answer_remains', () => {
		fc.assert(
			fc.property(
				fc.array(fc.record({ i: fc.integer({ min: 0, max: 2 }), is_private: fc.boolean() }), { maxLength: 15 }),
				(steps) => {
					const api = new FakeApi({
						mine: [
							{ question: 0, body: 'a' },
							{ question: 1, body: 'b' },
							{ question: 2, body: 'c', is_private: true }
						]
					});
					for (const st of steps) {
						const id = api.mine[st.i]?.id ?? '';
						const r = api.defaultReply(call('PATCH', `/answers/${id}`, { is_private: st.is_private }));
						expect([200, 409]).toContain(r.status);
						expect(api.mine.some((x) => !x.is_private)).toBe(true);
					}
				}
			)
		);
	});
});
