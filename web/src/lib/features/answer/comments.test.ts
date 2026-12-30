// 한마디 요청 결과(flows 7 "한마디 요청 결과", #545 #546 #485): 쓰기 응답별 줄과 401 처리.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountBinding, type CommentItemWire } from '#lib/api/index.js';

const m = vi.hoisted(() => ({
	epoch: 1,
	auth: { status: 'in' },
	markLoggedOut: vi.fn(),
	goto: vi.fn(),
	page: { url: new URL('http://localhost/diary/s1') },
	loadComments: vi.fn(),
	postComment: vi.fn(),
	deleteComment: vi.fn(),
	setCommentHidden: vi.fn()
}));

vi.mock('#lib/features/auth/index.js', async () => ({
	// 401 뒤 어디로 갈지는 진짜 규칙이다
	...(await vi.importActual<object>('../auth/after-logout')),
	auth: m.auth,
	markLoggedOut: () => {
		if (m.auth.status === 'out') return; // 실제 markLoggedOut처럼 이미 꺼져 있으면 아무것도 하지 않는다
		m.auth.status = 'out';
		m.markLoggedOut(); // 실제 markLoggedOut(setOut)은 세션 세대를 올리지 않는다
	},
	sessionEpoch: () => m.epoch
}));
vi.mock('$app/navigation', () => ({ goto: m.goto }));
vi.mock('$app/state', () => ({ page: m.page }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('./comments', async (orig) => ({
	...(await orig<typeof import('./comments')>()),
	loadComments: m.loadComments,
	postComment: m.postComment,
	deleteComment: m.deleteComment,
	setCommentHidden: m.setCommentHidden
}));

import { writeFailure } from './comments';
import { CardComments } from './comments.svelte';
import { messages } from './messages';

const fail = (status: number, error = 'x') => ({ ok: false as const, status, error });
/** 쓰기의 401: `send()`가 로그인을 껐다고 적는다 */
const ended = () => ({ ...fail(401), endedSession: true as const });
const item = (id: string): CommentItemWire =>
	({ id, body: '글', author_nickname: '나', author_icon: null, is_mine: true, created_at: '2026-12-17T00:00:00Z' }) as unknown as CommentItemWire;

describe('writeFailure', () => {
	const error = 'error' as const;
	it.each([
		['500', 500, 'x', messages.commentWriteFailed, error],
		['503', 503, 'x', messages.commentWriteFailed, error],
		['끊김(0)', 0, 'network', messages.commentWriteFailed, error],
		['400', 400, 'invalid_body', messages.commentWriteFailed, error],
		['409 not_revealed', 409, 'not_revealed', messages.commentWriteFailed, error],
		['403', 403, 'forbidden', messages.commentClosed, error],
		['404', 404, 'not_found', messages.commentClosed, error],
		['409 nickname_required', 409, 'nickname_required', messages.commentNicknameRequired, error],
		['429', 429, 'too_many_requests', messages.commentTooMany, 'wait']
	] as const)('%s', (_n, status, code, text, kind) => {
		expect(writeFailure({ status, error: code })).toEqual({ text, kind });
	});
});

describe('401', () => {
	let release: () => void;
	beforeEach(() => {
		vi.clearAllMocks();
		m.epoch += 10;
		m.auth.status = 'in';
		m.goto.mockImplementation(() => new Promise<void>((r) => (release = r)));
	});
	const make = () => new CardComments('a1', false, vi.fn(), new AccountBinding('u-1'));

	it('쓰기 401: 첫 주소로 가고 쓴 글·목록을 비운다', async () => {
		const c = make();
		c.items = [item('c1')];
		c.setDraft('쓰던 글');
		m.postComment.mockResolvedValue(ended());
		await c.send();
		expect(m.goto).toHaveBeenCalledWith('/', { replaceState: true });
		expect(c.draft).toBe('');
		expect(c.items).toEqual([]);
		expect(c.sendNote).toBeNull();
		release();
	});

	it('401을 받으면 열린 지우기 시트를 닫는다', async () => {
		const c = make();
		c.askDelete(item('c1'));
		m.deleteComment.mockResolvedValue(ended());
		await c.confirmDelete();
		expect(c.deleting).toBeNull();
		expect(m.goto).toHaveBeenCalledTimes(1);
		release();
	});

	it('여러 요청·여러 카드가 함께 401을 받아도 이동과 로그아웃 처리는 한 번', async () => {
		const [a, b] = [make(), make()];
		a.askDelete(item('c1'));
		m.loadComments.mockResolvedValue(fail(401));
		m.deleteComment.mockResolvedValue(ended());
		await Promise.all([a.load(), b.load(), a.confirmDelete()]);
		expect(m.goto).toHaveBeenCalledTimes(1);
		expect(m.markLoggedOut).toHaveBeenCalledTimes(1);
		expect(a.deleting).toBeNull();
		release();
	});

	it('이동이 끝나면 다음 세션의 401은 다시 이동한다', async () => {
		const c = make();
		m.loadComments.mockResolvedValue(fail(401));
		await c.load();
		release();
		await Promise.resolve();
		await Promise.resolve();
		m.auth.status = 'in';
		await c.load();
		expect(m.goto).toHaveBeenCalledTimes(2);
		release();
	});

	// 로그인을 끈 쪽이 화면을 맡는다(#755): 다른 탭 로그아웃은 마당의 로그아웃 모습과 layout이 옮긴다
	it('다른 탭 로그아웃 뒤 온 401은 아무것도 하지 않는다', async () => {
		const c = make();
		let answer!: (v: unknown) => void;
		m.loadComments.mockReturnValue(new Promise((r) => (answer = r)));
		const loading = c.load();
		m.auth.status = 'out'; // 다른 탭 로그아웃: setOut만 돌았다, 세대는 그대로
		answer(fail(401));
		await loading;
		expect(m.goto).not.toHaveBeenCalled();
	});

	it('다른 탭에서 다른 계정으로 바뀐 뒤(세대가 오름) 늦게 온 401은 무시한다', async () => {
		const c = make();
		let answer!: (v: unknown) => void;
		m.loadComments.mockReturnValue(new Promise((r) => (answer = r)));
		const loading = c.load();
		m.epoch += 1;
		answer(fail(401));
		await loading;
		expect(m.goto).not.toHaveBeenCalled();
	});

	it('요청을 보낸 뒤 다시 로그인해 세대가 바뀌었으면 늦은 401을 무시한다', async () => {
		const c = make();
		c.setDraft('새 세션의 글');
		let answer!: (v: unknown) => void;
		m.postComment.mockReturnValue(new Promise((r) => (answer = r)));
		const sending = c.send();
		m.epoch += 1; // 이동이 끝난 뒤 다시 로그인
		answer(fail(401));
		await sending;
		expect(m.markLoggedOut).not.toHaveBeenCalled();
		expect(m.goto).not.toHaveBeenCalled();
		expect(c.draft).toBe('새 세션의 글');
	});

	it('같은 답의 불러오기가 진행 중이면 요청을 하나로 묶어 결과를 같이 쓴다', async () => {
		const c = make();
		let done!: (v: unknown) => void;
		m.loadComments.mockReturnValue(new Promise((r) => (done = r)));
		const first = c.load();
		const second = c.load();
		expect(m.loadComments).toHaveBeenCalledTimes(1);
		done({ ok: true, status: 200, data: { items: [item('c1')] } });
		await Promise.all([first, second]);
		expect(c.items).toHaveLength(1);
		// 끝난 뒤에는 다시 부를 수 있다
		m.loadComments.mockResolvedValue({ ok: true, status: 200, data: { items: [] } });
		await c.load();
		expect(m.loadComments).toHaveBeenCalledTimes(2);
	});
});
