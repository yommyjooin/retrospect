// 모의 API: 계정 삭제(계약 accounts-delete.md). 번호 계정은 인증번호(#171), 카카오 계정은 카카오 다시 확인(#30).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 계정 삭제). 항목 하나에 한 줄로 쓴다:
// - 미리 보기는 모의 내 시즌(seasons.ts M1NE-*)에서 남의 답이 없는 시즌을 "함께 지워지는 시즌", 있는 시즌을 "주인 없이 남는 시즌"으로 준다. (#171)
// - 삭제 인증번호 123456이 맞다(204, 로그아웃 상태가 된다). (#171)
// - 삭제 인증번호 503503은 확인 503(아무것도 지워지지 않음, "다시 확인"). (#171)
// - 삭제 인증번호 999999는 확인 429(잠금, Retry-After 700초). (#171)
// - 미리 보기를 연 뒤 두 번째 "인증번호 받기"(다시 받기)는 503(문자를 보내지 못했을 수 있음). (#171)
// - POST /me/delete/kakao: 로그인한 카카오 계정과 같은 회원이면 204(로그아웃), 다르면 400 kakao_mismatch. 번호 계정이면 409 wrong_login_method. (#30)
// - 카카오 계정의 POST /me/delete/otp·POST /me/delete는 인증 바로 뒤 409 wrong_login_method(본문이 깨져 있어도). (#30)
import { http, HttpResponse } from 'msw';
import { checkKakao } from './auth';
import { forgetOwnedSeasons, ownedForDelete } from './seasons';
import { body, err, state, unauthorized } from './state';
import { apiUrl } from './apiUrl';

let codeRequests = 0;

/** 204: 계정과 내 것을 지우고 로그아웃 상태로 */
function deleteAccount(): HttpResponse<null> {
	state.loggedIn = false;
	state.nickname = null;
	state.icon = null;
	// 지금 이름과 잡아 둔 이름 모두 바로 풀린다(계약 answers nickname_holds ON DELETE CASCADE, #283)
	state.nicknameTickets = 1;
	state.nicknameHolds = {};
	// 지금 아이콘과 잡아 둔 아이콘도 바로 풀린다(#487)
	state.iconTickets = 1;
	state.iconHolds = {};
	state.mine = [];
	// 말풍선 목록도 계정 행과 함께 지워진다(계약 azits "지우기", #552)
	state.bubbles = [];
	state.kakaoMember = null;
	forgetOwnedSeasons();
	return new HttpResponse(null, { status: 204 });
}

export const accountHandlers = [
	http.get(apiUrl('/me/delete/preview'), () => {
		if (!state.loggedIn) return unauthorized();
		const { toDelete, toKeep } = ownedForDelete();
		return HttpResponse.json({
			answer_count: state.mine.length,
			seasons_to_delete: toDelete,
			seasons_to_keep: toKeep
		});
	}),
	http.post(apiUrl('/me/delete/otp'), () => {
		if (!state.loggedIn) return unauthorized();
		if (state.loginMethod === 'kakao') return err(409, 'wrong_login_method');
		codeRequests += 1;
		if (codeRequests % 2 === 0) return err(503, 'unavailable');
		return HttpResponse.json({ expires_in: 180, resend_after: 60 }, { status: 202 });
	}),
	http.post(apiUrl('/me/delete'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		if (state.loginMethod === 'kakao') return err(409, 'wrong_login_method');
		const code = (await body(request)).code;
		if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) return err(400, 'invalid_code');
		if (code === '503503') return err(503, 'unavailable');
		if (code === '999999') return err(429, 'too_many_requests', { 'Retry-After': '700' });
		if (code !== '123456') return err(400, 'invalid_code');
		return deleteAccount();
	}),
	http.post(apiUrl('/me/delete/kakao'), async ({ request }) => {
		const b = await body(request);
		if (!state.loggedIn) {
			state.kakaoState = null;
			return unauthorized();
		}
		if (state.loginMethod !== 'kakao') {
			state.kakaoState = null;
			return err(409, 'wrong_login_method');
		}
		const r = checkKakao(b, 'account_delete');
		if (!r.ok) return r.res;
		if (r.member !== state.kakaoMember) return err(400, 'kakao_mismatch');
		return deleteAccount();
	})
];
