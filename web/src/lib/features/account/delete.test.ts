// 계정 삭제 미리 보기의 화면 모델(계약 accounts-delete "GET /me/delete/preview", auth "GET /auth/me" user.login_method·phone).
// 카카오 계정(#30)은 phone이 null이고 문자 인증 대신 카카오로 다시 확인한다. 답 개수는 화면 모델에 넣지 않는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, ApiResponse } from '#lib/api/index.js';

let replies: Record<string, () => ApiResponse> = {};
const res = (status: number, data: unknown = null): ApiResponse => ({
	status,
	ok: status >= 200 && status < 300,
	headers: new Headers(),
	data
});
const client: ApiClient = {
	request: (method, path) => {
		const r = replies[`${method} ${path}`];
		return Promise.resolve(r ? r() : res(500, { error: 'unexpected' }));
	}
};

vi.mock('#lib/features/auth/index.js', async (orig) => ({
	...(await orig<object>()),
	startSession: () => Promise.resolve(client)
}));

const { loadPreview } = await import('./delete');

const PREVIEW = { answer_count: 4, seasons_to_delete: [{ id: 's1', title: '혼자' }], seasons_to_keep: [] };

beforeEach(() => {
	replies = { 'GET /me/delete/preview': () => res(200, PREVIEW) };
});

describe('loadPreview', () => {
	it('번호 계정: 로그인 방법 phone과 서버가 준 가린 번호', async () => {
		replies['GET /auth/me'] = () => res(200, { user: { id: 'u', phone: '+8210****5678', login_method: 'phone' } });
		expect(await loadPreview()).toEqual({
			kind: 'ok',
			value: {
				seasonsToDelete: [{ id: 's1', title: '혼자' }],
				seasonsToKeep: [],
				loginMethod: 'phone',
				maskedPhone: '010-****-5678'
			}
		});
	});

	it('모양이 계약과 다른 번호는 null(서버 값을 그대로 보이지 않는다, #399)', async () => {
		for (const phone of ['010-****-5678', '+82105551234', 'abc']) {
			replies['GET /auth/me'] = () => res(200, { user: { id: 'u', phone, login_method: 'phone' } });
			const out = await loadPreview();
			expect(out.kind === 'ok' && out.value.maskedPhone).toBeNull();
		}
	});

	it('카카오 계정: 로그인 방법 kakao, 번호는 null(빈 글로 바꾸지 않는다)', async () => {
		replies['GET /auth/me'] = () => res(200, { user: { id: 'u', phone: null, login_method: 'kakao' } });
		const out = await loadPreview();
		expect(out.kind === 'ok' && out.value.loginMethod).toBe('kakao');
		expect(out.kind === 'ok' && out.value.maskedPhone).toBeNull();
		expect(JSON.stringify(out)).not.toContain('answer_count');
	});

	it('login_method가 없는 응답은 번호 계정으로 본다', async () => {
		replies['GET /auth/me'] = () => res(200, { user: { id: 'u', phone: '+8210****5678' } });
		const out = await loadPreview();
		expect(out.kind === 'ok' && out.value.loginMethod).toBe('phone');
	});
});
