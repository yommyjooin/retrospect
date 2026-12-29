// X-Account(#755): 쓰기 요청은 화면·시트를 연 계정에 묶인다. 지금 계정과 다르면 보내지 않고, 계정을 모르면 확인을 거치고, 거절은 결과 모양으로 바뀐다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AccountBinding,
	carriesAccount,
	setAccountChangedHandler,
	setAccountSource,
	setUnauthorizedHandler,
	writeConfirming,
	type AccountRefusal,
	type AccountSettled
} from './account';
import { createApiClient, type ApiClient, type SessionTransport } from './client';
import { send } from './result';
import { setSessionEpochReader } from './session-epoch';

const web: SessionTransport = { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) };

function recorder(status = 200, body = '{}') {
	const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
	const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
	const header = (): string | null => new Headers(f.mock.calls.at(-1)?.[1]?.headers).get('X-Account');
	return { f, api, header };
}

const settledAs = (s: AccountSettled) => () => Promise.resolve(s);
const never = settledAs({ kind: 'failed' });

afterEach(() => {
	setAccountSource(() => null, settledAs({ kind: 'out' }));
	setAccountChangedHandler(() => Promise.resolve('other'));
});

describe('묶인 계정을 싣는 쓰기', () => {
	it('묶인 계정이 지금 계정이면 쓰기 넷은 모두 싣고, GET과 /auth/*는 싣지 않는다', async () => {
		setAccountSource(() => 'user-a', never);
		const { api, header } = recorder();
		const account = new AccountBinding('user-a');
		await send(api, 'POST', '/me/nickname-suggestions', { account });
		expect(header()).toBe('user-a');
		await send(api, 'PUT', '/me/nickname', { account });
		expect(header()).toBe('user-a');
		await send(api, 'PATCH', '/comments/{comment_id}', { account, params: { comment_id: 'c' } });
		expect(header()).toBe('user-a');
		await send(api, 'DELETE', '/me/delete', { account });
		expect(header()).toBe('user-a');
		await send(api, 'GET', '/me/profile');
		expect(header()).toBeNull();
		await send(api, 'POST', '/auth/logout');
		expect(header()).toBeNull();
		await send(api, 'POST', '/auth/otp/verify');
		expect(header()).toBeNull();
	});

	it('묶인 계정과 지금 계정이 다르면 요청을 보내지 않고, 거절 처리를 부른 결과(다른 계정)로 끝난다', async () => {
		setAccountSource(() => 'user-b', never);
		const handler = vi.fn<(sent: string, quiet: boolean) => Promise<AccountRefusal>>(() => Promise.resolve('other'));
		setAccountChangedHandler(handler);
		const { api, f } = recorder();
		const res = await send(api, 'PUT', '/me/nickname', { account: new AccountBinding('user-a') });
		expect(res).toMatchObject({ ok: false, status: 0, error: 'stale_session' });
		expect(handler).toHaveBeenCalledExactlyOnceWith('user-a', false);
		expect(f).not.toHaveBeenCalled();
	});

	it('누르지 않은 쓰기(quietRefusal)는 어긋나면 조용히 버린다: 거절 처리에 quiet로 알린다', async () => {
		setAccountSource(() => 'user-b', never);
		const handler = vi.fn<(sent: string, quiet: boolean) => Promise<AccountRefusal>>(() => Promise.resolve('other'));
		setAccountChangedHandler(handler);
		const { api, f } = recorder();
		await send(api, 'POST', '/invites/{code}/reveal-seen', { account: new AccountBinding('user-a'), quietRefusal: true, params: { code: 'X' } });
		expect(handler).toHaveBeenCalledExactlyOnceWith('user-a', true);
		expect(f).not.toHaveBeenCalled();
	});
});

describe('묶음 채우기', () => {
	it('비어 있으면 로그인이 확인된 때 한 번 채워지고, 채워진 뒤에는 바뀌지 않는다', async () => {
		let now: string | null = 'user-a';
		setAccountSource(() => now, never);
		const { api, header, f } = recorder();
		const account = new AccountBinding();
		await send(api, 'POST', '/me/profile', { account });
		expect(header()).toBe('user-a');
		expect(account.id).toBe('user-a');
		now = 'user-b';
		const res = await send(api, 'POST', '/me/profile', { account });
		expect(account.id).toBe('user-a');
		expect(res).toMatchObject({ ok: false, error: 'stale_session' });
		expect(f).toHaveBeenCalledTimes(1);
	});

	it('fill은 이미 있는 값을 바꾸지 않는다', () => {
		const account = new AccountBinding('user-a');
		account.fill('user-b');
		expect(account.id).toBe('user-a');
	});
});

describe('지금 계정을 모를 때', () => {
	it('확인으로 계정을 알면 그 계정으로 묶어 보낸다', async () => {
		setAccountSource(() => null, settledAs({ kind: 'id', id: 'user-a' }));
		const { api, header } = recorder();
		const account = new AccountBinding();
		await send(api, 'POST', '/seasons', { account });
		expect(header()).toBe('user-a');
		expect(account.id).toBe('user-a');
	});

	it('확인이 실패하면 보내지 않고 보통의 서버 오류 줄(503)로 끝난다. 로그인이 풀렸다고 하지 않는다', async () => {
		setAccountSource(() => null, settledAs({ kind: 'failed' }));
		const { api, f } = recorder();
		const res = await send(api, 'POST', '/seasons', { account: new AccountBinding('user-a') });
		expect(res).toMatchObject({ ok: false, status: 503 });
		expect(f).not.toHaveBeenCalled();
	});

	it('로그아웃이 확인되면 보내지 않고 401로 끝난다(묶인 계정이 있어도, 비어 있어도)', async () => {
		setAccountSource(() => null, settledAs({ kind: 'out' }));
		const { api, f } = recorder();
		for (const account of [new AccountBinding('user-a'), new AccountBinding()]) {
			const res = await send(api, 'POST', '/seasons', { account });
			expect(res).toMatchObject({ ok: false, status: 401 });
		}
		expect(f).not.toHaveBeenCalled();
	});
});

describe('carriesAccount', () => {
	it('쓰기 방법과 /auth/ 밖 경로만', () => {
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
			setAccountSource(() => 'user-a', never);
			const handler = vi.fn(() => Promise.resolve(outcome));
			setAccountChangedHandler(handler);
			const { api, sent } = refusedClient();
			const res = await send(api, 'PUT', '/me/nickname', { account: new AccountBinding('user-a') });
			expect(res).toMatchObject({ ok: false, status, error });
			expect(handler).toHaveBeenCalledExactlyOnceWith('user-a', false);
			expect(sent()).toBe(1);
		});
	}
});

describe('서버의 401', () => {
	for (const quiet of [true, false]) {
		it(`묶음을 끝내지 않는다(quietRefusal ${quiet}): 앱이 아직 같은 계정으로 알면 다음 누름이 나간다`, async () => {
			setAccountSource(() => 'user-a', never);
			const replies = [401, 200];
			const f = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: replies.shift() })));
			const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: f });
			const account = new AccountBinding('user-a');
			await send(api, 'POST', '/invites/{code}/reveal-seen', { account, quietRefusal: quiet, params: { code: 'X' } });
			const res = await send(api, 'POST', '/seasons', { account });
			expect(res).toMatchObject({ ok: true, status: 200 });
			expect(f).toHaveBeenCalledTimes(2);
		});
	}
});

describe('로그인이 필요한 쓰기의 401은 send 한 곳에서 로그인 상태를 끈다', () => {
	const answering = (status: number) => createApiClient({
		baseUrl: 'https://api.example',
		transport: web,
		fetch: () => Promise.resolve(new Response('{}', { status }))
	});
	const watch = (turnsOff = true) => {
		setAccountSource(() => 'user-a', never);
		const off = vi.fn(() => turnsOff);
		setUnauthorizedHandler(off);
		return off;
	};
	afterEach(() => {
		setUnauthorizedHandler(null);
		setSessionEpochReader(() => 0);
	});

	it('401: 한 번 알리고, 껐으면 결과에 적는다. 이미 꺼져 있었으면 적지 않는다', async () => {
		const off = watch();
		expect(await send(answering(401), 'POST', '/seasons', { account: new AccountBinding('user-a') })).toMatchObject({ status: 401, endedSession: true });
		expect(off).toHaveBeenCalledOnce();
		watch(false);
		expect(await send(answering(401), 'POST', '/seasons', { account: new AccountBinding('user-a') })).not.toHaveProperty('endedSession');
	});

	it('보낸 뒤 새 세션이 생겼으면(세대가 다름) 알리지 않는다', async () => {
		const off = watch();
		let epoch = 0;
		setSessionEpochReader(() => epoch++);
		const res = await send(answering(401), 'POST', '/seasons', { account: new AccountBinding('user-a') });
		expect(res).toMatchObject({ status: 0, error: 'stale_session' });
		expect(off).not.toHaveBeenCalled();
	});

	it('/auth/*, /client-reports, GET, 누르지 않은 쓰기, 401이 아닌 응답은 알리지 않는다', async () => {
		const off = watch();
		const account = new AccountBinding('user-a');
		await send(answering(401), 'POST', '/auth/logout');
		await send(answering(401), 'POST', '/client-reports', { account });
		await send(answering(401), 'GET', '/me/profile');
		await send(answering(401), 'POST', '/invites/{code}/reveal-seen', { account, quietRefusal: true, params: { code: 'X' } });
		await send(answering(403), 'POST', '/seasons', { account });
		expect(off).not.toHaveBeenCalled();
	});
});


describe('사람이 누른 쓰기의 계정 확인인지는 send 한 곳에서 안다', () => {
	const run = async (quietRefusal: boolean) => {
		let during: boolean | null = null;
		setAccountSource(
			() => null,
			() => {
				during = writeConfirming();
				return Promise.resolve({ kind: 'out' });
			}
		);
		const api = createApiClient({ baseUrl: 'https://api.example', transport: web, fetch: () => Promise.reject(new Error('no request')) });
		await send(api, 'POST', '/seasons', { account: new AccountBinding(null), quietRefusal });
		return during;
	};

	it('누른 쓰기의 확인 중에는 참, 누르지 않은 쓰기는 거짓, 끝나면 거짓', async () => {
		expect(await run(false)).toBe(true);
		expect(await run(true)).toBe(false);
		expect(writeConfirming()).toBe(false);
	});
});
