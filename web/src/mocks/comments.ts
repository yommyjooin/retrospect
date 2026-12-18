// 모의 API: 한마디 쓰기·보기·지우기·숨기기(계약 comments.md, #481). 판정은 계약 검사 순서를 따른다.
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 한마디). 항목 하나에 한 줄로 쓴다:
// - 한마디는 공개 뒤인 내가 답한 시즌 J01N-BBBB(닫힌 시즌 × 공개 후)의 답에만 있다. 다른 답은 한마디가 없다(빈 상태). (#481)
// - 눈오리의 첫 답에 한마디 둘(몽글·솔방울, 공개일 뒤), 내 첫 답에 한마디 셋(눈오리·몽글·솔방울, 몽글 것은 숨김). (#481)
// - 숨긴 한마디는 답 주인과 쓴 사람에게만 주고, is_hidden은 답 주인에게만 값(그 밖에는 null)이다. (#481)
// - 내 답에도 쓸 수 있다(12-17, own_answer 없음, 201 `is_hidden: false`). 내 답에 내가 쓴 한마디의 숨기기는 404. 목록은 최신순. 닉네임 전이면 409 nickname_required. 개수 상한은 없다(12-17 Q7-481b A). 계정마다 60초에 10개를 넘으면 429 too_many_requests + Retry-After. 혼자 시즌이라고 거절하지 않는다(solo_season 없음, Q7-481c B). (#481)
// - 다이어리 예시 시즌의 내 답에도 한마디가 열린다(#568): 공개 뒤·지운 시즌 아님·보이는 질문의 답. 공개 전 시즌의 답은 GET 409 not_revealed, 지운 시즌·보관/지운 질문의 답은 404. 시드는 "지난 겨울 책 모임"의 첫 답(눈오리·솔방울, 몽글 것은 숨김)과 긴 이름 2025 시즌의 첫 답(눈오리). (#568)
// - 한마디 글에 "실패"가 있으면 한 번 503(쓰기 실패 줄을 볼 때), 이어서 다시 쓰면 된다. (#481)
// - 모르는 답·남의 한마디 지우기·내 답이 아닌 답의 숨기기는 404 not_found. 같은 한마디를 두 번 지우면 두 번째는 404. (#481)
import { http, HttpResponse } from 'msw';
import { apiUrl } from './apiUrl';
import { exampleSeasons } from './answers';
import { joinedAll, joinedAnswers, joinedByCode } from './seasons';
import { body, err, icon, OTHERS, state, unauthorized, type Answer, type Icon } from './state';

type Stored = {
	id: string;
	answer_id: string;
	/** 쓴 사람: 닉네임('me'는 보는 계정) */
	by: string;
	author_icon: Icon;
	created_at: string;
	body: string;
	is_hidden: boolean;
};

/** 계정마다 60초에 10개(계약 POST 11단계) */
const RATE = 10;
const WINDOW_MS = 60_000;
const MAX = 200;
let comments: Stored[] | undefined;
let failedOnce = false;

const OTHER_ICONS: Record<string, Icon> = Object.fromEntries(OTHERS.map((o) => [o.author_nickname, o.author_icon]));

/** 한마디를 둘 수 있는 답: 공개 뒤인 J01N-BBBB의 답(남의 아지트 배치용 시즌 S8A0-*의 답도, #543). 시드 한마디는 J01N-BBBB 답에만 단다 */
function revealedAnswers(): Answer[] {
	return joinedAll()
		.filter((j) => j.invite_code === 'J01N-BBBB' || j.azitOnly !== undefined)
		.flatMap((j) => joinedAnswers(j));
}

/** 다이어리 예시 시즌의 내 답 중 한마디를 두는 시드 답(시즌 "지난 겨울 책 모임"·긴 이름 2025 시즌의 첫 답, answers.ts `exampleSeasons`의 id 규칙) */
const EX_BOOK_FIRST = '7e5a0000-0000-4000-8000-000000000a21';
const EX_LONG_FIRST = '7e5a0000-0000-4000-8000-000000000a31';

type Gate = { kind: 'ok'; answer: Answer } | { kind: 'not_revealed' } | { kind: 'not_found' };

/** 한마디를 읽고 쓸 답을 찾는다: 공개 뒤 시즌의 답, 다이어리 예시 시즌의 내 답(계약 comments 검사 순서의 시즌·질문 상태 판정만 흉내 낸다) */
function gateOf(id: unknown): Gate {
	const a = revealedAnswers().find((x) => x.id === id);
	if (a) return { kind: 'ok', answer: a };
	for (const s of exampleSeasons()) {
		const mine = s.answers.find((x) => x.id === id);
		if (!mine) continue;
		const q = s.questions.find((x) => x.id === mine.question_id);
		if (s.deleted === true || q?.deleted === true || q?.archived === true) return { kind: 'not_found' };
		if (Date.now() < Date.parse(s.reveal_at)) return { kind: 'not_revealed' };
		return {
			kind: 'ok',
			answer: { id: mine.id, question_id: mine.question_id, author_nickname: state.nickname ?? '나', author_icon: state.icon ?? icon(1, 1, 2), created_at: mine.created_at, body: mine.body, is_mine: true, is_private: mine.is_private }
		};
	}
	return { kind: 'not_found' };
}

function seed(): Stored[] {
	const answers = revealedAnswers();
	const base = Date.parse(joinedByCode('J01N-BBBB')?.reveal_at ?? '') || Date.now();
	const at = (h: number) => new Date(base + h * 3_600_000).toISOString();
	const theirs = answers.find((a) => !a.is_mine && a.author_nickname === '눈오리');
	const mine = answers.find((a) => a.is_mine);
	const out: Stored[] = [];
	const add = (a: Answer | undefined, by: string, at: string, text: string, is_hidden = false) => {
		if (!a) return;
		out.push({ id: crypto.randomUUID(), answer_id: a.id, by, author_icon: OTHER_ICONS[by] ?? icon(1, 1, 2), created_at: at, body: text, is_hidden });
	};
	add(theirs, '몽글', at(1), '그 장면, 저도 떠올랐어요.');
	add(theirs, '솔방울', at(2), '읽고 나니 마음이 따뜻해졌어요.');
	add(mine, '눈오리', at(1), '이 답을 읽고 오래 생각했어요.');
	add(mine, '몽글', at(2), '저도 그런 적이 있어요.', true);
	add(mine, '솔방울', at(3), '함께 있어서 좋았어요.');
	// 다이어리 예시 시즌(#568): 눈오리·솔방울 한마디와 숨긴 한마디 하나(답 주인에게만 보인다)
	const stub = (id: string): Answer => ({ id, question_id: '', author_nickname: '', author_icon: icon(1, 1, 2), created_at: '', body: null, is_mine: true, is_private: false });
	const dayAt = (h: number) => new Date(Date.parse('2026-12-14T00:00:00+09:00') + h * 3_600_000).toISOString();
	add(stub(EX_BOOK_FIRST), '눈오리', dayAt(1), '그 서점, 저도 가 보고 싶어요.');
	add(stub(EX_BOOK_FIRST), '몽글', dayAt(2), '이 장면은 조용히 간직하고 싶어요.', true);
	add(stub(EX_BOOK_FIRST), '솔방울', dayAt(3), '눈 오는 날의 서점이라니, 따뜻하네요.');
	add(stub(EX_LONG_FIRST), '눈오리', new Date(Date.parse('2025-12-21T00:00:00+09:00')).toISOString(), '호떡 냄새가 여기까지 오는 것 같아요.');
	return out;
}

const all = (): Stored[] => (comments ??= seed());

function itemOf(c: Stored, viewerOwnsAnswer: boolean) {
	return {
		id: c.id,
		answer_id: c.answer_id,
		author_nickname: c.by === 'me' ? (state.nickname ?? '나') : c.by,
		author_icon: c.by === 'me' ? (state.icon ?? icon(1, 1, 2)) : c.author_icon,
		created_at: c.created_at,
		body: c.body,
		is_mine: c.by === 'me',
		is_hidden: viewerOwnsAnswer ? c.is_hidden : null
	};
}

export const commentHandlers = [
	http.get(apiUrl('/answers/:id/comments'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const g = gateOf(params.id);
		if (g.kind === 'not_found') return err(404, 'not_found');
		if (g.kind === 'not_revealed') return err(409, 'not_revealed');
		const a = g.answer;
		const items = all()
			.filter((c) => c.answer_id === a.id && (!c.is_hidden || a.is_mine || c.by === 'me'))
			.sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at) || (x.id < y.id ? 1 : -1))
			.map((c) => itemOf(c, a.is_mine));
		return HttpResponse.json({ items });
	}),
	http.post(apiUrl('/answers/:id/comments'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const g = gateOf(params.id);
		if (g.kind === 'not_found') return err(404, 'not_found');
		if (g.kind === 'not_revealed') return err(409, 'not_revealed');
		const a = g.answer;
		if (state.nickname === null) return err(409, 'nickname_required');
		const b = await body(request);
		if (!('body' in b)) return err(400, 'invalid_body');
		const text = typeof b.body === 'string' ? b.body.trim() : '';
		if (text === '' || [...text].length > MAX) return err(400, 'invalid_comment_body');
		const recent = all()
			.filter((c) => c.by === 'me' && Date.now() - Date.parse(c.created_at) < WINDOW_MS)
			.map((c) => Date.parse(c.created_at));
		if (recent.length >= RATE) {
			const wait = Math.max(1, Math.ceil((Math.min(...recent) + WINDOW_MS - Date.now()) / 1000));
			return err(429, 'too_many_requests', { 'Retry-After': String(wait) });
		}
		if (text.includes('실패') && !failedOnce) {
			failedOnce = true;
			return err(503, 'unavailable');
		}
		const c: Stored = {
			id: crypto.randomUUID(),
			answer_id: a.id,
			by: 'me',
			author_icon: state.icon ?? icon(1, 1, 2),
			created_at: new Date().toISOString(),
			body: text,
			is_hidden: false
		};
		all().push(c);
		return HttpResponse.json({ ...itemOf(c, a.is_mine) }, { status: 201 });
	}),
	http.delete(apiUrl('/comments/:id'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const list = all();
		const i = list.findIndex((c) => c.id === params.id && c.by === 'me');
		if (i < 0) return err(404, 'not_found');
		list.splice(i, 1);
		return new HttpResponse(null, { status: 204 });
	}),
	http.patch(apiUrl('/comments/:id'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const c = all().find((x) => x.id === params.id);
		const g = c ? gateOf(c.answer_id) : null;
		const a = g?.kind === 'ok' ? g.answer : undefined;
		if (!c || !a || !a.is_mine || c.by === 'me') return err(404, 'not_found');
		const b = await body(request);
		if (typeof b.is_hidden !== 'boolean') return err(400, 'invalid_body');
		c.is_hidden = b.is_hidden;
		return HttpResponse.json(itemOf(c, true));
	})
];
