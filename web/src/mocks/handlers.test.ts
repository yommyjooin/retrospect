// 모의 API가 api 클라이언트와 맞물린다(서버 없이 npm run dev가 쓰는 handlers).
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

describe('모의 API', () => {
	const api = createApiClient({
		baseUrl: 'http://localhost:8080',
		transport: { credentials: 'include', authorization: () => Promise.resolve(null) }
	});

	it('GET /auth/me는 로그인 전(401 unauthorized)이다', async () => {
		const res = await api.request('GET', '/auth/me');
		expect(res.status).toBe(401);
		expect(res.data).toEqual({ error: 'unauthorized' });
	});

	it('GET /health는 200이다', async () => {
		expect((await api.request('GET', '/health')).data).toEqual({ status: 'ok' });
	});
});
