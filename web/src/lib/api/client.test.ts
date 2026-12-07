// 요청 규칙(web-client-auth.md 4절, web-client-rules.md 1-2 "요청", 1-1 "HTTP 캐시").
import { describe, expect, it, vi } from 'vitest';
import { buildUrl, createApiClient, type SessionTransport } from './client';

const web: SessionTransport = {
	credentials: 'include',
	client: 'web',
	authorization: () => Promise.resolve(null)
};
const app: SessionTransport = {
	credentials: 'omit',
	client: null,
	authorization: () => Promise.resolve('Bearer t0k3n')
};

function fakeFetch(status = 200, body = '{"ok":true}') {
	return vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
}

function lastInit(f: ReturnType<typeof fakeFetch>): RequestInit {
	const call = f.mock.calls.at(-1);
	expect(call).toBeDefined();
	return call?.[1] ?? {};
}

describe('createApiClient', () => {
	it('웹: credentials include, Authorization 없음, cache no-store', async () => {
		const f = fakeFetch();
		const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
		await api.request('GET', '/auth/me');
		const init = lastInit(f);
		expect(init.credentials).toBe('include');
		expect(init.cache).toBe('no-store');
		expect(new Headers(init.headers).has('Authorization')).toBe(false);
	});

	it('앱: credentials omit, Authorization Bearer, cache no-store', async () => {
		const f = fakeFetch();
		const api = createApiClient({ baseUrl: 'https://api.example', transport: app, fetch: f });
		await api.request('POST', '/auth/logout');
		const init = lastInit(f);
		expect(init.credentials).toBe('omit');
		expect(init.cache).toBe('no-store');
		expect(new Headers(init.headers).get('Authorization')).toBe('Bearer t0k3n');
	});

	// 계약 auth "웹 세션": 웹은 모든 요청에 X-Client: web(값 정확히). 앱은 웹 요청이 아니므로 붙이지 않는다.
	const requests: [string, Parameters<ReturnType<typeof createApiClient>['request']>][] = [
		['GET', ['GET', '/auth/me']],
		['POST 본문 있음', ['POST', '/auth/otp/verify', { body: { phone: '01012345678', code: '123456' } }]],
		['POST 본문 없음', ['POST', '/auth/logout']],
		['PUT', ['PUT', '/me/nickname', { body: { nickname: '지니' } }]],
		['PATCH', ['PATCH', '/answers/{answer_id}', { params: { answer_id: 'a1' }, body: { body: '글' } }]],
		['DELETE', ['DELETE', '/answers/{answer_id}', { params: { answer_id: 'a1' } }]]
	];
	for (const [name, args] of requests) {
		it(`웹 ${name}: X-Client는 정확히 web`, async () => {
			const f = fakeFetch();
			const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
			await api.request(...args);
			expect(new Headers(lastInit(f).headers).get('X-Client')).toBe('web');
		});

		it(`앱 ${name}: X-Client 없음`, async () => {
			const f = fakeFetch();
			const api = createApiClient({ baseUrl: 'https://api.example', transport: app, fetch: f });
			await api.request(...args);
			expect(new Headers(lastInit(f).headers).has('X-Client')).toBe(false);
		});
	}

	it('본문은 JSON으로 보내고 응답 JSON을 data로 준다', async () => {
		const f = fakeFetch(202, '{"expires_in":180}');
		const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
		const res = await api.request('POST', '/auth/otp/request', { body: { phone: '010-0000-0000' } });
		const init = lastInit(f);
		expect(init.body).toBe('{"phone":"010-0000-0000"}');
		expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
		expect(res).toMatchObject({ status: 202, ok: true, data: { expires_in: 180 } });
	});

	it('빈 본문(204)은 data가 null이다', async () => {
		const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
		const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
		expect((await api.request('POST', '/auth/logout')).data).toBeNull();
	});
});

describe('buildUrl', () => {
	it('경로 틀에 값을 인코딩해 넣고 쿼리를 붙인다', () => {
		expect(
			buildUrl('https://api.example', 'invites/{code}/answers', {
				params: { code: 'AB CD' },
				query: { limit: 10, cursor: undefined }
			})
		).toBe('https://api.example/invites/AB%20CD/answers?limit=10');
	});

	it('값이 없는 경로 자리는 오류다', () => {
		expect(() => buildUrl('https://api.example', 'seasons/{season_id}')).toThrow(/season_id/);
	});
});
