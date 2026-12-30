// 쓰던 글(web-client-parts.md 2-1·2-2·2-3·2-5·2-6 1). 기기 저장은 platform.storage를 거친다.
// 가짜 저장소는 실제 웹 어댑터처럼 draft:*, seen:*, iconDraft 밖의 키를 거절한다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDraftStore } from '#lib/features/answer/draft.js';
import type { Draft, LifecycleAdapter, StorageAdapter, StorageKey } from '#lib/platform/index.js';

const ALLOWED = /^(draft:[^:]+:[^:]+|seen:[^:]+|iconDraft)$/;
const DAY = 86_400_000;

class FakeStorage implements StorageAdapter {
	readonly map = new Map<string, unknown>();
	failSet = false;
	sets: string[] = [];
	// eslint-disable-next-line @typescript-eslint/require-await -- 어댑터 인터페이스가 비동기다.
	async get(key: StorageKey) {
		if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
		return (this.map.get(key) ?? null) as never;
	}
	// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
	async set(key: StorageKey, value: unknown) {
		if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
		if (this.failSet) throw new DOMException('quota', 'QuotaExceededError');
		this.sets.push(key);
		this.map.set(key, structuredClone(value));
	}
	// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
	async remove(key: StorageKey) {
		if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
		this.map.delete(key);
	}
	// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
	async keys(prefix: 'draft:' | 'seen:') {
		return [...this.map.keys()].filter((k) => k.startsWith(prefix)) as StorageKey[];
	}
}

class FakeLifecycle implements LifecycleAdapter {
	listeners = new Set<() => void>();
	onHide(listener: () => void) {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	}
	hide() {
		for (const l of this.listeners) l();
	}
}

const NOW = new Date('2026-12-10T03:00:00.000Z');
let storage: FakeStorage;
let lifecycle: FakeLifecycle;

function draftOf(p: Partial<Draft>): Draft {
	return { v: 1, body: '글', updatedAt: NOW.toISOString(), ownerUserId: null, baseAnswerId: null, ...p };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
	vi.setSystemTime(NOW);
	storage = new FakeStorage();
	lifecycle = new FakeLifecycle();
	localStorage.clear();
	sessionStorage.clear();
});

afterEach(() => {
	vi.useRealTimers();
});

const KEY = 'draft:K7MQ-XP2R:q1';
const at = { code: 'K7MQ-XP2R', questionId: 'q1' };
const store = () => createDraftStore({ storage, lifecycle });

describe('저장 시점(2-3)', () => {
	it('saves 0.5 seconds after the text changes, not before', async () => {
		const s = store();
		s.edit({ ...at, body: '올해 처음 해 본 것', ownerUserId: null, baseAnswerId: null });
		await vi.advanceTimersByTimeAsync(499);
		expect(storage.map.has(KEY)).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(storage.map.get(KEY)).toMatchObject({ v: 1, body: '올해 처음 해 본 것' });
	});

	it('debounces: a new change restarts the 0.5 second wait and the last text wins', async () => {
		const s = store();
		s.edit({ ...at, body: '하나', ownerUserId: null, baseAnswerId: null });
		await vi.advanceTimersByTimeAsync(300);
		s.edit({ ...at, body: '하나 둘', ownerUserId: null, baseAnswerId: null });
		await vi.advanceTimersByTimeAsync(499);
		expect(storage.map.has(KEY)).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(storage.sets.filter((k) => k === KEY)).toHaveLength(1);
		expect(storage.map.get(KEY)).toMatchObject({ body: '하나 둘' });
	});

	it('saves right away when the screen hides (lifecycle.onHide), without waiting', async () => {
		const s = store();
		s.edit({ ...at, body: '탭을 닫기 직전', ownerUserId: null, baseAnswerId: null });
		lifecycle.hide();
		await vi.advanceTimersByTimeAsync(0);
		expect(storage.map.get(KEY)).toMatchObject({ body: '탭을 닫기 직전' });
	});

	it('flush saves right away (before opening the login sheet)', async () => {
		const s = store();
		s.edit({ ...at, body: '걸기 직전', ownerUserId: null, baseAnswerId: null });
		await s.flush();
		expect(storage.map.get(KEY)).toMatchObject({ body: '걸기 직전' });
	});

	it('stores exactly the Draft shape under draft:{code}:{questionId}', async () => {
		const s = store();
		s.edit({ ...at, body: '본문', ownerUserId: 'u1', baseAnswerId: 'a9' });
		await s.flush();
		expect([...storage.map.keys()]).toEqual([KEY]);
		expect(storage.map.get(KEY)).toEqual({
			v: 1,
			body: '본문',
			updatedAt: NOW.toISOString(),
			ownerUserId: 'u1',
			baseAnswerId: 'a9'
		});
	});

	it('does not touch localStorage or sessionStorage directly', async () => {
		const s = store();
		s.edit({ ...at, body: '본문', ownerUserId: null, baseAnswerId: null });
		await s.flush();
		lifecycle.hide();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(localStorage.length).toBe(0);
		expect(sessionStorage.length).toBe(0);
	});

	it('a failed save (storage full) does not throw and keeps the text in memory', async () => {
		storage.failSet = true;
		const s = store();
		s.edit({ ...at, body: '저장 공간 없음', ownerUserId: null, baseAnswerId: null });
		await vi.advanceTimersByTimeAsync(500);
		await expect(s.flush()).resolves.toBeUndefined();
		lifecycle.hide();
		await vi.advanceTimersByTimeAsync(0);
		expect(await s.load(at)).toMatchObject({ body: '저장 공간 없음' });
	});

	it('drafts of different questions are kept separately', async () => {
		const s = store();
		s.edit({ ...at, body: '하나', ownerUserId: null, baseAnswerId: null });
		s.edit({ code: 'K7MQ-XP2R', questionId: 'q2', body: '둘', ownerUserId: null, baseAnswerId: null });
		await s.flush();
		expect(storage.map.get(KEY)).toMatchObject({ body: '하나' });
		expect(storage.map.get('draft:K7MQ-XP2R:q2')).toMatchObject({ body: '둘' });
	});
});

describe('불러오기와 지우기(2-4·2-5)', () => {
	it('load returns the stored draft after a reload (new store, same storage)', async () => {
		await storage.set(KEY, draftOf({ body: '새로고침 전 글' }));
		const s = store();
		expect(await s.load(at)).toMatchObject({ body: '새로고침 전 글' });
	});

	it('load returns null when there is no draft', async () => {
		expect(await store().load(at)).toBeNull();
	});

	it('discard (after 201) removes only that draft', async () => {
		await storage.set(KEY, draftOf({}));
		await storage.set('draft:K7MQ-XP2R:q2', draftOf({}));
		await store().discard(at);
		expect(storage.map.has(KEY)).toBe(false);
		expect(storage.map.has('draft:K7MQ-XP2R:q2')).toBe(true);
	});

	it('a pending debounced save does not bring a discarded draft back', async () => {
		const s = store();
		s.edit({ ...at, body: '걸었다', ownerUserId: null, baseAnswerId: null });
		await s.discard(at);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(storage.map.has(KEY)).toBe(false);
	});

	it('nothing removes a draft on its own when hanging fails (draft stays)', async () => {
		const s = store();
		s.edit({ ...at, body: '걸지 못함', ownerUserId: 'u1', baseAnswerId: null });
		await s.flush();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(await s.load(at)).toMatchObject({ body: '걸지 못함' });
	});

	it('clearAll (logout, account delete) removes every draft:* and iconDraft but keeps seen:*', async () => {
		await storage.set(KEY, draftOf({}));
		await storage.set('draft:ZZZZ-9999:q7', draftOf({ ownerUserId: 'u2' }));
		await storage.set('iconDraft', 'h1-c2');
		await storage.set('seen:intro', { v: 1, seenAt: NOW.toISOString() });
		await store().clearAll();
		expect([...storage.map.keys()]).toEqual(['seen:intro']);
	});

	it('clearAll also drops an unsaved draft in memory', async () => {
		const s = store();
		s.edit({ ...at, body: '저장 전', ownerUserId: 'u1', baseAnswerId: null });
		await s.clearAll();
		await vi.advanceTimersByTimeAsync(1_000);
		lifecycle.hide();
		await vi.advanceTimersByTimeAsync(0);
		expect(storage.map.has(KEY)).toBe(false);
	});

	it('onLogin removes drafts of another account, keeps null-owner and own drafts', async () => {
		await storage.set('draft:K7MQ-XP2R:q1', draftOf({ ownerUserId: null }));
		await storage.set('draft:K7MQ-XP2R:q2', draftOf({ ownerUserId: 'u2' }));
		await storage.set('draft:K7MQ-XP2R:q3', draftOf({ ownerUserId: 'u1' }));
		await storage.set('iconDraft', 'h1');
		await store().onLogin('u2');
		expect(storage.map.has('draft:K7MQ-XP2R:q1')).toBe(true);
		expect(storage.map.has('draft:K7MQ-XP2R:q2')).toBe(true);
		expect(storage.map.has('draft:K7MQ-XP2R:q3')).toBe(false);
	});
});

describe('30일 지난 글(2-5)', () => {
	it('purgeExpired removes drafts older than 30 days and keeps newer ones', async () => {
		const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
		await storage.set('draft:A:old', draftOf({ updatedAt: ago(30 * DAY + 1_000) }));
		await storage.set('draft:A:older', draftOf({ updatedAt: ago(90 * DAY) }));
		await storage.set('draft:A:fresh', draftOf({ updatedAt: ago(29 * DAY + 23 * 3_600_000) }));
		await storage.set('draft:A:now', draftOf({ updatedAt: ago(0) }));
		await storage.set('seen:intro', { v: 1, seenAt: ago(400 * DAY) });
		await store().purgeExpired();
		expect([...storage.map.keys()].sort()).toEqual(['draft:A:fresh', 'draft:A:now', 'seen:intro']);
	});

	it('updatedAt is refreshed on each save, so an edited old draft survives', async () => {
		await storage.set(KEY, draftOf({ updatedAt: new Date(NOW.getTime() - 40 * DAY).toISOString() }));
		const s = store();
		s.edit({ ...at, body: '다시 고침', ownerUserId: null, baseAnswerId: null });
		await s.flush();
		await s.purgeExpired();
		expect(storage.map.get(KEY)).toMatchObject({ body: '다시 고침', updatedAt: NOW.toISOString() });
	});
});

// 글의 주인(#755 QA 1, #757 PM 12-25, 메모리와 기기의 글이 같은 규칙: PM 12-26). 화면은 계정이 바뀐 순간 글쓰기를 닫으므로 이 규칙은 화면 시험으로 보이지 않는다.
describe('the owner of a draft that is still being written', () => {
	const write = (s: ReturnType<typeof createDraftStore>, body: string, ownerUserId: string | null) =>
		s.edit({ ...at, body, ownerUserId, baseAnswerId: null });

	it('text that already has an owner is never taken over by another account', async () => {
		const s = createDraftStore({ storage, lifecycle });
		write(s, '앞 계정의 글', 'A');
		write(s, '앞 계정의 글!', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('A');
		await s.flush();
		expect(storage.map.get(KEY)).toMatchObject({ ownerUserId: 'A' });
		await s.onLogin('B');
		expect(await s.load(at)).toBeNull();
		expect(storage.map.has(KEY)).toBe(false);
	});

	/** 새로고침: 메모리가 비고 기기 저장만 남은 저장소가 그 글을 불러왔다 */
	async function reloaded(ownerUserId: string | null) {
		storage.map.set(KEY, draftOf({ body: '기기에 있던 글', ownerUserId }));
		const s = createDraftStore({ storage, lifecycle });
		expect((await s.load(at))?.body).toBe('기기에 있던 글');
		return s;
	}

	it('text loaded from the device that already has an owner is never taken over by another account', async () => {
		const s = await reloaded('A');
		write(s, '기기에 있던 글!', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('A');
		await s.flush();
		expect(storage.map.get(KEY)).toMatchObject({ ownerUserId: 'A' });
		await s.onLogin('B');
		expect(await s.load(at)).toBeNull();
		expect(storage.map.has(KEY)).toBe(false);
	});

	it('text loaded from the device without an owner belongs to the account that goes on writing it', async () => {
		const s = await reloaded(null);
		write(s, '기기에 있던 글을 이어 씀', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('B');
	});

	it('text written after the loaded text was cleared belongs to the account that writes it', async () => {
		const s = await reloaded('A');
		write(s, '', 'A');
		write(s, '새 글', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('B');
	});

	it.each([
		['empty', ''],
		['spaces_only', '  \n ']
	])('text written after the previous text was cleared belongs to the account that writes it (%s)', async (_id, blank) => {
		const s = createDraftStore({ storage, lifecycle });
		write(s, '앞 계정의 글', 'A');
		write(s, blank, 'A');
		write(s, '새 글', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('B');
		await s.onLogin('B');
		expect((await s.load(at))?.body).toBe('새 글');
	});

	it('text written before login belongs to the account that goes on writing it', async () => {
		const s = createDraftStore({ storage, lifecycle });
		write(s, '로그인 전에 쓴 글', null);
		await s.onLogin('B');
		write(s, '로그인 전에 쓴 글을 이어 씀', 'B');
		expect((await s.load(at))?.ownerUserId).toBe('B');
		await s.onLogin('A');
		expect(await s.load(at)).toBeNull();
	});
});
