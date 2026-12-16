// 개발용 모의 API(MSW handlers, npm run dev)가 #501 계약을 흉내 낸다: GET /me/azit(MyKeepsake), GET /azits/{nickname}
// (방문 불가 404: 모르는 닉네임·내 닉네임·형식 틀림이 같은 응답), GET /invites/{code}/answers의 author_nickname 거르기.
// 한 계정만으로 확인할 수 있는 것만 본다(함께한 시즌이 있는 200은 화면 e2e가 가짜 API로 본다). 모의 내부 함수에 기대지 않고 응답만 본다.
// 명세: contracts/azits.md("GET /me/azit", "방문 불가 (`404`)", 오류 본문), contracts/answers.md GET /invites/{code}/answers (#501).
// 방식: ../flow-04/mock-reveal-question.test.ts와 같다.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import { handlers } from '../../../src/mocks/handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: 'http://localhost:8080',
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

/** 모의가 아직 모르는 경로도 부를 수 있게 넓힌 요청 함수(경로 틀은 계약 그대로) */
type Req = (
	method: string,
	path: string,
	o?: { params?: Record<string, string>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;
const request = api.request.bind(api) as unknown as Req;

const NICK = '모의털실';
const BODY = '모의 답 본문, 털실이 쓴 것';

let code = '';
let answerId = '';

beforeAll(async () => {
	const login = await request('POST', '/auth/otp/verify', { body: { phone: '01012345010', code: '123456' } });
	expect(login.status).toBe(200);
	const cands = await request('POST', '/me/icon-candidates');
	const icon = (cands.data as { candidates: unknown[] }).candidates[0];
	const profile = await request('POST', '/me/profile', { body: { nickname: NICK, icon } });
	expect([200, 201]).toContain(profile.status);
	const created = await request('POST', '/seasons', {
		body: {
			title: '모의 아지트 시즌',
			reveal_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
			visibility: 'link',
			question_set: 'custom',
			questions: [{ text: '요즘 마음이 가는 일은?', answer_phase: 'before_reveal', zone: 'present' }]
		}
	});
	expect(created.status).toBe(201);
	const season = (created.data as { season: { invite_code: string; questions: { id: string }[] } }).season;
	code = season.invite_code;
	const posted = await request('POST', '/invites/{code}/answers', {
		params: { code },
		body: { question_id: season.questions[0]?.id, body: BODY }
	});
	expect(posted.status).toBe(201);
	answerId = (posted.data as { answer: { id: string } }).answer.id;
});

/** 쿼리는 경로에 직접 붙인다(이미 채운 경로, 매개변수 없음) */
async function answersBy(author: string | string[]) {
	const q = (Array.isArray(author) ? author : [author])
		.map((a) => `author_nickname=${encodeURIComponent(a)}`)
		.join('&');
	return request('GET', `/invites/${encodeURIComponent(code)}/answers?${q}`);
}

describe('mock GET /me/azit (#501)', () => {
	it('gives_exactly_nickname_icon_and_keepsakes', async () => {
		const res = await request('GET', '/me/azit');
		expect(res.status).toBe(200);
		const body = res.data as Record<string, unknown>;
		expect(Object.keys(body).sort()).toEqual(['icon', 'keepsakes', 'nickname']);
		expect(body['nickname']).toBe(NICK);
	});

	it('my_answer_in_a_season_before_reveal_is_an_upcoming_keepsake_without_sole_answer', async () => {
		const res = await request('GET', '/me/azit');
		const ks = (res.data as { keepsakes: Record<string, unknown>[] }).keepsakes;
		const up = ks.filter((k) => k['state'] === 'upcoming');
		expect(up).toHaveLength(1);
		const k = up[0] ?? {};
		expect(Object.keys(k).sort()).toEqual(['object_type', 'reveal_at', 'sole_answer_id', 'state', 'year']);
		expect(k['object_type']).toBe('tree');
		expect(k['sole_answer_id']).toBeNull();
		expect(typeof k['reveal_at']).toBe('string');
		expect(JSON.stringify(ks)).not.toContain(answerId);
	});
});

describe('mock GET /azits/{nickname} not visitable (#501)', () => {
	const notFound = async (nickname: string) => {
		const res = await request('GET', `/azits/${encodeURIComponent(nickname)}`);
		return { status: res.status, data: res.data };
	};

	it('unknown_nickname_is_404_not_found', async () => {
		expect(await notFound('아무도아닌이름')).toEqual({ status: 404, data: { error: 'not_found' } });
	});

	it('my_own_nickname_is_the_same_404', async () => {
		expect(await notFound(NICK)).toEqual({ status: 404, data: { error: 'not_found' } });
	});

	it('malformed_nickname_is_the_same_404', async () => {
		expect(await notFound('a'.repeat(21))).toEqual({ status: 404, data: { error: 'not_found' } });
	});
});

describe('mock GET /invites/{code}/answers author_nickname filter (#501)', () => {
	it('filter_by_my_nickname_keeps_my_answer', async () => {
		const res = await answersBy(NICK);
		expect(res.status).toBe(200);
		const body = res.data as { answers: { id: string; body: string }[]; next_cursor: string | null };
		expect(body.answers.map((a) => a.id)).toEqual([answerId]);
		expect(body.next_cursor).toBeNull();
	});

	it('filter_matches_by_nickname_key_ignoring_spaces', async () => {
		const res = await answersBy(` ${NICK.split('').join(' ')} `);
		expect(res.status).toBe(200);
		expect((res.data as { answers: { id: string }[] }).answers.map((a) => a.id)).toEqual([answerId]);
	});

	it('unknown_nickname_gives_an_empty_list_not_404', async () => {
		const res = await answersBy('아무도아닌이름');
		expect(res).toMatchObject({ status: 200, data: { answers: [], next_cursor: null } });
	});

	it('empty_or_repeated_author_nickname_is_400_invalid_nickname', async () => {
		expect(await answersBy('')).toMatchObject({ status: 400, data: { error: 'invalid_nickname' } });
		expect(await answersBy([NICK, NICK])).toMatchObject({ status: 400, data: { error: 'invalid_nickname' } });
	});
});
