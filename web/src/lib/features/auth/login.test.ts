// 처음 짓기 요청(login.ts saveProfile·fetchIconCandidates): 본문 모양과 오류 매핑(계약 answers #76 2a).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountBinding, setAccountSource, type ApiClient, type ApiResponse, type IconWire } from '#lib/api/index.js';

const calls: { method: string; path: string; body: unknown }[] = [];
let reply: () => ApiResponse | Promise<ApiResponse> = () => res(201, {});

function res(status: number, data: unknown, headers: Record<string, string> = {}): ApiResponse {
	return { status, ok: status >= 200 && status < 300, headers: new Headers(headers), data };
}

const client: ApiClient = {
	request: (method, path, options = {}) => {
		calls.push({ method, path, body: options.body });
		return Promise.resolve(reply());
	}
};

vi.mock('./session', () => ({ startSession: () => Promise.resolve(client) }));

const { fetchIconCandidates, saveProfile, verifyCode } = await import('./login');

const ICON: IconWire = {
	skin: 1,
	hair_style: 1,
	hair_color: 1,
	headwear: 3,
	headwear_color: 2,
	accessory: 0,
	accessory_color: 0,
	outfit_color: 1,
	scarf_color: 4
};

beforeEach(() => {
	setAccountSource(() => 'u-1', () => Promise.resolve({ kind: 'id', id: 'u-1' }));
	calls.length = 0;
});

describe('verifyCode', () => {
	// 계약 auth "웹 세션": 웹 verify 200(WebLoginResult)은 본문에 token이 없다. 세션은 쿠키다.
	const WEB_LOGIN = {
		expires_at: '2027-01-05T00:00:00Z',
		user: { id: 'u-1', phone: '010-****-5678', login_method: 'phone' },
		is_new_user: true
	};

	it('token 없는 웹 응답으로 성공한다', async () => {
		reply = () => res(200, WEB_LOGIN);
		expect(await verifyCode('01012345678', '123456')).toEqual({
			kind: 'ok',
			user: { id: 'u-1', phone: '010-****-5678', login_method: 'phone' },
			isNewUser: true
		});
		expect(calls).toEqual([
			{ method: 'POST', path: '/auth/otp/verify', body: { phone: '01012345678', code: '123456' } }
		]);
	});

	it('본문에 token이 와도 결과에 싣지 않는다', async () => {
		reply = () => res(200, { ...WEB_LOGIN, is_new_user: false, token: 'should-not-leak' });
		const out = await verifyCode('01012345678', '123456');
		expect(out).toEqual({
			kind: 'ok',
			user: { id: 'u-1', phone: '010-****-5678', login_method: 'phone' },
			isNewUser: false
		});
		expect(JSON.stringify(out)).not.toContain('should-not-leak');
	});

	const cases: [number, string, string][] = [
		[400, 'invalid_code', 'invalid_code'],
		[400, 'invalid_phone', 'invalid_phone'],
		[403, 'forbidden', 'failed'],
		[503, 'unavailable', 'unavailable']
	];
	for (const [status, error, kind] of cases) {
		it(`${status} ${error} → ${kind}`, async () => {
			reply = () => res(status, { error });
			expect(await verifyCode('01012345678', '123456')).toEqual({ kind });
		});
	}
});

describe('saveProfile', () => {
	it('POST /me/profile 한 요청에 닉네임과 아이콘 9개 키만 보낸다', async () => {
		reply = () => res(201, { nickname: '지니', icon: ICON });
		const extra = { ...ICON, icon_key: '1.1.1.3.2.0.-.1' } as IconWire;
		expect(await saveProfile('지니', extra, new AccountBinding('u-1'))).toEqual({ kind: 'ok', nickname: '지니', icon: ICON, sentAt: 0 });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.method).toBe('POST');
		expect(calls[0]?.path).toBe('/me/profile');
		const body = calls[0]?.body as { nickname: string; icon: Record<string, number> };
		expect(body.nickname).toBe('지니');
		expect(body.icon).toEqual(ICON);
		expect(Object.keys(body.icon)).toHaveLength(9);
	});

	it('200(같은 값으로 이미 지음)도 성공이다', async () => {
		reply = () => res(200, { nickname: '지니', icon: ICON });
		expect(await saveProfile('지니', ICON, new AccountBinding('u-1'))).toMatchObject({ kind: 'ok' });
	});

	const cases: [number, string, string][] = [
		[409, 'nickname_taken', 'taken'],
		[400, 'invalid_nickname', 'invalid'],
		[400, 'invalid_body', 'invalid'],
		[409, 'icon_taken', 'icon_taken'],
		[400, 'invalid_icon', 'invalid_icon'],
		[409, 'profile_exists', 'exists'],
		[401, 'unauthorized', 'unauthorized'],
		[503, 'unavailable', 'failed'],
		[409, 'profile_required', 'failed']
	];
	for (const [status, error, kind] of cases) {
		it(`${status} ${error} → ${kind}`, async () => {
			reply = () => res(status, { error });
			expect(await saveProfile('지니', ICON, new AccountBinding('u-1'))).toEqual({ kind });
		});
	}

	it('끊김 → offline', async () => {
		reply = () => Promise.reject(new TypeError('Failed to fetch'));
		expect(await saveProfile('지니', ICON, new AccountBinding('u-1'))).toEqual({ kind: 'offline' });
	});
});

describe('fetchIconCandidates', () => {
	it('POST /me/icon-candidates의 후보를 그대로 준다', async () => {
		reply = () => res(200, { candidates: [ICON] });
		expect(await fetchIconCandidates(new AccountBinding('u-1'))).toEqual({ kind: 'ok', candidates: [ICON] });
		expect(calls[0]).toMatchObject({ method: 'POST', path: '/me/icon-candidates' });
	});

	it('429는 Retry-After 초, 없으면 기본값', async () => {
		reply = () => res(429, { error: 'too_many_requests' }, { 'Retry-After': '37' });
		expect(await fetchIconCandidates(new AccountBinding('u-1'))).toEqual({ kind: 'wait', seconds: 37 });
		reply = () => res(429, { error: 'too_many_requests' });
		expect(await fetchIconCandidates(new AccountBinding('u-1'))).toEqual({ kind: 'wait', seconds: 60 });
	});

	it('401 → unauthorized, 503 → failed', async () => {
		reply = () => res(401, { error: 'unauthorized' });
		expect(await fetchIconCandidates(new AccountBinding('u-1'))).toEqual({ kind: 'unauthorized' });
		reply = () => res(503, { error: 'unavailable' });
		expect(await fetchIconCandidates(new AccountBinding('u-1'))).toEqual({ kind: 'failed' });
	});
});
