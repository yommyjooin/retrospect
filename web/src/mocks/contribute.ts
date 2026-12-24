// 모의 API: 참여자의 질문 보태기·고치기·지우기(계약 seasons "질문 보태기 (#737)").
// 검사 순서는 계약 그대로: 401 → 404(코드) → 400 invalid_body → 403 not_contributor → 409 season_revealed·season_closed → 409 contribute_closed
// → 400 invalid_question_text → 400 invalid_zone → 400 question_text_blocked → 409 duplicate_question → 409 too_many_questions.
// 본문에 "실패"가 든 글은 한 번 503(실패 줄을 손으로 볼 때), "욕설"이 든 글은 400 question_text_blocked.
// 모의 시즌은 질문 목록이 QUESTIONS 하나라 보태면 그 배열에 더하고 지우면 뺀다. 새로 읽으면 처음으로 돌아간다.
import { http, HttpResponse } from 'msw';
import { apiUrl } from './apiUrl';
import { contributeOpen, participant, seasonGate } from './seasons';
import { body, err, OTHERS, QUESTIONS, state, unauthorized } from './state';

type Zone = 'past' | 'present' | 'future';
const ZONES: readonly string[] = ['past', 'present', 'future'];
const MAX_VISIBLE = 30;
let failedOnce = false;

const visible = () => QUESTIONS.filter((q) => q.answer_phase === 'before_reveal');
const key = (t: string) => t.replace(/[\s\p{P}]/gu, '').toLowerCase();
const textOf = (v: unknown): string | null => (typeof v === 'string' ? v.trim() : null);
const textOk = (t: string | null): t is string => t !== null && [...t].length >= 1 && [...t].length <= 200;
const answered = (id: string) => [...OTHERS, ...state.mine].some((a) => a.question_id === id);

/** 이 시즌에서 지금 보탤 수 있는 계정인가에 따른 거절(검사 순서 3–5). 없으면 null */
function refused(): Response | null {
	if (!participant()) return err(403, 'not_contributor');
	if (!contributeOpen()) return err(409, 'contribute_closed');
	return null;
}

/** 내가 보탠 질문 하나(없거나 남의 질문이면 404) */
function mineQuestion(id: unknown) {
	const q = QUESTIONS.find((x) => x.id === id);
	return q && state.contributed[q.id]?.mine ? q : null;
}

export const contributeHandlers = [
	http.post(apiUrl('/invites/:code/questions'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const b = await body(request);
		const no = refused();
		if (no) return no;
		const text = textOf(b.text);
		if (!textOk(text)) return err(400, 'invalid_question_text');
		const zone = b.zone ?? 'present';
		if (typeof zone !== 'string' || !ZONES.includes(zone)) return err(400, 'invalid_zone');
		if (text.includes('욕설')) return err(400, 'question_text_blocked');
		if (visible().some((q) => key(q.text) === key(text))) return err(409, 'duplicate_question');
		if (visible().length >= MAX_VISIBLE) return err(409, 'too_many_questions');
		if (text.includes('실패') && !failedOnce) {
			failedOnce = true;
			return err(503, 'unavailable');
		}
		const id = crypto.randomUUID();
		const position = Math.max(...QUESTIONS.map((q) => q.position)) + 1;
		QUESTIONS.push({ id, position, text, answer_phase: 'before_reveal', zone: zone as Zone });
		state.contributed[id] = { nickname: state.nickname ?? '나', mine: true };
		return HttpResponse.json({ question_id: id }, { status: 201 });
	}),
	http.patch(apiUrl('/invites/:code/questions/:qid'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const q = mineQuestion(params.qid);
		if (!q) return err(404, 'not_found');
		const b = await body(request);
		const hasText = 'text' in b;
		const hasZone = 'zone' in b;
		if (!hasText && !hasZone) return err(400, 'invalid_body');
		const no = refused();
		if (no) return no;
		if (answered(q.id)) return err(409, 'question_locked');
		const text = hasText ? textOf(b.text) : null;
		if (hasText && !textOk(text)) return err(400, 'invalid_question_text');
		if (hasZone && (typeof b.zone !== 'string' || !ZONES.includes(b.zone))) return err(400, 'invalid_zone');
		if (text !== null && text.includes('욕설')) return err(400, 'question_text_blocked');
		if (text !== null && visible().some((x) => x.id !== q.id && key(x.text) === key(text))) return err(409, 'duplicate_question');
		if (text !== null) q.text = text;
		if (hasZone && b.zone !== q.zone) {
			q.zone = b.zone as Zone;
			// 새 구역의 끝 자리로(position이 가장 크다)
			q.position = Math.max(...QUESTIONS.map((x) => x.position)) + 1;
		}
		return new HttpResponse(null, { status: 204 });
	}),
	http.delete(apiUrl('/invites/:code/questions/:qid'), async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const q = mineQuestion(params.qid);
		if (!q) return err(404, 'not_found');
		const no = refused();
		if (no) return no;
		if (answered(q.id)) return err(409, 'question_locked');
		if (visible().length <= 1) return err(409, 'last_question');
		QUESTIONS.splice(QUESTIONS.indexOf(q), 1);
		delete state.contributed[q.id];
		return new HttpResponse(null, { status: 204 });
	})
];
