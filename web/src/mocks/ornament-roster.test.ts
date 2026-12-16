// 모의 API(#201): 요약의 ornament_roster(임시 이름)가 공개 후에만 명단을 준다.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { summaryOrnamentRoster } from '#lib/features/answer/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: API_BASE_URL,
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

async function summaryOf(code: string) {
	const res = await api.request('GET', '/invites/{code}/summary', { params: { code } });
	expect(res.status).toBe(200);
	return (res.data as { summary: Parameters<typeof summaryOrnamentRoster>[0] }).summary;
}

describe('모의 요약 ornament_roster', () => {
	it('공개 후 내 링크 시즌은 함께한 사람 명단을 주고, 공개 전 시즌은 null이다', async () => {
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012340000', code: '123456' } });
		const after = summaryOrnamentRoster(await summaryOf('M1NE-CCCC'));
		expect(after).not.toBeNull();
		expect(after!.length).toBeGreaterThan(0);
		expect(after!.filter((p) => p.isMe)).toHaveLength(1);
		expect(summaryOrnamentRoster(await summaryOf('M1NE-BBBB'))).toBeNull();
	});
});
