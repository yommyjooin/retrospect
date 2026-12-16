// 모의 API(#171): 시즌 만들기·관리와 계정 삭제가 api 클라이언트와 맞물린다(npm run dev로 흐름 04를 손으로 돌 때).
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: API_BASE_URL,
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

type Season = { id: string; invite_code: string; visibility: string; closed: boolean; questions: { id: string; answer_phase: string }[] };

describe('모의 API 흐름 04', () => {
	it('로그인 → 만들기 → 내 시즌 → 누가·닫기 → 지우는 사이 남김 → 계정 삭제', async () => {
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012340000', code: '123456' } });
		const reveal = new Date(Date.now() + 5 * 86_400_000).toISOString();
		const created = await api.request('POST', '/seasons', {
			body: {
				title: '우리 연말',
				reveal_at: reveal,
				visibility: 'private',
				question_set: 'custom',
				questions: [
					{ text: '요즘 낙은?', answer_phase: 'before_reveal', zone: 'present' },
					{ text: '읽는 기분은?', answer_phase: 'after_reveal' }
				]
			}
		});
		expect(created.status).toBe(201);
		const season = (created.data as { season: Season }).season;
		expect(season.visibility).toBe('private');
		// 혼자 시즌은 초대 코드로 열리지 않는다
		expect((await api.request('GET', '/invites/{code}', { params: { code: season.invite_code } })).status).toBe(404);
		const mine = (await api.request('GET', '/seasons')).data as { seasons: Season[] };
		expect(mine.seasons.some((s) => s.invite_code === season.invite_code)).toBe(true);

		// 누가는 계약 PUT. PATCH /seasons/{id}는 이름만 받고 다른 키는 무시한다: title이 없으면 400 invalid_title(계약 #280)
		const put = await api.request('PUT', '/seasons/{season_id}/visibility', {
			params: { season_id: season.id },
			body: { visibility: 'link' }
		});
		expect((put.data as { season: Season }).season.visibility).toBe('link');
		const viaPatch = await api.request('PATCH', '/seasons/{season_id}', {
			params: { season_id: season.id },
			body: { visibility: 'private' }
		});
		expect(viaPatch.data).toEqual({ error: 'invalid_title' });
		// 전환 시각은 계약 #330 PUT /seasons/{id}/past-season-at(공개일 + 1–90일)
		const pastAt = new Date(Date.parse(reveal) + 30 * 86_400_000).toISOString();
		const changed = await api.request('PUT', '/seasons/{season_id}/past-season-at', {
			params: { season_id: season.id },
			body: { past_season_at: pastAt }
		});
		expect(Date.parse((changed.data as { season: { past_season_at: string } }).season.past_season_at)).toBe(Date.parse(pastAt));
		const tooFar = await api.request('PUT', '/seasons/{season_id}/past-season-at', {
			params: { season_id: season.id },
			body: { past_season_at: new Date(Date.parse(reveal) + 91 * 86_400_000).toISOString() }
		});
		expect(tooFar.data).toEqual({ error: 'invalid_past_season_at' });
		// 공개일을 바꾸면 응답의 past_season_at이 주인이 정한 간격(30일)을 지킨 채 따라온다(#330)
		const later = new Date(Date.parse(reveal) + 2 * 86_400_000).toISOString();
		const moved = await api.request('PUT', '/seasons/{season_id}/reveal-at', {
			params: { season_id: season.id },
			body: { reveal_at: later }
		});
		const after = (moved.data as { season: Season & { past_season_at: string } }).season;
		expect(Date.parse(after.past_season_at) - Date.parse(later)).toBe(30 * 86_400_000);
		const before = season.questions.find((q) => q.answer_phase === 'before_reveal');
		const last = await api.request('DELETE', '/seasons/{season_id}/questions/{question_id}', {
			params: { season_id: season.id, question_id: before?.id ?? '' }
		});
		expect(last.data).toEqual({ error: 'last_question' });

		const race = mine.seasons.find((s) => s.invite_code === 'M1NE-FFFF');
		const del = await api.request('DELETE', '/seasons/{season_id}', { params: { season_id: race?.id ?? '' } });
		expect(del.data).toEqual({ error: 'others_answered' });
		const closed = await api.request('POST', '/seasons/{season_id}/close', { params: { season_id: race?.id ?? '' } });
		expect((closed.data as { season: Season }).season.closed).toBe(true);

		const preview = (await api.request('GET', '/me/delete/preview')).data as { seasons_to_delete: unknown[] };
		expect(preview.seasons_to_delete.length).toBeGreaterThan(0);
		expect((await api.request('POST', '/me/delete/otp')).status).toBe(202);
		expect((await api.request('POST', '/me/delete', { body: { code: '503503' } })).status).toBe(503);
		expect((await api.request('POST', '/me/delete', { body: { code: '123456' } })).status).toBe(204);
		expect((await api.request('GET', '/auth/me')).status).toBe(401);
	});
});

describe('모의 J01N-CCCC: 닫힌 시즌 × 나만 보는 답만 있는 사람 (#428)', () => {
	it('summary null, 답 목록은 나만 보는 답 하나, 연출 본 기록 403', async () => {
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012340000', code: '123456' } });
		const params = { code: 'J01N-CCCC' };
		const sum = (await api.request('GET', '/invites/{code}/summary', { params })).data as { season: { closed: boolean }; viewer: { is_participant: boolean }; summary: unknown };
		expect(sum.season.closed).toBe(true);
		expect(sum.viewer.is_participant).toBe(false);
		expect(sum.summary).toBeNull();
		const list = (await api.request('GET', '/invites/{code}/answers', { params })).data as { answers: { is_mine: boolean; is_private: boolean; question_id: string }[] };
		expect(list.answers).toHaveLength(1);
		expect(list.answers[0]).toMatchObject({ is_mine: true, is_private: true });
		expect((await api.request('POST', '/invites/{code}/reveal-seen', { params })).status).toBe(403);
	});
});
