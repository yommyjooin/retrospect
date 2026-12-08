// 모의 API: 계정 삭제(계약 accounts-delete). 12/25 웹에는 카카오 계정의 다시 확인만 쓴다(#30).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 계정 삭제). 항목 하나에 한 줄로 쓴다:
// - GET /me/delete/preview는 답 0개, 시즌 없음. (#30)
// - POST /me/delete/kakao: 로그인한 카카오 계정과 같은 회원이면 204(로그아웃), 다르면 400 kakao_mismatch. 번호 계정이면 409 wrong_login_method. (#30)
// - 카카오 계정의 POST /me/delete/otp·POST /me/delete는 409 wrong_login_method. (#30)
import { http, HttpResponse } from 'msw';
import { checkKakao } from './auth';
import { body, err, state, unauthorized } from './state';

export const accountHandlers = [
	http.get('*/me/delete/preview', () =>
		state.loggedIn ? HttpResponse.json({ answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] }) : unauthorized()
	),
	http.post('*/me/delete/kakao', async ({ request }) => {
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
		state.loggedIn = false;
		state.nickname = null;
		state.icon = null;
		state.mine = [];
		state.kakaoMember = null;
		return new HttpResponse(null, { status: 204 });
	}),
	http.post('*/me/delete/otp', () => {
		if (!state.loggedIn) return unauthorized();
		return state.loginMethod === 'kakao' ? err(409, 'wrong_login_method') : err(503, 'unavailable');
	}),
	http.post('*/me/delete', () => {
		if (!state.loggedIn) return unauthorized();
		return state.loginMethod === 'kakao' ? err(409, 'wrong_login_method') : err(503, 'unavailable');
	})
];
