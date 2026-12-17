// 모의 API의 닉네임 바꾸기(#283, #487 12-17)가 계약 answers 모양이다: GET /me/profile의 nickname_changeable,
// PUT /me/nickname 검사 순서(같은 글자 200, 변경권 0이면 409 nickname_change_unavailable, 겹침, 응답 {nickname, nickname_changeable}), POST /me/nickname-suggestions(429 포함).
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';
import { nickKey, NICKNAME_LOCK_MS } from './profile';
import { state } from './state';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: API_BASE_URL,
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

async function login(tail: string): Promise<void> {
	const phone = `0101234${tail}`;
	await api.request('POST', '/auth/otp/request', { body: { phone } });
	const res = await api.request('POST', '/auth/otp/verify', { body: { phone, code: '123456' } });
	expect(res.status).toBe(200);
}

const put = (nickname: unknown) => api.request('PUT', '/me/nickname', { body: { nickname } });
const profile = async () =>
	(await api.request('GET', '/me/profile')).data as { nickname: string | null; nickname_changeable: boolean };
const suggest = (nickname: unknown) => api.request('POST', '/me/nickname-suggestions', { body: { nickname } });

afterEach(() => vi.useRealTimers());

describe('GET /me/profile nickname_changeable (#487)', () => {
	it('true for a named account with its one ticket', async () => {
		await login('0000');
		expect(await profile()).toMatchObject({ nickname: '털실', nickname_changeable: true });
	});

	it('phone tails 4205 and 4207 have no nickname ticket left', async () => {
		for (const tail of ['4205', '4207']) {
			await login(tail);
			expect(await profile(), tail).toMatchObject({ nickname: '털실', nickname_changeable: false });
		}
	});

	it('phone tail 4206 keeps the nickname ticket (face used up)', async () => {
		await login('4206');
		expect((await profile()).nickname_changeable).toBe(true);
	});
});

describe('PUT /me/nickname check order (#487)', () => {
	beforeEach(async () => {
		await login('0000');
	});

	it('1: a body that is not a JSON object is 400 invalid_body', async () => {
		for (const b of [[], 'text', null]) {
			const res = await api.request('PUT', '/me/nickname', { body: b });
			expect(res.status, JSON.stringify(b)).toBe(400);
			expect(res.data).toEqual({ error: 'invalid_body' });
		}
	});

	it('2: empty, spaces only, 21 characters and blocked names are 400 invalid_nickname', async () => {
		for (const bad of ['', '   ', '가'.repeat(21), '운영자', '관리자님', '나', 'Retrospect', '시발', '지\t니', 'ㅤ']) {
			const res = await put(bad);
			expect(res.status, JSON.stringify(bad)).toBe(400);
			expect(res.data).toEqual({ error: 'invalid_nickname' });
		}
		expect((await put('시발점')).status).toBe(200);
		expect(state.nickname).toBe('시발점');
	});

	it('2 before 4: a blocked name is 400 even with no ticket', async () => {
		state.nicknameTickets = 0;
		expect((await put('운영자')).data).toEqual({ error: 'invalid_nickname' });
	});

	it('3: the same text is 200, nothing changes and the ticket stays', async () => {
		expect((await put('털실')).data).toEqual({ nickname: '털실', nickname_changeable: true });
		expect(state.nicknameTickets).toBe(1);
		expect(state.nicknameHolds).toEqual({});
	});

	it('3 with no ticket: the same text is 200 and nickname_changeable is false', async () => {
		state.nicknameTickets = 0;
		expect((await put('털실')).data).toEqual({ nickname: '털실', nickname_changeable: false });
	});

	it('case or spacing only is a change: it uses the ticket and holds the old name', async () => {
		const before = Date.now();
		expect((await put('털 실')).data).toEqual({ nickname: '털 실', nickname_changeable: false });
		expect(state.nicknameTickets).toBe(0);
		expect(state.nicknameHolds[nickKey('털실')]).toBeGreaterThanOrEqual(before + NICKNAME_LOCK_MS);
	});

	it('a change uses the ticket; there is no undo, a second change is 409 nickname_change_unavailable', async () => {
		expect((await put('보리')).data).toEqual({ nickname: '보리', nickname_changeable: false });
		expect(await profile()).toMatchObject({ nickname: '보리', nickname_changeable: false });
		expect((await put('털실')).data).toEqual({ error: 'nickname_change_unavailable' });
		expect(state.nickname).toBe('보리');
	});

	it('4 before 5: with no ticket, a name someone else uses is 409 nickname_change_unavailable, not taken', async () => {
		await put('보리');
		expect((await put('눈오리')).data).toEqual({ error: 'nickname_change_unavailable' });
	});

	it('5: with a ticket, a name someone else uses or holds (spacing ignored) is 409 nickname_taken', async () => {
		expect((await put('눈 오리')).data).toEqual({ error: 'nickname_taken' });
		expect((await put('잡아둔이름')).data).toEqual({ error: 'nickname_taken' });
		expect(state.nickname).toBe('털실');
		expect(state.nicknameTickets).toBe(1);
	});

	it('an account without a nickname gets 409 profile_required before the body is checked', async () => {
		await login('1111');
		expect((await put('')).data).toEqual({ error: 'profile_required' });
	});

	it('a nickname with "실패" is 503 once, then 200; "끊김" is a network error', async () => {
		expect((await put('실패한 털실')).status).toBe(503);
		expect((await put('실패한 털실')).status).toBe(200);
		await expect(put('끊김')).rejects.toThrow();
	});

	it('logged out is 401', async () => {
		await api.request('POST', '/auth/logout');
		expect((await put('보리')).status).toBe(401);
	});
});

describe('POST /me/nickname-suggestions (#283)', () => {
	beforeEach(async () => {
		await login('0000');
	});

	it('gives 3 suggestions shaped "modifier + space + name", distinct keys, none taken', async () => {
		const res = await suggest('눈 오리');
		expect(res.status).toBe(200);
		const list = (res.data as { suggestions: string[] }).suggestions;
		expect(list).toHaveLength(3);
		expect(new Set(list.map(nickKey)).size).toBe(3);
		for (const s of list) {
			expect(s).toMatch(/^\S+ 눈오리$/);
			expect([...s].length).toBeLessThanOrEqual(20);
			expect(nickKey(s)).not.toBe(nickKey('눈오리'));
			// 제안을 바로 보내도 겹치지 않는다
		}
		expect((await put(list[0])).status).toBe(200);
	});

	it('"제안없음" gives an empty list and "제안제한" gives 429 with Retry-After', async () => {
		expect((await suggest('제안없음')).data).toEqual({ suggestions: [] });
		const limited = await suggest('제안제한');
		expect(limited.status).toBe(429);
		expect(limited.data).toEqual({ error: 'too_many_requests' });
		expect(limited.headers.get('Retry-After')).toBe('37');
	});

	it('the names "제안없음" and "제안제한" are taken, so the screen asks for suggestions', async () => {
		expect((await put('제안없음')).data).toEqual({ error: 'nickname_taken' });
		expect((await put('제안제한')).data).toEqual({ error: 'nickname_taken' });
	});

	it('invalid body and blocked names are 400', async () => {
		expect((await suggest('운영자')).data).toEqual({ error: 'invalid_nickname' });
		expect((await suggest(3)).data).toEqual({ error: 'invalid_nickname' });
	});

	it('the 11th accepted request in 60 s is 429, counted apart from icon candidates', async () => {
		state.suggestionAcceptedAt = [];
		state.candidateAcceptedAt = [];
		for (let i = 0; i < 10; i++) expect((await suggest('눈오리')).status).toBe(200);
		const res = await suggest('눈오리');
		expect(res.status).toBe(429);
		expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
		expect((await api.request('POST', '/me/icon-candidates')).status).toBe(200);
	});
});
