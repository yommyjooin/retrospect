// 로그인을 끈 것이 누른 쓰기인지(#755): 마당이 비켜설지 정한다. 도는 쓰기의 수가 아니라 끈 요청으로 정한다.
import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/api/index.js', () => ({ send: vi.fn(), clearLists: vi.fn() }));
vi.mock('./session', () => ({ startSession: () => Promise.resolve({}) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ session: { notify: vi.fn() } }) }));
vi.mock('./events', () => ({ emitLogin: vi.fn(), emitLogout: vi.fn() }));

import { auth, markLoggedOut } from './state.svelte';

describe('auth.outByAction', () => {
	it('읽기의 401이 먼저 끄면 거짓이고, 뒤에 온 쓰기의 401이 바꾸지 않는다', () => {
		markLoggedOut();
		markLoggedOut(true);
		expect(auth.outByAction).toBe(false);
	});

	it('쓰기의 401이 끄면 참이다', () => {
		auth.status = 'in';
		markLoggedOut(true);
		expect(auth.outByAction).toBe(true);
	});
});
