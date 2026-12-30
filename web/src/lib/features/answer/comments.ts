// 한마디 요청(계약 comments.md, #481): 목록·쓰기·지우기·숨기기. 응답은 서버가 정한 대로 그린다(공개 전·함께하지 않은 사람에게는 서버가 주지 않는다).
// 화면은 넘겨보기를 연 사람(볼 수 있는 계정, 공개 뒤)만 이 요청을 보낸다. 여기서 규칙을 다시 판정하지 않는다.
import { type AccountBinding, send, type ApiResult, type CommentItemWire, type CommentListWire } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { messages } from './messages';

/** 한마디 길이 상한(계약: 앞뒤 공백을 뺀 1–200자) */
export const COMMENT_MAX = 200;

export const isBlankComment = (body: string): boolean => body.trim() === '';

export async function loadComments(answerId: string): Promise<ApiResult<CommentListWire>> {
	const api = await startSession();
	return send<CommentListWire>(api, 'GET', '/answers/{answer_id}/comments', { params: { answer_id: answerId } });
}

export async function postComment(answerId: string, body: string, account: AccountBinding): Promise<ApiResult<CommentItemWire>> {
	const api = await startSession();
	return send<CommentItemWire>(api, 'POST', '/answers/{answer_id}/comments', {
		params: { answer_id: answerId },
		body: { body },
		account
	});
}

export async function deleteComment(commentId: string, account: AccountBinding): Promise<ApiResult<null>> {
	const api = await startSession();
	return send<null>(api, 'DELETE', '/comments/{comment_id}', { params: { comment_id: commentId }, account });
}

export async function setCommentHidden(commentId: string, hidden: boolean, account: AccountBinding): Promise<ApiResult<CommentItemWire>> {
	const api = await startSession();
	return send<CommentItemWire>(api, 'PATCH', '/comments/{comment_id}', {
		params: { comment_id: commentId },
		body: { is_hidden: hidden },
		account
	});
}

export interface WriteNote {
	readonly text: string;
	/** wait: 429(기다림 꼬리표, role=status). error: 그 밖(role=alert) */
	readonly kind: 'error' | 'wait';
}

/** 쓰기 거절·실패 → 입력 줄 위 줄. 숫자·남은 초는 쓰지 않는다(Retry-After는 화면에 내지 않는다) */
export function writeFailure(res: { readonly status: number; readonly error: string }): WriteNote {
	// 요청 수 제한(429 too_many_requests, 12-17 Q7-481b A)
	if (res.status === 429) return { text: messages.commentTooMany, kind: 'wait' };
	// 답 상태가 바뀜(나만 보기·보관·지움·답 지움): GET 403·404와 같은 한 문장
	if (res.status === 404 || res.status === 403) return { text: messages.commentClosed, kind: 'error' };
	if (res.status === 409 && res.error === 'nickname_required') return { text: messages.commentNicknameRequired, kind: 'error' };
	// 5xx·끊김·400·409 not_revealed
	return { text: messages.commentWriteFailed, kind: 'error' };
}
