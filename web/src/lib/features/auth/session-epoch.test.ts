// 세션 세대(sessionEpoch): 새 세션이 생길 때만 오르고, 로그아웃(setOut)에서는 오르지 않는다. 한마디 401이 읽는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.js', () => ({ send: sendMock, clearLists: vi.fn() }));
vi.mock('./session', () => ({ startSession: () => Promise.resolve({}) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ session: { notify: vi.fn() } }) }));
vi.mock('./events', () => ({ emitLogin: vi.fn(), emitLogout: vi.fn() }));

import { markLoggedIn, markLoggedOut, recheckSession, sessionEpoch } from './state.svelte';

const user = (id: string) => ({ id, login_method: 'kakao', phone: null });
const meAs = (id: string) =>
	sendMock.mockImplementation((_a: unknown, _m: string, path: string) =>
		Promise.resolve(
			path === '/auth/me'
				? { ok: true, status: 200, data: { user: user(id) } }
				: { ok: true, status: 200, data: { nickname: null, icon: null } }
		)
	);

describe('sessionEpoch', () => {
	beforeEach(() => sendMock.mockReset());

	it('로그아웃 처리(markLoggedOut)에서는 오르지 않는다', () => {
		const before = sessionEpoch();
		markLoggedOut();
		expect(sessionEpoch()).toBe(before);
	});

	it('로그인(markLoggedIn)하면 오른다', async () => {
		meAs('u1');
		const before = sessionEpoch();
		await markLoggedIn(user('u1') as never);
		expect(sessionEpoch()).toBe(before + 1);
	});

	it('다시 확인에서 같은 계정이면 오르지 않고 다른 계정이면 오른다', async () => {
		meAs('u1');
		await recheckSession();
		const same = sessionEpoch();
		await recheckSession();
		expect(sessionEpoch()).toBe(same);
		meAs('u2');
		await recheckSession();
		expect(sessionEpoch()).toBe(same + 1);
	});

	it('다른 탭 로그아웃 뒤 다른 계정으로 로그인한 것을 확인하면 오른다', async () => {
		meAs('u2');
		await recheckSession();
		markLoggedOut();
		const before = sessionEpoch();
		meAs('u3');
		await recheckSession();
		expect(sessionEpoch()).toBe(before + 1);
	});
});
