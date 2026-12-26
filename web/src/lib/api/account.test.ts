// X-Account(#755): 쓰기 요청이 계정을 싣는다, 빠뜨릴 수 없다, 거절은 다시 보내지 않고 결과 모양으로 바뀐다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { carriesAccount, setAccountChangedHandler, setAccountReader, type AccountRefusal } from './account';
import { createApiClient, type ApiClient, type ApiMethod, type SessionTransport } from './client';
import { send } from './result';

const web: SessionTransport = { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) };

function recorder(status = 200, body = '{}') {
	const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
	const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
	const header = (): string | null => new Headers(f.mock.calls.at(-1)?.[1]?.headers).get('X-Account');
	return { f, api, header };
}

afterEach(() => {
	setAccountReader(() => null);
});

describe('X-Account를 싣는 요청', () => {
	it('로그인한 화면의 쓰기 넷은 모두 싣고, GET과 /auth/*는 싣지 않는다', async () => {
		setAccountReader(() => 'user-a');
		const { api, header } = recorder();
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as ApiMethod[]) {
			await send(api, method, '/me/nickname');
			expect(header(), method).toBe('user-a');
		}
		await send(api, 'GET', '/me/profile');
		expect(header()).toBeNull();
		await send(api, 'POST', '/auth/logout');
		expect(header()).toBeNull();
		await send(api, 'POST', '/auth/otp/verify');
		expect(header()).toBeNull();
	});

	it('로그인하지 않으면 싣지 않는다', async () => {
		setAccountReader(() => null);
		const { api, header } = recorder();
		await send(api, 'POST', '/invites/{code}/answers', { params: { code: 'X' } });
		expect(header()).toBeNull();
	});

	it('명시한 값(options.account)이 읽은 값을 이기고, null이면 싣지 않는다', async () => {
		setAccountReader(() => 'user-b');
		const { api, header } = recorder();
		await send(api, 'DELETE', '/me/delete', { account: 'user-a' });
		expect(header()).toBe('user-a');
		await send(api, 'DELETE', '/me/delete', { account: null });
		expect(header()).toBeNull();
	});

	it('값은 send를 부른 때 읽는다: 요청이 나가기 전에 계정이 바뀌어도 그 값을 쓴다', async () => {
		let now: string | null = 'user-a';
		setAccountReader(() => now);
		const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 200 })));
		const slow: SessionTransport = {
			...web,
			authorization: () => {
				now = 'user-b';
				return Promise.resolve(null);
			}
		};
		const api = createApiClient({ baseUrl: 'https://api.example', transport: slow, fetch: f });
		await send(api, 'POST', '/me/nickname-suggestions');
		expect(new Headers(f.mock.calls[0]?.[1]?.headers).get('X-Account')).toBe('user-a');
	});

	it('carriesAccount: 쓰기 방법과 /auth/ 밖 경로만', () => {
		expect(carriesAccount('POST', '/me/profile')).toBe(true);
		expect(carriesAccount('PUT', 'me/icon')).toBe(true);
		expect(carriesAccount('GET', '/me/profile')).toBe(false);
		expect(carriesAccount('POST', '/auth/kakao/login')).toBe(false);
	});
});

describe('409 account_changed', () => {
	const refusedClient = (): { api: ApiClient; sent: () => number } => {
		let n = 0;
		const api: ApiClient = {
			request: () => {
				n += 1;
				return Promise.resolve({ status: 409, ok: false, headers: new Headers(), data: { error: 'account_changed' } });
			}
		};
		return { api, sent: () => n };
	};

	const outcomes: [AccountRefusal, number, string][] = [
		['other', 0, 'stale_session'],
		['same', 503, 'account_changed'],
		['failed', 503, 'account_changed'],
		['out', 401, 'account_changed']
	];
	for (const [outcome, status, error] of outcomes) {
		it(`확인 결과 ${outcome}: 결과 ${status} ${error}, 요청은 한 번뿐이다`, async () => {
			setAccountReader(() => 'user-a');
			const handler = vi.fn(() => Promise.resolve(outcome));
			setAccountChangedHandler(handler);
			const { api, sent } = refusedClient();
			const res = await send(api, 'POST', '/me/nickname');
			expect(res).toMatchObject({ ok: false, status, error });
			expect(handler).toHaveBeenCalledExactlyOnceWith('user-a', false);
			expect(sent()).toBe(1);
		});
	}
});
