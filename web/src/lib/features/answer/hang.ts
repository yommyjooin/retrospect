// 답 남기기와 내 답 읽기(계약 answers POST /invites/{code}/answers, PATCH /answers/{id}, GET /invites/{code}/answers).
// 나만 보기·나만 보는 답 저장·다시 남기기도 PATCH 하나로 보낸다(계약 is_private, #76 3덩어리 #181, #190).
// 공개 전 남의 답은 화면 모델에 두지 않는다: 답 목록은 toAnswerViews(revealed: false)로 내 답만 남긴다(web-client.md 3-1).
import {
	send,
	toAnswerViews,
	TIME_LIMIT_ERROR,
	withTimeLimit,
	type AnswerItemWire,
	type AnswerPageWire,
	type AnswerPatchWire,
	type AnswerResultWire,
	type MyAnswer,
	type AccountBinding
} from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { messages } from './messages';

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

/** 내 답 + 나만 보기 상태(계약 AnswerItem.is_private) */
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
	/** 나만 보기(PATCH is_private: true). body가 있으면 고친 글과 한 요청으로 보낸다(#479, C-479d) */
	| { readonly kind: 'make_private'; readonly answerId: string; readonly body?: string }
	/** 다시 남기기(PATCH is_private: false). body가 없으면 서버 본문 그대로(내 답 읽기, #479) */
	| { readonly kind: 'leave_again'; readonly answerId: string; readonly body?: string };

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
	/**
	 * 로그인이 필요하다(401).
	 * `checked`: 저장이 계정 거절(409 account_changed)을 받은 뒤 세션 확인이 401로 끝났다(#755). 확인이 이미 이 탭을 로그인 전으로 바꿨다
	 */
	| { kind: 'login'; checked?: true }
	/** 닉네임을 지어야 한다(409 nickname_required) */
	| { kind: 'nickname' }
	/** 하지 못했다(끊김, 서버 오류, 그 밖의 거절). 글은 기기에 남는다. `network`·`timeout`은 서버가 받았는지 모르는 때다(#454) */
	| { kind: 'failed'; error: string };

/** 응답을 받지 못해 서버가 받았는지 모른다(끊김·20초 시간 제한, #454 W-454f) */
export function isUnsure(error: string): boolean {
	return error === 'network' || error === TIME_LIMIT_ERROR;
}

/**
 * 나만 보는 내 답인가. 남의 행은 늘 false(남의 나만 보는 답은 서버가 행째 주지 않는다, 계약 answers AnswerItem).
 * 값이 JSON true일 때만 참이다. 키가 없는 응답(#181 전 서버, 흐름 01 인수 테스트 가짜 API)은 남긴 답으로 본다.
 */
export function isPrivateAnswer(item: AnswerItemWire): boolean {
	return item.is_mine && item.is_private === true;
}

function own(item: AnswerItemWire): OwnAnswer | null {
	const [view] = toAnswerViews([item], { revealed: false });
	return view?.kind === 'mine' ? { ...view, isPrivate: isPrivateAnswer(item) } : null;
}

/**
 * PATCH 요청 본문(계약 answers PATCH {"body"?, "is_private"?}). leave는 POST라 없다. 두 키 밖의 키는 싣지 않는다.
 * - 고쳐 남기기, 나만 보는 답 "저장"(나만 보는 채로): {"body"}
 * - 나만 보기(4-3): {"is_private": true}. 내 답 읽기에서는 본문 없이, 바뀐 글이 있는 고치기에서는 {"body", "is_private": true} 한 요청(#479 C-479d)
 * - 다시 남기기(4-7): {"body", "is_private": false}. 지금 글과 함께 남에게 보이게. 내 답 읽기에서는 본문 없이 {"is_private": false}
 */
export function patchBodyOf(action: Exclude<AnswerAction, { kind: 'leave' }>): AnswerPatchWire {
	switch (action.kind) {
		case 'edit':
		case 'save_private':
			return { body: clampAnswer(action.body) };
		case 'make_private':
			return action.body === undefined ? { is_private: true } : { body: clampAnswer(action.body), is_private: true };
		case 'leave_again':
			return action.body === undefined ? { is_private: false } : { body: clampAnswer(action.body), is_private: false };
	}
}

/**
 * 답에 하는 일을 서버에 보낸다. 새 답은 POST, 나머지는 PATCH.
 * `account`: 글쓰기를 연 계정(#755). 지금 계정과 다르면 보내지 않는다(`lib/api/result.ts`)
 */
export async function sendAnswer(action: AnswerAction, account: AccountBinding, onRefusal?: () => void): Promise<AnswerResult> {
	const api = await startSession();
	const res = await withTimeLimit((signal) =>
		action.kind === 'leave'
			? send<AnswerResultWire>(api, 'POST', '/invites/{code}/answers', {
					params: { code: action.code },
					body: { question_id: action.questionId, body: clampAnswer(action.body) },
					signal,
					account,
					onRefusal
				})
			: send<AnswerResultWire>(api, 'PATCH', '/answers/{answer_id}', {
					params: { answer_id: action.answerId },
					body: patchBodyOf(action),
					signal,
					account,
					onRefusal
				})
	);
	if (res.ok) {
		const answer = own(res.data.answer);
		return answer ? { kind: 'done', answer } : { kind: 'failed', error: 'unknown' };
	}
	if (res.status === 401) return res.error === 'account_changed' || res.endedSession ? { kind: 'login', checked: true } : { kind: 'login' };
	if (res.error === 'nickname_required') return { kind: 'nickname' };
	return { kind: 'failed', error: res.error };
}

/** 이 시즌의 내 답(볼 수 있는 계정일 때). 남의 행은 받자마자 버린다. 못 받으면 null */
export async function loadMyAnswers(code: string, onUnauthorized?: () => void): Promise<OwnAnswer[] | null> {
	const api = await startSession();
	const out: OwnAnswer[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 20; page += 1) {
		const res = await send<AnswerPageWire>(api, 'GET', '/invites/{code}/answers', {
			params: { code },
			query: { limit: 100, cursor }
		});
		if (!res.ok) {
			if (res.status === 401) onUnauthorized?.();
			return null;
		}
		for (const item of res.data.answers) {
			const a = own(item);
			if (a) out.push(a);
		}
		if (res.data.next_cursor === null) break;
		cursor = res.data.next_cursor;
	}
	return out;
}

/**
 * 받은 내 답 하나를 목록에 넣거나 바꾼다. 목록에 있는 답(고치기)은 그것만 바꾼다. 없는 답(새로 남김)이면 같은 질문의 낡은 답을 뺀다
 * (같은 질문의 새 답은 하나만 남길 수 있다, 계약 already_answered. 남아 있다면 다른 곳에서 지운 답이다)
 */
export function upsertAnswer(list: readonly OwnAnswer[], answer: OwnAnswer): OwnAnswer[] {
	const known = list.some((a) => a.id === answer.id);
	return [...list.filter((a) => (known ? a.id !== answer.id : a.questionId !== answer.questionId)), answer];
}

/**
 * 글쓰기가 이 Esc로 닫는가(#448). 한글 조합 중(isComposing, 일부 브라우저는 keyCode 229)이면 입력기가 받는다.
 * `focusInside`는 포커스가 글쓰기 안에 있는지다. 위에 시트가 열려 있으면 포커스가 밖이라 그 시트가 받는다.
 */
export function writerEscCloses(e: { key: string; isComposing: boolean; keyCode: number }, focusInside: boolean): boolean {
	return e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && focusInside;
}
