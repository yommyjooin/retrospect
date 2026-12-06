// 답 남기기와 내 답 읽기(계약 answers POST /invites/{code}/answers, PATCH /answers/{id}, GET /invites/{code}/answers).
// 공개 전 남의 답은 화면 모델에 두지 않는다: 답 목록은 toAnswerViews(revealed: false)로 내 답만 남긴다(web-client.md 3-1).
import {
	send,
	toAnswerViews,
	type AnswerPageWire,
	type AnswerResultWire,
	type MyAnswer
} from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';

export const ANSWER_MAX = 2000;

/** 답 칸 값: 코드 포인트 2000자까지(계약은 코드 포인트로 센다) */
export function clampAnswer(raw: string): string {
	const chars = [...raw];
	return chars.length > ANSWER_MAX ? chars.slice(0, ANSWER_MAX).join('') : raw;
}

/** 빈 채로 남기기(공백만 포함)인가. 계약은 앞뒤 공백을 뺀 1자 이상이다 */
export function isBlankAnswer(body: string): boolean {
	return body.trim() === '';
}

export type HangResult =
	| { kind: 'hung'; answer: MyAnswer; edited: boolean }
	/** 로그인이 필요하다(401) */
	| { kind: 'login' }
	/** 닉네임을 지어야 한다(409 nickname_required) */
	| { kind: 'nickname' }
	/** 남기지 못했다(끊김, 서버 오류, 그 밖의 거절). 글은 기기에 남는다 */
	| { kind: 'failed'; error: string };

function mine(item: AnswerResultWire['answer']): MyAnswer | null {
	const [view] = toAnswerViews([item], { revealed: false });
	return view?.kind === 'mine' ? view : null;
}

/** 새 답은 POST, 내 답 고치기(baseAnswerId)는 PATCH */
export async function hangAnswer(input: {
	code: string;
	questionId: string;
	body: string;
	baseAnswerId: string | null;
}): Promise<HangResult> {
	const api = await startSession();
	const body = clampAnswer(input.body);
	const res =
		input.baseAnswerId === null
			? await send<AnswerResultWire>(api, 'POST', '/invites/{code}/answers', {
					params: { code: input.code },
					body: { question_id: input.questionId, body }
				})
			: await send<AnswerResultWire>(api, 'PATCH', '/answers/{answer_id}', {
					params: { answer_id: input.baseAnswerId },
					body: { body }
				});
	if (res.ok) {
		const answer = mine(res.data.answer);
		return answer
			? { kind: 'hung', answer, edited: input.baseAnswerId !== null }
			: { kind: 'failed', error: 'unknown' };
	}
	if (res.status === 401) return { kind: 'login' };
	if (res.error === 'nickname_required') return { kind: 'nickname' };
	return { kind: 'failed', error: res.error };
}

/** 이 시즌의 내 답(볼 수 있는 계정일 때). 남의 행은 받자마자 버린다 */
export async function loadMyAnswers(code: string): Promise<MyAnswer[] | null> {
	const api = await startSession();
	const out: MyAnswer[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 20; page += 1) {
		const res = await send<AnswerPageWire>(api, 'GET', '/invites/{code}/answers', {
			params: { code },
			query: { limit: 100, cursor }
		});
		if (!res.ok) return null;
		for (const v of toAnswerViews(res.data.answers, { revealed: false })) if (v.kind === 'mine') out.push(v);
		if (res.data.next_cursor === null) break;
		cursor = res.data.next_cursor;
	}
	return out;
}
