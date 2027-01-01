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

describe('이 문서에서 쓴 글 표시(#454)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1', edit: true };
	const write = (store: ReturnType<typeof createDraftStore>) =>
		store.edit({ ...at, body: '고치던 글', ownerUserId: 'u', baseAnswerId: 'a1' });

	it('적거나 채우면 있고, 지우거나 모두 지우면 없다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		expect(store.writtenHere(at)).toBe(false);
		write(store);
		expect(store.writtenHere(at)).toBe(true);
		await store.discardSent(at, ['고치던 글'], 'a1');
		expect(store.writtenHere(at)).toBe(false);
		store.markHere(at);
		await store.discard(at);
		expect(store.writtenHere(at)).toBe(false);
		store.markHere(at);
		await store.clearAll();
		expect(store.writtenHere(at)).toBe(false);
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

describe('로그인 때 다른 계정의 글(#757)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('다른 계정의 글만 지우고 그 자리를 메모리에 적는다. 주인 없는 글은 남는다', async () => {
		const { map, storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: '앞 계정의 글', ownerUserId: 'A', baseAnswerId: null });
		store.edit({ ...at, questionId: 'q2', body: '로그인 전 글', ownerUserId: null, baseAnswerId: null });
		await store.flush();
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
		expect(await store.droppedByLogin({ ...at, questionId: 'q2' })).toBe(false);
		expect([...map.keys()]).toEqual(['draft:ABCD-EFGH:q2']);
	});

	it('같은 계정이 로그인하면 지우지 않는다. 그 자리에 다시 쓰면 지운 자리가 아니다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		await store.onLogin('A');
		expect(await store.droppedByLogin(at)).toBe(false);
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
		store.edit({ ...at, body: 'B가 쓴 글', ownerUserId: 'B', baseAnswerId: null });
		expect(await store.droppedByLogin(at)).toBe(false);
	});

	it('세션이 끝난 뒤(계정 없음) 이어 쓴 글은 처음 쓴 계정의 글로 남는다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		store.edit({ ...at, body: 'A의 글 이어 씀', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBe('A');
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
	});
});

describe('새로고침 뒤 이어 쓴 글의 주인(#757)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	async function stored(owner: string | null) {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: 'A의 글', ownerUserId: owner, baseAnswerId: null });
		await first.flush();
		first.dispose();
		// 새로고침: 메모리가 비고 기기 저장만 남는다
		return { fake, store: createDraftStore({ storage: fake.storage, lifecycle }) };
	}

	it('불러온 글을 계정 없이 이어 써도 저장된 글의 주인을 잇는다', async () => {
		const { store } = await stored('A');
		await store.load(at);
		store.edit({ ...at, body: '이어 씀', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBe('A');
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
	});

	it('기기에서 불러온 글의 주인은 다른 계정이 이어 써도 그대로다(#755)', async () => {
		const { store } = await stored('A');
		await store.load(at);
		store.edit({ ...at, body: '이어 씀', ownerUserId: 'B', baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBe('A');
	});

	it('주인 없는 글은 이어 쓴 계정의 것이고, 비운 뒤 새로 쓰면 새로 쓴 계정의 것이다', async () => {
		const none = await stored(null);
		await none.store.load(at);
		none.store.edit({ ...at, body: '이어 씀', ownerUserId: 'B', baseAnswerId: null });
		expect((await none.store.load(at))?.ownerUserId).toBe('B');
		const { store } = await stored('A');
		await store.load(at);
		store.edit({ ...at, body: '', ownerUserId: 'B', baseAnswerId: null });
		store.edit({ ...at, body: '새 글', ownerUserId: 'B', baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBe('B');
	});

	it('글을 지우면 주인도 잊는다. 주인 없던 글은 계속 주인이 없다', async () => {
		const { store } = await stored('A');
		await store.load(at);
		await store.discard(at);
		store.edit({ ...at, body: '새 글', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBeNull();
		const none = await stored(null);
		await none.store.load(at);
		none.store.edit({ ...at, body: '이어 씀', ownerUserId: null, baseAnswerId: null });
		expect((await none.store.load(at))?.ownerUserId).toBeNull();
	});

	it('기기 저장을 읽지 못하면 지금과 같다(주인 없음)', async () => {
		const { storage } = fakeStorage();
		const broken: typeof storage = { ...storage, get: () => Promise.reject(new Error('read')) };
		const store = createDraftStore({ storage: broken, lifecycle });
		expect(await store.load(at)).toBeNull();
		store.edit({ ...at, body: '쓴 글', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBeNull();
	});
});

describe('기기 저장이 말을 안 들을 때(#757)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('keys가 거절돼도 onLogin은 던지지 않고, 메모리에서 안 사실로 답한다', async () => {
		const fake = fakeStorage();
		const broken: StorageAdapter = { ...fake.storage, keys: () => Promise.reject(new Error('keys')) };
		const store = createDraftStore({ storage: broken, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		await expect(store.onLogin('B')).resolves.toBeUndefined();
		expect(await store.droppedByLogin(at)).toBe(true);
		expect(await store.droppedByLogin(at, { fromStorage: true })).toBe(true);
		expect(await store.droppedByLogin({ ...at, questionId: 'q9' }, { fromStorage: true })).toBe(false);
	});

	it('끝나지 않는 저장소여도 메모리에서 아는 글은 기다리지 않고 답한다', async () => {
		const fake = fakeStorage();
		const never = new Promise<never>(() => undefined);
		const hung: StorageAdapter = { ...fake.storage, keys: () => never };
		const store = createDraftStore({ storage: hung, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		void store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
		expect(await store.droppedByLogin({ ...at, questionId: 'q2' })).toBe(false);
	});

	it('불러온 글의 주인도 저장소를 기다리지 않고 안다', async () => {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		await first.flush();
		const hung: StorageAdapter = { ...fake.storage, keys: () => new Promise<never>(() => undefined) };
		const store = createDraftStore({ storage: hung, lifecycle });
		await store.load(at);
		void store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(true);
	});

	it('카카오로 돌아온 새 문서는 기기 저장을 읽은 결과를 기다린다', async () => {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		await first.flush();
		const store = createDraftStore({ storage: fake.storage, lifecycle });
		void store.onLogin('B');
		expect(await store.droppedByLogin(at, { fromStorage: true })).toBe(true);
		expect(fake.map.size).toBe(0);
	});
});

describe('글이 비면 주인도 잊는다(#757, PM 12-25)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('메모리의 글: 비운 뒤 로그인 전에 새로 쓴 글은 주인이 없다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		store.edit({ ...at, body: '', ownerUserId: null, baseAnswerId: null });
		store.edit({ ...at, body: '새 글', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBeNull();
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(false);
	});

	it('불러온 글: 비운 뒤 새로 쓴 글은 주인이 없다', async () => {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		await first.flush();
		const store = createDraftStore({ storage: fake.storage, lifecycle });
		await store.load(at);
		store.edit({ ...at, body: '   ', ownerUserId: null, baseAnswerId: null });
		store.edit({ ...at, body: '새 글', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBeNull();
	});

	it('로그인한 채 쓰면 그 계정이 주인이다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		store.edit({ ...at, body: '', ownerUserId: null, baseAnswerId: null });
		store.edit({ ...at, body: 'B의 글', ownerUserId: 'B', baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBe('B');
	});
});

describe('저장된 빈 글(#757)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('주인이 있는 빈 글이 저장돼 있어도 새로고침 뒤 새로 쓴 글은 주인이 없다', async () => {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		first.edit({ ...at, body: '', ownerUserId: 'A', baseAnswerId: null });
		await first.flush();
		const store = createDraftStore({ storage: fake.storage, lifecycle });
		await store.load(at);
		store.edit({ ...at, body: '로그인 전에 새로 쓴 글', ownerUserId: null, baseAnswerId: null });
		expect((await store.load(at))?.ownerUserId).toBeNull();
		await store.onLogin('B');
		expect(await store.droppedByLogin(at)).toBe(false);
	});

	it('빈 글은 다른 계정의 글로 치지 않는다(메모리·기기 저장 모두)', async () => {
		const fake = fakeStorage();
		const first = createDraftStore({ storage: fake.storage, lifecycle });
		first.edit({ ...at, body: '  ', ownerUserId: 'A', baseAnswerId: null });
		first.edit({ ...at, questionId: 'q2', body: '', ownerUserId: 'A', baseAnswerId: null });
		await first.flush();
		await first.onLogin('B');
		expect(await first.droppedByLogin(at)).toBe(false);
		const fresh = createDraftStore({ storage: fake.storage, lifecycle });
		await fresh.onLogin('B');
		expect(await fresh.droppedByLogin({ ...at, questionId: 'q2' }, { fromStorage: true })).toBe(false);
	});
});

describe('보내기 직전 견주기용 글의 주인(#754)', () => {
	const at = { code: 'ABCD-EFGH', questionId: 'q1' };

	it('계정이 붙은 글은 그 계정, 로그인 전 글은 null, 글이 없거나 비었으면 undefined', () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		expect(store.ownerOfDraft(at)).toBeUndefined();
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		expect(store.ownerOfDraft(at)).toBe('A');
		store.edit({ ...at, questionId: 'q2', body: '로그인 전 글', ownerUserId: null, baseAnswerId: null });
		expect(store.ownerOfDraft({ ...at, questionId: 'q2' })).toBeNull();
		store.edit({ ...at, questionId: 'q3', body: '  ', ownerUserId: 'A', baseAnswerId: null });
		expect(store.ownerOfDraft({ ...at, questionId: 'q3' })).toBeUndefined();
	});

	it('세션이 끝난 뒤 이어 쓴 글은 앞 주인 그대로다', async () => {
		const { storage } = fakeStorage();
		const store = createDraftStore({ storage, lifecycle });
		store.edit({ ...at, body: 'A의 글', ownerUserId: 'A', baseAnswerId: null });
		store.edit({ ...at, body: 'A의 글 이어 씀', ownerUserId: null, baseAnswerId: null });
		expect(store.ownerOfDraft(at)).toBe('A');
		await store.onLogin('B');
		expect(store.ownerOfDraft(at)).toBeUndefined();
	});
});
