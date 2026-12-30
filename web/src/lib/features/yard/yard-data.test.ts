// 마당 값은 받을 때의 로그인 표가 지금과 같을 때만 보이고, 늦은 응답은 한 곳에서 버려진다(#754)
import { beforeEach, describe, expect, it, vi } from 'vitest';

let ticket = 'anon';
const markLoggedOut = vi.fn();
const followRequestLogout = vi.fn();
vi.mock('#lib/features/auth/index.js', () => ({
	loginTicket: (): string => ticket,
	markLoggedOut: (): void => void markLoggedOut(),
	followRequestLogout: (): void => void followRequestLogout()
}));

const { YardData } = await import('./yard-data.svelte');

const viewerOf = (isOwner: boolean, answered: string[] = []) => ({
	isParticipant: !isOwner,
	isOwner,
	participants: [],
	answered: new Set(answered),
	hasNewAnswers: false,
	revealSeen: false,
	contribute: { canContribute: false },
	questionMeta: new Map()
});

type Deferred<T> = { promise: Promise<T>; resolve(v: T): void };
function deferred<T>(): Deferred<T> {
	let resolve!: (v: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
}

function loaders(viewers: Deferred<unknown>[]) {
	let n = 0;
	return {
		loadViewer: vi.fn(() => viewers[n++]!.promise),
		loadMyAnswers: vi.fn(() => Promise.resolve([])),
		loadSeasonAnswers: vi.fn(() => Promise.resolve(null))
	} as never;
}

beforeEach(() => {
	ticket = 'anon';
	markLoggedOut.mockClear();
	followRequestLogout.mockClear();
});

describe('YardData', () => {
	it('받은 값은 지금 로그인 표와 같을 때만 읽힌다', async () => {
		ticket = '1|A';
		const d = deferred<unknown>();
		const data = new YardData(loaders([d]));
		const run = data.refresh('CODE', { revealed: false });
		d.resolve({ kind: 'ok', value: viewerOf(true) });
		await run;
		expect(data.viewer?.isOwner).toBe(true);
		ticket = 'anon';
		expect(data.viewer).toBeNull();
		ticket = '2|B';
		expect(data.viewer).toBeNull();
		ticket = '1|A';
		expect(data.viewer?.isOwner).toBe(true);
	});

	it('앞 계정이 보낸 늦은 응답은 쓰지 않는다. 앞 계정의 401도 로그아웃이 되지 않는다', async () => {
		ticket = '1|A';
		const late = deferred<unknown>();
		const data = new YardData(loaders([late]));
		const run = data.refresh('CODE', { revealed: false });
		ticket = '2|B';
		late.resolve({ kind: 'ok', value: viewerOf(true) });
		await run;
		expect(data.viewer).toBeNull();
		const late401 = deferred<unknown>();
		const data2 = new YardData(loaders([late401]));
		ticket = '1|A';
		const run2 = data2.refresh('CODE', { revealed: false });
		ticket = '2|B';
		late401.resolve({ kind: 'unauthorized' });
		await run2;
		expect(markLoggedOut).not.toHaveBeenCalled();
	});

	it('더 늦게 보낸 요청이 이긴다. 먼저 보낸 응답이 늦게 와도 되돌리지 않는다', async () => {
		ticket = '1|A';
		const first = deferred<unknown>();
		const second = deferred<unknown>();
		const data = new YardData(loaders([first, second]));
		const a = data.refresh('CODE', { revealed: false });
		const b = data.refresh('CODE', { revealed: false });
		second.resolve({ kind: 'ok', value: viewerOf(false, ['q2']) });
		await b;
		first.resolve({ kind: 'ok', value: viewerOf(false, ['q1']) });
		await a;
		expect([...(data.viewer?.answered ?? [])]).toEqual(['q2']);
	});

	it('쓰기: 보낼 때와 응답 때 표가 다르면 stale. 같은 계정인지 알려 준다', async () => {
		ticket = '1|A';
		const data = new YardData(loaders([]));
		const out = deferred<string>();
		const w = data.write(() => out.promise);
		ticket = 'anon';
		ticket = '2|A';
		out.resolve('x');
		expect(await w).toEqual({ kind: 'stale', sameAccount: true });
		const w2 = data.write(() => Promise.resolve('y'));
		expect(await w2).toEqual({ kind: 'done', value: 'y' });
		const out3 = deferred<string>();
		const w3 = data.write(() => out3.promise);
		ticket = '3|B';
		out3.resolve('z');
		expect(await w3).toEqual({ kind: 'stale', sameAccount: false });
	});

	it('쓰기: 보내기 직전 견주기가 참이면 보내지 않는다', async () => {
		ticket = '1|A';
		const data = new YardData(loaders([]));
		const run = vi.fn(() => Promise.resolve(1));
		expect(await data.write(run, { blocked: () => true })).toEqual({ kind: 'blocked' });
		expect(run).not.toHaveBeenCalled();
	});

	it('쓰기가 끝나면 그 전에 보낸 읽기 응답은 버려진다', async () => {
		ticket = '1|A';
		const read = deferred<unknown>();
		const data = new YardData(loaders([read]));
		const r = data.refresh('CODE', { revealed: false });
		await data.write(() => Promise.resolve(1));
		read.resolve({ kind: 'ok', value: viewerOf(false, ['old']) });
		await r;
		expect(data.viewer).toBeNull();
	});

	it('떠난 마당의 쓰기가 끝났는데 로그인이 꺼져 있으면 결과를 버리고 지금 화면의 규칙을 따른다', async () => {
		ticket = '1|A';
		const data = new YardData(loaders([]));
		const out = deferred<string>();
		const w = data.write(() => out.promise, { checkedOut: () => true });
		data.dispose();
		ticket = 'anon';
		out.resolve('x');
		expect(await w).toEqual({ kind: 'stale', sameAccount: false });
		expect(followRequestLogout).toHaveBeenCalledOnce();
	});

	it('떠난 마당의 쓰기라도 로그인이 그대로면 결과를 받는다', async () => {
		ticket = '1|A';
		const data = new YardData(loaders([]));
		data.dispose();
		expect(await data.write(() => Promise.resolve('y'))).toEqual({ kind: 'done', value: 'y' });
		expect(followRequestLogout).not.toHaveBeenCalled();
	});
});
