// 모의 API: 서버 상태와 인증(계약 auth).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 로그인). 항목 하나에 한 줄로 쓴다:
// - 인증번호: 123456이 맞다. (#89)
// - 인증번호 999999는 확인 429(잠금). (#89)
// - 번호 끝자리 0000: 쓰던 번호(닉네임 "털실"과 아이콘). (#89)
// - 번호 끝자리 1111: 쓰던 번호(닉네임 전). (#89)
// - 번호 끝자리 4201·4202·4203: 받기 429(42·1800·86400초). (#89)
// - 로그인(POST /auth/otp/verify): X-Client: web이면 본문에 token 없음(웹 세션), 없으면 token 있음(앱 모양). (#80)
import { http, HttpResponse } from 'msw';
import { body, err, icon, state, unauthorized } from './state';

const digitsOf = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : '');
const isMobile = (d: string) => /^01[016789]\d{7,8}$/.test(d);

export const authHandlers = [
	http.get('*/health', () => HttpResponse.json({ status: 'ok' })),

	http.get('*/auth/me', () =>
		state.loggedIn ? HttpResponse.json({ user: { id: state.userId, phone: '010-****-0000' } }) : unauthorized()
	),
	http.post('*/auth/logout', () => {
		if (!state.loggedIn) return unauthorized();
		state.loggedIn = false;
		return new HttpResponse(null, { status: 204 });
	}),
	http.post('*/auth/otp/request', async ({ request }) => {
		const d = digitsOf((await body(request)).phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		const limits: Record<string, string> = { '4201': '42', '4202': '1800', '4203': '86400' };
		const ra = limits[d.slice(-4)];
		if (ra) return err(429, 'too_many_requests', { 'Retry-After': ra });
		return HttpResponse.json({ expires_in: 180, resend_after: 60 }, { status: 202 });
	}),
	http.post('*/auth/otp/verify', async ({ request }) => {
		const b = await body(request);
		const d = digitsOf(b.phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		if (b.code === '999999') return err(429, 'too_many_requests', { 'Retry-After': '3600' });
		if (b.code !== '123456') return err(400, 'invalid_code');
		const tail = d.slice(-4);
		state.loggedIn = true;
		state.nickname = tail === '0000' ? '털실' : null;
		state.icon = tail === '0000' ? icon(1, 1, 2) : null;
		state.mine = [];
		state.lastSummaryAt = null;
		state.revealSeen = {};
		state.batches = 0;
		state.candidatesLimited = tail === '4204';
		state.iconTakenOnce = false;
		// 계약 auth "웹 세션": 웹 요청(X-Client: web)은 본문에 token이 없다(세션은 쿠키). 그 밖은 앱 모양(token 있음).
		const login = {
			expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
			user: { id: state.userId, phone: `010-****-${tail}` },
			is_new_user: tail !== '0000' && tail !== '1111'
		};
		const web = request.headers.get('X-Client') === 'web';
		return HttpResponse.json(web ? login : { token: 'mock-token-not-for-web', ...login });
	})
];
