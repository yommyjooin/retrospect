// 시즌 요약 → 화면 모델(loadViewer)의 viewer.reveal_seen, 연출 본 기록 markRevealSeen(계약 answers #76 3덩어리, #190, new AccountBinding('u-1')).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountBinding, setAccountSource, type ApiClient, type ApiResponse } from '#lib/api/index.js';

const calls: { method: string; path: string; params: unknown }[] = [];
let reply: () => ApiResponse = () => res(200, {});

function res(status: number, data: unknown): ApiResponse {
	return { status, ok: status >= 200 && status < 300, headers: new Headers(), data };
}

const client: ApiClient = {
	request: (method, path, options = {}) => {
		calls.push({ method, path, params: options.params });
		return Promise.resolve(reply());
	}
};

vi.mock('#lib/features/auth/index.js', async (orig) => ({
	...(await orig<object>()),
	startSession: () => Promise.resolve(client)
}));

const { loadViewer, markRevealSeen } = await import('./invite');

const SEASON = {
	invite_code: '7K3M-Q9TD',
	title: '우리들의 크리스마스',
	theme: null,
	object_type: 'tree',
	reveal_at: '2026-12-25T10:00:00+00:00',
	questions: [],
	people_count: 0,
	owner_nickname: null
};

function summary(viewer: { is_owner: boolean; is_participant: boolean; reveal_seen: boolean }) {
	return { season: SEASON, viewer, summary: null };
}

beforeEach(() => {
	setAccountSource(() => 'u-1', () => Promise.resolve({ kind: 'id', id: 'u-1' }));
	calls.length = 0;
});

describe('loadViewer: viewer.reveal_seen', () => {
	it('서버가 준 reveal_seen을 revealSeen으로 읽는다', async () => {
		reply = () => res(200, summary({ is_owner: false, is_participant: true, reveal_seen: true }));
		const seen = await loadViewer('7K3M-Q9TD');
		expect(seen).toMatchObject({ kind: 'ok', value: { revealSeen: true, isParticipant: true } });
		reply = () => res(200, summary({ is_owner: false, is_participant: true, reveal_seen: false }));
		expect(await loadViewer('7K3M-Q9TD')).toMatchObject({ kind: 'ok', value: { revealSeen: false } });
	});

	it('볼 수 없는 계정(summary null)이어도 기록은 따로 읽는다(답을 모두 지워도 남음)', async () => {
		reply = () => res(200, summary({ is_owner: false, is_participant: false, reveal_seen: true }));
		expect(await loadViewer('7K3M-Q9TD')).toMatchObject({
			kind: 'ok',
			value: { revealSeen: true, isParticipant: false, participants: [] }
		});
	});
});

describe('markRevealSeen', () => {
	it('세션 클라이언트로 POST /invites/{code}/reveal-seen를 보낸다', async () => {
		reply = () => res(201, { reveal_seen_at: '2026-12-25T10:00:00+00:00' });
		expect(await markRevealSeen('7K3M-Q9TD', new AccountBinding('u-1'))).toEqual({ ok: true, seenAt: '2026-12-25T10:00:00+00:00' });
		expect(calls).toEqual([{ method: 'POST', path: '/invites/{code}/reveal-seen', params: { code: '7K3M-Q9TD' } }]);
	});

	it('공개 전 409는 not_revealed', async () => {
		reply = () => res(409, { error: 'not_revealed' });
		expect(await markRevealSeen('7K3M-Q9TD', new AccountBinding('u-1'))).toEqual({ ok: false, reason: 'not_revealed' });
	});
});
