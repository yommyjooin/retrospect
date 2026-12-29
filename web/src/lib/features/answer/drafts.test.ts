// 남긴 글의 기기 저장분 지우기(#454): 견주는 기준은 지우는 순간 기기에 실제로 있는 글이다. 탭마다 저장소의 메모리가 따로 있다.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDraftStore } from './draft';
import { discardSent, drafts } from './drafts';
import type { LifecycleAdapter, StorageAdapter, StorageKey } from '#lib/platform/index.js';

const map = new Map<string, unknown>();
let full = false;
const storage: StorageAdapter = {
	// eslint-disable-next-line @typescript-eslint/require-await -- 어댑터 인터페이스가 비동기다
	async get(key: StorageKey) {
		return (map.get(key) ?? null) as never;
	},
	// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다
	async set(key: StorageKey, value: unknown) {
		if (full) throw new Error('quota');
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
const lifecycle: LifecycleAdapter = { onHide: () => () => undefined };

vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ storage, lifecycle }) }));
vi.mock('#lib/features/auth/index.js', () => ({ onLogin: () => undefined, onLogout: () => undefined }));

const KEY = 'draft:ABCD-EFGH:q1';
const at = { code: 'ABCD-EFGH', questionId: 'q1' };
const draft = (body: string) => ({ ...at, body, ownerUserId: 'u', baseAnswerId: null });
const onDevice = () => (map.get(KEY) as { body: string } | undefined)?.body;
const otherTab = () => createDraftStore({ storage, lifecycle });
async function writtenHere(body: string): Promise<void> {
	const s = await drafts();
	s.edit(draft(body));
	await s.flush();
}

beforeEach(async () => {
	full = false;
	await (await drafts()).discard(at);
	map.clear();
});

describe('남긴 글의 기기 저장분 지우기(#454)', () => {
	it('다른 탭이 그사이 새로 쓴 글은 지우지 않고, 이 탭도 그 글을 읽는다', async () => {
		await writtenHere('보낸 글');
		const b = otherTab();
		b.edit(draft('다른 탭의 새 글'));
		await b.flush();
		await discardSent(at, '보낸 글');
		expect(onDevice()).toBe('다른 탭의 새 글');
		expect((await (await drafts()).load(at))?.body).toBe('다른 탭의 새 글');
		b.dispose();
	});

	it('보낸 글을 저장하기를 기다리던 이 탭이 다른 탭의 새 글을 덮지 않는다', async () => {
		const s = await drafts();
		s.edit(draft('보낸 글'));
		const b = otherTab();
		b.edit(draft('다른 탭의 새 글'));
		await b.flush();
		await discardSent(at, '보낸 글');
		await s.flush();
		expect(onDevice()).toBe('다른 탭의 새 글');
		b.dispose();
	});

	it('기기의 글이 보낸 글이면 이 탭의 옛 글이 달라도 지운다', async () => {
		await writtenHere('옛 글');
		const b = otherTab();
		b.edit(draft(' 보낸 글 '));
		await b.flush();
		await discardSent(at, '보낸 글');
		expect(onDevice()).toBeUndefined();
		expect(await (await drafts()).load(at)).toBeNull();
		b.dispose();
	});

	it('이 탭에서 새로 쓰고 아직 저장하기 전인 글은 남는다', async () => {
		await writtenHere('보낸 글');
		const s = await drafts();
		s.edit(draft('이 탭의 새 글'));
		await discardSent(at, '보낸 글');
		await s.flush();
		expect(onDevice()).toBe('이 탭의 새 글');
	});

	it('저장 공간이 없어 메모리에만 있는 새 글은 남는다', async () => {
		await writtenHere('보낸 글');
		full = true;
		await writtenHere('저장하지 못한 새 글');
		await discardSent(at, '보낸 글');
		expect((await (await drafts()).load(at))?.body).toBe('저장하지 못한 새 글');
	});
});

describe('다른 답에 이어 쓴 글(#454)', () => {
	it('보낸 글과 같아도 다른 답의 저장분은 지우지 않고, 같은 답의 것은 지운다', async () => {
		const s = await drafts();
		s.edit({ ...draft('보낸 글'), baseAnswerId: 'new-answer' });
		await s.flush();
		await discardSent(at, '보낸 글', 'old-answer');
		expect(onDevice()).toBe('보낸 글');
		await discardSent(at, '보낸 글', 'new-answer');
		expect(onDevice()).toBeUndefined();
	});
});
