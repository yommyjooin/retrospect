// 고치던 글(#479)은 새 답 쓰던 글과 다른 칸이고, 기기 저장소가 받는 키 모양(draft:{a}:{b})을 지킨다.
import { describe, expect, it } from 'vitest';
import { createDraftStore } from './draft';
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
