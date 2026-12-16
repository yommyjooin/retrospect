// 모의 API의 얼굴 바꾸기(#487)가 계약 answers 모양이다: GET /me/profile의 icon_changeable,
// PUT /me/icon 검사 순서 1–6과 응답 {icon, icon_changeable}, 후보에서 지금 아이콘·잡아 둔 아이콘 빼기, 내 답의 작성자 아이콘이 지금 아이콘.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';
import { iconKeyOf } from './profile';
import { OTHERS, state, type Icon } from './state';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: API_BASE_URL,
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

async function login(tail: string): Promise<void> {
	const phone = `0101234${tail}`;
	await api.request('POST', '/auth/otp/request', { body: { phone } });
	const res = await api.request('POST', '/auth/otp/verify', { body: { phone, code: '123456' } });
	expect(res.status).toBe(200);
}

const profile = async () => (await api.request('GET', '/me/profile')).data as { icon: Icon | null; icon_changeable: boolean };
const candidates = async () => ((await api.request('POST', '/me/icon-candidates')).data as { candidates: Icon[] }).candidates;
const putIcon = (icon: unknown) => api.request('PUT', '/me/icon', { body: { icon } });

describe('PUT /me/icon (#487)', () => {
	it('a new account has one ticket; the change uses it and the profile follows', async () => {
		await login('0000');
		expect((await profile()).icon_changeable).toBe(true);
		const [next, other] = await candidates();
		const before = (await profile()).icon;
		const res = await putIcon(next);
		expect(res.status).toBe(200);
		expect(res.data).toEqual({ icon: next, icon_changeable: false });
		expect(await profile()).toMatchObject({ icon: next, icon_changeable: false });
		// 변경권 0: 다른 얼굴은 409, 같은 얼굴은 200(응답을 못 받고 다시 보낸 요청)
		const again = await putIcon(other);
		expect(again.status).toBe(409);
		expect(again.data).toEqual({ error: 'icon_change_unavailable' });
		expect((await putIcon(next)).status).toBe(200);
		// 떠난 얼굴은 후보에 나오지 않는다(30일 잡아 둠)
		const keys = (await candidates()).map(iconKeyOf);
		expect(keys).not.toContain(iconKeyOf(before as Icon));
		expect(keys).not.toContain(iconKeyOf(next as Icon));
	});

	it('4206 has no ticket left', async () => {
		await login('4206');
		expect((await profile()).icon_changeable).toBe(false);
	});

	it('checks in contract order: invalid_body, invalid_icon, then taken by others', async () => {
		await login('0000');
		const bad = await api.request('PUT', '/me/icon', { body: [] });
		expect(bad.status).toBe(400);
		expect(bad.data).toEqual({ error: 'invalid_body' });
		const me = (await profile()).icon as Icon;
		expect((await putIcon({ ...me, skin: 9 })).data).toEqual({ error: 'invalid_icon' });
		const res = await putIcon(OTHERS[0]!.author_icon);
		expect(res.status).toBe(409);
		expect(res.data).toEqual({ error: 'icon_taken' });
	});

	it('candidates are 8 and never the current icon', async () => {
		await login('0000');
		const me = (await profile()).icon as Icon;
		const list = await candidates();
		expect(list).toHaveLength(8);
		expect(list.map(iconKeyOf)).not.toContain(iconKeyOf(me));
		expect(new Set(list.map(iconKeyOf)).size).toBe(8);
	});

	it('without a nickname the change is 409 profile_required and the profile is not changeable', async () => {
		await login('1111');
		state.nickname = null;
		state.icon = null;
		const res = await putIcon({});
		expect(res.status).toBe(409);
		expect(res.data).toEqual({ error: 'profile_required' });
		expect((await profile()).icon_changeable).toBe(false);
	});
});
