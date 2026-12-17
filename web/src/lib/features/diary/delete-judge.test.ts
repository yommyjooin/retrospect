// 답 지우기 확인 창의 한 줄 판정(#525, Q3-525b B, PM 결정 테스트 모호점 1).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from './messages';

type Res = { ok: true; data: { items: unknown[] } } | { ok: false; status: number; error: string };
const loadComments = vi.fn<(id: string) => Promise<Res>>();
const keepsakeLine = vi.fn<(id: string, kind: string) => Promise<string | null>>();

vi.mock('#lib/features/answer/index.js', () => ({ loadComments: (id: string) => loadComments(id) }));
vi.mock('#lib/features/azit/index.js', () => ({ keepsakeLine: (id: string, kind: string) => keepsakeLine(id, kind) }));

const { DeleteJudge } = await import('./delete-judge.svelte');

const some: Res = { ok: true, data: { items: [{}] } };
const none: Res = { ok: true, data: { items: [] } };
const fail = (status: number): Res => ({ ok: false, status, error: 'x' });

beforeEach(() => {
	loadComments.mockReset();
	keepsakeLine.mockReset();
	keepsakeLine.mockResolvedValue(null);
});

describe('DeleteJudge', () => {
	it('공개 전에는 한마디 요청을 보내지 않고 바로 보낸다', async () => {
		const j = new DeleteJudge();
		j.start('a1', false);
		expect(await j.ready()).toEqual({ kind: 'send' });
		expect(loadComments).not.toHaveBeenCalled();
		expect(j.line).toBe(messages.deleteLine);
	});

	it('한마디가 있으면 한 줄이 한마디 문장으로 바뀌고 보낸다', async () => {
		loadComments.mockResolvedValue(some);
		const j = new DeleteJudge();
		j.start('a1', true);
		expect(await j.ready()).toEqual({ kind: 'send' });
		expect(j.line).toBe(messages.deleteLineWithComments);
	});

	it('404·409는 판정 실패가 아니라 한마디 없음이다', async () => {
		for (const status of [404, 409]) {
			loadComments.mockResolvedValue(fail(status));
			const j = new DeleteJudge();
			j.start('a1', true);
			expect(await j.ready()).toEqual({ kind: 'send' });
			expect(j.line).toBe(messages.deleteLine);
		}
	});

	it('401은 로그인으로 넘긴다', async () => {
		loadComments.mockResolvedValue(fail(401));
		const j = new DeleteJudge();
		j.start('a1', true);
		expect(await j.ready()).toEqual({ kind: 'login' });
	});

	it('판정이 실패하면 보내지 않고 실패 문장, 다시 누르면 판정부터 다시 하고 같으면 보낸다', async () => {
		loadComments.mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(none);
		const j = new DeleteJudge();
		j.start('a1', true);
		expect(await j.ready()).toEqual({ kind: 'stay', failure: messages.deleteFailed });
		expect(await j.ready()).toEqual({ kind: 'send' });
		expect(loadComments).toHaveBeenCalledTimes(2);
	});

	it('다시 판정이 또 실패하면 또 머문다', async () => {
		loadComments.mockResolvedValue(fail(503));
		const j = new DeleteJudge();
		j.start('a1', true);
		await j.ready();
		expect(await j.ready()).toEqual({ kind: 'stay', failure: messages.deleteFailed });
	});

	it('다시 판정해 한 줄이 바뀌면 보내지 않고 바뀐 줄을 보여 한 번 더 누르게 한다', async () => {
		loadComments.mockResolvedValueOnce(fail(0)).mockResolvedValueOnce(some);
		const j = new DeleteJudge();
		j.start('a1', true);
		await j.ready();
		expect(await j.ready()).toEqual({ kind: 'stay', failure: null });
		expect(j.line).toBe(messages.deleteLineWithComments);
		expect(await j.ready()).toEqual({ kind: 'send' });
	});

	it('기념품 줄은 받은 대로 두고, 받지 못해도 보내기를 막지 않는다', async () => {
		keepsakeLine.mockResolvedValue('줄');
		const a = new DeleteJudge();
		a.start('a1', false);
		await a.ready();
		await vi.waitFor(() => expect(a.extra).toBe('줄'));
		keepsakeLine.mockRejectedValue(new Error('x'));
		const b = new DeleteJudge();
		b.start('a1', false);
		expect(await b.ready()).toEqual({ kind: 'send' });
	});

	it('기다리는 사이 창이 닫히면 stale이다', async () => {
		let release: (r: Res) => void = () => undefined;
		loadComments.mockReturnValue(new Promise<Res>((r) => (release = r)));
		const j = new DeleteJudge();
		j.start('a1', true);
		const p = j.ready();
		j.reset();
		release(none);
		expect(await p).toEqual({ kind: 'stale' });
	});
});
