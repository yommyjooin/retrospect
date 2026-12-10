// 기기 저장에 토큰·번호가 들어가지 않는다(web-client-rules.md 1-1 "기기 저장", 1-2 "JS에 토큰 없음").
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { StorageAdapter, StorageKey } from './types';
import { createWebPlatform } from './web';
import { createWebSession } from './web/session';
import { createWebStorage } from './web/storage';
import { createWebTab } from './web/tab';

class MemoryStorage implements Storage {
	readonly map = new Map<string, string>();
	setItem = vi.fn((k: string, v: string) => void this.map.set(k, v));
	getItem = (k: string) => this.map.get(k) ?? null;
	removeItem = (k: string) => void this.map.delete(k);
	clear = () => this.map.clear();
	key = (i: number) => [...this.map.keys()][i] ?? null;
	get length() {
		return this.map.size;
	}
}

afterEach(() => vi.unstubAllGlobals());

describe('저장 어댑터는 정해진 키와 값만 받는다', () => {
	it('타입: 금지 키(토큰·세션·번호·사용자)는 StorageKey에 없다', () => {
		// #85 검수 권고: set() 호출 오류에 기대지 않고 키 타입 자체를 직접 단언한다.
		expectTypeOf<'token'>().not.toExtend<StorageKey>();
		expectTypeOf<'session'>().not.toExtend<StorageKey>();
		expectTypeOf<'phone'>().not.toExtend<StorageKey>();
		expectTypeOf<'user'>().not.toExtend<StorageKey>();
		expectTypeOf<'draft:only-one-part'>().not.toExtend<StorageKey>();
		expectTypeOf<Extract<StorageKey, 'token' | 'session' | 'phone' | 'user'>>().toBeNever();
		// 허용 키는 그대로 들어간다(단언이 늘 통과하는 빈 검사가 아님을 보인다).
		expectTypeOf<'draft:ABCD-EFGH:q1'>().toExtend<StorageKey>();
		expectTypeOf<'iconDraft'>().toExtend<StorageKey>();
		expect(true).toBe(true);
	});

	it('타입: 토큰·번호 키나 값은 컴파일되지 않는다', async () => {
		const s: StorageAdapter = createWebStorage(new MemoryStorage());
		// 아래 줄은 타입 오류여야 한다. 오류가 없어지면 npm run check가 실패한다.
		// @ts-expect-error -- token 키는 StorageKey가 아니다.
		await expect(s.set('token', 'abc')).rejects.toThrow();
		// @ts-expect-error -- phone 키는 StorageKey가 아니다.
		await expect(s.set('phone', '010-0000-0000')).rejects.toThrow();
		await expect(
			// @ts-expect-error -- Draft에 token 칸은 없다.
			s.set('draft:ABCD-EFGH:q1', { v: 1, body: 'x', updatedAt: 't', ownerUserId: null, baseAnswerId: null, token: 'abc' })
		).resolves.toBeUndefined();
	});

	it('실행 중에도 draft:*, seen:*, iconDraft 밖의 키를 거절한다', async () => {
		const store = new MemoryStorage();
		const s = createWebStorage(store);
		const set = (k: string, v: unknown) => s.set(k as never, v as never);
		for (const key of ['token', 'session', 'phone', 'draft:only-one-part', 'user', 'answers:x']) {
			await expect(set(key, 'v'), key).rejects.toThrow(/not allowed/);
		}
		expect(store.setItem).not.toHaveBeenCalled();
	});

	it('쓰던 글은 저장하고 다시 읽는다', async () => {
		const s = createWebStorage(new MemoryStorage());
		const draft = { v: 1, body: '내 글', updatedAt: 't', ownerUserId: null, baseAnswerId: null } as const;
		await s.set('draft:ABCD-EFGH:q1', draft);
		expect(await s.get('draft:ABCD-EFGH:q1')).toEqual(draft);
		expect(await s.keys('draft:')).toEqual(['draft:ABCD-EFGH:q1']);
		await s.remove('draft:ABCD-EFGH:q1');
		expect(await s.get('draft:ABCD-EFGH:q1')).toBeNull();
	});
});

describe('웹 세션은 토큰을 다루지 않는다(D-1)', () => {
	it('credentials include, X-Client web, Authorization 없음', async () => {
		const s = createWebSession();
		expect(s.credentials).toBe('include');
		expect(s.client).toBe('web');
		expect(await s.authorization()).toBeNull();
	});

	it('로그인·로그아웃 알림은 기기 저장소를 쓰지 않는다', async () => {
		const store = new MemoryStorage();
		vi.stubGlobal('localStorage', store);
		vi.stubGlobal('sessionStorage', store);
		const p = createWebPlatform();
		p.session.notify('login');
		p.session.notify('logout');
		await p.session.authorization();
		expect(store.setItem).not.toHaveBeenCalled();
		expect(p.info).toEqual({ native: false, os: 'web' });
	});

	it('다른 탭의 알림을 받는다(BroadcastChannel)', async () => {
		const a = createWebSession();
		const b = createWebSession();
		const got = new Promise((resolve) => b.onChange(resolve));
		a.notify('logout');
		expect(await got).toBe('logout');
	});
});

describe('탭 저장(카카오 돌아갈 곳, #30)', () => {
	it('kakaoReturn 키 하나만, 모양이 맞는 값만 받는다(state·토큰·번호·본문 칸은 거절)', async () => {
		const store = new MemoryStorage();
		const t = createWebTab(store);
		const ok = { v: 1, action: 'hang', from: '/i/7K3M-Q9TD', code: '7K3M-Q9TD', questionId: 'q1' } as const;
		await t.set('kakaoReturn', ok);
		expect(await t.get('kakaoReturn')).toEqual(ok);
		const bad = (v: unknown) => t.set('kakaoReturn', v as never);
		await expect(bad({ ...ok, state: 's' })).rejects.toThrow(/not allowed/);
		await expect(bad({ ...ok, body: '내 글' })).rejects.toThrow(/not allowed/);
		await expect(bad({ ...ok, phone: '01012345678' })).rejects.toThrow(/not allowed/);
		await expect(bad({ ...ok, from: 'https://evil.example/' })).rejects.toThrow(/not allowed/);
		await expect(bad({ ...ok, from: '//evil.example/' })).rejects.toThrow(/not allowed/);
		await expect(bad({ ...ok, from: '/i/X?code=1' })).rejects.toThrow(/not allowed/);
		await expect(t.get('token' as never)).rejects.toThrow(/not allowed/);
		await t.remove('kakaoReturn');
		expect(await t.get('kakaoReturn')).toBeNull();
	});

	it('시즌 만들기(create)·계정 삭제(account_delete) 동작도 받는다. 모르는 동작은 거절', async () => {
		const t = createWebTab(new MemoryStorage());
		await t.set('kakaoReturn', { v: 1, action: 'create', from: '/' });
		expect(await t.get('kakaoReturn')).toEqual({ v: 1, action: 'create', from: '/' });
		await t.set('kakaoReturn', { v: 1, action: 'account_delete', from: '/more/delete', sent: true });
		expect((await t.get('kakaoReturn'))?.action).toBe('account_delete');
		await expect(t.set('kakaoReturn', { v: 1, action: 'pay', from: '/' } as never)).rejects.toThrow(/not allowed/);
	});

	it('깨졌거나 모양이 다른 값은 읽지 않고 지운다', async () => {
		const store = new MemoryStorage();
		store.map.set('kakaoReturn', JSON.stringify({ v: 1, action: 'hang', from: '/', token: 't' }));
		expect(await createWebTab(store).get('kakaoReturn')).toBeNull();
		expect(store.map.has('kakaoReturn')).toBe(false);
	});
});
