// 모의 API: 답 남기기·목록·고치기(계약 answers).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 답). 항목 하나에 한 줄로 쓴다:
// - 답 본문에 "실패"가 있으면 503(한 번만, 다시 남기면 남는다). (#89)
// - 모의 시즌은 공개 전이라 답 목록은 내 답만 준다(남의 답 행 없음). 함께한 사람이 아니어도(나만 보는 답만 있어도) 내 답은 준다. (#76, #420)
// - 모의 시즌(공개 전)도 마지막 보이는 답을 나만 보기로 바꾸거나 지우면 409 last_visible_answer. 공개 전후 같다. (#420)
// - 내가 답한 시즌 J01N-*의 답 목록은 내 답(공개 전 질문마다 하나)이고, 공개 후 시즌은 남의 답 본문도 준다. (#260)
// - 답에 작성자 아이콘(author_icon)이 있다. (#76)
// - 답에 is_private가 있다(내 답에서만 true). (#168)
// - PATCH /answers/{id}는 계약 {"body"?, "is_private"?}를 받는다(나만 보기 {"is_private": true}, 저장 {"body"}, 다시 남기기 {"body", "is_private": false}). 다른 키는 무시한다. (#190)
// - GET /me/diary는 모의 시즌 하나(공개 전 링크 시즌)에 내 답을 묶어 준다. 답이 없으면 빈 목록. 다음 쪽 없음(next_cursor null). (#281)
// - DELETE /answers/{id}는 내 답을 지운다(204). 없으면 404. (#281)
// - GET /me/diary의 답에 question_state가 있다. 모의 시즌 하나의 답은 늘 visible이고, 예시 묶음 둘(닫힌 시즌·공개 후 시즌)에 보관한 질문·지운 질문의 답이 있다(답이 있는 계정에만, 시즌의 질문 상태에서 계산). (#360)
// - 다이어리 묶음에 is_closed가 있다(예시 "닫아 둔 겨울 모임"이 true). 닫힌 시즌 답의 PATCH는 body 키가 있거나 is_private false이면 409 season_closed, {is_private: true}(나만 보기)·DELETE는 된다. (#360, #385, #426)
// - 다이어리 묶음에 invite_code가 있다(모의 시즌 7K3M-Q9TD, 예시 묶음은 EX0n-*, 지운 시즌 null). (#544)
// - 지난 시즌(stage past)에는 새 답 POST가 409 season_past, 예시 묶음 답의 PATCH는 body 키가 있으면 409 season_past(⑤a-2, 닫힌 시즌 검사보다 먼저). 나만 보기·다시 보이기·DELETE는 된다. (#293)
// - 예시 답의 PATCH는 #353 검사 순서 표를 따른다: 지운 질문의 답은 409 question_deleted, 보관한 질문의 답은 body나 is_private false이면 409 question_archived({is_private: true}만이면 통과), 그 뒤 season_closed. (#385)
// - 다이어리 책장(#480, #477)을 손으로 볼 때: 예시 묶음이 여럿이다(다른 공개 해 2025·2024, 이름이 긴 시즌 36자, 닫힌 시즌, 지운 시즌 "지난봄 모임"). 지운 시즌의 답은 PATCH가 409 season_deleted, DELETE만 된다. 지운 시즌 묶음은 맨 아래. (#480)
// - 예시 시즌은 마지막 보이는 답(question_state visible이고 is_private false)을 나만 보기로 바꾸거나 지우면 409 last_visible_answer. 보관·지운 질문의 답은 보이는 답이 아니다. (#360)
// - PATCH 본문에 "실패"가 있으면 한 번 503(저장·고쳐 남기기·다시 남기기 실패 띠를 볼 때). (#168)
// - GET /invites/{code}/answers의 author_nickname은 계약대로 그 사람의 답만 거른다(빈 값·두 번·형식 틀림 400 invalid_nickname, 모르는 닉네임은 빈 목록). 내 링크 시즌(POST /seasons로 만든 시즌)의 답 목록·남기기는 그 시즌의 질문만 본다. (#501)
import { http, HttpResponse } from 'msw';
import { lookupKey } from './azit-key';
import { joinedAnswers, myJoinedByCode, ownedQuestion, ownedQuestionIds, seasonGate, stageOf, stageOfCode } from './seasons';
import { body, err, icon, QUESTIONS, state, unauthorized, type Answer } from './state';
import { apiUrl } from './apiUrl';

// --- 다이어리 예시 묶음(#360): 질문 상태·닫힌 시즌을 손으로 볼 때 쓴다. 시즌의 질문 목록에서 question_state를 계산한다 ---
export type ExampleQuestion = { id: string; text: string; archived: boolean; deleted: boolean };
export type ExampleAnswer = { id: string; question_id: string; body: string; created_at: string; is_private: boolean };
export type ExampleSeason = {
	id: string;
	title: string;
	reveal_at: string;
	closed: boolean;
	/** 초대 코드(#544). 지운 시즌은 서버가 null로 준다 */
	invite_code: string;
	/** 지운 시즌(#480): 묶음 맨 아래, 답은 지우기만 된다 */
	deleted?: boolean;
	questions: ExampleQuestion[];
	answers: ExampleAnswer[];
};
const DAY = 86_400_000;
const exQ = (n: number, text: string, o: Partial<ExampleQuestion> = {}): ExampleQuestion => ({
	id: `7e5a0000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
	text,
	archived: false,
	deleted: false,
	...o
});
const exA = (q: ExampleQuestion, body: string, o: Partial<ExampleAnswer> = {}): ExampleAnswer => ({
	id: `${q.id.slice(0, -3)}a${q.id.slice(-2)}`,
	question_id: q.id,
	body,
	created_at: '2026-12-09T03:00:00.000Z',
	is_private: false,
	...o
});
let examples: ExampleSeason[] | null = null;
export function exampleSeasons(): ExampleSeason[] {
	if (state.mine.length === 0) {
		examples = null;
		return [];
	}
	if (examples === null) {
		const q1 = exQ(11, '올겨울 처음 뜬 것은?');
		const q2 = exQ(12, '뜨개 모임에서 가장 많이 한 이야기는?', { archived: true });
		const q3 = exQ(13, '다음 모임에서 뜨고 싶은 것은?', { deleted: true });
		const r1 = exQ(21, '올해 가장 오래 남은 장면은?');
		const r2 = exQ(22, '책 모임에서 처음 만난 날의 기분은?', { archived: true });
		const r3 = exQ(23, '내년에 읽고 싶은 책은?', { deleted: true });
		const l1 = exQ(31, '지난겨울 가장 따뜻했던 순간은?');
		const l2 = exQ(32, '올해 꼭 하고 싶은 한 가지는?');
		const o1 = exQ(41, '그해 처음 가 본 곳은?');
		const g1 = exQ(51, '봄에 새로 시작한 일은?');
		examples = [
			{
				id: '5e1a0000-0000-4000-8000-000000000002',
				invite_code: 'EX02-WINT',
				title: '닫아 둔 겨울 모임',
				reveal_at: new Date(Date.now() + 10 * DAY).toISOString(),
				closed: true,
				questions: [q1, q2, q3],
				answers: [exA(q1, '엄지만 다른 색인 벙어리장갑'), exA(q2, '실 가게 할인 소식', { is_private: true }), exA(q3, '다음엔 목도리')]
			},
			{
				id: '5e1a0000-0000-4000-8000-000000000003',
				invite_code: 'EX03-BOOK',
				title: '지난 겨울 책 모임',
				reveal_at: new Date(Date.now() - 5 * DAY).toISOString(),
				closed: false,
				questions: [r1, r2, r3],
				answers: [exA(r1, '눈 오던 날의 서점'), exA(r2, '조금 설렜어요'), exA(r3, '시집 한 권')]
			},
			{
				id: '5e1a0000-0000-4000-8000-000000000004',
				invite_code: 'EX04-LONG',
				title: '우리 동네 책방 사람들과 함께하는 아주 긴 이름의 겨울 시즌 모임 이야기',
				reveal_at: '2025-12-20T10:00:00.000Z',
				closed: false,
				questions: [l1, l2],
				answers: [
					exA(l1, '퇴근길에 산 따끈한 호떡 한 봉지. 손난로 대신 쥐고 걸었다.\n\n집에 도착할 때까지 식지 않았다.\n그 정도면 충분히 따뜻했다.\n\n다음 겨울에도 같은 골목에서 사 먹고 싶다. 같이 걷는 사람이 있다면 더 좋겠다. 이 답은 일부러 길게 적어 여덟 줄이 넘을 때 "더 읽기"가 어떻게 보이는지 손으로 볼 수 있게 했다. 마지막 문장은 접혀 있으면 보이지 않는다.', { created_at: '2025-12-12T03:00:00.000Z' }),
					exA(l2, '창가 화분에 새 잎이 나는 걸 매일 보기', { is_private: true, created_at: '2025-12-13T03:00:00.000Z' })
				]
			},
			{
				id: '5e1a0000-0000-4000-8000-000000000005',
				invite_code: 'EX05-SEAS',
				title: '2024 여름 바다 모임',
				reveal_at: '2024-07-20T10:00:00.000Z',
				closed: true,
				questions: [o1],
				answers: [exA(o1, '동해 바다, 새벽 기차', { created_at: '2024-07-10T03:00:00.000Z' })]
			},
			{
				id: '5e1a0000-0000-4000-8000-000000000006',
				invite_code: 'EX06-GONE',
				title: '지난봄 모임',
				reveal_at: '2026-05-01T10:00:00.000Z',
				closed: false,
				deleted: true,
				questions: [g1],
				answers: [exA(g1, '아침 달리기', { created_at: '2026-04-20T03:00:00.000Z' })]
			}
		];
	}
	return examples;
}
const questionStateOf = (s: ExampleSeason, a: ExampleAnswer): 'visible' | 'archived' | 'deleted' => {
	const q = s.questions.find((x) => x.id === a.question_id);
	return q?.deleted ? 'deleted' : q?.archived ? 'archived' : 'visible';
};
const isRevealed = (s: ExampleSeason) => Date.now() >= Date.parse(s.reveal_at);
/** 계약 diary.md "화면이 셀 수 있는 것": 보이는 답 = 질문 상태 visible이고 is_private false */
const visibleCount = (s: ExampleSeason) => s.answers.filter((a) => questionStateOf(s, a) === 'visible' && !a.is_private).length;
function findExample(id: unknown): { season: ExampleSeason; answer: ExampleAnswer } | undefined {
	for (const season of exampleSeasons()) {
		const answer = season.answers.find((a) => a.id === id);
		if (answer) return { season, answer };
	}
	return undefined;
}
/** 그 시즌의 마지막 보이는 답을 숨기거나 지우려는가(계약 answers hide_problem, 공개 전후 같다 #420) */
const hidesLastVisible = (s: ExampleSeason, a: ExampleAnswer) =>
	!s.deleted && questionStateOf(s, a) === 'visible' && !a.is_private && visibleCount(s) === 1;

/** 모의 시즌(공개 전)의 마지막 보이는 답을 숨기려는가(#420) */
const hidesMineLastVisible = (a: Answer) => !a.is_private && !state.mine.some((x) => x.id !== a.id && !x.is_private);

export const answerHandlers = [
	http.get(apiUrl('/invites/:code/answers'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const code = String(params.code);
		const j = myJoinedByCode(code);
		if (!j) {
			const gate = await seasonGate(code);
			if (gate) return gate;
		}
		// 계약 answers #501: author_nickname은 한 번만, 조회 키가 있어야 한다. 아니면 400. 모르는 닉네임은 빈 목록
		const authors = new URL(request.url).searchParams.getAll('author_nickname');
		let key: string | null = null;
		if (authors.length > 0) {
			key = authors.length === 1 ? lookupKey(authors[0]!) : null;
			if (key === null) return err(400, 'invalid_nickname');
		}
		const byAuthor = (list: Answer[]) =>
			key === null ? list : list.filter((a) => lookupKey(a.author_nickname) === key);
		if (j) return HttpResponse.json({ answers: byAuthor(joinedAnswers(j)), next_cursor: null });
		// 모의 시즌은 공개 전이다: 보는 계정의 답만 준다(남의 답 행은 주지 않는다, 계약 answers #76)
		// 함께한 사람이 아니어도 로그인했으면 내 답은 준다(answer_list_scope "mine", #420)
		const own = ownedQuestionIds(code);
		const answers = state.mine.filter((a) => (own === null ? QUESTIONS.some((q) => q.id === a.question_id) : own.has(a.question_id)));
		return HttpResponse.json({ answers: byAuthor(answers), next_cursor: null });
	}),
	http.post(apiUrl('/invites/:code/answers'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		if (state.nickname === null) return err(409, 'nickname_required');
		const b = await body(request);
		// 내 링크 시즌(POST /seasons로 만든 시즌)은 그 시즌의 질문만 받는다(#501). 그 밖은 모의 시즌의 질문
		const own = ownedQuestionIds(String(params.code));
		const q = own === null ? QUESTIONS.find((x) => x.id === b.question_id) : ownedQuestion(String(params.code), b.question_id);
		if (!q) return err(400, 'invalid_question');
		const text = typeof b.body === 'string' ? b.body.trim() : '';
		if (text === '' || [...text].length > 2000) return err(400, 'invalid_answer_body');
		if (text.includes('실패') && !state.failedOnce) {
			state.failedOnce = true;
			return err(503, 'unavailable');
		}
		// 지난 시즌이면 새 답을 받지 않는다(계약 answers 6a, #293)
		if (stageOfCode(String(params.code)) === 'past') return err(409, 'season_past');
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
	http.patch(apiUrl('/answers/:id'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const mine = state.mine.find((a) => a.id === params.id);
		const ex = mine ? undefined : findExample(params.id);
		if (!mine && !ex) return err(404, 'not_found');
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
		if (ex) {
			// 지운 시즌의 답은 고칠 수 없다(409 season_deleted, 검사 순서에서 ⑤a보다 앞)
			if (ex.season.deleted) return err(409, 'season_deleted');
			// 계약 answers PATCH 검사 순서 표(#353): ⑤a question_deleted·question_archived → ⑤b season_closed → ⑦ last_visible_answer
			const qs = questionStateOf(ex.season, ex.answer);
			if (qs === 'deleted') return err(409, 'question_deleted');
			if (qs === 'archived' && (hasBody || (hasPrivate && b.is_private === false))) return err(409, 'question_archived');
			// 지난 시즌(#293 ⑤a-2): body 키가 있으면 거절. 나만 보기·다시 보이기(본문 없음)는 다음 단계로
			if (hasBody && stageOf(ex.season.reveal_at) === 'past') return err(409, 'season_past');
			// 닫힌 시즌(#426 Q-426a): body 키가 있으면 어느 답이든 거절, 다시 남기기(is_private false)도 거절. {is_private: true}만 받는다
			if (ex.season.closed && (hasBody || b.is_private === false)) {
				return err(409, 'season_closed');
			}
			if (hasPrivate && b.is_private === true && hidesLastVisible(ex.season, ex.answer)) return err(409, 'last_visible_answer');
			if (text !== undefined) ex.answer.body = text;
			if (hasPrivate) ex.answer.is_private = b.is_private === true;
			return HttpResponse.json({
				answer: {
					id: ex.answer.id,
					question_id: ex.answer.question_id,
					author_nickname: state.nickname ?? '나',
					author_icon: state.icon ?? icon(1, 1, 2),
					created_at: ex.answer.created_at,
					body: ex.answer.body,
					is_mine: true,
					is_private: ex.answer.is_private
				}
			});
		}
		if (!mine) return err(404, 'not_found');
		if (hasPrivate && b.is_private === true && hidesMineLastVisible(mine)) return err(409, 'last_visible_answer');
		if (text !== undefined) mine.body = text;
		if (hasPrivate) mine.is_private = b.is_private === true;
		return HttpResponse.json({ answer: mine });
	}),
	http.get(apiUrl('/me/diary'), () => {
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
		const reveal = new Date(Date.now() + 14 * 86_400_000).toISOString();
		const mock = {
			id: '5e1a0000-0000-4000-8000-000000000001',
			title: '우리들의 크리스마스',
			reveal_at: reveal,
			revealed: false,
			stage: stageOf(reveal),
			is_solo: false,
			is_deleted: false,
			is_closed: false,
			invite_code: '7K3M-Q9TD',
			answers
		};
		const extra = exampleSeasons().map((s) => ({
			id: s.id,
			title: s.title,
			reveal_at: s.reveal_at,
			revealed: isRevealed(s),
			stage: stageOf(s.reveal_at),
			is_solo: false,
			is_deleted: s.deleted === true,
			is_closed: s.closed,
			invite_code: s.deleted === true ? null : s.invite_code,
			answers: s.answers.map((a) => ({
				id: a.id,
				question_id: a.question_id,
				question_text: s.questions.find((x) => x.id === a.question_id)?.text ?? '',
				answer_phase: 'before_reveal',
				question_state: questionStateOf(s, a),
				body: a.body,
				created_at: a.created_at,
				is_private: a.is_private
			}))
		}));
		// 계약 순서: 지운 시즌 아닌 묶음 먼저(공개일 내림차순), 지운 시즌 묶음은 맨 아래(공개일 내림차순)
		const seasons = (answers.length === 0 ? [] : [mock, ...extra]).sort(
			(x, y) => Number(x.is_deleted) - Number(y.is_deleted) || Date.parse(y.reveal_at) - Date.parse(x.reveal_at)
		);
		return HttpResponse.json({ seasons, next_cursor: null });
	}),
	http.delete(apiUrl('/answers/:id'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const at = state.mine.findIndex((a) => a.id === params.id);
		if (at < 0) {
			const ex = findExample(params.id);
			if (!ex) return err(404, 'not_found');
			if (hidesLastVisible(ex.season, ex.answer)) return err(409, 'last_visible_answer');
			ex.season.answers = ex.season.answers.filter((a) => a !== ex.answer);
			if (ex.season.answers.length === 0) examples = exampleSeasons().filter((x) => x !== ex.season);
			return new HttpResponse(null, { status: 204 });
		}
		const gone = state.mine[at];
		if (gone && hidesMineLastVisible(gone)) return err(409, 'last_visible_answer');
		state.mine.splice(at, 1);
		return new HttpResponse(null, { status: 204 });
	})
];
