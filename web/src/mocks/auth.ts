// 모의 API: 서버 상태와 인증(계약 auth).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 로그인). 항목 하나에 한 줄로 쓴다:
// - 인증번호: 123456이 맞다. (#89)
// - 인증번호 999999는 확인 429(잠금). (#89)
// - 번호 끝자리 0000: 쓰던 번호(닉네임 "털실"과 아이콘). (#89)
// - 번호 끝자리 1111: 쓰던 번호(닉네임 전). (#89)
// - 번호 끝자리 4201·4202·4203: 받기 429(42·1800·86400초). (#89)
// - 번호 끝자리 4206: 쓰던 번호(닉네임 "털실"), 얼굴 변경권 0장(닉네임만 고칠 수 있음, 프로필 수정에서 얼굴이 "이미 바꿨어요."). (#487)
// - 번호 끝자리 4205: 쓰던 번호(닉네임 "털실"), 닉네임 변경권 0장(얼굴만 고칠 수 있음, 예전 이름 "보리"를 잡아 둠). (#487, 옛 30일 잠김 계정을 바꿨다)
// - 번호 끝자리 4207: 쓰던 번호(닉네임 "털실"), 얼굴·닉네임 변경권 모두 0장(고칠 것 없음: 더보기에 링크·배지 없음). (#487)
// - 번호 끝자리 4891~4895: 쓰던 번호(닉네임 "털실"과 아이콘). GET /me/azit의 기념품이 번호마다 고정이다(azit.ts). (#489)
// - 로그인(POST /auth/otp/verify): X-Client: web이면 본문에 token 없음(웹 세션), 없으면 token 있음(앱 모양). (#80)
// - 카카오 start의 authorize_url은 같은 출처 개발용 화면 /dev/kakao(VITE_DEMO_ROUTES=1)다. 거기서 결과(새 계정·쓰던 계정·다른 계정·취소·카카오 오류·state 틀림·코드 거절·503)를 고른다. (#30)
// - 카카오 code mock-new: 새 카카오 계정(닉네임 전). mock-known: 쓰던 카카오 계정(닉네임 "귤빛"). mock-other: 다른 카카오 계정. (#30)
// - 카카오 code mock-expired: 400 invalid_code. mock-down: 503. state가 마지막 start와 다르거나 목적이 다르면 400 invalid_state. (#30)
import { http, HttpResponse } from 'msw';
import { body, carryForKakao, err, icon, state, unauthorized } from './state';
import { apiUrl } from './apiUrl';

/** 모의 카카오 회원(code → 회원번호 자리, 닉네임·아이콘) */
const KAKAO_MEMBERS: Record<string, { member: string; userId: string; nickname: string | null }> = {
	'mock-new': { member: 'new', userId: '0b7d2c1e-0000-4000-8000-0000000000dd', nickname: null },
	'mock-known': { member: 'known', userId: '0b7d2c1e-0000-4000-8000-0000000000bb', nickname: '귤빛' },
	'mock-other': { member: 'other', userId: '0b7d2c1e-0000-4000-8000-0000000000cc', nickname: null }
};

/** 카카오 엔드포인트 공통: state 대조(쿠키 흉내)와 코드 판정. 응답마다 state를 지운다(한 번만 쓴다) */
export function checkKakao(
	b: Record<string, unknown>,
	purpose: 'login' | 'account_delete'
): { ok: true; member: string; userId: string; nickname: string | null } | { ok: false; res: Response } {
	const saved = state.kakaoState;
	state.kakaoState = null;
	if (!saved || typeof b.state !== 'string' || b.state !== saved.state || saved.purpose !== purpose)
		return { ok: false, res: err(400, 'invalid_state') };
	if (typeof b.code !== 'string' || b.code === '' || b.code === 'mock-expired') return { ok: false, res: err(400, 'invalid_code') };
	if (b.code === 'mock-down') return { ok: false, res: err(503, 'unavailable') };
	const m = KAKAO_MEMBERS[b.code];
	if (!m) return { ok: false, res: err(400, 'invalid_code') };
	return { ok: true, ...m };
}

const authUser = () => ({
	id: state.userId,
	phone: state.loginMethod === 'kakao' ? null : state.maskedPhone,
	login_method: state.loginMethod
});

/** 쓰던 번호(번호 끝자리): 닉네임 "털실"과 아이콘이 이미 있고 함께한 시즌(J01N-*)이 있는 계정. 그 밖의 번호는 처음 오는 사람이다 */
const KNOWN_TAILS = ['0000', '4205', '4206', '4207', '4891', '4892', '4893', '4894', '4895'];
/** 지금 로그인한 번호가 쓰던 번호인가 */
export const isKnownAccount = () => KNOWN_TAILS.includes(state.maskedPhone?.slice(-4) ?? '');

const digitsOf = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : '');
const isMobile = (d: string) => /^01[016789]\d{7,8}$/.test(d);

export const authHandlers = [
	http.get(apiUrl('/health'), () => HttpResponse.json({ status: 'ok' })),

	http.get(apiUrl('/auth/me'), () =>
		state.loggedIn ? HttpResponse.json({ user: authUser() }) : unauthorized()
	),
	http.post(apiUrl('/auth/logout'), () => {
		if (!state.loggedIn) return unauthorized();
		state.loggedIn = false;
		return new HttpResponse(null, { status: 204 });
	}),
	http.post(apiUrl('/auth/otp/request'), async ({ request }) => {
		const d = digitsOf((await body(request)).phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		const limits: Record<string, string> = { '4201': '42', '4202': '1800', '4203': '86400' };
		const ra = limits[d.slice(-4)];
		if (ra) return err(429, 'too_many_requests', { 'Retry-After': ra });
		return HttpResponse.json({ expires_in: 180, resend_after: 60 }, { status: 202 });
	}),
	http.post(apiUrl('/auth/otp/verify'), async ({ request }) => {
		const b = await body(request);
		const d = digitsOf(b.phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		if (b.code === '999999') return err(429, 'too_many_requests', { 'Retry-After': '3600' });
		if (b.code !== '123456') return err(400, 'invalid_code');
		const tail = d.slice(-4);
		state.loggedIn = true;
		state.loginMethod = 'phone';
		state.maskedPhone = `+82${d.slice(1, 3)}****${tail}`;
		state.kakaoMember = null;
		const known = KNOWN_TAILS.includes(tail);
		state.nickname = known ? '털실' : null;
		state.icon = known ? icon(1, 1, 2) : null;
		const nicknameUsed = tail === '4205' || tail === '4207';
		state.nicknameTickets = nicknameUsed ? 0 : 1;
		state.nicknameHolds = nicknameUsed ? { 보리: Date.now() + 28 * 86_400_000 } : {};
		state.nicknameFailedOnce = false;
		state.suggestionAcceptedAt = [];
		state.mine = [];
		// 다른 계정이 들어왔다: 말풍선 목록은 계정마다 따로다(#552)
		state.bubbles = [];
		state.lastSummaryAt = null;
		state.revealSeen = {};
		state.batches = 0;
		state.candidatesLimited = tail === '4204';
		state.iconTakenOnce = false;
		state.iconTickets = tail === '4206' || tail === '4207' ? 0 : 1;
		state.iconHolds = {};
		// 계약 auth "웹 세션": 웹 요청(X-Client: web)은 본문에 token이 없다(세션은 쿠키). 그 밖은 앱 모양(token 있음).
		const login = {
			expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
			user: authUser(),
			is_new_user: !known && tail !== '1111'
		};
		const web = request.headers.get('X-Client') === 'web';
		return HttpResponse.json(web ? login : { token: 'mock-token-not-for-web', ...login });
	}),
	http.post(apiUrl('/auth/kakao/start'), async ({ request }) => {
		const purpose = (await body(request)).purpose;
		if (purpose !== 'login' && purpose !== 'account_delete') return err(400, 'invalid_body');
		const st = `mock-state-${Math.random().toString(36).slice(2, 10)}`;
		state.kakaoState = { state: st, purpose };
		carryForKakao();
		const back = new URL('/dev/kakao', globalThis.location?.origin ?? 'http://localhost:5173');
		back.searchParams.set('state', st);
		return HttpResponse.json({ authorize_url: back.toString() });
	}),
	http.post(apiUrl('/auth/kakao/login'), async ({ request }) => {
		const r = checkKakao(await body(request), 'login');
		if (!r.ok) return r.res;
		state.loggedIn = true;
		state.userId = r.userId;
		state.loginMethod = 'kakao';
		state.maskedPhone = null;
		state.kakaoMember = r.member;
		state.nickname = r.nickname;
		state.icon = r.nickname ? icon(4, 2, 5) : null;
		state.nicknameTickets = 1;
		state.nicknameHolds = {};
		state.suggestionAcceptedAt = [];
		state.mine = [];
		state.bubbles = [];
		state.batches = 0;
		state.candidatesLimited = false;
		state.iconTakenOnce = false;
		state.iconTickets = 1;
		state.iconHolds = {};
		return HttpResponse.json({
			expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
			user: authUser(),
			is_new_user: r.member !== 'known'
		});
	})
];
