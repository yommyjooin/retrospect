// 모의 API: 계정 삭제(계약 accounts-delete.md).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 계정 삭제). 항목 하나에 한 줄로 쓴다:
// - 미리 보기는 모의 내 시즌(seasons.ts M1NE-*)에서 남의 답이 없는 시즌을 "함께 지워지는 시즌", 있는 시즌을 "주인 없이 남는 시즌"으로 준다. (#171)
// - 삭제 인증번호 123456이 맞다(204, 로그아웃 상태가 된다). (#171)
// - 삭제 인증번호 503503은 확인 503(아무것도 지워지지 않음, "다시 확인"). (#171)
// - 삭제 인증번호 999999는 확인 429(잠금, Retry-After 700초). (#171)
// - 미리 보기를 연 뒤 두 번째 "인증번호 받기"(다시 받기)는 503(문자를 보내지 못했을 수 있음). (#171)
import { http, HttpResponse } from 'msw';
import { forgetOwnedSeasons, ownedForDelete } from './seasons';
import { body, err, state, unauthorized } from './state';

let codeRequests = 0;

export const accountHandlers = [
	http.get('*/me/delete/preview', () => {
		if (!state.loggedIn) return unauthorized();
		const { toDelete, toKeep } = ownedForDelete();
		return HttpResponse.json({
			answer_count: state.mine.length,
			seasons_to_delete: toDelete,
			seasons_to_keep: toKeep
		});
	}),
	http.post('*/me/delete/otp', () => {
		if (!state.loggedIn) return unauthorized();
		codeRequests += 1;
		if (codeRequests % 2 === 0) return err(503, 'unavailable');
		return HttpResponse.json({ expires_in: 180, resend_after: 60 }, { status: 202 });
	}),
	http.post('*/me/delete', async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		const code = (await body(request)).code;
		if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) return err(400, 'invalid_code');
		if (code === '503503') return err(503, 'unavailable');
		if (code === '999999') return err(429, 'too_many_requests', { 'Retry-After': '700' });
		if (code !== '123456') return err(400, 'invalid_code');
		state.loggedIn = false;
		state.nickname = null;
		state.icon = null;
		state.mine = [];
		forgetOwnedSeasons();
		return new HttpResponse(null, { status: 204 });
	})
];
