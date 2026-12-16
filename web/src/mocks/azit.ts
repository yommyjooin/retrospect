// 모의 API: 아지트 조회(계약 azits.md, #501).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 아지트). 항목 하나에 한 줄로 쓴다:
// - GET /me/azit: 내 닉네임·아이콘과 기념품. 기념품은 다이어리 예시 시즌(답이 있는 계정에만)의 보이는 답에서 계산한다. 공개 뒤 해마다 received(근거 답이 하나뿐이면 sole_answer_id), 공개 전은 upcoming. (#501)
// - GET /azits/{nickname}: 모의 사람 눈오리·몽글·솔방울(함께한 시즌 J01N-BBBB 하나)만 열린다. 그 밖(모르는·내 닉네임·형식 틀림)은 모두 같은 404 not_found. (#501)
// - 내 닉네임을 앞뒤 빈칸이나 대소문자만 바꿔도 같은 404다(조회 키로 맞춤). (#501)
import { http, HttpResponse } from 'msw';
import { exampleSeasons, type ExampleSeason } from './answers';
import { lookupKey } from './azit-key';
import { apiUrl } from './apiUrl';
import { joinedByCode, mockSeasonRevealAt, participant } from './seasons';
import { err, OTHERS, state, unauthorized } from './state';

/** 서울 날짜의 해(계약 azits.md "기념품 해") */
const seoulYear = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();

type MyKeepsake = {
	object_type: 'tree';
	year: number;
	state: 'received' | 'upcoming';
	reveal_at: string | null;
	sole_answer_id: string | null;
};

/** 보이는 답: 질문 상태 visible, 나만 보는 답이 아님(계약 azits "근거 답"). 지운 시즌·닫힌 시즌도 센다 */
function visibleAnswerIds(s: ExampleSeason): string[] {
	return s.answers
		.filter((a) => {
			const q = s.questions.find((x) => x.id === a.question_id);
			return q !== undefined && !q.archived && !q.deleted && !a.is_private;
		})
		.map((a) => a.id);
}

/** 내 기념품(계약 azits MyKeepsake). upcoming이 먼저(공개일 이른 순), 그다음 received(해 늦은 순) */
export function myKeepsakes(): MyKeepsake[] {
	const seasons = exampleSeasons().map((s) => ({ revealAt: s.reveal_at, ids: visibleAnswerIds(s) }));
	if (participant()) seasons.push({ revealAt: mockSeasonRevealAt(), ids: state.mine.filter((a) => !a.is_private).map((a) => a.id) });
	const now = Date.now();
	const received = new Map<number, string[]>();
	const upcoming = new Map<number, string>();
	for (const s of seasons) {
		if (s.ids.length === 0) continue;
		const year = seoulYear(s.revealAt);
		if (now >= Date.parse(s.revealAt)) received.set(year, [...(received.get(year) ?? []), ...s.ids]);
		else if (!upcoming.has(year) || s.revealAt < upcoming.get(year)!) upcoming.set(year, s.revealAt);
	}
	const soon: MyKeepsake[] = [...upcoming]
		.filter(([year]) => !received.has(year))
		.map(([year, at]) => ({ object_type: 'tree', year, state: 'upcoming', reveal_at: at, sole_answer_id: null }))
		.sort((a, b) => (a.reveal_at! < b.reveal_at! ? -1 : 1));
	const got: MyKeepsake[] = [...received]
		.map(([year, ids]): MyKeepsake => ({ object_type: 'tree', year, state: 'received', reveal_at: null, sole_answer_id: ids.length === 1 ? ids[0]! : null }))
		.sort((a, b) => b.year - a.year);
	return [...soon, ...got];
}

const notFound = () => err(404, 'not_found');

export const azitHandlers = [
	http.get(apiUrl('/me/azit'), () => {
		if (!state.loggedIn) return unauthorized();
		const named = state.nickname !== null && state.icon !== null;
		return HttpResponse.json({
			nickname: named ? state.nickname : null,
			icon: named ? state.icon : null,
			keepsakes: myKeepsakes()
		});
	}),
	http.get(apiUrl('/azits/:nickname'), ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const url = new URL(request.url);
		const limitRaw = url.searchParams.get('limit');
		const limit = limitRaw === null ? 50 : /^\d+$/.test(limitRaw) ? Number(limitRaw) : NaN;
		if (!(limit >= 1 && limit <= 100)) return err(400, 'invalid_limit');
		const cursor = url.searchParams.get('cursor');
		const start = cursor === null ? 0 : /^azit-p\d+$/.test(cursor) ? Number(cursor.slice(6)) : NaN;
		if (Number.isNaN(start)) return err(400, 'invalid_cursor');
		const key = lookupKey(String(params.nickname));
		if (key === null) return notFound();
		if (state.nickname !== null && lookupKey(state.nickname) === key) return notFound();
		const owner = OTHERS.find((a) => lookupKey(a.author_nickname) === key);
		const j = joinedByCode('J01N-BBBB');
		if (!owner || !j) return notFound();
		const all = [{ title: j.title, reveal_at: j.reveal_at, invite_code: j.invite_code }];
		const page = all.slice(start, start + limit);
		return HttpResponse.json({
			nickname: owner.author_nickname,
			icon: owner.author_icon,
			keepsakes: [{ object_type: 'tree', year: seoulYear(j.reveal_at), state: 'received', reveal_at: null }],
			seasons: page,
			next_cursor: start + limit < all.length ? `azit-p${start + limit}` : null
		});
	})
];
