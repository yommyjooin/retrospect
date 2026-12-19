// 개발용 모의 API(MSW handlers, npm run dev)가 계약 azits.md "아지트 말풍선"과 같은 모양을 내는지(#552).
// 모의와 진짜 서버의 모양이 다르면 화면은 테스트에서만 돈다. 그래서 응답 키를 schema.d.ts(서버 OpenAPI에서 만든 타입)의 키와 맞춘다.
// 모의 내부 함수에 기대지 않고 응답만 본다. 방식: ../azit-tab/mock-azit-states.test.ts, src/mocks/azit-layout.test.ts.
// 계정: 번호 끝자리 4895 = 닉네임 "털실"이 있는 쓰던 번호, 01012345521 = 새 번호(닉네임 짓기 전). 남의 아지트: 모의 사람 "몽글"(시즌 1개), "솔방울"(52개, 페이지 둘).
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import type { components, operations } from '#lib/api/schema.js';
import { handlers } from '../../../src/mocks/handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: 'http://localhost:8080',
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});
type Req = (
	method: string,
	path: string,
	o?: { params?: Record<string, string>; query?: Record<string, string | number>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;
const request = api.request.bind(api) as unknown as Req;

// ----- 계약 키(schema.d.ts와 컴파일 때 맞춘다) -----

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const assertType = <T extends true>(): T => true as T;

type MyAzit = components['schemas']['MyAzit'];
type Azit = components['schemas']['Azit'];
type Bubbles = components['schemas']['Bubbles'];
type PutBody = operations['put_azit_bubbles_me_azit_bubbles_put']['requestBody']['content']['application/json'];

const MY_AZIT_KEYS = ['bubbles', 'icon', 'keepsakes', 'nickname'] as const;
const AZIT_KEYS = ['bubbles', 'icon', 'keepsakes', 'next_cursor', 'nickname', 'seasons'] as const;
const BUBBLES_KEYS = ['bubbles'] as const;

// 키 목록이 schema.d.ts의 키와 다르면 타입 검사(npm run check)가 실패한다
assertType<Exact<(typeof MY_AZIT_KEYS)[number], keyof MyAzit>>();
assertType<Exact<(typeof AZIT_KEYS)[number], keyof Azit>>();
assertType<Exact<(typeof BUBBLES_KEYS)[number], keyof Bubbles>>();
assertType<Exact<keyof PutBody, 'bubbles'>>();
assertType<Exact<MyAzit['bubbles'], string[]>>();
assertType<Exact<Azit['bubbles'], string[]>>();
assertType<Exact<Bubbles['bubbles'], string[]>>();

const sortedKeys = (x: unknown) => Object.keys(x as Record<string, unknown>).sort();

async function login(phone: string): Promise<void> {
	const res = await request('POST', '/auth/otp/verify', { body: { phone, code: '123456' } });
	expect(res.status).toBe(200);
}
const loginNamed = () => login('01012344895');
const loginNew = () => login('01012345521');

async function myBubbles(): Promise<string[]> {
	const res = await request('GET', '/me/azit');
	expect(res.status).toBe(200);
	expect(sortedKeys(res.data), 'GET /me/azit 키 = schema MyAzit').toEqual([...MY_AZIT_KEYS].sort());
	const b = (res.data as { bubbles: unknown }).bubbles;
	expect(Array.isArray(b), 'bubbles는 배열').toBe(true);
	for (const x of b as unknown[]) expect(typeof x).toBe('string');
	return b as string[];
}

const put = (body: unknown) => request('PUT', '/me/azit/bubbles', { body });

async function visit(nickname: string, query: Record<string, string | number> = {}) {
	return request('GET', '/azits/{nickname}', { params: { nickname }, query });
}

describe('mock GET /me/azit bubbles (#552)', () => {
	it('mock_my_azit_always_has_a_bubbles_array_and_exactly_the_schema_keys', async () => {
		await loginNamed();
		await myBubbles();
	});

	it('mock_my_azit_bubbles_is_empty_before_the_nickname', async () => {
		await loginNew();
		const res = await request('GET', '/me/azit');
		expect(res.status).toBe(200);
		expect(sortedKeys(res.data)).toEqual([...MY_AZIT_KEYS].sort());
		const body = res.data as MyAzit;
		expect(body.nickname).toBeNull();
		expect(body.bubbles).toEqual([]);
	});
});

describe('mock GET /azits/{nickname} bubbles (#552)', () => {
	it('mock_visited_azit_200_always_has_a_bubbles_array_and_exactly_the_schema_keys', async () => {
		await loginNamed();
		const res = await visit('몽글');
		expect(res.status).toBe(200);
		expect(sortedKeys(res.data)).toEqual([...AZIT_KEYS].sort());
		const b = (res.data as Azit).bubbles;
		expect(Array.isArray(b)).toBe(true);
		for (const x of b) expect(typeof x).toBe('string');
	});

	it('mock_visited_azit_bubbles_are_the_same_whole_list_on_every_page', async () => {
		await loginNamed();
		const first = await visit('솔방울', { limit: 50 });
		expect(first.status).toBe(200);
		const a = first.data as Azit;
		expect(a.next_cursor, '솔방울은 페이지가 둘').not.toBeNull();
		const second = await visit('솔방울', { limit: 50, cursor: a.next_cursor ?? '' });
		expect(second.status).toBe(200);
		expect(sortedKeys(second.data)).toEqual([...AZIT_KEYS].sort());
		expect((second.data as Azit).bubbles).toEqual(a.bubbles);
	});

	it('mock_visited_azit_404_body_is_only_the_error_without_bubbles', async () => {
		await loginNamed();
		for (const who of ['없는사람', '털실']) {
			const res = await visit(who);
			expect(res.status, who).toBe(404);
			expect(res.data, who).toEqual({ error: 'not_found' });
		}
	});
});

describe('mock PUT /me/azit/bubbles (#552)', () => {
	it('mock_put_returns_only_the_bubbles_key_with_cleaned_texts_in_sent_order', async () => {
		await loginNamed();
		const res = await put({ bubbles: ['  안녕  ', 'ＡＢ', '오늘도  천천히'] });
		expect(res.status).toBe(200);
		expect(sortedKeys(res.data)).toEqual([...BUBBLES_KEYS]);
		expect((res.data as Bubbles).bubbles).toEqual(['안녕', 'AB', '오늘도 천천히']);
	});

	it('mock_get_me_azit_right_after_put_returns_the_same_list', async () => {
		await loginNamed();
		const res = await put({ bubbles: ['둘째로 쓴 말', '첫째로 쓴 말'] });
		expect(res.status).toBe(200);
		expect(await myBubbles()).toEqual((res.data as Bubbles).bubbles);
	});

	it('mock_put_empty_list_clears_all_bubbles', async () => {
		await loginNamed();
		expect((await put({ bubbles: ['하나'] })).status).toBe(200);
		const res = await put({ bubbles: [] });
		expect(res.status).toBe(200);
		expect(res.data).toEqual({ bubbles: [] });
		expect(await myBubbles()).toEqual([]);
	});

	it('mock_put_the_same_list_twice_gives_the_same_200', async () => {
		await loginNamed();
		const a = await put({ bubbles: ['같은 말', '같은 말'] });
		const b = await put({ bubbles: ['같은 말', '같은 말'] });
		expect(a.status).toBe(200);
		expect(b.status).toBe(200);
		expect(b.data).toEqual(a.data);
		expect((a.data as Bubbles).bubbles, '같은 글 둘은 막지 않는다').toEqual(['같은 말', '같은 말']);
	});

	it('mock_put_ignores_other_keys', async () => {
		await loginNamed();
		const res = await put({ bubbles: ['다른 키는 무시'], nickname: '몽글', extra: 1 });
		expect(res.status).toBe(200);
		expect(res.data).toEqual({ bubbles: ['다른 키는 무시'] });
	});

	const badBodies: [string, unknown][] = [
		['empty-object', {}],
		['bubbles-is-string', { bubbles: '하나' }],
		['bubbles-is-null', { bubbles: null }],
		['non-string-item', { bubbles: ['하나', 2] }],
		['four-items', { bubbles: ['가', '나', '다', '라'] }],
		['body-is-array', ['가']]
	];
	for (const [id, body] of badBodies) {
		it(`mock_put_bad_body_is_400_invalid_body_and_changes_nothing_${id}`, async () => {
			await loginNamed();
			expect((await put({ bubbles: ['그대로'] })).status).toBe(200);
			const res = await put(body);
			expect(res.status).toBe(400);
			expect(res.data).toEqual({ error: 'invalid_body' });
			expect(await myBubbles()).toEqual(['그대로']);
		});
	}

	const badTexts: [string, string[]][] = [
		['twenty-one-chars', ['a'.repeat(21)]],
		['empty-string', ['']],
		['spaces-only', ['   ']],
		['zero-width-space', ['\u200B']],
		['newline', ['안녕\n하세요']],
		['tab', ['안녕\t하세요']],
		['profanity', ['시발']],
		['profanity-latin', ['rape']],
		['mixed-good-and-bad', ['좋은 말', 'a'.repeat(21)]]
	];
	for (const [id, texts] of badTexts) {
		it(`mock_put_text_breaking_the_rules_is_400_invalid_bubble_and_changes_nothing_${id}`, async () => {
			await loginNamed();
			expect((await put({ bubbles: ['그대로'] })).status).toBe(200);
			const res = await put({ bubbles: texts });
			expect(res.status).toBe(400);
			expect(res.data).toEqual({ error: 'invalid_bubble' });
			expect(await myBubbles()).toEqual(['그대로']);
		});
	}

	const goodTexts: [string, string[], string[]][] = [
		['twenty-chars', ['a'.repeat(20)], ['a'.repeat(20)]],
		['skin-tone-emoji', ['👍🏽'], ['👍🏽']],
		['family-emoji-zwj', ['\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'], ['\u{1F468}\u200D\u{1F469}\u200D\u{1F467}']],
		['three-items', ['가', '나', '다'], ['가', '나', '다']],
		['impersonation-words-are-not-used', ['나', '관리자님 고마워요', 'Retrospect 좋아요'], ['나', '관리자님 고마워요', 'Retrospect 좋아요']],
		['allowed-profanity-lookalike', ['시발점', 'grape'], ['시발점', 'grape']]
	];
	for (const [id, texts, saved] of goodTexts) {
		it(`mock_put_text_within_the_rules_is_saved_${id}`, async () => {
			await loginNamed();
			const res = await put({ bubbles: texts });
			expect(res.status).toBe(200);
			expect(res.data).toEqual({ bubbles: saved });
			expect(await myBubbles()).toEqual(saved);
		});
	}

	it('mock_put_before_the_nickname_is_409_before_the_body_checks', async () => {
		await loginNew();
		for (const body of [{ bubbles: ['하나'] }, { bubbles: ['가', '나', '다', '라'] }, {}]) {
			const res = await put(body);
			expect(res.status).toBe(409);
			expect(res.data).toEqual({ error: 'nickname_required' });
		}
	});

	it('mock_put_logged_out_is_401_unauthorized', async () => {
		await loginNamed();
		expect((await request('POST', '/auth/logout')).status).toBeLessThan(300);
		const res = await put({ bubbles: ['하나'] });
		expect(res.status).toBe(401);
		expect(res.data).toEqual({ error: 'unauthorized' });
	});
});
