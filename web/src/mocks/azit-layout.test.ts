// 모의 API 시드(#543 아지트 배치 (가) 2차): 내 아지트 기념품 넘침(번호 끝자리 4895), 남의 아지트 시즌 1·8·52개(next_cursor), 긴 시즌 이름, 답 많은 시즌.
// 응답만 본다(모의 내부 함수에 기대지 않는다). 방식은 tests/acceptance/azit-tab/mock-azit-states.test.ts와 같다.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: 'http://localhost:8080',
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});
type Req = (
	method: string,
	path: string,
	o?: { params?: Record<string, string>; query?: Record<string, string | number>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;
const request = api.request.bind(api) as unknown as Req;

interface AzitBody {
	seasons: { title: string; invite_code: string; reveal_at: string }[];
	next_cursor: string | null;
}
const visit = async (nickname: string, query: Record<string, string | number> = {}) => {
	const res = await request('GET', '/azits/{nickname}', { params: { nickname }, query });
	expect(res.status).toBe(200);
	return res.data as AzitBody;
};

beforeAll(async () => {
	// 끝자리 4895: 내 아지트 기념품 넘침. 닉네임 "털실"과 아이콘이 이미 있는 번호다
	const login = await request('POST', '/auth/otp/verify', { body: { phone: '01012344895', code: '123456' } });
	expect(login.status).toBe(200);
	expect((login.data as { is_new_user: boolean }).is_new_user).toBe(false);
});

describe('mock my azit overflow (4895)', () => {
	it('has_one_upcoming_and_nine_received_keepsakes', async () => {
		const res = await request('GET', '/me/azit');
		const keepsakes = (res.data as { keepsakes: { state: string; year: number }[] }).keepsakes;
		expect(keepsakes.map((k) => k.state)).toEqual(['upcoming', ...Array.from({ length: 9 }, () => 'received')]);
		const years = keepsakes.filter((k) => k.state === 'received').map((k) => k.year);
		expect(years).toEqual([...years].sort((a, b) => b - a));
	});
});

describe('mock visited azit seasons', () => {
	it('mongle_has_one_season_and_a_big_card_answer', async () => {
		const azit = await visit('몽글');
		expect(azit.seasons).toHaveLength(1);
		expect(azit.next_cursor).toBeNull();
		const code = azit.seasons[0]!.invite_code;
		const answers = await request('GET', '/invites/{code}/answers', { params: { code }, query: { author_nickname: '몽글' } });
		expect((answers.data as { answers: { body: string }[] }).answers.length).toBeGreaterThan(0);
		const summary = await request('GET', '/invites/{code}/summary', { params: { code } });
		expect(summary.status).toBe(200);
	});

	it('nunori_has_eight_seasons_newest_first_with_a_long_title', async () => {
		const azit = await visit('눈오리');
		expect(azit.seasons).toHaveLength(8);
		expect(azit.next_cursor).toBeNull();
		const times = azit.seasons.map((s) => Date.parse(s.reveal_at));
		expect(times).toEqual([...times].sort((a, b) => b - a));
		expect(Math.max(...azit.seasons.map((s) => [...s.title].length))).toBeGreaterThan(30);
	});

	it('nunori_has_a_season_with_many_answers_that_opens_by_its_code', async () => {
		const azit = await visit('눈오리');
		let most = 0;
		for (const s of azit.seasons) {
			const res = await request('GET', '/invites/{code}/answers', { params: { code: s.invite_code }, query: { author_nickname: '눈오리' } });
			most = Math.max(most, (res.data as { answers: unknown[] }).answers.length);
		}
		expect(most).toBeGreaterThanOrEqual(10);
	});

	it('solbangul_has_more_than_one_page_at_limit_50', async () => {
		const first = await visit('솔방울', { limit: 50 });
		expect(first.seasons).toHaveLength(50);
		expect(first.next_cursor).not.toBeNull();
		const second = await visit('솔방울', { limit: 50, cursor: first.next_cursor! });
		expect(second.seasons.length).toBeGreaterThan(0);
		expect(second.next_cursor).toBeNull();
		const codes = new Set([...first.seasons, ...second.seasons].map((s) => s.invite_code));
		expect(codes.size).toBe(first.seasons.length + second.seasons.length);
	});

	it('layout_seasons_are_not_in_my_season_tab', async () => {
		const res = await request('GET', '/seasons');
		const codes = (res.data as { seasons: { invite_code: string }[] }).seasons.map((s) => s.invite_code);
		expect(codes.some((c) => c.startsWith('S8A0'))).toBe(false);
	});
});
