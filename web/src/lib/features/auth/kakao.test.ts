// 카카오 로그인 돌아온 주소 처리(flows 4절 "카카오 로그인" 분기표, 계약 auth "카카오 로그인").
// 취소는 문장 없이 시트로, 그 밖 실패는 카카오 실패 문장, 성공은 새 계정(닉네임 짓기)·쓰던 계정(하던 동작), 이미 로그인은 보내지 않음.
import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, ApiResponse } from '#lib/api/index.js';
import type { KakaoReturn } from '#lib/platform/index.js';

type Call = { method: string; path: string; body: unknown };
const calls: Call[] = [];
let replies: Record<string, () => ApiResponse> = {};

function res(status: number, data: unknown = null): ApiResponse {
	return { status, ok: status >= 200 && status < 300, headers: new Headers(), data };
}

const client: ApiClient = {
	request: (method, path, options = {}) => {
		calls.push({ method, path, body: options.body });
		const r = replies[`${method} ${path}`];
		return Promise.resolve(r ? r() : res(500, { error: 'unexpected' }));
	}
};

let tab: KakaoReturn | null = null;
const notify = vi.fn();
const platform = {
	tab: {
		get: () => Promise.resolve(tab),
		set: (_k: string, v: KakaoReturn) => Promise.resolve(void (tab = v)),
		remove: () => Promise.resolve(void (tab = null))
	},
	session: { notify, onChange: () => () => {} }
};

vi.mock('./session', () => ({ startSession: () => Promise.resolve(client) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve(platform) }));

const kakao = await import('./kakao');
const { auth, recheckSession, markLoggedOut } = await import('./state.svelte');

const KAKAO_USER = { id: 'u-k', phone: null, login_method: 'kakao' };
const HANG: KakaoReturn = { v: 1, action: 'hang', from: '/i/7K3M-Q9TD', code: '7K3M-Q9TD', questionId: 'q1' };

function loggedOut() {
	replies['GET /auth/me'] = () => res(401, { error: 'unauthorized' });
}

beforeEach(async () => {
	calls.length = 0;
	replies = {};
	tab = null;
	loggedOut();
	markLoggedOut();
	await recheckSession();
	calls.length = 0;
});

const loginCalls = () => calls.filter((c) => c.path === '/auth/kakao/login');

describe('돌아올 주소', () => {
	it('경로는 /auth/kakao이고 그 SPA 라우트가 있다(KAKAO_REDIRECT_URI = https://retro.dogu.im/auth/kakao)', () => {
		expect(kakao.KAKAO_RETURN_PATH).toBe('/auth/kakao');
		expect(kakao.KAKAO_RETURN_PATH.length).toBeLessThanOrEqual(200);
		expect(existsSync(new URL('../../../routes/auth/kakao/+page.svelte', import.meta.url))).toBe(true);
	});
});

describe('goKakao: 떠나기 전 저장 + start', () => {
	it('돌아갈 곳(동작·대상·시작한 곳)만 두고 purpose login으로 start, authorize_url로 옮긴다', async () => {
		replies['POST /auth/kakao/start'] = () => res(200, { authorize_url: 'https://kauth.kakao.com/oauth/authorize?state=s1' });
		const leave = vi.fn();
		const out = await kakao.goKakao({ kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' }, '/i/7K3M-Q9TD', {
			leave,
			here: 'https://retro.dogu.im/i/7K3M-Q9TD'
		});
		expect(out).toBe('left');
		expect(calls).toEqual([{ method: 'POST', path: '/auth/kakao/start', body: { purpose: 'login' } }]);
		expect(leave).toHaveBeenCalledWith('https://kauth.kakao.com/oauth/authorize?state=s1');
		expect(tab).toEqual(HANG);
		expect(JSON.stringify(tab)).not.toContain('s1');
	});

	it('계정 삭제는 purpose account_delete', async () => {
		replies['POST /auth/kakao/start'] = () => res(200, { authorize_url: 'https://kauth.kakao.com/x' });
		await kakao.goKakao({ kind: 'account_delete' }, '/more/delete', { leave: vi.fn(), here: 'https://retro.dogu.im/' });
		expect(calls[0]?.body).toEqual({ purpose: 'account_delete' });
		expect(tab).toEqual({ v: 1, action: 'account_delete', from: '/more/delete' });
	});

	it('시즌 만들기는 purpose login, 돌아갈 곳은 동작 create와 시작한 곳(웹 첫 주소)만', async () => {
		replies['POST /auth/kakao/start'] = () => res(200, { authorize_url: 'https://kauth.kakao.com/x' });
		await kakao.goKakao({ kind: 'create' }, '/', { leave: vi.fn(), here: 'https://retro.dogu.im/' });
		expect(calls[0]?.body).toEqual({ purpose: 'login' });
		expect(tab).toEqual({ v: 1, action: 'create', from: '/' });
		expect((await kakao.peekKakaoReturn()).action).toEqual({ kind: 'create' });
	});

	for (const [name, reply] of [
		['503', () => res(503, { error: 'unavailable' })],
		['403', () => res(403, { error: 'forbidden' })],
		['https가 아닌 다른 출처 주소', () => res(200, { authorize_url: 'http://evil.example/x' })]
	] as const) {
		it(`start 실패(${name}): 옮기지 않고 저장을 지운다`, async () => {
			replies['POST /auth/kakao/start'] = reply;
			const leave = vi.fn();
			const out = await kakao.goKakao({ kind: 'login' }, '/', { leave, here: 'https://retro.dogu.im/' });
			expect(out).toBe('failed');
			expect(leave).not.toHaveBeenCalled();
			expect(tab).toBeNull();
		});
	}
});

describe('finishKakaoLogin: 돌아온 주소 처리', () => {
	const params = (q: string) => kakao.readKakaoParams(new URL(`https://retro.dogu.im/auth/kakao?${q}`));

	it('취소(error=access_denied): 서버에 보내지 않고 시작한 곳 + 시트(문장 없음)', async () => {
		tab = HANG;
		const info = await kakao.peekKakaoReturn();
		const out = await kakao.finishKakaoLogin(params('error=access_denied&error_description=User%20denied%20access&state=s'), info);
		expect(out).toEqual({ kind: 'cancelled', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' } });
		expect(loginCalls()).toEqual([]);
		expect(tab).toBeNull();
	});

	it('카카오 쪽 실패(그 밖의 error)와 code·state 빠짐: 보내지 않고 카카오 실패 문장', async () => {
		for (const q of ['error=server_error&state=s', 'state=s', 'code=c']) {
			tab = HANG;
			const out = await kakao.finishKakaoLogin(params(q), await kakao.peekKakaoReturn());
			expect(out.kind, q).toBe('failed');
		}
		expect(loginCalls()).toEqual([]);
	});

	for (const [status, error] of [
		[400, 'invalid_state'],
		[400, 'invalid_code'],
		[403, 'forbidden'],
		[503, 'unavailable']
	] as const) {
		it(`${status} ${error}: 카카오 실패 문장, 시작한 곳으로`, async () => {
			tab = HANG;
			replies['POST /auth/kakao/login'] = () => res(status, { error });
			const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
			expect(out).toMatchObject({ kind: 'failed', to: '/i/7K3M-Q9TD' });
			expect(loginCalls()).toEqual([{ method: 'POST', path: '/auth/kakao/login', body: { code: 'c1', state: 's1' } }]);
			expect(auth.status).toBe('out');
		});
	}

	it('invalid_state + 탭 저장소에 돌아갈 곳이 없음(다른 브라우저로 돌아옴): 웹 첫 주소', async () => {
		replies['POST /auth/kakao/login'] = () => res(400, { error: 'invalid_state' });
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out).toEqual({ kind: 'failed', to: '/', action: { kind: 'login' } });
	});

	it('성공, 새 카카오 계정: 로그인 상태가 되고 닉네임 짓기부터(nickname false)', async () => {
		tab = HANG;
		replies['POST /auth/kakao/login'] = () =>
			res(200, { expires_at: '2027-01-08T00:00:00Z', user: KAKAO_USER, is_new_user: true, token: 'no' });
		replies['GET /me/profile'] = () => res(200, { nickname: null, icon: null });
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out).toEqual({ kind: 'in', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' }, nickname: false });
		expect(auth.status).toBe('in');
		expect(auth.loginMethod).toBe('kakao');
		expect(auth.maskedPhone).toBeNull();
		expect(notify).toHaveBeenCalledWith('login');
		expect(tab).toBeNull();
	});

	it('성공, 쓰던 카카오 계정(닉네임 있음): 하던 동작(남기기)으로', async () => {
		tab = HANG;
		replies['POST /auth/kakao/login'] = () =>
			res(200, { expires_at: '2027-01-08T00:00:00Z', user: KAKAO_USER, is_new_user: false });
		replies['GET /me/profile'] = () =>
			res(200, { nickname: '귤빛', icon: { skin: 1, hair_style: 1, hair_color: 1, headwear: 0, headwear_color: 0, accessory: 0, accessory_color: 0, outfit_color: 1, scarf_color: 1 } });
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out).toMatchObject({ kind: 'in', nickname: true });
		expect(kakao.takeKakaoHandoff('7K3M-Q9TD')).toBeNull(); // 넘기기는 routes가 setKakaoHandoff로 한다
		kakao.setKakaoHandoff(out);
		expect(kakao.takeKakaoHandoff('ZZZZ-ZZZZ')).toBeNull();
		expect(kakao.takeKakaoHandoff('7K3M-Q9TD')).toEqual(out);
		expect(kakao.takeKakaoHandoff('7K3M-Q9TD')).toBeNull();
	});

	it('시즌 만들기: 새 카카오 계정이면 nickname false, 결과는 웹 첫 주소만 꺼낸다(마당은 꺼내지 않음)', async () => {
		tab = { v: 1, action: 'create', from: '/' };
		replies['POST /auth/kakao/login'] = () =>
			res(200, { expires_at: '2027-01-08T00:00:00Z', user: KAKAO_USER, is_new_user: true });
		replies['GET /me/profile'] = () => res(200, { nickname: null, icon: null });
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out).toEqual({ kind: 'in', to: '/', action: { kind: 'create' }, nickname: false });
		kakao.setKakaoHandoff(out);
		expect(kakao.takeKakaoHandoff('7K3M-Q9TD')).toBeNull();
		expect(kakao.takeKakaoRootHandoff()).toEqual(out);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		expect(tab).toBeNull();
	});

	it('이미 로그인돼 있음(already): 웹 첫 주소는 받아서 비운다(할 일은 없다). 남기기 동작은 꺼내지 않는다', () => {
		const already = { kind: 'already', to: '/', action: { kind: 'create' } } as const;
		kakao.setKakaoHandoff(already);
		expect(kakao.takeKakaoRootHandoff()).toEqual(already);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		// 비워졌다: 다음 결과가 덮이지 않고 남은 것도 없다
		kakao.setKakaoHandoff({ kind: 'already', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' } });
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		const create = { kind: 'cancelled', to: '/', action: { kind: 'create' } } as const;
		kakao.setKakaoHandoff(create);
		expect(kakao.takeKakaoRootHandoff()).toEqual(create);
	});

	it('그냥 로그인 결과도 웹 첫 주소가 꺼낸다(#211). 계정 삭제 동작은 꺼내지 않는다', () => {
		const login = { kind: 'in', to: '/', action: { kind: 'login' }, nickname: true } as const;
		kakao.setKakaoHandoff(login);
		expect(kakao.takeKakaoRootHandoff()).toEqual(login);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		const del = { kind: 'failed', to: '/more/delete', action: { kind: 'account_delete' } } as const;
		kakao.setKakaoHandoff(del);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
	});

	it('마당에서 시작한 그냥 로그인(#262)은 웹 첫 주소가 건너뛰고, 시작한 곳이 같은 마당만 꺼낸다', () => {
		const fromYard = { kind: 'in', to: '/i/7K3M-Q9TD', action: { kind: 'login' }, nickname: true } as const;
		kakao.setKakaoHandoff(fromYard);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		expect(kakao.takeKakaoLoginHandoff('/i/ZZZZ-ZZZZ')).toBeNull();
		expect(kakao.takeKakaoLoginHandoff('/')).toBeNull();
		expect(kakao.takeKakaoLoginHandoff('/i/7K3M-Q9TD')).toEqual(fromYard);
		expect(kakao.takeKakaoLoginHandoff('/i/7K3M-Q9TD')).toBeNull();
		// 웹 첫 주소에서 시작한 그냥 로그인은 그대로 꺼낸다. 마당 쪽은 꺼내지 않는다
		const fromRoot = { kind: 'in', to: '/', action: { kind: 'login' }, nickname: true } as const;
		kakao.setKakaoHandoff(fromRoot);
		expect(kakao.takeKakaoLoginHandoff('/i/7K3M-Q9TD')).toBeNull();
		expect(kakao.takeKakaoRootHandoff()).toEqual(fromRoot);
		// 남기기 결과는 마당의 이 함수가 꺼내지 않는다
		kakao.setKakaoHandoff({ kind: 'failed', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' } });
		expect(kakao.takeKakaoLoginHandoff('/i/7K3M-Q9TD')).toBeNull();
	});

	it('남기기 결과는 웹 첫 주소가 꺼내지 않는다', () => {
		const hang = { kind: 'failed', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' } } as const;
		kakao.setKakaoHandoff(hang);
		expect(kakao.takeKakaoRootHandoff()).toBeNull();
		expect(kakao.takeKakaoHandoff('7K3M-Q9TD')).toEqual(hang);
	});

	it('이미 로그인돼 있음: 오류 문장 없이 시작한 곳, 서버에 다시 보내지 않는다', async () => {
		replies['GET /auth/me'] = () => res(200, { user: KAKAO_USER });
		replies['GET /me/profile'] = () => res(200, { nickname: null, icon: null });
		await recheckSession();
		tab = HANG;
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out).toEqual({ kind: 'already', to: '/i/7K3M-Q9TD', action: { kind: 'hang', code: '7K3M-Q9TD', questionId: 'q1' } });
		expect(loginCalls()).toEqual([]);
	});

	it('끊김: 카카오 실패 문장(자동 재시도 없음)', async () => {
		tab = HANG;
		client.request = (method, path, options = {}) => {
			calls.push({ method, path, body: options.body });
			if (path === '/auth/kakao/login') return Promise.reject(new TypeError('offline'));
			const r = replies[`${method} ${path}`];
			return Promise.resolve(r ? r() : res(500));
		};
		const out = await kakao.finishKakaoLogin(params('code=c1&state=s1'), await kakao.peekKakaoReturn());
		expect(out.kind).toBe('failed');
		expect(loginCalls()).toHaveLength(1);
	});
});
