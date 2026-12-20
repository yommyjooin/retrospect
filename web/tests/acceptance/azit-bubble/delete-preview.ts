// 계정 삭제 미리 보기를 여는 손잡이(#552 "아지트 말풍선" 줄). 가짜 API는 ../flow-04/fake-api.ts(시계 건드리지 않음, ../account-delete와 같다).
import { expect, type Page } from '@playwright/test';
import { installApi, type DeletePreview, type FakeApi } from '../flow-04/fake-api';

export const WITH_ANSWERS: DeletePreview = {
	answer_count: 37,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};
export const NOTHING: DeletePreview = { answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] };

export type Method = 'phone' | 'kakao';

export async function openDeletePreview(page: Page, preview: DeletePreview, method: Method = 'phone'): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview: preview }, { clock: false });
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn
			? {
					status: 200,
					body: {
						user: { id: a.userId, phone: method === 'kakao' ? null : '+8210****5678', login_method: method }
					}
				}
			: undefined
	);
	await page.goto('/more/delete');
	await expect(page.getByRole('listitem').first()).toBeVisible();
	return api;
}

export const bubbleRow = (p: Page) => p.getByRole('listitem').filter({ hasText: /^\s*아지트 말풍선\s*$/ });

