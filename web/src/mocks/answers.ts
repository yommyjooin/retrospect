// 모의 API: 답 남기기·목록·고치기(계약 answers).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 답). 항목 하나에 한 줄로 쓴다:
// - 답 본문에 "실패"가 있으면 503(한 번만, 다시 남기면 남는다). (#89)
// - 모의 시즌은 공개 전이라 답 목록은 내 답만 준다(남의 답 행 없음). (#76)
// - 내가 답한 시즌 J01N-*의 답 목록은 내 답(공개 전 질문마다 하나)이고, 공개 후 시즌은 남의 답 본문도 준다. (#260)
// - 답에 작성자 아이콘(author_icon)이 있다. (#76)
// - 답에 is_private가 있다(내 답에서만 true). (#168)
// - PATCH /answers/{id}는 계약 {"body"?, "is_private"?}를 받는다(나만 보기 {"is_private": true}, 저장 {"body"}, 다시 남기기 {"body", "is_private": false}). 다른 키는 무시한다. (#190)
// - GET /me/diary는 모의 시즌 하나(공개 전 링크 시즌)에 내 답을 묶어 준다. 답이 없으면 빈 목록. 다음 쪽 없음(next_cursor null). (#281)
// - DELETE /answers/{id}는 내 답을 지운다(204). 없으면 404. (#281)
// - PATCH 본문에 "실패"가 있으면 한 번 503(저장·고쳐 남기기·다시 남기기 실패 띠를 볼 때). (#168)
import { http, HttpResponse } from 'msw';
import { joinedAnswers, joinedByCode, participant, seasonGate } from './seasons';
import { body, err, icon, QUESTIONS, state, unauthorized, type Answer } from './state';

export const answerHandlers = [
	http.get('*/invites/:code/answers', async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const j = joinedByCode(String(params.code));
		if (j) return HttpResponse.json({ answers: joinedAnswers(j), next_cursor: null });
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		// 모의 시즌은 공개 전이다: 보는 계정의 답만 준다(남의 답 행은 주지 않는다, 계약 answers #76)
		const answers = participant() ? [...state.mine] : [];
		return HttpResponse.json({ answers, next_cursor: null });
	}),
	http.post('*/invites/:code/answers', async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		if (state.nickname === null) return err(409, 'nickname_required');
		const b = await body(request);
		const q = QUESTIONS.find((x) => x.id === b.question_id);
		if (!q) return err(400, 'invalid_question');
		const text = typeof b.body === 'string' ? b.body.trim() : '';
		if (text === '' || [...text].length > 2000) return err(400, 'invalid_answer_body');
		if (text.includes('실패') && !state.failedOnce) {
			state.failedOnce = true;
			return err(503, 'unavailable');
		}
		if (q.answer_phase === 'after_reveal') return err(409, 'question_not_open');
		if (state.mine.some((a) => a.question_id === q.id)) return err(409, 'already_answered');
		const answer: Answer = {
			id: crypto.randomUUID(),
			question_id: q.id,
			author_nickname: state.nickname,
			author_icon: state.icon ?? icon(1, 1, 2),
			created_at: new Date().toISOString(),
			body: text,
			is_mine: true,
			is_private: false
		};
		state.mine.push(answer);
		return HttpResponse.json({ answer }, { status: 201 });
	}),
	http.patch('*/answers/:id', async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const mine = state.mine.find((a) => a.id === params.id);
		if (!mine) return err(404, 'not_found');
		const b = await body(request);
		const hasBody = 'body' in b;
		const hasPrivate = 'is_private' in b;
		// 계약 answers PATCH: 두 키가 다 없거나 is_private가 JSON bool이 아니면 400. 다른 키(옛 이름 private 포함)는 무시한다
		if ((!hasBody && !hasPrivate) || (hasPrivate && typeof b.is_private !== 'boolean')) return err(400, 'invalid_body');
		let text: string | undefined;
		if (hasBody) {
			text = typeof b.body === 'string' ? b.body.trim() : '';
			if (text === '' || [...text].length > 2000) return err(400, 'invalid_answer_body');
			if (text.includes('실패') && !state.failedOnce) {
				state.failedOnce = true;
				return err(503, 'unavailable');
			}
		}
		if (text !== undefined) mine.body = text;
		if (hasPrivate) mine.is_private = b.is_private === true;
		return HttpResponse.json({ answer: mine });
	}),
	http.get('*/me/diary', () => {
		if (!state.loggedIn) return unauthorized();
		const answers = state.mine.map((a) => ({
			id: a.id,
			question_id: a.question_id,
			question_text: QUESTIONS.find((q) => q.id === a.question_id)?.text ?? '',
			answer_phase: 'before_reveal',
			question_state: 'visible',
			body: a.body ?? '',
			created_at: a.created_at,
			is_private: a.is_private
		}));
		const seasons =
			answers.length === 0
				? []
				: [
						{
							id: '5e1a0000-0000-4000-8000-000000000001',
							title: '우리들의 크리스마스',
							reveal_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
							revealed: false,
							is_solo: false,
							is_deleted: false,
							answers
						}
					];
		return HttpResponse.json({ seasons, next_cursor: null });
	}),
	http.delete('*/answers/:id', ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const at = state.mine.findIndex((a) => a.id === params.id);
		if (at < 0) return err(404, 'not_found');
		state.mine.splice(at, 1);
		return new HttpResponse(null, { status: 204 });
	})
];
