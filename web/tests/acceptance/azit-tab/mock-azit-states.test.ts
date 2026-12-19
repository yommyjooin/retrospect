// 개발용 모의 API(MSW handlers, npm run dev)의 GET /me/azit 네 상태(#489, frontend.md 5절 "모의 API 상태"): 번호 끝자리로 고른다.
//   4891 목록 없음 / 4892 곧 올 것만 / 4893 받은 것 있음(받은 것만) / 4894 받은 것 + 곧 올 것
// 모의 내부 함수에 기대지 않고 응답만 본다. 응답은 계약 azits.md MyKeepsake 모양·순서를 따른다.
// 방식: ../azit-visit/mock-azits.test.ts, ../flow-04/mock-reveal-question.test.ts와 같다.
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

type Req = (
	method: string,
	path: string,
	o?: { params?: Record<string, string>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;
const request = api.request.bind(api) as unknown as Req;

interface MyKeepsake {
	object_type: string;
	year: number;
	state: string;
	reveal_at: string | null;
	sole_answer_id: string | null;
}

const seoulYear = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();

/** 번호 끝자리로 로그인하고 GET /me/azit의 keepsakes */
async function keepsakesFor(tail: string): Promise<MyKeepsake[]> {
	const login = await request('POST', '/auth/otp/verify', { body: { phone: `0101234${tail}`, code: '123456' } });
	expect(login.status).toBe(200);
	const res = await request('GET', '/me/azit');
	expect(res.status).toBe(200);
	const body = res.data as Record<string, unknown>;
	expect(Object.keys(body).sort()).toEqual(['bubbles', 'icon', 'keepsakes', 'nickname']);
	return body['keepsakes'] as MyKeepsake[];
}

/** 계약 MyKeepsake 키·값 규칙과 순서 */
function expectContractShape(list: MyKeepsake[]): void {
	for (const k of list) {
		expect(Object.keys(k).sort()).toEqual(['object_type', 'reveal_at', 'sole_answer_id', 'state', 'year']);
		expect(['received', 'upcoming']).toContain(k.state);
		if (k.state === 'upcoming') {
			expect(typeof k.reveal_at).toBe('string');
			expect(k.sole_answer_id).toBeNull();
			expect(seoulYear(k.reveal_at ?? '')).toBe(k.year);
			expect(Date.parse(k.reveal_at ?? ''), '곧 올 기념품은 공개 전').toBeGreaterThan(Date.now());
		} else {
			expect(k.reveal_at).toBeNull();
			expect(k.sole_answer_id === null || typeof k.sole_answer_id === 'string').toBe(true);
		}
	}
	const keys = list.map((k) => `${k.object_type}-${k.year}`);
	expect(new Set(keys).size, '(object_type, year) 하나').toBe(keys.length);
	const firstReceived = list.findIndex((k) => k.state === 'received');
	if (firstReceived >= 0) expect(list.slice(firstReceived).every((k) => k.state === 'received'), 'upcoming 먼저').toBe(true);
	const up = list.filter((k) => k.state === 'upcoming').map((k) => Date.parse(k.reveal_at ?? ''));
	expect(up).toEqual([...up].sort((a, b) => a - b));
	const got = list.filter((k) => k.state === 'received').map((k) => k.year);
	expect(got).toEqual([...got].sort((a, b) => b - a));
	const receivedTrees = new Set(list.filter((k) => k.state === 'received').map((k) => `${k.object_type}-${k.year}`));
	for (const k of list.filter((x) => x.state === 'upcoming'))
		expect(receivedTrees.has(`${k.object_type}-${k.year}`), '받은 해의 곧 올 기념품 없음').toBe(false);
}

describe('mock GET /me/azit states (#489)', () => {
	it('phone_ending_4891_is_the_empty_list', async () => {
		expect(await keepsakesFor('4891')).toEqual([]);
	});

	it('phone_ending_4892_is_upcoming_only', async () => {
		const list = await keepsakesFor('4892');
		expect(list.length).toBeGreaterThan(0);
		expect(list.every((k) => k.state === 'upcoming')).toBe(true);
		expectContractShape(list);
	});

	it('phone_ending_4893_is_received_only', async () => {
		const list = await keepsakesFor('4893');
		expect(list.length).toBeGreaterThan(0);
		expect(list.every((k) => k.state === 'received')).toBe(true);
		expectContractShape(list);
	});

	it('phone_ending_4894_is_received_and_upcoming', async () => {
		const list = await keepsakesFor('4894');
		expect(list.some((k) => k.state === 'received')).toBe(true);
		expect(list.some((k) => k.state === 'upcoming')).toBe(true);
		expectContractShape(list);
	});
});
