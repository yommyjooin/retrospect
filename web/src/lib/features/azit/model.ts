// 시즌 안 화면(남의 아지트, #501)의 순서와 모양. 화면과 요청을 모른다.
import type { AnswerPageWire, SummaryResultWire } from '#lib/api/index.js';

export type OwnerAnswer = {
	readonly id: string;
	readonly questionId: string;
	readonly questionText: string;
	readonly body: string;
	readonly createdAt: string;
	/** 쓴 사람의 아이콘(서버 `Icon`). 머리 얼굴에 쓴다 */
	readonly icon: unknown;
};

/**
 * 그 사람의 답을 시즌 마당의 질문 순서로 놓는다(flows 11 "답 순서").
 * 순서는 시즌 요약 `summary.questions`(보이는 질문, position 오름차순)를 따르고, 요약에 없으면(참여자가 아니라 `summary`가 `null`)
 * 시즌의 `questions`를 position 순으로 쓴다. 한 질문에 답이 여럿이면 서버가 준 순서(쓴 순서)다. 본문이 없는 답은 뺀다.
 */
export function orderOwnerAnswers(
	answers: AnswerPageWire['answers'],
	summary: SummaryResultWire
): OwnerAnswer[] {
	const byPosition = [...summary.season.questions].sort((a, b) => a.position - b.position);
	const order = (summary.summary?.questions.map((q) => q.question_id) ?? byPosition.map((q) => q.id));
	const rank = new Map(order.map((id, i) => [id, i]));
	const text = new Map(summary.season.questions.map((q) => [q.id, q.text]));
	const items = answers.flatMap((a, n) => {
		const t = text.get(a.question_id);
		if (a.body === null || a.body === undefined || t === null || t === undefined) return [];
		return [
			{
				n,
				rank: rank.get(a.question_id) ?? order.length,
				answer: { id: a.id, questionId: a.question_id, questionText: t, body: a.body, createdAt: a.created_at, icon: a.author_icon }
			}
		];
	});
	// 정렬은 안정이다. 같은 질문이면 서버 순서(n)를 그대로 둔다
	items.sort((x, y) => x.rank - y.rank || x.n - y.n);
	return items.map((i) => i.answer);
}

/** 큰 카드의 질문 한 줄과 O의 답 한 줄(flows 11 "큰 카드" 표 "첫 질문") */
export type FirstLines = { readonly question: string; readonly answer: string | null };

/**
 * 시즌 마당의 질문 순서에서 O의 답이 있는 첫 질문과 그 답. O의 답이 하나도 없으면 보이는 첫 질문만(답 줄 없음). 질문이 없으면 null.
 * `answers`는 `author_nickname=O`로 거른 그 시즌의 답 전부다(서버가 볼 수 있는 것만 준다).
 */
export function firstLines(answers: AnswerPageWire['answers'], summary: SummaryResultWire): FirstLines | null {
	const first = orderOwnerAnswers(answers, summary)[0];
	if (first) return { question: first.questionText, answer: first.body };
	const byPosition = [...summary.season.questions].sort((a, b) => a.position - b.position);
	const order = summary.summary?.questions.map((q) => q.question_id) ?? byPosition.map((q) => q.id);
	const text = new Map(summary.season.questions.map((q) => [q.id, q.text]));
	for (const id of order) {
		const t = text.get(id);
		if (t !== null && t !== undefined) return { question: t, answer: null };
	}
	return null;
}
