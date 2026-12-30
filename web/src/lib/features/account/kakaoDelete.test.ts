// 카카오 계정의 계정 삭제 다시 확인 돌아온 주소 처리(flows 12절 "카카오 계정의 다시 확인", 계약 accounts-delete "POST /me/delete/kakao").
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, ApiResponse } from '#lib/api/index.js';
import type { KakaoReturn } from '#lib/platform/index.js';

type Call = { method: string; path: string; body: unknown };
const calls: Call[] = [];
let replies: Record<string, () => ApiResponse> = {};
const res = (status: number, data: unknown = null): ApiResponse => ({
	status,
	ok: status >= 200 && status < 300,
	headers: new Headers(),
	data
});
const client: ApiClient = {
	request: (method, path, options = {}) => {
		calls.push({ method, path, body: options.body });
		const r = replies[`${method} ${path}`];
		return Promise.resolve(r ? r() : res(500, { error: 'unexpected' }));
	}
};

let tab: KakaoReturn | null = null;
/** 보내기 직전 탭 저장소에 둔 값(보냄 표시를 본다) */
let tabAtSend: KakaoReturn | null = null;
const notify = vi.fn();
const platform = {
	tab: {
		get: () => Promise.resolve(tab),
		set: (_k: string, v: KakaoReturn) => Promise.resolve(void (tab = v)),
		remove: () => Promise.resolve(void (tab = null))
	},
	session: { notify, onChange: () => () => {} }
};

vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve(platform) }));
vi.mock('../auth/session', () => ({ startSession: () => Promise.resolve(client) }));

const authMod = await import('#lib/features/auth/index.js');
const { finishKakaoDelete } = await import('./kakaoDelete');
const { setAccountSource, setUnauthorizedHandler } = await import('#lib/api/index.js');

const DELETE: KakaoReturn = { v: 1, action: 'account_delete', from: '/more/delete', account: 'u-1' };
const KAKAO_USER = { id: 'u-1', phone: null, login_method: 'kakao' };
const params = (q: string) => authMod.readKakaoParams(new URL(`https://retro.dogu.im/auth/kakao?${q}`));
const deleteCalls = () => calls.filter((c) => c.path === '/me/delete/kakao');

beforeEach(async () => {
	// 세션 시작(`startSession`)이 거는 계정 읽기를 이 시험이 대신 건다
	setAccountSource(authMod.knownAccount, authMod.settleKnownAccount);
	setUnauthorizedHandler(() => {
		authMod.markLoggedOut(true);
		return true;
	});
	calls.length = 0;
	replies = {
		'GET /auth/me': () => res(200, { user: KAKAO_USER }),
		'GET /me/profile': () => res(200, { nickname: null, icon: null })
	};
	tab = DELETE;
	tabAtSend = null;
	notify.mockClear();
	await authMod.recheckSession();
	calls.length = 0;
});

function replyDelete(r: () => ApiResponse) {
	replies['POST /me/delete/kakao'] = () => {
		tabAtSend = tab;
		return r();
	};
}

describe('finishKakaoDelete', () => {
	it('응답을 못 받음: 미리 보기 + 실패 줄, "보냄" 기록은 남는다(새로고침 뒤 /auth/me로 가린다)', async () => {
		replyDelete(() => {
			throw new TypeError('Failed to fetch');
		});
		const out = await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'back', to: '/more/delete', line: 'failed' });
		expect(tab).toEqual({ v: 1, action: 'account_delete', from: '/more/delete', sent: true });
	});

	it('같은 카카오 계정(204): 지워졌다 → 로그아웃 상태로 웹 첫 주소, 다른 탭에 알림', async () => {
		replyDelete(() => res(204));
		const out = await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'deleted', to: '/' });
		expect(deleteCalls()).toEqual([{ method: 'POST', path: '/me/delete/kakao', body: { code: 'c1', state: 's1' } }]);
		// 보내는 순간 계정 id는 이미 지웠다(#755)
		expect(tabAtSend).toEqual({ v: 1, action: 'account_delete', from: '/more/delete', sent: true });
		expect(authMod.auth.status).toBe('out');
		expect(notify).toHaveBeenCalledWith('logout');
		expect(tab).toBeNull();
	});

	it('다른 카카오 계정(400 kakao_mismatch): 미리 보기 + 그 문장, 세션 그대로', async () => {
		replyDelete(() => res(400, { error: 'kakao_mismatch' }));
		const out = await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'back', to: '/more/delete', line: 'mismatch' });
		expect(authMod.auth.status).toBe('in');
	});

	for (const [status, error] of [
		[400, 'invalid_state'],
		[400, 'invalid_code'],
		[403, 'forbidden'],
		[503, 'unavailable']
	] as const) {
		it(`${status} ${error}: 미리 보기 + "아직 아무것도 지워지지 않았어요."`, async () => {
			replyDelete(() => res(status, { error }));
			const out = await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn());
			expect(out).toEqual({ kind: 'back', to: '/more/delete', line: 'failed' });
		});
	}

	it('취소(access_denied): 보내지 않고 미리 보기, 문장 없음', async () => {
		const out = await finishKakaoDelete(params('error=access_denied&state=s1'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'back', to: '/more/delete', line: null });
		expect(deleteCalls()).toEqual([]);
	});

	it('카카오 쪽 실패·값 빠짐: 보내지 않고 같은 실패 문장', async () => {
		const out = await finishKakaoDelete(params('error=server_error'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'back', to: '/more/delete', line: 'failed' });
		expect(deleteCalls()).toEqual([]);
	});

	it('401(이미 지워짐·세션 끝): 웹 첫 주소', async () => {
		replyDelete(() => res(401, { error: 'unauthorized' }));
		const out = await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn());
		expect(out).toEqual({ kind: 'gone', to: '/', afterSent: false });
		expect(authMod.auth.status).toBe('out');
	});

	it('이미 보냄(새로고침·다시 열기): 다시 보내지 않는다. 세션이 있으면 미리 보기(문장 없음), 없으면 웹 첫 주소', async () => {
		tab = { ...DELETE, sent: true };
		expect(await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn())).toEqual({
			kind: 'back',
			to: '/more/delete',
			line: null
		});
		replies['GET /auth/me'] = () => res(401, { error: 'unauthorized' });
		authMod.markLoggedOut();
		await authMod.recheckSession();
		tab = { ...DELETE, sent: true };
		expect(await finishKakaoDelete(params(''), await authMod.peekKakaoReturn())).toEqual({ kind: 'gone', to: '/', afterSent: true });
		expect(deleteCalls()).toEqual([]);
	});

	for (const [name, reply] of [
		['끊김(status 0)', () => res(0)],
		['503', () => res(503, { error: 'unavailable' })],
		['500', () => res(500, { error: 'internal' })]
	] as const) {
		it(`이미 보냄 × GET /auth/me ${name}: 지워졌는지 모른다 → 미리 보기 + 실패 문장(토스트 없음), 다시 보내지 않음`, async () => {
			replies['GET /auth/me'] = reply;
			tab = { ...DELETE, sent: true };
			expect(await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn())).toEqual({
				kind: 'back',
				to: '/more/delete',
				line: 'failed'
			});
			expect(deleteCalls()).toEqual([]);
			expect(tab).toBeNull();
		});
	}

	it('이미 보냄 × GET /auth/me 401만 지워짐으로 본다(끝 토스트)', async () => {
		replies['GET /auth/me'] = () => res(401, { error: 'unauthorized' });
		tab = { ...DELETE, sent: true };
		expect(await finishKakaoDelete(params('code=c1&state=s1'), await authMod.peekKakaoReturn())).toEqual({
			kind: 'gone',
			to: '/',
			afterSent: true
		});
		expect(authMod.auth.status).toBe('out');
	});
});

describe('계정 삭제: 떠나기 전 계정(#755)', () => {
	it('돌아온 값에 계정이 없으면 보내지 않고 미리 보기로 돌아간다', async () => {
		const out = await finishKakaoDelete(params('code=c1&state=s1'), {
			action: { kind: 'account_delete' },
			from: '/more/delete',
			sent: false,
			account: null
		});
		expect(out).toEqual({ kind: 'back', to: '/more/delete', line: 'failed' });
	});
});
