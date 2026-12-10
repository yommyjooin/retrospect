// #191: 개발용 모의 API(MSW handlers, npm run dev)가 계약 seasons #137을 따른다.
// InviteSeason(GET /invites/{code}, GET /invites/{code}/summary)은 공개 전 공개일 질문(after_reveal)의 text가 null,
// 공개(reveal_at)부터 저장된 글. before_reveal 질문의 text는 늘 글. SeasonDetail(시즌 주인)은 늘 글.
// 모의 내부 함수에 기대지 않고 handlers의 응답만 본다. 시각은 Date만 가짜로 옮긴다.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import { handlers } from '../../../src/mocks/handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
	vi.useRealTimers();
});
afterAll(() => server.close());

const api = createApiClient({
	baseUrl: 'http://localhost:8080',
	transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
});

type Q = { id: string; text: string | null; answer_phase: string };
type Season = { id: string; invite_code: string; reveal_at: string; questions: Q[] };

const BEFORE_TEXT = '요즘 마음이 가는 일은?';
const REVEAL_TEXT = '이 답들을 처음 읽는 기분은?';

async function createLinkSeason(revealAt: string): Promise<Season> {
	const login = await api.request('POST', '/auth/otp/verify', { body: { phone: '01012349191', code: '123456' } });
	expect(login.status).toBe(200);
	const created = await api.request('POST', '/seasons', {
		body: {
			title: '모의 공개일 질문',
			reveal_at: revealAt,
			visibility: 'link',
			question_set: 'custom',
			questions: [
				{ text: BEFORE_TEXT, answer_phase: 'before_reveal', zone: 'present' },
				{ text: REVEAL_TEXT, answer_phase: 'after_reveal' }
			]
		}
	});
	expect(created.status).toBe(201);
	return (created.data as { season: Season }).season;
}

const phaseText = (qs: Q[], phase: string) => qs.filter((q) => q.answer_phase === phase).map((q) => q.text);

async function inviteQuestions(code: string): Promise<Q[]> {
	const res = await api.request('GET', '/invites/{code}', { params: { code } });
	expect(res.status).toBe(200);
	return (res.data as { season: Season }).season.questions;
}

async function summaryQuestions(code: string): Promise<Q[]> {
	const res = await api.request('GET', '/invites/{code}/summary', { params: { code } });
	expect(res.status).toBe(200);
	return (res.data as { season: Season }).season.questions;
}

describe('mock invite season reveal question text (#137, #191)', () => {
	it('owned_link_season_before_reveal_gives_null_reveal_question_text_and_keeps_other_texts', async () => {
		const season = await createLinkSeason(new Date(Date.now() + 5 * 86_400_000).toISOString());
		// 시즌 주인의 SeasonDetail은 늘 글
		expect(phaseText(season.questions, 'after_reveal')).toEqual([REVEAL_TEXT]);

		const invite = await inviteQuestions(season.invite_code);
		expect(phaseText(invite, 'after_reveal')).toEqual([null]);
		expect(phaseText(invite, 'before_reveal')).toEqual([BEFORE_TEXT]);
		// 같은 질문의 id는 그대로 준다
		expect(invite.map((q) => q.id).sort()).toEqual(season.questions.map((q) => q.id).sort());

		const summary = await summaryQuestions(season.invite_code);
		expect(phaseText(summary, 'after_reveal')).toEqual([null]);
		expect(phaseText(summary, 'before_reveal')).toEqual([BEFORE_TEXT]);
		expect(JSON.stringify([invite, summary])).not.toContain(REVEAL_TEXT);
	});

	it('one_millisecond_before_reveal_is_still_null_and_at_reveal_the_text_is_given', async () => {
		const revealMs = Date.now() + 3 * 86_400_000;
		const season = await createLinkSeason(new Date(revealMs).toISOString());
		vi.useFakeTimers({ toFake: ['Date'] });
		// 계약 경계는 reveal_at - 1마이크로초지만 Date는 밀리초까지라 1밀리초 전으로 잰다
		vi.setSystemTime(revealMs - 1);
		expect(phaseText(await inviteQuestions(season.invite_code), 'after_reveal')).toEqual([null]);
		vi.setSystemTime(revealMs);
		expect(phaseText(await inviteQuestions(season.invite_code), 'after_reveal')).toEqual([REVEAL_TEXT]);
	});

	it('after_reveal_invite_and_summary_give_the_reveal_question_text', async () => {
		const revealMs = Date.now() + 2 * 86_400_000;
		const season = await createLinkSeason(new Date(revealMs).toISOString());
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(revealMs + 60_000);
		const invite = await inviteQuestions(season.invite_code);
		expect(phaseText(invite, 'after_reveal')).toEqual([REVEAL_TEXT]);
		expect(phaseText(invite, 'before_reveal')).toEqual([BEFORE_TEXT]);
		expect(phaseText(await summaryQuestions(season.invite_code), 'after_reveal')).toEqual([REVEAL_TEXT]);
	});
});
