// 로그아웃 시간 제한(#414, #399): 20초 안에 응답이 없으면 'failed'다. 시트에 머물고 로컬 상태를 지우지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.js', () => ({ send: sendMock, clearLists: vi.fn() }));
vi.mock('./session', () => ({ startSession: () => Promise.resolve({}) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ session: { notify: vi.fn() } }) }));
vi.mock('./events', () => ({ emitLogin: vi.fn(), emitLogout: vi.fn() }));

import { LOGOUT_TIMEOUT_MS, logout } from './state.svelte';

/** 신호가 끊기면 AbortError로 거절하는, 응답이 오지 않는 send */
function hang(_api: unknown, _method: string, _path: string, opts: { signal: AbortSignal }): Promise<never> {
	return new Promise((_, reject) => {
		opts.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
	});
}

describe('logout 시간 제한', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		sendMock.mockReset();
	});

	it('timeout_20s_is_failed', async () => {
		sendMock.mockImplementation(hang);
		const result = logout();
		await vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS - 1);
		let settled = false;
		void result.then(() => (settled = true));
		await vi.advanceTimersByTimeAsync(0);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await expect(result).resolves.toBe('failed');
	});

	it('timeout_is_20_seconds', () => {
		expect(LOGOUT_TIMEOUT_MS).toBe(20_000);
	});

	it('network_error_is_offline_not_failed', async () => {
		sendMock.mockResolvedValue({ ok: false, status: 0 });
		await expect(logout()).resolves.toBe('offline');
	});
});
