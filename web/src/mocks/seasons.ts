// 모의 API: 초대 코드로 시즌 열기·시즌 요약(계약 seasons, answers).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 시즌). 항목 하나에 한 줄로 쓴다:
// - 초대 코드 7K3M-Q9TD: 공개 전 시즌. (#89)
// - 초대 코드 0FF1-1NE0: 연결 끊김. (#89)
// - 초대 코드 S10W-S10W: 2.5초 늦게 열림. (#89)
// - 그 밖의 초대 코드: 404. (#89)
// - 시즌 주인 닉네임(owner_nickname): 솔방울. (#99)
// - 시즌에 people_count가 있다(답 개수 없음). (#76)
// - 함께한 사람(participants)에 아이콘이 있다. (#76)
// - 참여자의 첫 시즌 요약은 has_new_answers: true, 그 뒤는 false(다녀간 때를 기록한 것처럼, 숫자 없음). (#168)
// - 공개 전이라 공개일 질문(after_reveal)의 text는 null이다(계약 seasons InviteSeason). (#137)
import { delay, http, HttpResponse } from 'msw';
import { err, OTHERS, QUESTIONS, state, unauthorized, type Icon } from './state';

const SEASON_CODE = '7K3MQ9TD';
const OFFLINE_CODE = '0FF11NE0';
const SLOW_CODE = 'S10WS10W';

function revealAt(): string {
	const now = new Date();
	for (let y = now.getUTCFullYear(); ; y += 1) {
		const at = new Date(`${y}-12-25T00:00:00+09:00`);
		if (at.getTime() > now.getTime()) return at.toISOString();
	}
}

function season() {
	return {
		invite_code: '7K3M-Q9TD',
		title: '우리들의 크리스마스',
		theme: null,
		object_type: 'tree' as const,
		reveal_at: revealAt(),
		// 모의 시즌은 늘 공개 전이다: 공개일 질문 문장은 내려주지 않는다(계약 seasons InviteSeason, #137)
		questions: QUESTIONS.map((q) => (q.answer_phase === 'after_reveal' ? { ...q, text: null } : q)),
		people_count: people().length,
		// 시즌 주인의 지금 닉네임, 없으면 null(계약 seasons InviteSeason, #99). 모의 주인은 솔방울이다.
		owner_nickname: '솔방울'
	};
}

/** 함께한 사람: 답이 있는 계정. 닉네임 코드 포인트 오름차순(계약 answers SeasonSummary.participants) */
function people(): { nickname: string; is_me: boolean; icon: Icon }[] {
	const byName = new Map<string, { is_me: boolean; icon: Icon }>();
	for (const a of [...OTHERS, ...state.mine])
		byName.set(a.author_nickname, { is_me: a.is_mine || (byName.get(a.author_nickname)?.is_me ?? false), icon: a.author_icon });
	return [...byName]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([nickname, p]) => ({ nickname, ...p }));
}

function normalize(raw: string): string | null {
	let s: string;
	try {
		s = decodeURIComponent(raw);
	} catch {
		return null;
	}
	s = s.replace(/[- \t]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

/** 초대 코드 경로 공통: 끊김·늦음·404 */
export async function seasonGate(code: string): Promise<Response | null> {
	const c = normalize(code);
	if (c === OFFLINE_CODE) return HttpResponse.error();
	if (c === SLOW_CODE) {
		await delay(2500);
		return null;
	}
	return c === SEASON_CODE ? null : err(404, 'not_found');
}

export const participant = () => state.mine.length > 0;

export const seasonHandlers = [
	http.get('*/invites/:code', async ({ params }) => {
		const gate = await seasonGate(String(params.code));
		return gate ?? HttpResponse.json({ season: season() });
	}),
	http.get('*/invites/:code/summary', async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const summary = participant()
			? {
					questions: QUESTIONS.map((q) => ({
						question_id: q.id,
						has_mine: state.mine.some((a) => a.question_id === q.id)
					})),
					participants: people(),
					// #168 임시 이름(features/answer pending-wire.ts). 새로고침하면 메모리 상태가 처음으로 돌아간다
					has_new_answers: !state.newAnswersShown
				}
			: null;
		if (summary) state.newAnswersShown = true;
		return HttpResponse.json({ season: season(), viewer: { is_owner: false, is_participant: participant(), reveal_seen: false }, summary });
	})
];
