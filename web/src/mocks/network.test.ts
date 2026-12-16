// 개발 서버 모의 API가 번호·인증번호·답 본문을 콘솔에 찍지 않는다(web-client-auth.md 2-6 1, #89 QA).
// hooks.client.ts와 같은 설정(mockNetworkOptions)으로 MSW 네트워크를 띄우고 흐름 01 요청을 보낸 뒤 콘솔 출력을 본다.
import { readFileSync } from 'node:fs';
import { FetchInterceptor } from '@mswjs/interceptors/fetch';
import { defineNetwork, InterceptorSource } from 'msw/experimental';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';
import { mockNetworkOptions } from './network';

const PHONE = '01098765432';
const OTP = '123456';
const BODY = '콘솔표식-바다 앞 작은 카페';
const BASE = API_BASE_URL;
const METHODS = ['log', 'info', 'warn', 'error', 'debug', 'group', 'groupCollapsed', 'groupEnd'] as const;

async function walkFlow(options: { quiet: boolean }): Promise<string> {
	const spies = METHODS.map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
	const base = mockNetworkOptions(handlers);
	const network = defineNetwork({
		sources: [new InterceptorSource({ interceptors: [new FetchInterceptor()] })],
		...base,
		context: { ...base.context, quiet: options.quiet }
	});
	network.enable();
	const api = createApiClient({
		baseUrl: BASE,
		transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
	});
	const code = { code: '7K3M-Q9TD' };
	try {
		await api.request('POST', '/auth/otp/request', { body: { phone: PHONE } });
		await api.request('POST', '/auth/otp/verify', { body: { phone: PHONE, code: OTP } });
		const cands = (await api.request('POST', '/me/icon-candidates')).data as { candidates: unknown[] };
		await api.request('POST', '/me/profile', { body: { nickname: '콘솔지니', icon: cands.candidates[0] } });
		const season = (await api.request('GET', '/invites/{code}', { params: code })).data as {
			season: { questions: { id: string }[] };
		};
		await api.request('POST', '/invites/{code}/answers', {
			params: code,
			body: { question_id: season.season.questions[0]?.id, body: BODY }
		});
		await new Promise((r) => setTimeout(r, 50)); // 로그는 응답 뒤에 찍힌다
	} finally {
		network.disable();
	}
	const out = spies.flatMap((s) => s.mock.calls).map((c) => JSON.stringify(c)).join('\n');
	for (const s of spies) s.mockRestore();
	return out;
}

afterEach(() => vi.restoreAllMocks());

describe('모의 API 콘솔', () => {
	it('개발 서버 설정은 quiet이라 번호·인증번호·답 본문을 찍지 않는다', async () => {
		expect(mockNetworkOptions(handlers).context.quiet).toBe(true);
		const out = await walkFlow({ quiet: true });
		for (const secret of [PHONE, OTP, BODY]) expect(out).not.toContain(secret);
	});

	it('검사 틀: quiet을 끄면 MSW가 요청 본문을 찍는다(위 검사가 빈 검사가 아니다)', async () => {
		const out = await walkFlow({ quiet: false });
		expect(out).toContain(PHONE);
	});

	it('hooks.client.ts가 이 설정으로 네트워크를 켠다', () => {
		const hooks = readFileSync(new URL('../hooks.client.ts', import.meta.url), 'utf8');
		expect(hooks).toMatch(/network\.configure\(mockNetworkOptions\(handlers\)\)/);
	});
});
