// #548: 카카오 데모는 전체 페이지 이동이 두 번이다(`/` → /dev/kakao → /auth/kakao).
// 넘겨 둔 모의 세션·state가 /dev/kakao 로드에서 지워지면 /auth/kakao의 login이 늘 400 invalid_state다.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';
import { restoreCarried, state } from './state';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

let tab: { get: (k: string) => string | null; set: (k: string, v: string) => void };

/** 탭 저장소와 현재 주소 흉내 */
function fakeTab() {
	const map = new Map<string, string>();
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
		removeItem: (k: string) => void map.delete(k)
	});
	tab = { get: (k: string) => map.get(k) ?? null, set: (k: string, v: string) => void map.set(k, v) };
	return (pathname: string) => vi.stubGlobal('location', { origin: 'http://localhost:5173', pathname });
}

/** 전체 페이지 이동: 메모리 상태는 사라지고, 모의 API가 켜지며 restoreCarried가 돈다 */
function fullPageLoad() {
	state.kakaoState = null;
	state.loggedIn = false;
	restoreCarried();
}

afterEach(() => vi.unstubAllGlobals());

describe('카카오 데모의 전체 페이지 이동 둘(#548)', () => {
	const api = createApiClient({
		baseUrl: API_BASE_URL,
		transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
	});

	it.each(['mock-new', 'mock-known'])('start 뒤 /dev/kakao, /auth/kakao를 거쳐도 %s로 로그인된다', async (code) => {
		const at = fakeTab();
		at('/');
		const start = await api.request('POST', '/auth/kakao/start', { body: { purpose: 'login' } });
		const st = new URL((start.data as { authorize_url: string }).authorize_url).searchParams.get('state') ?? '';
		at('/dev/kakao');
		fullPageLoad();
		at('/auth/kakao');
		fullPageLoad();
		const res = await api.request('POST', '/auth/kakao/login', { body: { code, state: st } });
		expect(res.status).toBe(200);
		expect((await api.request('GET', '/auth/me')).status).toBe(200);
	});

	it('/auth/kakao에서 되살린 뒤에는 넘겨 둔 것이 없다(다음 로드는 로그인 전)', () => {
		const at = fakeTab();
		at('/');
		state.kakaoState = { state: 's1', purpose: 'login' };
		tab.set('mock:kakao', JSON.stringify({ loggedIn: true, kakaoState: state.kakaoState }));
		at('/auth/kakao');
		fullPageLoad();
		expect(tab.get('mock:kakao')).toBeNull();
		fullPageLoad();
		expect(state.loggedIn).toBe(false);
	});
});
