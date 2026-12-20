// 모의 다이어리(#477 #480): 책장을 손으로 볼 수 있는 예시 묶음(여러 해, 이름 긴 시즌, 닫힌 시즌, 지운 시즌)과 지운 시즌 규칙.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

type Season = { id: string; title: string; reveal_at: string; is_deleted: boolean; is_closed: boolean; invite_code: string | null; answers: { id: string }[] };

describe('모의 GET /me/diary 예시 묶음', () => {
	const api = createApiClient({
		baseUrl: API_BASE_URL,
		transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
	});

	it('답이 있으면 시즌이 여럿이다: 다른 공개 해, 긴 이름, 닫힌 시즌, 지운 시즌(맨 아래)', async () => {
		await api.request('POST', '/auth/otp/request', { body: { phone: '01012340000' } });
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012340000', code: '123456' } });
		const season = (await api.request('GET', '/invites/{code}', { params: { code: '7K3M-Q9TD' } })).data as {
			season: { questions: { id: string }[] };
		};
		await api.request('POST', '/invites/{code}/answers', {
			params: { code: '7K3M-Q9TD' },
			body: { question_id: season.season.questions[0]?.id ?? '', body: '바다 앞 작은 카페' }
		});
		const { seasons } = (await api.request('GET', '/me/diary')).data as { seasons: Season[] };
		expect(seasons.length).toBeGreaterThanOrEqual(5);
		const years = new Set(seasons.filter((s) => !s.is_deleted).map((s) => new Date(s.reveal_at).getUTCFullYear()));
		expect(years.size).toBeGreaterThanOrEqual(3);
		expect(seasons.some((s) => [...s.title].length >= 30)).toBe(true);
		expect(seasons.some((s) => s.is_closed)).toBe(true);
		// 지운 시즌은 맨 아래, 그 위는 공개일 내림차순
		const flags = seasons.map((s) => s.is_deleted);
		expect(flags.lastIndexOf(false)).toBeLessThan(flags.indexOf(true));
		const live = seasons.filter((s) => !s.is_deleted).map((s) => Date.parse(s.reveal_at));
		expect(live).toEqual([...live].sort((a, b) => b - a));
	});

	it('invite_code는 지운 시즌만 null이고 나머지는 XXXX-XXXX다 (#544)', async () => {
		const { seasons } = (await api.request('GET', '/me/diary')).data as { seasons: Season[] };
		expect(seasons.length).toBeGreaterThan(0);
		for (const s of seasons) {
			if (s.is_deleted) expect(s.invite_code).toBeNull();
			else expect(s.invite_code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
		}
	});

	it('지운 시즌의 답은 고칠 수 없고(409 season_deleted) 지울 수 있다', async () => {
		const { seasons } = (await api.request('GET', '/me/diary')).data as { seasons: Season[] };
		const gone = seasons.find((s) => s.is_deleted);
		const answer = gone?.answers[0];
		expect(answer).toBeDefined();
		const patch = await api.request('PATCH', '/answers/{answer_id}', {
			params: { answer_id: answer?.id ?? '' },
			body: { is_private: true }
		});
		expect(patch.status).toBe(409);
		expect(patch.data).toEqual({ error: 'season_deleted' });
		const del = await api.request('DELETE', '/answers/{answer_id}', { params: { answer_id: answer?.id ?? '' } });
		expect(del.status).toBe(204);
		const after = (await api.request('GET', '/me/diary')).data as { seasons: Season[] };
		expect(after.seasons.some((s) => s.is_deleted)).toBe(false);
	});
});
