// 모의 API가 api 클라이언트와 맞물린다(서버 없이 npm run dev가 쓰는 handlers).
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, createApiClient } from '#lib/api/index.js';
import { handlers } from './handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

describe('모의 API', () => {
	const api = createApiClient({
		baseUrl: API_BASE_URL,
		transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
	});

	it('GET /auth/me는 로그인 전(401 unauthorized)이다', async () => {
		const res = await api.request('GET', '/auth/me');
		expect(res.status).toBe(401);
		expect(res.data).toEqual({ error: 'unauthorized' });
	});

	it('GET /health는 200이다', async () => {
		expect((await api.request('GET', '/health')).data).toEqual({ status: 'ok' });
	});

	it('초대 코드: 7K3M-Q9TD는 시즌, 모르는 코드는 404, 0FF1-1NE0은 끊김이다', async () => {
		const ok = await api.request('GET', '/invites/{code}', { params: { code: '7k3m-q9td' } });
		expect(ok.status).toBe(200);
		expect((await api.request('GET', '/invites/{code}', { params: { code: 'ZZZZ-ZZZZ' } })).status).toBe(404);
		await expect(api.request('GET', '/invites/{code}', { params: { code: '0FF1-1NE0' } })).rejects.toThrow();
	});

	it('공개 전 초대 시즌: 공개일 질문(after_reveal)의 text는 null, 나머지는 문장이 있다(계약 seasons InviteSeason, #137)', async () => {
		const res = await api.request('GET', '/invites/{code}', { params: { code: '7K3M-Q9TD' } });
		const { questions } = (res.data as { season: { questions: { answer_phase: string; text: string | null }[] } }).season;
		expect(questions.some((q) => q.answer_phase === 'after_reveal')).toBe(true);
		for (const q of questions) {
			if (q.answer_phase === 'after_reveal') expect(q.text).toBeNull();
			else expect(typeof q.text).toBe('string');
		}
	});

	it('흐름 01: 새 번호 → 인증번호 → 얼굴 후보 → 처음 짓기(POST /me/profile) → 남기기 → 시즌 요약에 내가 있다', async () => {
		expect((await api.request('POST', '/auth/otp/request', { body: { phone: '01012345678' } })).status).toBe(202);
		expect((await api.request('POST', '/auth/otp/verify', { body: { phone: '01012345678', code: '000000' } })).status).toBe(400);
		const login = await api.request('POST', '/auth/otp/verify', { body: { phone: '01012345678', code: '123456' } });
		expect(login.data).toMatchObject({ is_new_user: true });
		// 웹 요청(X-Client: web)의 로그인 결과에는 token이 없다(계약 auth "웹 세션")
		expect(login.data).not.toHaveProperty('token');
		// 닉네임 없는 계정의 PUT /me/nickname은 409 profile_required(처음 짓기는 POST /me/profile)
		const put = await api.request('PUT', '/me/nickname', { body: { nickname: '지니' } });
		expect(put.status).toBe(409);
		expect(put.data).toEqual({ error: 'profile_required' });
		expect((await api.request('GET', '/me/profile')).data).toEqual({ nickname: null, icon: null, nickname_changeable: false, icon_changeable: false });
		const cands = (await api.request('POST', '/me/icon-candidates')).data as { candidates: Record<string, number>[] };
		expect(cands.candidates).toHaveLength(8);
		const icon = cands.candidates[0];
		expect(Object.keys(icon ?? {})).toHaveLength(9);
		expect((await api.request('POST', '/me/profile', { body: { nickname: '몽글', icon } })).status).toBe(409);
		const bad = await api.request('POST', '/me/profile', { body: { nickname: '지니', icon: { ...icon, skin: 9 } } });
		expect(bad.data).toEqual({ error: 'invalid_icon' });
		const saved = await api.request('POST', '/me/profile', { body: { nickname: '지니', icon } });
		expect(saved.status).toBe(201);
		expect(saved.data).toEqual({ nickname: '지니', icon });
		expect((await api.request('GET', '/me/profile')).data).toEqual({ nickname: '지니', icon, nickname_changeable: true, icon_changeable: true });
		const other = await api.request('POST', '/me/profile', { body: { nickname: '다른', icon } });
		expect(other.data).toEqual({ error: 'profile_exists' });
		const season = (await api.request('GET', '/invites/{code}', { params: { code: '7K3M-Q9TD' } })).data as {
			season: { questions: { id: string }[] };
		};
		const qid = season.season.questions[0]?.id ?? '';
		const hung = await api.request('POST', '/invites/{code}/answers', {
			params: { code: '7K3M-Q9TD' },
			body: { question_id: qid, body: '바다 앞 작은 카페' }
		});
		expect(hung.status).toBe(201);
		const summary = await api.request('GET', '/invites/{code}/summary', { params: { code: '7K3M-Q9TD' } });
		expect(summary.data).toMatchObject({ viewer: { is_participant: true } });
		// 처음 들어온 참여자의 첫 요약에는 새 답이 없다(#179 QA 권고 1, #190)
		expect(summary.data).toMatchObject({ summary: { has_new_answers: false } });
		expect(JSON.stringify(summary.data)).toContain('"is_me":true');
		// 공개 전에는 남의 답 행이 오지 않는다(계약 answers, #76). 함께한 사람 수는 온다
		const answers = (await api.request('GET', '/invites/{code}/answers', { params: { code: '7K3M-Q9TD' } })).data as {
			answers: { is_mine: boolean; body: string | null }[];
		};
		expect(answers.answers.length).toBeGreaterThan(0);
		expect(answers.answers.every((a) => a.is_mine)).toBe(true);
		expect(JSON.stringify(summary.data)).not.toContain('answer_count');
		expect(summary.data).toMatchObject({ season: { people_count: 4 } });
	});

	it('흐름 02: 요약 has_new_answers(#168 임시 이름)는 bool 하나, PATCH 나만 보기·저장·다시 남기기(계약 is_private, #190)', async () => {
		// 앞 테스트의 로그인(지니)과 답 하나를 이어 쓴다. 참여자의 첫 요약(앞 테스트)은 거짓이고, 곧바로 받은 요약도 거짓
		const summary = (await api.request('GET', '/invites/{code}/summary', { params: { code: '7K3M-Q9TD' } })).data as {
			summary: { has_new_answers: unknown };
			viewer: Record<string, unknown>;
		};
		expect(summary.summary.has_new_answers).toBe(false);
		// 보태기 값 둘(#737): 참여자는 열림이고, 마감을 정하지 않았으니 마감 시각은 공개 시각이다
		expect(summary.viewer).toMatchObject({ is_owner: false, is_participant: true, reveal_seen: false, can_contribute: true });
		expect(Object.keys(summary.viewer).sort()).toEqual(['can_contribute', 'contribute_closes_at', 'is_owner', 'is_participant', 'reveal_seen']);
		const list = (await api.request('GET', '/invites/{code}/answers', { params: { code: '7K3M-Q9TD' } })).data as {
			answers: { id: string; is_private: boolean }[];
		};
		const id = list.answers[0]?.id ?? '';
		expect(list.answers[0]?.is_private).toBe(false);
		const patch = (body: unknown) => api.request('PATCH', '/answers/{answer_id}', { params: { answer_id: id }, body });
		expect((await patch({})).data).toEqual({ error: 'invalid_body' });
		expect((await patch({ is_private: 'yes' })).data).toEqual({ error: 'invalid_body' });
		// 계약 키 밖의 키만 보내면 두 키가 다 없는 것과 같다(계약: 다른 키는 무시)
		expect((await patch({ visible: false })).data).toEqual({ error: 'invalid_body' });
		// 마지막 보이는 답은 공개 전에도 나만 보기로 바꿀 수 없다(#420). 보이는 답을 하나 더 남긴 뒤에는 된다
		expect(await patch({ is_private: true })).toMatchObject({ status: 409, data: { error: 'last_visible_answer' } });
		const season = (await api.request('GET', '/invites/{code}', { params: { code: '7K3M-Q9TD' } })).data as {
			season: { questions: { id: string }[] };
		};
		const second = await api.request('POST', '/invites/{code}/answers', {
			params: { code: '7K3M-Q9TD' },
			body: { question_id: season.season.questions[1]?.id ?? '', body: '둘째 답' }
		});
		expect(second.status).toBe(201);
		expect((await patch({ is_private: true })).data).toMatchObject({ answer: { is_private: true, body: '바다 앞 작은 카페' } });
		expect((await patch({ body: '고친 글' })).data).toMatchObject({ answer: { is_private: true, body: '고친 글' } });
		expect((await patch({ body: '다시', is_private: false })).data).toMatchObject({ answer: { is_private: false, body: '다시' } });
	});

	it('새 답 반짝임 흉내(#190): 앞 요약에서 60초가 지난 요약만 has_new_answers: true, 곧바로 다음은 false', async () => {
		const flag = async () =>
			((await api.request('GET', '/invites/{code}/summary', { params: { code: '7K3M-Q9TD' } })).data as {
				summary: { has_new_answers: unknown };
			}).summary.has_new_answers;
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			const now = Date.now();
			vi.setSystemTime(now + 61_000);
			expect(await flag()).toBe(true);
			expect(await flag()).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('연출 본 기록(#190): 모의 초대 시즌은 공개 전이라 409 not_revealed, 기록이 남지 않는다', async () => {
		const seen = await api.request('POST', '/invites/{code}/reveal-seen', { params: { code: '7K3M-Q9TD' } });
		expect(seen.status).toBe(409);
		expect(seen.data).toEqual({ error: 'not_revealed' });
		const summary = await api.request('GET', '/invites/{code}/summary', { params: { code: '7K3M-Q9TD' } });
		expect(summary.data).toMatchObject({ viewer: { reveal_seen: false } });
		expect((await api.request('POST', '/invites/{code}/reveal-seen', { params: { code: 'ZZZZ-ZZZZ' } })).status).toBe(404);
	});

	it('연출 본 기록(#190): 공개 후 내 링크 시즌 M1NE-CCCC는 처음 201, 다음 200(같은 값), 요약 reveal_seen이 true', async () => {
		const code = { code: 'M1NE-CCCC' };
		const first = await api.request('POST', '/invites/{code}/reveal-seen', { params: code });
		expect(first.status).toBe(201);
		const at = (first.data as { reveal_seen_at: string }).reveal_seen_at;
		expect(Object.keys(first.data as object)).toEqual(['reveal_seen_at']);
		const again = await api.request('POST', '/invites/{code}/reveal-seen', { params: code });
		expect(again.status).toBe(200);
		expect(again.data).toEqual({ reveal_seen_at: at });
		const summary = await api.request('GET', '/invites/{code}/summary', { params: code });
		expect(summary.data).toMatchObject({ viewer: { is_owner: true, reveal_seen: true } });
		// 공개 전 내 시즌은 409
		expect((await api.request('POST', '/invites/{code}/reveal-seen', { params: { code: 'M1NE-AAAA' } })).status).toBe(409);
	});

	it('내 시즌(M1NE-*)의 답 목록이 열린다(#463): 공개 후 시즌 M1NE-CCCC는 200, 모르는 코드는 404', async () => {
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012345678', code: '123456' } });
		const ok = await api.request('GET', '/invites/{code}/answers', { params: { code: 'M1NE-CCCC' } });
		expect(ok.status).toBe(200);
		const summary = await api.request('GET', '/invites/{code}/summary', { params: { code: 'M1NE-CCCC' } });
		expect(summary.data).toMatchObject({ season: { title: '공개한 크리스마스' } });
		expect((await api.request('GET', '/invites/{code}/answers', { params: { code: 'ZZZZ-ZZZZ' } })).status).toBe(404);
	});

	it('번호 끝 4204로 로그인하면 아이콘 후보 요청이 429다', async () => {
		await api.request('POST', '/auth/otp/verify', { body: { phone: '01012344204', code: '123456' } });
		const res = await api.request('POST', '/me/icon-candidates');
		expect(res.status).toBe(429);
		expect(res.headers.get('Retry-After')).toBe('37');
	});

	it('받기 429는 Retry-After를 준다(번호 끝 4201 → 42초)', async () => {
		const res = await api.request('POST', '/auth/otp/request', { body: { phone: '01012344201' } });
		expect(res.status).toBe(429);
		expect(res.headers.get('Retry-After')).toBe('42');
	});

	describe('POST /me/icon-candidates 요청 제한(계약 answers: 60초 10번, 3600초 100번)', () => {
		// 시각만 가짜로 둔다(MSW의 타이머는 그대로). 앞선 테스트의 수락은 하루 뒤로 옮겨 창 밖으로 뺀다
		let now = Date.now() + 86_400_000;
		const cands = () => api.request('POST', '/me/icon-candidates');
		const advance = (ms: number) => {
			now += ms;
			vi.setSystemTime(now);
		};

		beforeAll(async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			vi.setSystemTime(now);
			const login = await api.request('POST', '/auth/otp/verify', { body: { phone: '01012341111', code: '123456' } });
			expect(login.status).toBe(200);
		});
		afterAll(() => {
			vi.useRealTimers();
		});

		it('60초 안 10번째는 200, 11번째는 429 + Retry-After, 거절은 세지 않는다', async () => {
			for (let i = 1; i <= 10; i += 1) {
				advance(1000);
				expect((await cands()).status, `${i}번째`).toBe(200);
			}
			// 첫 수락이 now-9초. 창 (now-60, now]에서 풀리는 데 51초
			const eleventh = await cands();
			expect(eleventh.status).toBe(429);
			expect(eleventh.data).toEqual({ error: 'too_many_requests' });
			expect(eleventh.headers.get('Retry-After')).toBe('51');
			advance(50_500);
			const still = await cands();
			expect(still.status).toBe(429);
			expect(still.headers.get('Retry-After')).toBe('1');
			// 첫 수락이 창을 벗어나는 순간(정확히 60초 뒤) 다시 수락된다
			advance(500);
			expect((await cands()).status).toBe(200);
			expect((await cands()).status).toBe(429);
		});

		it('3600초 안 100번째는 200, 101번째는 429 + 시간 제한의 Retry-After', async () => {
			advance(3_600_000);
			const start = now;
			for (let i = 1; i <= 100; i += 1) {
				if (i > 1 && (i - 1) % 10 === 0) advance(60_000);
				expect((await cands()).status, `${i}번째`).toBe(200);
			}
			// 100번째가 start+540초. 1분 제한은 풀렸지만 시간 제한이 남았다
			advance(60_000);
			const res = await cands();
			expect(res.status).toBe(429);
			expect(res.headers.get('Retry-After')).toBe(String((start + 3_600_000 - now) / 1000));
			advance(start + 3_600_000 - now);
			expect((await cands()).status).toBe(200);
		});
	});

	it('카카오(#30): start → 같은 출처 가짜 화면, login은 state 대조, 삭제는 같은 회원만 204·다르면 kakao_mismatch', async () => {
		const start = async (purpose: string) => {
			const r = await api.request('POST', '/auth/kakao/start', { body: { purpose } });
			return new URL((r.data as { authorize_url: string }).authorize_url).searchParams.get('state') ?? '';
		};
		await start('login');
		expect((await api.request('POST', '/auth/kakao/login', { body: { code: 'mock-known', state: 'wrong' } })).data).toEqual({ error: 'invalid_state' });
		let st = await start('login');
		const ok = await api.request('POST', '/auth/kakao/login', { body: { code: 'mock-known', state: st } });
		expect(ok.status).toBe(200);
		expect((ok.data as { user: unknown }).user).toEqual({ id: expect.any(String) as string, phone: null, login_method: 'kakao' });
		expect((await api.request('GET', '/auth/me')).data).toMatchObject({ user: { login_method: 'kakao', phone: null } });
		expect((await api.request('POST', '/me/delete/otp')).data).toEqual({ error: 'wrong_login_method' });
		st = await start('login');
		expect((await api.request('POST', '/me/delete/kakao', { body: { code: 'mock-known', state: st } })).data).toEqual({ error: 'invalid_state' });
		st = await start('account_delete');
		expect((await api.request('POST', '/me/delete/kakao', { body: { code: 'mock-other', state: st } })).data).toEqual({ error: 'kakao_mismatch' });
		st = await start('account_delete');
		expect((await api.request('POST', '/me/delete/kakao', { body: { code: 'mock-known', state: st } })).status).toBe(204);
		expect((await api.request('GET', '/auth/me')).status).toBe(401);
	});
});
