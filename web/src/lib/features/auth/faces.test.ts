// 닉네임 짓기 얼굴 고르기(faces.ts). 인수 테스트(flow-01/profile.e2e.ts)가 다루지 않는 기기 유지(대표 12-06 12차)와
// 처음 실패(face-policy firstFailure)를 여기서 본다.
import { describe, expect, it, vi } from 'vitest';
import type { IconWire } from '#lib/api/index.js';
import type { IconDraft } from '#lib/platform/index.js';
import { facePolicy } from './face-policy';
import { FacePicker, type FaceStore, type FaceView } from './faces';
import type { IconCandidatesResult } from './login';

const icon = (n: number): IconWire => ({
	skin: n % 5,
	hair_style: n % 4,
	hair_color: n % 8,
	headwear: 0,
	headwear_color: 0,
	accessory: 0,
	accessory_color: 0,
	outfit_color: Math.floor(n / 8) % 8,
	scarf_color: 0
});
const batch = (k: number) => Array.from({ length: 8 }, (_v, j) => icon(k * 8 + j));

class MemoryStore implements FaceStore {
	value: unknown = null;
	sets = 0;
	get = () => Promise.resolve(this.value as IconDraft | null);
	set = (v: IconDraft) => {
		this.sets += 1;
		this.value = structuredClone(v);
		return Promise.resolve();
	};
	remove = () => {
		this.value = null;
		return Promise.resolve();
	};
}

function setup(o: { replies?: IconCandidatesResult[]; store?: MemoryStore; userId?: string; keep?: boolean } = {}) {
	const store = o.store ?? new MemoryStore();
	const replies = [...(o.replies ?? [])];
	let served = 0;
	const fetchCandidates = vi.fn((): Promise<IconCandidatesResult> => {
		const queued = replies.shift();
		if (queued) return Promise.resolve(queued);
		served += 1;
		return Promise.resolve({ kind: 'ok', candidates: batch(served - 1) });
	});
	const views: FaceView[] = [];
	let fire: (() => void) | null = null;
	const picker = new FacePicker({
		fetchCandidates,
		store,
		userId: o.userId ?? 'u1',
		onchange: (v) => views.push(v),
		keepOnReturn: o.keep,
		setTimer: (fn) => {
			fire = fn;
			return () => (fire = null);
		}
	});
	return { picker, store, fetchCandidates, views, fireTimer: () => fire?.() };
}

describe('정책', () => {
	it('기기 유지는 켜져 있고(대표 12-06 12차), 처음 실패는 "다른 얼굴"로 다시 받는다(12-07 2차)', () => {
		expect(facePolicy).toEqual({ firstFailure: 'other-face', keepOnReturn: true });
	});
});

describe('후보와 다른 얼굴', () => {
	it('처음에는 서버 후보의 첫째, 다른 얼굴은 다음 후보, 8개 뒤에만 새로 요청한다', async () => {
		const t = setup();
		await t.picker.start();
		expect(t.picker.icon).toEqual(icon(0));
		for (let i = 1; i < 8; i++) {
			await t.picker.next();
			expect(t.picker.icon).toEqual(icon(i));
		}
		expect(t.fetchCandidates).toHaveBeenCalledTimes(1);
		await t.picker.next();
		expect(t.fetchCandidates).toHaveBeenCalledTimes(2);
		expect(t.picker.icon).toEqual(icon(8));
	});

	it('rewind: 받은 후보를 첫째부터 다시 본다(요청하지 않는다). 후보가 없으면 아무 일도 없다(#644)', async () => {
		const t = setup();
		t.picker.rewind();
		expect(t.views).toEqual([]);
		await t.picker.start();
		await t.picker.next();
		await t.picker.next();
		expect(t.picker.icon).toEqual(icon(2));
		t.picker.rewind();
		expect(t.picker.icon).toEqual(icon(0));
		expect(t.views.at(-1)).toMatchObject({ kind: 'shown', icon: icon(0) });
		expect(t.fetchCandidates).toHaveBeenCalledTimes(1);
	});

	it('후보 429: 얼굴 그대로, 다른 얼굴은 쉬고, 시간이 지나면 다시 된다', async () => {
		const t = setup({ replies: [{ kind: 'ok', candidates: [icon(3)] }, { kind: 'wait', seconds: 37 }] });
		await t.picker.start();
		await t.picker.next();
		expect(t.picker.icon).toEqual(icon(3));
		expect(t.picker.view).toMatchObject({ kind: 'shown', rest: { seconds: 37 } });
		await t.picker.next();
		expect(t.fetchCandidates).toHaveBeenCalledTimes(2);
		t.fireTimer();
		expect(t.picker.view).toMatchObject({ kind: 'shown', rest: null });
		await t.picker.next();
		expect(t.picker.icon).toEqual(icon(0));
	});

	it('icon_taken 뒤 replace: 새 묶음의 첫째(쉬는 중이어도 요청한다)', async () => {
		const t = setup();
		await t.picker.start();
		await t.picker.next();
		await t.picker.replace();
		expect(t.fetchCandidates).toHaveBeenCalledTimes(2);
		expect(t.picker.icon).toEqual(icon(8));
	});
});

describe('처음 실패(face-policy firstFailure)', () => {
	for (const r of [
		{ kind: 'offline' },
		{ kind: 'failed' },
		{ kind: 'ok', candidates: [] }
	] as IconCandidatesResult[]) {
		it(`${r.kind}${r.kind === 'ok' ? '(빈 목록)' : ''} → missing(쉼 없음), 다른 얼굴이면 얼굴`, async () => {
			const t = setup({ replies: [r] });
			await t.picker.start();
			expect(t.picker.view).toEqual({ kind: 'missing', rest: null, busy: false });
			expect(t.picker.icon).toBeNull();
			expect(t.fetchCandidates).toHaveBeenCalledTimes(1);
			await t.picker.next();
			expect(t.picker.icon).toEqual(icon(0));
		});
	}

	it('wait → missing + 쉼, 쉬는 동안 다른 얼굴은 요청하지 않고 끝나면 받는다', async () => {
		const t = setup({ replies: [{ kind: 'wait', seconds: 30 }] });
		await t.picker.start();
		expect(t.picker.view).toEqual({ kind: 'missing', rest: { seconds: 30 }, busy: false });
		await t.picker.next();
		expect(t.fetchCandidates).toHaveBeenCalledTimes(1);
		t.fireTimer();
		expect(t.picker.view).toEqual({ kind: 'missing', rest: null, busy: false });
		await t.picker.next();
		expect(t.picker.icon).toEqual(icon(0));
	});
});

describe('기기 유지(대표 12-06 12차)', () => {
	it('나갔다 다시 들어오면 받은 묶음과 커서 그대로, 서버에 묻지 않는다', async () => {
		const store = new MemoryStore();
		const a = setup({ store });
		await a.picker.start();
		await a.picker.next();
		await a.picker.next();
		a.picker.dispose();
		expect(store.value).toMatchObject({ v: 1, index: 2, ownerUserId: 'u1' });

		const b = setup({ store });
		await b.picker.start();
		expect(b.fetchCandidates).not.toHaveBeenCalled();
		expect(b.picker.icon).toEqual(icon(2));
		await b.picker.next();
		expect(b.picker.icon).toEqual(icon(3));
	});

	it('저장 성공 뒤에는 지운다', async () => {
		const t = setup();
		await t.picker.start();
		expect(t.store.value).not.toBeNull();
		await t.picker.saved();
		expect(t.store.value).toBeNull();
	});

	it('다른 계정의 것·모양이 틀린 것은 쓰지 않고 지운 뒤 서버 후보를 받는다', async () => {
		for (const value of [
			{ v: 1, candidates: batch(5), index: 1, ownerUserId: 'u2' },
			{ v: 1, candidates: [{ ...icon(1), skin: 9 }], index: 0, ownerUserId: 'u1' },
			{ v: 1, candidates: batch(5), index: 8, ownerUserId: 'u1' },
			'h1-c2'
		]) {
			const store = new MemoryStore();
			store.value = value;
			const t = setup({ store });
			await t.picker.start();
			expect(t.fetchCandidates).toHaveBeenCalledTimes(1);
			expect(t.picker.icon).toEqual(icon(0));
			expect(store.value).toMatchObject({ ownerUserId: 'u1', index: 0 });
		}
	});

	it('invalid_icon(replace forget): 새 후보를 받지 못해도 임시 저장이 지워져 있다', async () => {
		const t = setup({ replies: [{ kind: 'ok', candidates: batch(0) }, { kind: 'offline' }] });
		await t.picker.start();
		expect(t.store.value).not.toBeNull();
		await t.picker.replace({ forget: true });
		expect(t.store.value).toBeNull();
		expect(t.picker.icon).toEqual(icon(0));
	});

	it('icon_taken(replace): 새 묶음으로 덮어쓴다', async () => {
		const t = setup();
		await t.picker.start();
		await t.picker.replace();
		expect(t.store.value).toMatchObject({ index: 0, candidates: batch(1) });
	});

	it('유지를 끄면 기기에 쓰지 않는다', async () => {
		const t = setup({ keep: false });
		await t.picker.start();
		await t.picker.next();
		expect(t.store.sets).toBe(0);
	});
});
