// 개발용 모의 API(MSW handlers, npm run dev)의 GET /auth/methods(#649, web-client-auth.md 2-7 7).
// - 기본값은 {"phone": true, "kakao": true}이고 키는 정확히 둘이다(contracts/auth.md "`GET /auth/methods`").
// - 시험이 값을 바꿀 수 있다. 바꾸는 이름은 이 시험이 정했다(README "모의 API 이름"):
//   `src/mocks/auth-methods.ts`의 `setMockAuthMethods(value: { phone: boolean; kakao: boolean } | null): void`.
//   null이면 기본값으로 돌아간다. 구현 전에는 모듈이 없으므로 import.meta.glob으로 찾고, 없으면 실패한다.
// - 로그인과 상관없이 같은 값이다(인증 없음).
// 방식: ../azit-visit/mock-azits.test.ts와 같다(모의 handlers + createApiClient, 응답만 본다).
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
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
	o?: { params?: Record<string, string>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;
const request = api.request.bind(api) as unknown as Req;

type Setter = (value: { phone: boolean; kakao: boolean } | null) => void;

const modules = import.meta.glob('../../../src/mocks/auth-methods.ts');

async function setter(): Promise<Setter> {
	const load = Object.values(modules)[0];
	expect(load, 'src/mocks/auth-methods.ts가 있어야 한다(README "모의 API 이름")').toBeDefined();
	const mod = (await load!()) as { setMockAuthMethods?: unknown };
	expect(typeof mod.setMockAuthMethods, 'setMockAuthMethods를 내보내야 한다').toBe('function');
	return mod.setMockAuthMethods as Setter;
}

async function methods(): Promise<unknown> {
	const res = await request('GET', '/auth/methods');
	expect(res.status).toBe(200);
	return res.data;
}

afterEach(async () => {
	const load = Object.values(modules)[0];
	if (!load) return;
	const mod = (await load()) as { setMockAuthMethods?: Setter };
	mod.setMockAuthMethods?.(null);
});

describe('mock GET /auth/methods (#649)', () => {
	it('defaults_to_both_true_with_exactly_two_keys', async () => {
		const body = await methods();
		expect(body).toEqual({ phone: true, kakao: true });
		expect(Object.keys(body as object).sort()).toEqual(['kakao', 'phone']);
	});

	for (const [id, value] of [
		['phone_only', { phone: true, kakao: false }],
		['kakao_only', { phone: false, kakao: true }],
		['both_off', { phone: false, kakao: false }]
	] as const) {
		it(`a_test_can_set_${id}`, async () => {
			const set = await setter();
			set({ ...value });
			expect(await methods()).toEqual(value);
		});
	}

	it('null_returns_to_the_default', async () => {
		const set = await setter();
		set({ phone: false, kakao: false });
		set(null);
		expect(await methods()).toEqual({ phone: true, kakao: true });
	});

	it('the_value_is_the_same_when_logged_in', async () => {
		const set = await setter();
		set({ phone: false, kakao: true });
		const login = await request('POST', '/auth/otp/verify', { body: { phone: '01012340649', code: '123456' } });
		expect(login.status).toBe(200);
		expect(await methods()).toEqual({ phone: false, kakao: true });
	});
});
