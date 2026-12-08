// 답 남기기와 내 답 읽기(계약 answers POST /invites/{code}/answers, PATCH /answers/{id}, GET /invites/{code}/answers).
// 나만 보기·나만 보는 답 저장·다시 남기기는 계약 전 임시 이름(pending-wire.ts, #168)으로 보낸다.
// 공개 전 남의 답은 화면 모델에 두지 않는다: 답 목록은 toAnswerViews(revealed: false)로 내 답만 남긴다(web-client.md 3-1).
import {
	send,
	toAnswerViews,
	type AnswerItemWire,
	type AnswerPageWire,
	type AnswerResultWire,
	type MyAnswer
} from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { messages } from './messages';
import { answerPatch, isPrivateAnswer, type AnswerPatchBody } from './pending-wire';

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

/** 내 답 + 나만 보기 상태(임시 이름 is_private) */
export type OwnAnswer = MyAnswer & { readonly isPrivate: boolean };

/** 글쓰기가 여는 모양: 새 답 / 내 답 고치기 / 나만 보는 답 */
export type WriterMode = 'new' | 'edit' | 'private';

export function writerModeOf(mine: OwnAnswer | null): WriterMode {
	if (mine === null) return 'new';
	return mine.isPrivate ? 'private' : 'edit';
}

/** 답에 하는 일 하나(flows 3 "나만 보기와 다시 남기기") */
export type AnswerAction =
	/** 새 답 남기기(POST) */
	| { readonly kind: 'leave'; readonly code: string; readonly questionId: string; readonly body: string }
	/** 고쳐 남기기(PATCH body) */
	| { readonly kind: 'edit'; readonly answerId: string; readonly body: string }
	/** 나만 보는 답 "저장"(PATCH body, 나만 보는 채로) */
	| { readonly kind: 'save_private'; readonly answerId: string; readonly body: string }
	/** 나만 보기(PATCH private: true) */
	| { readonly kind: 'make_private'; readonly answerId: string }
	/** 다시 남기기(PATCH body + private: false) */
	| { readonly kind: 'leave_again'; readonly answerId: string; readonly body: string };

/** 해낸 뒤 마당에서 띄우는 토스트(3-3·4-2·4-4·4-6B·4-7) */
export function doneNotice(kind: AnswerAction['kind']): string {
	switch (kind) {
		case 'leave':
			return messages.left;
		case 'edit':
			return messages.releft;
		case 'make_private':
			return messages.madePrivate;
		case 'save_private':
			return messages.savedPrivate;
		case 'leave_again':
			return messages.leftAgain;
	}
}

export type AnswerResult =
	| { kind: 'done'; answer: OwnAnswer }
	/** 로그인이 필요하다(401) */
	| { kind: 'login' }
	/** 닉네임을 지어야 한다(409 nickname_required) */
	| { kind: 'nickname' }
	/** 하지 못했다(끊김, 서버 오류, 그 밖의 거절). 글은 기기에 남는다 */
	| { kind: 'failed'; error: string };

function own(item: AnswerItemWire): OwnAnswer | null {
	const [view] = toAnswerViews([item], { revealed: false });
	return view?.kind === 'mine' ? { ...view, isPrivate: isPrivateAnswer(item) } : null;
}

/** PATCH 요청 본문(임시 이름). leave는 POST라 없다 */
export function patchBodyOf(action: Exclude<AnswerAction, { kind: 'leave' }>): AnswerPatchBody {
	switch (action.kind) {
		case 'edit':
		case 'save_private':
			return answerPatch.body(clampAnswer(action.body));
		case 'make_private':
			return answerPatch.makePrivate();
		case 'leave_again':
			return answerPatch.leaveAgain(clampAnswer(action.body));
	}
}

/** 답에 하는 일을 서버에 보낸다. 새 답은 POST, 나머지는 PATCH */
export async function sendAnswer(action: AnswerAction): Promise<AnswerResult> {
	const api = await startSession();
	const res =
		action.kind === 'leave'
			? await send<AnswerResultWire>(api, 'POST', '/invites/{code}/answers', {
					params: { code: action.code },
					body: { question_id: action.questionId, body: clampAnswer(action.body) }
				})
			: await send<AnswerResultWire>(api, 'PATCH', '/answers/{answer_id}', {
					params: { answer_id: action.answerId },
					body: patchBodyOf(action)
				});
	if (res.ok) {
		const answer = own(res.data.answer);
		return answer ? { kind: 'done', answer } : { kind: 'failed', error: 'unknown' };
	}
	if (res.status === 401) return { kind: 'login' };
	if (res.error === 'nickname_required') return { kind: 'nickname' };
	return { kind: 'failed', error: res.error };
}

/** 이 시즌의 내 답(볼 수 있는 계정일 때). 남의 행은 받자마자 버린다. 못 받으면 null */
export async function loadMyAnswers(code: string): Promise<OwnAnswer[] | null> {
	const api = await startSession();
	const out: OwnAnswer[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 20; page += 1) {
		const res = await send<AnswerPageWire>(api, 'GET', '/invites/{code}/answers', {
			params: { code },
			query: { limit: 100, cursor }
		});
		if (!res.ok) return null;
		for (const item of res.data.answers) {
			const a = own(item);
			if (a) out.push(a);
		}
		if (res.data.next_cursor === null) break;
		cursor = res.data.next_cursor;
	}
	return out;
}

/** 받은 내 답 하나를 목록에 넣거나 바꾼다(같은 질문의 내 답은 하나다, 계약 already_answered) */
export function upsertAnswer(list: readonly OwnAnswer[], answer: OwnAnswer): OwnAnswer[] {
	return [...list.filter((a) => a.id !== answer.id && a.questionId !== answer.questionId), answer];
}
