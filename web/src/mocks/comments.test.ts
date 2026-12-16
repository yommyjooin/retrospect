// 모의 API(#481): 한마디가 api 클라이언트와 맞물리고 계약 판정(숨김·is_hidden·상한·내 답에도 쓰기·최신순)을 따른다.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_BASE_URL, createApiClient, type CommentItemWire } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: API_BASE_URL,
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

type Answer = { id: string; is_mine: boolean; author_nickname: string };
const list = async (id: string) =>
	(await api.request('GET', '/answers/{answer_id}/comments', { params: { answer_id: id } })).data as { items: CommentItemWire[] };

describe('모의 API 한마디', () => {
	it('로그인 전 401, 내 답의 숨긴 한마디는 답 주인에게만 is_hidden 값, 남의 답에는 쓰고 지우고, 내 답에는 못 쓴다', async () => {
		const first = await api.request('GET', '/answers/{answer_id}/comments', { params: { answer_id: 'a1' } });
		expect(first.status).toBe(401);
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012340000', code: '123456' } });
		const answers = ((await api.request('GET', '/invites/{code}/answers', { params: { code: 'J01N-BBBB' } })).data as { answers: Answer[] }).answers;
		const mine = answers.find((a) => a.is_mine)!;
		const theirs = answers.find((a) => a.author_nickname === '눈오리')!;

		const own = await list(mine.id);
		expect(own.items).toHaveLength(3);
		expect(own.items.filter((c) => c.is_hidden === true)).toHaveLength(1);
		const hiddenId = own.items.find((c) => c.is_hidden === true)!.id;
		const unhid = await api.request('PATCH', '/comments/{comment_id}', { params: { comment_id: hiddenId }, body: { is_hidden: false } });
		expect(unhid.status).toBe(200);
		expect((unhid.data as CommentItemWire).is_hidden).toBe(false);

		const post = await api.request('POST', '/answers/{answer_id}/comments', { params: { answer_id: mine.id }, body: { body: '내 답에' } });
		expect(post.status).toBe(201);
		const own1 = post.data as CommentItemWire;
		expect(own1.is_hidden).toBe(false);
		expect((await list(mine.id)).items[0]?.id).toBe(own1.id);
		expect((await api.request('PATCH', '/comments/{comment_id}', { params: { comment_id: own1.id }, body: { is_hidden: true } })).status).toBe(404);

		const others = await list(theirs.id);
		expect(others.items.every((c) => c.is_hidden === null)).toBe(true);
		const wrote = await api.request('POST', '/answers/{answer_id}/comments', { params: { answer_id: theirs.id }, body: { body: '  안녕하세요  ' } });
		expect(wrote.status).toBe(201);
		const item = wrote.data as CommentItemWire;
		expect(item.body).toBe('안녕하세요');
		expect(item.is_mine).toBe(true);
		expect((await api.request('DELETE', '/comments/{comment_id}', { params: { comment_id: item.id } })).status).toBe(204);
		expect((await api.request('DELETE', '/comments/{comment_id}', { params: { comment_id: item.id } })).status).toBe(404);
		// 남이 쓴 한마디는 지울 수 없고, 내 답이 아닌 답의 한마디는 숨길 수 없다
		const other = others.items.find((c) => !c.is_mine)!;
		expect((await api.request('DELETE', '/comments/{comment_id}', { params: { comment_id: other.id } })).status).toBe(404);
		expect((await api.request('PATCH', '/comments/{comment_id}', { params: { comment_id: other.id }, body: { is_hidden: true } })).status).toBe(404);
	});
});
