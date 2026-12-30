// 연출 본 기록 호출(계약 answers POST /invites/{code}/reveal-seen): 201·200은 같은 결과, 409·403은 오류 결과.
import { beforeEach, describe, expect, it } from 'vitest';
import { AccountBinding, setAccountSource } from './account';
import type { ApiClient, ApiResponse } from './client';
import { recordRevealSeen } from './reveal-seen';

const calls: { method: string; path: string; params: unknown; body: unknown }[] = [];
let reply: () => ApiResponse | Promise<ApiResponse> = () => res(201, {});

function res(status: number, data: unknown): ApiResponse {
	return { status, ok: status >= 200 && status < 300, headers: new Headers(), data };
}

const client: ApiClient = {
	request: (method, path, options = {}) => {
		calls.push({ method, path, params: options.params, body: options.body });
		return Promise.resolve(reply());
	}
};

beforeEach(() => {
	setAccountSource(() => 'u-1', () => Promise.resolve({ kind: 'id', id: 'u-1' }));
	calls.length = 0;
});

describe('recordRevealSeen', () => {
	it('POST /invites/{code}/reveal-seen를 본문 없이 보낸다', async () => {
		reply = () => res(201, { reveal_seen_at: '2026-12-25T10:00:00+00:00' });
		await recordRevealSeen(client, '7K3M-Q9TD', new AccountBinding('u-1'));
		expect(calls).toEqual([
			{ method: 'POST', path: '/invites/{code}/reveal-seen', params: { code: '7K3M-Q9TD' }, body: undefined }
		]);
	});

	it('201과 200은 같은 결과(처음 기록한 시각)다', async () => {
		const at = '2026-12-25T10:00:00+00:00';
		reply = () => res(201, { reveal_seen_at: at });
		const first = await recordRevealSeen(client, '7K3M-Q9TD', new AccountBinding('u-1'));
		reply = () => res(200, { reveal_seen_at: at });
		const again = await recordRevealSeen(client, '7K3M-Q9TD', new AccountBinding('u-1'));
		expect(first).toEqual({ ok: true, seenAt: at });
		expect(again).toEqual(first);
	});

	const cases: [number, unknown, string][] = [
		[409, { error: 'not_revealed' }, 'not_revealed'],
		[403, { error: 'not_participant' }, 'not_participant'],
		[403, { error: 'forbidden' }, 'failed'],
		[401, { error: 'unauthorized' }, 'unauthorized'],
		[404, { error: 'not_found' }, 'not_found'],
		[503, { error: 'unavailable' }, 'failed'],
		[409, { error: 'other' }, 'failed']
	];
	for (const [status, data, reason] of cases) {
		it(`${status} ${JSON.stringify(data)} → ${reason}`, async () => {
			reply = () => res(status, data);
			expect(await recordRevealSeen(client, '7K3M-Q9TD', new AccountBinding('u-1'))).toEqual({ ok: false, reason });
		});
	}

	it('끊김은 failed다(던지지 않는다)', async () => {
		reply = () => Promise.reject(new TypeError('Failed to fetch'));
		expect(await recordRevealSeen(client, '7K3M-Q9TD', new AccountBinding('u-1'))).toEqual({ ok: false, reason: 'failed' });
	});
});
