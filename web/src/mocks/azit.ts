// 모의 API: 아지트 조회(계약 azits.md, #501).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 아지트). 항목 하나에 한 줄로 쓴다:
// - GET /me/azit: 내 닉네임·아이콘과 기념품. 기념품은 다이어리 예시 시즌(답이 있는 계정에만)과 내가 답한 시즌(J01N-*, 쓰던 번호 계정만, 나만 보는 답만 있는 시즌 빼고)의 보이는 답에서 계산한다. 공개 뒤 해마다 received(근거 답이 하나뿐이면 sole_answer_id), 공개 전은 upcoming. (#501)
// - GET /azits/{nickname}: 모의 사람 눈오리·몽글·솔방울만 열린다. 함께한 시즌: 몽글 1개(J01N-BBBB, 큰 카드), 눈오리 8개(긴 시즌 이름·답 많은 시즌 포함), 솔방울 52개(`limit` 50이면 next_cursor). 그 밖(모르는·내 닉네임·형식 틀림)은 모두 같은 404 not_found. (#501, #543)
// - bubbles(#552): GET /me/azit·GET /azits/{nickname} 200에 늘 있다(내 것은 닉네임을 짓기 전 []). 몽글 둘, 솔방울 하나, 눈오리 없음. 솔방울은 페이지마다 같다. PUT /me/azit/bubbles는 계약 검사 순서(401 → 409 → 400 invalid_body → 400 invalid_bubble → 200)로 정리해 저장한다(사칭 낱말은 안 막고 욕설만). 새로고침하면 처음으로. (#552)
// - 내 닉네임을 앞뒤 빈칸이나 대소문자만 바꿔도 같은 404다(조회 키로 맞춤). (#501)
// - 번호 끝자리 4891~4895로 로그인하면 GET /me/azit의 keepsakes가 고정 상태다(쓰던 번호: 닉네임 "털실"과 아이콘). 4891 목록 없음, 4892 곧 올 것만(공개일은 다음 12월 25일 19시), 4893 받은 것만(둘, 근거 답 없음), 4894 받은 것 둘 + 곧 올 것, 4895 목록 넘침(곧 올 것 하나 + 받은 것 아홉). (#489, #543)
import { http, HttpResponse } from 'msw';
import { exampleSeasons, type ExampleSeason } from './answers';
import { isKnownAccount } from './auth';
import { lookupKey } from './azit-key';
import { apiUrl } from './apiUrl';
import { azitSeasonsOf, joinedAll, joinedAnswers, joinedByCode, mockSeasonRevealAt, participant } from './seasons';
import { cleanNickname, FORBIDDEN, isProfaneKey, nickKey, VISIBLE } from './profile';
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
	// 내가 답한 시즌(J01N-*, 시즌 탭 "함께한 시즌"): 공개가 지났으면 받은 기념품이다(계약 azits "기념품 셈"). 남의 아지트 배치용(azitOnly)·나만 보는 답만 있는 시즌은 아니다
	for (const j of isKnownAccount() ? joinedAll() : []) {
		if (j.azitOnly || j.privateOnly) continue;
		seasons.push({ revealAt: j.reveal_at, ids: joinedAnswers(j).filter((a) => a.is_mine && !a.is_private).map((a) => a.id) });
	}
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
	const soon = [...upcoming]
		.filter(([year]) => !received.has(year))
		.map(([year, at]): MyKeepsake => ({ object_type: 'tree', year, state: 'upcoming', reveal_at: at, sole_answer_id: null }))
		.sort((a, b) => (a.reveal_at! < b.reveal_at! ? -1 : 1));
	const got: MyKeepsake[] = [...received]
		.map(([year, ids]): MyKeepsake => ({ object_type: 'tree', year, state: 'received', reveal_at: null, sole_answer_id: ids.length === 1 ? ids[0]! : null }))
		.sort((a, b) => b.year - a.year);
	return [...soon, ...got];
}

const notFound = () => err(404, 'not_found');

/** 모의 사람의 말풍선(계약 azits: 늘 전부, 없으면 []) */
const OWNER_BUBBLES: Record<string, string[]> = { 몽글: ['안녕하세요', '귤이 맛있는 계절'], 솔방울: ['솔방울 왔어요'] };

/** 계약 azits "말풍선 상한 N" */
const MAX_BUBBLES = 3;

/** 말풍선 글 규칙(계약 azits "말풍선 글 규칙"): 정리 → 1–20자·금지 글자 없음·보이는 글자 → 욕설 아님. 통과하면 정리한 값 */
function cleanBubble(raw: string): string | null {
	const v = cleanNickname(raw);
	if ([...v].length < 1 || [...v].length > 20 || FORBIDDEN.test(v) || !VISIBLE.test(v)) return null;
	const k = nickKey(v);
	return k === '' || isProfaneKey(k) ? null : v;
}

/** 지금 뒤의 첫 12월 25일 19시(서울) — 곧 올 기념품의 공개일. 번호 끝자리 4892·4894 */
function nextChristmas(): string {
	let year = seoulYear(new Date().toISOString());
	let at = Date.parse(`${year}-12-25T19:00:00+09:00`);
	if (at <= Date.now()) {
		year += 1;
		at = Date.parse(`${year}-12-25T19:00:00+09:00`);
	}
	return new Date(at).toISOString();
}

const upcomingTree = (reveal: string): MyKeepsake => ({ object_type: 'tree', year: seoulYear(reveal), state: 'upcoming', reveal_at: reveal, sole_answer_id: null });
const receivedTree = (year: number): MyKeepsake => ({ object_type: 'tree', year, state: 'received', reveal_at: null, sole_answer_id: null });

/** 번호 끝자리 4891~4895의 고정 기념품(계약 순서: 곧 올 것 먼저, 받은 것은 해 늦은 순). 그 밖의 번호는 null(예시 시즌으로 계산) */
function fixedKeepsakes(): MyKeepsake[] | null {
	const tail = state.maskedPhone?.slice(-4);
	const reveal = nextChristmas();
	const year = seoulYear(reveal);
	if (tail === '4891') return [];
	if (tail === '4892') return [upcomingTree(reveal)];
	if (tail === '4893') return [receivedTree(year - 1), receivedTree(year - 2)];
	if (tail === '4894') return [upcomingTree(reveal), receivedTree(year - 1), receivedTree(year - 2)];
	if (tail === '4895') return [upcomingTree(reveal), ...Array.from({ length: 9 }, (_, i) => receivedTree(year - 1 - i))];
	return null;
}

export const azitHandlers = [
	http.get(apiUrl('/me/azit'), () => {
		if (!state.loggedIn) return unauthorized();
		const named = state.nickname !== null && state.icon !== null;
		return HttpResponse.json({
			nickname: named ? state.nickname : null,
			icon: named ? state.icon : null,
			keepsakes: fixedKeepsakes() ?? myKeepsakes(),
			bubbles: named ? [...state.bubbles] : []
		});
	}),
	http.put(apiUrl('/me/azit/bubbles'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		if (state.nickname === null) return err(409, 'nickname_required');
		const body: unknown = await request.json().catch(() => null);
		const list = body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>)['bubbles'] : undefined;
		if (!Array.isArray(list) || list.some((x) => typeof x !== 'string') || list.length > MAX_BUBBLES) return err(400, 'invalid_body');
		const cleaned = (list as string[]).map(cleanBubble);
		if (cleaned.some((x) => x === null)) return err(400, 'invalid_bubble');
		state.bubbles = cleaned as string[];
		return HttpResponse.json({ bubbles: [...state.bubbles] });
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
		const mine = azitSeasonsOf((n) => lookupKey(n) === key);
		const j = joinedByCode('J01N-BBBB');
		if (!owner || !j) return notFound();
		const all = mine.map((s) => ({ title: s.title, reveal_at: s.reveal_at, invite_code: s.invite_code }));
		const page = all.slice(start, start + limit);
		return HttpResponse.json({
			nickname: owner.author_nickname,
			icon: owner.author_icon,
			keepsakes: [{ object_type: 'tree', year: seoulYear(j.reveal_at), state: 'received', reveal_at: null }],
			bubbles: [...(OWNER_BUBBLES[owner.author_nickname] ?? [])],
			seasons: page,
			next_cursor: start + limit < all.length ? `azit-p${start + limit}` : null
		});
	})
];
