// 고치던 글(#479)은 새 답 쓰던 글과 다른 칸이고, 기기 저장소가 받는 키 모양(draft:{a}:{b})을 지킨다.
import { describe, expect, it, vi } from 'vitest';
import { createDraftStore, draftExpired } from './draft';
import type { LifecycleAdapter, StorageAdapter, StorageKey } from '#lib/platform/index.js';

const ALLOWED = /^(draft:[^:]+:[^:]+|seen:[^:]+|iconDraft)$/;

function fakeStorage() {
	const map = new Map<string, unknown>();
	const storage: StorageAdapter = {
		// eslint-disable-next-line @typescript-eslint/require-await -- 어댑터 인터페이스가 비동기다
		async get(key: StorageKey) {
			return (map.get(key) ?? null) as never;
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다
		async set(key: StorageKey, value: unknown) {
			if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
			map.set(key, value);
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다
		async remove(key: StorageKey) {
			map.delete(key);
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다
		async keys(prefix: 'draft:' | 'seen:') {
			return [...map.keys()].filter((k) => k.startsWith(prefix)) as StorageKey[];
		}
	};
	return { map, storage };
}
const lifecycle: LifecycleAdapter = { onHide: () => () => undefined };

describe('고치던 글 저장(#479)', () => {
	it('새 답 쓰던 글과 다른 칸에 저장하고, 서로 덮지도 지우지도 않는다', async () => {
		const { map, storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		const at = { code: 'ABCD-EFGH', questionId: 'q1' };
		store.edit({ ...at, body: '로그인 전에 쓴 글', ownerUserId: null, baseAnswerId: null });
		store.edit({ ...at, edit: true, body: '고치던 글', ownerUserId: 'u', baseAnswerId: 'a1' });
		await store.flush();
		expect([...map.keys()].sort()).toEqual(['draft:ABCD-EFGH:q1', 'draft:ABCD-EFGH:q1~edit']);
		expect((await store.load(at))?.body).toBe('로그인 전에 쓴 글');
		expect((await store.load({ ...at, edit: true }))?.body).toBe('고치던 글');
		await store.discard({ ...at, edit: true });
		expect(await store.load({ ...at, edit: true })).toBeNull();
		expect((await store.load(at))?.body).toBe('로그인 전에 쓴 글');
		store.dispose();
	});
});

describe('임시 저장된 글(#458)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('adopt는 로그인 전에 쓴 글에 계정을 붙이고, 고친 때는 그대로 둔다(30일을 다시 세지 않는다)', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: '로그인 전에 쓴 글', ownerUserId: null, baseAnswerId: null });
		await store.flush();
		const before = await store.load(at);
		// 쓴 때와 계정을 붙이는 때 사이에 시계를 옮긴다(같은 밀리초면 updatedAt을 바꿔도 모른다)
		vi.setSystemTime(new Date('2026-12-05T00:00:00Z'));
		await store.adopt(at, 'u1');
		vi.useRealTimers();
		const after = await store.load(at);
		expect(after?.ownerUserId).toBe('u1');
		expect(after?.updatedAt).toBe(before?.updatedAt);
		expect(after?.body).toBe('로그인 전에 쓴 글');
		store.dispose();
	});

	it('adopt는 글이 없으면 아무것도 만들지 않는다', async () => {
		const { map, storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		await store.adopt(at, 'u1');
		expect(map.size).toBe(0);
		store.dispose();
	});

	it('불러온 고치기의 불러옴 표시는 고치던 글 저장분에만 적힌다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, edit: true, body: '불러온 글', ownerUserId: 'u1', baseAnswerId: 'a1', loaded: true });
		store.edit({ ...at, body: '임시 저장된 글', ownerUserId: 'u1', baseAnswerId: null });
		await store.flush();
		expect((await store.load({ ...at, edit: true }))?.loaded).toBe(true);
		expect((await store.load(at))?.loaded).toBeUndefined();
		store.dispose();
	});

	it('30일이 지나면(마지막으로 고친 때부터) 지난 글이다', () => {
		const day = 86_400_000;
		const base = { v: 1 as const, body: 'x', ownerUserId: null, baseAnswerId: null };
		const t0 = Date.parse('2026-12-01T00:00:00Z');
		const d = { ...base, updatedAt: new Date(t0).toISOString() };
		expect(draftExpired(d, t0 + 30 * day - 3_600_000)).toBe(false);
		expect(draftExpired(d, t0 + 30 * day + 5 * 60_000)).toBe(true);
	});
});
